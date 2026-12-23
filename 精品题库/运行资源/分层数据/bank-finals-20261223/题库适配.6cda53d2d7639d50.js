(function(root){'use strict';
 const MODULE='基础知识',order=[MODULE,'诗歌鉴赏','文言文阅读','文学类现代文阅读','实用类现代文阅读','综合性学习'];let config;
 const normal=v=>String(v??'').normalize('NFKC').toLocaleLowerCase().replace(/[‐‑‒–—−]/g,'-').replace(/\s+/g,' ').trim();
 const unique=xs=>[...new Set(xs.filter(Boolean))];
 function refs(q,index){return q.sourceOccurrences||[{semester:index.gm[q.groupId].pool}];}
 function basicResult(index,f,records,legacy){
  const all=legacy(index,{...f,module:MODULE,main:'',sub:'',pool:'',theme:'',query:''},records);const matching={};
  const tokens=normal(f.query).split(' ').filter(Boolean),exact=index.qm[f.query]||Object.values(index.qm).find(q=>normal(q.id)===normal(f.query));
  for(const [gid,qs]of Object.entries(all.matching))for(const q of qs){
   if(exact&&q.master!==exact.master)continue;
   if(!refs(q,index).some(s=>(!f.pool||s.semester===f.pool)&&(!f.school||s.school===f.school)&&(!f.stage||s.stage===f.stage)&&(!f.year||String(s.year)===String(f.year))))continue;
   if(f.main&&!q.pointLabels.some(p=>p.primary===f.main)||f.sub&&!q.pointLabels.some(p=>p.name===f.sub&&(!f.main||p.primary===f.main)))continue;
   const text=normal([index.qt[q.id],index.gt[gid],q.id,index.gm[gid].title,...q.pointLabels.flatMap(p=>[p.primary,p.name]),...refs(q,index).flatMap(s=>[s.school,s.stage,s.year,s.semester,s.originalNumber])].join(' '));
   if(!exact&&!tokens.every(t=>text.includes(t)))continue;
   (matching[gid]??=[]).push(q);
  }
  return {...all,matching,groups:index.bank.groups.filter(g=>matching[g.id]?.length),questionCount:Object.values(matching).reduce((n,qs)=>n+qs.length,0),taskCount:Object.values(matching).reduce((n,qs)=>n+qs.length,0)};
 }
 function filter(index,f,records,legacy){
  if(f.module&&f.module!==MODULE)return legacy(index,f,records);
  const basic=basicResult(index,f,records,legacy);if(f.module===MODULE)return basic;
  const original=legacy(index,f,records),matching=Object.fromEntries(Object.entries(original.matching).filter(([gid])=>index.gm[gid].module!==MODULE));Object.assign(matching,basic.matching);
  return {...original,matching,groups:index.bank.groups.filter(g=>matching[g.id]?.length),questionCount:Object.values(matching).reduce((n,qs)=>n+qs.length,0),taskCount:Object.values(matching).reduce((n,qs)=>n+qs.reduce((a,q)=>a+(q.matchedTasks?.length||1),0),0)};
 }
 function facets(index,f,records,legacyFacets,legacyFilter){
  const original=legacyFacets(index,f,records);
  const values=(key,read)=>{const rows=basicResult(index,{...f,query:'',[key]:'',...(key==='main'?{sub:''}:{})},records,legacyFilter);return unique(Object.values(rows.matching).flat().flatMap(q=>read(q))).sort((a,b)=>String(a).localeCompare(String(b),'zh-CN'));};
  if(f.module!==MODULE)return {...original,modules:order.filter(v=>original.modules.includes(v)),schools:[],stages:[],years:[]};
  const availableMains=values('main',q=>q.pointLabels.map(p=>p.primary)),mains=['字音字形','词语运用','语法与病句','语言运用','古诗文积累','文学文化常识'].filter(x=>availableMains.includes(x)),subs=values('sub',q=>q.pointLabels.filter(p=>!f.main||p.primary===f.main).map(p=>p.name));
  const count=(key,values)=>Object.fromEntries(values.map(value=>[value,basicResult(index,{...f,query:'',[key]:value,...(key==='main'?{sub:''}:{})},records,legacyFilter).questionCount]));
  return {...original,modules:order,pools:values('pool',q=>refs(q,index).filter(s=>(!f.school||s.school===f.school)&&(!f.stage||s.stage===f.stage)).map(s=>s.semester)),schools:values('school',q=>refs(q,index).filter(s=>(!f.pool||s.semester===f.pool)&&(!f.stage||s.stage===f.stage)).map(s=>s.school)),stages:values('stage',q=>refs(q,index).filter(s=>(!f.pool||s.semester===f.pool)&&(!f.school||s.school===f.school)).map(s=>s.stage)),years:values('year',q=>refs(q,index).map(s=>String(s.year))),mains,subs,themes:[],mainCounts:count('main',mains),subCounts:count('sub',subs)};
 }
 function status(index,q,rv,legacy){
  if(q.module!==MODULE)return legacy(index,q,rv);
  if(q.restriction||rv[q.id]?.status==='存在问题'||rv[q.master]?.status==='存在问题')return legacy(index,q,rv);
  const a=q.admissionAuthorization;if(a?.authorized&&a.machine&&a.evidence==='通过'&&q.selectionReady&&q.answerSelectionReady&&!q.answerMissing)return {key:'ready',label:'可选用',reason:'机器及原件证据核验通过，用户已授权本批接入；未标记逐题人工终审'};
  return {key:'paused',label:'暂不可选',reason:'本批准入资料或授权不完整'};
 }
 async function exportWord(bank,ids,answers,scope,rv){
  await RC4BankResources.script(config.exportScript.path,config.exportScript,()=>!!root.BasicBankExport);
  return root.BasicBankExport.blob(bank,ids,answers,scope,rv,config);
 }
 root.BasicBank={configure:x=>{config=x;},filter,facets,status,exportWord};
})(window);

window.BasicBank.configure({"exportScript":{"bytes":123951,"gzipBytes":39834,"sha256":"43b3ec87fda694d7037bc3d702b47ed6fd1fef3f76bc1c35315a7dc6d00169aa","path":"运行资源/分层数据/bank-finals-20261223/选题Word导出.43b3ec87fda694d7.js"},"wordPack":{"bytes":38599866,"gzipBytes":35986161,"sha256":"990579c67ef34b72ffaf8312ef23f83ccb5fed663feb106d6e9dd8db80046dd6","path":"运行资源/分层数据/bank-basic-phase31-20261205/基础Word格式.990579c67ef34b72.zip"},"finalPack":{"bytes":1347242,"gzipBytes":1182604,"sha256":"4c8924e84f0e3eda5a600ef2832578b5984b646df73ee07e9d5db93146172c4d","path":"运行资源/分层数据/bank-finals-20261223/期末选题格式.zip"}});