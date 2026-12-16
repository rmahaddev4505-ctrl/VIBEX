import test from 'node:test';
import assert from 'node:assert/strict';
import {
  QUANTUM_CIRCUIT_PRESETS,
  simulateQuantumCircuit,
  solveQuantumQueryLocally,
} from './quantumEngine';

test('Bell state |Phi+> produces exact 50/50 amplitudes and 1.0 bit entanglement entropy', () => {
  const result = simulateQuantumCircuit(2, [
    { id: '1', gate: 'H', target: 0 },
    { id: '2', gate: 'CNOT', control: 0, target: 1 },
  ]);

  assert.ok(Math.abs(result.normalizationSum - 1) < 1e-9);
  assert.ok(Math.abs(result.basisStates[0].probability - 0.5) < 1e-9); // |00>
  assert.ok(Math.abs(result.basisStates[1].probability) < 1e-9); // |01>
  assert.ok(Math.abs(result.basisStates[2].probability) < 1e-9); // |10>
  assert.ok(Math.abs(result.basisStates[3].probability - 0.5) < 1e-9); // |11>
  assert.ok(Math.abs(result.entanglementEntropy - 1) < 1e-9);
});

test('Grover 2-qubit preset amplifies |11> to probability 1.0', () => {
  const grover = QUANTUM_CIRCUIT_PRESETS.find((p) => p.id === 'grover-2q');
  assert.ok(grover);
  const result = simulateQuantumCircuit(
    grover.numQubits,
    grover.gates.map((g, i) => ({ ...g, id: `g-${i}` }))
  );
  const p11 = result.basisStates.find((b) => b.basis === '11')?.probability ?? 0;
  assert.ok(Math.abs(p11 - 1) < 1e-9);
  assert.ok(Math.abs(result.entanglementEntropy) < 1e-9);
});

test('Bloch vector for H|0> lies on +X axis and S*H|0> lies on +Y axis', () => {
  const plus = simulateQuantumCircuit(1, [{ id: 'h', gate: 'H', target: 0 }]);
  assert.ok(Math.abs(plus.blochVectors[0].x - 1) < 1e-9);
  assert.ok(Math.abs(plus.blochVectors[0].y) < 1e-9);
  assert.ok(Math.abs(plus.blochVectors[0].z) < 1e-9);

  const plusI = simulateQuantumCircuit(1, [
    { id: 'h', gate: 'H', target: 0 },
    { id: 's', gate: 'S', target: 0 },
  ]);
  assert.ok(Math.abs(plusI.blochVectors[0].x) < 1e-9);
  assert.ok(Math.abs(plusI.blochVectors[0].y - 1) < 1e-9);
  assert.ok(Math.abs(plusI.blochVectors[0].z) < 1e-9);
});

test('Offline local solver handles Bell, Grover, Shor, matrices, integrals, custom circuits, and RAG', () => {
  const bell = solveQuantumQueryLocally('Construct a Bell state and calculate entanglement entropy');
  assert.match(bell.markdown, /1\.0000/);
  assert.ok(bell.simulation);
  assert.ok(bell.verifiedArtifacts.some((a) => a.kind === 'quantum_circuit'));

  const grover = solveQuantumQueryLocally('Explain Grover search for 2 qubits');
  assert.match(grover.markdown, /100\.00\\%/);

  const shor = solveQuantumQueryLocally('How does Shor algorithm factor N=15?');
  assert.match(shor.markdown, /gcd/);

  const matrixRes = solveQuantumQueryLocally('Compute eigenvalues of [[2,1],[1,2]]');
  assert.ok(matrixRes.verifiedArtifacts.some((a) => a.kind === 'matrix_algebra'));
  assert.match(matrixRes.markdown, /3/);

  const integralRes = solveQuantumQueryLocally('Integrate sin(x)^2 from 0 to pi');
  assert.ok(integralRes.verifiedArtifacts.some((a) => a.kind === 'math_plot'));
  assert.match(integralRes.markdown, /1\.57079/);

  const customCircuit = solveQuantumQueryLocally('Simulate H(q0) -> T(q0) -> CNOT(q0, q1)');
  assert.ok(customCircuit.verifiedArtifacts.some((a) => a.kind === 'quantum_circuit'));
  assert.ok(customCircuit.thinkingTrace.length > 10);

  const ragRes = solveQuantumQueryLocally('Explain surface code error threshold and ML-KEM');
  assert.ok(ragRes.sources.length >= 1);
  assert.equal(ragRes.sources[0].kind, 'local-rag');
});

