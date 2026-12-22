#!/bin/sh
# A still every STEP seconds over the whole film, then one contact sheet for every 24 stills.
cd "$(dirname "$0")/../.." || exit 1; rm -f video/work/film/still-*.jpg video/work/film/over-*.png
SAMPLES=${SAMPLES:-6} sh video/film/gate.sh node video/film/render.mjs still $(python -c "import sys;a,b,s=map(float,sys.argv[1:]);t=a
while t<b: print(round(t,2),end=' ');t+=s" "${1:-0.75}" "${2:-149.4}" "${STEP:-1.5}") | grep -v "warning X\|cannot be" > video/work/film/over.txt
ls video/work/film/still-*.jpg | split -l 24 - video/work/film/list-; i=0; for f in video/work/film/list-*; do python video/film/sheet.py video/work/film/over-$i.png 4 $(cat $f); i=$((i+1)); rm $f; done; echo sheets $i
