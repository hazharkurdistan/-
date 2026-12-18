import React, { useState } from "react";
import { Download, Smartphone, X } from "lucide-react";
import { usePWAInstall } from "../hooks/usePWAInstall";

interface PWAInstallButtonProps {
  compact?: boolean;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  compact = false,
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) return null;

  async function handleClick() {
    if (isInstallable) {
      await install();
      return;
    }
    setShowGuide(true);
  }

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        className={`inline-flex items-center justify-center gap-1.5 font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[40px] ${
          isInstallable
            ? "text-white bg-[#0F6B54] hover:bg-[#0B5341]"
            : "text-slate-700 bg-white border border-slate-200 hover:bg-slate-50"
        } ${compact ? "px-3 py-2 text-xs" : "px-4 py-2 text-xs"}`}
      >
        {isInstallable ? (
          <Download className="w-3.5 h-3.5 shrink-0" />
        ) : (
          <Smartphone className="w-3.5 h-3.5 shrink-0" />
        )}
        <span>نصب اپ</span>
      </button>

      {showGuide && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onClick={() => setShowGuide(false)}
        >
          <div
            className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-xl border border-slate-200 text-right"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3">
              <h3 className="text-base font-bold text-slate-900">
                {isIOS ? "نصب روی آیفون یا آیپد" : "نصب روی گوشی اندروید"}
              </h3>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="بستن"
                className="p-2 text-slate-500 hover:bg-slate-100 rounded-lg min-h-[40px] min-w-[40px] flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isIOS ? (
              <ol className="mt-4 space-y-2.5 text-sm text-slate-700 leading-relaxed list-decimal list-inside">
                <li>
                  در مرورگر Safari دکمه{" "}
                  <strong className="font-semibold">Share</strong> را بزنید.
                </li>
                <li>
                  گزینه{" "}
                  <strong className="font-semibold">Add to Home Screen</strong>{" "}
                  را انتخاب کنید.
                </li>
                <li>
                  روی <strong className="font-semibold">Add</strong> بزنید تا
                  آیکون رسیدیاب روی صفحه گوشی قرار بگیرد.
                </li>
              </ol>
            ) : (
              <ol className="mt-4 space-y-2.5 text-sm text-slate-700 leading-relaxed list-decimal list-inside">
                <li>
                  این صفحه را مستقیم داخل مرورگر{" "}
                  <strong className="font-semibold">Google Chrome</strong> باز
                  کنید (نه داخل مرورگر داخلی چت).
                </li>
                <li>
                  دکمه{" "}
                  <strong className="font-semibold">سه‌نقطه (⋮)</strong> بالای
                  کروم را بزنید.
                </li>
                <li>
                  گزینه{" "}
                  <strong className="font-semibold">Install app</strong> یا{" "}
                  <strong className="font-semibold">Add to Home screen</strong>{" "}
                  را بزنید.
                </li>
              </ol>
            )}

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="mt-5 w-full min-h-[44px] rounded-xl bg-[#0F6B54] text-white text-sm font-semibold hover:bg-[#0B5341] transition-colors cursor-pointer"
            >
              متوجه شدم
            </button>
          </div>
        </div>
      )}
    </>
  );
};
