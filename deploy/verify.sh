#!/usr/bin/env bash
# Samoon — check that HTTPS, cookies and CSRF really work on this server.
#
#   verify.sh [domain-or-ip]      (default: DOMAIN in /opt/samoon/.env)
#
# Run by install.sh and `samoon update` after deploying, and by `samoon verify`.
# Read-only and safe to repeat: it reads the running configuration and makes
# one GET and one POST to /admin/login/ with INVALID credentials (no real
# sign-in), and one GET of a QR code that does not exist. It never prints CSRF tokens, cookie values or secrets.
# Exit code: 0 = all checks passed, 1 = something failed (details above).
set -uo pipefail

INSTALL_DIR="${INSTALL_DIR:-/opt/samoon}"
ENV_FILE="${INSTALL_DIR}/.env"
WEB="${WEB_CONTAINER:-smartrestaurant-web}"
WEB2="${WEB2_CONTAINER:-smartrestaurant-web2}"
NGINX="${NGINX_CONTAINER:-samoon-nginx}"

ADDR="${1:-}"
[ -n "$ADDR" ] || ADDR="$(grep '^DOMAIN=' "$ENV_FILE" 2>/dev/null | cut -d= -f2- || true)"
[ -n "$ADDR" ] && [ "$ADDR" != "CHANGE_ME" ] || { echo "verify: no address (pass one, or set DOMAIN in ${ENV_FILE})" >&2; exit 1; }

FAILS=0
pass() { printf '  \033[32mPASS\033[0m  %s\n' "$*"; }
fail() { printf '  \033[31mFAIL\033[0m  %s\n' "$*"; FAILS=$((FAILS + 1)); }
section() { printf '\n\033[1m%s\033[0m\n' "$*"; }

# A bare IP can only have a self-signed certificate: curl must not verify it.
CURL=(curl -sS --max-time 20)
if [[ "$ADDR" =~ ^[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+$ ]]; then
  CURL+=(-k); IS_IP=1
else
  IS_IP=0
fi

WORK="$(mktemp -d)"; trap 'rm -rf "$WORK"' EXIT
JAR="$WORK/jar"

section "Django settings in the running container (${WEB})"
if docker ps --format '{{.Names}}' | grep -qx "$WEB"; then
  dj_domain=""; [ "$IS_IP" = 1 ] || dj_domain="$ADDR"
  if out="$(docker exec "$WEB" python manage.py samoon_check ${dj_domain:+--domain "$dj_domain"} 2>&1)"; then
    printf '%s\n' "$out" | sed 's/^/    /'
  else
    printf '%s\n' "$out" | sed 's/^/    /'
    fail "Django security checks (see FAIL lines above)"
  fi
  # Two instances share the work (backend-rollout.sh). An unknown extra one,
  # e.g. left over from an old install, would answer with old code.
  extra="$(docker ps --format '{{.Names}}' | grep -E '^smartrestaurant-web' | grep -vxE "${WEB}|${WEB2}" | tr '\n' ' ' || true)"
  [ -z "$extra" ] && pass "no unknown Django web container" || fail "unexpected Django web container: ${extra}"
  for c in "$WEB" "$WEB2"; do
    h="$(docker inspect -f '{{.State.Health.Status}}' "$c" 2>/dev/null || echo missing)"
    case "$h" in
      healthy) pass "${c} is healthy" ;;
      # Works on one instance, only without spare: happens once, on the update
      # that brings the second instance (it still runs the old samoon command).
      missing) printf '  \033[33mNOTE\033[0m  %s is not running: run "samoon update backend" once more to start it\n' "$c" ;;
      *) fail "${c} is ${h}" ;;
    esac
  done
else
  fail "container ${WEB} is not running"
fi

