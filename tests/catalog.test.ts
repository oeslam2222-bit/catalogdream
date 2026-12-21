import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  filterProductsWithValidImage,
  parseCatalogCsv,
  splitCatalogByImage,
} from '../src/lib/csv.ts';
import { extractDriveFileId, getDriveThumbnailUrl } from '../src/lib/drive.ts';
import {
  buildSearchIndex,
  findExactCodeOrModelMatch,
  groupProductsByGroupThenFamily,
  parseSearchQuery,
  searchProducts,
  sortProducts,
} from '../src/lib/search.ts';
import { normalizeArabic, parsePriceValue } from '../src/lib/text.ts';
import type { Product } from '../src/types/catalog.ts';

test('normalizeArabic normalizes hamzas, ta marbuta, alif maksura, diacritics, digits, and spacing', () => {
  assert.equal(normalizeArabic('  أحْمَدُ  إبراهيم   آلة  '), 'احمد ابراهيم اله');
  assert.equal(normalizeArabic('مروحةٌ حائطيّةٌ مِقَاسْ ١٨'), 'مروحه حائطيه مقاس 18');
  assert.equal(normalizeArabic('غلاية\u200F  شايـــ  \u200Eإستانلس'), 'غلايه شاي استانلس');
  assert.equal(normalizeArabic('SK-7331   \t  SK7331'), 'sk-7331 sk7331');
  assert.equal(normalizeArabic('سعر ۰۱۲۳۴۵۶۷۸۹'), 'سعر 0123456789');
});

test('parsePriceValue handles commas, Arabic digits, and decimal separators', () => {
  assert.equal(parsePriceValue('1,099'), 1099);
  assert.equal(parsePriceValue('١٬٢٩٩٫٥٠'), 1299.5);
  assert.equal(parsePriceValue(' 199 ج.م '), 199);
  assert.equal(parsePriceValue(''), 0);
});

test('extractDriveFileId and getDriveThumbnailUrl handle /file/d/, ?id=, bare IDs, and invalid values', () => {
  const sampleId = '1AbCdEfGhIjKlMnOpQrStUvWxYz_12345';

  assert.equal(
    extractDriveFileId(`https://drive.google.com/file/d/${sampleId}/view?usp=sharing`),
    sampleId
  );
  assert.equal(
    extractDriveFileId(`https://drive.google.com/open?id=${sampleId}`),
    sampleId
  );
  assert.equal(
    extractDriveFileId(`https://drive.google.com/uc?export=view&id=${sampleId}`),
    sampleId
  );
  assert.equal(
    extractDriveFileId(`=IMAGE("https://drive.google.com/uc?id=${sampleId}")`),
    sampleId
  );
  assert.equal(extractDriveFileId(sampleId), sampleId);
  assert.equal(extractDriveFileId(''), null);
  assert.equal(extractDriveFileId('not-a-drive-link'), null);

  assert.equal(
    getDriveThumbnailUrl(sampleId, 400),
    `https://drive.google.com/thumbnail?id=${sampleId}&sz=w400`
  );
  assert.equal(
    getDriveThumbnailUrl(sampleId, 1000),
    `https://drive.google.com/thumbnail?id=${sampleId}&sz=w1000`
  );
  assert.equal(getDriveThumbnailUrl('', 400), null);
});

