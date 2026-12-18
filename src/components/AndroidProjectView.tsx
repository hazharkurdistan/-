import React, { useMemo, useState } from "react";
import { Check, Copy, Download, FileCode2, FolderCode } from "lucide-react";
import {
  ANDROID_PROJECT_FILES,
  AndroidProjectFile,
  downloadAndroidProjectZip,
} from "../data/androidProjectFiles";

const GROUP_LABELS: Record<string, string> = {
  "0. Gradle, Manifest & Assets": "۰. تنظیمات Gradle، مانیفست و مدل‌ها",
  "1. Persian OCR Pipeline": "۱. موتور OCR فارسی و نرمال‌ساز",
  "2. Room FTS4 & MediaStore": "۲. پایگاه داده محلی Room FTS4 و گالری",
  "3. Background Auto-Scan": "۳. اسکن خودکار پس‌زمینه (WorkManager)",
  "4. Jetpack Compose UI & DI": "۴. رابط کاربری Jetpack Compose",
  "5. Unit & Robolectric Tests": "۵. تست‌های واحد و پایگاه داده",
};

const BUILD_STEPS = [
  {
    title: "مرحله ۱ — راه‌اندازی پروژه بدون اینترنت",
    body: "پروژه Kotlin + Jetpack Compose با ساختار Gradle Version Catalog آماده شده و مجوز INTERNET عمداً از AndroidManifest.xml حذف شده تا اپ کاملاً آفلاین و بدون تبلیغات باشد.",
  },
  {
    title: "مرحله ۲ — موتور OCR فارسی (به‌جای ML Kit)",
    body: "چون ML Kit از خط فارسی پشتیبانی نمی‌کند، TesseractPersianOcrEngine با مدل‌های آفلاین fas+eng (LSTM) جایگزین شده است. ImagePreprocessor تصاویر تیره مثل بلوبانک را خودکار معکوس می‌کند و PersianTextNormalizer ارقام فارسی/عربی و حروف ي/ك را یکدست می‌سازد.",
  },
  {
    title: "مرحله ۳ — اسکن اولیه و پایش خودکار گالری",
    body: "InitialGalleryScanWorker در اولین اجرا کل گالری را اسکن و در Room FTS4 ذخیره می‌کند. پس از آن GalleryContentObserverWorker تغییرات MediaStore را در پس‌زمینه رصد می‌کند تا عکس‌های جدید بدون باز کردن دستی اپ اسکن شوند.",
  },
  {
    title: "مرحله ۴ — رابط کاربری جست‌وجوی سریع",
    body: "SearchScreen شامل کادر جست‌وجو بالای صفحه، نمایش لیستی/شبکه‌ای تصاویر کوچک همراه با بخش برجسته‌شده متن پیداشده، و نمایشگر تمام‌صفحه با بزرگ‌نمایی است.",
  },
];

