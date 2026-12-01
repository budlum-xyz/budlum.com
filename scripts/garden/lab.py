#!/usr/bin/env python3
"""Run real Budlum Garden nodes in owned, isolated network namespaces.

No host-network routes or firewall rules are changed. All operator RPC listeners
remain on each namespace's loopback. Only allowlisted observations reach the web
status service. This is separate virtual hosts, NOT separate physical machines.
"""
import argparse
import datetime as dt
import hashlib
import json
import os
from pathlib import Path
import secrets
import signal
import struct
import subprocess
import sys
import threading
import time
import zlib

ROOT = Path(__file__).resolve().parents[2]
RPC_SCRIPT = Path(__file__).with_name('rpc.py')
HOST_IP = '203.0.113.1'
STOP = threading.Event()


def now():
    return dt.datetime.now(dt.timezone.utc).isoformat()


def root(*args, check=True, input_text=None, timeout=30):
    result = subprocess.run(['sudo', '-n', *map(str, args)], input=input_text,
                            text=True, capture_output=True, timeout=timeout)
    if check and result.returncode:
        raise RuntimeError(f'{args[0]} failed: {result.stderr.strip()[:1000]}')
    return result


def atomic_json(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_suffix('.tmp')
    temporary.write_text(json.dumps(value, indent=2) + '\n')
    temporary.replace(path)


def require(condition, message):
    if not condition:
        raise RuntimeError(message)


def until(label, function, timeout=120):
    deadline = time.monotonic() + timeout
    last = 'condition not yet met'
    while time.monotonic() < deadline and not STOP.is_set():
        try:
            value = function()
            if value:
                return value
        except Exception as error:
            last = str(error)
        STOP.wait(0.25)
    raise RuntimeError(f'{label}: {last}')


def sample_png():
    """A genuine deterministic PNG, generated with only the standard library."""
    width, height = 160, 120
    pixels = b''.join(b'\0' + bytes((x * 37 + y * 19 + channel * 67) % 256
                                   for x in range(width) for channel in range(3))
                      for y in range(height))
    def chunk(tag, payload):
        return struct.pack('>I', len(payload)) + tag + payload + struct.pack('>I', zlib.crc32(tag + payload))
    return (b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', width, height, 8, 2, 0, 0, 0))
            + chunk(b'IDAT', zlib.compress(pixels)) + chunk(b'IEND', b''))


class Node:
    def __init__(self, lab, name, role, namespace, address):
        self.lab, self.name, self.role = lab, name, role
        self.namespace, self.address = namespace, address
        self.last_call = 0.0
        self.process = None
        self.folder = lab.directory / name
        self.folder.mkdir(parents=True)
        self.log = None

    def start(self):
        self.log = (self.folder / 'node.log').open('w')
        # Drop root immediately after entering the namespace. The database and
        # node process belong to the invoking user, not to the web service.
        command = ['sudo', '-n', 'ip', 'netns', 'exec', self.namespace,
                   'setpriv', f'--reuid={os.getuid()}', f'--regid={os.getgid()}', '--clear-groups',
                   'env', 'BUDLUM_RPC_AUTH_REQUIRED=0', 'BUDLUM_APTOS_LISTENER=none',
                   'BUDLUM_SOLANA_LISTENER=none', str(self.lab.binary),
                   '--network=devnet', f'--db-path={self.folder / "db"}',
                   '--port=4701', '--rpc-host=127.0.0.1', '--rpc-port=4702',
                   '--rpc-public-listener=127.0.0.1:4702', '--rpc-operator-listener=127.0.0.1:4703',
                   '--metrics-port=4704', '--metrics-listener=127.0.0.1:4704', '--mdns-enabled=false']
        self.process = subprocess.Popen(command, cwd=self.folder, stdin=subprocess.DEVNULL,
                                        stdout=self.log, stderr=subprocess.STDOUT)
        until(f'{self.name} operator readiness', lambda: self.rpc('bud_gardenStatus', []))
        print(f'{self.name}: node ready in {self.namespace}', flush=True)

    def rpc(self, method, params):
        if self.process and self.process.poll() is not None:
            raise RuntimeError(f'{self.name} exited; inspect its local node.log')
        wait = self.last_call + 0.6 - time.monotonic()
        if wait > 0:
            STOP.wait(wait)
        self.last_call = time.monotonic()
        request = json.dumps({'jsonrpc': '2.0', 'id': 1, 'method': method, 'params': params})
        result = root('ip', 'netns', 'exec', self.namespace, '/usr/bin/python3', RPC_SCRIPT,
                      input_text=request, timeout=25)
        response = json.loads(result.stdout)
        if 'error' in response:
            raise RuntimeError(f'{self.name}: {method}: {response["error"]}')
        if 'result' not in response:
            raise RuntimeError(f'{self.name}: {method} returned no result')
        return response['result']

    def garden(self):
        value = self.rpc('bud_gardenStatus', []).get('garden')
        require(isinstance(value, dict), f'{self.name} is not in a Garden')
        return value

    def final(self, tx):
        def probe():
            trace = self.rpc('bud_gardenTrace', [tx])
            return trace if trace.get('stage') == 'final' else None
        return until(f'{self.name} transaction finality', probe)

    def observation(self):
        result = {'name': self.name, 'role': self.role, 'namespace': self.namespace,
                  'address': self.address, 'reachable': False, 'status': 'Unavailable',
                  'height': None, 'peers': None, 'validators': None}
        try:
            garden = self.garden()
            result.update(reachable=True, status=garden['status'], height=garden['height'],
                          peers=garden['connected_peers'], validators=garden['active_validators'])
        except Exception:
            pass
        return result


class Lab:
    def __init__(self, core, state_file):
        self.core = core
        self.binary = core / 'target/debug/budlum-core'
        self.state_file = state_file
        self.run_id = 'bg' + secrets.token_hex(3)
        self.directory = ROOT / '.runtime/labs' / self.run_id
        self.directory.mkdir(parents=True)
        self.host_ns = self.run_id + '-host'
        self.router_ns = [self.run_id + '-r1', self.run_id + '-r2']
        self.validator_ns = [self.run_id + '-v1', self.run_id + '-v2']
        self.created = []
        self.namespace_identities = {}
        self.nodes = []
        self.checks = []
        self.chain_id = None
        self.started_at = now()
        self.revision = subprocess.check_output(['git', '-C', str(core), 'rev-parse', 'HEAD'], text=True).strip()

    def check(self, name, condition, detail):
        self.checks.append({'name': name, 'passed': bool(condition), 'detail': detail})
        print(f'{"PASS" if condition else "FAIL"}: {name}', flush=True)
        require(condition, detail)

    def address(self, namespace, link, address):
        root('ip', '-n', namespace, 'addr', 'add', address, 'dev', link)
        root('ip', '-n', namespace, 'link', 'set', link, 'up')

    def build_network(self):
        require(self.binary.is_file(), 'Compile the real Budlum binary before starting the lab, or pass --verify-first.')
        namespaces = [self.host_ns, *self.router_ns, *self.validator_ns]
        existing = {line.split()[0] for line in root('ip', 'netns', 'list').stdout.splitlines() if line.strip()}
        require(not set(namespaces) & existing, 'A generated namespace name already exists. Nothing was removed.')
        for namespace in namespaces:
            root('ip', 'netns', 'add', namespace)
            self.created.append(namespace)
            root('ip', '-n', namespace, 'link', 'set', 'lo', 'up')
            identity = root('ip', 'netns', 'exec', namespace, 'readlink', '/proc/self/ns/net').stdout.strip()
            self.namespace_identities[namespace] = identity
        root('ip', '-n', self.host_ns, 'addr', 'add', HOST_IP + '/32', 'dev', 'lo')
        for index, (router, validator) in enumerate(zip(self.router_ns, self.validator_ns)):
            n = index + 1
            host_link, router_out = f'h{n}', f'r{n}o'
            router_in, validator_link = f'r{n}i', f'v{n}'
            host_ip, router_ip = f'198.51.100.{4 * index + 1}', f'198.51.100.{4 * index + 2}'
            gateway = f'10.{n}.0.1'
            root('ip', 'link', 'add', host_link, 'netns', self.host_ns,
                 'type', 'veth', 'peer', 'name', router_out, 'netns', router)
            root('ip', 'link', 'add', router_in, 'netns', router,
                 'type', 'veth', 'peer', 'name', validator_link, 'netns', validator)
            self.address(self.host_ns, host_link, host_ip + '/30')
            self.address(router, router_out, router_ip + '/30')
            self.address(router, router_in, gateway + '/24')
            self.address(validator, validator_link, f'10.{n}.0.2/24')
            root('ip', '-n', validator, 'route', 'add', 'default', 'via', gateway)
            root('ip', '-n', router, 'route', 'add', HOST_IP + '/32', 'via', host_ip)
            root('ip', 'netns', 'exec', router, 'sysctl', '-qw', 'net.ipv4.ip_forward=1')
            root('ip', 'netns', 'exec', router, 'iptables', '-t', 'nat', '-A', 'POSTROUTING', '-o', router_out, '-j', 'MASQUERADE')
        self.check('Independent network stacks', len(set(self.namespace_identities.values())) == 5,
                   'The host, two validators and two routers have five distinct kernel network namespace identities.')
        isolated = True
        for index, router in enumerate(self.router_ns):
            isolated &= root('ip', '-n', self.host_ns, 'route', 'get', f'10.{index + 1}.0.2', check=False).returncode != 0
            isolated &= root('ip', '-n', router, 'route', 'get', f'10.{2 - index}.0.2', check=False).returncode != 0
        self.check('Separate NAT networks', isolated,
                   'The host has no route to either private validator. Neither router has a route to the other private network.')
        atomic_json(self.directory / 'topology.json', {
            'runId': self.run_id, 'sourceRevision': self.revision,
            'networkNamespaceIdentities': self.namespace_identities,
            'physicalMachines': 1, 'nodeNetworks': 3, 'natRouters': 2,
        })

    def start_nodes(self):
        for name, role, namespace, address in [
            ('Garden host', 'HOST', self.host_ns, HOST_IP),
            ('Validator one', 'VALIDATOR', self.validator_ns[0], '10.1.0.2'),
            ('Validator two', 'VALIDATOR', self.validator_ns[1], '10.2.0.2'),
        ]:
            node = Node(self, name, role, namespace, address)
            self.nodes.append(node)
            node.start()
        host, first, second = self.nodes
        created = host.rpc('bud_gardenCreate', ['Budlum isolated host lab', 'Host', {
            'listen': f'/ip4/{HOST_IP}/tcp/4800', 'round_ms': 1000,
            'presence_interval_ms': 1000, 'host_timeout_ms': 6000, 'suspend_after_ms': 12000,
        }])
        invite = created['invite']
        self.chain_id = created['garden']['chain_id']
        self.check('Host creation and invite', created['garden']['me']['host'] is True and created['qr'] == invite,
                   'The real Garden service created a host, a chain identity and matching invitation/QR content. The invite is not published to the web service.')
        for index, node in enumerate([first, second]):
            joined = node.rpc('bud_gardenJoin', [invite, f'Validator {index + 1}', {'listen': '/ip4/0.0.0.0/tcp/0'}])
            require(joined['garden']['me']['address'] == '', 'A NAT validator must not announce a public address.')
        until('three active validators', lambda: all(node.garden()['active_validators'] == 3 for node in self.nodes))
        self.check('Admission across separate hosts', all(node.garden()['chain_id'] == self.chain_id for node in self.nodes),
                   'All three independent node processes joined the same Garden chain through the invitation.')
        self.check('Host-only NAT connectivity', all(node.garden()['connected_peers'] == 1 for node in [first, second]),
                   'Each hidden validator connects only to the host. Cross-validator delivery therefore traverses the host.')

    def exercise(self):
        host, first, second = self.nodes
        message = 'A real message from validator one, across an isolated NAT network.'
        published = first.rpc('bud_gardenPublish', ['message', message])
        traces = [node.final(published['tx_id']) for node in self.nodes]
        self.check('Shared transaction finality', all(trace['finality']['needed'] == 3 for trace in traces),
                   'The same message finalized on all three nodes with a three-signature requirement.')
        resolved = second.rpc('bud_gardenResolve', [published['content_id']])
        self.check('Exact message delivery', resolved.get('text') == message,
                   'Validator two resolved exactly the text published by validator one, over the host relay.')
        png = sample_png()
        image = first.rpc('bud_gardenPublish', ['image', png.hex(), 'hex', 'image/png', 'Isolated network test image'])
        second.final(image['tx_id'])
        resolved_image = second.rpc('bud_gardenResolve', [image['content_id']])
        self.check('Exact image delivery', resolved_image.get('hex') == png.hex(),
                   f'A real PNG crossed the NAT-separated network byte-for-byte. SHA-256: {hashlib.sha256(png).hexdigest()}')
        post = 'A post from validator two, received by the host and validator one.'
        published_post = second.rpc('bud_gardenPublish', ['post', post])
        for node in [host, first]:
            node.final(published_post['tx_id'])
            require(node.rpc('bud_gardenResolve', [published_post['content_id']]).get('text') == post,
                    'The reverse-direction post did not arrive unchanged.')
        self.check('Bidirectional post delivery', True,
                   'A post from the other private network finalized and resolved unchanged on both the host and the first validator.')
        feed_counts = [node.rpc('bud_gardenFeed', [10])['total'] for node in self.nodes]
        self.check('Consistent shared feed', feed_counts == [3, 3, 3],
                   'Every host observes the same three finalized publications: message, image and post.')
        atomic_json(self.directory / 'verification.json', {
            'finishedAt': now(), 'sourceRevision': self.revision, 'passed': all(c['passed'] for c in self.checks),
            'checks': self.checks, 'physicalMultiHostVerified': False,
            'topology': 'Separate virtual network hosts on one physical sandbox',
            'binarySha256': hashlib.file_digest(self.binary.open('rb'), 'sha256').hexdigest(),
        })

    def snapshot(self, reason=None):
        hosts = [node.observation() for node in self.nodes] if not reason else []
        active = len(hosts) == 3 and all(host['reachable'] and host['status'] == 'Active' for host in hosts)
        value = {
            'available': active and reason is None, 'startedAt': self.started_at, 'updatedAt': now(),
            'sourceRevision': self.revision, 'chainId': self.chain_id, 'hosts': hosts, 'checks': self.checks,
            'topology': 'Independent Linux network namespaces on one physical sandbox',
        }
        if reason:
            value['reason'] = reason
        atomic_json(self.state_file, value)

    def cleanup(self):
        # The registry contains only successfully created, unpredictable names.
        # Check inode identity before acting; never adopt or delete existing labs.
        for namespace in reversed(self.created):
            current = root('ip', 'netns', 'exec', namespace, 'readlink', '/proc/self/ns/net', check=False).stdout.strip()
            if current != self.namespace_identities.get(namespace):
                continue
            pids = root('ip', 'netns', 'pids', namespace, check=False).stdout.split()
            for pid in pids:
                if pid.isdigit():
                    root('kill', '-TERM', pid, check=False)
        for node in self.nodes:
            if node.process:
                try:
                    node.process.wait(timeout=8)
                except subprocess.TimeoutExpired:
                    pids = root('ip', 'netns', 'pids', node.namespace, check=False).stdout.split()
                    for pid in pids:
                        if pid.isdigit():
                            root('kill', '-KILL', pid, check=False)
                    node.process.wait(timeout=5)
            if node.log:
                node.log.close()
        for namespace in reversed(self.created):
            current = root('ip', 'netns', 'exec', namespace, 'readlink', '/proc/self/ns/net', check=False).stdout.strip()
            if current == self.namespace_identities.get(namespace):
                root('ip', 'netns', 'del', namespace, check=False)
        print('Owned Garden namespaces cleaned up.', flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--core', default='../budlum')
    parser.add_argument('--state-file', default=str(ROOT / '.runtime/garden-state.json'))
    parser.add_argument('--verify-first', action='store_true')
    parser.add_argument('--once', action='store_true', help='exercise the real lab, write evidence, then clean up')
    args = parser.parse_args()
    core = Path(args.core).resolve()
    state_file = Path(args.state_file).resolve()
    if args.verify_first:
        result = subprocess.run([sys.executable, str(Path(__file__).with_name('verify.py')), '--core', str(core)])
        if result.returncode:
            atomic_json(state_file, {'available': False, 'updatedAt': now(), 'hosts': [], 'checks': [],
                                    'reason': 'Upstream Garden verification failed. Inspect the recorded evidence.'})
            return result.returncode
    for signum in [signal.SIGINT, signal.SIGTERM]:
        signal.signal(signum, lambda *_: STOP.set())
    lab = Lab(core, state_file)
    try:
        lab.build_network()
        lab.start_nodes()
        lab.exercise()
        lab.snapshot()
        print('GARDEN LAB READY: real isolated hosts verified; live observations enabled.', flush=True)
        if args.once:
            return 0
        while not STOP.wait(3):
            lab.snapshot()
    except Exception as error:
        print(f'Garden lab failed: {error}', file=sys.stderr, flush=True)
        lab.snapshot('The live lab did not complete successfully. Inspect the local evidence logs.')
        return 1
    finally:
        lab.cleanup()
        lab.snapshot('The Garden lab has stopped. Historical checks are not a live result.')
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
