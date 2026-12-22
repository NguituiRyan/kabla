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

## The run on Wed 23 Dec, 22:00 to 23:00

One hour on the laptop's own graphics chip. 4,490 frames, 15 parts of ten seconds. A frame took 0.4 to 0.6 seconds last time on a quiet machine, and fast moves now get more renders, so the pictures need 35 to 55 minutes. There is no room for a second try.

**Before 18:00 the same day** (no browser, one script under 500 MB, about 3 minutes):

```bash
python video/film/sound.py                     # raw.wav
```

**At 22:00**, only if Night Shift's entry is in. Close Chrome and anything else that is large. Run these in this order from the project folder:

| Start | Command | Minutes |
|---|---|---|
| 22:00 | `mkdir -p video/work/film/old && mv video/work/film/part-*.mp4 video/work/film/old/; cp video/out/kabla-demo.mp4 video/work/film/old/` | 0 |
| 22:01 | `node video/film/render.mjs still 22.8 86.8 87.2 91.3 104.2`, and look at the five pictures in `video/work/film`. These shots changed after the last stills | 1 |
| 22:02 | `SAMPLES=16 sh video/film/all.sh` in the background. It draws in story order and prints the seconds for each frame | 35 to 50 |
| 22:51 | `python video/film/finish.py` | 4 |
| 22:55 | Look at a frame every ten seconds: `ffmpeg -v error -y -i video/out/kabla-demo.mp4 -vf fps=0.1,scale=480:-1,tile=4x4 -frames:v 1 video/work/film/check.png`. Play the first five seconds with sound | 3 |
| 23:00 | Stop everything | |

`all.sh` skips parts that exist, so old parts must be moved away first, and a stopped run goes on where it was. It waits until 1.5 GB of memory is free. If nothing is printed for a minute, close more windows or start it with `NEED=1000`.

**If time runs short.** After the first part (22:02 to 22:06), read the seconds for each frame:

| Seconds a frame | Do this |
|---|---|
| up to 0.6 | go on |
| 0.6 to 0.8 | stop, delete no finished part, go on with `SAMPLES=12` |
| over 0.8 | stop, go on with `SAMPLES=8`. Under 12, fast moves get no extra renders |

At 22:35 there should be 10 parts. For every part that is missing then, go one step down in the table. What to drop, in this order: the extra renders on fast moves, then the quality of the last parts (from 1:20), then the new thumbnail (the old one still fits). Never drop `finish.py` or the look at the finished film.

**Hard stop at 23:00.** At 22:50, if parts are missing, draw them with `SAMPLES=4` (about a minute each) only if that ends by 22:54. If not, stop, and keep the old film (`video/work/film/old/kabla-demo.mp4`) as the entry until the next free hour. Don't mix old and new parts: the light has changed and the cut would show.

## Stills without the laptop

`.github/workflows/film-stills.yml` draws small, rough pictures on a GitHub runner. It is started by hand only, runs one job of 28 minutes at most, and takes the pictures of the app from the branch `film-assets`.

```bash
gh workflow run film-stills.yml -f times="0.5 8.2 49 97.2"
```

Used so far: 2 runs on 22 Dec, 50 pictures, 9 runner-minutes. Limit for this film: 10 runner-hours. Before a run, check that no other film job runs in the account.

Coastlines: Natural Earth, through `world-atlas`. Typeface: Archivo (SIL Open Font License).
`words.py` needs a speech-to-text file of the narration with the time of each word (`video/work/asr/transcript.json`).
