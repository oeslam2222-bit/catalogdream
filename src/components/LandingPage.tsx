import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Search,
  FileDown,
  Share2,
  Smartphone,
  WifiOff,
  RefreshCw,
} from 'lucide-react';
import heroImage from '../assets/images/dream_hero_kitchenware_1797871225236.jpg';
import jarsImage from '../assets/images/dream_jars_storage_1797871226290.jpg';
import utensilsImage from '../assets/images/dream_utensils_baking_1797871224687.jpg';
import woodImage from '../assets/images/dream_wood_boards_1797871225352.jpg';
import type { ThemeId } from '../lib/themes.ts';
import { ThemePicker } from './ThemePicker.tsx';

interface LandingPageProps {
  companyName: string;
  hasLogo: boolean;
  theme: ThemeId;
  onChangeTheme: (theme: ThemeId) => void;
  onEnterCatalog: (options?: { focusSearch?: boolean }) => void;
}

function RevealSection({
  children,
  className = '',
  delayMs = 0,
}: {
  children: React.ReactNode;
  className?: string;
  delayMs?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (typeof IntersectionObserver === 'undefined') {
      setVisible(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { threshold: 0.14 }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <div
      ref={ref}
      style={{ transitionDelay: `${delayMs}ms` }}
      className={`reveal ${visible ? 'reveal-visible' : ''} ${className}`}
    >
      {children}
    </div>
  );
}

const WORKFLOW_STEPS = [
  {
    icon: Search,
    number: '01',
    title: 'بحث ذكي بالاسم والكود',
    body: 'ابحث بجزء من الاسم أو الكود أو الموديل أو مدى السعر، والنتائج تظهر فوراً من كامل الكتالوج مع مراعاة الأخطاء الإملائية البسيطة.',
  },
  {
    icon: Share2,
    number: '02',
    title: 'عرض ومشاركة للعميل',
    body: 'اضغط على أي صنف لعرض صورته الكبيرة وسعره وكوده، ثم انسخ الكود أو شاركه مباشرة عبر واتساب في ثوانٍ.',
  },
  {
    icon: FileDown,
    number: '03',
    title: 'ملف PDF جاهز للطباعة',
    body: 'صدّر نتائج البحث أو المجموعة المختارة ككتالوج PDF منسّق بغلاف وصفحات A4 مرتبة (3×4) بآخر الأسعار.',
  },
];

const SHOWCASE_TILES = [
  {
    image: jarsImage,
    title: 'البرطمانات وقوارير التخزين',
    subtitle: 'صور واضحة بدون قص داخل إطارات بيضاء متساوية',
  },
  {
    image: utensilsImage,
    title: 'أدوات المطبخ والتحضير',
    subtitle: 'تصفح على صفحات خفيفة وسريعة على الموبايل',
  },
  {
    image: woodImage,
    title: 'الألواح والخشبيات',
    subtitle: 'تصفية سريعة بالمجموعة والعائلة وترتيب حسب السعر',
  },
];

export const LandingPage: React.FC<LandingPageProps> = ({
  companyName,
  hasLogo,
  theme,
  onChangeTheme,
  onEnterCatalog,
}) => {
  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--text)] flex flex-col">
      {/* Compact Header */}
      <header className="sticky top-0 z-30 bg-[var(--bg)]/95 backdrop-blur-sm border-b border-[var(--border)]">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6 py-3 flex items-center justify-between gap-3">
          <div className="min-w-0 flex items-center">
            {hasLogo ? (
              <img
                src="/logo.svg"
                alt={companyName}
                className="h-7 sm:h-9 w-auto object-contain"
              />
            ) : (
              <span className="text-[16px] sm:text-[18px] font-bold text-[var(--text)] truncate">
                {companyName}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <ThemePicker theme={theme} onChange={onChangeTheme} variant="popover" />
            <button
              type="button"
              onClick={() => onEnterCatalog()}
              className="min-h-[44px] px-4 rounded-[10px] bg-[var(--accent)] text-white text-[14px] sm:text-[15px] font-medium inline-flex items-center gap-2 hover:opacity-95 transition-opacity focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:ring-offset-2 cursor-pointer whitespace-nowrap"
            >
              <span>دخول الكتالوج</span>
              <ArrowLeft className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1">
        {/* Hero Section with subtle staggered entrance + floating sales cards */}
        <section className="max-w-[1200px] mx-auto px-4 sm:px-6 pt-10 pb-14 sm:pt-14 sm:pb-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
            {/* Copy column */}
            <div className="lg:col-span-6 space-y-6">
              <p className="animate-fade-up text-[14px] font-medium text-[var(--muted)] border-r-2 border-[var(--accent)] pr-3">
                دليل مندوبي المبيعات الرقمي
              </p>

              <h1 className="animate-fade-up-delay-1 text-[30px] sm:text-[40px] lg:text-[44px] font-bold text-[var(--text)] leading-[1.22]">
                كل منتجات {companyName.replace(/^شركة\s+/, '')} بين يديك وأمام العميل في لحظة
              </h1>

              <p className="animate-fade-up-delay-2 text-[16px] sm:text-[17px] text-[var(--muted)] leading-[1.7] max-w-[520px]">
                كتالوج عملي وخفيف على الموبايل يعرض الأصناف في صفحات منظمة بدلاً من التحميل دفعة واحدة، مع بحث فوري بالاسم أو الكود أو السعر ومشاركة سريعة كملف PDF.
              </p>

              <div className="animate-fade-up-delay-3 flex flex-col sm:flex-row items-stretch sm:items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => onEnterCatalog()}
                  className="min-h-[48px] px-7 rounded-[10px] bg-[var(--accent)] text-white text-[15px] font-medium inline-flex items-center justify-center gap-2 hover:opacity-95 transition-opacity focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:ring-offset-2 cursor-pointer"
                >
                  <span>افتح الكتالوج الآن</span>
                  <ArrowLeft className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={() => onEnterCatalog({ focusSearch: true })}
                  className="min-h-[48px] px-6 rounded-[10px] border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] text-[15px] font-medium inline-flex items-center justify-center gap-2 hover:bg-[var(--bg)] transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] cursor-pointer"
                >
                  <Search className="w-4 h-4" />
                  <span>ابحث بالاسم أو الكود</span>
                </button>
              </div>
            </div>

            {/* Visual column with restrained editorial floating motion */}
            <div className="lg:col-span-6 relative">
              <div className="animate-fade-up-delay-1 relative rounded-[16px] border border-[var(--border)] bg-[var(--surface)] p-2.5 sm:p-3 overflow-hidden">
                <div className="aspect-[4/3] w-full rounded-[12px] overflow-hidden bg-[var(--bg)]">
                  <img
                    src={heroImage}
                    alt="منتجات أدوات المطبخ المنزلية"
                    className="w-full h-full object-cover"
                    loading="eager"
                  />
                </div>
              </div>

              {/* Floating sales-rep capability cards (no glows, no shadows, clean borders) */}
              <div className="animate-float-slow hidden sm:flex items-center gap-2.5 absolute -bottom-4 right-5 bg-[var(--surface)] border border-[var(--border)] rounded-[12px] px-4 py-3">
                <div className="w-9 h-9 rounded-[8px] bg-[var(--bg)] border border-[var(--border)] flex items-center justify-center shrink-0">
                  <Search className="w-4 h-4 text-[var(--accent)]" />
                </div>
                <div>
                  <p className="text-[13px] font-bold text-[var(--text)] leading-tight">
                    بحث فوري شامل
                  </p>
                  <p className="text-[12px] text-[var(--muted)] mt-0.5">
                    بالاسم والكود والسعر
                  </p>
                </div>
              </div>

              <div className="animate-float-delayed hidden sm:flex items-center gap-2.5 absolute top-5 -left-3 bg-[var(--surface)] border border-[var(--border)] rounded-[12px] px-4 py-3">
                <div className="w-9 h-9 rounded-[8px] bg-[var(--bg)] border border-[var(--border)] flex items-center justify-center shrink-0">
                  <FileDown className="w-4 h-4 text-[var(--accent)]" />
                </div>
                <div>
                  <p className="text-[13px] font-bold text-[var(--text)] leading-tight">
                    جاهز للإرسال PDF
                  </p>
                  <p className="text-[12px] text-[var(--muted)] mt-0.5">
                    غلاف وصفحات مرتبة
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Sales Rep Workflow Steps */}
        <section className="border-y border-[var(--border)] bg-[var(--surface)]">
          <div className="max-w-[1200px] mx-auto px-4 sm:px-6 py-14 sm:py-16">
            <RevealSection className="max-w-[560px] mb-10">
              <h2 className="text-[24px] sm:text-[28px] font-bold text-[var(--text)] mb-2">
                مصمم لسرعة المندوب أثناء البيع
              </h2>
              <p className="text-[15px] text-[var(--muted)] leading-relaxed">
                ثلاث خطوات بسيطة لعرض السعر الصحيح ومشاركة الأصناف للعميل دون انتظار ملفات ثقيلة.
              </p>
            </RevealSection>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              {WORKFLOW_STEPS.map((step, i) => {
                const Icon = step.icon;
                return (
                  <RevealSection key={step.number} delayMs={i * 90}>
                    <div className="h-full rounded-[12px] border border-[var(--border)] bg-[var(--bg)] p-6 flex flex-col gap-4 transition-colors duration-200 hover:border-[#CBC4B8]">
                      <div className="flex items-center justify-between">
                        <div className="w-11 h-11 rounded-[10px] bg-[var(--surface)] border border-[var(--border)] flex items-center justify-center">
                          <Icon className="w-5 h-5 text-[var(--accent)]" strokeWidth={1.7} />
                        </div>
                        <span className="text-[13px] font-bold text-[var(--muted)] tabular-nums">
                          {step.number}
                        </span>
                      </div>
                      <div>
                        <h3 className="text-[17px] font-bold text-[var(--text)] mb-2">
                          {step.title}
                        </h3>
                        <p className="text-[15px] text-[var(--muted)] leading-relaxed">
                          {step.body}
                        </p>
                      </div>
                    </div>
                  </RevealSection>
                );
              })}
            </div>
          </div>
        </section>

        {/* Product Showcase Tiles */}
        <section className="max-w-[1200px] mx-auto px-4 sm:px-6 py-14 sm:py-16">
          <RevealSection className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
            <div>
              <h2 className="text-[24px] sm:text-[28px] font-bold text-[var(--text)] mb-1.5">
                عرض هادئ يبرز تفاصيل المنتج
              </h2>
              <p className="text-[15px] text-[var(--muted)]">
                صفحات مرتبة تعرض فقط الأصناف التي تملك صوراً واضحة وصالحة.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onEnterCatalog()}
              className="min-h-[44px] px-4 rounded-[10px] border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] text-[14px] font-medium inline-flex items-center justify-center gap-1.5 hover:bg-[var(--bg)] transition-colors cursor-pointer shrink-0"
            >
              <span>تصفح جميع الأصناف</span>
              <ArrowLeft className="w-4 h-4" />
            </button>
          </RevealSection>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {SHOWCASE_TILES.map((tile, i) => (
              <RevealSection key={tile.title} delayMs={i * 90}>
                <button
                  type="button"
                  onClick={() => onEnterCatalog()}
                  className="group w-full text-right rounded-[12px] border border-[var(--border)] bg-[var(--surface)] overflow-hidden flex flex-col h-full transition-colors duration-200 hover:border-[#CBC4B8] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] cursor-pointer"
                >
                  <div className="aspect-[4/3] w-full overflow-hidden bg-[var(--bg)]">
                    <img
                      src={tile.image}
                      alt={tile.title}
                      loading="lazy"
                      className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                    />
                  </div>
                  <div className="p-4 flex-1 flex flex-col justify-between gap-1">
                    <h3 className="text-[16px] font-bold text-[var(--text)]">
                      {tile.title}
                    </h3>
                    <p className="text-[14px] text-[var(--muted)] leading-relaxed">
                      {tile.subtitle}
                    </p>
                  </div>
                </button>
              </RevealSection>
            ))}
          </div>
        </section>

        {/* Practical Advantages + Live Theme Switcher */}
        <section className="border-t border-[var(--border)] bg-[var(--surface)]">
          <div className="max-w-[1200px] mx-auto px-4 sm:px-6 py-12 sm:py-14 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
            <RevealSection className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="p-4 rounded-[12px] border border-[var(--border)] bg-[var(--bg)]">
                <Smartphone className="w-5 h-5 text-[var(--accent)] mb-2.5" strokeWidth={1.7} />
                <h3 className="text-[15px] font-bold text-[var(--text)] mb-1">
                  مريح على الموبايل
                </h3>
                <p className="text-[13px] text-[var(--muted)] leading-relaxed">
                  صفحات خفيفة وأزرار واضحة للتصفح السريع أثناء الزيارة.
                </p>
              </div>
              <div className="p-4 rounded-[12px] border border-[var(--border)] bg-[var(--bg)]">
                <WifiOff className="w-5 h-5 text-[var(--accent)] mb-2.5" strokeWidth={1.7} />
                <h3 className="text-[15px] font-bold text-[var(--text)] mb-1">
                  يعمل بدون إنترنت
                </h3>
                <p className="text-[13px] text-[var(--muted)] leading-relaxed">
                  بعد أول تحميل تُحفظ نسخة محلية لعرضها حتى لو انقطع الاتصال.
                </p>
              </div>
              <div className="p-4 rounded-[12px] border border-[var(--border)] bg-[var(--bg)]">
                <RefreshCw className="w-5 h-5 text-[var(--accent)] mb-2.5" strokeWidth={1.7} />
                <h3 className="text-[15px] font-bold text-[var(--text)] mb-1">
                  تحديث تلقائي
                </h3>
                <p className="text-[13px] text-[var(--muted)] leading-relaxed">
                  أي تعديل في الأسعار داخل Google Sheet يظهر للمندوب مباشرة.
                </p>
              </div>
            </RevealSection>

            <RevealSection delayMs={100} className="lg:col-span-5 space-y-3">
              <h2 className="text-[19px] font-bold text-[var(--text)]">
                جرّب ألوان التصميم الآن
              </h2>
              <p className="text-[14px] text-[var(--muted)] leading-relaxed">
                اختر اللون الأنسب لهوية شركتك وسينطبق فوراً على الصفحة الرئيسية والكتالوج.
              </p>
              <div className="pt-1">
                <ThemePicker theme={theme} onChange={onChangeTheme} variant="inline" />
              </div>
            </RevealSection>
          </div>
        </section>
      </main>

      <footer className="border-t border-[var(--border)] bg-[var(--bg)]">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6 py-5 flex flex-wrap items-center justify-between gap-3 text-[13px] text-[var(--muted)]">
          <span>{companyName}</span>
          <button
            type="button"
            onClick={() => onEnterCatalog()}
            className="font-medium text-[var(--text)] hover:text-[var(--accent)] transition-colors cursor-pointer"
          >
            فتح الكتالوج
          </button>
        </div>
      </footer>
    </div>
  );
};
