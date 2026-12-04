#!/bin/sh
# ROR Labs, rorlabs.ai server (KVM2): daily copy of the two other services that hold data of their own.
#   wordpress: a dump of its database (taken through the database itself, so it is consistent while the site runs),
#              the site's files (uploads, plugins, themes) and its docker-compose.yml / .env
#   n8n:       its database (copied through SQLite's own backup, so a half-written state is never taken),
#              the config file holding the encryption key (without it the saved credentials cannot be read),
#              and its docker-compose.yml / .env
# Each copy is read back before it counts, then handed to the staywith.tech server (a different machine) over a key
# that may only deliver an archive there (kvm4_config/receive-backup.sh).
# Kept here: wordpress 7 daily + 4 Sunday copies (about 1 GB each), n8n 14 daily + 8 Sunday copies.
# Installed at /root/bin/backup-apps.sh and run by cron (see kvm4_config/README.md).
set -u

ROOT=/root/backup
LOG=$ROOT/backup.log
STAGE=$ROOT/stage
OFFSITE=root@2.25.243.236
WP_DIR=/root/wordpress_site
WP_FILES=/var/lib/docker/volumes/wordpress_site_wp_data
WP_DB_CONTAINER=wp_db
N8N_DIR=/docker/n8n
N8N_DATA=/var/lib/docker/volumes/n8n_n8n_data/_data

umask 077
stamp=$(date -u +%Y%m%d-%H%M)
kind=daily
[ "$(date -u +%u)" = 7 ] && kind=weekly
failed=0

say() { echo "$(date -u +%Y-%m-%dT%H:%M:%SZ) $*" >> "$LOG"; }
prune() { ls -1t "$1"/data-"$2"-*.tgz 2>/dev/null | tail -n +"$(($3 + 1))" | while read -r old; do rm -f "$old"; done; }

# finish NAME ARCHIVE KEEP_DAILY KEEP_WEEKLY KEY: read the copy back, put it in place, prune, send it away
finish() {
  name=$1; tmp=$2; dest=$ROOT/$name; out=$dest/data-$kind-$stamp.tgz
  tar -tzf "$tmp" > /dev/null 2>&1 || { say "$name FAILED: the copy could not be read back"; rm -f "$tmp"; return 1; }
  mv "$tmp" "$out"
  prune "$dest" daily "$3"; prune "$dest" weekly "$4"
  bytes=$(wc -c < "$out")
  say "$name ok $(basename "$out") $bytes bytes, kept $(ls -1 "$dest"/data-*.tgz | wc -l)"
  answer=$(ssh -T -i "$5" -o BatchMode=yes -o ConnectTimeout=20 -o StrictHostKeyChecking=yes "$OFFSITE" < "$out" 2>&1) || { say "$name FAILED: off-server copy not sent ($answer)"; return 1; }
  case "$answer" in
    "ok "*" $bytes") say "$name off-server $answer" ;;
    *) say "$name FAILED: off-server copy not confirmed ($answer)"; return 1 ;;
  esac
}

wordpress() {
  mkdir -p "$ROOT/wordpress" "$STAGE"
  dump=$STAGE/wordpress-db.sql.gz
  # the password stays inside the container: it is read there from the container's own settings
  docker exec "$WP_DB_CONTAINER" sh -c 'exec mysqldump --single-transaction --quick --no-tablespaces --routines -uroot -p"$MYSQL_ROOT_PASSWORD" "$MYSQL_DATABASE" 2>/dev/null' | gzip > "$dump"
  gzip -t "$dump" 2>/dev/null || { say "wordpress FAILED: the database dump is not readable"; return 1; }
  zcat "$dump" | tail -n 1 | grep -q 'Dump completed' || { say "wordpress FAILED: the database dump is not complete"; return 1; }
  tmp=$ROOT/wordpress/data-$kind-$stamp.tgz.part
  # exit 1 from tar means "a file changed while it was read" (a visitor uploading): the copy is still whole
  tar -czf "$tmp" --warning=no-file-changed -C "$STAGE" wordpress-db.sql.gz -C "$WP_DIR" docker-compose.yml .env -C "$WP_FILES" _data
  [ $? -le 1 ] || { say "wordpress FAILED: tar could not write the copy"; rm -f "$tmp"; return 1; }
  tar -tzf "$tmp" wordpress-db.sql.gz > /dev/null 2>&1 || { say "wordpress FAILED: the database dump is missing from the copy"; rm -f "$tmp"; return 1; }
  finish wordpress "$tmp" 7 4 /root/.ssh/backup_push_wp
}

n8n() {
  mkdir -p "$ROOT/n8n" "$STAGE"
  db=$STAGE/database.sqlite
  rm -f "$db"
  python3 - "$N8N_DATA/database.sqlite" "$db" <<'PY' || { say "n8n FAILED: the database could not be copied"; return 1; }
import sqlite3, sys
src = sqlite3.connect("file:%s?mode=ro" % sys.argv[1], uri=True, timeout=60)
dst = sqlite3.connect(sys.argv[2])
src.backup(dst)
ok = dst.execute("pragma integrity_check").fetchone()[0]
dst.close(); src.close()
sys.exit(0 if ok == "ok" else 1)
PY
  tmp=$ROOT/n8n/data-$kind-$stamp.tgz.part
  tar -czf "$tmp" -C "$STAGE" database.sqlite -C "$N8N_DATA" config -C "$N8N_DIR" docker-compose.yml .env || { say "n8n FAILED: tar could not write the copy"; rm -f "$tmp"; return 1; }
  for must in database.sqlite config; do
    tar -tzf "$tmp" "$must" > /dev/null 2>&1 || { say "n8n FAILED: $must is missing from the copy"; rm -f "$tmp"; return 1; }
  done
  finish n8n "$tmp" 14 8 /root/.ssh/backup_push_n8n
}

wordpress || failed=1
n8n || failed=1
rm -rf "$STAGE"
exit "$failed"
