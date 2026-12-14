import React, { useEffect, useMemo, useState } from 'react';
import { Plus, Trash2, ArrowRight, RotateCcw, Copy, Check, FileDown } from 'lucide-react';
import {
  QUANTUM_CIRCUIT_PRESETS,
  formatComplex,
  simulateQuantumCircuit,
  type GateType,
  type QuantumGateOp,
} from '../lib/quantumEngine';
import {
  buildExportFilename,
  buildQuantumCircuitPdfBlob,
  triggerBlobDownload,
} from '../lib/exportReports';

export interface ExternalQuantumCircuit {
  numQubits: number;
  gates: QuantumGateOp[];
  key: number;
}

interface QuantumLabViewProps {
  externalCircuit?: ExternalQuantumCircuit | null;
  onSendCircuitToChat: (prompt: string) => void;
}

const GATE_OPTIONS: { value: GateType; label: string; twoQubit?: boolean }[] = [
  { value: 'H', label: 'H (Hadamard)' },
  { value: 'X', label: 'X (Pauli-X)' },
  { value: 'Y', label: 'Y (Pauli-Y)' },
  { value: 'Z', label: 'Z (Pauli-Z)' },
  { value: 'S', label: 'S (Phase π/2)' },
  { value: 'T', label: 'T (π/4 Gate)' },
  { value: 'RX_PI2', label: 'RX(π/2)' },
  { value: 'RY_PI2', label: 'RY(π/2)' },
  { value: 'CNOT', label: 'CNOT (CX)', twoQubit: true },
  { value: 'CZ', label: 'CZ (Controlled-Z)', twoQubit: true },
  { value: 'SWAP', label: 'SWAP', twoQubit: true },
];

