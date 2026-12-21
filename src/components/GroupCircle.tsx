import React, { useState } from 'react';
import { LayoutGrid } from 'lucide-react';
import { ProductImage } from './ProductImage.tsx';

interface GroupCircleProps {
  label: string;
  imageId?: string | null;
  productCode?: string;
  active: boolean;
  isAll?: boolean;
  onClick: () => void;
}

export const GroupCircle: React.FC<GroupCircleProps> = ({
  label,
  imageId,
  productCode = '',
  active,
  isAll = false,
  onClick,
}) => {
  const [failed, setFailed] = useState(false);

  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className="group flex flex-col items-center gap-1.5 shrink-0 w-[72px] focus:outline-none cursor-pointer"
    >
      <span
        className={`w-[62px] h-[62px] rounded-full bg-white overflow-hidden flex items-center justify-center transition-all ${
          active
            ? 'ring-2 ring-[#1F4D3F] ring-offset-2 ring-offset-[var(--bg)]'
            : 'border border-[var(--border)] group-hover:border-[#1F4D3F]/40'
        }`}
      >
        {isAll || !imageId || failed ? (
          <LayoutGrid
            className="w-6 h-6 text-[#1F4D3F]"
            strokeWidth={isAll ? 1.9 : 1.5}
          />
        ) : (
          <ProductImage
            imageId={imageId}
            productCode={productCode}
            alt={label}
            size={800}
            variant="circle"
            onFinalError={() => setFailed(true)}
          />
        )}
      </span>
      <span
        className={`text-[12px] leading-[1.3] text-center w-full line-clamp-2 ${
          active ? 'font-bold text-[#1F4D3F]' : 'font-medium text-[var(--text)]'
        }`}
      >
        {label}
      </span>
    </button>
  );
};
