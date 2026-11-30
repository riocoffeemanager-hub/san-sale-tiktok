import { useState } from 'react';
import { Package } from 'lucide-react';

interface ProductThumbProps {
  src?: string;
  alt: string;
  size?: 'sm' | 'md' | 'lg';
}

export function ProductThumb({ src, alt, size = 'md' }: ProductThumbProps) {
  const [failed, setFailed] = useState(false);

  const dims =
    size === 'sm'
      ? 'w-11 h-11 rounded-md'
      : size === 'lg'
      ? 'w-24 h-24 rounded-lg'
      : 'w-16 h-16 rounded-lg';

  if (!src || failed) {
    return (
      <div
        className={`${dims} shrink-0 bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-400`}
        aria-label={alt}
      >
        <Package className="w-5 h-5" aria-hidden="true" />
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`${dims} shrink-0 object-cover bg-slate-100 border border-slate-200`}
    />
  );
}
