import type { LocalLlmState, OfflineModelChoice } from '../types';
import type { QuantizationDtype } from './offlineReasoning';
import {
  clearLoadInFlight,
  consumeInterruptedLoadRecord,
  evaluateOfflineModelCompatibility,
  formatLocalModelError,
  getSafeDefaultOfflineChoice,
  getSafeGenerationBudget,
  inspectCachedModelsFromUrls,
  markLoadInFlight,
  probeDeviceCapabilityProfile,
  type DeviceCapabilityProfile,
  type ModelCompatibilityVerdict,
  type SafeGenerationBudget,
} from './localDeviceProfile';

export interface OfflineModelInfo {
  choiceId: OfflineModelChoice;
  hfModelId: string;
  label: string;
  shortLabel: string;
  sizeLabel: string;
  tierBadge: 'Flagship' | 'Thinking' | 'Reasoning' | 'Pro STEM' | 'Fast' | 'Balanced' | 'Compact';
  description: string;
  maxNewTokens: number;
  supportsThinking?: boolean;
  preferredWebGpuDtype: QuantizationDtype;
  preferredWasmDtype: QuantizationDtype;
}

export const OFFLINE_MODEL_CATALOG: OfflineModelInfo[] = [
  {
    choiceId: 'offline-qwen3-4b',
    hfModelId: 'onnx-community/Qwen3-4B-ONNX',
    label: 'Qwen3 4B Thinking',
    shortLabel: 'Qwen3 4B',
    sizeLabel: '~2.4 GB',
    tierBadge: 'Flagship',
    description: 'Strongest 100% free local deep thinking, math, coding & everyday AI (WebGPU 8GB+)',
    maxNewTokens: 1280,
    supportsThinking: true,
    preferredWebGpuDtype: 'q4f16',
    preferredWasmDtype: 'q4',
  },
  {
    choiceId: 'offline-qwen3-1.7b',
    hfModelId: 'onnx-community/Qwen3-1.7B-ONNX',
    label: 'Qwen3 1.7B Thinking',
    shortLabel: 'Qwen3 1.7B',
    sizeLabel: '~1.1 GB',
    tierBadge: 'Thinking',
    description: 'Step-by-step chain-of-thought reasoning for laptops & flagship phones (WebGPU)',
    maxNewTokens: 1024,
    supportsThinking: true,
    preferredWebGpuDtype: 'q4f16',
    preferredWasmDtype: 'q4',
  },
  {
    choiceId: 'offline-deepseek-r1-1.5b',
    hfModelId: 'onnx-community/DeepSeek-R1-Distill-Qwen-1.5B-ONNX',
    label: 'DeepSeek-R1 1.5B Reasoning',
    shortLabel: 'DeepSeek-R1 1.5B',
    sizeLabel: '~1.1 GB',
    tierBadge: 'Reasoning',
    description: 'Distilled DeepSeek-R1 step-by-step math, logic & coding offline',
    maxNewTokens: 1024,
    supportsThinking: true,
    preferredWebGpuDtype: 'q4f16',
    preferredWasmDtype: 'q4',
  },
  {
    choiceId: 'offline-gemma3-1b',
    hfModelId: 'onnx-community/gemma-3-1b-it-ONNX',
    label: 'Gemma 3 1B Fast',
    shortLabel: 'Gemma 3 1B',
    sizeLabel: '~700 MB',
    tierBadge: 'Fast',
    description: 'Google open-weight model from Gemini research for crisp everyday offline chat',
    maxNewTokens: 512,
    supportsThinking: false,
    preferredWebGpuDtype: 'q4',
    preferredWasmDtype: 'q4',
  },
  {
    choiceId: 'offline-phi4-mini',
    hfModelId: 'onnx-community/Phi-4-mini-instruct-ONNX-GQA',
    label: 'Phi-4 Mini 3.8B Pro',
    shortLabel: 'Phi-4 Mini 3.8B',
    sizeLabel: '~2.2 GB',
    tierBadge: 'Pro STEM',
    description: 'Microsoft 3.8B local model for complex logic, STEM & coding (WebGPU 8GB+)',
    maxNewTokens: 768,
    supportsThinking: false,
    preferredWebGpuDtype: 'q4f16',
    preferredWasmDtype: 'q4',
  },
  {
    choiceId: 'offline-qwen-1.5b',
    hfModelId: 'onnx-community/Qwen2.5-1.5B-Instruct',
    label: 'Qwen 2.5 1.5B Instruct',
    shortLabel: 'Qwen 2.5 1.5B',
    sizeLabel: '~950 MB',
    tierBadge: 'Balanced',
    description: 'Reliable offline math, coding & multi-step problem solving',
    maxNewTokens: 512,
    supportsThinking: false,
    preferredWebGpuDtype: 'q4',
    preferredWasmDtype: 'q4',
  },
  {
    choiceId: 'offline-qwen-0.5b',
    hfModelId: 'onnx-community/Qwen2.5-0.5B-Instruct',
    label: 'Qwen 2.5 0.5B Compact',
    shortLabel: 'Qwen 2.5 0.5B',
    sizeLabel: '~350 MB',
    tierBadge: 'Compact',
    description: 'Ultra-lightweight crash-safe on-device AI for phones, Wasm & instant cache',
    maxNewTokens: 448,
    supportsThinking: false,
    preferredWebGpuDtype: 'q4',
    preferredWasmDtype: 'q4',
  },
  {
    choiceId: 'offline-smollm2-1.7b',
    hfModelId: 'HuggingFaceTB/SmolLM2-1.7B-Instruct',
    label: 'SmolLM2 1.7B Writer',
    shortLabel: 'SmolLM2 1.7B',
    sizeLabel: '~1.0 GB',
    tierBadge: 'Balanced',
    description: 'Clean offline writing, summaries & general knowledge',
    maxNewTokens: 512,
    supportsThinking: false,
    preferredWebGpuDtype: 'q4',
    preferredWasmDtype: 'q4',
  },
];

