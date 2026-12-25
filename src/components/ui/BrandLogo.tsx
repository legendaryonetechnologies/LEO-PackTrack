import { useState } from 'react';
import { PackageCheck } from 'lucide-react';
import { cn } from '../../lib/utils';

interface BrandLogoProps {
  compact?: boolean;
  className?: string;
}

export function BrandLogo({ compact = false, className }: BrandLogoProps) {
  const [srcIndex, setSrcIndex] = useState(0);
  const sources = ['/logo.png', 'https://www.legendaryone.in/logo.png'];

  if (srcIndex >= sources.length) {
    return (
      <div
        className={cn(
          'inline-flex items-center justify-center rounded-md bg-brand-700 text-white font-bold shrink-0',
          compact ? 'h-8 w-8 text-xs' : 'h-9 w-9 text-sm',
          className
        )}
        aria-label="Legendary One logo"
      >
        <PackageCheck className="h-4 w-4" />
      </div>
    );
  }

  return (
    <img
      src={sources[srcIndex]}
      alt="Legendary One"
      onError={() => setSrcIndex((i) => i + 1)}
      className={cn(
        'object-contain rounded bg-white/95 p-0.5 border border-border shrink-0',
        compact ? 'h-8 w-8' : 'h-9 w-9',
        className
      )}
    />
  );
}
