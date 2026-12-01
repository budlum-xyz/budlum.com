#!/usr/bin/env python3
"""One bounded RPC call from inside an owned lab network namespace.

The destination is fixed to namespace-local loopback. JSON arrives on stdin so
invite material is not placed in process arguments or shell history.
"""
import argparse
import json
import sys
import urllib.request


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--port', type=int, default=4703)
    parser.add_argument('--timeout', type=float, default=15)
    args = parser.parse_args()
    if not 1 <= args.port <= 65535:
        parser.error('invalid port')
    data = sys.stdin.buffer.read(1_000_001)
    if len(data) > 1_000_000:
        raise ValueError('RPC body exceeds the lab limit')
    json.loads(data)
    request = urllib.request.Request(
        f'http://127.0.0.1:{args.port}/', data=data,
        headers={'Content-Type': 'application/json'}, method='POST',
    )
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    with opener.open(request, timeout=args.timeout) as response:
        answer = response.read(2_000_001)
    if len(answer) > 2_000_000:
        raise ValueError('RPC response exceeds the lab limit')
    sys.stdout.buffer.write(answer)


if __name__ == '__main__':
    main()
