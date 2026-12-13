import type { LocalLlmState } from '../types';

export const BROWSER_LLM_MODEL_ID = 'onnx-community/Qwen2.5-0.5B-Instruct';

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
    statusText: 'Not loaded (~350 MB one-time browser cache)',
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
        this.setState({
          status: 'ready',
          backend,
          progress: 100,
          statusText:
            backend === 'webgpu'
              ? 'Qwen2.5-0.5B Neural Ready (WebGPU)'
              : 'Qwen2.5-0.5B Neural Ready (Wasm CPU)',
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
        this.setState({
          status: 'ready',
          backend,
          statusText:
            backend === 'webgpu'
              ? 'Qwen2.5-0.5B Neural Ready (WebGPU)'
              : 'Qwen2.5-0.5B Neural Ready (Wasm CPU)',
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

  loadModel(): void {
    if (this.state.status === 'downloading' || this.state.status === 'ready') return;
    try {
      const worker = this.ensureWorker();
      this.setState({
        status: 'downloading',
        progress: 1,
        statusText: 'Starting 100% free Qwen2.5-0.5B download...',
        error: undefined,
      });
      worker.postMessage({ type: 'load', modelId: BROWSER_LLM_MODEL_ID });
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : 'Unable to start local model worker.';
      this.setState({
        status: 'error',
        statusText: errMsg,
        error: errMsg,
      });
    }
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
    maxNewTokens = 384
  ): Promise<{ text: string; backend: 'webgpu' | 'wasm'; durationMs: number }> {
    const worker = this.ensureWorker();
    const requestId = `local-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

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
        maxNewTokens,
      });
    });
  }
}

export const browserLlmClient = new BrowserLlmClient();
