import React, { useEffect, useState } from 'react';
import { X, Copy, Check, Share2 } from 'lucide-react';
import type { Product } from '../types/catalog.ts';
import { formatPriceEgp } from '../lib/text.ts';
import { ProductImage } from './ProductImage.tsx';
import { BdiText } from './BdiText.tsx';

interface ZoomModalProps {
  product: Product | null;
  onClose: () => void;
}

export const ZoomModal: React.FC<ZoomModalProps> = ({ product, onClose }) => {
  const [copiedCode, setCopiedCode] = useState(false);

  useEffect(() => {
    if (!product) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [product, onClose]);

  useEffect(() => {
    setCopiedCode(false);
  }, [product?.code]);

  if (!product) return null;

  const shareText = `${product.name}\nالكود: ${product.code}\nالسعر: ${formatPriceEgp(product.price)}`;
  const whatsappUrl = `https://wa.me/?text=${encodeURIComponent(shareText)}`;
  const canWebShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(product.code);
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      // Fallback for restricted clipboard contexts
      const textarea = document.createElement('textarea');
      textarea.value = product.code;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      try {
        document.execCommand('copy');
        setCopiedCode(true);
        window.setTimeout(() => setCopiedCode(false), 1800);
      } finally {
        document.body.removeChild(textarea);
      }
    }
  };

  const handleNativeShare = async () => {
    try {
      await navigator.share({
        title: product.name,
        text: shareText,
      });
    } catch {
      // User dismissed share sheet
    }
  };

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#1F2421]/60 p-0 sm:p-5"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={product.name}
    >
      <div
        className="w-full max-w-[880px] max-h-[92vh] overflow-y-auto bg-[var(--surface)] border border-[var(--border)] rounded-t-[16px] sm:rounded-[12px] grid grid-cols-1 md:grid-cols-12"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top mobile bar */}
        <div className="md:hidden flex items-center justify-between px-4 pt-3 pb-2 border-b border-[var(--border)]">
          <span className="text-xs font-medium text-[var(--muted)]">تفاصيل الصنف</span>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="w-11 h-11 rounded-[10px] flex items-center justify-center text-[var(--text)] hover:bg-[var(--bg)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* High-res square product photo (w1000) */}
        <div className="md:col-span-7 bg-[var(--surface)] border-b md:border-b-0 md:border-l border-[var(--border)] aspect-square p-6 sm:p-8 flex items-center justify-center">
          <ProductImage
            imageId={product.imageId}
            productCode={product.code}
            alt={product.name}
            size={1000}
            eager
          />
        </div>

        {/* Details column */}
        <div className="md:col-span-5 p-5 sm:p-7 flex flex-col justify-between gap-6">
          <div>
            <div className="hidden md:flex items-center justify-between gap-3 mb-5">
              <span className="text-xs font-medium text-[var(--muted)]">تفاصيل الصنف</span>
              <button
                type="button"
                onClick={onClose}
                aria-label="إغلاق"
                className="w-11 h-11 -ml-2 rounded-[10px] flex items-center justify-center text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--bg)] transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <h2 className="text-[19px] sm:text-[21px] font-bold text-[var(--text)] leading-[1.45] mb-5">
              <BdiText text={product.name} />
            </h2>

            <dl className="divide-y divide-[var(--border)] border-y border-[var(--border)] text-[15px]">
              <div className="py-3 flex items-center justify-between gap-3">
                <dt className="text-[var(--muted)]">الكود</dt>
                <dd className="font-medium text-[var(--text)] tabular-nums">
                  <bdi dir="ltr">{product.code}</bdi>
                </dd>
              </div>
              <div className="py-3 flex items-center justify-between gap-3">
                <dt className="text-[var(--muted)]">المجموعة</dt>
                <dd className="font-medium text-[var(--text)] text-left">{product.group}</dd>
              </div>
              <div className="py-3 flex items-center justify-between gap-3">
                <dt className="text-[var(--muted)]">العائلة</dt>
                <dd className="font-medium text-[var(--text)] text-left">{product.family}</dd>
              </div>
              <div className="py-3.5 flex items-baseline justify-between gap-3">
                <dt className="text-[var(--muted)]">السعر</dt>
                <dd className="text-[22px] font-bold text-[var(--accent)] tabular-nums">
                  <bdi dir="ltr">{formatPriceEgp(product.price).replace(' ج.م', '')}</bdi>{' '}
                  <span className="text-[15px] font-bold">ج.م</span>
                </dd>
              </div>
            </dl>
          </div>

          <div className="flex flex-col sm:flex-row md:flex-col gap-2.5">
            <button
              type="button"
              onClick={handleCopyCode}
              className="flex-1 min-h-[44px] px-4 rounded-[10px] border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] text-[15px] font-medium hover:bg-[var(--bg)] inline-flex items-center justify-center gap-2 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] cursor-pointer"
            >
              {copiedCode ? (
                <>
                  <Check className="w-4 h-4 text-[var(--accent)]" />
                  <span className="text-[var(--accent)]">تم نسخ الكود</span>
                </>
              ) : (
                <>
                  <Copy className="w-4 h-4" />
                  <span>نسخ الكود</span>
                </>
              )}
            </button>

            {canWebShare ? (
              <button
                type="button"
                onClick={handleNativeShare}
                className="flex-1 min-h-[44px] px-4 rounded-[10px] bg-[var(--accent)] text-white text-[15px] font-medium hover:opacity-95 inline-flex items-center justify-center gap-2 transition-opacity focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:ring-offset-2 cursor-pointer"
              >
                <Share2 className="w-4 h-4" />
                <span>مشاركة</span>
              </button>
            ) : (
              <a
                href={whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex-1 min-h-[44px] px-4 rounded-[10px] bg-[var(--accent)] text-white text-[15px] font-medium hover:opacity-95 inline-flex items-center justify-center gap-2 transition-opacity focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:ring-offset-2"
              >
                <Share2 className="w-4 h-4" />
                <span>مشاركة عبر واتساب</span>
              </a>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
