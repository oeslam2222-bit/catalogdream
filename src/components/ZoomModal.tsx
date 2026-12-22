import React, { useEffect, useState } from 'react';
import { ArrowRight, Copy, Check, Share2 } from 'lucide-react';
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

  const shownName = product.displayName || product.name;
  const priceText = formatPriceEgp(product.price);
  const priceNumeric = priceText.replace(' ج.م', '');
  const shareText = [
    shownName,
    `الكود: ${product.code}`,
    product.model ? `الموديل: ${product.model}` : '',
    `السعر: ${priceText}`,
  ]
    .filter(Boolean)
    .join('\n');

  const whatsappUrl = `https://wa.me/?text=${encodeURIComponent(shareText)}`;
  const canWebShare =
    typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(product.code);
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 1800);
    } catch {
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
        title: shownName,
        text: shareText,
      });
    } catch {
      // User dismissed native share sheet
    }
  };

  return (
    <div
      className="no-print fixed inset-0 z-50 bg-[var(--bg)] sm:bg-[#1F2421]/60 flex sm:items-center sm:justify-center sm:p-5"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={shownName}
    >
      <div
        className="w-full h-[100dvh] sm:h-auto sm:max-h-[92dvh] sm:max-w-[880px] bg-[var(--surface)] sm:border sm:border-[var(--border)] sm:rounded-[12px] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top bar: "رجوع للكتالوج" */}
        <div
          className="flex items-center justify-between px-4 sm:px-6 py-2.5 border-b border-[var(--border)] bg-[var(--surface)] shrink-0"
          style={{ paddingTop: 'max(10px, env(safe-area-inset-top))' }}
        >
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] -mr-2 px-2 rounded-[10px] inline-flex items-center gap-2 text-[15px] font-medium text-[var(--text)] hover:bg-[var(--bg)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] cursor-pointer"
          >
            <ArrowRight className="w-5 h-5" />
            <span>رجوع للكتالوج</span>
          </button>
        </div>

        {/* Scrollable body */}
        <div className="flex-1 overflow-y-auto grid grid-cols-1 md:grid-cols-12">
          {/* Large w1600 cropped image filling cleanly */}
          <div className="md:col-span-6 bg-[#FFFFFF] md:border-l border-[var(--border)] flex items-center justify-center overflow-hidden">
            <ProductImage
              imageId={product.imageId}
              productCode={product.code}
              alt={shownName}
              size={1600}
              variant="detail"
              eager
            />
          </div>

          {/* Product Details */}
          <div className="md:col-span-6 p-5 sm:p-7 flex flex-col gap-5">
            <div>
              <p className="text-[12.5px] font-semibold text-[#2C6A56] mb-1">
                {product.family}
              </p>
              <h2 className="text-[21px] font-bold text-[var(--text)] leading-[1.4] mb-3.5">
                <BdiText text={shownName} />
              </h2>
              <div className="rounded-[14px] bg-[#EDF5F0] border border-[#CFE0D7] px-4 py-3 flex items-center justify-between gap-3">
                <span className="text-[13px] font-medium text-[#345447]">سعر البيع</span>
                <p className="text-[28px] font-bold text-[#14362B] tabular-nums leading-none">
                  <bdi dir="ltr">{priceNumeric}</bdi>{' '}
                  <span className="text-[15px] font-bold text-[#9E772C]">ج.م</span>
                </p>
              </div>
            </div>

            <dl className="divide-y divide-[var(--border)] border-y border-[var(--border)] text-[15px]">
              <div className="py-3 flex items-center justify-between gap-3">
                <dt className="text-[var(--muted)]">الكود</dt>
                <dd className="font-medium text-[var(--text)] tabular-nums">
                  <bdi dir="ltr">{product.code}</bdi>
                </dd>
              </div>
              {product.model && (
                <div className="py-3 flex items-center justify-between gap-3">
                  <dt className="text-[var(--muted)]">الموديل</dt>
                  <dd className="font-medium text-[var(--text)] tabular-nums">
                    <bdi dir="ltr">{product.model}</bdi>
                  </dd>
                </div>
              )}
              <div className="py-3 flex items-center justify-between gap-3">
                <dt className="text-[var(--muted)]">العائلة</dt>
                <dd className="font-medium text-[var(--text)] text-left">
                  {product.family}
                </dd>
              </div>
              <div className="py-3 flex items-center justify-between gap-3">
                <dt className="text-[var(--muted)]">المجموعة</dt>
                <dd className="font-medium text-[var(--text)] text-left">
                  {product.group}
                </dd>
              </div>
            </dl>
          </div>
        </div>

        {/* Fixed bottom action bar (safe-area aware on mobile) */}
        <div
          className="border-t border-[var(--border)] bg-[var(--surface)] px-4 sm:px-6 pt-3 pb-3 grid grid-cols-2 gap-3 shrink-0"
          style={{ paddingBottom: 'max(12px, env(safe-area-inset-bottom))' }}
        >
          <button
            type="button"
            onClick={handleCopyCode}
            className="min-h-[48px] px-4 rounded-[12px] border border-[#CFE0D7] bg-[#EDF5F0] text-[#1F4D3F] text-[15px] font-semibold hover:bg-[#E1EFE7] inline-flex items-center justify-center gap-2 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] cursor-pointer"
          >
            {copiedCode ? (
              <>
                <Check className="w-4 h-4 text-[#14362B]" />
                <span className="text-[#14362B]">تم النسخ</span>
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
              className="min-h-[48px] px-4 rounded-[12px] bg-gradient-to-l from-[#14362B] to-[#2B6955] text-white text-[15px] font-bold shadow-[0_8px_18px_-8px_rgba(20,54,43,0.75)] hover:opacity-95 inline-flex items-center justify-center gap-2 transition-opacity focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] cursor-pointer"
            >
              <Share2 className="w-4 h-4" />
              <span>مشاركة الصنف</span>
            </button>
          ) : (
            <a
              href={whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[48px] px-4 rounded-[12px] bg-gradient-to-l from-[#14362B] to-[#2B6955] text-white text-[15px] font-bold shadow-[0_8px_18px_-8px_rgba(20,54,43,0.75)] hover:opacity-95 inline-flex items-center justify-center gap-2 transition-opacity focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
            >
              <Share2 className="w-4 h-4" />
              <span>مشاركة الصنف</span>
            </a>
          )}
        </div>
      </div>
    </div>
  );
};
