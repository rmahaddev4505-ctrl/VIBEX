import type { ChatStyle, OnlineModelChoice, ReasoningTier } from '../types.js';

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

const TOOL_VERIFIER_PATTERN =
  /\b(qubit|qutrit|hadamard|cnot|toffoli|fredkin|bloch|bell\s+state|bell\s+inequalit|chsh|tsirelson|ghz|eigenvalue|eigenvector|determinant|commutator|anticommutator|matrix|matrices|density\s+matrix|partial\s+trace|entanglement\s+entropy|integral|integrate|derivative|differentiate|calculus|plot|graph|qiskit|cirq|qalr|vcar|truth\s+table|tautology|contradiction|syllogism|propositional|bayes|bayesian|posterior\s+probability|combinatorics|permutation|combination|modular|congruence|quadratic|solve\s+for|equation)\b/i;

const SYMBOLIC_TOOL_PATTERN =
  /\[\s*\[|\d+\s*[cp]\s*\d+|x\^2|d\/dx|∫|∑|∀|∃|⇒|⇔|↔|∧|∨|¬|⊕|->|<->|\bmod\b|\b(?:sin|cos|tan|log|ln|sqrt)\s*\(|\bh\s*\(\s*q\d|\b(?:if\s+all|suppose\s+that|assume\s+that|must\s+be\s+true|cannot\s+be\s+true|what\s+is\s+the\s+probability|verify\s+whether|step\s+by\s+step)\b/i;

const DEEP_REASONING_PATTERN =
  /\b(quantum|epr|grover|shor|deutsch|jozsa|bernstein|vazirani|teleportation|superdense|qpe|phase\s+estimation|vqe|qaoa|hhl|hilbert|tensor\s+product|kronecker|schmidt|kraus|lindblad|decoherence|stabilizer|surface\s+code|steane|toric\s+code|error\s+correction|qec|fault[- ]tolerant|clifford|magic\s+state|bb84|e91|no[- ]cloning|heisenberg|uncertainty|ml-kem|ml-dsa|aes-256|sqlcipher|schrodinger|schr[oö]dinger|dirac|bra[- ]ket|hamiltonian|lagrangian|fourier|qft|trotter|adiabatic|logic|logical|satisfiab|predicate|boolean|modus\s+ponens|modus\s+tollens|contrapositive|deduce|deduction|inductive|induction|paradox|knights?|knaves?|riddle|puzzle|fallacy|necessary\s+and\s+sufficient|if\s+and\s+only\s+if|iff|quantifier|counterexample|bijection|injective|surjective|pigeonhole|invariant|game\s+theory|nash|minimax|conditional\s+probability|probability|markov|expected\s+value|variance|distribution|recurrence|algorithm|complexity|big[- ]o|np[- ]complete|graph\s+theory|dijkstra|dynamic\s+programming|fermat|euler|diophantine|theorem|proof|prove|derive|derivation|differential|polynomial|entropy|unitary|hermitian|pauli|architect|distributed|cryptograph|zero[- ]knowledge|complexity\s+class|asymptotic|algebra|calculus|inequality|absolute\s+value|logarithm|exponential|trigonometr|system\s+of\s+equations|linear\s+system|factor(?:ize|ing)?|simplify|convergence|summation|vector|dot\s+product|cross\s+product|geometry|prime|divisible|remainder|gcd|lcm|modulus|modulo|congruent|cipher|encrypt|decrypt|complex\s+number|solve)\b|\|[^|\n]*[xt][^|\n]*\|/i;

const EVERYDAY_PLANNING_OR_WRITING_PATTERN =
  /\b(write\s+(?:an?|my|me)|draft\s+(?:an?|my|me)|plan\s+(?:a|my|an)|itinerary|meal\s+plan|workout\s+plan|study\s+(?:plan|schedule)|resume|cover\s+letter|email\s+to|pros\s+and\s+cons|compare\s+.+\s+(?:vs|versus|and)|debug|refactor|build\s+a|career\s+advice|budget\s+plan|recipe\s+for|essay|speech|letter\s+to|explain|how\s+does|why\s+does|summarize|analyze)\b/i;

const HIGH_LEVEL_LENGTH_THRESHOLD = 240;

/**
 * Decides which free-tier Gemini model and reasoning configuration should handle
 * an incoming online turn, honoring explicit model picks or smart auto-routing
 * while keeping tool declarations scoped to queries that benefit from verification.
 */
export function selectOnlineRoute(input: RouteInput): RouteDecision {
  const prompt = input.latestPrompt.trim();
  const preferred = input.preferredModel ?? 'auto';
  const needsVerifierTool =
    TOOL_VERIFIER_PATTERN.test(prompt) || SYMBOLIC_TOOL_PATTERN.test(prompt);
  const isHighLevelReasoning =
    needsVerifierTool ||
    DEEP_REASONING_PATTERN.test(prompt) ||
    prompt.length >= HIGH_LEVEL_LENGTH_THRESHOLD;
  const isNuancedEveryday =
    !isHighLevelReasoning && EVERYDAY_PLANNING_OR_WRITING_PATTERN.test(prompt);

  // Explicit image vision always routes to Gemini 4 Hydrogen
  if (input.hasImage) {
    const tier: ReasoningTier =
      preferred === 'hydrogen-xhigh'
        ? 'XHIGH'
        : input.requestedReasoning === 'LOW'
          ? 'MEDIUM'
          : input.requestedReasoning;
    return {
      model: 'gemini-4-hydrogen',
      useTools: needsVerifierTool,
      useSearch: input.enableSearch,
      thinkingTier: tier,
      includeThoughts: tier === 'HIGH' || tier === 'XHIGH',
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
      useTools: needsVerifierTool,
      useSearch: input.enableSearch,
      thinkingTier: tier,
      includeThoughts: needsVerifierTool || tier === 'HIGH',
      displayLabel: input.enableSearch ? 'Gemini 4 Hydrogen (Search)' : 'Gemini 4 Hydrogen',
      reason: 'Gemini 4 Hydrogen explicitly selected.',
    };
  }

  // Explicit Gemini 3.5 Flash Lite (Instant)
  if (preferred === 'flash-lite' && !input.enableSearch) {
    return {
      model: 'gemini-3.5-flash-lite',
      useTools: needsVerifierTool,
      useSearch: false,
      thinkingTier: needsVerifierTool ? 'LOW' : 'MINIMAL',
      includeThoughts: false,
      displayLabel: 'Gemini 3.5 Flash Lite',
      reason: 'Instant Flash Lite mode explicitly selected.',
    };
  }

  // Smart Auto Router — Verifier Tools, High-Level STEM / Logic / Algorithms, or Web Search
  if (isHighLevelReasoning || input.enableSearch) {
    const effectiveTier: ReasoningTier = needsVerifierTool
      ? input.requestedReasoning === 'LOW'
        ? 'MEDIUM'
        : input.requestedReasoning
      : input.requestedReasoning === 'HIGH'
        ? 'HIGH'
        : 'MEDIUM';
    const showThoughts = needsVerifierTool || effectiveTier === 'HIGH';
    return {
      model: 'gemini-4-hydrogen',
      useTools: needsVerifierTool,
      useSearch: input.enableSearch,
      thinkingTier: effectiveTier,
      includeThoughts: showThoughts,
      displayLabel: input.enableSearch
        ? 'Gemini 4 Hydrogen (Search)'
        : `Gemini 4 Hydrogen (${effectiveTier})`,
      reason: input.enableSearch
        ? 'Live Web Search grounding enabled.'
        : needsVerifierTool
          ? 'Deterministic math, logic, QALR/VCAR, or quantum verification selected.'
          : 'High-level technical, algorithmic, or analytical reasoning routed to Gemini 4 Hydrogen.',
    };
  }

  // Smart Auto Router — Nuanced everyday writing, planning, comparisons, recipes, or explanations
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
    lower.includes('timed out') ||
    lower.includes('timeout') ||
    lower.includes('aborted') ||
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
  const isRawAbortMessage =
    cleaned.toLowerCase() === 'this operation was aborted' ||
    cleaned.toLowerCase() === 'the operation was aborted' ||
    cleaned.toLowerCase() === 'aborterror';
  const looksLikeRawJson = cleaned.startsWith('{') || cleaned.startsWith('[') || cleaned.includes('"code":');

  return {
    message:
      cleaned && !looksLikeRawJson && !isRawAbortMessage && cleaned.length <= 220
        ? cleaned
        : isTransientError
          ? 'Cloud model is temporarily busy or timed out. Tap Retry or switch to Offline mode.'
          : 'Unable to reach the cloud model right now. Tap Retry or switch to Offline mode.',
    isQuotaError: false,
    isTransientError,
    ...(isTransientError ? { statusCode: lower.includes('504') || lower.includes('timed out') || lower.includes('aborted') ? 504 : 503 } : {}),
  };
}
