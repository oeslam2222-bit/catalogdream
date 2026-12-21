import React, { useMemo, useState } from 'react';
import { Download, Share, PlusSquare, MoreVertical } from 'lucide-react';

interface InstallPageProps {
  isInstallable: boolean;
  onInstall: () => Promise<boolean>;
  onOpenCatalog: () => void;
}

function detectIos(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  const isAppleMobile = /iPhone|iPad|iPod/i.test(ua);
  const isIpadOs = navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1;
  return isAppleMobile || isIpadOs;
}

export const InstallPage: React.FC<InstallPageProps> = ({
  isInstallable,
  onInstall,
  onOpenCatalog,
}) => {
  const isIos = useMemo(() => detectIos(), []);
  const [showAndroidSteps, setShowAndroidSteps] = useState(false);

  const handleInstallClick = async () => {
    if (isInstallable) {
      const accepted = await onInstall();
      if (accepted) {
        onOpenCatalog();
      }
      return;
    }
    setShowAndroidSteps(true);
  };

  return (
    <div
      className="min-h-[100dvh] bg-[var(--bg)] text-[var(--text)] flex flex-col items-center justify-center p-5"
      dir="rtl"
    >
      <main className="w-full max-w-[400px] bg-[var(--surface)] border border-[var(--border)] rounded-[22px] p-7 sm:p-8 text-center">
        <div className="mx-auto w-[108px] h-[108px] rounded-[24px] overflow-hidden border border-[var(--border)] bg-white p-1.5 mb-5 flex items-center justify-center">
          <img
            src="/logo.png"
            alt="مندوب دريم"
            className="w-full h-full object-contain"
          />
        </div>

        <h1 className="text-[24px] font-bold text-[var(--text)] leading-tight mb-2">
          مندوب دريم
        </h1>
        <p className="text-[15px] text-[var(--muted)] leading-relaxed mb-7">
          الكتالوج والأسعار على شاشة موبايلك
        </p>

        {isIos ? (
          <div className="text-right bg-[var(--bg)] border border-[var(--border)] rounded-[14px] p-4 mb-6 space-y-3">
            <p className="text-[14px] font-bold text-[var(--text)]">
              خطوات التثبيت على iPhone:
            </p>
            <p className="text-[14px] text-[var(--text)] leading-relaxed">
              افتح اللينك في Safari، اضغط زرار المشاركة، اختار «إضافة إلى الشاشة الرئيسية».
            </p>
            <div className="flex items-center justify-center gap-4 pt-1 text-[var(--accent)]">
              <span className="inline-flex items-center gap-1.5 text-[13px] font-medium">
                <Share className="w-4 h-4" strokeWidth={1.8} />
                <span>مشاركة</span>
              </span>
              <span className="text-[var(--muted)]" aria-hidden="true">←</span>
              <span className="inline-flex items-center gap-1.5 text-[13px] font-medium">
                <PlusSquare className="w-4 h-4" strokeWidth={1.8} />
                <span>إضافة للشاشة</span>
              </span>
            </div>
          </div>
        ) : (
          <div className="space-y-4 mb-6">
            <button
              type="button"
              onClick={handleInstallClick}
              className="w-full min-h-[50px] px-5 rounded-[12px] bg-[var(--accent)] text-white text-[15px] font-bold inline-flex items-center justify-center gap-2 hover:opacity-95 transition-opacity focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:ring-offset-2 cursor-pointer"
            >
              <Download className="w-5 h-5" strokeWidth={1.9} />
              <span>تثبيت الأيقونة</span>
            </button>

            {(!isInstallable || showAndroidSteps) && (
              <div className="text-right bg-[var(--bg)] border border-[var(--border)] rounded-[14px] p-4 text-[14px] text-[var(--text)] leading-relaxed">
                <div className="flex items-start gap-2.5">
                  <MoreVertical className="w-4 h-4 text-[var(--accent)] shrink-0 mt-1" />
                  <p>
                    لو لم تظهر نافذة التثبيت تلقائياً: افتح قائمة Chrome (⋮) أعلى الشاشة، ثم اختار «تثبيت التطبيق» أو «إضافة إلى الشاشة الرئيسية».
                  </p>
                </div>
              </div>
            )}
          </div>
        )}

        <button
          type="button"
          onClick={onOpenCatalog}
          className="inline-flex items-center justify-center min-h-[44px] px-3 text-[15px] font-medium text-[var(--accent)] underline underline-offset-4 hover:opacity-80 cursor-pointer"
        >
          افتح الكتالوج من غير تثبيت
        </button>
      </main>
    </div>
  );
};
