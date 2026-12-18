import React, { useMemo, useRef, useState } from "react";
import {
  Check,
  Download,
  FolderSync,
  Grid,
  ImagePlus,
  List,
  Loader2,
  RefreshCw,
  ScanText,
  Search,
  Smartphone,
  Trash2,
  Upload,
  WifiOff,
  X,
} from "lucide-react";
import {
  buildFtsQuery,
  extractHighlightedSnippet,
  extractSearchTerms,
  MatchRange,
  normalizeForSearch,
} from "./utils/persianNormalizer";
import {
  exportDatabaseJson,
  importDatabaseJson,
  IndexedImageRecord,
} from "./utils/galleryDb";
import {
  formatAmountPersian,
  parseReceiptMeta,
} from "./utils/receiptParser";
import {
  isOcrModelCached,
  OcrProgress,
  preloadPersianOcrModel,
} from "./utils/persianOcr";
import { useGalleryScanner } from "./hooks/useGalleryScanner";
import { useOnlineStatus } from "./hooks/useOnlineStatus";
import { PWAInstallButton } from "./components/PWAInstallButton";
import { OcrTestLab } from "./components/OcrTestLab";
import { AndroidProjectView } from "./components/AndroidProjectView";
import { ImageViewerModal } from "./components/ImageViewerModal";

type ActiveTab = "search" | "ocr" | "android";
type SortMode = "newest" | "amount" | "confidence";

const QUICK_QUERIES = [
  { label: "500000", hint: "ارقام انگلیسی ← ۵۰۰,۰۰۰" },
  { label: "ملت", hint: "نام بانک" },
  { label: "علي", hint: "ي عربی ← علی فارسی" },
  { label: "۱۴۰۳/۰۹", hint: "تاریخ شمسی" },
  { label: "سارا", hint: "نام گیرنده" },
  { label: "6037", hint: "پیش‌شماره کارت" },
];

