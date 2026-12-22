import React from 'react';
import { ChevronRight, ChevronLeft } from 'lucide-react';

interface PaginationProps {
  currentPage: number;
  totalPages: number;
  totalItems: number;
  pageSize: number;
  onPageChange: (page: number) => void;
}

function buildPageList(current: number, total: number): (number | 'ellipsis')[] {
  if (total <= 7) {
    return Array.from({ length: total }, (_, i) => i + 1);
  }
  const pages: (number | 'ellipsis')[] = [1];
  const start = Math.max(2, current - 1);
  const end = Math.min(total - 1, current + 1);

  if (start > 2) pages.push('ellipsis');
  for (let p = start; p <= end; p++) {
    pages.push(p);
  }
  if (end < total - 1) pages.push('ellipsis');
  pages.push(total);
  return pages;
}

export const Pagination: React.FC<PaginationProps> = ({
  currentPage,
  totalPages,
  totalItems,
  pageSize,
  onPageChange,
}) => {
  if (totalPages <= 1) return null;

  const from = (currentPage - 1) * pageSize + 1;
  const to = Math.min(currentPage * pageSize, totalItems);
  const pageList = buildPageList(currentPage, totalPages);

  return (
    <nav
      aria-label="صفحات الكتالوج"
      className="mt-8 pt-6 border-t border-[var(--border)] flex flex-col sm:flex-row items-center justify-between gap-3.5"
    >
      <p className="text-[13px] text-[var(--muted)] tabular-nums">
        عرض <strong className="font-bold text-[var(--text)]">{from}–{to}</strong> من{' '}
        <strong className="font-bold text-[var(--text)]">{totalItems}</strong> صنف
      </p>

      <div className="flex items-center gap-1.5 flex-wrap justify-center">
        <button
          type="button"
          onClick={() => onPageChange(currentPage - 1)}
          disabled={currentPage <= 1}
          aria-label="الصفحة السابقة"
          className="min-h-[44px] px-3.5 rounded-[12px] border border-[#CFE0D7] bg-[#EDF5F0] text-[#1F4D3F] text-[14px] font-semibold inline-flex items-center gap-1 hover:bg-[#1F4D3F] hover:text-white hover:border-[#1F4D3F] disabled:opacity-40 disabled:bg-[var(--surface)] disabled:text-[var(--muted)] disabled:border-[var(--border)] disabled:cursor-not-allowed transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] cursor-pointer"
        >
          <ChevronRight className="w-4 h-4" />
          <span className="hidden sm:inline">السابق</span>
        </button>

        {pageList.map((entry, idx) => {
          if (entry === 'ellipsis') {
            return (
              <span
                key={`e-${idx}`}
                className="w-7 text-center text-[var(--muted)] select-none"
                aria-hidden="true"
              >
                …
              </span>
            );
          }
          const active = entry === currentPage;
          return (
            <button
              key={entry}
              type="button"
              onClick={() => onPageChange(entry)}
              aria-current={active ? 'page' : undefined}
              aria-label={`صفحة ${entry}`}
              className={`min-w-[44px] min-h-[44px] px-2 rounded-[12px] border text-[14px] tabular-nums transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] cursor-pointer ${
                active
                  ? 'bg-gradient-to-b from-[#1F4D3F] to-[#14362B] border-[#14362B] text-white font-bold shadow-[0_8px_18px_-8px_rgba(20,54,43,0.8)]'
                  : 'bg-[var(--surface)] border-[var(--border)] text-[var(--text)] hover:bg-[#EDF5F0] hover:border-[#C9DDD2] hover:text-[#1F4D3F]'
              }`}
            >
              {entry}
            </button>
          );
        })}

        <button
          type="button"
          onClick={() => onPageChange(currentPage + 1)}
          disabled={currentPage >= totalPages}
          aria-label="الصفحة التالية"
          className="min-h-[44px] px-3.5 rounded-[12px] border border-[#CFE0D7] bg-[#EDF5F0] text-[#1F4D3F] text-[14px] font-semibold inline-flex items-center gap-1 hover:bg-[#1F4D3F] hover:text-white hover:border-[#1F4D3F] disabled:opacity-40 disabled:bg-[var(--surface)] disabled:text-[var(--muted)] disabled:border-[var(--border)] disabled:cursor-not-allowed transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] cursor-pointer"
        >
          <span className="hidden sm:inline">التالي</span>
          <ChevronLeft className="w-4 h-4" />
        </button>
      </div>
    </nav>
  );
};
