export type ThemeId = 'forest' | 'navy' | 'burgundy' | 'charcoal';

export interface ThemeOption {
  id: ThemeId;
  label: string;
  swatch: string;
  bg: string;
}

export const THEME_OPTIONS: ThemeOption[] = [
  { id: 'forest', label: 'أخضر داكن', swatch: '#1F4D3F', bg: '#FAF8F5' },
  { id: 'navy', label: 'كحلي كلاسيكي', swatch: '#1B365D', bg: '#F6F7FA' },
  { id: 'burgundy', label: 'عنابي دافئ', swatch: '#6D2E3B', bg: '#FBF7F7' },
  { id: 'charcoal', label: 'فحمي أنيق', swatch: '#26292B', bg: '#F5F5F3' },
];

const STORAGE_KEY = 'dream_catalog_theme_v1';

export function readSavedTheme(): ThemeId {
  try {
    const val = window.localStorage.getItem(STORAGE_KEY);
    if (
      val === 'forest' ||
      val === 'navy' ||
      val === 'burgundy' ||
      val === 'charcoal'
    ) {
      return val;
    }
  } catch {
    // Ignore storage failures
  }
  return 'forest';
}

export function applyTheme(theme: ThemeId): void {
  if (typeof document !== 'undefined') {
    document.documentElement.setAttribute('data-theme', theme);
    const option = THEME_OPTIONS.find((t) => t.id === theme);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta && option) {
      meta.setAttribute('content', option.swatch);
    }
  }
  try {
    window.localStorage.setItem(STORAGE_KEY, theme);
  } catch {
    // Ignore storage failures
  }
}
