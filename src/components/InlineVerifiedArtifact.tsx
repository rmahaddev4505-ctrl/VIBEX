import React, { useState } from 'react';
import { CheckCircle2, Atom, ArrowUpRight, Grid3x3, TrendingUp } from 'lucide-react';
import type {
  MathPlotArtifact,
  MatrixArtifact,
  QuantumCircuitArtifact,
  VerifiedArtifact,
} from '../types';
import type { QuantumGateOp } from '../lib/quantumEngine';

interface InlineVerifiedArtifactProps {
  artifact: VerifiedArtifact;
  onOpenCircuitInLab?: (numQubits: number, gates: QuantumGateOp[]) => void;
}

const QuantumArtifactCard: React.FC<{
  artifact: QuantumCircuitArtifact;
  onOpenCircuitInLab?: (numQubits: number, gates: QuantumGateOp[]) => void;
}> = ({ artifact, onOpenCircuitInLab }) => {
  const { numQubits, gates, simulation } = artifact;
  const svgWidth = Math.max(360, 96 + gates.length * 52);
  const svgHeight = 32 + numQubits * 40;
  const topStates = simulation.basisStates.filter((b) => b.probability > 0.001).slice(0, 6);

  return (
    <div
      data-testid="verified-quantum-artifact"
      className="my-3 rounded-lg border border-[#182942] bg-[#070b14] p-3.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Atom className="h-4 w-4 text-[#ff1744]" />
          <span className="font-display text-xs font-semibold text-white">{artifact.title}</span>
          <span className="inline-flex items-center gap-1 font-mono text-[11px] text-[#60a5fa]">
            <CheckCircle2 className="h-3 w-3" />
            <span>Verified Locally</span>
          </span>
        </div>

        {onOpenCircuitInLab && (
          <button
            type="button"
            onClick={() => onOpenCircuitInLab(numQubits, gates)}
            className="inline-flex items-center gap-1 rounded border border-[#ff1744]/50 bg-[#1a090e] px-2 py-1 text-[11px] font-medium text-[#ff6b81] transition-colors hover:bg-[#ff1744] hover:text-[#050507]"
          >
            <span>Open in Quantum Lab</span>
            <ArrowUpRight className="h-3 w-3" />
          </button>
        )}
      </div>

      {/* Compact SVG Wire Diagram */}
      <div className="mt-2.5 overflow-x-auto rounded border border-[#162238] bg-[#050507] p-2">
        <svg
          width={svgWidth}
          height={svgHeight}
          viewBox={`0 0 ${svgWidth} ${svgHeight}`}
          className="block"
          role="img"
          aria-label={artifact.title}
        >
          {Array.from({ length: numQubits }, (_, q) => {
            const y = 24 + q * 40;
            return (
              <g key={q}>
                <text x={8} y={y + 4} fill="#8d96a8" fontSize="11" fontFamily="JetBrains Mono, monospace">
                  |q{q}⟩
                </text>
                <line x1={46} y1={y} x2={svgWidth - 12} y2={y} stroke="#282028" strokeWidth="1.4" />
              </g>
            );
          })}
          {gates.map((op, idx) => {
            const x = 76 + idx * 52;
            const yT = 24 + op.target * 40;
            const yC = op.control !== undefined ? 24 + op.control * 40 : yT;
            if (op.gate === 'CNOT' && op.control !== undefined) {
              return (
                <g key={op.id}>
                  <line x1={x} y1={yC} x2={x} y2={yT} stroke="#ff1744" strokeWidth="1.8" />
                  <circle cx={x} cy={yC} r="4.5" fill="#ff1744" />
                  <circle cx={x} cy={yT} r="10" fill="#0b0b10" stroke="#ff1744" strokeWidth="1.8" />
                  <line x1={x - 5} y1={yT} x2={x + 5} y2={yT} stroke="#ff1744" strokeWidth="1.5" />
                  <line x1={x} y1={yT - 5} x2={x} y2={yT + 5} stroke="#ff1744" strokeWidth="1.5" />
                </g>
              );
            }
            if ((op.gate === 'CZ' || op.gate === 'SWAP') && op.control !== undefined) {
              return (
                <g key={op.id}>
                  <line x1={x} y1={yC} x2={x} y2={yT} stroke="#2979ff" strokeWidth="1.8" />
                  <circle cx={x} cy={yC} r="4.5" fill="#2979ff" />
                  <circle cx={x} cy={yT} r="4.5" fill="#2979ff" />
                </g>
              );
            }
            const label = op.gate === 'RX_PI2' ? 'RX' : op.gate === 'RY_PI2' ? 'RY' : op.gate;
            return (
              <g key={op.id}>
                <rect x={x - 14} y={yT - 12} width={28} height={24} rx={5} fill="#180a0f" stroke="#ff1744" strokeWidth="1.4" />
                <text x={x} y={yT + 4} textAnchor="middle" fill="#fff" fontSize="10" fontWeight="600" fontFamily="JetBrains Mono, monospace">
                  {label}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      {/* Verified Probabilities & Entropy */}
      <div className="mt-2.5 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          {topStates.map((st) => (
            <div key={st.basis} className="flex items-center gap-2 text-[11px] font-mono tabular-nums">
              <span className="w-12 text-white">|{st.basis}⟩</span>
              <div className="h-2 flex-1 overflow-hidden rounded bg-[#14191b]">
                <div
                  className="h-full rounded bg-gradient-to-r from-[#b71c1c] to-[#ff1744]"
                  style={{ width: `${Math.max(st.probability * 100, 2)}%` }}
                />
              </div>
              <span className="w-12 text-right text-[#60a5fa]">{(st.probability * 100).toFixed(1)}%</span>
            </div>
          ))}
        </div>

        <div className="flex flex-col justify-between gap-1 border-t border-[#142238] pt-2 text-[11px] font-mono sm:border-t-0 sm:border-l sm:pt-0 sm:pl-3">
          <div className="text-[#98a0b0]">
            Entropy S(ρ₀): <span className="tabular-nums text-[#60a5fa]">{simulation.entanglementEntropy.toFixed(4)} bit</span>
          </div>
          <div className="text-[#98a0b0]">
            Norm Σ|αᵢ|²: <span className="tabular-nums text-[#60a5fa]">{simulation.normalizationSum.toFixed(6)}</span>
          </div>
          <div className="truncate text-white" title={simulation.diracNotation}>
            |ψ⟩ = {simulation.diracNotation}
          </div>
        </div>
      </div>
    </div>
  );
};

const MatrixArtifactCard: React.FC<{ artifact: MatrixArtifact }> = ({ artifact }) => {
  const renderMatrixTable = (m: number[][], label: string) => (
    <div>
      <div className="mb-1 font-mono text-[10px] text-[#8d96a8]">{label}</div>
      <div className="inline-grid gap-1 rounded border border-[#1d2229] bg-[#050507] p-2 font-mono text-xs tabular-nums text-white"
        style={{ gridTemplateColumns: `repeat(${m[0]?.length || 1}, minmax(2.5rem, auto))` }}
      >
        {m.flatMap((row, r) =>
          row.map((val, c) => (
            <span key={`${r}-${c}`} className="text-right px-1">
              {Number.isInteger(val) ? val : val.toFixed(3)}
            </span>
          ))
        )}
      </div>
    </div>
  );

  return (
    <div
      data-testid="verified-matrix-artifact"
      className="my-3 rounded-lg border border-[#182942] bg-[#070b14] p-3.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Grid3x3 className="h-4 w-4 text-[#ff1744]" />
          <span className="font-display text-xs font-semibold text-white">{artifact.title}</span>
        </div>
        <span className="inline-flex items-center gap-1 font-mono text-[11px] text-[#60a5fa]">
          <CheckCircle2 className="h-3 w-3" />
          <span>Exact Linear Algebra</span>
        </span>
      </div>

      <div className="mt-3 flex flex-wrap gap-4">
        {renderMatrixTable(artifact.matrixA, 'Matrix A')}
        {artifact.inverse && renderMatrixTable(artifact.inverse, 'Inverse A⁻¹')}
        {artifact.commutator && renderMatrixTable(artifact.commutator, 'Commutator [A, B]')}
      </div>

      <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 border-t border-[#142238] pt-2.5 font-mono text-xs tabular-nums text-[#cfd5e2]">
        <span>
          det(A) = <strong className="text-[#60a5fa]">{artifact.determinant}</strong>
        </span>
        <span>
          Tr(A) = <strong className="text-white">{artifact.trace}</strong>
        </span>
        <span>
          λ = <strong className="text-[#ff6b81]">{artifact.eigenvalues.join(', ')}</strong>
        </span>
        <span className="text-[#98a0b0]">
          {artifact.isSymmetric ? 'Symmetric' : 'Asymmetric'} · {artifact.isUnitary ? 'Unitary' : 'Non-unitary'}
        </span>
      </div>
    </div>
  );
};

const MathPlotArtifactCard: React.FC<{ artifact: MathPlotArtifact }> = ({ artifact }) => {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const { points, xMin, xMax } = artifact;
  const width = 460;
  const height = 180;
  const pad = 26;

  if (points.length < 2) return null;

  const yValues = points.map((p) => p.y);
  let yMin = Math.min(...yValues);
  let yMax = Math.max(...yValues);
  if (Math.abs(yMax - yMin) < 1e-6) {
    yMin -= 1;
    yMax += 1;
  }
  const yPad = (yMax - yMin) * 0.12;
  yMin -= yPad;
  yMax += yPad;

  const mapX = (x: number) => pad + ((x - xMin) / (xMax - xMin || 1)) * (width - pad * 2);
  const mapY = (y: number) => height - pad - ((y - yMin) / (yMax - yMin || 1)) * (height - pad * 2);

  const pathD = points
    .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${mapX(pt.x).toFixed(1)} ${mapY(pt.y).toFixed(1)}`)
    .join(' ');

  const zeroY = yMin <= 0 && yMax >= 0 ? mapY(0) : null;
  const zeroX = xMin <= 0 && xMax >= 0 ? mapX(0) : null;
  const hovered = hoverIdx !== null ? points[hoverIdx] : null;

  return (
    <div
      data-testid="verified-plot-artifact"
      className="my-3 rounded-lg border border-[#182942] bg-[#070b14] p-3.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <TrendingUp className="h-4 w-4 text-[#ff1744]" />
          <span className="font-display text-xs font-semibold text-white">{artifact.title}</span>
        </div>
        <span className="inline-flex items-center gap-1 font-mono text-[11px] text-[#60a5fa]">
          <CheckCircle2 className="h-3 w-3" />
          <span>Verified Numerically</span>
        </span>
      </div>

      <div className="mt-2.5 overflow-x-auto rounded border border-[#162238] bg-[#050507] p-2">
        <svg
          width="100%"
          viewBox={`0 0 ${width} ${height}`}
          className="block max-h-48 cursor-crosshair"
          role="img"
          aria-label={`Plot of ${artifact.expression}`}
          onMouseMove={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            const relX = ((e.clientX - rect.left) / rect.width) * width;
            const norm = Math.max(0, Math.min(1, (relX - pad) / (width - pad * 2)));
            setHoverIdx(Math.round(norm * (points.length - 1)));
          }}
          onMouseLeave={() => setHoverIdx(null)}
        >
          {/* Axes */}
          {zeroY !== null && (
            <line x1={pad} y1={zeroY} x2={width - pad} y2={zeroY} stroke="#2a2430" strokeWidth="1" />
          )}
          {zeroX !== null && (
            <line x1={zeroX} y1={pad} x2={zeroX} y2={height - pad} stroke="#2a2430" strokeWidth="1" />
          )}

          {/* Curve */}
          <path d={pathD} fill="none" stroke="#ff1744" strokeWidth="2" strokeLinejoin="round" />

          {/* Hover Probe */}
          {hovered && (
            <g>
              <line
                x1={mapX(hovered.x)}
                y1={pad}
                x2={mapX(hovered.x)}
                y2={height - pad}
                stroke="#2979ff"
                strokeDasharray="3 3"
                strokeWidth="1"
              />
              <circle cx={mapX(hovered.x)} cy={mapY(hovered.y)} r="4" fill="#60a5fa" />
            </g>
          )}

          <text x={pad} y={height - 6} fill="#7d8699" fontSize="10" fontFamily="JetBrains Mono, monospace">
            x ∈ [{xMin.toFixed(1)}, {xMax.toFixed(1)}]
          </text>
          <text x={width - pad} y={height - 6} textAnchor="end" fill="#60a5fa" fontSize="10" fontFamily="JetBrains Mono, monospace">
            {hovered
              ? `(${hovered.x.toFixed(2)}, ${hovered.y.toFixed(3)})`
              : `y ∈ [${yMin.toFixed(2)}, ${yMax.toFixed(2)}]`}
          </text>
        </svg>
      </div>

      <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 font-mono text-xs tabular-nums text-[#cfd5e2]">
        {artifact.evaluatedValue !== undefined && (
          <span>
            f({artifact.evaluatedAtX ?? 0}) ={' '}
            <strong className="text-white">{artifact.evaluatedValue.toFixed(5)}</strong>
          </span>
        )}
        {artifact.derivativeAtX !== undefined && (
          <span>
            f&apos;({artifact.evaluatedAtX ?? 0}) ={' '}
            <strong className="text-[#ff6b81]">{artifact.derivativeAtX.toFixed(5)}</strong>
          </span>
        )}
        {artifact.integralValue !== undefined && artifact.integralBounds && (
          <span>
            ∫[
            {Math.abs(artifact.integralBounds[0] - Math.PI) < 1e-6
              ? 'π'
              : Number(artifact.integralBounds[0].toFixed(4))}
            ,{' '}
            {Math.abs(artifact.integralBounds[1] - Math.PI) < 1e-6
              ? 'π'
              : Number(artifact.integralBounds[1].toFixed(4))}
            ] = <strong className="text-[#60a5fa]">{artifact.integralValue.toFixed(6)}</strong>
          </span>
        )}
      </div>
    </div>
  );
};

export const InlineVerifiedArtifact: React.FC<InlineVerifiedArtifactProps> = ({
  artifact,
  onOpenCircuitInLab,
}) => {
  if (artifact.kind === 'quantum_circuit') {
    return <QuantumArtifactCard artifact={artifact} onOpenCircuitInLab={onOpenCircuitInLab} />;
  }
  if (artifact.kind === 'matrix_algebra') {
    return <MatrixArtifactCard artifact={artifact} />;
  }
  return <MathPlotArtifactCard artifact={artifact} />;
};
