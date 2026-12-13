import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowUp,
  Square,
  ShieldCheck,
  Cpu,
  Zap,
  Copy,
  Check,
  AlertTriangle,
  WifiOff,
  Sparkles,
  Globe,
  ImagePlus,
  X,
  ChevronDown,
  ChevronRight,
  Brain,
  BookOpen,
  ExternalLink,
  Target,
  MessageCircle,
  Mic,
  MicOff,
  Download,
  RotateCcw,
  Power,
} from 'lucide-react';
import type {
  ChatMessage,
  ChatStyle,
  DomainPersona,
  EngineMode,
  ImageAttachment,
  LocalLlmState,
  ReasoningTier,
} from '../types';
import type { QuantumGateOp } from '../lib/quantumEngine';
import { MarkdownMath } from './MarkdownMath';
import { InlineVerifiedArtifact } from './InlineVerifiedArtifact';

interface ChatWorkspaceProps {
  messages: ChatMessage[];
  engineMode: EngineMode;
  reasoningLevel: ReasoningTier;
  persona: DomainPersona;
  chatStyle: ChatStyle;
  enableSearch: boolean;
  airGappedEnforced: boolean;
  apiConfigured: boolean | null;
  isStreaming: boolean;
  streamingStatus: string | null;
  ragDocumentCount: number;
  localLlmState: LocalLlmState;
  onChangeEngineMode: (mode: EngineMode) => void;
  onChangeReasoningLevel: (level: ReasoningTier) => void;
  onChangePersona: (persona: DomainPersona) => void;
  onChangeChatStyle: (style: ChatStyle) => void;
  onToggleSearch: (enabled: boolean) => void;
  onSendMessage: (prompt: string, imageAttachment?: ImageAttachment) => void;
  onRetryMessage: (failedAssistantMsgId: string) => void;
  onStopStreaming: () => void;
  onLoadLocalLlm: () => void;
  onUnloadLocalLlm: () => void;
  onDisableAirGap: () => void;
  onOpenCircuitInLab: (numQubits: number, gates: QuantumGateOp[]) => void;
}

const ONLINE_STARTER_PROMPTS = [
  {
    title: 'QALR Quantitative & Series',
    prompt: 'Find the next number in the series 2, 6, 12, 20, 30 and explain the pattern.',
  },
  {
    title: 'Quantum Circuit & Entropy',
    prompt:
      'Simulate H(q0) -> T(q0) -> CNOT(q0, q1) and compute its basis probabilities and entanglement entropy.',
  },
  {
    title: 'VCAR Analytical Reasoning',
    prompt:
      'Explain VCAR syllogism rules, necessary vs sufficient conditions, and how to weaken an argument.',
  },
  {
    title: 'Matrix & Calculus Verification',
    prompt: 'Integrate sin(x)^2 from 0 to pi and plot the curve with verified quadrature.',
  },
];

const REASONING_TIERS: { value: ReasoningTier; label: string }[] = [
  { value: 'LOW', label: 'Low' },
  { value: 'MEDIUM', label: 'Med' },
  { value: 'HIGH', label: 'High' },
  { value: 'XHIGH', label: 'XHigh' },
];

const PERSONA_OPTIONS: { value: DomainPersona; label: string }[] = [
  { value: 'quantum-physicist', label: 'Quantum Physicist' },
  { value: 'math-olympiad', label: 'QALR & Math' },
  { value: 'cryptography', label: 'Cryptography' },
  { value: 'general-scientist', label: 'General & VCAR' },
];

const MAX_IMAGE_BYTES = 4 * 1024 * 1024;
const ALLOWED_IMAGE_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);

interface BrowserSpeechRecognition {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

export const ChatWorkspace: React.FC<ChatWorkspaceProps> = ({
  messages,
  engineMode,
  reasoningLevel,
  persona,
  chatStyle,
  enableSearch,
  airGappedEnforced,
  apiConfigured,
  isStreaming,
  streamingStatus,
  ragDocumentCount,
  localLlmState,
  onChangeEngineMode,
  onChangeReasoningLevel,
  onChangePersona,
  onChangeChatStyle,
  onToggleSearch,
  onSendMessage,
  onRetryMessage,
  onStopStreaming,
  onLoadLocalLlm,
  onUnloadLocalLlm,
  onDisableAirGap,
  onOpenCircuitInLab,
}) => {
  const [input, setInput] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [attachedImage, setAttachedImage] = useState<ImageAttachment | null>(null);
  const [attachError, setAttachError] = useState<string | null>(null);
  const [expandedThoughts, setExpandedThoughts] = useState<Record<string, boolean>>({});
  const [isListening, setIsListening] = useState(false);
  const [speechSupported, setSpeechSupported] = useState(false);

  const bottomRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);

