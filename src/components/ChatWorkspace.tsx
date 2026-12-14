import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowUp,
  Square,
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
  Sun,
  Moon,
  Palette,
  SlidersHorizontal,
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
import type { ColorMode } from '../lib/themeManager';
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
  localLlmState: LocalLlmState;
  colorMode: ColorMode;
  onToggleColorMode: () => void;
  onOpenThemes: () => void;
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
    title: 'QALR Number Series',
    prompt: 'Find the next number in 2, 6, 12, 20, 30.',
  },
  {
    title: 'Quantum Circuit',
    prompt: 'Simulate H(q0) -> T(q0) -> CNOT(q0, q1) and compute probabilities and entropy.',
  },
  {
    title: 'VCAR Logic Rules',
    prompt: 'Summarize VCAR syllogism rules and how to weaken an argument.',
  },
  {
    title: 'Calculus & Plot',
    prompt: 'Integrate sin(x)^2 from 0 to pi and plot it.',
  },
];

const REASONING_TIERS: { value: ReasoningTier; label: string }[] = [
  { value: 'LOW', label: 'Low' },
  { value: 'MEDIUM', label: 'Med' },
  { value: 'HIGH', label: 'High' },
  { value: 'XHIGH', label: 'Max' },
];

const PERSONA_OPTIONS: { value: DomainPersona; label: string }[] = [
  { value: 'quantum-physicist', label: 'Quantum' },
  { value: 'math-olympiad', label: 'QALR & Math' },
  { value: 'cryptography', label: 'Security' },
  { value: 'general-scientist', label: 'General' },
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
  localLlmState,
  colorMode,
  onToggleColorMode,
  onOpenThemes,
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
  const [showOptions, setShowOptions] = useState(false);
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
      setAttachError('Unsupported format. Upload PNG, JPEG, or WebP images.');
      return;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      setAttachError('Image exceeds 4 MB limit.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setAttachedImage({
          fileName: file.name || 'image.png',
          mimeType: file.type,
          dataUrl: reader.result,
        });
      }
    };
    reader.readAsDataURL(file);
  };

  const handleImageFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) readImageFile(file);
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
    const effectivePrompt = trimmed || 'Solve the problem shown in this image concisely.';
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
    <div className="flex h-full min-h-0 flex-col bg-[var(--vb-bg)] text-[var(--vb-text)]">
      {/* Clean Minimal Top Bar */}
      <div className="flex items-center justify-between gap-2 border-b border-[var(--vb-border-subtle)] bg-[var(--vb-surface)] px-3 py-2 lg:px-6">
        <div className="flex min-w-0 flex-1 items-center gap-2 overflow-x-auto">
          <div
            role="group"
            aria-label="AI Engine Mode"
            className="inline-flex shrink-0 items-center rounded-xl border border-[var(--vb-border)] bg-[var(--vb-bg)] p-0.5"
          >
            <button
              type="button"
              disabled={airGappedEnforced}
              onClick={() => onChangeEngineMode('gemini-4-hydrogen')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-colors ${
                !isOffline
                  ? 'bg-[var(--vb-accent)] font-semibold text-[var(--vb-accent-fg)]'
                  : 'text-[var(--vb-muted)] hover:text-[var(--vb-text)] disabled:cursor-not-allowed disabled:opacity-40'
              }`}
            >
              <Zap className="h-3.5 w-3.5" />
              <span>Gemini</span>
            </button>
            <button
              type="button"
              onClick={() => onChangeEngineMode('local-offline')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-colors ${
                isOffline
                  ? 'bg-[var(--vb-accent)] font-semibold text-[var(--vb-accent-fg)]'
                  : 'text-[var(--vb-muted)] hover:text-[var(--vb-text)]'
              }`}
            >
              <Cpu className="h-3.5 w-3.5" />
              <span>Offline</span>
            </button>
          </div>

          <div
            role="group"
            aria-label="Conversation Style"
            data-testid="chat-style-toggle"
            className="inline-flex shrink-0 items-center rounded-xl border border-[var(--vb-border)] bg-[var(--vb-bg)] p-0.5"
          >
            <button
              type="button"
              aria-pressed={!isHyperFocus}
              onClick={() => onChangeChatStyle('casual')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-colors ${
                !isHyperFocus
                  ? 'bg-[var(--vb-accent-soft)] font-semibold text-[var(--vb-accent-text)]'
                  : 'text-[var(--vb-muted)] hover:text-[var(--vb-text)]'
              }`}
            >
              <MessageCircle className="h-3.5 w-3.5" />
              <span>Casual</span>
            </button>
            <button
              type="button"
              aria-pressed={isHyperFocus}
              onClick={() => onChangeChatStyle('hyper-focus')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-colors ${
                isHyperFocus
                  ? 'bg-[var(--vb-accent2-soft)] font-semibold text-[var(--vb-accent2-text)]'
                  : 'text-[var(--vb-muted)] hover:text-[var(--vb-text)]'
              }`}
            >
              <Target className="h-3.5 w-3.5" />
              <span>Focus</span>
            </button>
          </div>

          {airGappedEnforced && (
            <button
              type="button"
              onClick={onDisableAirGap}
              className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[var(--vb-border)] bg-[var(--vb-elevated)] px-2 py-1 text-[11px] font-medium text-[var(--vb-accent-text)] hover:opacity-85"
            >
              <WifiOff className="h-3 w-3" />
              <span>Exit Air-Gap</span>
            </button>
          )}
        </div>

        {/* Bright/Dark Mode Toggle + Themes Button (Desktop) */}
        <div className="hidden shrink-0 items-center gap-1.5 md:flex">
          <button
            type="button"
            data-testid="theme-mode-toggle"
            onClick={onToggleColorMode}
            aria-label={colorMode === 'dark' ? 'Switch to Bright Mode' : 'Switch to Dark Mode'}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--vb-border)] bg-[var(--vb-bg)] px-2.5 py-1.5 text-xs font-medium text-[var(--vb-text)] transition-colors hover:border-[var(--vb-accent)]"
          >
            {colorMode === 'dark' ? (
              <>
                <Sun className="h-3.5 w-3.5 text-[var(--vb-accent-text)]" />
                <span>Bright</span>
              </>
            ) : (
              <>
                <Moon className="h-3.5 w-3.5 text-[var(--vb-accent-text)]" />
                <span>Dark</span>
              </>
            )}
          </button>

          <button
            type="button"
            data-testid="open-themes-btn"
            onClick={onOpenThemes}
            aria-label="Open Themes and Custom Colors"
            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--vb-border)] bg-[var(--vb-accent-soft)] px-2.5 py-1.5 text-xs font-medium text-[var(--vb-accent-text)] transition-colors hover:border-[var(--vb-accent)]"
          >
            <Palette className="h-3.5 w-3.5" />
            <span>Themes</span>
          </button>
        </div>
      </div>

      {/* Compact In-Browser Local AI Strip (Offline Mode Only) */}
      {isOffline && (
        <div
          data-testid="local-neural-bar"
          className="border-b border-[var(--vb-border-subtle)] bg-[var(--vb-surface)]/80 px-3 py-1.5 lg:px-6"
        >
          <div className="mx-auto flex max-w-3xl items-center justify-between gap-2 text-xs">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 truncate text-xs text-[var(--vb-muted)]">
                <span className="font-medium text-[var(--vb-text)]">Local AI</span>
                <span>·</span>
                <span>
                  {localLlmState.status === 'ready'
                    ? `Qwen2.5 Ready (${localLlmState.backend?.toUpperCase() || 'WASM'})`
                    : localLlmState.status === 'downloading'
                      ? `Downloading ${localLlmState.progress}%`
                      : 'Instant Math & QALR'}
                </span>
              </div>
              {localLlmState.status === 'downloading' && (
                <div className="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-[var(--vb-elevated)]">
                  <div
                    className="h-full rounded-full bg-[var(--vb-accent)] transition-all duration-200"
                    style={{ width: `${Math.max(3, localLlmState.progress)}%` }}
                  />
                </div>
              )}
            </div>

            {localLlmState.status === 'ready' || localLlmState.status === 'generating' ? (
              <button
                type="button"
                data-testid="unload-local-llm-btn"
                disabled={localLlmState.status === 'generating'}
                onClick={onUnloadLocalLlm}
                className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[var(--vb-border)] bg-[var(--vb-elevated)] px-2.5 py-1 text-[11px] font-medium text-[var(--vb-muted)] transition-colors hover:text-[var(--vb-text)] disabled:opacity-40"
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
                className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[var(--vb-accent)]/50 bg-[var(--vb-accent-soft)] px-2.5 py-1 text-[11px] font-semibold text-[var(--vb-accent-text)] transition-colors hover:bg-[var(--vb-accent)] hover:text-[var(--vb-accent-fg)] disabled:cursor-wait disabled:opacity-60"
              >
                <Download className="h-3 w-3" />
                <span>
                  {localLlmState.status === 'downloading'
                    ? `${localLlmState.progress}%`
                    : localLlmState.status === 'error'
                      ? 'Retry AI'
                      : 'Load Qwen2.5'}
                </span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Messages Viewport */}
      <div
        data-testid="chat-scroll-region"
        className="min-h-0 flex-1 overflow-y-auto px-4 py-6 lg:px-8"
      >
        <div className="mx-auto flex min-h-full w-full max-w-3xl flex-col gap-5">
          {messages.length === 0 ? (
            <div className="my-auto flex flex-col items-center justify-center py-8 text-center">
              <h1 className="vibex-gemini-title font-display text-4xl font-bold tracking-tight sm:text-5xl [text-wrap:balance]">
                {isHyperFocus ? 'Focus Mode' : 'Hello, Mahaddev'}
              </h1>
              <p className="mt-2.5 text-sm text-[var(--vb-muted)]">
                {isHyperFocus
                  ? 'Direct answers only.'
                  : apiConfigured === false && !isOffline
                    ? 'Switch to Offline or add a Gemini key to start.'
                    : 'What would you like to solve?'}
              </p>

              {/* Suggestions strictly omitted in Local Offline Mode */}
              {!isOffline && (
                <div
                  data-testid="online-starter-suggestions"
                  className="mt-8 grid w-full grid-cols-1 gap-2.5 text-left sm:grid-cols-2"
                >
                  {ONLINE_STARTER_PROMPTS.map((item) => (
                    <button
                      key={item.title}
                      type="button"
                      onClick={() => onSendMessage(item.prompt)}
                      className="vibex-card-radius group flex flex-col items-start border border-[var(--vb-border)] bg-[var(--vb-surface)] p-3.5 text-left transition-colors hover:border-[var(--vb-accent)] hover:bg-[var(--vb-elevated)]"
                    >
                      <div className="flex w-full items-center justify-between gap-2">
                        <span className="font-display text-sm font-semibold text-[var(--vb-text)] group-hover:text-[var(--vb-accent-text)]">
                          {item.title}
                        </span>
                        <Sparkles className="h-3.5 w-3.5 shrink-0 text-[var(--vb-accent-text)] opacity-80" />
                      </div>
                      <p className="mt-1 line-clamp-1 text-xs text-[var(--vb-muted)]">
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
                    className={`vibex-card-radius w-full border px-4 py-3.5 sm:px-5 sm:py-4 ${
                      isUser
                        ? 'max-w-2xl border-[var(--vb-user-border)] bg-[var(--vb-user-bg)]'
                        : msg.isError
                          ? 'max-w-3xl border-[var(--vb-danger)]/50 bg-[var(--vb-danger-soft)]'
                          : 'max-w-3xl border-[var(--vb-border-subtle)] bg-[var(--vb-assistant-bg)]'
                    }`}
                  >
                    {/* Minimal Message Header */}
                    <div className="mb-1.5 flex items-center justify-between gap-3 text-xs">
                      <span
                        className={`font-medium ${
                          isUser
                            ? 'text-[var(--vb-accent-text)]'
                            : msg.isError
                              ? 'text-[var(--vb-danger-text)]'
                              : 'text-[var(--vb-muted)]'
                        }`}
                      >
                        {isUser ? 'You' : 'Vibex'}
                      </span>

                      {!isUser && msg.content && !msg.isError && (
                        <button
                          type="button"
                          onClick={() => handleCopyMessage(msg)}
                          aria-label="Copy response"
                          className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] text-[var(--vb-muted)] transition-colors hover:bg-[var(--vb-elevated)] hover:text-[var(--vb-text)]"
                        >
                          {copiedId === msg.id ? (
                            <>
                              <Check className="h-3 w-3 text-[var(--vb-accent-text)]" />
                              <span className="text-[var(--vb-accent-text)]">Copied</span>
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
                      <div className="mb-2.5 overflow-hidden rounded-xl border border-[var(--vb-border)] bg-[var(--vb-bg)]">
                        <img
                          src={msg.imageAttachment.dataUrl}
                          alt={msg.imageAttachment.fileName}
                          className="max-h-56 w-auto object-contain"
                        />
                      </div>
                    )}

                    {/* Collapsible Reasoning Trace */}
                    {!isUser && msg.thinkingTrace && (
                      <div className="mb-2.5 rounded-xl border border-[var(--vb-border-subtle)] bg-[var(--vb-bg)]">
                        <button
                          type="button"
                          data-testid="thinking-trace-toggle"
                          aria-expanded={thoughtOpen}
                          onClick={() => toggleThought(msg.id)}
                          className="flex w-full items-center justify-between gap-2 px-3 py-1.5 text-left text-xs text-[var(--vb-muted)] transition-colors hover:text-[var(--vb-text)]"
                        >
                          <span className="inline-flex items-center gap-1.5">
                            <Brain className="h-3.5 w-3.5 text-[var(--vb-accent-text)]" />
                            <span>Steps</span>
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
                            className="border-t border-[var(--vb-border-subtle)] px-3 py-2 font-mono text-[11px] leading-relaxed whitespace-pre-wrap text-[var(--vb-muted)]"
                          >
                            {msg.thinkingTrace}
                          </div>
                        )}
                      </div>
                    )}

                    {/* Main Message Body */}
                    {isUser ? (
                      <p className="whitespace-pre-wrap text-[length:var(--vb-chat-font-size)] leading-relaxed text-[var(--vb-text)]">
                        {msg.content}
                      </p>
                    ) : msg.isError ? (
                      <div className="space-y-3">
                        <div className="flex items-start gap-2 text-sm text-[var(--vb-danger-text)]">
                          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--vb-danger)]" />
                          <span>{msg.content}</span>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            data-testid="retry-message-btn"
                            onClick={() => onRetryMessage(msg.id)}
                            disabled={isStreaming}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--vb-danger)]/50 bg-[var(--vb-surface)] px-3 py-1.5 text-xs font-medium text-[var(--vb-danger-text)] transition-colors hover:bg-[var(--vb-danger)] hover:text-white disabled:opacity-40"
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                            <span>Retry</span>
                          </button>
                          {!isOffline && (
                            <button
                              type="button"
                              onClick={() => onChangeEngineMode('local-offline')}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--vb-accent)]/50 bg-[var(--vb-accent-soft)] px-3 py-1.5 text-xs font-medium text-[var(--vb-accent-text)] transition-colors hover:bg-[var(--vb-accent)] hover:text-[var(--vb-accent-fg)]"
                            >
                              <Cpu className="h-3.5 w-3.5" />
                              <span>Use Offline</span>
                            </button>
                          )}
                        </div>
                      </div>
                    ) : msg.content ? (
                      <MarkdownMath content={msg.content} />
                    ) : (
                      <div className="py-1 text-xs text-[var(--vb-muted)]">
                        {streamingStatus || 'Thinking...'}
                      </div>
                    )}

                    {/* Inline Verified Artifacts */}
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

                    {/* Sources */}
                    {!isUser && msg.sources && msg.sources.length > 0 && (
                      <div
                        data-testid="message-sources"
                        className="mt-3 border-t border-[var(--vb-border-subtle)] pt-2"
                      >
                        <div className="mb-1 flex items-center gap-1.5 text-[11px] font-medium text-[var(--vb-muted)]">
                          <BookOpen className="h-3 w-3 text-[var(--vb-accent-text)]" />
                          <span>Sources ({msg.sources.length})</span>
                        </div>
                        <div className="flex flex-col gap-1 text-xs">
                          {msg.sources.map((src, idx) =>
                            src.kind === 'web' && src.uri ? (
                              <a
                                key={`${msg.id}-src-${idx}`}
                                href={src.uri}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1.5 text-[var(--vb-accent-text)] hover:underline"
                              >
                                <ExternalLink className="h-3 w-3 shrink-0" />
                                <span className="truncate">{src.title}</span>
                              </a>
                            ) : (
                              <div
                                key={`${msg.id}-src-${idx}`}
                                className="text-[11px] text-[var(--vb-muted)]"
                              >
                                <strong className="text-[var(--vb-text)]">{src.title}</strong>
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

      {/* Clean Prompt Composer */}
      <div className="bg-[var(--vb-bg)] px-3 pt-1.5 pb-2.5 sm:px-4 sm:pb-3 lg:px-8">
        <form onSubmit={handleSubmit} className="mx-auto w-full max-w-3xl">
          {attachError && (
            <div
              role="alert"
              className="mb-2 flex items-center justify-between rounded-xl border border-[var(--vb-danger)]/50 bg-[var(--vb-danger-soft)] px-3 py-2 text-xs text-[var(--vb-danger-text)]"
            >
              <span>{attachError}</span>
              <button
                type="button"
                onClick={() => setAttachError(null)}
                aria-label="Dismiss image error"
                className="text-[var(--vb-danger-text)]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {attachedImage && (
            <div
              data-testid="composer-image-preview"
              className="mb-2 inline-flex items-center gap-2.5 rounded-xl border border-[var(--vb-border)] bg-[var(--vb-surface)] p-1.5 pr-3"
            >
              <img
                src={attachedImage.dataUrl}
                alt={attachedImage.fileName}
                className="h-10 w-10 rounded-lg object-cover"
              />
              <div className="max-w-[180px] truncate text-xs font-medium text-[var(--vb-text)]">
                {attachedImage.fileName}
              </div>
              <button
                type="button"
                onClick={() => setAttachedImage(null)}
                aria-label="Remove attached image"
                className="rounded p-1 text-[var(--vb-muted)] hover:bg-[var(--vb-elevated)] hover:text-[var(--vb-text)]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {/* Optional Expandable Options Strip (Persona & Depth) */}
          {showOptions && (
            <div
              data-testid="composer-options-tray"
              className="mb-2 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--vb-border)] bg-[var(--vb-surface)] px-3 py-2 text-xs"
            >
              <div className="flex items-center gap-2">
                <label htmlFor="vibex-persona-select" className="text-[var(--vb-muted)]">
                  Focus
                </label>
                <select
                  id="vibex-persona-select"
                  data-testid="persona-select"
                  value={persona}
                  onChange={(e) => onChangePersona(e.target.value as DomainPersona)}
                  className="h-7 rounded-lg border border-[var(--vb-border)] bg-[var(--vb-bg)] px-2 text-xs font-medium text-[var(--vb-text)] outline-none focus:border-[var(--vb-accent)]"
                >
                  {PERSONA_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              {!isOffline && (
                <div className="flex items-center gap-2">
                  <span className="text-[var(--vb-muted)]">Depth</span>
                  <div
                    role="group"
                    aria-label="Reasoning Depth"
                    className="inline-flex items-center rounded-lg border border-[var(--vb-border)] bg-[var(--vb-bg)] p-0.5"
                  >
                    {REASONING_TIERS.map((tier) => (
                      <button
                        key={tier.value}
                        type="button"
                        onClick={() => onChangeReasoningLevel(tier.value)}
                        className={`rounded-md px-2 py-0.5 text-[11px] font-medium transition-colors ${
                          reasoningLevel === tier.value
                            ? 'bg-[var(--vb-accent)] text-[var(--vb-accent-fg)]'
                            : 'text-[var(--vb-muted)] hover:text-[var(--vb-text)]'
                        }`}
                      >
                        {tier.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          <div className="vibex-card-radius border border-[var(--vb-border)] bg-[var(--vb-input)] p-2 transition-colors focus-within:border-[var(--vb-accent)] sm:p-2.5">
            <input
              ref={imageInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={handleImageFileChange}
              className="hidden"
              aria-label="Upload image"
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
              className="max-h-36 min-h-[40px] w-full resize-none bg-transparent px-2 pt-1 pb-1.5 text-[16px] leading-relaxed text-[var(--vb-text)] placeholder-[var(--vb-muted)] outline-none sm:max-h-44 sm:min-h-[44px] sm:text-[15px]"
            />

            <div className="flex items-center justify-between gap-2 pt-1">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => imageInputRef.current?.click()}
                  title="Attach image"
                  aria-label="Attach image"
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--vb-border-subtle)] bg-[var(--vb-surface)] px-2.5 text-xs font-medium text-[var(--vb-muted)] transition-colors hover:border-[var(--vb-accent)] hover:text-[var(--vb-text)]"
                >
                  <ImagePlus className="h-3.5 w-3.5 text-[var(--vb-accent-text)]" />
                  <span className="hidden sm:inline">Image</span>
                </button>

                {!isOffline && (
                  <button
                    type="button"
                    data-testid="web-search-toggle"
                    aria-pressed={enableSearch}
                    onClick={() => onToggleSearch(!enableSearch)}
                    className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors ${
                      enableSearch
                        ? 'border-[var(--vb-accent)] bg-[var(--vb-accent-soft)] text-[var(--vb-accent-text)]'
                        : 'border-[var(--vb-border-subtle)] bg-[var(--vb-surface)] text-[var(--vb-muted)] hover:text-[var(--vb-text)]'
                    }`}
                  >
                    <Globe className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">Search</span>
                  </button>
                )}

                <button
                  type="button"
                  data-testid="composer-options-btn"
                  aria-expanded={showOptions}
                  onClick={() => setShowOptions((v) => !v)}
                  className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors ${
                    showOptions
                      ? 'border-[var(--vb-accent)] bg-[var(--vb-accent-soft)] text-[var(--vb-accent-text)]'
                      : 'border-[var(--vb-border-subtle)] bg-[var(--vb-surface)] text-[var(--vb-muted)] hover:text-[var(--vb-text)]'
                  }`}
                >
                  <SlidersHorizontal className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Tune</span>
                </button>
              </div>

              <div className="flex shrink-0 items-center gap-1.5">
                {speechSupported && (
                  <button
                    type="button"
                    onClick={toggleVoiceInput}
                    aria-label={isListening ? 'Stop voice input' : 'Voice input'}
                    className={`inline-flex h-9 w-9 items-center justify-center rounded-full border transition-colors ${
                      isListening
                        ? 'border-[var(--vb-danger)] bg-[var(--vb-danger-soft)] text-[var(--vb-danger-text)]'
                        : 'border-[var(--vb-border-subtle)] bg-[var(--vb-surface)] text-[var(--vb-muted)] hover:border-[var(--vb-accent)] hover:text-[var(--vb-text)]'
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
                    className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[var(--vb-danger)]/60 bg-[var(--vb-danger-soft)] px-3.5 text-xs font-semibold text-[var(--vb-danger-text)] transition-colors hover:opacity-90"
                  >
                    <Square className="h-3 w-3 fill-current" />
                    <span>Stop</span>
                  </button>
                ) : (
                  <button
                    type="submit"
                    disabled={!input.trim() && !attachedImage}
                    aria-label="Send prompt"
                    className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-[var(--vb-accent)] text-[var(--vb-accent-fg)] transition-all hover:bg-[var(--vb-accent-hover)] disabled:cursor-not-allowed disabled:opacity-35"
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
