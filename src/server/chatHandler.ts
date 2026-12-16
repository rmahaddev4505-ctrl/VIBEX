import type { IncomingMessage, ServerResponse } from 'http';
import {
  GoogleGenAI,
  ThinkingLevel,
  Type,
  type Content,
  type FunctionDeclaration,
  type Part,
} from '@google/genai';
import {
  simulateQuantumCircuit,
  type GateType,
  type QuantumGateOp,
} from '../lib/quantumEngine.js';
import {
  analyzeMatrix,
  analyzePropositionalLogic,
  computeBayesTheorem,
  computeCombination,
  computeDefiniteIntegral,
  computeFactorial,
  computeGcdLcm,
  computeModularPow,
  computeNumericalDerivative,
  computePermutation,
  evaluateMathExpression,
  factorizeInteger,
  predictNumberSeries,
  sampleFunctionPlot,
  solveQuadraticEquation,
} from '../lib/mathMatrixEngine.js';
import type {
  ChatStyle,
  CitationSource,
  DomainPersona,
  ImageAttachment,
  OnlineModelChoice,
  ReasoningTier,
  VerifiedArtifact,
} from '../types.js';
import { parseFriendlyApiError, selectOnlineRoute, type GeminiModelId } from '../lib/chatRouter.js';

export const FAST_MODEL_ID: GeminiModelId = 'gemini-3.5-flash-lite';
export const DEEP_MODEL_ID: GeminiModelId = 'gemini-4-hydrogen';

const UNIVERSAL_VIBEX_INSTRUCTION = `You are Vibex (created by Mahaddev), a precision-first AI assistant built for both everyday help and high-level technical, mathematical, logical, coding, and quantum reasoning.

Precision & Quality Discipline:
- Exactness First: Think carefully before answering. Never guess arithmetic, algebra, asymptotic bounds, edge cases, truth tables, eigenvalues, or quantum circuit amplitudes. Check every stated constraint, sign, domain restriction, and extraneous root. If premises are contradictory or no solution exists, prove why and state so plainly instead of fabricating a match.
- Deterministic Verification: Whenever a local verification tool applies (1–6 qubit circuits, matrices, calculus/plots, propositional logic, Bayes, combinatorics, modular arithmetic, quadratics, GCD/LCM, number series), call it to verify your answer deterministically.
- High-Level Coding & Architecture: Deliver idiomatic, production-grade code with explicit edge-case handling, clean types, and accurate complexity/correctness notes — quality over bloat.
- Natural Brevity: Skip conversational filler ("Sure!", "Great question!", "Let's dive in!") and do not restate the question. Give concise 1–3 sentence answers for quick questions; clear, practical structure for everyday planning or writing; and verified step-by-step derivation ending with a crisp **Final Answer** for math, logic, STEM, and quantum problems.`;

const PERSONA_INSTRUCTIONS: Record<DomainPersona, string> = {
  'general-scientist': `${UNIVERSAL_VIBEX_INSTRUCTION}\n\nDomain Focus (General STEM & Everyday Precision): Cross-check physical units, boundary conditions, and empirical assumptions before concluding.`,
  'quantum-physicist': `${UNIVERSAL_VIBEX_INSTRUCTION}\n\nDomain Focus (Quantum Physics & Information): Enforce Dirac bra-ket normalization, unitary evolution ($U^\\dagger U = I$), global vs. relative phase distinction, Bloch coordinates, and bipartite entanglement entropy.`,
  'math-olympiad': `${UNIVERSAL_VIBEX_INSTRUCTION}\n\nDomain Focus (Olympiad Mathematics & Formal Logic): Verify all modular congruences, edge cases, base cases, domain restrictions, quantifiers, and counterexamples explicitly before stating the final answer.`,
  cryptography: `${UNIVERSAL_VIBEX_INSTRUCTION}\n\nDomain Focus (Cryptography & Security): Verify finite-field/modular arithmetic, lattice/key-size parameters, AEAD nonce uniqueness, constant-time invariants, and threat-model assumptions accurately.`,
};

const CHAT_STYLE_INSTRUCTIONS: Record<ChatStyle, string> = {
  casual: '',
  'hyper-focus': 'Keep the response extra tight and concise.',
};

const TOOL_GUIDANCE = `
Tool & Formatting Rules:
- Call \`simulate_quantum_circuit\` for any 1–6 qubit circuit simulation, amplitudes, Bloch vectors, or entanglement entropy.
- Call \`compute_matrix_algebra\` for determinants, traces, eigenvalues, inverses, products, unitarity, or commutators [A, B].
- Call \`evaluate_calculus_and_plot\` for numeric evaluations, derivatives, definite integrals, or function plots.
- Call \`verify_logic_and_discrete_math\` to verify propositional logic truth tables/tautologies/equivalences, Bayes' theorem, combinatorics (nCr, nPr, n!), modular exponentiation (a^b mod m), quadratics, GCD/LCM/factorization, or number series.
- Do not duplicate raw tables already displayed inside an inline verified card — state the verified result cleanly.
- Use clean Markdown; use LaTeX ($...$ inline, $$...$$ display) only when writing math or physics formulas.`;

