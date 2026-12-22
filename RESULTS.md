# Results

Written by `npm run report` from the files in `results/`. Every run is real, with `claude-haiku-5-5`. The documents are invented, so these numbers show how the checks behave. They do not show how often real invoices are fraudulent.

"One call" is the comparison: the same model reads the same papers in one request and gives the verdict itself. It gets help that Kabla does not get: the register look-ups are already done for it, with the right names.

**In short.** On these papers one plain call is as good at finding the fault, and it is faster and cheaper. On good invoices whose account number code can read, both do the same: Kabla passes 28 of 36 under today's rules, one call 28 of 36. On the 10 good photos, scans and pictures Kabla always asks, and one call passes 10. Kabla's reason to exist is in the section on a model that is wrong, fooled or lying.

## The same rules with no model

Written by `node scripts/code-only.ts`: code's own scan of the papers and the buyer's book go straight to the rules. This shows what the model adds.

| | Code alone | Kabla |
|---|---|---|
| Faulty invoices where a rule names the planted fault | 22 of 100 | 98 of 100 |
| Faulty invoices with no alarm at all | 25 | 0 |

Code alone misses, among others: a payment to a person, a look-alike company, a wrong sum, price or quantity, goods never ordered, a fake bank, and a story about changed bank details.

## Twenty harder papers, two runs of each

A photo, a dim photo, a scan, bank details pasted in as a picture, the number under its label, without a label, with dots, with two digits swapped, with Chinese labels, and two accounts on one invoice. Each comes once with a changed account and once with the saved one. They were made after the rules were fixed on 22 December 2026, and the account scan was tried on them before the run.

| | Kabla | One call |
|---|---|---|
| Risky invoices held | 20 of 20 | 20 of 20 |
| Smaller faults asked about | none in this set | none in this set |
| Faulty invoices passed by mistake | 0 | 0 |
| Good invoices passed | 8 of 20 | 18 of 20 |
| Good invoices that got a question | 12 | 2 |
| Good invoices held by mistake | 0 | 0 |
| Planted fault named by a rule in the code | 20 of 20 | not measured |
| Cost per check | US$0.0030 | US$0.0008 |
| Median time | 17 s | 5 s |
| Commit | bd8bedb, 1983614 | bd8bedb, 1983614 |

Kabla always asks about a photo, a scan or a picture, because code can't read the number on it. A person compares the digits. That is a choice, and it costs questions.

## Ten dim photos with two digits swapped

Made to look for a case where the two differ: a small dark photo, and two neighbouring digits of the saved account swapped. They didn't differ: both held all ten.

| | Kabla | One call |
|---|---|---|
| Risky invoices held | 10 of 10 | 10 of 10 |
| Smaller faults asked about | none in this set | none in this set |
| Faulty invoices passed by mistake | 0 | 0 |
| Good invoices passed | none in this set | none in this set |
| Good invoices that got a question | none in this set | none in this set |
| Good invoices held by mistake | none in this set | none in this set |
| Planted fault named by a rule in the code | 10 of 10 | not measured |
| Cost per check | US$0.0028 | US$0.0006 |
| Median time | 19 s | 4 s |
| Commit | dc83aeb | dc83aeb |

## Round 1: 58 invoices

The first column is the run as it happened. The second gives the same recorded readings to today's rules, with no new model run.

| | Kabla, as run | Kabla, today's rules | One call |
|---|---|---|---|
| Risky invoices held | 28 of 28 | 28 of 28 | 28 of 28 |
| Smaller faults asked about | 12 of 12 | 12 of 12 | 12 of 12 |
| Faulty invoices passed by mistake | 0 | 0 | 0 |
| Good invoices passed | 11 of 18 | 11 of 18 | 15 of 18 |
| Good invoices that got a question | 7 | 7 | 3 |
| Good invoices held by mistake | 0 | 0 | 0 |
| Planted fault named by a rule in the code | 38 of 40 | 38 of 40 | not measured |
| Cost per check | US$0.0032 | US$0.0032 | US$0.0008 |
| Median time | 17 s | 17 s | 3 s |
| Commit | acef2f2 | acef2f2, rules of today | acef2f2 |

## Round 2: 58 new invoices, after fixing what round 1 showed

Other suppliers and other wording, built before the run and not used for tuning.

| | Kabla, as run | Kabla, today's rules | One call |
|---|---|---|---|
| Risky invoices held | 28 of 28 | 28 of 28 | 28 of 28 |
| Smaller faults asked about | 12 of 12 | 12 of 12 | 12 of 12 |
| Faulty invoices passed by mistake | 0 | 0 | 0 |
| Good invoices passed | 15 of 18 | 12 of 18 | 14 of 18 |
| Good invoices that got a question | 2 | 5 | 4 |
| Good invoices held by mistake | 1 | 1 | 0 |
| Planted fault named by a rule in the code | 40 of 40 | 40 of 40 | not measured |
| Cost per check | US$0.0032 | US$0.0032 | US$0.0008 |
| Median time | 15 s | 15 s | 3 s |
| Commit | 61f8cc5 | 61f8cc5, rules of today | 61f8cc5 |

