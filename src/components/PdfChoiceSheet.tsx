import React, { useEffect, useState } from 'react';
import { X, Smartphone, Printer } from 'lucide-react';
import type { PdfMode } from '../types/catalog.ts';

interface PdfChoiceSheetProps {
  open: boolean;
  resultCount: number;
  selectedGroup: string;
  onClose: () => void;
  onConfirm: (mode: PdfMode) => void;
}

export const PdfChoiceSheet: React.FC<PdfChoiceSheetProps> = ({
  open,
  resultCount,
  selectedGroup,
  onClose,
  onConfirm,
}) => {
  const [mode, setMode] = useState<PdfMode>(() =>
    typeof window !== 'undefined' && window.innerWidth < 640 ? 'mobile' : 'print'
  );

  useEffect(() => {
    if (!open) return;
    setMode(window.innerWidth < 640 ? 'mobile' : 'print');
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#1F2421]/55 p-0 sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="اختيار صيغة PDF"
    >
      <div
        className="w-full sm:max-w-[440px] bg-[var(--surface)] border border-[var(--border)] rounded-t-[16px] sm:rounded-[12px] overflow-hidden"
        style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-[var(--border)]">
          <div>
            <h2 className="text-[17px] font-bold text-[var(--text)]">تحميل ملف PDF</h2>
            <p className="text-[13px] text-[var(--muted)] mt-0.5 tabular-nums">
              {selectedGroup ? `${selectedGroup} · ` : ''}
              {resultCount} صنف
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="w-11 h-11 -ml-2 rounded-[10px] flex items-center justify-center text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--bg)] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-3" role="radiogroup" aria-label="اختر حجم صفحات PDF">
          <button
            type="button"
            role="radio"
            aria-checked={mode === 'mobile'}
            onClick={() => setMode('mobile')}
            className={`w-full text-right p-4 rounded-[12px] border flex items-start gap-3.5 transition-colors cursor-pointer ${
              mode === 'mobile'
                ? 'border-[var(--accent)] bg-[#F3F7F5]'
                : 'border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--bg)]'
            }`}
          >
            <div
              className={`w-10 h-10 rounded-[10px] border flex items-center justify-center shrink-0 ${
                mode === 'mobile'
                  ? 'border-[var(--accent)] bg-[var(--accent)] text-white'
                  : 'border-[var(--border)] bg-[var(--bg)] text-[var(--text)]'
              }`}
            >
              <Smartphone className="w-5 h-5" strokeWidth={1.7} />
            </div>
            <div className="min-w-0">
              <div className="text-[15px] font-bold text-[var(--text)]">
                PDF للموبايل
              </div>
              <p className="text-[13px] text-[var(--muted)] leading-relaxed mt-0.5">
                مقاس طولي مريح للشاشة والواتساب — 6 أصناف في الصفحة (عمودان × 3 صفوف) مع خط أكبر.
              </p>
            </div>
          </button>

          <button
            type="button"
            role="radio"
            aria-checked={mode === 'print'}
            onClick={() => setMode('print')}
            className={`w-full text-right p-4 rounded-[12px] border flex items-start gap-3.5 transition-colors cursor-pointer ${
              mode === 'print'
                ? 'border-[var(--accent)] bg-[#F3F7F5]'
                : 'border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--bg)]'
            }`}
          >
            <div
              className={`w-10 h-10 rounded-[10px] border flex items-center justify-center shrink-0 ${
                mode === 'print'
                  ? 'border-[var(--accent)] bg-[var(--accent)] text-white'
                  : 'border-[var(--border)] bg-[var(--bg)] text-[var(--text)]'
              }`}
            >
              <Printer className="w-5 h-5" strokeWidth={1.7} />
            </div>
            <div className="min-w-0">
              <div className="text-[15px] font-bold text-[var(--text)]">
                PDF للطباعة
              </div>
              <p className="text-[13px] text-[var(--muted)] leading-relaxed mt-0.5">
                مقاس A4 احترافي — غلاف مستقل و12 صنفاً في الصفحة (3 أعمدة × 4 صفوف).
              </p>
            </div>
          </button>

          {resultCount > 150 && (
            <p className="text-[13px] text-[#7A3A1E] bg-[#FCF4EE] border border-[#EBD4C4] rounded-[10px] p-3 leading-relaxed">
              عدد النتائج كبير ({resultCount} صنف). يُفضّل اختيار مجموعة واحدة أولاً لملف أخف، أو يمكنك المتابعة الآن.
            </p>
          )}
        </div>

        <div className="px-5 pb-5 pt-1 flex items-center gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[46px] px-4 rounded-[10px] border border-[var(--border)] text-[15px] font-medium text-[var(--text)] hover:bg-[var(--bg)] cursor-pointer"
          >
            إلغاء
          </button>
          <button
            type="button"
            onClick={() => onConfirm(mode)}
            className="flex-1 min-h-[46px] px-4 rounded-[10px] bg-[var(--accent)] text-white text-[15px] font-bold hover:opacity-95 transition-opacity cursor-pointer"
          >
            {resultCount > 150 ? 'متابعة وتحميل PDF' : 'إنشاء وتحميل PDF'}
          </button>
        </div>
      </div>
    </div>
  );
};