test('parseCatalogCsv matches columns by header name, preserves string codes, dedupes keeping first, strips marks', () => {
  const id1 = '1AbCdEfGhIjKlMnOpQrStUvWxYz_11111';
  const csv = [
    '\uFEFFسعر البيع,لينك الصورة,الكود,المجموعة,العائلة,اسم الصنف',
    `"1,099",https://drive.google.com/file/d/${id1}/view,\u200E00123\u200F,أجهزة منزلية,غلايات,غلاية كهربائية SK-7331`,
    '١٩٩,,00123,أجهزة منزلية,غلايات,نسخة مكررة يجب تجاهلها',
    '500,,,أجهزة منزلية,خلاطات,صف بدون كود',
    '١٬٢٥٠٫٥٠,,SK-7331,مطبخ,مكواة,مكواة بخار',
  ].join('\n');

  const products = parseCatalogCsv(csv, 'text/csv; charset=utf-8');
  assert.equal(products.length, 2);

  assert.deepEqual(products[0], {
    code: '00123',
    name: 'غلاية كهربائية SK-7331',
    family: 'غلايات',
    group: 'أجهزة منزلية',
    price: 1099,
    imageId: id1,
  });

  assert.deepEqual(products[1], {
    code: 'SK-7331',
    name: 'مكواة بخار',
    family: 'مكواة',
    group: 'مطبخ',
    price: 1250.5,
    imageId: null,
  });
});

test('parseCatalogCsv rejects HTML responses, missing headers, and empty catalogs', () => {
  assert.throws(
    () => parseCatalogCsv('<!doctype html><html><body>Login</body></html>', 'text/html'),
    /HTML/
  );
  assert.throws(
    () => parseCatalogCsv('الكود,اسم الصنف\n1,صنف', 'text/csv'),
    /أعمدة مفقودة/
  );
  assert.throws(
    () => parseCatalogCsv('الكود,اسم الصنف,العائلة,المجموعة,سعر البيع,لينك الصورة\n,,,,,', 'text/csv'),
    /أي أصناف/
  );
});

test('parseCatalogCsv successfully parses the real uploaded CSV file', () => {
  const uploadedPath = path.resolve(
    process.cwd(),
    'public/assets/aistudio/____________________1fcad097'
  );
  assert.ok(fs.existsSync(uploadedPath), 'Uploaded CSV asset should exist');
  const text = fs.readFileSync(uploadedPath, 'utf8');
  const products = parseCatalogCsv(text, 'text/csv');
  assert.ok(products.length >= 600, `Expected >= 600 products, got ${products.length}`);
  for (const p of products) {
    assert.equal(typeof p.code, 'string');
    assert.ok(p.code.length > 0);
    assert.ok(Number.isFinite(p.price));
  }
});

const FIXTURE_PRODUCTS: Product[] = [
  {
    code: '0199',
    name: 'شاحن سريع 20 وات',
    family: 'شواحن',
    group: 'إكسسوارات',
    price: 250,
    imageId: null,
  },
  {
    code: 'SK-7331',
    name: 'كبة كهربائية سوكاني',
    family: 'كبات',
    group: 'مطبخ',
    price: 199,
    imageId: null,
  },
  {
    code: 'P-900',
    name: 'مكواة بخار عمودية SK-7331 بلس',
    family: 'مكاوي',
    group: 'أجهزة منزلية',
    price: 750,
    imageId: null,
  },
  {
    code: 'B-100',
    name: 'غلاية ستانلس كهربائية',
    family: 'غلايات',
    group: 'مطبخ',
    price: 150,
    imageId: null,
  },
  {
    code: 'B-200',
    name: 'خلاط يدوي ممتاز',
    family: 'خلاطات',
    group: 'مطبخ',
    price: 520,
    imageId: null,
  },
  {
    code: 'B-300',
    name: 'مجفف شعر احترافي',
    family: 'عناية شخصية',
    group: 'تجميل',
    price: 99,
    imageId: null,
  },
];

test('searchProducts matches Arabic variations, multi-word any order, and partial words', () => {
  const index = buildSearchIndex(FIXTURE_PRODUCTS);

  const r1 = searchProducts(index, 'كهربائيه غلايه');
  assert.equal(r1.usedFuzzy, false);
  assert.equal(r1.items.length, 1);
  assert.equal(r1.items[0].product.code, 'B-100');

  const r2 = searchProducts(index, 'سوكاني كب');
  assert.equal(r2.items.length, 1);
  assert.equal(r2.items[0].product.code, 'SK-7331');
});

