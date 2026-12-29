#!/usr/bin/env bash
# Joins the parts with the sound, then makes everything needed to judge the film: sheets, frames, a check of every join, and the upload copy.
set -euo pipefail
W=video/work/film; mkdir -p $W video/out look small; mkdir -p all; if [ -d old ]; then cp -r old/. all/; fi; cp -r new/. all/
find all -name "part-?????.mp4" -exec cp {} $W/ \;; find all -name kabla-thumbnail.png -exec cp {} video/out/ \;; ls $W/part-?????.mp4 | wc -l | tee look/parts.txt; [ "$(cat look/parts.txt)" = 15 ]
python3 video/film/finish.py | tee look/finish.txt; F=video/out/kabla-demo.mp4
python3 video/film/ci/joins.py $F | tee look/joins.txt; cp $W/*.txt look/ 2>/dev/null || true
ffmpeg -v error -y -i $F -vf "fps=0.5,scale=480:-1,tile=5x5" -q:v 3 look/sheet-%d.jpg; ffmpeg -v error -y -i $F -vf "fps=1/3,scale=1280:-1" -q:v 3 look/at-%03d.jpg
[ "${COPY:-no}" = yes ] && timeout 1500 bash video/film/ci/small_av1.sh $F small/kabla-1080p-av1.mp4 1200 "12 40 82 104 122" | tee look/small.txt || true
