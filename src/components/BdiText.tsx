import React from 'react';

interface BdiTextProps {
  text: string;
  className?: string;
}

/**
 * Matches Latin/model tokens such as "SK-7331 - L", "A12", "200W", "500ML",
 * or hyphenated/spaced uppercase code sequences inside Arabic product names.
 */
const LATIN_SEGMENT_RE =
  /([A-Za-z][A-Za-z0-9]*(?:[\s\-_/×*.+]+[A-Za-z0-9]+)*)/g;

export const BdiText: React.FC<BdiTextProps> = ({ text, className }) => {
  if (!text) return null;
  const parts = text.split(LATIN_SEGMENT_RE);

  return (
    <span className={className}>
      {parts.map((part, idx) => {
        if (!part) return null;
        if (idx % 2 === 1) {
          return (
            <bdi key={idx} dir="ltr" className="unicode-isolate">
              {part}
            </bdi>
          );
        }
        return <React.Fragment key={idx}>{part}</React.Fragment>;
      })}
    </span>
  );
};
