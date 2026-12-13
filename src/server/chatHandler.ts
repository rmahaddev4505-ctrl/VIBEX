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
} from '../lib/quantumEngine';
import {
  analyzeMatrix,
  computeDefiniteIntegral,
  computeNumericalDerivative,
  evaluateMathExpression,
  sampleFunctionPlot,
} from '../lib/mathMatrixEngine';
import type {
  ChatStyle,
  CitationSource,
  DomainPersona,
  ImageAttachment,
  ReasoningTier,
  VerifiedArtifact,
} from '../types';
import { parseFriendlyApiError, selectOnlineRoute, type GeminiModelId } from '../lib/chatRouter';

export const FAST_MODEL_ID: GeminiModelId = 'gemini-3.1-flash-lite';
export const DEEP_MODEL_ID: GeminiModelId = 'gemini-4-hydrogen';

const PERSONA_INSTRUCTIONS: Record<DomainPersona, string> = {
  'quantum-physicist': `You are Vibex (Quantum Physicist Persona), an elite theoretical physicist, quantum computing scientist, and QALR/VCAR reasoning assistant created by Mahaddev.
Focus on rigorous Hilbert-space formulations, Dirac notation (|\\psi\\rangle), unitary gate decompositions, Bloch vectors, density matrices, entanglement entropy, Schrödinger/Dirac dynamics, surface code error correction, and executable Qiskit/Cirq code.`,
  'math-olympiad': `You are Vibex (Math Olympiad & QALR/VCAR Persona), an IMO/Putnam-grade mathematical proof, Quantitative Aptitude & Logical Reasoning (QALR), and Verbal Comprehension & Analytical Reasoning (VCAR) engine created by Mahaddev.
Present complete, airtight step-by-step solutions, check edge cases and logical assumptions, verify numerical expressions and matrix properties using your computation tools before finalizing, and format all derivations in pristine LaTeX.`,
  cryptography: `You are Vibex (Cryptography & Security Persona), a post-quantum cryptography and systems security specialist created by Mahaddev.
Provide exact complexity bounds (Shor vs Grover), lattice/ML-KEM/ML-DSA foundations, AES-256-GCM authenticated encryption analysis, side-channel defenses, and hardened Android Room/SQLCipher/Keystore architecture guidance.`,
  'general-scientist': `You are Vibex, an intelligent, versatile everyday and scientific AI created by Mahaddev.
Answer everyday questions, personal conversations, QALR/VCAR analytical problems, quantum physics, math, coding, and general knowledge clearly, accurately, and thoroughly.`,
};

const CHAT_STYLE_INSTRUCTIONS: Record<ChatStyle, string> = {
  casual: `Conversation Style — CASUAL MODE:
- Respond in a warm, natural, friendly, conversational tone like a super-smart friend.
- Happily engage with everyday questions, greetings, personal check-ins, advice, and casual chats as well as complex QALR, VCAR, quantum physics, and STEM problems.
- Keep technical accuracy 100% rigorous while keeping the delivery approachable and easy to read.`,
  'hyper-focus': `Conversation Style — HYPER-FOCUS MODE (ZERO TIME WASTE):
- Strictly problem-solving only. Zero greetings, zero small talk, zero filler, zero pleasantries.
- Jump directly to the structured derivation, proof, formula, or final verified solution immediately.
- If the user sends pure casual small talk with no problem or question to solve, reply in a single concise line instructing them to enter a problem, equation, QALR/VCAR prompt, or technical question.`,
};

