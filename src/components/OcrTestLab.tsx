import React, { useRef, useState } from "react";
import {
  Check,
  Copy,
  ImagePlus,
  Loader2,
  Moon,
  Save,
  ScanText,
} from "lucide-react";
import {
  OcrEngineResult,
  OcrProgress,
  renderTestPersianReceiptBlob,
  runPersianOcr,
} from "../utils/persianOcr";
import { IndexedImageRecord } from "../utils/galleryDb";
import { normalizeForSearch } from "../utils/persianNormalizer";

interface OcrTestLabProps {
  onSaveToIndex: (record: IndexedImageRecord) => Promise<void>;
}

export const OcrTestLab: React.FC<OcrTestLabProps> = ({ onSaveToIndex }) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [originalUrl, setOriginalUrl] = useState<string | null>(null);
  const [fileName, setFileName] = useState<string>("");
  const [sourceBlob, setSourceBlob] = useState<Blob | null>(null);
  const [progress, setProgress] = useState<OcrProgress | null>(null);
  const [result, setResult] = useState<OcrEngineResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isRunning, setIsRunning] = useState<boolean>(false);
  const [copied, setCopied] = useState<boolean>(false);
  const [saved, setSaved] = useState<boolean>(false);

  async function processBlob(blob: Blob, name: string, previewDataUrl?: string) {
    setError(null);
    setResult(null);
    setSaved(false);
    setCopied(false);
    setFileName(name);
    setSourceBlob(blob);

    if (previewDataUrl) {
      setOriginalUrl(previewDataUrl);
    } else {
      const readerUrl = await new Promise<string>((resolve) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ""));
        reader.readAsDataURL(blob);
      });
      setOriginalUrl(readerUrl);
    }

    setIsRunning(true);
    try {
      const ocrResult = await runPersianOcr(blob, (p) => setProgress(p));
      setResult(ocrResult);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "اجرای OCR با خطا مواجه شد. اتصال اینترنت را برای بارگذاری اولیه مدل بررسی کنید."
      );
    } finally {
      setIsRunning(false);
      setProgress(null);
    }
  }

  async function handleTestReceipt(variant: "mellat-light" | "blubank-dark") {
    try {
      const { blob, fileName: generatedName, dataUrl } =
        await renderTestPersianReceiptBlob(variant);
      await processBlob(blob, generatedName, dataUrl);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "خطا در ساخت رسید آزمایشی"
      );
    }
  }

  async function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    await processBlob(file, file.name);
    e.target.value = "";
  }

  async function handleSave() {
    if (!result || !sourceBlob) return;
    const now = Date.now();
    const record: IndexedImageRecord = {
      id: `ocr-${now}-${Math.random().toString(36).slice(2, 7)}`,
      fingerprint: `lab::${fileName}::${sourceBlob.size}::${now}`,
      displayName: fileName || "receipt.png",
      folderName: "آزمایش OCR",
      lastModified: now,
      size: sourceBlob.size,
      width: result.width,
      height: result.height,
      thumbnailUrl: result.thumbnailUrl,
      imageBlob: sourceBlob,
      rawOcrText: result.rawText,
      normalizedText: normalizeForSearch(
        `${result.rawText} ${fileName} آزمایش OCR`
      ),
      confidence: result.confidence,
      wasInverted: result.wasInverted,
      isSample: false,
      scannedAt: now,
    };
    await onSaveToIndex(record);
    setSaved(true);
  }

  function handleCopy() {
    if (!result?.rawText) return;
    navigator.clipboard?.writeText(result.rawText);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  }

  return (
    <div className="space-y-6">
      {/* Intro & Action Controls */}
      <section className="bg-white border border-slate-200 rounded-2xl p-5 md:p-6">
        <div className="max-w-2xl">
          <h1 className="text-lg md:text-xl font-bold text-slate-900">
            آزمایش واقعی تشخیص متن فارسی (Tesseract OCR)
          </h1>
          <p className="text-sm text-slate-600 mt-1.5 leading-relaxed">
            این بخش موتور واقعی <span className="font-mono text-slate-800">Tesseract.js (fas+eng)</span>{" "}
            را مستقیم داخل مرورگر اجرا می‌کند. هیچ عکسی به سرور فرستاده نمی‌شود و پس از
            بارگذاری اولیه مدل، کاملاً آفلاین کار می‌کند.
          </p>
        </div>

        <div className="mt-5 flex flex-wrap gap-3">
          <button
            type="button"
            disabled={isRunning}
            onClick={() => handleTestReceipt("mellat-light")}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] rounded-xl bg-[#0F6B54] hover:bg-[#0B5341] text-white text-sm font-semibold transition-colors disabled:opacity-60 whitespace-nowrap cursor-pointer"
          >
            <ScanText className="w-4 h-4 shrink-0" />
            تست با رسید فارسی (روشن)
          </button>

          <button
            type="button"
            disabled={isRunning}
            onClick={() => handleTestReceipt("blubank-dark")}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold transition-colors disabled:opacity-60 whitespace-nowrap cursor-pointer"
          >
            <Moon className="w-4 h-4 shrink-0" />
            تست با رسید تیره (بلوبانک)
          </button>

          <button
            type="button"
            disabled={isRunning}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] rounded-xl bg-white hover:bg-slate-50 text-slate-800 border border-slate-300 text-sm font-semibold transition-colors disabled:opacity-60 whitespace-nowrap cursor-pointer"
          >
            <ImagePlus className="w-4 h-4 shrink-0" />
            انتخاب عکس از گوشی
          </button>

          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={handleFileSelect}
            className="hidden"
          />
        </div>

        {/* Live OCR Progress */}
        {isRunning && progress && (
          <div className="mt-5 p-4 rounded-xl bg-[#F7F8FA] border border-slate-200">
            <div className="flex items-center justify-between gap-3 text-sm">
              <div className="flex items-center gap-2 text-slate-800 font-medium">
                <Loader2 className="w-4 h-4 text-[#0F6B54] animate-spin shrink-0" />
                <span>{progress.message}</span>
              </div>
              <span className="font-mono text-xs text-slate-600 tabular-nums">
                {progress.progress}%
              </span>
            </div>
            <div className="mt-2.5 h-2 w-full bg-slate-200 rounded-full overflow-hidden">
              <div
                className="h-full bg-[#0F6B54] transition-all duration-200"
                style={{ width: `${Math.max(4, progress.progress)}%` }}
              />
            </div>
          </div>
        )}

        {error && (
          <div className="mt-5 p-4 rounded-xl bg-rose-50 border border-rose-200 text-sm text-rose-800">
            {error}
          </div>
        )}
      </section>

      {/* Results Inspection */}
      {originalUrl && (
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Images side by side */}
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
            <h2 className="text-sm font-bold text-slate-900">
              پیش‌پردازش تصویر پیش از OCR
            </h2>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <div className="text-xs text-slate-500 mb-2">تصویر اصلی</div>
                <img
                  src={originalUrl}
                  alt={fileName}
                  className="w-full rounded-xl border border-slate-200 bg-slate-100 object-contain max-h-64"
                />
              </div>
              <div>
                <div className="text-xs text-slate-500 mb-2">
                  نسخه پردازش‌شده{" "}
                  {result?.wasInverted ? "(معکوس‌سازی تیره)" : "(کنتراست‌افزا)"}
                </div>
                {result?.preprocessedPreviewUrl ? (
                  <img
                    src={result.preprocessedPreviewUrl}
                    alt="تصویر پیش‌پردازش‌شده"
                    className="w-full rounded-xl border border-slate-200 bg-slate-100 object-contain max-h-64"
                  />
                ) : (
                  <div className="w-full h-44 rounded-xl border border-dashed border-slate-200 bg-slate-50 flex items-center justify-center text-xs text-slate-400">
                    در حال پردازش...
                  </div>
                )}
              </div>
            </div>
            {result && (
              <div className="text-xs text-slate-500 tabular-nums pt-2 border-t border-slate-100 flex flex-wrap gap-x-2 gap-y-1">
                <span>ابعاد: {result.width}×{result.height}</span>
                <span>·</span>
                <span>دقت تخمینی: {result.confidence}%</span>
                <span>·</span>
                <span>زمان: {(result.durationMs / 1000).toFixed(1)} ثانیه</span>
              </div>
            )}
          </div>

          {/* Extracted Text & Normalized Tokens */}
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
              <h2 className="text-sm font-bold text-slate-900">
                متن استخراج‌شده و توکن‌های جست‌وجو
              </h2>
              {result && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleCopy}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[38px] text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer"
                  >
                    {copied ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-[#0F6B54]" />
                        کپی شد
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        کپی متن
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    disabled={saved}
                    onClick={handleSave}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[38px] text-xs font-semibold text-white bg-[#0F6B54] hover:bg-[#0B5341] disabled:bg-emerald-700 rounded-lg cursor-pointer"
                  >
                    {saved ? (
                      <>
                        <Check className="w-3.5 h-3.5" />
                        ذخیره شد در پایگاه داده
                      </>
                    ) : (
                      <>
                        <Save className="w-3.5 h-3.5" />
                        ذخیره در فهرست جست‌وجو
                      </>
                    )}
                  </button>
                </div>
              )}
            </div>

            {result ? (
              <div className="space-y-4">
                <div>
                  <div className="text-xs font-medium text-slate-500 mb-1.5">
                    متن خام خروجی OCR
                  </div>
                  <pre
                    dir="auto"
                    className="p-3.5 rounded-xl bg-[#F7F8FA] border border-slate-200 text-sm font-persian text-slate-800 leading-relaxed whitespace-pre-wrap max-h-60 overflow-y-auto select-text"
                  >
                    {result.rawText || "(متنی تشخیص داده نشد)"}
                  </pre>
                </div>
                <div>
                  <div className="text-xs font-medium text-slate-500 mb-1.5">
                    متن نرمال‌شده برای جست‌وجوی سریع (تبدیل ارقام فارسی/عربی و ی/ک)
                  </div>
                  <pre
                    dir="auto"
                    className="p-3.5 rounded-xl bg-[#F7F8FA] border border-slate-200 text-xs font-mono text-[#0F6B54] leading-relaxed whitespace-pre-wrap max-h-44 overflow-y-auto"
                  >
                    {result.normalizedText || "—"}
                  </pre>
                </div>
              </div>
            ) : (
              <div className="py-12 text-center text-sm text-slate-500">
                در حال استخراج متن از تصویر...
              </div>
            )}
          </div>
        </section>
      )}
    </div>
  );
};
