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
  Share2,
  Check,
  Home,
} from 'lucide-react';
import type {
  CatalogResponse,
  NoImageMatch,
  Product,
  PublicConfigResponse,
  SortOption,
} from './types/catalog.ts';
import { getDriveThumbnailUrl } from './lib/drive.ts';
import {
  buildSearchIndex,
  searchProducts,
  sortProducts,
} from './lib/search.ts';
import { formatPriceEgp, normalizeModelKey } from './lib/text.ts';
import {
  clearOfflineCatalog,
  readOfflineCatalog,
  saveOfflineCatalog,
  useOnlineStatus,
  usePWAInstall,
} from './lib/offlineCache.ts';
import { applyTheme, readSavedTheme, type ThemeId } from './lib/themes.ts';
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
import { ThemePicker } from './components/ThemePicker.tsx';
import { LandingPage } from './components/LandingPage.tsx';

const PAGE_SIZE = 24; // Multiple of 2, 3, and 4 columns for even rows on phone, tablet & desktop
const PDF_WARNING_THRESHOLD = 150;
const PDF_PRELOAD_TIMEOUT_MS = 20_000;
const IMAGE_FAILURE_ALERT_RATIO = 0.2;
const IMAGE_FAILURE_MIN_ATTEMPTS = 4;

function readInitialUrlState() {
  const params = new URLSearchParams(window.location.search);
  const sortRaw = params.get('sort') || 'default';
  const validSort: SortOption =
    sortRaw === 'price-asc' ||
    sortRaw === 'price-desc' ||
    sortRaw === 'name-asc'
      ? sortRaw
      : 'default';

  const pageRaw = Number.parseInt(params.get('page') || '1', 10);
  const validPage = Number.isFinite(pageRaw) && pageRaw >= 1 ? pageRaw : 1;

  const q = params.get('q') || '';
  const group = params.get('group') || '';
  const family = params.get('family') || '';
  const view = params.get('view') || '';

  // Jump straight to catalog when opening a shared filtered/paged link
  const startInCatalog =
    view === 'catalog' || Boolean(q || group || family || validPage > 1 || validSort !== 'default');

  return {
    q,
    group,
    family,
    sort: validSort,
    page: validPage,
    startInCatalog,
  };
}

function formatShortArabicDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat('ar-EG', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  }).format(date);
}

