#!/usr/bin/env bash
# One drawing step on a runner. STEP is bench, stills or render; TIMES, START, Q, SH, SAMPLES and SOFT come from film.yml.
set -o pipefail
R="node video/film/render.mjs"; W=video/work/film; mkdir -p $W video/out; quiet() { grep -v "warning X\|cannot be\|w$"; }
lscpu | grep -E "Model name|^CPU\(s\)|avx2" | cut -c1-80; export LIBGL_ALWAYS_SOFTWARE=1 GALLIUM_DRIVER=llvmpipe EGL_PLATFORM=surfaceless
if [ "$STEP" = bench ]; then
  try() { echo "== $*"; env "$@" timeout 200 $R bench $TIMES 2>&1 | quiet; }
  {
    for q in 0.667 0.8 1; do try SOFT=mesa Q=$q SAMPLES=13; done; try SOFT=mesa Q=1 SH=0.5 SAMPLES=13
  } | tee $W/bench.txt
  AS=q08 Q=0.8 $R still 3.4 82 2>&1 | quiet; AS=q1 Q=1 $R still 3.4 82 2>&1 | quiet
elif [ "$STEP" = stills ]; then
  $R still $TIMES 2>&1 | quiet
else
  if [ "$START" = 0 ]; then SAMPLES=26 Q=1 $R poster 2>&1 | quiet; fi
  one() { $R part $START $((START + 10)) "$SAMPLES" 2>&1 | quiet | tee -a "$W/part-$START.txt"; ls $W/part-*.mp4 2>/dev/null | grep -v tmp; }
  one || { [ $SECONDS -lt 300 ] && echo "second try" && one; }   # a browser that does not start fails within a minute
fi