test('searchProducts matches models with/without prefix and ranks exact code -> exact model -> starts with -> contains -> rest', () => {
  const index = buildSearchIndex(FIXTURE_PRODUCTS);

  // Exact code SK-7331 should rank 0 before P-900 (which has SK-7331 in name -> rank 1)
  const byModel = searchProducts(index, 'SK7331');
  assert.deepEqual(
    byModel.items.map((x) => x.product.code),
    ['SK-7331', 'P-900']
  );
  assert.equal(byModel.items[0].rank, 0);
  assert.equal(byModel.items[1].rank, 1);

  const byDigits = searchProducts(index, '7331');
  assert.equal(byDigits.items.length, 2);
  assert.equal(byDigits.items[0].product.code, 'SK-7331');
  assert.equal(byDigits.items[0].rank, 1);

  // Ranking test: name starts with vs name contains
  const rankingSample = buildSearchIndex([
    { code: 'C1', name: 'طقم غلاية استانلس', family: 'عام', group: 'مطبخ', price: 100, imageId: null },
    { code: 'C2', name: 'غلاية ستانلس', family: 'عام', group: 'مطبخ', price: 100, imageId: null },
    { code: 'غلاية', name: 'جهاز مطبخ', family: 'عام', group: 'مطبخ', price: 100, imageId: null },
    { code: 'C3', name: 'جهاز مطبخ', family: 'غلاية', group: 'مطبخ', price: 100, imageId: null },
  ]);
  const ranked = searchProducts(rankingSample, 'غلاية');
  assert.deepEqual(
    ranked.items.map((x) => x.product.code),
    ['غلاية', 'C2', 'C1', 'C3']
  );
  assert.deepEqual(
    ranked.items.map((x) => x.rank),
    [0, 2, 3, 4]
  );
});

test('searchProducts supports price exact, range, and Arabic comparison phrases', () => {
  const index = buildSearchIndex(FIXTURE_PRODUCTS);

  // "199" matches price 199 (SK-7331) AND code 0199
  const exact199 = searchProducts(index, '199');
  assert.deepEqual(
    new Set(exact199.items.map((x) => x.product.code)),
    new Set(['SK-7331', '0199'])
  );

  // Price range 100-200 -> prices 150 and 199
  const range = searchProducts(index, '100-200');
  assert.deepEqual(
    new Set(range.items.map((x) => x.product.code)),
    new Set(['B-100', 'SK-7331'])
  );

  // Less than 100 -> price 99
  const lt = searchProducts(index, 'اقل من 100');
  assert.deepEqual(
    lt.items.map((x) => x.product.code),
    ['B-300']
  );

  // Greater than 500 -> prices 520 and 750
  const gt = searchProducts(index, 'اكثر من 500');
  assert.deepEqual(
    new Set(gt.items.map((x) => x.product.code)),
    new Set(['B-200', 'P-900'])
  );

  const parsedModel = parseSearchQuery('SK-7331');
  assert.equal(parsedModel.minPrice, null);
  assert.equal(parsedModel.maxPrice, null);
});

test('searchProducts tolerates 1 typo on 4+ letter words only when no direct matches exist', () => {
  const index = buildSearchIndex(FIXTURE_PRODUCTS);

  // 1 typo on 5-letter Arabic word "ستانلس" -> "سنانلس"
  const fuzzy = searchProducts(index, 'سنانلس');
  assert.equal(fuzzy.usedFuzzy, true);
  assert.equal(fuzzy.items.length, 1);
  assert.equal(fuzzy.items[0].product.code, 'B-100');

  // Direct match exists -> fuzzy MUST NOT run
  const direct = searchProducts(index, 'خلاط');
  assert.equal(direct.usedFuzzy, false);
  assert.equal(direct.items.length, 1);
  assert.equal(direct.items[0].product.code, 'B-200');

  // Short word (< 4 chars) -> fuzzy MUST NOT run
  const shortTypo = searchProducts(index, 'كبخ');
  assert.equal(shortTypo.usedFuzzy, false);
  assert.equal(shortTypo.items.length, 0);
});

