from pathlib import Path
import json,hashlib,shutil,gzip,re
from build_data import R,W,O,SITE,VERSION,read,dump,sha
from business_versions import resolve
import argparse
parser=argparse.ArgumentParser();parser.add_argument('--site',type=Path,default=SITE);parser.add_argument('--out',type=Path,default=O);parser.add_argument('--version',required=True);parser.add_argument('--baseline',type=Path,required=True);args=parser.parse_args();SITE=args.site;O=args.out;VERSION=args.version
# Current published UI: refresh both lexical scope descriptors and runtime references.
if 'const textbookScopeSpec=' in (SITE/'考情查询/app/function-words-controller.js').read_text('utf-8'):
 from refresh_scope_ui import refresh
 for name in ['function-words-engine.js','function-words-view.js']:
  source=R/name
  if source.is_file():(SITE/'考情查询/app'/name).write_bytes(source.read_bytes())
 print(json.dumps(refresh(SITE,O/'checks',VERSION),ensure_ascii=False));raise SystemExit(0)
A=SITE/'考情查询/app';BASE=args.baseline/'考情查询';sourceVersions=resolve(args.baseline);targetVersions=resolve(SITE)
if any(sourceVersions[k]!=targetVersions[k]for k in ['examVersion','lexiconVersion']):raise ValueError('基线和候选业务版本不同，须先对齐基线；禁止旧快照覆盖新业务')
lv=sourceVersions['lexiconVersion']
for f in ['function-words-engine.js','function-words-view.js']:shutil.copy2(R/f,A/f)
c=(BASE/'app/classical-lexicon-controller.js').read_text('utf-8')
if "const version"not in c or "function selectSource("not in c:raise ValueError('未知实词控制器接口，停止适配')
c=re.sub(r"const version\s*=\s*'[^']+'",f"const version = '{VERSION}'",c,count=1);c=re.sub(r"const uiVersion\s*=\s*'[^']+'",f"const uiVersion = '{VERSION}'",c,count=1);c=c.replace("'data/classical-lexicon/'","'data/function-words/'")
c=c.replace('KQLexiconController','KQFunctionWordsController').replace('KQLexiconView','KQFunctionWordsView').replace('KQLexiconEngine','KQFunctionWordsEngine').replace('实词','虚词')
c=c.replace('kq-classical-lexicon-manifest-1','kq-function-word-manifest-1').replace('kq-classical-lexicon-detail-1','kq-function-word-detail-1').replace('kq-classical-lexicon-1','kq-function-words-1')
c=c.replace("'app/classical-lexicon-engine.js?v=' + version", "'app/function-words-engine.js?v=' + version").replace("'app/classical-lexicon-view.js?v=' + uiVersion","'app/function-words-view.js?v=' + uiVersion")
c=c.replace('  let manifest, index, ready;', '  let manifest, index, ready, sharedReady;')
c=c.replace('      loadStyle();','      loadStyle();\n      await RC4StaticLoader.loadScript(\'app/classical-lexicon-engine.js?v=LEXICON_VERSION\', {sha256:\''+sha(A/'classical-lexicon-engine.js')+'\',verify:()=>!!root.KQLexiconEngine});')
c=c.replace('{verify: () => !!root.KQFunctionWordsEngine}',"{sha256:'"+sha(A/'function-words-engine.js')+"',verify: () => !!root.KQFunctionWordsEngine}").replace('{verify: () => !!root.KQFunctionWordsView}',"{sha256:'"+sha(A/'function-words-view.js')+"',verify: () => !!root.KQFunctionWordsView}")
c=c.replace('const pending = jsonFile(path, entry).then(value => {','const pending = jsonFile(path, entry).then(async value => {')
c=c.replace('      cache.set(id, value);', '''      if (!sharedReady) sharedReady=jsonFile(manifest.shared,manifest.files.find(f=>f.path===manifest.shared)).catch(e=>{sharedReady=null;throw e;});
      const shared=await sharedReady;
      for(const relation of value.textbookRelations){relation.sentence=shared.contexts[relation.contextId];relation.edition=shared.textbookWorks[relation.workId]?.source?.currentTextbookVersion||'';}
      cache.set(id, value);''')
c=c.replace("'已考义项数'","'已考用法数'")
c=c.replace('target.innerHTML = view.renderRecordSelection(selected, opened.scope.senses);', '''target.innerHTML = view.renderRecordSelection(selected, opened.scope.senses);
      const comparison=row.querySelector('.function-comparison-selected');
      if(comparison){const wasOpen=!!comparison.querySelector('details')?.open;comparison.innerHTML=view.renderComparison(selected);if(wasOpen&&comparison.querySelector('details'))comparison.querySelector('details').open=true;}''')
