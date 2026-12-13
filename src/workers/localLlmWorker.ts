import {
  env,
  pipeline,
  TextStreamer,
  InterruptableStoppingCriteria,
  type TextGenerationPipeline,
} from '@huggingface/transformers';

// Always fetch quantized ONNX weights from Hugging Face CDN and cache them in browser storage
env.allowLocalModels = false;
env.useBrowserCache = true;

const DEFAULT_MODEL_ID = 'onnx-community/Qwen2.5-0.5B-Instruct';

type WorkerRequest =
  | { type: 'load'; modelId?: string }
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

async function detectBestBackend(): Promise<'webgpu' | 'wasm'> {
  try {
    const nav = self.navigator as Navigator & {
      gpu?: { requestAdapter: () => Promise<unknown | null> };
    };
    if (nav?.gpu) {
      const adapter = await nav.gpu.requestAdapter();
      if (adapter) return 'webgpu';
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

async function ensureLoaded(modelId: string): Promise<void> {
  if (generator && loadedModelId === modelId) {
    self.postMessage({
      type: 'ready',
      backend: activeBackend,
      modelId,
    });
    return;
  }

  fileProgressMap.clear();
  activeBackend = await detectBestBackend();

  self.postMessage({
    type: 'progress',
    backend: activeBackend,
    progress: 1,
    statusText:
      activeBackend === 'webgpu'
        ? 'Initializing WebGPU neural engine...'
        : 'Initializing WebAssembly neural engine...',
  });

  const loadWithDevice = async (device: 'webgpu' | 'wasm') => {
    activeBackend = device;
    const created = await pipeline('text-generation', modelId, {
      device,
      dtype: 'q4',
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
          self.postMessage({
            type: 'progress',
            backend: activeBackend,
            progress: pct,
            statusText: `Downloading & caching ${info.file.split('/').pop()} (${pct}%)`,
          });
        } else if (info.status === 'initiate' && info.file) {
          self.postMessage({
            type: 'progress',
            backend: activeBackend,
            progress: Math.max(2, computeAggregateProgress()),
            statusText: `Fetching ${info.file.split('/').pop()}...`,
          });
        }
      },
    });
    return created as unknown as TextGenerationPipeline;
  };

  try {
    generator = await loadWithDevice(activeBackend);
  } catch (webgpuErr) {
    if (activeBackend === 'webgpu') {
      fileProgressMap.clear();
      self.postMessage({
        type: 'progress',
        backend: 'wasm',
        progress: 2,
        statusText: 'WebGPU unavailable on this device — switching to WebAssembly CPU...',
      });
      generator = await loadWithDevice('wasm');
    } else {
      throw webgpuErr;
    }
  }

  loadedModelId = modelId;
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
    try {
      await generator?.dispose?.();
    } catch {
      // ignore dispose errors
    }
    generator = null;
    loadedModelId = null;
    self.postMessage({ type: 'unloaded' });
    return;
  }

  if (msg.type === 'load') {
    const modelId = msg.modelId || DEFAULT_MODEL_ID;
    try {
      await ensureLoaded(modelId);
    } catch (err) {
      self.postMessage({
        type: 'error',
        error:
          err instanceof Error
            ? err.message
            : 'Failed to load local WebGPU/Wasm model weights.',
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
        },
      });

      await generator(msg.messages, {
        max_new_tokens: msg.maxNewTokens ?? 384,
        do_sample: true,
        temperature: 0.65,
        top_p: 0.9,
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
        error:
          err instanceof Error ? err.message : 'Local neural inference failed.',
      });
    }
  }
});
