import type {
  ChatStyle,
  CitationSource,
  DomainPersona,
  KnowledgeDocument,
  VerifiedArtifact,
} from '../types.js';
import {
  analyzeMatrix,
  analyzePropositionalLogic,
  computeCombination,
  computeDefiniteIntegral,
  computeFactorial,
  computeGcdLcm,
  computeNumericalDerivative,
  computePermutation,
  evaluateMathExpression,
  extractMatricesFromText,
  factorizeInteger,
  predictNumberSeries,
  sampleFunctionPlot,
  solveQuadraticEquation,
} from './mathMatrixEngine.js';
import { BUILTIN_KNOWLEDGE_PACKS, searchKnowledgeBase } from './localRagEngine.js';
import { solveConstraintPuzzle } from './constraintPuzzleSolver.js';

export interface Complex {
  re: number;
  im: number;
}

export type SingleGateType = 'H' | 'X' | 'Y' | 'Z' | 'S' | 'T' | 'RX_PI2' | 'RY_PI2';
export type TwoQubitGateType = 'CNOT' | 'CZ' | 'SWAP';
export type GateType = SingleGateType | TwoQubitGateType;

export interface QuantumGateOp {
  id: string;
  gate: GateType;
  target: number;
  control?: number;
}

export interface BasisProbability {
  basis: string;
  amplitude: Complex;
  probability: number;
  phaseRad: number;
}

export interface BlochVector {
  qubit: number;
  x: number;
  y: number;
  z: number;
  purity: number;
  probOne: number;
}

export interface QuantumSimulationResult {
  numQubits: number;
  statevector: Complex[];
  basisStates: BasisProbability[];
  blochVectors: BlochVector[];
  entanglementEntropy: number;
  diracNotation: string;
  normalizationSum: number;
  qiskitCode: string;
}

export interface QuantumCircuitPreset {
  id: string;
  name: string;
  description: string;
  numQubits: number;
  gates: Omit<QuantumGateOp, 'id'>[];
}

export interface LocalSolverOutput {
  markdown: string;
  thinkingTrace: string;
  durationMs: number;
  simulation?: QuantumSimulationResult;
  verifiedArtifacts: VerifiedArtifact[];
  sources: CitationSource[];
  isDeterministicExact?: boolean;
}

const INV_SQRT2 = 1 / Math.SQRT2;

export function cAdd(a: Complex, b: Complex): Complex {
  return { re: a.re + b.re, im: a.im + b.im };
}

export function cSub(a: Complex, b: Complex): Complex {
  return { re: a.re - b.re, im: a.im - b.im };
}

export function cMul(a: Complex, b: Complex): Complex {
  return {
    re: a.re * b.re - a.im * b.im,
    im: a.re * b.im + a.im * b.re,
  };
}

export function cConj(a: Complex): Complex {
  return { re: a.re, im: -a.im };
}

export function cAbsSq(a: Complex): number {
  return a.re * a.re + a.im * a.im;
}

function getSingleQubitMatrix(gate: SingleGateType): [[Complex, Complex], [Complex, Complex]] {
  const zero: Complex = { re: 0, im: 0 };
  const one: Complex = { re: 1, im: 0 };
  const negOne: Complex = { re: -1, im: 0 };
  const i: Complex = { re: 0, im: 1 };
  const negI: Complex = { re: 0, im: -1 };

  switch (gate) {
    case 'H':
      return [
        [{ re: INV_SQRT2, im: 0 }, { re: INV_SQRT2, im: 0 }],
        [{ re: INV_SQRT2, im: 0 }, { re: -INV_SQRT2, im: 0 }],
      ];
    case 'X':
      return [
        [zero, one],
        [one, zero],
      ];
    case 'Y':
      return [
        [zero, negI],
        [i, zero],
      ];
    case 'Z':
      return [
        [one, zero],
        [zero, negOne],
      ];
    case 'S':
      return [
        [one, zero],
        [zero, i],
      ];
    case 'T':
      return [
        [one, zero],
        [zero, { re: INV_SQRT2, im: INV_SQRT2 }],
      ];
    case 'RX_PI2':
      return [
        [{ re: INV_SQRT2, im: 0 }, { re: 0, im: -INV_SQRT2 }],
        [{ re: 0, im: -INV_SQRT2 }, { re: INV_SQRT2, im: 0 }],
      ];
    case 'RY_PI2':
      return [
        [{ re: INV_SQRT2, im: 0 }, { re: -INV_SQRT2, im: 0 }],
        [{ re: INV_SQRT2, im: 0 }, { re: INV_SQRT2, im: 0 }],
      ];
  }
}

export function applySingleQubitGate(
  state: Complex[],
  numQubits: number,
  target: number,
  gate: SingleGateType
): Complex[] {
  const next = state.slice();
  const dim = 1 << numQubits;
  const bitPos = numQubits - 1 - target;
  const mask = 1 << bitPos;
  const [[u00, u01], [u10, u11]] = getSingleQubitMatrix(gate);

  for (let idx = 0; idx < dim; idx++) {
    if ((idx & mask) === 0) {
      const idx1 = idx | mask;
      const a0 = state[idx];
      const a1 = state[idx1];
      next[idx] = cAdd(cMul(u00, a0), cMul(u01, a1));
      next[idx1] = cAdd(cMul(u10, a0), cMul(u11, a1));
    }
  }
  return next;
}

export function applyTwoQubitGate(
  state: Complex[],
  numQubits: number,
  control: number,
  target: number,
  gate: TwoQubitGateType
): Complex[] {
  if (control === target) return state.slice();
  const next = state.slice();
  const dim = 1 << numQubits;
  const controlMask = 1 << (numQubits - 1 - control);
  const targetMask = 1 << (numQubits - 1 - target);

  if (gate === 'CNOT') {
    for (let idx = 0; idx < dim; idx++) {
      if ((idx & controlMask) !== 0 && (idx & targetMask) === 0) {
        const flipped = idx | targetMask;
        const tmp = next[idx];
        next[idx] = next[flipped];
        next[flipped] = tmp;
      }
    }
  } else if (gate === 'CZ') {
    for (let idx = 0; idx < dim; idx++) {
      if ((idx & controlMask) !== 0 && (idx & targetMask) !== 0) {
        next[idx] = { re: -next[idx].re, im: -next[idx].im };
      }
    }
  } else if (gate === 'SWAP') {
    for (let idx = 0; idx < dim; idx++) {
      const cBit = (idx & controlMask) !== 0;
      const tBit = (idx & targetMask) !== 0;
      if (cBit && !tBit) {
        const swapped = (idx & ~controlMask) | targetMask;
        const tmp = next[idx];
        next[idx] = next[swapped];
        next[swapped] = tmp;
      }
    }
  }
  return next;
}

