import React, { useCallback, useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import type { User } from 'firebase/auth';
import {
  Check,
  Copy,
  Cpu,
  Download,
  LogIn,
  Pause,
  Play,
  PlusSquare,
  QrCode,
  RefreshCw,
  Share,
  Share2,
  ShieldCheck,
  Smartphone,
  Trash2,
  Users,
  WifiOff,
  X,
} from 'lucide-react';
import type { LocalLlmState } from '../types';
import {
  buildAccessiblePhoneUrl,
  claimPhoneSlotAtomically,
  clampMaxDevices,
  createPhoneAccessPass,
  DEFAULT_MAX_PHONES,
  fetchAccessPassByCode,
  fetchOwnedAccessPasses,
  fetchPassDevices,
  generatePassCode,
  isLivePublicDeployment,
  loadCustomPublicOrigin,
  loadLocalAccessActivation,
  normalizePublicOrigin,
  revokePhoneSlot,
  saveCustomPublicOrigin,
  updateAccessPassSettings,
  type PhoneAccessPassRecord,
  type PhoneDeviceSlotRecord,
} from '../lib/phoneAccessManager';

export type PhoneHubTab = 'install' | 'share';

interface PhoneAccessHubModalProps {
  open: boolean;
  initialTab: PhoneHubTab;
  onClose: () => void;
  isInstallable: boolean;
  isInstalled: boolean;
  isIOS: boolean;
  isOnline: boolean;
  onInstallPWA: () => Promise<boolean>;
  onOpenApkBuilder: () => void;
  localLlmState: LocalLlmState;
  onLoadLocalLlm: () => void;
  firebaseUser: User | null;
  authBusy: boolean;
  onSignIn: () => Promise<void>;
  incomingAccessCode: string | null;
}

export const PhoneAccessHubModal: React.FC<PhoneAccessHubModalProps> = ({
  open,
  initialTab,
  onClose,
  isInstallable,
  isInstalled,
  isIOS,
  isOnline,
  onInstallPWA,
  onOpenApkBuilder,
  localLlmState,
  onLoadLocalLlm,
  firebaseUser,
  authBusy,
  onSignIn,
  incomingAccessCode,
}) => {
  const [activeTab, setActiveTab] = useState<PhoneHubTab>(initialTab);
  const [launchOfflineByDefault, setLaunchOfflineByDefault] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [shareFeedback, setShareFeedback] = useState<string | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);

  // Custom public / Vercel domain override (auto-detected when already live on Vercel)
  const liveOnPublicHost = useMemo(() => isLivePublicDeployment(), []);
  const [customOrigin, setCustomOrigin] = useState<string | null>(() => loadCustomPublicOrigin());
  const [vercelInput, setVercelInput] = useState<string>(() => loadCustomPublicOrigin() ?? '');
  const [vercelInputError, setVercelInputError] = useState<string | null>(null);

  // 100-Phone Access Pass state (Firestore-backed when signed in)
  const [ownedPass, setOwnedPass] = useState<PhoneAccessPassRecord | null>(null);
  const [enrolledDevices, setEnrolledDevices] = useState<PhoneDeviceSlotRecord[]>([]);
  const [loadingPass, setLoadingPass] = useState(false);
  const [passActionBusy, setPassActionBusy] = useState(false);
  const [passNotice, setPassNotice] = useState<string | null>(null);
  const [passError, setPassError] = useState<string | null>(null);
  const [seatInput, setSeatInput] = useState<number>(DEFAULT_MAX_PHONES);

  // Current phone's enrollment status (if opened via ?access=...)
  const [claimedSlot, setClaimedSlot] = useState<number | null>(() => {
    const local = loadLocalAccessActivation();
    return local?.slotNumber ?? null;
  });
  const [claimingSeat, setClaimingSeat] = useState(false);

  useEffect(() => {
    if (open) {
      setActiveTab(initialTab);
    }
  }, [open, initialTab]);

  // Effective code embedded in the shareable URL & QR code
  const activeShareCode = useMemo(() => {
    if (ownedPass?.code) return ownedPass.code;
    if (incomingAccessCode) return incomingAccessCode;
    return 'VIBEX-100-PHONES';
  }, [ownedPass?.code, incomingAccessCode]);

  const accessibleShareUrl = useMemo(
    () =>
      buildAccessiblePhoneUrl(activeShareCode, {
        installPrompt: true,
        offlineMode: launchOfflineByDefault,
        originOverride: !liveOnPublicHost && customOrigin ? customOrigin : undefined,
      }),
    [activeShareCode, launchOfflineByDefault, liveOnPublicHost, customOrigin]
  );

  const handleApplyVercelOrigin = () => {
    const trimmed = vercelInput.trim();
    if (!trimmed) {
      saveCustomPublicOrigin(null);
      setCustomOrigin(null);
      setVercelInputError(null);
      setShareFeedback('Reverted to default shared URL.');
      return;
    }
    const normalized = normalizePublicOrigin(trimmed);
    if (!normalized) {
      setVercelInputError('Enter a valid domain like https://vibex-ai.vercel.app');
      return;
    }
    saveCustomPublicOrigin(normalized);
    setCustomOrigin(normalized);
    setVercelInput(normalized);
    setVercelInputError(null);
    setShareFeedback('Public Vercel URL & QR code updated for all users.');
  };

  // Generate a crisp, locally rendered scannable QR code (works 100% offline!)
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    QRCode.toDataURL(accessibleShareUrl, {
      width: 220,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: {
        dark: '#050507',
        light: '#ffffff',
      },
    })
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setQrDataUrl(null);
      });
    return () => {
      cancelled = true;
    };
  }, [open, accessibleShareUrl]);

  // Load owner's 100-phone access pass & enrolled device slots from Firestore
  const loadOwnerPassData = useCallback(async () => {
    if (!firebaseUser || !isOnline) return;
    setLoadingPass(true);
    setPassError(null);
    try {
      const passes = await fetchOwnedAccessPasses(firebaseUser.uid);
      if (passes.length > 0) {
        const primary = passes[0];
        setOwnedPass(primary);
        setSeatInput(primary.maxDevices);
        const devices = await fetchPassDevices(primary.code);
        setEnrolledDevices(devices);
      } else {
        setOwnedPass(null);
        setEnrolledDevices([]);
      }
    } catch (err) {
      setPassError(err instanceof Error ? err.message : 'Unable to load phone access pass.');
    } finally {
      setLoadingPass(false);
    }
  }, [firebaseUser, isOnline]);

  useEffect(() => {
    if (open && firebaseUser && isOnline) {
      void loadOwnerPassData();
    }
  }, [open, firebaseUser, isOnline, loadOwnerPassData]);

  const handleCreate100PhonePass = async () => {
    if (!firebaseUser) return;
    setPassActionBusy(true);
    setPassError(null);
    setPassNotice(null);
    try {
      const created = await createPhoneAccessPass(firebaseUser, {
        code: generatePassCode('VIBEX'),
        label: 'Vibex 100-Phone Access',
        maxDevices: clampMaxDevices(seatInput || DEFAULT_MAX_PHONES),
      });
      setOwnedPass(created);
      setEnrolledDevices([]);
      setPassNotice(`Created 100-phone pass (${created.code}). Share the link or QR code below.`);
    } catch (err) {
      setPassError(err instanceof Error ? err.message : 'Failed to create access pass.');
    } finally {
      setPassActionBusy(false);
    }
  };

  const handleTogglePassStatus = async () => {
    if (!ownedPass) return;
    setPassActionBusy(true);
    setPassError(null);
    setPassNotice(null);
    try {
      const nextStatus = ownedPass.status === 'active' ? 'paused' : 'active';
      await updateAccessPassSettings(ownedPass.code, { status: nextStatus });
      setOwnedPass((prev) => (prev ? { ...prev, status: nextStatus } : null));
      setPassNotice(
        nextStatus === 'active'
          ? 'Phone enrollment resumed.'
          : 'New phone enrollment paused (already-installed phones still work offline).'
      );
    } catch (err) {
      setPassError(err instanceof Error ? err.message : 'Failed to update pass status.');
    } finally {
      setPassActionBusy(false);
    }
  };

  const handleSaveSeatLimit = async () => {
    if (!ownedPass) return;
    const clamped = clampMaxDevices(Math.max(ownedPass.activeDevices, seatInput));
    setSeatInput(clamped);
    setPassActionBusy(true);
    setPassError(null);
    setPassNotice(null);
    try {
      await updateAccessPassSettings(ownedPass.code, { maxDevices: clamped });
      setOwnedPass((prev) => (prev ? { ...prev, maxDevices: clamped } : null));
      setPassNotice(`Updated phone capacity to ${clamped} phones.`);
    } catch (err) {
      setPassError(err instanceof Error ? err.message : 'Failed to update seat limit.');
    } finally {
      setPassActionBusy(false);
    }
  };

  const handleRevokeDevice = async (deviceId: string) => {
    if (!ownedPass) return;
    setPassActionBusy(true);
    setPassError(null);
    try {
      await revokePhoneSlot(ownedPass.code, deviceId, ownedPass.activeDevices);
      setEnrolledDevices((prev) => prev.filter((d) => d.deviceId !== deviceId));
      setOwnedPass((prev) =>
        prev ? { ...prev, activeDevices: Math.max(0, prev.activeDevices - 1) } : null
      );
      setPassNotice('Phone seat released.');
    } catch (err) {
      setPassError(err instanceof Error ? err.message : 'Failed to release phone seat.');
    } finally {
      setPassActionBusy(false);
    }
  };

  const handleClaimCurrentPhoneSeat = async () => {
    const codeToClaim = incomingAccessCode || ownedPass?.code;
    if (!firebaseUser || !codeToClaim) return;
    setClaimingSeat(true);
    setPassError(null);
    setPassNotice(null);
    try {
      const existingPass = await fetchAccessPassByCode(codeToClaim);
      if (!existingPass) {
        setPassNotice(
          'Local offline phone access is already active on this device. Ask the host to create a cloud pass if seat tracking is needed.'
        );
        return;
      }
      const { device, alreadyEnrolled } = await claimPhoneSlotAtomically(firebaseUser, codeToClaim, {
        installedAsPwa: isInstalled,
        offlineReady: localLlmState.status === 'ready' || !isOnline,
      });
      setClaimedSlot(device.slotNumber);
      setPassNotice(
        alreadyEnrolled
          ? `This phone is already registered in Seat #${device.slotNumber} / ${existingPass.maxDevices}.`
          : `Phone registered in Seat #${device.slotNumber} / ${existingPass.maxDevices}!`
      );
      if (ownedPass && ownedPass.code === codeToClaim) {
        await loadOwnerPassData();
      }
    } catch (err) {
      setPassError(err instanceof Error ? err.message : 'Could not register this phone seat.');
    } finally {
      setClaimingSeat(false);
    }
  };

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(accessibleShareUrl);
      setCopiedUrl(true);
      window.setTimeout(() => setCopiedUrl(false), 1800);
    } catch {
      setShareFeedback('Select and copy the URL above.');
    }
  };

  const handleNativeShare = async () => {
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: 'Vibex — Offline Phone AI',
          text: 'Open this link in Chrome (Android) or Safari (iPhone) to install Vibex and run AI offline:',
          url: accessibleShareUrl,
        });
        setShareFeedback('Share sheet opened.');
        window.setTimeout(() => setShareFeedback(null), 2000);
        return;
      } catch {
        // User cancelled or share unavailable — fall through to copy
      }
    }
    await handleCopyUrl();
  };

  if (!open) return null;

  const capacityUsed = ownedPass ? ownedPass.activeDevices : 0;
  const capacityMax = ownedPass ? ownedPass.maxDevices : DEFAULT_MAX_PHONES;
  const capacityPercent = Math.min(100, Math.round((capacityUsed / Math.max(1, capacityMax)) * 100));

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="phone-hub-title"
      data-testid="phone-access-hub-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-3 sm:p-4 backdrop-blur-sm"
    >
      <div className="flex max-h-[90dvh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-[#1f2942] bg-[#090b12] text-[#f2f4f8] shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-[#192034] px-4 py-3.5 sm:px-5">
          <div>
            <h3
              id="phone-hub-title"
              className="font-display text-base font-bold tracking-wide text-white"
            >
              Phone Install &amp; 100-Phone Access
            </h3>
            <p className="mt-0.5 text-[11px] text-[#94a0b8]">
              Install Vibex offline on phones and share access for up to 100 devices.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Phone Access Hub"
            className="rounded-lg p-1.5 text-[#8f99ad] hover:bg-[#151b2b] hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Two-Tab Switcher */}
        <div className="grid grid-cols-2 gap-1.5 border-b border-[#161c2e] bg-[#06080e] p-2">
          <button
            type="button"
            data-testid="tab-install-phone"
            onClick={() => setActiveTab('install')}
            className={`inline-flex items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition-colors ${
              activeTab === 'install'
                ? 'bg-[#ff1744] text-white'
                : 'text-[#9aa4b8] hover:bg-[#101423] hover:text-white'
            }`}
          >
            <Smartphone className="h-3.5 w-3.5" />
            <span>Install on Phone</span>
          </button>
          <button
            type="button"
            data-testid="tab-share-100-phones"
            onClick={() => setActiveTab('share')}
            className={`inline-flex items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition-colors ${
              activeTab === 'share'
                ? 'bg-[#2979ff] text-white'
                : 'text-[#9aa4b8] hover:bg-[#101423] hover:text-white'
            }`}
          >
            <Users className="h-3.5 w-3.5" />
            <span>Share (100 Phones)</span>
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="min-h-0 flex-1 space-y-3.5 overflow-y-auto p-4 text-xs sm:p-5">
          {activeTab === 'install' ? (
            <>
              {/* Direct 1-Tap Install or Installed Confirmation */}
              {isInstalled ? (
                <div className="flex items-center gap-2.5 rounded-xl border border-[#2979ff]/50 bg-[#081733] p-3.5 text-[#bfdbfe]">
                  <ShieldCheck className="h-4 w-4 shrink-0 text-[#60a5fa]" />
                  <div>
                    <div className="font-semibold text-white">Installed as a Standalone Phone App</div>
                    <p className="mt-0.5 text-[11px] text-[#9bb8e8]">
                      Vibex is on your Home Screen and works offline even in airplane mode.
                    </p>
                  </div>
                </div>
              ) : isInstallable ? (
                <button
                  type="button"
                  data-testid="modal-native-install-btn"
                  onClick={() => {
                    void onInstallPWA();
                  }}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#2979ff] px-4 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#3b86ff]"
                >
                  <Download className="h-4 w-4" />
                  <span>Install Vibex to Home Screen (1-Tap)</span>
                </button>
              ) : null}

              {/* Phone Access Pass Status Banner (when arriving via shared ?access= link) */}
              {incomingAccessCode && (
                <div className="rounded-xl border border-[#233252] bg-[#070d1a] p-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[11px] font-semibold text-[#60a5fa]">
                      Access Pass · {incomingAccessCode}
                    </span>
                    {claimedSlot ? (
                      <span className="font-mono text-[11px] text-[#ff6b81]">
                        Seat #{claimedSlot} / 100
                      </span>
                    ) : (
                      <span className="font-mono text-[11px] text-[#94a0b8]">Offline Ready</span>
                    )}
                  </div>
                  <p className="mt-1 text-[11px] text-[#b8c4db]">
                    This phone has local offline access enabled.{' '}
                    {firebaseUser
                      ? 'Tap below to register this device slot with the host.'
                      : 'Sign in with Google if you also want cloud sync and seat registration.'}
                  </p>
                  <div className="mt-2.5 flex flex-wrap gap-2">
                    {firebaseUser ? (
                      <button
                        type="button"
                        disabled={claimingSeat || !isOnline}
                        onClick={() => {
                          void handleClaimCurrentPhoneSeat();
                        }}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[#2979ff]/60 bg-[#0d2042] px-3 py-1.5 text-[11px] font-semibold text-[#93c5fd] hover:bg-[#2979ff] hover:text-white disabled:opacity-50"
                      >
                        <Smartphone className="h-3.5 w-3.5" />
                        <span>
                          {claimingSeat
                            ? 'Registering...'
                            : claimedSlot
                              ? `Update Seat #${claimedSlot}`
                              : 'Claim Phone Seat (1–100)'}
                        </span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={authBusy || !isOnline}
                        onClick={() => {
                          void onSignIn();
                        }}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[#2979ff]/60 bg-[#0d2042] px-3 py-1.5 text-[11px] font-semibold text-[#93c5fd] hover:bg-[#2979ff] hover:text-white disabled:opacity-50"
                      >
                        <LogIn className="h-3.5 w-3.5" />
                        <span>Sign in to Claim Phone Seat</span>
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* Step-by-Step Phone Installation Instructions */}
              {!isInstalled && (
                <div className="rounded-xl border border-[#1d2b48] bg-[#070b14] p-3.5">
                  <div className="font-semibold text-[#60a5fa]">
                    {isIOS ? 'Add to iPhone / iPad Home Screen (Safari)' : 'Add & Install on Android / iPhone'}
                  </div>
                  {isIOS ? (
                    <ol className="mt-2 space-y-2 text-[#c3ccdf]">
                      <li className="flex items-center gap-2">
                        <Share className="h-3.5 w-3.5 shrink-0 text-[#ff4d6d]" />
                        <span>
                          1. Open this URL in <strong>Safari</strong> and tap the{' '}
                          <strong>Share</strong> button.
                        </span>
                      </li>
                      <li className="flex items-center gap-2">
                        <PlusSquare className="h-3.5 w-3.5 shrink-0 text-[#60a5fa]" />
                        <span>
                          2. Tap <strong>Add to Home Screen</strong> → <strong>Add</strong>.
                        </span>
                      </li>
                      <li>
                        3. Launch <strong>Vibex</strong> from your Home Screen — it opens full-screen
                        and works offline.
                      </li>
                    </ol>
                  ) : (
                    <ol className="mt-2 space-y-1.5 text-[#c3ccdf]">
                      <li>
                        1. Open the accessible link in <strong>Google Chrome</strong> (Android) or{' '}
                        <strong>Safari</strong> (iPhone) — not an in-app chat browser.
                      </li>
                      <li>
                        2. Tap Chrome&apos;s <strong>⋮ menu → Install app</strong> (or{' '}
                        <strong>Add to Home screen</strong>).
                      </li>
                      <li>
                        3. Launch <strong>Vibex</strong> from your Home Screen to run full-screen
                        offline.
                      </li>
                    </ol>
                  )}
                </div>
              )}

              {/* Offline Mode Readiness & Local AI Weight Caching */}
              <div className="rounded-xl border border-[#1b2439] bg-[#070a12] p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 font-semibold text-white">
                    <WifiOff className="h-3.5 w-3.5 text-[#60a5fa]" />
                    <span>Offline Phone Engine</span>
                  </div>
                  <span className="font-mono text-[10px] text-[#60a5fa]">
                    {localLlmState.status === 'ready'
                      ? 'Qwen2.5 Cached'
                      : localLlmState.status === 'downloading'
                        ? `Caching ${localLlmState.progress}%`
                        : 'Math + Vault Ready'}
                  </span>
                </div>
                <p className="mt-1 text-[11px] leading-relaxed text-[#a8b4cb]">
                  QALR math, VCAR local RAG, Quantum Lab, and your AES-256 Vault already work with{' '}
                  <strong>zero internet</strong>. Tap below once on Wi-Fi to also store the Qwen2.5
                  neural chat model on your phone.
                </p>

                {localLlmState.status === 'downloading' && (
                  <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[#131d30]">
                    <div
                      className="h-full rounded-full bg-[#2979ff] transition-all duration-200"
                      style={{ width: `${Math.max(4, localLlmState.progress)}%` }}
                    />
                  </div>
                )}

                <div className="mt-2.5 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={
                      localLlmState.status === 'ready' ||
                      localLlmState.status === 'downloading' ||
                      localLlmState.status === 'generating'
                    }
                    onClick={onLoadLocalLlm}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#2979ff]/60 bg-[#0a1b38] px-3 py-1.5 text-[11px] font-semibold text-[#93c5fd] transition-colors hover:bg-[#2979ff] hover:text-white disabled:opacity-50"
                  >
                    <Cpu className="h-3.5 w-3.5" />
                    <span>
                      {localLlmState.status === 'ready'
                        ? 'Offline Neural AI Ready'
                        : localLlmState.status === 'downloading'
                          ? `Downloading (${localLlmState.progress}%)`
                          : 'Cache Offline AI (~350 MB)'}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenApkBuilder();
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#ff1744]/50 bg-[#1a090f] px-3 py-1.5 text-[11px] font-medium text-[#ff6b81] transition-colors hover:bg-[#ff1744] hover:text-white"
                  >
                    <span>Export Native .APK Project</span>
                  </button>
                </div>
              </div>
            </>
          ) : (
            <>
              {/* Accessible Share URL + Offline QR Code for up to 100 Phones */}
              <div className="rounded-xl border border-[#1d2b48] bg-[#070b14] p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-white">Public URL for All Users</span>
                  <span className="font-mono text-[10px] text-[#60a5fa]">
                    {liveOnPublicHost
                      ? 'Live Public Host'
                      : customOrigin
                        ? 'Vercel URL Active'
                        : `Up to ${capacityMax} Phones`}
                  </span>
                </div>

                <div
                  data-testid="accessible-share-url"
                  className="mt-2 select-all break-all rounded-lg border border-[#1a253d] bg-[#05060a] px-2.5 py-2 font-mono text-[11px] text-[#93c5fd]"
                >
                  {accessibleShareUrl}
                </div>

                {/* Custom Vercel / Public Domain Switcher */}
                {!liveOnPublicHost && (
                  <div className="mt-2.5 rounded-lg border border-[#18233a] bg-[#05070d] p-2.5">
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="font-medium text-[#d4def2]">Add Your Vercel URL</span>
                      <span className="font-mono text-[10px] text-[#7f8ca6]">vercel.json ready</span>
                    </div>
                    <div className="mt-1.5 flex items-center gap-1.5">
                      <input
                        type="url"
                        data-testid="vercel-domain-input"
                        value={vercelInput}
                        onChange={(e) => {
                          setVercelInput(e.target.value);
                          setVercelInputError(null);
                        }}
                        placeholder="https://your-vibex.vercel.app"
                        className="min-w-0 flex-1 rounded-lg border border-[#24324e] bg-[#090d17] px-2.5 py-1.5 font-mono text-[12px] text-white placeholder-[#5c677f] focus:border-[#2979ff] focus:outline-none"
                      />
                      <button
                        type="button"
                        data-testid="apply-vercel-domain-btn"
                        onClick={handleApplyVercelOrigin}
                        className="shrink-0 rounded-lg bg-[#2979ff] px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-[#3b86ff]"
                      >
                        Apply
                      </button>
                      {customOrigin && (
                        <button
                          type="button"
                          onClick={() => {
                            saveCustomPublicOrigin(null);
                            setCustomOrigin(null);
                            setVercelInput('');
                            setVercelInputError(null);
                          }}
                          className="shrink-0 rounded-lg border border-[#2d1820] bg-[#16090e] px-2 py-1.5 text-[11px] text-[#ff6b81] hover:text-white"
                        >
                          Reset
                        </button>
                      )}
                    </div>
                    {vercelInputError ? (
                      <p className="mt-1 text-[10px] text-[#ff6b81]">{vercelInputError}</p>
                    ) : (
                      <p className="mt-1 text-[10px] leading-relaxed text-[#8d9ab5]">
                        Deploy to Vercel (build: <strong>npm run build</strong>, output:{' '}
                        <strong>dist</strong>, env: <strong>GEMINI_API_KEY</strong>) then paste your{' '}
                        <strong>*.vercel.app</strong> link here — the URL &amp; QR code update for
                        all 100 phones with zero login gate.
                      </p>
                    )}
                  </div>
                )}

                <label className="mt-2.5 flex cursor-pointer items-center gap-2 text-[11px] text-[#b4bfd6]">
                  <input
                    type="checkbox"
                    checked={launchOfflineByDefault}
                    onChange={(e) => setLaunchOfflineByDefault(e.target.checked)}
                    className="h-3.5 w-3.5 accent-[#2979ff]"
                  />
                  <span>Open phones directly in Local Offline Mode</span>
                </label>

                <div className="mt-3 grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    data-testid="copy-100-phone-url-btn"
                    onClick={() => {
                      void handleCopyUrl();
                    }}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#2979ff] px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#3b86ff]"
                  >
                    {copiedUrl ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    <span>{copiedUrl ? 'Copied Link' : 'Copy Phone URL'}</span>
                  </button>
                  <button
                    type="button"
                    data-testid="native-share-url-btn"
                    onClick={() => {
                      void handleNativeShare();
                    }}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#ff1744]/60 bg-[#1c0910] px-3 py-2 text-xs font-semibold text-[#ff6b81] transition-colors hover:bg-[#ff1744] hover:text-white"
                  >
                    <Share2 className="h-3.5 w-3.5" />
                    <span>Share to Phones</span>
                  </button>
                </div>

                {shareFeedback && (
                  <p className="mt-1.5 text-[11px] text-[#60a5fa]">{shareFeedback}</p>
                )}

                {/* Scannable Offline QR Code */}
                <div className="mt-3 flex flex-col items-center gap-2 rounded-xl border border-[#182238] bg-[#05060b] p-3 sm:flex-row sm:items-center">
                  <div className="flex h-32 w-32 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-white p-1.5">
                    {qrDataUrl ? (
                      <img
                        src={qrDataUrl}
                        alt="QR code to install Vibex on phones"
                        data-testid="phone-install-qr"
                        className="h-full w-full object-contain"
                      />
                    ) : (
                      <QrCode className="h-12 w-12 text-[#050507]" />
                    )}
                  </div>
                  <div className="space-y-1 text-center text-[11px] text-[#b4bfd6] sm:text-left">
                    <div className="font-semibold text-white">Scan with Any Phone Camera</div>
                    <p className="leading-relaxed">
                      Up to <strong>100 phones</strong> can scan this QR code or open the link in{' '}
                      <strong>Chrome</strong> or <strong>Safari</strong>, tap{' '}
                      <strong>Install / Add to Home Screen</strong>, and keep using Vibex offline.
                    </p>
                  </div>
                </div>
              </div>

              {/* 100-Phone Access Seat Manager (Firestore-backed) */}
              <div className="rounded-xl border border-[#24161e] bg-[#0a070b] p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 font-semibold text-white">
                    <Users className="h-3.5 w-3.5 text-[#ff4d6d]" />
                    <span>100-Phone Seat Manager</span>
                  </div>
                  <span
                    data-testid="phone-capacity-counter"
                    className="font-mono text-[11px] font-semibold text-[#60a5fa]"
                  >
                    {capacityUsed} / {capacityMax} Phones
                  </span>
                </div>

                {/* Progress Bar (Crimson + Electric Blue, zero green) */}
                <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-[#17121b]">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-[#ff1744] to-[#2979ff] transition-all duration-300"
                    style={{ width: `${Math.max(capacityUsed > 0 ? 4 : 0, capacityPercent)}%` }}
                  />
                </div>

                {!firebaseUser ? (
                  <div className="mt-3 space-y-2">
                    <p className="text-[11px] text-[#b4bfd6]">
                      The share link and QR code above work right away. Sign in with Google to create
                      a tracked <strong>100-phone access pass</strong>, pause new enrollments, or
                      revoke individual phone seats.
                    </p>
                    <button
                      type="button"
                      disabled={authBusy || !isOnline}
                      onClick={() => {
                        void onSignIn();
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#2979ff]/60 bg-[#0b1833] px-3 py-1.5 text-xs font-semibold text-[#93c5fd] hover:bg-[#2979ff] hover:text-white disabled:opacity-50"
                    >
                      <LogIn className="h-3.5 w-3.5" />
                      <span>Sign in with Google to Manage 100 Seats</span>
                    </button>
                  </div>
                ) : loadingPass ? (
                  <p className="mt-3 font-mono text-[11px] text-[#8f99ad]">
                    Loading cloud 100-phone access pass...
                  </p>
                ) : !ownedPass ? (
                  <div className="mt-3 space-y-2.5">
                    <p className="text-[11px] text-[#b4bfd6]">
                      Generate your personal 100-phone pass code to track every phone that installs
                      Vibex and enforce the 100-device seat limit in Firestore.
                    </p>
                    <div className="flex flex-wrap items-center gap-2">
                      <label className="inline-flex items-center gap-1.5 font-mono text-[11px] text-[#c7d2e6]">
                        <span>Max Phones:</span>
                        <input
                          type="number"
                          min={1}
                          max={100}
                          value={seatInput}
                          onChange={(e) => setSeatInput(clampMaxDevices(Number(e.target.value)))}
                          className="w-16 rounded-lg border border-[#24324e] bg-[#05060a] px-2 py-1 text-center font-mono text-xs text-white"
                        />
                      </label>
                      <button
                        type="button"
                        data-testid="create-100-phone-pass-btn"
                        disabled={passActionBusy || !isOnline}
                        onClick={() => {
                          void handleCreate100PhonePass();
                        }}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[#ff1744] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#ff335a] disabled:opacity-50"
                      >
                        <Smartphone className="h-3.5 w-3.5" />
                        <span>{passActionBusy ? 'Creating...' : 'Activate 100-Phone Access Pass'}</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="mt-3 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#1d2236] bg-[#06070d] px-2.5 py-2 font-mono text-[11px]">
                      <div>
                        <span className="text-[#8f99ad]">Pass Code: </span>
                        <span className="font-semibold text-white">{ownedPass.code}</span>
                      </div>
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                          ownedPass.status === 'active'
                            ? 'bg-[#0b2042] text-[#60a5fa]'
                            : 'bg-[#2a0c14] text-[#ff6b81]'
                        }`}
                      >
                        {ownedPass.status === 'active' ? 'ACTIVE' : 'PAUSED'}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <label className="inline-flex items-center gap-1.5 font-mono text-[11px] text-[#c7d2e6]">
                        <span>Limit:</span>
                        <input
                          type="number"
                          min={Math.max(1, ownedPass.activeDevices)}
                          max={100}
                          value={seatInput}
                          onChange={(e) => setSeatInput(clampMaxDevices(Number(e.target.value)))}
                          className="w-16 rounded-lg border border-[#24324e] bg-[#05060a] px-2 py-1 text-center font-mono text-xs text-white"
                        />
                      </label>
                      <button
                        type="button"
                        disabled={passActionBusy || !isOnline}
                        onClick={() => {
                          void handleSaveSeatLimit();
                        }}
                        className="rounded-lg border border-[#2979ff]/50 bg-[#0b1833] px-2.5 py-1 text-[11px] font-medium text-[#93c5fd] hover:bg-[#2979ff] hover:text-white disabled:opacity-50"
                      >
                        Save Limit
                      </button>
                      <button
                        type="button"
                        disabled={passActionBusy || !isOnline}
                        onClick={() => {
                          void handleTogglePassStatus();
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#3a1b26] bg-[#190a10] px-2.5 py-1 text-[11px] font-medium text-[#ff6b81] hover:border-[#ff1744] hover:text-white disabled:opacity-50"
                      >
                        {ownedPass.status === 'active' ? (
                          <>
                            <Pause className="h-3 w-3" />
                            <span>Pause</span>
                          </>
                        ) : (
                          <>
                            <Play className="h-3 w-3" />
                            <span>Resume</span>
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        disabled={passActionBusy || !isOnline}
                        onClick={() => {
                          void loadOwnerPassData();
                        }}
                        aria-label="Refresh enrolled phones"
                        className="inline-flex items-center gap-1 rounded-lg border border-[#1d2236] bg-[#0b0e18] px-2 py-1 text-[11px] text-[#9aa4b8] hover:text-white disabled:opacity-50"
                      >
                        <RefreshCw className="h-3 w-3" />
                      </button>
                    </div>

                    {/* Enrolled Phones List */}
                    <div className="max-h-36 space-y-1.5 overflow-y-auto pr-0.5">
                      {enrolledDevices.length === 0 ? (
                        <p className="rounded-lg border border-dashed border-[#1e2438] px-3 py-2.5 text-center text-[11px] text-[#7f899f]">
                          0 phones registered yet. Share the link or QR code above — up to{' '}
                          {ownedPass.maxDevices} phones can enroll.
                        </p>
                      ) : (
                        enrolledDevices.map((dev) => (
                          <div
                            key={dev.deviceId}
                            className="flex items-center justify-between gap-2 rounded-lg border border-[#1a2236] bg-[#06080f] px-2.5 py-1.5"
                          >
                            <div className="min-w-0">
                              <div className="truncate text-[11px] font-medium text-white">
                                <span className="font-mono text-[#ff6b81]">#{dev.slotNumber}</span>{' '}
                                {dev.deviceLabel}
                              </div>
                              <div className="font-mono text-[10px] text-[#8390a8]">
                                {dev.installedAsPwa ? 'Installed App' : 'Mobile Browser'} ·{' '}
                                {dev.offlineReady ? 'Offline Ready' : 'Online'}
                              </div>
                            </div>
                            <button
                              type="button"
                              disabled={passActionBusy || !isOnline}
                              onClick={() => {
                                void handleRevokeDevice(dev.deviceId);
                              }}
                              aria-label={`Release slot ${dev.slotNumber}`}
                              className="rounded p-1 text-[#8390a8] hover:bg-[#2a0c14] hover:text-[#ff4d6d] disabled:opacity-40"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                )}

                {passNotice && <p className="mt-2 text-[11px] text-[#60a5fa]">{passNotice}</p>}
                {passError && <p className="mt-2 text-[11px] text-[#ff6b81]">{passError}</p>}
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between gap-2 border-t border-[#192034] bg-[#06080e] px-4 py-3 sm:px-5">
          <span className="font-mono text-[10px] text-[#7c879d]">
            Chrome &amp; Safari PWA · AES-256 Local Vault
          </span>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-[#2979ff] px-4 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#3b86ff]"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
