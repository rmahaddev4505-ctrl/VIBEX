import type {
  ChatMessage,
  ChatStyle,
  CitationSource,
  DomainPersona,
  OnlineModelChoice,
  ReasoningTier,
  VerifiedArtifact,
} from '../types';
import { parseFriendlyApiError } from './chatRouter';

export interface StreamChatOptions {
  messages: ChatMessage[];
  reasoningLevel: ReasoningTier;
  persona: DomainPersona;
  chatStyle: ChatStyle;
  enableSearch: boolean;
  preferredModel?: OnlineModelChoice;
  signal: AbortSignal;
  onModelLabel: (label: string) => void;
  onStatus: (status: string) => void;
  onThoughtDelta: (thoughtText: string) => void;
  onTextDelta: (textChunk: string) => void;
  onArtifact: (artifact: VerifiedArtifact) => void;
  onSources: (sources: CitationSource[]) => void;
}

export interface StreamChatResult {
  content: string;
  thinkingTrace: string;
  modelLabel: string;
  artifacts: VerifiedArtifact[];
  sources: CitationSource[];
  durationMs: number;
}

/**
 * Splits a streaming SSE text buffer into complete event frames while normalizing CRLF/CR line endings.
 */
export function splitSseBuffer(buffer: string): { frames: string[]; remainder: string } {
  const normalized = buffer.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const parts = normalized.split('\n\n');
  const remainder = parts.pop() ?? '';
  return { frames: parts, remainder };
}

/**
 * Extracts and JSON-parses all payloads from a single SSE frame (supporting multiple `data:` lines).
 */
export function parseSseFramePayloads(rawEvent: string): Record<string, unknown>[] {
  const normalized = rawEvent.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const dataLines = normalized
    .split('\n')
    .filter((line) => line.startsWith('data:'))
    .map((line) => (line.startsWith('data: ') ? line.slice(6) : line.slice(5)));
  if (dataLines.length === 0) return [];

  // Try joined multi-line payload first (per HTML SSE spec), then line-by-line if server concatenated JSON frames
  const joined = dataLines.join('\n').trim();
  if (joined) {
    try {
      const parsed = JSON.parse(joined) as Record<string, unknown>;
      return [parsed];
    } catch {
      // fall through to individual lines
    }
  }

  const payloads: Record<string, unknown>[] = [];
  for (const line of dataLines) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    try {
      payloads.push(JSON.parse(trimmed) as Record<string, unknown>);
    } catch {
      // ignore malformed SSE line
    }
  }
  return payloads;
}

/**
 * Streams a chat completion from `/api/chat` via Server-Sent Events (SSE),
 * normalizing upstream errors into clean human-readable messages.
 */
