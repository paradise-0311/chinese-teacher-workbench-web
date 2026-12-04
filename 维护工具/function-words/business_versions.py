"""Resolve the active, supported web entry. Never guess a directory by date."""
from pathlib import Path
from urllib.parse import unquote,urlsplit
import json,re,hashlib,subprocess,shutil
def read(p):return json.loads(Path(p).read_text('utf-8-sig'))
def sha(p):return hashlib.sha256(Path(p).read_bytes()).hexdigest()
def safe(root,url):
 p=(root/unquote(urlsplit(url).path)).resolve()
 if not p.is_relative_to(root.resolve())or not p.is_file():raise ValueError('入口引用缺失或越界：'+url)
 return p
def resolve(site):
 site=Path(site).resolve();root=site/'考情查询';html=(root/'打开考情查询.html').read_text('utf-8-sig');boots=re.findall(r'src=["\']([^"\']*app/phase-3c-assets/boot-[^"\']+\.js)["\']',html)
 if len(boots)!=1:raise ValueError('未知考情入口结构，停止适配')
 boot=safe(root,boots[0]);text=boot.read_text('utf-8-sig');manifests=set(re.findall(r'data/phase-3c/[^\s\'"?]+/manifest[^\s\'"?]*\.json',text))
 if len(manifests)!=1:raise ValueError('无法唯一解析正式数据清单')
 mp=safe(root,next(iter(manifests)));m=read(mp)
 if m.get('schema')!='kq-layered-1':raise ValueError('不支持的正式考情schema')
 runtime=safe(root,m['runtime']['url'])
 if sha(runtime)!=m['runtime']['sha256']or runtime.stat().st_size!=m['runtime']['bytes']:raise ValueError('运行时SHA/字节不匹配')
 controller=root/'app/classical-lexicon-controller.js';ct=controller.read_text('utf-8-sig');match=re.search(r"const version\s*=\s*'([^']+)'",ct)
 if not match:raise ValueError('未知实词控制器版本结构')
 lv=match[1];lm=safe(root,'data/classical-lexicon/'+lv+'/manifest.json')
 if read(lm).get('dataVersion')!=lv:raise ValueError('实词版本与控制器不一致')
 vm=None;vc=root/'app/function-words-controller.js'
 if vc.exists():
  found=re.search(r"const version\s*=\s*'([^']+)'",vc.read_text('utf-8-sig'));vm=found[1]if found else None
  if vm and not (root/'data/function-words'/vm/'manifest.json').is_file():raise ValueError('现行虚词控制器缺少对应数据版本')
 common=safe(root,m['resources']['common']['url']);entry=m['resources']['common']
 if sha(common)!=entry['sha256']or common.stat().st_size!=entry['bytes']:raise ValueError('正式试卷common数据SHA不一致')
 return dict(schema='function-words-business-adapter-1',site=str(site),examVersion=m['version'],lexiconVersion=lv,functionWordsVersion=vm,boot=boot.relative_to(root).as_posix(),manifest=mp.relative_to(root).as_posix(),runtime=m['runtime']['url'],runtimeSha256=m['runtime']['sha256'],common=common.relative_to(root).as_posix(),filterRules='app/filter-options.js',filterRulesSha256=sha(root/'app/filter-options.js'))
def unpack(value,pool):
 if isinstance(value,dict):
  if set(value)=={'$kq'}:return unpack(pool[value['$kq']],pool)
  return{k:unpack(v,pool)for k,v in value.items()}
 if isinstance(value,list):return[unpack(v,pool)for v in value]
 return value
def formal_papers(site,versions=None):
 site=Path(site).resolve();v=versions or resolve(site);env=read(site/'考情查询'/v['common']);payload=unpack(env['payload'],env.get('pool',[]));raw=payload['facts']['papers']
 if not all(isinstance(p,list)and len(p)==2 and isinstance(p[1],dict)for p in raw):raise ValueError('未知正式试卷实体编码')
 papers=[p[1]for p in raw];m=read(site/'考情查询'/v['manifest'])
 if {p['id']for p in papers}!={p['id']for p in m['papers']}:raise ValueError('正式common试卷身份与manifest不一致')
 return papers
def paper_registry(site,versions=None):
 site=Path(site).resolve();papers=formal_papers(site,versions)
 node=shutil.which('node')
 if not node:
  candidates=list(Path('C:/Program Files/WindowsApps').glob('OpenAI.CodexPrimaryRuntime*/dependencies/node/bin/node.exe'))
  if not candidates:raise ValueError('需Node运行既有正式学校归并逻辑')
  node=str(sorted(candidates)[-1])
 helper=Path(__file__).with_name('paper_identity.cjs');data=subprocess.check_output([node,str(helper),str(site/'考情查询/app/filter-options.js')],input=json.dumps(papers,ensure_ascii=False).encode('utf-8'))
 return json.loads(data)
