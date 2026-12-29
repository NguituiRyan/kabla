# The demo film

Every picture in the film is drawn by a web page (`film.html`, three.js), one frame at a time. `seek(t)` always gives the same frame, so any second can be drawn again.
The app on the laptop and the phones is the real one: `capture.mjs` photographs it while it runs, and the film shows those pictures.

```bash
npm install                                    # in this folder
python ../narrate.py                           # the voice: local Kokoro, af_heart
python prepare.py                              # sample documents as pictures
node capture.mjs                               # the app; needs `npm start`, and a key for the one live run
python captions.py                             # captions and the .srt
node render.mjs still 12.5 40                  # single frames, to look at
sh overview.sh                                 # a contact sheet of the whole film
sh all.sh                                      # all frames, in parts of ten seconds
python sound.py && python finish.py            # music, effects, loudness, and the finished film
```

| File | What it does |
|---|---|
| `core.js` | Light, lens, motion blur and film look |
| `kit.js` | Paper, letters, coins, maps, laptop, phone |
| `shots-1.js` to `shots-4.js` | The scenes, timed to the words of the narration |
| `words.js` | Captions and labels |
| `sound.py` | Music bed and effects, made from sines and noise |

## A full run

4,490 frames, 15 parts of ten seconds. On a quiet machine a frame takes about half a second, so the pictures need 35 to 55 minutes.

```bash
node video/film/render.mjs still 22.8 87.2 104.2    # look at single frames first
SAMPLES=16 STOP=2110 sh video/film/all.sh           # all parts; starts no new part after 21:10
python video/film/sound.py && python video/film/finish.py
ffmpeg -v error -y -i video/out/kabla-demo.mp4 -vf fps=0.1,scale=480:-1,tile=4x4 -frames:v 1 video/work/film/check.png
```

`all.sh` skips parts that exist, so a stopped run goes on where it was. After a change to a shot, delete the parts it touches and run it again. It waits until 1.5 GB of memory is free (`NEED=1200` lowers that). With `SAMPLES` under 12, fast moves get no extra renders.

## What is real on the laptop screen

The check at 0:28 is one real live run, photographed on 23 December 2026. It took about 20 seconds. While the camera looks at the three books, two seconds of waiting are left out (`cut` in `assets/app/live/set.json`); nothing else in the run is sped up or changed. The other screens show the prepared cases, which replay recorded runs. The documents and companies are invented.

## On GitHub's machines

`.github/workflows/film.yml` makes the film on GitHub's runners, which have no graphics chip. It is started by hand only and runs at most 5 jobs at a time. The branch `film` holds what the runners need besides the code: the pictures of the app, the fonts and the voice lines (`video/voice`, made with Kokoro).

```bash
gh workflow run film.yml --ref film -f step=bench                          # seconds a frame takes
gh workflow run film.yml --ref film -f step=stills -f times="3.4 40 82"    # single frames, to look at
gh workflow run film.yml --ref film -f step=render -f copy=yes             # all parts, sound, joins, checks, small copy
gh workflow run film.yml --ref film -f step=render -f starts="[30,80]" -f reuse=RUN_ID    # two parts again, the rest from an earlier run
```

Chrome's own software renderer needed 14 to 30 seconds a frame. Mesa's (`SOFT=mesa`) needs 2 to 5. That is the difference between a film that fits in the limit of 10 runner-hours and one that doesn't.

`join.sh` checks the result: it compares the picture before and after every join, counts frames, measures loudness, and a speech-to-text model listens to the mix and compares each caption with the words it hears.

Coastlines: Natural Earth, through `world-atlas`. Typeface: Archivo (SIL Open Font License).
`words.py` needs a speech-to-text file of the narration with the time of each word (`video/work/asr/transcript.json`).