export const SAFE_COMPACT_OFFLINE_CHOICE: OfflineModelChoice = 'offline-qwen-0.5b';
export const DEFAULT_OFFLINE_CHOICE: OfflineModelChoice = 'offline-qwen3-1.7b';
export const BROWSER_LLM_MODEL_ID = getOfflineModelInfo(DEFAULT_OFFLINE_CHOICE).hfModelId;

export function getOfflineModelInfo(choiceOrHfId: string): OfflineModelInfo {
  const safeFallback =
    OFFLINE_MODEL_CATALOG.find((m) => m.choiceId === SAFE_COMPACT_OFFLINE_CHOICE) ??
    OFFLINE_MODEL_CATALOG[0];
  return (
    OFFLINE_MODEL_CATALOG.find(
      (m) => m.choiceId === choiceOrHfId || m.hfModelId === choiceOrHfId
    ) ?? safeFallback
  );
}

export interface LocalLlmMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

interface PendingGeneration {
  requestId: string;
  onDelta: (chunk: string) => void;
  resolve: (result: { text: string; backend: 'webgpu' | 'wasm'; durationMs: number }) => void;
  reject: (error: Error) => void;
}

type StateListener = (state: LocalLlmState) => void;
type CachedModelsListener = (choices: OfflineModelChoice[]) => void;

const FALLBACK_DEVICE_PROFILE: DeviceCapabilityProfile = {
  deviceMemoryGb: null,
  hardwareConcurrency: 4,
  isMobile: false,
  hasWebGpu: false,
  isSoftwareWebGpu: false,
  webGpuMaxBufferMb: null,
  crossOriginIsolated: false,
  storageQuotaMb: null,
  storageUsageMb: null,
  recommendedBackend: 'wasm',
  safeRamBudgetMb: 2048,
};

