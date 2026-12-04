#!/bin/sh
# ROR Labs, rorlabs.ai server (KVM2): daily copy of everything of the rorlabs.ai site that cannot be rebuilt
# from the repository.
#   - the data folder (member IDs, the two key files, alert subscriptions, scores)
#   - the site's own configuration (.env with its keys, docker-compose.yml, nginx.conf)
# Only the rorlabs.ai site: the other services on this server are not in it.
# Kept: one a day for 14 days, and the Sunday copy for 8 weeks. Each copy is read back before it counts.
# Installed at /root/bin/backup-rorlabs.sh and run by cron (see kvm4_config/README.md).
# Each copy is then sent to the staywith.tech server (a different machine), which keeps the newest 30:
# the key used for that may only hand over an archive there, nothing else (kvm4_config/receive-backup.sh).
set -eu

SRC=/root/rorlabs_site
DEST=/root/backup/daily
LOG=/root/backup/backup.log
KEEP_DAILY=14
KEEP_WEEKLY=8
OFFSITE=root@2.25.243.236
OFFSITE_KEY=/root/.ssh/backup_push

umask 077
mkdir -p "$DEST"
stamp=$(date -u +%Y%m%d-%H%M)
kind=daily
[ "$(date -u +%u)" = 7 ] && kind=weekly
out="$DEST/data-$kind-$stamp.tgz"
tmp="$out.part"

say() { echo "$(date -u +%Y-%m-%dT%H:%M:%SZ) $*" >> "$LOG"; }
fail() { say "FAILED: $*"; rm -f "$tmp"; exit 1; }

items=""
for item in api_data .env docker-compose.yml nginx.conf; do
  [ -e "$SRC/$item" ] && items="$items $item"
done
[ -n "$items" ] || fail "nothing to copy in $SRC"

# shellcheck disable=SC2086
tar -czf "$tmp" -C "$SRC" $items || fail "tar could not write $tmp"
tar -tzf "$tmp" > /dev/null || fail "the copy could not be read back"
# the two key files are what nothing else can replace: the copy must hold them when the server does
for key in api_data/server-key.json api_data/vapid.json; do
  if [ -e "$SRC/$key" ]; then tar -tzf "$tmp" "$key" > /dev/null 2>&1 || fail "$key is missing from the copy"; fi
done
mv "$tmp" "$out"

# keep the newest N of each kind
prune() { ls -1t "$DEST"/data-"$1"-*.tgz 2>/dev/null | tail -n +"$(($2 + 1))" | while read -r old; do rm -f "$old"; done; }
prune daily "$KEEP_DAILY"
prune weekly "$KEEP_WEEKLY"

say "ok $(basename "$out") $(wc -c < "$out") bytes, kept $(ls -1 "$DEST"/data-*.tgz | wc -l)"

# the copy on another machine: a failure here is written down, the local copy stays
bytes=$(wc -c < "$out")
answer=$(ssh -T -i "$OFFSITE_KEY" -o BatchMode=yes -o ConnectTimeout=20 -o StrictHostKeyChecking=yes "$OFFSITE" < "$out" 2>&1) || { say "FAILED: off-server copy not sent ($answer)"; exit 1; }
case "$answer" in
  "ok "*" $bytes") say "off-server $answer" ;;
  *) say "FAILED: off-server copy not confirmed ($answer)"; exit 1 ;;
esac
