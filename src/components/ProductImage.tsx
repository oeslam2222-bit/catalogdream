import React, { useEffect, useMemo, useRef, useState } from 'react';
import { getDriveThumbnailUrl, getProxiedImageUrl } from '../lib/drive.ts';
import {
  DEFAULT_SQUARE_CROP,
  IMAGE_CROP_OVERRIDES,
  computeCropStyle,
  isNearlySquare,
  type CropBox,
} from '../config/imageCropOverrides.ts';

export type ProductImageVariant = 'card' | 'detail' | 'circle' | 'print';

interface ProductImageProps {
  imageId: string | null;
  productCode: string;
  alt: string;
  size?: 400 | 800 | 1000 | 1600;
  variant?: ProductImageVariant;
  disableCrop?: boolean;
  /** Print/PDF variant: render inside a fixed-height frame with a centered crop. */
  fixedFrame?: boolean;
  eager?: boolean;
  highPriority?: boolean;
  onLoadSuccess?: (productCode: string) => void;
  onFinalError?: (productCode: string) => void;
  className?: string;
}

export const ProductImage: React.FC<ProductImageProps> = ({
  imageId,
  productCode,
  alt,
  size = 800,
  variant = 'card',
  disableCrop = false,
  fixedFrame = false,
  eager = false,
  highPriority = false,
  onLoadSuccess,
  onFinalError,
  className = '',
}) => {
  const baseUrl =
    variant === 'print'
      ? getProxiedImageUrl(imageId, size)
      : getDriveThumbnailUrl(imageId, size);
  const [attempt, setAttempt] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(!baseUrl);
  const [naturalDims, setNaturalDims] = useState<{ w: number; h: number } | null>(null);
  const retryTimerRef = useRef<number | null>(null);

  useEffect(() => {
    setAttempt(0);
    setLoaded(false);
    setFailed(!baseUrl);
    setNaturalDims(null);
    return () => {
      if (retryTimerRef.current !== null) {
        window.clearTimeout(retryTimerRef.current);
      }
    };
  }, [baseUrl, productCode]);

  const override = IMAGE_CROP_OVERRIDES[productCode];

  const activeCrop: CropBox | null = useMemo(() => {
    if (disableCrop) return null;
    if (override === 'contain') return null;
    if (override) return override;
    if (!naturalDims) return null;
    return isNearlySquare(naturalDims.w, naturalDims.h) ? DEFAULT_SQUARE_CROP : null;
  }, [disableCrop, override, naturalDims]);

  const cropCss = useMemo(
    () => (activeCrop ? computeCropStyle(activeCrop) : null),
    [activeCrop]
  );

  const src = baseUrl
    ? attempt === 0
      ? baseUrl
      : `${baseUrl}&_r=${attempt}`
    : null;

  const handleLoad = (e: React.SyntheticEvent<HTMLImageElement>) => {
    const img = e.currentTarget;
    setNaturalDims({ w: img.naturalWidth, h: img.naturalHeight });
    setLoaded(true);
    setFailed(false);
    onLoadSuccess?.(productCode);
  };

  const handleError = () => {
    if (attempt < 1 && baseUrl) {
      retryTimerRef.current = window.setTimeout(() => {
        setAttempt(1);
      }, 350);
      return;
    }
    setFailed(true);
    onFinalError?.(productCode);
  };

  if (!src || failed) {
    return (
      <div
        className={`relative w-full h-full flex items-center justify-center bg-[#FAF8F5] text-[var(--muted)] text-[12px] text-center p-2 select-none ${
          variant === 'circle' ? 'rounded-full' : ''
        } ${className}`}
        aria-label="الصورة غير متاحة"
      >
        {variant !== 'circle' && <span>الصورة غير متاحة</span>}
      </div>
    );
  }

  // Group circle: use the exact same cropped box, then center it with cover inside the 62px circle
  if (variant === 'circle') {
    const visibleW = activeCrop ? activeCrop.right - activeCrop.left : 87;
    const visibleH = activeCrop ? activeCrop.bottom - activeCrop.top : 74.5;
    const isLandscapeCrop = visibleW >= visibleH;

    return (
      <div className={`relative w-full h-full overflow-hidden rounded-full bg-white ${className}`}>
        {!loaded && (
          <div className="absolute inset-0 bg-[#F3EFE8] animate-pulse" aria-hidden="true" />
        )}
        {activeCrop && cropCss ? (
          <div
            className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 overflow-hidden"
            style={{
              aspectRatio: cropCss.aspectRatio,
              height: isLandscapeCrop ? '100%' : 'auto',
              width: isLandscapeCrop ? 'auto' : '100%',
            }}
          >
            <img
              src={src}
              alt={alt}
              loading={eager ? 'eager' : 'lazy'}
              decoding={eager ? 'sync' : 'async'}
              referrerPolicy="no-referrer"
              onLoad={handleLoad}
              onError={handleError}
              className={`absolute max-w-none transition-opacity duration-200 ${
                loaded ? 'opacity-100' : 'opacity-0'
              }`}
              style={{
                width: cropCss.width,
                height: cropCss.height,
                left: cropCss.left,
                top: cropCss.top,
              }}
            />
          </div>
        ) : (
          <img
            src={src}
            alt={alt}
            loading={eager ? 'eager' : 'lazy'}
            decoding={eager ? 'sync' : 'async'}
            referrerPolicy="no-referrer"
            onLoad={handleLoad}
            onError={handleError}
            className={`w-full h-full object-contain p-1.5 transition-opacity duration-200 ${
              loaded ? 'opacity-100' : 'opacity-0'
            }`}
          />
        )}
      </div>
    );
  }

  // Print/PDF export: fill a fixed-height frame with the cropped image centered
  if (fixedFrame) {
    return (
      <div className="relative w-full h-full flex items-center justify-center overflow-hidden bg-white">
        {!loaded && (
          <div className="absolute inset-0 bg-[#F3EFE8]" aria-hidden="true" />
        )}
        {activeCrop && cropCss ? (
          <div
            className="relative overflow-hidden h-full shrink-0"
            style={{ aspectRatio: cropCss.aspectRatio }}
          >
            <img
              src={src}
              alt={alt}
              loading="eager"
              decoding="sync"
              referrerPolicy="no-referrer"
              onLoad={handleLoad}
              onError={handleError}
              className="absolute max-w-none"
              style={{
                width: cropCss.width,
                height: cropCss.height,
                left: cropCss.left,
                top: cropCss.top,
              }}
            />
          </div>
        ) : (
          <img
            src={src}
            alt={alt}
            loading="eager"
            decoding="sync"
            referrerPolicy="no-referrer"
            onLoad={handleLoad}
            onError={handleError}
            className="w-full h-full object-contain"
          />
        )}
      </div>
    );
  }

  // Standard card, detail, and print layout: wrapper aspect-ratio matches kept crop area (87/74.5)
  const wrapperAspect = cropCss ? cropCss.aspectRatio : '87 / 74.5';

  return (
    <div
      className={`relative w-full overflow-hidden bg-white ${className}`}
      style={{ aspectRatio: wrapperAspect }}
    >
      {!loaded && (
        <div
          className="absolute inset-0 bg-[#F3EFE8] animate-pulse"
          aria-hidden="true"
        />
      )}
      {activeCrop && cropCss ? (
        <img
          src={src}
          alt={alt}
          loading={eager ? 'eager' : 'lazy'}
          decoding={eager ? 'sync' : 'async'}
          fetchPriority={highPriority ? 'high' : undefined}
          referrerPolicy="no-referrer"
          onLoad={handleLoad}
          onError={handleError}
          className={`absolute max-w-none transition-opacity duration-200 ${
            loaded ? 'opacity-100' : 'opacity-0'
          }`}
          style={{
            width: cropCss.width,
            height: cropCss.height,
            left: cropCss.left,
            top: cropCss.top,
          }}
        />
      ) : (
        <img
          src={src}
          alt={alt}
          loading={eager ? 'eager' : 'lazy'}
          decoding={eager ? 'sync' : 'async'}
          fetchPriority={highPriority ? 'high' : undefined}
          referrerPolicy="no-referrer"
          onLoad={handleLoad}
          onError={handleError}
          className={`w-full h-full object-contain transition-opacity duration-200 ${
            loaded ? 'opacity-100' : 'opacity-0'
          }`}
        />
      )}
    </div>
  );
};