class BrowserLlmClient {
  private worker: Worker | null = null;
  private state: LocalLlmState = {
    status: 'idle',
    backend: null,
    progress: 0,
    statusText: 'Not loaded (one-time browser cache)',
    modelId: BROWSER_LLM_MODEL_ID,
  };
  private listeners = new Set<StateListener>();
  private cachedChoices: OfflineModelChoice[] = [];
  private cachedListeners = new Set<CachedModelsListener>();
  private pending: PendingGeneration | null = null;
  private deviceProfile: DeviceCapabilityProfile = FALLBACK_DEVICE_PROFILE;
  private profileProbed = false;
  private profilePromise: Promise<DeviceCapabilityProfile> | null = null;
  private stabilizeTimer: number | null = null;
  private unloadTimer: number | null = null;
  private crashRecoveryNotice: string | null = null;

  constructor() {
    if (typeof window !== 'undefined' && typeof sessionStorage !== 'undefined') {
      const interrupted = consumeInterruptedLoadRecord();
      if (interrupted) {
        const crashedInfo = getOfflineModelInfo(interrupted.choiceId);
        this.crashRecoveryNotice = `${crashedInfo.shortLabel} closed the previous tab due to device memory limits. Switched to Safe Compact mode (Qwen 2.5 0.5B).`;
      }
      // Best-effort clear on clean tab close/reload only after model load & stabilization finish
      window.addEventListener('pagehide', () => {
        if (this.state.status !== 'downloading' && this.stabilizeTimer === null) {
          clearLoadInFlight();
        }
      });
    }
    if (typeof caches !== 'undefined') {
      void this.scanCachedModels();
    }
  }

  getState(): LocalLlmState {
    return this.state;
  }

  getCrashRecoveryNotice(): string | null {
    return this.crashRecoveryNotice;
  }

  dismissCrashRecoveryNotice(): void {
    this.crashRecoveryNotice = null;
  }

  getDeviceProfileSnapshot(): DeviceCapabilityProfile {
    return this.deviceProfile;
  }

  async ensureDeviceProfile(forceRefresh = false): Promise<DeviceCapabilityProfile> {
    if (this.profileProbed && !forceRefresh) {
      return this.deviceProfile;
    }
    if (!this.profilePromise || forceRefresh) {
      this.profilePromise = probeDeviceCapabilityProfile()
        .then((prof) => {
          this.deviceProfile = prof;
          this.profileProbed = true;
          return prof;
        })
        .catch(() => this.deviceProfile);
    }
    return this.profilePromise;
  }

  getSafeDefaultChoice(): OfflineModelChoice {
    return getSafeDefaultOfflineChoice(this.deviceProfile);
  }

  getModelCompatibility(choiceOrHfId: string): ModelCompatibilityVerdict {
    const info = getOfflineModelInfo(choiceOrHfId);
    return evaluateOfflineModelCompatibility(info.choiceId, this.deviceProfile);
  }

  getGenerationBudget(choiceOrHfId?: string): SafeGenerationBudget {
    const info = getOfflineModelInfo(choiceOrHfId ?? this.state.modelId);
    const backend = this.state.backend ?? this.deviceProfile.recommendedBackend;
    return getSafeGenerationBudget(this.deviceProfile, backend, info.maxNewTokens);
  }

  subscribe(listener: StateListener): () => void {
    this.listeners.add(listener);
    listener(this.state);
    return () => {
      this.listeners.delete(listener);
    };
  }

  getCachedModelChoices(): OfflineModelChoice[] {
    return this.cachedChoices;
  }

  subscribeCachedModels(listener: CachedModelsListener): () => void {
    this.cachedListeners.add(listener);
    listener(this.cachedChoices);
    return () => {
      this.cachedListeners.delete(listener);
    };
  }

  private setCachedChoices(next: OfflineModelChoice[]) {
    this.cachedChoices = next;
    for (const listener of this.cachedListeners) {
      listener(this.cachedChoices);
    }
  }

