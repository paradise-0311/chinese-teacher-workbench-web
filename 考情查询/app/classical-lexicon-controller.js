(function (root) {
  'use strict';
  const version = 'textbook-coverage-20261204';
  const uiVersion = 'textbook-scope-ui-20261204';
  const base = 'data/classical-lexicon/' + version + '/';
  const textbookScopeSpec={"path":"data/textbook-scope/scope-6ca12bd5b20db9bf.json","bytes":63409,"sha256":"6ca12bd5b20db9bf3427e1de3a512821d064e2241758f10abc6dd2530f278f23"};
  const jobs = new Map(), cache = new Map();
  let manifest, index, ready;
  const anchorBindings = new WeakMap();
  let filterViewport, filterFrame = 0;

  function compactFilters() {
    const form = document.querySelector('#searchForm[data-lexicon-filters]');
    if (!form) return;
    const mobile = filterViewport?.matches ?? false;
    const labels = {semester: '学期', stage: '考试阶段', school: '学校', year: '学年', sourceGroup: '命题来源', sourceType: '来源类型', lexiconSort: '排序'};
    const shortLabels = {semester: '全部学期', stage: '全部阶段', year: '全部学年', sourceGroup: '全部来源', sourceType: '全部类型'};
    for (const select of form.querySelectorAll('select[data-filter]')) {
      const key = select.dataset.filter;
      if (labels[key]) select.setAttribute('aria-label', labels[key]);
      const first = select.querySelector('option[value=""]');
      if (first && shortLabels[key]) {
        if (!first.dataset.lexiconFullLabel) first.dataset.lexiconFullLabel = first.textContent;
        const label = mobile ? shortLabels[key] : first.dataset.lexiconFullLabel;
        if (first.textContent !== label) first.textContent = label;
      }
      select.title = select.selectedOptions[0]?.textContent || labels[key] || '';
    }
    const school = form.querySelector('#schoolPicker > summary');
    if (school) school.setAttribute('aria-label', '学校：' + school.textContent.trim());
  }

  function scheduleCompactFilters() {
    if (!filterViewport && root.matchMedia) {
      filterViewport = root.matchMedia('(max-width:899px)');
      filterViewport.addEventListener('change', scheduleCompactFilters);
    }
    if (filterFrame) return;
    filterFrame = requestAnimationFrame(() => { filterFrame = 0; compactFilters(); });
  }

  function bindReaderNavigation() {
    const reader = document.getElementById('reader'), content = document.getElementById('detail');
    if (!reader || !content) return;
    let binding = anchorBindings.get(reader);
    if (!binding) {
      binding = {frame: 0};
      const scroller = () => {
        const style = root.getComputedStyle(content);
        return /(auto|scroll)/.test(style.overflowY) && content.scrollHeight > content.clientHeight ? content : reader;
      };
      const obstruction = scroll => {
        if (scroll === content) return 12;
        const toolbar = reader.querySelector(':scope > .reader-toolbar');
        const height = toolbar?.getBoundingClientRect().height || 0;
        return height + (content.querySelector('.lexicon-section-nav')?.getBoundingClientRect().height || 0) + 12;
      };
      const sync = () => {
        const detail = content.querySelector('.lexicon-detail');
        if (!reader.open || !detail) return;
        const toolbarHeight = reader.querySelector(':scope > .reader-toolbar')?.getBoundingClientRect().height || 0;
        const height = toolbarHeight + 'px';
        if (reader.style.getPropertyValue('--lexicon-reader-toolbar-height') !== height) reader.style.setProperty('--lexicon-reader-toolbar-height', height);
        const scroll = scroller(), threshold = scroll.getBoundingClientRect().top + obstruction(scroll) + 2;
        const anchors = [...detail.querySelectorAll('.lexicon-section-nav a[data-lexicon-anchor]')];
        let current = anchors[0]?.getAttribute('href');
        for (const anchor of anchors) {
          const target = detail.querySelector(anchor.getAttribute('href'));
          if (target && target.getBoundingClientRect().top <= threshold) current = anchor.getAttribute('href');
        }
        for (const anchor of anchors) {
          if (anchor.getAttribute('href') === current) anchor.setAttribute('aria-current', 'location');
          else anchor.removeAttribute('aria-current');
        }
      };
      binding.schedule = () => {
        if (binding.frame) return;
        binding.frame = requestAnimationFrame(() => { binding.frame = 0; sync(); });
      };
      reader.addEventListener('click', event => {
        const anchor = event.target.closest('a[data-lexicon-anchor]');
        const detail = anchor?.closest('.lexicon-detail');
        if (!reader.open || !detail || !content.contains(detail)) return;
        const href = anchor.getAttribute('href') || '';
        if (!/^#lexicon-(senses|textbook|records)$/.test(href)) return;
        event.preventDefault();
        const target = detail.querySelector(href);
        if (!target) return;
        const scroll = scroller();
        scroll.scrollTop = Math.max(0, scroll.scrollTop + target.getBoundingClientRect().top - scroll.getBoundingClientRect().top - obstruction(scroll));
        if (!target.hasAttribute('tabindex')) target.tabIndex = -1;
        target.focus({preventScroll: true});
        binding.schedule();
      });
      reader.addEventListener('scroll', binding.schedule, {passive: true});
      content.addEventListener('scroll', binding.schedule, {passive: true});
      anchorBindings.set(reader, binding);
    }
    binding.schedule();
  }

  async function jsonFile(path, entry) {
    const response = await fetch(new URL(base + path, document.baseURI), {signal: AbortSignal.timeout(25000)});
    if (!response.ok) throw Error('实词数据加载失败（' + response.status + '），请重试。');
    if (!/json/i.test(response.headers.get('content-type') || '')) throw Error('实词数据响应格式不正确，请刷新重试。');
    const bytes = await response.arrayBuffer();
    if (entry) {
      const digest = [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map(x => x.toString(16).padStart(2, '0')).join('');
      if (bytes.byteLength !== entry.bytes || digest !== entry.sha256) throw Error('实词数据版本不一致，请刷新页面重试。');
    }
    const value = JSON.parse(new TextDecoder().decode(bytes));
    if (value.dataVersion !== version) throw Error('实词数据版本不一致，请刷新页面重试。');
    return value;
  }

  function loadStyle() {
    if (document.querySelector('link[data-classical-lexicon]')) return;
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = 'app/classical-lexicon.css?v=' + uiVersion;
    link.dataset.classicalLexicon = 'true';
    document.head.appendChild(link);
  }

  async function ensure() {
    if (!ready) ready = (async () => {
      loadStyle();
      await Promise.all([
        RC4StaticLoader.loadScript('app/classical-lexicon-engine.js?v=' + uiVersion, {sha256:'e5792b7b516ae40265802e7f45e81ebed9928fd6fde05d475686229889932f81',verify: () => !!root.KQLexiconEngine}),
        RC4StaticLoader.loadScript('app/classical-lexicon-view.js?v=' + uiVersion, {sha256:'72fecd6b1e1454cdbbdc18fbd79f72219438488ef86ef7dc0080a532d37c9e9b',verify: () => !!root.KQLexiconView}),
        (async () => { manifest = await jsonFile('manifest.json'); })()
      ]);
      if (manifest.schema !== 'kq-classical-lexicon-manifest-1') throw Error('实词清单格式不正确。');
      index = await jsonFile(manifest.index, manifest.files.find(x => x.path === manifest.index));
      if (index.schema !== 'kq-classical-lexicon-1') throw Error('实词索引格式不正确。');
      await RC4StaticLoader.loadScript('app/lexicon-textbook-scope.js?v=textbook-scope-ui-20261204', {sha256:'abc867debb1cbc1a7f5966d3a672ac674303641c242dc82f8d9dcba163248cb7',verify:()=>root.KQTextbookScope?.version==='textbook-scope-1'});
      await root.KQTextbookScope.attach(index,textbookScopeSpec);
      return index;
    })().catch(error => { ready = null; throw error; });
    return ready;
  }

  async function detail(id) {
    await ensure();
    if (!index.words.some(w => w.id === id)) throw Error('未找到该实词。');
    if (cache.has(id)) return cache.get(id);
    if (jobs.has(id)) return jobs.get(id);
    const path = manifest.detailTemplate.replace('{word_id}', id);
    const entry = manifest.files.find(x => x.path === path);
    if (!entry) throw Error('实词详情未列入当前版本。');
    const pending = jsonFile(path, entry).then(value => {
      if (value.schema !== 'kq-classical-lexicon-detail-1' || value.word.id !== id) throw Error('实词详情格式不正确。');
      cache.set(id, value);
      return value;
    }).finally(() => jobs.delete(id));
    jobs.set(id, pending);
    return pending;
  }

  function create(context) {
    const view = root.KQLexiconView.create(context);
    let opened = null;
    const filters = f => ({...f, query: f.keyword || f.textbookTitle || f.term || ''});
    const query = f => root.KQLexiconEngine.query(index, filters(f), {sort: f.lexiconSort === 'papers' ? 'papers' : 'frequency'});
    const entities = () => context.getSchoolEntities();
    const selectedSchools = f => entities().filter(g => [].concat(f.school || []).some(v => [g.key, g.label, ...g.aliases].includes(v)));
    function normalize(input) {
      const next = {mainOnly: true};
      for (const k of ['semester', 'stage', 'school', 'year', 'sourceGroup', 'sourceType', 'keyword', 'lexiconSort']) {
        if (input[k] && (!Array.isArray(input[k]) || input[k].length)) next[k] = input[k];
      }
      if (!next.keyword && (input.textbookTitle || input.term)) next.keyword = input.textbookTitle || input.term;
      if (next.school) next.school = [...new Set([].concat(next.school).flatMap(value => {
        const group = entities().find(g => [g.key, g.label, ...g.aliases].includes(value));
        return group ? group.aliases : [value];
      }))];
      if (next.year) next.year = Array.isArray(next.year) ? next.year.map(value => String(value).replace(/[—–−－]/g, '-')) : String(next.year).replace(/[—–−－]/g, '-');
      return next;
    }
    function candidates(key, f) {
      const scope = {...f}; delete scope[key];
      const result = query(scope), paperIds = new Set(result.paperIds);
      const papers = index.papers.filter(p => paperIds.has(p.id));
      if (key === 'school') return entities().filter(g => selectedSchools(f).includes(g) || papers.some(p => root.KQLexiconEngine.matchesPaper(p, {school: g})));
      const field = {sourceGroup: 'sourceGroup', sourceType: 'sourceType'}[key] || key;
      const values = [...new Set(papers.map(p => key === 'year' ? p.year.replace(/[—–−－]/g, '-') : p[field]).filter(Boolean))];
      for (const value of [].concat(f[key] || [])) if (!values.includes(value)) values.push(value);
      const sem = ['七上', '七下', '八上', '八下', '九上', '中考'];
      return values.sort((a, b) => key === 'semester' ? sem.indexOf(a) - sem.indexOf(b) : a.localeCompare(b, 'zh-CN', {numeric: true}));
    }
    function controls(f) {
      scheduleCompactFilters();
      return '<label>排序<select id="lexiconSort" data-filter="lexiconSort"><option value="frequency"' + (f.lexiconSort !== 'papers' ? ' selected' : '') + '>考查次数</option><option value="papers"' + (f.lexiconSort === 'papers' ? ' selected' : '') + '>覆盖试卷数</option></select></label>' + context.btn('重置', 'reset', '', 'quiet lexicon-filter-reset');
    }
    function render(f) {
      const result = query(f);
      context.summary.textContent = (result.textbookScope ? KQLexiconEngine.textbookScopeLabel(result.textbookScope,'义项')+'：' : '') + result.totalWords + ' 个实词 · ' + result.totalExams + ' 次考查 · ' + result.totalPapers + ' 份试卷';
      context.setExport(['实词', '考查次数', '覆盖试卷数', '已考义项数'], result.rows.map(w => [w.term, w.directExams, w.paperCount, w.senseCount]));
      return context.paginate(result.rows, rows => view.renderList(rows), 30);
    }
    async function open(id, f, isCurrent) {
      const value = await detail(id);
      if (!isCurrent()) return;
      const scope = root.KQLexiconEngine.scopeDetail(value, index, filters(f));
      opened = {scope, selectedSenseId: ''};
      context.show(view.renderDetail(scope, {selectedSenseId: ''}), value.word.term + ' · 文言实词');
      bindReaderNavigation();
    }
    function selectSense(id) {
      if (!opened || id && !opened.scope.senses.some(s => s.id === id)) return;
      const container = document.getElementById('detail'), reader = document.getElementById('reader');
      if (!container?.querySelector('.lexicon-detail') || !reader?.open) return;
      const scroll = {reader: reader.scrollTop, content: container.scrollTop};
      opened.selectedSenseId = id;
      container.innerHTML = view.renderDetail(opened.scope, {selectedSenseId: id});
      reader.scrollTop = scroll.reader;
      container.scrollTop = scroll.content;
      [...container.querySelectorAll('[data-action="lexicon-sense"]')].find(button => button.dataset.id === id)?.focus({preventScroll: true});
      bindReaderNavigation();
    }
    function selectSource(select) {
      if (!opened || !select?.matches('select[data-action="lexicon-source"]')) return;
      const row = select.closest('tr[data-record-ids]');
      if (!row) return;
      let ids;
      try { ids = JSON.parse(row.dataset.recordIds); } catch { return; }
      const selected = opened.scope.records.find(record => record.id === select.value && ids.includes(record.id));
      const target = row.querySelector('.lexicon-record-selected');
      if (!selected || !target) return;
      // Persist the selected option in the reader's existing HTML history snapshot.
      for (const option of select.options) option.toggleAttribute('selected', option.value === selected.id);
      row.dataset.recordId = selected.id;
      target.innerHTML = view.renderRecordSelection(selected, opened.scope.senses);
      bindReaderNavigation();
    }
    function record(id) {
      for (const value of cache.values()) {
        const found = value.records.find(r => r.id === id);
        if (found) return found;
      }
      return null;
    }
    return {normalize, candidates, selectedSchools, controls, render, open, selectSense, selectSource, record, query,
      scopeDetail: async (id, f) => root.KQLexiconEngine.scopeDetail(await detail(id), index, filters(f)),
      get index() {return index;}};
  }
  root.KQLexiconController = {ensure, create, state: () => ({version, uiVersion, ready: !!index, detailIds: [...cache.keys()]})};
})(window);
