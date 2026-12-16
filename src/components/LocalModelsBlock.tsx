import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Brain,
  Check,
  Cpu,
  Download,
  HardDrive,
  Loader2,
  Power,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';
import type { LocalLlmState, ModelChoice, OfflineModelChoice } from '../types';
import {
  OFFLINE_MODEL_CATALOG,
  SAFE_COMPACT_OFFLINE_CHOICE,
  getOfflineModelInfo,
} from '../lib/browserLlmClient';
import {
  evaluateOfflineModelCompatibility,
  getLocalModelRuntimeStatus,
  getSafeDefaultOfflineChoice,
  type DeviceCapabilityProfile,
} from '../lib/localDeviceProfile';

interface LocalModelsBlockProps {
  selectedModel: ModelChoice;
  localLlmState: LocalLlmState;
  deviceProfile: DeviceCapabilityProfile;
  cachedOfflineModels: OfflineModelChoice[];
  onSelectModel: (model: OfflineModelChoice) => void;
  onLoadLocalLlm: (choiceId: OfflineModelChoice, forceUnsafe?: boolean) => void;
  onUnloadLocalLlm: () => void;
  onRefreshCachedModels?: () => Promise<OfflineModelChoice[] | void>;
  onClearLocalLlmCache?: () => Promise<number | void>;
  onClose: () => void;
}

