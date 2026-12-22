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
      className="group flex flex-col items-center gap-2 shrink-0 w-[74px] focus:outline-none cursor-pointer"
    >
      <span
        className={`w-[64px] h-[64px] rounded-full overflow-hidden flex items-center justify-center transition-all duration-200 ${
          isAll && active
            ? 'bg-gradient-to-br from-[#14362B] to-[#2B6955] ring-2 ring-[#C29642] ring-offset-2 ring-offset-[var(--bg)] shadow-[0_8px_18px_-8px_rgba(20,54,43,0.65)]'
            : active
            ? 'bg-white ring-2 ring-[#1F4D3F] ring-offset-2 ring-offset-[var(--bg)] shadow-[0_8px_18px_-8px_rgba(31,77,63,0.65)]'
            : 'bg-white border border-[#D4DFD8] shadow-[0_2px_8px_rgba(23,33,29,0.06)] group-hover:border-[#1F4D3F]/60 group-hover:shadow-[0_6px_14px_-8px_rgba(31,77,63,0.35)]'
        }`}
      >
        {isAll || !imageId || failed ? (
          <LayoutGrid
            className={`w-6 h-6 transition-colors ${
              isAll && active ? 'text-[#E8CA82]' : 'text-[#1F4D3F]'
            }`}
            strokeWidth={isAll ? 2 : 1.5}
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
          active
            ? 'font-bold text-[#14362B]'
            : 'font-medium text-[var(--text)]/85 group-hover:text-[#1F4D3F]'
        }`}
      >
        {label}
      </span>
    </button>
  );
};
