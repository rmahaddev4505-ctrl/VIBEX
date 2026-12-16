import {
  env,
  pipeline,
  TextStreamer,
  InterruptableStoppingCriteria,
  type TextGenerationPipeline,
} from '@huggingface/transformers';
import { getRecommendedDtypes, type QuantizationDtype } from '../lib/offlineReasoning';
import {
  detectRepetitiveLoop,
  formatLocalModelError,
  isOutOfMemoryError,
  isSoftwareWebGpuInfo,
} from '../lib/localDeviceProfile';

// Fetch quantized ONNX weights from Hugging Face CDN once and cache in browser storage
env.allowLocalModels = false;
env.useBrowserCache = true;
env.useWasmCache = true;

// Prevent onnxruntime-web from spawning nested proxy workers or unguarded multi-thread heaps inside this Worker
const wasmEnv = env.backends?.onnx?.wasm as
  | { numThreads?: number; proxy?: boolean; simd?: boolean }
  | undefined;
if (wasmEnv) {
  wasmEnv.proxy = false;
  wasmEnv.simd = true;
  const isolated = Boolean((self as unknown as { crossOriginIsolated?: boolean }).crossOriginIsolated);
  const cores = typeof self.navigator?.hardwareConcurrency === 'number'
    ? self.navigator.hardwareConcurrency
    : 2;
  wasmEnv.numThreads = isolated ? Math.min(4, Math.max(1, cores)) : 1;
}

const DEFAULT_MODEL_ID = 'onnx-community/Qwen2.5-0.5B-Instruct';

type WorkerRequest =
  | {
      type: 'load';
      modelId?: string;
      preferredWebGpuDtype?: QuantizationDtype;
      preferredWasmDtype?: QuantizationDtype;
      lowMemorySession?: boolean;
      allowWebGpu?: boolean;
    }
  | {
      type: 'generate';
      requestId: string;
      messages: { role: 'system' | 'user' | 'assistant'; content: string }[];
      maxNewTokens?: number;
    }
  | { type: 'interrupt' }
  | { type: 'unload' };

let generator: TextGenerationPipeline | null = null;
let loadedModelId: string | null = null;
let activeBackend: 'webgpu' | 'wasm' = 'wasm';
let stoppingCriteria = new InterruptableStoppingCriteria();
const fileProgressMap = new Map<string, { loaded: number; total: number }>();
let lastProgressEmitAt = 0;
let lastProgressPct = -1;

self.addEventListener('error', (ev) => {
  const errObj = ev.error ?? ev.message ?? 'Unexpected local AI worker error.';
  self.postMessage({
    type: 'error',
    error: formatLocalModelError(errObj),
  });
});

self.addEventListener('unhandledrejection', (ev) => {
  const reason = ev.reason ?? 'Unhandled memory or GPU error in local AI worker.';
  self.postMessage({
    type: 'error',
    error: formatLocalModelError(reason),
  });
});

async function detectBestBackend(allowWebGpu: boolean): Promise<'webgpu' | 'wasm'> {
  if (!allowWebGpu) return 'wasm';
  try {
    const nav = self.navigator as Navigator & {
      gpu?: {
        requestAdapter: (opts?: { powerPreference?: string }) => Promise<{
          limits?: { maxBufferSize?: number; maxStorageBufferBindingSize?: number };
          info?: { vendor?: string; architecture?: string; description?: string; device?: string };
        } | null>;
      };
    };
    if (nav?.gpu) {
      const adapter = await nav.gpu.requestAdapter({ powerPreference: 'high-performance' });
      if (adapter) {
        const info = adapter.info ?? {};
        const infoText = `${info.vendor ?? ''} ${info.architecture ?? ''} ${info.description ?? ''} ${info.device ?? ''}`.trim();
        const maxBuf = Number(
          adapter.limits?.maxBufferSize ?? adapter.limits?.maxStorageBufferBindingSize ?? 0
        );
        const maxBufMb = maxBuf > 0 ? maxBuf / (1024 * 1024) : null;
        if (!isSoftwareWebGpuInfo(infoText) && (maxBufMb === null || maxBufMb >= 256)) {
          return 'webgpu';
        }
      }
    }
  } catch {
    // WebGPU unavailable or blocked; fall back to Wasm CPU
  }
  return 'wasm';
}

