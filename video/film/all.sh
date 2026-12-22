#!/bin/sh
# Renders the film in parts of 10 seconds and skips parts that are already there. SAMPLES sets the quality.
cd "$(dirname "$0")/../.." || exit 1; end=$(node video/film/render.mjs plan 2>/dev/null | sed -n "s/^\([0-9]*\)\.[0-9]* s$/\1/p"); end=$((end+1))
a=0; while [ "$a" -lt "$end" ]; do b=$((a+10)); f=$(printf 'video/work/film/part-%05d.mp4' $((a*30))); if [ ! -f "$f" ]; then sh video/film/gate.sh node video/film/render.mjs part $a $b "${SAMPLES:-16}" 2>&1 | grep -v "warning X\|cannot be\|w$"; fi; a=$b; done; echo all parts done
