import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Search,
  X,
  FileDown,
  RotateCw,
  AlertCircle,
  Loader2,
  SlidersHorizontal,
  LogOut,
  WifiOff,
  Download,
  Package,
  Layers,
  ChevronLeft,
} from 'lucide-react';
import type {
  CatalogResponse,
  NoImageMatch,
  Product,
  PublicConfigResponse,
  SearchScope,
  SortOption,
} from './types/catalog.ts';
import { getProxiedImageUrl } from './lib/drive.ts';
import {
  buildPdfFilename,
  exportElementPagesToPdf,
  preloadPdfImages,
  waitForElementImages,
} from './lib/pdfExport.ts';
import {
  buildSearchIndex,
  searchProducts,
  sortProducts,
} from './lib/search.ts';
import { formatPriceEgp, normalizeModelKey, toLatinDigits } from './lib/text.ts';
import {
  clearOfflineCatalog,
  useOnlineStatus,
  usePWAInstall,
} from './lib/offlineCache.ts';
import { AccessGate } from './components/AccessGate.tsx';
import { ProductImage } from './components/ProductImage.tsx';
import { ZoomModal } from './components/ZoomModal.tsx';
import { BdiText } from './components/BdiText.tsx';
import {
  FilterBottomSheet,
  FilterControls,
  type FacetOption,
} from './components/FilterSheet.tsx';
import { PrintCatalog } from './components/PrintCatalog.tsx';
import { Pagination } from './components/Pagination.tsx';
import { InstallPage } from './components/InstallPage.tsx';
import { GroupCircle } from './components/GroupCircle.tsx';
import { DevImagesPage } from './components/DevImagesPage.tsx';
import { HomePage } from './components/HomePage.tsx';
import { buildTrainingDays } from './lib/trainingDays.ts';

const PAGE_SIZE = 24;
const CATALOG_QUERY_KEYS = ['q', 'by', 'group', 'family', 'min', 'max', 'sort', 'page', 'day'] as const;
const INSTALL_BANNER_DISMISSED_KEY = 'dream_install_banner_dismissed';
const IMAGE_FAILURE_ALERT_RATIO = 0.2;
const IMAGE_FAILURE_MIN_ATTEMPTS = 4;

function hasCatalogQuery(search: string): boolean {
  const params = new URLSearchParams(search);
  return CATALOG_QUERY_KEYS.some((key) => params.has(key));
}

function readInitialUrlState() {
  const params = new URLSearchParams(window.location.search);
  const sortRaw = params.get('sort') || 'default';
  const validSort: SortOption =
    sortRaw === 'price-asc' ||
    sortRaw === 'price-desc' ||
    sortRaw === 'name-asc'
      ? sortRaw
      : 'default';

  const byRaw = params.get('by') || 'all';
  const validScope: SearchScope =
    byRaw === 'name' || byRaw === 'code' ? byRaw : 'all';

  const pageRaw = Number.parseInt(params.get('page') || '1', 10);
  const validPage = Number.isFinite(pageRaw) && pageRaw >= 1 ? pageRaw : 1;

  const dayRaw = Number.parseInt(params.get('day') || '', 10);
  const validDay = Number.isFinite(dayRaw) && dayRaw >= 1 ? dayRaw : null;

  return {
    q: params.get('q') || '',
    by: validScope,
    group: params.get('group') || '',
    family: params.get('family') || '',
    min: params.get('min') || '',
    max: params.get('max') || '',
    sort: validSort,
    page: validPage,
    day: validDay,
  };
}

function formatArabicDate(date = new Date()): string {
  return new Intl.DateTimeFormat('ar-EG', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  }).format(date);
}

function formatArabicMonthYear(date = new Date()): string {
  return new Intl.DateTimeFormat('ar-EG', {
    year: 'numeric',
    month: 'long',
  }).format(date);
}

