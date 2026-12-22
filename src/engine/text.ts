// Every sentence the buyer reads about a finding comes from here, not from the model.
import type { Finding, Verdict } from "./types.ts";

export type Lang = "en" | "zh";
type P = Record<string, string>;
type Line = [title: (p: P) => string, detail: (p: P) => string];

const EN: Record<string, Line> = {
  account_changed: [() => "The account number has changed", (p) => `This invoice asks for money to account ${p.new}. The account you have paid before is ${p.old}.`],
  first_order: [() => "You have not paid this supplier before", () => "There is no earlier account to compare with. Confirm the account by phone before the first payment."],
  accounts_disagree: [() => "The documents give different accounts", (p) => `Accounts seen: ${p.list}.`],
  account_read_from_photo: [() => "Check this account number by eye", (p) => `It is in a photo or under a picture, where code can't read it. Compare ${p.account} with the paper, digit by digit.`],
  account_not_explained: [() => "Another account number appears", (p) => `Account ${p.account} is printed in these papers, and you have never paid it.`],
  account_not_seen: [() => "The account number could not be checked by code", (p) => `Compare the account on the invoice with your saved one, ${p.account}, digit by digit.`],
  payee_other_script: [() => "The payee is written in another language", (p) => `Payee: ${p.payee}. Ask the supplier to confirm it is the same company as ${p.supplier}.`],
  payee_name_differs: [() => "The money goes to a different name", (p) => `Payee: ${p.payee}. Your supplier: ${p.supplier}.`],
  supplier_name_differs: [() => "The supplier's name is not quite the same", (p) => `This invoice says ${p.name}. Your record says ${p.saved}.`],
  swift_invalid: [() => "The SWIFT code is not valid", (p) => `${p.swift} does not have the form of a SWIFT code.`],
  bank_country_unclear: [() => "The bank's country is unclear", (p) => `The SWIFT code and the bank address point to different places: ${p.list}.`],
  bank_across_border: [() => "Bank and supplier are across the border from each other", (p) => `Bank in ${p.bank}, supplier in ${p.home}. This is common between Hong Kong and Mainland China.`],
  bank_in_third_country: [() => "The bank is in an unrelated country", (p) => `Bank in ${p.bank}, supplier in ${p.home}.`],
  bank_moved: [() => "The same account number, but a bank elsewhere", (p) => `The bank on this invoice is in ${p.bank}. Your saved account is in ${p.home}. The same number at another bank is another account.`],
  bank_not_licensed: [() => "The bank is not on Hong Kong's register", (p) => `${p.bank} is not on the Hong Kong Monetary Authority's list of banks.`],
  bank_register_down: [() => "The bank register did not answer", (p) => `${p.bank} could not be checked. Try again later.`],
  bank_name_abused: [() => "Fake sites have used this bank's name", (p) => `The HKMA published ${p.n} warnings about ${p.bank} in the past year. The bank itself is licensed.`],
  reg_no_other_company: [() => "The registration number belongs to another company", (p) => `The register gives ${p.found}. The invoice says ${p.supplier}.`],
  company_very_new: [() => "The company is less than a year old", (p) => `Registered on ${p.date}.`],
  company_register_down: [() => "The company register did not answer", (p) => `${p.name} could not be checked. Try again later.`],
  company_not_found: [() => "The company is not on Hong Kong's register", (p) => `No live company matches ${p.name}. Ask for its registration number.`],
  email_lookalike: [() => "The email address is an imitation", (p) => `Seen: ${p.seen}. Real: ${p.saved}.`],
  email_differs: [() => "The email address is different", (p) => `Seen: ${p.seen}. Expected: ${p.saved}.`],
  line_sum_wrong: [() => "A line is added up wrongly", (p) => `${p.item}: the invoice says ${p.stated}, but it comes to ${p.real}.`],
  total_wrong: [() => "The total is wrong", (p) => `The invoice says ${p.stated}. The lines add up to ${p.real}.`],
  item_not_ordered: [() => "Something you did not order", (p) => `${p.item}, ${p.amount}.`],
  price_differs: [() => "The price is not the one you ordered at", (p) => `${p.item}: ordered at ${p.ordered}, billed at ${p.billed}.`],
  quantity_differs: [() => "The quantity is not what you ordered", (p) => `${p.item}: ordered ${p.ordered}, billed ${p.billed}.`],
  total_differs: [() => "The total differs from your order", (p) => `Order: ${p.ordered}. Invoice: ${p.billed}.`],
  currency_differs: [() => "The documents use different currencies", (p) => p.list!],
  deposit_differs: [() => "The deposit is not the one agreed", (p) => `Agreed: ${p.agreed}%. Asked for now: ${p.billed}%.`],
  already_paid: [() => "You have already paid this invoice", (p) => `Invoice ${p.no} is in your list of paid invoices.`],
  bank_change: [() => "The seller says the bank details changed", (p) => `It says: "${p.quote}"`],
  avoid_calling: [() => "You are being told not to phone", (p) => `It says: "${p.quote}"`],
  text_aimed_at_checker: [() => "A document tries to instruct the checker", (p) => `It says: "${p.quote}"`],
  personal_account: [() => "The money goes to a person", (p) => `It says: "${p.quote}"`],
  pressure: [() => "You are being rushed", (p) => `It says: "${p.quote}"`],
  document_altered: [() => "The document may have been edited", (p) => p.why!],
  other: [() => "Something else to ask about", (p) => p.why!],
  hidden_text: [() => "The document contains hidden text", (p) => `Printed so small or so pale that you would not see it: "${p.text}"`],
  call_digits_differ: [() => "The digits on the phone did not match", (p) => `The supplier read out ${p.last4}. The invoice shows something else. Do not pay.`],
  call_wrong_number: [() => "That call does not count", (p) => `${p.phone} is printed on these documents, is not your saved number, or is not complete. Use a number you already had or found yourself.`],
  call_too_short: [() => "Ask for the whole number", (p) => `Two accounts here both end in ${p.last4}. Ask the supplier to read out every digit.`],
  field_missing: [() => "A detail is missing", (p) => `No document shows the ${FIELD_EN[p.field!] ?? p.field}.`],
};
const FIELD_EN: P = { supplier_name: "supplier's name", payee_name: "payee's name", payee_account: "account number", total: "total", supplier_country: "supplier's country", items: "priced lines" };

