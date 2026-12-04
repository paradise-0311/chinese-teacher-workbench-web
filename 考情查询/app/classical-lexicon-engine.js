/* Pure data operations shared by the existing exam UI and local acceptance tests. */
(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.KQLexiconEngine = api;
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this), function () {
  'use strict';
  function unique(values) { return Array.from(new Set(values.filter(function (x) { return x !== null && x !== undefined && x !== ''; }))); }
  function normalized(value) { return String(value === null || value === undefined ? '' : value).normalize('NFKC').toLocaleLowerCase().trim(); }
  function identity(value) { return normalized(value).replace(/[\s（）()·—‐-]/g, ''); }
  function values(value) {
    if (Array.isArray(value)) return unique(value.flatMap(values));
    if (value && typeof value === 'object') return unique(['key', 'value', 'id', 'label'].flatMap(function (k) { return values(value[k]); }).concat(values(value.aliases)));
    var v = normalized(value);
    if (!v || /^(all|any|全部|所有|不限|全部学期|全部阶段|全部学校|全部学年|全部来源)$/.test(v)) return [];
    return [v];
  }
  function intersects(requested, candidates) {
    var need = values(requested).map(identity);
    if (!need.length) return true;
    var have = new Set(values(candidates).map(identity));
    return need.some(function (v) { return have.has(v); });
  }
  function normalizeFilters(filters) {
    filters = filters || {};
    return { query: normalized(filters.query !== undefined ? filters.query : filters.q),
      semester: filters.semester || '', stage: filters.stage || filters.examStage || '', school: filters.school || '',
      year: filters.year || '', source: filters.sourceType || filters.source || '', sourceGroup: filters.sourceGroup || '' };
  }
  function matchesPaper(paper, filters) {
    if (!paper) return false;
    var f = normalizeFilters(filters);
    return intersects(f.semester, paper.semester) && intersects(f.stage, paper.stage) && intersects(f.year, paper.year) &&
      intersects(f.school, [paper.schoolId, paper.schoolName, paper.school].concat(paper.schoolAliases || [], paper.filterSchoolIds || [], paper.filterSourceIds || [])) &&
      intersects(f.source, [paper.sourceType, paper.sourceGroup].concat(paper.filterSourceIds || [])) &&
      intersects(f.sourceGroup, [paper.sourceGroup].concat(paper.filterSourceIds || []));
  }
  function contains(text, tokens) { var haystack = normalized(text); return tokens.every(function (token) { return haystack.indexOf(token) >= 0; }); }
  function textbookScope(index, filters) {
    var query=normalizeFilters(filters).query, map=index.textbookScope;
    if(!query||!map||(index.words||[]).some(w=>[w.term].concat(w.aliases||[]).some(v=>normalized(v)===query)))return null;
    var titleKey=v=>normalized(v).replace(/[《》〈〉\s，,]/g,''),key=titleKey(query);
    if(!key)return null;
    var workIds=Object.keys(map.works).filter(id=>key.length===1?titleKey(map.works[id])===key:titleKey(map.works[id]).includes(key));
    if(!workIds.length)return null;
    var chosen=new Set(workIds),senses=new Map();
    for(var [wordId,rows]of Object.entries(map.words)){var ids=unique(rows.filter(([id])=>chosen.has(id)).flatMap(([,ids])=>ids));if(ids.length)senses.set(wordId,new Set(ids));}
    return {workIds, titles:unique(workIds.map(id=>map.works[id])), senses};
  }
  function textbookScopeLabel(scope,noun){return scope?scope.titles.map(t=>'《'+t.replace(/[《》]/g,'')+'》').join('、')+'相关'+(noun||'用法'):'';}
  function filterRecords(index, filters) {
    var f = normalizeFilters(filters), papers = new Map((index.papers || []).map(function (p) { return [p.id, p]; }));
    var words = new Map((index.words || []).map(function (w) { return [w.id, w]; }));
    var seen = new Set();
    var scoped = (index.records || []).filter(function (r) {
      if (seen.has(r.id) || !matchesPaper(papers.get(r.paperId), f)) return false;
      seen.add(r.id); return true;
    });
    var book=textbookScope(index,filters);
    if(book)return scoped.flatMap(function(r){var allowed=book.senses.get(r.wordId);if(!allowed)return[];var senseIds=(r.senseIds||[]).filter(id=>allowed.has(id));return senseIds.length?[Object.assign({},r,{senseIds:senseIds,usageIds:(r.usageIds||senseIds).filter(id=>allowed.has(id))})]:[];});
    if (!f.query) return scoped;
    var exact = new Set((index.words || []).filter(function (w) { return [w.term].concat(w.aliases || []).some(function (v) { return normalized(v) === f.query; }); }).map(function (w) { return w.id; }));
    if (exact.size) return scoped.filter(function (r) { return exact.has(r.wordId); });
    var tokens = f.query.split(/\s+/).filter(Boolean);
    return scoped.filter(function (r) {
      var w = words.get(r.wordId) || {};
      // Canonical glossary/textbook search is word-level; original-sentence
      // matches are scoped to the actual exam records selected above.
      return contains(w.lexicalSearchText === undefined ? w.searchText : w.lexicalSearchText, tokens) || contains(r.searchText, tokens);
    });
  }
  function summarize(records) {
    var seen = new Map();
    (records || []).forEach(function (r) { if (!seen.has(r.id)) seen.set(r.id, r); });
    var rs = Array.from(seen.values());
    return { directExams: rs.length, paperCount: new Set(rs.map(function (r) { return r.paperId; })).size,
      senseCount: new Set(rs.flatMap(function (r) { return r.senseIds || []; })).size,
      pendingSenseExams: rs.filter(function (r) { return r.pendingSense; }).length,
      originalQuestionCount: new Set(rs.map(function (r) { return JSON.stringify([r.paperId, r.number]); })).size,
      recordIds: rs.map(function (r) { return r.id; }), paperIds: unique(rs.map(function (r) { return r.paperId; })),
      senseIds: unique(rs.flatMap(function (r) { return r.senseIds || []; })) };
  }
  function query(index, filters, options) {
    options = options || {};
    var records = filterRecords(index, filters), byWord = new Map();
    records.forEach(function (r) { if (!byWord.has(r.wordId)) byWord.set(r.wordId, []); byWord.get(r.wordId).push(r); });
    var rows = (index.words || []).filter(function (w) { return byWord.has(w.id); }).map(function (w) { return Object.assign({}, w, summarize(byWord.get(w.id))); });
    var sort = options.sort || (filters || {}).sort || 'frequency';
    rows.sort(function (a, b) {
      var difference = sort === 'papers' || sort === 'paperCount' ? b.paperCount - a.paperCount || b.directExams - a.directExams : b.directExams - a.directExams || b.paperCount - a.paperCount;
      return difference || a.term.localeCompare(b.term, 'zh-CN');
    });
    var stats = summarize(records);
    return { rows: rows, records: records, recordIds: stats.recordIds, paperIds: stats.paperIds,
      totalWords: rows.length, totalExams: stats.directExams, totalPapers: stats.paperCount, textbookScope: textbookScope(index,filters), filters: normalizeFilters(filters) };
  }
  function scopeDetail(detail, index, filters) {
    var selected = filterRecords(index, filters).filter(function (r) { return r.wordId === detail.word.id; });
    var stats = summarize(selected), recordIds = new Set(stats.recordIds), senseIds = new Set(stats.senseIds);
    var papers = new Map((index.papers || []).map(function (p) { return [p.id, p]; })),book=textbookScope(index,filters),scopedIds=new Map(selected.map(r=>[r.id,new Set(r.senseIds)]));
    var records = (detail.records || []).filter(function (r) { return recordIds.has(r.id); }).map(function (r) { return Object.assign({}, r, { paper: papers.get(r.paperId) || null, eligibleSides:book?(r.eligibleSides||[]).filter(k=>scopedIds.get(r.id).has(r[k]?.senseId)):r.eligibleSides }); });
    var senses = (detail.senses || []).filter(function (s) { return senseIds.has(s.id); }).map(function (s) {
      var ids = new Set(), contexts = [];
      records.forEach(function (r) { (r.eligibleSides || []).forEach(function (side) {
        var x = r[side];
        if (x && x.senseId === s.id) { ids.add(r.id); if (x.sentence) contexts.push(x.sentence); }
      }); });
      return Object.assign({}, s, { examCount: ids.size, contexts: unique(contexts) });
    });
    var seenRelations = new Set();
    var textbookRelations = (detail.textbookRelations || []).filter(function (r) {
      if (book&&!book.workIds.includes(r.workId))return false;
      if (!senseIds.has(r.senseId) || r.effective === false || !/^已核（教研/.test(r.status || '') || r.type === '仅字形相同' || seenRelations.has(r.id)) return false;
      seenRelations.add(r.id); return true;
    });
    stats.textbookRelationCount = textbookRelations.length;
    stats.strictSameMeaningRelations = textbookRelations.filter(function (r) { return r.semanticRelation === '同词同义'; }).length;
    stats.strictSameMeaningWorks = new Set(textbookRelations.filter(function (r) { return r.semanticRelation === '同词同义'; }).map(function (r) { return r.workId; })).size;
    return { textbookScope:book, word: detail.word, senses: senses, textbookRelations: textbookRelations, records: records, stats: stats };
  }
  return { textbookScope:textbookScope, textbookScopeLabel:textbookScopeLabel, normalizeFilters: normalizeFilters, matchesPaper: matchesPaper, filterRecords: filterRecords, summarize: summarize, query: query, scopeDetail: scopeDetail };
});
