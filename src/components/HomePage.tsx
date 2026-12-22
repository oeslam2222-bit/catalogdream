import React, { useMemo } from 'react';
import {
  Search,
  RefreshCw,
  Images,
  SlidersHorizontal,
  FileDown,
  Smartphone,
  BookOpen,
  GraduationCap,
  ChevronLeft,
  Lightbulb,
  Layers,
  Package,
  CalendarDays,
  RotateCw,
  AlertCircle,
} from 'lucide-react';
import type { Product } from '../types/catalog.ts';
import { buildTrainingDays } from '../lib/trainingDays.ts';

interface HomePageProps {
  products: Product[];
  isLoading: boolean;
  error: string | null;
  isInstalled: boolean;
  onOpenCatalog: (day?: number) => void;
  onOpenInstall: () => void;
  onRetry: () => void;
}

const FEATURES = [
  {
    icon: Search,
    title: 'بحث ذكي',
    desc: 'اكتب اسم الصنف أو الكود أو الموديل، والنتيجة تظهر فوراً.',
  },
  {
    icon: RefreshCw,
    title: 'أسعار محدّثة',
    desc: 'الأسعار بتتحدّث تلقائياً من شيت الشركة أول ما تفتح الكتالوج.',
  },
  {
    icon: Images,
    title: 'صور وتفاصيل',
    desc: 'اضغط على أي صنف تشوف صورته الكبيرة وموديله وكوده وسعر بيعه.',
  },
  {
    icon: SlidersHorizontal,
    title: 'فلترة وترتيب',
    desc: 'اختار المجموعة أو العائلة أو مدى السعر، ورتّب النتائج زي ما تحب.',
  },
  {
    icon: FileDown,
    title: 'تحميل PDF',
    desc: 'حمّل الكتالوج أو نتيجة البحث كملف PDF جاهز للإرسال، من غير طباعة.',
  },
  {
    icon: Smartphone,
    title: 'يعمل زي التطبيق',
    desc: 'ثبّت «مندوب دريم» على شاشة موبايلك واستخدمه في أي وقت.',
  },
] as const;

const GUIDE_STEPS = [
  {
    title: 'اختار المجموعة أو اكتب في البحث',
    desc: 'تقدر تبدأ من كل الأصناف، أو تختار مجموعة معينة من الدواير اللي فوق.',
  },
  {
    title: 'راجع المنتج والسعر',
    desc: 'اضغط على الكارت تشوف الصورة الكبيرة والكود والموديل وسعر البيع بالجنيه.',
  },
  {
    title: 'حمّل PDF',
    desc: 'اضغط «تحميل PDF» لو محتاج نسخة جاهزة تبعتها للعميل أو تعرضها من غير إنترنت.',
  },
  {
    title: 'ارجع للرئيسية في أي وقت',
    desc: 'اضغط على اللوجو واسم «كتالوج دريم» فوق عشان ترجع للصفحة الرئيسية.',
  },
] as const;

