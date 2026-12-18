#!/usr/bin/env python3
"""VM-only sponsor funding. Default dry-run; explicit --apply stops original app.
No app image/config switch. Key remains in /var/lib/ciphex/secrets/staging.
"""
import argparse, importlib.util, os
import re, subprocess
from pathlib import Path

def perform(r, baseline, args, apply):
    try:
        if apply:
            r.compose('stop','--timeout','60','app');r.stopped()
        output=r.compose(*args)
    finally:
        if apply: r.compose('start','app')
    if apply: r.healthy(baseline['containers']['app']['digest'])
    return output

def main():
    p=argparse.ArgumentParser();p.add_argument('--apply',action='store_true');p.add_argument('--amount',default='0.02');p.add_argument('--release-tool',required=True);p.add_argument('--retry-reverted');p.add_argument('--funding-id')
    a=p.parse_args()
    if os.geteuid()!=0: raise SystemExit('Run as root on the deployment VM')
    import decimal
    amount=decimal.Decimal(a.amount)
    if a.funding_id and (not re.fullmatch(r'[a-z][a-z0-9-]{2,47}',a.funding_id) or a.retry_reverted):raise SystemExit('Invalid or conflicting funding id')
    if not amount.is_finite() or not decimal.Decimal('0')<amount<=decimal.Decimal('0.20' if a.funding_id else '0.05'): raise SystemExit('Amount outside allowed range')
    spec=importlib.util.spec_from_file_location('release',a.release_tool);module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module)
    class DiagnosticCommands(module.Commands):
        def run(self, args, output_file=None):
            result=subprocess.run(args,stdout=output_file or subprocess.PIPE,stderr=subprocess.PIPE,check=False)
            if result.returncode:
                markers=re.findall(rb'STAGING_FAILURE:([A-Z_]+)',result.stderr)
                if markers: print('STAGING_FAILURE:'+markers[-1].decode())
                raise module.ReleaseError('Command failed with exit '+str(result.returncode))
            return '' if output_file else result.stdout.decode().strip()
    r=module.Release(commands=DiagnosticCommands());baseline=r.preflight()
    if not baseline['containers']['app']['running'] or baseline['containers']['app']['health']!='healthy': raise SystemExit('Healthy baseline required')
    staging=Path('/var/lib/ciphex/secrets/staging')
    if staging.is_symlink(): raise SystemExit('Symlink forbidden')
    staging.mkdir(mode=0o700,exist_ok=True);os.chmod(staging,0o700);os.chown(staging,1000,1000)
    source=Path(__file__).resolve().parent
    args=['run','--rm','--no-deps','-T','--entrypoint','node','-v',str(staging)+':/staging','-v',str(source)+':/probe:ro']
    if a.apply: args+=['-e','CIPHEX_STAGING_EXCLUSIVE=1']
    args+=['app','/probe/fund.mjs','--init','--amount='+str(amount)]
    if a.funding_id:args+=['--funding-id='+a.funding_id]
    if a.retry_reverted:
        if not re.fullmatch(r'0x[0-9a-fA-F]{64}',a.retry_reverted):raise SystemExit('Invalid reverted hash')
        args+=['--retry-reverted='+a.retry_reverted]
    if a.apply: args+=['--apply']
    with open('/run/ciphex-release.lock','a') as lock:
        import fcntl
        fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
        print(perform(r,baseline,args,a.apply))

if __name__=='__main__':
    try: main()
    except Exception: raise SystemExit('Staging preparation stopped; original app restart was attempted when applicable. Inspect restricted operator state before retry.')
