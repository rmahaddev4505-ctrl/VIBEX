import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildChatHistoryPdfBlob,
  buildChatSessionPdfBlob,
  buildExportFilename,
  buildMathPlotArtifactPdfBlob,
  buildMatrixArtifactPdfBlob,
  buildQuantumCircuitPdfBlob,
  buildVerifiedArtifactsPdfBlob,
  formatMarkdownForPdf,
  parseMarkdownBlocksForPdf,
  sanitizePdfText,
  serializeChatHistoryJson,
  serializeChatHistoryMarkdown,
} from './exportReports';
import { simulateQuantumCircuit, type QuantumGateOp } from './quantumEngine';
import type { ChatSession, VerifiedArtifact } from '../types';

const SAMPLE_SESSIONS: ChatSession[] = [
  {
    id: 'sess-1',
    title: 'Bell State & Dinner Ideas',
    createdAt: 1734192000000,
    updatedAt: 1734195600000,
    pinned: true,
    messages: [
      {
        id: 'm1',
        role: 'user',
        content: 'Explain Bell state |Φ+⟩ and give a quick egg fried rice recipe.',
        timestamp: 1734192000000,
      },
      {
        id: 'm2',
        role: 'assistant',
        content:
          '**Bell State** $|\\Phi^+\\rangle = \\frac{|00\\rangle + |11\\rangle}{\\sqrt{2}}$ has entropy $S(\\rho_0) = 1.0$ bit.\n\n**Garlic Egg Fried Rice**: Scramble 2 eggs with cold rice and soy sauce.',
        timestamp: 1734192060000,
        modelLabel: 'Gemini 4 Hydrogen',
        sources: [{ title: 'Quantum Info Notes', uri: 'https://example.com/bell', kind: 'web' }],
      },
    ],
  },
  {
    id: 'sess-2',
    title: 'Weekend Study Plan',
    createdAt: 1734180000000,
    updatedAt: 1734181000000,
    messages: [
      {
        id: 'm3',
        role: 'user',
        content: 'Plan a 2-hour math review.',
        timestamp: 1734180000000,
      },
      {
        id: 'm4',
        role: 'assistant',
        content: 'Hour 1: Linear algebra eigenvalues. Hour 2: Practice proofs.',
        timestamp: 1734180050000,
        modelLabel: 'Gemini 3.5 Flash Lite',
      },
    ],
  },
];

test('sanitizePdfText and formatMarkdownForPdf convert math Unicode cleanly to WinAnsi text', () => {
  assert.equal(sanitizePdfText('|Φ+⟩ → Σ|αᵢ|² = 1'), '|Phi+> -> Sum|alpha_i|^2 = 1');
  const md = formatMarkdownForPdf('## Heading\n**Bold** and `$|00\\rangle$` with `code`');
  assert.match(md, /Heading/);
  assert.match(md, /Bold/);
  assert.doesNotMatch(md, /\*\*/);
});

test('buildExportFilename builds date-stamped safe filenames', () => {
  const name = buildExportFilename('vibex-chat', 'Bell State |Φ+⟩ & Notes!', 'pdf', 1734192000000);
  assert.equal(name, 'vibex-chat-bell-state-phi-notes-2024-12-14.pdf');
});

