import type { IncomingMessage, ServerResponse } from 'http';
import { GoogleGenAI } from '@google/genai';
import { parseFriendlyApiError } from '../lib/chatRouter';

export type CompatibleRequest = IncomingMessage & { body?: unknown };
export type CompatibleResponse = ServerResponse & {
  status?: (code: number) => CompatibleResponse;
  json?: (payload: unknown) => void;
};

const ALLOWED_VOICES = new Set(['Kore', 'Puck', 'Charon', 'Fenrir', 'Zephyr']);

let cachedTtsAi: GoogleGenAI | null = null;
let cachedStdAi: GoogleGenAI | null = null;

function getTtsClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') return null;
  if (!cachedTtsAi) {
    // Gemini 3.8 TTS requires apiVersion: "v1beta"
    cachedTtsAi = new GoogleGenAI({
      apiKey,
      apiVersion: 'v1beta',
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return cachedTtsAi;
}

function getStandardClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') return null;
  if (!cachedStdAi) {
    cachedStdAi = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return cachedStdAi;
}

function sendJson(res: CompatibleResponse, statusCode: number, payload: unknown): void {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(payload));
}

async function readJsonBody<T>(req: CompatibleRequest): Promise<T> {
  if (req.body && typeof req.body === 'object') return req.body as T;
  if (typeof req.body === 'string') {
    try {
      return JSON.parse(req.body) as T;
    } catch {
      return {} as T;
    }
  }
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
  }
  if (chunks.length === 0) return {} as T;
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8')) as T;
  } catch {
    return {} as T;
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
 * POST /api/tts — Free-tier Neural Text-to-Speech via `gemini-3.8-flash-lite-tts`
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

  const ttsAi = getTtsClient();
  if (!ttsAi) {
    sendJson(res, 503, { error: 'Gemini API key is not configured on the server.' });
    return;
  }

  const body = await readJsonBody<{ text?: string; voice?: string }>(req);
  const spokenText = cleanTextForSpeech(String(body.text ?? ''));
  if (!spokenText) {
    sendJson(res, 400, { error: 'Text is required for speech generation.' });
    return;
  }

  const voiceName = body.voice && ALLOWED_VOICES.has(body.voice) ? body.voice : 'Kore';

  try {
    const response = await ttsAi.models.generateContent({
      model: 'gemini-3.8-flash-lite-tts',
      contents: [
        {
          role: 'user',
          parts: [
            {
              text: spokenText,
              speechMetadata: {
                style: 'Clear, calm, articulate assistant voice',
              },
            },
          ],
        },
      ],
      config: {
        responseModalities: ['AUDIO'],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: { voiceName },
          },
        },
      },
    });

    const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
    if (!base64Audio) {
      sendJson(res, 502, { error: 'No audio returned by Gemini 3.8 Flash TTS.' });
      return;
    }

    sendJson(res, 200, {
      model: 'gemini-3.8-flash-lite-tts',
      mimeType: 'audio/wav',
      audioBase64: base64Audio,
    });
  } catch (err) {
    const friendly = parseFriendlyApiError(err);
    sendJson(res, friendly.statusCode ?? 502, { error: friendly.message });
  }
}

/**
 * POST /api/transcribe — Free-tier Studio Audio Transcription via `gemini-3.5-transcribe`
 */
export async function handleTranscribeRequest(
  req: CompatibleRequest,
  res: CompatibleResponse
): Promise<void> {
  if (req.method && req.method.toUpperCase() !== 'POST') {
    sendJson(res, 405, { error: 'Method not allowed. Use POST.' });
    return;
  }

  const ai = getStandardClient();
  if (!ai) {
    sendJson(res, 503, { error: 'Gemini API key is not configured on the server.' });
    return;
  }

  const body = await readJsonBody<{ audioBase64?: string; mimeType?: string }>(req);
  const audioBase64 = String(body.audioBase64 ?? '').trim();
  const mimeType = String(body.mimeType ?? 'audio/webm').split(';')[0].trim() || 'audio/webm';

  if (!audioBase64) {
    sendJson(res, 400, { error: 'Audio data is required for transcription.' });
    return;
  }

  const prompt =
    'Transcribe the spoken words in this audio accurately into plain text. Return ONLY the exact spoken words with natural punctuation, no labels or commentary. If no speech is audible, return an empty string.';

  const attemptModels = ['gemini-3.5-transcribe', 'gemini-3.5-flash-lite'] as const;
  let lastError: unknown = null;

  for (const model of attemptModels) {
    try {
      const response = await ai.models.generateContent({
        model,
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

      const transcript = (response.text ?? '')
        .replace(/^["'`]+|["'`]+$/g, '')
        .replace(/\s+/g, ' ')
        .trim();

      sendJson(res, 200, {
        model,
        transcript,
      });
      return;
    } catch (err) {
      lastError = err;
    }
  }

  const friendly = parseFriendlyApiError(lastError);
  sendJson(res, friendly.statusCode ?? 502, { error: friendly.message });
}
