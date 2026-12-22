import { useEffect, useState } from 'react';
import type { CatalogResponse, Product, PublicConfigResponse } from '../types/catalog.ts';
import { getProxiedImageUrl } from './drive.ts';

const CATALOG_CACHE_KEY = 'dream_catalog_offline_v2';
const CONFIG_CACHE_KEY = 'dream_config_offline_v1';
const SAVED_AT_KEY = 'dream_offline_saved_at_v1';
export const OFFLINE_IMAGE_CACHE = 'dream-catalog-images-v1';

export interface OfflineSaveProgress {
  loaded: number;
  total: number;
  failed: number;
}

export function saveOfflineCatalog(data: CatalogResponse): void {
  try {
    if (!Array.isArray(data.products) || data.products.length === 0) return;
    window.localStorage.setItem(CATALOG_CACHE_KEY, JSON.stringify(data));
    if (!window.localStorage.getItem(SAVED_AT_KEY)) {
      window.localStorage.setItem(SAVED_AT_KEY, new Date().toISOString());
    }
  } catch {
    // Storage full or unavailable
  }
}

export function readOfflineCatalog(): CatalogResponse | null {
  try {
    const raw =
      window.localStorage.getItem(CATALOG_CACHE_KEY) ||
      window.localStorage.getItem('dream_catalog_offline_v1');
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CatalogResponse>;
    if (!Array.isArray(parsed.products) || parsed.products.length === 0) return null;
    return parsed as CatalogResponse;
  } catch {
    return null;
  }
}

export function saveOfflineConfig(config: PublicConfigResponse): void {
  try {
    // Never persist admin authentication state in localStorage
    const safe: PublicConfigResponse = {
      ...config,
      adminAuthenticated: false,
    };
    window.localStorage.setItem(CONFIG_CACHE_KEY, JSON.stringify(safe));
  } catch {
    // Storage full or unavailable
  }
}

export function readOfflineConfig(): PublicConfigResponse | null {
  try {
    const raw = window.localStorage.getItem(CONFIG_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PublicConfigResponse>;
    if (typeof parsed.companyName !== 'string') return null;
    return {
      companyName: parsed.companyName,
      requiresAccessCode: Boolean(parsed.requiresAccessCode),
      authenticated: Boolean(parsed.authenticated),
      hasLogo: Boolean(parsed.hasLogo),
      sheetConfigured: Boolean(parsed.sheetConfigured),
      adminConfigured: Boolean(parsed.adminConfigured),
      adminAuthenticated: false,
    };
  } catch {
    return null;
  }
}

export function getOfflineSavedAt(): string | null {
  try {
    return window.localStorage.getItem(SAVED_AT_KEY);
  } catch {
    return null;
  }
}

export function setOfflineSavedAt(iso = new Date().toISOString()): void {
  try {
    window.localStorage.setItem(SAVED_AT_KEY, iso);
  } catch {
    // Ignore storage errors
  }
}

export function clearOfflineCatalog(): void {
  try {
    window.localStorage.removeItem(CATALOG_CACHE_KEY);
    window.localStorage.removeItem('dream_catalog_offline_v1');
    window.localStorage.removeItem(CONFIG_CACHE_KEY);
    window.localStorage.removeItem(SAVED_AT_KEY);
  } catch {
    // Ignore storage errors
  }
  if (typeof caches !== 'undefined') {
    caches.delete(OFFLINE_IMAGE_CACHE).catch(() => undefined);
  }
}

/**
 * Saves all product images into the Cache API (`dream-catalog-images-v1`)
 * via same-origin `/api/image?id=...&sz=400` (~3.4x smaller than sz=800) so
 * grid cards, zoomed view, and direct PDF export all work fast without internet.
 */
export async function cacheCatalogImagesOffline(
  products: Product[],
  onProgress?: (progress: OfflineSaveProgress) => void,
  signal?: AbortSignal
): Promise<OfflineSaveProgress> {
  const urls = Array.from(
    new Set(
      products
        .map((p) => getProxiedImageUrl(p.imageId, 400))
        .filter((u): u is string => Boolean(u))
    )
  );

  const total = urls.length;
  let loaded = 0;
  let failed = 0;
  onProgress?.({ loaded, total, failed });

  if (total === 0 || typeof caches === 'undefined') {
    return { loaded: 0, total, failed: 0 };
  }

  const cache = await caches.open(OFFLINE_IMAGE_CACHE);
  const CONCURRENCY = 10;
  let cursor = 0;

  async function worker() {
    while (cursor < urls.length) {
      if (signal?.aborted) return;
      const idx = cursor;
      cursor += 1;
      const url = urls[idx];

      try {
        const existing = await cache.match(url);
        if (!existing) {
          const response = await fetch(url, { signal, credentials: 'same-origin' });
          if (response.ok) {
            await cache.put(url, response.clone());
          } else {
            failed += 1;
          }
        }
      } catch {
        if (!signal?.aborted) {
          failed += 1;
        }
      } finally {
        loaded += 1;
        if (!signal?.aborted) {
          onProgress?.({ loaded, total, failed });
        }
      }
    }
  }

  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, urls.length) }, () => worker()));
  if (!signal?.aborted && failed < total) {
    setOfflineSavedAt(new Date().toISOString());
  }
  return { loaded, total, failed };
}

export async function getOfflineCachedImageCount(): Promise<number> {
  try {
    if (typeof caches === 'undefined') return 0;
    const cache = await caches.open(OFFLINE_IMAGE_CACHE);
    const keys = await cache.keys();
    return keys.length;
  } catch {
    return 0;
  }
}

export function useOnlineStatus(): boolean {
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  return isOnline;
}

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);

  useEffect(() => {
    const standalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    setIsInstalled(standalone);

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  const install = async () => {
    if (!deferredPrompt) return false;
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      setIsInstalled(true);
      setDeferredPrompt(null);
      return true;
    }
    return false;
  };

  return {
    isInstallable: Boolean(deferredPrompt) && !isInstalled,
    isInstalled,
    install,
  };
}
