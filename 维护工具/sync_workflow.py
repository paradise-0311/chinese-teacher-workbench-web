"""Evidence-backed completion gate for exam intake; does not generate subject labels."""
from pathlib import Path
import hashlib
import json
import math
import re

MODULES = (
    'sources', 'questions_answers', 'paper_scope', 'stage_school', 'types',
    'reading_texts', 'reading_themes', 'novels', 'essays', 'classical_lexicon', 'classical_function_words',
    'textbook_research', 'other_research', 'search_release',
)
COMPLETE = {'updated', 'no_change', 'not_applicable'}


def require(condition, message):
    if not condition:
        raise ValueError(message)


def load_json(path):
    return json.loads(Path(path).read_text(encoding='utf-8-sig'))


def file_sha(path):
    digest = hashlib.sha256()
    with Path(path).open('rb') as source:
        for chunk in iter(lambda: source.read(1024 * 1024), b''):
            digest.update(chunk)
    return digest.hexdigest()


def file_hashes(root):
    return {p.relative_to(root).as_posix(): file_sha(p)
            for p in sorted(Path(root).rglob('*'))
            if p.is_file() and '.git' not in p.relative_to(root).parts}


def fingerprint(root, hashes=None):
    values = file_hashes(root) if hashes is None else hashes
    return hashlib.sha256(json.dumps(values, sort_keys=True, ensure_ascii=False,
                                     separators=(',', ':')).encode('utf-8')).hexdigest()


def read_papers(app):
    # Current layered web candidates use the exact active common/manifest pair.
    # Retain the legacy path only for auditing older candidates without this adapter.
    adapter = Path(app) / '维护工具/function-words/business_versions.py'
    if adapter.is_file():
        import importlib.util
        spec = importlib.util.spec_from_file_location('kq_business_versions', adapter)
        module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(module)
        return module.formal_papers(app)
    source = (Path(app) / '考情查询/data/facts.js').read_text(encoding='utf-8-sig')
    facts = json.JSONDecoder().raw_decode(source[source.index('{'):])[0]
    return facts['papers']


def batch_papers(app, batch):
    return sorted(p['id'] for p in read_papers(app) if p.get('batch') == batch)


