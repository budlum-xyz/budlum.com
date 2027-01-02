#!/usr/bin/env bash
# garden-node as the server of budlum.xyz has it beside itself: it opens the
# month's chain, tells budlum.xyz what everybody may read and nobody else
# anything, declines what would change something, keeps its secret to itself,
# takes away a file that is no place, and ends when it is told to. It meets
# nobody here: whom it is told to ask first is not there.
#
#   garden/tests/node.sh <garden-node>
set -euo pipefail
node="$(realpath "$1")"
home="$(mktemp -d)"
pid=
trap '[ -z "$pid" ] || kill "$pid" 2> /dev/null || true; rm -rf "$home"' EXIT
echo '{"first":["/ip4/203.0.113.9/tcp/4001/p2p/12D3KooWRwcJjzcbrb6qHqhDYPWjhXsz5yQbaL4sCS6LAgjaQdVp"]}' > "$home/meeting.json"

asks() { curl -s -m 10 -o "$home/said" -w '%{http_code}' -H "Origin: ${2:-https://budlum.xyz}" -H 'content-type: application/json' -d "$1" http://127.0.0.1:47613/v1/net; }
need() { if ! eval "$1"; then echo "not so: $1" >&2; cat "$home/said" "$home/log" >&2 || true; exit 1; fi; }

"$node" --dir "$home/node" --places "$home/places" --meeting "$home/meeting.json" > "$home/log" 2>&1 &
pid=$!
for _ in $(seq 120); do
  if [ "$(asks '{"method":"net.status"}' || true)" = 200 ] && [ "$(jq -r '.result.height' "$home/said")" != null ]; then break; fi
  kill -0 "$pid"; sleep 1
done
need '[ "$(asks "{\"method\":\"net.status\"}")" = 200 ]'
need 'jq -e ".result.month | test(\"^20[0-9][0-9]-[01][0-9]\$\")" "$home/said" > /dev/null'
need 'jq -e ".result.door | test(\"^[0-9a-f]{64}\$\")" "$home/said" > /dev/null'
need '[ "$(asks "{\"method\":\"net.wallets\"}")" = 200 ]'
need '[ "$(asks "{\"method\":\"net.ask\",\"params\":{\"asks\":[[\"bud_getBlockByNumber\",[0]],[\"bud_sendRawTransaction\",[\"0x00\"]]]}}")" = 200 ]'
need 'jq -e ".result.answers | (.[0].result.number != null) and (.[1] | has(\"error\"))" "$home/said" > /dev/null'

# Nobody but that page, and nothing but what everybody may read.
need '[ "$(asks "{\"method\":\"net.status\"}" https://example.org)" = 403 ]'
need '[ "$(asks "{\"method\":\"wallet.state\"}")" != 200 ]'
need '[ "$(asks "{\"method\":\"land.pass\",\"params\":{\"places\":[]}}")" != 200 ]'
need '[ "$(stat -c %a "$home/node/secret")" = 600 ]'

# What is none of its places goes away, and it goes on.
echo 'no place' > "$home/places/a.json"
echo '{"whose":"00","at":[1,2],"when":1,"proof":""}' > "$home/places/b.json"
for _ in $(seq 20); do [ -n "$(ls "$home/places")" ] || break; sleep 1; done
need '[ -z "$(ls "$home/places")" ]'
need '[ "$(asks "{\"method\":\"net.status\"}")" = 200 ]'

kill -TERM "$pid"
code=0; wait "$pid" || code=$?
pid=
need "[ $code = 0 ]"
echo 'the node answers budlum.xyz, and nobody else'