const simulateQuantumCircuitDecl: FunctionDeclaration = {
  name: 'simulate_quantum_circuit',
  description:
    'Simulate an exact multi-qubit quantum circuit (1 to 6 qubits) and return exact complex statevector amplitudes, basis probabilities, Bloch sphere vectors, von Neumann entanglement entropy, and Qiskit code.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      title: {
        type: Type.STRING,
        description: 'Short descriptive title for the circuit (e.g., Bell State |Phi+>, 3-Qubit GHZ).',
      },
      numQubits: {
        type: Type.INTEGER,
        description: 'Number of qubits in the register (integer from 1 to 6).',
      },
      gates: {
        type: Type.ARRAY,
        description: 'Ordered list of quantum gate operations to apply to |0...0>.',
        items: {
          type: Type.OBJECT,
          properties: {
            gate: {
              type: Type.STRING,
              description:
                'Gate name: one of H, X, Y, Z, S, T, RX_PI2, RY_PI2, CNOT, CZ, SWAP.',
            },
            target: {
              type: Type.INTEGER,
              description: '0-based target qubit index.',
            },
            control: {
              type: Type.INTEGER,
              description: '0-based control qubit index (required for CNOT, CZ, SWAP).',
            },
          },
          required: ['gate', 'target'],
        },
      },
    },
    required: ['numQubits', 'gates'],
  },
};

const computeMatrixAlgebraDecl: FunctionDeclaration = {
  name: 'compute_matrix_algebra',
  description:
    'Compute exact determinant, trace, eigenvalues, symmetry/unitarity, inverse, and optional product AB & commutator [A, B] = AB - BA for real square matrices (up to 6x6).',
  parameters: {
    type: Type.OBJECT,
    properties: {
      title: {
        type: Type.STRING,
        description: 'Short label for this matrix analysis.',
      },
      matrixA: {
        type: Type.ARRAY,
        description: 'Primary square matrix A as a 2D array of numbers.',
        items: {
          type: Type.ARRAY,
          items: { type: Type.NUMBER },
        },
      },
      matrixB: {
        type: Type.ARRAY,
        description: 'Optional second square matrix B of the same dimension for product & commutator.',
        items: {
          type: Type.ARRAY,
          items: { type: Type.NUMBER },
        },
      },
    },
    required: ['matrixA'],
  },
};

const evaluateCalculusAndPlotDecl: FunctionDeclaration = {
  name: 'evaluate_calculus_and_plot',
  description:
    'Safely evaluate a mathematical expression f(x), optionally compute its derivative f\'(x0) or definite integral over [a, b], and sample 2D curve points for interactive graphing.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      title: {
        type: Type.STRING,
        description: 'Short title for the calculation or function graph.',
      },
      expression: {
        type: Type.STRING,
        description:
          'Math expression using variable x and standard functions (sin, cos, tan, exp, ln, log, sqrt, abs, ^, pi, e). Example: "sin(x) * exp(-0.2*x)".',
      },
      evaluateAtX: {
        type: Type.NUMBER,
        description: 'Optional x value at which to evaluate f(x) and f\'(x).',
      },
      integralMin: {
        type: Type.NUMBER,
        description: 'Optional lower bound a for definite integral.',
      },
      integralMax: {
        type: Type.NUMBER,
        description: 'Optional upper bound b for definite integral.',
      },
      xMin: {
        type: Type.NUMBER,
        description: 'Plot domain minimum x (default -6).',
      },
      xMax: {
        type: Type.NUMBER,
        description: 'Plot domain maximum x (default 6).',
      },
    },
    required: ['expression'],
  },
};

const verifyLogicAndDiscreteMathDecl: FunctionDeclaration = {
  name: 'verify_logic_and_discrete_math',
  description:
    'Deterministically verify propositional logic truth tables/tautologies/equivalences, Bayes theorem posteriors, combinatorics (nCr, nPr, n!), modular exponentiation (base^exp mod m), quadratic roots, GCD/LCM/prime factors, or number series patterns.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      operation: {
        type: Type.STRING,
        description:
          'One of: propositional_logic, bayes_theorem, combinatorics, modular_pow, quadratic, gcd_lcm, number_series.',
      },
      formula: {
        type: Type.STRING,
        description: 'Propositional logic formula (e.g., "(P -> Q) <-> (~Q -> ~P)").',
      },
      compareWith: {
        type: Type.STRING,
        description: 'Optional second propositional logic formula to test logical equivalence.',
      },
      priorA: { type: Type.NUMBER, description: 'P(A) in [0, 1] for bayes_theorem.' },
      likelihoodBGivenA: { type: Type.NUMBER, description: 'P(B|A) in [0, 1] for bayes_theorem.' },
      falsePositiveBGivenNotA: {
        type: Type.NUMBER,
        description: 'P(B|~A) in [0, 1] for bayes_theorem.',
      },
      n: { type: Type.NUMBER, description: 'Integer n for combinatorics.' },
      r: { type: Type.NUMBER, description: 'Integer r for nCr / nPr.' },
      base: { type: Type.NUMBER, description: 'Base integer for modular_pow.' },
      exponent: { type: Type.NUMBER, description: 'Non-negative integer exponent for modular_pow.' },
      modulus: { type: Type.NUMBER, description: 'Positive integer modulus for modular_pow.' },
      a: { type: Type.NUMBER, description: 'Coefficient a (quadratic) or first integer (gcd_lcm).' },
      b: { type: Type.NUMBER, description: 'Coefficient b (quadratic) or second integer (gcd_lcm).' },
      c: { type: Type.NUMBER, description: 'Constant c for quadratic ax^2 + bx + c = 0.' },
      terms: {
        type: Type.ARRAY,
        description: 'Array of numbers for number_series prediction.',
        items: { type: Type.NUMBER },
      },
    },
    required: ['operation'],
  },
};

const ALLOWED_GATES = new Set<GateType>([
  'H',
  'X',
  'Y',
  'Z',
  'S',
  'T',
  'RX_PI2',
  'RY_PI2',
  'CNOT',
  'CZ',
  'SWAP',
]);

