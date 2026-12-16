import type { OfflineModelChoice } from '../types';

export interface DeviceCapabilityProfile {
  deviceMemoryGb: number | null;
  hardwareConcurrency: number;
  isMobile: boolean;
  hasWebGpu: boolean;
  isSoftwareWebGpu: boolean;
  webGpuMaxBufferMb: number | null;
  crossOriginIsolated: boolean;
  storageQuotaMb: number | null;
  storageUsageMb: number | null;
  recommendedBackend: 'webgpu' | 'wasm';
  safeRamBudgetMb: number;
}

export type ModelSafetyLevel = 'safe' | 'caution' | 'unsafe';

export interface ModelCompatibilityVerdict {
  level: ModelSafetyLevel;
  estimatedPeakRamMb: number;
  downloadMb: number;
  badgeText: string;
  reason: string;
  recommendedFallbackChoice?: OfflineModelChoice;
}

export interface SafeGenerationBudget {
  maxTurns: number;
  maxCharsPerTurn: number;
  maxNewTokens: number;
  wasmNumThreads: number;
  lowMemorySession: boolean;
}

export interface OfflineModelMemorySpec {
  choiceId: OfflineModelChoice;
  downloadMb: number;
  peakWebGpuRamMb: number;
  peakWasmRamMb: number;
  requiresWebGpuOver4Gb?: boolean;
}

export const OFFLINE_MODEL_MEMORY_SPECS: Record<OfflineModelChoice, OfflineModelMemorySpec> = {
  'offline-qwen-0.5b': {
    choiceId: 'offline-qwen-0.5b',
    downloadMb: 350,
    peakWebGpuRamMb: 750,
    peakWasmRamMb: 900,
  },
  'offline-gemma3-1b': {
    choiceId: 'offline-gemma3-1b',
    downloadMb: 700,
    peakWebGpuRamMb: 1350,
    peakWasmRamMb: 1650,
  },
  'offline-qwen-1.5b': {
    choiceId: 'offline-qwen-1.5b',
    downloadMb: 950,
    peakWebGpuRamMb: 1850,
    peakWasmRamMb: 2300,
  },
  'offline-smollm2-1.7b': {
    choiceId: 'offline-smollm2-1.7b',
    downloadMb: 1000,
    peakWebGpuRamMb: 1950,
    peakWasmRamMb: 2450,
  },
  'offline-qwen3-1.7b': {
    choiceId: 'offline-qwen3-1.7b',
    downloadMb: 1100,
    peakWebGpuRamMb: 2150,
    peakWasmRamMb: 2700,
  },
  'offline-deepseek-r1-1.5b': {
    choiceId: 'offline-deepseek-r1-1.5b',
    downloadMb: 1100,
    peakWebGpuRamMb: 2150,
    peakWasmRamMb: 2700,
  },
  'offline-phi4-mini': {
    choiceId: 'offline-phi4-mini',
    downloadMb: 2200,
    peakWebGpuRamMb: 3800,
    peakWasmRamMb: 4800,
    requiresWebGpuOver4Gb: true,
  },
  'offline-qwen3-4b': {
    choiceId: 'offline-qwen3-4b',
    downloadMb: 2400,
    peakWebGpuRamMb: 4200,
    peakWasmRamMb: 5200,
    requiresWebGpuOver4Gb: true,
  },
};

export const LOAD_SENTINEL_STORAGE_KEY = 'vibex_local_load_inflight_v1';

export interface InflightLoadSentinel {
  choiceId: OfflineModelChoice;
  modelId: string;
  startedAt: number;
}

const SOFTWARE_ADAPTER_REGEX = /(swiftshader|llvmpipe|softpipe|lavapipe|basic render driver|software)/i;

export function isSoftwareWebGpuInfo(infoText: string): boolean {
  return SOFTWARE_ADAPTER_REGEX.test(infoText || '');
}

/**
 * Pure planner that computes safe browser/WebView RAM budget from raw hardware signals.
 */
