import { normalizeForSearch } from "./persianNormalizer";

export type CurrencyUnit = "rial" | "toman" | "eur" | "usd" | "unknown";

export interface ParsedReceiptMeta {
  bankName: string | null;
  amountValue: number | null;
  currency: CurrencyUnit;
  amountDisplay: string | null;
  persianDate: string | null;
  trackingCode: string | null;
  cardOrIban: string | null;
}

const KNOWN_BANKS: Array<{ name: string; keywords: string[] }> = [
  { name: "بلوبانک", keywords: ["بلوبانک", "بلو بانک", "blubank", "blu "] },
  { name: "ملت", keywords: ["بانک ملت", "همراه بانک ملت", "mellat"] },
  { name: "ملی", keywords: ["بانک ملی", "بام بانک ملی", "ملی ایران", "melli"] },
  { name: "سامان", keywords: ["بانک سامان", "موبایلت", "saman"] },
  { name: "پارسیان", keywords: ["بانک پارسیان", "پارسیان", "parsian"] },
  { name: "صادرات", keywords: ["بانک صادرات", "صادرات", "saderat"] },
  { name: "تجارت", keywords: ["بانک تجارت", "تجارت", "tejarat"] },
  { name: "سپه", keywords: ["بانک سپه", "سپه", "sepah"] },
  { name: "پاسارگاد", keywords: ["پاسارگاد", "ویپاد", "pasargad"] },
  { name: "رسالت", keywords: ["رسالت", "قرض الحسنه رسالت"] },
  { name: "رفاه", keywords: ["رفاه کارگران", "بانک رفاه"] },
  { name: "کشاورزی", keywords: ["بانک کشاورزی", "کشاورزی"] },
  { name: "مسکن", keywords: ["بانک مسکن", "مسکن"] },
  { name: "شهر", keywords: ["بانک شهر"] },
  { name: "دی", keywords: ["بانک دی"] },
  { name: "آینده", keywords: ["بانک آینده", "آباند"] },
  { name: "سینا", keywords: ["بانک سینا"] },
  { name: "کارآفرین", keywords: ["کارآفرین"] },
  { name: "Hetzner", keywords: ["hetzner"] },
];

const CURRENCY_LABELS: Record<CurrencyUnit, string> = {
  rial: "ریال",
  toman: "تومان",
  eur: "یورو",
  usd: "دلار",
  unknown: "",
};

function toAsciiDigits(text: string): string {
  return text.replace(/[\u06F0-\u06F9\u0660-\u0669]/g, (ch) => {
    const code = ch.charCodeAt(0);
    if (code >= 0x06f0 && code <= 0x06f9) return String(code - 0x06f0);
    return String(code - 0x0660);
  });
}

export function formatAmountPersian(
  value: number,
  currency: CurrencyUnit
): string {
  const formatted = new Intl.NumberFormat("fa-IR").format(value);
  const unit = CURRENCY_LABELS[currency];
  return unit ? `${formatted} ${unit}` : formatted;
}

export function parseReceiptMeta(rawText: string): ParsedReceiptMeta {
  if (!rawText.trim()) {
    return {
      bankName: null,
      amountValue: null,
      currency: "unknown",
      amountDisplay: null,
      persianDate: null,
      trackingCode: null,
      cardOrIban: null,
    };
  }

  const normalized = normalizeForSearch(rawText);
  const ascii = toAsciiDigits(rawText)
    .replace(/[\u060C\u066C]/g, ",")
    .replace(/ي/g, "ی")
    .replace(/ك/g, "ک");

  // 1. Bank detection
  let bankName: string | null = null;
  for (const bank of KNOWN_BANKS) {
    if (bank.keywords.some((kw) => normalized.includes(normalizeForSearch(kw)))) {
      bankName = bank.name;
      break;
    }
  }

  // 2. Amount + Currency extraction
  let amountValue: number | null = null;
  let currency: CurrencyUnit = "unknown";

  const amountMatch = ascii.match(
    /(?:مبلغ|amount)[^0-9€$]{0,16}(€|\$)?\s*(\d{1,3}(?:,\d{3})+|\d+(?:\.\d{1,2})?)\s*(ریال|تومان|irr|irt|eur|usd)?/i
  );

  if (amountMatch) {
    const sym = amountMatch[1];
    const numStr = amountMatch[2].replace(/,/g, "");
    const unitRaw = (amountMatch[3] || "").toLowerCase();
    const parsed = Number(numStr);
    if (Number.isFinite(parsed) && parsed > 0) {
      amountValue = parsed;
      if (unitRaw === "ریال" || unitRaw === "irr") currency = "rial";
      else if (unitRaw === "تومان" || unitRaw === "irt") currency = "toman";
      else if (sym === "€" || unitRaw === "eur") currency = "eur";
      else if (sym === "$" || unitRaw === "usd") currency = "usd";
    }
  }

  // Fallback: look for any number followed by ریال or تومان
  if (amountValue === null) {
    const fallbackMatch = ascii.match(
      /(\d{1,3}(?:,\d{3})+|\d{4,})\s*(ریال|تومان)/
    );
    if (fallbackMatch) {
      const parsed = Number(fallbackMatch[1].replace(/,/g, ""));
      if (Number.isFinite(parsed) && parsed > 0) {
        amountValue = parsed;
        currency = fallbackMatch[2] === "تومان" ? "toman" : "rial";
      }
    }
  }

  // 3. Persian (Jalali) or Gregorian date
  const jalaliMatch = ascii.match(/(1[34]\d{2})\/(\d{1,2})\/(\d{1,2})/);
  const gregorianMatch = ascii.match(/(20\d{2})[-/](\d{1,2})[-/](\d{1,2})/);
  const persianDate = jalaliMatch
    ? `${jalaliMatch[1]}/${jalaliMatch[2].padStart(2, "0")}/${jalaliMatch[3].padStart(2, "0")}`
    : gregorianMatch
    ? `${gregorianMatch[1]}/${gregorianMatch[2].padStart(2, "0")}/${gregorianMatch[3].padStart(2, "0")}`
    : null;

  // 4. Tracking / Reference code
  const trackingMatch = ascii.match(
    /(?:پیگیری|مرجع|reference|ref)[^A-Za-z0-9]{0,12}([A-Za-z0-9-]{5,20})/i
  );
  const trackingCode = trackingMatch ? trackingMatch[1] : null;

  // 5. Card or IBAN
  const ibanMatch = ascii.match(/IR\d{10,24}/i);
  const cardMatch = ascii.match(
    /\b\d{4}[-\s*]{1,4}\d{2,4}[-\s*]{1,6}\d{4}\b/
  );
  const cardOrIban = ibanMatch
    ? ibanMatch[0].toUpperCase()
    : cardMatch
    ? cardMatch[0].replace(/\s+/g, "-")
    : null;

  return {
    bankName,
    amountValue,
    currency,
    amountDisplay:
      amountValue !== null ? formatAmountPersian(amountValue, currency) : null,
    persianDate,
    trackingCode,
    cardOrIban,
  };
}
