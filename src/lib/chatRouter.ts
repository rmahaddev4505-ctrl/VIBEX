import type { ChatStyle, OnlineModelChoice, ReasoningTier } from '../types';

export type GeminiModelId = 'gemini-3.5-flash-lite' | 'gemini-4-hydrogen';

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
  preferredModel?: OnlineModelChoice;
}

const TOOL_OR_DEEP_STEM_PATTERN =
  /\b(quantum|qubit|qutrit|hadamard|cnot|toffoli|fredkin|bloch|bell\s+state|bell\s+inequalit|chsh|tsirelson|epr|ghz|grover|shor|deutsch|jozsa|bernstein|vazirani|teleportation|superdense|qpe|phase\s+estimation|vqe|qaoa|hhl|hilbert|tensor\s+product|kronecker|partial\s+trace|schmidt|eigenvalue|eigenvector|determinant|commutator|anticommutator|matrix|matrices|density\s+matrix|kraus|lindblad|decoherence|stabilizer|surface\s+code|steane|toric\s+code|error\s+correction|qec|fault[- ]tolerant|clifford|magic\s+state|bb84|e91|no[- ]cloning|heisenberg|uncertainty|integral|integrate|derivative|differentiate|calculus|plot|graph|qiskit|cirq|ml-kem|ml-dsa|aes-256|sqlcipher|schrodinger|schr[oö]dinger|dirac|bra[- ]ket|hamiltonian|lagrangian|fourier|qft|trotter|adiabatic|qalr|vcar|logic|logical|truth\s+table|tautology|contradiction|satisfiab|propositional|predicate|boolean|modus\s+ponens|modus\s+tollens|contrapositive|syllogism|deduce|deduction|inductive|induction|paradox|knights?|knaves?|riddle|puzzle|fallacy|necessary\s+and\s+sufficient|if\s+and\s+only\s+if|iff|quantifier|counterexample|bijection|injective|surjective|pigeonhole|invariant|game\s+theory|nash|minimax|bayes|bayesian|conditional\s+probability|probability|markov|expected\s+value|variance|distribution|combinatorics|permutation|combination|recurrence|algorithm|complexity|big[- ]o|np[- ]complete|graph\s+theory|dijkstra|dynamic\s+programming|modular|congruence|fermat|euler|diophantine|quadratic|theorem|proof|prove|derive|derivation|solve\s+for|equation|differential|polynomial|entropy|unitary|hermitian|pauli)\b/i;

