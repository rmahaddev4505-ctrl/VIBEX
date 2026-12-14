import React from 'react';

interface MahaddevWatermarkProps {
  variant?: 'bar' | 'overlay';
  className?: string;
}

export const MahaddevWatermark: React.FC<MahaddevWatermarkProps> = ({
  variant = 'overlay',
  className = '',
}) => {
  if (variant === 'bar') {
    return (
      <footer
        data-testid="mahaddev-watermark"
        className={`flex shrink-0 items-center justify-end bg-[var(--vb-bg)] px-4 py-1 select-none ${className}`}
      >
        <span className="text-[11px] font-medium tracking-tight text-[var(--vb-muted)]/80">
          Vibex - created by Mahaddev
        </span>
      </footer>
    );
  }

  return (
    <div
      data-testid="mahaddev-watermark"
      className={`pointer-events-none fixed right-4 bottom-2.5 z-40 select-none text-[11px] font-medium tracking-tight text-[var(--vb-muted)]/80 ${className}`}
    >
      Vibex - created by Mahaddev
    </div>
  );
};
