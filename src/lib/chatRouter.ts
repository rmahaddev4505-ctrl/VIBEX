import type { ChatStyle, ReasoningTier } from '../types';

export type GeminiModelId = 'gemini-3.1-flash-lite' | 'gemini-4-hydrogen';

export interface RouteDecision {
  model: GeminiModelId;
  useTools: boolean;
  useSearch: boolean;
  thinkingTier: 'MINIMAL' | ReasoningTier;
  includeThoughts: boolean;
  displayLabel: string;
  reason: string;
}

export interface RouteInput {
  latestPrompt: string;
  hasImage: boolean;
  requestedReasoning: ReasoningTier;
  enableSearch: boolean;
  chatStyle: ChatStyle;
}

const TOOL_OR_DEEP_STEM_PATTERN =
  /\b(quantum|qubit|hadamard|cnot|bloch|bell\s+state|ghz|grover|shor|hilbert|eigenvalue|eigenvector|determinant|commutator|matrix|matrices|integral|integrate|derivative|differentiate|calculus|plot|graph|qiskit|cirq|surface\s+code|ml-kem|ml-dsa|aes-256|sqlcipher|schrodinger|schr[oö]dinger|dirac|hamiltonian|lagrangian|fourier|qft|qalr|vcar|syllogism|permutation|combination|quadratic|theorem|proof|prove|derive|derivation|solve\s+for|equation|differential|polynomial|entropy|density\s+matrix|unitary|pauli)\b/i;

const SYMBOLIC_MATH_PATTERN =
  /\[\s*\[|\d+\s*[cp]\s*\d+|x\^2|d\/dx|∫|∑|\b(?:sin|cos|tan|log|ln|sqrt)\s*\(|\bh\s*\(\s*q\d/i;

const COMPLEX_LENGTH_THRESHOLD = 220;

/**
 * Decides whether an incoming online user turn should take the ultra-fast
 * conversational path (`gemini-3.1-flash-lite`, ~1s streaming) or the deep
 * tool-verified reasoning path (`gemini-4-hydrogen`).
 */
export function selectOnlineRoute(input: RouteInput): RouteDecision {
  const prompt = input.latestPrompt.trim();

  // Explicit web search, image vision, or XHIGH tier always routes to Gemini 4 Hydrogen
  if (input.hasImage) {
    return {
      model: 'gemini-4-hydrogen',
      useTools: true,
      useSearch: input.enableSearch,
      thinkingTier: input.requestedReasoning,
      includeThoughts: true,
      displayLabel: 'Gemini 4 Hydrogen (Vision)',
      reason: 'Image attachment requires multimodal visual reasoning.',
    };
  }

  if (input.requestedReasoning === 'XHIGH') {
    return {
      model: 'gemini-4-hydrogen',
      useTools: true,
      useSearch: input.enableSearch,
      thinkingTier: 'XHIGH',
      includeThoughts: true,
      displayLabel: 'Gemini 4 Hydrogen (XHigh)',
      reason: 'Explicit XHIGH maximum reasoning depth selected.',
    };
  }

  const isComplexDomain =
    TOOL_OR_DEEP_STEM_PATTERN.test(prompt) ||
    SYMBOLIC_MATH_PATTERN.test(prompt) ||
    prompt.length >= COMPLEX_LENGTH_THRESHOLD;

  if (isComplexDomain || input.enableSearch) {
    return {
      model: 'gemini-4-hydrogen',
      useTools: isComplexDomain,
      useSearch: input.enableSearch,
      thinkingTier: input.requestedReasoning,
      includeThoughts: true,
      displayLabel: input.enableSearch
        ? 'Gemini 4 Hydrogen (Search)'
        : `Gemini 4 Hydrogen (${input.requestedReasoning})`,
      reason: input.enableSearch
        ? 'Live Web Search grounding enabled.'
        : 'Complex STEM, QALR/VCAR, or mathematical reasoning detected.',
    };
  }

  // Fast conversational path for everyday greetings, personal chats, and quick Q&A
  return {
    model: 'gemini-3.1-flash-lite',
    useTools: false,
    useSearch: false,
    thinkingTier: 'MINIMAL',
    includeThoughts: false,
    displayLabel: 'Gemini 3.1 Flash Lite',
    reason: 'Fast everyday conversation routed for instant streaming.',
  };
}

/**
 * Parses raw SDK / Google RPC error strings (often double-encoded JSON) into
 * a clean, concise, human-readable message with rate-limit detection.
 */
export function parseFriendlyApiError(rawError: unknown): {
  message: string;
  isQuotaError: boolean;
  isTransientError: boolean;
  statusCode?: number;
} {
  const raw = rawError instanceof Error ? rawError.message : String(rawError ?? '');
  const lower = raw.toLowerCase();
  const isQuotaError =
    lower.includes('429') ||
    lower.includes('resource_exhausted') ||
    lower.includes('quota') ||
    lower.includes('too many requests');

  const isTransientError =
    lower.includes('503') ||
    lower.includes('unavailable') ||
    lower.includes('high demand') ||
    lower.includes('overloaded') ||
    lower.includes('deadline_exceeded') ||
    lower.includes('500') ||
    lower.includes('internal error');

  if (isQuotaError) {
    return {
      message:
        'Rate limit reached on the cloud API. Tap Retry in a moment, turn off Web Search, or switch to Local Offline Mode.',
      isQuotaError: true,
      isTransientError: false,
      statusCode: 429,
    };
  }

  if (lower.includes('api_key_invalid') || lower.includes('permission_denied') || lower.includes('403')) {
    return {
      message:
        'Cloud API key is invalid or unauthorized. Check Settings > Secrets or use Local Offline Mode.',
      isQuotaError: false,
      isTransientError: false,
      statusCode: 403,
    };
  }

  // Attempt to unwrap nested Google RPC JSON error messages cleanly
  let current = raw.trim();
  for (let depth = 0; depth < 3; depth++) {
    if (!current.startsWith('{')) break;
    try {
      const parsed = JSON.parse(current) as { error?: { message?: string } | string; message?: string };
      if (typeof parsed.error === 'string') {
        current = parsed.error.trim();
      } else if (parsed.error && typeof parsed.error.message === 'string') {
        current = parsed.error.message.trim();
      } else if (typeof parsed.message === 'string') {
        current = parsed.message.trim();
      } else {
        break;
      }
    } catch {
      break;
    }
  }

  const cleaned = current.replace(/\s+/g, ' ').trim();
  return {
    message:
      cleaned && cleaned.length <= 240
        ? cleaned
        : 'Unable to reach the cloud model right now. Tap Retry or switch to Local Offline Mode.',
    isQuotaError: false,
    isTransientError,
    ...(isTransientError ? { statusCode: 503 } : {}),
  };
}
