import React from 'react';
import type { Product } from '../types/catalog.ts';
import { formatPriceEgp } from '../lib/text.ts';
import { BdiText } from './BdiText.tsx';
import { CoverIllustration } from './CoverIllustration.tsx';
import { ProductImage } from './ProductImage.tsx';

interface PrintCatalogProps {
  companyName: string;
  scopeLabel?: string;
  selectedGroup: string;
  selectedFamily: string;
  query: string;
  monthYear: string;
  printDate: string;
  products: Product[];
}

interface IndexEntry {
  group: string;
  count: number;
  startPage: number;
}

interface GroupPageEntry {
  group: string;
  groupIndex: number;
  pageItems: Product[];
  pagesCount: number;
  pageNumber: number;
}

export const PDF_CARDS_PER_PAGE = 6; // 2 columns x 3 rows
export const PDF_INDEX_COLUMNS = 2;
export const PDF_INDEX_ROWS = 13;
export const PDF_INDEX_PER_PAGE = PDF_INDEX_COLUMNS * PDF_INDEX_ROWS;

function chunkArray<T>(items: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}

export const PrintCatalog: React.FC<PrintCatalogProps> = ({
  companyName,
  scopeLabel,
  selectedGroup,
  selectedFamily,
  query,
  monthYear,
  printDate,
  products,
}) => {
  const groupMap = new Map<string, Product[]>();
  for (const product of products) {
    const key = product.group || 'عام';
    if (!groupMap.has(key)) groupMap.set(key, []);
    groupMap.get(key)!.push(product);
  }
  const groups = Array.from(groupMap.entries());

  const indexPageCount = Math.max(1, Math.ceil(groups.length / PDF_INDEX_PER_PAGE));
  const indexChunks = chunkArray(
    groups.map(([group, items]) => ({ group, count: items.length })),
    PDF_INDEX_PER_PAGE
  );

  // Page 1 is the cover, then index pages, then every group's product pages.
  let pageCursor = 1 + indexPageCount;
  const indexEntries: (IndexEntry & { chunkIndex: number })[] = [];
  const groupPages: GroupPageEntry[] = [];

  groups.forEach(([groupName, items], groupIndex) => {
    const pages = chunkArray(items, PDF_CARDS_PER_PAGE);
    indexEntries.push({
      group: groupName,
      count: items.length,
      startPage: pageCursor,
      chunkIndex: Math.floor(groupIndex / PDF_INDEX_PER_PAGE),
    });
    pages.forEach((pageItems, pageIndex) => {
      groupPages.push({
        group: groupName,
        groupIndex,
        pageItems,
        pagesCount: pages.length,
        pageNumber: pageCursor + pageIndex,
      });
    });
    pageCursor += pages.length;
  });

  const totalPages = pageCursor;
  const subtitle =
    [scopeLabel, selectedGroup, selectedFamily, query.trim() ? `بحث: ${query.trim()}` : '']
      .filter(Boolean)
      .join(' · ') || 'أدوات المطبخ والتقديم بأسعار محدّثة';

  return (
    <div className="pdf-export-root" dir="rtl">
      {/* ===== Cover Page ===== */}
      <section className="pdf-page pdf-cover tabular-nums">
        <div className="pdf-cover-top">
          <div className="pdf-cover-decor pdf-cover-decor-a" aria-hidden="true" />
          <div className="pdf-cover-decor pdf-cover-decor-b" aria-hidden="true" />
          <div className="pdf-cover-decor pdf-cover-decor-c" aria-hidden="true" />

          <div className="pdf-cover-top-row">
            <div className="pdf-cover-brand">
              <span className="pdf-cover-logo-tile">
                <img src="/logo.png" alt="" className="pdf-cover-logo" />
              </span>
              <span className="pdf-cover-brand-text">
                <span className="pdf-cover-brand-name">{companyName}</span>
                <span className="pdf-cover-brand-tag">أدوات المطبخ والتقديم</span>
              </span>
            </div>
            <span className="pdf-cover-date">{monthYear}</span>
          </div>

          <div className="pdf-cover-title-block">
            <span className="pdf-cover-eyebrow">إصدار محدّث بأسعار اليوم</span>
            <h1 className="pdf-cover-title">كتالوج المنتجات</h1>
            <p className="pdf-cover-subtitle">{subtitle}</p>
          </div>
        </div>

        <div className="pdf-cover-bottom">
          <div className="pdf-cover-illustration-wrap">
            <CoverIllustration className="pdf-cover-illustration" />
          </div>

          <div className="pdf-cover-stats">
            <div className="pdf-cover-stat">
              <strong>{products.length}</strong>
              <span>صنف</span>
            </div>
            <div className="pdf-cover-stat-divider" />
            <div className="pdf-cover-stat">
              <strong>{groups.length}</strong>
              <span>مجموعة</span>
            </div>
            <div className="pdf-cover-stat-divider" />
            <div className="pdf-cover-stat">
              <strong>{totalPages}</strong>
              <span>صفحة</span>
            </div>
          </div>
          <div className="pdf-cover-currency">الأسعار بالجنيه المصري · {printDate}</div>
        </div>
      </section>

      {/* ===== Index Pages ===== */}
      {indexChunks.map((chunk, chunkIndex) => {
        const columns = chunk.length <= PDF_INDEX_ROWS ? 1 : PDF_INDEX_COLUMNS;
        const rows = Math.max(1, Math.ceil(chunk.length / columns));
        return (
          <section className="pdf-page tabular-nums" key={`index-${chunkIndex}`}>
            <header className="pdf-page-header">
              <div className="pdf-page-header-row">
                <div>
                  <span className="pdf-page-kicker">
                    {chunkIndex === 0 ? 'دليل سريع داخل الكتالوج' : 'تابع دليل الكتالوج'}
                  </span>
                  <h2 className="pdf-page-title">
                    {chunkIndex === 0 ? 'الفهرس' : 'الفهرس (تابع)'}
                  </h2>
                </div>
                <span className="pdf-header-company">{companyName}</span>
              </div>
              <div className="pdf-group-rule" />
            </header>

            <div
              className="pdf-index-grid"
              style={{
                gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`,
                gridTemplateRows: `repeat(${rows}, 11.4mm)`,
              }}
            >
              {indexEntries
                .filter((entry) => entry.chunkIndex === chunkIndex)
                .map((entry) => (
                  <div className="pdf-index-row" key={entry.group}>
                    <span className="pdf-index-dot" aria-hidden="true" />
                    <div className="pdf-index-text">
                      <span className="pdf-index-label">{entry.group}</span>
                      <span className="pdf-index-count">{entry.count} صنف</span>
                    </div>
                    <span className="pdf-index-page">{entry.startPage}</span>
                  </div>
                ))}
            </div>

            <footer className="pdf-page-footer">
              <span>الأسعار بالجنيه المصري · {printDate}</span>
              <span>
                صفحة {chunkIndex + 2} من {totalPages}
              </span>
            </footer>
          </section>
        );
      })}

      {/* ===== Product Pages ===== */}
      {groupPages.map((page) => (
        <section
          className="pdf-page pdf-group-page tabular-nums"
          key={`${page.group}-p${page.pageNumber}`}
        >
          <header className="pdf-page-header">
            <div className="pdf-page-header-row">
              <div>
                <span className="pdf-page-kicker">
                  المجموعة {page.groupIndex + 1} من {groups.length}
                </span>
                <h2 className="pdf-group-title">{page.group}</h2>
              </div>
              <span className="pdf-header-company">{companyName}</span>
            </div>
            <div className="pdf-group-rule" />
          </header>

          <div className="pdf-grid">
            {page.pageItems.map((product) => {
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
                      fixedFrame
                      eager
                    />
                  </div>

                  <div className="pdf-card-body">
                    {product.family && (
                      <span className="pdf-card-family">{product.family}</span>
                    )}
                    <h3 className="pdf-card-name">
                      <BdiText text={product.displayName || product.name} />
                    </h3>
                    <div className="pdf-card-meta">
                      <span className="pdf-card-meta-item">
                        <span className="pdf-card-meta-label">كود</span>
                        <bdi dir="ltr">{product.code}</bdi>
                      </span>
                      {product.model && (
                        <span className="pdf-card-meta-item">
                          <span className="pdf-card-meta-label">موديل</span>
                          <bdi dir="ltr">{product.model}</bdi>
                        </span>
                      )}
                    </div>
                    <div className="pdf-card-price">
                      <bdi dir="ltr">{numericPrice}</bdi>
                      <span className="pdf-price-unit"> ج.م</span>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>

          <footer className="pdf-page-footer">
            <span>الأسعار بتاريخ {printDate}</span>
            <span>
              صفحة {page.pageNumber} من {totalPages}
            </span>
          </footer>
        </section>
      ))}
    </div>
  );
};
