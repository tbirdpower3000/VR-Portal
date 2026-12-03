#!/usr/bin/env bash
# Download a free ("name your own price" or free) pack from itch.io, the way a person clicking
# "No thanks, just take me to the downloads" would. Only for packs whose licence allows it (check the page: CC0 first).
#   bash .claude/skills/asset-pipeline/itch-download.sh https://author.itch.io/pack OUTDIR [name filter]
# The page, the author's itch.io host and itch's file storage host must be allowed in the environment (libraries.md).
set -euo pipefail
PAGE="${1%/}"; OUT="$2"; FILTER="${3:-}"; mkdir -p "$OUT"; J="$OUT/.jar"; UA='Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36'
c() { curl -s -A "$UA" -c "$J" -b "$J" --max-time 60 "$@"; }
tok() { grep -oE 'name="csrf_token" value="[^"]+"' "$1" | head -1 | sed 's/.*value="//; s/"$//'; }
c "$PAGE/purchase" -o "$OUT/.purchase.html"
DL=$(c -X POST --data-urlencode "csrf_token=$(tok "$OUT/.purchase.html")" "$PAGE/download_url" | sed -E 's/.*"url":"([^"]+)".*/\1/; s#\\/#/#g')
c "$DL" -o "$OUT/.dl.html"; T=$(tok "$OUT/.dl.html")
grep -oE 'data-upload_id="[0-9]+"' "$OUT/.dl.html" | sort -u | grep -oE '[0-9]+' | while read -r ID; do
  NAME=$(tr -d '\n' < "$OUT/.dl.html" | grep -oE "data-upload_id=\"$ID\".{0,600}" | grep -oE 'class="name"[^>]*>[^<]+' | head -1 | sed 's/.*>//')
  if [ -n "$FILTER" ] && ! echo "$NAME" | grep -qi -- "$FILTER"; then echo "skip: $NAME"; continue; fi
  U=$(c -X POST --data-urlencode "csrf_token=$T" "$PAGE/file/$ID?source=game_download" | sed -E 's/.*"url":"([^"]+)".*/\1/; s#\\/#/#g')
  echo "get: $NAME"; curl -s -A "$UA" --max-time 900 -o "$OUT/$NAME" "$U"; ls -la "$OUT/$NAME" | awk '{print "  " $5 " bytes"}'
done
