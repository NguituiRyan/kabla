#!/bin/sh
# Renders the film in parts of 10 seconds and skips parts that are already there. SAMPLES sets the quality. STOP=2110 starts no new part after 21:10.
cd "$(dirname "$0")/../.." || exit 1; end=$(node video/film/render.mjs plan 2>/dev/null | sed -n "s/^\([0-9]*\)\.[0-9]* s$/\1/p"); end=$((end+1))
a=0; while [ "$a" -lt "$end" ]; do [ "$(date +%H%M)" -ge "${STOP:-9999}" ] && echo "stopped at $STOP" && exit 1; b=$((a+10)); f=$(printf 'video/work/film/part-%05d.mp4' $((a*30))); if [ ! -f "$f" ]; then sh video/film/gate.sh node video/film/render.mjs part $a $b "${SAMPLES:-16}" 2>&1 | grep -v "warning X\|cannot be\|w$"; fi; a=$b; done; echo all parts done