  async scanCachedModels(): Promise<OfflineModelChoice[]> {
    if (typeof caches === 'undefined') {
      this.setCachedChoices([]);
      return [];
    }
    try {
      const keys = await caches.keys();
      const targetKeys = keys.filter(
        (k) =>
          k.includes('transformers') ||
          k.includes('vibex-local-llm') ||
          k.includes('onnx')
      );
      const urls: string[] = [];
      for (const key of targetKeys) {
        try {
          const cache = await caches.open(key);
          const reqs = await cache.keys();
          for (const req of reqs) {
            if (req.url) urls.push(req.url);
          }
        } catch {
          // ignore individual cache read failures
        }
      }
      const detected = inspectCachedModelsFromUrls(urls, OFFLINE_MODEL_CATALOG);
      this.setCachedChoices(detected);
      return detected;
    } catch {
      return this.cachedChoices;
    }
  }

  private setState(patch: Partial<LocalLlmState>) {
    this.state = { ...this.state, ...patch };
    for (const listener of this.listeners) {
      listener(this.state);
    }
  }

  private clearStabilizeTimer() {
    if (this.stabilizeTimer !== null && typeof window !== 'undefined') {
      window.clearTimeout(this.stabilizeTimer);
      this.stabilizeTimer = null;
    }
  }

  private terminateWorkerImmediate() {
    this.clearStabilizeTimer();
    if (this.unloadTimer !== null && typeof window !== 'undefined') {
      window.clearTimeout(this.unloadTimer);
      this.unloadTimer = null;
    }
    if (this.worker) {
      try {
        this.worker.terminate();
      } catch {
        // ignore termination error
      }
      this.worker = null;
    }
    if (this.pending) {
      const p = this.pending;
      this.pending = null;
      p.reject(new Error('Local model worker was stopped to free memory.'));
    }
  }

  private ensureWorker(): Worker {
    if (this.worker) return this.worker;
    if (typeof Worker === 'undefined') {
      throw new Error('Web Workers are unavailable in this environment.');
    }

    const worker = new Worker(new URL('../workers/localLlmWorker.ts', import.meta.url), {
      type: 'module',
    });

    worker.addEventListener('message', (event: MessageEvent<Record<string, unknown>>) => {
      if (this.worker !== worker) return;
      const data = event.data;
      if (!data || typeof data.type !== 'string') return;

      if (data.type === 'progress') {
        const backend = (data.backend as 'webgpu' | 'wasm') ?? this.state.backend;
        this.setState({
          status: 'downloading',
          backend,
          progress: Number(data.progress ?? 0),
          statusText: String(data.statusText || 'Downloading local AI model...'),
          error: undefined,
        });
      } else if (data.type === 'ready') {
        const backend = (data.backend as 'webgpu' | 'wasm') ?? 'wasm';
        const resolvedModelId = String(data.modelId || this.state.modelId);
        const info = getOfflineModelInfo(resolvedModelId);
        this.setState({
          status: 'ready',
          backend,
          modelId: resolvedModelId,
          progress: 100,
          statusText: `${info.shortLabel} Ready (${backend === 'webgpu' ? 'WebGPU' : 'Wasm'})`,
          error: undefined,
        });
        // Keep the in-flight crash sentinel briefly after 'ready' until GPU/WASM session buffers settle
        this.clearStabilizeTimer();
        if (typeof window !== 'undefined') {
          this.stabilizeTimer = window.setTimeout(() => {
            clearLoadInFlight();
            this.stabilizeTimer = null;
          }, 1500);
        } else {
          clearLoadInFlight();
        }
        void this.scanCachedModels();
      } else if (data.type === 'unloaded') {
        clearLoadInFlight();
        this.terminateWorkerImmediate();
        this.setState({
          status: 'idle',
          backend: null,
          progress: 0,
          statusText: 'Memory freed · Model unloaded',
          error: undefined,
        });
      } else if (data.type === 'error') {
        clearLoadInFlight();
        const errMsg = formatLocalModelError(data.error || 'Failed to load local neural model.');
        // Recycle the worker after a load failure so half-allocated heaps are reclaimed immediately
        this.terminateWorkerImmediate();
        this.setState({
          status: 'error',
          backend: null,
          progress: 0,
          statusText: errMsg,
          error: errMsg,
        });
      } else if (data.type === 'delta' && this.pending && data.requestId === this.pending.requestId) {
        if (typeof data.text === 'string') {
          this.pending.onDelta(data.text);
        }
      } else if (data.type === 'done' && this.pending && data.requestId === this.pending.requestId) {
        const p = this.pending;
        this.pending = null;
        const backend = (data.backend as 'webgpu' | 'wasm') ?? this.state.backend ?? 'wasm';
        const info = getOfflineModelInfo(this.state.modelId);
        this.setState({
          status: 'ready',
          backend,
          statusText: `${info.shortLabel} Ready (${backend === 'webgpu' ? 'WebGPU' : 'Wasm'})`,
        });
        p.resolve({
          text: String(data.text || ''),
          backend,
          durationMs: Number(data.durationMs ?? 1),
        });
      } else if (data.type === 'gen_error' && this.pending && data.requestId === this.pending.requestId) {
        const p = this.pending;
        this.pending = null;
        const errMsg = formatLocalModelError(data.error || 'Local neural generation failed.');
        this.setState({
          status: 'ready',
          error: errMsg,
        });
        p.reject(new Error(errMsg));
      }
    });

    worker.addEventListener('error', (err) => {
      clearLoadInFlight();
      const errMsg = formatLocalModelError(
        err.message || 'Web Worker stopped while running local neural model.'
      );
      if (this.worker === worker) {
        this.terminateWorkerImmediate();
      }
      this.setState({
        status: 'error',
        backend: null,
        progress: 0,
        statusText: errMsg,
        error: errMsg,
      });
    });

    worker.addEventListener('messageerror', () => {
      clearLoadInFlight();
      const errMsg = 'Local AI worker communication error. Tap Unload / Free RAM and retry.';
      if (this.worker === worker) {
        this.terminateWorkerImmediate();
      }
      this.setState({
        status: 'error',
        backend: null,
        progress: 0,
        statusText: errMsg,
        error: errMsg,
      });
    });

    this.worker = worker;
    return worker;
  }