export const QuantumLabView: React.FC<QuantumLabViewProps> = ({
  externalCircuit,
  onSendCircuitToChat,
}) => {
  const [numQubits, setNumQubits] = useState<number>(2);
  const [gates, setGates] = useState<QuantumGateOp[]>([
    { id: 'init-1', gate: 'H', target: 0 },
    { id: 'init-2', gate: 'CNOT', control: 0, target: 1 },
  ]);
  const [selectedGate, setSelectedGate] = useState<GateType>('H');
  const [targetQubit, setTargetQubit] = useState<number>(0);
  const [controlQubit, setControlQubit] = useState<number>(0);
  const [copiedCode, setCopiedCode] = useState(false);
  const [exportedPdf, setExportedPdf] = useState(false);

  useEffect(() => {
    if (!externalCircuit) return;
    const clamped = Math.max(1, Math.min(4, externalCircuit.numQubits));
    setNumQubits(clamped);
    setGates(
      externalCircuit.gates.map((g, idx) => ({
        ...g,
        id: `ext-${externalCircuit.key}-${idx}`,
      }))
    );
    setTargetQubit(0);
    setControlQubit(0);
  }, [externalCircuit]);

  const isTwoQubitGate = selectedGate === 'CNOT' || selectedGate === 'CZ' || selectedGate === 'SWAP';

  const result = useMemo(() => simulateQuantumCircuit(numQubits, gates), [numQubits, gates]);

  const handleLoadPreset = (presetId: string) => {
    const preset = QUANTUM_CIRCUIT_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setNumQubits(preset.numQubits);
    setGates(
      preset.gates.map((g, idx) => ({
        ...g,
        id: `${preset.id}-${idx}-${Date.now()}`,
      }))
    );
    setTargetQubit(0);
    setControlQubit(0);
  };

  const handleQubitCountChange = (count: number) => {
    setNumQubits(count);
    setGates((prev) =>
      prev.filter(
        (g) => g.target < count && (g.control === undefined || (g.control < count && g.control !== g.target))
      )
    );
    if (targetQubit >= count) setTargetQubit(0);
    if (controlQubit >= count) setControlQubit(0);
  };

  const handleAddGate = () => {
    let effectiveTarget = targetQubit;
    if (isTwoQubitGate && controlQubit === targetQubit) {
      effectiveTarget = (controlQubit + 1) % numQubits;
    }
    const op: QuantumGateOp = {
      id: `op-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      gate: selectedGate,
      target: effectiveTarget,
      ...(isTwoQubitGate ? { control: controlQubit } : {}),
    };
    setGates((prev) => [...prev, op]);
  };

  const handleRemoveGate = (id: string) => {
    setGates((prev) => prev.filter((g) => g.id !== id));
  };

  const handleCopyQiskit = async () => {
    try {
      await navigator.clipboard.writeText(result.qiskitCode);
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 1600);
    } catch {
      // ignore
    }
  };

  const handleAnalyzeInChat = () => {
    const gateSummary =
      gates.length === 0
        ? 'Identity (no gates)'
        : gates
            .map((g) =>
              g.control !== undefined ? `${g.gate}(q${g.control}->q${g.target})` : `${g.gate}(q${g.target})`
            )
            .join(' -> ');

    const prompt = `Analyze this ${numQubits}-qubit quantum circuit step-by-step: ${gateSummary}. Computed final ket: ${result.diracNotation}. Entanglement entropy S(rho_0) = ${result.entanglementEntropy.toFixed(4)} bits. Derive the matrix evolution and suggest circuit depth optimizations.`;
    onSendCircuitToChat(prompt);
  };

  const handleExportPdf = () => {
    const matchedPreset = QUANTUM_CIRCUIT_PRESETS.find(
      (p) =>
        p.numQubits === numQubits &&
        p.gates.length === gates.length &&
        p.gates.every((pg, idx) => pg.gate === gates[idx]?.gate && pg.target === gates[idx]?.target)
    );
    const title = matchedPreset
      ? `${matchedPreset.name} (${numQubits}-Qubit Circuit)`
      : `${numQubits}-Qubit Quantum Circuit Report`;
    const blob = buildQuantumCircuitPdfBlob({
      title,
      numQubits,
      gates,
      result,
    });
    triggerBlobDownload(blob, buildExportFilename('vibex-quantum-circuit', `${numQubits}q`, 'pdf'));
    setExportedPdf(true);
    window.setTimeout(() => setExportedPdf(false), 2000);
  };

  const svgWidth = Math.max(480, 120 + gates.length * 64);
  const svgHeight = 40 + numQubits * 52;

  return (
    <div
      data-testid="quantum-lab-view"
      className="vb-simple-black h-full overflow-y-auto bg-[var(--vb-bg)] px-4 py-6 pb-14 text-[var(--vb-text)] transition-colors duration-200 lg:px-8"
    >
      <div className="mx-auto max-w-6xl space-y-6">
        {/* Header Row */}
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--vb-border-subtle)] pb-4">
          <div>
            <p className="font-mono text-xs text-[var(--vb-accent-text)]">
              100% Local Statevector Simulator · Exact Complex Arithmetic
            </p>
            <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-[var(--vb-text)]">
              Quantum Circuit Lab
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => setGates([])}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--vb-border)] bg-[var(--vb-surface)] px-3.5 py-2 text-xs font-medium text-[var(--vb-text)] transition-colors hover:bg-[var(--vb-elevated)]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Clear Circuit</span>
            </button>
            <button
              type="button"
              data-testid="lab-export-pdf-btn"
              onClick={handleExportPdf}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--vb-border)] bg-[var(--vb-surface)] px-3.5 py-2 text-xs font-medium text-[var(--vb-text)] transition-colors hover:bg-[var(--vb-elevated)]"
            >
              {exportedPdf ? (
                <>
                  <Check className="h-3.5 w-3.5" />
                  <span>PDF Exported</span>
                </>
              ) : (
                <>
                  <FileDown className="h-3.5 w-3.5" />
                  <span>Export PDF</span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={handleAnalyzeInChat}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--vb-accent)] px-4 py-2 text-xs font-semibold text-[var(--vb-accent-fg)] transition-colors hover:bg-[var(--vb-accent-hover)]"
            >
              <span>Analyze in Vibex Chat</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Presets & Controls */}
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <section className="space-y-4 rounded-2xl border border-[var(--vb-border)] bg-[var(--vb-surface)] p-4 lg:col-span-5">
            <div>
              <h2 className="font-display text-sm font-semibold text-[var(--vb-text)]">
                Algorithm Presets
              </h2>
              <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
                {QUANTUM_CIRCUIT_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => handleLoadPreset(preset.id)}
                    className="rounded-xl border border-[var(--vb-border)] bg-[var(--vb-bg)] px-3 py-2 text-left transition-colors hover:border-[var(--vb-accent)] hover:bg-[var(--vb-elevated)]"
                  >
                    <div className="font-mono text-xs font-semibold text-[var(--vb-text)]">
                      {preset.name}
                    </div>
                    <div className="mt-0.5 text-[11px] text-[var(--vb-muted)]">
                      {preset.numQubits} qubits · {preset.gates.length} gates
                    </div>
                  </button>
                ))}
              </div>
            </div>

            <div className="border-t border-[var(--vb-border-subtle)] pt-4">
              <div className="flex items-center justify-between">
                <label htmlFor="qubit-count-select" className="text-xs font-medium text-[var(--vb-text)]">
                  Register Width
                </label>
                <div className="inline-flex rounded-xl border border-[var(--vb-border)] bg-[var(--vb-bg)] p-0.5">
                  {[1, 2, 3, 4].map((count) => (
                    <button
                      key={count}
                      type="button"
                      onClick={() => handleQubitCountChange(count)}
                      className={`rounded-lg px-2.5 py-1 font-mono text-xs font-medium transition-colors ${
                        numQubits === count
                          ? 'bg-[var(--vb-accent)] font-semibold text-[var(--vb-accent-fg)]'
                          : 'text-[var(--vb-muted)] hover:text-[var(--vb-text)]'
                      }`}
                    >
                      {count}Q
                    </button>
                  ))}
                </div>
              </div>

              <div className="mt-4 grid grid-cols-2 gap-3">
                <div className="col-span-2">
                  <label htmlFor="gate-select" className="mb-1 block text-xs text-[var(--vb-muted)]">
                    Unitary Gate
                  </label>
                  <select
                    id="gate-select"
                    value={selectedGate}
                    onChange={(e) => setSelectedGate(e.target.value as GateType)}
                    className="w-full rounded-xl border border-[var(--vb-border)] bg-[var(--vb-input)] px-3 py-2 font-mono text-xs text-[var(--vb-text)] outline-none focus:border-[var(--vb-accent)]"
                  >
                    {GATE_OPTIONS.map((g) => (
                      <option
                        key={g.value}
                        value={g.value}
                        disabled={Boolean(g.twoQubit && numQubits < 2)}
                      >
                        {g.label}
                      </option>
                    ))}
                  </select>
                </div>

                {isTwoQubitGate && numQubits >= 2 && (
                  <div>
                    <label
                      htmlFor="control-qubit-select"
                      className="mb-1 block text-xs text-[var(--vb-muted)]"
                    >
                      Control Qubit
                    </label>
                    <select
                      id="control-qubit-select"
                      value={controlQubit}
                      onChange={(e) => setControlQubit(Number(e.target.value))}
                      className="w-full rounded-xl border border-[var(--vb-border)] bg-[var(--vb-input)] px-3 py-2 font-mono text-xs text-[var(--vb-text)] outline-none focus:border-[var(--vb-accent)]"
                    >
                      {Array.from({ length: numQubits }, (_, i) => (
                        <option key={i} value={i}>
                          q{i}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div className={isTwoQubitGate && numQubits >= 2 ? '' : 'col-span-2'}>
                  <label
                    htmlFor="target-qubit-select"
                    className="mb-1 block text-xs text-[var(--vb-muted)]"
                  >
                    Target Qubit
                  </label>
                  <select
                    id="target-qubit-select"
                    value={targetQubit}
                    onChange={(e) => setTargetQubit(Number(e.target.value))}
                    className="w-full rounded-xl border border-[var(--vb-border)] bg-[var(--vb-input)] px-3 py-2 font-mono text-xs text-[var(--vb-text)] outline-none focus:border-[var(--vb-accent)]"
                  >
                    {Array.from({ length: numQubits }, (_, i) => (
                      <option key={i} value={i}>
                        q{i}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <button
                type="button"
                onClick={handleAddGate}
                disabled={isTwoQubitGate && numQubits < 2}
                className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-xl border border-[var(--vb-border)] bg-[var(--vb-accent-soft)] px-3 py-2 text-xs font-semibold text-[var(--vb-accent-text)] transition-colors hover:bg-[var(--vb-accent)] hover:text-[var(--vb-accent-fg)] disabled:opacity-40"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Add Gate to Circuit</span>
              </button>
            </div>
          </section>

          {/* Circuit Diagram + Metrics */}
          <section className="flex flex-col justify-between gap-4 rounded-2xl border border-[var(--vb-border)] bg-[var(--vb-surface)] p-4 lg:col-span-7">
            <div>
              <div className="flex items-center justify-between">
                <h2 className="font-display text-sm font-semibold text-[var(--vb-text)]">
                  Quantum Wire Topology
                </h2>
                <span className="font-mono text-xs tabular-nums text-[var(--vb-accent-text)]">
                  Σ|αᵢ|² = {result.normalizationSum.toFixed(6)}
                </span>
              </div>

              <div className="mt-3 overflow-x-auto rounded-xl border border-[var(--vb-border)] bg-[var(--vb-code-bg)] p-3">
                <svg
                  data-testid="quantum-circuit-svg"
                  width={svgWidth}
                  height={svgHeight}
                  viewBox={`0 0 ${svgWidth} ${svgHeight}`}
                  className="block"
                  role="img"
                  aria-label="Quantum circuit diagram"
                >
                  {Array.from({ length: numQubits }, (_, q) => {
                    const y = 32 + q * 52;
                    return (
                      <g key={q}>
                        <text
                          x={12}
                          y={y + 4}
                          fill="var(--vb-muted)"
                          fontSize="12"
                          fontFamily="JetBrains Mono, monospace"
                        >
                          |q{q}⟩
                        </text>
                        <line
                          x1={56}
                          y1={y}
                          x2={svgWidth - 18}
                          y2={y}
                          stroke="var(--vb-border)"
                          strokeWidth="1.5"
                        />
                      </g>
                    );
                  })}

                  {gates.map((op, idx) => {
                    const x = 92 + idx * 64;
                    const yTarget = 32 + op.target * 52;
                    const yControl = op.control !== undefined ? 32 + op.control * 52 : yTarget;

                    if (op.gate === 'CNOT' && op.control !== undefined) {
                      return (
                        <g key={op.id}>
                          <line
                            x1={x}
                            y1={yControl}
                            x2={x}
                            y2={yTarget}
                            stroke="var(--vb-accent)"
                            strokeWidth="2"
                          />
                          <circle cx={x} cy={yControl} r="5.5" fill="var(--vb-accent)" />
                          <circle
                            cx={x}
                            cy={yTarget}
                            r="13"
                            fill="var(--vb-bg)"
                            stroke="var(--vb-accent)"
                            strokeWidth="2"
                          />
                          <line
                            x1={x - 7}
                            y1={yTarget}
                            x2={x + 7}
                            y2={yTarget}
                            stroke="var(--vb-accent)"
                            strokeWidth="1.8"
                          />
                          <line
                            x1={x}
                            y1={yTarget - 7}
                            x2={x}
                            y2={yTarget + 7}
                            stroke="var(--vb-accent)"
                            strokeWidth="1.8"
                          />
                        </g>
                      );
                    }

                    if (op.gate === 'CZ' && op.control !== undefined) {
                      return (
                        <g key={op.id}>
                          <line
                            x1={x}
                            y1={yControl}
                            x2={x}
                            y2={yTarget}
                            stroke="var(--vb-accent2)"
                            strokeWidth="2"
                          />
                          <circle cx={x} cy={yControl} r="5.5" fill="var(--vb-accent2)" />
                          <circle cx={x} cy={yTarget} r="5.5" fill="var(--vb-accent2)" />
                        </g>
                      );
                    }

                    if (op.gate === 'SWAP' && op.control !== undefined) {
                      return (
                        <g key={op.id}>
                          <line
                            x1={x}
                            y1={yControl}
                            x2={x}
                            y2={yTarget}
                            stroke="var(--vb-accent2)"
                            strokeWidth="2"
                          />
                          <text
                            x={x}
                            y={yControl + 5}
                            textAnchor="middle"
                            fill="var(--vb-accent-text)"
                            fontSize="14"
                            fontFamily="JetBrains Mono"
                          >
                            ×
                          </text>
                          <text
                            x={x}
                            y={yTarget + 5}
                            textAnchor="middle"
                            fill="var(--vb-accent-text)"
                            fontSize="14"
                            fontFamily="JetBrains Mono"
                          >
                            ×
                          </text>
                        </g>
                      );
                    }

                    const shortLabel =
                      op.gate === 'RX_PI2' ? 'RX' : op.gate === 'RY_PI2' ? 'RY' : op.gate;
                    return (
                      <g key={op.id}>
                        <rect
                          x={x - 18}
                          y={yTarget - 16}
                          width={36}
                          height={32}
                          rx={8}
                          fill="var(--vb-elevated)"
                          stroke="var(--vb-accent)"
                          strokeWidth="1.5"
                        />
                        <text
                          x={x}
                          y={yTarget + 4}
                          textAnchor="middle"
                          fill="var(--vb-text)"
                          fontSize="12"
                          fontWeight="600"
                          fontFamily="JetBrains Mono, monospace"
                        >
                          {shortLabel}
                        </text>
                      </g>
                    );
                  })}
                </svg>
              </div>

              {/* Gate Sequence List */}
              {gates.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {gates.map((op, i) => (
                    <button
                      key={op.id}
                      type="button"
                      onClick={() => handleRemoveGate(op.id)}
                      aria-label={`Remove step ${i + 1} ${op.gate}`}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--vb-border)] bg-[var(--vb-bg)] px-2.5 py-1 font-mono text-[11px] text-[var(--vb-text)] transition-colors hover:border-[var(--vb-danger)] hover:text-[var(--vb-danger-text)]"
                    >
                      <span>
                        {i + 1}. {op.gate}
                        {op.control !== undefined ? `(q${op.control}→q${op.target})` : `(q${op.target})`}
                      </span>
                      <Trash2 className="h-3 w-3 opacity-70" />
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Key Quantum Metrics */}
            <div className="grid grid-cols-1 gap-3 border-t border-[var(--vb-border-subtle)] pt-4 sm:grid-cols-3">
              <div>
                <div className="text-[11px] text-[var(--vb-muted)]">Entanglement Entropy S(ρ₀)</div>
                <div
                  data-testid="entanglement-entropy"
                  className="mt-1 font-mono text-xl font-bold tabular-nums text-[var(--vb-accent-text)]"
                >
                  {result.entanglementEntropy.toFixed(4)}
                  <span className="ml-1 text-xs font-normal text-[var(--vb-muted)]">bit</span>
                </div>
              </div>
              <div className="sm:col-span-2">
                <div className="text-[11px] text-[var(--vb-muted)]">Resulting Dirac Statevector |ψ⟩</div>
                <div
                  data-testid="dirac-statevector"
                  className="mt-1 truncate font-mono text-sm font-medium text-[var(--vb-text)]"
                  title={result.diracNotation}
                >
                  {result.diracNotation}
                </div>
              </div>
            </div>
          </section>
        </div>

        {/* Probabilities & Bloch Coordinates */}
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <section className="rounded-2xl border border-[var(--vb-border)] bg-[var(--vb-surface)] p-4 lg:col-span-7">
            <h2 className="font-display text-sm font-semibold text-[var(--vb-text)]">
              Computational Basis Probabilities
            </h2>
            <div className="mt-3 space-y-2.5">
              {result.basisStates.map((st) => {
                const pct = st.probability * 100;
                return (
                  <div key={st.basis} className="grid grid-cols-12 items-center gap-2 text-xs">
                    <div className="col-span-2 font-mono font-semibold text-[var(--vb-text)]">
                      |{st.basis}⟩
                    </div>
                    <div className="col-span-5 h-2.5 overflow-hidden rounded-full bg-[var(--vb-elevated)]">
                      <div
                        className="h-full rounded-full bg-[var(--vb-accent)] transition-all duration-200"
                        style={{ width: `${Math.max(pct, pct > 0.01 ? 1.5 : 0)}%` }}
                      />
                    </div>
                    <div className="col-span-2 text-right font-mono tabular-nums text-[var(--vb-accent-text)]">
                      {pct.toFixed(1)}%
                    </div>
                    <div className="col-span-3 truncate text-right font-mono text-[11px] tabular-nums text-[var(--vb-muted)]">
                      {formatComplex(st.amplitude)}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          <section className="rounded-2xl border border-[var(--vb-border)] bg-[var(--vb-surface)] p-4 lg:col-span-5">
            <h2 className="font-display text-sm font-semibold text-[var(--vb-text)]">
              Reduced Bloch Vectors &amp; Purity
            </h2>
            <div className="mt-3 space-y-3">
              {result.blochVectors.map((bv) => (
                <div
                  key={bv.qubit}
                  className="flex items-center justify-between border-b border-[var(--vb-border-subtle)] pb-2.5 last:border-b-0 last:pb-0"
                >
                  <div>
                    <div className="font-mono text-xs font-semibold text-[var(--vb-text)]">
                      Qubit q{bv.qubit}
                    </div>
                    <div className="mt-0.5 font-mono text-[11px] tabular-nums text-[var(--vb-muted)]">
                      (x={bv.x.toFixed(2)}, y={bv.y.toFixed(2)}, z={bv.z.toFixed(2)})
                    </div>
                  </div>
                  <div className="text-right font-mono text-[11px] tabular-nums">
                    <div className="text-[var(--vb-accent-text)]">Tr(ρ²) = {bv.purity.toFixed(3)}</div>
                    <div className="text-[var(--vb-muted)]">P(|1⟩) = {(bv.probOne * 100).toFixed(1)}%</div>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>

        {/* Qiskit Export */}
        <section className="rounded-2xl border border-[var(--vb-border)] bg-[var(--vb-surface)] p-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-sm font-semibold text-[var(--vb-text)]">
              Executable Qiskit Python Implementation
            </h2>
            <button
              type="button"
              onClick={handleCopyQiskit}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--vb-border)] bg-[var(--vb-bg)] px-2.5 py-1 text-xs font-medium text-[var(--vb-text)] transition-colors hover:border-[var(--vb-accent)]"
            >
              {copiedCode ? (
                <>
                  <Check className="h-3.5 w-3.5 text-[var(--vb-accent-text)]" />
                  <span className="text-[var(--vb-accent-text)]">Copied</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  <span>Copy Qiskit</span>
                </>
              )}
            </button>
          </div>
          <pre className="mt-3 overflow-x-auto rounded-xl border border-[var(--vb-border)] bg-[var(--vb-code-bg)] p-3.5 font-mono text-xs leading-relaxed text-[var(--vb-text)]">
            {result.qiskitCode}
          </pre>
        </section>
      </div>
    </div>
  );
};
