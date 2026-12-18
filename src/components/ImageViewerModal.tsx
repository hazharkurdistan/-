import React, { useEffect, useState } from "react";
import {
  Check,
  Copy,
  RotateCcw,
  Trash2,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { IndexedImageRecord } from "../utils/galleryDb";

interface ImageViewerModalProps {
  record: IndexedImageRecord;
  onClose: () => void;
  onDelete: (id: string) => void;
}

export const ImageViewerModal: React.FC<ImageViewerModalProps> = ({
  record,
  onClose,
  onDelete,
}) => {
  const [zoom, setZoom] = useState(1);
  const [showFullText, setShowFullText] = useState(false);
  const [copied, setCopied] = useState(false);
  const [fullImageUrl, setFullImageUrl] = useState<string>(record.thumbnailUrl);

  useEffect(() => {
    if (!record.imageBlob) {
      setFullImageUrl(record.thumbnailUrl);
      return;
    }
    const url = URL.createObjectURL(record.imageBlob);
    setFullImageUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [record]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  function handleCopy() {
    navigator.clipboard?.writeText(record.rawOcrText);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 bg-black/95 flex flex-col justify-between"
    >
      {/* Top Bar */}
      <div className="flex items-center justify-between gap-3 px-3 md:px-5 py-2.5 bg-black/75 text-white border-b border-white/10">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={onClose}
            aria-label="بستن نمایشگر"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl hover:bg-white/10 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
          <span className="text-sm font-medium truncate" dir="auto">
            {record.displayName}
          </span>
        </div>

        <div className="flex items-center gap-1 shrink-0" dir="ltr">
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(1, +(z - 0.5).toFixed(1)))}
            aria-label="کوچک‌نمایی"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg hover:bg-white/10 cursor-pointer"
          >
            <ZoomOut className="w-4 h-4" />
          </button>
          <span className="text-xs font-mono tabular-nums w-12 text-center">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(3, +(z + 0.5).toFixed(1)))}
            aria-label="بزرگ‌نمایی"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg hover:bg-white/10 cursor-pointer"
          >
            <ZoomIn className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setZoom(1)}
            aria-label="بازنشانی بزرگ‌نمایی"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg hover:bg-white/10 cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Image Area */}
      <div
        onDoubleClick={() => setZoom((z) => (z > 1.2 ? 1 : 2))}
        className="flex-1 overflow-auto flex items-center justify-center p-4 cursor-zoom-in"
      >
        <img
          src={fullImageUrl}
          alt={record.displayName}
          style={{ transform: `scale(${zoom})` }}
          className="max-h-[62vh] w-auto rounded-lg transition-transform duration-150"
        />
      </div>

      {/* Extracted OCR Bottom Sheet */}
      <div className="bg-white text-slate-900 rounded-t-3xl border-t border-slate-200 px-5 py-4 pb-safe max-w-2xl w-full mx-auto">
        <div className="w-10 h-1 bg-slate-300 rounded-full mx-auto mb-3" />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <span className="text-sm font-bold text-slate-900">
              {showFullText ? "متن کامل استخراج‌شده" : "خلاصه متن تصویر"}
            </span>
            <span className="text-xs text-slate-500 mr-2 tabular-nums">
              {record.folderName} · دقت {record.confidence}%
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[38px] text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-[#0F6B54]" />
                  کپی شد
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  کپی
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => onDelete(record.id)}
              aria-label="حذف از فهرست"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[38px] text-xs font-medium text-rose-700 hover:bg-rose-50 rounded-lg cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              حذف
            </button>

            <button
              type="button"
              onClick={() => setShowFullText((v) => !v)}
              className="px-3 py-1.5 min-h-[38px] text-xs font-semibold text-[#0F6B54] hover:bg-[#D6F5EA]/60 rounded-lg cursor-pointer"
            >
              {showFullText ? "جمع کردن" : "متن کامل"}
            </button>
          </div>
        </div>

        {showFullText ? (
          <pre
            dir="auto"
            className="mt-3 text-xs font-persian leading-relaxed text-slate-700 bg-[#F7F8FA] p-3.5 rounded-xl border border-slate-200 max-h-48 overflow-y-auto whitespace-pre-wrap select-text"
          >
            {record.rawOcrText || "(متنی تشخیص داده نشد)"}
          </pre>
        ) : (
          <p
            dir="auto"
            className="mt-2 text-xs font-persian text-slate-600 line-clamp-2 leading-relaxed"
          >
            {(record.rawOcrText || "(متنی تشخیص داده نشد)").replace(/\n/g, " • ")}
          </p>
        )}
      </div>
    </div>
  );
};
