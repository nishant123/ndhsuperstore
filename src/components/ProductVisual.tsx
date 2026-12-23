import { useState } from 'react';

interface ProductVisualProps {
  src: string;
  alt: string;
  label: string;
  category?: string;
  className?: string;
  priority?: boolean;
}

const RETAIL_PACK_RE = /open(food|beauty|products)facts\.org|^\/products\//i;
const FULL_BLEED_LOCAL_RE = /^\/products\/(kings-|kingi-|purple-printed|lotpot-|chacha-|adrak|arbi|baby-corn|baby-onion|beetroot|bhajji-chilli|bitter-gourd|bottle-gourd|brocolli|button-mushroom|cabbage|cauliflower|coriander-leaves|corn-cob|desi-tomato|lemon|long-green-brinjal|mint-leaves|orange-carrot|potato|raw-banana|red-chilli-pepper|sweet-corn|tinda|tori)\.webp$/i;

export function ProductVisual({
  src,
  alt,
  label,
  category,
  className = '',
  priority = false,
}: ProductVisualProps) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const failed = failedSrc === src;

  if (!src || failed) {
    return (
      <div
        className={`w-full h-full bg-[#eef2ec] flex flex-col items-center justify-center p-6 text-center select-none ${className}`}
        role="img"
        aria-label={alt}
      >
        <svg
          width="68"
          height="84"
          viewBox="0 0 68 84"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="mb-3 text-emerald-900"
          aria-hidden="true"
        >
          <path
            d="M17 22H51L55 72C55 74.2091 53.2091 76 51 76H17C14.7909 76 13 74.2091 13 72L17 22Z"
            stroke="currentColor"
            strokeWidth="1.6"
            fill="#ffffff"
            fillOpacity="0.8"
          />
          <path
            d="M17 22L21 12H47L51 22"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinejoin="round"
            fill="#e5ece1"
          />
          <path d="M23 12C23 8.5 27 6 34 6C41 6 45 8.5 45 12" stroke="currentColor" strokeWidth="1.4" />
          <line x1="22" y1="42" x2="46" y2="42" stroke="currentColor" strokeOpacity="0.3" strokeWidth="1.3" />
          <line x1="25" y1="49" x2="43" y2="49" stroke="currentColor" strokeOpacity="0.22" strokeWidth="1.2" />
          <circle cx="34" cy="34" r="3" stroke="currentColor" strokeOpacity="0.5" strokeWidth="1.2" />
        </svg>
        <p className="text-xs font-medium text-zinc-800 max-w-[18ch] leading-snug">{label}</p>
        {category ? <p className="text-[11px] text-zinc-500 mt-1">{category}</p> : null}
      </div>
    );
  }

  const isRetailPack = RETAIL_PACK_RE.test(src) && !FULL_BLEED_LOCAL_RE.test(src);

  return (
    <img
      src={src}
      alt={alt}
      loading={priority ? 'eager' : 'lazy'}
      fetchPriority={priority ? 'high' : 'auto'}
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => setFailedSrc(src)}
      className={`w-full h-full ${isRetailPack ? 'object-contain bg-white p-2.5' : 'object-cover'} ${className}`}
    />
  );
}
