import React, { useEffect, useRef, useState } from 'react';
import { getDriveThumbnailUrl } from '../lib/drive.ts';

interface ProductImageProps {
  imageId: string | null;
  productCode: string;
  alt: string;
  size?: 400 | 1000;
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
  size = 400,
  eager = false,
  highPriority = false,
  onLoadSuccess,
  onFinalError,
  className = '',
}) => {
  const baseUrl = getDriveThumbnailUrl(imageId, size);
  const [attempt, setAttempt] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(!baseUrl);
  const retryTimerRef = useRef<number | null>(null);

  useEffect(() => {
    setAttempt(0);
    setLoaded(false);
    setFailed(!baseUrl);
    return () => {
      if (retryTimerRef.current !== null) {
        window.clearTimeout(retryTimerRef.current);
      }
    };
  }, [baseUrl, productCode]);

  const src = baseUrl
    ? attempt === 0
      ? baseUrl
      : `${baseUrl}&_r=${attempt}`
    : null;

  const handleLoad = () => {
    setLoaded(true);
    setFailed(false);
    onLoadSuccess?.(productCode);
  };

  const handleError = () => {
    if (attempt < 1 && baseUrl) {
      // Retry once after a short delay for transient Drive hiccups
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
        className={`w-full h-full flex items-center justify-center bg-[var(--surface)] text-[var(--muted)] text-xs text-center p-2 select-none ${className}`}
        aria-label="الصورة غير متاحة"
      >
        <span>تعذر تحميل الصورة</span>
      </div>
    );
  }

  return (
    <div className={`relative w-full h-full flex items-center justify-center ${className}`}>
      {!loaded && (
        <div
          className="absolute inset-0 bg-[#F3EFE8] animate-pulse rounded-[6px]"
          aria-hidden="true"
        />
      )}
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
    </div>
  );
};
