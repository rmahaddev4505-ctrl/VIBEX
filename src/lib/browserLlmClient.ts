import type { LocalLlmState, OfflineModelChoice } from '../types';
import type { QuantizationDtype } from './offlineReasoning';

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
    description: 'Strongest 100% free local deep thinking, math, coding & everyday AI (WebGPU)',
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
    description: 'Fast step-by-step chain-of-thought reasoning for phones & laptops',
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
    description: 'Microsoft 3.8B local model for complex logic, STEM & coding (WebGPU)',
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
    description: 'Ultra-lightweight on-device chat for low-RAM phones & instant cache',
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

export const DEFAULT_OFFLINE_CHOICE: OfflineModelChoice = 'offline-qwen3-1.7b';
export const BROWSER_LLM_MODEL_ID = getOfflineModelInfo(DEFAULT_OFFLINE_CHOICE).hfModelId;

export function getOfflineModelInfo(choiceOrHfId: string): OfflineModelInfo {
  return (
    OFFLINE_MODEL_CATALOG.find(
      (m) => m.choiceId === choiceOrHfId || m.hfModelId === choiceOrHfId
    ) ?? OFFLINE_MODEL_CATALOG[0]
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
  private pending: PendingGeneration | null = null;

  getState(): LocalLlmState {
    return this.state;
  }

  subscribe(listener: StateListener): () => void {
    this.listeners.add(listener);
    listener(this.state);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private setState(patch: Partial<LocalLlmState>) {
    this.state = { ...this.state, ...patch };
    for (const listener of this.listeners) {
      listener(this.state);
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
      } else if (data.type === 'unloaded') {
        this.setState({
          status: 'idle',
          backend: null,
          progress: 0,
          statusText: 'Model unloaded from memory',
          error: undefined,
        });
      } else if (data.type === 'error') {
        const errMsg = String(data.error || 'Failed to load local neural model.');
        this.setState({
          status: 'error',
          statusText: errMsg,
          error: errMsg,
        });
        if (this.pending) {
          const p = this.pending;
          this.pending = null;
          p.reject(new Error(errMsg));
        }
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
        const errMsg = String(data.error || 'Local neural generation failed.');
        this.setState({
          status: 'ready',
          error: errMsg,
        });
        p.reject(new Error(errMsg));
      }
    });

    worker.addEventListener('error', (err) => {
      const errMsg = err.message || 'Web Worker error while running local neural model.';
      if (this.worker === worker) {
        try {
          worker.terminate();
        } catch {
          // ignore termination error
        }
        this.worker = null;
      }
      this.setState({
        status: 'error',
        statusText: errMsg,
        error: errMsg,
      });
      if (this.pending) {
        const p = this.pending;
        this.pending = null;
        p.reject(new Error(errMsg));
      }
    });

    this.worker = worker;
    return worker;
  }

  loadModel(choiceOrHfId?: string): void {
    const info = getOfflineModelInfo(choiceOrHfId ?? this.state.modelId);
    if (
      this.state.status === 'downloading' ||
      (this.state.status === 'ready' && this.state.modelId === info.hfModelId)
    ) {
      return;
    }
    try {
      const worker = this.ensureWorker();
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
      });
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : 'Unable to start local model worker.';
      this.setState({
        status: 'error',
        statusText: errMsg,
        error: errMsg,
      });
    }
  }

  loadModelAndWait(choiceOrHfId?: string): Promise<LocalLlmState> {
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
      this.loadModel(info.choiceId);
    });
  }

  unloadModel(): void {
    if (!this.worker) return;
    this.worker.postMessage({ type: 'unload' });
  }

  stopGeneration(): void {
    if (!this.worker) return;
    this.worker.postMessage({ type: 'interrupt' });
  }

  generateStream(
    messages: LocalLlmMessage[],
    onDelta: (chunk: string) => void,
    maxNewTokens?: number
  ): Promise<{ text: string; backend: 'webgpu' | 'wasm'; durationMs: number }> {
    const worker = this.ensureWorker();
    const requestId = `local-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const info = getOfflineModelInfo(this.state.modelId);
    const resolvedMaxTokens = maxNewTokens ?? info.maxNewTokens;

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
