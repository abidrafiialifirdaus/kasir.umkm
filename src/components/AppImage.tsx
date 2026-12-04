import React, { useEffect, useState } from 'react';

interface AppImageProps {
  src: string;
  alt: string;
  className?: string;
  fallbackIcon?: string;
}

export const AppImage: React.FC<AppImageProps> = ({
  src,
  alt,
  className = 'w-full h-full object-cover',
  fallbackIcon = 'restaurant',
}) => {
  const [hasError, setHasError] = useState(false);

  useEffect(() => {
    setHasError(false);
  }, [src]);

  if (hasError || !src) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-primary-fixed/60 via-surface-container-low to-secondary-fixed/60 text-primary select-none ${className}`}
        aria-label={alt}
      >
        <span className="material-symbols-outlined text-[28px] opacity-80">
          {fallbackIcon}
        </span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setHasError(true)}
      className={className}
    />
  );
};