export function computeSafeRamBudgetMb(signals: {
  deviceMemoryGb: number | null;
  isMobile: boolean;
  recommendedBackend: 'webgpu' | 'wasm';
}): number {
  const memGb = signals.deviceMemoryGb;

  // Browser 32-bit Wasm heaps typically crash around ~1.8-2.2 GB on mobile or ~2.5-3.0 GB on desktop tabs
  const backendCapMb =
    signals.recommendedBackend === 'wasm'
      ? signals.isMobile
        ? 1100
        : 2200
      : signals.isMobile
        ? 2300
        : 4800;

  if (memGb === null || !Number.isFinite(memGb) || memGb <= 0) {
    // Unknown deviceMemory (Safari/iOS/Firefox/privacy browsers): stay conservative on mobile
    return signals.isMobile ? 1100 : Math.min(backendCapMb, 2600);
  }

  // Reserve OS + browser UI + page memory (~45% on mobile, ~50% ceiling on desktop tab)
  const deviceShareMb = Math.round(memGb * 1024 * (signals.isMobile ? 0.36 : 0.5));
  return Math.max(850, Math.min(backendCapMb, deviceShareMb));
}

export async function probeDeviceCapabilityProfile(): Promise<DeviceCapabilityProfile> {
  const nav =
    typeof navigator !== 'undefined'
      ? (navigator as Navigator & {
          deviceMemory?: number;
          gpu?: {
            requestAdapter: (opts?: { powerPreference?: string }) => Promise<{
              limits?: { maxBufferSize?: number; maxStorageBufferBindingSize?: number };
              info?: { vendor?: string; architecture?: string; description?: string; device?: string };
            } | null>;
          };
        })
      : undefined;

  const ua = nav?.userAgent ?? '';
  const isMobile = /android|iphone|ipad|ipod|mobile|wv\)/i.test(ua);
  const deviceMemoryGb =
    typeof nav?.deviceMemory === 'number' && Number.isFinite(nav.deviceMemory)
      ? nav.deviceMemory
      : null;
  const hardwareConcurrency =
    typeof nav?.hardwareConcurrency === 'number' && nav.hardwareConcurrency > 0
      ? nav.hardwareConcurrency
      : 4;
  const crossOriginIsolated =
    typeof globalThis !== 'undefined' && Boolean((globalThis as { crossOriginIsolated?: boolean }).crossOriginIsolated);

  let hasWebGpu = false;
  let isSoftwareWebGpu = false;
  let webGpuMaxBufferMb: number | null = null;

  try {
    if (nav?.gpu) {
      const adapter = await nav.gpu.requestAdapter({ powerPreference: 'high-performance' });
      if (adapter) {
        const info = adapter.info ?? {};
        const infoText = `${info.vendor ?? ''} ${info.architecture ?? ''} ${info.description ?? ''} ${info.device ?? ''}`.trim();
        isSoftwareWebGpu = isSoftwareWebGpuInfo(infoText);
        const maxBuf = Number(
          adapter.limits?.maxBufferSize ?? adapter.limits?.maxStorageBufferBindingSize ?? 0
        );
        if (maxBuf > 0) {
          webGpuMaxBufferMb = Math.round(maxBuf / (1024 * 1024));
        }
        // Only count hardware WebGPU with >= 256 MB buffer limit as viable for LLM inference
        if (!isSoftwareWebGpu && (webGpuMaxBufferMb === null || webGpuMaxBufferMb >= 256)) {
          hasWebGpu = true;
        }
      }
    }
  } catch {
    hasWebGpu = false;
  }

  let storageQuotaMb: number | null = null;
  let storageUsageMb: number | null = null;
  try {
    if (nav?.storage?.estimate) {
      const est = await nav.storage.estimate();
      if (typeof est.quota === 'number' && est.quota > 0) {
        storageQuotaMb = Math.round(est.quota / (1024 * 1024));
      }
      if (typeof est.usage === 'number' && est.usage >= 0) {
        storageUsageMb = Math.round(est.usage / (1024 * 1024));
      }
    }
  } catch {
    // ignore storage estimate errors
  }

  const recommendedBackend: 'webgpu' | 'wasm' = hasWebGpu ? 'webgpu' : 'wasm';
  const safeRamBudgetMb = computeSafeRamBudgetMb({
    deviceMemoryGb,
    isMobile,
    recommendedBackend,
  });

  return {
    deviceMemoryGb,
    hardwareConcurrency,
    isMobile,
    hasWebGpu,
    isSoftwareWebGpu,
    webGpuMaxBufferMb,
    crossOriginIsolated,
    storageQuotaMb,
    storageUsageMb,
    recommendedBackend,
    safeRamBudgetMb,
  };
}