export function computeBlochVectors(state: Complex[], numQubits: number): BlochVector[] {
  const dim = 1 << numQubits;
  const vectors: BlochVector[] = [];

  for (let q = 0; q < numQubits; q++) {
    const mask = 1 << (numQubits - 1 - q);
    let rho00 = 0;
    let rho11 = 0;
    let rho01Re = 0;
    let rho01Im = 0;

    for (let idx = 0; idx < dim; idx++) {
      if ((idx & mask) === 0) {
        const idx1 = idx | mask;
        const a0 = state[idx];
        const a1 = state[idx1];
        rho00 += cAbsSq(a0);
        rho11 += cAbsSq(a1);
        const prod = cMul(a0, cConj(a1));
        rho01Re += prod.re;
        rho01Im += prod.im;
      }
    }

    const x = 2 * rho01Re;
    const y = -2 * rho01Im;
    const z = rho00 - rho11;
    const purity = Math.min(1, Math.max(0, 0.5 * (1 + x * x + y * y + z * z)));

    vectors.push({
      qubit: q,
      x: Math.abs(x) < 1e-10 ? 0 : x,
      y: Math.abs(y) < 1e-10 ? 0 : y,
      z: Math.abs(z) < 1e-10 ? 0 : z,
      purity,
      probOne: rho11,
    });
  }

  return vectors;
}

export function computeBipartiteEntropy(blochVectors: BlochVector[]): number {
  if (blochVectors.length <= 1) return 0;
  const q0 = blochVectors[0];
  const r = Math.min(1, Math.sqrt(q0.x * q0.x + q0.y * q0.y + q0.z * q0.z));
  const l1 = (1 + r) / 2;
  const l2 = (1 - r) / 2;
  let entropy = 0;
  if (l1 > 1e-12) entropy -= l1 * Math.log2(l1);
  if (l2 > 1e-12) entropy -= l2 * Math.log2(l2);
  return Math.abs(entropy) < 1e-10 ? 0 : entropy;
}

export function formatComplex(c: Complex): string {
  const re = Math.abs(c.re) < 1e-6 ? 0 : c.re;
  const im = Math.abs(c.im) < 1e-6 ? 0 : c.im;
  if (im === 0) return re.toFixed(3);
  if (re === 0) return `${im >= 0 ? '' : '-'}${Math.abs(im).toFixed(3)}i`;
  return `(${re.toFixed(3)} ${im >= 0 ? '+' : '-'} ${Math.abs(im).toFixed(3)}i)`;
}

export function formatDiracNotation(state: Complex[], numQubits: number): string {
  const terms: string[] = [];
  for (let i = 0; i < state.length; i++) {
    const prob = cAbsSq(state[i]);
    if (prob > 1e-7) {
      const basis = i.toString(2).padStart(numQubits, '0');
      terms.push(`${formatComplex(state[i])}|${basis}⟩`);
    }
  }
  return terms.join(' + ').replace(/\+ -/g, '- ') || `|${'0'.repeat(numQubits)}⟩`;
}

export function generateQiskitCode(numQubits: number, gates: QuantumGateOp[]): string {
  const lines = [
    'from qiskit import QuantumCircuit',
    'from qiskit.quantum_info import Statevector',
    '',
    `qc = QuantumCircuit(${numQubits})`,
  ];

  for (const op of gates) {
    switch (op.gate) {
      case 'H':
        lines.push(`qc.h(${op.target})`);
        break;
      case 'X':
        lines.push(`qc.x(${op.target})`);
        break;
      case 'Y':
        lines.push(`qc.y(${op.target})`);
        break;
      case 'Z':
        lines.push(`qc.z(${op.target})`);
        break;
      case 'S':
        lines.push(`qc.s(${op.target})`);
        break;
      case 'T':
        lines.push(`qc.t(${op.target})`);
        break;
      case 'RX_PI2':
        lines.push(`qc.rx(1.5707963, ${op.target})`);
        break;
      case 'RY_PI2':
        lines.push(`qc.ry(1.5707963, ${op.target})`);
        break;
      case 'CNOT':
        lines.push(`qc.cx(${op.control ?? 0}, ${op.target})`);
        break;
      case 'CZ':
        lines.push(`qc.cz(${op.control ?? 0}, ${op.target})`);
        break;
      case 'SWAP':
        lines.push(`qc.swap(${op.control ?? 0}, ${op.target})`);
        break;
    }
  }

  lines.push('', 'state = Statevector.from_instruction(qc)', 'print(state.probabilities_dict())');
  return lines.join('\n');
}

export function simulateQuantumCircuit(
  numQubits: number,
  gates: QuantumGateOp[]
): QuantumSimulationResult {
  const clampedQubits = Math.max(1, Math.min(6, Math.floor(numQubits)));
  const dim = 1 << clampedQubits;
  let state: Complex[] = Array.from({ length: dim }, (_, i) => ({
    re: i === 0 ? 1 : 0,
    im: 0,
  }));

  for (const op of gates) {
    if (op.target < 0 || op.target >= clampedQubits) continue;
    if (op.gate === 'CNOT' || op.gate === 'CZ' || op.gate === 'SWAP') {
      const ctrl = op.control ?? 0;
      if (ctrl >= 0 && ctrl < clampedQubits && ctrl !== op.target) {
        state = applyTwoQubitGate(state, clampedQubits, ctrl, op.target, op.gate);
      }
    } else {
      state = applySingleQubitGate(state, clampedQubits, op.target, op.gate);
    }
  }

  const basisStates: BasisProbability[] = state.map((amp, i) => ({
    basis: i.toString(2).padStart(clampedQubits, '0'),
    amplitude: amp,
    probability: cAbsSq(amp),
    phaseRad: Math.atan2(amp.im, amp.re),
  }));

  const normalizationSum = basisStates.reduce((acc, s) => acc + s.probability, 0);
  const blochVectors = computeBlochVectors(state, clampedQubits);
  const entanglementEntropy = computeBipartiteEntropy(blochVectors);
  const diracNotation = formatDiracNotation(state, clampedQubits);
  const qiskitCode = generateQiskitCode(clampedQubits, gates);

  return {
    numQubits: clampedQubits,
    statevector: state,
    basisStates,
    blochVectors,
    entanglementEntropy,
    diracNotation,
    normalizationSum,
    qiskitCode,
  };
}

/**
 * Parses natural-language gate sequences like "H 0, T 0, CNOT 0 1" or "H(q0) -> CX(q0, q1)".
 */
