"""Add reviewed evidence to a NEW candidate; never rewrite an input or formal site.
Unknown usage IDs and same-paper replacements are rejected for explicit review.
Identical IDs replay idempotently. Historical human decisions remain byte-equivalent.
"""
from pathlib import Path
import argparse,copy,json,hashlib,shutil
import build_data as B

def canonical(x):return json.dumps(x,ensure_ascii=False,sort_keys=True,separators=(',',':'))
def digest(x):return hashlib.sha256(canonical(x).encode()).hexdigest()
def merge(old,new,key,kind,usages):
 out=copy.deepcopy(old);by={x[key]:x for x in old}
 for r in new:
  rid=r[key]
  if rid in by:
   if canonical(by[rid])!=canonical(r):raise ValueError('历史ID修订须单独教研决策，禁止覆盖：'+rid)
   continue
  if r.get('humanConfirmed')or r.get('isUserReviewed'):raise ValueError('导入不能自行授予人工审核状态')
  if not r.get('sourceCollated'):raise ValueError('新增证据未完成语境校对：'+rid)
  required=set(old[0])-{'humanReviewEvidence'}
  if not required.issubset(r):raise ValueError('新增行缺少原始证据字段：'+','.join(sorted(required-set(r))))
  refs=[s.get('usageId')for s in r['sides']]if kind=='exam'else[r.get('usageId')]if kind=='textbook'else[]
  if any(u and u not in usages for u in refs):raise ValueError('未知usageId须先进入待审，不能生效')
  if kind=='exam':
   # A replacement under a new record ID would double count the same paper question.
   option=lambda x:x.get('optionKey')or x.get('sub')or ''
   if any(o['paperId']==r['paperId']and o['independentQuestionKey']==r['independentQuestionKey']and o['term']==r['term']and option(o)==option(r)for o in old):raise ValueError('同卷同小问同选项目标修订不得换ID累计')
   valid={s['sideId']for s in r['sides']if s.get('category')=='虚词用法'and s.get('usageId')in usages and usages[s['usageId']]['usageCategory']=='虚词用法'}
   if r.get('formalEligible')and(not r['eligibleSideIds']or not set(r['eligibleSideIds'])<=valid):raise ValueError('有效侧含非虚词或未知用法')
  by[rid]=copy.deepcopy(r);out.append(by[rid])
 return out

def apply(source,delta,site,out):
 source,site,out=map(lambda p:Path(p).resolve(),[source,site,out]);delta=B.read(Path(delta));assert not out.exists(),'输出必须为新的候选目录'
 assert not source.is_relative_to(out)and not site.is_relative_to(out)and not out.is_relative_to(source)and not out.is_relative_to(site),'输入输出目录不能相互包含'
 usages=B.read(source/'structured/standard-usages.json');U={u['usageId']:u for u in usages};names={'exam':('exam-reviewed.json','recordId'),'textbook':('textbook-reviewed.json','occurrenceId'),'corpus':('corpus-reviewed.json','workId')};merged={}
 # Validate the entire delta before creating output files.
 for k,(f,key)in names.items():merged[k]=merge(B.read(source/'structured'/f),delta.get(k,[]),key,k,U)
 corpusIds={b['workId']for b in merged['corpus']}
 if any(o['workId']not in corpusIds for o in merged['textbook']):raise ValueError('新增教材位置缺少篇目证据')
 versions=B.resolve(site);registry=B.paper_registry(site,versions);paperIds={p['id']for p in registry if p['mainSample']}
 if any(e['formalEligible']and e['paperId']not in paperIds for e in merged['exam']):raise ValueError('须先同步有效正式试卷身份实体')
 sourceHash=digest({**merged,'usages':usages,'businessVersions':versions,'formalPaperIdentities':registry});version='function-words-'+sourceHash[:16]
 out.mkdir(parents=True);snapshot=out/'reviewed-source';(snapshot/'structured').mkdir(parents=True)
 for k,(f,_)in names.items():B.dump(snapshot/'structured'/f,merged[k])
 B.dump(snapshot/'structured/standard-usages.json',usages)
 if (source/'structured/context-ledger.json').exists():shutil.copy2(source/'structured/context-ledger.json',snapshot/'structured/context-ledger.json')
 tested={s['usageId']for e in merged['exam']if e['formalEligible']for s in e['sides']if s['sideId']in e['eligibleSideIds']};links=[]
 for o in merged['textbook']:
  u=U.get(o['usageId'])
  if o.get('effective')and o.get('sourceCollated')and o['usageId']in tested and u and u['usageCategory']=='虚词用法'and o['term']==u['term']:
   links.append(dict(relationId='fw_p2_relation_'+hashlib.sha256((o['usageId']+'|'+o['occurrenceId']).encode()).hexdigest()[:24],term=o['term'],occurrenceId=o['occurrenceId'],examUsageId=o['usageId']))
 # Keep historical relation IDs exactly when the occurrence/use already existed.
 prior={(x['examUsageId'],x['occurrenceId']):x for x in B.read(source/'structured/same-usage-relations.json')}
 links=[prior.get((x['examUsageId'],x['occurrenceId']),x)for x in links];B.dump(snapshot/'structured/same-usage-relations.json',links)
 candidate=out/'site'
 saved=B.P,B.SITE,B.O,B.VERSION
 try:B.P=snapshot;B.SITE=candidate;B.O=out;B.VERSION=version;stats=B.build(False,business_site=site)
 finally:B.P,B.SITE,B.O,B.VERSION=saved
 B.dump(out/'incremental-result.json',dict(version=version,sourceFingerprint=sourceHash,stats=stats,functionWordsDataPatchOnly=True,requiresHostRuntimeRepin=True,humanDecisionsPreserved=True,syntheticFixture=bool(delta.get('syntheticFixture'))))
 return stats

if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('--source',type=Path,required=True);p.add_argument('--delta',type=Path,required=True);p.add_argument('--site',type=Path,required=True);p.add_argument('--out',type=Path,required=True);a=p.parse_args()
 try:print(json.dumps(apply(a.source,a.delta,a.site,a.out),ensure_ascii=False))
 except (ValueError,AssertionError)as e:raise SystemExit('拒绝导入：'+str(e))
