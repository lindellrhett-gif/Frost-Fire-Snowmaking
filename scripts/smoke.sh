#!/usr/bin/env bash
# Local end-to-end check: fresh local DB, start the API, sync a check and a gun move twice (replay), read it back.
set -euo pipefail
cd "$(dirname "$0")/.."
[ -f .dev.vars ] || cp .dev.vars.example .dev.vars
rm -rf .wrangler/state
npx wrangler d1 migrations apply frost-fire-snowmaking --local >/dev/null
npx wrangler pages dev public --port 8799 >/tmp/ffs-smoke.log 2>&1 & PID=$!
trap 'kill $PID' EXIT
for i in $(seq 1 30); do curl -sf localhost:8799/api/state >/dev/null && break; sleep 1; done
BODY='{"ops":[{"path":"log/csmoke","data":{"t":1766050000000,"kind":"check","hid":"h-new-26","hydrant":"H-26","status":"running","stage":"2"}},{"path":"guns/gsmoke","data":{"name":"Gun 9","x":0.5,"y":0.5,"hydrant":"h-new-26","moved":1}}]}'
curl -sf -X POST localhost:8799/api/sync -H 'content-type: application/json' -d "$BODY" >/dev/null
OUT=$(curl -sf -X POST localhost:8799/api/sync -H 'content-type: application/json' -d "$BODY")
echo "$OUT" | node -e '
let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const d=JSON.parse(s);
const ok=d.hydrants.length===33&&d.log.filter(l=>l.id==="csmoke").length===1&&d.guns.some(g=>g.id==="gsmoke"&&g.hydrant==="h-new-26");
console.log(ok?"smoke test passed":"smoke test FAILED");process.exit(ok?0:1)})'
