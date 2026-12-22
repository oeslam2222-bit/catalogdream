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
  order: number;
  themeIndex: number;
}

interface GroupPageEntry {
  group: string;
  groupIndex: number;
  groupItemCount: number;
  pageItems: Product[];
  pageIndex: number;
  pagesCount: number;
  pageNumber: number;
}

interface GroupTheme {
  primary: string;
  deep: string;
  soft: string;
  border: string;
  accent: string;
}

/** Curated luxury kitchenware tones so each chapter feels distinct yet cohesive with gold. */
const GROUP_THEMES: GroupTheme[] = [
  { primary: '#1F4D3F', deep: '#123127', soft: '#EAF3EE', border: '#C7DCD1', accent: '#D4AE5F' },
  { primary: '#1C4E59', deep: '#103138', soft: '#E8F2F4', border: '#C2DAE0', accent: '#D6AE60' },
  { primary: '#3B5A33', deep: '#24391F', soft: '#EEF3EA', border: '#CBDAC4', accent: '#CFA455' },
  { primary: '#2D4858', deep: '#1A2C37', soft: '#EBF0F4', border: '#C5D3DD', accent: '#D4AE5F' },
  { primary: '#5A3A2E', deep: '#39231B', soft: '#F5EEEB', border: '#DFCFC8', accent: '#D6AF64' },
  { primary: '#255547', deep: '#15362C', soft: '#EBF4F1', border: '#C2DCD4', accent: '#D8B263' },
];

