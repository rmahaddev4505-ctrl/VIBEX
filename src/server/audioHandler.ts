import type { IncomingMessage, ServerResponse } from 'http';
import { GoogleGenAI } from '@google/genai';
import { parseFriendlyApiError } from '../lib/chatRouter.js';

export type CompatibleRequest = IncomingMessage & { body?: unknown };
export type CompatibleResponse = ServerResponse & {
  status?: (code: number) => CompatibleResponse;
  json?: (payload: unknown) => void;
};

const ALLOWED_VOICES = new Set(['Kore', 'Puck', 'Charon', 'Fenrir', 'Zephyr']);
const MAX_AUDIO_BODY_BYTES = 10 * 1024 * 1024; // 10 MB safety ceiling

let cachedAudioAi: GoogleGenAI | null = null;
let cachedAudioKey: string | null = null;
let cachedStdAi: GoogleGenAI | null = null;
let cachedStdKey: string | null = null;

function resolveGeminiApiKey(): string | null {
  const candidates = [process.env.GEMINI_API_KEY, process.env.GOOGLE_API_KEY];
  for (const candidate of candidates) {
    const trimmed = typeof candidate === 'string' ? candidate.trim() : '';
    if (trimmed && trimmed !== 'MY_GEMINI_API_KEY') {
      return trimmed;
    }
  }
  return null;
}

