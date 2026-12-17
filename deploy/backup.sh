#!/bin/sh
# Copies a backup of voltaire's database from the server into DIR, as voltaire-YYYY-MM-DD.dump
# (pg_dump's custom format), keeping the newest KEEP (default 30). Run on the machine that keeps
# the backups (README, Backups): the ssh host "voltaire-backup" is a key the server lets run only
# pg_dump, so this needs no password and can run from a timer.
#   deploy/backup.sh ~/backup/voltaire [KEEP]
set -eu
dir=${1:?usage: backup.sh DIR [KEEP]}
keep=${2:-30}
mkdir -p "$dir"
tmp=$(mktemp "$dir/.partial.XXXXXX")
trap 'rm -f "$tmp"' EXIT
ssh -T -o BatchMode=yes -o ConnectTimeout=20 voltaire-backup >"$tmp"
# A custom-format archive starts with PGDMP: anything else (an error, nothing) is not a backup.
if [ "$(head -c 5 "$tmp")" != PGDMP ]; then
    echo "backup.sh: the server sent no pg_dump archive" >&2
    exit 1
fi
name="$dir/voltaire-$(date +%Y-%m-%d).dump"
mv "$tmp" "$name"
trap - EXIT
ls -1 "$dir"/voltaire-*.dump | sort | head -n -"$keep" | xargs -r rm --
echo "backup.sh: saved $name ($(du -h "$name" | cut -f1))"
