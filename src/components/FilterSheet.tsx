import React, { useEffect } from 'react';
import { X } from 'lucide-react';
import type { SortOption } from '../types/catalog.ts';

export interface FacetOption {
  name: string;
  count: number;
}

const SORT_OPTIONS: { value: SortOption; label: string }[] = [
  { value: 'default', label: 'الأقرب للبحث / الافتراضي' },
  { value: 'price-asc', label: 'السعر: الأقل أولاً' },
  { value: 'price-desc', label: 'السعر: الأعلى أولاً' },
  { value: 'name-asc', label: 'الاسم: أ - ي' },
];

interface FilterControlsProps {
  familyOptions: FacetOption[];
  totalInScope: number;
  selectedFamily: string;
  onSelectFamily: (family: string) => void;
  sortOption: SortOption;
  onSelectSort: (sort: SortOption) => void;
}

export const FilterControls: React.FC<FilterControlsProps> = ({
  familyOptions,
  totalInScope,
  selectedFamily,
  onSelectFamily,
  sortOption,
  onSelectSort,
}) => {
  return (
    <div className="space-y-6">
      {/* Sort */}
      <div>
        <h3 className="text-[13px] font-bold text-[var(--text)] mb-2.5">الترتيب</h3>
        <div className="space-y-1.5" role="radiogroup" aria-label="ترتيب المنتجات">
          {SORT_OPTIONS.map((opt) => {
            const active = sortOption === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => onSelectSort(opt.value)}
                className={`w-full min-h-[44px] px-3 rounded-[10px] text-[14px] text-right flex items-center justify-between transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] cursor-pointer ${
                  active
                    ? 'bg-[var(--accent)] text-white font-medium'
                    : 'text-[var(--text)] hover:bg-[var(--bg)] border border-transparent hover:border-[var(--border)]'
                }`}
              >
                <span>{opt.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Families */}
      {familyOptions.length > 0 && (
        <div>
          <h3 className="text-[13px] font-bold text-[var(--text)] mb-2.5">العائلات</h3>
          <div className="space-y-1 max-h-[52vh] lg:max-h-[420px] overflow-y-auto pl-1">
            <button
              type="button"
              onClick={() => onSelectFamily('')}
              className={`w-full min-h-[44px] px-3 rounded-[10px] text-[14px] text-right flex items-center justify-between gap-2 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] cursor-pointer ${
                selectedFamily === ''
                  ? 'bg-[var(--accent)] text-white font-medium'
                  : 'text-[var(--text)] hover:bg-[var(--bg)]'
              }`}
            >
              <span className="truncate">الكل</span>
              <span
                className={`text-[13px] tabular-nums shrink-0 ${
                  selectedFamily === '' ? 'text-white/85' : 'text-[var(--muted)]'
                }`}
              >
                {totalInScope}
              </span>
            </button>

            {familyOptions.map((fam) => {
              const active = selectedFamily === fam.name;
              return (
                <button
                  key={fam.name}
                  type="button"
                  onClick={() => onSelectFamily(fam.name)}
                  className={`w-full min-h-[44px] px-3 rounded-[10px] text-[14px] text-right flex items-center justify-between gap-2 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] cursor-pointer ${
                    active
                      ? 'bg-[var(--accent)] text-white font-medium'
                      : 'text-[var(--text)] hover:bg-[var(--bg)]'
                  }`}
                >
                  <span className="truncate">{fam.name}</span>
                  <span
                    className={`text-[13px] tabular-nums shrink-0 ${
                      active ? 'text-white/85' : 'text-[var(--muted)]'
                    }`}
                  >
                    {fam.count}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};

interface FilterBottomSheetProps extends FilterControlsProps {
  open: boolean;
  onClose: () => void;
  onClear: () => void;
  resultCount: number;
}

export const FilterBottomSheet: React.FC<FilterBottomSheetProps> = ({
  open,
  onClose,
  onClear,
  resultCount,
  ...controlsProps
}) => {
  useEffect(() => {
    if (!open) return;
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
      className="no-print lg:hidden fixed inset-0 z-50 flex items-end bg-[#1F2421]/55"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="التصفية والترتيب"
    >
      <div
        className="w-full max-h-[85vh] bg-[var(--surface)] border-t border-[var(--border)] rounded-t-[16px] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-[var(--border)] shrink-0">
          <h2 className="text-[16px] font-bold text-[var(--text)]">العائلات والترتيب</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="w-11 h-11 -ml-2 rounded-[10px] flex items-center justify-center text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--bg)] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-5">
          <FilterControls {...controlsProps} />
        </div>

        <div className="px-5 py-3.5 border-t border-[var(--border)] bg-[var(--surface)] flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              onClear();
              onClose();
            }}
            className="min-h-[44px] px-4 rounded-[10px] border border-[var(--border)] text-[14px] font-medium text-[var(--text)] hover:bg-[var(--bg)] cursor-pointer"
          >
            إعادة ضبط
          </button>
          <button
            type="button"
            onClick={onClose}
            className="flex-1 min-h-[44px] px-4 rounded-[10px] bg-[var(--accent)] text-white text-[15px] font-medium cursor-pointer tabular-nums"
          >
            عرض {resultCount} صنف
          </button>
        </div>
      </div>
    </div>
  );
};
