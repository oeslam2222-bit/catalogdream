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

/** Curated, harmonious kitchenware tones so each PDF group feels distinct yet unified. */
const GROUP_THEMES: GroupTheme[] = [
  { primary: '#1F4D3F', deep: '#14362B', soft: '#EAF3EE', border: '#C9DDD2', accent: '#D4AE5F' },
  { primary: '#1C4E59', deep: '#12363E', soft: '#E8F2F4', border: '#C4DCE0', accent: '#D6AE60' },
  { primary: '#3C5A34', deep: '#293F23', soft: '#EEF3EA', border: '#CEDCC6', accent: '#CFA455' },
  { primary: '#2B444E', deep: '#1C2F36', soft: '#ECF1F3', border: '#C8D6DC', accent: '#D4AE5F' },
  { primary: '#255246', deep: '#183A31', soft: '#EBF4F1', border: '#C5DED6', accent: '#D7B062' },
];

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
          <div className="pdf-cover-decor-line" aria-hidden="true" />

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
            <span className="pdf-cover-eyebrow">إصدار رسمي · أسعار محدّثة</span>
            <h1 className="pdf-cover-title">كتالوج المنتجات</h1>
            <div className="pdf-cover-title-rule" aria-hidden="true" />
            <p className="pdf-cover-subtitle">{subtitle}</p>
          </div>
        </div>

        <div className="pdf-cover-gold-bar" aria-hidden="true" />

        <div className="pdf-cover-bottom">
          <div className="pdf-cover-illustration-wrap">
            <CoverIllustration className="pdf-cover-illustration" />
          </div>

          <div className="pdf-cover-stats">
            <div className="pdf-cover-stat pdf-cover-stat-emerald">
              <strong>{products.length}</strong>
              <span>صنف</span>
            </div>
            <div className="pdf-cover-stat pdf-cover-stat-teal">
              <strong>{groups.length}</strong>
              <span>مجموعة</span>
            </div>
            <div className="pdf-cover-stat pdf-cover-stat-gold">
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

      {/* ===== Index Pages ===== */}
      {indexChunks.map((chunk, chunkIndex) => {
        const columns = chunk.length <= PDF_INDEX_ROWS ? 1 : PDF_INDEX_COLUMNS;
        const rows = Math.max(1, Math.ceil(chunk.length / columns));
        return (
          <section className="pdf-page pdf-content-page tabular-nums" key={`index-${chunkIndex}`}>
            <header className="pdf-banner">
              <div className="pdf-banner-main">
                <div className="pdf-banner-text">
                  <span className="pdf-banner-kicker">
                    {chunkIndex === 0 ? 'دليل سريع للمجموعات' : 'تابع دليل المجموعات'}
                  </span>
                  <h2 className="pdf-banner-title">
                    {chunkIndex === 0 ? 'فهرس الكتالوج' : 'فهرس الكتالوج (تابع)'}
                  </h2>
                </div>
                <span className="pdf-banner-logo-wrap">
                  <img src="/logo.png" alt="" className="pdf-banner-logo" />
                </span>
              </div>
              <div className="pdf-banner-gold" aria-hidden="true" />
            </header>

            <div
              className="pdf-index-grid"
              style={{
                gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`,
                gridTemplateRows: `repeat(${rows}, 10.6mm)`,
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
                      style={{ borderColor: theme.border }}
                    >
                      <span
                        className="pdf-index-num"
                        style={{ backgroundColor: theme.soft, color: theme.primary }}
                      >
                        {String(entry.order).padStart(2, '0')}
                      </span>
                      <div className="pdf-index-text">
                        <span className="pdf-index-label">{entry.group}</span>
                        <span className="pdf-index-count">{entry.count} صنف</span>
                      </div>
                      <span
                        className="pdf-index-page"
                        style={{ backgroundColor: theme.primary, color: '#FFFFFF' }}
                      >
                        {entry.startPage}
                      </span>
                    </div>
                  );
                })}
            </div>

            <footer className="pdf-page-footer">
              <span className="pdf-footer-meta">
                {companyName} · الأسعار بالجنيه المصري
              </span>
              <span className="pdf-footer-page">
                {chunkIndex + 2} / {totalPages}
              </span>
            </footer>
          </section>
        );
      })}

      {/* ===== Product Pages ===== */}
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
              <div className="pdf-banner-main">
                <div className="pdf-banner-text">
                  <span className="pdf-banner-kicker">
                    المجموعة {page.groupIndex + 1} من {groups.length}
                    {page.pagesCount > 1
                      ? ` · جزء ${page.pageIndex + 1}/${page.pagesCount}`
                      : ''}
                  </span>
                  <h2 className="pdf-banner-title">{page.group}</h2>
                </div>
                <div className="pdf-banner-side">
                  <span
                    className="pdf-banner-count"
                    style={{ borderColor: `${theme.accent}99` }}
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
                style={{ backgroundColor: theme.accent }}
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
                      style={{ backgroundColor: theme.primary }}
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
                        size={800}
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
                          {product.family}
                        </span>
                      )}
                      <h3 className="pdf-card-name">
                        <BdiText text={product.displayName || product.name} />
                      </h3>
                      <div
                        className="pdf-card-meta"
                        style={{ backgroundColor: theme.soft }}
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
                      }}
                    >
                      <span className="pdf-card-price-label">سعر البيع</span>
                      <span className="pdf-card-price-value">
                        <bdi dir="ltr">{numericPrice}</bdi>
                        <span
                          className="pdf-price-unit"
                          style={{ color: '#F0D594' }}
                        >
                          {' '}
                          ج.م
                        </span>
                      </span>
                    </div>
                  </article>
                );
              })}
            </div>

            <footer className="pdf-page-footer">
              <span className="pdf-footer-meta">
                {companyName} · الأسعار بتاريخ {printDate}
              </span>
              <span
                className="pdf-footer-page"
                style={{ backgroundColor: theme.primary }}
              >
                {page.pageNumber} / {totalPages}
              </span>
            </footer>
          </section>
        );
      })}
    </div>
  );
};
