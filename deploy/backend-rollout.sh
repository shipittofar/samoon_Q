#!/usr/bin/env bash
# Samoon — put the checked-out backend code live without taking the API down.
# Called by backend-up.sh, `samoon update` and `samoon restore` (run as root).
#
# Two identical web instances (web, web2) serve the API behind samoon-nginx.
#   1. build the new images while the old containers keep serving;
#   2. run the database migrations once (service "migrate");
#   3. replace web2, wait until it is healthy, then replace web;
#   4. restart the Celery workers and beat on the new code.
# If a new instance does not become healthy, the previous image is put back and
# the script fails; the other instance serves the whole time.
#
# Migrations stay applied after such a rollback, and old code runs next to the
# new schema during step 3. So a release that drops or renames a column must do
# it in two steps: first stop using it, then remove it in the next release.
#
#   backend-rollout.sh             everything above
#   backend-rollout.sh --no-build  the same with the images already built
set -euo pipefail

BACKEND_DIR="${BACKEND_DIR:-/opt/samoonbackend}"
BACKEND_ENV="${BACKEND_DIR}/.env"
HEALTH_INTERVAL="${SAMOON_HEALTH_INTERVAL:-3}"
# nginx re-reads the container addresses every 5 s and leaves an instance that
# refused a connection alone for 10 s: give a new one time to be picked up
# before the other goes away.
SETTLE="${SAMOON_ROLLOUT_SETTLE:-15}"

WEBS=(web2 web)
WORKERS=(celery celery-heavy celery-beat)

say()  { printf '\033[1;36m==>\033[0m %s\n' "$*"; }
warn() { printf '\033[1;33m!!\033[0m %s\n' "$*" >&2; }
die()  { printf '\033[1;31mxx\033[0m %s\n' "$*" >&2; exit 1; }

cd "${BACKEND_DIR}"
# Built into the images; the server status page shows it per instance.
APP_VERSION="$(git -C "${BACKEND_DIR}" rev-parse --short HEAD 2>/dev/null || true)"
export APP_VERSION
compose() { docker compose --env-file "${BACKEND_ENV}" "$@"; }

container_of() { echo "smartrestaurant-$1"; }
image_of()     { echo "samoon-backend-$1"; }
id_of()        { docker inspect -f '{{.Id}}' "$1" 2>/dev/null || true; }
health_of()    { docker inspect -f '{{.State.Health.Status}}' "$1" 2>/dev/null || echo missing; }

wait_healthy() {
  local container="$1" tries="${2:-60}"
  for _ in $(seq 1 "${tries}"); do
    [ "$(health_of "${container}")" = healthy ] && return 0
    sleep "${HEALTH_INTERVAL}"
  done
  return 1
}

# Tag the image each healthy instance runs right now as ":previous".
declare -A HAS_PREVIOUS=()
remember_images() {
  local svc container image
  for svc in "${WEBS[@]}"; do
    container="$(container_of "${svc}")"
    [ "$(health_of "${container}")" = healthy ] || continue
    image="$(docker inspect -f '{{.Image}}' "${container}")"
    if docker tag "${image}" "$(image_of "${svc}"):previous"; then HAS_PREVIOUS[${svc}]=1; fi
  done
}

restore_image() { docker tag "$(image_of "$1"):previous" "$(image_of "$1"):latest"; }

swap() {
  local svc="$1" container before
  container="$(container_of "${svc}")"
  before="$(id_of "${container}")"
  compose up -d --no-deps --no-build "${svc}" || return 1
  wait_healthy "${container}" || return 1
  if [ "$(id_of "${container}")" != "${before}" ]; then sleep "${SETTLE}"; fi
}

# Succeeds only when the previous version is healthy again.
roll_back() {
  local svc="$1"
  if [ -n "${HAS_PREVIOUS[${svc}]:-}" ] && restore_image "${svc}"; then
    warn "${svc}: putting the previous version back"
    swap "${svc}" && return 0
    warn "${svc}: the previous version is not healthy either"
    return 1
  fi
  # Nothing to go back to: at least take it out of nginx's rotation.
  warn "${svc}: no previous version to go back to, stopping it"
  compose stop "${svc}" || true
  return 1
}

# ── 1. build ────────────────────────────────────────────────────────────────
remember_images
build=1
if [ "${1:-}" = "--no-build" ]; then
  build=0
  for svc in migrate "${WEBS[@]}" "${WORKERS[@]}"; do
    docker image inspect "$(image_of "${svc}")" >/dev/null 2>&1 || build=1  # never built yet
  done
fi
if [ "${build}" = 1 ]; then
  say "Backend: building (the site keeps running)"
  compose build migrate "${WEBS[@]}" "${WORKERS[@]}"
fi

# ── 2. migrate ──────────────────────────────────────────────────────────────
compose up -d --no-deps --wait postgres redis
say "Backend: database migrations"
if ! compose run --rm --no-deps -T migrate; then
  for svc in "${!HAS_PREVIOUS[@]}"; do restore_image "${svc}" || true; done
  die "The migrations failed (messages above). The web instances were NOT touched."
fi

# ── 3. web, one instance at a time ──────────────────────────────────────────
swapped=()
for svc in "${WEBS[@]}"; do
  say "Backend: replacing ${svc}"
  if swap "${svc}"; then
    swapped+=("${svc}")
    continue
  fi
  warn "${svc}: the new version did not become healthy. Its last messages:"
  compose logs --no-color --tail=40 "${svc}" >&2 || true
  # Do not leave two versions side by side, but only touch the instances that
  # already run the new one once this one serves again: they carry the site.
  if roll_back "${svc}"; then
    for done_svc in ${swapped[@]+"${swapped[@]}"}; do roll_back "${done_svc}" || true; done
  fi
  # Untouched instances keep running; make sure a later start uses their version.
  for other in "${!HAS_PREVIOUS[@]}"; do restore_image "${other}" || true; done
  die "The new backend version is NOT live."
done

# ── 4. Celery ───────────────────────────────────────────────────────────────
say "Backend: restarting ${WORKERS[*]}"
compose up -d --no-deps --no-build "${WORKERS[@]}"
say "Backend: both web instances are healthy."