c=c.replace('LEXICON_VERSION',lv)
c=c.replace("const wasOpen=!!comparison.querySelector('details')?.open;comparison.innerHTML", "const prior=comparison.querySelector('details');const wasOpen=prior?prior.open:comparison.dataset.evidenceOpen==='true';comparison.dataset.evidenceOpen=String(wasOpen);comparison.innerHTML")
c=c.replace("const shared=await sharedReady;","const shared=await sharedReady;")
c=c.replace("relation.edition=shared.textbookWorks[relation.workId]?.source?.currentTextbookVersion||'';","relation.edition=shared.textbookWorks[relation.workId]?.source?.currentTextbookVersion||'';")
c=c.replace("      row.dataset.recordId = selected.id;", """      const reader=document.getElementById('reader'),content=document.getElementById('detail');
      const scroll={reader:reader.scrollTop,content:content.scrollTop};
      const meaning=row.querySelector('.lexicon-record-meaning');
      if(meaning){const wasOpen=!!meaning.querySelector('details')?.open;meaning.innerHTML=view.renderRecordMeaning(selected);if(meaning.querySelector('details'))meaning.querySelector('details').open=wasOpen;}
      row.dataset.recordId = selected.id;""")
c=c.replace("      bindReaderNavigation();\n    }\n    function record", "      reader.scrollTop=scroll.reader;content.scrollTop=scroll.content;requestAnimationFrame(()=>{reader.scrollTop=scroll.reader;content.scrollTop=scroll.content;});\n      bindReaderNavigation();\n    }\n    function record")
(A/'function-words-controller.js').write_bytes(c.encode('utf-8'))
app=(BASE/'app/dynamic-app.js').read_text('utf-8');original=app
for marker in ["textbook:'文言实词考点查询',implicit:",'async function openLexiconWord(id){','lexiconIndex:()=>lexiconController?.index,']:
 if marker not in app:raise ValueError('未知正式UI接口，停止适配：'+marker)
app=app.replace("textbook:'文言实词考点查询',implicit:","textbook:'文言实词考点查询','function-words':'文言虚词考点查询',implicit:")
app=app.replace('let lexiconController=null,lexiconModuleTask=null,lexiconOpenTicket=0;',"let lexiconController=null,lexiconModuleTask=null,lexiconOpenTicket=0,functionWordsController=null,functionWordsModuleTask=null;\nfunction isLexiconTopic(t=topic){return t==='textbook'||t==='function-words';}\nfunction activeLexicon(t=topic){return t==='function-words'?functionWordsController:lexiconController;}")
app=app.replace("topic==='textbook'",'isLexiconTopic()').replace("t==='textbook'",'isLexiconTopic(t)')
app=app.replace("function isLexiconTopic(t=topic){return isLexiconTopic(t)||t==='function-words';}","function isLexiconTopic(t=topic){return t==='textbook'||t==='function-words';}")
for attr in ['selectedSchools','controls','normalize','render']:
 app=app.replace('lexiconController.'+attr,'activeLexicon().'+attr)