def create_plan(app, baseline, batch, out, revision_papers=None):
    app, baseline, out = Path(app).resolve(), Path(baseline).resolve(), Path(out).resolve()
    require(app != baseline, '候选与基线必须不同')
    require(app.is_dir() and baseline.is_dir(), '候选或基线目录不存在')
    require(not out.is_relative_to(app) and not out.is_relative_to(baseline),
            '同步报告必须写在候选和基线之外')
    require(not out.exists(), '同步计划已存在，请使用新路径，保留之前的验收记录')
    papers = sorted(revision_papers) if revision_papers is not None else batch_papers(app, batch)
    require(papers and len(papers) == len(set(papers)), '本批无试卷或存在重复paper_id')
    require(set(papers) <= {p['id'] for p in read_papers(app)}, '同卷修订引用未知paper_id')
    plan = {
        'schema': 'kq-full-sync-1', 'batch_id': batch,
        'paper_selection': 'explicit_revision' if revision_papers is not None else 'batch',
        'candidate_app': str(app), 'baseline_app': str(baseline),
        'candidate_fingerprint': fingerprint(app),
        'baseline_fingerprint': fingerprint(baseline), 'paper_ids': papers,
        'modules': {module: {paper: {'status': 'pending', 'reason': '', 'checks': []}
                             for paper in papers} for module in MODULES},
    }
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(plan, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    return plan


def pointer_value(value, pointer):
    require(isinstance(pointer, str) and (not pointer or pointer.startswith('/')),
            '证据pointer须为JSON Pointer')
    if not pointer:
        return value
    for token in pointer[1:].split('/'):
        token = token.replace('~1', '/').replace('~0', '~')
        if isinstance(value, list):
            require(token.isdigit(), 'JSON数组pointer须使用非负下标')
            value = value[int(token)]
        else:
            value = value[token]
    return value


def strict_equal(left, right):
    # JSON true is not the numeric count 1.
    if isinstance(left, bool) or isinstance(right, bool):
        return type(left) is type(right) and left == right
    if isinstance(left, (int, float)) and isinstance(right, (int, float)):
        return math.isfinite(left) and math.isfinite(right) and left == right
    if type(left) is not type(right):
        return False
    if isinstance(left, list):
        return len(left) == len(right) and all(strict_equal(a, b) for a, b in zip(left, right))
    if isinstance(left, dict):
        return left.keys() == right.keys() and all(strict_equal(left[k], right[k]) for k in left)
    return left == right


def check_evidence(check, report_dir, cache):
    require(isinstance(check, dict), '检查必须为对象')
    relative = check.get('evidence')
    require(isinstance(relative, str) and relative, '缺少JSON证据路径')
    evidence = (report_dir / relative).resolve()
    require(evidence.is_relative_to(report_dir) and evidence.is_file(), '证据必须位于报告目录内')
    if evidence not in cache:
        cache[evidence] = (file_sha(evidence), load_json(evidence))
    digest, document = cache[evidence]
    require(digest == check.get('sha256'), '证据哈希不一致：' + relative)
    require('pointer' in check and 'expected' in check, '检查缺少pointer或expected')
    actual = pointer_value(document, check['pointer'])
    expected, op = check['expected'], check.get('op')
    if op == 'equal':
        passed = strict_equal(actual, expected)
    elif op == 'contains':
        require(isinstance(actual, list) and isinstance(expected, list) and expected,
                'contains须检查非空预期成员列表')
        passed = all(any(strict_equal(item, value) for value in actual) for item in expected)
    elif op == 'delta':
        require('before_pointer' in check, 'delta缺少before_pointer')
        before = pointer_value(document, check['before_pointer'])
        require(all(type(n) in (int, float) and math.isfinite(n)
                    for n in (before, actual, expected)), 'delta只接受有限数值')
        passed = strict_equal(actual - before, expected)
    else:
        raise ValueError('未知检查op：' + str(op))
    require(passed, '证据实际值与预期不符：' + relative + '#' + check['pointer'])


def validate_textbook_scope(app):
    """Reject derived book lookups that disagree with audited sense relations."""
    app = Path(app)
    builder = app / '维护工具/function-words/build_textbook_scope.py'
    if not builder.is_file():
        return
    scopes = []
    for name in ['classical-lexicon-controller.js', 'function-words-controller.js']:
        source = app / '考情查询/app' / name
        if not source.is_file():
            continue
        match = re.search(r'const textbookScopeSpec=(\{[^;]+\});', source.read_text('utf-8'))
        if match:
            scopes.append(json.loads(match[1]))
    if not scopes:
        return
    require(all(value == scopes[0] for value in scopes), '实词与虚词引用不同的教材篇目索引')
    scope = scopes[0]
    target = (app / '考情查询' / scope['path']).resolve()
    require(target.is_relative_to((app / '考情查询').resolve()), '教材索引路径越界')
    require(target.stat().st_size == scope['bytes'] and file_sha(target) == scope['sha256'], '教材篇目索引校验不一致')
    namespace = {'__name__': 'kq_scope_validation'}
    exec(compile(builder.read_text('utf-8'), str(builder), 'exec'), namespace)
    namespace['build'](app, check_scope=scope['path'])


def validate_report(report_path, app, current_hashes=None, expected_batch=None, expected_papers=None):
    report_path, app = Path(report_path).resolve(), Path(app).resolve()
    require(report_path.is_file(), '缺少全模块同步验收报告；基础入库不等于全部同步')
    require(not report_path.is_relative_to(app), '同步报告不能写入日常A包')
    report = load_json(report_path)
    require(report.get('schema') == 'kq-full-sync-1', '同步报告schema不正确')
    require(Path(report.get('candidate_app', '')).resolve() == app, '同步报告不是当前候选')
    hashes = file_hashes(app) if current_hashes is None else current_hashes
    validate_textbook_scope(app)
    require(fingerprint(app, hashes) == report.get('candidate_fingerprint'),
            '候选在同步验收后已改变，须重新验收')
    batch = report.get('batch_id')
    require(isinstance(batch, str) and batch, '缺少批次ID')
    require(expected_batch is None or expected_batch == batch, '同步与浏览器验收批次不一致')
    papers = report.get('paper_ids')
    require(isinstance(papers, list) and papers and all(isinstance(p, str) and p for p in papers),
            'paper_ids必须为本批完整ID列表')
    selection = report.get('paper_selection', 'batch')
    require(selection in {'batch', 'explicit_revision'}, '未知试卷选择方式')
    actual_papers = (sorted(papers) if selection == 'explicit_revision' else batch_papers(app, batch))
    require(set(papers) <= {p['id'] for p in read_papers(app)}, '报告引用未知paper_id')
    require(len(papers) == len(set(papers)) and sorted(papers) == actual_papers,
            '同步报告漏卷、多卷或试卷身份不一致')
    require(expected_papers is None or sorted(expected_papers) == sorted(papers),
            '同步报告与浏览器实际验收试卷不一致')
    baseline = Path(report.get('baseline_app', '')).resolve()
    require(baseline.is_dir() and baseline != app, '基线不存在或与候选相同')
    baseline_hashes = file_hashes(baseline)
    require(fingerprint(baseline, baseline_hashes) == report.get('baseline_fingerprint'),
            '原基线已改变，须复核前后对账依据')
    bank = lambda mapping: {k: v for k, v in mapping.items() if k.startswith('精品题库/')}
    require(bank(hashes) == bank(baseline_hashes), '精品题库文件被修改，本流程不自动写入题库')
    modules = report.get('modules')
    require(isinstance(modules, dict) and set(MODULES) <= set(modules), '同步报告遗漏必查模块')
    cache, check_count = {}, 0
    for module, entries in modules.items():
        require(isinstance(entries, dict) and set(entries) == set(papers), module + '未逐卷覆盖')
        for paper, entry in entries.items():
            label = module + ' / ' + paper
            require(isinstance(entry, dict) and entry.get('status') in COMPLETE, label + '尚未完成')
            require(isinstance(entry.get('reason'), str) and entry['reason'].strip(), label + '缺少依据')
            checks = entry.get('checks')
            require(isinstance(checks, list) and checks, label + '缺少实际证据检查')
            for check in checks:
                try:
                    check_evidence(check, report_path.parent, cache)
                except (ValueError, KeyError, IndexError, TypeError) as error:
                    raise ValueError(label + '：' + str(error)) from error
                check_count += 1
    return {'passed': True, 'schema': report['schema'], 'batch_id': batch,
            'papers': len(papers), 'modules': len(modules), 'checks': check_count,
            'candidate_fingerprint': report['candidate_fingerprint'],
            'bank_sha256_unchanged': True}
