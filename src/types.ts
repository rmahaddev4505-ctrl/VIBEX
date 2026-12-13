import type { QuantumGateOp, QuantumSimulationResult } from './lib/quantumEngine';

export type WorkspaceView = 'chat' | 'quantum-lab' | 'security' | 'apk-builder';

export type EngineMode = 'gemini-4-hydrogen' | 'local-offline';

export type ReasoningTier = 'LOW' | 'MEDIUM' | 'HIGH' | 'XHIGH';

export type DomainPersona =
  | 'quantum-physicist'
  | 'math-olympiad'
  | 'cryptography'
  | 'general-scientist';

export type ChatStyle = 'casual' | 'hyper-focus';

export interface ImageAttachment {
  fileName: string;
  mimeType: string;
  dataUrl: string;
}

export interface QuantumCircuitArtifact {
  kind: 'quantum_circuit';
  title: string;
  numQubits: number;
  gates: QuantumGateOp[];
  simulation: QuantumSimulationResult;
}

export interface MatrixArtifact {
  kind: 'matrix_algebra';
  title: string;
  matrixA: number[][];
  matrixB?: number[][];
  determinant: number;
  trace: number;
  eigenvalues: string[];
  isSymmetric: boolean;
  isUnitary: boolean;
  inverse?: number[][] | null;
  product?: number[][] | null;
  commutator?: number[][] | null;
}

export interface MathPlotArtifact {
  kind: 'math_plot';
  title: string;
  expression: string;
  evaluatedAtX?: number;
  evaluatedValue?: number;
  derivativeAtX?: number;
  integralBounds?: [number, number];
  integralValue?: number;
  xMin: number;
  xMax: number;
  points: { x: number; y: number }[];
}

export type VerifiedArtifact =
  | QuantumCircuitArtifact
  | MatrixArtifact
  | MathPlotArtifact;

export interface CitationSource {
  title: string;
  uri?: string;
  snippet?: string;
  kind: 'web' | 'local-rag';
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: number;
  engineUsed?: EngineMode;
  modelLabel?: string;
  reasoningLevel?: ReasoningTier;
  personaUsed?: DomainPersona;
  durationMs?: number;
  isError?: boolean;
  imageAttachment?: ImageAttachment;
  thinkingTrace?: string;
  verifiedArtifacts?: VerifiedArtifact[];
  sources?: CitationSource[];
}

export type LocalLlmStatus = 'idle' | 'downloading' | 'ready' | 'generating' | 'error';

export interface LocalLlmState {
  status: LocalLlmStatus;
  backend: 'webgpu' | 'wasm' | null;
  progress: number;
  statusText: string;
  modelId: string;
  error?: string;
}

export interface ChatSession {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  messages: ChatMessage[];
}

export interface KnowledgeDocument {
  id: string;
  title: string;
  category: string;
  content: string;
  chunks: string[];
  createdAt: number;
  updatedAt: number;
  builtIn?: boolean;
}

export interface SecuritySettings {
  airGappedEnforced: boolean;
  privacyBlurOnUnfocus: boolean;
  vaultEncryptionEnabled: boolean;
  autoLockMinutes: number;
}
