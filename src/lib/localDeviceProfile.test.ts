import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clearLoadInFlight,
  computeSafeRamBudgetMb,
  consumeInterruptedLoadRecord,
  detectRepetitiveLoop,
  evaluateOfflineModelCompatibility,
  formatLocalModelError,
  getLocalModelRuntimeStatus,
  getSafeDefaultOfflineChoice,
  getSafeGenerationBudget,
  inspectCachedModelsFromUrls,
  isOutOfMemoryError,
  isSoftwareWebGpuInfo,
  markLoadInFlight,
  type DeviceCapabilityProfile,
} from './localDeviceProfile';

function makeProfile(overrides: Partial<DeviceCapabilityProfile> = {}): DeviceCapabilityProfile {
  return {
    deviceMemoryGb: 8,
    hardwareConcurrency: 8,
    isMobile: false,
    hasWebGpu: true,
    isSoftwareWebGpu: false,
    webGpuMaxBufferMb: 2048,
    crossOriginIsolated: false,
    storageQuotaMb: 20000,
    storageUsageMb: 500,
    recommendedBackend: 'webgpu',
    safeRamBudgetMb: 4096,
    ...overrides,
  };
}

test('computeSafeRamBudgetMb protects low-RAM mobile and Wasm-only tabs', () => {
  const mobileWasm = computeSafeRamBudgetMb({
    deviceMemoryGb: 4,
    isMobile: true,
    recommendedBackend: 'wasm',
  });
  assert.ok(mobileWasm <= 1100, `Expected <= 1100 MB for mobile wasm, got ${mobileWasm}`);

  const desktopWebGpu = computeSafeRamBudgetMb({
    deviceMemoryGb: 16,
    isMobile: false,
    recommendedBackend: 'webgpu',
  });
  assert.equal(desktopWebGpu, 4800);
});

test('evaluateOfflineModelCompatibility blocks oversized models on Wasm/mobile and passes compact model', () => {
  const mobileWasmProfile = makeProfile({
    deviceMemoryGb: 4,
    isMobile: true,
    hasWebGpu: false,
    webGpuMaxBufferMb: null,
    recommendedBackend: 'wasm',
    safeRamBudgetMb: 1100,
  });

  const qwen4b = evaluateOfflineModelCompatibility('offline-qwen3-4b', mobileWasmProfile);
  assert.equal(qwen4b.level, 'unsafe');
  assert.equal(qwen4b.recommendedFallbackChoice, 'offline-qwen-0.5b');

  const qwen05b = evaluateOfflineModelCompatibility('offline-qwen-0.5b', mobileWasmProfile);
  assert.equal(qwen05b.level, 'safe');

  const lowStorageProfile = makeProfile({
    storageQuotaMb: 2000,
    storageUsageMb: 1500,
  });
  const gemmaLowStorage = evaluateOfflineModelCompatibility('offline-gemma3-1b', lowStorageProfile);
  assert.equal(gemmaLowStorage.level, 'unsafe');
  assert.match(gemmaLowStorage.badgeText, /Low storage/i);
});

test('getSafeDefaultOfflineChoice adapts cleanly to device capability tier', () => {
  assert.equal(
    getSafeDefaultOfflineChoice(
      makeProfile({ isMobile: true, hasWebGpu: false, recommendedBackend: 'wasm', safeRamBudgetMb: 1100 })
    ),
    'offline-qwen-0.5b'
  );
  assert.equal(
    getSafeDefaultOfflineChoice(
      makeProfile({ isMobile: true, hasWebGpu: true, recommendedBackend: 'webgpu', safeRamBudgetMb: 1800 })
    ),
    'offline-gemma3-1b'
  );
  assert.equal(
    getSafeDefaultOfflineChoice(
      makeProfile({ isMobile: false, hasWebGpu: true, recommendedBackend: 'webgpu', safeRamBudgetMb: 4096 })
    ),
    'offline-qwen3-1.7b'
  );
});

test('getSafeGenerationBudget bounds KV-cache context length and threads safely', () => {
  const tightBudget = getSafeGenerationBudget(
    makeProfile({ isMobile: true, hasWebGpu: false, recommendedBackend: 'wasm', safeRamBudgetMb: 1000 }),
    'wasm',
    1280
  );
  assert.equal(tightBudget.maxTurns, 4);
  assert.equal(tightBudget.maxNewTokens, 384);
  assert.equal(tightBudget.wasmNumThreads, 1);
  assert.equal(tightBudget.lowMemorySession, true);

  const desktopBudget = getSafeGenerationBudget(
    makeProfile({ crossOriginIsolated: true, hardwareConcurrency: 8, safeRamBudgetMb: 4096 }),
    'webgpu',
    1280
  );
  assert.equal(desktopBudget.maxTurns, 8);
  assert.equal(desktopBudget.maxNewTokens, 1280);
  assert.equal(desktopBudget.wasmNumThreads, 4);
  assert.equal(desktopBudget.lowMemorySession, false);
});

test('isSoftwareWebGpuInfo detects SwiftShader/software adapters and avoids GPU crashes', () => {
  assert.equal(isSoftwareWebGpuInfo('Google SwiftShader Vulkan'), true);
  assert.equal(isSoftwareWebGpuInfo('llvmpipe (LLVM 15.0.6)'), true);
  assert.equal(isSoftwareWebGpuInfo('Apple M3 Pro'), false);
});

