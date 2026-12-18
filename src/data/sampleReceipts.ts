import { normalizeForSearch } from "../utils/persianNormalizer";

export interface SampleReceiptImage {
  id: number;
  displayName: string;
  bucketName: string;
  dateAddedLabel: string;
  width: number;
  height: number;
  darkMode: boolean;
  bankTitle: string;
  statusBadge: string;
  amountLabel: string;
  fields: Array<{ label: string; value: string }>;
  rawOcrText: string;
  normalizedText: string;
  imageUrl: string;
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function renderReceiptSvgDataUri(receipt: Omit<SampleReceiptImage, "normalizedText" | "imageUrl">): string {
  const bg = receipt.darkMode ? "#11161D" : "#FFFFFF";
  const cardBg = receipt.darkMode ? "#19202B" : "#F8FAFC";
  const border = receipt.darkMode ? "#2A3444" : "#E2E8F0";
  const fg = receipt.darkMode ? "#F1F5F9" : "#0F172A";
  const muted = receipt.darkMode ? "#94A3B8" : "#64748B";
  const accent = receipt.darkMode ? "#34D399" : "#0F6B54";

  const rowsSvg = receipt.fields
    .map((f, idx) => {
      const y = 265 + idx * 54;
      return `
        <line x1="48" y1="${y - 26}" x2="352" y2="${y - 26}" stroke="${border}" stroke-width="1" />
        <text x="352" y="${y}" text-anchor="end" fill="${muted}" font-family="Vazirmatn, sans-serif" font-size="13">${escapeXml(f.label)}</text>
        <text x="48" y="${y}" text-anchor="start" fill="${fg}" font-family="Vazirmatn, sans-serif" font-size="14" font-weight="600">${escapeXml(f.value)}</text>
      `;
    })
    .join("");

  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="400" height="620" viewBox="0 0 400 620">
      <rect width="400" height="620" fill="${bg}" />
      <rect x="24" y="28" width="352" height="564" rx="20" fill="${cardBg}" stroke="${border}" stroke-width="1.5" />
      <text x="200" y="76" text-anchor="middle" fill="${accent}" font-family="Vazirmatn, sans-serif" font-size="18" font-weight="700">${escapeXml(receipt.bankTitle)}</text>
      <text x="200" y="106" text-anchor="middle" fill="${muted}" font-family="Vazirmatn, sans-serif" font-size="13">${escapeXml(receipt.statusBadge)}</text>
      <rect x="48" y="130" width="304" height="82" rx="12" fill="${bg}" stroke="${border}" stroke-width="1" />
      <text x="200" y="160" text-anchor="middle" fill="${muted}" font-family="Vazirmatn, sans-serif" font-size="12">مبلغ تراکنش / Amount</text>
      <text x="200" y="192" text-anchor="middle" fill="${fg}" font-family="Vazirmatn, sans-serif" font-size="22" font-weight="700">${escapeXml(receipt.amountLabel)}</text>
      ${rowsSvg}
      <text x="200" y="566" text-anchor="middle" fill="${muted}" font-family="JetBrains Mono, monospace" font-size="11">${escapeXml(receipt.displayName)}</text>
    </svg>
  `.trim();

  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

const RAW_SAMPLES: Array<Omit<SampleReceiptImage, "normalizedText" | "imageUrl">> = [
  {
    id: 1001,
    displayName: "Screenshot_20261215_Mellat.png",
    bucketName: "Screenshots",
    dateAddedLabel: "2026/12/15 · 14:22",
    width: 1080,
    height: 2400,
    darkMode: false,
    bankTitle: "همراه‌بانک ملت",
    statusBadge: "انتقال وجه کارت به کارت موفق",
    amountLabel: "۵۰۰,۰۰۰ ریال",
    fields: [
      { label: "به نام", value: "علی رضایی" },
      { label: "کارت مقصد", value: "۶۰۳۷-۹۹۷۴-****-۸۸۱۲" },
      { label: "کارت مبدا", value: "۶۱۰۴-۳۳۷۸-****-۱۹۴۰" },
      { label: "تاریخ", value: "۱۴۰۳/۰۹/۲۵ - ۱۴:۲۲" },
      { label: "کد پیگیری شاپرک", value: "94827105" },
    ],
    rawOcrText:
      "همراه‌بانک ملت\nانتقال وجه کارت به کارت موفق\nمبلغ: ۵۰۰,۰۰۰ ریال\nبه نام: علی رضایی\nکارت مقصد: ۶۰۳۷-۹۹۷۴-۸۸۱۲\nکارت مبدا: ۶۱۰۴-۳۳۷۸-۱۹۴۰\nتاریخ: ۱۴۰۳/۰۹/۲۵ - ۱۴:۲۲\nکد پیگیری شاپرک: 94827105",
  },
  {
    id: 1002,
    displayName: "Screenshot_20261212_BluBank.png",
    bucketName: "Screenshots",
    dateAddedLabel: "2026/12/12 · 09:40",
    width: 1080,
    height: 2400,
    darkMode: true,
    bankTitle: "بلوبانک سامان (Blu)",
    statusBadge: "واریز پایا انجام شد",
    amountLabel: "۲,۴۵۰,۰۰۰ تومان",
    fields: [
      { label: "گیرنده", value: "سارا کریمی" },
      { label: "بانک مقصد", value: "بانک سامان" },
      { label: "شماره شبا", value: "IR42056061182800" },
      { label: "تاریخ", value: "۱۴۰۳/۰۹/۲۲ - ۰۹:۴۰" },
      { label: "شماره مرجع", value: "77103942" },
    ],
    rawOcrText:
      "بلوبانک سامان Blu\nواریز پایا انجام شد\nمبلغ: ۲,۴۵۰,۰۰۰ تومان\nگیرنده: سارا کریمی\nبانک مقصد: بانک سامان\nشماره شبا: IR42056061182800\nتاریخ: ۱۴۰۳/۰۹/۲۲ - ۰۹:۴۰\nشماره مرجع: 77103942",
  },
  {
    id: 1003,
    displayName: "IMG_Telegram_Parsian_Receipt.jpg",
    bucketName: "Telegram",
    dateAddedLabel: "2026/12/08 · 18:05",
    width: 1080,
    height: 1920,
    darkMode: false,
    bankTitle: "بانک پارسیان - شاپرک",
    statusBadge: "پرداخت قبض برق",
    amountLabel: "۱,۸۲۰,۰۰۰ ریال",
    fields: [
      { label: "پرداخت کننده", value: "محمدمهدی نوری" },
      { label: "شناسه قبض", value: "8841209341" },
      { label: "شناسه پرداخت", value: "1820045" },
      { label: "تاریخ", value: "۱۴۰۳/۰۹/۱۸ - ۱۸:۰۵" },
      { label: "پایانه", value: "آپ (Asan Pardakht)" },
    ],
    rawOcrText:
      "بانک پارسیان - شاپرک\nپرداخت قبض برق\nمبلغ: ۱,۸۲۰,۰۰۰ ریال\nپرداخت کننده: محمدمهدی نوری\nشناسه قبض: 8841209341\nشناسه پرداخت: 1820045\nتاریخ: ۱۴۰۳/۰۹/۱۸ - ۱۸:۰۵\nپایانه: آپ Asan Pardakht",
  },
  {
    id: 1004,
    displayName: "Screenshot_20261129_Melli_Paya.png",
    bucketName: "Screenshots",
    dateAddedLabel: "2026/11/29 · 11:15",
    width: 1080,
    height: 2400,
    darkMode: false,
    bankTitle: "بام بانک ملی ایران",
    statusBadge: "تراکنش کارت به کارت",
    amountLabel: "۳۵۰,۰۰۰ تومان",
    fields: [
      { label: "به نام", value: "زهرا محمدي" },
      { label: "کارت مبدا", value: "۶۰۳۷-۹۹۱۸-****-۴۴۱۰" },
      { label: "کارت مقصد", value: "۵۸۹۲-۱۰۱۱-****-۷۲۰۳" },
      { label: "تاریخ", value: "۱۴۰۳/۰۹/۰۹ - ۱۱:۱۵" },
      { label: "شماره پیگیری", value: "510293" },
    ],
    rawOcrText:
      "بام بانک ملی ایران\nتراکنش کارت به کارت\nمبلغ: ۳۵۰,۰۰۰ تومان\nبه نام: زهرا محمدي\nکارت مبدا: ۶۰۳۷-۹۹۱۸-۴۴۱۰\nکارت مقصد: ۵۸۹۲-۱۰۱۱-۷۲۰۳\nتاریخ: ۱۴۰۳/۰۹/۰۹ - ۱۱:۱۵\nشماره پیگیری: 510293",
  },
  {
    id: 1005,
    displayName: "Invoice_USD_Cloud_Hosting.png",
    bucketName: "Downloads",
    dateAddedLabel: "2026/11/20 · 16:48",
    width: 1200,
    height: 1800,
    darkMode: false,
    bankTitle: "Hetzner Online GmbH",
    statusBadge: "Paid Invoice #88412",
    amountLabel: "€42.80 EUR",
    fields: [
      { label: "Customer", value: "Hazhar Kurdistan" },
      { label: "Plan", value: "Dedicated Server AX42" },
      { label: "Date", value: "2026-11-20" },
      { label: "Reference", value: "INV-2026-88412" },
      { label: "Payment Method", value: "Mastercard •• 4019" },
    ],
    rawOcrText:
      "Hetzner Online GmbH\nPaid Invoice #88412\nAmount: €42.80 EUR\nCustomer: Hazhar Kurdistan\nPlan: Dedicated Server AX42\nDate: 2026-11-20\nReference: INV-2026-88412\nPayment Method: Mastercard 4019",
  },
];

export const SAMPLE_RECEIPTS: SampleReceiptImage[] = RAW_SAMPLES.map((item) => ({
  ...item,
  normalizedText: normalizeForSearch(`${item.rawOcrText} ${item.displayName} ${item.bucketName}`),
  imageUrl: renderReceiptSvgDataUri(item),
}));
