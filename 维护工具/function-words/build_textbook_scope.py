"""Build a compact derived book/use lookup. Does not change reviewed dictionaries."""
from pathlib import Path
import json,hashlib,argparse,re
def read(p):return json.loads(p.read_text('utf-8-sig'))
def build(site,function_version=None,check_scope=None):
 root=Path(site)/'考情查询';modules={}
 for module,folder in [('kq-classical-lexicon-1','classical-lexicon'),('kq-function-words-1','function-words')]:
  controller=root/'app'/('classical-lexicon-controller.js'if folder=='classical-lexicon'else'function-words-controller.js');version=re.search(r"const version\s*=\s*'([^']+)'",controller.read_text('utf-8'))[1]
  if folder=='function-words'and function_version:version=function_version
  base=root/'data'/folder/version;manifest=read(base/'manifest.json');entries={f['path']:f for f in manifest['files']}
  def checked(relative):
   file=(base/relative).resolve();assert file.is_relative_to(base.resolve()),'来源路径越界';raw=file.read_bytes();entry=entries[relative]
   if len(raw)!=entry['bytes']or hashlib.sha256(raw).hexdigest()!=entry['sha256']:raise ValueError('篇目索引来源数据校验不一致：'+relative)
   return json.loads(raw)
  index=checked(manifest['index']);assert index['schema']==module and index['dataVersion']==version
  words={};works={}
  for word in index['words']:
   detail=checked(manifest['detailTemplate'].replace('{word_id}',word['id']));groups={}
   for rel in detail['textbookRelations']:
    valid=(rel.get('effective')is True)if folder=='function-words'else rel.get('semanticRelation')=='同词同义'and rel.get('status','').startswith('已核（教研')and rel.get('effective')is not False and rel.get('type')!='仅字形相同'
    if not valid:continue
    wid=rel['workId'];works[wid]=rel['title'];groups.setdefault(wid,set()).add(rel['senseId'])
   if groups:words[word['id']]=[[wid,sorted(ids)]for wid,ids in sorted(groups.items())]
  modules[module]=dict(dataVersion=version,works=works,words=words)
 value=dict(schema='kq-textbook-scope-1',modules=modules);raw=json.dumps(value,ensure_ascii=False,separators=(',',':')).encode('utf-8');digest=hashlib.sha256(raw).hexdigest();path='data/textbook-scope/scope-'+digest[:16]+'.json'
 if check_scope is not None:
  target=(root/check_scope).resolve()
  if not target.is_relative_to(root.resolve()) or read(target)!=value:raise ValueError('教材篇目索引与已核同义/同用法关系不一致；禁止把同词异义或无效关系计入篇目查询')
 else:
  target=root/path;target.parent.mkdir(parents=True,exist_ok=True);target.write_bytes(raw)
 return dict(path=path,bytes=len(raw),sha256=digest)
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('--site',type=Path,required=True);p.add_argument('--function-version');a=p.parse_args();print(json.dumps(build(a.site,a.function_version),ensure_ascii=False))
