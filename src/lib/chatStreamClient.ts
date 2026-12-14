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
    try {
      const errJson = await response.json();
      if (errJson?.error) {
        errorMessage = parseFriendlyApiError(errJson.error).message;
      }
    } catch {
      // ignore invalid JSON body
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

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const events = buffer.split('\n\n');
    buffer = events.pop() ?? '';

    for (const rawEvent of events) {
      const dataLine = rawEvent.split('\n').find((line) => line.startsWith('data: '));
      if (!dataLine) continue;
      const payload = JSON.parse(dataLine.slice(6));

      if (payload.type === 'meta' && typeof payload.modelLabel === 'string') {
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
        if (typeof payload.modelLabel === 'string') {
          modelLabel = payload.modelLabel;
        }
        durationMs = payload.durationMs ?? Math.round(performance.now() - startTime);
      } else if (payload.type === 'error') {
        throw new Error(parseFriendlyApiError(payload.error).message);
      }
    }
  }

  return {
    content: content || 'No output returned by model.',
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