export const LocalModelsBlock: React.FC<LocalModelsBlockProps> = ({
  selectedModel,
  localLlmState,
  deviceProfile,
  cachedOfflineModels,
  onSelectModel,
  onLoadLocalLlm,
  onUnloadLocalLlm,
  onRefreshCachedModels,
  onClearLocalLlmCache,
  onClose,
}) => {
  const savedSet = useMemo(() => {
    const set = new Set<OfflineModelChoice>(cachedOfflineModels);
    if (
      localLlmState.status === 'ready' ||
      localLlmState.status === 'downloading' ||
      localLlmState.status === 'generating'
    ) {
      set.add(getOfflineModelInfo(localLlmState.modelId).choiceId);
    }
    return set;
  }, [cachedOfflineModels, localLlmState.status, localLlmState.modelId]);

  const [filterMode, setFilterMode] = useState<'all' | 'saved'>(() =>
    savedSet.size > 0 ? 'saved' : 'all'
  );
  const [refreshing, setRefreshing] = useState(false);
  const [clearingCache, setClearingCache] = useState(false);
  const [confirmUnsafeChoiceId, setConfirmUnsafeChoiceId] = useState<OfflineModelChoice | null>(
    null
  );

  const safeDefaultChoice = getSafeDefaultOfflineChoice(deviceProfile);
  const activeLoadedInfo =
    localLlmState.status === 'ready' || localLlmState.status === 'generating'
      ? getOfflineModelInfo(localLlmState.modelId)
      : null;
  const downloadingInfo =
    localLlmState.status === 'downloading'
      ? getOfflineModelInfo(localLlmState.modelId)
      : null;

  const visibleModels = useMemo(() => {
    const list =
      filterMode === 'saved'
        ? OFFLINE_MODEL_CATALOG.filter((m) => savedSet.has(m.choiceId))
        : OFFLINE_MODEL_CATALOG;

    // Order Loaded-in-RAM / Downloading first, then Downloaded, then remaining catalog order
    const rank = (choiceId: OfflineModelChoice, hfModelId: string) => {
      const status = getLocalModelRuntimeStatus({
        choiceId,
        hfModelId,
        activeStateStatus: localLlmState.status,
        activeModelId: localLlmState.modelId,
        cachedChoices: cachedOfflineModels,
      });
      if (status === 'loaded-ram') return 0;
      if (status === 'downloading') return 1;
      if (status === 'downloaded') return 2;
      return 3;
    };

    return [...list].sort(
      (a, b) => rank(a.choiceId, a.hfModelId) - rank(b.choiceId, b.hfModelId)
    );
  }, [
    filterMode,
    savedSet,
    localLlmState.status,
    localLlmState.modelId,
    cachedOfflineModels,
  ]);

  const confirmUnsafeCompat = confirmUnsafeChoiceId
    ? evaluateOfflineModelCompatibility(confirmUnsafeChoiceId, deviceProfile)
    : null;

  const handleRefresh = () => {
    if (!onRefreshCachedModels || refreshing) return;
    setRefreshing(true);
    void onRefreshCachedModels().finally(() => setRefreshing(false));
  };

  const handleClearCache = () => {
    if (!onClearLocalLlmCache || clearingCache) return;
    setClearingCache(true);
    void onClearLocalLlmCache().finally(() => setClearingCache(false));
  };

  return (
    <section
      data-testid="loaded-local-models-block"
      aria-label="Local AI Models Status and Selector"
      className="mx-auto w-full max-w-[680px] rounded-2xl border border-[var(--vb-border)] bg-[var(--vb-surface)] p-3 text-xs shadow-sm"
    >
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[var(--vb-text)]">
              <Cpu className="h-3.5 w-3.5 text-[var(--vb-accent-text)]" />
              <span>Local Models</span>
            </span>
            <span
              data-testid="local-models-ram-summary"
              className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-medium ${
                activeLoadedInfo
                  ? 'bg-[var(--vb-accent-soft)] text-[var(--vb-accent-text)]'
                  : downloadingInfo
                    ? 'bg-[var(--vb-elevated)] text-[var(--vb-text)]'
                    : 'bg-[var(--vb-elevated)] text-[var(--vb-muted)]'
              }`}
            >
              {activeLoadedInfo
                ? `${activeLoadedInfo.shortLabel} Loaded in RAM (${localLlmState.backend === 'webgpu' ? 'WebGPU' : 'Wasm'})`
                : downloadingInfo
                  ? `Loading ${downloadingInfo.shortLabel} ${localLlmState.progress}%`
                  : 'None loaded in RAM'}
            </span>
          </div>
          <div className="mt-0.5 text-[11px] text-[var(--vb-muted)]">
            {cachedOfflineModels.length > 0
              ? `${cachedOfflineModels.length} downloaded offline in browser cache · Click any model to select it`
              : 'No offline weights cached yet · Select a model below to load or use offline'}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          {onRefreshCachedModels && (
            <button
              type="button"
              data-testid="refresh-local-models-btn"
              onClick={handleRefresh}
              disabled={refreshing}
              title="Rescan browser cache for downloaded local models"
              className="inline-flex h-7 items-center gap-1 rounded-lg border border-[var(--vb-border-subtle)] px-2 text-[11px] font-medium text-[var(--vb-muted)] transition-colors hover:bg-[var(--vb-elevated)] hover:text-[var(--vb-text)] disabled:opacity-50"
            >
              <RefreshCw className={`h-3 w-3 ${refreshing ? 'animate-spin' : ''}`} />
              <span>Scan</span>
            </button>
          )}
          {(activeLoadedInfo || downloadingInfo) && (
            <button
              type="button"
              data-testid="block-unload-local-llm-btn"
              onClick={onUnloadLocalLlm}
              title="Stop worker and reclaim RAM/WebGPU memory"
              className="inline-flex h-7 items-center gap-1 rounded-lg bg-[var(--vb-elevated)] px-2 text-[11px] font-medium text-[var(--vb-text)] transition-colors hover:opacity-85"
            >
              <Power className="h-3 w-3" />
              <span>Free RAM</span>
            </button>
          )}
          {onClearLocalLlmCache &&
            localLlmState.status !== 'downloading' &&
            (cachedOfflineModels.length > 0 || (deviceProfile.storageUsageMb ?? 0) > 64) && (
              <button
                type="button"
                data-testid="block-clear-local-cache-btn"
                onClick={handleClearCache}
                disabled={clearingCache}
                title="Remove downloaded offline model weights from browser cache"
                className="inline-flex h-7 items-center gap-1 rounded-lg border border-[var(--vb-border-subtle)] px-2 text-[11px] font-medium text-[var(--vb-muted)] transition-colors hover:text-[var(--vb-text)] disabled:opacity-50"
              >
                <Trash2 className="h-3 w-3" />
                <span className="hidden sm:inline">{clearingCache ? 'Clearing...' : 'Clear'}</span>
              </button>
            )}
          <button
            type="button"
            data-testid="close-local-models-block-btn"
            onClick={onClose}
            aria-label="Hide local models block"
            className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-[var(--vb-muted)] transition-colors hover:bg-[var(--vb-elevated)] hover:text-[var(--vb-text)]"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Filter Tabs */}
      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-b border-[var(--vb-border-subtle)] pb-2">
        <div className="inline-flex items-center gap-1 rounded-xl bg-[var(--vb-bg)] p-0.5">
          <button
            type="button"
            data-testid="local-models-filter-saved"
            onClick={() => setFilterMode('saved')}
            className={`rounded-lg px-2.5 py-1 text-[11px] font-medium transition-colors ${
              filterMode === 'saved'
                ? 'bg-[var(--vb-elevated)] text-[var(--vb-text)]'
                : 'text-[var(--vb-muted)] hover:text-[var(--vb-text)]'
            }`}
          >
            Loaded &amp; Downloaded ({savedSet.size})
          </button>
          <button
            type="button"
            data-testid="local-models-filter-all"
            onClick={() => setFilterMode('all')}
            className={`rounded-lg px-2.5 py-1 text-[11px] font-medium transition-colors ${
              filterMode === 'all'
                ? 'bg-[var(--vb-elevated)] text-[var(--vb-text)]'
                : 'text-[var(--vb-muted)] hover:text-[var(--vb-text)]'
            }`}
          >
            All Local ({OFFLINE_MODEL_CATALOG.length})
          </button>
        </div>

        <span className="text-[10px] text-[var(--vb-muted)]">
          Device budget: {(deviceProfile.safeRamBudgetMb / 1024).toFixed(1)} GB ·{' '}
          {deviceProfile.recommendedBackend === 'webgpu' ? 'WebGPU' : 'Wasm'}
        </span>
      </div>

      {/* Inline Unsafe RAM Confirmation Guard */}
      {confirmUnsafeChoiceId && confirmUnsafeCompat && (
        <div
          data-testid="block-ram-guard"
          className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--vb-danger)]/40 bg-[var(--vb-danger-soft)] px-3 py-2 text-[11px]"
        >
          <div className="flex min-w-0 items-start gap-2 text-[var(--vb-danger-text)]">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{confirmUnsafeCompat.reason}</span>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              data-testid="block-use-safe-btn"
              onClick={() => {
                const safeTarget =
                  confirmUnsafeCompat.recommendedFallbackChoice ?? SAFE_COMPACT_OFFLINE_CHOICE;
                setConfirmUnsafeChoiceId(null);
                onSelectModel(safeTarget);
                onLoadLocalLlm(safeTarget);
              }}
              className="rounded-lg bg-[var(--vb-accent)] px-2.5 py-1 font-semibold text-[var(--vb-accent-fg)] hover:bg-[var(--vb-accent-hover)]"
            >
              Use Safe{' '}
              {
                getOfflineModelInfo(
                  confirmUnsafeCompat.recommendedFallbackChoice ?? SAFE_COMPACT_OFFLINE_CHOICE
                ).shortLabel
              }
            </button>
            <button
              type="button"
              data-testid="block-force-load-btn"
              onClick={() => {
                const target = confirmUnsafeChoiceId;
                setConfirmUnsafeChoiceId(null);
                onSelectModel(target);
                onLoadLocalLlm(target, true);
              }}
              className="rounded-lg border border-[var(--vb-border)] px-2 py-1 text-[var(--vb-text)] hover:bg-[var(--vb-elevated)]"
            >
              Load Anyway
            </button>
          </div>
        </div>
      )}

      {/* Cards Grid or Empty Filter State */}
      {visibleModels.length === 0 ? (
        <div
          data-testid="local-models-empty-saved"
          className="mt-3 flex flex-col items-center justify-center rounded-xl border border-dashed border-[var(--vb-border-subtle)] px-4 py-5 text-center"
        >
          <HardDrive className="mb-1.5 h-4 w-4 text-[var(--vb-muted)]" />
          <div className="text-[12px] font-medium text-[var(--vb-text)]">
            No local models loaded or downloaded yet
          </div>
          <div className="mt-0.5 text-[11px] text-[var(--vb-muted)]">
            View all {OFFLINE_MODEL_CATALOG.length} offline models to download and run one on your device.
          </div>
          <button
            type="button"
            onClick={() => setFilterMode('all')}
            className="mt-2.5 rounded-xl bg-[var(--vb-accent)] px-3 py-1.5 text-[11px] font-semibold text-[var(--vb-accent-fg)] hover:bg-[var(--vb-accent-hover)]"
          >
            Browse All {OFFLINE_MODEL_CATALOG.length} Local Models
          </button>
        </div>
      ) : (
        <div className="mt-2.5 grid max-h-[195px] grid-cols-1 gap-2 overflow-y-auto pr-0.5 sm:max-h-[290px] sm:grid-cols-2">
          {visibleModels.map((m) => {
            const isSelected = selectedModel === m.choiceId;
            const runtimeStatus = getLocalModelRuntimeStatus({
              choiceId: m.choiceId,
              hfModelId: m.hfModelId,
              activeStateStatus: localLlmState.status,
              activeModelId: localLlmState.modelId,
              cachedChoices: cachedOfflineModels,
            });
            const compat = evaluateOfflineModelCompatibility(m.choiceId, deviceProfile);
            const isRecommended = m.choiceId === safeDefaultChoice;

            return (
              <div
                key={m.choiceId}
                data-testid={`local-model-card-${m.choiceId}`}
                role="button"
                tabIndex={0}
                onClick={() => {
                  setConfirmUnsafeChoiceId(null);
                  onSelectModel(m.choiceId);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setConfirmUnsafeChoiceId(null);
                    onSelectModel(m.choiceId);
                  }
                }}
                className={`flex cursor-pointer flex-col justify-between gap-2 rounded-xl border p-2.5 text-left transition-colors ${
                  isSelected
                    ? 'border-[var(--vb-accent)] bg-[var(--vb-elevated)]/70'
                    : runtimeStatus === 'loaded-ram'
                      ? 'border-[var(--vb-accent)]/40 bg-[var(--vb-bg)]/60 hover:bg-[var(--vb-elevated)]/40'
                      : 'border-[var(--vb-border-subtle)] bg-[var(--vb-bg)]/40 hover:border-[var(--vb-border)] hover:bg-[var(--vb-elevated)]/35'
                }`}
              >
                <div className="min-w-0">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-1.5 font-medium text-[var(--vb-text)]">
                      {m.supportsThinking ? (
                        <Brain className="h-3.5 w-3.5 shrink-0 text-[var(--vb-accent-text)]" />
                      ) : (
                        <Cpu className="h-3.5 w-3.5 shrink-0 text-[var(--vb-muted)]" />
                      )}
                      <span className="truncate text-[12.5px]">{m.shortLabel}</span>
                    </div>

                    {runtimeStatus === 'loaded-ram' ? (
                      <span
                        data-testid={`local-model-status-${m.choiceId}`}
                        className="inline-flex shrink-0 items-center gap-1 rounded-md bg-[var(--vb-accent-soft)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--vb-accent-text)]"
                      >
                        <span className="h-1.5 w-1.5 rounded-full bg-[var(--vb-accent)]" />
                        <span>Loaded in RAM</span>
                      </span>
                    ) : runtimeStatus === 'downloading' ? (
                      <span
                        data-testid={`local-model-status-${m.choiceId}`}
                        className="inline-flex shrink-0 items-center gap-1 rounded-md bg-[var(--vb-elevated)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--vb-accent-text)]"
                      >
                        <Loader2 className="h-2.5 w-2.5 animate-spin" />
                        <span>{localLlmState.progress}%</span>
                      </span>
                    ) : runtimeStatus === 'downloaded' ? (
                      <span
                        data-testid={`local-model-status-${m.choiceId}`}
                        className="inline-flex shrink-0 items-center gap-1 rounded-md bg-[var(--vb-elevated)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--vb-text)]"
                      >
                        <HardDrive className="h-2.5 w-2.5 text-[var(--vb-accent-text)]" />
                        <span>Downloaded</span>
                      </span>
                    ) : (
                      <span
                        data-testid={`local-model-status-${m.choiceId}`}
                        className="shrink-0 rounded-md bg-[var(--vb-surface)] px-1.5 py-0.5 text-[10px] text-[var(--vb-muted)]"
                      >
                        Not downloaded
                      </span>
                    )}
                  </div>

                  <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10.5px] text-[var(--vb-muted)]">
                    <span>{m.sizeLabel}</span>
                    <span>·</span>
                    <span>~{(compat.estimatedPeakRamMb / 1024).toFixed(1)} GB RAM</span>
                    {isRecommended && (
                      <span className="rounded bg-[var(--vb-accent-soft)] px-1 py-0.2 font-medium text-[var(--vb-accent-text)]">
                        Best fit
                      </span>
                    )}
                    {!isRecommended && compat.level === 'unsafe' && (
                      <span className="rounded bg-[var(--vb-danger-soft)] px-1 py-0.2 font-medium text-[var(--vb-danger-text)]">
                        {compat.badgeText}
                      </span>
                    )}
                  </div>

                  {runtimeStatus === 'downloading' && (
                    <div className="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-[var(--vb-elevated)]">
                      <div
                        className="h-full rounded-full bg-[var(--vb-accent)] transition-all duration-200"
                        style={{ width: `${Math.max(4, localLlmState.progress)}%` }}
                      />
                    </div>
                  )}
                </div>

                {/* Card Actions */}
                <div
                  className="flex items-center justify-between gap-1.5 pt-0.5"
                  onClick={(e) => e.stopPropagation()}
                >
                  <button
                    type="button"
                    data-testid={`select-local-model-${m.choiceId}`}
                    onClick={() => {
                      setConfirmUnsafeChoiceId(null);
                      onSelectModel(m.choiceId);
                    }}
                    className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium transition-colors ${
                      isSelected
                        ? 'bg-[var(--vb-accent)] text-[var(--vb-accent-fg)]'
                        : 'border border-[var(--vb-border)] text-[var(--vb-text)] hover:bg-[var(--vb-elevated)]'
                    }`}
                  >
                    {isSelected && <Check className="h-3 w-3" />}
                    <span>{isSelected ? 'Selected' : 'Select'}</span>
                  </button>

                  {runtimeStatus === 'loaded-ram' ? (
                    <button
                      type="button"
                      data-testid={`unload-local-model-${m.choiceId}`}
                      onClick={onUnloadLocalLlm}
                      className="inline-flex items-center gap-1 rounded-lg bg-[var(--vb-elevated)] px-2 py-1 text-[11px] font-medium text-[var(--vb-muted)] transition-colors hover:text-[var(--vb-text)]"
                    >
                      <Power className="h-3 w-3" />
                      <span>Free RAM</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      data-testid={`load-local-model-${m.choiceId}`}
                      disabled={localLlmState.status === 'downloading'}
                      onClick={() => {
                        onSelectModel(m.choiceId);
                        if (compat.level === 'unsafe' && confirmUnsafeChoiceId !== m.choiceId) {
                          setConfirmUnsafeChoiceId(m.choiceId);
                          return;
                        }
                        setConfirmUnsafeChoiceId(null);
                        onLoadLocalLlm(m.choiceId, confirmUnsafeChoiceId === m.choiceId);
                      }}
                      className="inline-flex items-center gap-1 rounded-lg bg-[var(--vb-elevated)] px-2 py-1 text-[11px] font-medium text-[var(--vb-text)] transition-colors hover:bg-[var(--vb-accent)] hover:text-[var(--vb-accent-fg)] disabled:opacity-50"
                    >
                      <Download className="h-3 w-3" />
                      <span>
                        {runtimeStatus === 'downloading'
                          ? `${localLlmState.progress}%`
                          : runtimeStatus === 'downloaded'
                            ? 'Load to RAM'
                            : 'Load'}
                      </span>
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};