export function evaluateOfflineModelCompatibility(
  choiceId: OfflineModelChoice,
  profile: DeviceCapabilityProfile
): ModelCompatibilityVerdict {
  const spec = OFFLINE_MODEL_MEMORY_SPECS[choiceId] ?? OFFLINE_MODEL_MEMORY_SPECS['offline-qwen-0.5b'];
  const estimatedPeakRamMb =
    profile.recommendedBackend === 'webgpu' ? spec.peakWebGpuRamMb : spec.peakWasmRamMb;
  const fallback = getSafeDefaultOfflineChoice(profile);

  // Check browser storage headroom if storage estimate is available
  if (
    profile.storageQuotaMb !== null &&
    profile.storageUsageMb !== null &&
    profile.storageQuotaMb - profile.storageUsageMb < spec.downloadMb * 1.15
  ) {
    const freeMb = Math.max(0, profile.storageQuotaMb - profile.storageUsageMb);
    return {
      level: 'unsafe',
      estimatedPeakRamMb,
      downloadMb: spec.downloadMb,
      badgeText: 'Low storage space',
      reason: `Needs ~${spec.downloadMb} MB free browser cache, but only ~${freeMb} MB is available.`,
      recommendedFallbackChoice: fallback !== choiceId ? fallback : 'offline-qwen-0.5b',
    };
  }

  if (spec.requiresWebGpuOver4Gb && !profile.hasWebGpu) {
    return {
      level: 'unsafe',
      estimatedPeakRamMb,
      downloadMb: spec.downloadMb,
      badgeText: 'Needs WebGPU (8GB+)',
      reason: `Without hardware WebGPU, this ${Math.round((spec.downloadMb / 1024) * 10) / 10} GB model exceeds 32-bit Wasm tab memory and can force-close the app.`,
      recommendedFallbackChoice: fallback,
    };
  }

  if (estimatedPeakRamMb > profile.safeRamBudgetMb * 1.15) {
    return {
      level: 'unsafe',
      estimatedPeakRamMb,
      downloadMb: spec.downloadMb,
      badgeText: 'Exceeds safe RAM',
      reason: `Estimated ~${(estimatedPeakRamMb / 1024).toFixed(1)} GB peak RAM exceeds your device's safe browser limit (~${(profile.safeRamBudgetMb / 1024).toFixed(1)} GB) and may force-close the tab.`,
      recommendedFallbackChoice: fallback !== choiceId ? fallback : 'offline-qwen-0.5b',
    };
  }

  if (estimatedPeakRamMb > profile.safeRamBudgetMb * 0.88) {
    return {
      level: 'caution',
      estimatedPeakRamMb,
      downloadMb: spec.downloadMb,
      badgeText: 'Tight RAM fit',
      reason: `Uses ~${(estimatedPeakRamMb / 1024).toFixed(1)} GB peak RAM on ${profile.recommendedBackend.toUpperCase()}. Close heavy background tabs for smooth performance.`,
      recommendedFallbackChoice: fallback !== choiceId ? fallback : undefined,
    };
  }

  return {
    level: 'safe',
    estimatedPeakRamMb,
    downloadMb: spec.downloadMb,
    badgeText: 'Fits device',
    reason: `Safe for this device (~${(estimatedPeakRamMb / 1024).toFixed(1)} GB peak on ${profile.recommendedBackend.toUpperCase()}).`,
  };
}

