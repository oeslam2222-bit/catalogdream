import React from 'react';
import type { Product } from '../types/catalog.ts';
import { getDriveThumbnailUrl } from '../lib/drive.ts';
import { formatPriceEgp } from '../lib/text.ts';
import { BdiText } from './BdiText.tsx';

interface PrintCatalogProps {
  companyName: string;
  hasLogo: boolean;
  selectedGroup: string;
  selectedFamily: string;
  query: string;
  printDate: string;
  products: Product[];
}

const CARDS_PER_PAGE = 12; // 3 columns x 4 rows

function chunkArray<T>(items: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}

export const PrintCatalog: React.FC<PrintCatalogProps> = ({
  companyName,
  hasLogo,
  selectedGroup,
  selectedFamily,
  query,
  printDate,
  products,
}) => {
  // Group products strictly by المجموعة while preserving order
  const groupMap = new Map<string, Product[]>();
  for (const product of products) {
    const key = product.group || 'عام';
    if (!groupMap.has(key)) groupMap.set(key, []);
    groupMap.get(key)!.push(product);
  }
  const groups = Array.from(groupMap.entries());

  return (
    <div className="print-only" dir="rtl">
      {/* Cover Page */}
      <section className="print-cover-page">
        <div>
          {hasLogo ? (
            <img
              src="/logo.svg"
              alt={companyName}
              style={{ height: '14mm', width: 'auto', marginBottom: '8mm' }}
            />
          ) : (
            <div
              style={{
                fontSize: '18pt',
                fontWeight: 700,
                color: '#1F4D3F',
                marginBottom: '6mm',
              }}
            >
              {companyName}
            </div>
          )}
          <div
            style={{
              width: '28mm',
              height: '2px',
              backgroundColor: '#1F4D3F',
            }}
          />
        </div>

        <div style={{ margin: 'auto 0' }}>
          <h1
            style={{
              fontSize: '34pt',
              fontWeight: 700,
              color: '#1F2421',
              lineHeight: 1.25,
              marginBottom: '5mm',
            }}
          >
            كتالوج المنتجات
          </h1>
          {selectedGroup && (
            <p
              style={{
                fontSize: '19pt',
                fontWeight: 500,
                color: '#1F4D3F',
                marginBottom: '3mm',
              }}
            >
              {selectedGroup}
            </p>
          )}
          {(selectedFamily || query.trim()) && (
            <p style={{ fontSize: '12pt', color: '#6B6F6A', marginTop: '2mm' }}>
              {[selectedFamily, query.trim() ? `بحث: ${query.trim()}` : '']
                .filter(Boolean)
                .join(' — ')}
            </p>
          )}
        </div>

        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-end',
            borderTop: '1px solid #E8E3DB',
            paddingTop: '6mm',
            fontSize: '11pt',
            color: '#6B6F6A',
          }}
        >
          <div>
            <div style={{ fontWeight: 700, color: '#1F2421', marginBottom: '1mm' }}>
              {printDate}
            </div>
            <div>تاريخ الإصدار</div>
          </div>
          <div style={{ textAlign: 'left' }} className="tabular-nums">
            <div style={{ fontWeight: 700, color: '#1F2421', marginBottom: '1mm' }}>
              {products.length} صنف
            </div>
            <div>{groups.length} مجموعة</div>
          </div>
        </div>
      </section>

      {/* Product Pages: Each group starts on a new page, 3 columns x 4 rows (12 cards per page) */}
      {groups.map(([groupName, groupItems]) => {
        const pages = chunkArray(groupItems, CARDS_PER_PAGE);
        return pages.map((pageItems, pageIndex) => (
          <section
            key={`${groupName}-p${pageIndex}`}
            className="print-group-page"
          >
            <div className="print-group-heading">
              <h2
                style={{
                  fontSize: '15pt',
                  fontWeight: 700,
                  color: '#1F2421',
                  margin: 0,
                }}
              >
                {groupName}
                {pages.length > 1 && (
                  <span
                    style={{
                      fontSize: '10pt',
                      fontWeight: 400,
                      color: '#6B6F6A',
                      marginRight: '3mm',
                    }}
                  >
                    ({pageIndex + 1} / {pages.length})
                  </span>
                )}
              </h2>
              <span
                style={{ fontSize: '9.5pt', color: '#6B6F6A' }}
                className="tabular-nums"
              >
                {groupItems.length} صنف
              </span>
            </div>

            <div className="print-grid-3x4">
              {pageItems.map((product) => {
                const imgUrl = getDriveThumbnailUrl(product.imageId, 400);
                return (
                  <article key={product.code} className="print-product-card">
                    <div className="print-card-image">
                      {imgUrl ? (
                        <img
                          src={imgUrl}
                          alt={product.name}
                          loading="eager"
                          referrerPolicy="no-referrer"
                        />
                      ) : null}
                    </div>
                    <div
                      style={{
                        display: 'flex',
                        flexDirection: 'column',
                        flex: 1,
                        minHeight: 0,
                      }}
                    >
                      <div
                        style={{
                          fontSize: '8.5pt',
                          fontWeight: 500,
                          color: '#1F2421',
                          lineHeight: 1.35,
                          overflow: 'hidden',
                          display: '-webkit-box',
                          WebkitLineClamp: 2,
                          WebkitBoxOrient: 'vertical',
                        }}
                      >
                        <BdiText text={product.name} />
                      </div>
                      <div
                        style={{
                          marginTop: 'auto',
                          paddingTop: '1.5mm',
                          display: 'flex',
                          alignItems: 'baseline',
                          justifyContent: 'space-between',
                          gap: '2mm',
                        }}
                      >
                        <span
                          style={{ fontSize: '7.5pt', color: '#6B6F6A' }}
                          className="tabular-nums"
                        >
                          <bdi dir="ltr">{product.code}</bdi>
                        </span>
                        <span
                          style={{
                            fontSize: '9.5pt',
                            fontWeight: 700,
                            color: '#1F4D3F',
                          }}
                          className="tabular-nums"
                        >
                          {formatPriceEgp(product.price)}
                        </span>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          </section>
        ));
      })}
    </div>
  );
};