function getAudioClient(): GoogleGenAI | null {
  const apiKey = resolveGeminiApiKey();
  if (!apiKey) return null;
  if (!cachedAudioAi || cachedAudioKey !== apiKey) {
    // Gemini 3.8 TTS & Gemini 3.5 Transcribe require apiVersion: "v1beta"
    cachedAudioAi = new GoogleGenAI({
      apiKey,
      apiVersion: 'v1beta',
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
    cachedAudioKey = apiKey;
  }
  return cachedAudioAi;
}

function getStandardClient(): GoogleGenAI | null {
  const apiKey = resolveGeminiApiKey();
  if (!apiKey) return null;
  if (!cachedStdAi || cachedStdKey !== apiKey) {
    cachedStdAi = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
    cachedStdKey = apiKey;
  }
  return cachedStdAi;
}

function sendJson(res: CompatibleResponse, statusCode: number, payload: unknown): void {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(payload));
}

async function readJsonBody<T>(req: CompatibleRequest): Promise<{ ok: true; data: T } | { ok: false; status: number; error: string }> {
  let preParsedBody: unknown;
  try {
    preParsedBody = req.body;
  } catch {
    preParsedBody = undefined;
  }

  if (Buffer.isBuffer(preParsedBody)) {
    const raw = preParsedBody.toString('utf8').trim();
    if (!raw) return { ok: true, data: {} as T };
    try {
      return { ok: true, data: JSON.parse(raw) as T };
    } catch {
      return { ok: false, status: 400, error: 'Malformed JSON request body.' };
    }
  }
  if (preParsedBody && typeof preParsedBody === 'object') {
    return { ok: true, data: preParsedBody as T };
  }
  if (typeof preParsedBody === 'string') {
    try {
      return { ok: true, data: (preParsedBody.trim() ? JSON.parse(preParsedBody) : {}) as T };
    } catch {
      return { ok: false, status: 400, error: 'Malformed JSON request body.' };
    }
  }
  const chunks: Buffer[] = [];
  let totalBytes = 0;
  for await (const chunk of req) {
    const buf = typeof chunk === 'string' ? Buffer.from(chunk) : chunk;
    totalBytes += buf.length;
    if (totalBytes > MAX_AUDIO_BODY_BYTES) {
      return { ok: false, status: 413, error: 'Audio payload exceeds 10 MB limit.' };
    }
    chunks.push(buf);
  }
  if (chunks.length === 0) return { ok: true, data: {} as T };
  try {
    return { ok: true, data: JSON.parse(Buffer.concat(chunks).toString('utf8')) as T };
  } catch {
    return { ok: false, status: 400, error: 'Malformed JSON request body.' };
  }
}

/** Strips heavy Markdown & LaTeX wrappers so spoken responses sound crisp and natural. */
function cleanTextForSpeech(raw: string): string {
  return raw
    .replace(/```[\s\S]*?```/g, ' code block omitted. ')
    .replace(/\$\$([\s\S]*?)\$\$/g, ' $1 ')
    .replace(/\$([^$]+)\$/g, '$1')
    .replace(/[#*_`>~]/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 1400);
}

/**
 * POST /api/tts — Free-tier Neural Text-to-Speech via `gemini-3.8-flash-lite-tts` (v1beta Interactions API)
 * Returns base64 WAV audio (24kHz mono 16-bit) for instant browser playback.
 */
export async function handleTtsRequest(
  req: CompatibleRequest,
  res: CompatibleResponse
): Promise<void> {
  if (req.method && req.method.toUpperCase() !== 'POST') {
    sendJson(res, 405, { error: 'Method not allowed. Use POST.' });
    return;
  }

  const audioAi = getAudioClient();
  if (!audioAi) {
    sendJson(res, 503, { error: 'Gemini API key is not configured on the server.' });
    return;
  }

  const parsedBody = await readJsonBody<{ text?: string; voice?: string }>(req);
  if (parsedBody.ok === false) {
    sendJson(res, parsedBody.status, { error: parsedBody.error });
    return;
  }

  const spokenText = cleanTextForSpeech(String(parsedBody.data.text ?? ''));
  if (!spokenText) {
    sendJson(res, 400, { error: 'Text is required for speech generation.' });
    return;
  }

  const voiceName = (
    parsedBody.data.voice && ALLOWED_VOICES.has(parsedBody.data.voice)
      ? parsedBody.data.voice
      : 'Kore'
  ) as 'Kore' | 'Puck' | 'Charon' | 'Fenrir' | 'Zephyr';

  try {
    const interaction = await audioAi.interactions.create({
      model: 'gemini-3.8-flash-lite-tts',
      input: [
        {
          type: 'text',
          text: spokenText,
          annotations: [
            {
              type: 'speech_metadata',
              style: 'Clear, calm, articulate assistant voice',
            },
          ],
        },
      ],
      response_format: { type: 'audio' },
      generation_config: {
        speech_config: [
          {
            language: 'en-US',
            voice: voiceName,
          },
        ],
      },
      store: false,
    });

    const base64Audio = interaction.output_audio?.data;
    if (!base64Audio) {
      sendJson(res, 502, { error: 'No audio returned by Gemini 3.8 Flash TTS.' });
      return;
    }

    sendJson(res, 200, {
      model: 'gemini-3.8-flash-lite-tts',
      mimeType: interaction.output_audio?.mime_type || 'audio/wav',
      audioBase64: base64Audio,
    });
  } catch (err) {
    const friendly = parseFriendlyApiError(err);
    sendJson(res, friendly.statusCode ?? 502, { error: friendly.message });
  }
}

/**
 * POST /api/transcribe — Free-tier Studio Audio Transcription via `gemini-3.5-transcribe` (v1beta Interactions API)
 * with graceful fallback to `gemini-3.5-flash-lite`.
 */
export async function handleTranscribeRequest(
  req: CompatibleRequest,
  res: CompatibleResponse
): Promise<void> {
  if (req.method && req.method.toUpperCase() !== 'POST') {
    sendJson(res, 405, { error: 'Method not allowed. Use POST.' });
    return;
  }

  const audioAi = getAudioClient();
  const stdAi = getStandardClient();
  if (!audioAi || !stdAi) {
    sendJson(res, 503, { error: 'Gemini API key is not configured on the server.' });
    return;
  }

  const parsedBody = await readJsonBody<{ audioBase64?: string; mimeType?: string }>(req);
  if (parsedBody.ok === false) {
    sendJson(res, parsedBody.status, { error: parsedBody.error });
    return;
  }

  const audioBase64 = String(parsedBody.data.audioBase64 ?? '').trim();
  const mimeType = String(parsedBody.data.mimeType ?? 'audio/webm').split(';')[0].trim() || 'audio/webm';

  if (!audioBase64) {
    sendJson(res, 400, { error: 'Audio data is required for transcription.' });
    return;
  }

  const prompt =
    'Transcribe the spoken words in this audio accurately into plain text. Return ONLY the exact spoken words with natural punctuation, no labels or commentary. If no speech is audible, return an empty string.';

  const normalizeTranscript = (raw: string) =>
    raw
      .replace(/^["'`]+|["'`]+$/g, '')
      .replace(/\s+/g, ' ')
      .trim();

  let lastError: unknown = null;

  // Primary: gemini-3.5-transcribe via v1beta Interactions API
  try {
    const interaction = await audioAi.interactions.create({
      model: 'gemini-3.5-transcribe',
      input: [
        {
          type: 'audio',
          data: audioBase64,
          mime_type: mimeType,
        },
        {
          type: 'text',
          text: prompt,
        },
      ],
      store: false,
    });

    sendJson(res, 200, {
      model: 'gemini-3.5-transcribe',
      transcript: normalizeTranscript(interaction.output_text ?? ''),
    });
    return;
  } catch (err) {
    lastError = err;
  }

  // Fallback: gemini-3.5-flash-lite multimodal transcription
  try {
    const response = await stdAi.models.generateContent({
      model: 'gemini-3.5-flash-lite',
      contents: [
        {
          role: 'user',
          parts: [
            {
              inlineData: {
                mimeType,
                data: audioBase64,
              },
            },
            { text: prompt },
          ],
        },
      ],
    });

    sendJson(res, 200, {
      model: 'gemini-3.5-flash-lite',
      transcript: normalizeTranscript(response.text ?? ''),
    });
    return;
  } catch (err) {
    lastError = err;
  }

  const friendly = parseFriendlyApiError(lastError);
  sendJson(res, friendly.statusCode ?? 502, { error: friendly.message });
}