test('sortProducts and groupProductsByGroupThenFamily work correctly', () => {
  const ranked = searchProducts(FIXTURE_PRODUCTS, '').items;
  const asc = sortProducts(ranked, 'price-asc');
  assert.equal(asc[0].price, 99);
  assert.equal(asc[asc.length - 1].price, 750);

  const desc = sortProducts(ranked, 'price-desc');
  assert.equal(desc[0].price, 750);
  assert.equal(desc[desc.length - 1].price, 99);

  const grouped = groupProductsByGroupThenFamily(FIXTURE_PRODUCTS);
  const kitchen = grouped.find((g) => g.group === 'مطبخ');
  assert.ok(kitchen);
  assert.equal(kitchen.totalCount, 3);
  assert.equal(kitchen.families.length, 3);
});

test('filterProductsWithValidImage and splitCatalogByImage exclude imageless products from grid, counts, empty groups, and PDF', () => {
  const idA = '1AbCdEfGhIjKlMnOpQrStUvWxYz_11111';
  const idB = '1AbCdEfGhIjKlMnOpQrStUvWxYz_22222';
  const mixed: Product[] = [
    { code: 'A1', name: 'إبريق مياه', family: 'أباريق', group: 'مطبخ', price: 150, imageId: idA },
    { code: 'A2', name: 'صنف بدون صورة', family: 'أباريق', group: 'مطبخ', price: 200, imageId: null },
    { code: 'B1', name: 'مجموعة كاملة بدون صور', family: 'فرعية فارغة', group: 'مجموعة فارغة', price: 300, imageId: null },
    { code: 'C1', name: 'طقم توابل SK-7331', family: 'توابل', group: 'مطبخ', price: 400, imageId: idB },
    { code: 'D1', name: 'معرف قصير غير صالح', family: 'عام', group: 'غير صالح', price: 120, imageId: 'short' },
  ];

  const visible = filterProductsWithValidImage(mixed);
  assert.deepEqual(
    visible.map((p) => p.code),
    ['A1', 'C1']
  );

  // Verify group/family counts & PDF sections exclude imageless products and empty groups/families
  const grouped = groupProductsByGroupThenFamily(visible);
  assert.equal(grouped.length, 1);
  assert.equal(grouped[0].group, 'مطبخ');
  assert.equal(grouped[0].totalCount, 2);
  assert.deepEqual(
    grouped[0].families.map((f) => ({ family: f.family, count: f.items.length })),
    [
      { family: 'أباريق', count: 1 },
      { family: 'توابل', count: 1 },
    ]
  );

  // Split separates imageless items strictly for optional exact code/model lookup
  const { visible: splitVis, withoutImage } = splitCatalogByImage(mixed);
  assert.equal(splitVis.length, 2);
  assert.equal(withoutImage.length, 3);
  assert.equal(findExactCodeOrModelMatch(withoutImage, 'A2')?.code, 'A2');
  assert.equal(findExactCodeOrModelMatch(withoutImage, 'صنف'), null);
});

test('real uploaded CSV filters out all imageless items cleanly', () => {
  const uploadedPath = path.resolve(
    process.cwd(),
    'public/assets/aistudio/____________________1fcad097'
  );
  const text = fs.readFileSync(uploadedPath, 'utf8');
  const all = parseCatalogCsv(text, 'text/csv');
  const { visible, withoutImage } = splitCatalogByImage(all);

  assert.ok(visible.length > 0 && visible.length < all.length);
  assert.equal(visible.length + withoutImage.length, all.length);
  assert.ok(visible.every((p) => p.imageId !== null && p.imageId.length >= 10));
});