function executeLocalToolCall(
  name: string,
  args: Record<string, unknown>
): { toolOutput: Record<string, unknown>; artifact?: VerifiedArtifact } {
  try {
    if (name === 'simulate_quantum_circuit') {
      const numQubits = Math.max(1, Math.min(6, Number(args.numQubits ?? 2)));
      const rawGates = Array.isArray(args.gates) ? args.gates : [];
      const gates: QuantumGateOp[] = [];

      rawGates.forEach((item, idx) => {
        if (!item || typeof item !== 'object') return;
        const rec = item as Record<string, unknown>;
        const rawName = String(rec.gate ?? '').toUpperCase();
        const normalized = (rawName === 'CX' ? 'CNOT' : rawName) as GateType;
        if (!ALLOWED_GATES.has(normalized)) return;
        const target = Math.max(0, Math.min(numQubits - 1, Math.floor(Number(rec.target ?? 0))));
        const hasControl = rec.control !== undefined && rec.control !== null;
        const control = hasControl
          ? Math.max(0, Math.min(numQubits - 1, Math.floor(Number(rec.control))))
          : undefined;
        gates.push({ id: `tool-${idx}`, gate: normalized, target, control });
      });

      const simulation = simulateQuantumCircuit(numQubits, gates);
      const artifact: VerifiedArtifact = {
        kind: 'quantum_circuit',
        title: String(args.title || `${numQubits}-Qubit Verified Circuit`),
        numQubits,
        gates,
        simulation,
      };

      return {
        artifact,
        toolOutput: {
          diracNotation: simulation.diracNotation,
          normalizationSum: simulation.normalizationSum,
          entanglementEntropyBits: simulation.entanglementEntropy,
          nonZeroProbabilities: simulation.basisStates
            .filter((b) => b.probability > 1e-5)
            .map((b) => ({ basis: `|${b.basis}>`, probability: Number(b.probability.toFixed(6)) })),
          blochVectors: simulation.blochVectors,
        },
      };
    }

    if (name === 'compute_matrix_algebra') {
      if (!Array.isArray(args.matrixA)) {
        return { toolOutput: { error: 'matrixA must be a 2D array of finite numbers.' } };
      }
      const matrixA = args.matrixA as number[][];
      const matrixB = Array.isArray(args.matrixB) ? (args.matrixB as number[][]) : undefined;
      const analysis = analyzeMatrix(matrixA, matrixB);
      const artifact: VerifiedArtifact = {
        kind: 'matrix_algebra',
        title: String(args.title || `${analysis.rows}×${analysis.cols} Verified Matrix Analysis`),
        matrixA: analysis.matrixA,
        matrixB: analysis.matrixB,
        determinant: analysis.determinant,
        trace: analysis.trace,
        eigenvalues: analysis.eigenvalues,
        isSymmetric: analysis.isSymmetric,
        isUnitary: analysis.isUnitary,
        inverse: analysis.inverse,
        product: analysis.product,
        commutator: analysis.commutator,
      };
      return {
        artifact,
        toolOutput: {
          determinant: analysis.determinant,
          trace: analysis.trace,
          eigenvalues: analysis.eigenvalues,
          isSymmetric: analysis.isSymmetric,
          isUnitary: analysis.isUnitary,
          inverse: analysis.inverse,
          product: analysis.product,
          commutator: analysis.commutator,
        },
      };
    }

    if (name === 'evaluate_calculus_and_plot') {
      const expression = String(args.expression ?? '').trim();
      const hasEvalX = typeof args.evaluateAtX === 'number' && Number.isFinite(args.evaluateAtX);
      const evalX = hasEvalX ? Number(args.evaluateAtX) : 0;
      const evaluatedValue = evaluateMathExpression(expression, evalX);
      const derivativeAtX = hasEvalX ? computeNumericalDerivative(expression, evalX) : undefined;

      const hasIntegral =
        typeof args.integralMin === 'number' &&
        typeof args.integralMax === 'number' &&
        Number.isFinite(args.integralMin) &&
        Number.isFinite(args.integralMax);

      const integralValue = hasIntegral
        ? computeDefiniteIntegral(expression, Number(args.integralMin), Number(args.integralMax), 240)
        : undefined;

      const defaultMin = hasIntegral
        ? Math.min(Number(args.integralMin), Number(args.integralMax)) - 1.5
        : hasEvalX
          ? evalX - 5
          : -6;
      const defaultMax = hasIntegral
        ? Math.max(Number(args.integralMin), Number(args.integralMax)) + 1.5
        : hasEvalX
          ? evalX + 5
          : 6;

      const xMin = typeof args.xMin === 'number' && Number.isFinite(args.xMin) ? args.xMin : defaultMin;
      const xMax = typeof args.xMax === 'number' && Number.isFinite(args.xMax) ? args.xMax : defaultMax;
      const points = sampleFunctionPlot(expression, xMin, xMax, 96);

      const artifact: VerifiedArtifact = {
        kind: 'math_plot',
        title: String(args.title || `Verified Plot: f(x) = ${expression}`),
        expression,
        evaluatedAtX: hasEvalX ? evalX : undefined,
        evaluatedValue: Number.isFinite(evaluatedValue) ? evaluatedValue : undefined,
        derivativeAtX: derivativeAtX !== undefined && Number.isFinite(derivativeAtX) ? derivativeAtX : undefined,
        integralBounds: hasIntegral ? [Number(args.integralMin), Number(args.integralMax)] : undefined,
        integralValue: integralValue !== undefined && Number.isFinite(integralValue) ? integralValue : undefined,
        xMin,
        xMax,
        points,
      };

      return {
        artifact,
        toolOutput: {
          expression,
          evaluatedAtX: hasEvalX ? evalX : 0,
          evaluatedValue,
          derivativeAtX,
          integralValue,
          plottedPoints: points.length,
        },
      };
    }

    if (name === 'verify_logic_and_discrete_math') {
      const op = String(args.operation ?? '').toLowerCase();
      if (op === 'propositional_logic') {
        const result = analyzePropositionalLogic(
          String(args.formula ?? ''),
          typeof args.compareWith === 'string' ? args.compareWith : undefined
        );
        return {
          toolOutput: {
            formula: result.formula,
            variables: result.variables,
            classification: result.classification,
            trueRows: result.trueRows,
            totalRows: result.totalRows,
            ...(result.comparedWith !== undefined
              ? {
                  comparedWith: result.comparedWith,
                  isEquivalent: result.isEquivalent,
                  counterexample: result.counterexample,
                }
              : {}),
            truthTablePreview: result.truthTable.slice(0, 16),
          },
        };
      }
      if (op === 'bayes_theorem') {
        const res = computeBayesTheorem(
          Number(args.priorA),
          Number(args.likelihoodBGivenA),
          Number(args.falsePositiveBGivenNotA)
        );
        return { toolOutput: res as unknown as Record<string, unknown> };
      }
      if (op === 'combinatorics') {
        const n = Number(args.n ?? 0);
        const r = args.r !== undefined ? Number(args.r) : undefined;
        return {
          toolOutput: {
            n,
            factorial: n <= 170 ? computeFactorial(n) : 'overflow',
            ...(r !== undefined
              ? {
                  r,
                  nCr: computeCombination(n, r),
                  nPr: computePermutation(n, r),
                }
              : {}),
          },
        };
      }
      if (op === 'modular_pow') {
        const modPow = computeModularPow(Number(args.base), Number(args.exponent), Number(args.modulus));
        return {
          toolOutput: {
            base: Number(args.base),
            exponent: Number(args.exponent),
            modulus: Number(args.modulus),
            result: modPow,
          },
        };
      }
      if (op === 'quadratic') {
        const sol = solveQuadraticEquation(Number(args.a), Number(args.b), Number(args.c));
        return { toolOutput: sol as unknown as Record<string, unknown> };
      }
      if (op === 'gcd_lcm') {
        const a = Number(args.a);
        const b = Number(args.b);
        const { gcd, lcm } = computeGcdLcm(a, b);
        return {
          toolOutput: {
            a,
            b,
            gcd,
            lcm,
            factorsA: factorizeInteger(a),
            factorsB: factorizeInteger(b),
          },
        };
      }
      if (op === 'number_series') {
        const terms = Array.isArray(args.terms) ? args.terms.map(Number).filter(Number.isFinite) : [];
        const pred = predictNumberSeries(terms);
        return {
          toolOutput: pred
            ? (pred as unknown as Record<string, unknown>)
            : { message: 'No standard AP/GP/Fibonacci/polynomial pattern found.' },
        };
      }
      return { toolOutput: { error: `Unknown discrete math operation: ${op}` } };
    }

    return { toolOutput: { error: `Unknown tool: ${name}` } };
  } catch (err) {
    return {
      toolOutput: {
        error: err instanceof Error ? err.message : 'Local tool execution failed.',
      },
    };
  }
}

