import React from 'react';
import type { PdfMode, Product } from '../types/catalog.ts';
import { formatPriceEgp } from '../lib/text.ts';
import { BdiText } from './BdiText.tsx';
import { CoverIllustration } from './CoverIllustration.tsx';
import { ProductImage } from './ProductImage.tsx';

interface PrintCatalogProps {
  mode: PdfMode;
  companyName: string;
  hasLogo: boolean;
  selectedGroup: string;
  selectedFamily: string;
  query: string;
  monthYear: string;
  printDate: string;
  products: Product[];
}

function chunkArray<T>(items: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}

export const PrintCatalog: React.FC<PrintCatalogProps> = ({
  mode,
  companyName,
  hasLogo,
  selectedGroup,
  selectedFamily,
  query,
  monthYear,
  printDate,
  products,
}) => {
  const isMobile = mode === 'mobile';
  const cardsPerPage = isMobile ? 6 : 12; // Mobile: 2x3 (6/page), A4 Print: 3x4 (12/page)

  const groupMap = new Map<string, Product[]>();
  for (const product of products) {
    const key = product.group || 'عام';
    if (!groupMap.has(key)) groupMap.set(key, []);
    groupMap.get(key)!.push(product);
  }
  const groups = Array.from(groupMap.entries());

  const subtitle =
    [selectedGroup, selectedFamily, query.trim() ? `بحث: ${query.trim()}` : '']
      .filter(Boolean)
      .join(' · ') || 'كتالوج أدوات المطبخ والأجهزة المنزلية';

  return (
    <div
      className={`print-only pdf-root ${isMobile ? 'pdf-mode-mobile' : 'pdf-mode-a4'}`}
      dir="rtl"
    >
      {/* Editorial Cover Page: Top 55% Solid Accent, Lower 45% #FAF8F5 + Original Shelf Illustration */}
      <section className="pdf-cover">
        <div className="pdf-cover-top">
          <div className="pdf-cover-top-meta">
            <div className="pdf-cover-brand">
              {hasLogo ? (
                <img
                  src="/logo.svg"
                  alt={companyName}
                  className="pdf-cover-logo"
                />
              ) : (
                <span>{companyName}</span>
              )}
            </div>
            <span className="pdf-cover-date tabular-nums">{monthYear}</span>
          </div>

          <div className="pdf-cover-title-block">
            <h1 className="pdf-cover-title">كتالوج المنتجات</h1>
            <p className="pdf-cover-subtitle">{subtitle}</p>
          </div>
        </div>

        <div className="pdf-cover-bottom">
          <div className="pdf-cover-illustration-wrap">
            <CoverIllustration className="pdf-cover-illustration" />
          </div>

          <div className="pdf-cover-stats tabular-nums">
            <div className="pdf-cover-stat-item">
              <strong>{products.length}</strong>
              <span>صنف</span>
            </div>
            <div className="pdf-cover-stat-divider" />
            <div className="pdf-cover-stat-item">
              <strong>{groups.length}</strong>
              <span>مجموعة</span>
            </div>
            <div className="pdf-cover-stat-divider" />
            <div className="pdf-cover-currency">الأسعار بالجنيه المصري</div>
          </div>
        </div>
      </section>

      {/* Product Pages: Each group starts on a new page */}
      {groups.map(([groupName, groupItems]) => {
        const pages = chunkArray(groupItems, cardsPerPage);
        return pages.map((pageItems, pageIndex) => (
          <section
            key={`${groupName}-p${pageIndex}`}
            className="pdf-group-page"
          >
            {/* Group Header */}
            <header className="pdf-page-header">
              <div className="pdf-page-header-row">
                <h2 className="pdf-group-title">{groupName}</h2>
                <span className="pdf-header-company">{companyName}</span>
              </div>
              <div className="pdf-group-rule" />
            </header>

            {/* Product Grid (2x3 mobile / 3x4 A4 print) */}
            <div className={isMobile ? 'pdf-grid-mobile' : 'pdf-grid-a4'}>
              {pageItems.map((product) => {
                const numericPrice = formatPriceEgp(product.price).replace(' ج.م', '');
                return (
                  <article key={product.code} className="pdf-card">
                    <div className="pdf-card-image-wrap">
                      <ProductImage
                        imageId={product.imageId}
                        productCode={product.code}
                        alt={product.displayName || product.name}
                        size={800}
                        variant="print"
                        eager
                      />
                    </div>

                    <div className="pdf-card-body">
                      <h3 className="pdf-card-name">
                        <BdiText text={product.displayName || product.name} />
                      </h3>

                      <div className="pdf-card-footer">
                        <div className="pdf-card-codes tabular-nums">
                          <bdi dir="ltr">{product.code}</bdi>
                          {product.model && (
                            <>
                              <span className="pdf-code-sep"> · </span>
                              <bdi dir="ltr">{product.model}</bdi>
                            </>
                          )}
                        </div>
                        <div className="pdf-card-price tabular-nums">
                          <bdi dir="ltr">{numericPrice}</bdi>
                          <span className="pdf-price-unit"> ج.م</span>
                        </div>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>

            {/* Footer */}
            <footer className="pdf-page-footer tabular-nums">
              <span>الأسعار بتاريخ {printDate}</span>
              <span>
                {groupName} · {pageIndex + 1}/{pages.length}
              </span>
            </footer>
          </section>
        ));
      })}
    </div>
  );
};