function formatIsoDateForFilename(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export default function App() {
  const initialUrl = useMemo(() => readInitialUrlState(), []);
  const isOnline = useOnlineStatus();
  const { isInstallable, install: installApp } = usePWAInstall();

  // Live theme switcher persisted in localStorage
  const [theme, setTheme] = useState<ThemeId>(() => readSavedTheme());
  useEffect(() => {
    applyTheme(theme);
  }, [theme]);

  // View toggle: Landing Page <-> Paginated Catalog
  const [view, setView] = useState<'landing' | 'catalog'>(
    initialUrl.startInCatalog ? 'catalog' : 'landing'
  );
  const pendingFocusSearchRef = useRef(false);

  // Auth & config bootstrap
  const [config, setConfig] = useState<PublicConfigResponse | null>(null);
  const [configError, setConfigError] = useState<string | null>(null);

  // Server catalog data (STRICTLY image-bearing products returned from server)
  const [rawProducts, setRawProducts] = useState<Product[]>([]);
  const [lastUpdated, setLastUpdated] = useState<string>('');
  const [isLoadingCatalog, setIsLoadingCatalog] = useState(false);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [usingOfflineCache, setUsingOfflineCache] = useState(false);

  // Runtime image health tracking
  const [loadedCodes, setLoadedCodes] = useState<Set<string>>(() => new Set());
  const [failedCodes, setFailedCodes] = useState<Set<string>>(() => new Set());

  // URL-synced filters, search, and page
  const [query, setQuery] = useState(initialUrl.q);
  const [selectedGroup, setSelectedGroup] = useState(initialUrl.group);
  const [selectedFamily, setSelectedFamily] = useState(initialUrl.family);
  const [sortOption, setSortOption] = useState<SortOption>(initialUrl.sort);
  const [currentPage, setCurrentPage] = useState(initialUrl.page);

  // Optional single compact exact-match row for imageless product
  const [noImageMatch, setNoImageMatch] = useState<NoImageMatch | null>(null);

  // Modals & PDF state
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [filterSheetOpen, setFilterSheetOpen] = useState(false);
  const [showLargePdfWarning, setShowLargePdfWarning] = useState(false);
  const [isPreparingPdf, setIsPreparingPdf] = useState(false);
  const [showPrintLayout, setShowPrintLayout] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [pdfProgress, setPdfProgress] = useState<{ loaded: number; total: number }>({
    loaded: 0,
    total: 0,
  });

  const searchInputRef = useRef<HTMLInputElement>(null);
  const gridTopRef = useRef<HTMLDivElement>(null);
  const originalTitleRef = useRef<string>(document.title);
  const filtersInitializedRef = useRef(false);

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

  const loadConfig = useCallback(async () => {
    setConfigError(null);
    try {
      const res = await fetch('/api/config', { cache: 'no-store' });
      if (!res.ok) throw new Error('تعذر الاتصال بخادم الكتالوج.');
      const data = (await res.json()) as PublicConfigResponse;
      setConfig(data);
    } catch {
      const cached = readOfflineCatalog();
      if (cached) {
        setConfig({
          companyName: cached.companyName,
          requiresAccessCode: false,
          authenticated: true,
          hasLogo: false,
        });
        setRawProducts(cached.products);
        setLastUpdated(cached.lastUpdated);
        setUsingOfflineCache(true);
      } else {
        setConfigError('تعذر الاتصال بالخادم. تحقق من اتصال الإنترنت وحاول مرة أخرى.');
      }
    }
  }, []);

  const loadCatalog = useCallback(async () => {
    setIsLoadingCatalog(true);
    setCatalogError(null);
    try {
      const res = await fetch('/api/catalog', { cache: 'no-store' });
      if (res.status === 401) {
        clearOfflineCatalog();
        setRawProducts([]);
        setUsingOfflineCache(false);
        setConfig((prev) =>
          prev ? { ...prev, requiresAccessCode: true, authenticated: false } : prev
        );
        return;
      }
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(
          body.error || 'تعذر تحميل بيانات الكتالوج حالياً. يرجى المحاولة مرة أخرى.'
        );
      }
      const data = (await res.json()) as CatalogResponse;
      setRawProducts(data.products);
      setLastUpdated(data.lastUpdated);
      setUsingOfflineCache(false);
      setLoadedCodes(new Set());
      setFailedCodes(new Set());
      saveOfflineCatalog(data);
      setConfig((prev) =>
        prev ? { ...prev, companyName: data.companyName } : prev
      );
    } catch (err) {
      const cached = readOfflineCatalog();
      if (cached && cached.products.length > 0) {
        setRawProducts((prev) => (prev.length > 0 ? prev : cached.products));
        setLastUpdated((prev) => prev || cached.lastUpdated);
        setUsingOfflineCache(true);
      } else {
        setCatalogError(
          err instanceof Error && err.message
            ? err.message
            : 'تعذر تحميل بيانات الكتالوج حالياً. يرجى المحاولة مرة أخرى.'
        );
      }
    } finally {
      setIsLoadingCatalog(false);
    }
  }, []);

  useEffect(() => {
    loadConfig();
  }, [loadConfig]);

  // Only fetch catalog data once the user enters the catalog AND passes auth if required
  useEffect(() => {
    if (
      view === 'catalog' &&
      config &&
      (!config.requiresAccessCode || config.authenticated) &&
      rawProducts.length === 0
    ) {
      loadCatalog();
    }
  }, [view, config?.requiresAccessCode, config?.authenticated, rawProducts.length, loadCatalog]);

  // Focus search input when arriving from "ابحث بالاسم أو الكود" on landing page
  useEffect(() => {
    if (view === 'catalog' && pendingFocusSearchRef.current) {
      pendingFocusSearchRef.current = false;
      window.setTimeout(() => {
        searchInputRef.current?.focus();
      }, 120);
    }
  }, [view]);

  // Keep view, search, group, family, sort, and page synchronized in URL
  useEffect(() => {
    const params = new URLSearchParams();
    if (view === 'catalog') {
      if (query.trim()) params.set('q', query.trim());
      if (selectedGroup) params.set('group', selectedGroup);
      if (selectedFamily) params.set('family', selectedFamily);
      if (sortOption !== 'default') params.set('sort', sortOption);
      if (currentPage > 1) params.set('page', String(currentPage));
      if (params.toString() === '') params.set('view', 'catalog');
    }
    const qs = params.toString();
    const nextUrl = `${window.location.pathname}${qs ? `?${qs}` : ''}`;
    window.history.replaceState(null, '', nextUrl);
  }, [view, query, selectedGroup, selectedFamily, sortOption, currentPage]);

  // Reset to page 1 whenever search, group, family, or sort changes (after initial mount)
  useEffect(() => {
    if (!filtersInitializedRef.current) {
      filtersInitializedRef.current = true;
      return;
    }
    setCurrentPage(1);
  }, [query, selectedGroup, selectedFamily, sortOption]);

  // Restore document.title & hide print-only DOM after print closes
  useEffect(() => {
    const handleAfterPrint = () => {
      document.title = originalTitleRef.current;
      setIsPreparingPdf(false);
      setShowPrintLayout(false);
    };
    window.addEventListener('afterprint', handleAfterPrint);
    return () => window.removeEventListener('afterprint', handleAfterPrint);
  }, []);

  const visibleProducts = useMemo(() => {
    if (driveSharingWarning || failedCodes.size === 0) {
      return rawProducts;
    }
    return rawProducts.filter((p) => !failedCodes.has(p.code));
  }, [rawProducts, failedCodes, driveSharingWarning]);

  const searchIndex = useMemo(
    () => buildSearchIndex(visibleProducts),
    [visibleProducts]
  );

  const groupOptions = useMemo<FacetOption[]>(() => {
    const counts = new Map<string, number>();
    for (const p of visibleProducts) {
      if (!p.group) continue;
      counts.set(p.group, (counts.get(p.group) ?? 0) + 1);
    }
    return Array.from(counts.entries()).map(([name, count]) => ({ name, count }));
  }, [visibleProducts]);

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
    for (const p of visibleProducts) {
      if (selectedGroup && p.group !== selectedGroup) continue;
      if (!p.family) continue;
      counts.set(p.family, (counts.get(p.family) ?? 0) + 1);
    }
    return Array.from(counts.entries()).map(([name, count]) => ({ name, count }));
  }, [visibleProducts, selectedGroup]);

  const totalInSelectedGroup = useMemo(() => {
    if (!selectedGroup) return visibleProducts.length;
    return visibleProducts.filter((p) => p.group === selectedGroup).length;
  }, [visibleProducts, selectedGroup]);

  useEffect(() => {
    if (
      selectedFamily &&
      familyOptions.length > 0 &&
      !familyOptions.some((f) => f.name === selectedFamily)
    ) {
      setSelectedFamily('');
    }
  }, [selectedFamily, familyOptions]);

  // Global smart search across all products + sort
  const { filteredProducts, parsedQuery, usedFuzzy } = useMemo(() => {
    const scopedIndex = searchIndex.filter((entry) => {
      if (selectedGroup && entry.product.group !== selectedGroup) return false;
      if (selectedFamily && entry.product.family !== selectedFamily) return false;
      return true;
    });

    const { items, parsed, usedFuzzy: fuzzy } = searchProducts(scopedIndex, query);
    const sorted = sortProducts(items, sortOption);

    return {
      filteredProducts: sorted,
      parsedQuery: parsed,
      usedFuzzy: fuzzy,
    };
  }, [searchIndex, selectedGroup, selectedFamily, query, sortOption]);

  // True numbered pagination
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

  // Optional exact code/model lookup for products without an image
  useEffect(() => {
    if (view !== 'catalog') return;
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
        // Ignore aborted or offline lookup
      }
    }, 220);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [view, query, rawProducts]);

  const hasFilters = Boolean(query.trim() || selectedGroup || selectedFamily);
  const activeFilterCount =
    (selectedFamily ? 1 : 0) + (sortOption !== 'default' ? 1 : 0);

  const clearFilters = () => {
    setQuery('');
    setSelectedGroup('');
    setSelectedFamily('');
    setSortOption('default');
    setCurrentPage(1);
  };

  const handleCopyShareLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  const handleLogout = async () => {
    clearOfflineCatalog();
    try {
      await fetch('/api/auth/logout', {
        method: 'POST',
        headers: { 'X-Requested-With': 'fetch' },
      });
    } finally {
      setRawProducts([]);
      setUsingOfflineCache(false);
      setConfig((prev) =>
        prev ? { ...prev, authenticated: false } : prev
      );
    }
  };

  const handleEnterCatalog = (options?: { focusSearch?: boolean }) => {
    if (options?.focusSearch) {
      pendingFocusSearchRef.current = true;
    }
    setView('catalog');
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  // PDF Export always includes EVERY matching product across all pages
  const startPdfExport = useCallback(async () => {
    setShowLargePdfWarning(false);

    const exportList = filteredProducts;
    if (exportList.length === 0) return;

    const uniqueUrls = Array.from(
      new Set(
        exportList
          .map((p) => getDriveThumbnailUrl(p.imageId, 400))
          .filter((u): u is string => Boolean(u))
      )
    );

    setIsPreparingPdf(true);
    setShowPrintLayout(true);
    setPdfProgress({ loaded: 0, total: uniqueUrls.length });

    await new Promise<void>((resolve) => {
      if (uniqueUrls.length === 0) {
        resolve();
        return;
      }
      let finished = false;
      let loadedCount = 0;

      const done = () => {
        if (finished) return;
        finished = true;
        window.clearTimeout(timeoutId);
        resolve();
      };

      const timeoutId = window.setTimeout(done, PDF_PRELOAD_TIMEOUT_MS);

      for (const url of uniqueUrls) {
        const img = new Image();
        img.referrerPolicy = 'no-referrer';
        const onComplete = () => {
          loadedCount += 1;
          if (!finished) {
            setPdfProgress({ loaded: loadedCount, total: uniqueUrls.length });
          }
          if (loadedCount >= uniqueUrls.length) done();
        };
        img.onload = onComplete;
        img.onerror = onComplete;
        img.src = url;
      }
    });

    const companyName = config?.companyName || 'كتالوج المنتجات';
    const datePart = formatIsoDateForFilename();
    originalTitleRef.current = document.title;
    document.title = [companyName, selectedGroup, datePart]
      .filter(Boolean)
      .join(' - ');

    requestAnimationFrame(() => {
      window.setTimeout(() => {
        window.print();
        window.setTimeout(() => {
          document.title = originalTitleRef.current;
          setIsPreparingPdf(false);
        }, 600);
      }, 150);
    });
  }, [filteredProducts, config?.companyName, selectedGroup]);

  const handlePdfClick = () => {
    if (filteredProducts.length === 0 || isPreparingPdf) return;
    if (filteredProducts.length > PDF_WARNING_THRESHOLD) {
      setShowLargePdfWarning(true);
      return;
    }
    startPdfExport();
  };

  if (configError) {
    return (
      <div className="min-h-screen bg-[var(--bg)] flex items-center justify-center p-5">
        <div className="w-full max-w-[420px] bg-[var(--surface)] border border-[var(--border)] rounded-[12px] p-7 text-center">
          <AlertCircle className="w-8 h-8 text-[#842D1B] mx-auto mb-3" strokeWidth={1.6} />
          <p className="text-[15px] text-[var(--text)] font-medium mb-5">{configError}</p>
          <button
            type="button"
            onClick={loadConfig}
            className="min-h-[44px] px-5 rounded-[10px] bg-[var(--accent)] text-white text-[15px] font-medium inline-flex items-center gap-2 cursor-pointer"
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
      <div className="min-h-screen bg-[var(--bg)] flex items-center justify-center p-5">
        <div className="flex items-center gap-3 text-[15px] text-[var(--muted)]">
          <Loader2 className="w-5 h-5 animate-spin text-[var(--accent)]" />
          <span>جاري تجهيز الكتالوج...</span>
        </div>
      </div>
    );
  }

  // Animated Sales Rep Landing Page
  if (view === 'landing') {
    return (
      <LandingPage
        companyName={config.companyName}
        hasLogo={config.hasLogo}
        theme={theme}
        onChangeTheme={setTheme}
        onEnterCatalog={handleEnterCatalog}
      />
    );
  }

  // ACCESS_CODE gate protects catalog data on the server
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

  const companyName = config.companyName;

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--text)] flex flex-col">
      {/* Compact Header (hidden on print) */}
      <header className="no-print bg-[var(--surface)] border-b border-[var(--border)]">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-2.5 sm:py-3.5 flex items-center justify-between gap-2.5 sm:gap-3">
          <div className="min-w-0 flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => {
                setView('landing');
                window.scrollTo({ top: 0, behavior: 'auto' });
              }}
              title="الصفحة الرئيسية"
              aria-label="الصفحة الرئيسية"
              className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] rounded-[10px] border border-[var(--border)] bg-[var(--surface)] text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--bg)] transition-colors shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] cursor-pointer"
            >
              <Home className="w-[18px] h-[18px]" strokeWidth={1.7} />
            </button>

            <div className="min-w-0 flex flex-col justify-center">
              {config.hasLogo ? (
                <img
                  src="/logo.svg"
                  alt={companyName}
                  className="h-7 sm:h-9 w-auto object-contain object-right"
                />
              ) : (
                <h1 className="text-[15px] sm:text-[18px] font-bold text-[var(--text)] truncate leading-tight">
                  {companyName}
                </h1>
              )}
              {lastUpdated && (
                <p className="text-[12px] text-[var(--muted)] mt-0.5 truncate tabular-nums">
                  آخر تحديث: {formatShortArabicDate(lastUpdated)}
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <ThemePicker theme={theme} onChange={setTheme} variant="popover" />

            {isInstallable && (
              <button
                type="button"
                onClick={installApp}
                title="تثبيت التطبيق"
                aria-label="تثبيت التطبيق"
                className="hidden sm:inline-flex items-center gap-1.5 min-h-[44px] px-3.5 rounded-[10px] border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] text-[14px] font-medium hover:bg-[var(--bg)] transition-colors cursor-pointer"
              >
                <Download className="w-4 h-4" />
                <span>تثبيت</span>
              </button>
            )}

            <button
              type="button"
              onClick={handlePdfClick}
              disabled={filteredProducts.length === 0 || isPreparingPdf || isLoadingCatalog}
              className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3 sm:px-4 rounded-[10px] bg-[var(--accent)] text-white text-[14px] sm:text-[15px] font-medium hover:opacity-95 disabled:opacity-45 disabled:cursor-not-allowed transition-opacity whitespace-nowrap shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:ring-offset-2 cursor-pointer"
            >
              <FileDown className="w-4 h-4" />
              <span className="hidden sm:inline">تحميل PDF</span>
              <span className="sm:hidden">PDF</span>
            </button>

            {config.requiresAccessCode && (
              <button
                type="button"
                onClick={handleLogout}
                title="تسجيل الخروج"
                aria-label="تسجيل الخروج"
                className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] rounded-[10px] border border-[var(--border)] text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--bg)] transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Sticky Smart Search Bar */}
      <div className="no-print sticky top-0 z-30 bg-[var(--bg)]/95 backdrop-blur-sm border-b border-[var(--border)]">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-2.5 flex items-center gap-2">
          <div className="relative flex-1 min-w-0">
            <Search
              className="w-[18px] h-[18px] text-[var(--muted)] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
              strokeWidth={1.7}
            />
            <input
              ref={searchInputRef}
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="ابحث بالاسم أو الكود أو الموديل أو السعر (100-200)"
              aria-label="البحث الذكي بالاسم أو الكود"
              className="w-full min-h-[44px] pr-11 pl-11 rounded-[10px] bg-[var(--surface)] border border-[var(--border)] text-[15px] text-[var(--text)] placeholder:text-[var(--muted)] focus:outline-none focus:border-[var(--accent)] focus:ring-2 focus:ring-[var(--accent)]/20 transition-colors"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label="مسح البحث"
                className="w-10 h-10 rounded-[8px] flex items-center justify-center text-[var(--muted)] hover:text-[var(--text)] absolute left-1 top-1/2 -translate-y-1/2 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => setFilterSheetOpen(true)}
            aria-label="التصفية والترتيب"
            className={`lg:hidden inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3.5 rounded-[10px] border text-[14px] font-medium shrink-0 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] cursor-pointer ${
              activeFilterCount > 0
                ? 'bg-[var(--accent)] border-[var(--accent)] text-white'
                : 'bg-[var(--surface)] border-[var(--border)] text-[var(--text)]'
            }`}
          >
            <SlidersHorizontal className="w-4 h-4" />
            <span className="hidden sm:inline">التصفية</span>
            {activeFilterCount > 0 && (
              <span className="tabular-nums text-[12px]">({activeFilterCount})</span>
            )}
          </button>
        </div>
      </div>

      {/* Horizontal Scrolling Group Chips */}
      {groupOptions.length > 0 && (
        <nav
          aria-label="المجموعات"
          className="no-print border-b border-[var(--border)] bg-[var(--bg)]"
        >
          <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-2.5 flex items-center gap-2 overflow-x-auto no-scrollbar">
            <button
              type="button"
              onClick={() => {
                setSelectedGroup('');
                setSelectedFamily('');
              }}
              className={`min-h-[44px] px-4 rounded-full text-[14px] whitespace-nowrap shrink-0 inline-flex items-center gap-2 transition-colors border focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] cursor-pointer ${
                selectedGroup === ''
                  ? 'bg-[var(--accent)] border-[var(--accent)] text-white font-medium'
                  : 'bg-[var(--surface)] border-[var(--border)] text-[var(--text)] hover:border-[#CBC4B8]'
              }`}
            >
              <span>الكل</span>
              <span
                className={`text-[13px] tabular-nums ${
                  selectedGroup === '' ? 'text-white/85' : 'text-[var(--muted)]'
                }`}
              >
                {visibleProducts.length}
              </span>
            </button>

            {groupOptions.map((grp) => {
              const active = selectedGroup === grp.name;
              return (
                <button
                  key={grp.name}
                  type="button"
                  onClick={() => {
                    setSelectedGroup(grp.name);
                    setSelectedFamily('');
                  }}
                  className={`min-h-[44px] px-4 rounded-full text-[14px] whitespace-nowrap shrink-0 inline-flex items-center gap-2 transition-colors border focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] cursor-pointer ${
                    active
                      ? 'bg-[var(--accent)] border-[var(--accent)] text-white font-medium'
                      : 'bg-[var(--surface)] border-[var(--border)] text-[var(--text)] hover:border-[#CBC4B8]'
                  }`}
                >
                  <span>{grp.name}</span>
                  <span
                    className={`text-[13px] tabular-nums ${
                      active ? 'text-white/85' : 'text-[var(--muted)]'
                    }`}
                  >
                    {grp.count}
                  </span>
                </button>
              );
            })}
          </div>
        </nav>
      )}

      {/* Main Content Area */}
      <main
        ref={gridTopRef}
        className="no-print flex-1 w-full max-w-[1440px] mx-auto px-4 sm:px-6 py-5 sm:py-6 scroll-mt-[72px]"
      >
        {(!isOnline || usingOfflineCache) && rawProducts.length > 0 && (
          <div className="mb-4 flex items-center justify-between gap-3 px-4 py-3 rounded-[12px] bg-[var(--surface)] border border-[var(--border)] text-[14px] text-[var(--text)]">
            <div className="flex items-center gap-2">
              <WifiOff className="w-4 h-4 text-[var(--muted)] shrink-0" />
              <span>وضع عدم الاتصال — يتم عرض آخر نسخة محفوظة من الكتالوج.</span>
            </div>
            {isOnline && (
              <button
                type="button"
                onClick={loadCatalog}
                className="text-[14px] font-medium text-[var(--text)] underline shrink-0 cursor-pointer"
              >
                تحديث
              </button>
            )}
          </div>
        )}

        {driveSharingWarning && (
          <div className="mb-4 px-4 py-3 rounded-[12px] bg-[#FAF1EE] border border-[#E6CFC7] text-[14px] text-[#842D1B] leading-relaxed">
            تعذر تحميل عدد كبير من صور Google Drive، وقد لا تكون الصور مشاركة للعامة حاليًا. تم إيقاف إخفاء البطاقات مؤقتًا — يُرجى التأكد من مشاركة مجلد الصور بصلاحية العرض للجميع.
          </div>
        )}

        <div className="flex items-start gap-7">
          {/* Desktop Side Column */}
          <aside className="hidden lg:block w-[236px] shrink-0 sticky top-[76px] max-h-[calc(100vh-96px)] overflow-y-auto bg-[var(--surface)] border border-[var(--border)] rounded-[12px] p-4">
            <FilterControls
              familyOptions={familyOptions}
              totalInScope={totalInSelectedGroup}
              selectedFamily={selectedFamily}
              onSelectFamily={setSelectedFamily}
              sortOption={sortOption}
              onSelectSort={setSortOption}
            />
          </aside>

          {/* Products Column */}
          <section className="flex-1 min-w-0">
            {/* Compact Status Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2 mb-4 text-[14px] text-[var(--muted)]">
              <div className="flex flex-wrap items-center gap-2 tabular-nums">
                <span>
                  <strong className="font-bold text-[var(--text)]">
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
                {parsedQuery.priceLabel && (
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
                    <span>نتائج قريبة من بحثك</span>
                  </>
                )}
                {hasFilters && (
                  <>
                    <span aria-hidden="true">·</span>
                    <button
                      type="button"
                      onClick={clearFilters}
                      className="text-[var(--text)] underline hover:opacity-75 cursor-pointer"
                    >
                      مسح الفلاتر
                    </button>
                  </>
                )}
              </div>

              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={handleCopyShareLink}
                  className="inline-flex items-center gap-1.5 min-h-[36px] px-2 text-[14px] text-[var(--muted)] hover:text-[var(--text)] transition-colors cursor-pointer"
                >
                  {copiedLink ? (
                    <>
                      <Check className="w-4 h-4 text-[var(--accent)]" />
                      <span className="text-[var(--text)] font-medium">تم النسخ</span>
                    </>
                  ) : (
                    <>
                      <Share2 className="w-4 h-4" />
                      <span className="hidden sm:inline">مشاركة الرابط</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={loadCatalog}
                  disabled={isLoadingCatalog}
                  className="inline-flex items-center gap-1.5 min-h-[36px] px-2 text-[14px] text-[var(--muted)] hover:text-[var(--text)] disabled:opacity-45 transition-colors cursor-pointer"
                >
                  <RotateCw
                    className={`w-4 h-4 ${isLoadingCatalog ? 'animate-spin' : ''}`}
                  />
                  <span className="hidden sm:inline">تحديث</span>
                </button>
              </div>
            </div>

            {/* Optional exact-match imageless product row (never in PDF) */}
            {noImageMatch && (
              <div className="mb-4 px-4 py-3 rounded-[12px] bg-[var(--surface)] border border-[var(--border)] flex flex-wrap items-center justify-between gap-2 text-[14px]">
                <div className="min-w-0">
                  <div className="font-medium text-[var(--text)]">
                    <BdiText text={noImageMatch.name} />
                  </div>
                  <div className="text-[13px] text-[var(--muted)] flex items-center gap-2 mt-0.5">
                    <span className="tabular-nums">
                      <bdi dir="ltr">{noImageMatch.code}</bdi>
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>الصورة غير متاحة حاليًا</span>
                  </div>
                </div>
                <span className="font-bold text-[var(--accent)] text-[16px] tabular-nums shrink-0">
                  {formatPriceEgp(noImageMatch.price)}
                </span>
              </div>
            )}

            {/* Loading Skeleton */}
            {isLoadingCatalog && rawProducts.length === 0 ? (
              <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 gap-3 sm:gap-4">
                {Array.from({ length: 12 }).map((_, i) => (
                  <div
                    key={i}
                    className="bg-[var(--surface)] border border-[var(--border)] rounded-[12px] overflow-hidden"
                  >
                    <div className="aspect-square bg-[#EFEDE8] animate-pulse" />
                    <div className="p-3 sm:p-3.5 space-y-2.5">
                      <div className="h-4 w-full bg-[#EFEDE8] rounded animate-pulse" />
                      <div className="h-4 w-3/4 bg-[#EFEDE8] rounded animate-pulse" />
                      <div className="h-3 w-16 bg-[#EFEDE8] rounded animate-pulse" />
                      <div className="h-5 w-20 bg-[#E6E3DC] rounded animate-pulse" />
                    </div>
                  </div>
                ))}
              </div>
            ) : catalogError && rawProducts.length === 0 ? (
              <div className="bg-[var(--surface)] border border-[var(--border)] rounded-[12px] p-8 sm:p-12 text-center max-w-[520px] mx-auto my-8">
                <AlertCircle className="w-8 h-8 text-[#842D1B] mx-auto mb-3" strokeWidth={1.6} />
                <h2 className="text-[18px] font-bold text-[var(--text)] mb-2">
                  تعذر تحميل الكتالوج
                </h2>
                <p className="text-[15px] text-[var(--muted)] leading-relaxed mb-6">
                  {catalogError}
                </p>
                <button
                  type="button"
                  onClick={loadCatalog}
                  className="min-h-[44px] px-6 rounded-[10px] bg-[var(--accent)] text-white text-[15px] font-medium inline-flex items-center gap-2 cursor-pointer"
                >
                  <RotateCw className="w-4 h-4" />
                  <span>إعادة المحاولة</span>
                </button>
              </div>
            ) : filteredProducts.length === 0 ? (
              <div className="bg-[var(--surface)] border border-[var(--border)] rounded-[12px] px-6 py-16 text-center">
                <h2 className="text-[18px] font-bold text-[var(--text)] mb-2">
                  لم نعثر على أصناف مطابقة
                </h2>
                <p className="text-[15px] text-[var(--muted)] mb-6 max-w-[400px] mx-auto">
                  جرّب البحث باسم آخر أو رقم الموديل أو مدى سعر مثل 100-200.
                </p>
                {hasFilters && (
                  <button
                    type="button"
                    onClick={clearFilters}
                    className="min-h-[44px] px-5 rounded-[10px] border border-[var(--border)] bg-[var(--surface)] text-[15px] font-medium text-[var(--text)] hover:bg-[var(--bg)] cursor-pointer"
                  >
                    عرض كل الأصناف
                  </button>
                )}
              </div>
            ) : (
              <>
                {/* Current page only (24 cards max loaded at a time) */}
                <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 gap-3 sm:gap-4">
                  {paginatedProducts.map((product, index) => (
                    <button
                      key={product.code}
                      type="button"
                      onClick={() => setSelectedProduct(product)}
                      className="group text-right bg-[var(--surface)] border border-[var(--border)] hover:border-[#C9C1B4] rounded-[12px] overflow-hidden flex flex-col h-full transition-colors duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] cursor-pointer"
                    >
                      <div className="aspect-square w-full bg-[var(--surface)] p-3 sm:p-4 border-b border-[var(--border)]/60 shrink-0">
                        <ProductImage
                          imageId={product.imageId}
                          productCode={product.code}
                          alt={product.name}
                          size={400}
                          eager={index < 5}
                          highPriority={index < 2}
                          onLoadSuccess={handleImageLoadSuccess}
                          onFinalError={handleImageFinalError}
                          className="transition-transform duration-200 group-hover:scale-[1.02]"
                        />
                      </div>

                      <div className="flex-1 w-full p-3 sm:p-3.5 flex flex-col gap-1.5">
                        <h3 className="text-[14px] sm:text-[15px] font-medium text-[var(--text)] leading-[1.45] line-clamp-2 min-h-[2.9em]">
                          <BdiText text={product.name} />
                        </h3>
                        <p className="text-[12px] text-[var(--muted)] tabular-nums truncate">
                          <bdi dir="ltr">{product.code}</bdi>
                        </p>
                        <p className="mt-auto pt-1.5 text-[16px] sm:text-[17px] font-bold text-[var(--accent)] tabular-nums">
                          {formatPriceEgp(product.price)}
                        </p>
                      </div>
                    </button>
                  ))}
                </div>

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

      {/* Dedicated Print-Only PDF Layout (ALL matching products across all pages) */}
      {showPrintLayout && (
        <PrintCatalog
          companyName={companyName}
          hasLogo={config.hasLogo}
          selectedGroup={selectedGroup}
          selectedFamily={selectedFamily}
          query={query}
          printDate={formatShortArabicDate(new Date().toISOString())}
          products={filteredProducts}
        />
      )}

      <FilterBottomSheet
        open={filterSheetOpen}
        onClose={() => setFilterSheetOpen(false)}
        onClear={() => {
          setSelectedFamily('');
          setSortOption('default');
        }}
        resultCount={filteredProducts.length}
        familyOptions={familyOptions}
        totalInScope={totalInSelectedGroup}
        selectedFamily={selectedFamily}
        onSelectFamily={setSelectedFamily}
        sortOption={sortOption}
        onSelectSort={setSortOption}
      />

      {showLargePdfWarning && (
        <div
          className="no-print fixed inset-0 z-50 flex items-center justify-center bg-[#1F2421]/55 p-4"
          onClick={() => setShowLargePdfWarning(false)}
          role="dialog"
          aria-modal="true"
        >
          <div
            className="w-full max-w-[440px] bg-[var(--surface)] border border-[var(--border)] rounded-[12px] p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="text-[18px] font-bold text-[var(--text)] mb-2 tabular-nums">
              عدد الأصناف كبير ({filteredProducts.length})
            </h2>
            <p className="text-[15px] text-[var(--muted)] leading-relaxed mb-6">
              للحصول على ملف PDF أخف وأسرع في الإرسال، يُفضّل اختيار مجموعة واحدة أولاً. يمكنك المتابعة بتصدير كل النتائج إن رغبت.
            </p>
            <div className="flex flex-col sm:flex-row gap-2.5">
              <button
                type="button"
                onClick={() => setShowLargePdfWarning(false)}
                className="flex-1 min-h-[44px] px-4 rounded-[10px] bg-[var(--accent)] text-white text-[15px] font-medium cursor-pointer"
              >
                اختيار مجموعة أولاً
              </button>
              <button
                type="button"
                onClick={startPdfExport}
                className="flex-1 min-h-[44px] px-4 rounded-[10px] border border-[var(--border)] text-[var(--text)] text-[15px] font-medium hover:bg-[var(--bg)] cursor-pointer"
              >
                متابعة على أي حال
              </button>
            </div>
          </div>
        </div>
      )}

      {isPreparingPdf && (
        <div className="no-print fixed inset-0 z-50 flex items-center justify-center bg-[#1F2421]/55 p-4">
          <div className="w-full max-w-[380px] bg-[var(--surface)] border border-[var(--border)] rounded-[12px] p-6 text-center">
            <Loader2 className="w-6 h-6 animate-spin text-[var(--accent)] mx-auto mb-3" />
            <p className="text-[16px] font-bold text-[var(--text)] mb-1">
              جاري تجهيز ملف PDF...
            </p>
            <p className="text-[14px] text-[var(--muted)] tabular-nums mb-4">
              {pdfProgress.loaded} / {pdfProgress.total}
            </p>
            <div className="w-full h-1.5 bg-[var(--border)] rounded-full overflow-hidden">
              <div
                className="h-full bg-[var(--accent)] transition-all duration-150"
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

      <ZoomModal
        product={selectedProduct}
        onClose={() => setSelectedProduct(null)}
      />
    </div>
  );
}
