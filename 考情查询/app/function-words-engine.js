/* Reuses the formal paper identity and filter engine. Virtual eligibility is explicit. */
(function(root){'use strict';
 const B=root.KQLexiconEngine||(typeof require==='function'?require('./classical-lexicon-engine.js'):null);
 function scopeDetail(detail,index,filters){
  const selected=B.filterRecords(index,filters).filter(r=>r.wordId===detail.word.id),ids=new Set(selected.map(r=>r.id)),stats=B.summarize(selected),validUsages=new Set(stats.senseIds),papers=new Map(index.papers.map(p=>[p.id,p]));
  const records=detail.records.filter(r=>ids.has(r.id)).map(r=>({...r,paper:papers.get(r.paperId)}));
  const senses=detail.senses.filter(s=>validUsages.has(s.id)&&s.usageCategory==='虚词用法').map(s=>({...s,examCount:new Set(records.filter(r=>r.eligibleSides.some(k=>r[k]?.senseId===s.id)).map(r=>r.id)).size})).sort((a,b)=>b.examCount-a.examCount||a.displayName.localeCompare(b.displayName,'zh-CN'));
  const textbookRelations=detail.textbookRelations.filter(r=>r.effective===true&&validUsages.has(r.senseId));
  return {word:detail.word,senses,records,textbookRelations,stats:{...stats,textbookRelationCount:textbookRelations.length}};
 }
 const api={...B,scopeDetail};root.KQFunctionWordsEngine=api;if(typeof module==='object'&&module.exports)module.exports=api;
})(typeof window==='undefined'?globalThis:window);
