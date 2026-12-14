import assert from 'node:assert/strict';
import test from 'node:test';
import { parseFriendlyApiError, selectOnlineRoute } from './chatRouter';

test('selectOnlineRoute routes simple greetings and everyday chat to gemini-3.5-flash-lite', () => {
  for (const prompt of ['hi', 'Hey there!', 'How are you doing today?', 'Tell me a quick joke']) {
    const decision = selectOnlineRoute({
      latestPrompt: prompt,
      hasImage: false,
      requestedReasoning: 'HIGH',
      enableSearch: false,
      chatStyle: 'casual',
    });

    assert.equal(decision.model, 'gemini-3.5-flash-lite', `Expected fast model for "${prompt}"`);
    assert.equal(decision.thinkingTier, 'MINIMAL');
    assert.equal(decision.useTools, false);
    assert.equal(decision.useSearch, false);
    assert.equal(decision.includeThoughts, false);
  }
});

test('selectOnlineRoute routes nuanced everyday planning, writing, and practical advice to gemini-4-hydrogen without extra options', () => {
  for (const prompt of [
    'Write a polite email to my manager asking for Friday off',
    'Plan a 3-day weekend trip to Kyoto on a budget',
    'Give me a beginner 4-day workout plan at home',
    'Compare iPhone vs Pixel pros and cons for everyday photos',
  ]) {
    const decision = selectOnlineRoute({
      latestPrompt: prompt,
      hasImage: false,
      requestedReasoning: 'HIGH',
      enableSearch: false,
      chatStyle: 'casual',
    });

    assert.equal(decision.model, 'gemini-4-hydrogen', `Expected Gemini 4 Hydrogen for "${prompt}"`);
    assert.equal(decision.thinkingTier, 'MEDIUM');
    assert.equal(decision.useTools, false);
  }
});

test('selectOnlineRoute routes logic, reasoning, STEM, QALR/VCAR, math, and quantum prompts to gemini-4-hydrogen', () => {
  const complexPrompts = [
    'Solve x^2 - 5x + 6 = 0 step by step',
    'Simulate H(q0) -> CNOT(q0, q1) Bell state',
    'Compute eigenvalues of [[4, 1], [2, 3]]',
    'Solve this QALR syllogism: All photons are bosons...',
    'VCAR verbal analogy problem with deductive reasoning',
    'If all A are B, and some C are not B, what must be true about C and A?',
    'Verify whether (P -> Q) <-> (~Q -> ~P) is a tautology',
    'Explain CHSH Bell inequality and Tsirelson bound 2*sqrt(2)',
    'Compute posterior probability using Bayes theorem',
  ];

  for (const prompt of complexPrompts) {
    const decision = selectOnlineRoute({
      latestPrompt: prompt,
      hasImage: false,
      requestedReasoning: 'HIGH',
      enableSearch: false,
      chatStyle: 'hyper-focus',
    });

    assert.equal(decision.model, 'gemini-4-hydrogen', `Expected deep model for "${prompt}"`);
    assert.equal(decision.useTools, true);
    assert.equal(decision.includeThoughts, true);
  }
});

test('selectOnlineRoute respects explicit image, XHIGH tier, and Web Search toggles', () => {
  const imageDecision = selectOnlineRoute({
    latestPrompt: 'What is in this photo?',
    hasImage: true,
    requestedReasoning: 'LOW',
    enableSearch: false,
    chatStyle: 'casual',
  });
  assert.equal(imageDecision.model, 'gemini-4-hydrogen');
  assert.equal(imageDecision.displayLabel, 'Gemini 4 Hydrogen (Vision)');

  const xhighDecision = selectOnlineRoute({
    latestPrompt: 'hi',
    hasImage: false,
    requestedReasoning: 'XHIGH',
    enableSearch: false,
    chatStyle: 'casual',
  });
  assert.equal(xhighDecision.model, 'gemini-4-hydrogen');
  assert.equal(xhighDecision.thinkingTier, 'XHIGH');

  const searchDecision = selectOnlineRoute({
    latestPrompt: 'latest news today',
    hasImage: false,
    requestedReasoning: 'LOW',
    enableSearch: true,
    chatStyle: 'casual',
  });
  assert.equal(searchDecision.model, 'gemini-4-hydrogen');
  assert.equal(searchDecision.useSearch, true);
  assert.equal(searchDecision.useTools, false);

  const explicitMax = selectOnlineRoute({
    latestPrompt: 'hello',
    hasImage: false,
    requestedReasoning: 'LOW',
    enableSearch: false,
    chatStyle: 'casual',
    preferredModel: 'hydrogen-xhigh',
  });
  assert.equal(explicitMax.model, 'gemini-4-hydrogen');
  assert.equal(explicitMax.thinkingTier, 'XHIGH');
  assert.equal(explicitMax.displayLabel, 'Gemini 4 Hydrogen Max');

  const explicitLite = selectOnlineRoute({
    latestPrompt: 'Explain gravity briefly',
    hasImage: false,
    requestedReasoning: 'HIGH',
    enableSearch: false,
    chatStyle: 'casual',
    preferredModel: 'flash-lite',
  });
  assert.equal(explicitLite.model, 'gemini-3.5-flash-lite');
  assert.equal(explicitLite.displayLabel, 'Gemini 3.5 Flash Lite');
});

test('parseFriendlyApiError detects 429 quota errors (string or object) and never leaks raw JSON', () => {
  const quotaErr = parseFriendlyApiError(
    new Error('{"error":{"code":429,"message":"You exceeded your current quota","status":"RESOURCE_EXHAUSTED"}}')
  );
  assert.equal(quotaErr.isQuotaError, true);
  assert.equal(quotaErr.statusCode, 429);
  assert.match(quotaErr.message, /quota|rate limit/i);
  assert.ok(!quotaErr.message.startsWith('{'));

  const objectQuotaErr = parseFriendlyApiError({
    error: { message: '{"error":{"code":429,"status":"RESOURCE_EXHAUSTED"}}', code: 429 },
  });
  assert.equal(objectQuotaErr.isQuotaError, true);
  assert.equal(objectQuotaErr.statusCode, 429);
  assert.ok(!objectQuotaErr.message.startsWith('{'));

  const authErr = parseFriendlyApiError('{"error":{"code":403,"message":"API_KEY_INVALID"}}');
  assert.equal(authErr.isQuotaError, false);
  assert.equal(authErr.statusCode, 403);
  assert.match(authErr.message, /API key is invalid/i);

  const transientErr = parseFriendlyApiError(
    '{"error":{"code":503,"message":"This model is currently experiencing high demand.","status":"UNAVAILABLE"}}'
  );
  assert.equal(transientErr.isTransientError, true);
  assert.equal(transientErr.statusCode, 503);
  assert.match(transientErr.message, /high demand/i);

  const nestedJsonErr = parseFriendlyApiError(
    JSON.stringify({ error: JSON.stringify({ error: { message: 'Temporary upstream timeout' } }) })
  );
  assert.equal(nestedJsonErr.isQuotaError, false);
  assert.equal(nestedJsonErr.message, 'Temporary upstream timeout');
});