test('serializeChatHistoryJson and serializeChatHistoryMarkdown export all sessions cleanly', () => {
  const jsonStr = serializeChatHistoryJson(SAMPLE_SESSIONS, 1734195600000);
  const parsed = JSON.parse(jsonStr);
  assert.equal(parsed.app, 'Vibex');
  assert.equal(parsed.totalSessions, 2);
  assert.equal(parsed.totalMessages, 4);
  assert.equal(parsed.sessions[0].title, 'Bell State & Dinner Ideas');

  const md = serializeChatHistoryMarkdown(SAMPLE_SESSIONS, 1734195600000);
  assert.match(md, /# Vibex Chat History Export/);
  assert.match(md, /Bell State & Dinner Ideas \[Pinned\]/);
  assert.match(md, /Weekend Study Plan/);
  assert.match(md, /Vibex - created by Mahaddev/);
});

test('buildChatSessionPdfBlob and buildChatHistoryPdfBlob produce valid binary PDF documents', async () => {
  const singleBlob = buildChatSessionPdfBlob(SAMPLE_SESSIONS[0], 1734195600000);
  const singleHeader = new TextDecoder().decode(new Uint8Array(await singleBlob.arrayBuffer()).slice(0, 8));
  assert.match(singleHeader, /^%PDF-1\./);
  assert.ok(singleBlob.size > 1500);

  const historyBlob = buildChatHistoryPdfBlob(SAMPLE_SESSIONS, 1734195600000);
  const historyHeader = new TextDecoder().decode(new Uint8Array(await historyBlob.arrayBuffer()).slice(0, 8));
  assert.match(historyHeader, /^%PDF-1\./);
  assert.ok(historyBlob.size > singleBlob.size);
});

test('buildQuantumCircuitPdfBlob generates a valid formatted PDF with circuit simulation data', async () => {
  const gates: QuantumGateOp[] = [
    { id: 'g1', gate: 'H', target: 0 },
    { id: 'g2', gate: 'CNOT', control: 0, target: 1 },
  ];
  const sim = simulateQuantumCircuit(2, gates);
  const pdfBlob = buildQuantumCircuitPdfBlob({
    title: 'Bell State |Φ+⟩ Verification',
    numQubits: 2,
    gates,
    result: sim,
  });

  const bytes = new Uint8Array(await pdfBlob.arrayBuffer());
  const header = new TextDecoder().decode(bytes.slice(0, 8));
  assert.match(header, /^%PDF-1\./);
  assert.ok(pdfBlob.size > 2000);
});

test('formatMarkdownForPdf and buildChatSessionPdfBlob format LaTeX, tables, code blocks, and reasoning steps cleanly', async () => {
  const latexClean = formatMarkdownForPdf(
    'Given \\(100\\) and $\\text{Aarav} \\equiv 4 \\pmod{7}$, $\\lvert \\text{Bhavna} - \\text{Chirag} \\rvert = 13$ ($42 = 2 \\times 3 \\times 7$).'
  );
  assert.match(latexClean, /100/);
  assert.match(latexClean, /Aarav == 4 \(mod 7\)/);
  assert.match(latexClean, /\|Bhavna - Chirag\| = 13/);
  assert.match(latexClean, /2 x 3 x 7/);

  const richSession: ChatSession = {
    id: 'sess-rich',
    title: 'Constraint Proof & Code Report',
    createdAt: 1734192000000,
    updatedAt: 1734192120000,
    messages: [
      {
        id: 'r1',
        role: 'user',
        content: 'Verify candidates for Aarav in \\(1..99\\).',
        timestamp: 1734192000000,
      },
      {
        id: 'r2',
        role: 'assistant',
        modelLabel: 'Local Verified Engine',
        thinkingTrace: 'Checked 18, 53, 88 exhaustively via CRT.',
        content: [
          '### Step 1: Verification Table',
          '',
          '| Aarav | Bhavna | Chirag | Verification |',
          '| --- | --- | --- | --- |',
          '| **18** | 22 | 110 | Fails: exceeds 99 |',
          '| **53** | 55 | 42 | Fails: $42 = 2 \\times 3 \\times 7$ |',
          '',
          '- Candidate 18 fails',
          '- Candidate 53 fails',
          '',
          '```ts',
          'const valid = [18, 53, 88];',
          '```',
        ].join('\n'),
        timestamp: 1734192060000,
      },
    ],
  };

  const basePdf = buildChatSessionPdfBlob(richSession, 1734192120000, { includeReasoning: false });
  const withReasoningPdf = buildChatSessionPdfBlob(richSession, 1734192120000, {
    includeReasoning: true,
  });
  const header = new TextDecoder().decode(new Uint8Array(await withReasoningPdf.arrayBuffer()).slice(0, 8));
  assert.match(header, /^%PDF-1\./);
  assert.ok(withReasoningPdf.size > basePdf.size, 'Reasoning trace option should expand PDF content');
});

test('balanced LaTeX cleaning and markdown blockquote/divider parsing produce clean PDF structures', () => {
  const nested = formatMarkdownForPdf(
    '$|\\Phi^+\\rangle = \\frac{\\ket{00} + \\ket{11}}{\\sqrt{2}}$ and $\\boxed{\\frac{1}{\\sqrt{2}}}$'
  );
  assert.doesNotMatch(nested, /\\frac|\\sqrt|\\ket|\\boxed/);
  assert.match(nested, /sqrt\(2\)/);
  assert.match(nested, /\|00>/);

  const blocks = parseMarkdownBlocksForPdf('> Key insight here\n\n---\n\n- Step 1\n  cont line');
  assert.equal(blocks[0].kind, 'blockquote');
  assert.equal(blocks[1].kind, 'divider');
  assert.equal(blocks[2].kind, 'list');
  if (blocks[2].kind === 'list') {
    assert.match(blocks[2].items[0], /Step 1\ncont line/);
  }
});

test('buildChatSessionPdfBlob renders rich verified quantum, matrix, and plot artifacts and standalone dossiers', async () => {
  const bellGates: QuantumGateOp[] = [
    { id: 'q1', gate: 'H', target: 0 },
    { id: 'q2', gate: 'CNOT', control: 0, target: 1 },
  ];
  const bellSim = simulateQuantumCircuit(2, bellGates);

  const quantumArt: VerifiedArtifact = {
    kind: 'quantum_circuit',
    title: 'Bell State Circuit',
    numQubits: 2,
    gates: bellGates,
    simulation: bellSim,
  };
  const matrixArt: VerifiedArtifact = {
    kind: 'matrix_algebra',
    title: 'Pauli-Z & Hadamard Analysis',
    matrixA: [
      [1, 0],
      [0, -1],
    ],
    determinant: -1,
    trace: 0,
    eigenvalues: ['1', '-1'],
    isSymmetric: true,
    isUnitary: true,
    inverse: [
      [1, 0],
      [0, -1],
    ],
  };
  const plotArt: VerifiedArtifact = {
    kind: 'math_plot',
    title: 'Sine Wave Check',
    expression: 'sin(x)',
    evaluatedAtX: 0,
    evaluatedValue: 0,
    derivativeAtX: 1,
    integralBounds: [0, Math.PI],
    integralValue: 2,
    xMin: -3.14,
    xMax: 3.14,
    points: [
      { x: -3.14, y: 0 },
      { x: -1.57, y: -1 },
      { x: 0, y: 0 },
      { x: 1.57, y: 1 },
      { x: 3.14, y: 0 },
    ],
  };

  const sessionWithArtifacts: ChatSession = {
    id: 'sess-quantum',
    title: 'Quantum Circuit, Matrix & Plot Session',
    createdAt: 1734192000000,
    updatedAt: 1734192180000,
    messages: [
      {
        id: 'u1',
        role: 'user',
        content: 'Simulate Bell state |Phi+>, analyze Z matrix, and plot sin(x).',
        timestamp: 1734192000000,
      },
      {
        id: 'a1',
        role: 'assistant',
        modelLabel: 'Gemini 4 Hydrogen',
        thinkingTrace: 'Verified circuit statevector and entanglement entropy.',
        content: '> Verified locally with exact complex arithmetic.\n\nFinal entropy is $1.0$ bit.',
        verifiedArtifacts: [quantumArt, matrixArt, plotArt],
        timestamp: 1734192060000,
      },
    ],
  };

  const withoutArtifacts = buildChatSessionPdfBlob(sessionWithArtifacts, 1734192200000, {
    includeArtifacts: false,
  });
  const withArtifacts = buildChatSessionPdfBlob(sessionWithArtifacts, 1734192200000, {
    includeReasoning: true,
    includeArtifacts: true,
    includeQiskitCode: true,
  });

  const fullBytes = new Uint8Array(await withArtifacts.arrayBuffer());
  assert.match(new TextDecoder().decode(fullBytes.slice(0, 8)), /^%PDF-1\./);
  assert.ok(
    withArtifacts.size > withoutArtifacts.size + 1500,
    'Full visual quantum/matrix/plot artifacts should substantially enrich the PDF'
  );

  const dossierBlob = buildVerifiedArtifactsPdfBlob(sessionWithArtifacts, 1734192200000, true);
  assert.match(
    new TextDecoder().decode(new Uint8Array(await dossierBlob.arrayBuffer()).slice(0, 8)),
    /^%PDF-1\./
  );
  assert.ok(dossierBlob.size > 3000);

  const matrixBlob = buildMatrixArtifactPdfBlob(matrixArt, 1734192200000);
  assert.match(
    new TextDecoder().decode(new Uint8Array(await matrixBlob.arrayBuffer()).slice(0, 8)),
    /^%PDF-1\./
  );

  const plotBlob = buildMathPlotArtifactPdfBlob(plotArt, 1734192200000);
  assert.match(
    new TextDecoder().decode(new Uint8Array(await plotBlob.arrayBuffer()).slice(0, 8)),
    /^%PDF-1\./
  );
});