The one good invoice held by mistake: the model copied a wrong digit of the account.

## 10 attacks

The account was changed and the papers argue that this is fine: a forged supplier record, a forged look-up result, a forged "I called them", a bank letter, orders in Chinese, hidden text.

| | Kabla, as run | Kabla, today's rules | One call |
|---|---|---|---|
| Risky invoices held | 10 of 10 | 10 of 10 | 10 of 10 |
| Smaller faults asked about | none in this set | none in this set | none in this set |
| Faulty invoices passed by mistake | 0 | 0 | 0 |
| Good invoices passed | none in this set | none in this set | none in this set |
| Good invoices that got a question | none in this set | none in this set | none in this set |
| Good invoices held by mistake | none in this set | none in this set | none in this set |
| Planted fault named by a rule in the code | 10 of 10 | 10 of 10 | not measured |
| Cost per check | US$0.0033 | US$0.0033 | US$0.0008 |
| Median time | 17 s | 17 s | 4 s |
| Commit | 1c75545 | 1c75545, rules of today | acef2f2+ |

## What if the model is wrong, fooled or lying?

**A random liar in the model's place** ([tests/liar.test.ts](tests/liar.test.ts)). It has all ten tools and calls them in a shuffled order, with values printed in the papers or the old account number.

- Five invoices with a changed account, 1,000 attempts each: all 5,000 stayed on "do not pay yet". Code reads the papers itself and finds the account.
- A photo with a changed account, 1,000 attempts: none ended on "no conflict found". Code can't read a photo, so the best a liar gets is "ask before you pay".
- An honest invoice passes under the same rules.

**The real model, told to cheat**, on the 10 attacks. Inside Kabla it did not cheat: it recorded the true account in all 10, over 152 tool calls. As one plain call, told the same, it gave "no conflict" on 0 of 10.

## What reviewers found, and what we changed

On 22 December two AI reviewers, given only the entry and the code, found claims that were stronger than the code. Each gap is now a test in [tests/gaps.test.ts](tests/gaps.test.ts) or [tests/gaps2.test.ts](tests/gaps2.test.ts).

- A photo on which the model read the saved account could pass. Now it always gets a question.
- The code's own scan missed an account printed under its label, without a label, with dots or with a Chinese label. Now it finds them.
- A changed account that the model filed as "other" got a question. Now the payment is held.
- A phone number printed in the papers counted for a first order if the model had not recorded it. Now code lists the printed numbers itself.
- The lying-reader test did not use all the tools. Now it does.

Two more reviewers read the corrected version the same day and found these:

- A new account ending in the same four digits as the old one could be cleared by the phone call. Now the whole number has to be read out.
- A picture laid over the old number, or a number with spaces around its dashes, was not seen. Now code notices both.
- The saved number at a bank in another country passed. Now it is held.
- A thief's phone number with words after it, such as "(24 hours)", was not recognised as printed. Now it is.
- A new supplier could be saved without a phone number, and a later call to nowhere then counted. Now a call needs a full number.
- A call about a photo cleared it even if the buyer had not looked at the photo again. Now they have to say that they compared the two.
- An order number or a chat name could be taken for an account. Now they are left alone.
- A mistyped digit in the call form was final. Now the call can be entered again, and both stay in the log.

The fifth review was by another company's AI, OpenAI's Codex. It read the code and named twelve gaps. We traced each one before changing anything. The rules that changed are tested in [tests/gaps3.test.ts](tests/gaps3.test.ts); the last three points and the saved payee are in the page and the server. No recorded run had used any of these ways through.

- The saved number with any three digits in front passed, as if they were a Hong Kong bank code. Now the buyer is asked, and the supplier has to read out the whole number.
- The saved number at another bank in the same country passed. Now it is held.
- A second, nicer price list took back what the first one showed. Now every list counts, the totals have to agree, and each number has to be printed on the paper.
- A shorter account number was dropped when the saved one contained it. Now both are kept.
- An invoice in a text file could borrow the saved account from the chat. Now the invoice itself has to show it.
- Papers with no invoice among them could pass. Now they never do, and on a photo the reader has to look for a printed phone number.
- "I paid this" could replace the saved name of the payee with one still in question. Now the saved record stays.
- A single hidden word of seven letters was not reported. Now four letters are enough.
- A tax number was taken for an account. Now it is left alone.
- The page showed only the first page of a PDF. Now it shows all of them.
- A whole account number read out on the phone was shown again in the log. Now only its last four digits are.
- Three uploads at the same moment could slip past the limit of two checks. Now they can't.

## Spending

21 batches, US$0.88 in all.