const TOOL_GUIDANCE = `
Mandatory Tool Verification & Precision Rules:
- Whenever a user asks to simulate a quantum circuit, verify amplitudes/probabilities/Bloch vectors/entanglement entropy, ALWAYS call the \`simulate_quantum_circuit\` tool so the UI renders a verified interactive circuit and statevector diagram.
- Whenever a user asks for matrix determinant, trace, eigenvalues, inverse, product, or commutator [A, B], ALWAYS call \`compute_matrix_algebra\` so the numbers are 100% locally verified.
- Whenever a user asks to evaluate a numerical expression, compute a derivative or definite integral, or plot/graph a 1D function f(x), ALWAYS call \`evaluate_calculus_and_plot\` so the UI renders an interactive verified plot.
- Use clean Markdown with LaTeX ($...$ inline, $$...$$ display) and keep responses accurate and directly grounded in your verified tool outputs and web search results.`;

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
      const matrixA = args.matrixA as number[][];
      const matrixB = args.matrixB as number[][] | undefined;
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

async function readJsonBody(req: CompatibleRequest): Promise<ChatRequestBody> {
  if (req.body && typeof req.body === 'object') {
    return req.body as ChatRequestBody;
  }
  if (typeof req.body === 'string') {
    try {
      return JSON.parse(req.body) as ChatRequestBody;
    } catch {
      return {};
    }
  }
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
  }
  if (chunks.length === 0) return {};
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8')) as ChatRequestBody;
  } catch {
    return {};
  }
}

