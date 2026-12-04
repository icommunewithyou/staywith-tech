#!/bin/sh
# ROR Labs: the receiving end of the off-server copy. Lives on the rorlabs.ai server (KVM2) at /root/bin/receive-backup.sh.
# It is the ONLY thing the staywith.tech server's backup key may run there (forced command in authorized_keys):
# whatever that key asks for, this script runs instead. It reads one archive from the connection, names the file
# itself, checks that it is a readable archive, and keeps the newest 30. Nothing the sender says is used as a name
# or a command.
set -eu

DEST=/root/backup/staywith
KEEP=30
MAX_BYTES=209715200   # 200 MB: far above a real copy, so a runaway sender cannot fill the disk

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