function renderHighlightedSnippet(snippet: string, ranges: MatchRange[]) {
  if (ranges.length === 0) return <span>{snippet}</span>;

  const nodes: React.ReactNode[] = [];
  let cursor = 0;

  ranges.forEach((range, idx) => {
    const start = Math.max(0, Math.min(range.start, snippet.length));
    const endExcl = Math.max(start, Math.min(range.end + 1, snippet.length));
    if (start > cursor) {
      nodes.push(<span key={`t-${idx}`}>{snippet.slice(cursor, start)}</span>);
    }
    if (endExcl > start) {
      nodes.push(
        <mark
          key={`m-${idx}`}
          className="bg-[#D6F5EA] text-[#05382B] font-semibold px-0.5 rounded-sm"
        >
          {snippet.slice(start, endExcl)}
        </mark>
      );
    }
    cursor = endExcl;
  });

  if (cursor < snippet.length) {
    nodes.push(<span key="tail">{snippet.slice(cursor)}</span>);
  }

  return <>{nodes}</>;
}

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>("search");
  const [query, setQuery] = useState<string>("");
  const [bankFilter, setBankFilter] = useState<string>("all");
  const [sortMode, setSortMode] = useState<SortMode>("newest");
  const [viewMode, setViewMode] = useState<"list" | "grid">("list");
  const [isDragging, setIsDragging] = useState(false);
  const [selectedRecord, setSelectedRecord] =
    useState<IndexedImageRecord | null>(null);
  const [modelReady, setModelReady] = useState<boolean>(() =>
    isOcrModelCached()
  );
  const [modelProgress, setModelProgress] = useState<OcrProgress | null>(null);
  const [isPreloadingModel, setIsPreloadingModel] = useState(false);
  const [backupNotice, setBackupNotice] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const backupInputRef = useRef<HTMLInputElement | null>(null);
  const isOnline = useOnlineStatus();

  const {
    images,
    isDbReady,
    scanState,
    linkedFolderName,
    supportsFolderPicker,
    scanSelectedFiles,
    connectGalleryFolder,
    checkLinkedFolderForNewImages,
    disconnectFolder,
    cancelScan,
    addRecord,
    removeRecord,
    removeSamples,
    addSamplesBack,
    refreshList,
  } = useGalleryScanner();

  const normalizedQuery = useMemo(() => normalizeForSearch(query), [query]);
  const ftsQuery = useMemo(() => buildFtsQuery(query), [query]);
  const searchTerms = useMemo(() => extractSearchTerms(query), [query]);

  // Parse smart metadata once per image record
  const enrichedImages = useMemo(
    () =>
      images.map((item) => ({
        item,
        meta: parseReceiptMeta(item.rawOcrText),
      })),
    [images]
  );

  // Distinct detected banks for quick filter tabs
  const availableBanks = useMemo(() => {
    const counts = new Map<string, number>();
    for (const { meta } of enrichedImages) {
      if (meta.bankName) {
        counts.set(meta.bankName, (counts.get(meta.bankName) ?? 0) + 1);
      }
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([name]) => name);
  }, [enrichedImages]);

  const sampleCount = useMemo(
    () => images.filter((i) => i.isSample).length,
    [images]
  );
  const realCount = images.length - sampleCount;

  const matchedResults = useMemo(() => {
    const trimmed = query.trim();
    const filtered = enrichedImages.filter(({ item, meta }) => {
      if (bankFilter !== "all" && meta.bankName !== bankFilter) return false;
      if (!trimmed || searchTerms.length === 0) return true;
      return searchTerms.every((term) => item.normalizedText.includes(term));
    });

    const sorted = [...filtered].sort((a, b) => {
      if (sortMode === "amount") {
        return (b.meta.amountValue ?? 0) - (a.meta.amountValue ?? 0);
      }
      if (sortMode === "confidence") {
        return b.item.confidence - a.item.confidence;
      }
      return b.item.scannedAt - a.item.scannedAt;
    });

    return sorted.map(({ item, meta }) => ({
      item,
      meta,
      highlighted: extractHighlightedSnippet(item.rawOcrText, trimmed),
    }));
  }, [enrichedImages, query, searchTerms, bankFilter, sortMode]);

  // Totals for matched receipts
  const totals = useMemo(() => {
    let rial = 0;
    let toman = 0;
    for (const { meta } of matchedResults) {
      if (meta.amountValue !== null) {
        if (meta.currency === "rial") rial += meta.amountValue;
        else if (meta.currency === "toman") toman += meta.amountValue;
      }
    }
    return { rial, toman };
  }, [matchedResults]);

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    if (e.target.files && e.target.files.length > 0) {
      void scanSelectedFiles(e.target.files, "گالری گوشی");
      setActiveTab("search");
    }
    e.target.value = "";
  }

  function handleDrop(e: React.DragEvent<HTMLElement>) {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      void scanSelectedFiles(e.dataTransfer.files, "کشیدن و رها کردن");
    }
  }

  async function handlePreloadModel() {
    setIsPreloadingModel(true);
    setBackupNotice(null);
    try {
      await preloadPersianOcrModel((p) => setModelProgress(p));
      setModelReady(true);
      setBackupNotice("مدل فارسی با موفقیت برای استفاده آفلاین ذخیره شد.");
    } catch {
      setBackupNotice(
        "بارگذاری مدل فارسی ناموفق بود. اتصال اینترنت را بررسی کرده و دوباره تلاش کنید."
      );
    } finally {
      setIsPreloadingModel(false);
      setModelProgress(null);
    }
  }

  async function handleExportBackup() {
    await exportDatabaseJson();
    setBackupNotice("فایل پشتیبان محلی با موفقیت دانلود شد.");
  }

  async function handleImportBackup(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      const count = await importDatabaseJson(file);
      await refreshList();
      setBackupNotice(`${count} تصویر از فایل پشتیبان بازیابی شد.`);
    } catch (err) {
      setBackupNotice(
        err instanceof Error ? err.message : "خطا در بازیابی فایل پشتیبان."
      );
    }
  }

  async function handleDeleteRecord(id: string) {
    await removeRecord(id);
    if (selectedRecord?.id === id) {
      setSelectedRecord(null);
    }
  }

  return (
    <div
      dir="rtl"
      className="min-h-screen bg-[#F7F8FA] text-[#101418] flex flex-col font-persian"
    >
      {/* Hidden multi-image picker for gallery scanning */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        multiple
        onChange={handleFileChange}
        className="hidden"
      />
      {/* Hidden JSON backup restore picker */}
      <input
        ref={backupInputRef}
        type="file"
        accept="application/json,.json"
        onChange={handleImportBackup}
        className="hidden"
      />

      {/* Sticky Top Bar (56px compact for mobile sticky budget) */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-slate-200 px-4 md:px-6 h-14 flex items-center justify-between gap-4 md:gap-8">
        <a
          href="#top"
          onClick={(e) => {
            e.preventDefault();
            setActiveTab("search");
          }}
          className="text-base md:text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
        >
          رسیدیاب
        </a>

        {/* Desktop navigation links */}
        <nav className="hidden md:flex items-center gap-6 text-sm font-medium">
          <button
            type="button"
            onClick={() => setActiveTab("search")}
            className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors cursor-pointer ${
              activeTab === "search"
                ? "border-[#0F6B54] text-slate-900"
                : "border-transparent text-slate-500 hover:text-slate-900"
            }`}
          >
            جست‌وجو
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("ocr")}
            className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors cursor-pointer ${
              activeTab === "ocr"
                ? "border-[#0F6B54] text-slate-900"
                : "border-transparent text-slate-500 hover:text-slate-900"
            }`}
          >
            آزمایش OCR فارسی
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("android")}
            className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors cursor-pointer ${
              activeTab === "android"
                ? "border-[#0F6B54] text-slate-900"
                : "border-transparent text-slate-500 hover:text-slate-900"
            }`}
          >
            پروژه اندروید
          </button>
        </nav>

        {/* Action zone */}
        <div className="flex items-center gap-2 shrink-0">
          <PWAInstallButton compact />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={scanState.isScanning}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] text-xs font-semibold text-white bg-[#0F6B54] hover:bg-[#0B5341] rounded-lg transition-colors whitespace-nowrap shrink-0 disabled:opacity-60 cursor-pointer"
          >
            <ImagePlus className="w-3.5 h-3.5 shrink-0" />
            <span>افزودن عکس</span>
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-[1280px] w-full mx-auto px-4 md:px-6 pt-4 md:pt-6 pb-24 md:pb-10">
        {!isOnline && (
          <div className="mb-4 px-4 py-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-center gap-2">
            <WifiOff className="w-4 h-4 shrink-0" />
            <span>
              حالت آفلاین فعال است — جست‌وجو و نتایج ذخیره‌شده بدون اینترنت در
              دسترس هستند.
            </span>
          </div>
        )}

        {activeTab === "search" && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Primary Search & Results Panel */}
            <section
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={handleDrop}
              className={`lg:col-span-8 bg-white border rounded-2xl p-4 md:p-5 transition-colors ${
                isDragging
                  ? "border-[#0F6B54] border-dashed bg-[#D6F5EA]/20"
                  : "border-slate-200"
              }`}
            >
              {/* Top Search Input */}
              <div className="relative flex items-center">
                <Search className="w-4 h-4 text-slate-400 absolute right-3.5 pointer-events-none" />
                <input
                  type="text"
                  dir="auto"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="جست‌وجوی مبلغ، نام، بانک، کد پیگیری یا تاریخ..."
                  className="w-full pr-10 pl-10 py-3 min-h-[48px] text-sm bg-[#F7F8FA] border border-slate-200 rounded-xl focus:outline-none focus:border-[#0F6B54] focus:bg-white transition-colors"
                />
                {query && (
                  <button
                    type="button"
                    onClick={() => setQuery("")}
                    aria-label="پاک کردن جست‌وجو"
                    className="absolute left-1.5 min-h-[40px] min-w-[40px] flex items-center justify-center text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>

              {/* Quick Filter Buttons */}
              <div className="mt-3 flex flex-wrap items-center gap-1.5">
                <span className="text-xs text-slate-500 ml-1">جست‌وجوی سریع:</span>
                {QUICK_QUERIES.map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => setQuery(preset.label)}
                    title={preset.hint}
                    className={`px-3 py-1.5 min-h-[34px] text-xs rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      query === preset.label
                        ? "bg-[#0F6B54] text-white border-[#0F6B54] font-semibold"
                        : "bg-white text-slate-700 border-slate-200 hover:border-slate-300"
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>

              {/* Bank Filter Tabs */}
              {availableBanks.length > 0 && (
                <div className="mt-3 flex items-center gap-1.5 overflow-x-auto pb-1">
                  <button
                    type="button"
                    onClick={() => setBankFilter("all")}
                    className={`px-3 py-1.5 min-h-[34px] text-xs rounded-lg whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                      bankFilter === "all"
                        ? "bg-slate-900 text-white font-semibold"
                        : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                    }`}
                  >
                    همه بانک‌ها
                  </button>
                  {availableBanks.map((bank) => (
                    <button
                      key={bank}
                      type="button"
                      onClick={() => setBankFilter(bank)}
                      className={`px-3 py-1.5 min-h-[34px] text-xs rounded-lg whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                        bankFilter === bank
                          ? "bg-slate-900 text-white font-semibold"
                          : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                      }`}
                    >
                      {bank}
                    </button>
                  ))}
                </div>
              )}

              {/* Summary & Controls Row */}
              <div className="mt-4 pt-3.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
                <div className="text-xs text-slate-600 tabular-nums leading-relaxed">
                  <span className="font-semibold text-slate-900">
                    {matchedResults.length} نتیجه
                  </span>
                  {totals.rial > 0 && (
                    <>
                      <span className="mx-1.5 text-slate-300">·</span>
                      <span>جمع: {formatAmountPersian(totals.rial, "rial")}</span>
                    </>
                  )}
                  {totals.toman > 0 && (
                    <>
                      <span className="mx-1.5 text-slate-300">·</span>
                      <span>{formatAmountPersian(totals.toman, "toman")}</span>
                    </>
                  )}
                  {linkedFolderName && (
                    <>
                      <span className="mx-1.5 text-slate-300">·</span>
                      <span>پوشه متصل: {linkedFolderName}</span>
                    </>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <select
                    aria-label="مرتب‌سازی نتایج"
                    value={sortMode}
                    onChange={(e) => setSortMode(e.target.value as SortMode)}
                    className="px-2.5 py-1.5 min-h-[36px] text-xs bg-white border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:border-[#0F6B54] cursor-pointer"
                  >
                    <option value="newest">جدیدترین</option>
                    <option value="amount">بیشترین مبلغ</option>
                    <option value="confidence">بالاترین دقت</option>
                  </select>

                  {supportsFolderPicker && !linkedFolderName && (
                    <button
                      type="button"
                      onClick={connectGalleryFolder}
                      disabled={scanState.isScanning}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <FolderSync className="w-3.5 h-3.5 shrink-0" />
                      اتصال پوشه گالری
                    </button>
                  )}

                  {linkedFolderName && (
                    <button
                      type="button"
                      onClick={() => checkLinkedFolderForNewImages(true)}
                      disabled={scanState.isScanning}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] text-xs font-medium text-[#0F6B54] bg-[#D6F5EA]/50 hover:bg-[#D6F5EA] rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <RefreshCw className="w-3.5 h-3.5 shrink-0" />
                      بررسی عکس جدید
                    </button>
                  )}

                  <div className="flex items-center gap-0.5 p-1 bg-slate-100 rounded-lg">
                    <button
                      type="button"
                      onClick={() => setViewMode("list")}
                      aria-label="نمای لیستی"
                      className={`p-1.5 min-h-[30px] min-w-[30px] flex items-center justify-center rounded-md transition-colors cursor-pointer ${
                        viewMode === "list"
                          ? "bg-white text-slate-900 shadow-xs"
                          : "text-slate-500 hover:text-slate-900"
                      }`}
                    >
                      <List className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setViewMode("grid")}
                      aria-label="نمای شبکه‌ای"
                      className={`p-1.5 min-h-[30px] min-w-[30px] flex items-center justify-center rounded-md transition-colors cursor-pointer ${
                        viewMode === "grid"
                          ? "bg-white text-slate-900 shadow-xs"
                          : "text-slate-500 hover:text-slate-900"
                      }`}
                    >
                      <Grid className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>

              {/* Active Scan Progress */}
              {scanState.isScanning && (
                <div className="mt-4 p-4 rounded-xl bg-[#F7F8FA] border border-slate-200">
                  <div className="flex items-center justify-between gap-3 text-xs">
                    <div className="flex items-center gap-2 text-slate-800 font-medium min-w-0">
                      <Loader2 className="w-4 h-4 text-[#0F6B54] animate-spin shrink-0" />
                      <span className="truncate">
                        اسکن عکس {scanState.currentIndex} از{" "}
                        {scanState.totalCount}: {scanState.currentFileName}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={cancelScan}
                      className="text-xs font-semibold text-rose-700 hover:underline shrink-0 cursor-pointer"
                    >
                      توقف
                    </button>
                  </div>
                  <div className="mt-2 h-2 w-full bg-slate-200 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-[#0F6B54] transition-all duration-200"
                      style={{
                        width: `${Math.max(4, scanState.stageProgress)}%`,
                      }}
                    />
                  </div>
                  <div className="mt-1.5 text-[11px] text-slate-500 tabular-nums">
                    {scanState.stageMessage} ({scanState.stageProgress}%)
                  </div>
                </div>
              )}

              {/* Scan Completed / Notice */}
              {!scanState.isScanning && scanState.stageMessage && (
                <div className="mt-4 px-3.5 py-2.5 rounded-xl bg-[#D6F5EA]/50 border border-[#0F6B54]/20 text-xs text-[#05382B]">
                  {scanState.stageMessage}
                  {scanState.skippedCount > 0 &&
                    ` (${scanState.skippedCount} عکس تکراری بدون اسکن مجدد رد شد)`}
                </div>
              )}

              {scanState.error && (
                <div className="mt-4 px-3.5 py-2.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800">
                  {scanState.error}
                </div>
              )}

              {/* Results List / Grid */}
              <div className="mt-5">
                {!isDbReady ? (
                  <div className="py-12 text-center text-sm text-slate-500">
                    در حال باز کردن پایگاه داده محلی...
                  </div>
                ) : matchedResults.length === 0 ? (
                  <div className="py-12 px-4 text-center border border-dashed border-slate-200 rounded-xl">
                    <p className="text-sm font-semibold text-slate-800">
                      {query.trim() || bankFilter !== "all"
                        ? "هیچ عکسی با این فیلتر پیدا نشد"
                        : "هنوز عکسی در فهرست محلی وجود ندارد"}
                    </p>
                    <p className="text-xs text-slate-500 mt-1.5 leading-relaxed">
                      {query.trim() || bankFilter !== "all"
                        ? "فیلتر بانک را پاک کنید یا عبارت دیگری مانند 500000، ملت یا علی را جست‌وجو کنید."
                        : "با دکمه «افزودن عکس» اسکرین‌شات‌های رسید بانکی خود را انتخاب کنید تا به صورت آفلاین اسکن و ذخیره شوند."}
                    </p>
                    <div className="mt-4 flex flex-wrap justify-center gap-2">
                      {(query.trim() || bankFilter !== "all") && (
                        <button
                          type="button"
                          onClick={() => {
                            setQuery("");
                            setBankFilter("all");
                          }}
                          className="px-4 py-2 min-h-[40px] text-xs font-medium text-slate-700 border border-slate-200 rounded-lg cursor-pointer"
                        >
                          پاک کردن فیلترها
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="px-4 py-2 min-h-[40px] text-xs font-semibold text-white bg-[#0F6B54] rounded-lg cursor-pointer"
                      >
                        افزودن عکس از گالری
                      </button>
                    </div>
                  </div>
                ) : viewMode === "list" ? (
                  <div className="space-y-3">
                    {matchedResults.map(({ item, meta, highlighted }) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setSelectedRecord(item)}
                        className="w-full text-right flex items-center gap-3.5 p-3 rounded-xl border border-slate-200 hover:border-[#0F6B54] bg-white transition-colors cursor-pointer"
                      >
                        <img
                          src={item.thumbnailUrl}
                          alt={item.displayName}
                          className="w-20 h-24 object-cover rounded-lg border border-slate-200 shrink-0 bg-slate-100"
                        />
                        <div className="min-w-0 flex-1">
                          {/* Smart Extracted Metadata Line (Zero-Pill) */}
                          <div className="text-xs text-slate-600 tabular-nums truncate">
                            {meta.amountDisplay && (
                              <span className="font-bold text-slate-900">
                                {meta.amountDisplay}
                              </span>
                            )}
                            {meta.bankName && (
                              <>
                                {meta.amountDisplay && (
                                  <span className="mx-1.5 text-slate-300">·</span>
                                )}
                                <span>{meta.bankName}</span>
                              </>
                            )}
                            {meta.persianDate && (
                              <>
                                <span className="mx-1.5 text-slate-300">·</span>
                                <span dir="ltr">{meta.persianDate}</span>
                              </>
                            )}
                            {meta.trackingCode && (
                              <>
                                <span className="mx-1.5 text-slate-300">·</span>
                                <span>پیگیری {meta.trackingCode}</span>
                              </>
                            )}
                          </div>

                          <p
                            dir="auto"
                            className="mt-1.5 text-sm text-slate-800 leading-relaxed line-clamp-2"
                          >
                            {renderHighlightedSnippet(
                              highlighted.snippet,
                              highlighted.matchRanges
                            )}
                          </p>

                          <div className="mt-1 text-[11px] text-slate-400 tabular-nums truncate">
                            <span>{item.folderName}</span>
                            <span className="mx-1.5">·</span>
                            <span>دقت {item.confidence}%</span>
                            {item.isSample && (
                              <>
                                <span className="mx-1.5">·</span>
                                <span>نمونه آزمایشی</span>
                              </>
                            )}
                          </div>
                        </div>
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                    {matchedResults.map(({ item, meta, highlighted }) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setSelectedRecord(item)}
                        className="text-right rounded-xl border border-slate-200 hover:border-[#0F6B54] bg-white overflow-hidden transition-colors flex flex-col cursor-pointer"
                      >
                        <img
                          src={item.thumbnailUrl}
                          alt={item.displayName}
                          className="w-full h-40 object-cover bg-slate-100 border-b border-slate-100"
                        />
                        <div className="p-2.5 flex-1">
                          <div className="text-xs font-semibold text-slate-900 truncate tabular-nums">
                            {meta.amountDisplay || meta.bankName || item.folderName}
                          </div>
                          <div className="text-[11px] text-slate-500 truncate tabular-nums mt-0.5">
                            {meta.persianDate || item.folderName} · {item.confidence}%
                          </div>
                          <p
                            dir="auto"
                            className="mt-1 text-xs text-slate-700 leading-relaxed line-clamp-2"
                          >
                            {renderHighlightedSnippet(
                              highlighted.snippet,
                              highlighted.matchRanges
                            )}
                          </p>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </section>

            {/* Sidebar: Offline Readiness, Backup & Normalization */}
            <aside className="lg:col-span-4 space-y-5">
              {/* Offline OCR Model Readiness */}
              <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-sm font-bold text-slate-900">
                    آمادگی OCR آفلاین فارسی
                  </h2>
                  {modelReady && (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#0F6B54]">
                      <Check className="w-3.5 h-3.5" />
                      ذخیره شده
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">
                  {modelReady
                    ? "مدل فارسی و انگلیسی روی همین دستگاه کش شده و بدون اینترنت آماده اسکن است."
                    : "برای اینکه برنامه با اینترنت قطع هم متن فارسی عکس‌ها را بخواند، یک بار مدل را ذخیره کنید."}
                </p>

                {isPreloadingModel && modelProgress ? (
                  <div className="space-y-1.5">
                    <div className="h-2 w-full bg-slate-200 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-[#0F6B54] transition-all duration-200"
                        style={{ width: `${Math.max(5, modelProgress.progress)}%` }}
                      />
                    </div>
                    <div className="text-[11px] text-slate-500 tabular-nums">
                      {modelProgress.message} ({modelProgress.progress}%)
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={handlePreloadModel}
                    className="w-full min-h-[40px] px-4 py-2 text-xs font-semibold rounded-xl bg-[#0F6B54] hover:bg-[#0B5341] text-white transition-colors cursor-pointer"
                  >
                    {modelReady
                      ? "بررسی مجدد مدل آفلاین"
                      : "دانلود و ذخیره آفلاین مدل فارسی"}
                  </button>
                )}
              </div>

              {/* Normalization Inspector */}
              <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3.5">
                <h2 className="text-sm font-bold text-slate-900">
                  نرمال‌ساز هوشمند فارسی و ارقام
                </h2>
                <div className="space-y-2 text-xs">
                  <div className="p-3 bg-[#F7F8FA] border border-slate-200 rounded-xl">
                    <div className="text-slate-500 font-medium">توکن یکدست‌شده</div>
                    <div
                      dir="auto"
                      className="mt-1 font-mono text-sm text-slate-900 break-all"
                    >
                      {normalizedQuery || "—"}
                    </div>
                  </div>
                  <div className="p-3 bg-[#F7F8FA] border border-slate-200 rounded-xl">
                    <div className="text-slate-500 font-medium">
                      پرس‌وجوی معادل Room FTS4
                    </div>
                    <div
                      dir="ltr"
                      className="mt-1 font-mono text-xs text-[#0F6B54] break-all text-left"
                    >
                      {ftsQuery
                        ? `image_ocr_fts MATCH '${ftsQuery}'`
                        : "ORDER BY date_added_epoch_sec DESC"}
                    </div>
                  </div>
                </div>
              </div>

              {/* Local Database Backup & Controls */}
              <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
                <h2 className="text-sm font-bold text-slate-900">
                  حافظه محلی و پشتیبان‌گیری
                </h2>
                <p className="text-xs text-slate-600 leading-relaxed tabular-nums">
                  {realCount} عکس واقعی اسکن‌شده · {sampleCount} رسید نمونه آزمایشی.
                </p>

                {backupNotice && (
                  <div className="px-3 py-2 rounded-lg bg-[#D6F5EA]/50 text-[#05382B] text-xs">
                    {backupNotice}
                  </div>
                )}

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={handleExportBackup}
                    className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[38px] text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    پشتیبان JSON
                  </button>

                  <button
                    type="button"
                    onClick={() => backupInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[38px] text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    بازیابی پشتیبان
                  </button>

                  {sampleCount > 0 ? (
                    <button
                      type="button"
                      onClick={removeSamples}
                      className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[38px] text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      حذف نمونه‌ها
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={addSamplesBack}
                      className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[38px] text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer"
                    >
                      بازگردانی نمونه‌ها
                    </button>
                  )}

                  {linkedFolderName && (
                    <button
                      type="button"
                      onClick={disconnectFolder}
                      className="px-3 py-2 min-h-[38px] text-xs font-medium text-rose-700 hover:bg-rose-50 border border-rose-200 rounded-lg cursor-pointer"
                    >
                      قطع اتصال پوشه
                    </button>
                  )}
                </div>
              </div>
            </aside>
          </div>
        )}

        {activeTab === "ocr" && (
          <OcrTestLab
            onSaveToIndex={async (record) => {
              await addRecord(record);
              setModelReady(true);
            }}
          />
        )}

        {activeTab === "android" && <AndroidProjectView />}
      </main>

      {/* Mobile Fixed Bottom Tab Bar (Thumb Zone) */}
      <nav
        aria-label="منوی اصلی"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200 grid grid-cols-3 items-center h-16 pb-safe"
      >
        <button
          type="button"
          onClick={() => setActiveTab("search")}
          className={`flex flex-col items-center justify-center min-h-[48px] transition-colors cursor-pointer ${
            activeTab === "search" ? "text-[#0F6B54]" : "text-slate-500"
          }`}
        >
          <Search className="w-5 h-5" />
          <span className="text-[11px] font-medium mt-1">جست‌وجو</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("ocr")}
          className={`flex flex-col items-center justify-center min-h-[48px] transition-colors cursor-pointer ${
            activeTab === "ocr" ? "text-[#0F6B54]" : "text-slate-500"
          }`}
        >
          <ScanText className="w-5 h-5" />
          <span className="text-[11px] font-medium mt-1">آزمایش OCR</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("android")}
          className={`flex flex-col items-center justify-center min-h-[48px] transition-colors cursor-pointer ${
            activeTab === "android" ? "text-[#0F6B54]" : "text-slate-500"
          }`}
        >
          <Smartphone className="w-5 h-5" />
          <span className="text-[11px] font-medium mt-1">پروژه اندروید</span>
        </button>
      </nav>

      {/* Fullscreen Zoomable Viewer Modal */}
      {selectedRecord && (
        <ImageViewerModal
          record={selectedRecord}
          onClose={() => setSelectedRecord(null)}
          onDelete={handleDeleteRecord}
        />
      )}
    </div>
  );
}
