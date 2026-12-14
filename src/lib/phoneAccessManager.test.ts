import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildAccessiblePhoneUrl,
  clampMaxDevices,
  DEFAULT_MAX_DEVICES,
  generatePassCode,
  normalizePublicOrigin,
  PUBLIC_SHARED_APP_URL,
  sanitizePassCode,
  UNLIMITED_PASS_CODE,
} from './phoneAccessManager';

test('generatePassCode creates valid blueprint-compliant pass codes', () => {
  const code = generatePassCode('VIBEX');
  assert.match(code, /^[a-zA-Z0-9_-]{6,32}$/);
  assert.ok(code.startsWith('VIBEX-'));
});

test('clampMaxDevices supports open public access up to 1,000,000 devices', () => {
  assert.equal(clampMaxDevices(100), 100);
  assert.equal(clampMaxDevices(5000), 5000);
  assert.equal(clampMaxDevices(2_000_000), DEFAULT_MAX_DEVICES);
  assert.equal(clampMaxDevices(0), 1);
  assert.equal(clampMaxDevices(-5), 1);
  assert.equal(clampMaxDevices(42.9), 42);
});

test('sanitizePassCode strips invalid characters and falls back to open public code', () => {
  assert.equal(sanitizePassCode('VIBEX-TEAM99'), 'VIBEX-TEAM99');
  assert.equal(sanitizePassCode('ab'), UNLIMITED_PASS_CODE);
  assert.equal(sanitizePassCode('VIBEX$100/..'), 'VIBEX100');
});

test('normalizePublicOrigin normalizes Vercel and custom domains safely', () => {
  assert.equal(normalizePublicOrigin('vibex-ai.vercel.app'), 'https://vibex-ai.vercel.app');
  assert.equal(
    normalizePublicOrigin('https://vibex-ai.vercel.app/chat?foo=1'),
    'https://vibex-ai.vercel.app'
  );
  assert.equal(normalizePublicOrigin('not-a-domain'), null);
  assert.equal(normalizePublicOrigin('javascript:alert(1)'), null);
});

test('buildAccessiblePhoneUrl creates clean shareable mobile install links', () => {
  const url = buildAccessiblePhoneUrl('VIBEX-PUBLIC', {
    installPrompt: true,
    originOverride: PUBLIC_SHARED_APP_URL,
  });
  assert.equal(url, `${PUBLIC_SHARED_APP_URL}/?access=VIBEX-PUBLIC&install=1`);

  const vercelUrl = buildAccessiblePhoneUrl('VIBEX-PUBLIC', {
    installPrompt: true,
    originOverride: 'https://vibex-ai.vercel.app',
  });
  assert.equal(vercelUrl, 'https://vibex-ai.vercel.app/?access=VIBEX-PUBLIC&install=1');

  const offlineUrl = buildAccessiblePhoneUrl('VIBEX-PUBLIC', {
    installPrompt: true,
    offlineMode: true,
    originOverride: PUBLIC_SHARED_APP_URL,
  });
  assert.equal(offlineUrl, `${PUBLIC_SHARED_APP_URL}/?access=VIBEX-PUBLIC&install=1&mode=offline`);
});
