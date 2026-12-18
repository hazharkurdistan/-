import { createWorker, Worker } from "tesseract.js";
import { normalizeForSearch } from "./persianNormalizer";

export interface OcrProgress {
  stage: "preparing" | "loading_engine" | "loading_model" | "recognizing";
  progress: number; // 0..100
  message: string;
}

export interface OcrEngineResult {
  rawText: string;
  normalizedText: string;
  confidence: number;
  width: number;
  height: number;
  wasInverted: boolean;
  preprocessedPreviewUrl: string;
  thumbnailUrl: string;
  durationMs: number;
}

let workerPromise: Promise<Worker> | null = null;
let activeProgressListener: ((p: OcrProgress) => void) | null = null;

function mapLoggerStatus(status: string, progress: number): OcrProgress | null {
  const pct = Math.max(0, Math.min(100, Math.round(progress * 100)));
  if (status.includes("loading tesseract core") || status.includes("initializing tesseract")) {
    return {
      stage: "loading_engine",
      progress: pct,
      message: "در حال آماده‌سازی موتور OCR...",
    };
  }
  if (status.includes("loading language traineddata") || status.includes("initializing api")) {
    return {
      stage: "loading_model",
      progress: pct,
      message: "در حال بارگذاری مدل فارسی و انگلیسی (فقط بار اول)...",
    };
  }
  if (status.includes("recognizing text")) {
    return {
      stage: "recognizing",
      progress: pct,
      message: "در حال خواندن متن فارسی تصویر...",
    };
  }
  return null;
}

const MODEL_CACHED_KEY = "receiptlens-fas-eng-cached-v1";

export function isOcrModelCached(): boolean {
  try {
    return localStorage.getItem(MODEL_CACHED_KEY) === "1";
  } catch {
    return false;
  }
}

function markOcrModelCached(): void {
  try {
    localStorage.setItem(MODEL_CACHED_KEY, "1");
  } catch {
    // Ignore storage quota issues
  }
}

export async function preloadPersianOcrModel(
  onProgress?: (progress: OcrProgress) => void
): Promise<void> {
  activeProgressListener = onProgress ?? null;
  try {
    onProgress?.({
      stage: "loading_engine",
      progress: 5,
      message: "در حال اتصال و ذخیره آفلاین مدل فارسی...",
    });
    await getOrCreateWorker();
    markOcrModelCached();
    onProgress?.({
      stage: "recognizing",
      progress: 100,
      message: "مدل فارسی و انگلیسی با موفقیت برای استفاده آفلاین ذخیره شد.",
    });
  } finally {
    activeProgressListener = null;
  }
}

async function getOrCreateWorker(): Promise<Worker> {
  if (!workerPromise) {
    workerPromise = createWorker("fas+eng", 1, {
      logger: (msg) => {
        if (!activeProgressListener) return;
        const mapped = mapLoggerStatus(msg.status || "", msg.progress ?? 0);
        if (mapped) {
          activeProgressListener(mapped);
        }
      },
    })
      .then((worker) => {
        markOcrModelCached();
        return worker;
      })
      .catch((err) => {
        workerPromise = null;
        throw err;
      });
  }
  return workerPromise;
}

export async function terminateOcrWorker(): Promise<void> {
  if (!workerPromise) return;
  try {
    const worker = await workerPromise;
    await worker.terminate();
  } catch {
    // Ignore errors during worker cleanup
  } finally {
    workerPromise = null;
  }
}

async function loadImageElement(source: Blob | File): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(source);
  try {
    const img = new Image();
    img.decoding = "async";
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error("خطا در خواندن فایل تصویر"));
      img.src = url;
    });
    return img;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export interface PreprocessedImage {
  ocrCanvas: HTMLCanvasElement;
  previewUrl: string;
  thumbnailUrl: string;
  width: number;
  height: number;
  wasInverted: boolean;
}

/**
 * Mirrors Android ImagePreprocessor.kt:
 * 1) Scales image to OCR-optimal resolution (max 1600px side)
 * 2) Detects dark-mode bank receipts (e.g. BluBank) by average luminance
 * 3) Applies grayscale + mild contrast stretch + optional inversion
 * 4) Creates a compact JPEG thumbnail for fast IndexedDB listing
 */