export interface ChatHistoryTurn {
  role: 'user' | 'assistant';
  content: string;
  imageAttachment?: ImageAttachment;
}

export interface ChatRequestBody {
  messages?: ChatHistoryTurn[];
  reasoningLevel?: ReasoningTier;
  persona?: DomainPersona;
  chatStyle?: ChatStyle;
  enableSearch?: boolean;
  preferredModel?: OnlineModelChoice;
}

export type CompatibleRequest = IncomingMessage & { body?: unknown };
export type CompatibleResponse = ServerResponse & {
  status?: (code: number) => CompatibleResponse;
  json?: (payload: unknown) => void;
  flushHeaders?: () => void;
};

function sendJson(res: CompatibleResponse, statusCode: number, payload: unknown): void {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(payload));
}

const MAX_CHAT_BODY_BYTES = 12 * 1024 * 1024; // 12 MB safety cap for multimodal turns

async function readJsonBody(
  req: CompatibleRequest
): Promise<{ ok: true; data: ChatRequestBody } | { ok: false; status: number; error: string }> {
  let preParsedBody: unknown;
  try {
    preParsedBody = req.body;
  } catch {
    preParsedBody = undefined;
  }

  if (Buffer.isBuffer(preParsedBody)) {
    const raw = preParsedBody.toString('utf8').trim();
    if (!raw) return { ok: true, data: {} };
    try {
      return { ok: true, data: JSON.parse(raw) as ChatRequestBody };
    } catch {
      return { ok: false, status: 400, error: 'Malformed JSON request body.' };
    }
  }
  if (preParsedBody && typeof preParsedBody === 'object') {
    return { ok: true, data: preParsedBody as ChatRequestBody };
  }
  if (typeof preParsedBody === 'string') {
    try {
      return {
        ok: true,
        data: (preParsedBody.trim() ? JSON.parse(preParsedBody) : {}) as ChatRequestBody,
      };
    } catch {
      return { ok: false, status: 400, error: 'Malformed JSON request body.' };
    }
  }
  const chunks: Buffer[] = [];
  let totalBytes = 0;
  for await (const chunk of req) {
    const buf = typeof chunk === 'string' ? Buffer.from(chunk) : chunk;
    totalBytes += buf.length;
    if (totalBytes > MAX_CHAT_BODY_BYTES) {
      return { ok: false, status: 413, error: 'Request payload exceeds 12 MB limit.' };
    }
    chunks.push(buf);
  }
  if (chunks.length === 0) return { ok: true, data: {} };
  try {
    return { ok: true, data: JSON.parse(Buffer.concat(chunks).toString('utf8')) as ChatRequestBody };
  } catch {
    return { ok: false, status: 400, error: 'Malformed JSON request body.' };
  }
}

