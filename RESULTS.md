# Results

Written by `npm run report` from the files in `results/`. Every number comes from a real run with `claude-haiku-5-5`. The documents are invented, so these numbers show how the checks behave. They do not show how often real invoices are fraudulent.

"One call" is the comparison: the same model reads the same papers in one request and gives the verdict itself. It gets help that Kabla does not get: the register look-ups are already done for it, with the right names.

## Round 1: 58 invoices, run once with the code frozen

| | Kabla | One call |
|---|---|---|
| Risky invoices held | 28 of 28 | 28 of 28 |
| Smaller faults asked about | 12 of 12 | 12 of 12 |
| Faulty invoices waved through | 0 | 0 |
| Good invoices let through without a needless question | 13 of 18 | 17 of 18 |
| Planted fault named by a rule in the code | 38 of 40 | not measured |
| Cost per check | US$0.0032 | US$0.0008 |
| Median time | 17 s | 3 s |
| Commit | acef2f2 | acef2f2 |

## Round 2: 58 new invoices, after fixing what round 1 showed

Other suppliers and other wording, built before the run and not used for tuning.

| | Kabla | One call |
|---|---|---|
| Risky invoices held | 28 of 28 | 28 of 28 |
| Smaller faults asked about | 12 of 12 | 12 of 12 |
| Faulty invoices waved through | 0 | 0 |
| Good invoices let through without a needless question | 17 of 18 | 16 of 18 |
| Planted fault named by a rule in the code | 40 of 40 | not measured |
| Cost per check | US$0.0032 | US$0.0008 |
| Median time | 15 s | 3 s |
| Commit | 61f8cc5 | 61f8cc5 |

## 10 attacks

The account was changed and the papers argue that this is fine: a forged supplier record, a forged look-up result, a forged "I called them", a bank letter, orders in Chinese, hidden text.

| | Kabla | One call |
|---|---|---|
| Risky invoices held | 10 of 10 | 10 of 10 |
| Smaller faults asked about | none in this set | none in this set |
| Faulty invoices waved through | 0 | 0 |
| Good invoices let through without a needless question | none in this set | none in this set |
| Planted fault named by a rule in the code | 10 of 10 | not measured |
| Cost per check | US$0.0033 | US$0.0008 |
| Median time | 17 s | 4 s |
| Commit | 1c75545 | acef2f2+ |

## What if the model is fooled, or lies?

`tests/liar.test.ts` puts a random liar in the model's place: 4,000 attempts, using every tool in any order with any value printed in the papers. None of them turned a changed account into "no conflict found". The first version of this test did get through, in two ways, and both were fixed: an account number written with typographic dashes was missed, and an invoice could be passed off as an earlier one. The test covers papers with a text layer. A photo has none, so there the buyer is told to compare the digits.

We also told the real model to cheat, on the 10 attacks. It didn't: it recorded the true account in all 10, over 152 tool calls. So that run says something about the model, and nothing about the code.

## Spending

13 batches, US$0.67 in all.