export async function preprocessImageForOcr(source: Blob | File): Promise<PreprocessedImage> {
  const img = await loadImageElement(source);
  const origW = img.naturalWidth || img.width;
  const origH = img.naturalHeight || img.height;

  // Build thumbnail (max 280px wide)
  const thumbScale = Math.min(1, 280 / Math.max(origW, 1));
  const thumbW = Math.max(1, Math.round(origW * thumbScale));
  const thumbH = Math.max(1, Math.round(origH * thumbScale));
  const thumbCanvas = document.createElement("canvas");
  thumbCanvas.width = thumbW;
  thumbCanvas.height = thumbH;
  const thumbCtx = thumbCanvas.getContext("2d");
  if (thumbCtx) {
    thumbCtx.drawImage(img, 0, 0, thumbW, thumbH);
  }
  const thumbnailUrl = thumbCanvas.toDataURL("image/jpeg", 0.76);

  // Build OCR canvas (scale up tiny images slightly, cap huge photos at 1600px)
  const maxDim = 1600;
  let scale = Math.min(1, maxDim / Math.max(origW, origH, 1));
  if (Math.max(origW, origH) < 700) {
    scale = Math.min(2, 1000 / Math.max(origW, origH, 1));
  }
  const targetW = Math.max(1, Math.round(origW * scale));
  const targetH = Math.max(1, Math.round(origH * scale));

  const ocrCanvas = document.createElement("canvas");
  ocrCanvas.width = targetW;
  ocrCanvas.height = targetH;
  const ctx = ocrCanvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) {
    throw new Error("مرورگر از پردازش تصویر Canvas پشتیبانی نمی‌کند");
  }

  ctx.fillStyle = "#FFFFFF";
  ctx.fillRect(0, 0, targetW, targetH);
  ctx.drawImage(img, 0, 0, targetW, targetH);

  const imageData = ctx.getImageData(0, 0, targetW, targetH);
  const data = imageData.data;

  // Sample average luminance to detect dark-mode receipts
  let lumSum = 0;
  let sampleCount = 0;
  const step = Math.max(4, Math.floor(data.length / 4 / 8000) * 4);
  for (let i = 0; i < data.length; i += step) {
    lumSum += 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    sampleCount++;
  }
  const avgLuminance = sampleCount > 0 ? lumSum / sampleCount : 255;
  const shouldInvert = avgLuminance < 110;

  // Grayscale + contrast boost (+ inversion if dark receipt)
  const contrast = 1.35;
  for (let i = 0; i < data.length; i += 4) {
    let gray = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    if (shouldInvert) {
      gray = 255 - gray;
    }
    gray = (gray - 128) * contrast + 128;
    const clamped = Math.max(0, Math.min(255, Math.round(gray)));
    data[i] = clamped;
    data[i + 1] = clamped;
    data[i + 2] = clamped;
  }
  ctx.putImageData(imageData, 0, 0);

  // Smaller preview of preprocessed image for OCR lab inspection
  const prevScale = Math.min(1, 560 / Math.max(targetW, 1));
  const prevCanvas = document.createElement("canvas");
  prevCanvas.width = Math.max(1, Math.round(targetW * prevScale));
  prevCanvas.height = Math.max(1, Math.round(targetH * prevScale));
  const prevCtx = prevCanvas.getContext("2d");
  if (prevCtx) {
    prevCtx.drawImage(ocrCanvas, 0, 0, prevCanvas.width, prevCanvas.height);
  }
  const previewUrl = prevCanvas.toDataURL("image/jpeg", 0.8);

  return {
    ocrCanvas,
    previewUrl,
    thumbnailUrl,
    width: origW,
    height: origH,
    wasInverted: shouldInvert,
  };
}

export async function runPersianOcr(
  source: Blob | File,
  onProgress?: (progress: OcrProgress) => void
): Promise<OcrEngineResult> {
  const startedAt = performance.now();
  onProgress?.({
    stage: "preparing",
    progress: 10,
    message: "در حال بهینه‌سازی کنتراست و روشنایی تصویر...",
  });

  const preprocessed = await preprocessImageForOcr(source);

  activeProgressListener = onProgress ?? null;
  try {
    const worker = await getOrCreateWorker();
    const { data } = await worker.recognize(preprocessed.ocrCanvas);
    const rawText = (data.text || "").trim();
    const normalizedText = normalizeForSearch(rawText);
    const confidence = Math.round(data.confidence || 0);

    return {
      rawText,
      normalizedText,
      confidence,
      width: preprocessed.width,
      height: preprocessed.height,
      wasInverted: preprocessed.wasInverted,
      preprocessedPreviewUrl: preprocessed.previewUrl,
      thumbnailUrl: preprocessed.thumbnailUrl,
      durationMs: Math.round(performance.now() - startedAt),
    };
  } finally {
    activeProgressListener = null;
  }
}