section "nginx (${NGINX})"
if docker ps --format '{{.Names}}' | grep -qx "$NGINX"; then
  if docker exec "$NGINX" nginx -t >/dev/null 2>&1; then pass "nginx configuration is valid"; else fail "nginx -t failed"; fi
  conf="$(docker exec "$NGINX" nginx -T 2>/dev/null)"
  if docker exec "$NGINX" getent hosts samoon-api >/dev/null 2>&1; then pass "nginx finds the backend (samoon-api)"; else fail "nginx cannot resolve samoon-api (backend not on shared-net?)"; fi
  for loc in "location /api/" "location = /admin/login/" "location /admin/" "location /qr/" "location /ws/"; do
    block="$(printf '%s\n' "$conf" | awk -v l="$loc" 'index($0, l" {") {f=1} f {print} f && /^[[:space:]]*}/ {exit}')"
    if printf '%s\n' "$block" | grep -q 'proxy_set_header X-Forwarded-Proto \$scheme'; then
      pass "${loc} forwards X-Forwarded-Proto \$scheme"
    else
      fail "${loc} does not forward X-Forwarded-Proto \$scheme"
    fi
  done
else
  fail "container ${NGINX} is not running"
fi

section "GET https://${ADDR}/admin/login/"
status="$("${CURL[@]}" -c "$JAR" -D "$WORK/h" -o "$WORK/body" -w '%{http_code}' "https://${ADDR}/admin/login/?next=/admin/" || echo 000)"
[ "$status" = 200 ] && pass "status 200" || fail "status ${status} (expected 200)"
token="$(grep -o 'name="csrfmiddlewaretoken" value="[^"]*"' "$WORK/body" 2>/dev/null | head -1 | sed 's/.*value="//;s/"$//')"
[ -n "$token" ] && pass "CSRF form token present (length ${#token})" || fail "no CSRF form token in the page"
cookie="$(grep -i '^set-cookie: csrftoken=' "$WORK/h" | head -1 | tr -d '\r')"
if [ -n "$cookie" ]; then
  pass "csrftoken cookie set"
  printf '%s' "$cookie" | grep -qi '; *secure' && pass "csrftoken cookie has Secure" || fail "csrftoken cookie is missing Secure"
  printf '%s' "$cookie" | grep -qi '; *samesite=lax' && pass "csrftoken cookie has SameSite=Lax" || fail "csrftoken cookie is not SameSite=Lax"
  printf '%s' "$cookie" | grep -qi '; *httponly' && fail "csrftoken cookie is HttpOnly (the frontend must read it)" || pass "csrftoken cookie readable by the frontend"
  printf '%s' "$cookie" | grep -qi '; *domain=' && fail "csrftoken cookie has a Domain attribute (expected host-only)" || pass "csrftoken cookie is host-only"
else
  fail "no csrftoken cookie in the response"
fi
cc="$(grep -i '^cache-control:' "$WORK/h" | tr -d '\r' | head -1)"
printf '%s' "$cc" | grep -qiE 'no-store|no-cache|private' && pass "login page not cacheable (${cc#*: })" || fail "login page may be cached (${cc:-no Cache-Control})"
grep -qiE '^(age|x-cache|cf-cache-status):' "$WORK/h" && fail "response came through a cache (Age / X-Cache / CF header present)" || pass "not served from a cache"
grep -qi '^strict-transport-security:' "$WORK/h" && pass "HSTS header present" || fail "HSTS header missing"

section "POST https://${ADDR}/admin/login/ (matching token, invalid credentials)"
if [ -n "$token" ]; then
  pstatus="$("${CURL[@]}" -b "$JAR" -c "$JAR" -o "$WORK/post" -w '%{http_code}' \
    -H "Referer: https://${ADDR}/admin/login/?next=/admin/" -H "Origin: https://${ADDR}" \
    --data-urlencode "csrfmiddlewaretoken=${token}" \
    --data-urlencode "username=samoon-verify@invalid.invalid" \
    --data-urlencode "password=verify-$(date +%s)-not-a-password" \
    --data-urlencode "next=/admin/" \
    "https://${ADDR}/admin/login/?next=/admin/" || echo 000)"
  if [ "$pstatus" = 403 ] || grep -qE 'CSRF verification failed|CSRF, 403' "$WORK/post" 2>/dev/null; then
    reason="$({ docker logs --since 2m "$WEB"; docker logs --since 2m "$WEB2"; } 2>&1 | grep -oE 'Forbidden \(CSRF[^)]*\)' | tail -1)"
    fail "CSRF rejected the POST (${pstatus}): ${reason:-see samoon logs api}"
  elif [ "$pstatus" = 200 ]; then
    pass "CSRF accepted the POST; sign-in refused as expected (200, invalid credentials)"
  elif [ "$pstatus" = 503 ]; then
    fail "rate limited (503) — wait a minute and run samoon verify again"
  else
    fail "unexpected status ${pstatus} after POST"
  fi
else
  fail "skipped: no CSRF form token to post"
fi

section "Printed QR codes (https://${ADDR}/qr/<code>)"
# An unknown code: Django answers 404 in JSON. An HTML 404 is the Next.js page,
# which means nginx does not send /qr/ to Django and every scan is broken.
qr="$("${CURL[@]}" -o /dev/null -w '%{http_code} %{content_type}' "https://${ADDR}/qr/samoon-verify" || echo 000)"
case "$qr" in
  "404 application/json"*) pass "QR codes are answered by Django" ;;
  *) fail "QR codes do not reach Django (${qr}; expected 404 application/json)" ;;
esac

section "Service worker (https://${ADDR}/sw.js)"
sw="$("${CURL[@]}" "https://${ADDR}/sw.js" 2>/dev/null || true)"
if [ -z "$sw" ]; then
  fail "sw.js could not be downloaded"
elif printf '%s' "$sw" | grep -qF "NEVER_INTERCEPT = ['/admin'"; then
  pass "sw.js leaves /admin, /api and Django paths to the network"
else
  fail "sw.js may intercept /admin/ (an old caching worker breaks CSRF in browsers)"
fi
printf '%s' "$sw" | grep -qF 'self.skipWaiting()' && pass "a new sw.js replaces an old one at once" || fail "sw.js does not take over at once (skipWaiting)"

printf '\n'
if [ "$FAILS" -eq 0 ]; then
  printf '\033[1;32mAll checks passed for https://%s\033[0m\n' "$ADDR"
  exit 0
fi
printf '\033[1;31m%d check(s) failed for https://%s\033[0m\n' "$FAILS" "$ADDR"
exit 1
