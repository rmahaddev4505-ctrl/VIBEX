import React from 'react';
import { Download, Smartphone, Users } from 'lucide-react';

interface PWAInstallButtonProps {
  compact?: boolean;
  isInstallable: boolean;
  isInstalled: boolean;
  isIOS: boolean;
  onOpenHub: (tab: 'install' | 'share') => void;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  compact = false,
  isInstallable,
  isInstalled,
  isIOS,
  onOpenHub,
}) => {
  if (isInstalled) {
    return (
      <button
        type="button"
        data-testid="pwa-install-btn"
        onClick={() => onOpenHub('share')}
        className={`inline-flex items-center justify-center gap-1.5 rounded-lg border border-[var(--vb-border)] bg-[var(--vb-accent-soft)] font-medium text-[var(--vb-accent-text)] transition-colors hover:border-[var(--vb-accent)] ${
          compact ? 'h-9 px-2.5 text-xs' : 'w-full px-3 py-2 text-xs'
        }`}
      >
        <Users className="h-3.5 w-3.5 shrink-0" />
        <span>{compact ? 'Share' : 'Share (100 Phones)'}</span>
      </button>
    );
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        data-testid="pwa-install-btn"
        onClick={() => onOpenHub('install')}
        className={`inline-flex items-center justify-center gap-1.5 rounded-lg bg-[var(--vb-accent)] font-medium text-[var(--vb-accent-fg)] transition-colors hover:bg-[var(--vb-accent-hover)] ${
          compact ? 'h-9 px-2.5 text-xs' : 'w-full px-3 py-2 text-xs'
        }`}
      >
        <Download className="h-3.5 w-3.5 shrink-0" />
        <span>{compact ? 'Install' : 'Install App'}</span>
      </button>
    );
  }

  return (
    <button
      type="button"
      data-testid="pwa-install-btn"
      onClick={() => onOpenHub(isIOS ? 'install' : 'share')}
      className={`inline-flex items-center justify-center gap-1.5 rounded-lg border border-[var(--vb-border)] bg-[var(--vb-accent-soft)] font-medium text-[var(--vb-accent-text)] transition-colors hover:border-[var(--vb-accent)] ${
        compact ? 'h-9 px-2.5 text-xs' : 'w-full px-3 py-2 text-xs'
      }`}
    >
      <Smartphone className="h-3.5 w-3.5 shrink-0" />
      <span>{compact ? 'App' : 'Phone App · 100 Phones'}</span>
    </button>
  );
};
