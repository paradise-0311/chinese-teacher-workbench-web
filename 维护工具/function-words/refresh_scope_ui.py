from pathlib import Path
import re,json,hashlib,gzip,argparse
from build_textbook_scope import build
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def write(p,s):p.parent.mkdir(parents=True,exist_ok=True);p.write_bytes(s.encode('utf-8'))
def refresh(site,out,function_version=None):
 site=Path(site);out=Path(out);A=site/'考情查询/app';tag='textbook-scope-ui-20261204';spec=build(site,function_version)
 for module in ['classical-lexicon','function-words']:
  p=A/(module+'-controller.js');s=p.read_text('utf-8');s=re.sub(r"const uiVersion = '[^']+'",f"const uiVersion = '{tag}'",s)
  if function_version and module=='function-words':s=re.sub(r"const version = '[^']+'",f"const version = '{function_version}'",s)
  declaration='  const textbookScopeSpec='+json.dumps(spec,ensure_ascii=False,separators=(',',':'))+';'
  if 'const textbookScopeSpec='in s:s=re.sub(r'  const textbookScopeSpec=.*?;',lambda m:declaration,s,count=1)
  else:s=s.replace("  const jobs =",declaration+'\n  const jobs =',1)
  if 'await root.KQTextbookScope.attach(index'not in s:
   anchor='      return index;\n    })().catch';assert anchor in s,module
   hook="      await RC4StaticLoader.loadScript('app/lexicon-textbook-scope.js?v="+tag+"', {sha256:'"+sha(A/'lexicon-textbook-scope.js')+"',verify:()=>root.KQTextbookScope?.version==='textbook-scope-1'});\n      await root.KQTextbookScope.attach(index,textbookScopeSpec);\n"
   s=s.replace(anchor,hook+anchor,1)
  else:
   s=re.sub(r"(loadScript\('app/lexicon-textbook-scope.js[^\n]+sha256:')[a-f0-9]+",lambda m:m[1]+sha(A/'lexicon-textbook-scope.js'),s)
  lines=[]
  for line in s.splitlines():
   if 'RC4StaticLoader.loadScript'in line and ('engine.js' in line or 'view.js' in line):
    name=re.search(r'app/([^?]+)',line)[1];digest=sha(A/name);line=line.replace('+ version','+ uiVersion');line=re.sub(r'(classical-lexicon-engine\.js\?v=)[^\x27]+\x27',lambda m:m[1]+tag+"'",line)
    if 'sha256:'in line:line=re.sub(r"sha256:'[a-f0-9]+'",lambda m:"sha256:'"+digest+"'",line)
    else:line=line.replace('{verify:',"{sha256:'"+digest+"',verify:")
   lines.append(line)
  s='\n'.join(lines)+'\n';engine='KQFunctionWordsEngine'if module=='function-words'else'KQLexiconEngine';noun='用法'if module=='function-words'else'义项'
  needle="context.summary.textContent = result.totalWords"
  if needle in s:s=s.replace(needle,"context.summary.textContent = (result.textbookScope ? "+engine+".textbookScopeLabel(result.textbookScope,'"+noun+"')+'：' : '') + result.totalWords")
  write(p,s)
 # Pin both controller scripts and refresh the existing runtime/boot graph.
 p=A/'dynamic-app.js';original=p.read_text('utf-8');app=original
 for name in ['classical-lexicon-controller.js','function-words-controller.js']:
  pattern=r"RC4StaticLoader.loadScript\('app/"+re.escape(name)+r"\?v=[^']+',\s*\{[^}]+\}\)"
  matches=list(re.finditer(pattern,app));assert len(matches)==1,(name,len(matches));old=matches[0][0];namespace='KQLexiconController'if name.startswith('classical')else'KQFunctionWordsController';new="RC4StaticLoader.loadScript('app/"+name+'?v='+sha(A/name)[:16]+"',{sha256:'"+sha(A/name)+"',verify:()=>!!window."+namespace+'})';app=app.replace(old,new)
 write(p,app)
 entry=site/'考情查询/打开考情查询.html';html=entry.read_text('utf-8');bootPath=re.search(r'src="(app/phase-3c-assets/boot-[^"?]+\.js)',html)[1];boot=(site/'考情查询'/bootPath).read_text('utf-8');manifestPath=re.search(r'data/phase-3c/[^\s\x27"?]+/manifest[^\s\x27"?]*\.json',boot)[0];manifest=json.loads((site/'考情查询'/manifestPath).read_text('utf-8'));runtimePath=manifest['runtime']['url'];runtime=(site/'考情查询'/runtimePath).read_text('utf-8');assert original in runtime,'运行时与当前源码不一致，停止发布';raw=runtime.replace(original,app).encode('utf-8');digest=hashlib.sha256(raw).hexdigest();rp='app/phase-3c-assets/runtime-'+digest[:20]+'.js';(site/'考情查询'/rp).write_bytes(raw);manifest['runtime'].update(url=rp,bytes=len(raw),sha256=digest,gzipBytes=len(gzip.compress(raw)));mp=str(Path(manifestPath).with_name('manifest-textbook-scope.json')).replace('\\','/');write(site/'考情查询'/mp,json.dumps(manifest,ensure_ascii=False,separators=(',',':')));boot=boot.replace(manifestPath,mp);boot=re.sub(r'(manifest-textbook-scope\.json)\?ui=[a-f0-9]+',lambda m:m[1]+'?ui='+digest[:12],boot);bh=hashlib.sha256(boot.encode('utf-8')).hexdigest();bp='app/phase-3c-assets/boot-'+bh[:20]+'.js';write(site/'考情查询'/bp,boot);write(entry,html.replace(bootPath,bp));result=dict(scope=spec,runtimePath=rp,bootPath=bp,manifestPath=mp);write(out/'runtime-adapter.json',json.dumps(result,ensure_ascii=False,indent=2));return result
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('--site',type=Path,required=True);p.add_argument('--out',type=Path,required=True);p.add_argument('--function-version');a=p.parse_args();print(json.dumps(refresh(a.site,a.out,a.function_version),ensure_ascii=False))