export function getSafeDefaultOfflineChoice(
  profile: DeviceCapabilityProfile
): OfflineModelChoice {
  // Prefer highest capability model that evaluates as 'safe'
  const preferenceOrder: OfflineModelChoice[] = profile.isMobile
    ? ['offline-gemma3-1b', 'offline-qwen-0.5b']
    : [
        'offline-qwen3-1.7b',
        'offline-gemma3-1b',
        'offline-qwen-0.5b',
      ];

  for (const candidate of preferenceOrder) {
    const spec = OFFLINE_MODEL_MEMORY_SPECS[candidate];
    const peak = profile.recommendedBackend === 'webgpu' ? spec.peakWebGpuRamMb : spec.peakWasmRamMb;
    if (peak <= profile.safeRamBudgetMb * 0.88) {
      return candidate;
    }
  }
  return 'offline-qwen-0.5b';
}

export function getSafeGenerationBudget(
  profile: DeviceCapabilityProfile,
  backend: 'webgpu' | 'wasm',
  modelMaxNewTokens: number
): SafeGenerationBudget {
  const lowMemorySession =
    backend === 'wasm' || profile.isMobile || profile.safeRamBudgetMb <= 1600;
  const wasmNumThreads = profile.crossOriginIsolated
    ? Math.min(4, Math.max(1, profile.hardwareConcurrency))
    : 1;

  if (profile.isMobile || profile.safeRamBudgetMb <= 1200) {
    return {
      maxTurns: 4,
      maxCharsPerTurn: 520,
      maxNewTokens: Math.min(modelMaxNewTokens, 384),
      wasmNumThreads,
      lowMemorySession: true,
    };
  }

  if (lowMemorySession || profile.safeRamBudgetMb <= 2400) {
    return {
      maxTurns: 6,
      maxCharsPerTurn: 700,
      maxNewTokens: Math.min(modelMaxNewTokens, 640),
      wasmNumThreads,
      lowMemorySession: true,
    };
  }

  return {
    maxTurns: 8,
    maxCharsPerTurn: 900,
    maxNewTokens: modelMaxNewTokens,
    wasmNumThreads,
    lowMemorySession: false,
  };
}

export function isOutOfMemoryError(err: unknown): boolean {
  const msg = (err instanceof Error ? err.message : String(err ?? '')).toLowerCase();
  return (
    msg.includes('out of memory') ||
    msg.includes('oom') ||
    msg.includes('allocation failed') ||
    msg.includes('cannot enlarge memory') ||
    msg.includes('array buffer allocation failed') ||
    msg.includes('rangeerror') ||
    msg.includes('device was lost') ||
    msg.includes('devicelost') ||
    msg.includes('quotaexceedederror') ||
    msg.includes('quota exceeded') ||
    msg.includes('bad_alloc')
  );
}

export function formatLocalModelError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err ?? 'Unknown error');
  const lower = raw.toLowerCase();

  if (lower.includes('quotaexceedederror') || lower.includes('quota exceeded')) {
    return 'Browser offline storage is full. Tap "Clear Cache" or switch to Qwen 2.5 0.5B Compact (~350 MB).';
  }
  if (lower.includes('device was lost') || lower.includes('devicelost') || lower.includes('webgpu')) {
    return 'Graphics memory reset while initializing the local model. Tap "Unload / Free RAM" or switch to Qwen 2.5 0.5B Compact.';
  }
  if (isOutOfMemoryError(err)) {
    return 'This model exceeded available device memory. Switch to Qwen 2.5 0.5B Compact (~350 MB) or Gemma 3 1B Fast.';
  }
  if (lower.includes('aborted') || lower.includes('cancelled')) {
    return 'Model loading cancelled.';
  }
  return raw.length > 180 ? `${raw.slice(0, 177)}...` : raw;
}

