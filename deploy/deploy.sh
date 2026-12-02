#!/usr/bin/env bash
# Deploy seodashboard.kleza.io from GitHub branch version-3.
#
# Started by GitHub Actions on every push (through deploy-ssh.sh), or by hand:
#   ~/seo-dashboard/deploy.sh            deploy origin/version-3 if it is new
#   FORCE=1 ~/seo-dashboard/deploy.sh    rebuild and redeploy even if unchanged
#
# The live app keeps serving while the new commit builds in a staging copy.
# The swap stops pm2 for a few seconds. If the new build does not answer on
# /login within 90 s, the previous build is put back automatically.
# Pushes queue behind each other (flock), and each run deploys the newest
# commit on the branch, so a run that finds it already live does nothing.
set -Eeuo pipefail

BRANCH=version-3
APP=seodashboard            # pm2 process name
PORT=7002
BASE=$HOME/seo-dashboard
LIVE=$BASE/seodashboard     # pm2 runs `npm start -- -p 7002` in this directory
STAGE=$BASE/seodashboard-next
PREV=$BASE/seodashboard-prev
LOG=$BASE/deploy.log

export NVM_DIR=$HOME/.nvm
# shellcheck disable=SC1091
. "$NVM_DIR/nvm.sh" >/dev/null 2>&1

log() { echo "[$(date -u +%FT%TZ)] $*" | tee -a "$LOG"; }

exec 9>"$BASE/.deploy.lock"
if ! flock -n 9; then
  log "another deploy is running; waiting for it"
  flock -w 1800 9 || { log "FAILED: waited 30 min for the previous deploy"; exit 1; }
fi

cd "$LIVE"
git fetch -q origin "$BRANCH"
NEW=$(git rev-parse "origin/$BRANCH")
CUR=$(git rev-parse HEAD)
if [[ $NEW == "$CUR" && ${FORCE:-} != 1 ]]; then
  log "already live at ${CUR:0:7} ($(git log -1 --format=%s "$CUR")); nothing to do"
  exit 0
fi
log "deploying ${NEW:0:7} ($(git log -1 --format=%s "$NEW")) over ${CUR:0:7}"

# 1. Staging copy: same .env and .data as live, new code.
rm -rf "$STAGE"
rsync -a --exclude node_modules --exclude .next-prod "$LIVE/" "$STAGE/"
cd "$STAGE"
git checkout -q -B "$BRANCH" "origin/$BRANCH"
git reset -q --hard "$NEW"

# 2. Dependencies: reuse live node_modules when the lockfile is unchanged.
if cmp -s "$LIVE/package-lock.json" "$STAGE/package-lock.json" && [[ -d $LIVE/node_modules ]]; then
  log "lockfile unchanged; copying node_modules"
  cp -a "$LIVE/node_modules" "$STAGE/node_modules"
else
  log "lockfile changed; npm ci"
  npm ci --no-audit --no-fund 2>&1 | tail -5 | tee -a "$LOG"
fi

# 3. Build. A failure here leaves the live site untouched.
log "building (the live site keeps serving)"
if ! npm run build > "$BASE/build-last.log" 2>&1; then
  tail -40 "$BASE/build-last.log" | tee -a "$LOG"
  log "FAILED: build of ${NEW:0:7} failed; live site unchanged at ${CUR:0:7}"
  exit 1
fi
log "build ok"

health() {
  local code=000
  for _ in $(seq 1 45); do
    code=$(curl -s -o /dev/null -m 5 -w '%{http_code}' "http://127.0.0.1:$PORT/login" || true)
    [[ $code == 200 ]] && return 0
    sleep 2
  done
  log "health check: /login answered $code"
  return 1
}

# 4. Swap. .env and .data are copied again after the stop, so anything the
#    app wrote during the build is kept.
rm -rf "$PREV"
pm2 stop "$APP" >/dev/null
mv "$LIVE" "$PREV"
cp -p "$PREV/.env" "$STAGE/.env"
rsync -a "$PREV/.data/" "$STAGE/.data/"
mv "$STAGE" "$LIVE"
pm2 restart "$APP" >/dev/null

if health; then
  log "LIVE: ${NEW:0:7} is serving on :$PORT (previous build kept in $PREV)"
  exit 0
fi

# 5. Roll back.
log "FAILED: ${NEW:0:7} did not come up; rolling back to ${CUR:0:7}"
pm2 stop "$APP" >/dev/null
rm -rf "$BASE/seodashboard-failed"
mv "$LIVE" "$BASE/seodashboard-failed"
rsync -a "$BASE/seodashboard-failed/.data/" "$PREV/.data/"
mv "$PREV" "$LIVE"
pm2 restart "$APP" >/dev/null
if health; then
  log "rolled back: ${CUR:0:7} is serving again (failed build kept in $BASE/seodashboard-failed)"
else
  log "ROLLBACK DID NOT COME UP: check 'pm2 logs $APP'"
fi
exit 1