test('Offline local solver supports Casual vs Hyper-Focus modes, QALR solvers, and VCAR RAG', () => {
  const casualGreet = solveQuantumQueryLocally('Hey, how are you?', undefined, 'general-scientist', 'casual');
  assert.match(casualGreet.markdown, /Hey|good|Vibex/i);

  const focusGreet = solveQuantumQueryLocally('Hey, how are you?', undefined, 'general-scientist', 'hyper-focus');
  assert.match(focusGreet.markdown, /Hyper-Focus/i);

  const seriesRes = solveQuantumQueryLocally('Find the next number in series 2, 6, 12, 20, 30', undefined, 'math-olympiad', 'hyper-focus');
  assert.match(seriesRes.markdown, /42/);

  const quadRes = solveQuantumQueryLocally('Solve x^2 - 5x + 6 = 0', undefined, 'math-olympiad', 'hyper-focus');
  assert.match(quadRes.markdown, /3/);
  assert.ok(quadRes.verifiedArtifacts.some((a) => a.kind === 'math_plot'));

  const combRes = solveQuantumQueryLocally('Calculate 10C3', undefined, 'math-olympiad', 'casual');
  assert.match(combRes.markdown, /120/);

  const vcarRes = solveQuantumQueryLocally('Explain VCAR syllogism and weaken an argument rules', undefined, 'general-scientist', 'casual');
  assert.ok(vcarRes.sources.length >= 1);
  assert.match(vcarRes.markdown, /VCAR|Syllogism|Weaken/i);
});

test('Offline solver handles CHSH inequality, Quantum Teleportation, QFT, and propositional logic truth tables', () => {
  const chsh = solveQuantumQueryLocally('Derive the CHSH Bell inequality Tsirelson bound');
  assert.match(chsh.markdown, /2\.8284/);
  assert.ok(chsh.verifiedArtifacts.some((a) => a.kind === 'quantum_circuit'));

  const tp = solveQuantumQueryLocally('Explain quantum teleportation protocol');
  assert.match(tp.markdown, /no-cloning/i);
  assert.ok(tp.verifiedArtifacts.some((a) => a.kind === 'quantum_circuit'));

  const qft = solveQuantumQueryLocally('Explain Quantum Fourier Transform QFT');
  assert.match(qft.markdown, /O\(n\^2\)/);

  const logic = solveQuantumQueryLocally('Is (P -> Q) <-> (~Q -> ~P) a tautology?');
  assert.match(logic.markdown, /TAUTOLOGY/);
  assert.equal(logic.isDeterministicExact, true);

  const symEq = solveQuantumQueryLocally('Compute x^2 + 3x');
  assert.equal(symEq.isDeterministicExact, undefined);
  assert.doesNotMatch(symEq.markdown, /x\^2 \+ 3x = \\mathbf\{0\}/);
});

test('Tightened quantum triggers ignore everyday words like factors, orbital period, amplitude, and doorbell', () => {
  for (const everydayPrompt of [
    'What factors cause economic inflation?',
    'What is the orbital period of Mars?',
    'How does wave amplitude affect sound loudness?',
    'Why is a doorbell ringing louder inside a hallway?',
  ]) {
    const res = solveQuantumQueryLocally(everydayPrompt);
    assert.equal(
      res.verifiedArtifacts.length,
      0,
      `Did not expect quantum artifact for "${everydayPrompt}"`
    );
  }
});