export default function App() {
  const initialUrl = useMemo(() => readInitialUrlState(), []);
  const isOnline = useOnlineStatus();
  const { isInstallable, isInstalled, install: installApp } = usePWAInstall();

  // Simple SPA routes: / (home), /catalog, /install
  const [pathname, setPathname] = useState<string>(() => {
    const currentPath = window.location.pathname || '/';
    // Old shared catalog links like /?min=300&max=600 still open the catalog.
    if (currentPath === '/' && hasCatalogQuery(window.location.search)) {
      try {
        window.history.replaceState(null, '', `/catalog${window.location.search}`);
      } catch {
        // Ignore history errors
      }
      return '/catalog';
    }
    return currentPath;
  });
  const [bannerDismissed, setBannerDismissed] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(INSTALL_BANNER_DISMISSED_KEY) === '1';
    } catch {
      return false;
    }
  });

  // Auth & config bootstrap
  const [config, setConfig] = useState<PublicConfigResponse | null>(null);
  const [configError, setConfigError] = useState<string | null>(null);

  // Server catalog data (ONLY products with valid Drive file IDs)
  const [rawProducts, setRawProducts] = useState<Product[]>([]);
  const [isLoadingCatalog, setIsLoadingCatalog] = useState(false);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [catalogStale, setCatalogStale] = useState(false);
  const [sheetUnconfigured, setSheetUnconfigured] = useState(false);

  // Runtime image health tracking
  const [loadedCodes, setLoadedCodes] = useState<Set<string>>(() => new Set());
  const [failedCodes, setFailedCodes] = useState<Set<string>>(() => new Set());

  // URL-synced search, scope, price range, filters, and page
  const [query, setQuery] = useState(initialUrl.q);
  const [searchScope, setSearchScope] = useState<SearchScope>(initialUrl.by);
  const [selectedGroup, setSelectedGroup] = useState(initialUrl.group);
  const [selectedFamily, setSelectedFamily] = useState(initialUrl.family);
  const [selectedDay, setSelectedDay] = useState<number | null>(initialUrl.day);
  const [minPriceInput, setMinPriceInput] = useState(initialUrl.min);
  const [maxPriceInput, setMaxPriceInput] = useState(initialUrl.max);
  const [sortOption, setSortOption] = useState<SortOption>(initialUrl.sort);
  const [currentPage, setCurrentPage] = useState(initialUrl.page);

  // Optional single compact exact-match row for imageless product
  const [noImageMatch, setNoImageMatch] = useState<NoImageMatch | null>(null);

  // Details view + phone back-button scroll preservation
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const savedScrollYRef = useRef<number>(0);
  const pushedDetailsHistoryRef = useRef<boolean>(false);

  // Bottom sheet & direct PDF export state
  const [filterSheetOpen, setFilterSheetOpen] = useState(false);
  const [isPreparingPdf, setIsPreparingPdf] = useState(false);
  const [showPdfLayout, setShowPdfLayout] = useState(false);
  const [pdfStage, setPdfStage] = useState<'images' | 'pages'>('images');
  const [pdfError, setPdfError] = useState<string | null>(null);
  const [pdfProgress, setPdfProgress] = useState<{ loaded: number; total: number }>({
    loaded: 0,
    total: 0,
  });

  const gridTopRef = useRef<HTMLElement>(null);
  const pdfHostRef = useRef<HTMLDivElement>(null);
  const filtersInitRef = useRef(false);

  // Image failure threshold: >20% -> KEEP cards with "الصورة غير متاحة" placeholder + one notice
  const attemptedCount = loadedCodes.size + failedCodes.size;
  const failureRatio = attemptedCount > 0 ? failedCodes.size / attemptedCount : 0;
  const driveSharingWarning =
    attemptedCount >= IMAGE_FAILURE_MIN_ATTEMPTS &&
    failureRatio > IMAGE_FAILURE_ALERT_RATIO;

  const handleImageLoadSuccess = useCallback((code: string) => {
    setLoadedCodes((prev) => {
      if (prev.has(code)) return prev;
      const next = new Set(prev);
      next.add(code);
      return next;
    });
  }, []);

  const handleImageFinalError = useCallback((code: string) => {
    setFailedCodes((prev) => {
      if (prev.has(code)) return prev;
      const next = new Set(prev);
      next.add(code);
      return next;
    });
  }, []);

  // Open product details pushing browser history entry so back button closes & preserves scroll
  const openProductDetails = useCallback((product: Product) => {
    savedScrollYRef.current = window.scrollY;
    setSelectedProduct(product);
    try {
      window.history.pushState({ detailsCode: product.code }, '');
      pushedDetailsHistoryRef.current = true;
    } catch {
      pushedDetailsHistoryRef.current = false;
    }
  }, []);

  const closeProductDetails = useCallback(() => {
    if (pushedDetailsHistoryRef.current) {
      pushedDetailsHistoryRef.current = false;
      window.history.back();
      return;
    }
    setSelectedProduct(null);
    requestAnimationFrame(() => {
      window.scrollTo({ top: savedScrollYRef.current, behavior: 'auto' });
    });
  }, []);

  useEffect(() => {
    const onPopState = () => {
      if (selectedProduct) {
        pushedDetailsHistoryRef.current = false;
        setSelectedProduct(null);
        const y = savedScrollYRef.current;
        requestAnimationFrame(() => {
          window.scrollTo({ top: y, behavior: 'auto' });
        });
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [selectedProduct]);

  const loadConfig = useCallback(async () => {
    setConfigError(null);
    clearOfflineCatalog();
    try {
      const res = await fetch('/api/config', { cache: 'no-store' });
      if (!res.ok) throw new Error('تعذر الاتصال بخادم الكتالوج.');
      const data = (await res.json()) as PublicConfigResponse;
      setConfig(data);
    } catch {
      setConfigError('تعذر الاتصال بالخادم. تحقق من اتصال الإنترنت وحاول مرة أخرى.');
    }
  }, []);

  const loadCatalog = useCallback(async (forceRefresh = false) => {
    setIsLoadingCatalog(true);
    setCatalogError(null);
    try {
      const endpoint = forceRefresh ? '/api/catalog?refresh=1' : '/api/catalog';
      const res = await fetch(endpoint, { cache: 'no-store' });
      if (res.status === 401) {
        clearOfflineCatalog();
        setRawProducts([]);
        setCatalogStale(false);
        setConfig((prev) =>
          prev ? { ...prev, requiresAccessCode: true, authenticated: false } : prev
        );
        return;
      }
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        setRawProducts([]);
        setCatalogStale(false);
        throw new Error(
          body.error || 'تعذر تحميل بيانات الكتالوج حالياً. يرجى المحاولة مرة أخرى.'
        );
      }
      const data = (await res.json()) as CatalogResponse;
      if (data.unconfigured) {
        setRawProducts([]);
        setCatalogStale(false);
        setSheetUnconfigured(true);
        setConfig((prev) =>
          prev ? { ...prev, sheetConfigured: false, companyName: data.companyName } : prev
        );
        return;
      }
      setSheetUnconfigured(false);
      setRawProducts(data.products);
      setCatalogStale(Boolean(data.stale));
      setLoadedCodes(new Set());
      setFailedCodes(new Set());
      setConfig((prev) =>
        prev ? { ...prev, sheetConfigured: true, companyName: data.companyName } : prev
      );
    } catch (err) {
      setRawProducts([]);
      setCatalogStale(false);
      setCatalogError(
        err instanceof Error && err.message
          ? err.message
          : 'تعذر تحميل بيانات الكتالوج حالياً. يرجى المحاولة مرة أخرى.'
      );
    } finally {
      setIsLoadingCatalog(false);
    }
  }, []);

  useEffect(() => {
    loadConfig();
  }, [loadConfig]);

  useEffect(() => {
    if (!config || (config.requiresAccessCode && !config.authenticated)) return;
    if (!config.sheetConfigured) {
      setSheetUnconfigured(true);
      setRawProducts([]);
      return;
    }
    setSheetUnconfigured(false);
    if (rawProducts.length === 0 && !catalogError && !isLoadingCatalog) {
      loadCatalog(false);
    }
  }, [
    config?.requiresAccessCode,
    config?.authenticated,
    config?.sheetConfigured,
    rawProducts.length,
    catalogError,
    isLoadingCatalog,
    loadCatalog,
  ]);

  // Auto-sync when returning to the catalog tab (e.g., right after editing Google Sheet)
  useEffect(() => {
    if (
      !config ||
      !config.sheetConfigured ||
      (config.requiresAccessCode && !config.authenticated)
    ) {
      return;
    }
    const onVisible = () => {
      if (document.visibilityState === 'visible' && navigator.onLine) {
        loadCatalog(false);
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [config, loadCatalog]);

  // Keep pathname synced with browser back/forward
  useEffect(() => {
    const syncPath = () => setPathname(window.location.pathname);
    window.addEventListener('popstate', syncPath);
    return () => window.removeEventListener('popstate', syncPath);
  }, []);

  const navigateTo = useCallback((nextPath: string, replace = false) => {
    if (replace) {
      window.history.replaceState(null, '', nextPath);
    } else {
      window.history.pushState(null, '', nextPath);
    }
    setPathname(nextPath);
    window.scrollTo({ top: 0 });
  }, []);

  // If user opens /install while already installed as standalone app, go straight to catalog
  useEffect(() => {
    if (pathname === '/install' && isInstalled) {
      navigateTo('/catalog', true);
    }
  }, [pathname, isInstalled, navigateTo]);

  const dismissInstallBanner = useCallback(() => {
    setBannerDismissed(true);
    try {
      window.localStorage.setItem(INSTALL_BANNER_DISMISSED_KEY, '1');
    } catch {
      // Ignore storage errors
    }
  }, []);

  // Keep search, scope, filters, price range, day, and page synchronized in the URL (catalog only)
  useEffect(() => {
    if (pathname !== '/catalog' || selectedProduct) return;
    const params = new URLSearchParams();
    if (query.trim()) params.set('q', query.trim());
    if (searchScope !== 'all') params.set('by', searchScope);
    if (selectedDay) params.set('day', String(selectedDay));
    if (selectedGroup) params.set('group', selectedGroup);
    if (selectedFamily) params.set('family', selectedFamily);
    if (minPriceInput.trim()) params.set('min', minPriceInput.trim());
    if (maxPriceInput.trim()) params.set('max', maxPriceInput.trim());
    if (sortOption !== 'default') params.set('sort', sortOption);
    if (currentPage > 1) params.set('page', String(currentPage));
    const qs = params.toString();
    const nextUrl = `/catalog${qs ? `?${qs}` : ''}`;
    window.history.replaceState(null, '', nextUrl);
  }, [
    pathname,
    query,
    searchScope,
    selectedDay,
    selectedGroup,
    selectedFamily,
    minPriceInput,
    maxPriceInput,
    sortOption,
    currentPage,
    selectedProduct,
  ]);

  useEffect(() => {
    if (!filtersInitRef.current) {
      filtersInitRef.current = true;
      return;
    }
    setCurrentPage(1);
  }, [
    query,
    searchScope,
    selectedDay,
    selectedGroup,
    selectedFamily,
    minPriceInput,
    maxPriceInput,
    sortOption,
  ]);

  // Hide failed images ONLY while failure rate <= 20%; over 20%, KEEP cards with "الصورة غير متاحة" placeholder
  const visibleProducts = useMemo(() => {
    if (driveSharingWarning || failedCodes.size === 0) {
      return rawProducts;
    }
    return rawProducts.filter((p) => !failedCodes.has(p.code));
  }, [rawProducts, failedCodes, driveSharingWarning]);

  // Training days: balanced split of groups by product count
  const trainingDays = useMemo(() => buildTrainingDays(rawProducts), [rawProducts]);
  const activeDay = useMemo(
    () => (selectedDay ? trainingDays.find((d) => d.day === selectedDay) ?? null : null),
    [selectedDay, trainingDays]
  );

  useEffect(() => {
    if (
      selectedDay &&
      trainingDays.length > 0 &&
      !trainingDays.some((d) => d.day === selectedDay)
    ) {
      setSelectedDay(null);
    }
  }, [selectedDay, trainingDays]);

  const activeDayGroups = useMemo(
    () => (activeDay ? new Set(activeDay.groups.map((g) => g.name)) : null),
    [activeDay]
  );

  // Catalog products: the whole catalog, or only the selected training day
  const scopedProducts = useMemo(() => {
    if (!activeDayGroups) return visibleProducts;
    return visibleProducts.filter((p) => activeDayGroups.has(p.group || 'عام'));
  }, [visibleProducts, activeDayGroups]);

  const searchIndex = useMemo(
    () => buildSearchIndex(scopedProducts),
    [scopedProducts]
  );

  // Groups derived strictly from visible image-bearing products, capturing first image & code per group
  const groupOptions = useMemo<
    (FacetOption & { firstImageId: string | null; firstProductCode: string })[]
  >(() => {
    const map = new Map<
      string,
      { count: number; firstImageId: string | null; firstProductCode: string }
    >();
    for (const p of scopedProducts) {
      if (!p.group) continue;
      const existing = map.get(p.group);
      if (existing) {
        existing.count += 1;
        if (!existing.firstImageId && p.imageId) {
          existing.firstImageId = p.imageId;
          existing.firstProductCode = p.code;
        }
      } else {
        map.set(p.group, {
          count: 1,
          firstImageId: p.imageId,
          firstProductCode: p.code,
        });
      }
    }
    return Array.from(map.entries()).map(([name, info]) => ({
      name,
      count: info.count,
      firstImageId: info.firstImageId,
      firstProductCode: info.firstProductCode,
    }));
  }, [scopedProducts]);

  useEffect(() => {
    if (
      selectedGroup &&
      groupOptions.length > 0 &&
      !groupOptions.some((g) => g.name === selectedGroup)
    ) {
      setSelectedGroup('');
      setSelectedFamily('');
    }
  }, [selectedGroup, groupOptions]);

  const familyOptions = useMemo<FacetOption[]>(() => {
    const counts = new Map<string, number>();
    for (const p of scopedProducts) {
      if (selectedGroup && p.group !== selectedGroup) continue;
      if (!p.family) continue;
      counts.set(p.family, (counts.get(p.family) ?? 0) + 1);
    }
    return Array.from(counts.entries()).map(([name, count]) => ({ name, count }));
  }, [scopedProducts, selectedGroup]);

  const totalInSelectedGroup = useMemo(() => {
    if (!selectedGroup) return scopedProducts.length;
    return scopedProducts.filter((p) => p.group === selectedGroup).length;
  }, [scopedProducts, selectedGroup]);

  useEffect(() => {
    if (
      selectedFamily &&
      familyOptions.length > 0 &&
      !familyOptions.some((f) => f.name === selectedFamily)
    ) {
      setSelectedFamily('');
    }
  }, [selectedFamily, familyOptions]);

  // Compute available min/max price bounds in current visible catalog
  const availablePriceBounds = useMemo(() => {
    if (scopedProducts.length === 0) return null;
    let min = Infinity;
    let max = -Infinity;
    for (const p of scopedProducts) {
      if (p.price < min) min = p.price;
      if (p.price > max) max = p.price;
    }
    return Number.isFinite(min) && Number.isFinite(max) ? { min, max } : null;
  }, [scopedProducts]);

  // Parse smart price range inputs (accept Arabic digits, auto-swap if min > max)
  const numericPriceFilter = useMemo(() => {
    const rawMin = toLatinDigits(minPriceInput).replace(/[^\d.]/g, '');
    const rawMax = toLatinDigits(maxPriceInput).replace(/[^\d.]/g, '');
    let minVal = rawMin ? Number.parseFloat(rawMin) : null;
    let maxVal = rawMax ? Number.parseFloat(rawMax) : null;
    if (minVal !== null && !Number.isFinite(minVal)) minVal = null;
    if (maxVal !== null && !Number.isFinite(maxVal)) maxVal = null;
    if (minVal !== null && maxVal !== null && minVal > maxVal) {
      const tmp = minVal;
      minVal = maxVal;
      maxVal = tmp;
    }
    return { min: minVal, max: maxVal };
  }, [minPriceInput, maxPriceInput]);

  const { filteredProducts, parsedQuery, usedFuzzy } = useMemo(() => {
    const scopedIndex = searchIndex.filter((entry) => {
      if (selectedGroup && entry.product.group !== selectedGroup) return false;
      if (selectedFamily && entry.product.family !== selectedFamily) return false;
      if (
        numericPriceFilter.min !== null &&
        entry.product.price < numericPriceFilter.min
      ) {
        return false;
      }
      if (
        numericPriceFilter.max !== null &&
        entry.product.price > numericPriceFilter.max
      ) {
        return false;
      }
      return true;
    });

    const { items, parsed, usedFuzzy: fuzzy } = searchProducts(
      scopedIndex,
      query,
      searchScope
    );
    const sorted = sortProducts(items, sortOption);

    return {
      filteredProducts: sorted,
      parsedQuery: parsed,
      usedFuzzy: fuzzy,
    };
  }, [
    searchIndex,
    selectedGroup,
    selectedFamily,
    numericPriceFilter,
    query,
    searchScope,
    sortOption,
  ]);

  // Numbered pagination (24 cards per page; PDF always exports ALL filteredProducts)
  const totalPages = Math.max(1, Math.ceil(filteredProducts.length / PAGE_SIZE));
  const safePage = Math.min(Math.max(1, currentPage), totalPages);

  useEffect(() => {
    if (currentPage !== safePage) {
      setCurrentPage(safePage);
    }
  }, [currentPage, safePage]);

  const paginatedProducts = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return filteredProducts.slice(start, start + PAGE_SIZE);
  }, [filteredProducts, safePage]);

  const handlePageChange = (nextPage: number) => {
    const clamped = Math.min(Math.max(1, nextPage), totalPages);
    setCurrentPage(clamped);
    gridTopRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  // Exact code/model lookup for products without an image (one compact row, never in PDF)
  useEffect(() => {
    if (!config?.sheetConfigured) {
      setNoImageMatch(null);
      return;
    }
    const trimmed = query.trim();
    const key = normalizeModelKey(trimmed);
    if (!trimmed || key.length < 2 || !/\d/.test(key)) {
      setNoImageMatch(null);
      return;
    }
    const alreadyExactInVisible = rawProducts.some(
      (p) => normalizeModelKey(p.code) === key
    );
    if (alreadyExactInVisible) {
      setNoImageMatch(null);
      return;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const res = await fetch(
          `/api/catalog/lookup?q=${encodeURIComponent(trimmed)}`,
          { signal: controller.signal, cache: 'no-store' }
        );
        if (!res.ok) {
          setNoImageMatch(null);
          return;
        }
        const data = (await res.json()) as { match: NoImageMatch | null };
        setNoImageMatch(data.match);
      } catch {
        // Ignore aborted/offline lookup
      }
    }, 220);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [query, rawProducts, config?.sheetConfigured]);

  const hasPriceFilter =
    numericPriceFilter.min !== null || numericPriceFilter.max !== null;
  const hasFilters = Boolean(
    query.trim() || selectedGroup || selectedFamily || hasPriceFilter
  );
  const activeFilterCount =
    (selectedFamily ? 1 : 0) +
    (hasPriceFilter ? 1 : 0) +
    (sortOption !== 'default' ? 1 : 0);

  const clearFilters = () => {
    setQuery('');
    setSearchScope('all');
    setSelectedGroup('');
    setSelectedFamily('');
    setMinPriceInput('');
    setMaxPriceInput('');
    setSortOption('default');
    setCurrentPage(1);
  };

  // Open the catalog from the home page, optionally scoped to one training day
  const openCatalog = useCallback(
    (day?: number) => {
      if (day) {
        setSelectedDay(day);
        setSelectedGroup('');
        setSelectedFamily('');
        setQuery('');
        setSearchScope('all');
        setMinPriceInput('');
        setMaxPriceInput('');
        setSortOption('default');
        setCurrentPage(1);
      }
      navigateTo('/catalog');
    },
    [navigateTo]
  );

  const handleLogout = async () => {
    clearOfflineCatalog();
    try {
      await fetch('/api/auth/logout', {
        method: 'POST',
        headers: { 'X-Requested-With': 'fetch' },
      });
    } finally {
      setRawProducts([]);
      setCatalogStale(false);
      setCatalogError(null);
      setConfig((prev) =>
        prev ? { ...prev, authenticated: false } : prev
      );
    }
  };

  // Direct PDF download (no print dialog): render pages off-screen, then save a real PDF file
  const startPdfExport = useCallback(async () => {
    if (isPreparingPdf || filteredProducts.length === 0) return;
    setPdfError(null);
    setPdfStage('images');
    setPdfProgress({ loaded: 0, total: 0 });
    setIsPreparingPdf(true);
    setShowPdfLayout(true);
    try {
      await new Promise<void>((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
      });
      const host = pdfHostRef.current;
      if (!host) throw new Error('PDF host is not mounted');

      const uniqueUrls = Array.from(
        new Set(
          filteredProducts
            .map((p) => getProxiedImageUrl(p.imageId, 800))
            .filter((u): u is string => Boolean(u))
        )
      );
      setPdfProgress({ loaded: 0, total: uniqueUrls.length });
      await preloadPdfImages(uniqueUrls, (progress) => setPdfProgress(progress));
      if (document.fonts?.ready) {
        await document.fonts.ready;
      }
      await waitForElementImages(host);

      const pageCount = host.querySelectorAll('.pdf-page').length;
      setPdfStage('pages');
      setPdfProgress({ loaded: 0, total: pageCount });

      const filename = buildPdfFilename(
        activeDay ? `Dream-Catalog-Day-${activeDay.day}` : 'Dream-Catalog'
      );
      await exportElementPagesToPdf(host, filename, (progress) =>
        setPdfProgress(progress)
      );
    } catch (err) {
      console.error('PDF export failed:', err);
      setPdfError('تعذر إنشاء ملف PDF. تحقق من الاتصال وحاول مرة أخرى.');
    } finally {
      setIsPreparingPdf(false);
      setShowPdfLayout(false);
    }
  }, [filteredProducts, isPreparingPdf, activeDay]);

  // Dev-only image crop audit page (blocked in production)
  if (import.meta.env.DEV && pathname === '/dev/images') {
    return <DevImagesPage onBack={() => navigateTo('/', true)} />;
  }

  // Dedicated /install page (accessible without login or live API, shows zero product data)
  if (pathname === '/install' && !isInstalled) {
    return (
      <InstallPage
        isInstallable={isInstallable}
        onInstall={installApp}
        onOpenCatalog={() => navigateTo('/catalog', true)}
      />
    );
  }

  // Bootstrap error
  if (configError && !config) {
    return (
      <div className="min-h-[100dvh] bg-[var(--bg)] flex items-center justify-center p-5">
        <div className="w-full max-w-[420px] bg-[var(--surface)] border border-[var(--border)] rounded-[12px] p-7 text-center">
          <AlertCircle className="w-8 h-8 text-[#842D1B] mx-auto mb-3" strokeWidth={1.6} />
          <h1 className="text-[19px] font-bold text-[var(--text)] mb-2">
            تعذر الاتصال
          </h1>
          <p className="text-[15px] text-[var(--muted)] leading-relaxed mb-5">
            {configError}
          </p>
          <button
            type="button"
            onClick={loadConfig}
            className="min-h-[44px] px-5 rounded-[12px] bg-[var(--accent)] text-white text-[15px] font-bold inline-flex items-center gap-2 cursor-pointer"
          >
            <RotateCw className="w-4 h-4" />
            <span>إعادة المحاولة</span>
          </button>
        </div>
      </div>
    );
  }

  if (!config) {
    return (
      <div className="min-h-[100dvh] bg-[var(--bg)] flex items-center justify-center p-5">
        <div className="flex items-center gap-3 text-[15px] text-[var(--muted)]">
          <Loader2 className="w-5 h-5 animate-spin text-[var(--accent)]" />
          <span>جاري تجهيز الكتالوج...</span>
        </div>
      </div>
    );
  }

  if (config.requiresAccessCode && !config.authenticated) {
    return (
      <AccessGate
        companyName={config.companyName}
        hasLogo={config.hasLogo}
        onSuccess={() => {
          setConfig((prev) => (prev ? { ...prev, authenticated: true } : prev));
        }}
      />
    );
  }

  const companyName = 'كتالوج دريم';

  // First page (home): site explanation, sales rep guide, and training days
  if (pathname !== '/catalog') {
    return (
      <HomePage
        products={rawProducts}
        isLoading={isLoadingCatalog}
        error={catalogError}
        isInstalled={isInstalled}
        onOpenCatalog={openCatalog}
        onOpenInstall={() => navigateTo('/install')}
        onRetry={() => loadCatalog(true)}
      />
    );
  }

  return (
    <div className="min-h-[100dvh] bg-[var(--bg)] text-[var(--text)] flex flex-col overflow-x-clip">
      {/* Accent header block with layered depth and direct PDF download CTA */}
      <header
        className="relative overflow-hidden bg-[var(--accent)] text-white rounded-b-[26px] shadow-[0_14px_34px_-22px_rgba(31,77,63,0.85)]"
        style={{ paddingTop: 'env(safe-area-inset-top)' }}
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-16 -left-14 w-44 h-44 rounded-full bg-white/[0.06]"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-24 -right-12 w-44 h-44 rounded-full bg-white/[0.05]"
        />
        <div className="relative max-w-[1440px] mx-auto px-4 sm:px-6 pt-4 pb-5 space-y-3.5">
          {/* Top row: logo + brand + primary download button */}
          <div className="flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => navigateTo('/')}
              title="الصفحة الرئيسية"
              aria-label="الصفحة الرئيسية"
              className="flex items-center gap-3 min-w-0 text-right rounded-[14px] focus:outline-none focus-visible:ring-2 focus-visible:ring-white/80 cursor-pointer"
            >
              <span className="w-[46px] h-[46px] rounded-[14px] overflow-hidden bg-white p-0.5 shrink-0 flex items-center justify-center shadow-[0_6px_16px_-6px_rgba(0,0,0,0.35)]">
                <img
                  src="/logo.png"
                  alt="كتالوج دريم"
                  className="w-full h-full object-contain"
                />
              </span>
              <span className="min-w-0 block">
                <span className="block text-[21px] sm:text-[23px] font-bold text-white leading-tight truncate">
                  كتالوج دريم
                </span>
                <span className="block text-[12.5px] text-white/75 mt-0.5 truncate">
                  أدوات المطبخ والتقديم
                </span>
              </span>
            </button>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={startPdfExport}
                disabled={filteredProducts.length === 0 || isPreparingPdf || isLoadingCatalog}
                className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3.5 sm:px-4 rounded-[13px] bg-white text-[var(--accent)] text-[14px] sm:text-[15px] font-bold shadow-[0_8px_18px_-8px_rgba(0,0,0,0.5)] hover:bg-[#F2F7F5] active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed transition-all whitespace-nowrap shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-white/80 cursor-pointer"
              >
                {isPreparingPdf ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <FileDown className="w-4 h-4" />
                )}
                <span>تحميل PDF</span>
              </button>

              {config.requiresAccessCode && (
                <button
                  type="button"
                  onClick={handleLogout}
                  title="تسجيل الخروج"
                  aria-label="تسجيل الخروج"
                  className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] rounded-[13px] bg-white/10 border border-white/20 text-white/90 hover:bg-white/20 cursor-pointer"
                >
                  <LogOut className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>

          {/* White Search Bar */}
          <div className="flex items-center gap-2">
            <div className="relative flex-1 min-w-0">
              <Search
                className="w-[18px] h-[18px] text-[var(--muted)] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                strokeWidth={1.75}
              />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="ابحث بالاسم أو الكود"
                aria-label="البحث الذكي بالاسم أو الكود"
                className="w-full h-[50px] pr-11 pl-11 rounded-[14px] bg-white border border-white/30 text-[16px] text-[var(--text)] placeholder:text-[var(--muted)] shadow-[0_10px_24px_-14px_rgba(0,0,0,0.55)] focus:outline-none focus:ring-2 focus:ring-white/80 transition-shadow"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  aria-label="مسح البحث"
                  className="w-11 h-11 rounded-[10px] flex items-center justify-center text-[var(--muted)] hover:text-[var(--text)] absolute left-1 top-1/2 -translate-y-1/2 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={() => setFilterSheetOpen(true)}
              aria-label="السعر والعائلات والترتيب"
              className={`lg:hidden inline-flex items-center justify-center gap-1 min-w-[50px] h-[50px] px-3 rounded-[14px] border text-[14px] font-medium shrink-0 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-white cursor-pointer ${
                activeFilterCount > 0
                  ? 'bg-white border-white text-[var(--accent)] font-bold'
                  : 'bg-white/10 border-white/30 text-white hover:bg-white/20'
              }`}
            >
              <SlidersHorizontal className="w-5 h-5" />
              {activeFilterCount > 0 && (
                <span className="text-[12px] font-bold tabular-nums">{activeFilterCount}</span>
              )}
            </button>
          </div>

          {/* Quick catalog stats */}
          {rawProducts.length > 0 && (
            <div className="flex items-center gap-2 text-[12px] text-white/90 tabular-nums">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 border border-white/15 px-3 py-1">
                <Package className="w-3.5 h-3.5" />
                {filteredProducts.length} صنف
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 border border-white/15 px-3 py-1">
                <Layers className="w-3.5 h-3.5" />
                {groupOptions.length} مجموعة
              </span>
            </div>
          )}
        </div>
      </header>

      {/* Horizontal row of white circles showing the first product image of each group */}
      {groupOptions.length > 0 && (
        <div className="bg-[var(--bg)] border-b border-[var(--border)]">
          <nav
            aria-label="المجموعات"
            className="max-w-[1440px] mx-auto px-4 sm:px-6 pt-4 pb-3.5 flex items-start gap-3.5 overflow-x-auto no-scrollbar"
          >
            <GroupCircle
              label="الكل"
              isAll
              active={selectedGroup === ''}
              onClick={() => {
                setSelectedGroup('');
                setSelectedFamily('');
              }}
            />

            {groupOptions.map((grp) => (
              <GroupCircle
                key={grp.name}
                label={grp.name}
                imageId={grp.firstImageId}
                productCode={grp.firstProductCode}
                active={selectedGroup === grp.name}
                onClick={() => {
                  setSelectedGroup(grp.name);
                  setSelectedFamily('');
                }}
              />
            ))}
          </nav>
        </div>
      )}

      {/* Main Content */}
      <main
        ref={gridTopRef}
        className="flex-1 w-full max-w-[1440px] mx-auto px-4 sm:px-6 py-5 sm:py-7 scroll-mt-4"
        style={{ paddingBottom: 'max(28px, env(safe-area-inset-bottom))' }}
      >
        {/* Active training day scope banner */}
        {activeDay && (
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-[16px] bg-[#F1F6F3] border border-[#CFE0D8]">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="w-9 h-9 rounded-[11px] bg-[var(--accent)] text-white text-[14px] font-bold flex items-center justify-center shrink-0 tabular-nums">
                {activeDay.day}
              </span>
              <div className="min-w-0">
                <p className="text-[14px] font-bold text-[var(--text)] leading-snug">
                  اليوم التدريبي {activeDay.day} من {trainingDays.length}
                </p>
                <p className="text-[12.5px] text-[var(--muted)] mt-0.5 tabular-nums">
                  {activeDay.productCount} صنف · {activeDay.groups.length} مجموعة
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setSelectedDay(null);
                setSelectedGroup('');
                setSelectedFamily('');
              }}
              className="min-h-[38px] px-3.5 rounded-[11px] bg-white border border-[var(--border)] text-[13px] font-medium text-[var(--text)] hover:bg-[var(--bg)] cursor-pointer"
            >
              عرض كل الكتالوج
            </button>
          </div>
        )}

        {/* Small dismissible install banner (remembered in localStorage) */}
        {!isInstalled && !bannerDismissed && (
          <div className="mb-4 flex items-center justify-between gap-2.5 px-3 py-2.5 sm:px-3.5 sm:py-3 rounded-[16px] bg-[var(--surface)] border border-[var(--border)] shadow-[0_1px_2px_rgba(31,36,33,0.04)]">
            <div className="flex items-center gap-2.5 min-w-0">
              <img
                src="/logo.png"
                alt="مندوب دريم"
                className="w-8 h-8 sm:w-9 sm:h-9 rounded-[9px] bg-white border border-[var(--border)] p-0.5 object-contain shrink-0"
              />
              <span className="text-[13px] sm:text-[14px] leading-snug text-[var(--text)]">
                ثبّت «مندوب دريم» على شاشة موبايلك
              </span>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => navigateTo('/install')}
                className="inline-flex items-center gap-1 min-h-[40px] px-3 rounded-[10px] bg-[var(--accent)] text-white text-[13px] font-bold hover:opacity-95 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>تثبيت</span>
              </button>
              <button
                type="button"
                onClick={dismissInstallBanner}
                aria-label="إخفاء رسالة التثبيت"
                className="w-[44px] h-[44px] rounded-[8px] flex items-center justify-center text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--bg)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
        {(!isOnline || catalogStale) && rawProducts.length > 0 && (
          <div className="mb-4 flex items-center justify-between gap-3 px-4 py-3 rounded-[12px] bg-[var(--surface)] border border-[var(--border)] text-[14px] text-[var(--text)]">
            <div className="flex items-center gap-2">
              <WifiOff className="w-4 h-4 text-[var(--muted)] shrink-0" />
              <span>
                {!isOnline
                  ? 'لا يوجد اتصال بالإنترنت حالياً — يرجى الاتصال لجلب أحدث الأسعار.'
                  : 'تعذر جلب التحديث الأخير من Google Sheet مؤقتاً — يتم عرض آخر نسخة محمّلة.'}
              </span>
            </div>
            {isOnline && (
              <button
                type="button"
                onClick={() => loadCatalog(true)}
                className="text-[14px] font-medium text-[var(--text)] underline shrink-0 cursor-pointer"
              >
                تحديث الآن
              </button>
            )}
          </div>
        )}

        {driveSharingWarning && (
          <div className="mb-4 px-4 py-3 rounded-[12px] bg-[#FCF4EE] border border-[#EBD4C4] text-[14px] text-[#7A3A1E] leading-relaxed">
            قد لا يكون مجلد صور Google Drive مشاركاً للعامة حاليًا. يُرجى التأكد من مشاركة المجلد بصلاحية العرض للجميع لتظهر الصور.
          </div>
        )}

        <div className="flex items-start gap-7">
          {/* Desktop side column: Smart Price + Family filter + Sort */}
          <aside className="hidden lg:block w-[248px] shrink-0 sticky top-5 max-h-[calc(100dvh-40px)] overflow-y-auto bg-[var(--surface)] border border-[var(--border)] rounded-[16px] p-4 shadow-[0_1px_2px_rgba(31,36,33,0.04)]">
            <FilterControls
              familyOptions={familyOptions}
              totalInScope={totalInSelectedGroup}
              selectedFamily={selectedFamily}
              onSelectFamily={setSelectedFamily}
              sortOption={sortOption}
              onSelectSort={setSortOption}
              minPriceInput={minPriceInput}
              maxPriceInput={maxPriceInput}
              onChangeMinPrice={setMinPriceInput}
              onChangeMaxPrice={setMaxPriceInput}
              onApplyPricePreset={(min, max) => {
                setMinPriceInput(min);
                setMaxPriceInput(max);
              }}
              availablePriceBounds={availablePriceBounds}
            />
          </aside>

          {/* Grid column */}
          <section className="flex-1 min-w-0">
            {/* Result Count + Active Price Indicator */}
            <div className="flex flex-wrap items-center justify-between gap-2 mb-4 text-[13px] text-[var(--muted)]">
              <div className="flex flex-wrap items-center gap-2 tabular-nums">
                <span className="inline-flex items-center gap-1 h-8 px-3 rounded-full bg-[var(--surface)] border border-[var(--border)] text-[var(--text)]">
                  <strong className="font-bold">
                    {filteredProducts.length}
                  </strong>{' '}
                  صنف
                </span>
                {filteredProducts.length > 0 && totalPages > 1 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>
                      صفحة <strong className="font-bold text-[var(--text)]">{safePage}</strong> من{' '}
                      {totalPages}
                    </span>
                  </>
                )}
                {hasPriceFilter && (
                  <>
                    <span aria-hidden="true">·</span>
                    <button
                      type="button"
                      onClick={() => {
                        setMinPriceInput('');
                        setMaxPriceInput('');
                      }}
                      className="inline-flex items-center gap-1 text-[var(--text)] font-medium hover:opacity-75 cursor-pointer"
                    >
                      <span>
                        السعر:{' '}
                        {numericPriceFilter.min !== null && numericPriceFilter.max !== null
                          ? `${numericPriceFilter.min} – ${numericPriceFilter.max}`
                          : numericPriceFilter.min !== null
                          ? `من ${numericPriceFilter.min}`
                          : `حتى ${numericPriceFilter.max}`}{' '}
                        ج.م
                      </span>
                      <X className="w-3 h-3" />
                    </button>
                  </>
                )}
                {parsedQuery.priceLabel && !hasPriceFilter && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="text-[var(--text)] font-medium">
                      {parsedQuery.priceLabel}
                    </span>
                  </>
                )}
                {usedFuzzy && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>نتائج قريبة</span>
                  </>
                )}
                {hasFilters && (
                  <>
                    <span aria-hidden="true">·</span>
                    <button
                      type="button"
                      onClick={clearFilters}
                      className="text-[var(--text)] underline cursor-pointer"
                    >
                      مسح الفلاتر
                    </button>
                  </>
                )}
              </div>

              <button
                type="button"
                onClick={() => loadCatalog(true)}
                disabled={isLoadingCatalog}
                aria-label="تحديث الآن"
                title="تحديث الآن"
                className="inline-flex items-center justify-center gap-1.5 min-h-[40px] min-w-[40px] px-2.5 sm:px-3 rounded-full bg-[var(--surface)] border border-[var(--border)] text-[13px] text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--bg)] disabled:opacity-45 transition-colors cursor-pointer"
              >
                <RotateCw
                  className={`w-4 h-4 sm:w-3.5 sm:h-3.5 ${isLoadingCatalog ? 'animate-spin' : ''}`}
                />
                <span className="hidden sm:inline">تحديث الآن</span>
              </button>
            </div>

            {/* Single compact text row when exact code/model matches an imageless product (never in PDF) */}
            {noImageMatch && (
              <div className="mb-3 px-4 py-3 rounded-[12px] bg-[var(--surface)] border border-[var(--border)] flex flex-wrap items-center justify-between gap-2 text-[14px]">
                <div className="min-w-0">
                  <div className="font-medium text-[var(--text)]">
                    <BdiText text={noImageMatch.displayName || noImageMatch.name} />
                  </div>
                  <div className="text-[12px] text-[var(--muted)] flex flex-wrap items-center gap-1.5 mt-0.5 tabular-nums">
                    <bdi dir="ltr">{noImageMatch.code}</bdi>
                    {noImageMatch.model && (
                      <>
                        <span aria-hidden="true">·</span>
                        <bdi dir="ltr">{noImageMatch.model}</bdi>
                      </>
                    )}
                    <span aria-hidden="true">·</span>
                    <span>الصورة غير متاحة حاليًا</span>
                  </div>
                </div>
                <span className="font-bold text-[var(--accent)] text-[17px] tabular-nums shrink-0">
                  <bdi dir="ltr">
                    {formatPriceEgp(noImageMatch.price).replace(' ج.م', '')}
                  </bdi>{' '}
                  <span className="text-[12px] font-medium">ج.م</span>
                </span>
              </div>
            )}

            {/* Loading Skeletons */}
            {isLoadingCatalog && rawProducts.length === 0 ? (
              <div className="grid grid-cols-2 md:grid-cols-3 min-[1200px]:grid-cols-4 gap-3 sm:gap-4">
                {Array.from({ length: 8 }).map((_, i) => (
                  <div
                    key={i}
                    className="bg-[var(--surface)] border border-[var(--border)] rounded-[16px] overflow-hidden"
                  >
                    <div className="w-full aspect-[87/74.5] bg-[#F2EEE7] animate-pulse border-b border-[#F3EFE8]" />
                    <div className="p-3.5 space-y-2">
                      <div className="h-3 w-16 bg-[#F2EEE7] rounded animate-pulse" />
                      <div className="h-4 w-full bg-[#F2EEE7] rounded animate-pulse" />
                      <div className="h-4 w-2/3 bg-[#F2EEE7] rounded animate-pulse" />
                      <div className="h-3 w-20 bg-[#F2EEE7] rounded animate-pulse" />
                      <div className="h-5 w-16 bg-[#EAE4DA] rounded animate-pulse" />
                    </div>
                  </div>
                ))}
              </div>
            ) : sheetUnconfigured && rawProducts.length === 0 ? (
              /* Calm waiting-for-connection state (no errors logged, no old fallback data shown) */
              <div className="bg-[var(--surface)] border border-[var(--border)] rounded-[16px] p-8 sm:p-12 text-center max-w-[500px] mx-auto my-6">
                <div className="w-12 h-12 rounded-[12px] bg-[var(--bg)] border border-[var(--border)] flex items-center justify-center mx-auto mb-4">
                  <RotateCw className="w-5 h-5 text-[var(--accent)]" strokeWidth={1.7} />
                </div>
                <h2 className="text-[19px] font-bold text-[var(--text)] mb-2">
                  في انتظار ربط Google Sheet
                </h2>
                <p className="text-[15px] text-[var(--muted)] leading-relaxed mb-6">
                  أضف <bdi dir="ltr" className="font-medium text-[var(--text)]">SHEET_ID</bdi> (و{' '}
                  <bdi dir="ltr" className="font-medium text-[var(--text)]">SHEET_GID</bdi> اختيارياً) في
                  متغيرات البيئة، وتأكد أن الشيت متاح للعرض، ثم اضغط للتحقق لتظهر بياناتك مباشرة بدون أي بيانات قديمة.
                </p>
                <button
                  type="button"
                  onClick={loadConfig}
                  className="min-h-[44px] px-6 rounded-[12px] bg-[var(--accent)] text-white text-[15px] font-bold inline-flex items-center gap-2 hover:opacity-95 cursor-pointer"
                >
                  <RotateCw className="w-4 h-4" />
                  <span>تحقق من الربط الآن</span>
                </button>
              </div>
            ) : catalogError && rawProducts.length === 0 ? (
              /* Arabic error with retry */
              <div className="bg-[var(--surface)] border border-[var(--border)] rounded-[12px] p-8 sm:p-12 text-center max-w-[480px] mx-auto my-8">
                <AlertCircle className="w-8 h-8 text-[#842D1B] mx-auto mb-3" strokeWidth={1.6} />
                <h2 className="text-[18px] font-bold text-[var(--text)] mb-2">
                  تعذر تحميل الكتالوج
                </h2>
                <p className="text-[15px] text-[var(--muted)] leading-relaxed mb-6">
                  {catalogError}
                </p>
                <button
                  type="button"
                  onClick={() => loadCatalog(true)}
                  className="min-h-[44px] px-6 rounded-[12px] bg-[var(--accent)] text-white text-[15px] font-bold inline-flex items-center gap-2 cursor-pointer"
                >
                  <RotateCw className="w-4 h-4" />
                  <span>إعادة المحاولة</span>
                </button>
              </div>
            ) : filteredProducts.length === 0 ? (
              /* Empty state exact copy */
              <div className="bg-[var(--surface)] border border-[var(--border)] rounded-[12px] px-6 py-16 text-center">
                <h2 className="text-[18px] font-bold text-[var(--text)] mb-2">
                  مفيش صنف بالمواصفات دي
                </h2>
                <p className="text-[15px] text-[var(--muted)] mb-6 max-w-[380px] mx-auto">
                  جرّب تكتب جزء من الاسم أو الكود أو استخدم فلتر السعر
                </p>
                {hasFilters && (
                  <button
                    type="button"
                    onClick={clearFilters}
                    className="min-h-[44px] px-5 rounded-[12px] border border-[var(--border)] bg-[var(--surface)] text-[15px] font-medium text-[var(--text)] hover:bg-[var(--bg)] cursor-pointer"
                  >
                    عرض كل الأصناف
                  </button>
                )}
              </div>
            ) : (
              <>
                {/* 2 columns on phone, 3 on tablet, 4 from 1200px on desktop — current page only */}
                <div className="grid grid-cols-2 md:grid-cols-3 min-[1200px]:grid-cols-4 gap-3 sm:gap-4">
                  {paginatedProducts.map((product, index) => {
                    const shownName = product.displayName || product.name;
                    const priceNumeric = formatPriceEgp(product.price).replace(' ج.م', '');
                    return (
                      <button
                        key={product.code}
                        type="button"
                        onClick={() => openProductDetails(product)}
                        className="group text-right bg-[var(--surface)] border border-[var(--border)] hover:border-[#C9D6CF] rounded-[16px] overflow-hidden flex flex-col h-full shadow-[0_1px_2px_rgba(31,36,33,0.04)] hover:shadow-[0_16px_32px_-20px_rgba(31,77,63,0.5)] hover:-translate-y-0.5 transition-all duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] cursor-pointer"
                      >
                        <div className="relative w-full shrink-0 overflow-hidden bg-white border-b border-[#F3EFE8]">
                          <ProductImage
                            imageId={product.imageId}
                            productCode={product.code}
                            alt={shownName}
                            size={800}
                            variant="card"
                            eager={index < 4}
                            highPriority={index < 2}
                            onLoadSuccess={handleImageLoadSuccess}
                            onFinalError={handleImageFinalError}
                          />
                        </div>

                        <div className="flex-1 w-full p-3 sm:p-3.5 flex flex-col">
                          {product.family && (
                            <span className="text-[11px] font-medium text-[var(--accent)]/80 truncate mb-1">
                              {product.family}
                            </span>
                          )}

                          <h3 className="text-[15px] font-medium text-[var(--text)] leading-[1.4] line-clamp-2 min-h-[2.8em]">
                            <BdiText text={shownName} />
                          </h3>

                          <p className="text-[12px] text-[var(--muted)] tabular-nums truncate mt-1">
                            <bdi dir="ltr">{product.code}</bdi>
                            {product.model && (
                              <>
                                <span aria-hidden="true"> · </span>
                                <bdi dir="ltr">{product.model}</bdi>
                              </>
                            )}
                          </p>

                          <div className="mt-auto pt-2.5 flex items-end justify-between gap-1.5">
                            <p className="text-[18px] sm:text-[19px] font-bold text-[var(--accent)] tabular-nums leading-none">
                              <bdi dir="ltr">{priceNumeric}</bdi>{' '}
                              <span className="text-[12px] font-medium">ج.م</span>
                            </p>
                            <span className="w-7 h-7 rounded-full bg-[#F1F6F3] text-[var(--accent)] flex items-center justify-center shrink-0 transition-colors duration-200 group-hover:bg-[var(--accent)] group-hover:text-white">
                              <ChevronLeft className="w-4 h-4" />
                            </span>
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Numbered Pagination (24 items per page) */}
                <Pagination
                  currentPage={safePage}
                  totalPages={totalPages}
                  totalItems={filteredProducts.length}
                  pageSize={PAGE_SIZE}
                  onPageChange={handlePageChange}
                />
              </>
            )}
          </section>
        </div>
      </main>

      {/* Off-screen PDF page layout (ALL matching products): cover, index, then product pages */}
      {showPdfLayout && (
        <div
          ref={pdfHostRef}
          aria-hidden="true"
          className="fixed left-0 top-0 pointer-events-none select-none"
          style={{ zIndex: -1, width: '108mm' }}
        >
          <PrintCatalog
            companyName={companyName}
            scopeLabel={
              activeDay ? `اليوم التدريبي ${activeDay.day} من ${trainingDays.length}` : undefined
            }
            selectedGroup={selectedGroup}
            selectedFamily={selectedFamily}
            query={query}
            monthYear={formatArabicMonthYear()}
            printDate={formatArabicDate()}
            products={filteredProducts}
          />
        </div>
      )}

      {/* Smart Price, Family & Sort Bottom Sheet (mobile) */}
      <FilterBottomSheet
        open={filterSheetOpen}
        onClose={() => setFilterSheetOpen(false)}
        onClear={() => {
          setSelectedFamily('');
          setMinPriceInput('');
          setMaxPriceInput('');
          setSortOption('default');
        }}
        resultCount={filteredProducts.length}
        familyOptions={familyOptions}
        totalInScope={totalInSelectedGroup}
        selectedFamily={selectedFamily}
        onSelectFamily={setSelectedFamily}
        sortOption={sortOption}
        onSelectSort={setSortOption}
        minPriceInput={minPriceInput}
        maxPriceInput={maxPriceInput}
        onChangeMinPrice={setMinPriceInput}
        onChangeMaxPrice={setMaxPriceInput}
        onApplyPricePreset={(min, max) => {
          setMinPriceInput(min);
          setMaxPriceInput(max);
        }}
        availablePriceBounds={availablePriceBounds}
      />

      {/* Direct PDF export progress / error overlay */}
      {isPreparingPdf && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1F2421]/55 p-4">
          <div className="w-full max-w-[360px] bg-[var(--surface)] border border-[var(--border)] rounded-[18px] p-6 text-center shadow-[0_24px_60px_-24px_rgba(0,0,0,0.5)]">
            <div className="w-12 h-12 rounded-full bg-[#F1F6F3] flex items-center justify-center mx-auto mb-3.5">
              <Loader2 className="w-6 h-6 animate-spin text-[var(--accent)]" />
            </div>
            <p className="text-[16px] font-bold text-[var(--text)] mb-1">
              {pdfStage === 'images'
                ? 'جاري تجهيز صور الكتالوج...'
                : 'جاري إنشاء ملف PDF...'}
            </p>
            <p className="text-[13px] text-[var(--muted)] mb-4 leading-relaxed">
              {pdfStage === 'images'
                ? 'نحمّل صور المنتجات أولاً لضمان ظهورها كاملة في الملف.'
                : 'نحوّل صفحات الكتالوج إلى ملف PDF جاهز للتحميل مباشرة.'}
            </p>
            <p className="text-[14px] text-[var(--muted)] tabular-nums mb-3">
              {pdfProgress.loaded} / {pdfProgress.total}
            </p>
            <div className="w-full h-1.5 bg-[var(--border)] rounded-full overflow-hidden">
              <div
                className="h-full bg-[var(--accent)] rounded-full transition-all duration-150"
                style={{
                  width: `${
                    pdfProgress.total > 0
                      ? Math.round((pdfProgress.loaded / pdfProgress.total) * 100)
                      : 0
                  }%`,
                }}
              />
            </div>
          </div>
        </div>
      )}

      {pdfError && !isPreparingPdf && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1F2421]/55 p-4">
          <div className="w-full max-w-[360px] bg-[var(--surface)] border border-[var(--border)] rounded-[18px] p-6 text-center shadow-[0_24px_60px_-24px_rgba(0,0,0,0.5)]">
            <div className="w-12 h-12 rounded-full bg-[#FCF1EC] flex items-center justify-center mx-auto mb-3.5">
              <AlertCircle className="w-6 h-6 text-[#842D1B]" strokeWidth={1.7} />
            </div>
            <p className="text-[16px] font-bold text-[var(--text)] mb-1.5">
              تعذر إنشاء ملف PDF
            </p>
            <p className="text-[14px] text-[var(--muted)] leading-relaxed mb-5">
              {pdfError}
            </p>
            <button
              type="button"
              onClick={() => setPdfError(null)}
              className="min-h-[44px] px-6 rounded-[12px] bg-[var(--accent)] text-white text-[15px] font-bold hover:opacity-95 cursor-pointer"
            >
              حسناً
            </button>
          </div>
        </div>
      )}

      {/* Full-screen mobile / dialog desktop Product Details */}
      <ZoomModal product={selectedProduct} onClose={closeProductDetails} />
    </div>
  );
}
