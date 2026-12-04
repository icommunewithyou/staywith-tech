#!/bin/sh
# ROR Labs: the receiving end of the off-server copy, at /root/bin/receive-backup.sh on both servers:
# each keeps the other's copies (rorlabs.ai server: /root/backup/staywith, staywith.tech server: /root/backup/rorlabs).
# It is the ONLY thing the other server's backup key may run here (forced command in authorized_keys):
# whatever that key asks for, this script runs instead. It reads one archive from the connection, names the file
# itself, checks that it is a readable archive, and keeps the newest 30. Nothing the sender says is used as a name
# or a command.
set -eu

# Where to keep them, how many, and how large one may be come from the forced command itself (authorized_keys):
#   receive-backup.sh [FOLDER [HOW_MANY [MAX_MB]]]   never from the sender.
DEST=${1:-/root/backup/staywith}
KEEP=${2:-30}
MAX_BYTES=$(( ${3:-200} * 1048576 ))   # far above a real copy, so a runaway sender cannot fill the disk

umask 077
mkdir -p "$DEST"
out="$DEST/data-$(date -u +%Y%m%d-%H%M%S).tgz"
tmp="$out.part"
trap 'rm -f "$tmp"' EXIT

head -c "$MAX_BYTES" > "$tmp"
size=$(wc -c < "$tmp")
[ "$size" -gt 0 ] || { echo "refused: nothing arrived"; exit 1; }
[ "$size" -lt "$MAX_BYTES" ] || { echo "refused: too large"; exit 1; }
tar -tzf "$tmp" > /dev/null 2>&1 || { echo "refused: not a readable archive"; exit 1; }
mv "$tmp" "$out"
ls -1t "$DEST"/data-*.tgz | tail -n +"$((KEEP + 1))" | while read -r old; do rm -f "$old"; done
echo "ok $(basename "$out") $size"
