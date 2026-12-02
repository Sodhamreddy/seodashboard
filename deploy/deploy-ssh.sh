#!/usr/bin/env bash
# Forced command for the GitHub Actions deploy key (see ~/.ssh/authorized_keys).
# That key can run this script and nothing else: no shell, no port forwarding.
#
# Accepts exactly "deploy" or "deploy <commit sha>". The sha is only logged;
# deploy.sh always deploys the newest commit on version-3, so queued pushes
# collapse into one deploy of the latest code.
#
# deploy.sh runs in its own session, so if GitHub's runner disconnects or is
# cancelled mid-build, the deploy still finishes (or rolls back) on its own.
set -uo pipefail

BASE=$HOME/seo-dashboard
request=${SSH_ORIGINAL_COMMAND:-}

if [[ ! $request =~ ^deploy([[:space:]]+[0-9a-f]{7,40})?$ ]]; then
  echo "refused: this key can only run 'deploy [sha]'" >&2
  exit 2
fi
sha=${request#deploy}
sha=${sha//[[:space:]]/}

mkdir -p "$BASE/deploy-runs"
run_log="$BASE/deploy-runs/$(date -u +%Y%m%dT%H%M%SZ)-${sha:0:7}.log"
echo "[$(date -u +%FT%TZ)] requested by GitHub Actions for ${sha:-branch head}" | tee -a "$BASE/deploy.log"

: > "$run_log"   # create it first, so tail can open it before deploy.sh writes
setsid "$BASE/deploy.sh" >> "$run_log" 2>&1 < /dev/null &
pid=$!
tail -n +1 --pid="$pid" -f "$run_log"
wait "$pid"
status=$?

# Keep the last 30 run logs.
ls -1t "$BASE/deploy-runs"/*.log 2>/dev/null | tail -n +31 | xargs -r rm -f
exit "$status"