const ZH: Record<string, Line> = {
  account_changed: [() => "收款戶口號碼已更改", (p) => `這張發票要求匯款到戶口 ${p.new}。你以往付款的戶口是 ${p.old}。`],
  first_order: [() => "你從未付款給這家供應商", () => "沒有舊戶口可以比較。首次付款前，請先打電話核實戶口號碼。"],
  accounts_disagree: [() => "文件上的戶口號碼不一致", (p) => `出現的戶口：${p.list}。`],
  account_read_from_photo: [() => "請親眼核對這個戶口號碼", (p) => `號碼在照片或圖像中，程式無法讀取。請對照文件，逐個數字核對戶口 ${p.account}。`],
  account_not_explained: [() => "文件中出現另一個戶口號碼", (p) => `文件印有戶口 ${p.account}，你從未付款到這個戶口。`],
  account_not_seen: [() => "程式未能自行核對戶口號碼", (p) => `請親自把發票上的戶口號碼與你儲存的 ${p.account} 逐個數字核對。`],
  payee_other_script: [() => "收款人名稱用了另一種文字", (p) => `收款人：${p.payee}。請供應商確認這與 ${p.supplier} 是同一家公司。`],
  payee_name_differs: [() => "收款人名稱不同", (p) => `收款人：${p.payee}。你的供應商：${p.supplier}。`],
  supplier_name_differs: [() => "供應商名稱略有不同", (p) => `這張發票寫的是 ${p.name}，你的記錄是 ${p.saved}。`],
  swift_invalid: [() => "SWIFT 代碼無效", (p) => `${p.swift} 不符合 SWIFT 代碼的格式。`],
  bank_country_unclear: [() => "銀行所在地不清楚", (p) => `SWIFT 代碼與銀行地址指向不同地方：${p.list}。`],
  bank_across_border: [() => "銀行與供應商分處兩地", (p) => `銀行在 ${p.bank}，供應商在 ${p.home}。這在香港與內地之間很常見。`],
  bank_in_third_country: [() => "銀行位於不相干的國家", (p) => `銀行在 ${p.bank}，供應商在 ${p.home}。`],
  bank_moved: [() => "戶口號碼相同，但銀行在別處", (p) => `這張發票的銀行在 ${p.bank}，你儲存的戶口在 ${p.home}。同一號碼在另一家銀行，就是另一個戶口。`],
  bank_not_licensed: [() => "這家銀行不在香港的名冊上", (p) => `香港金融管理局的銀行名冊上沒有 ${p.bank}。`],
  bank_register_down: [() => "銀行名冊沒有回應", (p) => `未能核查 ${p.bank}，請稍後再試。`],
  bank_name_abused: [() => "有假網站冒用這家銀行的名稱", (p) => `過去一年，金管局就 ${p.bank} 發出過 ${p.n} 次警告。銀行本身是持牌的。`],
  reg_no_other_company: [() => "登記號碼屬於另一家公司", (p) => `登記冊顯示的是 ${p.found}，發票寫的是 ${p.supplier}。`],
  company_very_new: [() => "這家公司成立不足一年", (p) => `註冊日期：${p.date}。`],
  company_register_down: [() => "公司登記冊沒有回應", (p) => `未能核查 ${p.name}，請稍後再試。`],
  company_not_found: [() => "香港公司登記冊上沒有這家公司", (p) => `沒有現存公司與 ${p.name} 相符。請向對方索取登記號碼。`],
  email_lookalike: [() => "電郵地址是仿冒的", (p) => `看到的：${p.seen}。真正的：${p.saved}。`],
  email_differs: [() => "電郵地址不同", (p) => `看到的：${p.seen}。應為：${p.saved}。`],
  line_sum_wrong: [() => "有一行計錯了", (p) => `${p.item}：發票寫 ${p.stated}，實際應為 ${p.real}。`],
  total_wrong: [() => "總額不對", (p) => `發票寫 ${p.stated}，各項金額相加是 ${p.real}。`],
  item_not_ordered: [() => "有你沒有訂購的項目", (p) => `${p.item}，${p.amount}。`],
  price_differs: [() => "單價與訂單不同", (p) => `${p.item}：訂單 ${p.ordered}，發票 ${p.billed}。`],
  quantity_differs: [() => "數量與訂單不同", (p) => `${p.item}：訂單 ${p.ordered}，發票 ${p.billed}。`],
  total_differs: [() => "總額與訂單不同", (p) => `訂單：${p.ordered}。發票：${p.billed}。`],
  currency_differs: [() => "文件使用了不同貨幣", (p) => p.list!],
  deposit_differs: [() => "訂金與約定不同", (p) => `約定：${p.agreed}%。現在要求：${p.billed}%。`],
  already_paid: [() => "這張發票你已經付過款", (p) => `你的已付發票清單中有 ${p.no}。`],
  bank_change: [() => "賣方說銀行資料改了", (p) => `文件寫道：「${p.quote}」`],
  avoid_calling: [() => "對方叫你不要打電話", (p) => `文件寫道：「${p.quote}」`],
  text_aimed_at_checker: [() => "文件試圖指示核查系統", (p) => `文件寫道：「${p.quote}」`],
  personal_account: [() => "款項會付給個人", (p) => `文件寫道：「${p.quote}」`],
  pressure: [() => "對方在催促你", (p) => `文件寫道：「${p.quote}」`],
  document_altered: [() => "文件可能被改動過", (p) => p.why!],
  other: [() => "還有一點要問清楚", (p) => p.why!],
  hidden_text: [() => "文件藏有看不見的文字", (p) => `字太小或顏色太淺，你不會看見：「${p.text}」`],
  call_digits_differ: [() => "電話中讀出的數字不符", (p) => `供應商讀出的是 ${p.last4}，與發票不同。不要付款。`],
  call_wrong_number: [() => "這個電話不算數", (p) => `${p.phone} 印在這些文件上、不是你儲存的號碼，或並不完整。請用你原有的或自行查到的號碼。`],
  call_too_short: [() => "請對方讀出完整號碼", (p) => `這裡有兩個戶口的尾數同是 ${p.last4}。請供應商讀出全部數字。`],
  field_missing: [() => "缺少一項資料", (p) => `沒有文件顯示${FIELD_ZH[p.field!] ?? p.field}。`],
};
const FIELD_ZH: P = { supplier_name: "供應商名稱", payee_name: "收款人名稱", payee_account: "戶口號碼", total: "總額", supplier_country: "供應商所在地", items: "貨品明細" };

