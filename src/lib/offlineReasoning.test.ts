import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canAutoFallbackToLocal,
  detectInstallPlatform,
  getRecommendedDtypes,
  resolveAutoFallbackOfflineModel,
  shouldAutoFallbackToOffline,
  splitThinkingStream,
} from './offlineReasoning';

test('splitThinkingStream handles plain text without reasoning tags', () => {
  const res = splitThinkingStream('The answer is 42.');
  assert.equal(res.thinkingTrace, '');
  assert.equal(res.answerText, 'The answer is 42.');
  assert.equal(res.isThinking, false);
});

test('splitThinkingStream parses in-progress <think> streaming block', () => {
  const res = splitThinkingStream('<think>Step 1: factor x^2 - 4 = (x-2)(x+2)');
  assert.equal(res.isThinking, true);
  assert.equal(res.thinkingTrace, 'Step 1: factor x^2 - 4 = (x-2)(x+2)');
  assert.equal(res.answerText, '');
});

test('splitThinkingStream splits completed <think>...</think> and final answer', () => {
  const res = splitThinkingStream(
    '<think>\nCheck 17 * 13 = 221.\n</think>\n\nThe product is **221**.'
  );
  assert.equal(res.isThinking, false);
  assert.equal(res.thinkingTrace, 'Check 17 * 13 = 221.');
  assert.equal(res.answerText, 'The product is **221**.');
});

test('splitThinkingStream handles template-injected <think> with only closing </think>', () => {
  const res = splitThinkingStream('First compute the derivative of x^3.\n</think>\nThe derivative is 3x^2.');
  assert.equal(res.isThinking, false);
  assert.equal(res.thinkingTrace, 'First compute the derivative of x^3.');
  assert.equal(res.answerText, 'The derivative is 3x^2.');
});

test('getRecommendedDtypes prioritizes preferred dtype and deduplicates fallbacks', () => {
  assert.deepEqual(getRecommendedDtypes('webgpu', 'q4f16', 'q4'), ['q4f16', 'q4']);
  assert.deepEqual(getRecommendedDtypes('webgpu', 'q4', 'q4'), ['q4', 'q4f16']);
  assert.deepEqual(getRecommendedDtypes('wasm', 'q4f16', 'q4'), ['q4', 'q4f16']);
});

test('detectInstallPlatform identifies iOS, Android, and Desktop agents', () => {
  assert.equal(
    detectInstallPlatform('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15'),
    'ios'
  );
  assert.equal(
    detectInstallPlatform('Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 Chrome/130.0.0.0 Mobile'),
    'android'
  );
  assert.equal(
    detectInstallPlatform('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0'),
    'desktop'
  );
});

test('shouldAutoFallbackToOffline detects connectivity/gateway errors and ignores user AbortError', () => {
  const abortErr = Object.assign(new Error('Aborted'), { name: 'AbortError' });
  assert.equal(shouldAutoFallbackToOffline(abortErr, true), false);
  assert.equal(shouldAutoFallbackToOffline(abortErr, false), false);
  assert.equal(shouldAutoFallbackToOffline(new Error('Failed to fetch'), true), true);
  assert.equal(shouldAutoFallbackToOffline(new Error('503 Service Unavailable'), true), true);
  assert.equal(
    shouldAutoFallbackToOffline(
      new Error('This model is currently experiencing high demand. Spikes in demand are usually temporary.'),
      true
    ),
    true
  );
  assert.equal(
    shouldAutoFallbackToOffline(new Error('The server returned a web page instead of a JSON response.'), true),
    true
  );
  assert.equal(shouldAutoFallbackToOffline(new Error('Some error'), false), true);
  assert.equal(shouldAutoFallbackToOffline(new Error('Invalid prompt parameter'), true), false);
});

test('resolveAutoFallbackOfflineModel prefers already-loaded model over default preference', () => {
  assert.equal(resolveAutoFallbackOfflineModel('offline-qwen3-4b', 'offline-qwen3-1.7b'), 'offline-qwen3-4b');
  assert.equal(resolveAutoFallbackOfflineModel(null, 'offline-qwen3-1.7b'), 'offline-qwen3-1.7b');
});

test('canAutoFallbackToLocal surfaces real online errors when no local model or exact solver is ready', () => {
  const err503 = new Error('503 Service Unavailable');
  assert.equal(canAutoFallbackToLocal(err503, true, false, false), false);
  assert.equal(canAutoFallbackToLocal(err503, true, true, false), true);
  assert.equal(canAutoFallbackToLocal(err503, true, false, true), true);
  assert.equal(canAutoFallbackToLocal(err503, false, false, false), true);
});

