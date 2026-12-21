import React, { useEffect, useRef, useState } from 'react';
import { Palette, Check } from 'lucide-react';
import { THEME_OPTIONS, type ThemeId } from '../lib/themes.ts';

interface ThemePickerProps {
  theme: ThemeId;
  onChange: (theme: ThemeId) => void;
  variant?: 'popover' | 'inline';
}

export const ThemePicker: React.FC<ThemePickerProps> = ({
  theme,
  onChange,
  variant = 'popover',
}) => {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  if (variant === 'inline') {
    return (
      <div className="flex flex-wrap items-center gap-2.5" role="radiogroup" aria-label="اختيار لون التصميم">
        {THEME_OPTIONS.map((opt) => {
          const active = opt.id === theme;
          return (
            <button
              key={opt.id}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => onChange(opt.id)}
              className={`min-h-[44px] px-3.5 rounded-[10px] border bg-[var(--surface)] inline-flex items-center gap-2.5 text-[14px] transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] cursor-pointer ${
                active
                  ? 'border-[var(--accent)] text-[var(--text)] font-bold'
                  : 'border-[var(--border)] text-[var(--muted)] hover:text-[var(--text)]'
              }`}
            >
              <span
                className="w-4 h-4 rounded-full border border-black/10 shrink-0"
                style={{ backgroundColor: opt.swatch }}
                aria-hidden="true"
              />
              <span>{opt.label}</span>
            </button>
          );
        })}
      </div>
    );
  }

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        title="تغيير لون التصميم"
        aria-label="تغيير لون التصميم"
        aria-expanded={open}
        className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] rounded-[10px] border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] hover:bg-[var(--bg)] transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] cursor-pointer"
      >
        <Palette className="w-[18px] h-[18px]" strokeWidth={1.7} />
      </button>

      {open && (
        <div
          className="absolute left-0 mt-2 w-[196px] bg-[var(--surface)] border border-[var(--border)] rounded-[12px] p-2 z-50"
          role="menu"
          aria-label="ألوان التصميم"
        >
          <p className="text-[12px] font-medium text-[var(--muted)] px-2.5 pt-1 pb-2">
            لون الكتالوج
          </p>
          <div className="space-y-1">
            {THEME_OPTIONS.map((opt) => {
              const active = opt.id === theme;
              return (
                <button
                  key={opt.id}
                  type="button"
                  role="menuitemradio"
                  aria-checked={active}
                  onClick={() => {
                    onChange(opt.id);
                    setOpen(false);
                  }}
                  className={`w-full min-h-[44px] px-2.5 rounded-[8px] flex items-center justify-between gap-2 text-[14px] transition-colors cursor-pointer ${
                    active
                      ? 'bg-[var(--bg)] text-[var(--text)] font-bold'
                      : 'text-[var(--text)] hover:bg-[var(--bg)]'
                  }`}
                >
                  <span className="inline-flex items-center gap-2.5">
                    <span
                      className="w-4 h-4 rounded-full border border-black/10 shrink-0"
                      style={{ backgroundColor: opt.swatch }}
                      aria-hidden="true"
                    />
                    <span>{opt.label}</span>
                  </span>
                  {active && <Check className="w-4 h-4 text-[var(--accent)]" />}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
