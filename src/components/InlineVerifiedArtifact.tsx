import React, { useState } from 'react';
import { CheckCircle2, Atom, ArrowUpRight, Grid3x3, TrendingUp, FileDown } from 'lucide-react';
import type {
  MathPlotArtifact,
  MatrixArtifact,
  QuantumCircuitArtifact,
  VerifiedArtifact,
} from '../types';
import type { QuantumGateOp } from '../lib/quantumEngine';
import {
  buildExportFilename,
  buildMathPlotArtifactPdfBlob,
  buildMatrixArtifactPdfBlob,
  buildQuantumCircuitPdfBlob,
  triggerBlobDownload,
} from '../lib/exportReports';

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
      className="vb-fade-up my-2.5 rounded-xl border border-[var(--vb-border)] bg-[var(--vb-bg)] p-3.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Atom className="h-4 w-4 text-[var(--vb-accent-text)]" />
          <span className="font-display text-xs font-semibold text-[var(--vb-text)]">
            {artifact.title}
          </span>
          <span className="inline-flex items-center gap-1 font-mono text-[11px] text-[var(--vb-accent2-text)]">
            <CheckCircle2 className="h-3 w-3" />
            <span>Verified</span>
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            data-testid="artifact-export-pdf-btn"
            onClick={() => {
              const blob = buildQuantumCircuitPdfBlob({
                title: artifact.title,
                numQubits,
                gates,
                result: simulation,
              });
              triggerBlobDownload(
                blob,
                buildExportFilename('vibex-quantum-circuit', artifact.title, 'pdf')
              );
            }}
            className="inline-flex items-center gap-1 rounded-lg border border-[var(--vb-border)] bg-[var(--vb-surface)] px-2 py-1 text-[11px] font-medium text-[var(--vb-text)] transition-colors hover:bg-[var(--vb-elevated)]"
          >
            <FileDown className="h-3 w-3" />
            <span>Export PDF</span>
          </button>

          {onOpenCircuitInLab && (
            <button
              type="button"
              onClick={() => onOpenCircuitInLab(numQubits, gates)}
              className="inline-flex items-center gap-1 rounded-lg border border-[var(--vb-border)] bg-[var(--vb-accent-soft)] px-2 py-1 text-[11px] font-medium text-[var(--vb-accent-text)] transition-colors hover:bg-[var(--vb-accent)] hover:text-[var(--vb-accent-fg)]"
            >
              <span>Open in Lab</span>
              <ArrowUpRight className="h-3 w-3" />
            </button>
          )}
        </div>
      </div>

      {/* Compact SVG Wire Diagram */}
      <div className="mt-2.5 overflow-x-auto rounded-lg border border-[var(--vb-border-subtle)] bg-[var(--vb-surface)] p-2">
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
                <text
                  x={8}
                  y={y + 4}
                  fill="var(--vb-muted)"
                  fontSize="11"
                  fontFamily="JetBrains Mono, monospace"
                >
                  |q{q}⟩
                </text>
                <line
                  x1={46}
                  y1={y}
                  x2={svgWidth - 12}
                  y2={y}
                  stroke="var(--vb-border)"
                  strokeWidth="1.4"
                />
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
                  <line x1={x} y1={yC} x2={x} y2={yT} stroke="var(--vb-accent)" strokeWidth="1.8" />
                  <circle cx={x} cy={yC} r="4.5" fill="var(--vb-accent)" />
                  <circle
                    cx={x}
                    cy={yT}
                    r="10"
                    fill="var(--vb-surface)"
                    stroke="var(--vb-accent)"
                    strokeWidth="1.8"
                  />
                  <line x1={x - 5} y1={yT} x2={x + 5} y2={yT} stroke="var(--vb-accent)" strokeWidth="1.5" />
                  <line x1={x} y1={yT - 5} x2={x} y2={yT + 5} stroke="var(--vb-accent)" strokeWidth="1.5" />
                </g>
              );
            }
            if ((op.gate === 'CZ' || op.gate === 'SWAP') && op.control !== undefined) {
              return (
                <g key={op.id}>
                  <line x1={x} y1={yC} x2={x} y2={yT} stroke="var(--vb-accent2)" strokeWidth="1.8" />
                  <circle cx={x} cy={yC} r="4.5" fill="var(--vb-accent2)" />
                  <circle cx={x} cy={yT} r="4.5" fill="var(--vb-accent2)" />
                </g>
              );
            }
            const label = op.gate === 'RX_PI2' ? 'RX' : op.gate === 'RY_PI2' ? 'RY' : op.gate;
            return (
              <g key={op.id}>
                <rect
                  x={x - 14}
                  y={yT - 12}
                  width={28}
                  height={24}
                  rx={5}
                  fill="var(--vb-accent-soft)"
                  stroke="var(--vb-accent)"
                  strokeWidth="1.4"
                />
                <text
                  x={x}
                  y={yT + 4}
                  textAnchor="middle"
                  fill="var(--vb-text)"
                  fontSize="10"
                  fontWeight="600"
                  fontFamily="JetBrains Mono, monospace"
                >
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
            <div key={st.basis} className="flex items-center gap-2 font-mono text-[11px] tabular-nums">
              <span className="w-12 text-[var(--vb-text)]">|{st.basis}⟩</span>
              <div className="h-2 flex-1 overflow-hidden rounded bg-[var(--vb-elevated)]">
                <div
                  className="h-full rounded bg-[var(--vb-accent)]"
                  style={{ width: `${Math.max(st.probability * 100, 2)}%` }}
                />
              </div>
              <span className="w-12 text-right text-[var(--vb-accent-text)]">
                {(st.probability * 100).toFixed(1)}%
              </span>
            </div>
          ))}
        </div>

        <div className="flex flex-col justify-between gap-1 border-t border-[var(--vb-border-subtle)] pt-2 font-mono text-[11px] sm:border-t-0 sm:border-l sm:pt-0 sm:pl-3">
          <div className="text-[var(--vb-muted)]">
            Entropy S(ρ₀):{' '}
            <span className="tabular-nums text-[var(--vb-accent-text)]">
              {simulation.entanglementEntropy.toFixed(4)} bit
            </span>
          </div>
          <div className="text-[var(--vb-muted)]">
            Norm Σ|αᵢ|²:{' '}
            <span className="tabular-nums text-[var(--vb-accent-text)]">
              {simulation.normalizationSum.toFixed(6)}
            </span>
          </div>
          <div className="truncate text-[var(--vb-text)]" title={simulation.diracNotation}>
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
      <div className="mb-1 font-mono text-[10px] text-[var(--vb-muted)]">{label}</div>
      <div
        className="inline-grid gap-1 rounded-lg border border-[var(--vb-border-subtle)] bg-[var(--vb-surface)] p-2 font-mono text-xs tabular-nums text-[var(--vb-text)]"
        style={{ gridTemplateColumns: `repeat(${m[0]?.length || 1}, minmax(2.5rem, auto))` }}
      >
        {m.flatMap((row, r) =>
          row.map((val, c) => (
            <span key={`${r}-${c}`} className="px-1 text-right">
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
      className="vb-fade-up my-2.5 rounded-xl border border-[var(--vb-border)] bg-[var(--vb-bg)] p-3.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Grid3x3 className="h-4 w-4 text-[var(--vb-accent-text)]" />
          <span className="font-display text-xs font-semibold text-[var(--vb-text)]">
            {artifact.title}
          </span>
          <span className="inline-flex items-center gap-1 font-mono text-[11px] text-[var(--vb-accent2-text)]">
            <CheckCircle2 className="h-3 w-3" />
            <span>Verified</span>
          </span>
        </div>
        <button
          type="button"
          data-testid="artifact-export-pdf-btn"
          onClick={() => {
            const blob = buildMatrixArtifactPdfBlob(artifact);
            triggerBlobDownload(blob, buildExportFilename('vibex-matrix', artifact.title, 'pdf'));
          }}
          className="inline-flex items-center gap-1 rounded-lg border border-[var(--vb-border)] bg-[var(--vb-surface)] px-2 py-1 text-[11px] font-medium text-[var(--vb-text)] transition-colors hover:bg-[var(--vb-elevated)]"
        >
          <FileDown className="h-3 w-3" />
          <span>Export PDF</span>
        </button>
      </div>

      <div className="mt-3 flex flex-wrap gap-4">
        {renderMatrixTable(artifact.matrixA, 'Matrix A')}
        {artifact.inverse && renderMatrixTable(artifact.inverse, 'Inverse A⁻¹')}
        {artifact.commutator && renderMatrixTable(artifact.commutator, 'Commutator [A, B]')}
      </div>

      <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 border-t border-[var(--vb-border-subtle)] pt-2.5 font-mono text-xs tabular-nums text-[var(--vb-muted)]">
        <span>
          det(A) = <strong className="text-[var(--vb-accent-text)]">{artifact.determinant}</strong>
        </span>
        <span>
          Tr(A) = <strong className="text-[var(--vb-text)]">{artifact.trace}</strong>
        </span>
        <span>
          λ = <strong className="text-[var(--vb-accent2-text)]">{artifact.eigenvalues.join(', ')}</strong>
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
      className="vb-fade-up my-2.5 rounded-xl border border-[var(--vb-border)] bg-[var(--vb-bg)] p-3.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <TrendingUp className="h-4 w-4 text-[var(--vb-accent-text)]" />
          <span className="font-display text-xs font-semibold text-[var(--vb-text)]">
            {artifact.title}
          </span>
          <span className="inline-flex items-center gap-1 font-mono text-[11px] text-[var(--vb-accent2-text)]">
            <CheckCircle2 className="h-3 w-3" />
            <span>Verified</span>
          </span>
        </div>
        <button
          type="button"
          data-testid="artifact-export-pdf-btn"
          onClick={() => {
            const blob = buildMathPlotArtifactPdfBlob(artifact);
            triggerBlobDownload(blob, buildExportFilename('vibex-plot', artifact.title, 'pdf'));
          }}
          className="inline-flex items-center gap-1 rounded-lg border border-[var(--vb-border)] bg-[var(--vb-surface)] px-2 py-1 text-[11px] font-medium text-[var(--vb-text)] transition-colors hover:bg-[var(--vb-elevated)]"
        >
          <FileDown className="h-3 w-3" />
          <span>Export PDF</span>
        </button>
      </div>

      <div className="mt-2.5 overflow-x-auto rounded-lg border border-[var(--vb-border-subtle)] bg-[var(--vb-surface)] p-2">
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
          {zeroY !== null && (
            <line x1={pad} y1={zeroY} x2={width - pad} y2={zeroY} stroke="var(--vb-border)" strokeWidth="1" />
          )}
          {zeroX !== null && (
            <line x1={zeroX} y1={pad} x2={zeroX} y2={height - pad} stroke="var(--vb-border)" strokeWidth="1" />
          )}

          <path d={pathD} fill="none" stroke="var(--vb-accent)" strokeWidth="2.2" strokeLinejoin="round" />

          {hovered && (
            <g>
              <line
                x1={mapX(hovered.x)}
                y1={pad}
                x2={mapX(hovered.x)}
                y2={height - pad}
                stroke="var(--vb-accent2)"
                strokeDasharray="3 3"
                strokeWidth="1"
              />
              <circle cx={mapX(hovered.x)} cy={mapY(hovered.y)} r="4" fill="var(--vb-accent2)" />
            </g>
          )}

          <text x={pad} y={height - 6} fill="var(--vb-muted)" fontSize="10" fontFamily="JetBrains Mono, monospace">
            x ∈ [{xMin.toFixed(1)}, {xMax.toFixed(1)}]
          </text>
          <text
            x={width - pad}
            y={height - 6}
            textAnchor="end"
            fill="var(--vb-accent-text)"
            fontSize="10"
            fontFamily="JetBrains Mono, monospace"
          >
            {hovered
              ? `(${hovered.x.toFixed(2)}, ${hovered.y.toFixed(3)})`
              : `y ∈ [${yMin.toFixed(2)}, ${yMax.toFixed(2)}]`}
          </text>
        </svg>
      </div>

      <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 font-mono text-xs tabular-nums text-[var(--vb-muted)]">
        {artifact.evaluatedValue !== undefined && (
          <span>
            f({artifact.evaluatedAtX ?? 0}) ={' '}
            <strong className="text-[var(--vb-text)]">{artifact.evaluatedValue.toFixed(5)}</strong>
          </span>
        )}
        {artifact.derivativeAtX !== undefined && (
          <span>
            f&apos;({artifact.evaluatedAtX ?? 0}) ={' '}
            <strong className="text-[var(--vb-accent-text)]">{artifact.derivativeAtX.toFixed(5)}</strong>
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
            ] = <strong className="text-[var(--vb-accent-text)]">{artifact.integralValue.toFixed(6)}</strong>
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
