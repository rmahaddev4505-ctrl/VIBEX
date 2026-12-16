import React, { useCallback, useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import type { User } from 'firebase/auth';
import {
  Brain,
  Check,
  Copy,
  Cpu,
  Download,
  FileDown,
  Globe,
  Laptop,
  LogIn,
  Mic,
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
  WifiOff,
  X,
} from 'lucide-react';
import type { LocalLlmState, OfflineModelChoice } from '../types';
import {
  DEFAULT_OFFLINE_CHOICE,
  OFFLINE_MODEL_CATALOG,
  SAFE_COMPACT_OFFLINE_CHOICE,
  getOfflineModelInfo,
} from '../lib/browserLlmClient';
import {
  evaluateOfflineModelCompatibility,
  getSafeDefaultOfflineChoice,
  type DeviceCapabilityProfile,
} from '../lib/localDeviceProfile';
import type { InstallPlatform } from '../lib/offlineReasoning';
import {
  buildAccessiblePhoneUrl,
  claimPhoneSlotAtomically,
  createPhoneAccessPass,
  DEFAULT_MAX_DEVICES,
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
  UNLIMITED_PASS_CODE,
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
  platform: InstallPlatform;
  isOnline: boolean;
  onInstallPWA: () => Promise<boolean>;
  onOpenApkBuilder: () => void;
  localLlmState: LocalLlmState;
  deviceProfile: DeviceCapabilityProfile;
  onLoadLocalLlm: (choiceId?: OfflineModelChoice, forceUnsafe?: boolean) => void;
  onUnloadLocalLlm: () => void;
  onClearLocalLlmCache?: () => Promise<number | void>;
  onSelectOfflineModel: (choiceId: OfflineModelChoice) => void;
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
  platform,
  isOnline,
  onInstallPWA,
  onOpenApkBuilder,
  localLlmState,
  deviceProfile,
  onLoadLocalLlm,
  onUnloadLocalLlm,
  onClearLocalLlmCache,
  onSelectOfflineModel,
  firebaseUser,
  authBusy,
  onSignIn,
  incomingAccessCode,
}) => {
  const [activeTab, setActiveTab] = useState<PhoneHubTab>(initialTab);
  const [guidePlatform, setGuidePlatform] = useState<InstallPlatform>(platform);
  const safeDefaultChoice = useMemo(
    () => getSafeDefaultOfflineChoice(deviceProfile),
    [deviceProfile]
  );
  const [selectedCacheModel, setSelectedCacheModel] = useState<OfflineModelChoice>(
    () => safeDefaultChoice || DEFAULT_OFFLINE_CHOICE
  );
  const [launchOfflineByDefault, setLaunchOfflineByDefault] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [shareFeedback, setShareFeedback] = useState<string | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);

  const liveOnPublicHost = useMemo(() => isLivePublicDeployment(), []);
  const [customOrigin, setCustomOrigin] = useState<string | null>(() => loadCustomPublicOrigin());
  const [vercelInput, setVercelInput] = useState<string>(() => loadCustomPublicOrigin() ?? '');
  const [vercelInputError, setVercelInputError] = useState<string | null>(null);

  // Optional open-access pass tracking (unlimited devices, Firestore-backed when signed in)
  const [ownedPass, setOwnedPass] = useState<PhoneAccessPassRecord | null>(null);
  const [enrolledDevices, setEnrolledDevices] = useState<PhoneDeviceSlotRecord[]>([]);
  const [loadingPass, setLoadingPass] = useState(false);
  const [passActionBusy, setPassActionBusy] = useState(false);
  const [passNotice, setPassNotice] = useState<string | null>(null);
  const [passError, setPassError] = useState<string | null>(null);

  const [claimedSlot, setClaimedSlot] = useState<number | null>(() => {
    const local = loadLocalAccessActivation();
    return local?.slotNumber ?? null;
  });
  const [claimingSeat, setClaimingSeat] = useState(false);

  useEffect(() => {
    if (open) {
      setActiveTab(initialTab);
      setGuidePlatform(platform);
      if (localLlmState.status === 'idle') {
        setSelectedCacheModel(safeDefaultChoice);
      }
    } else {
      setSelectedCacheModel(safeDefaultChoice);
    }
  }, [open, initialTab, platform, safeDefaultChoice, localLlmState.status]);

  const selectedModelInfo = useMemo(
    () => getOfflineModelInfo(selectedCacheModel),
    [selectedCacheModel]
  );
  const selectedModelCompatibility = useMemo(
    () => evaluateOfflineModelCompatibility(selectedCacheModel, deviceProfile),
    [selectedCacheModel, deviceProfile]
  );
  const hubOfflineModels = useMemo(() => {
    const preferredIds: OfflineModelChoice[] = [
      SAFE_COMPACT_OFFLINE_CHOICE,
      'offline-gemma3-1b',
      'offline-qwen3-1.7b',
      'offline-deepseek-r1-1.5b',
    ];
    return preferredIds
      .map((id) => OFFLINE_MODEL_CATALOG.find((m) => m.choiceId === id))
      .filter((m): m is (typeof OFFLINE_MODEL_CATALOG)[number] => Boolean(m));
  }, []);
  const isSelectedModelCached =
    (localLlmState.status === 'ready' || localLlmState.status === 'generating') &&
    localLlmState.modelId === selectedModelInfo.hfModelId;

  // Public URL works for everyone with zero seat limit
  const activeShareCode = useMemo(() => {
    if (ownedPass?.code) return ownedPass.code;
    if (incomingAccessCode) return incomingAccessCode;
    return UNLIMITED_PASS_CODE;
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
    setShareFeedback('Public URL & QR code updated for everyone.');
  };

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

  const loadOwnerPassData = useCallback(async () => {
    if (!firebaseUser || !isOnline) return;
    setLoadingPass(true);
    setPassError(null);
    try {
      const passes = await fetchOwnedAccessPasses(firebaseUser.uid);
      if (passes.length > 0) {
        const primary = passes[0];
        setOwnedPass(primary);
        const devices = await fetchPassDevices(primary.code);
        setEnrolledDevices(devices);
      } else {
        setOwnedPass(null);
        setEnrolledDevices([]);
      }
    } catch (err) {
      setPassError(err instanceof Error ? err.message : 'Unable to load access pass.');
    } finally {
      setLoadingPass(false);
    }
  }, [firebaseUser, isOnline]);

  useEffect(() => {
    if (open && firebaseUser && isOnline) {
      void loadOwnerPassData();
    }
  }, [open, firebaseUser, isOnline, loadOwnerPassData]);

  const handleCreateOpenPass = async () => {
    if (!firebaseUser) return;
    setPassActionBusy(true);
    setPassError(null);
    setPassNotice(null);
    try {
      const created = await createPhoneAccessPass(firebaseUser, {
        code: generatePassCode('VIBEX'),
        label: 'Vibex Open Public Access',
        maxDevices: DEFAULT_MAX_DEVICES,
      });
      setOwnedPass(created);
      setEnrolledDevices([]);
      setPassNotice(`Created open public pass (${created.code}) for unlimited users.`);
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
          ? 'Device registration resumed.'
          : 'New cloud registrations paused (everyone can still use the app offline).'
      );
    } catch (err) {
      setPassError(err instanceof Error ? err.message : 'Failed to update pass status.');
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
      setPassNotice('Device entry removed.');
    } catch (err) {
      setPassError(err instanceof Error ? err.message : 'Failed to remove device entry.');
    } finally {
      setPassActionBusy(false);
    }
  };

  const handleRegisterCurrentDevice = async () => {
    const codeToClaim = incomingAccessCode || ownedPass?.code;
    if (!firebaseUser || !codeToClaim) return;
    setClaimingSeat(true);
    setPassError(null);
    setPassNotice(null);
    try {
      const existingPass = await fetchAccessPassByCode(codeToClaim);
      if (!existingPass) {
        setPassNotice('Vibex is already open and ready on this device — no pass required.');
        return;
      }
      const { device, alreadyEnrolled } = await claimPhoneSlotAtomically(firebaseUser, codeToClaim, {
        installedAsPwa: isInstalled,
        offlineReady: localLlmState.status === 'ready' || !isOnline,
      });
      setClaimedSlot(device.slotNumber);
      setPassNotice(
        alreadyEnrolled
          ? `Device synced (#${device.slotNumber}).`
          : `Device registered (#${device.slotNumber})!`
      );
      if (ownedPass && ownedPass.code === codeToClaim) {
        await loadOwnerPassData();
      }
    } catch (err) {
      setPassError(err instanceof Error ? err.message : 'Could not register this device.');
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
          title: 'Vibex — AI Workspace',
          text: 'Open this link in Chrome (Android) or Safari (iPhone) to install and use Vibex online or offline:',
          url: accessibleShareUrl,
        });
        setShareFeedback('Share sheet opened.');
        window.setTimeout(() => setShareFeedback(null), 2000);
        return;
      } catch {
        // fall through to copy
      }
    }
    await handleCopyUrl();
  };

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="phone-hub-title"
      data-testid="phone-access-hub-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 sm:p-4 backdrop-blur-sm"
    >
      <div className="flex max-h-[90dvh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-[var(--vb-border)] bg-[var(--vb-surface)] text-[var(--vb-text)] shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-[var(--vb-border-subtle)] px-4 py-3.5 sm:px-5">
          <div className="flex items-center gap-3">
            <img
              src="/assets/aistudio/vibex_grok_3d_redesigned_v_d3da4192.jpeg"
              alt="Vibex app icon"
              className="h-10 w-10 shrink-0 rounded-xl border border-[var(--vb-border)] object-cover"
            />
            <div>
              <h3
                id="phone-hub-title"
                className="font-display text-base font-bold tracking-wide text-[var(--vb-text)]"
              >
                Install &amp; Public Access
              </h3>
              <p className="mt-0.5 text-[11px] text-[var(--vb-muted)]">
                Open for everyone — unlimited users &amp; phones, online or offline.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Install and Share Hub"
            className="rounded-lg p-1.5 text-[var(--vb-muted)] hover:bg-[var(--vb-elevated)] hover:text-[var(--vb-text)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Two-Tab Switcher */}
        <div className="grid grid-cols-2 gap-1.5 border-b border-[var(--vb-border-subtle)] bg-[var(--vb-bg)] p-2">
          <button
            type="button"
            data-testid="tab-install-phone"
            onClick={() => setActiveTab('install')}
            className={`inline-flex items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition-colors ${
              activeTab === 'install'
                ? 'bg-[var(--vb-accent)] text-[var(--vb-accent-fg)]'
                : 'text-[var(--vb-muted)] hover:bg-[var(--vb-elevated)] hover:text-[var(--vb-text)]'
            }`}
          >
            <Smartphone className="h-3.5 w-3.5" />
            <span>Install App</span>
          </button>
          <button
            type="button"
            data-testid="tab-share-everyone"
            onClick={() => setActiveTab('share')}
            className={`inline-flex items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition-colors ${
              activeTab === 'share'
                ? 'bg-[var(--vb-accent)] text-[var(--vb-accent-fg)]'
                : 'text-[var(--vb-muted)] hover:bg-[var(--vb-elevated)] hover:text-[var(--vb-text)]'
            }`}
          >
            <Globe className="h-3.5 w-3.5" />
            <span>Share with Everyone</span>
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="min-h-0 flex-1 space-y-3.5 overflow-y-auto p-4 text-xs sm:p-5">
          {activeTab === 'install' ? (
            <>
              {isInstalled ? (
                <div className="flex items-center gap-2.5 rounded-xl border border-[var(--vb-border)] bg-[var(--vb-accent-soft)] p-3.5 text-[var(--vb-accent-text)]">
                  <ShieldCheck className="h-4 w-4 shrink-0" />
                  <div>
                    <div className="font-semibold text-[var(--vb-text)]">
                      Installed as a Standalone App
                    </div>
                    <p className="mt-0.5 text-[11px] text-[var(--vb-muted)]">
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
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--vb-accent)] px-4 py-3 text-sm font-semibold text-[var(--vb-accent-fg)] transition-colors hover:bg-[var(--vb-accent-hover)]"
                >
                  <Download className="h-4 w-4" />
                  <span>Install Vibex to Home Screen (1-Tap)</span>
                </button>
              ) : null}

              {incomingAccessCode && incomingAccessCode !== UNLIMITED_PASS_CODE && (
                <div className="rounded-xl border border-[var(--vb-border)] bg-[var(--vb-bg)] p-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[11px] font-semibold text-[var(--vb-accent-text)]">
                      Shared Link · {incomingAccessCode}
                    </span>
                    <span className="font-mono text-[11px] text-[var(--vb-muted)]">
                      {claimedSlot ? `Device #${claimedSlot}` : 'Open Access'}
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] text-[var(--vb-muted)]">
                    Full access is active on this device with no user cap. Sign in optionally for cloud sync.
                  </p>
                  <div className="mt-2.5 flex flex-wrap gap-2">
                    {firebaseUser ? (
                      <button
                        type="button"
                        disabled={claimingSeat || !isOnline}
                        onClick={() => {
                          void handleRegisterCurrentDevice();
                        }}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--vb-border)] bg-[var(--vb-accent-soft)] px-3 py-1.5 text-[11px] font-semibold text-[var(--vb-accent-text)] hover:bg-[var(--vb-accent)] hover:text-[var(--vb-accent-fg)] disabled:opacity-50"
                      >
                        <Smartphone className="h-3.5 w-3.5" />
                        <span>{claimingSeat ? 'Syncing...' : 'Sync Device Status'}</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={authBusy || !isOnline}
                        onClick={() => {
                          void onSignIn();
                        }}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--vb-border)] bg-[var(--vb-accent-soft)] px-3 py-1.5 text-[11px] font-semibold text-[var(--vb-accent-text)] hover:bg-[var(--vb-accent)] hover:text-[var(--vb-accent-fg)] disabled:opacity-50"
                      >
                        <LogIn className="h-3.5 w-3.5" />
                        <span>Sign in for Cloud Sync</span>
                      </button>
                    )}
                  </div>
                </div>
              )}

              {!isInstalled && (
                <div className="rounded-xl border border-[var(--vb-border)] bg-[var(--vb-bg)] p-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="font-semibold text-[var(--vb-text)]">
                      Install in 3 Easy Steps
                    </div>
                    <div
                      role="tablist"
                      aria-label="Choose your device"
                      className="inline-flex rounded-lg border border-[var(--vb-border-subtle)] bg-[var(--vb-surface)] p-0.5 text-[11px]"
                    >
                      {(
                        [
                          { id: 'android', label: 'Android' },
                          { id: 'ios', label: 'iPhone' },
                          { id: 'desktop', label: 'Desktop' },
                        ] as const
                      ).map((dev) => (
                        <button
                          key={dev.id}
                          type="button"
                          role="tab"
                          aria-selected={guidePlatform === dev.id}
                          data-testid={`install-guide-${dev.id}`}
                          onClick={() => setGuidePlatform(dev.id)}
                          className={`rounded-md px-2.5 py-1 font-medium transition-colors ${
                            guidePlatform === dev.id
                              ? 'bg-[var(--vb-accent)] text-[var(--vb-accent-fg)]'
                              : 'text-[var(--vb-muted)] hover:text-[var(--vb-text)]'
                          }`}
                        >
                          {dev.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {guidePlatform === 'ios' ? (
                    <ol className="mt-2.5 space-y-2 text-[var(--vb-muted)]">
                      <li className="flex items-start gap-2">
                        <Share className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--vb-accent-text)]" />
                        <span>
                          1. Open Vibex in <strong className="text-[var(--vb-text)]">Safari</strong> and tap the{' '}
                          <strong className="text-[var(--vb-text)]">Share</strong> button at the bottom.
                        </span>
                      </li>
                      <li className="flex items-start gap-2">
                        <PlusSquare className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--vb-accent-text)]" />
                        <span>
                          2. Scroll and tap <strong className="text-[var(--vb-text)]">Add to Home Screen</strong> →{' '}
                          <strong className="text-[var(--vb-text)]">Add</strong>.
                        </span>
                      </li>
                      <li className="flex items-start gap-2">
                        <Smartphone className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--vb-accent-text)]" />
                        <span>
                          3. Open <strong className="text-[var(--vb-text)]">Vibex</strong> from your Home Screen — full-screen &amp; offline ready.
                        </span>
                      </li>
                    </ol>
                  ) : guidePlatform === 'android' ? (
                    <ol className="mt-2.5 space-y-2 text-[var(--vb-muted)]">
                      <li className="flex items-start gap-2">
                        <Globe className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--vb-accent-text)]" />
                        <span>
                          1. Open Vibex in <strong className="text-[var(--vb-text)]">Chrome</strong> on Android.
                        </span>
                      </li>
                      <li className="flex items-start gap-2">
                        <Download className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--vb-accent-text)]" />
                        <span>
                          2. Tap <strong className="text-[var(--vb-text)]">⋮ menu → Install app</strong> (or tap the 1-Tap Install button above).
                        </span>
                      </li>
                      <li className="flex items-start gap-2">
                        <Smartphone className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--vb-accent-text)]" />
                        <span>
                          3. Vibex appears in your app drawer like a native app and works offline anytime.
                        </span>
                      </li>
                    </ol>
                  ) : (
                    <ol className="mt-2.5 space-y-2 text-[var(--vb-muted)]">
                      <li className="flex items-start gap-2">
                        <Laptop className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--vb-accent-text)]" />
                        <span>
                          1. Open Vibex in <strong className="text-[var(--vb-text)]">Chrome</strong> or{' '}
                          <strong className="text-[var(--vb-text)]">Edge</strong> on Windows, Mac, or Linux.
                        </span>
                      </li>
                      <li className="flex items-start gap-2">
                        <Download className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--vb-accent-text)]" />
                        <span>
                          2. Click the <strong className="text-[var(--vb-text)]">Install icon</strong> in the right side of the address bar →{' '}
                          <strong className="text-[var(--vb-text)]">Install</strong>.
                        </span>
                      </li>
                      <li className="flex items-start gap-2">
                        <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--vb-accent-text)]" />
                        <span>
                          3. Launch Vibex directly from your taskbar, Dock, or Desktop — even without Wi-Fi.
                        </span>
                      </li>
                    </ol>
                  )}
                </div>
              )}

              {/* 100% Free Local / Offline AI Model Setup */}
              <div className="rounded-xl border border-[var(--vb-border)] bg-[var(--vb-bg)] p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 font-semibold text-[var(--vb-text)]">
                    <WifiOff className="h-3.5 w-3.5 text-[var(--vb-accent-text)]" />
                    <span>100% Free Offline AI Models</span>
                  </div>
                  <span className="font-mono text-[10px] text-[var(--vb-accent-text)]">
                    {localLlmState.status === 'ready'
                      ? `${getOfflineModelInfo(localLlmState.modelId).shortLabel} Ready`
                      : localLlmState.status === 'downloading'
                        ? `Caching ${localLlmState.progress}%`
                        : 'Runs 100% Locally'}
                  </span>
                </div>
                <p className="mt-1 text-[11px] leading-relaxed text-[var(--vb-muted)]">
                  Download a Hydrogen-class open-weight model once on Wi-Fi and run it{' '}
                  <strong className="text-[var(--vb-text)]">100% free &amp; offline</strong> on your device GPU/CPU.
                </p>

                <div className="mt-2.5 grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                  {hubOfflineModels.map((m) => {
                    const picked = selectedCacheModel === m.choiceId;
                    const cached =
                      (localLlmState.status === 'ready' || localLlmState.status === 'generating') &&
                      localLlmState.modelId === m.hfModelId;
                    const compat = evaluateOfflineModelCompatibility(m.choiceId, deviceProfile);
                    const isBestFit = m.choiceId === safeDefaultChoice;
                    return (
                      <button
                        key={m.choiceId}
                        type="button"
                        data-testid={`hub-offline-model-${m.choiceId}`}
                        onClick={() => setSelectedCacheModel(m.choiceId)}
                        className={`flex flex-col items-start rounded-xl border p-2.5 text-left transition-colors ${
                          picked
                            ? 'border-[var(--vb-accent)] bg-[var(--vb-accent-soft)]'
                            : 'border-[var(--vb-border-subtle)] bg-[var(--vb-surface)] hover:border-[var(--vb-border)]'
                        }`}
                      >
                        <div className="flex w-full items-center justify-between gap-1">
                          <span className="inline-flex items-center gap-1 font-semibold text-[var(--vb-text)]">
                            {m.supportsThinking ? (
                              <Brain className="h-3 w-3 text-[var(--vb-accent-text)]" />
                            ) : (
                              <Cpu className="h-3 w-3 text-[var(--vb-muted)]" />
                            )}
                            <span className="truncate">{m.shortLabel}</span>
                          </span>
                          <span className="shrink-0 font-mono text-[10px] text-[var(--vb-muted)]">
                            {cached ? 'Ready' : isBestFit ? `Best · ${m.sizeLabel}` : m.sizeLabel}
                          </span>
                        </div>
                        <span className="mt-0.5 line-clamp-1 text-[10px] text-[var(--vb-muted)]">
                          {compat.badgeText} · {m.description}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {selectedModelCompatibility.level === 'unsafe' && !isSelectedModelCached && (
                  <p className="mt-2 rounded-lg border border-[var(--vb-danger)]/35 bg-[var(--vb-danger-soft)] px-2.5 py-1.5 text-[10px] text-[var(--vb-danger-text)]">
                    {selectedModelCompatibility.reason}
                  </p>
                )}

                {localLlmState.status === 'downloading' && (
                  <div className="mt-2.5">
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--vb-elevated)]">
                      <div
                        className="h-full rounded-full bg-[var(--vb-accent)] transition-all duration-200"
                        style={{ width: `${Math.max(4, localLlmState.progress)}%` }}
                      />
                    </div>
                    <p className="mt-1 truncate font-mono text-[10px] text-[var(--vb-muted)]">
                      {localLlmState.statusText}
                    </p>
                  </div>
                )}

                <div className="mt-2.5 flex flex-wrap items-center gap-2">
                  {isSelectedModelCached ? (
                    <button
                      type="button"
                      onClick={onUnloadLocalLlm}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--vb-border)] bg-[var(--vb-surface)] px-3 py-1.5 text-[11px] font-semibold text-[var(--vb-text)] transition-colors hover:bg-[var(--vb-elevated)]"
                    >
                      <span>Free RAM (Unload)</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      data-testid="hub-cache-offline-model-btn"
                      disabled={
                        localLlmState.status === 'downloading' ||
                        localLlmState.status === 'generating'
                      }
                      onClick={() => {
                        const target =
                          selectedModelCompatibility.level === 'unsafe'
                            ? safeDefaultChoice
                            : selectedCacheModel;
                        setSelectedCacheModel(target);
                        onSelectOfflineModel(target);
                        onLoadLocalLlm(target);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--vb-accent)] px-3 py-1.5 text-[11px] font-semibold text-[var(--vb-accent-fg)] transition-colors hover:bg-[var(--vb-accent-hover)] disabled:opacity-50"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>
                        {localLlmState.status === 'downloading'
                          ? `Downloading (${localLlmState.progress}%)`
                          : selectedModelCompatibility.level === 'unsafe'
                            ? `Use Safe ${getOfflineModelInfo(safeDefaultChoice).shortLabel}`
                            : `Download ${selectedModelInfo.shortLabel} (${selectedModelInfo.sizeLabel})`}
                      </span>
                    </button>
                  )}
                  {onClearLocalLlmCache && localLlmState.status !== 'downloading' && (
                    <button
                      type="button"
                      onClick={() => {
                        void onClearLocalLlmCache();
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--vb-border)] bg-[var(--vb-surface)] px-2.5 py-1.5 text-[11px] font-medium text-[var(--vb-muted)] transition-colors hover:text-[var(--vb-text)]"
                    >
                      <span>Clear Cache</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenApkBuilder();
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--vb-border)] bg-[var(--vb-surface)] px-3 py-1.5 text-[11px] font-medium text-[var(--vb-text)] transition-colors hover:bg-[var(--vb-elevated)]"
                  >
                    <span>Android .APK Studio</span>
                  </button>
                </div>
              </div>

              {/* 3-Step Quick Start Guide */}
              <div
                data-testid="quick-start-guide"
                className="rounded-xl border border-[var(--vb-border-subtle)] bg-[var(--vb-bg)] p-3.5"
              >
                <div className="font-semibold text-[var(--vb-text)]">How to Use Vibex</div>
                <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-3">
                  <div className="rounded-lg bg-[var(--vb-surface)] p-2.5">
                    <div className="flex items-center gap-1.5 font-medium text-[var(--vb-text)]">
                      <Mic className="h-3.5 w-3.5 text-[var(--vb-accent-text)]" />
                      <span>1. Type or Speak</span>
                    </div>
                    <p className="mt-1 text-[10px] leading-relaxed text-[var(--vb-muted)]">
                      Ask anything or tap the mic button to turn your voice into text live.
                    </p>
                  </div>
                  <div className="rounded-lg bg-[var(--vb-surface)] p-2.5">
                    <div className="flex items-center gap-1.5 font-medium text-[var(--vb-text)]">
                      <Brain className="h-3.5 w-3.5 text-[var(--vb-accent-text)]" />
                      <span>2. Online or Offline</span>
                    </div>
                    <p className="mt-1 text-[10px] leading-relaxed text-[var(--vb-muted)]">
                      Uses Gemini 4 Hydrogen online and auto-falls back to Qwen3 / DeepSeek-R1 offline.
                    </p>
                  </div>
                  <div className="rounded-lg bg-[var(--vb-surface)] p-2.5">
                    <div className="flex items-center gap-1.5 font-medium text-[var(--vb-text)]">
                      <FileDown className="h-3.5 w-3.5 text-[var(--vb-accent-text)]" />
                      <span>3. Export PDFs</span>
                    </div>
                    <p className="mt-1 text-[10px] leading-relaxed text-[var(--vb-muted)]">
                      Save any chat, full history, or Quantum Lab circuit directly as a PDF report.
                    </p>
                  </div>
                </div>
              </div>
            </>
          ) : (
            <>
              {/* Public Share URL + Offline QR Code for Everyone (Unlimited) */}
              <div className="rounded-xl border border-[var(--vb-border)] bg-[var(--vb-bg)] p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-[var(--vb-text)]">
                    Public URL for Everyone
                  </span>
                  <span
                    data-testid="open-access-badge"
                    className="font-mono text-[10px] font-semibold text-[var(--vb-accent-text)]"
                  >
                    {liveOnPublicHost
                      ? 'Live · Unlimited Users'
                      : customOrigin
                        ? 'Vercel · Unlimited'
                        : 'Open · Unlimited'}
                  </span>
                </div>

                <div
                  data-testid="accessible-share-url"
                  className="mt-2 select-all break-all rounded-lg border border-[var(--vb-border-subtle)] bg-[var(--vb-surface)] px-2.5 py-2 font-mono text-[11px] text-[var(--vb-accent-text)]"
                >
                  {accessibleShareUrl}
                </div>

                {!liveOnPublicHost && (
                  <div className="mt-2.5 rounded-lg border border-[var(--vb-border-subtle)] bg-[var(--vb-surface)] p-2.5">
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="font-medium text-[var(--vb-text)]">Custom / Vercel URL</span>
                      <span className="font-mono text-[10px] text-[var(--vb-muted)]">vercel.json ready</span>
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
                        className="min-w-0 flex-1 rounded-lg border border-[var(--vb-border)] bg-[var(--vb-bg)] px-2.5 py-1.5 font-mono text-[12px] text-[var(--vb-text)] placeholder-[var(--vb-muted)] focus:border-[var(--vb-accent)] focus:outline-none"
                      />
                      <button
                        type="button"
                        data-testid="apply-vercel-domain-btn"
                        onClick={handleApplyVercelOrigin}
                        className="shrink-0 rounded-lg bg-[var(--vb-accent)] px-2.5 py-1.5 text-[11px] font-semibold text-[var(--vb-accent-fg)] hover:bg-[var(--vb-accent-hover)]"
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
                          className="shrink-0 rounded-lg border border-[var(--vb-border)] bg-[var(--vb-bg)] px-2 py-1.5 text-[11px] text-[var(--vb-muted)] hover:text-[var(--vb-text)]"
                        >
                          Reset
                        </button>
                      )}
                    </div>
                    {vercelInputError ? (
                      <p className="mt-1 text-[10px] text-[var(--vb-danger-text)]">{vercelInputError}</p>
                    ) : (
                      <p className="mt-1 text-[10px] leading-relaxed text-[var(--vb-muted)]">
                        Deploy to Vercel (build: <strong>npm run build</strong>, output:{' '}
                        <strong>dist</strong>, env: <strong>GEMINI_API_KEY</strong>) then paste your{' '}
                        <strong>*.vercel.app</strong> URL here to share with unlimited users worldwide.
                      </p>
                    )}
                  </div>
                )}

                <label className="mt-2.5 flex cursor-pointer items-center gap-2 text-[11px] text-[var(--vb-muted)]">
                  <input
                    type="checkbox"
                    checked={launchOfflineByDefault}
                    onChange={(e) => setLaunchOfflineByDefault(e.target.checked)}
                    className="h-3.5 w-3.5 accent-[var(--vb-accent)]"
                  />
                  <span>Open devices directly in Offline mode</span>
                </label>

                <div className="mt-3 grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    data-testid="copy-public-url-btn"
                    onClick={() => {
                      void handleCopyUrl();
                    }}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[var(--vb-accent)] px-3 py-2 text-xs font-semibold text-[var(--vb-accent-fg)] transition-colors hover:bg-[var(--vb-accent-hover)]"
                  >
                    {copiedUrl ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    <span>{copiedUrl ? 'Copied Link' : 'Copy Public URL'}</span>
                  </button>
                  <button
                    type="button"
                    data-testid="native-share-url-btn"
                    onClick={() => {
                      void handleNativeShare();
                    }}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[var(--vb-border)] bg-[var(--vb-surface)] px-3 py-2 text-xs font-semibold text-[var(--vb-text)] transition-colors hover:bg-[var(--vb-elevated)]"
                  >
                    <Share2 className="h-3.5 w-3.5" />
                    <span>Share Link</span>
                  </button>
                </div>

                {shareFeedback && (
                  <p className="mt-1.5 text-[11px] text-[var(--vb-accent-text)]">{shareFeedback}</p>
                )}

                {/* Scannable Offline QR Code */}
                <div className="mt-3 flex flex-col items-center gap-2.5 rounded-xl border border-[var(--vb-border-subtle)] bg-[var(--vb-surface)] p-3 sm:flex-row sm:items-center">
                  <div className="flex h-32 w-32 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-white p-1.5">
                    {qrDataUrl ? (
                      <img
                        src={qrDataUrl}
                        alt="QR code to open and install Vibex"
                        data-testid="phone-install-qr"
                        className="h-full w-full object-contain"
                      />
                    ) : (
                      <QrCode className="h-12 w-12 text-[#050507]" />
                    )}
                  </div>
                  <div className="space-y-1 text-center text-[11px] text-[var(--vb-muted)] sm:text-left">
                    <div className="font-semibold text-[var(--vb-text)]">
                      Scan with Any Phone or Desktop
                    </div>
                    <p className="leading-relaxed">
                      <strong className="text-[var(--vb-text)]">Anyone</strong> can scan this QR code or open the link in{' '}
                      <strong className="text-[var(--vb-text)]">Chrome</strong> or{' '}
                      <strong className="text-[var(--vb-text)]">Safari</strong>, install Vibex, and use it online or offline with zero user cap.
                    </p>
                  </div>
                </div>
              </div>

              {/* Optional Cloud Device Analytics (Unlimited) */}
              <div className="rounded-xl border border-[var(--vb-border-subtle)] bg-[var(--vb-bg)] p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 font-semibold text-[var(--vb-text)]">
                    <Globe className="h-3.5 w-3.5 text-[var(--vb-accent-text)]" />
                    <span>Open Access Tracking (Optional)</span>
                  </div>
                  <span
                    data-testid="phone-capacity-counter"
                    className="font-mono text-[11px] font-semibold text-[var(--vb-accent-text)]"
                  >
                    {ownedPass ? `${ownedPass.activeDevices} Synced · Unlimited` : 'Unlimited Users'}
                  </span>
                </div>

                {!firebaseUser ? (
                  <div className="mt-2.5 space-y-2">
                    <p className="text-[11px] text-[var(--vb-muted)]">
                      Everyone can already open and use Vibex immediately without signing in. Sign in with Google is optional for cloud sync.
                    </p>
                    {liveOnPublicHost && typeof window !== 'undefined' && (
                      <p className="text-[10px] text-[var(--vb-muted)]">
                        Owner note: To enable Google Sign-In on <strong className="font-mono text-[var(--vb-text)]">{window.location.hostname}</strong>, add it in Firebase Console → Authentication → Settings → Authorized domains.
                      </p>
                    )}
                    <button
                      type="button"
                      disabled={authBusy || !isOnline}
                      onClick={() => {
                        void onSignIn();
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--vb-border)] bg-[var(--vb-accent-soft)] px-3 py-1.5 text-xs font-semibold text-[var(--vb-accent-text)] hover:bg-[var(--vb-accent)] hover:text-[var(--vb-accent-fg)] disabled:opacity-50"
                    >
                      <LogIn className="h-3.5 w-3.5" />
                      <span>Sign in with Google</span>
                    </button>
                  </div>
                ) : loadingPass ? (
                  <p className="mt-2.5 font-mono text-[11px] text-[var(--vb-muted)]">
                    Loading cloud pass...
                  </p>
                ) : !ownedPass ? (
                  <div className="mt-2.5 space-y-2.5">
                    <p className="text-[11px] text-[var(--vb-muted)]">
                      Optionally generate a custom public pass code to see synced devices in Firestore (no user cap).
                    </p>
                    <button
                      type="button"
                      data-testid="create-open-pass-btn"
                      disabled={passActionBusy || !isOnline}
                      onClick={() => {
                        void handleCreateOpenPass();
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--vb-accent)] px-3 py-1.5 text-xs font-semibold text-[var(--vb-accent-fg)] hover:bg-[var(--vb-accent-hover)] disabled:opacity-50"
                    >
                      <Smartphone className="h-3.5 w-3.5" />
                      <span>{passActionBusy ? 'Creating...' : 'Create Open Public Pass'}</span>
                    </button>
                  </div>
                ) : (
                  <div className="mt-2.5 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--vb-border-subtle)] bg-[var(--vb-surface)] px-2.5 py-2 font-mono text-[11px]">
                      <div>
                        <span className="text-[var(--vb-muted)]">Pass Code: </span>
                        <span className="font-semibold text-[var(--vb-text)]">{ownedPass.code}</span>
                      </div>
                      <span className="rounded bg-[var(--vb-accent-soft)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--vb-accent-text)]">
                        {ownedPass.status === 'active' ? 'OPEN' : 'PAUSED'}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={passActionBusy || !isOnline}
                        onClick={() => {
                          void handleTogglePassStatus();
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-[var(--vb-border)] bg-[var(--vb-surface)] px-2.5 py-1 text-[11px] font-medium text-[var(--vb-text)] hover:bg-[var(--vb-elevated)] disabled:opacity-50"
                      >
                        {ownedPass.status === 'active' ? (
                          <>
                            <Pause className="h-3 w-3" />
                            <span>Pause Sync</span>
                          </>
                        ) : (
                          <>
                            <Play className="h-3 w-3" />
                            <span>Resume Sync</span>
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        disabled={passActionBusy || !isOnline}
                        onClick={() => {
                          void loadOwnerPassData();
                        }}
                        aria-label="Refresh synced devices"
                        className="inline-flex items-center gap-1 rounded-lg border border-[var(--vb-border)] bg-[var(--vb-surface)] px-2 py-1 text-[11px] text-[var(--vb-muted)] hover:text-[var(--vb-text)] disabled:opacity-50"
                      >
                        <RefreshCw className="h-3 w-3" />
                      </button>
                    </div>

                    <div className="max-h-36 space-y-1.5 overflow-y-auto pr-0.5">
                      {enrolledDevices.length === 0 ? (
                        <p className="rounded-lg border border-dashed border-[var(--vb-border-subtle)] px-3 py-2.5 text-center text-[11px] text-[var(--vb-muted)]">
                          No devices synced yet. Anyone with the link above can open and install Vibex immediately.
                        </p>
                      ) : (
                        enrolledDevices.map((dev) => (
                          <div
                            key={dev.deviceId}
                            className="flex items-center justify-between gap-2 rounded-lg border border-[var(--vb-border-subtle)] bg-[var(--vb-surface)] px-2.5 py-1.5"
                          >
                            <div className="min-w-0">
                              <div className="truncate text-[11px] font-medium text-[var(--vb-text)]">
                                <span className="font-mono text-[var(--vb-accent-text)]">
                                  #{dev.slotNumber}
                                </span>{' '}
                                {dev.deviceLabel}
                              </div>
                              <div className="font-mono text-[10px] text-[var(--vb-muted)]">
                                {dev.installedAsPwa ? 'Installed App' : 'Browser'} ·{' '}
                                {dev.offlineReady ? 'Offline Ready' : 'Online'}
                              </div>
                            </div>
                            <button
                              type="button"
                              disabled={passActionBusy || !isOnline}
                              onClick={() => {
                                void handleRevokeDevice(dev.deviceId);
                              }}
                              aria-label={`Remove device ${dev.slotNumber}`}
                              className="rounded p-1 text-[var(--vb-muted)] hover:text-rose-400 disabled:opacity-40"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                )}

                {passNotice && (
                  <p className="mt-2 text-[11px] text-[var(--vb-accent-text)]">{passNotice}</p>
                )}
                {passError && <p className="mt-2 text-[11px] text-rose-400">{passError}</p>}
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between gap-2 border-t border-[var(--vb-border-subtle)] bg-[var(--vb-bg)] px-4 py-3 sm:px-5">
          <span className="font-mono text-[10px] text-[var(--vb-muted)]">
            Open Access · Chrome &amp; Safari PWA · Offline Ready
          </span>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-[var(--vb-accent)] px-4 py-1.5 text-xs font-semibold text-[var(--vb-accent-fg)] transition-colors hover:bg-[var(--vb-accent-hover)]"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
