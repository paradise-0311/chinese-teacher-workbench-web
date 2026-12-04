(function (root) {
  'use strict';

  const escapeHTML = value => String(value ?? '').replace(/[&<>"']/g, character => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[character]));
  const unique = values => [...new Set(values.filter(value => value !== null && value !== undefined && value !== ''))];
  const number = value => Number.isFinite(Number(value)) ? Number(value) : 0;
  const compareText = (a, b) => String(a || '').localeCompare(String(b || ''), 'zh-CN');
  const normalizedMeaning = value => String(value || '').normalize('NFKC').replace(/[\s，、,；;。．.：:“”"'‘’「」『』]/g, '');

  function create(options = {}) {
    const h = options.h || escapeHTML;
    const button = options.btn || ((label, action, id = '', className = 'text-button') => '<button type="button" class="' + h(className) + '" data-action="' + h(action) + '" data-id="' + h(id) + '">' + h(label) + '</button>');

    function safeURL(value) {
      if (!value) return '';
      try {
        const url = new URL(value);
        return url.protocol === 'https:' && !url.username && !url.password ? url.href : '';
      } catch { return ''; }
    }

    function empty(message, reset = false) {
      return '<div class="empty lexicon-empty"><h2>' + h(message) + '</h2>' + (reset ? button('重置筛选', 'reset', '', 'secondary') : '') + '</div>';
    }

    function renderList(value) {
      const rows = Array.isArray(value) ? value : value?.rows || [];
      if (!rows.length) return empty('没有匹配的实词', true);
      return '<div class="table-wrap lexicon-table-wrap"><table class="lexicon-table"><caption class="sr-only">文言实词考点查询结果</caption><colgroup><col class="lexicon-term-column"><col><col><col></colgroup><thead><tr><th scope="col">实词</th><th scope="col" aria-label="考查次数"><span class="lexicon-wide-label">考查次数</span><span class="lexicon-compact-label" aria-hidden="true">考次</span></th><th scope="col" aria-label="覆盖试卷数"><span class="lexicon-wide-label">覆盖试卷数</span><span class="lexicon-compact-label" aria-hidden="true">卷数</span></th><th scope="col" aria-label="已考义项数"><span class="lexicon-wide-label">已考义项数</span><span class="lexicon-compact-label" aria-hidden="true">义项</span></th></tr></thead><tbody>' + rows.map(row => '<tr data-word-id="' + h(row.id) + '"><th scope="row">' + button(row.term, 'lexicon-word', row.id, 'text-button lexicon-word') + '</th><td>' + h(number(row.directExams)) + '</td><td>' + h(number(row.paperCount)) + '</td><td>' + h(number(row.senseCount)) + '</td></tr>').join('') + '</tbody></table></div>';
    }

    function senseButton(label, senseId, selectedSenseId, className = 'text-button lexicon-sense-button') {
      return '<button type="button" class="' + h(className) + '" data-action="lexicon-sense" data-id="' + h(senseId) + '" aria-pressed="' + (senseId === selectedSenseId) + '">' + h(label) + '</button>';
    }

    function sourceLabel(url) {
      if (/jyeoo\.com/.test(url)) return '菁优参考解析';
      if (/dict\.variants\.moe/.test(url)) return '教育部《異體字字典》';
      if (/dict\.revised\.moe/.test(url)) return '教育部《重编国语辞典》';
      if (/dict\.concised\.moe/.test(url)) return '教育部《国语辞典简编本》';
      if (/pedia\.cloud\.edu/.test(url)) return '教育部教育百科';
      return '释义依据';
    }

    function evidenceDetails({entries = [], notes = [], urls = [], showLinks = false, title = ''}) {
      const rows = new Map();
      for (const entry of entries) {
        const value = String(entry.value || '').trim();
        if (!value) continue;
        const key = normalizedMeaning(value);
        if (!rows.has(key)) rows.set(key, {value, labels: []});
        rows.get(key).labels.push(entry.label);
      }
      const cleanNotes = unique(notes.map(note => String(note || '').trim()).filter(Boolean));
      const links = unique(urls.map(safeURL).filter(Boolean));
      if (!rows.size && !cleanNotes.length && !(showLinks && links.length)) return '';
      const label = title || '释义来源';
      return '<details class="lexicon-evidence"><summary>' + h(label) + '</summary>' + (rows.size ? '<dl>' + [...rows.values()].map(entry => '<dt>' + h(unique(entry.labels).join('／')) + '</dt><dd>' + h(entry.value) + '</dd>').join('') + '</dl>' : '') + cleanNotes.map(note => '<p>' + h(note) + '</p>').join('') + (links.length ? '<ul class="lexicon-evidence-links">' + links.map(url => '<li><a href="' + h(url) + '" target="_blank" rel="noopener noreferrer">' + h(sourceLabel(url)) + '</a></li>').join('') + '</ul>' : '') + '</details>';
    }

    function targetForm(sentence, word, relation) {
      const text = String(sentence || '');
      if (word.term && text.includes(word.term)) return word.term;
      // The export only permits an absent literal term for evidenced special-form relations.
      if (relation?.type !== '通假或特殊用法' || !String(relation.status || '').startsWith('已核（教研')) return '';
      return (word.aliases || []).filter(alias => String(alias).length === String(word.term || '').length && text.includes(alias)).sort((a, b) => String(b).length - String(a).length)[0] || '';
    }

    function targetPositions(sentence, term) {
      const text = String(sentence || ''), positions = [];
      if (!term) return positions;
      let from = 0, index;
      while ((index = text.indexOf(term, from)) !== -1) { positions.push(index); from = index + term.length; }
      return positions;
    }

    function quote(sentence, word, relation) {
      const text = String(sentence || ''), term = targetForm(text, word, relation);
      if (!term) return h(text);
      return text.split(term).map(h).join('<strong class="lexicon-target">' + h(term) + '</strong>');
    }

    function senseContexts(sense, records) {
      const current = records.flatMap(record => [record.primary, record.comparison]).filter(side => side?.senseId === sense.id).map(side => side.sentence);
      return unique(current.length ? current : sense.contexts || []);
    }

    function orderedSenses(senses) {
      return [...(senses || [])].sort((a, b) => number(b.examCount) - number(a.examCount) || compareText(a.meaning, b.meaning) || compareText(a.id, b.id));
    }

    function senseMetadata(sense, senses) {
      const differingReading = unique(senses.map(item => item.reading)).length > 1;
      const differingPOS = unique(senses.map(item => item.pos)).length > 1;
      return unique([differingReading ? sense.reading : '', differingPOS ? sense.pos : '', sense.specialUsage]).join(' · ');
    }

    function renderSenses(data, senses, selectedSenseId) {
      if (!senses.length) return '<p>当前范围暂无已核义项</p>';
      return '<div class="table-wrap lexicon-detail-table-wrap"><table class="lexicon-sense-table"><colgroup><col class="lexicon-sense-meaning-column"><col><col class="lexicon-count-column"></colgroup><thead><tr><th scope="col">标准释义</th><th scope="col">代表语境</th><th scope="col">考查次数</th></tr></thead><tbody>' + senses.map(sense => {
        const contexts = senseContexts(sense, data.records || []), metadata = senseMetadata(sense, senses);
        const context = contexts[0] || '';
        const more = contexts.length > 1 ? '<details class="lexicon-context-more"><summary>更多语境（' + h(contexts.length - 1) + '）</summary><ul>' + contexts.slice(1).map(sentence => '<li class="lexicon-quote">' + quote(sentence, data.word) + '</li>').join('') + '</ul></details>' : '';
        const evidence = evidenceDetails({notes: [sense.meaningScopeNote || sense.senseScope, sense.scopeNote], urls: sense.urls || []});
        return '<tr data-sense-id="' + h(sense.id) + '" data-selected="' + (selectedSenseId === sense.id) + '"><td class="lexicon-sense-meaning">' + senseButton(sense.meaning, sense.id, selectedSenseId) + (metadata ? '<p class="lexicon-sense-metadata">' + h(metadata) + '</p>' : '') + evidence + '</td><td class="lexicon-sense-context"><p class="lexicon-quote">' + quote(context, data.word) + '</p>' + more + '</td><td class="lexicon-exam-count">' + h(number(sense.examCount)) + '</td></tr>';
      }).join('') + '</tbody></table></div>';
    }

    function validTextbookRelations(relations) {
      const seen = new Set();
      return relations.filter(relation => {
        if (!relation?.id || seen.has(relation.id)) return false;
        seen.add(relation.id);
        return String(relation.status || '').startsWith('已核（教研') && relation.semanticRelation === '同词同义' && relation.type !== '仅字形相同';
      });
    }

    function textbookGroups(data, senses, selectedSenseId) {
      const visibleSenses = new Map(senses.map(sense => [sense.id, sense]));
      const relations = validTextbookRelations(data.textbookRelations || []).filter(relation => visibleSenses.has(relation.senseId) && (!selectedSenseId || relation.senseId === selectedSenseId));
      const items = new Map();
      for (const relation of relations) {
        const form = targetForm(relation.sentence, data.word, relation);
        const key = JSON.stringify([relation.workId, relation.semester, relation.title, relation.sentence, form, targetPositions(relation.sentence, form)]);
        if (!items.has(key)) items.set(key, {relation, relations: [], ids: [], senseIds: [], form});
        const item = items.get(key);
        item.relations.push(relation);
        item.ids.push(relation.id);
        if (!item.senseIds.includes(relation.senseId)) item.senseIds.push(relation.senseId);
      }
      const order = new Map(senses.map((sense, index) => [sense.id, index])), grouped = new Map();
      for (const item of items.values()) {
        item.senseIds.sort((a, b) => order.get(a) - order.get(b));
        const owner = selectedSenseId || item.senseIds[0];
        if (!grouped.has(owner)) grouped.set(owner, []);
        grouped.get(owner).push(item);
      }
      return [...grouped.entries()].sort((a, b) => order.get(a[0]) - order.get(b[0]));
    }

    function renderTextbook(data, senses, selectedSenseId) {
      const groups = textbookGroups(data, senses, selectedSenseId);
      if (!groups.length) return '<p>暂无已核同义教材关联</p>';
      const meanings = new Map(senses.map(sense => [sense.id, sense.meaning]));
      return groups.map(([senseId, items]) => '<section class="lexicon-textbook-group" data-owner-sense-id="' + h(senseId) + '">' + (selectedSenseId ? '' : '<h4>' + h(meanings.get(senseId)) + '</h4>') + '<div class="table-wrap lexicon-detail-table-wrap"><table class="lexicon-textbook-table"><colgroup><col class="lexicon-semester-column"><col class="lexicon-work-column"><col></colgroup><thead><tr><th scope="col">教材册次</th><th scope="col">教材篇目</th><th scope="col">教材原句</th></tr></thead><tbody>' + items.map(item => {
        const relation = item.relation, meaning = meanings.get(senseId);
        const entries = item.relations.flatMap(row => [{label: '教材原注', value: row.originalMeaning}, {label: '教研整理', value: row.editorialMeaning}]).filter(entry => normalizedMeaning(entry.value) !== normalizedMeaning(meaning));
        const special = item.relations.some(row => row.type === '通假或特殊用法');
        const evidence = evidenceDetails({entries, urls: item.relations.flatMap(row => row.urls || []), showLinks: special});
        return '<tr data-relation-ids="' + h(JSON.stringify(item.ids)) + '" data-sense-ids="' + h(JSON.stringify(item.senseIds)) + '" data-target-form="' + h(item.form) + '"><td class="lexicon-textbook-semester">' + h(relation.semester) + '</td><td class="lexicon-textbook-title">' + h(relation.title) + '</td><td class="lexicon-textbook-context"><p class="lexicon-quote">' + quote(relation.sentence, data.word, relation) + '</p>' + evidence + '</td></tr>';
      }).join('') + '</tbody></table></div></section>').join('');
    }

    function contextualMeaning(side, senses) {
      if (!side) return {value: '', source: ''};
      if (/^已核/.test(side.status || '')) {
        for (const field of ['editorialMeaning', 'verifiedPlatformMeaning', 'verifiedReferenceMeaning', 'originalMeaning']) {
          if (String(side[field] || '').trim()) return {value: String(side[field]).trim(), source: field};
        }
      }
      return {value: senses.get(side.senseId)?.meaning || '义项待核', source: 'standardSenseFallback'};
    }

    function sideMeaning(side, senses) {
      return contextualMeaning(side, senses).value;
    }

    function recordSource(record) {
      const paper = record.paper || {}, school = paper.schoolName || paper.school || '';
      const time = unique([paper.year, paper.semester, paper.stage]).join(' · ');
      return (school ? '<p>' + h(school) + '</p>' : '') + (time ? '<p>' + h(time) + '</p>' : '') || h(paper.paperTitle || record.paperId);
    }

    function location(record) {
      const label = String(record.number || '').replace(/^第|题$/g, '');
      return (label ? '第' + label + '题' : '') + (record.sub ? ' ' + record.sub : '');
    }

    function renderRecordSelection(record, senses) {
      const hasQuestion = Boolean(record.questionId || record.questionIds?.length);
      return '<div class="lexicon-record-actions"><span class="lexicon-record-number">' + h(location(record)) + '</span>' + button(hasQuestion ? '查看原题' : '查看父题', 'lexicon-record', record.id, 'text-button lexicon-record-link') + '</div>';
    }

    const semesters = ['七上', '七下', '八上', '八下', '九上', '中考'];
    const semesterOrder = record => {const rank = semesters.indexOf(record.paper?.semester); return rank < 0 ? semesters.length : rank;};
    const firstSemester = records => Math.min(...records.map(semesterOrder));

    function sourceControls(records, senses) {
      const sorted = [...records].sort((a, b) => semesterOrder(a) - semesterOrder(b) || compareText(b.paper?.year, a.paper?.year) || compareText(a.paper?.schoolName || a.paper?.school, b.paper?.schoolName || b.paper?.school) || compareText(a.id, b.id));
      const selected = sorted[0];
      const picker = sorted.length > 1 ? '<select class="lexicon-source-select" data-action="lexicon-source" aria-label="选择考试来源">' + sorted.map((record, index) => {
        const paper = record.paper || {};
        const label = unique([paper.schoolName || paper.school, paper.year, paper.semester, paper.stage, location(record)]).join(' · ') || record.id;
        return '<option value="' + h(record.id) + '"' + (index ? '' : ' selected') + '>' + h(label) + '</option>';
      }).join('') + '</select>' : recordSource(selected);
      return picker + '<div class="lexicon-record-selected">' + renderRecordSelection(selected, senses) + '</div>';
    }

    function contextKey(side, record, senses, word) {
      // Keep complete original sentences and distinct fixed forms; never truncate a context.
      return JSON.stringify([String(side?.sentence || ''), side?.term || word.term, side?.senseId || 'unresolved:' + record.id, side?.category || '', sideMeaning(side, senses).normalize('NFKC').trim()]);
    }

    function groupRecords(records, senses, word, side = 'primary') {
      const groups = new Map();
      for (const record of records) {
        const key = contextKey(record[side], record, senses, word);
        if (!groups.has(key)) groups.set(key, {key, side: record[side], records: new Map()});
        groups.get(key).records.set(record.id, record);
      }
      return [...groups.values()].map(group => ({...group, records: [...group.records.values()]})).sort((a, b) => b.records.length - a.records.length || firstSemester(a.records) - firstSemester(b.records) || compareText(a.side?.sentence, b.side?.sentence) || compareText(a.key, b.key));
    }

    function renderComparisons(records, data, senses) {
      const senseMap = new Map(senses.map(sense => [sense.id, sense]));
      const compared = records.filter(record => record.comparison && contextKey(record.primary, record, senseMap, data.word) !== contextKey(record.comparison, record, senseMap, data.word));
      if (!compared.length) return '';
      const groups = groupRecords(compared, senseMap, data.word, 'comparison');
      return '<details class="lexicon-comparisons"><summary>词义对比</summary>' + groups.map(group => {
        const comparison = group.side, meaning = sideMeaning(comparison, senseMap);
        const items = groupRecords(group.records, senseMap, data.word);
        return '<section class="lexicon-comparison-group" data-comparison-key="' + h(group.key) + '" data-record-ids="' + h(JSON.stringify(group.records.map(record => record.id))) + '"><div class="lexicon-comparison-heading"><p class="lexicon-quote">' + quote(comparison.sentence, {term: comparison.term || data.word.term, aliases: data.word.aliases || []}) + '</p><p class="lexicon-comparison-meaning">' + h(meaning) + '</p></div><div class="table-wrap lexicon-detail-table-wrap"><table class="lexicon-comparison-table"><colgroup><col><col class="lexicon-record-source-column"></colgroup><thead><tr><th scope="col">考查原句</th><th scope="col">考试来源</th></tr></thead><tbody>' + items.map(item => {
          const primary = item.side, primaryMeaning = sideMeaning(primary, senseMap);
          const differentMeaning = normalizedMeaning(primaryMeaning) !== normalizedMeaning(meaning) ? '<p class="lexicon-comparison-difference">' + h(primaryMeaning) + '</p>' : '';
          return '<tr data-record-ids="' + h(JSON.stringify(item.records.map(record => record.id))) + '" data-exam-count="' + h(item.records.length) + '"><td class="lexicon-record-context"><p class="lexicon-quote">' + quote(primary.sentence, {term: primary.term || data.word.term, aliases: data.word.aliases || []}) + '</p>' + differentMeaning + '</td><td class="lexicon-record-source">' + sourceControls(item.records, senses) + '</td></tr>';
        }).join('') + '</tbody></table></div></section>';
      }).join('') + '</details>';
    }

    function renderRecords(data, senses, selectedSenseId) {
      const records = [...new Map((data.records || []).filter(record => !selectedSenseId || record.primary?.senseId === selectedSenseId || record.comparison?.senseId === selectedSenseId).map(record => [record.id, record])).values()];
      if (!records.length) return {count: 0, html: '<p>当前范围无考查记录</p>'};
      const senseMap = new Map(senses.map(sense => [sense.id, sense]));
      const groups = groupRecords(records, senseMap, data.word);
      const html = '<div class="table-wrap lexicon-detail-table-wrap"><table class="lexicon-record-table"><colgroup><col class="lexicon-record-context-column"><col class="lexicon-record-meaning-column"><col class="lexicon-record-source-column"></colgroup><thead><tr><th scope="col">原句</th><th scope="col">语境释义</th><th scope="col">考试来源</th></tr></thead><tbody>' + groups.map(group => {
        const primary = group.side;
        const meaning = contextualMeaning(primary, senseMap);
        return '<tr data-record-id="' + h(group.records[0].id) + '" data-record-ids="' + h(JSON.stringify(group.records.map(record => record.id))) + '" data-exam-count="' + h(group.records.length) + '" data-first-semester="' + h(semesters[firstSemester(group.records)] || '') + '" data-standard-sense="' + h(primary?.senseId || '') + '"><td class="lexicon-record-context"><p class="lexicon-quote">' + quote(primary?.sentence, {term: primary?.term || data.word.term, aliases: data.word.aliases || []}) + '</p></td><td class="lexicon-record-meaning" data-meaning-source="' + h(meaning.source) + '"><p>' + h(meaning.value) + '</p></td><td class="lexicon-record-source">' + sourceControls(group.records, senses) + '</td></tr>';
      }).join('') + '</tbody></table></div>';
      return {count: records.length, html: html + renderComparisons(records, data, senses)};
    }

    function renderDetail(data, settings = {}) {
      if (!data?.word) return empty('词条数据未能加载');
      const word = data.word, stats = data.stats || {}, senses = orderedSenses(data.senses);
      const selectedSenseId = senses.some(sense => sense.id === settings.selectedSenseId) ? settings.selectedSenseId : '';
      const pronunciation = unique([...(word.readings || []), ...(word.pos || [])]).join(' · ');
      const records = renderRecords(data, senses, selectedSenseId), pending = number(stats.pendingSenseExams);
      const activeSense = senses.find(sense => sense.id === selectedSenseId);
      const selection = activeSense ? '<span class="lexicon-active-sense">' + h(activeSense.meaning) + '</span>' : '';
      const clear = activeSense ? senseButton('清除筛选', '', selectedSenseId, 'quiet lexicon-sense-clear') : '';
      const textbookCount = textbookGroups(data, senses, selectedSenseId).reduce((count, group) => count + group[1].length, 0);
      const nav = '<nav class="lexicon-section-nav" aria-label="实词详情定位"><a href="#lexicon-senses" data-lexicon-anchor>标准义项</a><a href="#lexicon-textbook" data-lexicon-anchor>教材迁移</a><a href="#lexicon-records" data-lexicon-anchor>真题记录</a></nav>';
      return '<div class="lexicon-detail" data-word-id="' + h(word.id) + '" data-selected-sense-id="' + h(selectedSenseId) + '">' + nav + '<header class="lexicon-detail-heading"><div class="lexicon-wordline"><h2>' + h(word.term) + '</h2>' + (pronunciation ? '<p>' + h(pronunciation) + '</p>' : '') + '</div><p class="lexicon-frequency"><span>考查 ' + h(number(stats.directExams)) + ' 次</span><span>覆盖 ' + h(number(stats.paperCount)) + ' 份试卷</span><span>已考 ' + h(number(stats.senseCount)) + ' 个义项</span>' + (pending ? '<span>' + h(pending) + ' 次义项待核</span>' : '') + '</p>'+ (data.textbookScope ? '<p class="lexicon-sense-metadata">'+h(root.KQLexiconEngine.textbookScopeLabel(data.textbookScope,'义项'))+'</p>' : '') +'</header><section id="lexicon-senses" class="lexicon-detail-section" aria-label="标准义项"><div class="lexicon-section-heading"><h3>标准义项</h3>' + senseButton('全部义项', '', selectedSenseId, 'quiet lexicon-sense-reset') + '</div>' + renderSenses(data, senses, selectedSenseId) + '</section><section id="lexicon-textbook" class="lexicon-detail-section" aria-label="教材迁移"><div class="lexicon-section-heading"><h3>教材迁移 ' + selection + '<span class="lexicon-section-count">' + h(textbookCount) + ' 例</span></h3>' + clear + '</div>' + renderTextbook(data, senses, selectedSenseId) + '</section><section id="lexicon-records" class="lexicon-detail-section" aria-label="真题考查记录"><div class="lexicon-section-heading"><h3>真题记录 ' + selection + '<span class="lexicon-section-count">' + h(records.count) + ' 条</span></h3>' + clear + '</div>' + records.html + '</section></div>';
    }

    return { renderList, renderDetail, renderRecordSelection };
  }

  const api = { create, version: 'classical-lexicon-view-4' };
  root.KQLexiconView = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
