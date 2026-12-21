#!/usr/bin/env bash
# Collects the terminal evidence for Assignment 4, Part B.
# Usage: scripts/evidence.sh <before|after> [base_url]
set -u
PHASE=${1:?before or after}
BASE=${2:-http://localhost:3100}
OUT="evidence/$PHASE"
mkdir -p "$OUT"
WA=+923001234567
ADMIN_PASSWORD=$(grep ^ADMIN_PASSWORD .env.local | cut -d= -f2)

run() { # run <file> <command...>: echo the command, then its output
  local file=$1; shift
  { echo "\$ $*"; eval "$@" 2>&1; echo; } >> "$OUT/$file"
}
rm -f "$OUT"/*.txt

# 1. Security headers
run 01-headers.txt "curl -sI $BASE/ | grep -iv '^date\|^vary\|^etag\|^keep-alive\|^connection'"

# 2. Secrets in the browser bundle and in the page
run 02-secrets.txt "grep -rlo 'sk-demo-AWAAZ[A-Za-z0-9-]*' .next/static | sed 's#.*/static/#.next/static/#'"
run 02-secrets.txt "grep -rho 'sk-demo-AWAAZ[A-Za-z0-9-]*' .next/static | sort -u"
run 02-secrets.txt "curl -s $BASE/ | grep -o 'authToken[^,]*,' | head -1"
run 02-secrets.txt "curl -s $BASE/ | grep -o 'TWILIO\|demo-twilio-auth-token[^\\\\\"]*' | sort -u"

# 3. Input validation
run 03-validation.txt "curl -s -w '\\nHTTP %{http_code}\\n' -X POST $BASE/api/message -H 'Content-Type: application/json' -d '{\"text\": 12345}' | cut -c1-300"
run 03-validation.txt "curl -s -w '\\nHTTP %{http_code}\\n' -X POST $BASE/api/message -H 'Content-Type: application/json' -d '{\"text\": \"chini kitni hai\", \"waId\": {\"\$ne\": null}}' | cut -c1-300"
PID=$(curl -s "$BASE/api/state?waId=%2B923001234567" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const p=JSON.parse(s).products[0];console.log(p?p.id:"")})')
# log in as the owner first (cookie jar), so the PATCH reaches validation
JAR=$(mktemp); curl -s -c "$JAR" -X POST $BASE/api/login -H 'Content-Type: application/json' -d "{\"password\":\"$ADMIN_PASSWORD\"}" > /dev/null
run 03-validation.txt "curl -s -w '\\nHTTP %{http_code}\\n' -b $JAR -H 'Origin: $BASE' -X PATCH $BASE/api/products/$PID -H 'Content-Type: application/json' -d '{\"sale_price\": -50, \"business_id\": \"BIZ-ATTACKER\", \"cost_price\": 0}'"

# 4. Authorization
run 04-authz.txt "curl -s -o /dev/null -w 'no cookie            -> HTTP %{http_code}\\n' $BASE/api/admin/export"
run 04-authz.txt "curl -s -o /dev/null -w 'forged role cookie   -> HTTP %{http_code}\\n' -H 'Cookie: awaaz_role=owner' $BASE/api/admin/export"
run 04-authz.txt "curl -s -o /dev/null -w 'CVE-2025-29927 header -> HTTP %{http_code}\\n' -H 'x-middleware-subrequest: middleware:middleware:middleware:middleware:middleware' $BASE/api/admin/export"
run 04-authz.txt "curl -s -H 'x-middleware-subrequest: middleware:middleware:middleware:middleware:middleware' $BASE/api/admin/export | cut -c1-200"
run 04-authz.txt "curl -s -o /dev/null -w 'PATCH product, no login -> HTTP %{http_code}\\n' -X PATCH $BASE/api/products/$PID -H 'Content-Type: application/json' -d '{\"sale_price\": 1}'"

# 5. Rate limiting: 25 messages in a row
run 05-ratelimit.txt "for i in \$(seq 1 25); do curl -s -o /dev/null -w '%{http_code} ' -X POST $BASE/api/message -H 'Content-Type: application/json' -d '{\"waId\":\"+920000000099\",\"text\":\"chini kitni hai\"}'; done; echo"

# 6. Dependencies
run 06-npm-audit.txt "npm ls next react react-dom 2>/dev/null | tail -n +2"
run 06-npm-audit.txt "npm audit --omit=dev 2>&1 | grep -v '^$' | head -40"

# 7. Verbose errors / info disclosure
run 07-info-disclosure.txt "curl -sI $BASE/ | grep -i 'x-powered-by' || echo '(no X-Powered-By header)'"
run 07-info-disclosure.txt "ls .next/static/chunks/app/*.map 2>/dev/null | head -3 || true; echo \"source maps shipped: \$(find .next/static -name '*.map' | wc -l | tr -d ' ')\""

sed -i "" "s#$JAR#<owner-session-cookie>#g" "$OUT"/*.txt
echo "evidence written to $OUT"