const SYMBOLIC_OR_REASONING_PATTERN =
  /\[\s*\[|\d+\s*[cp]\s*\d+|x\^2|d\/dx|∫|∑|∀|∃|⇒|⇔|↔|∧|∨|¬|⊕|->|<->|\bmod\b|\b(?:sin|cos|tan|log|ln|sqrt)\s*\(|\bh\s*\(\s*q\d|\b(?:if\s+all|suppose\s+that|assume\s+that|must\s+be\s+true|cannot\s+be\s+true|how\s+many\s+ways|what\s+is\s+the\s+probability|prove\s+that|show\s+that|find\s+all|step\s+by\s+step)\b/i;

const EVERYDAY_PLANNING_OR_WRITING_PATTERN =
  /\b(write\s+(?:an?|my|me)|draft\s+(?:an?|my|me)|plan\s+(?:a|my|an)|itinerary|meal\s+plan|workout\s+plan|study\s+(?:plan|schedule)|resume|cover\s+letter|email\s+to|pros\s+and\s+cons|compare\s+.+\s+(?:vs|versus|and)|debug|refactor|build\s+a|career\s+advice|budget\s+plan|recipe\s+for|essay|speech|letter\s+to)\b/i;

const COMPLEX_LENGTH_THRESHOLD = 180;

/**
 * Decides which free-tier Gemini model and reasoning configuration should handle
 * an incoming online turn, honoring explicit model picks or smart auto-routing.
 */
export function selectOnlineRoute(input: RouteInput): RouteDecision {
  const prompt = input.latestPrompt.trim();
  const preferred = input.preferredModel ?? 'auto';
  const isComplexDomain =
    TOOL_OR_DEEP_STEM_PATTERN.test(prompt) ||
    SYMBOLIC_OR_REASONING_PATTERN.test(prompt) ||
    prompt.length >= COMPLEX_LENGTH_THRESHOLD;
  const isNuancedEveryday =
    !isComplexDomain && EVERYDAY_PLANNING_OR_WRITING_PATTERN.test(prompt);

  // Explicit image vision always routes to Gemini 4 Hydrogen
  if (input.hasImage) {
    const tier = preferred === 'hydrogen-xhigh' ? 'XHIGH' : input.requestedReasoning;
    return {
      model: 'gemini-4-hydrogen',
      useTools: true,
      useSearch: input.enableSearch,
      thinkingTier: tier,
      includeThoughts: true,
      displayLabel: tier === 'XHIGH' ? 'Gemini 4 Hydrogen Max (Vision)' : 'Gemini 4 Hydrogen (Vision)',
      reason: 'Image attachment requires multimodal visual reasoning.',
    };
  }

  // Explicit Gemini 4 Hydrogen Max (XHIGH deep thinking)
  if (preferred === 'hydrogen-xhigh' || input.requestedReasoning === 'XHIGH') {
    return {
      model: 'gemini-4-hydrogen',
      useTools: true,
      useSearch: input.enableSearch,
      thinkingTier: 'XHIGH',
      includeThoughts: true,
      displayLabel: input.enableSearch
        ? 'Gemini 4 Hydrogen Max (Search)'
        : 'Gemini 4 Hydrogen Max',
      reason: 'Maximum XHIGH extended reasoning mode active.',
    };
  }

  // Explicit Gemini 4 Hydrogen Balanced
  if (preferred === 'hydrogen-pro') {
    const tier: ReasoningTier = input.requestedReasoning === 'LOW' ? 'MEDIUM' : input.requestedReasoning;
    return {
      model: 'gemini-4-hydrogen',
      useTools: true,
      useSearch: input.enableSearch,
      thinkingTier: tier,
      includeThoughts: true,
      displayLabel: input.enableSearch ? 'Gemini 4 Hydrogen (Search)' : 'Gemini 4 Hydrogen',
      reason: 'Gemini 4 Hydrogen explicitly selected.',
    };
  }

  // Explicit Gemini 3.5 Flash Lite (Instant)
  if (preferred === 'flash-lite' && !input.enableSearch) {
    return {
      model: 'gemini-3.5-flash-lite',
      useTools: isComplexDomain,
      useSearch: false,
      thinkingTier: isComplexDomain ? 'LOW' : 'MINIMAL',
      includeThoughts: false,
      displayLabel: 'Gemini 3.5 Flash Lite',
      reason: 'Instant Flash Lite mode explicitly selected.',
    };
  }

  // Smart Auto Router — Deep STEM / Logic / Quantum or Web Search
  if (isComplexDomain || input.enableSearch) {
    const effectiveTier: ReasoningTier =
      isComplexDomain && input.requestedReasoning === 'LOW' ? 'MEDIUM' : input.requestedReasoning;
    return {
      model: 'gemini-4-hydrogen',
      useTools: isComplexDomain,
      useSearch: input.enableSearch,
      thinkingTier: effectiveTier,
      includeThoughts: true,
      displayLabel: input.enableSearch
        ? 'Gemini 4 Hydrogen (Search)'
        : `Gemini 4 Hydrogen (${effectiveTier})`,
      reason: input.enableSearch
        ? 'Live Web Search grounding enabled.'
        : 'Complex logic, reasoning, STEM, QALR/VCAR, or quantum computing detected.',
    };
  }

  // Smart Auto Router — Nuanced everyday writing, planning, comparisons, recipes, or coding
  if (isNuancedEveryday) {
    return {
      model: 'gemini-4-hydrogen',
      useTools: false,
      useSearch: false,
      thinkingTier: 'MEDIUM',
      includeThoughts: false,
      displayLabel: 'Gemini 4 Hydrogen',
      reason: 'Everyday writing, planning, comparison, or practical guidance routed for best quality.',
    };
  }

  // Fast conversational path for everyday greetings, personal chats, and quick Q&A
  return {
    model: 'gemini-3.5-flash-lite',
    useTools: false,
    useSearch: false,
    thinkingTier: 'MINIMAL',
    includeThoughts: false,
    displayLabel: 'Gemini 3.5 Flash Lite',
    reason: 'Fast everyday conversation routed for instant streaming.',
  };
}

function serializeRawError(rawError: unknown): string {
  if (typeof rawError === 'string') return rawError;
  if (rawError instanceof Error) return rawError.message || rawError.name;
  if (rawError && typeof rawError === 'object') {
    const rec = rawError as Record<string, unknown>;
    if (typeof rec.message === 'string') return rec.message;
    try {
      return JSON.stringify(rawError);
    } catch {
      return String(rawError);
    }
  }
  return String(rawError ?? '');
}

/**
 * Parses raw SDK / Google RPC error strings or objects (often double-encoded JSON)
 * into a clean, concise, human-readable message. Never leaks raw JSON payloads.
 */
export function parseFriendlyApiError(rawError: unknown): {
  message: string;
  isQuotaError: boolean;
  isTransientError: boolean;
  statusCode?: number;
} {
  const raw = serializeRawError(rawError);
  const lower = raw.toLowerCase();

  const isQuotaError =
    lower.includes('429') ||
    lower.includes('resource_exhausted') ||
    lower.includes('quota') ||
    lower.includes('too many requests') ||
    lower.includes('rate limit') ||
    lower.includes('rate-limit');

  const isTransientError =
    lower.includes('503') ||
    lower.includes('unavailable') ||
    lower.includes('high demand') ||
    lower.includes('overloaded') ||
    lower.includes('deadline_exceeded') ||
    lower.includes('500') ||
    lower.includes('502') ||
    lower.includes('504') ||
    lower.includes('internal error') ||
    lower.includes('econnreset') ||
    lower.includes('fetch failed');

  if (isQuotaError) {
    return {
      message:
        'Cloud API quota or rate limit reached. Tap Retry in a few seconds, switch to Offline mode, or add a billing-enabled Gemini API key in Settings > Secrets.',
      isQuotaError: true,
      isTransientError: false,
      statusCode: 429,
    };
  }

  if (
    lower.includes('api_key_invalid') ||
    lower.includes('permission_denied') ||
    lower.includes('api key not valid') ||
    lower.includes('403')
  ) {
    return {
      message:
        'Cloud API key is invalid or unauthorized. Check Settings > Secrets or switch to Offline mode.',
      isQuotaError: false,
      isTransientError: false,
      statusCode: 403,
    };
  }

  if (lower.includes('not_found') || lower.includes('404') || lower.includes('is not found')) {
    return {
      message:
        'The requested cloud model is temporarily unavailable. Tap Retry or switch to Offline mode.',
      isQuotaError: false,
      isTransientError: true,
      statusCode: 404,
    };
  }

  // Attempt to unwrap nested Google RPC JSON error messages cleanly
  let current = raw.trim();
  for (let depth = 0; depth < 4; depth++) {
    if (!current.startsWith('{') && !current.startsWith('[')) break;
    try {
      const parsed = JSON.parse(current) as {
        error?: { message?: string; status?: string } | string;
        message?: string;
      };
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

  // Re-check quota/transient after unwrapping double-encoded JSON
  const unwrappedLower = current.toLowerCase();
  if (
    unwrappedLower.includes('quota') ||
    unwrappedLower.includes('resource_exhausted') ||
    unwrappedLower.includes('429') ||
    unwrappedLower.includes('too many requests')
  ) {
    return {
      message:
        'Cloud API quota or rate limit reached. Tap Retry in a few seconds, switch to Offline mode, or add a billing-enabled Gemini API key in Settings > Secrets.',
      isQuotaError: true,
      isTransientError: false,
      statusCode: 429,
    };
  }

  const cleaned = current.replace(/\s+/g, ' ').trim();
  const looksLikeRawJson = cleaned.startsWith('{') || cleaned.startsWith('[') || cleaned.includes('"code":');

  return {
    message:
      cleaned && !looksLikeRawJson && cleaned.length <= 220
        ? cleaned
        : 'Unable to reach the cloud model right now. Tap Retry or switch to Offline mode.',
    isQuotaError: false,
    isTransientError,
    ...(isTransientError ? { statusCode: 503 } : {}),
  };
}