test('isOutOfMemoryError and formatLocalModelError classify memory & device-lost crashes', () => {
  assert.equal(isOutOfMemoryError(new Error('RangeError: WebAssembly.Memory(): Out of memory')), true);
  assert.equal(isOutOfMemoryError(new Error('GPUDevice was lost')), true);
  assert.equal(isOutOfMemoryError(new Error('Network timeout')), false);

  assert.match(
    formatLocalModelError(new Error('Array buffer allocation failed')),
    /exceeded available device memory/i
  );
  assert.match(formatLocalModelError(new Error('QuotaExceededError: Storage full')), /storage is full/i);
});

test('detectRepetitiveLoop catches degenerate token loops in small quantized models', () => {
  assert.equal(detectRepetitiveLoop('Normal coherent math answer explaining eigenvalues.'), false);
  const loopText =
    'Intro text here. ' + 'The value converges cleanly to zero. '.repeat(5);
  assert.equal(detectRepetitiveLoop(loopText), true);
});

test('crash-loop sentinel marks, consumes, and clears interrupted model loads cleanly', () => {
  const map = new Map<string, string>();
  const mockStorage = {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => {
      map.set(k, v);
    },
    removeItem: (k: string) => {
      map.delete(k);
    },
  } as unknown as Storage;

  markLoadInFlight(
    { choiceId: 'offline-qwen3-4b', modelId: 'onnx-community/Qwen3-4B-ONNX', startedAt: 1000 },
    mockStorage
  );
  const recovered = consumeInterruptedLoadRecord(mockStorage);
  assert.equal(recovered?.choiceId, 'offline-qwen3-4b');
  // Consumed once, so second call returns null
  assert.equal(consumeInterruptedLoadRecord(mockStorage), null);

  markLoadInFlight(
    { choiceId: 'offline-qwen-0.5b', modelId: 'onnx-community/Qwen2.5-0.5B-Instruct', startedAt: 2000 },
    mockStorage
  );
  clearLoadInFlight(mockStorage);
  assert.equal(consumeInterruptedLoadRecord(mockStorage), null);
});

test('inspectCachedModelsFromUrls detects only models with actual weight files in cache', () => {
  const catalog = [
    { choiceId: 'offline-qwen-0.5b' as const, hfModelId: 'onnx-community/Qwen2.5-0.5B-Instruct' },
    { choiceId: 'offline-gemma3-1b' as const, hfModelId: 'onnx-community/gemma-3-1b-it-ONNX' },
    { choiceId: 'offline-qwen3-1.7b' as const, hfModelId: 'onnx-community/Qwen3-1.7B-ONNX' },
  ];

  const urls = [
    // Tokenizer-only partial fetch should NOT count as cached weights
    'https://huggingface.co/onnx-community/gemma-3-1b-it-ONNX/resolve/main/tokenizer.json',
    'https://huggingface.co/onnx-community/gemma-3-1b-it-ONNX/resolve/main/config.json',
    // Full ONNX weights should count
    'https://huggingface.co/onnx-community/Qwen2.5-0.5B-Instruct/resolve/main/onnx/model_q4.onnx',
    'https://cdn-lfs-us-1.hf.co/repos/onnx-community/Qwen3-1.7B-ONNX/resolve/main/onnx/model_q4f16.onnx_data',
  ];

  const detected = inspectCachedModelsFromUrls(urls, catalog);
  assert.deepEqual(detected, ['offline-qwen-0.5b', 'offline-qwen3-1.7b']);
  assert.deepEqual(inspectCachedModelsFromUrls([], catalog), []);
});

test('getLocalModelRuntimeStatus distinguishes loaded-ram, downloading, downloaded, and not-downloaded', () => {
  assert.equal(
    getLocalModelRuntimeStatus({
      choiceId: 'offline-qwen-0.5b',
      hfModelId: 'onnx-community/Qwen2.5-0.5B-Instruct',
      activeStateStatus: 'ready',
      activeModelId: 'onnx-community/Qwen2.5-0.5B-Instruct',
      cachedChoices: ['offline-qwen-0.5b', 'offline-gemma3-1b'],
    }),
    'loaded-ram'
  );

  assert.equal(
    getLocalModelRuntimeStatus({
      choiceId: 'offline-gemma3-1b',
      hfModelId: 'onnx-community/gemma-3-1b-it-ONNX',
      activeStateStatus: 'downloading',
      activeModelId: 'onnx-community/gemma-3-1b-it-ONNX',
      cachedChoices: ['offline-qwen-0.5b'],
    }),
    'downloading'
  );

  assert.equal(
    getLocalModelRuntimeStatus({
      choiceId: 'offline-gemma3-1b',
      hfModelId: 'onnx-community/gemma-3-1b-it-ONNX',
      activeStateStatus: 'ready',
      activeModelId: 'onnx-community/Qwen2.5-0.5B-Instruct',
      cachedChoices: ['offline-qwen-0.5b', 'offline-gemma3-1b'],
    }),
    'downloaded'
  );

  assert.equal(
    getLocalModelRuntimeStatus({
      choiceId: 'offline-qwen3-4b',
      hfModelId: 'onnx-community/Qwen3-4B-ONNX',
      activeStateStatus: 'idle',
      activeModelId: 'onnx-community/Qwen2.5-0.5B-Instruct',
      cachedChoices: ['offline-qwen-0.5b'],
    }),
    'not-downloaded'
  );
});

