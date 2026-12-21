import React, { useEffect, useMemo, useState } from 'react';
import { Loader2, Search, ArrowRight } from 'lucide-react';
import type { Product } from '../types/catalog.ts';
import { ProductImage } from './ProductImage.tsx';
import { IMAGE_CROP_OVERRIDES } from '../config/imageCropOverrides.ts';

interface DevImagesPageProps {
  onBack: () => void;
}

export const DevImagesPage: React.FC<DevImagesPageProps> = ({ onBack }) => {
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filterCode, setFilterCode] = useState('');
  const [showOriginal, setShowOriginal] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    fetch('/api/dev/images', { cache: 'no-store' })
      .then(async (res) => {
        if (!res.ok) {
          throw new Error('تعذر تحميل قائمة الصور في وضع التطوير.');
        }
        return (await res.json()) as { products: Product[] };
      })
      .then((data) => {
        if (!active) return;
        setProducts(data.products || []);
        setError(null);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'تعذر تحميل الصور.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const filtered = useMemo(() => {
    const q = filterCode.trim().toLowerCase();
    if (!q) return products;
    return products.filter(
      (p) =>
        p.code.toLowerCase().includes(q) ||
        (p.model && p.model.toLowerCase().includes(q)) ||
        p.name.toLowerCase().includes(q)
    );
  }, [products, filterCode]);

  return (
    <div className="min-h-[100dvh] bg-[var(--bg)] text-[var(--text)] p-4 sm:p-6" dir="rtl">
      <div className="max-w-[1600px] mx-auto space-y-4">
        <header className="flex flex-wrap items-center justify-between gap-3 bg-[var(--surface)] border border-[var(--border)] rounded-[12px] p-4">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onBack}
              className="min-h-[40px] px-3 rounded-[10px] border border-[var(--border)] inline-flex items-center gap-1.5 text-[14px] hover:bg-[var(--bg)] cursor-pointer"
            >
              <ArrowRight className="w-4 h-4" />
              <span>رجوع</span>
            </button>
            <div>
              <h1 className="text-[18px] font-bold">مراجعة قص الصور (وضع التطوير فقط)</h1>
              <p className="text-[13px] text-[var(--muted)] tabular-nums">
                {filtered.length} من {products.length} صورة · 8 صور في الصف
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-4 h-4 text-[var(--muted)] absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={filterCode}
                onChange={(e) => setFilterCode(e.target.value)}
                placeholder="فلترة بالكود..."
                className="h-[40px] pr-9 pl-3 w-[190px] rounded-[10px] border border-[var(--border)] bg-[var(--bg)] text-[14px] focus:outline-none focus:border-[var(--accent)]"
              />
            </div>

            <button
              type="button"
              onClick={() => setShowOriginal((v) => !v)}
              className={`min-h-[40px] px-3.5 rounded-[10px] border text-[13px] font-medium cursor-pointer ${
                showOriginal
                  ? 'bg-[var(--accent)] border-[var(--accent)] text-white'
                  : 'bg-[var(--surface)] border-[var(--border)] text-[var(--text)]'
              }`}
            >
              {showOriginal ? 'عرض النسخة المقصوصة' : 'مقارنة مع الصورة الأصلية'}
            </button>
          </div>
        </header>

        {loading ? (
          <div className="flex items-center justify-center gap-2 py-20 text-[var(--muted)]">
            <Loader2 className="w-5 h-5 animate-spin text-[var(--accent)]" />
            <span>جاري تحميل كل الصور...</span>
          </div>
        ) : error ? (
          <div className="bg-[var(--surface)] border border-[var(--border)] rounded-[12px] p-8 text-center text-[#842D1B]">
            {error}
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2.5">
            {filtered.map((product) => {
              const hasOverride = Boolean(IMAGE_CROP_OVERRIDES[product.code]);
              return (
                <figure
                  key={product.code}
                  className={`bg-[var(--surface)] border rounded-[8px] overflow-hidden ${
                    hasOverride ? 'border-[var(--accent)] ring-1 ring-[var(--accent)]' : 'border-[var(--border)]'
                  }`}
                >
                  <ProductImage
                    imageId={product.imageId}
                    productCode={product.code}
                    alt={product.displayName || product.name}
                    size={800}
                    variant="card"
                    disableCrop={showOriginal}
                  />
                  <figcaption className="px-2 py-1.5 text-center border-t border-[var(--border)] bg-[var(--surface)]">
                    <div className="text-[11px] font-bold tabular-nums text-[var(--text)] truncate">
                      <bdi dir="ltr">{product.code}</bdi>
                    </div>
                  </figcaption>
                </figure>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