export function detectRepetitiveLoop(text: string): boolean {
  if (text.length < 180) return false;
  const tail = text.slice(-240);
  const match = /(.{12,64})\1{2,}$/.exec(tail);
  return Boolean(match && match[1].trim().length >= 8);
}

export function markLoadInFlight(sentinel: InflightLoadSentinel, storage?: Storage): void {
  const target = storage ?? (typeof sessionStorage !== 'undefined' ? sessionStorage : undefined);
  if (!target) return;
  try {
    target.setItem(LOAD_SENTINEL_STORAGE_KEY, JSON.stringify(sentinel));
  } catch {
    // ignore storage errors
  }
}

export function clearLoadInFlight(storage?: Storage): void {
  const target = storage ?? (typeof sessionStorage !== 'undefined' ? sessionStorage : undefined);
  if (!target) return;
  try {
    target.removeItem(LOAD_SENTINEL_STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
}

export function consumeInterruptedLoadRecord(storage?: Storage): InflightLoadSentinel | null {
  const target = storage ?? (typeof sessionStorage !== 'undefined' ? sessionStorage : undefined);
  if (!target) return null;
  try {
    const raw = target.getItem(LOAD_SENTINEL_STORAGE_KEY);
    if (!raw) return null;
    target.removeItem(LOAD_SENTINEL_STORAGE_KEY);
    const parsed = JSON.parse(raw) as Partial<InflightLoadSentinel>;
    if (
      parsed &&
      typeof parsed.choiceId === 'string' &&
      typeof parsed.modelId === 'string' &&
      typeof parsed.startedAt === 'number'
    ) {
      return parsed as InflightLoadSentinel;
    }
  } catch {
    // ignore malformed sentinel
  }
  return null;
}

const WEIGHT_ARTIFACT_REGEX = /\.(?:onnx|onnx_data|bin|safetensors)(?:[?#]|$)/i;

/**
 * Pure detector that inspects cached Browser Cache URLs from `transformers-cache`
 * and returns the list of catalog models whose actual neural weight files are cached locally.
 */
export function inspectCachedModelsFromUrls(
  cachedUrls: string[],
  catalog: ReadonlyArray<{ choiceId: OfflineModelChoice; hfModelId: string }>
): OfflineModelChoice[] {
  if (!Array.isArray(cachedUrls) || cachedUrls.length === 0) return [];
  const lowerUrls = cachedUrls.map((u) => String(u || '').toLowerCase());
  const matched: OfflineModelChoice[] = [];

  for (const item of catalog) {
    const repoSlug = item.hfModelId.toLowerCase();
    if (!repoSlug) continue;
    const hasWeightFile = lowerUrls.some(
      (url) => url.includes(repoSlug) && WEIGHT_ARTIFACT_REGEX.test(url)
    );
    if (hasWeightFile) {
      matched.push(item.choiceId);
    }
  }
  return matched;
}

export type LocalModelRuntimeStatusKind =
  | 'loaded-ram'
  | 'downloading'
  | 'downloaded'
  | 'not-downloaded';

export function getLocalModelRuntimeStatus(params: {
  choiceId: OfflineModelChoice;
  hfModelId: string;
  activeStateStatus: 'idle' | 'downloading' | 'ready' | 'generating' | 'error';
  activeModelId: string;
  cachedChoices: ReadonlyArray<OfflineModelChoice>;
}): LocalModelRuntimeStatusKind {
  const isTarget = params.activeModelId === params.hfModelId;
  if (
    isTarget &&
    (params.activeStateStatus === 'ready' || params.activeStateStatus === 'generating')
  ) {
    return 'loaded-ram';
  }
  if (isTarget && params.activeStateStatus === 'downloading') {
    return 'downloading';
  }
  if (params.cachedChoices.includes(params.choiceId)) {
    return 'downloaded';
  }
  return 'not-downloaded';
}