  useEffect(() => {
    const win = window as unknown as {
      SpeechRecognition?: new () => BrowserSpeechRecognition;
      webkitSpeechRecognition?: new () => BrowserSpeechRecognition;
    };
    setSpeechSupported(Boolean(win.SpeechRecognition || win.webkitSpeechRecognition));
    return () => {
      recognitionRef.current?.stop();
    };
  }, []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [
    messages.length,
    messages[messages.length - 1]?.content,
    messages[messages.length - 1]?.verifiedArtifacts?.length,
  ]);

  const toggleVoiceInput = () => {
    const win = window as unknown as {
      SpeechRecognition?: new () => BrowserSpeechRecognition;
      webkitSpeechRecognition?: new () => BrowserSpeechRecognition;
    };
    const SpeechCtor = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SpeechCtor) return;

    if (isListening) {
      recognitionRef.current?.stop();
      setIsListening(false);
      return;
    }

    try {
      const recognition = new SpeechCtor();
      recognition.lang = 'en-US';
      recognition.interimResults = false;
      recognition.continuous = false;
      recognition.onresult = (event) => {
        const transcript = event.results?.[0]?.[0]?.transcript?.trim();
        if (transcript) {
          setInput((prev) => (prev ? `${prev} ${transcript}` : transcript));
        }
      };
      recognition.onerror = () => setIsListening(false);
      recognition.onend = () => setIsListening(false);
      recognitionRef.current = recognition;
      recognition.start();
      setIsListening(true);
    } catch {
      setIsListening(false);
    }
  };

  const readImageFile = (file: File) => {
    setAttachError(null);
    if (!ALLOWED_IMAGE_TYPES.has(file.type)) {
      setAttachError('Unsupported format. Upload PNG, JPEG, or WebP problem images.');
      return;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      setAttachError('Image exceeds 4 MB limit. Please compress or crop the equation.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setAttachedImage({
          fileName: file.name || 'equation-image.png',
          mimeType: file.type,
          dataUrl: reader.result,
        });
      }
    };
    reader.readAsDataURL(file);
  };

  const handleImageFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      readImageFile(file);
    }
    e.target.value = '';
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (const item of Array.from(items)) {
      if (item.type.startsWith('image/')) {
        const file = item.getAsFile();
        if (file) {
          e.preventDefault();
          readImageFile(file);
          return;
        }
      }
    }
  };

  const handleSubmit = (e?: React.FormEvent) => {
    e?.preventDefault();
    const trimmed = input.trim();
    if ((!trimmed && !attachedImage) || isStreaming) return;
    const effectivePrompt =
      trimmed || 'Solve the mathematical, QALR, or quantum problem shown in this image step by step.';
    const pendingImg = attachedImage ?? undefined;
    setInput('');
    setAttachedImage(null);
    setAttachError(null);
    onSendMessage(effectivePrompt, pendingImg);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    }
  };

  const handleCopyMessage = async (msg: ChatMessage) => {
    try {
      await navigator.clipboard.writeText(msg.content);
      setCopiedId(msg.id);
      window.setTimeout(() => setCopiedId(null), 1600);
    } catch {
      // ignore clipboard errors
    }
  };

  const toggleThought = (msgId: string) => {
    setExpandedThoughts((prev) => ({ ...prev, [msgId]: !prev[msgId] }));
  };

  const effectiveMode: EngineMode = airGappedEnforced ? 'local-offline' : engineMode;
  const isOffline = effectiveMode === 'local-offline';
  const isHyperFocus = chatStyle === 'hyper-focus';

  return (
    <div className="flex h-full min-h-0 flex-col bg-[#050507]">
      {/* Minimal Gemini-Style Top Bar */}
      <div className="flex items-center justify-between gap-2 border-b border-[#181926] bg-[#08090f] px-2.5 py-1.5 sm:flex-wrap sm:gap-2.5 sm:px-4 sm:py-2.5 lg:px-6">
        <div className="flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto sm:flex-initial sm:flex-wrap sm:gap-2.5">
          <div
            role="group"
            aria-label="AI Engine Mode"
            className="inline-flex shrink-0 items-center rounded-xl border border-[#1d2233] bg-[#050507] p-0.5"
          >
            <button
              type="button"
              disabled={airGappedEnforced}
              title="Smart auto-routing: Gemini 3.1 Flash Lite for instant chat + Gemini 4 Hydrogen for deep reasoning"
              onClick={() => onChangeEngineMode('gemini-4-hydrogen')}
              className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium whitespace-nowrap transition-colors sm:gap-1.5 sm:px-3 sm:py-1.5 sm:text-xs ${
                !isOffline
                  ? 'bg-[#ff1744] text-white font-semibold'
                  : 'text-[#9aa4b8] hover:text-white disabled:cursor-not-allowed disabled:opacity-40'
              }`}
            >
              <Zap className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
              <span className="sm:hidden">Gemini</span>
              <span className="hidden sm:inline">Gemini Auto</span>
            </button>
            <button
              type="button"
              onClick={() => onChangeEngineMode('local-offline')}
              className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium whitespace-nowrap transition-colors sm:gap-1.5 sm:px-3 sm:py-1.5 sm:text-xs ${
                isOffline
                  ? 'bg-[#2979ff] text-white font-semibold'
                  : 'text-[#9aa4b8] hover:text-white'
              }`}
            >
              <Cpu className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
              <span className="sm:hidden">Offline</span>
              <span className="hidden sm:inline">Local Offline (Free)</span>
            </button>
          </div>

          <div
            role="group"
            aria-label="Conversation Style"
            data-testid="chat-style-toggle"
            className="inline-flex shrink-0 items-center rounded-xl border border-[#1d2233] bg-[#050507] p-0.5"
          >
            <button
              type="button"
              aria-pressed={!isHyperFocus}
              onClick={() => onChangeChatStyle('casual')}
              className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium whitespace-nowrap transition-colors sm:gap-1.5 sm:px-2.5 sm:py-1.5 sm:text-xs ${
                !isHyperFocus
                  ? 'bg-[#0c1e3a] text-[#60a5fa] border border-[#2979ff]/50'
                  : 'text-[#8f99ad] hover:text-white'
              }`}
            >
              <MessageCircle className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
              <span>Casual</span>
            </button>
            <button
              type="button"
              aria-pressed={isHyperFocus}
              onClick={() => onChangeChatStyle('hyper-focus')}
              className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium whitespace-nowrap transition-colors sm:gap-1.5 sm:px-2.5 sm:py-1.5 sm:text-xs ${
                isHyperFocus
                  ? 'bg-[#220a11] text-[#ff4d6d] border border-[#ff1744]/50'
                  : 'text-[#8f99ad] hover:text-white'
              }`}
            >
              <Target className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
              <span className="sm:hidden">Focus</span>
              <span className="hidden sm:inline">Hyper-Focus</span>
            </button>
          </div>
        </div>

        <div className="hidden shrink-0 items-center gap-2 text-xs text-[#98a0b0] sm:flex">
          {airGappedEnforced ? (
            <div className="flex items-center gap-2 text-[#60a5fa]">
              <WifiOff className="h-3.5 w-3.5" />
              <span className="font-mono">Air-Gapped · {ragDocumentCount} RAG Docs</span>
              <button
                type="button"
                onClick={onDisableAirGap}
                className="ml-1 text-[#ff6b81] underline underline-offset-4 hover:text-[#ff1744]"
              >
                Disable
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-1.5 font-mono text-[11px]">
              <ShieldCheck className="h-3.5 w-3.5 text-[#60a5fa]" />
              <span className="text-[#60a5fa]">AES-256</span>
              <span aria-hidden="true" className="text-[#4a5060]">
                ·
              </span>
              <span className="text-[#9fa7b8]">{ragDocumentCount} RAG Packs</span>
              {apiConfigured === false && !isOffline && (
                <>
                  <span aria-hidden="true" className="text-[#4a5060]">
                    ·
                  </span>
                  <span className="text-[#ff8a9e]">API key not set</span>
                </>
              )}
            </div>
          )}
        </div>
      </div>

      {/* In-Browser WebGPU/Wasm Neural AI Control Strip (Local Offline Mode Only) */}
      {isOffline && (
        <div
          data-testid="local-neural-bar"
          className="border-b border-[#162238] bg-[#070a12] px-2.5 py-1.5 sm:px-4 sm:py-2 lg:px-6"
        >
          <div className="mx-auto flex max-w-3xl items-center justify-between gap-2 text-xs sm:flex-wrap sm:gap-2.5">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 truncate font-mono text-[10px] sm:flex-wrap sm:gap-2 sm:text-[11px]">
                <span className="font-semibold text-[#60a5fa]">
                  <span className="sm:hidden">Local AI</span>
                  <span className="hidden sm:inline">In-Browser Neural AI</span>
                </span>
                <span aria-hidden="true" className="text-[#4a5060]">
                  ·
                </span>
                <span className="text-[#d6e0f2]">
                  <span className="sm:hidden">Qwen2.5</span>
                  <span className="hidden sm:inline">Qwen2.5-0.5B (q4)</span>
                </span>
                <span aria-hidden="true" className="hidden text-[#4a5060] sm:inline">
                  ·
                </span>
                <span className="hidden tabular-nums text-[#96a3ba] sm:inline">
                  {localLlmState.statusText}
                </span>
              </div>
              {localLlmState.status === 'downloading' && (
                <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[#131d30]">
                  <div
                    className="h-full rounded-full bg-[#2979ff] transition-all duration-200"
                    style={{ width: `${Math.max(3, localLlmState.progress)}%` }}
                  />
                </div>
              )}
            </div>

            <div className="flex shrink-0 items-center gap-2">
              {localLlmState.status === 'ready' || localLlmState.status === 'generating' ? (
                <button
                  type="button"
                  data-testid="unload-local-llm-btn"
                  disabled={localLlmState.status === 'generating'}
                  onClick={onUnloadLocalLlm}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#24324e] bg-[#0b1222] px-2.5 py-1 text-[11px] font-medium text-[#9cb4db] transition-colors hover:border-[#ff1744]/60 hover:text-[#ff6b81] disabled:opacity-40"
                >
                  <Power className="h-3 w-3" />
                  <span>Unload</span>
                </button>
              ) : (
                <button
                  type="button"
                  data-testid="load-local-llm-btn"
                  disabled={localLlmState.status === 'downloading'}
                  onClick={onLoadLocalLlm}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#2979ff]/60 bg-[#0a1a33] px-2.5 py-1 text-[11px] font-semibold text-[#60a5fa] transition-colors hover:bg-[#2979ff] hover:text-white disabled:cursor-wait disabled:opacity-60 sm:px-3"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>
                    {localLlmState.status === 'downloading' ? (
                      `Loading ${localLlmState.progress}%`
                    ) : localLlmState.status === 'error' ? (
                      'Retry AI'
                    ) : (
                      <>
                        <span className="sm:hidden">Load AI</span>
                        <span className="hidden sm:inline">Load Local AI (~350 MB)</span>
                      </>
                    )}
                  </span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Messages Viewport */}
      <div
        data-testid="chat-scroll-region"
        className="min-h-0 flex-1 overflow-y-auto px-4 py-6 lg:px-8"
      >
        <div className="mx-auto flex min-h-full w-full max-w-3xl flex-col gap-6">
          {messages.length === 0 ? (
            <div className="my-auto flex flex-col items-center justify-center py-8 text-center">
              <p className="font-mono text-xs tracking-wide text-[#60a5fa]">
                {isHyperFocus
                  ? 'HYPER-FOCUS MODE · DIRECT PROBLEM SOLVING ONLY'
                  : isOffline
                    ? localLlmState.status === 'ready'
                      ? `100% FREE IN-BROWSER NEURAL AI (${localLlmState.backend?.toUpperCase() || 'WASM'}) · QALR · VCAR · QUANTUM`
                      : '100% FREE LOCAL ENGINE · QALR · VCAR · QUANTUM · EVERYDAY CHAT'
                    : 'GEMINI SMART ROUTING · INSTANT CHAT · VERIFIED QALR, VCAR & QUANTUM'}
              </p>
              <h1 className="vibex-gemini-title mt-2 font-display text-4xl font-bold tracking-tight sm:text-5xl [text-wrap:balance]">
                {isHyperFocus ? 'Focus. Solve. Verify.' : 'Hello, Mahaddev'}
              </h1>
              <p className="mt-3 max-w-xl text-sm leading-relaxed text-[#9ca6ba] sm:text-base">
                {isHyperFocus
                  ? 'Zero small talk. Paste any QALR, VCAR, quantum physics, matrix, or calculus problem for an immediate step-by-step verified solution.'
                  : isOffline
                    ? 'Ask anything—chat casually or throw complex QALR, VCAR, quantum mechanics, and math problems at the local offline engine.'
                    : 'Ask anything—have a casual conversation or solve complex QALR, VCAR, quantum physics, and visual equation problems.'}
              </p>

              {/* Suggestions strictly omitted in Local Offline Mode per user preference */}
              {!isOffline && (
                <div
                  data-testid="online-starter-suggestions"
                  className="mt-8 grid w-full grid-cols-1 gap-3 text-left sm:grid-cols-2"
                >
                  {ONLINE_STARTER_PROMPTS.map((item) => (
                    <button
                      key={item.title}
                      type="button"
                      onClick={() => onSendMessage(item.prompt)}
                      className="group flex flex-col items-start rounded-2xl border border-[#1a2235] bg-[#0a0c13] p-4 text-left transition-colors hover:border-[#2979ff]/70 hover:bg-[#0e1320]"
                    >
                      <div className="flex w-full items-center justify-between gap-2">
                        <span className="font-display text-sm font-semibold text-white group-hover:text-[#60a5fa]">
                          {item.title}
                        </span>
                        <Sparkles className="h-3.5 w-3.5 shrink-0 text-[#ff1744] group-hover:text-[#60a5fa]" />
                      </div>
                      <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-[#949fb4]">
                        {item.prompt}
                      </p>
                    </button>
                  ))}
                </div>
              )}
            </div>
          ) : (
            messages.map((msg) => {
              const isUser = msg.role === 'user';
              const thoughtOpen = Boolean(expandedThoughts[msg.id]);
              return (
                <article
                  key={msg.id}
                  data-testid={isUser ? 'user-message' : 'assistant-message'}
                  className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
                >
                  <div
                    className={`w-full rounded-2xl border px-4 py-3.5 sm:px-5 sm:py-4 ${
                      isUser
                        ? 'max-w-2xl border-[#ff1744]/35 bg-[#130a10]'
                        : msg.isError
                          ? 'max-w-3xl border-[#ff1744]/60 bg-[#18090d]'
                          : 'max-w-3xl border-[#1a2336] bg-[#0a0c13]'
                    }`}
                  >
                    {/* Header Metadata */}
                    <div className="mb-2 flex items-center justify-between gap-3 text-xs">
                      <div className="flex flex-wrap items-center gap-2 font-mono">
                        <span
                          className={
                            isUser
                              ? 'font-semibold text-[#ff4d6d]'
                              : msg.isError
                                ? 'font-semibold text-[#ff4d6d]'
                                : 'font-semibold text-[#60a5fa]'
                          }
                        >
                          {isUser ? 'You' : 'Vibex'}
                        </span>
                        {!isUser && (msg.modelLabel || msg.engineUsed) && (
                          <>
                            <span aria-hidden="true" className="text-[#4a5160]">
                              ·
                            </span>
                            <span className="text-[#969fae]">
                              {msg.modelLabel
                                ? msg.modelLabel
                                : msg.engineUsed === 'gemini-4-hydrogen'
                                  ? `Gemini 4 Hydrogen${msg.reasoningLevel ? ` (${msg.reasoningLevel})` : ''}`
                                  : 'Local Verified Engine'}
                            </span>
                          </>
                        )}
                        {!isUser && msg.personaUsed && (
                          <>
                            <span aria-hidden="true" className="text-[#4a5160]">
                              ·
                            </span>
                            <span className="text-[#8e96a8]">
                              {PERSONA_OPTIONS.find((p) => p.value === msg.personaUsed)?.label ??
                                msg.personaUsed}
                            </span>
                          </>
                        )}
                        {!isUser && typeof msg.durationMs === 'number' && (
                          <>
                            <span aria-hidden="true" className="text-[#4a5160]">
                              ·
                            </span>
                            <span className="tabular-nums text-[#60a5fa]">
                              {msg.durationMs < 1000
                                ? `${msg.durationMs}ms`
                                : `${(msg.durationMs / 1000).toFixed(2)}s`}
                            </span>
                          </>
                        )}
                      </div>

                      {!isUser && msg.content && !msg.isError && (
                        <button
                          type="button"
                          onClick={() => handleCopyMessage(msg)}
                          aria-label="Copy response"
                          className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] text-[#8d96a8] transition-colors hover:bg-[#141c2c] hover:text-white"
                        >
                          {copiedId === msg.id ? (
                            <>
                              <Check className="h-3 w-3 text-[#60a5fa]" />
                              <span className="text-[#60a5fa]">Copied</span>
                            </>
                          ) : (
                            <>
                              <Copy className="h-3 w-3" />
                              <span>Copy</span>
                            </>
                          )}
                        </button>
                      )}
                    </div>

                    {/* User Image Attachment Preview */}
                    {isUser && msg.imageAttachment && (
                      <div className="mb-2.5 overflow-hidden rounded-xl border border-[#3a1622] bg-[#080507]">
                        <img
                          src={msg.imageAttachment.dataUrl}
                          alt={msg.imageAttachment.fileName}
                          className="max-h-56 w-auto object-contain"
                        />
                        <div className="border-t border-[#261218] px-2.5 py-1 font-mono text-[10px] text-[#a7959b]">
                          {msg.imageAttachment.fileName}
                        </div>
                      </div>
                    )}

                    {/* Collapsible Thinking / Reasoning Trace */}
                    {!isUser && msg.thinkingTrace && (
                      <div className="mb-3 rounded-xl border border-[#1a2236] bg-[#070910]">
                        <button
                          type="button"
                          data-testid="thinking-trace-toggle"
                          aria-expanded={thoughtOpen}
                          onClick={() => toggleThought(msg.id)}
                          className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left font-mono text-[11px] text-[#9aa4b8] transition-colors hover:text-white"
                        >
                          <span className="inline-flex items-center gap-1.5">
                            <Brain className="h-3.5 w-3.5 text-[#ff4d6d]" />
                            <span>Reasoning Trace</span>
                          </span>
                          {thoughtOpen ? (
                            <ChevronDown className="h-3.5 w-3.5" />
                          ) : (
                            <ChevronRight className="h-3.5 w-3.5" />
                          )}
                        </button>
                        {thoughtOpen && (
                          <div
                            data-testid="thinking-trace-body"
                            className="border-t border-[#161e30] px-3 py-2.5 font-mono text-[11px] leading-relaxed whitespace-pre-wrap text-[#95a0b8]"
                          >
                            {msg.thinkingTrace}
                          </div>
                        )}
                      </div>
                    )}

                    {/* Main Message Body */}
                    {isUser ? (
                      <p className="whitespace-pre-wrap text-sm leading-relaxed text-[#f2f4f8]">
                        {msg.content}
                      </p>
                    ) : msg.isError ? (
                      <div className="space-y-3">
                        <div className="flex items-start gap-2.5 text-sm text-[#ffb3c0]">
                          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#ff1744]" />
                          <span>{msg.content}</span>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            data-testid="retry-message-btn"
                            onClick={() => onRetryMessage(msg.id)}
                            disabled={isStreaming}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-[#ff1744]/55 bg-[#220a11] px-3 py-1.5 text-xs font-medium text-[#ff6b81] transition-colors hover:bg-[#ff1744] hover:text-white disabled:opacity-40"
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                            <span>Retry</span>
                          </button>
                          {!isOffline && (
                            <button
                              type="button"
                              onClick={() => onChangeEngineMode('local-offline')}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-[#2979ff]/50 bg-[#0a1a33] px-3 py-1.5 text-xs font-medium text-[#60a5fa] transition-colors hover:bg-[#13294b]"
                            >
                              <Cpu className="h-3.5 w-3.5" />
                              <span>Switch to Local Offline (Free)</span>
                            </button>
                          )}
                        </div>
                      </div>
                    ) : msg.content ? (
                      <MarkdownMath content={msg.content} />
                    ) : (
                      <div className="flex items-center gap-2 py-1 font-mono text-xs text-[#9ea6b7]">
                        <span className="text-[#60a5fa]">{streamingStatus || 'Generating response...'}</span>
                      </div>
                    )}

                    {/* Inline Verified Interactive Artifacts */}
                    {!isUser && msg.verifiedArtifacts && msg.verifiedArtifacts.length > 0 && (
                      <div className="mt-3 space-y-2">
                        {msg.verifiedArtifacts.map((artifact, idx) => (
                          <InlineVerifiedArtifact
                            key={`${msg.id}-artifact-${idx}`}
                            artifact={artifact}
                            onOpenCircuitInLab={onOpenCircuitInLab}
                          />
                        ))}
                      </div>
                    )}

                    {/* Citations Strip (Web Search & Local Encrypted RAG) */}
                    {!isUser && msg.sources && msg.sources.length > 0 && (
                      <div
                        data-testid="message-sources"
                        className="mt-3 border-t border-[#182236] pt-2.5"
                      >
                        <div className="mb-1.5 flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-wider text-[#8891a3]">
                          <BookOpen className="h-3 w-3 text-[#60a5fa]" />
                          <span>Verified Sources ({msg.sources.length})</span>
                        </div>
                        <div className="flex flex-col gap-1.5 text-xs">
                          {msg.sources.map((src, idx) =>
                            src.kind === 'web' && src.uri ? (
                              <a
                                key={`${msg.id}-src-${idx}`}
                                href={src.uri}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1.5 text-[#93c5fd] hover:text-[#60a5fa] hover:underline"
                              >
                                <ExternalLink className="h-3 w-3 shrink-0" />
                                <span className="truncate">{src.title}</span>
                              </a>
                            ) : (
                              <div
                                key={`${msg.id}-src-${idx}`}
                                className="text-[11px] leading-relaxed text-[#9ca5b7]"
                              >
                                <span className="font-mono text-[#60a5fa]">[Local RAG]</span>{' '}
                                <strong className="text-[#e2e7f2]">{src.title}</strong>
                                {src.snippet && (
                                  <span className="text-[#858e9f]">
                                    {' '}
                                    — {src.snippet.slice(0, 150)}
                                    {src.snippet.length > 150 ? '…' : ''}
                                  </span>
                                )}
                              </div>
                            )
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                </article>
              );
            })
          )}
          <div ref={bottomRef} />
        </div>
      </div>

      {/* Advanced Gemini-Style Floating Prompt-Giving Bar */}
      <div className="bg-[#050507] px-2.5 pt-1.5 pb-2 sm:px-4 sm:pt-2 sm:pb-3 lg:px-8">
        <form onSubmit={handleSubmit} className="mx-auto w-full max-w-3xl">
          {attachError && (
            <div
              role="alert"
              className="mb-2 flex items-center justify-between rounded-xl border border-[#ff1744]/50 bg-[#1a090d] px-3.5 py-2 text-xs text-[#ff8a9e]"
            >
              <span>{attachError}</span>
              <button
                type="button"
                onClick={() => setAttachError(null)}
                aria-label="Dismiss image error"
                className="text-[#ff6b81] hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {attachedImage && (
            <div
              data-testid="composer-image-preview"
              className="mb-2 inline-flex items-center gap-2.5 rounded-xl border border-[#1f2e4d] bg-[#0a101e] p-1.5 pr-3"
            >
              <img
                src={attachedImage.dataUrl}
                alt={attachedImage.fileName}
                className="h-10 w-10 rounded-lg object-cover"
              />
              <div className="min-w-0 text-xs">
                <div className="max-w-[180px] truncate font-mono text-[#edf0f7]">
                  {attachedImage.fileName}
                </div>
                <div className="font-mono text-[10px] text-[#60a5fa]">
                  {isOffline
                    ? 'Switch to Gemini 4 for vision OCR'
                    : 'Ready for visual equation solving'}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setAttachedImage(null)}
                aria-label="Remove attached image"
                className="rounded p-1 text-[#98a0b0] hover:bg-[#2a0c14] hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          <div
            className={`rounded-2xl border bg-[#0b0d14] p-2 transition-all sm:rounded-3xl sm:p-3 ${
              isHyperFocus
                ? 'border-[#ff1744]/55 focus-within:border-[#ff1744] focus-within:shadow-[0_0_24px_rgba(255,23,68,0.18)]'
                : 'border-[#1f2c46] focus-within:border-[#2979ff] focus-within:shadow-[0_0_24px_rgba(41,121,255,0.22)]'
            }`}
          >
            <input
              ref={imageInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={handleImageFileChange}
              className="hidden"
              aria-label="Upload equation or problem image"
            />

            <label htmlFor="vibex-prompt-input" className="sr-only">
              Ask anything
            </label>
            <textarea
              ref={textareaRef}
              id="vibex-prompt-input"
              rows={1}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              onPaste={handlePaste}
              placeholder="Ask anything"
              className="max-h-36 min-h-[40px] w-full resize-none bg-transparent px-2 pt-1 pb-1.5 text-[16px] leading-relaxed text-white placeholder-[#7c879c] outline-none sm:max-h-44 sm:min-h-[48px] sm:px-2.5 sm:pb-2 sm:text-[15px]"
            />

            {/* Integrated Bottom Control Bar Inside the Prompt Box */}
            <div className="flex items-center justify-between gap-2 border-t border-[#161e2e] pt-2">
              <div className="flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto">
                <button
                  type="button"
                  onClick={() => imageInputRef.current?.click()}
                  title="Attach equation, QALR, or circuit image (PNG/JPEG/WebP, max 4 MB)"
                  aria-label="Attach problem image"
                  className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-xl border border-[#1d273c] bg-[#080a10] px-2.5 text-xs font-medium text-[#a3afc4] transition-colors hover:border-[#2979ff]/70 hover:text-white"
                >
                  <ImagePlus className="h-3.5 w-3.5 text-[#60a5fa]" />
                  <span className="hidden sm:inline">Image</span>
                </button>

                <label htmlFor="vibex-persona-select" className="sr-only">
                  Domain Persona
                </label>
                <select
                  id="vibex-persona-select"
                  data-testid="persona-select"
                  value={persona}
                  onChange={(e) => onChangePersona(e.target.value as DomainPersona)}
                  className="h-8 shrink-0 rounded-xl border border-[#1d273c] bg-[#080a10] px-2 font-mono text-[11px] font-medium text-[#d9e2f2] outline-none transition-colors hover:border-[#2979ff]/70 focus:border-[#2979ff] sm:px-2.5"
                >
                  {PERSONA_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>

                {!isOffline && (
                  <>
                    <div
                      role="group"
                      aria-label="Reasoning Depth"
                      className="inline-flex h-8 shrink-0 items-center rounded-xl border border-[#1d273c] bg-[#080a10] p-0.5"
                    >
                      {REASONING_TIERS.map((tier) => (
                        <button
                          key={tier.value}
                          type="button"
                          onClick={() => onChangeReasoningLevel(tier.value)}
                          className={`rounded-lg px-2 py-1 font-mono text-[10px] font-medium whitespace-nowrap transition-colors ${
                            reasoningLevel === tier.value
                              ? 'bg-[#220a11] text-[#ff4d6d]'
                              : 'text-[#8c96aa] hover:text-white'
                          }`}
                        >
                          {tier.label}
                        </button>
                      ))}
                    </div>

                    <button
                      type="button"
                      data-testid="web-search-toggle"
                      aria-pressed={enableSearch}
                      onClick={() => onToggleSearch(!enableSearch)}
                      className={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-xl border px-2.5 font-mono text-[11px] font-medium whitespace-nowrap transition-colors ${
                        enableSearch
                          ? 'border-[#2979ff]/60 bg-[#0a1a33] text-[#60a5fa]'
                          : 'border-[#1d273c] bg-[#080a10] text-[#8c96aa] hover:text-white'
                      }`}
                    >
                      <Globe className="h-3.5 w-3.5" />
                      <span>{enableSearch ? 'Search On' : 'Search Off'}</span>
                    </button>
                  </>
                )}
              </div>

              <div className="flex shrink-0 items-center gap-1.5">
                {speechSupported && (
                  <button
                    type="button"
                    onClick={toggleVoiceInput}
                    aria-label={isListening ? 'Stop voice dictation' : 'Start voice dictation'}
                    title={isListening ? 'Stop listening' : 'Voice prompt'}
                    className={`inline-flex h-9 w-9 items-center justify-center rounded-full border transition-colors ${
                      isListening
                        ? 'border-[#ff1744] bg-[#240a11] text-[#ff4d6d]'
                        : 'border-[#1d273c] bg-[#080a10] text-[#9aa6bc] hover:border-[#2979ff] hover:text-white'
                    }`}
                  >
                    {isListening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
                  </button>
                )}

                {isStreaming ? (
                  <button
                    type="button"
                    onClick={onStopStreaming}
                    aria-label="Stop generating"
                    className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[#ff1744]/60 bg-[#220a10] px-3.5 text-xs font-semibold text-[#ff6b81] transition-colors hover:bg-[#330e17]"
                  >
                    <Square className="h-3.5 w-3.5 fill-current" />
                    <span>Stop</span>
                  </button>
                ) : (
                  <button
                    type="submit"
                    disabled={!input.trim() && !attachedImage}
                    aria-label="Send prompt"
                    className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-white transition-all disabled:cursor-not-allowed disabled:opacity-35 disabled:shadow-none ${
                      isOffline
                        ? 'vibex-glow-blue bg-[#2979ff] hover:bg-[#448aff]'
                        : 'vibex-glow-red bg-[#ff1744] hover:bg-[#ff335a]'
                    }`}
                  >
                    <ArrowUp className="h-4 w-4 stroke-[2.5]" />
                  </button>
                )}
              </div>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