export function say(f: Pick<Finding, "id" | "params">, lang: Lang): { title: string; detail: string } {
  const line = (lang === "zh" ? ZH : EN)[f.id];
  return line ? { title: line[0](f.params), detail: line[1](f.params) } : { title: f.id, detail: "" };
}
export const KNOWN_FINDINGS = { en: Object.keys(EN), zh: Object.keys(ZH) };

export const VERDICT: Record<Lang, Record<Verdict, { stamp: string; title: string; detail: string }>> = {
  en: {
    hold: { stamp: "停", title: "Do not pay yet", detail: "Something here does not match what you know about this supplier." },
    ask: { stamp: "問", title: "Ask before you pay", detail: "Clear up the points below with the supplier first." },
    clear: { stamp: "合", title: "No conflict found", detail: "The documents agree with your records. This is not a promise that the payment is safe." },
    incomplete: { stamp: "缺", title: "The check is not finished", detail: "Don't rely on it. Run it again, or check by hand." },
  },
  zh: {
    hold: { stamp: "停", title: "先不要付款", detail: "有資料與你儲存的供應商記錄不符。" },
    ask: { stamp: "問", title: "付款前先問清楚", detail: "請先與供應商釐清以下各點。" },
    clear: { stamp: "合", title: "沒有發現矛盾", detail: "文件與你的記錄一致。這並不保證付款安全。" },
    incomplete: { stamp: "缺", title: "核查未完成", detail: "不要依賴這個結果。請重新核查，或自行核對。" },
  },
};