export function parseGateSequenceFromText(
  text: string
): { numQubits: number; gates: QuantumGateOp[] } | null {
  const gateRegex =
    /\b(CNOT|CX|CZ|SWAP)\s*\(?q?([0-5])\s*(?:,|->|to|\s)\s*q?([0-5])\)?|\b(RX_PI2|RY_PI2|RX|RY|H|X|Y|Z|S|T)\s*\(?q?([0-5])\)?/gi;

  const gates: QuantumGateOp[] = [];
  let maxQubit = 0;
  let match: RegExpExecArray | null;

  while ((match = gateRegex.exec(text)) !== null) {
    if (match[1]) {
      const raw = match[1].toUpperCase();
      const gate: TwoQubitGateType = raw === 'CX' ? 'CNOT' : (raw as TwoQubitGateType);
      const control = Number(match[2]);
      const target = Number(match[3]);
      if (control !== target) {
        maxQubit = Math.max(maxQubit, control, target);
        gates.push({ id: `parsed-${gates.length}`, gate, control, target });
      }
    } else if (match[4]) {
      const raw = match[4].toUpperCase();
      const gate: SingleGateType =
        raw === 'RX' ? 'RX_PI2' : raw === 'RY' ? 'RY_PI2' : (raw as SingleGateType);
      const target = Number(match[5]);
      maxQubit = Math.max(maxQubit, target);
      gates.push({ id: `parsed-${gates.length}`, gate, target });
    }
  }

  if (gates.length === 0) return null;
  return { numQubits: Math.max(1, Math.min(6, maxQubit + 1)), gates };
}

export const QUANTUM_CIRCUIT_PRESETS: QuantumCircuitPreset[] = [
  {
    id: 'bell-phi-plus',
    name: 'Bell State |Φ+⟩',
    description: 'Maximally entangled 2-qubit EPR pair with 1.000 bit von Neumann entropy.',
    numQubits: 2,
    gates: [
      { gate: 'H', target: 0 },
      { gate: 'CNOT', control: 0, target: 1 },
    ],
  },
  {
    id: 'ghz-3',
    name: '3-Qubit GHZ State',
    description: 'Tripartite Greenberger-Horne-Zeilinger entanglement (|000⟩ + |111⟩)/√2.',
    numQubits: 3,
    gates: [
      { gate: 'H', target: 0 },
      { gate: 'CNOT', control: 0, target: 1 },
      { gate: 'CNOT', control: 1, target: 2 },
    ],
  },
  {
    id: 'grover-2q',
    name: "Grover's Search (|11⟩)",
    description: 'Single-iteration amplitude amplification isolating target basis state |11⟩ with P=1.000.',
    numQubits: 2,
    gates: [
      { gate: 'H', target: 0 },
      { gate: 'H', target: 1 },
      { gate: 'CZ', control: 0, target: 1 },
      { gate: 'H', target: 0 },
      { gate: 'H', target: 1 },
      { gate: 'X', target: 0 },
      { gate: 'X', target: 1 },
      { gate: 'CZ', control: 0, target: 1 },
      { gate: 'X', target: 0 },
      { gate: 'X', target: 1 },
      { gate: 'H', target: 0 },
      { gate: 'H', target: 1 },
    ],
  },
  {
    id: 'phase-kickback',
    name: 'Phase Kickback + T Gate',
    description: 'Demonstrates non-Clifford phase interference using H, T, and controlled-Z.',
    numQubits: 2,
    gates: [
      { gate: 'H', target: 0 },
      { gate: 'X', target: 1 },
      { gate: 'T', target: 0 },
      { gate: 'CZ', control: 0, target: 1 },
      { gate: 'H', target: 0 },
    ],
  },
];

/**
 * Upgraded 100% Offline Local Computation & Encrypted RAG Engine.
 * Supports:
 * 1) Custom natural-language quantum gate sequences + canonical algorithms (Bell, GHZ, Grover, Shor, Teleportation, Bloch/Pauli)
 * 2) Exact matrix algebra (determinant, trace, eigenvalues, inverse, product, commutator [A,B])
 * 3) Safe calculus & expression evaluation (derivatives, definite integrals, 2D function plotting)
 * 4) Real BM25 retrieval over encrypted-at-rest local knowledge docs + built-in Quantum/Crypto packs
 */