function computeAggregateProgress(): number {
  let loaded = 0;
  let total = 0;
  for (const entry of fileProgressMap.values()) {
    if (entry.total > 0) {
      loaded += Math.min(entry.loaded, entry.total);
      total += entry.total;
    }
  }
  if (total <= 0) return 0;
  return Math.min(99, Math.round((loaded / total) * 100));
}

function emitProgressThrottled(pct: number, statusText: string, force = false): void {
  const now = Date.now();
  if (!force && Math.abs(pct - lastProgressPct) < 2 && now - lastProgressEmitAt < 120) {
    return;
  }
  lastProgressEmitAt = now;
  lastProgressPct = pct;
  self.postMessage({
    type: 'progress',
    backend: activeBackend,
    progress: pct,
    statusText,
  });
}

async function disposeActiveGenerator(): Promise<void> {
  if (!generator) return;
  try {
    await generator.dispose?.();
  } catch {
    // ignore cleanup errors
  }
  generator = null;
  loadedModelId = null;
}

async function ensureLoaded(
  modelId: string,
  preferredWebGpuDtype: QuantizationDtype = 'q4f16',
  preferredWasmDtype: QuantizationDtype = 'q4',
  lowMemorySession = false,
  allowWebGpu = true
): Promise<void> {
  if (generator && loadedModelId === modelId) {
    self.postMessage({
      type: 'ready',
      backend: activeBackend,
      modelId,
    });
    return;
  }

  // Free memory from any previously loaded model before loading a new one
  await disposeActiveGenerator();

  fileProgressMap.clear();
  lastProgressEmitAt = 0;
  lastProgressPct = -1;
  activeBackend = await detectBestBackend(allowWebGpu);

  emitProgressThrottled(
    1,
    activeBackend === 'webgpu'
      ? 'Initializing WebGPU neural engine...'
      : 'Initializing WebAssembly neural engine...',
    true
  );

  const loadWithDeviceAndDtype = async (device: 'webgpu' | 'wasm', dtype: QuantizationDtype) => {
    activeBackend = device;
    const useConstrainedSession = lowMemorySession || device === 'wasm';
    const created = await pipeline('text-generation', modelId, {
      device,
      dtype,
      session_options: useConstrainedSession
        ? {
            enableCpuMemArena: false,
            enableMemPattern: false,
          }
        : undefined,
      progress_callback: (info: {
        status?: string;
        file?: string;
        loaded?: number;
        total?: number;
        progress?: number;
      }) => {
        if (info.status === 'progress' && info.file) {
          fileProgressMap.set(info.file, {
            loaded: info.loaded ?? 0,
            total: info.total ?? 0,
          });
          const pct = computeAggregateProgress() || Math.round(info.progress ?? 0);
          emitProgressThrottled(
            pct,
            pct >= 98
              ? `Compiling ${device === 'webgpu' ? 'WebGPU' : 'Wasm'} session (please wait)...`
              : `Caching ${info.file.split('/').pop()} (${pct}%)`
          );
        } else if (info.status === 'initiate' && info.file) {
          emitProgressThrottled(
            Math.max(2, computeAggregateProgress()),
            `Fetching ${info.file.split('/').pop()}...`
          );
        } else if (info.status === 'done' && info.file) {
          const pct = Math.max(computeAggregateProgress(), 5);
          emitProgressThrottled(pct, `Cached ${info.file.split('/').pop()}`, true);
        }
      },
    });
    return created as unknown as TextGenerationPipeline;
  };

  const tryDevice = async (device: 'webgpu' | 'wasm'): Promise<TextGenerationPipeline> => {
    const dtypes = getRecommendedDtypes(device, preferredWebGpuDtype, preferredWasmDtype);
    let lastError: unknown;
    for (const dtype of dtypes) {
      try {
        fileProgressMap.clear();
        return await loadWithDeviceAndDtype(device, dtype);
      } catch (err) {
        lastError = err;
        // Stop retrying alternative dtypes immediately on OOM / allocation failure to prevent double-allocating and crashing the tab
        if (isOutOfMemoryError(err)) {
          throw err;
        }
      }
    }
    throw lastError instanceof Error ? lastError : new Error('Failed to load model weights.');
  };

  try {
    generator = await tryDevice(activeBackend);
  } catch (webgpuErr) {
    if (isOutOfMemoryError(webgpuErr)) {
      await disposeActiveGenerator();
      throw webgpuErr;
    }
    if (activeBackend === 'webgpu') {
      fileProgressMap.clear();
      emitProgressThrottled(2, 'Switching to WebAssembly CPU for maximum compatibility...', true);
      generator = await tryDevice('wasm');
    } else {
      throw webgpuErr;
    }
  }

  loadedModelId = modelId;
  // Brief yield so ORT session allocation settles cleanly before signaling ready
  await new Promise((resolve) => setTimeout(resolve, 60));

  self.postMessage({
    type: 'ready',
    backend: activeBackend,
    modelId,
  });
}

