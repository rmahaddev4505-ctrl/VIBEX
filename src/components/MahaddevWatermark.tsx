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
        className={`flex shrink-0 items-center justify-end border-t border-[#181016] bg-[#050507] px-4 py-1.5 select-none ${className}`}
      >
        <span
          className="font-mono text-[11px] font-semibold tracking-wide text-[#ff1744]"
          style={{ textShadow: '0 0 10px rgba(255, 23, 68, 0.35)' }}
        >
          Vibex - created by Mahaddev
        </span>
      </footer>
    );
  }

  return (
    <div
      data-testid="mahaddev-watermark"
      className={`pointer-events-none fixed right-4 bottom-2.5 z-40 select-none font-mono text-[11px] font-semibold tracking-wide text-[#ff1744] ${className}`}
      style={{ textShadow: '0 0 10px rgba(255, 23, 68, 0.35)' }}
    >
      Vibex - created by Mahaddev
    </div>
  );
};
