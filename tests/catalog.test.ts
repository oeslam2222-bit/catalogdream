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
  DEFAULT_SQUARE_CROP,
  computeCropStyle,
  isNearlySquare,
} from '../src/config/imageCropOverrides.ts';
import { extractModelFromName } from '../src/lib/model.ts';
import {
  buildSearchIndex,
  findExactCodeOrModelMatch,
  groupProductsByGroupThenFamily,
  parseSearchQuery,
  searchProducts,
  sortProducts,
} from '../src/lib/search.ts';
import { normalizeArabic, parsePriceValue } from '../src/lib/text.ts';
import { parseGoogleSheetInput } from '../src/lib/sheetUrl.ts';
import { getCatalogWithRevalidation, getHealthStatus } from '../src/server/catalogService.ts';
import type { Product } from '../src/types/catalog.ts';

function makeProduct(
  partial: Omit<Product, 'displayName' | 'model'> & {
    displayName?: string;
    model?: string | null;
  }
): Product {
  const extracted = extractModelFromName(partial.name);
  return {
    ...partial,
    displayName: partial.displayName ?? extracted.displayName,
    model: partial.model !== undefined ? partial.model : extracted.model,
  };
}

test('normalizeArabic normalizes hamzas, ta marbuta, alif maksura, diacritics, digits, and spacing', () => {
  assert.equal(normalizeArabic('  أحْمَدُ  إبراهيم   آلة  '), 'احمد ابراهيم اله');
  assert.equal(normalizeArabic('مروحةٌ حائطيّةٌ مِقَاسْ ١٨'), 'مروحه حائطيه مقاس 18');
  assert.equal(normalizeArabic('غلاية\u200F  شايـــ  \u200Eإستانلس'), 'غلايه شاي استانلس');
  assert.equal(normalizeArabic('SK-7043   \t  SK7043'), 'sk-7043 sk7043');
  assert.equal(normalizeArabic('سعر ۰۱۲۳۴۵۶۷۸۹'), 'سعر 0123456789');
});

test('parsePriceValue handles commas, Arabic digits, and decimal separators', () => {
  assert.equal(parsePriceValue('1,099'), 1099);
  assert.equal(parsePriceValue('١٬٢٩٩٫٥٠'), 1299.5);
  assert.equal(parsePriceValue(' 199 ج.م '), 199);
  assert.equal(parsePriceValue(''), 0);
});