export const AndroidProjectView: React.FC = () => {
  const [selectedFile, setSelectedFile] = useState<AndroidProjectFile>(
    () =>
      ANDROID_PROJECT_FILES.find((f) =>
        f.path.endsWith("PersianTextNormalizer.kt")
      ) ?? ANDROID_PROJECT_FILES[0]
  );
  const [copiedCode, setCopiedCode] = useState(false);
  const [downloadingZip, setDownloadingZip] = useState(false);

  const groupedFiles = useMemo(() => {
    const groups = new Map<string, AndroidProjectFile[]>();
    for (const file of ANDROID_PROJECT_FILES) {
      const existing = groups.get(file.group) ?? [];
      existing.push(file);
      groups.set(file.group, existing);
    }
    return Array.from(groups.entries());
  }, []);

  async function handleDownloadZip() {
    setDownloadingZip(true);
    try {
      await downloadAndroidProjectZip();
    } finally {
      setDownloadingZip(false);
    }
  }

  function handleCopyCode() {
    if (!selectedFile) return;
    navigator.clipboard?.writeText(selectedFile.content);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 1600);
  }

  return (
    <div className="space-y-6">
      {/* Summary & ZIP Download */}
      <section className="bg-white border border-slate-200 rounded-2xl p-5 md:p-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="max-w-2xl">
            <h1 className="text-lg md:text-xl font-bold text-slate-900">
              پروژه کامل نیتیو اندروید (Kotlin + Jetpack Compose)
            </h1>
            <p className="text-sm text-slate-600 mt-1.5 leading-relaxed">
              علاوه بر این نسخه وب قابل نصب روی گوشی (PWA)، سورس کامل پروژه اندروید برای
              گرفتن خروجی APK واقعی بدون اینترنت آماده دانلود است. فایل ZIP را دانلود کرده و
              در Android Studio باز کنید.
            </p>
          </div>
          <button
            type="button"
            onClick={handleDownloadZip}
            disabled={downloadingZip}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 min-h-[44px] text-sm font-semibold text-white bg-[#0F6B54] hover:bg-[#0B5341] rounded-xl transition-colors whitespace-nowrap shrink-0 disabled:opacity-60 cursor-pointer"
          >
            <Download className="w-4 h-4 shrink-0" />
            {downloadingZip
              ? "در حال آماده‌سازی ZIP..."
              : `دانلود پروژه اندروید (${ANDROID_PROJECT_FILES.length} فایل)`}
          </button>
        </div>

        {/* 4 Build Stages */}
        <div className="mt-6 grid grid-cols-1 md:grid-cols-2 gap-4">
          {BUILD_STEPS.map((step) => (
            <div
              key={step.title}
              className="p-4 rounded-xl bg-[#F7F8FA] border border-slate-200"
            >
              <h2 className="text-sm font-bold text-slate-900">{step.title}</h2>
              <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">
                {step.body}
              </p>
            </div>
          ))}
        </div>

        {/* Build Commands */}
        <div className="mt-5 p-4 rounded-xl bg-slate-900 text-slate-100">
          <div className="text-xs font-medium text-slate-300 mb-2">
            دستورهای ساخت فایل APK و اجرای تست‌ها در ترمینال
          </div>
          <pre
            dir="ltr"
            className="text-xs font-mono leading-relaxed overflow-x-auto text-emerald-200"
          >
{`cd ReceiptLens-Android
bash scripts/fetch_tessdata.sh   # دریافت مدل‌های آفلاین fas.traineddata و eng.traineddata
./gradlew testDebugUnitTest      # اجرای تست‌های نرمال‌ساز فارسی، OCR و Room FTS4
./gradlew assembleDebug          # ساخت فایل نصبی آفلاین app-debug.apk`}
          </pre>
        </div>
      </section>

      {/* Source Code Explorer */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <aside className="lg:col-span-4 bg-white border border-slate-200 rounded-2xl p-4 max-h-[70vh] overflow-y-auto">
          <div className="pb-3 mb-3 border-b border-slate-100 flex items-center gap-2 text-sm font-bold text-slate-900">
            <FolderCode className="w-4 h-4 text-[#0F6B54] shrink-0" />
            <span>ساختار فایل‌های اندروید</span>
          </div>
          <div className="space-y-4">
            {groupedFiles.map(([groupName, files]) => (
              <div key={groupName}>
                <div className="text-xs font-semibold text-slate-500 mb-1.5 px-2">
                  {GROUP_LABELS[groupName] ?? groupName}
                </div>
                <div className="space-y-0.5">
                  {files.map((file) => {
                    const isSelected = selectedFile?.path === file.path;
                    return (
                      <button
                        key={file.path}
                        type="button"
                        onClick={() => setSelectedFile(file)}
                        className={`w-full text-right px-2.5 py-2 min-h-[38px] rounded-lg text-xs flex items-center gap-2 transition-colors cursor-pointer ${
                          isSelected
                            ? "bg-[#D6F5EA] text-[#05382B] font-semibold"
                            : "text-slate-700 hover:bg-slate-100"
                        }`}
                      >
                        <FileCode2 className="w-3.5 h-3.5 shrink-0 opacity-70" />
                        <span className="truncate font-mono" dir="ltr">
                          {file.name}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </aside>

        <div className="lg:col-span-8 bg-white border border-slate-200 rounded-2xl overflow-hidden">
          {selectedFile && (
            <>
              <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-4 bg-[#F7F8FA]">
                <span
                  dir="ltr"
                  className="font-mono text-xs text-slate-700 truncate"
                >
                  android-app/{selectedFile.path}
                </span>
                <button
                  type="button"
                  onClick={handleCopyCode}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] text-xs font-medium bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {copiedCode ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-[#0F6B54]" />
                      کپی شد
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5 text-slate-500" />
                      کپی کد
                    </>
                  )}
                </button>
              </div>
              <pre
                dir="ltr"
                className="p-4 text-xs font-mono leading-relaxed text-slate-800 overflow-x-auto max-h-[65vh] overflow-y-auto text-left"
              >
                {selectedFile.content}
              </pre>
            </>
          )}
        </div>
      </section>
    </div>
  );
};