app=app.replace('&&lexiconController?', '&&activeLexicon()?').replace('&&lexiconController)', '&&activeLexicon())').replace('&&lexiconController{', '&&activeLexicon(){').replace('return lexiconController?','return activeLexicon()?')
app=app.replace('&&lexiconController){','&&activeLexicon()){')
app=app.replace('lexiconController.candidates(key,filters)','activeLexicon(t).candidates(key,filters)').replace("p==='topics'&&isLexiconTopic(t)&&activeLexicon()?","p==='topics'&&isLexiconTopic(t)&&activeLexicon(t)?")
app=app.replace('lexiconController?.selectSense','activeLexicon()?.selectSense').replace('lexiconController?.selectSource','activeLexicon()?.selectSource').replace('lexiconController?.record','activeLexicon()?.record')
app=app.replace("'搜索实词、释义、教材篇目或原句'","(topic==='function-words'?'搜索虚词、用法、教材篇目或原句':'搜索实词、释义、教材篇目或原句')")
module="""
async function ensureFunctionWordsModule(){if(!functionWordsModuleTask)functionWordsModuleTask=(async()=>{await RC4StaticLoader.loadScript('app/function-words-controller.js?v=VERSION',{sha256:'DIGEST',verify:()=>!!window.KQFunctionWordsController});await KQFunctionWordsController.ensure();functionWordsController=KQFunctionWordsController.create({h,btn,show,paginate,setExport,summary:$('summary'),getSchoolEntities:()=>schoolEntities});return functionWordsController;})().catch(error=>{functionWordsModuleTask=null;throw error;});return functionWordsModuleTask;}
function ensureActiveLexicon(t=topic){return t==='function-words'?ensureFunctionWordsModule():ensureLexiconModule();}
""".replace('VERSION',VERSION).replace('DIGEST',sha(A/'function-words-controller.js'))
app=app.replace('async function openLexiconWord(id){',module+'\nasync function openLexiconWord(id){')
app=app.replace('try{await ensureLexiconModule();await lexiconController.open(id,','try{const current=await ensureActiveLexicon();await current.open(id,')
app=app.replace('const current=await ensureActiveLexicon();await current.open(id,{...f},()=>ticket===lexiconOpenTicket&&key===JSON.stringify([page,topic,f]));','const current=await ensureActiveLexicon();await current.open(id,{...f},()=>ticket===lexiconOpenTicket&&key===JSON.stringify([page,topic,f]));KQPhase3CStatus.clear();')
app=app.replace("else if(p==='topics'&&isLexiconTopic(t))await ensureLexiconModule();","else if(p==='topics'&&isLexiconTopic(t))await ensureActiveLexicon(t);")
app=app.replace('if(r.questionId&&await KQ_V02_UI.showQuestion(r.questionId))return;',"for(const qid of uniq([r.questionId,...(r.questionIds||[])].filter(Boolean)))if(await KQ_V02_UI.showQuestion(qid))return;")
app=app.replace("if(u){evidenceReader.open(evidenceReader.model.forUnit(u.id));return;}await paperDetail(r.paperId);", "if(u){evidenceReader.open(evidenceReader.model.forUnit(u.id));return;}const group=engine.units.find(u=>u.paper_id===r.paperId&&[].concat(u.group_id||[],u.group_ids||[],u.groupId||[],u.groupIds||[]).includes(r.groupId));if(group){evidenceReader.open(evidenceReader.model.forUnit(group.id));return;}await paperDetail(r.paperId);")
app=app.replace('lexiconIndex:()=>lexiconController?.index,',"functionWordsIndex:()=>functionWordsController?.index,functionWordsSnapshot:()=>functionWordsController?.query(f),showFunctionWords:()=>navigate('topics','function-words'),showFunctionWord:openLexiconWord,lexiconIndex:()=>lexiconController?.index,")
(A/'dynamic-app.js').write_bytes(app.encode('utf-8'))
# Keep the original fact manifest and all real-word files immutable; a local host manifest
# changes only the runtime reference. No business shards are rebuilt.
mp=BASE/sourceVersions['manifest'];manifest=read(mp);runtime=(BASE/manifest['runtime']['url']).read_text('utf-8');assert original in runtime,'不兼容的运行时源码，停止适配'
runtime=runtime.replace(original,app);rb=runtime.encode();rh=hashlib.sha256(rb).hexdigest();runtimePath='app/phase-3c-assets/runtime-'+rh[:20]+'.js';(SITE/'考情查询'/runtimePath).write_bytes(rb)
manifest['runtime']={**manifest['runtime'],'url':runtimePath,'sha256':rh,'bytes':len(rb),'gzipBytes':len(gzip.compress(rb))};newmp=SITE/'考情查询'/Path(sourceVersions['manifest']).with_name('manifest-function-words-phase4.json');dump(newmp,manifest,True)
boot=(BASE/sourceVersions['boot']).read_text('utf-8').replace("topic==='textbook'","(topic==='textbook'||topic==='function-words')")
boot=boot.replace(sourceVersions['manifest'],newmp.relative_to(SITE/'考情查询').as_posix())
boot=re.sub(r'(manifest-function-words-phase4\.json)\?ui=[a-f0-9]+',lambda m:m[1]+'?ui='+rh[:12],boot);bh=hashlib.sha256(boot.encode()).hexdigest();bp='app/phase-3c-assets/boot-'+bh[:20]+'.js';(SITE/'考情查询'/bp).write_bytes(boot.encode('utf-8'))
entry=BASE/'打开考情查询.html';html=entry.read_text('utf-8').replace(sourceVersions['boot'],bp);(SITE/'考情查询/打开考情查询.html').write_bytes(html.encode('utf-8'))
dump(O/'checks/runtime-adapter.json',dict(runtimePath=runtimePath,runtimeSha256=rh,bootPath=bp,bootSha256=bh,hostManifest=str(newmp.relative_to(SITE)),originalFactManifestUntouched=True,realLexiconUntouched=True))
print(json.dumps({'runtime':runtimePath,'boot':bp,'route':'#topics/function-words','controllerBytes':(A/'function-words-controller.js').stat().st_size},ensure_ascii=False))