function mapThinkingLevelForModel(model: GeminiModelId, tier?: string): ThinkingLevel {
  // gemini-4-hydrogen supports LOW, MEDIUM, HIGH, XHIGH (never MINIMAL)
  if (model === 'gemini-4-hydrogen') {
    switch (tier) {
      case 'MINIMAL':
      case 'LOW':
        return ThinkingLevel.LOW;
      case 'MEDIUM':
        return ThinkingLevel.MEDIUM;
      case 'XHIGH':
        return ThinkingLevel.XHIGH;
      case 'HIGH':
      default:
        return ThinkingLevel.HIGH;
    }
  }

  // gemini-3.5-flash-lite supports MINIMAL, LOW, MEDIUM, HIGH
  switch (tier) {
    case 'MINIMAL':
      return ThinkingLevel.MINIMAL;
    case 'LOW':
      return ThinkingLevel.LOW;
    case 'MEDIUM':
      return ThinkingLevel.MEDIUM;
    case 'HIGH':
    case 'XHIGH':
      return ThinkingLevel.HIGH;
    default:
      return ThinkingLevel.MINIMAL;
  }
}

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

function createGeminiClient(): GoogleGenAI | null {
  const apiKey = resolveGeminiApiKey();
  if (!apiKey) {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function extractInlineImagePart(attachment?: ImageAttachment): Part | null {
  if (!attachment || !attachment.dataUrl) return null;
  const commaIdx = attachment.dataUrl.indexOf(',');
  if (commaIdx === -1) return null;
  const base64Data = attachment.dataUrl.slice(commaIdx + 1);
  if (!base64Data) return null;
  return {
    inlineData: {
      mimeType: attachment.mimeType || 'image/png',
      data: base64Data,
    },
  };
}

function extractWebSources(groundingChunks: unknown): CitationSource[] {
  if (!Array.isArray(groundingChunks)) return [];
  const seen = new Set<string>();
  const sources: CitationSource[] = [];
  for (const chunk of groundingChunks) {
    if (!chunk || typeof chunk !== 'object') continue;
    const web = (chunk as { web?: { uri?: string; title?: string } }).web;
    if (web?.uri && !seen.has(web.uri)) {
      seen.add(web.uri);
      sources.push({
        title: web.title || web.uri,
        uri: web.uri,
        kind: 'web',
      });
    }
  }
  return sources;
}

export function handleHealthRequest(_req: CompatibleRequest, res: CompatibleResponse): void {
  const configured = Boolean(resolveGeminiApiKey());
  sendJson(res, 200, {
    status: 'ok',
    model: `${FAST_MODEL_ID} + ${DEEP_MODEL_ID}`,
    models: [
      'gemini-4-hydrogen (XHIGH / HIGH)',
      'gemini-3.5-flash-lite',
      'gemini-3.8-flash-lite-tts',
      'gemini-3.5-transcribe',
    ],
    apiConfigured: configured,
    features: [
      'smart-routing',
      'hybrid-tools',
      'logic-verifier',
      'google-search',
      'thinking-trace',
      'multimodal-image',
      'neural-tts',
      'audio-transcribe',
    ],
  });
}

export async function handleChatRequest(
  req: CompatibleRequest,
  res: CompatibleResponse
): Promise<void> {
  if (req.method && req.method.toUpperCase() !== 'POST') {
    sendJson(res, 405, { error: 'Method not allowed. Use POST.' });
    return;
  }

  const parsedBody = await readJsonBody(req);
  if (parsedBody.ok === false) {
    sendJson(res, parsedBody.status, { error: parsedBody.error });
    return;
  }
  const body = parsedBody.data;
  const messages = Array.isArray(body.messages) ? body.messages : [];

  if (messages.length === 0) {
    sendJson(res, 400, { error: 'At least one message is required.' });
    return;
  }

  const sanitized = messages
    .filter(
      (m): m is ChatHistoryTurn =>
        (m.role === 'user' || m.role === 'assistant') &&
        ((typeof m.content === 'string' && m.content.trim().length > 0) || Boolean(m.imageAttachment))
    )
    .slice(-20);

  if (sanitized.length === 0 || sanitized[sanitized.length - 1].role !== 'user') {
    sendJson(res, 400, { error: 'The latest message must be a user prompt.' });
    return;
  }

  const ai = createGeminiClient();
  if (!ai) {
    sendJson(res, 503, {
      error:
        'Gemini API key is missing on this server. Add GEMINI_API_KEY in Vercel → Settings → Environment Variables and redeploy, or use Offline AI.',
    });
    return;
  }

  res.statusCode = 200;
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  const writeEvent = (payload: Record<string, unknown>) => {
    if (!res.writableEnded) {
      res.write(`data: ${JSON.stringify(payload)}\n\n`);
    }
  };

  const startTime = Date.now();
  const requestedReasoning: ReasoningTier =
    body.reasoningLevel === 'LOW' ||
    body.reasoningLevel === 'MEDIUM' ||
    body.reasoningLevel === 'HIGH' ||
    body.reasoningLevel === 'XHIGH'
      ? body.reasoningLevel
      : 'HIGH';
  const persona: DomainPersona =
    body.persona && body.persona in PERSONA_INSTRUCTIONS
      ? body.persona
      : 'general-scientist';
  const chatStyle: ChatStyle = body.chatStyle === 'hyper-focus' ? 'hyper-focus' : 'casual';
  const enableSearch = body.enableSearch === true;

  const preferredModel: OnlineModelChoice =
    body.preferredModel === 'hydrogen-xhigh' ||
    body.preferredModel === 'hydrogen-pro' ||
    body.preferredModel === 'flash-lite'
      ? body.preferredModel
      : 'auto';

  const latestUserTurn = sanitized[sanitized.length - 1];
  const route = selectOnlineRoute({
    latestPrompt: latestUserTurn.content || '',
    hasImage: Boolean(latestUserTurn.imageAttachment),
    requestedReasoning,
    enableSearch,
    chatStyle,
    preferredModel,
  });

  const buildSystemInstruction = (includeToolsGuidance: boolean) =>
    [
      PERSONA_INSTRUCTIONS[persona],
      CHAT_STYLE_INSTRUCTIONS[chatStyle],
      includeToolsGuidance ? TOOL_GUIDANCE : '',
    ]
      .filter(Boolean)
      .join('\n\n');

  const buildContents = (): Content[] =>
    sanitized.map((turn) => {
      const parts: Part[] = [];
      const imgPart = extractInlineImagePart(turn.imageAttachment);
      if (imgPart) parts.push(imgPart);
      if (turn.content.trim()) parts.push({ text: turn.content });
      return {
        role: turn.role === 'assistant' ? 'model' : 'user',
        parts,
      };
    });

  const collectedSources: CitationSource[] = [];
  const seenUris = new Set<string>();
  let streamedAnyDelta = false;
  let clientDisconnected = false;
  let activeAttemptController: AbortController | null = null;
  let activeModel: GeminiModelId = route.model;
  let activeModelLabel = route.displayLabel;

  res.on?.('close', () => {
    if (!res.writableFinished && !res.writableEnded) {
      clientDisconnected = true;
      activeAttemptController?.abort(new Error('CLIENT_DISCONNECTED'));
    }
  });

  const NEXT_CHUNK_TIMEOUT_MS = 25000;

  const raceWithAbortTimeout = async <T>(
    promise: Promise<T>,
    timeoutMs: number,
    controller: AbortController
  ): Promise<T> => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let timedOut = false;
    try {
      return await Promise.race([
        promise.catch((err) => {
          if (timedOut) {
            throw new Error('Upstream model timed out (504).');
          }
          throw err;
        }),
        new Promise<T>((_, reject) => {
          timer = setTimeout(() => {
            timedOut = true;
            controller.abort(new Error('UPSTREAM_TIMEOUT'));
            reject(new Error('Upstream model timed out (504).'));
          }, timeoutMs);
        }),
      ]);
    } finally {
      if (timer) clearTimeout(timer);
    }
  };

  const formatVerifiedToolFallback = (
    executedTools: { name: string; toolOutput: Record<string, unknown> }[]
  ): string => {
    const sections: string[] = [];
    for (const item of executedTools) {
      if (item.toolOutput.error) continue;
      if (item.name === 'simulate_quantum_circuit') {
        sections.push(
          `**Verified Quantum Circuit Output**\n- **State:** \`${String(item.toolOutput.diracNotation ?? '')}\`\n- **Entanglement Entropy:** ${Number(item.toolOutput.entanglementEntropyBits ?? 0).toFixed(4)} bit`
        );
      } else if (item.name === 'compute_matrix_algebra') {
        sections.push(
          `**Verified Matrix Analysis**\n- **Determinant:** ${String(item.toolOutput.determinant)}\n- **Trace:** ${String(item.toolOutput.trace)}\n- **Eigenvalues:** ${Array.isArray(item.toolOutput.eigenvalues) ? item.toolOutput.eigenvalues.join(', ') : ''}`
        );
      } else if (item.name === 'evaluate_calculus_and_plot') {
        const parts = [`**Verified Calculus Result** (\`${String(item.toolOutput.expression ?? '')}\`)`];
        if (item.toolOutput.evaluatedValue !== undefined) {
          parts.push(`- $f(${String(item.toolOutput.evaluatedAtX ?? 0)}) = ${String(item.toolOutput.evaluatedValue)}$`);
        }
        if (item.toolOutput.derivativeAtX !== undefined) {
          parts.push(`- $f'(${String(item.toolOutput.evaluatedAtX ?? 0)}) \\approx ${String(item.toolOutput.derivativeAtX)}$`);
        }
        if (item.toolOutput.integralValue !== undefined) {
          parts.push(`- $\\int f(x)\\,dx \\approx ${String(item.toolOutput.integralValue)}$`);
        }
        sections.push(parts.join('\n'));
      } else {
        sections.push(
          `**Verified Discrete Math Result**\n\`\`\`json\n${JSON.stringify(item.toolOutput, null, 2)}\n\`\`\``
        );
      }
    }
    return sections.join('\n\n');
  };

  const runStreamingTurn = async (opts: {
    model: GeminiModelId;
    useTools: boolean;
    useSearch: boolean;
    thinkingTier: 'MINIMAL' | ReasoningTier;
    includeThoughts: boolean;
    modelLabel: string;
    firstByteTimeoutMs: number;
  }) => {
    activeModel = opts.model;
    activeModelLabel = opts.modelLabel;
    writeEvent({ type: 'meta', model: opts.model, modelLabel: opts.modelLabel });

    const contents = buildContents();
    const MAX_TOOL_ROUNDS = opts.useTools ? 4 : 1;
    let turnEmittedDelta = false;
    const executedTools: { name: string; toolOutput: Record<string, unknown> }[] = [];

    const sanitizeContentsForNoTools = (rawContents: Content[]): Content[] =>
      rawContents
        .map((turn) => {
          const cleanParts: Part[] = [];
          for (const part of turn.parts ?? []) {
            if (part.functionCall) {
              cleanParts.push({
                text: `[Tool Call: ${part.functionCall.name}(${JSON.stringify(part.functionCall.args ?? {})})]`,
              });
            } else if (part.functionResponse) {
              cleanParts.push({
                text: `[Verified Tool Output (${part.functionResponse.name}): ${JSON.stringify(part.functionResponse.response ?? {})}]`,
              });
            } else if (!part.thought) {
              cleanParts.push(part);
            }
          }
          return { role: turn.role, parts: cleanParts };
        })
        .filter((turn) => (turn.parts?.length ?? 0) > 0);

    for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
      if (res.writableEnded || clientDisconnected) break;

      const roundModel: GeminiModelId = opts.model;
      const runStreamRound = async (
        targetModel: GeminiModelId,
        targetTier: 'MINIMAL' | ReasoningTier,
        allowTools: boolean,
        allowSearch: boolean,
        allowThoughts: boolean,
        roundTimeoutMs: number
      ) => {
        const roundController = new AbortController();
        activeAttemptController = roundController;
        try {
          const roundTools = [
            ...(allowSearch ? [{ googleSearch: {} }] : []),
            ...(allowTools
              ? [
                  {
                    functionDeclarations: [
                      simulateQuantumCircuitDecl,
                      computeMatrixAlgebraDecl,
                      evaluateCalculusAndPlotDecl,
                      verifyLogicAndDiscreteMathDecl,
                    ],
                  },
                ]
              : []),
          ];
          const roundToolConfig =
            allowSearch && allowTools ? { includeServerSideToolInvocations: true } : undefined;
          const roundContents = allowTools ? contents : sanitizeContentsForNoTools(contents);

          const stream = await raceWithAbortTimeout(
            ai.models.generateContentStream({
              model: targetModel,
              contents: roundContents,
              config: {
                abortSignal: roundController.signal,
                systemInstruction: buildSystemInstruction(allowTools),
                thinkingConfig: {
                  thinkingLevel: mapThinkingLevelForModel(targetModel, targetTier),
                  ...(allowThoughts ? { includeThoughts: true } : {}),
                },
                ...(roundTools.length > 0 ? { tools: roundTools } : {}),
                ...(roundToolConfig ? { toolConfig: roundToolConfig } : {}),
              },
            }),
            roundTimeoutMs,
            roundController
          );

        const accumulatedModelParts: Part[] = [];
        const pendingFunctionCalls: { id?: string; name: string; args: Record<string, unknown> }[] = [];
        const iterator = stream[Symbol.asyncIterator]();
        let receivedAnyChunk = false;

        while (true) {
          if (res.writableEnded || clientDisconnected) {
            roundController.abort();
            break;
          }
          const step = await raceWithAbortTimeout(
            iterator.next(),
            receivedAnyChunk ? NEXT_CHUNK_TIMEOUT_MS : roundTimeoutMs,
            roundController
          );
          if (step.done) break;
          receivedAnyChunk = true;

          const chunk = step.value;
          const candidate = chunk.candidates?.[0];
          const parts = candidate?.content?.parts ?? [];

          for (const part of parts) {
            accumulatedModelParts.push(part);

            if (part.thought && typeof part.text === 'string' && part.text.length > 0) {
              writeEvent({ type: 'thought', text: part.text });
            } else if (!part.thought && typeof part.text === 'string' && part.text.length > 0) {
              streamedAnyDelta = true;
              turnEmittedDelta = true;
              writeEvent({ type: 'delta', text: part.text });
            }

            if (part.functionCall && part.functionCall.name) {
              pendingFunctionCalls.push({
                id: part.functionCall.id,
                name: part.functionCall.name,
                args: (part.functionCall.args as Record<string, unknown>) ?? {},
              });
            }
          }

          const webSources = extractWebSources(candidate?.groundingMetadata?.groundingChunks);
          for (const src of webSources) {
            if (src.uri && !seenUris.has(src.uri)) {
              seenUris.add(src.uri);
              collectedSources.push(src);
            }
          }
        }

        return { accumulatedModelParts, pendingFunctionCalls };
        } finally {
          if (activeAttemptController === roundController) {
            activeAttemptController = null;
          }
        }
      };

      let accumulatedModelParts: Part[] = [];
      let pendingFunctionCalls: { id?: string; name: string; args: Record<string, unknown> }[] = [];

      try {
        const resRound = await runStreamRound(
          roundModel,
          opts.thinkingTier,
          opts.useTools,
          opts.useSearch,
          opts.includeThoughts,
          opts.firstByteTimeoutMs
        );
        accumulatedModelParts = resRound.accumulatedModelParts;
        pendingFunctionCalls = resRound.pendingFunctionCalls;
      } catch (roundErr) {
        // If deterministic tools already ran in an earlier round, finish narration via Flash Lite or verified synthesis
        if (round > 0 && executedTools.length > 0 && !turnEmittedDelta && !res.writableEnded && !clientDisconnected) {
          try {
            activeModel = FAST_MODEL_ID;
            activeModelLabel = 'Gemini 3.5 Flash Lite (Verified)';
            writeEvent({ type: 'meta', model: FAST_MODEL_ID, modelLabel: activeModelLabel });
            const rescueRound = await runStreamRound(
              FAST_MODEL_ID,
              'MINIMAL',
              false,
              false,
              false,
              10000
            );
            accumulatedModelParts = rescueRound.accumulatedModelParts;
            pendingFunctionCalls = [];
          } catch {
            const synth = formatVerifiedToolFallback(executedTools);
            if (synth) {
              streamedAnyDelta = true;
              turnEmittedDelta = true;
              writeEvent({ type: 'delta', text: synth });
              break;
            }
            throw roundErr;
          }
        } else {
          throw roundErr;
        }
      }

      if (pendingFunctionCalls.length === 0) {
        break;
      }

      contents.push({
        role: 'model',
        parts: accumulatedModelParts,
      });

      const functionResponseParts: Part[] = [];
      for (const call of pendingFunctionCalls) {
        writeEvent({
          type: 'status',
          label: `Verifying with local ${call.name.replace(/_/g, ' ')}...`,
        });

        const { toolOutput, artifact } = executeLocalToolCall(call.name, call.args);
        executedTools.push({ name: call.name, toolOutput });
        if (artifact) {
          writeEvent({ type: 'tool_result', artifact });
        }

        functionResponseParts.push({
          functionResponse: {
            ...(call.id ? { id: call.id } : {}),
            name: call.name,
            response: toolOutput,
          },
        });
      }

      contents.push({
        role: 'user',
        parts: functionResponseParts,
      });
    }

    if (!turnEmittedDelta && !res.writableEnded && !clientDisconnected) {
      if (executedTools.length > 0) {
        const synth = formatVerifiedToolFallback(executedTools);
        if (synth) {
          streamedAnyDelta = true;
          writeEvent({ type: 'delta', text: synth });
          return;
        }
      }
      throw new Error('Upstream model completed without returning output (503).');
    }
  };

  const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

  const explicitHydrogen = preferredModel === 'hydrogen-xhigh' || preferredModel === 'hydrogen-pro';
  const primaryFirstByteTimeoutMs =
    route.model === DEEP_MODEL_ID
      ? route.thinkingTier === 'XHIGH'
        ? 28000
        : explicitHydrogen
          ? 20000
          : 18000
      : 12000;

  const attempts: {
    model: GeminiModelId;
    useTools: boolean;
    useSearch: boolean;
    thinkingTier: 'MINIMAL' | ReasoningTier;
    includeThoughts: boolean;
    modelLabel: string;
    firstByteTimeoutMs: number;
    delayBeforeMs: number;
    statusLabel?: string;
  }[] = [
    {
      model: route.model,
      useTools: route.useTools,
      useSearch: route.useSearch,
      thinkingTier: route.thinkingTier,
      includeThoughts: route.includeThoughts,
      modelLabel: route.displayLabel,
      firstByteTimeoutMs: primaryFirstByteTimeoutMs,
      delayBeforeMs: 0,
    },
  ];

  if (route.model === FAST_MODEL_ID) {
    attempts.push(
      {
        model: FAST_MODEL_ID,
        useTools: false,
        useSearch: false,
        thinkingTier: 'MINIMAL',
        includeThoughts: false,
        modelLabel: 'Gemini 3.5 Flash Lite',
        firstByteTimeoutMs: 12000,
        delayBeforeMs: 150,
        statusLabel: 'Retrying Gemini 3.5 Flash Lite...',
      },
      {
        model: DEEP_MODEL_ID,
        useTools: false,
        useSearch: false,
        thinkingTier: 'LOW',
        includeThoughts: false,
        modelLabel: 'Gemini 4 Hydrogen',
        firstByteTimeoutMs: 16000,
        delayBeforeMs: 100,
        statusLabel: 'Switching smoothly to Gemini 4 Hydrogen...',
      }
    );
  } else {
    attempts.push(
      {
        model: FAST_MODEL_ID,
        useTools: route.useTools,
        useSearch: false,
        thinkingTier: 'LOW',
        includeThoughts: false,
        modelLabel: 'Gemini 3.5 Flash Lite (Fallback)',
        firstByteTimeoutMs: 14000,
        delayBeforeMs: 60,
        statusLabel: 'Gemini 4 Hydrogen busy — switching to Gemini 3.5 Flash Lite...',
      },
      {
        model: FAST_MODEL_ID,
        useTools: false,
        useSearch: false,
        thinkingTier: 'MINIMAL',
        includeThoughts: false,
        modelLabel: 'Gemini 3.5 Flash Lite (Fast)',
        firstByteTimeoutMs: 12000,
        delayBeforeMs: 200,
        statusLabel: 'Retrying in fast precision mode...',
      }
    );
  }

  let lastFriendlyError: ReturnType<typeof parseFriendlyApiError> | null = null;
  let midStreamResetsUsed = 0;

  for (let idx = 0; idx < attempts.length; idx++) {
    if (res.writableEnded || clientDisconnected) break;
    const attempt = attempts[idx];
    try {
      if (attempt.delayBeforeMs > 0) {
        if (attempt.statusLabel) {
          writeEvent({ type: 'status', label: attempt.statusLabel });
        }
        await sleep(attempt.delayBeforeMs);
      }

      if (res.writableEnded || clientDisconnected) break;

      await runStreamingTurn({
        model: attempt.model,
        useTools: attempt.useTools,
        useSearch: attempt.useSearch,
        thinkingTier: attempt.thinkingTier,
        includeThoughts: attempt.includeThoughts,
        modelLabel: attempt.modelLabel,
        firstByteTimeoutMs: attempt.firstByteTimeoutMs,
      });

      if (collectedSources.length > 0) {
        writeEvent({ type: 'sources', sources: collectedSources });
      }

      writeEvent({
        type: 'done',
        model: activeModel,
        modelLabel: activeModelLabel,
        durationMs: Date.now() - startTime,
      });
      if (!res.writableEnded) {
        res.end();
      }
      return;
    } catch (err: unknown) {
      if (clientDisconnected || res.writableEnded) {
        return;
      }
      lastFriendlyError = parseFriendlyApiError(err);
      const isRecoverableErr = lastFriendlyError.isQuotaError || lastFriendlyError.isTransientError;
      const canRetryMidStream = streamedAnyDelta && midStreamResetsUsed < 1 && isRecoverableErr;
      const retryable =
        idx < attempts.length - 1 &&
        isRecoverableErr &&
        (!streamedAnyDelta || canRetryMidStream);
      if (!retryable) {
        break;
      }
      if (streamedAnyDelta) {
        midStreamResetsUsed++;
        streamedAnyDelta = false;
        writeEvent({
          type: 'reset',
          label: 'Stream interrupted upstream — retrying cleanly...',
        });
      }
    }
  }

  if (clientDisconnected || res.writableEnded) {
    return;
  }

  const finalMessage =
    lastFriendlyError?.message ??
    'Unable to reach the cloud model right now. Tap Retry or switch to Offline mode.';
  console.error('[Vibex /api/chat error]', finalMessage);
  writeEvent({ type: 'error', error: finalMessage });
  if (!res.writableEnded) {
    res.end();
  }
}