test('extractModelFromName extracts start/end models cleanly and falls back safely when uncertain', () => {
  assert.deepEqual(extractModelFromName('إبريق مياه زجاج غطاء فل SK-7043 - S'), {
    model: 'SK-7043 - S',
    displayName: 'إبريق مياه زجاج غطاء فل',
  });
  assert.deepEqual(extractModelFromName('مطحنة فلفل خشبية SK-3685 W'), {
    model: 'SK-3685 W',
    displayName: 'مطحنة فلفل خشبية',
  });
  assert.deepEqual(extractModelFromName('SK-782 طقم برطمان زجاج'), {
    model: 'SK-782',
    displayName: 'طقم برطمان زجاج',
  });
  // Uncertain / plain Arabic name remains untouched
  assert.deepEqual(extractModelFromName('لوح تقطيع خشب زان كبير'), {
    model: null,
    displayName: 'لوح تقطيع خشب زان كبير',
  });
  // Would leave name too short -> keep full original
  assert.deepEqual(extractModelFromName('SK-7043'), {
    model: null,
    displayName: 'SK-7043',
  });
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

test('parseCatalogCsv matches columns by header name, keeps string codes, extracts model, dedupes keeping first', () => {
  const id1 = '1AbCdEfGhIjKlMnOpQrStUvWxYz_11111';
  const csv = [
    '\uFEFFسعر البيع,لينك الصورة,الكود,المجموعة,العائلة,اسم الصنف',
    `"1,099",https://drive.google.com/file/d/${id1}/view,\u200E00123\u200F,أجهزة منزلية,أباريق,إبريق مياه زجاج SK-7043 - S`,
    '١٩٩,,00123,أجهزة منزلية,أباريق,نسخة مكررة يجب تجاهلها',
    '500,,,أجهزة منزلية,خلاطات,صف بدون كود',
    '١٬٢٥٠٫٥٠,,20045,مطبخ,مكواة,مكواة بخار SK-3685 W',
  ].join('\n');

  const products = parseCatalogCsv(csv, 'text/csv; charset=utf-8');
  assert.equal(products.length, 2);

  assert.deepEqual(products[0], {
    code: '00123',
    name: 'إبريق مياه زجاج SK-7043 - S',
    displayName: 'إبريق مياه زجاج',
    model: 'SK-7043 - S',
    family: 'أباريق',
    group: 'أجهزة منزلية',
    price: 1099,
    imageId: id1,
  });

  assert.deepEqual(products[1], {
    code: '20045',
    name: 'مكواة بخار SK-3685 W',
    displayName: 'مكواة بخار',
    model: 'SK-3685 W',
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

const FIXTURE_PRODUCTS: Product[] = [
  makeProduct({
    code: '0199',
    name: 'طقم برطمان زجاج',
    family: 'برطمانات',
    group: 'تخزين',
    price: 250,
    imageId: '1AbCdEfGhIjKlMnOpQrStUvWxYz_00001',
  }),
  makeProduct({
    code: '1001',
    name: 'إبريق مياه زجاج SK-7043 - S',
    family: 'أباريق',
    group: 'تخزين',
    price: 199,
    imageId: '1AbCdEfGhIjKlMnOpQrStUvWxYz_00002',
  }),
  makeProduct({
    code: 'P-900',
    name: 'مطحنة فلفل خشب SK-7043 - L',
    family: 'مطاحن',
    group: 'مطبخ',
    price: 750,
    imageId: '1AbCdEfGhIjKlMnOpQrStUvWxYz_00003',
  }),
  makeProduct({
    code: 'B-100',
    name: 'غلاية ستانلس كهربائية',
    family: 'غلايات',
    group: 'مطبخ',
    price: 150,
    imageId: '1AbCdEfGhIjKlMnOpQrStUvWxYz_00004',
  }),
  makeProduct({
    code: 'B-200',
    name: 'خلاط يدوي ممتاز',
    family: 'خلاطات',
    group: 'مطبخ',
    price: 520,
    imageId: '1AbCdEfGhIjKlMnOpQrStUvWxYz_00005',
  }),
  makeProduct({
    code: 'B-300',
    name: 'لوح تقطيع خشبي',
    family: 'ألواح',
    group: 'مطبخ',
    price: 99,
    imageId: '1AbCdEfGhIjKlMnOpQrStUvWxYz_00006',
  }),
];

test('searchProducts matches Arabic variations, multi-word any order, and partial words', () => {
  const index = buildSearchIndex(FIXTURE_PRODUCTS);

  const r1 = searchProducts(index, 'كهربائيه غلايه');
  assert.equal(r1.usedFuzzy, false);
  assert.equal(r1.items.length, 1);
  assert.equal(r1.items[0].product.code, 'B-100');

  const r2 = searchProducts(index, 'فلفل مطحن');
  assert.equal(r2.items.length, 1);
  assert.equal(r2.items[0].product.code, 'P-900');
});

test('searchProducts matches model numbers with/without prefix: 7043, SK7043, SK-7043', () => {
  const index = buildSearchIndex(FIXTURE_PRODUCTS);

  for (const term of ['7043', 'SK7043', 'SK-7043']) {
    const res = searchProducts(index, term);
    assert.deepEqual(
      new Set(res.items.map((x) => x.product.code)),
      new Set(['1001', 'P-900'])
    );
  }

  // Ranking: exact code -> starts with -> contains -> rest
  const rankingSample = buildSearchIndex([
    makeProduct({ code: 'C1', name: 'طقم غلاية استانلس', family: 'عام', group: 'مطبخ', price: 100, imageId: null }),
    makeProduct({ code: 'C2', name: 'غلاية ستانلس', family: 'عام', group: 'مطبخ', price: 100, imageId: null }),
    makeProduct({ code: 'غلاية', name: 'جهاز مطبخ', family: 'عام', group: 'مطبخ', price: 100, imageId: null }),
    makeProduct({ code: 'C3', name: 'جهاز مطبخ', family: 'غلاية', group: 'مطبخ', price: 100, imageId: null }),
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

  // "199" matches price 199 (1001) AND code 0199
  const exact199 = searchProducts(index, '199');
  assert.deepEqual(
    new Set(exact199.items.map((x) => x.product.code)),
    new Set(['1001', '0199'])
  );

  // Price range 100-200
  const range = searchProducts(index, '100-200');
  assert.deepEqual(
    new Set(range.items.map((x) => x.product.code)),
    new Set(['B-100', '1001'])
  );

  // Less than 100
  const lt = searchProducts(index, 'اقل من 100');
  assert.deepEqual(
    lt.items.map((x) => x.product.code),
    ['B-300']
  );

  // Greater than 500
  const gt = searchProducts(index, 'اكثر من 500');
  assert.deepEqual(
    new Set(gt.items.map((x) => x.product.code)),
    new Set(['B-200', 'P-900'])
  );

  const parsedModel = parseSearchQuery('SK-7043');
  assert.equal(parsedModel.minPrice, null);
  assert.equal(parsedModel.maxPrice, null);
});

test('searchProducts supports scoped smart search by code/model or by Arabic name', () => {
  const index = buildSearchIndex(FIXTURE_PRODUCTS);

  // Code scope finds code/model matches only (NOT price 199 items if code differs)
  const byCode = searchProducts(index, 'SK7043', 'code');
  assert.deepEqual(
    new Set(byCode.items.map((x) => x.product.code)),
    new Set(['1001', 'P-900'])
  );
  const byNumericCode = searchProducts(index, '0199', 'code');
  assert.deepEqual(
    byNumericCode.items.map((x) => x.product.code),
    ['0199']
  );

  // Name scope matches normalized Arabic name & ignores code-only hits
  const byName = searchProducts(index, 'ابريق مياه', 'name');
  assert.deepEqual(
    byName.items.map((x) => x.product.code),
    ['1001']
  );
  const byNameTypo = searchProducts(index, 'سنانلس', 'name');
  assert.equal(byNameTypo.usedFuzzy, true);
  assert.equal(byNameTypo.items[0].product.code, 'B-100');
});

test('searchProducts tolerates 1 typo on 4+ letter words only when no direct matches exist', () => {
  const index = buildSearchIndex(FIXTURE_PRODUCTS);

  const fuzzy = searchProducts(index, 'سنانلس');
  assert.equal(fuzzy.usedFuzzy, true);
  assert.equal(fuzzy.items.length, 1);
  assert.equal(fuzzy.items[0].product.code, 'B-100');

  const direct = searchProducts(index, 'خلاط');
  assert.equal(direct.usedFuzzy, false);
  assert.equal(direct.items.length, 1);

  const shortTypo = searchProducts(index, 'فلل');
  assert.equal(shortTypo.usedFuzzy, false);
  assert.equal(shortTypo.items.length, 0);
});

test('filterProductsWithValidImage and splitCatalogByImage exclude imageless products from grid, counts, empty groups, and PDF', () => {
  const idA = '1AbCdEfGhIjKlMnOpQrStUvWxYz_11111';
  const idB = '1AbCdEfGhIjKlMnOpQrStUvWxYz_22222';
  const mixed: Product[] = [
    makeProduct({ code: 'A1', name: 'إبريق مياه SK-100', family: 'أباريق', group: 'مطبخ', price: 150, imageId: idA }),
    makeProduct({ code: '1006635', name: 'صنف بدون صورة SK-7331 - L', family: 'أباريق', group: 'مطبخ', price: 200, imageId: null }),
    makeProduct({ code: 'B1', name: 'مجموعة كاملة بدون صور', family: 'فرعية فارغة', group: 'مجموعة فارغة', price: 300, imageId: null }),
    makeProduct({ code: 'C1', name: 'طقم توابل', family: 'توابل', group: 'مطبخ', price: 400, imageId: idB }),
    makeProduct({ code: 'D1', name: 'معرف قصير غير صالح', family: 'عام', group: 'غير صالح', price: 120, imageId: 'short' }),
  ];

  const visible = filterProductsWithValidImage(mixed);
  assert.deepEqual(
    visible.map((p) => p.code),
    ['A1', 'C1']
  );

  const grouped = groupProductsByGroupThenFamily(visible);
  assert.equal(grouped.length, 1);
  assert.equal(grouped[0].group, 'مطبخ');
  assert.equal(grouped[0].totalCount, 2);

  const { visible: splitVis, withoutImage } = splitCatalogByImage(mixed);
  assert.equal(splitVis.length, 2);
  assert.equal(withoutImage.length, 3);
  assert.equal(findExactCodeOrModelMatch(withoutImage, '1006635')?.code, '1006635');
  assert.equal(findExactCodeOrModelMatch(withoutImage, 'SK7331')?.code, '1006635');
  assert.equal(findExactCodeOrModelMatch(withoutImage, 'صنف'), null);
});

test('real uploaded CSV parses cleanly, extracts models, and excludes all imageless items', () => {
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
  assert.ok(all.some((p) => p.model !== null && p.displayName !== p.name));

  const ranked = sortProducts(searchProducts(visible, '').items, 'price-asc');
  assert.ok(ranked[0].price <= ranked[ranked.length - 1].price);
});

test('computeCropStyle and isNearlySquare match exact marketing-card crop spec', () => {
  const css = computeCropStyle(DEFAULT_SQUARE_CROP);
  assert.deepEqual(css, {
    aspectRatio: '87 / 74.5',
    width: '114.94%',
    height: '134.23%',
    left: '-7.47%',
    top: '-6.71%',
  });

  assert.equal(isNearlySquare(1000, 1000), true);
  assert.equal(isNearlySquare(1000, 980), true);
  assert.equal(isNearlySquare(1000, 975), false);
  assert.equal(isNearlySquare(800, 600), false);

  const sampleId = '1AbCdEfGhIjKlMnOpQrStUvWxYz_12345';
  assert.equal(
    getDriveThumbnailUrl(sampleId, 800),
    `https://drive.google.com/thumbnail?id=${sampleId}&sz=w800`
  );
  assert.equal(
    getDriveThumbnailUrl(sampleId, 1600),
    `https://drive.google.com/thumbnail?id=${sampleId}&sz=w1600`
  );
});

test('getHealthStatus returns only safe boolean/count fields with no IDs or secrets', async () => {
  const prevSheetId = process.env.SHEET_ID;
  delete process.env.SHEET_ID;
  try {
    const status = await getHealthStatus();
    assert.deepEqual(Object.keys(status).sort(), [
      'envConfigured',
      'ok',
      'productCount',
      'sheetReachable',
    ]);
    assert.deepEqual(status, {
      ok: true,
      envConfigured: false,
      sheetReachable: false,
      productCount: 0,
    });
  } finally {
    if (prevSheetId !== undefined) process.env.SHEET_ID = prevSheetId;
  }
});

test('parseGoogleSheetInput accepts official Google Sheet URLs and bare IDs while rejecting unsafe URLs', () => {
  const sampleId = '1AbCdEfGhIjKlMnOpQrStUvWxYz_123456';

  assert.deepEqual(
    parseGoogleSheetInput(
      `https://docs.google.com/spreadsheets/d/${sampleId}/edit#gid=98765`
    ),
    { ok: true, value: { sheetId: sampleId, sheetGid: '98765' } }
  );
  assert.deepEqual(
    parseGoogleSheetInput(
      `https://docs.google.com/spreadsheets/d/${sampleId}/edit?usp=sharing&gid=42`
    ),
    { ok: true, value: { sheetId: sampleId, sheetGid: '42' } }
  );
  assert.deepEqual(
    parseGoogleSheetInput(
      `https://docs.google.com/spreadsheets/d/${sampleId}/edit#gid=11`,
      '77'
    ),
    { ok: true, value: { sheetId: sampleId, sheetGid: '77' } }
  );
  assert.deepEqual(parseGoogleSheetInput(sampleId), {
    ok: true,
    value: { sheetId: sampleId, sheetGid: '0' },
  });

  // Reject publish-to-web URLs, non-docs.google.com hosts, HTTP, and invalid GIDs
  assert.equal(
    parseGoogleSheetInput(
      `https://docs.google.com/spreadsheets/d/e/2PACX-1vTestSheetId12345/pubhtml`
    ).ok,
    false
  );
  assert.equal(
    parseGoogleSheetInput(`https://evil.example.com/spreadsheets/d/${sampleId}/edit`).ok,
    false
  );
  assert.equal(
    parseGoogleSheetInput(`http://docs.google.com/spreadsheets/d/${sampleId}/edit`).ok,
    false
  );
  assert.equal(parseGoogleSheetInput(sampleId, 'abc').ok, false);
  assert.equal(parseGoogleSheetInput('').ok, false);
});

test('parseCatalogCsv prefers رابط الصورة المباشر when لينك الصورة holds display label text', () => {
  const driveId = '125rZj93Ltw8XgfdzIwzWIBFuO8PPgkRP';
  const csv = [
    'الكود,اسم الصنف,العائلة,المجموعة,سعر البيع,لينك الصورة,رابط الصورة المباشر',
    `1005603,SK-9410 K - طقم سكينة 4 ق,اطقم سكينة,السكاكين وأدوات القطع,"1,299",عرض الصورة,https://drive.google.com/thumbnail?id=${driveId}&sz=w800`,
    `1005604,SK-9411 - سكينة مفرد,سكاكين,السكاكين وأدوات القطع,199,https://drive.google.com/file/d/${driveId}/view,`,
  ].join('\n');

  const products = parseCatalogCsv(csv, 'text/csv; charset=utf-8');
  assert.equal(products.length, 2);
  assert.equal(products[0].imageId, driveId);
  assert.equal(products[0].price, 1299);
  assert.equal(products[1].imageId, driveId);

  assert.throws(
    () => parseCatalogCsv('الكود,اسم الصنف,العائلة,المجموعة,سعر البيع\n1,صنف,عام,عام,10', 'text/csv'),
    /رابط الصورة المباشر أو لينك الصورة/
  );
});

test('real latest uploaded CSV parses cleanly into 538 visible and 218 imageless unique SKUs', () => {
  const uploadedPath = path.resolve(
    process.cwd(),
    'public/assets/aistudio/____________________0763659e'
  );
  const text = fs.readFileSync(uploadedPath, 'utf8');
  const all = parseCatalogCsv(text, 'text/csv; charset=utf-8');
  const { visible, withoutImage } = splitCatalogByImage(all);

  assert.equal(all.length, 756);
  assert.equal(visible.length, 538);
  assert.equal(withoutImage.length, 218);
  assert.ok(visible.every((p) => typeof p.imageId === 'string' && p.imageId.length >= 10));
});

test('getCatalogWithRevalidation falls back to bundled public snapshot when env vars are unset', async () => {
  const prevSheetId = process.env.SHEET_ID;
  const prevSourceUrl = process.env.CATALOG_SOURCE_URL;
  delete process.env.SHEET_ID;
  delete process.env.CATALOG_SOURCE_URL;
  try {
    const { cache, stale } = await getCatalogWithRevalidation(false);
    assert.equal(stale, false);
    assert.equal(cache.sheetKey, 'bundled:default');
    assert.equal(cache.products.length, 538);
    assert.equal(cache.withoutImage.length, 218);

    const allowedKeys = ['code', 'displayName', 'family', 'group', 'imageId', 'model', 'name', 'price'];
    assert.deepEqual(Object.keys(cache.products[0]).sort(), allowedKeys);
  } finally {
    if (prevSheetId !== undefined) process.env.SHEET_ID = prevSheetId;
    if (prevSourceUrl !== undefined) process.env.CATALOG_SOURCE_URL = prevSourceUrl;
  }
});
