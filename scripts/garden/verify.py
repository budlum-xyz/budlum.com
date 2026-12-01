#!/usr/bin/env python3
"""Run the unchanged upstream Garden acceptance tests and retain their outcomes."""
import argparse
import datetime as dt
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import time

ROOT = Path(__file__).resolve().parents[2]


def timestamp():
    return dt.datetime.now(dt.timezone.utc).isoformat()


def run(args):
    core = Path(args.core).resolve()
    output = Path(args.output).resolve()
    output.mkdir(parents=True, exist_ok=True)
    if not (core / 'src/garden/mod.rs').is_file():
        raise RuntimeError('The supplied checkout does not contain Budlum Garden.')
    env = os.environ.copy()
    env.setdefault('CARGO_BUILD_JOBS', '1')
    env.setdefault('CARGO_PROFILE_DEV_DEBUG', '0')
    env.setdefault('CARGO_PROFILE_TEST_DEBUG', '0')
    env.setdefault('CARGO_INCREMENTAL', '0')
    cargo = shutil.which('cargo', path=env.get('PATH'))
    if not cargo:
        raise RuntimeError('Install the Rust toolchain pinned by the Budlum checkout first.')
    revision = subprocess.check_output(['git', '-C', str(core), 'rev-parse', 'HEAD'], text=True).strip()
    dirty = subprocess.check_output(['git', '-C', str(core), 'status', '--porcelain', '--untracked-files=no'], text=True).strip()
    if dirty:
        raise RuntimeError('The core checkout has tracked changes. Verification requires an identified, unchanged revision.')
    namespaces = subprocess.check_output(['ip', 'netns', 'list'], text=True)
    existing = {line.split()[0] for line in namespaces.splitlines() if line.strip()}
    reserved = {'gdn-host', 'gdn-nat1', 'gdn-nat2', 'gdn-val1', 'gdn-val2'}
    if existing & reserved:
        raise RuntimeError('Upstream test namespace names already exist. Refusing to let its cleanup remove them.')
    subprocess.run(['sudo', '-n', 'true'], check=True)
    report = {
        'startedAt': timestamp(), 'sourceRepository': 'https://github.com/budlum-xyz/budlum',
        'sourceRevision': revision, 'sourceUnmodified': True,
        'scope': 'Real node processes; separate network namespaces with two independent NAT routers on one physical Linux machine.',
        'physicalMultiHostVerified': False, 'runs': [], 'passed': False,
    }
    report_path = output / 'garden-verification.json'
    report_path.write_text(json.dumps(report, indent=2) + '\n')
    commands = [('build', [cargo, 'test', '--locked', '--test', 'garden_scenario', '--test', 'garden_nat', '--no-run'])]
    if not args.build_only:
        commands += [
            ('garden-scenario', [cargo, 'test', '--locked', '--test', 'garden_scenario', '--', '--test-threads=1', '--nocapture']),
            ('garden-nat', [cargo, 'test', '--locked', '--test', 'garden_nat', '--', '--test-threads=1', '--nocapture']),
        ]
    for name, command in commands:
        logfile = output / (name + '.log')
        print(f'[{timestamp()}] Starting {name}', flush=True)
        started = time.monotonic()
        with logfile.open('w') as log:
            process = subprocess.Popen(command, cwd=core, env=env, stdout=log, stderr=subprocess.STDOUT)
            try:
                code = process.wait(timeout=args.timeout)
            except subprocess.TimeoutExpired:
                process.terminate()
                try:
                    process.wait(timeout=30)
                except subprocess.TimeoutExpired:
                    process.kill(); process.wait()
                code = 124
        content = logfile.read_text(errors='replace')
        summary = re.findall(r'test result: (\w+)\. (\d+) passed; (\d+) failed; (\d+) ignored;', content)
        entry = {
            'name': name, 'command': command, 'exitCode': code,
            'seconds': round(time.monotonic() - started, 2), 'log': logfile.name,
            'logSha256': hashlib.sha256(logfile.read_bytes()).hexdigest(),
            'summaries': [{'result': s[0], 'passed': int(s[1]), 'failed': int(s[2]), 'ignored': int(s[3])} for s in summary],
        }
        if name != 'build' and code == 0 and (not summary or not any(int(s[1]) > 0 for s in summary)):
            entry['exitCode'] = code = 1
            entry['error'] = 'No non-empty passing test summary was found.'
        report['runs'].append(entry)
        report['updatedAt'] = timestamp()
        report_path.write_text(json.dumps(report, indent=2) + '\n')
        print(f'{name}: exit={code}, duration={entry["seconds"]}s', flush=True)
        print('\n'.join(content.splitlines()[-24:]), flush=True)
        if code:
            return code
    binary = core / 'target/debug/budlum-core'
    if binary.exists():
        report['binarySha256'] = hashlib.file_digest(binary.open('rb'), 'sha256').hexdigest()
    report['finishedAt'] = timestamp()
    report['passed'] = not args.build_only
    report['buildPassed'] = True
    report_path.write_text(json.dumps(report, indent=2) + '\n')
    print('Garden verification completed.' if report['passed'] else 'Garden test binaries compiled; tests were not run.', flush=True)
    return 0


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--core', default='../budlum')
    parser.add_argument('--output', default=str(ROOT / '.runtime/evidence'))
    parser.add_argument('--build-only', action='store_true')
    parser.add_argument('--timeout', type=int, default=3600)
    args = parser.parse_args()
    try:
        return run(args)
    except Exception as error:
        print(f'Garden verification could not complete: {error}', file=sys.stderr)
        return 1


if __name__ == '__main__':
    raise SystemExit(main())
