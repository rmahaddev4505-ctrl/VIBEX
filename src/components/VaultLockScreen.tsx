import React, { useState } from 'react';
import { Lock, ShieldCheck, AlertTriangle } from 'lucide-react';
import { MahaddevWatermark } from './MahaddevWatermark';

interface VaultLockScreenProps {
  onUnlock: (passcode: string) => Promise<boolean>;
  onEmergencyWipe: () => void;
}

export const VaultLockScreen: React.FC<VaultLockScreenProps> = ({
  onUnlock,
  onEmergencyWipe,
}) => {
  const [passcode, setPasscode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isDecrypting, setIsDecrypting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!passcode.trim()) {
      setError('Enter your vault passcode.');
      return;
    }
    setError(null);
    setIsDecrypting(true);
    try {
      const ok = await onUnlock(passcode);
      if (!ok) {
        setError('Invalid passcode. AES-256-GCM decryption failed.');
      }
    } finally {
      setIsDecrypting(false);
    }
  };

  return (
    <div className="relative flex min-h-screen w-full items-center justify-center bg-[#050507] px-4 py-8 text-[#f2f4f8]">
      <div className="w-full max-w-md rounded-xl border border-[#2c151c] bg-[#0b0b10] p-7">
        <div className="mb-6 flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-lg border border-[#ff1744]/40 bg-[#18090e]">
            <Lock className="h-5 w-5 text-[#ff1744]" />
          </div>
          <div>
            <h1 className="font-display text-xl font-bold tracking-wide text-white">
              Vibex Encrypted Vault
            </h1>
            <p className="text-xs text-[#98a0b0]">
              AES-256-GCM · PBKDF2-SHA256 Protected Session
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label
              htmlFor="vault-unlock-passcode"
              className="mb-1.5 block text-sm font-medium text-[#d4dae6]"
            >
              Vault Passcode
            </label>
            <input
              id="vault-unlock-passcode"
              type="password"
              autoFocus
              value={passcode}
              onChange={(e) => setPasscode(e.target.value)}
              placeholder="Enter passcode to decrypt local history"
              className="w-full rounded-lg border border-[#2a1920] bg-[#07070a] px-3.5 py-2.5 text-sm text-white placeholder-[#687082] outline-none transition-colors focus:border-[#ff1744]"
            />
          </div>

          {error && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-[#ff1744]/40 bg-[#1a090d] px-3 py-2.5 text-xs text-[#ff8a9e]"
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#ff1744]" />
              <span>{error}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={isDecrypting}
            className="vibex-glow-red flex w-full items-center justify-center gap-2 rounded-lg bg-[#ff1744] px-4 py-2.5 text-sm font-semibold text-[#050507] transition-colors hover:bg-[#ff335a] disabled:opacity-60"
          >
            <ShieldCheck className="h-4 w-4" />
            <span>{isDecrypting ? 'Decrypting Vault...' : 'Unlock Vibex'}</span>
          </button>
        </form>

        <div className="mt-6 flex items-center justify-between border-t border-[#1b1822] pt-4 text-xs text-[#8d95a6]">
          <span>Zero-knowledge local key derivation</span>
          <button
            type="button"
            onClick={onEmergencyWipe}
            className="font-medium text-[#ff6b81] underline-offset-4 transition-colors hover:text-[#ff1744] hover:underline"
          >
            Reset &amp; Wipe Vault
          </button>
        </div>
      </div>

      <MahaddevWatermark />
    </div>
  );
};