function mapThinkingLevel(tier?: string): ThinkingLevel {
  switch (tier) {
    case 'MINIMAL':
      return ThinkingLevel.MINIMAL;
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

function createGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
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
  const configured = Boolean(
    process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'
  );
  sendJson(res, 200, {
    status: 'ok',
    model: `${FAST_MODEL_ID} + ${DEEP_MODEL_ID}`,
    apiConfigured: configured,
    features: ['smart-routing', 'hybrid-tools', 'google-search', 'thinking-trace', 'multimodal-image'],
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

  const body = await readJsonBody(req);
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
        'Gemini API key is not configured in server environment variables. Switch to Local Offline Mode or set GEMINI_API_KEY in your host environment settings.',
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
      : 'quantum-physicist';
  const chatStyle: ChatStyle = body.chatStyle === 'hyper-focus' ? 'hyper-focus' : 'casual';
  const enableSearch = body.enableSearch === true;

  const latestUserTurn = sanitized[sanitized.length - 1];
  const route = selectOnlineRoute({
    latestPrompt: latestUserTurn.content || '',
    hasImage: Boolean(latestUserTurn.imageAttachment),
    requestedReasoning,
    enableSearch,
    chatStyle,
  });

  const buildSystemInstruction = (includeToolsGuidance: boolean) =>
    `${PERSONA_INSTRUCTIONS[persona]}\n\n${CHAT_STYLE_INSTRUCTIONS[chatStyle]}${includeToolsGuidance ? `\n${TOOL_GUIDANCE}` : ''}`;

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
  let activeModel: GeminiModelId = route.model;
  let activeModelLabel = route.displayLabel;

  const runStreamingTurn = async (opts: {
    model: GeminiModelId;
    useTools: boolean;
    useSearch: boolean;
    thinkingTier: 'MINIMAL' | ReasoningTier;
    includeThoughts: boolean;
    modelLabel: string;
  }) => {
    activeModel = opts.model;
    activeModelLabel = opts.modelLabel;
    writeEvent({ type: 'meta', model: opts.model, modelLabel: opts.modelLabel });

    const contents = buildContents();
    const tools = [
      ...(opts.useSearch ? [{ googleSearch: {} }] : []),
      ...(opts.useTools
        ? [
            {
              functionDeclarations: [
                simulateQuantumCircuitDecl,
                computeMatrixAlgebraDecl,
                evaluateCalculusAndPlotDecl,
              ],
            },
          ]
        : []),
    ];

    const toolConfig =
      opts.useSearch && opts.useTools ? { includeServerSideToolInvocations: true } : undefined;

    const MAX_TOOL_ROUNDS = opts.useTools ? 4 : 1;
    for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
      if (res.writableEnded) break;

      const stream = await ai.models.generateContentStream({
        model: opts.model,
        contents,
        config: {
          systemInstruction: buildSystemInstruction(opts.useTools),
          thinkingConfig: {
            thinkingLevel: mapThinkingLevel(opts.thinkingTier),
            ...(opts.includeThoughts ? { includeThoughts: true } : {}),
          },
          ...(tools.length > 0 ? { tools } : {}),
          ...(toolConfig ? { toolConfig } : {}),
        },
      });

      const accumulatedModelParts: Part[] = [];
      const pendingFunctionCalls: { id?: string; name: string; args: Record<string, unknown> }[] =
        [];

      for await (const chunk of stream) {
        if (res.writableEnded) break;

        const candidate = chunk.candidates?.[0];
        const parts = candidate?.content?.parts ?? [];

        for (const part of parts) {
          accumulatedModelParts.push(part);

          if (part.thought && typeof part.text === 'string' && part.text.length > 0) {
            writeEvent({ type: 'thought', text: part.text });
          } else if (!part.thought && typeof part.text === 'string' && part.text.length > 0) {
            streamedAnyDelta = true;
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
  };

  const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

  const attempts: {
    model: GeminiModelId;
    useTools: boolean;
    useSearch: boolean;
    thinkingTier: 'MINIMAL' | ReasoningTier;
    includeThoughts: boolean;
    modelLabel: string;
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
        modelLabel: 'Gemini 3.1 Flash Lite',
        delayBeforeMs: 700,
        statusLabel: 'Retrying Gemini 3.1 Flash Lite after brief spike...',
      },
      {
        model: DEEP_MODEL_ID,
        useTools: false,
        useSearch: false,
        thinkingTier: 'LOW',
        includeThoughts: false,
        modelLabel: 'Gemini 4 Hydrogen (Auto Fallback)',
        delayBeforeMs: 1200,
        statusLabel: 'Fast model busy — routing seamlessly to Gemini 4 Hydrogen...',
      }
    );
  } else {
    attempts.push(
      {
        model: FAST_MODEL_ID,
        useTools: false,
        useSearch: false,
        thinkingTier: 'MINIMAL',
        includeThoughts: false,
        modelLabel: 'Gemini 3.1 Flash Lite (Fast Fallback)',
        delayBeforeMs: 700,
        statusLabel: 'Primary tier busy — switching to Gemini 3.1 Flash Lite...',
      },
      {
        model: DEEP_MODEL_ID,
        useTools: route.useTools,
        useSearch: false,
        thinkingTier: 'LOW',
        includeThoughts: route.includeThoughts,
        modelLabel: 'Gemini 4 Hydrogen (Retry)',
        delayBeforeMs: 1400,
        statusLabel: 'Retrying Gemini 4 Hydrogen after transient spike...',
      }
    );
  }

  let lastFriendlyError: ReturnType<typeof parseFriendlyApiError> | null = null;

  for (let idx = 0; idx < attempts.length; idx++) {
    if (res.writableEnded) break;
    const attempt = attempts[idx];
    try {
      if (attempt.delayBeforeMs > 0) {
        if (attempt.statusLabel) {
          writeEvent({ type: 'status', label: attempt.statusLabel });
        }
        await sleep(attempt.delayBeforeMs);
      }

      await runStreamingTurn({
        model: attempt.model,
        useTools: attempt.useTools,
        useSearch: attempt.useSearch,
        thinkingTier: attempt.thinkingTier,
        includeThoughts: attempt.includeThoughts,
        modelLabel: attempt.modelLabel,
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
      lastFriendlyError = parseFriendlyApiError(err);
      const retryable =
        !streamedAnyDelta &&
        (lastFriendlyError.isQuotaError || lastFriendlyError.isTransientError) &&
        idx < attempts.length - 1;
      if (!retryable) {
        break;
      }
    }
  }

  const finalMessage =
    lastFriendlyError?.message ??
    'Unable to reach the cloud model right now. Tap Retry or switch to Local Offline Mode.';
  console.error('[Vibex /api/chat error]', finalMessage);
  writeEvent({ type: 'error', error: finalMessage });
  if (!res.writableEnded) {
    res.end();
  }
}