  loadModel(choiceOrHfId?: string, options?: { forceUnsafe?: boolean }): void {
    void this.loadModelInternal(choiceOrHfId, options);
  }

  private async loadModelInternal(
    choiceOrHfId?: string,
    options?: { forceUnsafe?: boolean }
  ): Promise<void> {
    const info = getOfflineModelInfo(choiceOrHfId ?? this.state.modelId);

    if (
      this.state.status === 'ready' &&
      this.state.modelId === info.hfModelId
    ) {
      return;
    }

    if (
      this.state.status === 'downloading' &&
      this.state.modelId === info.hfModelId
    ) {
      return;
    }

    const profile = await this.ensureDeviceProfile();
    const verdict = evaluateOfflineModelCompatibility(info.choiceId, profile);
    if (verdict.level === 'unsafe' && !options?.forceUnsafe) {
      this.setState({
        status: 'error',
        modelId: info.hfModelId,
        progress: 0,
        statusText: verdict.reason,
        error: verdict.reason,
      });
      return;
    }

    // Switching models or replacing an active/stuck download: terminate old worker first so RAM is reclaimed cleanly
    if (this.worker) {
      this.terminateWorkerImmediate();
    }

    try {
      markLoadInFlight({
        choiceId: info.choiceId,
        modelId: info.hfModelId,
        startedAt: Date.now(),
      });
      const worker = this.ensureWorker();
      const budget = getSafeGenerationBudget(
        profile,
        profile.recommendedBackend,
        info.maxNewTokens
      );
      this.setState({
        status: 'downloading',
        modelId: info.hfModelId,
        progress: 1,
        statusText: `Loading ${info.shortLabel} (${info.sizeLabel})...`,
        error: undefined,
      });
      worker.postMessage({
        type: 'load',
        modelId: info.hfModelId,
        preferredWebGpuDtype: info.preferredWebGpuDtype,
        preferredWasmDtype: info.preferredWasmDtype,
        lowMemorySession: budget.lowMemorySession,
        allowWebGpu: profile.hasWebGpu,
      });
    } catch (err) {
      clearLoadInFlight();
      const errMsg = formatLocalModelError(err);
      this.setState({
        status: 'error',
        statusText: errMsg,
        error: errMsg,
      });
    }
  }

