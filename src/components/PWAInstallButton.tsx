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
  // When already installed as a phone app, still offer quick access to Share (100 Phones)
  if (isInstalled) {
    return (
      <button
        type="button"
        data-testid="pwa-install-btn"
        onClick={() => onOpenHub('share')}
        className={`inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#2979ff]/50 bg-[#0b162d] font-medium text-[#93c5fd] transition-colors hover:border-[#2979ff] hover:bg-[#102348] hover:text-white ${
          compact ? 'h-9 px-2.5 text-xs' : 'w-full px-3 py-2 text-xs'
        }`}
      >
        <Users className="h-3.5 w-3.5 shrink-0 text-[#60a5fa]" />
        <span>{compact ? '100 Phones' : 'Share App (100 Phones)'}</span>
      </button>
    );
  }

  // Native Chromium / Android Chrome one-tap install available
  if (isInstallable) {
    return (
      <button
        type="button"
        data-testid="pwa-install-btn"
        onClick={() => onOpenHub('install')}
        className={`inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#2979ff] font-medium text-white transition-colors hover:bg-[#3b86ff] ${
          compact ? 'h-9 px-2.5 text-xs' : 'w-full px-3 py-2 text-xs'
        }`}
      >
        <Download className="h-3.5 w-3.5 shrink-0" />
        <span>{compact ? 'Install' : 'Install & Share (100 Phones)'}</span>
      </button>
    );
  }

  // Standard button opening the unified Install & 100-Phone Access Hub
  return (
    <button
      type="button"
      data-testid="pwa-install-btn"
      onClick={() => onOpenHub(isIOS ? 'install' : 'share')}
      className={`inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#2979ff]/50 bg-[#0b162d] font-medium text-[#93c5fd] transition-colors hover:border-[#2979ff] hover:bg-[#102348] hover:text-white ${
        compact ? 'h-9 px-2.5 text-xs' : 'w-full px-3 py-2 text-xs'
      }`}
    >
      <Smartphone className="h-3.5 w-3.5 shrink-0 text-[#60a5fa]" />
      <span>{compact ? 'Phone App' : 'Phone App · 100 Phones'}</span>
    </button>
  );
};
