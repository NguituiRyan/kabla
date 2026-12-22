// Pictures of the live page for the deck: node video/stills.mjs
import path from "node:path";
import { chrome, sleep } from "./cdp.mjs";
const URL_ = process.env.KABLA_URL || "https://kabla-check.vercel.app/", OUT = path.join(import.meta.dirname, "..", "proposal", "img");
const { page, close } = await chrome();
const open = async (n, lang = "en") => { await page.goto(URL_); await page.until("document.querySelectorAll('.sample').length === 4"); await page.eval(`document.querySelector('[data-lang=${lang}]').click()`); await sleep(500); await page.eval(`document.querySelectorAll('.sample')[${n}].click()`); await page.until("document.querySelector('.log')"); await sleep(700); };
try {
  await page.size(1440, 860, 2);
  await page.goto(URL_); await page.until("document.querySelector('.poster .chop')"); await sleep(600);
  await page.still(path.join(OUT, "start.png"));
  await open(0); await page.still(path.join(OUT, "verdict.png"));
  await page.eval("document.querySelectorAll('.findings .link')[0].click()"); await sleep(900); await page.eval("scrollTo(0,0)"); await sleep(200);
  await page.still(path.join(OUT, "quote.png"));
  await open(1); await page.eval("document.querySelectorAll('.findings .link')[2].click()"); await sleep(900); await page.eval("scrollTo(0,0)"); await sleep(200);
  await page.still(path.join(OUT, "hidden.png"));
  await page.size(390, 800, 3, true);
  await open(0, "zh"); await page.still(path.join(OUT, "phone-zh.png"));
  await open(0, "en"); await page.still(path.join(OUT, "phone-en.png"));
  await page.eval("document.querySelector('form.call').scrollIntoView()"); await sleep(300); await page.still(path.join(OUT, "phone-call.png"));
} finally { await close(); }