export const HomePage: React.FC<HomePageProps> = ({
  products,
  isLoading,
  error,
  isInstalled,
  onOpenCatalog,
  onOpenInstall,
  onRetry,
}) => {
  const trainingDays = useMemo(() => buildTrainingDays(products), [products]);
  const groupCount = useMemo(() => {
    const groups = new Set<string>();
    for (const product of products) {
      groups.add(product.group || 'عام');
    }
    return groups.size;
  }, [products]);

  const hasData = products.length > 0;

  return (
    <div
      dir="rtl"
      className="min-h-[100dvh] bg-[var(--bg)] text-[var(--text)] flex flex-col overflow-x-clip"
    >
      {/* ===== Hero ===== */}
      <header
        className="relative overflow-hidden bg-[var(--accent)] text-white rounded-b-[28px] shadow-[0_18px_42px_-26px_rgba(31,77,63,0.9)]"
        style={{ paddingTop: 'env(safe-area-inset-top)' }}
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-20 -left-16 w-56 h-56 rounded-full bg-white/[0.06]"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-28 -right-14 w-52 h-52 rounded-full bg-white/[0.05]"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-24 left-1/3 w-24 h-24 rounded-full border border-white/[0.14]"
        />

        <div className="relative max-w-[1100px] mx-auto px-4 sm:px-8 pt-4 pb-6 sm:pb-9">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-[46px] h-[46px] rounded-[14px] overflow-hidden bg-white p-0.5 shrink-0 flex items-center justify-center shadow-[0_6px_16px_-6px_rgba(0,0,0,0.35)]">
                <img src="/logo.png" alt="كتالوج دريم" className="w-full h-full object-contain" />
              </div>
              <div className="min-w-0">
                <p className="text-[20px] font-bold text-white leading-tight truncate">كتالوج دريم</p>
                <p className="text-[12.5px] text-white/75 mt-0.5 truncate">أدوات المطبخ والتقديم</p>
              </div>
            </div>

            {!isInstalled && (
              <button
                type="button"
                onClick={onOpenInstall}
                className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3.5 rounded-[13px] bg-white/10 border border-white/25 text-white text-[13.5px] font-medium hover:bg-white/20 active:scale-[0.98] transition-all shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-white/80 cursor-pointer"
              >
                <Smartphone className="w-4 h-4" />
                <span>تثبيت التطبيق</span>
              </button>
            )}
          </div>

          <div className="mt-7 sm:mt-9 max-w-[640px]">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 border border-white/20 px-3 py-1 text-[12px] text-white/90">
              <GraduationCap className="w-3.5 h-3.5" />
              <span>دليل المندوب والتدريب</span>
            </span>
            <h1 className="mt-3 text-[28px] sm:text-[36px] font-bold leading-[1.28]">
              كتالوجك كله في مكان واحد
            </h1>
            <p className="mt-2.5 text-[14.5px] sm:text-[16px] leading-[1.7] sm:leading-[1.75] text-white/85">
              كل أصناف دريم بصورها وأسعارها المحدّثة. ابحث عن أي صنف، راجع السعر، وحمّل الكتالوج
              PDF في ثانية — من غير طباعة.
            </p>

            <div className="mt-5 flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => onOpenCatalog()}
                className="inline-flex items-center justify-center gap-2 min-h-[48px] px-5 rounded-[14px] bg-white text-[var(--accent)] text-[15px] font-bold shadow-[0_10px_22px_-10px_rgba(0,0,0,0.5)] hover:bg-[#F2F7F5] active:scale-[0.98] transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-white/80 cursor-pointer"
              >
                <BookOpen className="w-[18px] h-[18px]" />
                <span>افتح الكتالوج</span>
              </button>
              <button
                type="button"
                onClick={() => onOpenCatalog(1)}
                disabled={trainingDays.length === 0}
                className="inline-flex items-center justify-center gap-2 min-h-[48px] px-5 rounded-[14px] bg-white/10 border border-white/25 text-white text-[15px] font-medium hover:bg-white/20 active:scale-[0.98] transition-all disabled:opacity-45 disabled:cursor-not-allowed focus:outline-none focus-visible:ring-2 focus-visible:ring-white/80 cursor-pointer"
              >
                <GraduationCap className="w-[18px] h-[18px]" />
                <span>ابدأ التدريب</span>
              </button>
            </div>
          </div>

          {hasData && (
            <div className="mt-7 grid grid-cols-3 gap-2.5 max-w-[520px] tabular-nums">
              <div className="rounded-[14px] sm:rounded-[16px] bg-white/[0.08] border border-white/15 px-2.5 py-2.5 sm:px-3 sm:py-3 flex flex-col gap-0.5">
                <strong className="text-[22px] font-bold leading-none">{products.length}</strong>
                <span className="text-[12px] text-white/75">صنف</span>
              </div>
              <div className="rounded-[14px] sm:rounded-[16px] bg-white/[0.08] border border-white/15 px-2.5 py-2.5 sm:px-3 sm:py-3 flex flex-col gap-0.5">
                <strong className="text-[22px] font-bold leading-none">{groupCount}</strong>
                <span className="text-[12px] text-white/75">مجموعة</span>
              </div>
              <div className="rounded-[14px] sm:rounded-[16px] bg-white/[0.08] border border-white/15 px-2.5 py-2.5 sm:px-3 sm:py-3 flex flex-col gap-0.5">
                <strong className="text-[22px] font-bold leading-none">{trainingDays.length}</strong>
                <span className="text-[12px] text-white/75">أيام تدريب</span>
              </div>
            </div>
          )}
        </div>
      </header>

      <main className="flex-1 w-full max-w-[1100px] mx-auto px-4 sm:px-8 py-7 sm:py-10 space-y-8 sm:space-y-12">
        {/* ===== Simple site explanation ===== */}
        <section aria-labelledby="home-about">
          <div className="mb-4 sm:mb-5">
            <span className="text-[12.5px] font-medium text-[var(--accent)]">ببساطة</span>
            <h2
              id="home-about"
              className="text-[22px] sm:text-[26px] font-bold text-[var(--text)] mt-0.5 leading-snug"
            >
              الموقع بيعمل إيه؟
            </h2>
            <p className="text-[14.5px] text-[var(--muted)] mt-2 leading-[1.7] max-w-[640px]">
              ده كتالوج دريم للمندوبين: كل المنتجات وصورها وأسعارها في صفحة واحدة سريعة، تشتغل على
              الموبايل والكمبيوتر.
            </p>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-3.5">
            {FEATURES.map((feature) => {
              const Icon = feature.icon;
              return (
                <article
                  key={feature.title}
                  className="bg-[var(--surface)] border border-[var(--border)] rounded-[16px] sm:rounded-[18px] p-3.5 sm:p-[18px] flex items-start gap-3 sm:block shadow-[0_1px_2px_rgba(31,36,33,0.04)]"
                >
                  <div className="w-10 h-10 rounded-[12px] bg-[#F1F6F3] text-[var(--accent)] flex items-center justify-center shrink-0 sm:mb-3">
                    <Icon className="w-5 h-5" strokeWidth={1.8} />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-[15px] sm:text-[16px] font-bold text-[var(--text)] mb-0.5 sm:mb-1">
                      {feature.title}
                    </h3>
                    <p className="text-[13px] sm:text-[13.5px] text-[var(--muted)] leading-[1.6] sm:leading-[1.7]">
                      {feature.desc}
                    </p>
                  </div>
                </article>
              );
            })}
          </div>
        </section>

        {/* ===== Sales rep guide ===== */}
        <section
          aria-labelledby="home-guide"
          className="rounded-[20px] sm:rounded-[22px] bg-[var(--surface)] border border-[var(--border)] p-4 sm:p-7 shadow-[0_1px_2px_rgba(31,36,33,0.04)]"
        >
          <span className="text-[12.5px] font-medium text-[var(--accent)]">للمندوبين</span>
          <h2
            id="home-guide"
            className="text-[22px] sm:text-[26px] font-bold text-[var(--text)] mt-0.5 leading-snug"
          >
            إزاي تستخدم الكتالوج؟
          </h2>
          <p className="text-[14.5px] text-[var(--muted)] mt-2 leading-[1.7] max-w-[640px]">
            أربع خطوات بسيطة وتوصل لأي صنف وسعره جاهز للعميل.
          </p>

          <ol className="mt-4 sm:mt-5 grid gap-3.5 sm:gap-4 sm:grid-cols-2">
            {GUIDE_STEPS.map((step, index) => (
              <li key={step.title} className="flex items-start gap-3">
                <span className="w-8 h-8 rounded-full bg-[var(--accent)] text-white text-[13px] font-bold flex items-center justify-center shrink-0 tabular-nums">
                  {index + 1}
                </span>
                <div className="min-w-0">
                  <h3 className="text-[15px] font-bold text-[var(--text)] leading-snug">
                    {step.title}
                  </h3>
                  <p className="text-[13.5px] text-[var(--muted)] leading-[1.7] mt-0.5">
                    {step.desc}
                  </p>
                </div>
              </li>
            ))}
          </ol>

          <div className="mt-5 flex items-start gap-2.5 rounded-[14px] bg-[#F1F6F3] border border-[#D6E4DD] px-4 py-3">
            <Lightbulb className="w-4 h-4 text-[var(--accent)] shrink-0 mt-0.5" strokeWidth={1.8} />
            <p className="text-[13.5px] text-[var(--text)] leading-[1.7]">
              <strong className="font-bold">نصيحة:</strong> الأسعار اللي في ملف PDF هي نفس الأسعار
              اللي ظاهرة على الشاشة وقت التحميل.
            </p>
          </div>
        </section>

        {/* ===== Training days ===== */}
        <section aria-labelledby="home-training">
          <div className="mb-4 sm:mb-5">
            <span className="text-[12.5px] font-medium text-[var(--accent)]">خطة التدريب</span>
            <h2
              id="home-training"
              className="text-[22px] sm:text-[26px] font-bold text-[var(--text)] mt-0.5 leading-snug"
            >
              أيام التدريب
            </h2>
            <p className="text-[14.5px] text-[var(--muted)] mt-2 leading-[1.7] max-w-[680px]">
              قسّمنا الكتالوج على {trainingDays.length || 5} أيام تدريب. كل يوم بيجمع مجموعة من
              المجموعات المرتبطة ببعضها، والتقسيم متوازن حسب عدد أصناف كل مجموعة.
            </p>
            <p className="text-[14.5px] text-[var(--muted)] mt-1.5 leading-[1.7] max-w-[680px]">
              في كل يوم: ذاكر أصناف اليوم، قارن بين المنتجات، وطبّق على خطوات البيع. اضغط «ابدأ
              اليوم» عشان تفتح أصناف اليوم لوحدها، ومنها تقدر تحمّل PDF لليوم.
            </p>
          </div>

          {isLoading && !hasData ? (
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
              {Array.from({ length: 3 }).map((_, i) => (
                <div
                  key={i}
                  className="bg-[var(--surface)] border border-[var(--border)] rounded-[20px] p-[18px]"
                >
                  <div className="flex items-center gap-3">
                    <div className="w-11 h-11 rounded-[14px] bg-[#F2EEE7] animate-pulse" />
                    <div className="space-y-2 flex-1">
                      <div className="h-4 w-28 bg-[#F2EEE7] rounded animate-pulse" />
                      <div className="h-3 w-20 bg-[#F2EEE7] rounded animate-pulse" />
                    </div>
                  </div>
                  <div className="mt-4 flex flex-wrap gap-1.5">
                    <div className="h-7 w-24 bg-[#F2EEE7] rounded-full animate-pulse" />
                    <div className="h-7 w-28 bg-[#F2EEE7] rounded-full animate-pulse" />
                  </div>
                </div>
              ))}
            </div>
          ) : !hasData ? (
            <div className="bg-[var(--surface)] border border-[var(--border)] rounded-[20px] p-7 text-center">
              <AlertCircle className="w-7 h-7 text-[#842D1B] mx-auto mb-2.5" strokeWidth={1.6} />
              <p className="text-[15px] font-bold text-[var(--text)] mb-1">
                تعذر تجهيز أيام التدريب
              </p>
              <p className="text-[13.5px] text-[var(--muted)] leading-relaxed mb-4 max-w-[420px] mx-auto">
                {error || 'لسه مفيش أصناف محمّلة من الكتالوج. جرّب التحديث تاني.'}
              </p>
              <button
                type="button"
                onClick={onRetry}
                disabled={isLoading}
                className="min-h-[44px] px-5 rounded-[12px] bg-[var(--accent)] text-white text-[14px] font-bold inline-flex items-center gap-2 hover:opacity-95 disabled:opacity-50 cursor-pointer"
              >
                <RotateCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
                <span>إعادة المحاولة</span>
              </button>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-2 mb-4 text-[12.5px] text-[var(--muted)] tabular-nums">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--surface)] border border-[var(--border)] px-3 py-1.5 text-[var(--text)]">
                  <CalendarDays className="w-3.5 h-3.5 text-[var(--accent)]" />
                  {trainingDays.length} أيام تدريب
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--surface)] border border-[var(--border)] px-3 py-1.5 text-[var(--text)]">
                  <Package className="w-3.5 h-3.5 text-[var(--accent)]" />
                  {products.length} صنف
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--surface)] border border-[var(--border)] px-3 py-1.5 text-[var(--text)]">
                  <Layers className="w-3.5 h-3.5 text-[var(--accent)]" />
                  {groupCount} مجموعة
                </span>
              </div>

              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                {trainingDays.map((day) => (
                  <article
                    key={day.day}
                    className="bg-[var(--surface)] border border-[var(--border)] rounded-[18px] sm:rounded-[20px] p-4 sm:p-[18px] flex flex-col shadow-[0_1px_2px_rgba(31,36,33,0.04)]"
                  >
                    <div className="flex items-center gap-3">
                      <span className="w-11 h-11 rounded-[14px] bg-[var(--accent)] text-white text-[19px] font-bold flex items-center justify-center shrink-0 tabular-nums">
                        {day.day}
                      </span>
                      <div className="min-w-0">
                        <h3 className="text-[16px] font-bold text-[var(--text)] leading-snug">
                          اليوم التدريبي {day.day}
                        </h3>
                        <p className="text-[12.5px] text-[var(--muted)] mt-0.5 tabular-nums">
                          {day.productCount} صنف · {day.groups.length} مجموعة
                        </p>
                      </div>
                    </div>

                    <div className="mt-4 flex flex-wrap gap-1.5">
                      {day.groups.map((group) => (
                        <span
                          key={group.name}
                          className="inline-flex items-center gap-1.5 rounded-full bg-[var(--bg)] border border-[var(--border)] px-2 py-0.5 sm:px-2.5 sm:py-1 text-[11.5px] sm:text-[12px] text-[var(--text)] leading-snug"
                        >
                          <span>{group.name}</span>
                          <span className="text-[var(--muted)] tabular-nums">{group.count}</span>
                        </span>
                      ))}
                    </div>

                    <div className="mt-auto pt-4 flex items-center justify-between gap-2">
                      <span className="text-[12px] text-[var(--muted)] tabular-nums">
                        {day.pdfPages} صفحة PDF
                      </span>
                      <button
                        type="button"
                        onClick={() => onOpenCatalog(day.day)}
                        className="inline-flex items-center justify-center gap-1 min-h-[44px] px-4 rounded-[12px] bg-[var(--accent)] text-white text-[13.5px] font-bold hover:opacity-95 active:scale-[0.98] transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:ring-offset-2 cursor-pointer"
                      >
                        <span>ابدأ اليوم</span>
                        <ChevronLeft className="w-4 h-4" />
                      </button>
                    </div>
                  </article>
                ))}
              </div>

              <p className="text-[12.5px] text-[var(--muted)] mt-4 leading-[1.7]">
                التقسيم بيتظبط تلقائياً حسب عدد أصناف كل مجموعة، وكل يوم بيجمع المجموعات
                المرتبطة ببعضها.
              </p>
            </>
          )}
        </section>
      </main>

      <footer className="border-t border-[var(--border)]">
        <div className="max-w-[1100px] mx-auto px-5 sm:px-8 py-5 flex flex-wrap items-center justify-between gap-2 text-[12.5px] text-[var(--muted)]">
          <span>كتالوج دريم · أدوات المطبخ والتقديم</span>
          <span>الأسعار بالجنيه المصري</span>
        </div>
      </footer>
    </div>
  );
};
