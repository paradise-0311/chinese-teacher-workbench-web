/* Reuses the formal paper identity and filter engine. Virtual eligibility is explicit. */
(function(root){'use strict';
 const B=root.KQLexiconEngine||(typeof require==='function'?require('./classical-lexicon-engine.js'):null);
 function scopeDetail(detail,index,filters){
  const selected=B.filterRecords(index,filters).filter(r=>r.wordId===detail.word.id),ids=new Set(selected.map(r=>r.id)),stats=B.summarize(selected),validUsages=new Set(stats.senseIds),papers=new Map(index.papers.map(p=>[p.id,p]));
  const book=B.textbookScope(index,filters),scopedIds=new Map(selected.map(r=>[r.id,new Set(r.senseIds)]));
  const records=detail.records.filter(r=>ids.has(r.id)).map(r=>({...r,paper:papers.get(r.paperId),eligibleSides:book?r.eligibleSides.filter(k=>scopedIds.get(r.id).has(r[k]?.senseId)):r.eligibleSides}));
  const senses=detail.senses.filter(s=>validUsages.has(s.id)&&s.usageCategory==='虚词用法').map(s=>({...s,examCount:new Set(records.filter(r=>r.eligibleSides.some(k=>r[k]?.senseId===s.id)).map(r=>r.id)).size})).sort((a,b)=>b.examCount-a.examCount||a.displayName.localeCompare(b.displayName,'zh-CN'));
  const textbookRelations=detail.textbookRelations.filter(r=>r.effective===true&&validUsages.has(r.senseId)&&(!book||book.workIds.includes(r.workId)));
  return {textbookScope:book,word:detail.word,senses,records,textbookRelations,stats:{...stats,textbookRelationCount:textbookRelations.length}};
 }
 const api={...B,scopeDetail};root.KQFunctionWordsEngine=api;if(typeof module==='object'&&module.exports)module.exports=api;
})(typeof window==='undefined'?globalThis:window);