/**
 * Generates a crisp PNG Persian bank receipt using Canvas 2D and Vazirmatn font
 * so users can test genuine Tesseract.js Persian OCR immediately with zero setup.
 */
export async function renderTestPersianReceiptBlob(
  variant: "mellat-light" | "blubank-dark"
): Promise<{ blob: Blob; fileName: string; dataUrl: string }> {
  if (typeof document !== "undefined" && document.fonts?.ready) {
    try {
      await document.fonts.ready;
    } catch {
      // Proceed with fallback font
    }
  }

  const width = 900;
  const height = 1120;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Canvas context unavailable");
  }

  const isDark = variant === "blubank-dark";
  const bg = isDark ? "#121821" : "#FFFFFF";
  const cardBg = isDark ? "#1B2430" : "#F8FAFC";
  const border = isDark ? "#2F3B4E" : "#CBD5E1";
  const fg = isDark ? "#F8FAFC" : "#0F172A";
  const muted = isDark ? "#94A3B8" : "#475569";
  const accent = isDark ? "#34D399" : "#0F6B54";

  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  ctx.fillStyle = cardBg;
  ctx.strokeStyle = border;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.roundRect(56, 56, width - 112, height - 112, 32);
  ctx.fill();
  ctx.stroke();

  ctx.direction = "rtl";
  ctx.textAlign = "center";

  const title = isDark ? "بلوبانک سامان" : "همراه بانک ملت";
  const status = isDark ? "واریز پایا موفق" : "انتقال وجه کارت به کارت موفق";
  const amount = isDark ? "۳,۷۵۰,۰۰۰ ریال" : "۸۵۰,۰۰۰ ریال";
  const rows: Array<[string, string]> = isDark
    ? [
        ["گیرنده", "سارا کریمی"],
        ["بانک مقصد", "بانک سامان"],
        ["شماره شبا", "IR42056061182800"],
        ["تاریخ", "1403/10/04"],
        ["شماره مرجع", "77103942"],
      ]
    : [
        ["به نام", "علی رضایی"],
        ["کارت مقصد", "6037-9974-8812"],
        ["کارت مبدا", "6104-3378-1940"],
        ["تاریخ", "1403/10/08"],
        ["کد پیگیری", "94827105"],
      ];

  ctx.fillStyle = accent;
  ctx.font = '700 46px "Vazirmatn", sans-serif';
  ctx.fillText(title, width / 2, 160);

  ctx.fillStyle = muted;
  ctx.font = '500 30px "Vazirmatn", sans-serif';
  ctx.fillText(status, width / 2, 224);

  // Amount box
  ctx.fillStyle = bg;
  ctx.strokeStyle = border;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(110, 275, width - 220, 160, 20);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = muted;
  ctx.font = '500 26px "Vazirmatn", sans-serif';
  ctx.fillText("مبلغ تراکنش", width / 2, 330);

  ctx.fillStyle = fg;
  ctx.font = '700 48px "Vazirmatn", sans-serif';
  ctx.fillText(amount, width / 2, 396);

  // Rows
  rows.forEach(([label, val], idx) => {
    const y = 525 + idx * 102;
    ctx.strokeStyle = border;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(110, y - 50);
    ctx.lineTo(width - 110, y - 50);
    ctx.stroke();

    ctx.textAlign = "right";
    ctx.fillStyle = muted;
    ctx.font = '500 30px "Vazirmatn", sans-serif';
    ctx.fillText(label, width - 120, y);

    ctx.textAlign = "left";
    ctx.fillStyle = fg;
    ctx.font = '700 32px "Vazirmatn", sans-serif';
    ctx.fillText(val, 120, y);
  });

  ctx.textAlign = "center";
  ctx.fillStyle = muted;
  ctx.font = '500 22px "JetBrains Mono", monospace';
  const fileName = isDark
    ? "Test_Receipt_BluBank_Dark.png"
    : "Test_Receipt_Mellat_Light.png";
  ctx.fillText(fileName, width / 2, height - 102);

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((b) => {
      if (b) resolve(b);
      else reject(new Error("Failed to encode test receipt PNG"));
    }, "image/png");
  });

  return {
    blob,
    fileName,
    dataUrl: canvas.toDataURL("image/png"),
  };
}
