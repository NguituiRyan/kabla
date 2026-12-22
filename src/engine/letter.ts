// The message to the seller. Fixed text, not the model's: it may reach a thief who has taken over the
// seller's email, so it never mentions what Kabla found about the account and never writes out an account number.
import type { Decision } from "./types.ts";

export type LetterLang = "en" | "zh-Hant" | "zh-Hans";
type Say = Record<LetterLang, (p: Record<string, string>) => string>;

const ASK: Record<string, Say> = {
  line_sum_wrong: { en: (p) => `Please check the line "${p.item}". Quantity times unit price does not give the amount shown.`, "zh-Hant": (p) => `請核對「${p.item}」一行：數量乘以單價，與所列金額不符。`, "zh-Hans": (p) => `请核对“${p.item}”一行：数量乘以单价，与所列金额不符。` },
  total_wrong: { en: () => "Please check the total. The lines do not add up to it.", "zh-Hant": () => "請核對總額：各項金額相加與總額不符。", "zh-Hans": () => "请核对总额：各项金额相加与总额不符。" },
  item_not_ordered: { en: (p) => `"${p.item}" is not in our order. Please explain it or take it off.`, "zh-Hant": (p) => `我們的訂單沒有「${p.item}」，請解釋，或從發票中刪去。`, "zh-Hans": (p) => `我们的订单没有“${p.item}”，请解释，或从发票中删去。` },
  price_differs: { en: (p) => `Our order has "${p.item}" at ${p.ordered} each. The invoice has ${p.billed}. Please confirm.`, "zh-Hant": (p) => `「${p.item}」訂單單價為 ${p.ordered}，發票為 ${p.billed}，請確認。`, "zh-Hans": (p) => `“${p.item}”订单单价为 ${p.ordered}，发票为 ${p.billed}，请确认。` },
  quantity_differs: { en: (p) => `We ordered ${p.ordered} of "${p.item}". The invoice has ${p.billed}. Please confirm.`, "zh-Hant": (p) => `「${p.item}」：我們訂購的數量為 ${p.ordered}，發票所列為 ${p.billed}，請確認。`, "zh-Hans": (p) => `“${p.item}”：我们订购的数量为 ${p.ordered}，发票所列为 ${p.billed}，请确认。` },
  total_differs: { en: (p) => `Our order comes to ${p.ordered}. The invoice comes to ${p.billed}. Please explain the difference.`, "zh-Hant": (p) => `訂單總額為 ${p.ordered}，發票總額為 ${p.billed}，請說明差額。`, "zh-Hans": (p) => `订单总额为 ${p.ordered}，发票总额为 ${p.billed}，请说明差额。` },
  currency_differs: { en: () => "Please confirm the currency.", "zh-Hant": () => "請確認付款貨幣。", "zh-Hans": () => "请确认付款货币。" },
  deposit_differs: { en: (p) => `We agreed a deposit of ${p.agreed}%. The invoice asks for ${p.billed}%. Please correct it.`, "zh-Hant": (p) => `我們約定的訂金為 ${p.agreed}%，發票要求 ${p.billed}%，請更正。`, "zh-Hans": (p) => `我们约定的订金为 ${p.agreed}%，发票要求 ${p.billed}%，请更正。` },
  company_not_found: { en: () => "Please send us your Hong Kong business registration number.", "zh-Hant": () => "請提供貴公司的香港商業登記號碼。", "zh-Hans": () => "请提供贵公司的香港商业登记号码。" },
  payee_other_script: { en: () => "Please confirm your company's full registered name in English and in Chinese.", "zh-Hant": () => "請確認貴公司註冊的中英文全名。", "zh-Hans": () => "请确认贵公司注册的中英文全名。" },
  already_paid: { en: (p) => `Our records show that invoice ${p.no} was already paid. Please check.`, "zh-Hant": (p) => `我們的記錄顯示發票 ${p.no} 已經付款，請核對。`, "zh-Hans": (p) => `我们的记录显示发票 ${p.no} 已经付款，请核对。` },
};
const CALL: Record<LetterLang, [known: string, first: string]> = {
  en: ["Before we pay, we will phone you on the number we already have and ask you to read the account number to us.", "Before we pay, we will phone your company's main line and ask you to read the account number to us."],
  "zh-Hant": ["付款前，我們會致電我們早前已儲存的貴公司電話號碼，請貴公司讀出收款戶口號碼。", "付款前，我們會致電貴公司的總機，請貴公司讀出收款戶口號碼。"],
  "zh-Hans": ["付款前，我们会致电我们早前已保存的贵公司电话号码，请贵公司读出收款账号。", "付款前，我们会致电贵公司的总机，请贵公司读出收款账号。"],
};
const OPEN: Record<LetterLang, (no: string) => string> = {
  en: (no) => `Hello, thank you for ${no ? `invoice ${no}` : "your invoice"}.`,
  "zh-Hant": (no) => `你好，多謝貴公司發來${no ? `發票 ${no}` : "發票"}。`,
  "zh-Hans": (no) => `你好，谢谢贵公司发来${no ? `发票 ${no}` : "发票"}。`,
};
const END: Record<LetterLang, string> = { en: "Thank you.", "zh-Hant": "謝謝。", "zh-Hans": "谢谢。" };

export function letter(d: Decision, invoiceNo: string, lang: LetterLang): string {
  const open = d.findings.filter((f) => !f.settled && f.severity !== "note");
  if (!open.length || d.verdict === "incomplete") return "";
  const asks = open.flatMap((f) => (ASK[f.id] ? [ASK[f.id]![lang](f.params)] : []));
  const callFirst = open.some((f) => f.id === "first_order");
  if (open.some((f) => !ASK[f.id] || f.severity === "hold")) asks.push(CALL[lang][callFirst ? 1 : 0]);
  return [OPEN[lang](invoiceNo), ...asks, END[lang]].join("\n");
}
export const LETTER_IDS = Object.keys(ASK);
