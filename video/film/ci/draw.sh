#!/usr/bin/env bash
# One drawing step on a runner. STEP is bench, stills or render; TIMES, START, Q, SH, SAMPLES and SOFT come from film.yml.
set -o pipefail
R="node video/film/render.mjs"; W=video/work/film; mkdir -p $W video/out; quiet() { grep -v "warning X\|cannot be\|w$"; }
lscpu | grep -E "Model name|^CPU\(s\)|avx2" | cut -c1-80; export LIBGL_ALWAYS_SOFTWARE=1 GALLIUM_DRIVER=llvmpipe EGL_PLATFORM=surfaceless
if [ "$STEP" = bench ]; then
  try() { echo "== $*"; env "$@" timeout 200 $R bench $TIMES 2>&1 | quiet; }
  {
    try SOFT=swift Q=1 SAMPLES=12 FRAMES=3
    try SOFT=swift Q=0.667 SAMPLES=12
    try SOFT=mesa Q=0.667 SAMPLES=12
    try SOFT=lava Q=0.667 SAMPLES=12
    try SOFT=swift Q=0.667 SH=0.5 SAMPLES=12
    echo "== two browsers side by side, swift"; for i in 1 2; do SOFT=swift Q=0.667 SAMPLES=12 timeout 240 $R bench $TIMES 2>&1 | quiet | tail -1 & sleep 1; done; wait
  } | tee $W/bench.txt
  AS=full SOFT=swift Q=1 SAMPLES=16 $R still $TIMES 2>&1 | quiet; AS=small SOFT=swift Q=0.667 SAMPLES=12 $R still $TIMES 2>&1 | quiet
elif [ "$STEP" = stills ]; then
  $R still $TIMES 2>&1 | quiet
else
  if [ "$START" = 0 ]; then SAMPLES=26 Q=1 $R poster 2>&1 | quiet; fi
  $R part $START $((START + 10)) "$SAMPLES" 2>&1 | quiet | tee "$W/part-$START.txt"; ls $W/part-*.mp4 | grep -v tmp
fi