  loadModelAndWait(
    choiceOrHfId?: string,
    options?: { forceUnsafe?: boolean }
  ): Promise<LocalLlmState> {
    const info = getOfflineModelInfo(choiceOrHfId ?? this.state.modelId);
    if (this.state.status === 'ready' && this.state.modelId === info.hfModelId) {
      return Promise.resolve(this.state);
    }
    return new Promise((resolve, reject) => {
      const unsubscribe = this.subscribe((next) => {
        if (next.status === 'ready' && next.modelId === info.hfModelId) {
          unsubscribe();
          resolve(next);
        } else if (next.status === 'error') {
          unsubscribe();
          reject(new Error(next.error || 'Failed to load local neural model.'));
        }
      });
      this.loadModel(info.choiceId, options);
    });
  }

  unloadModel(): void {
    clearLoadInFlight();
    if (!this.worker) {
      this.setState({
        status: 'idle',
        backend: null,
        progress: 0,
        statusText: 'Model unloaded from memory',
        error: undefined,
      });
      return;
    }

    const activeWorker = this.worker;
    try {
      activeWorker.postMessage({ type: 'unload' });
    } catch {
      // ignore postMessage errors during teardown
    }
    // Guarantee full WASM/GPU memory reclamation via worker termination even if ORT hangs on dispose()
    if (typeof window !== 'undefined') {
      this.unloadTimer = window.setTimeout(() => {
        if (this.worker === activeWorker) {
          this.terminateWorkerImmediate();
          this.setState({
            status: 'idle',
            backend: null,
            progress: 0,
            statusText: 'Memory freed · Model unloaded',
            error: undefined,
          });
        }
      }, 180);
    } else {
      this.terminateWorkerImmediate();
    }
  }

  async clearModelCache(): Promise<number> {
    this.unloadModel();
    let clearedCount = 0;
    if (typeof caches !== 'undefined') {
      try {
        const keys = await caches.keys();
        const targets = keys.filter(
          (k) =>
            k.includes('transformers') ||
            k.includes('vibex-local-llm') ||
            k.includes('vibex-wasm')
        );
        await Promise.all(
          targets.map(async (k) => {
            const deleted = await caches.delete(k);
            if (deleted) clearedCount++;
          })
        );
      } catch {
        // ignore cache deletion errors
      }
    }
    await this.ensureDeviceProfile(true);
    await this.scanCachedModels();
    this.setState({
      status: 'idle',
      backend: null,
      progress: 0,
      statusText: 'Offline weight cache cleared',
      error: undefined,
    });
    return clearedCount;
  }

  stopGeneration(): void {
    if (!this.worker) return;
    try {
      this.worker.postMessage({ type: 'interrupt' });
    } catch {
      // ignore
    }
  }

  generateStream(
    messages: LocalLlmMessage[],
    onDelta: (chunk: string) => void,
    maxNewTokens?: number
  ): Promise<{ text: string; backend: 'webgpu' | 'wasm'; durationMs: number }> {
    const worker = this.ensureWorker();
    const requestId = `local-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const budget = this.getGenerationBudget(this.state.modelId);
    const resolvedMaxTokens = Math.min(
      maxNewTokens ?? budget.maxNewTokens,
      budget.maxNewTokens
    );

    if (this.pending) {
      this.stopGeneration();
    }

    this.setState({
      status: 'generating',
      error: undefined,
    });

    return new Promise((resolve, reject) => {
      this.pending = {
        requestId,
        onDelta,
        resolve,
        reject,
      };
      worker.postMessage({
        type: 'generate',
        requestId,
        messages,
        maxNewTokens: resolvedMaxTokens,
      });
    });
  }
}

export const browserLlmClient = new BrowserLlmClient();
