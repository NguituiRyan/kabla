# Kabla

*Kabla* is Swahili for "before". It checks an overseas supplier's invoice before a small importer pays it by bank transfer.

**Try it: https://kabla-check.vercel.app** (recorded runs on invented documents, no sign-in)

A trader in Nairobi gets an invoice from a Hong Kong supplier they have paid before. Everything looks right, but the account number is new. If a thief sent it, the money is usually hard to get back once the transfer leaves. Kabla reads the invoice, the order and the chat, compares them with the trader's own records and with Hong Kong's public registers, and says what does not match. Then it asks for a phone call, to a number the trader already had or found alone.

## How it works

1. **Claude reads.** The agent opens each document, sorts it, copies facts with an exact quote, looks up the supplier, the company and the bank, and reports warning signs. It chooses its own steps. The code answers each turn with what is still missing.
2. **Code checks the quotes.** A quote that is not in the document is refused. Code also reads the papers by itself. In the text of a PDF it looks for account numbers, phone numbers, email addresses and text a person can't see, whether or not the model mentions them. When a picture lies over a number or could hold the bank details, code says it can't vouch for the paper.
3. **Code decides.** The verdict comes from plain rules in [`src/engine/decide.ts`](src/engine/decide.ts), not from the model. The model or a document can raise the alarm. Neither can clear a changed account. Prices, names and goods still rest on the model's reading, but every number it copies has to be printed on the paper, or the buyer is asked.
4. **A person settles it.** Only the buyer's own supplier book, or a phone call the buyer records, can clear a changed account. A call to a number printed in the documents does not count, unless the buyer had already saved that number. If the old and the new account end in the same four digits, or differ only by a bank code in front, the supplier has to read out the whole number.
5. **Every step is logged.** Each line is sealed with the one before it (SHA-256), so a change to one line shows. The seal has no secret key, so it does not stop someone who rewrites the whole log.

The four results are *Do not pay yet*, *Ask first*, *No conflict found* and *Not finished*. Kabla never says a payment is safe, and it has no tool that pays, approves or deletes anything.

## What we measured

All numbers come from real runs with Claude Haiku 5.5 on invented documents. The full tables are in [RESULTS.md](RESULTS.md), and every run is in [`results/`](results).

- **146 invented invoices, 100 of them faulty.** None of the faulty ones ended in "no conflict found". That covers two rounds of 58, 20 harder papers (photos, scans, odd layouts) and 10 dim photos with two digits swapped.
- **Good invoices get more questions than they should.** Under today's rules 28 of the 46 good ones pass, 17 get a question and 1 is held, because the model misread a digit. Ten of the questions are about photos and scans, where Kabla always asks, because code can't read the number. Of the 36 whose number code can read, 28 pass.
- **One plain call to the same model does as well on these papers.** It was handed the answers of the registers, which Kabla looks up itself. It also held or questioned every faulty one, and held all 10 attacks. It passed 38 of the 46 good ones: the same 28 of 36 with a readable number, and all ten photos and scans. It is faster (about 4 s against 16 s) and cheaper (US$0.0008 against US$0.0032). So accuracy is not our claim.
- **Code alone is not enough.** The same rules with no model name every planted fault on 22 of the 100 faulty invoices, and raise no alarm at all on 25. Kabla does on 98. Code can match a number. It takes a model to see a forged story, a look-alike company or goods that were never ordered.
- **What the extra steps buy is a rule the model can't break.** In [`tests/liar.test.ts`](tests/liar.test.ts) a random liar takes the model's place, with every tool, for 5,000 attempts on invoices with a changed account. All 5,000 stayed on "do not pay yet". On a photo, where code can't read the number, 1,000 attempts gave no "no conflict found". With one plain call, the model's word is the verdict.

Limits: the documents are invented, and we have not tested with real importers yet. Code can't read a photo or a scan, so there Kabla relies on the model's eyes and asks the buyer to compare the digits. Code also misses an account written out in words or drawn as shapes instead of text. No good invoice in our sets has a logo; a wide or large one will bring an extra question. Kabla can't tell whether a supplier delivers good goods. A thief who controls the supplier's real phone line would get past the call. Kabla reads with Claude, and Anthropic does not offer Claude in Hong Kong. So it is for buyers in countries where Claude is offered, such as Kenya. Use inside Hong Kong would need another model for the reading step, and we have not tested one. The recorded runs on the public page call no model. The Chinese text was written by an AI and has not been checked by a native speaker.

## Run it

You need Node 24 or newer.

```bash
npm install
npm start
```

Then open http://localhost:4170. The prepared cases work without a key. To check your own documents, copy `.env.example` to `.env`, add your Claude API key and start again. Your files go to Anthropic's Claude API to be read. Company names and numbers go to Hong Kong's Companies Registry; the list of banks is downloaded. Nothing else leaves your computer, and your supplier book stays in `data/book.json`.

```bash
npm test          # rules, agent loop, server and the lying-reader test; no key needed
npm run case -- samples/new-account     # one case in the terminal; uses your key
npm run eval -- test2 agent my1          # a whole set, about US$0.19; uses your key
```

`cases/build.py` makes the documents (Python with PyMuPDF and Pillow).

`video/` holds everything behind the demo film. The scenes are drawn frame by frame with three.js around pictures of the real app; [video/film/README.md](video/film/README.md) says how.

## What is real and what is not

- **Real:** the agent, the rules, the runs and their costs, and the look-ups in Hong Kong's [Companies Registry open data](https://data.cr.gov.hk/) and the [HKMA register](https://apidocs.hkma.gov.hk/).
- **Invented:** every company, person, bank, account and phone number in the cases. Invented companies are answered from a small register marked "test register" on the page.
- **Played back:** the public page replays recorded runs, faster than they ran. Your browser works out the verdict again from the log.

## Who made this

Ryan Nguitui Kamau, a student at Strathmore University in Nairobi, entered this for the Hong Kong AI Agent Challenge 2026. The code, text and test documents were written by an AI agent (Claude Code) working for Ryan. OpenAI's Codex reviewed the code and the proposal; what it found is listed in [RESULTS.md](RESULTS.md). Everything in this repository was made for this entry, from 22 December 2026. It uses the [Anthropic SDK](https://github.com/anthropics/anthropic-sdk-typescript), [PDF.js](https://mozilla.github.io/pdf.js/) and the [Archivo](https://github.com/Omnibus-Type/Archivo) typeface.

MIT licence.
