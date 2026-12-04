"""Web-only intake completion evidence gate."""
import argparse
import json
from sync_workflow import create_plan, validate_report

parser = argparse.ArgumentParser(description='网页版试卷全模块同步计划与验收，不更新离线版')
sub = parser.add_subparsers(dest='command', required=True)
plan = sub.add_parser('sync-plan')
for key in ['app', 'baseline', 'batch', 'out']:
    plan.add_argument('--' + key, required=True)
plan.add_argument('--paper-id', action='append')
check = sub.add_parser('sync-check')
check.add_argument('--app', required=True)
check.add_argument('--report', required=True)
args = parser.parse_args()
if args.command == 'sync-plan':
    result = create_plan(args.app, args.baseline, args.batch, args.out, args.paper_id)
    print(json.dumps({'status': 'pending', 'papers': len(result['paper_ids']),
                      'modules': len(result['modules'])}, ensure_ascii=False))
else:
    print(json.dumps(validate_report(args.report, args.app), ensure_ascii=False))