export const PDF_CARDS_PER_PAGE = 6; // 2 columns x 3 rows
export const PDF_INDEX_COLUMNS = 2;
export const PDF_INDEX_ROWS_MAX = 11;
export const PDF_INDEX_PER_PAGE = PDF_INDEX_COLUMNS * PDF_INDEX_ROWS_MAX;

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

  // Page 1 = cover, then index pages, then product pages, final page = back cover.
  let pageCursor = 2 + indexPageCount;
  const indexEntries: (IndexEntry & { chunkIndex: number })[] = [];
  const groupPages: GroupPageEntry[] = [];

  groups.forEach(([groupName, items], groupIndex) => {
    const pages = chunkArray(items, PDF_CARDS_PER_PAGE);
    indexEntries.push({
      group: groupName,
      count: items.length,
      startPage: pageCursor,
      order: groupIndex + 1,
      themeIndex: groupIndex % GROUP_THEMES.length,
      chunkIndex: Math.floor(groupIndex / PDF_INDEX_PER_PAGE),
    });
    pages.forEach((pageItems, pageIndex) => {
      groupPages.push({
        group: groupName,
        groupIndex,
        groupItemCount: items.length,
        pageItems,
        pageIndex,
        pagesCount: pages.length,
        pageNumber: pageCursor + pageIndex,
      });
    });
    pageCursor += pages.length;
  });

  // Include the closing back cover page
  const totalPages = pageCursor;
  const subtitle =
    [scopeLabel, selectedGroup, selectedFamily, query.trim() ? `بحث: ${query.trim()}` : '']
      .filter(Boolean)
      .join(' · ') || 'أدوات المطبخ والتقديم بأسعار محدّثة';

  return (
    <div className="pdf-export-root" dir="rtl">
      {/* ===== 1. Cover Page ===== */}
      <section className="pdf-page pdf-cover tabular-nums">
        <div className="pdf-cover-top">
          <div className="pdf-cover-frame" aria-hidden="true">
            <span className="pdf-corner pdf-corner-tr" />
            <span className="pdf-corner pdf-corner-tl" />
            <span className="pdf-corner pdf-corner-br" />
            <span className="pdf-corner pdf-corner-bl" />
          </div>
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
            <span className="pdf-cover-eyebrow">الإصدار المعتمد · أسعار محدّثة</span>
            <h1 className="pdf-cover-title">كتالوج المنتجات</h1>
            <div className="pdf-ornament-rule" aria-hidden="true">
              <span className="pdf-ornament-bar" />
              <span className="pdf-ornament-diamond" />
              <span className="pdf-ornament-bar pdf-ornament-bar-short" />
            </div>
            <p className="pdf-cover-subtitle">{subtitle}</p>
          </div>
        </div>

        <div className="pdf-cover-gold-bar" aria-hidden="true" />

        <div className="pdf-cover-bottom">
          <div className="pdf-cover-illustration-card">
            <CoverIllustration className="pdf-cover-illustration" />
          </div>

          <div className="pdf-cover-stats">
            <div className="pdf-cover-stat pdf-cover-stat-emerald">
              <span className="pdf-cover-stat-line" aria-hidden="true" />
              <strong>{products.length}</strong>
              <span>صنف</span>
            </div>
            <div className="pdf-cover-stat pdf-cover-stat-teal">
              <span className="pdf-cover-stat-line" aria-hidden="true" />
              <strong>{groups.length}</strong>
              <span>مجموعة</span>
            </div>
            <div className="pdf-cover-stat pdf-cover-stat-gold">
              <span className="pdf-cover-stat-line" aria-hidden="true" />
              <strong>{totalPages}</strong>
              <span>صفحة</span>
            </div>
          </div>

          <div className="pdf-cover-footer-strip">
            <span>الأسعار بالجنيه المصري</span>
            <span className="pdf-cover-footer-dot" aria-hidden="true" />
            <span>{printDate}</span>
          </div>
        </div>
      </section>

      {/* ===== 2. Balanced Magazine Index Pages ===== */}
      {indexChunks.map((chunk, chunkIndex) => {
        const columns = chunk.length <= 10 ? 1 : PDF_INDEX_COLUMNS;
        const rows = Math.max(1, Math.ceil(chunk.length / columns));
        const rowHeightMm =
          columns === 1
            ? Math.min(14.5, Math.max(11.4, Math.floor((148 / rows) * 10) / 10))
            : Math.min(15.2, Math.max(11.6, Math.floor((148 / rows) * 10) / 10));

        return (
          <section className="pdf-page pdf-content-page tabular-nums" key={`index-${chunkIndex}`}>
            <header className="pdf-banner">
              <div className="pdf-banner-arc" aria-hidden="true" />
              <div className="pdf-banner-main">
                <div className="pdf-banner-text">
                  <span className="pdf-banner-kicker">
                    {chunkIndex === 0 ? 'محتويات الإصدار' : 'تابع محتويات الإصدار'}
                  </span>
                  <h2 className="pdf-banner-title">
                    {chunkIndex === 0 ? 'فهرس المجموعات' : 'فهرس المجموعات (تابع)'}
                  </h2>
                </div>
                <div className="pdf-banner-side">
                  <span className="pdf-banner-count">{groups.length} مجموعة</span>
                  <span className="pdf-banner-logo-wrap">
                    <img src="/logo.png" alt="" className="pdf-banner-logo" />
                  </span>
                </div>
              </div>
              <div className="pdf-banner-gold" aria-hidden="true" />
            </header>

            <div className="pdf-index-intro">
              <span>توزيع الأصناف على صفحات الكتالوج</span>
              <span className="pdf-index-intro-total">{products.length} صنف</span>
            </div>

            <div
              className="pdf-index-grid"
              style={{
                gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`,
                gridTemplateRows: `repeat(${rows}, ${rowHeightMm}mm)`,
              }}
            >
              {indexEntries
                .filter((entry) => entry.chunkIndex === chunkIndex)
                .map((entry) => {
                  const theme = GROUP_THEMES[entry.themeIndex];
                  return (
                    <div
                      className="pdf-index-row"
                      key={entry.group}
                      style={{
                        borderColor: theme.border,
                        borderRightColor: theme.primary,
                      }}
                    >
                      <span
                        className="pdf-index-num"
                        style={{ backgroundColor: theme.soft, color: theme.primary }}
                      >
                        {String(entry.order).padStart(2, '0')}
                      </span>
                      <div className="pdf-index-text">
                        <span className="pdf-index-label">{entry.group}</span>
                        <span className="pdf-index-count">
                          <span
                            className="pdf-index-dot"
                            style={{ backgroundColor: theme.accent }}
                            aria-hidden="true"
                          />
                          {entry.count} صنف
                        </span>
                      </div>
                      <span
                        className="pdf-index-page"
                        style={{
                          background: `linear-gradient(135deg, ${theme.deep} 0%, ${theme.primary} 100%)`,
                          color: '#FFFFFF',
                        }}
                      >
                        {entry.startPage}
                      </span>
                    </div>
                  );
                })}
            </div>

            <footer className="pdf-page-footer">
              <span className="pdf-footer-meta">
                <span className="pdf-footer-dot" aria-hidden="true" />
                <span>{companyName} · الأسعار بالجنيه المصري</span>
              </span>
              <span className="pdf-footer-page">
                {chunkIndex + 2} / {totalPages}
              </span>
            </footer>
          </section>
        );
      })}

      {/* ===== 3. Product Pages (2 columns x 3 rows) ===== */}
      {groupPages.map((page) => {
        const theme = GROUP_THEMES[page.groupIndex % GROUP_THEMES.length];
        return (
          <section
            className="pdf-page pdf-content-page tabular-nums"
            key={`${page.group}-p${page.pageNumber}`}
          >
            <header
              className="pdf-banner"
              style={{
                background: `linear-gradient(125deg, ${theme.deep} 0%, ${theme.primary} 100%)`,
              }}
            >
              <div className="pdf-banner-arc" aria-hidden="true" />
              <div className="pdf-banner-main">
                <div className="pdf-banner-text">
                  <span className="pdf-banner-kicker">
                    القسم {String(page.groupIndex + 1).padStart(2, '0')} من{' '}
                    {String(groups.length).padStart(2, '0')}
                    {page.pagesCount > 1
                      ? ` · صفحة ${page.pageIndex + 1} / ${page.pagesCount}`
                      : ''}
                  </span>
                  <h2 className="pdf-banner-title">{page.group}</h2>
                </div>
                <div className="pdf-banner-side">
                  <span
                    className="pdf-banner-count"
                    style={{ borderColor: `${theme.accent}B0` }}
                  >
                    {page.groupItemCount} صنف
                  </span>
                  <span className="pdf-banner-logo-wrap">
                    <img src="/logo.png" alt="" className="pdf-banner-logo" />
                  </span>
                </div>
              </div>
              <div
                className="pdf-banner-gold"
                style={{
                  background: `linear-gradient(90deg, #B98E3F 0%, ${theme.accent} 50%, #B98E3F 100%)`,
                }}
                aria-hidden="true"
              />
            </header>

            <div className="pdf-grid">
              {page.pageItems.map((product) => {
                const numericPrice = formatPriceEgp(product.price).replace(' ج.م', '');
                return (
                  <article
                    key={product.code}
                    className="pdf-card"
                    style={{ borderColor: theme.border }}
                  >
                    <div
                      className="pdf-card-accent"
                      style={{
                        background: `linear-gradient(90deg, ${theme.accent} 0%, ${theme.primary} 55%, ${theme.deep} 100%)`,
                      }}
                      aria-hidden="true"
                    />

                    <div
                      className="pdf-card-image-wrap"
                      style={{ borderBottomColor: theme.soft }}
                    >
                      <ProductImage
                        imageId={product.imageId}
                        productCode={product.code}
                        alt={product.displayName || product.name}
                        size={400}
                        variant="print"
                        fixedFrame
                        eager
                      />
                    </div>

                    <div className="pdf-card-body">
                      {product.family && (
                        <span
                          className="pdf-card-family"
                          style={{ color: theme.primary }}
                        >
                          <span
                            className="pdf-card-family-dot"
                            style={{ backgroundColor: theme.accent }}
                            aria-hidden="true"
                          />
                          <span className="pdf-card-family-text">{product.family}</span>
                        </span>
                      )}
                      <h3 className="pdf-card-name">
                        <BdiText text={product.displayName || product.name} />
                      </h3>
                      <div
                        className="pdf-card-meta"
                        style={{
                          backgroundColor: theme.soft,
                          borderColor: theme.border,
                        }}
                      >
                        <span className="pdf-card-meta-item">
                          <span className="pdf-card-meta-label">كود</span>
                          <bdi dir="ltr">{product.code}</bdi>
                        </span>
                        {product.model && (
                          <span className="pdf-card-meta-item">
                            <span className="pdf-card-meta-sep" aria-hidden="true">·</span>
                            <bdi dir="ltr">{product.model}</bdi>
                          </span>
                        )}
                      </div>
                    </div>

                    <div
                      className="pdf-card-price-bar"
                      style={{
                        background: `linear-gradient(90deg, ${theme.deep} 0%, ${theme.primary} 100%)`,
                        borderTopColor: `${theme.accent}AA`,
                      }}
                    >
                      <span className="pdf-card-price-label">السعر</span>
                      <span className="pdf-card-price-value">
                        <bdi dir="ltr">{numericPrice}</bdi>
                        <span className="pdf-price-unit"> ج.م</span>
                      </span>
                    </div>
                  </article>
                );
              })}
            </div>

            <footer className="pdf-page-footer">
              <span className="pdf-footer-meta">
                <span
                  className="pdf-footer-dot"
                  style={{ backgroundColor: theme.accent }}
                  aria-hidden="true"
                />
                <span>
                  {companyName} · {printDate}
                </span>
              </span>
              <span
                className="pdf-footer-page"
                style={{
                  background: `linear-gradient(135deg, ${theme.deep} 0%, ${theme.primary} 100%)`,
                }}
              >
                {page.pageNumber} / {totalPages}
              </span>
            </footer>
          </section>
        );
      })}

      {/* ===== 4. Closing Back Cover ===== */}
      <section className="pdf-page pdf-back-cover tabular-nums">
        <div className="pdf-back-frame" aria-hidden="true">
          <span className="pdf-corner pdf-corner-tr" />
          <span className="pdf-corner pdf-corner-tl" />
          <span className="pdf-corner pdf-corner-br" />
          <span className="pdf-corner pdf-corner-bl" />
        </div>
        <div className="pdf-back-decor-a" aria-hidden="true" />
        <div className="pdf-back-decor-b" aria-hidden="true" />

        <div className="pdf-back-content">
          <div className="pdf-back-logo-ring">
            <div className="pdf-back-logo-tile">
              <img src="/logo.png" alt="" className="pdf-back-logo" />
            </div>
          </div>

          <div className="pdf-back-text">
            <span className="pdf-back-kicker">دليل المبيعات والمنتجات</span>
            <h2 className="pdf-back-title">{companyName}</h2>
            <div className="pdf-ornament-rule pdf-ornament-center" aria-hidden="true">
              <span className="pdf-ornament-bar" />
              <span className="pdf-ornament-diamond" />
              <span className="pdf-ornament-bar" />
            </div>
            <p className="pdf-back-note">
              جميع الأسعار المعروضة بالجنيه المصري وقابلة للتحديث وفق آخر قائمة أسعار معتمدة.
            </p>
          </div>

          <div className="pdf-back-summary">
            <div className="pdf-back-summary-item">
              <strong>{products.length}</strong>
              <span>صنف مصوّر</span>
            </div>
            <span className="pdf-back-summary-sep" aria-hidden="true" />
            <div className="pdf-back-summary-item">
              <strong>{groups.length}</strong>
              <span>مجموعة</span>
            </div>
            <span className="pdf-back-summary-sep" aria-hidden="true" />
            <div className="pdf-back-summary-item">
              <strong>{totalPages}</strong>
              <span>صفحة</span>
            </div>
          </div>
        </div>

        <div className="pdf-back-footer">
          <span>إصدار {monthYear}</span>
          <span className="pdf-cover-footer-dot" aria-hidden="true" />
          <span>{printDate}</span>
        </div>
      </section>
    </div>
  );
};
