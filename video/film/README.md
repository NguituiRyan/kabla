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
python sound.py && python finish.py --email    # music, effects, loudness, and the finished files
```

| File | What it does |
|---|---|
| `core.js` | Light, lens, motion blur and film look |
| `kit.js` | Paper, letters, coins, maps, laptop, phone |
| `shots-1.js` to `shots-4.js` | The scenes, timed to the words of the narration |
| `words.js` | Captions and labels |
| `sound.py` | Music bed and effects, made from sines and noise |

Coastlines: Natural Earth, through `world-atlas`. Typeface: Archivo (SIL Open Font License).
`words.py` needs a speech-to-text file of the narration with the time of each word (`video/work/asr/transcript.json`).