self.addEventListener('message', async (event: MessageEvent<WorkerRequest>) => {
  const msg = event.data;

  if (msg.type === 'interrupt') {
    stoppingCriteria.interrupt();
    return;
  }

  if (msg.type === 'unload') {
    stoppingCriteria.interrupt();
    await disposeActiveGenerator();
    self.postMessage({ type: 'unloaded' });
    return;
  }

  if (msg.type === 'load') {
    const modelId = msg.modelId || DEFAULT_MODEL_ID;
    try {
      await ensureLoaded(
        modelId,
        msg.preferredWebGpuDtype ?? 'q4f16',
        msg.preferredWasmDtype ?? 'q4',
        Boolean(msg.lowMemorySession),
        msg.allowWebGpu ?? true
      );
    } catch (err) {
      await disposeActiveGenerator();
      self.postMessage({
        type: 'error',
        error: formatLocalModelError(err),
      });
    }
    return;
  }

  if (msg.type === 'generate') {
    const startTime = performance.now();
    try {
      if (!generator) {
        await ensureLoaded(DEFAULT_MODEL_ID);
      }
      if (!generator) {
        throw new Error('Local neural model failed to initialize.');
      }

      stoppingCriteria = new InterruptableStoppingCriteria();
      let generatedText = '';

      const streamer = new TextStreamer(generator.tokenizer, {
        skip_prompt: true,
        skip_special_tokens: true,
        callback_function: (chunk: string) => {
          if (!chunk) return;
          generatedText += chunk;
          self.postMessage({
            type: 'delta',
            requestId: msg.requestId,
            text: chunk,
          });
          if (detectRepetitiveLoop(generatedText)) {
            stoppingCriteria.interrupt();
          }
        },
      });

      await generator(msg.messages, {
        max_new_tokens: msg.maxNewTokens ?? 512,
        do_sample: true,
        temperature: 0.35,
        top_p: 0.85,
        repetition_penalty: 1.08,
        streamer,
        stopping_criteria: [stoppingCriteria],
      } as Record<string, unknown>);

      self.postMessage({
        type: 'done',
        requestId: msg.requestId,
        text: generatedText.trim(),
        backend: activeBackend,
        durationMs: Math.max(1, Math.round(performance.now() - startTime)),
      });
    } catch (err) {
      self.postMessage({
        type: 'gen_error',
        requestId: msg.requestId,
        error: formatLocalModelError(err),
      });
    }
  }
});