export function solveQuantumQueryLocally(
  query: string,
  knowledgeDocs: KnowledgeDocument[] = BUILTIN_KNOWLEDGE_PACKS,
  persona: DomainPersona = 'quantum-physicist',
  chatStyle: ChatStyle = 'casual'
): LocalSolverOutput {
  const start = performance.now();
  const trimmed = query.trim();
  const q = trimmed.toLowerCase();
  const artifacts: VerifiedArtifact[] = [];
  const sources: CitationSource[] = [];
  const thoughtSteps: string[] = [
    `Mode: 100% Free Offline Engine (${persona} · ${chatStyle === 'hyper-focus' ? 'Hyper-Focus' : 'Casual'})`,
  ];

  // 0. Casual / Personal Conversation Detection (Casual vs Hyper-Focus behavior)
  const isGreetingOnly = /^(?:hi+|hey+|hello+|yo+|sup|hola|namaste|good\s+(?:morning|afternoon|evening|night)|what'?s\s+up)(?:\s+(?:vibex|there|friend|bro|buddy|mate))?\b[!?. ]*$/i.test(
    trimmed
  );
  const isHowAreYou = /^(?:(?:hi+|hey+|hello+|yo+)[,!\s]+)?(?:how\s+are\s+you|how(?:'s|\s+is)\s+(?:it\s+going|your\s+day|everything)|how\s+do\s+you\s+do|hru|wyd|what'?s\s+up)\b[^a-z0-9]*$/i.test(
    trimmed
  );
  const isIdentity = /(?:who\s+(?:are|created|made|built)\s+you|what\s+is\s+your\s+name|tell\s+me\s+about\s+yourself)/i.test(
    q
  );
  const isThanksOrBye = /^(?:thanks?|thank\s+you|thx|ty|cool|nice|awesome|ok(?:ay)?|bye|goodbye|see\s+ya|gn|goodnight)\b[!?. ]*$/i.test(
    trimmed
  );
  const isPersonalMood = /\b(?:i(?:'m|\s+am)\s+(?:tired|stressed|bored|happy|sad|excited|studying|working|good|fine|doing\s+well)|motivate\s+me|tell\s+me\s+a\s+joke)\b/i.test(
    q
  );

  if (isGreetingOnly || isHowAreYou || isIdentity || isThanksOrBye || isPersonalMood) {
    if (chatStyle === 'hyper-focus') {
      thoughtSteps.push('Focus mode: skipped small talk.');
      return {
        markdown: 'Hyper-Focus active. Enter your problem.',
        thinkingTrace: thoughtSteps.join('\n'),
        durationMs: Math.max(1, Math.round(performance.now() - start)),
        verifiedArtifacts: artifacts,
        sources,
      };
    }

    thoughtSteps.push('Casual greeting.');
    let reply = '';
    if (isHowAreYou) {
      reply = "Hey! Doing good — what do you want to work on?";
    } else if (isGreetingOnly) {
      reply = 'Hey! How can I help?';
    } else if (isIdentity) {
      reply = "I'm **Vibex**, created by **Mahaddev**.";
    } else if (isThanksOrBye) {
      reply = 'Anytime!';
    } else if (q.includes('joke')) {
      reply = "Why did Schrödinger's cat fail the exam? Until it was graded, the answer was both right and wrong.";
    } else {
      reply = "Got it — tell me what you're working on and we'll take it step by step.";
    }

    return {
      markdown: reply,
      thinkingTrace: thoughtSteps.join('\n'),
      durationMs: Math.max(1, Math.round(performance.now() - start)),
      verifiedArtifacts: artifacts,
      sources,
    };
  }

  // 0a. Exact Multi-Entity Constraint & Number-Theory Puzzle Solver (CRT, Multiples, Primes, Sums, Digits)
  const constraintSolution = solveConstraintPuzzle(trimmed);
  if (constraintSolution) {
    thoughtSteps.push(constraintSolution.thinkingTrace);
    return {
      markdown: constraintSolution.markdown,
      thinkingTrace: thoughtSteps.join('\n'),
      durationMs: Math.max(1, Math.round(performance.now() - start)),
      verifiedArtifacts: artifacts,
      sources,
      isDeterministicExact: true,
    };
  }

  // 0b. QALR Quantitative Solvers: Quadratic Equations (ax^2 + bx + c = 0 or ax^2 + c = 0)
  const quadMatch = trimmed.match(
    /([+-]?\s*\d*\.?\d*)\s*x\^2(?:\s*([+-]\s*\d*\.?\d*)\s*x)?\s*([+-]\s*\d+\.?\d*)\s*=\s*0/i
  );
  if (quadMatch) {
    try {
      const parseCoeff = (raw: string | undefined, emptyDefault: number) => {
        if (raw === undefined) return emptyDefault;
        const c = raw.replace(/\s+/g, '');
        if (c === '' || c === '+') return 1;
        if (c === '-') return -1;
        return Number(c);
      };
      const a = parseCoeff(quadMatch[1], 1);
      const b = parseCoeff(quadMatch[2], 0);
      const c = Number(quadMatch[3].replace(/\s+/g, ''));
      const sol = solveQuadraticEquation(a, b, c);
      const expr = `${a}*x^2 + (${b})*x + (${c})`;
      const xMin = sol.vertex.x - 5;
      const xMax = sol.vertex.x + 5;
      const points = sampleFunctionPlot(expr, xMin, xMax, 96);
      thoughtSteps.push(`Quadratic ${a}x^2 + ${b}x + ${c} = 0, Δ = ${sol.discriminant}.`);
      artifacts.push({
        kind: 'math_plot',
        title: `${a}x² ${b !== 0 ? `${b >= 0 ? '+' : '-'} ${Math.abs(b)}x ` : ''}${c >= 0 ? '+' : '-'} ${Math.abs(c)} = 0`,
        expression: expr,
        evaluatedAtX: sol.vertex.x,
        evaluatedValue: sol.vertex.y,
        xMin,
        xMax,
        points,
      });

      const bTermTex = b === 0 ? '' : ` ${b >= 0 ? '+' : '-'} ${Math.abs(b)}x`;
      return {
        markdown: [
          `$$${a === 1 ? '' : a === -1 ? '-' : a}x^2${bTermTex} ${c >= 0 ? '+' : '-'} ${Math.abs(c)} = 0$$`,
          `- **Roots:** $x \\in \\{${sol.roots.join(',\\; ')}\\}$`,
          `- **Discriminant:** $\\Delta = ${sol.discriminant}$ · **Vertex:** $(${sol.vertex.x},\\; ${sol.vertex.y})$`,
        ].join('\n'),
        thinkingTrace: thoughtSteps.join('\n'),
        durationMs: Math.max(1, Math.round(performance.now() - start)),
        verifiedArtifacts: artifacts,
        sources,
        isDeterministicExact: true,
      };
    } catch {
      // fall through
    }
  }

  // 0c. QALR Number Series Next-Term Predictor
  if (
    !trimmed.includes('[[') &&
    (q.includes('series') || q.includes('sequence') || q.includes('next') || q.includes('pattern') || /^\s*-?\d+(?:\.\d+)?(?:\s*,\s*-?\d+(?:\.\d+)?){2,}\s*\??\s*$/.test(trimmed))
  ) {
    const seqMatch = trimmed.match(/-?\d+(?:\.\d+)?(?:\s*,\s*-?\d+(?:\.\d+)?){2,}/);
    if (seqMatch) {
      const nums = seqMatch[0].split(',').map((s) => Number(s.trim())).filter(Number.isFinite);
      const pred = predictNumberSeries(nums);
      if (pred) {
        thoughtSteps.push(`${pred.patternType} (${pred.rule}) over ${nums.length} terms.`);
        return {
          markdown: [
            `**Next:** **${pred.nextTerms.join(', ')}**`,
            `- **Pattern:** ${pred.patternType} (\`${pred.rule}\`)`,
          ].join('\n'),
          thinkingTrace: thoughtSteps.join('\n'),
          durationMs: Math.max(1, Math.round(performance.now() - start)),
          verifiedArtifacts: artifacts,
          sources,
          isDeterministicExact: true,
        };
      }
    }
  }

  // 0d. QALR Combinatorics, Factorials, Percentages, GCD/LCM
  const combMatch = trimmed.match(/\b(\d+)\s*([CcPp])\s*(\d+)\b/);
  if (combMatch) {
    try {
      const n = Number(combMatch[1]);
      const op = combMatch[2].toUpperCase();
      const r = Number(combMatch[3]);
      const val = op === 'C' ? computeCombination(n, r) : computePermutation(n, r);
      const formula =
        op === 'C'
          ? `\\binom{${n}}{${r}} = \\frac{${n}!}{${r}!(${n}-${r})!} = \\mathbf{${val.toLocaleString()}}`
          : `P(${n}, ${r}) = \\frac{${n}!}{(${n}-${r})!} = \\mathbf{${val.toLocaleString()}}`;
      thoughtSteps.push(`Computed ${n}${op}${r} = ${val}.`);
      return {
        markdown: `$$${formula}$$`,
        thinkingTrace: thoughtSteps.join('\n'),
        durationMs: Math.max(1, Math.round(performance.now() - start)),
        verifiedArtifacts: artifacts,
        sources,
        isDeterministicExact: true,
      };
    } catch {
      // fall through
    }
  }

  const pctMatch = trimmed.match(/(\d+(?:\.\d+)?)\s*%\s*of\s*(-?\d+(?:\.\d+)?)/i);
  if (pctMatch) {
    const pct = Number(pctMatch[1]);
    const base = Number(pctMatch[2]);
    const val = (pct / 100) * base;
    thoughtSteps.push(`${pct}% of ${base} = ${val}.`);
    return {
      markdown: `$$${pct}\\% \\times ${base} = \\mathbf{${Number(val.toFixed(6))}}$$`,
      thinkingTrace: thoughtSteps.join('\n'),
      durationMs: Math.max(1, Math.round(performance.now() - start)),
      verifiedArtifacts: artifacts,
      sources,
      isDeterministicExact: true,
    };
  }

  const factMatch = trimmed.match(/(?:factorial\s+of\s+(\d+)|\b(\d+)!)/i);
  if (factMatch) {
    try {
      const n = Number(factMatch[1] ?? factMatch[2]);
      const val = computeFactorial(n);
      thoughtSteps.push(`${n}! = ${val}.`);
      return {
        markdown: `$$${n}! = \\mathbf{${val.toLocaleString()}}$$`,
        thinkingTrace: thoughtSteps.join('\n'),
        durationMs: Math.max(1, Math.round(performance.now() - start)),
        verifiedArtifacts: artifacts,
        sources,
        isDeterministicExact: true,
      };
    } catch {
      // fall through
    }
  }

  const gcdMatch = trimmed.match(/\b(?:gcd|hcf|lcm)\s*(?:of\s*)?\(?\s*(\d+)\s*(?:,|and)\s*(\d+)\s*\)?/i);
  if (gcdMatch) {
    const a = Number(gcdMatch[1]);
    const b = Number(gcdMatch[2]);
    const { gcd, lcm } = computeGcdLcm(a, b);
    thoughtSteps.push(`GCD(${a}, ${b}) = ${gcd}, LCM = ${lcm}.`);
    return {
      markdown: [
        `- $\\gcd(${a}, ${b}) = \\mathbf{${gcd}}$ · $\\operatorname{lcm}(${a}, ${b}) = \\mathbf{${lcm.toLocaleString()}}$`,
        `- Factors: ${a} = \`${factorizeInteger(a).join(' × ')}\`, ${b} = \`${factorizeInteger(b).join(' × ')}\``,
      ].join('\n'),
      thinkingTrace: thoughtSteps.join('\n'),
      durationMs: Math.max(1, Math.round(performance.now() - start)),
      verifiedArtifacts: artifacts,
      sources,
      isDeterministicExact: true,
    };
  }

  // 1. Matrix algebra
  const extractedMatrices = extractMatricesFromText(query);
  if (extractedMatrices.length > 0) {
    try {
      const analysis = analyzeMatrix(extractedMatrices[0], extractedMatrices[1]);
      thoughtSteps.push(`Analyzed ${analysis.rows}x${analysis.cols} matrix.`);
      artifacts.push({
        kind: 'matrix_algebra',
        title: `${analysis.rows}×${analysis.cols} Matrix`,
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
      });

      const lines = [
        `- $\\det(A) = ${analysis.determinant}$ · $\\text{Tr}(A) = ${analysis.trace}$`,
        `- **Eigenvalues:** $\\lambda \\in \\{${analysis.eigenvalues.join(',\\; ')}\\}$`,
      ];
      if (analysis.inverse) {
        lines.push(`- **$A^{-1}$:** \`${JSON.stringify(analysis.inverse)}\``);
      } else {
        lines.push('- **Inverse:** Singular ($\\det(A) = 0$).');
      }
      if (analysis.commutator) {
        lines.push(`- **$[A, B]$:** \`${JSON.stringify(analysis.commutator)}\``);
      }
      if (analysis.product) {
        lines.push(`- **$AB$:** \`${JSON.stringify(analysis.product)}\``);
      }

      return {
        markdown: lines.join('\n'),
        thinkingTrace: thoughtSteps.join('\n'),
        durationMs: Math.max(1, Math.round(performance.now() - start)),
        verifiedArtifacts: artifacts,
        sources,
      };
    } catch {
      // fall through
    }
  }

  // 2. Calculus / plot / expression evaluation
  const integralMatch = query.match(
    /integrat(?:e|ion)(?:\s+of)?\s+([^\n,]+?)\s+from\s+(-?[0-9.pi]+)\s+to\s+(-?[0-9.pi]+)/i
  );
  if (integralMatch) {
    try {
      const expr = integralMatch[1].replace(/\bdx\b/i, '').trim();
      const a = evaluateMathExpression(integralMatch[2], 0);
      const b = evaluateMathExpression(integralMatch[3], 0);
      const val = computeDefiniteIntegral(expr, a, b, 240);
      const pad = Math.max(1, Math.abs(b - a) * 0.25);
      const xMin = Math.min(a, b) - pad;
      const xMax = Math.max(a, b) + pad;
      const points = sampleFunctionPlot(expr, xMin, xMax, 96);
      thoughtSteps.push(`Integrated ${expr} over [${a}, ${b}] via composite Simpson quadrature.`);
      artifacts.push({
        kind: 'math_plot',
        title: `f(x) = ${expr}`,
        expression: expr,
        integralBounds: [a, b],
        integralValue: val,
        xMin,
        xMax,
        points,
      });

      const fmtBound = (n: number, latex: boolean) => {
        if (Math.abs(n - Math.PI) < 1e-6) return latex ? '\\pi' : 'π';
        if (Math.abs(n + Math.PI) < 1e-6) return latex ? '-\\pi' : '-π';
        if (Math.abs(n - Math.PI / 2) < 1e-6) return latex ? '\\pi/2' : 'π/2';
        return Number(n.toFixed(4)).toString();
      };

      return {
        markdown: `$$\\int_{${fmtBound(a, true)}}^{${fmtBound(b, true)}} \\left(${expr}\\right)\\,dx \\approx \\mathbf{${val.toFixed(6)}}$$`,
        thinkingTrace: thoughtSteps.join('\n'),
        durationMs: Math.max(1, Math.round(performance.now() - start)),
        verifiedArtifacts: artifacts,
        sources,
      };
    } catch {
      // fall through
    }
  }

  const derivMatch = query.match(
    /(?:derivative|differentiate|d\/dx)(?:\s+of)?\s+([^\n,]+?)\s+(?:at|for)\s+x\s*=\s*(-?[0-9.pi/]+)/i
  );
  if (derivMatch) {
    try {
      const expr = derivMatch[1].trim();
      const x0 = evaluateMathExpression(derivMatch[2], 0);
      const fx = evaluateMathExpression(expr, x0);
      const dfx = computeNumericalDerivative(expr, x0);
      const xMin = x0 - 4;
      const xMax = x0 + 4;
      const points = sampleFunctionPlot(expr, xMin, xMax, 96);
      thoughtSteps.push(`Derivative of ${expr} at x = ${x0}.`);
      artifacts.push({
        kind: 'math_plot',
        title: `f(x) = ${expr}`,
        expression: expr,
        evaluatedAtX: x0,
        evaluatedValue: fx,
        derivativeAtX: dfx,
        xMin,
        xMax,
        points,
      });

      return {
        markdown: `- $f(${x0}) = \\mathbf{${fx.toFixed(6)}}$\n- $f'(${x0}) \\approx \\mathbf{${dfx.toFixed(6)}}$`,
        thinkingTrace: thoughtSteps.join('\n'),
        durationMs: Math.max(1, Math.round(performance.now() - start)),
        verifiedArtifacts: artifacts,
        sources,
      };
    } catch {
      // fall through
    }
  }

  const plotMatch = query.match(/^(?:please\s+)?(?:plot|graph)\s+(?:y\s*=\s*|f\(x\)\s*=\s*)?([^\n]+)$/i);
  if (plotMatch) {
    try {
      const expr = plotMatch[1].replace(/[.?]+$/, '').trim();
      if (!/[x+\-*/^()]|\d/i.test(expr)) {
        throw new Error('Not a plottable math expression.');
      }
      const points = sampleFunctionPlot(expr, -6, 6, 96);
      if (points.length >= 8) {
        const y0 = evaluateMathExpression(expr, 0);
        const dy0 = computeNumericalDerivative(expr, 0);
        thoughtSteps.push(`Sampled ${expr} on [-6, 6].`);
        artifacts.push({
          kind: 'math_plot',
          title: `f(x) = ${expr}`,
          expression: expr,
          evaluatedAtX: 0,
          evaluatedValue: y0,
          derivativeAtX: dy0,
          xMin: -6,
          xMax: 6,
          points,
        });
        return {
          markdown: `$f(x) = ${expr}$ · $f(0) = ${Number.isFinite(y0) ? y0.toFixed(4) : 'undefined'}$ · $f'(0) \\approx ${Number.isFinite(dy0) ? dy0.toFixed(4) : 'undefined'}$`,
          thinkingTrace: thoughtSteps.join('\n'),
          durationMs: Math.max(1, Math.round(performance.now() - start)),
          verifiedArtifacts: artifacts,
          sources,
          isDeterministicExact: true,
        };
      }
    } catch {
      // fall through
    }
  }

  // 3. Explicit custom quantum gate sequence
  const parsedCircuit = parseGateSequenceFromText(query);
  if (
    parsedCircuit &&
    (q.includes('simulate') || q.includes('circuit') || q.includes('cnot') || q.includes('q0') || parsedCircuit.gates.length >= 2)
  ) {
    const sim = simulateQuantumCircuit(parsedCircuit.numQubits, parsedCircuit.gates);
    thoughtSteps.push(
      `Simulated ${parsedCircuit.gates.length} gates on ${parsedCircuit.numQubits} qubit(s). Norm = ${sim.normalizationSum.toFixed(6)}.`
    );
    artifacts.push({
      kind: 'quantum_circuit',
      title: `${parsedCircuit.numQubits}-Qubit Circuit`,
      numQubits: parsedCircuit.numQubits,
      gates: parsedCircuit.gates,
      simulation: sim,
    });

    const nonZero = sim.basisStates
      .filter((s) => s.probability > 1e-4)
      .map((s) => `|${s.basis}⟩: ${(s.probability * 100).toFixed(2)}%`)
      .join(' · ');

    return {
      markdown: [
        `**State:** \`${sim.diracNotation}\``,
        `- **Probabilities:** ${nonZero}`,
        `- **Entropy:** $S(\\rho_0) = \\mathbf{${sim.entanglementEntropy.toFixed(4)}\\text{ bit}}$`,
      ].join('\n'),
      thinkingTrace: thoughtSteps.join('\n'),
      durationMs: Math.max(1, Math.round(performance.now() - start)),
      simulation: sim,
      verifiedArtifacts: artifacts,
      sources,
    };
  }

  // 4. Canonical Quantum Computing Solvers
  if (q.includes('chsh') || q.includes('tsirelson') || (q.includes('bell') && q.includes('inequalit'))) {
    const preset = QUANTUM_CIRCUIT_PRESETS[0];
    const ops = preset.gates.map((g, idx) => ({ ...g, id: `chsh-${idx}` }));
    const sim = simulateQuantumCircuit(preset.numQubits, ops);
    thoughtSteps.push('Evaluated CHSH Bell inequality: classical bound |S| <= 2 vs quantum Tsirelson bound 2*sqrt(2).');
    artifacts.push({
      kind: 'quantum_circuit',
      title: 'CHSH Maximally Entangled Pair |Φ+⟩',
      numQubits: preset.numQubits,
      gates: ops,
      simulation: sim,
    });

    const markdown = [
      '$$S = E(a,b) - E(a,b\') + E(a\',b) + E(a\',b\')$$',
      '- **Local Hidden Variable Bound:** $|S| \\le 2$',
      '- **Quantum Tsirelson Bound ($|\\Phi^+\\rangle$):** $S_{\\max} = 2\\sqrt{2} \\approx \\mathbf{2.8284}$ (violating local realism at angles $0, \\tfrac{\\pi}{2}$ and $\\tfrac{\\pi}{4}, \\tfrac{3\\pi}{4}$).',
    ].join('\n');

    return {
      markdown,
      thinkingTrace: thoughtSteps.join('\n'),
      durationMs: Math.max(1, Math.round(performance.now() - start)),
      simulation: sim,
      verifiedArtifacts: artifacts,
      sources,
    };
  }

  if (q.includes('teleport')) {
    const ops: QuantumGateOp[] = [
      { id: 'tp-0', gate: 'H', target: 1 },
      { id: 'tp-1', gate: 'CNOT', control: 1, target: 2 },
      { id: 'tp-2', gate: 'CNOT', control: 0, target: 1 },
      { id: 'tp-3', gate: 'H', target: 0 },
    ];
    const sim = simulateQuantumCircuit(3, ops);
    thoughtSteps.push('Simulated 3-qubit Quantum Teleportation pre-measurement unitary.');
    artifacts.push({
      kind: 'quantum_circuit',
      title: 'Quantum Teleportation (Pre-Measurement)',
      numQubits: 3,
      gates: ops,
      simulation: sim,
    });

    const markdown = [
      '$$|\\psi\\rangle_0|\\Phi^+\\rangle_{12} \\xrightarrow{\\text{CNOT}_{0\\to 1},\\, H_0} \\frac{1}{2}\\sum_{m_0,m_1\\in\\{0,1\\}} |m_0 m_1\\rangle_{01} \\otimes (X^{m_1} Z^{m_0}|\\psi\\rangle)_2$$',
      '1. Share Bell pair $|\\Phi^+\\rangle_{12}$ between Alice ($q_1$) and Bob ($q_2$).',
      '2. Alice applies $\\text{CNOT}_{0\\to 1}$ then $H_0$ and measures $(m_0, m_1)$ (2 classical bits).',
      '3. Bob applies correction $Z^{m_0} X^{m_1}$ to recover $|\\psi\\rangle$ exactly with zero no-cloning violation.',
    ].join('\n');

    return {
      markdown,
      thinkingTrace: thoughtSteps.join('\n'),
      durationMs: Math.max(1, Math.round(performance.now() - start)),
      simulation: sim,
      verifiedArtifacts: artifacts,
      sources,
    };
  }

  if (/\bqft\b|quantum\s+fourier/i.test(q)) {
    const ops: QuantumGateOp[] = [
      { id: 'qft-0', gate: 'H', target: 0 },
      { id: 'qft-1', gate: 'CZ', control: 1, target: 0 },
      { id: 'qft-2', gate: 'H', target: 1 },
      { id: 'qft-3', gate: 'SWAP', control: 0, target: 1 },
    ];
    const sim = simulateQuantumCircuit(2, ops);
    thoughtSteps.push('Evaluated n-qubit QFT definition and 2-qubit circuit.');
    artifacts.push({
      kind: 'quantum_circuit',
      title: '2-Qubit Quantum Fourier Transform (QFT)',
      numQubits: 2,
      gates: ops,
      simulation: sim,
    });

    const markdown = [
      '$$\\text{QFT}|x\\rangle = \\frac{1}{\\sqrt{2^n}} \\sum_{k=0}^{2^n-1} e^{2\\pi i x k / 2^n} |k\\rangle$$',
      '- **Gate complexity:** $O(n^2)$ using Hadamard + controlled phase rotations $R_m$ + bit-reversal SWAPs (vs $O(n 2^n)$ classical FFT).',
    ].join('\n');

    return {
      markdown,
      thinkingTrace: thoughtSteps.join('\n'),
      durationMs: Math.max(1, Math.round(performance.now() - start)),
      simulation: sim,
      verifiedArtifacts: artifacts,
      sources,
    };
  }

  if (/\bbell\s+(?:state|pair|basis|circuit|measurement|test)\b|\bepr\b|\bentangl(?:e|ed|ement)\b/i.test(q)) {
    const preset = QUANTUM_CIRCUIT_PRESETS[0];
    const ops = preset.gates.map((g, idx) => ({ ...g, id: `local-${idx}` }));
    const sim = simulateQuantumCircuit(preset.numQubits, ops);
    thoughtSteps.push('Bell circuit H(q0) -> CNOT(q0->q1), S(rho_0)=1.0000 bit.');
    artifacts.push({
      kind: 'quantum_circuit',
      title: 'Bell State |Φ+⟩',
      numQubits: preset.numQubits,
      gates: ops,
      simulation: sim,
    });

    const markdown = [
      '$$|\\Phi^+\\rangle = \\text{CNOT}_{0 \\to 1}(H \\otimes I)|00\\rangle = \\frac{1}{\\sqrt{2}}(|00\\rangle + |11\\rangle)$$',
      `- **Reduced state:** $\\rho_0 = \\frac{1}{2}I_2$`,
      `- **Entanglement entropy:** $S(\\rho_0) = \\mathbf{${sim.entanglementEntropy.toFixed(4)}\\text{ bit}}$`,
    ].join('\n');

    return {
      markdown,
      thinkingTrace: thoughtSteps.join('\n'),
      durationMs: Math.max(1, Math.round(performance.now() - start)),
      simulation: sim,
      verifiedArtifacts: artifacts,
      sources,
    };
  }

  if (/\bgrover(?:'s)?\b|amplitude\s+amplification|quantum\s+search/i.test(q)) {
    const preset = QUANTUM_CIRCUIT_PRESETS[2];
    const ops = preset.gates.map((g, idx) => ({ ...g, id: `grover-${idx}` }));
    const sim = simulateQuantumCircuit(preset.numQubits, ops);
    const p11 = sim.basisStates.find((b) => b.basis === '11')?.probability ?? 0;
    thoughtSteps.push(`2-qubit Grover: P(|11>) = ${(p11 * 100).toFixed(2)}%.`);
    artifacts.push({
      kind: 'quantum_circuit',
      title: "Grover's 2-Qubit Search (|11⟩)",
      numQubits: preset.numQubits,
      gates: ops,
      simulation: sim,
    });

    const markdown = [
      '$$k = \\left\\lfloor \\frac{\\pi}{4}\\sqrt{N} \\right\\rfloor = 1 \\quad (N = 4)$$',
      '1. Apply $H^{\\otimes 2}|00\\rangle$ for uniform superposition.',
      '2. Apply phase oracle $U_\\omega = \\text{CZ}$ to flip $|11\\rangle$.',
      `3. Apply diffusion $2|s\\rangle\\langle s| - I \\implies P(|11\\rangle) = \\mathbf{${(p11 * 100).toFixed(2)}\\%}$.`,
    ].join('\n');

    return {
      markdown,
      thinkingTrace: thoughtSteps.join('\n'),
      durationMs: Math.max(1, Math.round(performance.now() - start)),
      simulation: sim,
      verifiedArtifacts: artifacts,
      sources,
    };
  }

  if (
    /\bshor(?:'s)?\b|\brsa\b|quantum\s+period(?:\s+finding)?|period[- ]finding|\bfactor(?:ing|ize|ization)\b(?:\s+of)?\s+(?:integers?|numbers?|rsa|n\s*=\s*\d+|\d+)/i.test(
      q
    )
  ) {
    thoughtSteps.push("Shor's factoring N=15, a=7 -> r=4 -> factors 3, 5.");
    const ragHits = searchKnowledgeBase(query, knowledgeDocs, 2);
    ragHits.forEach((h) =>
      sources.push({ title: `${h.documentTitle} (Chunk #${h.chunkIndex + 1})`, snippet: h.snippet, kind: 'local-rag' })
    );

    const markdown = [
      "Shor's algorithm reduces factoring $N$ to quantum period finding of $f(x) = a^x \\bmod N$ via $\\text{QFT}^\\dagger$ in $O(L^3)$ time:",
      '$$p = \\gcd(a^{r/2} - 1, N), \\quad q = \\gcd(a^{r/2} + 1, N)$$',
      '- **Example ($N = 15, a = 7$):** $7^x \\bmod 15$ has period $r = 4 \\implies \\gcd(48, 15) = 3,\\; \\gcd(50, 15) = 5$.',
    ].join('\n');

    return {
      markdown,
      thinkingTrace: thoughtSteps.join('\n'),
      durationMs: Math.max(1, Math.round(performance.now() - start)),
      verifiedArtifacts: artifacts,
      sources,
    };
  }

  if (/\bghz\b|tripartite\s+entangl/i.test(q)) {
    const preset = QUANTUM_CIRCUIT_PRESETS[1];
    const ops = preset.gates.map((g, idx) => ({ ...g, id: `ghz-${idx}` }));
    const sim = simulateQuantumCircuit(preset.numQubits, ops);
    thoughtSteps.push('Simulated 3-qubit GHZ circuit.');
    artifacts.push({
      kind: 'quantum_circuit',
      title: '3-Qubit GHZ State',
      numQubits: preset.numQubits,
      gates: ops,
      simulation: sim,
    });

    const markdown = [
      '$$|\\text{GHZ}_3\\rangle = \\frac{1}{\\sqrt{2}}(|000\\rangle + |111\\rangle)$$',
      `- **Entropy:** $S(\\rho_0) = ${sim.entanglementEntropy.toFixed(4)}\\text{ bit}$`,
    ].join('\n');

    return {
      markdown,
      thinkingTrace: thoughtSteps.join('\n'),
      durationMs: Math.max(1, Math.round(performance.now() - start)),
      simulation: sim,
      verifiedArtifacts: artifacts,
      sources,
    };
  }

  if (/\b(?:pauli|bloch)\b|\b(?:spin|quantum|pauli)\s+commutator\b/i.test(q)) {
    const ops: QuantumGateOp[] = [
      { id: 'h0', gate: 'H', target: 0 },
      { id: 't0', gate: 'T', target: 0 },
    ];
    const sim = simulateQuantumCircuit(1, ops);
    const b = sim.blochVectors[0];
    thoughtSteps.push('Evaluated Bloch vector and Pauli commutator algebra.');
    artifacts.push({
      kind: 'quantum_circuit',
      title: 'T·H|0⟩ Bloch State',
      numQubits: 1,
      gates: ops,
      simulation: sim,
    });

    const markdown = [
      '$$|\\psi\\rangle = \\cos\\tfrac{\\theta}{2}|0\\rangle + e^{i\\phi}\\sin\\tfrac{\\theta}{2}|1\\rangle, \\quad [\\sigma_j, \\sigma_k] = 2i\\varepsilon_{jkl}\\sigma_l$$',
      `- **$T \\cdot H|0\\rangle$ Bloch vector:** $(${b.x.toFixed(4)},\\; ${b.y.toFixed(4)},\\; ${b.z.toFixed(4)})$`,
    ].join('\n');

    return {
      markdown,
      thinkingTrace: thoughtSteps.join('\n'),
      durationMs: Math.max(1, Math.round(performance.now() - start)),
      simulation: sim,
      verifiedArtifacts: artifacts,
      sources,
    };
  }

  // 4b. Propositional Logic Truth Table / Tautology Verifier
  const hasLogicConnective = /(?:<->|<=>|->|=>|∧|∨|¬|⊕|⇔|↔|⇒|\btautology\b|\btruth\s+table\b)/i.test(trimmed);
  if (hasLogicConnective) {
    const extractedFormula = trimmed
      .replace(/^(?:is|check|verify|evaluate|truth\s+table\s+(?:for|of)?|is\s+the\s+formula)\s+/i, '')
      .replace(/\s+(?:a\s+tautology|a\s+contradiction|satisfiable)\??$/i, '')
      .replace(/\?+$/, '')
      .trim();
    if (extractedFormula.length >= 3 && extractedFormula.length <= 120) {
      try {
        const analysis = analyzePropositionalLogic(extractedFormula);
        if (analysis.variables.length >= 1) {
          thoughtSteps.push(
            `Evaluated ${analysis.totalRows} truth-table rows for "${analysis.formula}" -> ${analysis.classification}.`
          );
          const header = `| ${analysis.variables.join(' | ')} | Result |`;
          const sep = `| ${analysis.variables.map(() => '---').join(' | ')} | --- |`;
          const rows = analysis.truthTable.slice(0, 16).map((row) => {
            const vals = analysis.variables.map((v) => (row.assignment[v] ? 'T' : 'F'));
            return `| ${vals.join(' | ')} | **${row.value ? 'T' : 'F'}** |`;
          });
          return {
            markdown: [
              `**Classification:** **${analysis.classification.toUpperCase()}** (${analysis.trueRows}/${analysis.totalRows} true rows)`,
              '',
              header,
              sep,
              ...rows,
            ].join('\n'),
            thinkingTrace: thoughtSteps.join('\n'),
            durationMs: Math.max(1, Math.round(performance.now() - start)),
            verifiedArtifacts: artifacts,
            sources,
            isDeterministicExact: true,
          };
        }
      } catch {
        // fall through
      }
    }
  }

  // 5. Direct numeric evaluation (never evaluate symbolic expressions containing free variables x/t or =)
  const calcMatch = query.match(/^(?:calc(?:ulate)?|eval(?:uate)?|compute|solve|=)\s+(.+)$/i);
  const candidateExpr = calcMatch ? calcMatch[1].trim() : /^[0-9()+\-*/^.,\s]+$/.test(query.trim()) ? query.trim() : null;
  if (
    candidateExpr &&
    !candidateExpr.includes('=') &&
    !/\b[xt]\b/i.test(candidateExpr) &&
    !/\d\s*[xt]\b/i.test(candidateExpr)
  ) {
    try {
      const value = evaluateMathExpression(candidateExpr, 0);
      if (Number.isFinite(value)) {
        thoughtSteps.push(`Evaluated ${candidateExpr} = ${value}.`);
        return {
          markdown: `$$${candidateExpr} = \\mathbf{${value}}$$`,
          thinkingTrace: thoughtSteps.join('\n'),
          durationMs: Math.max(1, Math.round(performance.now() - start)),
          verifiedArtifacts: artifacts,
          sources,
          isDeterministicExact: true,
        };
      }
    } catch {
      // fall through
    }
  }

  // 6. Local RAG retrieval
  const ragMatches = searchKnowledgeBase(query, knowledgeDocs, 2);
  if (ragMatches.length > 0) {
    thoughtSteps.push(`Matched ${ragMatches.length} local note(s) via BM25.`);
    ragMatches.forEach((m) =>
      sources.push({
        title: m.documentTitle,
        snippet: m.snippet,
        kind: 'local-rag',
      })
    );

    const passagesMd = ragMatches
      .map((m) => `**${m.documentTitle}**\n${m.snippet}`)
      .join('\n\n');

    return {
      markdown: passagesMd,
      thinkingTrace: thoughtSteps.join('\n'),
      durationMs: Math.max(1, Math.round(performance.now() - start)),
      verifiedArtifacts: artifacts,
      sources,
    };
  }

  // 7. Concise fallback
  thoughtSteps.push('No offline solver or note matched.');
  const fallbackMd =
    chatStyle === 'hyper-focus'
      ? `No offline solver match for *"${trimmed}"*. Load a local AI model (**Qwen3 Thinking**, **DeepSeek-R1**, or **Gemma 3**) from the model menu for full offline answers, or reconnect for **Gemini 4 Hydrogen**.`
      : `No saved offline answer for *"${trimmed}"* yet. Pick a 100% free local model (**Qwen3 4B Thinking**, **Qwen3 1.7B**, or **Gemma 3**) from the model menu and tap **Load** to chat completely offline, or reconnect for **Gemini 4 Hydrogen**.`;

  return {
    markdown: fallbackMd,
    thinkingTrace: thoughtSteps.join('\n'),
    durationMs: Math.max(1, Math.round(performance.now() - start)),
    verifiedArtifacts: artifacts,
    sources,
  };
}
