import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import chatHandler from '../../api/chat.js';
import healthHandler from '../../api/health.js';
import ttsHandler from '../../api/tts.js';
import transcribeHandler from '../../api/transcribe.js';
import type { CompatibleRequest, CompatibleResponse } from './chatHandler.js';

function createMockReq(options: {
  method?: string;
  body?: unknown;
  rawChunks?: (string | Buffer)[];
}): CompatibleRequest {
  const emitter = new EventEmitter() as CompatibleRequest & {
    [Symbol.asyncIterator]: () => AsyncGenerator<Buffer, void, unknown>;
  };
  emitter.method = options.method ?? 'POST';
  if ('body' in options) {
    emitter.body = options.body;
  }
  emitter[Symbol.asyncIterator] = async function* () {
    for (const chunk of options.rawChunks ?? []) {
      yield typeof chunk === 'string' ? Buffer.from(chunk, 'utf8') : chunk;
    }
  };
  return emitter;
}

function createMockRes() {
  const emitter = new EventEmitter();
  const headers: Record<string, string> = {};
  let bodyText = '';
  const res = Object.assign(emitter, {
    statusCode: 200,
    headersSent: false,
    writableEnded: false,
    writableFinished: false,
    setHeader(name: string, value: string | number | readonly string[]) {
      headers[name.toLowerCase()] = Array.isArray(value) ? value.join(', ') : String(value);
      return this;
    },
    write(chunk: string | Buffer) {
      this.headersSent = true;
      bodyText += typeof chunk === 'string' ? chunk : chunk.toString('utf8');
      return true;
    },
    end(chunk?: string | Buffer) {
      this.headersSent = true;
      if (chunk !== undefined) {
        bodyText += typeof chunk === 'string' ? chunk : chunk.toString('utf8');
      }
      this.writableEnded = true;
      this.writableFinished = true;
      return this;
    },
    flushHeaders() {
      this.headersSent = true;
    },
  });

  return {
    res: res as unknown as CompatibleResponse,
    getStatus: () => res.statusCode,
    getHeaders: () => headers,
    getBody: () => bodyText,
  };
}

test('health handler returns structured 200 ok JSON', () => {
  const req = createMockReq({ method: 'GET' });
  const mock = createMockRes();
  healthHandler(req, mock.res);
  assert.equal(mock.getStatus(), 200);
  const parsed = JSON.parse(mock.getBody()) as { status: string; models: string[] };
  assert.equal(parsed.status, 'ok');
  assert.ok(Array.isArray(parsed.models) && parsed.models.length >= 2);
});

test('chat handler validates method, malformed JSON, Buffer bodies, and missing API key without 500 crashes', async () => {
  const prevGemini = process.env.GEMINI_API_KEY;
  const prevGoogle = process.env.GOOGLE_API_KEY;
  delete process.env.GEMINI_API_KEY;
  delete process.env.GOOGLE_API_KEY;

  try {
    // 1. GET -> 405
    {
      const req = createMockReq({ method: 'GET' });
      const mock = createMockRes();
      await chatHandler(req, mock.res);
      assert.equal(mock.getStatus(), 405);
      assert.match(mock.getBody(), /Method not allowed/i);
    }

    // 2. Malformed JSON string -> 400
    {
      const req = createMockReq({ method: 'POST', body: '{bad-json' });
      const mock = createMockRes();
      await chatHandler(req, mock.res);
      assert.equal(mock.getStatus(), 400);
      assert.match(mock.getBody(), /Malformed JSON/i);
    }

    // 3. Buffer body with valid prompt -> 503 structured JSON (NOT raw 500) when API key is missing
    {
      const buf = Buffer.from(
        JSON.stringify({ messages: [{ role: 'user', content: 'Explain cloud computing' }] }),
        'utf8'
      );
      const req = createMockReq({ method: 'POST', body: buf });
      const mock = createMockRes();
      await chatHandler(req, mock.res);
      assert.equal(mock.getStatus(), 503);
      const payload = JSON.parse(mock.getBody()) as { error?: string };
      assert.match(payload.error ?? '', /GEMINI_API_KEY/i);
    }

    // 4. Streamed raw chunks with empty messages -> 400
    {
      const req = createMockReq({
        method: 'POST',
        rawChunks: ['{"messages":[]}'],
      });
      const mock = createMockRes();
      await chatHandler(req, mock.res);
      assert.equal(mock.getStatus(), 400);
      assert.match(mock.getBody(), /At least one message is required/i);
    }
  } finally {
    if (prevGemini !== undefined) process.env.GEMINI_API_KEY = prevGemini;
    else delete process.env.GEMINI_API_KEY;
    if (prevGoogle !== undefined) process.env.GOOGLE_API_KEY = prevGoogle;
    else delete process.env.GOOGLE_API_KEY;
  }
});

test('tts and transcribe handlers return structured 405/503 JSON cleanly', async () => {
  const prevGemini = process.env.GEMINI_API_KEY;
  const prevGoogle = process.env.GOOGLE_API_KEY;
  delete process.env.GEMINI_API_KEY;
  delete process.env.GOOGLE_API_KEY;

  try {
    const ttsGet = createMockRes();
    await ttsHandler(createMockReq({ method: 'GET' }), ttsGet.res);
    assert.equal(ttsGet.getStatus(), 405);

    const ttsNoKey = createMockRes();
    await ttsHandler(createMockReq({ method: 'POST', body: { text: 'Hello' } }), ttsNoKey.res);
    assert.equal(ttsNoKey.getStatus(), 503);
    assert.match(ttsNoKey.getBody(), /API key/i);

    const txGet = createMockRes();
    await transcribeHandler(createMockReq({ method: 'GET' }), txGet.res);
    assert.equal(txGet.getStatus(), 405);

    const txNoKey = createMockRes();
    await transcribeHandler(
      createMockReq({ method: 'POST', body: { audioBase64: 'AAA=' } }),
      txNoKey.res
    );
    assert.equal(txNoKey.getStatus(), 503);
    assert.match(txNoKey.getBody(), /API key/i);
  } finally {
    if (prevGemini !== undefined) process.env.GEMINI_API_KEY = prevGemini;
    else delete process.env.GEMINI_API_KEY;
    if (prevGoogle !== undefined) process.env.GOOGLE_API_KEY = prevGoogle;
    else delete process.env.GOOGLE_API_KEY;
  }
});
