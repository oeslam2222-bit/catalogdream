import React, { useEffect } from 'react';
import { X } from 'lucide-react';
import type { SortOption } from '../types/catalog.ts';
import { toLatinDigits } from '../lib/text.ts';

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

const PRICE_PRESETS: { label: string; min: string; max: string }[] = [
  { label: 'أقل من 150', min: '', max: '150' },
  { label: '150 - 300', min: '150', max: '300' },
  { label: '300 - 600', min: '300', max: '600' },
  { label: 'أكثر من 600', min: '600', max: '' },
];

interface FilterControlsProps {
  familyOptions: FacetOption[];
  totalInScope: number;
  selectedFamily: string;
  onSelectFamily: (family: string) => void;
  sortOption: SortOption;
  onSelectSort: (sort: SortOption) => void;
  minPriceInput: string;
  maxPriceInput: string;
  onChangeMinPrice: (val: string) => void;
  onChangeMaxPrice: (val: string) => void;
  onApplyPricePreset: (min: string, max: string) => void;
  availablePriceBounds: { min: number; max: number } | null;
}

export const FilterControls: React.FC<FilterControlsProps> = ({
  familyOptions,
  totalInScope,
  selectedFamily,
  onSelectFamily,
  sortOption,
  onSelectSort,
  minPriceInput,
  maxPriceInput,
  onChangeMinPrice,
  onChangeMaxPrice,
  onApplyPricePreset,
  availablePriceBounds,
}) => {
  const hasPrice = Boolean(minPriceInput.trim() || maxPriceInput.trim());

  const cleanNumeric = (raw: string) =>
    toLatinDigits(raw).replace(/[^\d.]/g, '');

  return (
    <div className="space-y-6">
      {/* Smart Price Filter (من / إلى + quick presets) */}
      <div>
        <div className="flex items-center justify-between mb-2.5">
          <h3 className="text-[13px] font-bold text-[var(--text)]">السعر (ج.م)</h3>
          {hasPrice && (
            <button
              type="button"
              onClick={() => onApplyPricePreset('', '')}
              className="text-[12px] text-[var(--muted)] underline hover:text-[var(--text)] cursor-pointer"
            >
              مسح
            </button>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label htmlFor="price-min-input" className="block text-[12px] text-[var(--muted)] mb-1">
              من
            </label>
            <input
              id="price-min-input"
              type="text"
              inputMode="decimal"
              value={minPriceInput}
              onChange={(e) => onChangeMinPrice(cleanNumeric(e.target.value))}
              placeholder={availablePriceBounds ? String(Math.floor(availablePriceBounds.min)) : '0'}
              className="w-full h-[44px] px-3 rounded-[10px] bg-[var(--bg)] border border-[var(--border)] text-[16px] text-[var(--text)] tabular-nums placeholder:text-[var(--muted)]/70 focus:outline-none focus:border-[var(--accent)] focus:ring-2 focus:ring-[var(--accent)]/20"
            />
          </div>

          <div>
            <label htmlFor="price-max-input" className="block text-[12px] text-[var(--muted)] mb-1">
              إلى
            </label>
            <input
              id="price-max-input"
              type="text"
              inputMode="decimal"
              value={maxPriceInput}
              onChange={(e) => onChangeMaxPrice(cleanNumeric(e.target.value))}
              placeholder={availablePriceBounds ? String(Math.ceil(availablePriceBounds.max)) : '1000'}
              className="w-full h-[44px] px-3 rounded-[10px] bg-[var(--bg)] border border-[var(--border)] text-[16px] text-[var(--text)] tabular-nums placeholder:text-[var(--muted)]/70 focus:outline-none focus:border-[var(--accent)] focus:ring-2 focus:ring-[var(--accent)]/20"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-1.5 mt-2.5">
          {PRICE_PRESETS.map((preset) => {
            const active =
              minPriceInput.trim() === preset.min &&
              maxPriceInput.trim() === preset.max;
            return (
              <button
                key={preset.label}
                type="button"
                onClick={() =>
                  active
                    ? onApplyPricePreset('', '')
                    : onApplyPricePreset(preset.min, preset.max)
                }
                className={`min-h-[40px] px-2 rounded-[10px] border text-[12.5px] tabular-nums transition-all cursor-pointer ${
                  active
                    ? 'bg-gradient-to-l from-[#14362B] to-[#1F4D3F] border-[#14362B] text-white font-bold shadow-[0_6px_14px_-8px_rgba(20,54,43,0.7)]'
                    : 'bg-[#F4F8F5] border-[#D4E2DA] text-[#1E3B30] hover:bg-[#E4EFE9] hover:border-[#B9D2C4]'
                }`}
              >
                {preset.label}
              </button>
            );
          })}
        </div>
      </div>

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
                className={`w-full min-h-[44px] px-3 rounded-[10px] text-[14px] text-right flex items-center justify-between transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] cursor-pointer ${
                  active
                    ? 'bg-gradient-to-l from-[#14362B] to-[#1F4D3F] text-white font-semibold shadow-[0_6px_14px_-8px_rgba(20,54,43,0.65)]'
                    : 'text-[var(--text)] hover:bg-[#EDF5F0] border border-transparent hover:border-[#D4E2DA]'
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
          <div className="space-y-1 max-h-[44vh] lg:max-h-[360px] overflow-y-auto pl-1">
            <button
              type="button"
              onClick={() => onSelectFamily('')}
              className={`w-full min-h-[44px] px-3 rounded-[10px] text-[14px] text-right flex items-center justify-between gap-2 transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] cursor-pointer ${
                selectedFamily === ''
                  ? 'bg-gradient-to-l from-[#14362B] to-[#1F4D3F] text-white font-semibold shadow-[0_6px_14px_-8px_rgba(20,54,43,0.65)]'
                  : 'text-[var(--text)] hover:bg-[#EDF5F0]'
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
                  className={`w-full min-h-[44px] px-3 rounded-[10px] text-[14px] text-right flex items-center justify-between gap-2 transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] cursor-pointer ${
                    active
                      ? 'bg-gradient-to-l from-[#14362B] to-[#1F4D3F] text-white font-semibold shadow-[0_6px_14px_-8px_rgba(20,54,43,0.65)]'
                      : 'text-[var(--text)] hover:bg-[#EDF5F0]'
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
        className="w-full max-h-[90dvh] bg-[var(--surface)] border-t border-[var(--border)] rounded-t-[22px] flex flex-col shadow-[0_-18px_40px_-24px_rgba(0,0,0,0.45)]"
        style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="pt-2.5 shrink-0" aria-hidden="true">
          <span className="block w-10 h-1 rounded-full bg-[var(--border)] mx-auto" />
        </div>
        <div className="flex items-center justify-between px-4 sm:px-5 pt-1 pb-3 border-b border-[var(--border)] shrink-0">
          <h2 className="text-[16.5px] font-bold text-[var(--text)]">السعر والعائلات والترتيب</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="w-11 h-11 -ml-2 rounded-[10px] flex items-center justify-center text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--bg)] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-4 sm:px-5 py-4 sm:py-5">
          <FilterControls {...controlsProps} />
        </div>

        <div className="px-4 sm:px-5 py-3 border-t border-[var(--border)] bg-[var(--surface)] flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              onClear();
              onClose();
            }}
            className="min-h-[44px] px-4 rounded-[11px] border border-[#D4E2DA] bg-[#EDF5F0] text-[14px] font-semibold text-[#1F4D3F] hover:bg-[#E1EFE7] cursor-pointer"
          >
            إعادة ضبط
          </button>
          <button
            type="button"
            onClick={onClose}
            className="flex-1 min-h-[44px] px-4 rounded-[11px] bg-gradient-to-l from-[#14362B] to-[#1F4D3F] text-white text-[15px] font-bold shadow-[0_8px_18px_-10px_rgba(20,54,43,0.8)] hover:opacity-95 cursor-pointer tabular-nums"
          >
            عرض {resultCount} صنف
          </button>
        </div>
      </div>
    </div>
  );
};
