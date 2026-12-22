import React from 'react';

interface CoverIllustrationProps {
  className?: string;
}

/**
 * Original minimal editorial illustration of kitchenware on a wooden shelf:
 * glass storage jars, a pouring jug, a classic pepper mill, and a wooden cutting board.
 * Flat shapes, zero gradients, designed to print crisply in 108x192mm PDFs.
 */
export const CoverIllustration: React.FC<CoverIllustrationProps> = ({
  className = '',
}) => (
  <svg
    viewBox="0 0 640 260"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    {/* Soft recessed wall arch behind shelf with subtle brass trim */}
    <path
      d="M104 206V116C104 57.458 151.458 10 210 10H430C488.542 10 536 57.458 536 116V206H104Z"
      fill="#E8F0EC"
    />
    <path
      d="M114 206V118C114 64.981 156.981 22 210 22H430C483.019 22 526 64.981 526 118V206"
      stroke="#C9A255"
      strokeWidth="2"
      strokeDasharray="6 6"
      fill="none"
    />

    {/* Leaning wooden cutting board (back left) */}
    <g transform="translate(88, 72)">
      <rect x="0" y="24" width="94" height="110" rx="14" fill="#CE9E68" />
      <rect x="0" y="24" width="94" height="110" rx="14" stroke="#855E37" strokeWidth="2.5" />
      <path d="M35 24V12C35 5.373 40.373 0 47 0C53.627 0 59 5.373 59 12V24" fill="#CE9E68" stroke="#855E37" strokeWidth="2.5" />
      <circle cx="47" cy="11" r="4" fill="#F7F4EE" />
      <line x1="20" y1="42" x2="20" y2="116" stroke="#B68450" strokeWidth="2" strokeLinecap="round" />
      <line x1="74" y1="48" x2="74" y2="112" stroke="#B68450" strokeWidth="2" strokeLinecap="round" />
    </g>

    {/* Tall glass storage jar with cork lid */}
    <g transform="translate(202, 76)">
      <rect x="16" y="0" width="54" height="18" rx="4" fill="#C49A52" stroke="#7E5E2A" strokeWidth="2.2" />
      <rect x="19" y="18" width="48" height="10" rx="2" fill="#FFFFFF" stroke="#1F4D3F" strokeWidth="2.2" />
      <rect x="4" y="28" width="78" height="102" rx="12" fill="#FFFFFF" stroke="#1F4D3F" strokeWidth="2.5" />
      <rect x="10" y="72" width="66" height="52" rx="6" fill="#CFE2D9" />
      <rect x="20" y="52" width="46" height="28" rx="3" fill="#FBF6EA" stroke="#C9A255" strokeWidth="1.8" />
      <line x1="28" y1="62" x2="58" y2="62" stroke="#1F4D3F" strokeWidth="2.2" strokeLinecap="round" />
      <line x1="33" y1="70" x2="53" y2="70" stroke="#B98E3F" strokeWidth="1.8" strokeLinecap="round" />
      <line x1="15" y1="38" x2="15" y2="64" stroke="#DCE7E1" strokeWidth="3" strokeLinecap="round" />
    </g>

    {/* Shorter wide glass jar */}
    <g transform="translate(302, 114)">
      <rect x="14" y="0" width="56" height="15" rx="4" fill="#C49A52" stroke="#7E5E2A" strokeWidth="2.2" />
      <rect x="17" y="15" width="50" height="9" rx="2" fill="#FFFFFF" stroke="#1F4D3F" strokeWidth="2.2" />
      <rect x="4" y="24" width="76" height="68" rx="11" fill="#FFFFFF" stroke="#1F4D3F" strokeWidth="2.5" />
      <rect x="10" y="52" width="64" height="34" rx="5" fill="#F1E1BE" />
      <line x1="15" y1="33" x2="15" y2="48" stroke="#DCE7E1" strokeWidth="3" strokeLinecap="round" />
    </g>

    {/* Ceramic pouring jug / carafe */}
    <g transform="translate(402, 66)">
      <path
        d="M72 48C94 48 98 88 72 96"
        stroke="#163A2F"
        strokeWidth="6.5"
        strokeLinecap="round"
        fill="none"
      />
      <path
        d="M72 48C94 48 98 88 72 96"
        stroke="#E8F0EC"
        strokeWidth="2.2"
        strokeLinecap="round"
        fill="none"
      />
      <path
        d="M16 14C16 10 22 6 38 6H52C58 6 62 12 62 18L66 56L72 118C73 130 64 140 52 140H26C14 140 5 130 6 118L14 54L16 14Z"
        fill="#1F4D3F"
      />
      <path d="M16 14L4 8L14 26Z" fill="#1F4D3F" />
      {/* Gold decorative band */}
      <rect x="10" y="92" width="58" height="10" fill="#D4AE5F" />
      <line x1="14" y1="112" x2="64" y2="112" stroke="#E8F0EC" strokeWidth="2.2" />
    </g>

    {/* Classic turned wooden pepper mill (right) */}
    <g transform="translate(506, 82)">
      <circle cx="24" cy="6" r="5" fill="#C9A255" />
      <path
        d="M6 26C6 16 14 10 24 10C34 10 42 16 42 26V36H6V26Z"
        fill="#2C5E4D"
        stroke="#163A2F"
        strokeWidth="2"
      />
      <rect x="7" y="36" width="34" height="6" rx="2" fill="#D4AE5F" stroke="#7E5E2A" strokeWidth="1.8" />
      <path
        d="M11 42H37L33 68L41 114C42 119 38 124 32 124H16C10 124 6 119 7 114L15 68L11 42Z"
        fill="#A4774B"
        stroke="#634427"
        strokeWidth="2"
      />
      <rect x="9" y="114" width="30" height="6" rx="2" fill="#634427" />
    </g>

    {/* Minimal wooden shelf */}
    <rect x="52" y="206" width="536" height="14" rx="4" fill="#8C6239" />
    <rect x="52" y="206" width="536" height="5" rx="2" fill="#B98A56" />
    <path d="M126 220H142L126 244V220Z" fill="#6B4A2B" />
    <path d="M514 220H498L514 244V220Z" fill="#6B4A2B" />
  </svg>
);
