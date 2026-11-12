#!/usr/bin/env bash
# Push generated word audio from the laptop to /home/deploy/learn-thai-data/audio.
#
#     bash pipeline/push-audio.sh
#
# Goes through the ssh alias `learn-thai-audio`, which the droplet agent
# provisions in the laptop's ~/.ssh/config: a key that the box restricts with
# rrsync to that one directory, write-only. This script never names the
# droplet's address, and must not.
#
# --ignore-existing: names are content hashes, so an existing file is
# already right. No --delete, ever: a file on the box is spent credit, and
# the manifest may still point at it.
set -euo pipefail
cd "$(dirname "$0")/out/audio" 2>/dev/null || { echo "nothing to push: pipeline/out/audio does not exist" >&2; exit 1; }
n=$(find . -maxdepth 1 -name '*.mp3' | wc -l)
[ "$n" -gt 0 ] || { echo "nothing to push: no .mp3 in pipeline/out/audio" >&2; exit 1; }
rsync -rt --ignore-existing --exclude='*.partial' --itemize-changes ./ learn-thai-audio:./
echo "pushed (new files listed above); $n file(s) local"