export async function streamOnlineChat(options: StreamChatOptions): Promise<StreamChatResult> {
  const startTime = performance.now();
  const response = await fetch('/api/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal: options.signal,
    body: JSON.stringify({
      reasoningLevel: options.reasoningLevel,
      persona: options.persona,
      chatStyle: options.chatStyle,
      enableSearch: options.enableSearch,
      preferredModel: options.preferredModel ?? 'auto',
      messages: options.messages
        .filter((m) => !m.isError)
        .map((m) => ({
          role: m.role,
          content: m.content,
          ...(m.imageAttachment ? { imageAttachment: m.imageAttachment } : {}),
        })),
    }),
  });

  if (!response.ok) {
    let errorMessage = `Request failed (${response.status})`;
    const rawText = await response.text().catch(() => '');
    if (rawText) {
      try {
        const errJson = JSON.parse(rawText) as { error?: unknown };
        if (errJson?.error) {
          errorMessage = parseFriendlyApiError(errJson.error).message;
        }
      } catch {
        const trimmed = rawText.trim();
        if (response.status === 500) {
          errorMessage =
            'Online AI endpoint returned 500 on this deployment. Ensure GEMINI_API_KEY is set in Vercel → Settings → Environment Variables and redeploy, or tap Use Offline AI.';
        } else if (trimmed && !trimmed.startsWith('<')) {
          errorMessage = parseFriendlyApiError(trimmed.slice(0, 220)).message;
        }
      }
    }
    throw new Error(errorMessage);
  }

  if (!response.body) {
    throw new Error('Streaming response body unavailable.');
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let content = '';
  let thinkingTrace = '';
  let modelLabel = 'Vibex Auto';
  const artifacts: VerifiedArtifact[] = [];
  let sources: CitationSource[] = [];
  let durationMs = 0;
  let receivedDone = false;

  const processEventBlock = (rawEvent: string) => {
    const payloads = parseSseFramePayloads(rawEvent);
    for (const payload of payloads) {
      if (payload.type === 'reset') {
        content = '';
        thinkingTrace = '';
        options.onTextDelta('');
        options.onThoughtDelta('');
        if (typeof payload.label === 'string') {
          options.onStatus(payload.label);
        }
      } else if (payload.type === 'meta' && typeof payload.modelLabel === 'string') {
        modelLabel = payload.modelLabel;
        options.onModelLabel(modelLabel);
        options.onStatus(`Streaming via ${modelLabel}...`);
      } else if (payload.type === 'thought' && typeof payload.text === 'string') {
        thinkingTrace += payload.text;
        options.onThoughtDelta(thinkingTrace);
      } else if (payload.type === 'status' && typeof payload.label === 'string') {
        options.onStatus(payload.label);
      } else if (payload.type === 'tool_result' && payload.artifact) {
        const artifact = payload.artifact as VerifiedArtifact;
        artifacts.push(artifact);
        options.onArtifact(artifact);
      } else if (payload.type === 'delta' && typeof payload.text === 'string') {
        content += payload.text;
        options.onTextDelta(content);
      } else if (payload.type === 'sources' && Array.isArray(payload.sources)) {
        sources = payload.sources as CitationSource[];
        options.onSources(sources);
      } else if (payload.type === 'done') {
        receivedDone = true;
        if (typeof payload.modelLabel === 'string') {
          modelLabel = payload.modelLabel;
        }
        if (typeof payload.durationMs === 'number') {
          durationMs = payload.durationMs;
        }
      } else if (payload.type === 'error') {
        throw new Error(parseFriendlyApiError(payload.error).message);
      }
    }
  };

  const readChunkWithTimeout = async (timeoutMs = 45000) => {
    let timer: number | undefined;
    try {
      return await Promise.race([
        reader.read(),
        new Promise<ReadableStreamReadResult<Uint8Array>>((_, reject) => {
          timer = window.setTimeout(() => {
            reader.cancel().catch(() => {});
            reject(new Error('Cloud response timed out. Tap Retry or try Offline mode.'));
          }, timeoutMs);
        }),
      ]);
    } finally {
      if (timer !== undefined) {
        window.clearTimeout(timer);
      }
    }
  };

  while (true) {
    const { value, done } = await readChunkWithTimeout();
    if (done) {
      buffer += decoder.decode();
      if (buffer.trim()) {
        processEventBlock(buffer);
      }
      break;
    }
    buffer += decoder.decode(value, { stream: true });

    const { frames, remainder } = splitSseBuffer(buffer);
    buffer = remainder;

    for (const rawEvent of frames) {
      processEventBlock(rawEvent);
    }
  }

  if (!content.trim()) {
    throw new Error(
      receivedDone
        ? 'The AI model returned an empty response. Tap Retry or try switching models.'
        : 'Connection closed before a response was received. Tap Retry.'
    );
  }

  return {
    content,
    thinkingTrace,
    modelLabel,
    artifacts,
    sources,
    durationMs: durationMs || Math.round(performance.now() - startTime),
  };
}

/**
 * Safely parses a Fetch Response as JSON without throwing raw
 * `Unexpected token '<', "<!doctype "...` syntax errors if an HTML page is returned.
 */
async function safeParseJson<T>(res: Response): Promise<T | null> {
  const text = await res.text();
  if (!text) return null;
  const trimmed = text.trim();
  if (trimmed.startsWith('<')) {
    return null;
  }
  try {
    return JSON.parse(trimmed) as T;
  } catch {
    return null;
  }
}

/**
 * Generates natural WAV speech using free-tier `gemini-3.8-flash-lite-tts`.
 */
export async function requestSpeechAudio(
  text: string,
  voice: 'Kore' | 'Puck' | 'Charon' | 'Fenrir' | 'Zephyr' = 'Kore'
): Promise<string> {
  const res = await fetch('/api/tts', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text, voice }),
  });
  const data = await safeParseJson<{ audioBase64?: string; mimeType?: string; error?: string }>(res);
  if (!res.ok || !data?.audioBase64) {
    throw new Error(data?.error || 'Cloud voice playback is temporarily unavailable.');
  }
  return `data:${data.mimeType || 'audio/wav'};base64,${data.audioBase64}`;
}

/**
 * Transcribes recorded audio via free-tier `gemini-3.5-transcribe` / `gemini-3.5-flash-lite`.
 */
export async function requestAudioTranscription(
  audioBase64: string,
  mimeType: string
): Promise<string> {
  const res = await fetch('/api/transcribe', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ audioBase64, mimeType }),
  });
  const data = await safeParseJson<{ transcript?: string; error?: string }>(res);
  if (!res.ok || !data) {
    throw new Error(
      data?.error || 'Audio transcription service is temporarily unavailable. Please try again.'
    );
  }
  return String(data.transcript ?? '').trim();
}
