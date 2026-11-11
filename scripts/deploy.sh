#!/usr/bin/env bash
#
# Deploy learn-thai. Runs ON THE DROPLET as `deploy`, invoked by GitHub Actions
# after it has copied release.tgz and this script into $APP_DIR/incoming/.
#
#     bash incoming/deploy.sh <git-sha>
#
# Shape: the bundle is built in Actions (ubuntu-24.04, x86_64, Node 22.23.2) and
# arrives as a tarball. It is unpacked into a NEW release directory, verified
# there, and only then made live by an atomic symlink flip. The live release is
# never written to, so a deploy cannot serve 500s mid-flight (2026-08-16, 30 of
# them, while systemd reported `active`), and a bad bundle never goes live: the
# previous release keeps serving.
#
# This is the first app born in the phase-2 shape INFRA.md specifies; the ABI
# guard runs here, after the unpack and before the flip, because before the
# build is the wrong place once the build does not happen on this box.
set -euo pipefail

SHA=${1:?usage: deploy.sh <git-sha>}
APP_DIR=${APP_DIR:-/home/deploy/learn-thai}
SERVICE=learn-thai
PORT=3006
KEEP=3
LOCK=/var/lock/droplet-deploy.lock

log() { echo "[$(date -u +%H:%M:%S)] $*"; }

# ---------------------------------------------------------------- shared lock
# Nothing builds here, so this deploy cannot cause the OOM the lock exists for.
# It takes it anyway: an unpack plus a restart during another app's build is
# exactly the memory spike the box should not stack.
if { touch "$LOCK" && chmod 0666 "$LOCK"; } 2>/dev/null || [ -w "$LOCK" ]; then
  exec 9>>"$LOCK"
  flock -w 1800 9 || { echo "!! another deploy held the lock for 30 minutes" >&2; exit 1; }
  log "holding $LOCK"
else
  echo "!! WARNING: cannot open $LOCK - proceeding WITHOUT serialisation" >&2
fi

cd "$APP_DIR"
log "node $(node -v) on $(uname -m)"

TARBALL=incoming/release.tgz
[ -s "$TARBALL" ] || { echo "!! $TARBALL missing or empty - CI did not send a build" >&2; exit 1; }

# ------------------------------------------------------------------ unpack
mkdir -p releases
REL="releases/$(date -u +%Y%m%d-%H%M%S)-${SHA:0:12}"
STAGE="$REL.partial"
rm -rf "$STAGE"
mkdir "$STAGE"
tar -xzf "$TARBALL" -C "$STAGE"

# ------------------------------------------------- verify what CI sent
[ -f "$STAGE/server.js" ] || { echo "!! no server.js in the bundle" >&2; rm -rf "$STAGE"; exit 1; }

# -print -quit, never `| head -1`: under pipefail, head's early exit SIGPIPEs
# find and fails the deploy at random (rain-sg, 2026). A missing static dir
# serves 200 HTML with every asset 404ing, invisible to a status check.
ASSET=$(find "$STAGE/.next/static" -type f -print -quit 2>/dev/null || true)
[ -n "$ASSET" ] || { echo "!! no files under .next/static - refusing to ship" >&2; rm -rf "$STAGE"; exit 1; }
log "static output present: $(basename "$ASSET")"

# Migrations are applied by the server at startup from drizzle/. Without them
# it refuses to start (measured: "Can't find meta/_journal.json"), so catch
# that here rather than after the flip.
[ -f "$STAGE/drizzle/meta/_journal.json" ] || { echo "!! no drizzle/ migrations in the bundle" >&2; rm -rf "$STAGE"; exit 1; }
log "migrations present: $(ls "$STAGE"/drizzle/*.sql | wc -l) file(s)"

# ABI guard: CONSTRUCT, never just require. require('better-sqlite3') exits 0
# on a real mismatch because it never loads the binary. Run from inside the
# release so it tests the binding this release will actually load - a bundle
# built on an arm64 laptop carries only arm64 prebuilds and dies right here.
if ! (cd "$STAGE" && node -e "new (require('better-sqlite3'))(':memory:').close()"); then
  echo "!! ABI mismatch: better-sqlite3 in this bundle does not load on $(uname -m) / node $(node -v)" >&2
  rm -rf "$STAGE"
  exit 1
fi
log "native binding constructs"

mv -T "$STAGE" "$REL"

# -------------------------------------------------------------- atomic flip
PREV=$(readlink current 2>/dev/null || true)
ln -sfn "$REL" current.next
mv -T current.next current
log "current -> $REL (was ${PREV:-nothing})"

rollback() {
  if [ -n "$PREV" ] && [ -d "$PREV" ]; then
    echo "!! rolling back to $PREV" >&2
    ln -sfn "$PREV" current.next && mv -T current.next current
    sudo systemctl restart "$SERVICE" || true
  fi
}

# ----------------------------------------------------------------- restart
log "restarting $SERVICE"
sudo systemctl restart "$SERVICE"

# ------------------------------------------------------------------ verify
# /api/health constructs the database in DATA_DIR, so a 200 proves the binding,
# the env var and the data dir together - not just that a process answers.
ok=0
for _ in $(seq 1 30); do
  if curl -fsS -o /dev/null --max-time 5 "http://127.0.0.1:$PORT/api/health"; then ok=1; break; fi
  sleep 1
done
if [ "$ok" != 1 ]; then
  echo "!! /api/health did not answer on $PORT" >&2
  sudo systemctl status "$SERVICE" --no-pager | tail -20 >&2 || true
  rollback
  exit 1
fi
log "health ok on $PORT"

ASSET_URL="/_next/${ASSET#"$STAGE"/.next/}"
curl -fsS -o /dev/null --max-time 10 "http://127.0.0.1:$PORT$ASSET_URL" \
  || { echo "!! static asset $ASSET_URL not served" >&2; rollback; exit 1; }
log "static asset served"

# Captured, not piped: with pipefail `ss | grep -q` returns ss's SIGPIPE even
# when grep matched, so the check would pass exactly when it should fail.
LISTENERS=$(ss -ltn 2>/dev/null || true)
if printf '%s\n' "$LISTENERS" | grep -q "0\.0\.0\.0:$PORT\|\[::\]:$PORT"; then
  echo "!! listening on all interfaces - Caddy must be the only entry point" >&2
  rollback
  exit 1
fi
log "bound to loopback only"

# ------------------------------------------------------------------- prune
# Keep the newest $KEEP, never the live one.
LIVE=$(readlink current)
ls -1d releases/*/ 2>/dev/null | sed 's#/$##' | sort -r | tail -n +$((KEEP + 1)) | while read -r old; do
  [ "$old" = "$LIVE" ] || rm -rf "$old"
done
rm -f "$TARBALL"

log "deployed ${SHA:0:12}"
