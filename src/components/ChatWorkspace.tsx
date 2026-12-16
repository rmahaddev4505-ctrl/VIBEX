import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowUp,
  Atom,
  AudioLines,
  BookOpen,
  Brain,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Cpu,
  Download,
  ExternalLink,
  FileDown,
  FileJson,
  FileText,
  Globe,
  ImagePlus,
  Loader2,
  Mic,
  Moon,
  Palette,
  PanelLeftOpen,
  Plus,
  Power,
  RotateCcw,
  Share2,
  Shield,
  Sparkles,
  Square,
  Sun,
  Volume2,
  VolumeX,
  WifiOff,
  X,
  Zap,
} from 'lucide-react';
import type {
  ChatMessage,
  ChatSession,
  ChatStyle,
  DomainPersona,
  ImageAttachment,
  LocalLlmState,
  ModelChoice,
  OfflineModelChoice,
  ReasoningTier,
} from '../types';
import type { QuantumGateOp } from '../lib/quantumEngine';
import type { ColorMode } from '../lib/themeManager';
import {
  DEFAULT_OFFLINE_CHOICE,
  OFFLINE_MODEL_CATALOG,
  SAFE_COMPACT_OFFLINE_CHOICE,
  getOfflineModelInfo,
} from '../lib/browserLlmClient';
import {
  evaluateOfflineModelCompatibility,
  getSafeDefaultOfflineChoice,
  type DeviceCapabilityProfile,
} from '../lib/localDeviceProfile';
import { requestAudioTranscription, requestSpeechAudio } from '../lib/chatStreamClient';
import {
  buildChatHistoryPdfBlob,
  buildChatSessionPdfBlob,
  buildExportFilename,
  buildVerifiedArtifactsPdfBlob,
  serializeChatHistoryJson,
  serializeChatHistoryMarkdown,
  triggerBlobDownload,
} from '../lib/exportReports';
import {
  describeVoiceError,
  extractSpeechRecognitionSegments,
  formatRecordingDuration,
  mergeTranscriptWithBase,
  pickSupportedAudioMimeType,
  type SpeechResultLike,
} from '../lib/voiceTranscript';
import { MarkdownMath } from './MarkdownMath';
import { InlineVerifiedArtifact } from './InlineVerifiedArtifact';
import { LocalModelsBlock } from './LocalModelsBlock';

export interface ModelMenuOption {
  id: ModelChoice;
  label: string;
  shortLabel: string;
  subtitle: string;
  badge: string;
  offline?: boolean;
}

export const MODEL_MENU_OPTIONS: ModelMenuOption[] = [
  {
    id: 'auto',
    label: 'Vibex Auto',
    shortLabel: 'Vibex Auto',
    subtitle: 'Everyday life, writing, coding, logic & quantum · Auto',
    badge: 'Auto',
  },
  {
    id: 'hydrogen-xhigh',
    label: 'Gemini 4 Hydrogen Max',
    shortLabel: 'Hydrogen Max',
    subtitle: 'Maximum XHIGH deep reasoning, logic & quantum tools',
    badge: 'Deep Think',
  },
  {
    id: 'hydrogen-pro',
    label: 'Gemini 4 Hydrogen',
    shortLabel: 'Hydrogen',
    subtitle: 'Everyday planning, writing, vision, coding & STEM',
    badge: 'Balanced',
  },
  {
    id: 'flash-lite',
    label: 'Gemini 3.5 Flash Lite',
    shortLabel: 'Flash Lite',
    subtitle: 'Instant everyday answers & quick casual chat',
    badge: 'Fast',
  },
  ...OFFLINE_MODEL_CATALOG.map((m) => ({
    id: m.choiceId as ModelChoice,
    label: m.label,
    shortLabel: m.shortLabel,
    subtitle: `${m.description} (${m.sizeLabel})`,
    badge: m.tierBadge,
    offline: true,
  })),
];

interface ChatWorkspaceProps {
  activeSession: ChatSession;
  sessions: ChatSession[];
  messages: ChatMessage[];
  selectedModel: ModelChoice;
  reasoningLevel: ReasoningTier;
  persona: DomainPersona;
  chatStyle: ChatStyle;
  enableSearch: boolean;
  airGappedEnforced: boolean;
  isOnline: boolean;
  isStreaming: boolean;
  streamingStatus: string | null;
  localLlmState: LocalLlmState;
  deviceProfile: DeviceCapabilityProfile;
  cachedOfflineModels: OfflineModelChoice[];
  onRefreshCachedModels?: () => Promise<OfflineModelChoice[] | void>;
  crashRecoveryNotice?: string | null;
  onDismissCrashRecovery?: () => void;
  colorMode: ColorMode;
  sidebarCollapsed: boolean;
  onExpandSidebar: () => void;
  onToggleColorMode: () => void;
  onOpenThemes: () => void;
  onOpenShareHub: () => void;
  showInstallBanner: boolean;
  isInstallable: boolean;
  onQuickInstall: () => void;
  onDismissInstallBanner: () => void;
  onSelectModel: (model: ModelChoice) => void;
  onChangeReasoningLevel: (level: ReasoningTier) => void;
  onChangePersona: (persona: DomainPersona) => void;
  onChangeChatStyle: (style: ChatStyle) => void;
  onToggleSearch: (enabled: boolean) => void;
  onSendMessage: (prompt: string, imageAttachment?: ImageAttachment) => void;
  onRetryMessage: (failedAssistantMsgId: string) => void;
  onAnswerUserMessage?: (userMsgId: string) => void;
  onStopStreaming: () => void;
  onLoadLocalLlm: (choiceId?: OfflineModelChoice, forceUnsafe?: boolean) => void;
  onUnloadLocalLlm: () => void;
  onClearLocalLlmCache?: () => Promise<number | void>;
  onDisableAirGap: () => void;
  onOpenCircuitInLab: (numQubits: number, gates: QuantumGateOp[]) => void;
  onExportEncryptedVault?: () => Promise<{ sessionsCount: number; docsCount: number } | void>;
}

const MAX_IMAGE_BYTES = 4 * 1024 * 1024;
const ALLOWED_IMAGE_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);

interface BrowserSpeechRecognitionEvent {
  results: ArrayLike<SpeechResultLike>;
}

interface BrowserSpeechRecognitionErrorEvent {
  error?: string;
}

interface BrowserSpeechRecognition {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives?: number;
  onresult: ((event: BrowserSpeechRecognitionEvent) => void) | null;
  onerror: ((event: BrowserSpeechRecognitionErrorEvent) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort?: () => void;
}

export const ChatWorkspace: React.FC<ChatWorkspaceProps> = ({
  activeSession,
  sessions,
  messages,
  selectedModel,
  reasoningLevel,
  persona,
  chatStyle,
  enableSearch,
  airGappedEnforced,
  isOnline,
  isStreaming,
  streamingStatus,
  localLlmState,
  deviceProfile,
  cachedOfflineModels,
  onRefreshCachedModels,
  crashRecoveryNotice,
  onDismissCrashRecovery,
  colorMode,
  sidebarCollapsed,
  onExpandSidebar,
  onToggleColorMode,
  onOpenThemes,
  onOpenShareHub,
  showInstallBanner,
  isInstallable,
  onQuickInstall,
  onDismissInstallBanner,
  onSelectModel,
  onChangeReasoningLevel,
  onChangePersona,
  onChangeChatStyle,
  onToggleSearch,
  onSendMessage,
  onRetryMessage,
  onAnswerUserMessage,
  onStopStreaming,
  onLoadLocalLlm,
  onUnloadLocalLlm,
  onClearLocalLlmCache,
  onDisableAirGap,
  onOpenCircuitInLab,
  onExportEncryptedVault,
}) => {
  const [input, setInput] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [attachedImage, setAttachedImage] = useState<ImageAttachment | null>(null);
  const [attachError, setAttachError] = useState<string | null>(null);
  const [expandedThoughts, setExpandedThoughts] = useState<Record<string, boolean>>({});
  const [modelMenuOpen, setModelMenuOpen] = useState(false);
  const [plusMenuOpen, setPlusMenuOpen] = useState(false);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [exportToast, setExportToast] = useState<string | null>(null);
  const [includeReasoningInPdf, setIncludeReasoningInPdf] = useState(true);
  const [includeArtifactsInPdf, setIncludeArtifactsInPdf] = useState(true);
  const [confirmHeavyLoadChoice, setConfirmHeavyLoadChoice] = useState<OfflineModelChoice | null>(null);
  const [clearingModelCache, setClearingModelCache] = useState(false);
  const [localModelsBlockOpen, setLocalModelsBlockOpen] = useState(false);
  const [userToggledLocalBlock, setUserToggledLocalBlock] = useState(false);

  // Voice dictation (live browser SpeechRecognition + Gemini 3.5 Transcribe studio fallback)
  const [isRecording, setIsRecording] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [voiceEngineMode, setVoiceEngineMode] = useState<'live' | 'studio' | null>(null);

  // Neural TTS playback (Gemini 3.8 Flash TTS)
  const [speakingMsgId, setSpeakingMsgId] = useState<string | null>(null);
  const [ttsLoadingId, setTtsLoadingId] = useState<string | null>(null);

  const scrollRegionRef = useRef<HTMLDivElement | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const modelMenuRef = useRef<HTMLDivElement | null>(null);
  const plusMenuRef = useRef<HTMLDivElement | null>(null);
  const exportMenuRef = useRef<HTMLDivElement | null>(null);
  const exportToastTimerRef = useRef<number | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);
  const baseInputBeforeVoiceRef = useRef<string>('');
  const manualStopVoiceRef = useRef<boolean>(false);
  const audioPlayerRef = useRef<HTMLAudioElement | null>(null);

  const safeDefaultChoice = getSafeDefaultOfflineChoice(deviceProfile);
  const isOffline =
    airGappedEnforced || !isOnline || selectedModel.startsWith('offline-');
  const activeOfflineChoice: OfflineModelChoice = selectedModel.startsWith('offline-')
    ? (selectedModel as OfflineModelChoice)
    : safeDefaultChoice;
  const activeModelOption =
    MODEL_MENU_OPTIONS.find(
      (m) =>
        m.id ===
        (isOffline && !selectedModel.startsWith('offline-')
          ? safeDefaultChoice
          : selectedModel)
    ) ?? MODEL_MENU_OPTIONS[0];
  const isThinkActive =
    !isOffline && (selectedModel === 'hydrogen-xhigh' || reasoningLevel === 'XHIGH');
  const isEmpty = messages.length === 0;
  const sessionArtifactCount = messages.reduce(
    (sum, m) => sum + (!m.isError && m.verifiedArtifacts ? m.verifiedArtifacts.length : 0),
    0
  );

  // Auto-open Local Models block when running offline or when a local model becomes active (unless manually closed)
  useEffect(() => {
    if (
      !userToggledLocalBlock &&
      (isOffline || localLlmState.status === 'ready' || localLlmState.status === 'downloading')
    ) {
      setLocalModelsBlockOpen(true);
    }
  }, [isOffline, localLlmState.status, userToggledLocalBlock]);

  // Auto-grow textarea smoothly
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 168)}px`;
  }, [input]);

  // Close popovers on outside click / Escape
  useEffect(() => {
    const onPointerDown = (e: MouseEvent) => {
      if (modelMenuRef.current && !modelMenuRef.current.contains(e.target as Node)) {
        setModelMenuOpen(false);
      }
      if (plusMenuRef.current && !plusMenuRef.current.contains(e.target as Node)) {
        setPlusMenuOpen(false);
      }
      if (exportMenuRef.current && !exportMenuRef.current.contains(e.target as Node)) {
        setExportMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setModelMenuOpen(false);
        setPlusMenuOpen(false);
        setExportMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  // Recording elapsed timer
  useEffect(() => {
    if (!isRecording) {
      setRecordingSeconds(0);
      return;
    }
    const id = window.setInterval(() => {
      setRecordingSeconds((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [isRecording]);

  // Cleanup audio / voice on unmount
  useEffect(() => {
    return () => {
      manualStopVoiceRef.current = true;
      try {
        recognitionRef.current?.stop();
      } catch {
        // ignore
      }
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        try {
          mediaRecorderRef.current.stop();
        } catch {
          // ignore
        }
      }
      mediaStreamRef.current?.getTracks().forEach((t) => t.stop());
      audioPlayerRef.current?.pause();
      if (exportToastTimerRef.current !== null) {
        window.clearTimeout(exportToastTimerRef.current);
      }
    };
  }, []);

  // Reliable scroll to latest message (including after KaTeX/table reflow)
  useEffect(() => {
    if (isEmpty) return;
    const scrollToBottom = () => {
      const el = scrollRegionRef.current;
      if (el) {
        el.scrollTop = el.scrollHeight;
      } else {
        bottomRef.current?.scrollIntoView({ behavior: 'auto', block: 'end' });
      }
    };
    const rafId = window.requestAnimationFrame(scrollToBottom);
    const timerId = window.setTimeout(scrollToBottom, 90);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(timerId);
    };
  }, [
    isEmpty,
    activeSession.id,
    messages.length,
    messages[messages.length - 1]?.content,
    messages[messages.length - 1]?.verifiedArtifacts?.length,
  ]);

  const handleToggleThink = () => {
    if (isOffline) return;
    if (isThinkActive) {
      onChangeReasoningLevel('HIGH');
      if (selectedModel === 'hydrogen-xhigh') {
        onSelectModel('auto');
      }
    } else {
      onChangeReasoningLevel('XHIGH');
      onSelectModel('hydrogen-xhigh');
    }
  };

  const stopRecording = () => {
    manualStopVoiceRef.current = true;
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // ignore
      }
      recognitionRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      try {
        mediaRecorderRef.current.stop();
      } catch {
        // ignore
      }
    }
    setIsRecording(false);
    setVoiceEngineMode(null);
  };

  const startMediaRecorderTranscription = async (): Promise<boolean> => {
    if (isOffline) {
      setAttachError('Live speech recognition is unavailable in this browser while offline.');
      return false;
    }
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setAttachError('Voice input is not supported in this browser.');
      return false;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      mediaStreamRef.current = stream;

      const mimeType = pickSupportedAudioMimeType((m) => MediaRecorder.isTypeSupported(m));
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);
      audioChunksRef.current = [];
      baseInputBeforeVoiceRef.current = input;

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          audioChunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        mediaStreamRef.current = null;
        mediaRecorderRef.current = null;

        const blob = new Blob(audioChunksRef.current, {
          type: recorder.mimeType || mimeType || 'audio/webm',
        });
        audioChunksRef.current = [];

        if (blob.size < 128) {
          setAttachError('Recording was too short. Tap the mic, speak clearly, then tap Done.');
          return;
        }

        setIsTranscribing(true);
        try {
          const reader = new FileReader();
          const base64: string = await new Promise((resolve, reject) => {
            reader.onload = () => {
              const res = String(reader.result || '');
              const comma = res.indexOf(',');
              resolve(comma >= 0 ? res.slice(comma + 1) : res);
            };
            reader.onerror = () => reject(new Error('Failed to read audio recording.'));
            reader.readAsDataURL(blob);
          });

          const transcript = await requestAudioTranscription(base64, blob.type || 'audio/webm');
          if (transcript) {
            setInput((prev) => mergeTranscriptWithBase(prev, transcript));
            textareaRef.current?.focus();
          } else {
            setAttachError('No clear speech detected in that clip. Try speaking closer to your mic.');
          }
        } catch (err) {
          setAttachError(err instanceof Error ? err.message : 'Transcription failed.');
        } finally {
          setIsTranscribing(false);
        }
      };

      mediaRecorderRef.current = recorder;
      recorder.start(250);
      setVoiceEngineMode('studio');
      setIsRecording(true);
      textareaRef.current?.focus();
      return true;
    } catch (err) {
      const errName = err instanceof Error ? err.name : '';
      setAttachError(describeVoiceError(errName));
      setIsRecording(false);
      setVoiceEngineMode(null);
      return false;
    }
  };

  const startLiveSpeechRecognition = (): boolean => {
    const win = window as unknown as {
      SpeechRecognition?: new () => BrowserSpeechRecognition;
      webkitSpeechRecognition?: new () => BrowserSpeechRecognition;
    };
    const SpeechCtor = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SpeechCtor) return false;

    try {
      const recognition = new SpeechCtor();
      recognition.lang = navigator.language || 'en-US';
      recognition.interimResults = true;
      recognition.continuous = true;
      recognition.maxAlternatives = 1;

      baseInputBeforeVoiceRef.current = input;
      manualStopVoiceRef.current = false;

      recognition.onresult = (event) => {
        if (manualStopVoiceRef.current) return;
        const { finalText, interimText } = extractSpeechRecognitionSegments(event.results);
        const merged = mergeTranscriptWithBase(
          baseInputBeforeVoiceRef.current,
          finalText,
          interimText
        );
        setInput(merged);
      };

      recognition.onerror = (event) => {
        const code = event?.error || '';
        recognitionRef.current = null;
        setIsRecording(false);
        setVoiceEngineMode(null);

        if (code === 'aborted' || manualStopVoiceRef.current) return;

        // If browser speech service is unreachable (e.g., Brave / restricted webview), fall back to Gemini studio transcription
        if ((code === 'network' || code === 'service-not-allowed') && !isOffline) {
          void startMediaRecorderTranscription();
          return;
        }

        const msg = describeVoiceError(code);
        if (msg) setAttachError(msg);
      };

      recognition.onend = () => {
        recognitionRef.current = null;
        setIsRecording(false);
        setVoiceEngineMode(null);
      };

      recognitionRef.current = recognition;
      recognition.start();
      setVoiceEngineMode('live');
      setIsRecording(true);
      textareaRef.current?.focus();
      return true;
    } catch {
      recognitionRef.current = null;
      return false;
    }
  };

  const handleVoiceToggle = async () => {
    setAttachError(null);
    if (isTranscribing) return;
    if (isRecording) {
      stopRecording();
      return;
    }

    // 1. Primary: Real-time word-by-word live speech-to-text directly in the prompt box
    if (startLiveSpeechRecognition()) {
      return;
    }

    // 2. Fallback: Studio MediaRecorder + Gemini 3.5 Transcribe (for browsers without Web Speech API)
    await startMediaRecorderTranscription();
  };

  const speakWithBrowserFallback = (msg: ChatMessage): boolean => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return false;
    try {
      window.speechSynthesis.cancel();
      const cleaned = msg.content
        .replace(/```[\s\S]*?```/g, ' ')
        .replace(/[#*`$>]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 1000);
      if (!cleaned) return false;
      const utter = new SpeechSynthesisUtterance(cleaned);
      utter.onend = () => setSpeakingMsgId(null);
      utter.onerror = () => setSpeakingMsgId(null);
      setSpeakingMsgId(msg.id);
      window.speechSynthesis.speak(utter);
      return true;
    } catch {
      return false;
    }
  };

  const handleSpeakMessage = async (msg: ChatMessage) => {
    if (speakingMsgId === msg.id) {
      audioPlayerRef.current?.pause();
      audioPlayerRef.current = null;
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
      setSpeakingMsgId(null);
      return;
    }

    audioPlayerRef.current?.pause();
    audioPlayerRef.current = null;
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setSpeakingMsgId(null);

    if (isOffline) {
      speakWithBrowserFallback(msg);
      return;
    }

    setTtsLoadingId(msg.id);
    try {
      const wavDataUrl = await requestSpeechAudio(msg.content, 'Kore');
      const audio = new Audio(wavDataUrl);
      audioPlayerRef.current = audio;
      audio.onended = () => {
        setSpeakingMsgId(null);
        audioPlayerRef.current = null;
      };
      audio.onerror = () => {
        setSpeakingMsgId(null);
        audioPlayerRef.current = null;
      };
      setSpeakingMsgId(msg.id);
      await audio.play();
    } catch {
      // Automatically fall back to browser speechSynthesis so Listen always works smoothly
      const usedFallback = speakWithBrowserFallback(msg);
      if (!usedFallback) {
        setAttachError('Voice playback is unavailable on this device.');
        setSpeakingMsgId(null);
      }
    } finally {
      setTtsLoadingId(null);
    }
  };

  const handleExportWorkspace = async (
    mode:
      | 'session-pdf'
      | 'session-artifacts-pdf'
      | 'history-pdf'
      | 'history-json'
      | 'history-md'
      | 'encrypted-vault'
  ) => {
    setExportMenuOpen(false);
    try {
      if (mode === 'session-pdf') {
        if (messages.length === 0) {
          return;
        }
        const blob = buildChatSessionPdfBlob(activeSession, Date.now(), {
          includeReasoning: includeReasoningInPdf,
          includeArtifacts: includeArtifactsInPdf,
          includeQiskitCode: includeArtifactsInPdf,
        });
        triggerBlobDownload(blob, buildExportFilename('vibex-chat', activeSession.title || 'session', 'pdf'));
        setExportToast('PDF Saved');
      } else if (mode === 'session-artifacts-pdf') {
        if (sessionArtifactCount === 0) {
          return;
        }
        const blob = buildVerifiedArtifactsPdfBlob(activeSession, Date.now(), true);
        triggerBlobDownload(
          blob,
          buildExportFilename('vibex-quantum-artifacts', activeSession.title || 'artifacts', 'pdf')
        );
        setExportToast('Artifacts PDF');
      } else if (mode === 'history-pdf') {
        const blob = buildChatHistoryPdfBlob(sessions);
        triggerBlobDownload(blob, buildExportFilename('vibex-chat-history', 'all', 'pdf'));
        setExportToast('History PDF');
      } else if (mode === 'history-json') {
        const json = serializeChatHistoryJson(sessions);
        triggerBlobDownload(
          new Blob([json], { type: 'application/json;charset=utf-8' }),
          buildExportFilename('vibex-chat-history', 'all', 'json')
        );
        setExportToast('JSON Saved');
      } else if (mode === 'encrypted-vault') {
        if (!onExportEncryptedVault) return;
        await onExportEncryptedVault();
        setExportToast('Vault Saved');
      } else {
        const md = serializeChatHistoryMarkdown(sessions);
        triggerBlobDownload(
          new Blob([md], { type: 'text/markdown;charset=utf-8' }),
          buildExportFilename('vibex-chat-history', 'all', 'md')
        );
        setExportToast('Markdown Saved');
      }
      if (exportToastTimerRef.current !== null) {
        window.clearTimeout(exportToastTimerRef.current);
      }
      exportToastTimerRef.current = window.setTimeout(() => {
        setExportToast(null);
        exportToastTimerRef.current = null;
      }, 2400);
    } catch (err) {
      setAttachError(err instanceof Error ? err.message : 'Unable to generate export file.');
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

  const handleSubmit = (e?: React.FormEvent) => {
    e?.preventDefault();
    if (isRecording) {
      stopRecording();
    }
    const trimmed = input.trim();
    if ((!trimmed && !attachedImage) || isStreaming) return;
    const effectivePrompt = trimmed || 'Solve the problem shown in this image concisely.';
    const pendingImg = attachedImage ?? undefined;
    setInput('');
    setAttachedImage(null);
    setAttachError(null);
    setPlusMenuOpen(false);
    onSendMessage(effectivePrompt, pendingImg);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    }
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

  const handleCopyMessage = async (msg: ChatMessage) => {
    try {
      await navigator.clipboard.writeText(msg.content);
      setCopiedId(msg.id);
      window.setTimeout(() => setCopiedId(null), 1600);
    } catch {
      // ignore clipboard errors
    }
  };

  const hasPromptInput = Boolean(input.trim() || attachedImage);
  const offlineInfo = getOfflineModelInfo(activeOfflineChoice);
  const activeOfflineCompatibility = evaluateOfflineModelCompatibility(
    activeOfflineChoice,
    deviceProfile
  );
  const loadedOfflineInfo =
    localLlmState.status === 'ready' || localLlmState.status === 'generating'
      ? getOfflineModelInfo(localLlmState.modelId)
      : null;
  const isSelectedOfflineLoaded =
    (localLlmState.status === 'ready' || localLlmState.status === 'generating') &&
    localLlmState.modelId === offlineInfo.hfModelId;
  const savedLocalModelsCount = new Set<OfflineModelChoice>([
    ...cachedOfflineModels,
    ...(localLlmState.status === 'ready' ||
    localLlmState.status === 'downloading' ||
    localLlmState.status === 'generating'
      ? [getOfflineModelInfo(localLlmState.modelId).choiceId]
      : []),
  ]).size;
  const showLocalNeuralBar =
    isOffline ||
    localLlmState.status === 'ready' ||
    localLlmState.status === 'generating' ||
    localLlmState.status === 'downloading' ||
    Boolean(crashRecoveryNotice);

  const handleToggleLocalModelsBlock = () => {
    setUserToggledLocalBlock(true);
    setLocalModelsBlockOpen((prev) => {
      const next = !prev;
      if (next && onRefreshCachedModels) {
        void onRefreshCachedModels();
      }
      return next;
    });
  };

  const composerElement = (
    <form
      onSubmit={handleSubmit}
      className={`mx-auto w-full transition-all duration-200 ${
        isEmpty ? 'max-w-[680px]' : 'max-w-[740px]'
      }`}
    >
      {attachError && (
        <div
          role="alert"
          className="vb-fade-up mb-2.5 flex items-center justify-between rounded-2xl border border-[var(--vb-danger)]/40 bg-[var(--vb-danger-soft)] px-3.5 py-2 text-xs text-[var(--vb-danger-text)]"
        >
          <span>{attachError}</span>
          <button
            type="button"
            onClick={() => setAttachError(null)}
            aria-label="Dismiss error"
            className="text-[var(--vb-danger-text)]"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {attachedImage && (
        <div
          data-testid="composer-image-preview"
          className="vb-fade-up mb-2.5 inline-flex items-center gap-2.5 rounded-2xl border border-[var(--vb-border)] bg-[var(--vb-input)] p-1.5 pr-3"
        >
          <img
            src={attachedImage.dataUrl}
            alt={attachedImage.fileName}
            className="h-10 w-10 rounded-xl object-cover"
          />
          <span className="max-w-[180px] truncate text-xs font-medium text-[var(--vb-text)]">
            {attachedImage.fileName}
          </span>
          <button
            type="button"
            onClick={() => setAttachedImage(null)}
            aria-label="Remove attached image"
            className="rounded-full p-1 text-[var(--vb-muted)] hover:bg-[var(--vb-elevated)] hover:text-[var(--vb-text)]"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Active lightweight indicator when Web Search is enabled */}
      {enableSearch && !isOffline && (
        <div className="mb-2 flex items-center gap-2 px-3 text-[11px] text-[var(--vb-muted)]">
          <button
            type="button"
            onClick={() => onToggleSearch(false)}
            className="inline-flex items-center gap-1 rounded-full bg-[var(--vb-accent-soft)] px-2.5 py-0.5 font-medium text-[var(--vb-accent-text)] transition-opacity hover:opacity-80"
          >
            <Globe className="h-3 w-3" />
            <span>Web Search</span>
            <X className="h-3 w-3" />
          </button>
        </div>
      )}

      {/* Live Voice-to-Text Listening / Transcribing Bar */}
      {(isRecording || isTranscribing) && (
        <div
          data-testid="voice-listening-bar"
          role="status"
          aria-live="polite"
          className="vb-fade-up mb-2.5 flex items-center justify-between gap-3 rounded-2xl border border-[var(--vb-border)] bg-[var(--vb-input)] px-3.5 py-2 text-xs text-[var(--vb-text)]"
        >
          <div className="flex min-w-0 items-center gap-2.5">
            {isTranscribing ? (
              <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-[var(--vb-accent-text)]" />
            ) : (
              <span className="flex h-4 items-center gap-0.5" aria-hidden="true">
                <span className="vb-voice-bar h-3 w-0.5 rounded-full bg-[var(--vb-accent)]" />
                <span
                  className="vb-voice-bar h-4 w-0.5 rounded-full bg-[var(--vb-accent)]"
                  style={{ animationDelay: '160ms' }}
                />
                <span
                  className="vb-voice-bar h-2.5 w-0.5 rounded-full bg-[var(--vb-accent)]"
                  style={{ animationDelay: '320ms' }}
                />
              </span>
            )}
            <span className="truncate font-medium">
              {isTranscribing
                ? 'Converting speech to text...'
                : voiceEngineMode === 'live'
                  ? 'Listening — speak now, words appear live'
                  : 'Recording — tap Done to transcribe into text'}
            </span>
            {isRecording && (
              <span className="shrink-0 font-mono text-[11px] tabular-nums text-[var(--vb-muted)]">
                {formatRecordingDuration(recordingSeconds)}
              </span>
            )}
          </div>

          {isRecording && (
            <button
              type="button"
              data-testid="voice-stop-btn"
              onClick={stopRecording}
              className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[var(--vb-elevated)] px-2.5 py-1 text-[11px] font-medium text-[var(--vb-text)] transition-colors hover:bg-[var(--vb-border)]"
            >
              <Square className="h-2.5 w-2.5 fill-current" />
              <span>Done</span>
            </button>
          )}
        </div>
      )}

      {/* Floating Pill Composer matching screenshot */}
      <div
        className={`relative flex items-end gap-2 rounded-[28px] border bg-[var(--vb-input)] px-2.5 py-2 shadow-[0_8px_32px_rgba(0,0,0,0.45)] transition-colors duration-150 ${
          isRecording
            ? 'border-[var(--vb-accent)]/70'
            : 'border-[var(--vb-border)] focus-within:border-[var(--vb-muted)]/60'
        }`}
      >
        <input
          ref={imageInputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) readImageFile(file);
            e.target.value = '';
          }}
          className="hidden"
          aria-label="Upload image"
        />

        {/* Left + Tools Popover Button */}
        <div ref={plusMenuRef} className="relative shrink-0">
          <button
            type="button"
            data-testid="composer-plus-btn"
            aria-expanded={plusMenuOpen}
            aria-label="Add attachment or tools"
            onClick={() => setPlusMenuOpen((v) => !v)}
            className="inline-flex h-9 w-9 items-center justify-center rounded-full text-[var(--vb-text)]/85 transition-colors duration-150 hover:bg-[var(--vb-elevated)] hover:text-[var(--vb-text)]"
          >
            <Plus className={`h-5 w-5 transition-transform duration-150 ${plusMenuOpen ? 'rotate-45' : ''}`} />
          </button>

          {plusMenuOpen && (
            <div
              data-testid="composer-options-tray"
              className="vb-pop-in absolute bottom-full left-0 z-40 mb-2.5 w-64 space-y-1 rounded-2xl border border-[var(--vb-border)] bg-[var(--vb-input)] p-1.5 shadow-2xl"
            >
              <button
                type="button"
                onClick={() => {
                  setPlusMenuOpen(false);
                  imageInputRef.current?.click();
                }}
                className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-[var(--vb-text)] transition-colors hover:bg-[var(--vb-elevated)]"
              >
                <ImagePlus className="h-4 w-4 text-[var(--vb-muted)]" />
                <span>Add photo or screenshot</span>
              </button>

              {!isOffline && (
                <button
                  type="button"
                  data-testid="web-search-toggle"
                  aria-pressed={enableSearch}
                  onClick={() => {
                    onToggleSearch(!enableSearch);
                    setPlusMenuOpen(false);
                  }}
                  className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-xs font-medium text-[var(--vb-text)] transition-colors hover:bg-[var(--vb-elevated)]"
                >
                  <span className="flex items-center gap-2.5">
                    <Globe className="h-4 w-4 text-[var(--vb-muted)]" />
                    <span>Web Search</span>
                  </span>
                  {enableSearch && <Check className="h-3.5 w-3.5 text-[var(--vb-accent-text)]" />}
                </button>
              )}
            </div>
          )}
        </div>

        {/* Center Smooth Input */}
        <label htmlFor="vibex-prompt-input" className="sr-only">
          Ask Vibex
        </label>
        <textarea
          ref={textareaRef}
          id="vibex-prompt-input"
          rows={1}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={handleKeyDown}
          onPaste={handlePaste}
          placeholder={
            isTranscribing
              ? 'Converting speech to text...'
              : isRecording
                ? 'Listening... speak now'
                : 'Ask Vibex'
          }
          className="max-h-40 min-h-[36px] flex-1 resize-none bg-transparent py-1.5 text-[15px] leading-6 text-[var(--vb-text)] placeholder-[var(--vb-muted)] outline-none"
        />

        {/* Right Inline Controls: Think + Mic + Blue Primary Circle */}
        <div className="flex shrink-0 items-center gap-1">
          {!isOffline && (
            <button
              type="button"
              data-testid="think-toggle-btn"
              aria-pressed={isThinkActive}
              onClick={handleToggleThink}
              title="Toggle Extended Deep Thinking (Gemini 4 Hydrogen Max)"
              className={`inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-[13px] font-medium transition-colors duration-150 ${
                isThinkActive
                  ? 'bg-[var(--vb-accent-soft)] text-[var(--vb-accent-text)]'
                  : 'text-[var(--vb-text)]/80 hover:bg-[var(--vb-elevated)] hover:text-[var(--vb-text)]'
              }`}
            >
              <Brain className="h-4 w-4" />
              <span className="hidden sm:inline">Think</span>
            </button>
          )}

          <button
            type="button"
            data-testid="voice-input-btn"
            aria-pressed={isRecording}
            onClick={() => {
              void handleVoiceToggle();
            }}
            disabled={isTranscribing}
            aria-label={isRecording ? 'Stop voice dictation' : 'Dictate voice to text'}
            title={isRecording ? 'Stop dictation' : 'Speak to type'}
            className={`inline-flex h-9 w-9 items-center justify-center rounded-full transition-colors duration-150 ${
              isRecording
                ? 'bg-[var(--vb-accent-soft)] text-[var(--vb-accent-text)]'
                : 'text-[var(--vb-text)]/80 hover:bg-[var(--vb-elevated)] hover:text-[var(--vb-text)]'
            }`}
          >
            {isTranscribing ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Mic className="h-4 w-4" />
            )}
          </button>

          {isStreaming ? (
            <button
              type="button"
              onClick={onStopStreaming}
              aria-label="Stop generating"
              className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-[var(--vb-text)] text-[var(--vb-bg)] transition-transform duration-150 active:scale-95"
            >
              <Square className="h-3.5 w-3.5 fill-current" />
            </button>
          ) : hasPromptInput ? (
            <button
              type="submit"
              aria-label="Send prompt"
              className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-[var(--vb-accent)] text-[var(--vb-accent-fg)] transition-all duration-150 hover:bg-[var(--vb-accent-hover)] active:scale-95"
            >
              <ArrowUp className="h-4 w-4 stroke-[2.5]" />
            </button>
          ) : (
            <button
              type="button"
              data-testid="voice-wave-btn"
              aria-pressed={isRecording}
              onClick={() => {
                void handleVoiceToggle();
              }}
              disabled={isTranscribing}
              aria-label={isRecording ? 'Stop voice prompt' : 'Start voice prompt'}
              title={isRecording ? 'Tap to finish speaking' : 'Tap to speak into text'}
              className={`inline-flex h-9 w-9 items-center justify-center rounded-full text-[var(--vb-accent-fg)] transition-all duration-150 active:scale-95 ${
                isRecording
                  ? 'animate-pulse bg-[var(--vb-accent)] ring-4 ring-[var(--vb-accent)]/30'
                  : 'bg-[var(--vb-accent)] hover:bg-[var(--vb-accent-hover)]'
              }`}
            >
              {isTranscribing ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : isRecording ? (
                <Square className="h-3.5 w-3.5 fill-current" />
              ) : (
                <AudioLines className="h-4 w-4" />
              )}
            </button>
          )}
        </div>
      </div>
    </form>
  );

  return (
    <div className="flex h-full min-h-0 flex-col bg-[var(--vb-bg)] text-[var(--vb-text)]">
      {/* Whisper-Clean Top Bar */}
      <div className="flex items-center justify-between gap-2 px-3 py-2.5 lg:px-5">
        <div className="flex min-w-0 items-center gap-1.5">
          {sidebarCollapsed && (
            <button
              type="button"
              onClick={onExpandSidebar}
              aria-label="Open sidebar"
              title="Open sidebar"
              className="hidden h-9 w-9 items-center justify-center rounded-xl text-[var(--vb-muted)] transition-colors hover:bg-[var(--vb-elevated)] hover:text-[var(--vb-text)] md:inline-flex"
            >
              <PanelLeftOpen className="h-4 w-4" />
            </button>
          )}

          {/* Model Selector Dropdown (ChatGPT-style clean picker) */}
          <div ref={modelMenuRef} className="relative">
            <button
              type="button"
              data-testid="model-selector-btn"
              aria-expanded={modelMenuOpen}
              onClick={() => setModelMenuOpen((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-[14px] font-medium text-[var(--vb-text)] transition-colors duration-150 hover:bg-[var(--vb-elevated)]"
            >
              <span className="truncate">{activeModelOption.shortLabel}</span>
              <ChevronDown className="h-3.5 w-3.5 text-[var(--vb-muted)]" />
            </button>

            {modelMenuOpen && (
              <div
                data-testid="model-selector-menu"
                className="vb-pop-in absolute top-full left-0 z-40 mt-1.5 max-h-[75dvh] w-[340px] max-w-[calc(100vw-1.5rem)] overflow-y-auto rounded-2xl border border-[var(--vb-border)] bg-[var(--vb-input)] p-1.5 shadow-2xl"
              >
                <div className="px-3 pt-1.5 pb-1 text-[11px] font-medium text-[var(--vb-muted)]">
                  Cloud AI Models (100% Free)
                </div>
                {MODEL_MENU_OPTIONS.filter((m) => !m.offline).map((opt) => {
                  const active = selectedModel === opt.id && !isOffline;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={airGappedEnforced || !isOnline}
                      onClick={() => {
                        onSelectModel(opt.id);
                        setModelMenuOpen(false);
                      }}
                      className={`flex w-full items-start justify-between gap-2 rounded-xl px-3 py-2 text-left transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-40 ${
                        active ? 'bg-[var(--vb-elevated)]' : 'hover:bg-[var(--vb-elevated)]/70'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 text-[13px] font-medium text-[var(--vb-text)]">
                          {opt.id === 'hydrogen-xhigh' ? (
                            <Brain className="h-3.5 w-3.5 shrink-0 text-[var(--vb-accent-text)]" />
                          ) : opt.id === 'flash-lite' ? (
                            <Zap className="h-3.5 w-3.5 shrink-0 text-[var(--vb-accent-text)]" />
                          ) : (
                            <Sparkles className="h-3.5 w-3.5 shrink-0 text-[var(--vb-accent-text)]" />
                          )}
                          <span className="truncate">{opt.label}</span>
                        </div>
                        <div className="mt-0.5 text-[11px] text-[var(--vb-muted)]">
                          {opt.subtitle}
                        </div>
                      </div>
                      {active && (
                        <Check className="mt-1 h-4 w-4 shrink-0 text-[var(--vb-accent-text)]" />
                      )}
                    </button>
                  );
                })}

                <div className="my-1.5 border-t border-[var(--vb-border-subtle)]" />
                <div className="flex items-center justify-between px-3 pt-1 pb-1 text-[11px] font-medium text-[var(--vb-muted)]">
                  <span>Local / Offline AI (100% Free)</span>
                  <span className="font-mono text-[10px] text-[var(--vb-accent-text)]">No Internet</span>
                </div>
                {MODEL_MENU_OPTIONS.filter((m) => m.offline).map((opt) => {
                  const offlineChoice = opt.id as OfflineModelChoice;
                  const active = selectedModel === opt.id;
                  const isReasoningLocal = Boolean(getOfflineModelInfo(opt.id).supportsThinking);
                  const compat = evaluateOfflineModelCompatibility(offlineChoice, deviceProfile);
                  const isRecommended = offlineChoice === safeDefaultChoice;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      data-testid={`model-opt-${opt.id}`}
                      onClick={() => {
                        setConfirmHeavyLoadChoice(null);
                        onSelectModel(opt.id);
                        setModelMenuOpen(false);
                      }}
                      className={`flex w-full items-start justify-between gap-2 rounded-xl px-3 py-2 text-left transition-colors duration-150 ${
                        active ? 'bg-[var(--vb-elevated)]' : 'hover:bg-[var(--vb-elevated)]/70'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5 text-[13px] font-medium text-[var(--vb-text)]">
                          {isReasoningLocal ? (
                            <Brain className="h-3.5 w-3.5 shrink-0 text-[var(--vb-accent-text)]" />
                          ) : (
                            <Cpu className="h-3.5 w-3.5 shrink-0 text-[var(--vb-muted)]" />
                          )}
                          <span>{opt.label}</span>
                          <span className="rounded-md bg-[var(--vb-surface)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--vb-muted)]">
                            {opt.badge}
                          </span>
                          {isRecommended ? (
                            <span className="rounded-md bg-[var(--vb-accent-soft)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--vb-accent-text)]">
                              Best fit
                            </span>
                          ) : compat.level === 'unsafe' ? (
                            <span className="rounded-md bg-[var(--vb-danger-soft)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--vb-danger-text)]">
                              {compat.badgeText}
                            </span>
                          ) : null}
                        </div>
                        <div className="mt-0.5 text-[11px] text-[var(--vb-muted)]">
                          {opt.subtitle}
                        </div>
                      </div>
                      {active && (
                        <Check className="mt-1 h-4 w-4 shrink-0 text-[var(--vb-accent-text)]" />
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <button
            type="button"
            data-testid="toggle-local-models-block-btn"
            aria-expanded={localModelsBlockOpen}
            onClick={handleToggleLocalModelsBlock}
            title="View loaded & downloaded local AI models and switch between them"
            className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-[12.5px] font-medium transition-colors duration-150 ${
              localModelsBlockOpen
                ? 'border-[var(--vb-accent)]/60 bg-[var(--vb-accent-soft)] text-[var(--vb-accent-text)]'
                : 'border-[var(--vb-border-subtle)] bg-[var(--vb-surface)] text-[var(--vb-muted)] hover:bg-[var(--vb-elevated)] hover:text-[var(--vb-text)]'
            }`}
          >
            <Cpu className="h-3.5 w-3.5 shrink-0" />
            <span className="hidden sm:inline">Local Models</span>
            <span className="sm:hidden">Local</span>
            {(loadedOfflineInfo || savedLocalModelsCount > 0) && (
              <span
                className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.2 text-[10px] font-semibold ${
                  loadedOfflineInfo
                    ? 'bg-[var(--vb-accent)] text-[var(--vb-accent-fg)]'
                    : 'bg-[var(--vb-elevated)] text-[var(--vb-text)]'
                }`}
              >
                {loadedOfflineInfo ? 'RAM' : savedLocalModelsCount}
              </span>
            )}
          </button>

          {airGappedEnforced && (
            <button
              type="button"
              onClick={onDisableAirGap}
              className="inline-flex items-center gap-1 rounded-lg bg-[var(--vb-elevated)] px-2.5 py-1 text-[11px] font-medium text-[var(--vb-accent-text)] hover:opacity-85"
            >
              <WifiOff className="h-3 w-3" />
              <span>Exit Air-Gap</span>
            </button>
          )}
        </div>

        {/* Quiet Top-Right Controls */}
        <div className="flex shrink-0 items-center gap-1">
          {/* Direct 1-Click Export PDF Split Button + History Export Menu */}
          <div ref={exportMenuRef} className="relative">
            <div className="inline-flex items-center rounded-xl border border-[var(--vb-border)] bg-[var(--vb-elevated)]/40 transition-colors">
              <button
                type="button"
                data-testid="quick-export-pdf-btn"
                disabled={isEmpty}
                aria-label="Export current chat as PDF report"
                title={
                  isEmpty
                    ? 'Start a conversation to export a PDF report'
                    : 'Export current chat session as a formatted PDF report'
                }
                onClick={() => handleExportWorkspace('session-pdf')}
                className="inline-flex items-center gap-1.5 rounded-l-xl px-2.5 py-1.5 text-[12.5px] font-medium text-[var(--vb-text)] transition-colors hover:bg-[var(--vb-elevated)] disabled:cursor-not-allowed disabled:opacity-45"
              >
                {exportToast ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-[var(--vb-accent-text)]" />
                    <span className="text-[var(--vb-accent-text)]">{exportToast}</span>
                  </>
                ) : (
                  <>
                    <FileDown className="h-3.5 w-3.5 text-[var(--vb-accent-text)]" />
                    <span>Export PDF</span>
                  </>
                )}
              </button>

              <span className="h-4 w-px bg-[var(--vb-border)]" aria-hidden="true" />

              <button
                type="button"
                data-testid="chat-export-btn"
                aria-expanded={exportMenuOpen}
                aria-haspopup="menu"
                aria-label="More export options"
                title="More export options"
                onClick={() => setExportMenuOpen((v) => !v)}
                className="inline-flex items-center justify-center rounded-r-xl px-1.5 py-1.5 text-[var(--vb-muted)] transition-colors hover:bg-[var(--vb-elevated)] hover:text-[var(--vb-text)]"
              >
                <ChevronDown
                  className={`h-3.5 w-3.5 transition-transform duration-150 ${
                    exportMenuOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>
            </div>

            {exportMenuOpen && (
              <div
                data-testid="chat-export-menu"
                role="menu"
                className="vb-pop-in absolute top-full right-0 z-40 mt-1.5 w-72 max-w-[calc(100vw-1.5rem)] space-y-1 rounded-2xl border border-[var(--vb-border)] bg-[var(--vb-input)] p-1.5 shadow-2xl"
              >
                <div className="px-3 pt-1 pb-0.5 text-[11px] font-medium text-[var(--vb-muted)]">
                  Formatted PDF Report
                </div>
                <button
                  type="button"
                  role="menuitemcheckbox"
                  aria-checked={includeReasoningInPdf}
                  data-testid="toggle-pdf-reasoning"
                  onClick={() => setIncludeReasoningInPdf((v) => !v)}
                  className="flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-xs font-medium text-[var(--vb-text)] transition-colors hover:bg-[var(--vb-elevated)]"
                >
                  <span className="flex items-center gap-2">
                    <Brain className="h-3.5 w-3.5 shrink-0 text-[var(--vb-muted)]" />
                    <span>Include reasoning steps</span>
                  </span>
                  <span
                    className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border transition-colors ${
                      includeReasoningInPdf
                        ? 'border-[var(--vb-accent)] bg-[var(--vb-accent)] text-white'
                        : 'border-[var(--vb-border)] bg-transparent'
                    }`}
                  >
                    {includeReasoningInPdf && <Check className="h-2.5 w-2.5" />}
                  </span>
                </button>

                <button
                  type="button"
                  role="menuitemcheckbox"
                  aria-checked={includeArtifactsInPdf}
                  data-testid="toggle-pdf-artifacts"
                  onClick={() => setIncludeArtifactsInPdf((v) => !v)}
                  className="flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-xs font-medium text-[var(--vb-text)] transition-colors hover:bg-[var(--vb-elevated)]"
                >
                  <span className="flex items-center gap-2">
                    <Atom className="h-3.5 w-3.5 shrink-0 text-[var(--vb-muted)]" />
                    <span>Include quantum &amp; math diagrams</span>
                  </span>
                  <span
                    className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border transition-colors ${
                      includeArtifactsInPdf
                        ? 'border-[var(--vb-accent)] bg-[var(--vb-accent)] text-white'
                        : 'border-[var(--vb-border)] bg-transparent'
                    }`}
                  >
                    {includeArtifactsInPdf && <Check className="h-2.5 w-2.5" />}
                  </span>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  data-testid="export-current-chat-pdf"
                  disabled={isEmpty}
                  onClick={() => handleExportWorkspace('session-pdf')}
                  className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-[var(--vb-text)] transition-colors hover:bg-[var(--vb-elevated)] disabled:cursor-not-allowed disabled:opacity-45"
                >
                  <FileDown className="h-4 w-4 shrink-0 text-[var(--vb-accent-text)]" />
                  <div className="min-w-0">
                    <div>Current Chat Report (.pdf)</div>
                    <div className="truncate text-[10px] font-normal text-[var(--vb-muted)]">
                      {isEmpty
                        ? 'Send a message to enable export'
                        : `${messages.length} msg${messages.length === 1 ? '' : 's'}${
                            sessionArtifactCount > 0
                              ? ` · ${sessionArtifactCount} verified artifact${
                                  sessionArtifactCount === 1 ? '' : 's'
                                }`
                              : ''
                          }`}
                    </div>
                  </div>
                </button>

                {sessionArtifactCount > 0 && (
                  <button
                    type="button"
                    role="menuitem"
                    data-testid="export-session-artifacts-pdf"
                    onClick={() => handleExportWorkspace('session-artifacts-pdf')}
                    className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-[var(--vb-text)] transition-colors hover:bg-[var(--vb-elevated)]"
                  >
                    <Atom className="h-4 w-4 shrink-0 text-[var(--vb-accent-text)]" />
                    <div className="min-w-0">
                      <div>Verified Quantum Artifacts (.pdf)</div>
                      <div className="truncate text-[10px] font-normal text-[var(--vb-muted)]">
                        {sessionArtifactCount} verified diagram{sessionArtifactCount === 1 ? '' : 's'} &amp; Qiskit dossier
                      </div>
                    </div>
                  </button>
                )}

                <div className="my-1 border-t border-[var(--vb-border-subtle)]" />
                <div className="px-3 pt-0.5 pb-0.5 text-[11px] font-medium text-[var(--vb-muted)]">
                  Export Chat History ({sessions.length})
                </div>
                <button
                  type="button"
                  role="menuitem"
                  data-testid="export-all-history-pdf"
                  onClick={() => handleExportWorkspace('history-pdf')}
                  className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-[var(--vb-text)] transition-colors hover:bg-[var(--vb-elevated)]"
                >
                  <FileText className="h-4 w-4 shrink-0 text-[var(--vb-muted)]" />
                  <span>All Chat History (.pdf)</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  data-testid="export-all-history-json"
                  onClick={() => handleExportWorkspace('history-json')}
                  className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-[var(--vb-text)] transition-colors hover:bg-[var(--vb-elevated)]"
                >
                  <FileJson className="h-4 w-4 shrink-0 text-[var(--vb-muted)]" />
                  <span>Chat History Backup (.json)</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  data-testid="export-all-history-md"
                  onClick={() => {
                    void handleExportWorkspace('history-md');
                  }}
                  className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-[var(--vb-text)] transition-colors hover:bg-[var(--vb-elevated)]"
                >
                  <Download className="h-4 w-4 shrink-0 text-[var(--vb-muted)]" />
                  <span>Chat History Transcript (.md)</span>
                </button>
                {onExportEncryptedVault && (
                  <>
                    <div className="my-1 border-t border-[var(--vb-border-subtle)]" />
                    <button
                      type="button"
                      role="menuitem"
                      data-testid="export-encrypted-vault-json"
                      onClick={() => {
                        void handleExportWorkspace('encrypted-vault');
                      }}
                      className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-[var(--vb-text)] transition-colors hover:bg-[var(--vb-elevated)]"
                    >
                      <Shield className="h-4 w-4 shrink-0 text-[var(--vb-accent-text)]" />
                      <div className="min-w-0">
                        <div>Encrypted Vault Backup (.json)</div>
                        <div className="truncate text-[10px] font-normal text-[var(--vb-muted)]">
                          All chats &amp; knowledge docs · AES-256-GCM
                        </div>
                      </div>
                    </button>
                  </>
                )}
              </div>
            )}
          </div>

          <div className="hidden items-center gap-1 md:flex">
            <button
              type="button"
              data-testid="theme-mode-toggle"
              onClick={onToggleColorMode}
              aria-label={colorMode === 'dark' ? 'Switch to Bright Mode' : 'Switch to Dark Mode'}
              title={colorMode === 'dark' ? 'Bright Mode' : 'Dark Mode'}
              className="inline-flex h-8 w-8 items-center justify-center rounded-xl text-[var(--vb-muted)] transition-colors hover:bg-[var(--vb-elevated)] hover:text-[var(--vb-text)]"
            >
              {colorMode === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>

            <button
              type="button"
              data-testid="open-themes-btn"
              onClick={onOpenThemes}
              aria-label="Open Themes"
              title="Themes"
              className="inline-flex h-8 w-8 items-center justify-center rounded-xl text-[var(--vb-muted)] transition-colors hover:bg-[var(--vb-elevated)] hover:text-[var(--vb-text)]"
            >
              <Palette className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={onOpenShareHub}
              className="ml-1 inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-[13px] font-medium text-[var(--vb-accent-text)] transition-colors hover:bg-[var(--vb-elevated)]"
            >
              <Share2 className="h-3.5 w-3.5" />
              <span>Share App</span>
            </button>
          </div>
        </div>
      </div>

      {/* Sleek Dismissible 1-Tap Install App Banner */}
      {showInstallBanner && (
        <div data-testid="install-app-banner" className="px-3 pb-1.5 sm:px-4">
          <div className="mx-auto flex max-w-[680px] items-center justify-between gap-2.5 rounded-2xl border border-[var(--vb-border-subtle)] bg-[var(--vb-surface)] px-3 py-2 text-xs">
            <div className="flex min-w-0 items-center gap-2.5">
              <img
                src="/assets/aistudio/vibex_grok_3d_redesigned_v_d3da4192.jpeg"
                alt="Vibex app icon"
                className="h-7 w-7 shrink-0 rounded-lg border border-[var(--vb-border)] object-cover"
              />
              <div className="min-w-0">
                <div className="truncate font-medium text-[var(--vb-text)]">
                  Install Vibex App
                </div>
                <div className="truncate text-[11px] text-[var(--vb-muted)]">
                  Home Screen app · Works offline
                </div>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                data-testid="banner-install-btn"
                onClick={onQuickInstall}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--vb-accent)] px-3 py-1.5 text-[11px] font-semibold text-[var(--vb-accent-fg)] transition-colors hover:bg-[var(--vb-accent-hover)]"
              >
                <Download className="h-3.5 w-3.5" />
                <span>{isInstallable ? 'Install Now' : 'Install'}</span>
              </button>
              <button
                type="button"
                data-testid="banner-dismiss-btn"
                onClick={onDismissInstallBanner}
                aria-label="Dismiss install banner"
                className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-[var(--vb-muted)] transition-colors hover:bg-[var(--vb-elevated)] hover:text-[var(--vb-text)]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Crash-Safe On-Device Neural Loader Bar */}
      {showLocalNeuralBar && (
        <div data-testid="local-neural-bar" className="space-y-1.5 px-3 pb-2 sm:px-4">
          {crashRecoveryNotice && (
            <div
              data-testid="local-crash-recovery-banner"
              role="status"
              className="mx-auto flex max-w-[680px] items-start justify-between gap-2.5 rounded-2xl border border-[var(--vb-danger)]/40 bg-[var(--vb-danger-soft)] px-3.5 py-2 text-xs text-[var(--vb-danger-text)]"
            >
              <div className="flex min-w-0 items-start gap-2">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>{crashRecoveryNotice}</span>
              </div>
              {onDismissCrashRecovery && (
                <button
                  type="button"
                  aria-label="Dismiss crash recovery notice"
                  onClick={onDismissCrashRecovery}
                  className="shrink-0 rounded p-0.5 text-[var(--vb-danger-text)] hover:opacity-80"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          )}

          {(isOffline || localLlmState.status === 'ready' || localLlmState.status === 'downloading') &&
            (!localModelsBlockOpen ||
              localLlmState.status === 'downloading' ||
              localLlmState.status === 'error') && (
            <div className="mx-auto max-w-[680px] rounded-2xl border border-[var(--vb-border-subtle)] bg-[var(--vb-surface)] px-3.5 py-2 text-xs">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 truncate text-[var(--vb-muted)]">
                    <span className="font-medium text-[var(--vb-text)]">
                      {loadedOfflineInfo && !isOffline ? loadedOfflineInfo.shortLabel : offlineInfo.shortLabel}
                    </span>
                    <span>·</span>
                    <span className="truncate">
                      {isSelectedOfflineLoaded || (!isOffline && localLlmState.status === 'ready')
                        ? `Ready (${localLlmState.backend === 'webgpu' ? 'WebGPU' : 'Wasm'})`
                        : localLlmState.status === 'downloading'
                          ? localLlmState.statusText || `Caching ${localLlmState.progress}%`
                          : localLlmState.status === 'error'
                            ? localLlmState.error || 'Unable to load — try Qwen 2.5 0.5B Compact'
                            : `${offlineInfo.sizeLabel} · ~${(activeOfflineCompatibility.estimatedPeakRamMb / 1024).toFixed(1)} GB RAM · ${activeOfflineCompatibility.badgeText}`}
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

                <div className="flex shrink-0 items-center gap-1.5">
                  {isSelectedOfflineLoaded || (!isOffline && localLlmState.status === 'ready') ? (
                    <button
                      type="button"
                      data-testid="unload-local-llm-btn"
                      onClick={onUnloadLocalLlm}
                      title="Stop worker and reclaim 100% RAM/GPU memory"
                      className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-[var(--vb-elevated)] px-2.5 py-1 text-[11px] font-medium text-[var(--vb-muted)] transition-colors hover:text-[var(--vb-text)]"
                    >
                      <Power className="h-3 w-3" />
                      <span>Free RAM</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      data-testid="load-local-llm-btn"
                      disabled={localLlmState.status === 'downloading'}
                      onClick={() => {
                        if (
                          activeOfflineCompatibility.level === 'unsafe' &&
                          confirmHeavyLoadChoice !== activeOfflineChoice
                        ) {
                          setConfirmHeavyLoadChoice(activeOfflineChoice);
                          return;
                        }
                        setConfirmHeavyLoadChoice(null);
                        onLoadLocalLlm(activeOfflineChoice, confirmHeavyLoadChoice === activeOfflineChoice);
                      }}
                      className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-[var(--vb-accent)] px-2.5 py-1 text-[11px] font-medium text-[var(--vb-accent-fg)] transition-colors hover:bg-[var(--vb-accent-hover)] disabled:opacity-60"
                    >
                      <Download className="h-3 w-3" />
                      <span>
                        {localLlmState.status === 'downloading'
                          ? `${localLlmState.progress}%`
                          : localLlmState.status === 'error'
                            ? 'Retry Load'
                            : `Load ${offlineInfo.shortLabel}`}
                      </span>
                    </button>
                  )}

                  {onClearLocalLlmCache &&
                    localLlmState.status !== 'downloading' &&
                    (localLlmState.status === 'error' ||
                      localLlmState.status === 'ready' ||
                      (deviceProfile.storageUsageMb ?? 0) > 64) && (
                      <button
                        type="button"
                        data-testid="clear-local-cache-btn"
                        disabled={clearingModelCache}
                        onClick={() => {
                          setClearingModelCache(true);
                          void onClearLocalLlmCache().finally(() => setClearingModelCache(false));
                        }}
                        title="Clear cached offline model weights from browser storage"
                        className="inline-flex shrink-0 items-center rounded-xl border border-[var(--vb-border)] px-2 py-1 text-[11px] font-medium text-[var(--vb-muted)] transition-colors hover:text-[var(--vb-text)] disabled:opacity-50"
                      >
                        {clearingModelCache ? 'Clearing...' : 'Clear Cache'}
                      </button>
                    )}
                </div>
              </div>

              {(confirmHeavyLoadChoice === activeOfflineChoice ||
                (localLlmState.status === 'error' && activeOfflineChoice !== SAFE_COMPACT_OFFLINE_CHOICE)) && (
                <div
                  data-testid="local-ram-guard"
                  className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--vb-border-subtle)] pt-2 text-[11px]"
                >
                  <span className="text-[var(--vb-danger-text)]">
                    {activeOfflineCompatibility.reason}
                  </span>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      data-testid="switch-safe-compact-btn"
                      onClick={() => {
                        const safeTarget =
                          activeOfflineCompatibility.recommendedFallbackChoice ??
                          SAFE_COMPACT_OFFLINE_CHOICE;
                        setConfirmHeavyLoadChoice(null);
                        onSelectModel(safeTarget);
                        onLoadLocalLlm(safeTarget);
                      }}
                      className="rounded-lg bg-[var(--vb-accent)] px-2.5 py-1 font-semibold text-[var(--vb-accent-fg)] hover:bg-[var(--vb-accent-hover)]"
                    >
                      Use Safe {getOfflineModelInfo(activeOfflineCompatibility.recommendedFallbackChoice ?? SAFE_COMPACT_OFFLINE_CHOICE).shortLabel}
                    </button>
                    {confirmHeavyLoadChoice === activeOfflineChoice && (
                      <button
                        type="button"
                        data-testid="force-unsafe-load-btn"
                        onClick={() => {
                          setConfirmHeavyLoadChoice(null);
                          onLoadLocalLlm(activeOfflineChoice, true);
                        }}
                        className="rounded-lg border border-[var(--vb-border)] px-2 py-1 text-[var(--vb-muted)] hover:text-[var(--vb-text)]"
                      >
                        Load Anyway
                      </button>
                    )}
                  </div>
                </div>
              )}
              {localModelsBlockOpen && (
                <div className="mt-2 border-t border-[var(--vb-border-subtle)] pt-2 text-[10px] text-[var(--vb-muted)]">
                  Select a model in the Local Models block below to switch or load into RAM.
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Loaded & Downloaded Local Models Block */}
      {localModelsBlockOpen && (
        <div className="px-3 pb-2.5 sm:px-4">
          <LocalModelsBlock
            selectedModel={selectedModel}
            localLlmState={localLlmState}
            deviceProfile={deviceProfile}
            cachedOfflineModels={cachedOfflineModels}
            onSelectModel={(choiceId) => {
              setConfirmHeavyLoadChoice(null);
              onSelectModel(choiceId);
            }}
            onLoadLocalLlm={(choiceId, forceUnsafe) => {
              onLoadLocalLlm(choiceId, forceUnsafe);
            }}
            onUnloadLocalLlm={onUnloadLocalLlm}
            onRefreshCachedModels={onRefreshCachedModels}
            onClearLocalLlmCache={onClearLocalLlmCache}
            onClose={() => {
              setUserToggledLocalBlock(true);
              setLocalModelsBlockOpen(false);
            }}
          />
        </div>
      )}

      {/* Main Content Area: Centered Empty State OR Smooth Conversation */}
      {isEmpty ? (
        <div
          data-testid="chat-scroll-region"
          className="min-h-0 flex-1 overflow-y-auto px-4 py-6"
        >
          <div className="flex min-h-full w-full flex-col items-center justify-center pb-4">
            <div className="vb-fade-up w-full max-w-[680px]">
              <h1 className="mb-7 text-center text-[28px] font-medium tracking-tight text-[var(--vb-text)] sm:text-[32px] [text-wrap:balance]">
                Ready when you are.
              </h1>
              {composerElement}
            </div>
          </div>
        </div>
      ) : (
        <>
          <div
            ref={scrollRegionRef}
            data-testid="chat-scroll-region"
            className="min-h-0 flex-1 overflow-y-auto px-4 py-4 lg:px-8"
          >
            <div className="mx-auto flex w-full max-w-[740px] flex-col gap-6 pb-4">
              {messages.map((msg, msgIdx) => {
                const isUser = msg.role === 'user';
                const thoughtOpen = Boolean(expandedThoughts[msg.id]);
                const isTrailingUnansweredUser =
                  isUser && msgIdx === messages.length - 1 && !isStreaming && Boolean(onAnswerUserMessage);
                const isActiveStreamingAssistant =
                  !isUser && isStreaming && msgIdx === messages.length - 1;

                if (isUser) {
                  return (
                    <article
                      key={msg.id}
                      data-testid="user-message"
                      className="vb-message-in flex flex-col items-end"
                    >
                      <div className="max-w-[85%] rounded-3xl bg-[var(--vb-user-bg)] px-4 py-2.5 text-[length:var(--vb-chat-font-size)] leading-relaxed text-[var(--vb-text)] sm:max-w-[75%] sm:px-5 sm:py-3">
                        {msg.imageAttachment && (
                          <div className="mb-2 overflow-hidden rounded-2xl">
                            <img
                              src={msg.imageAttachment.dataUrl}
                              alt={msg.imageAttachment.fileName}
                              className="max-h-56 w-auto object-contain"
                            />
                          </div>
                        )}
                        <p className="whitespace-pre-wrap">{msg.content}</p>
                      </div>
                      {isTrailingUnansweredUser && (
                        <button
                          type="button"
                          data-testid="answer-pending-user-btn"
                          onClick={() => onAnswerUserMessage?.(msg.id)}
                          className="vb-fade-up mt-2 inline-flex items-center gap-1.5 rounded-xl bg-[var(--vb-accent)] px-3 py-1.5 text-xs font-medium text-[var(--vb-accent-fg)] transition-colors hover:bg-[var(--vb-accent-hover)]"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          <span>Get Answer</span>
                        </button>
                      )}
                    </article>
                  );
                }

                return (
                  <article
                    key={msg.id}
                    data-testid="assistant-message"
                    data-streaming={isActiveStreamingAssistant ? 'true' : undefined}
                    className="vb-message-in flex flex-col items-start"
                  >
                    <div className="w-full">
                      {/* Collapsible Reasoning Trace */}
                      {msg.thinkingTrace && (
                        <div className="vb-stream-enter mb-3 rounded-2xl border border-[var(--vb-border-subtle)] bg-[var(--vb-surface)]">
                          <button
                            type="button"
                            data-testid="thinking-trace-toggle"
                            aria-expanded={thoughtOpen}
                            onClick={() =>
                              setExpandedThoughts((prev) => ({
                                ...prev,
                                [msg.id]: !prev[msg.id],
                              }))
                            }
                            className="flex w-full items-center justify-between gap-2 px-3.5 py-2 text-left text-xs text-[var(--vb-muted)] transition-colors hover:text-[var(--vb-text)]"
                          >
                            <span className="inline-flex items-center gap-1.5">
                              <Brain className="h-3.5 w-3.5 text-[var(--vb-accent-text)]" />
                              <span>Reasoning steps</span>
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
                              className="vb-fade-up border-t border-[var(--vb-border-subtle)] px-3.5 py-2.5 font-mono text-[11px] leading-relaxed whitespace-pre-wrap text-[var(--vb-muted)]"
                            >
                              {msg.thinkingTrace}
                            </div>
                          )}
                        </div>
                      )}

                      {/* Response Body (borderless directly on pure black canvas) */}
                      {msg.isError ? (
                        <div
                          key="error"
                          className="vb-stream-enter space-y-3 rounded-2xl border border-[var(--vb-danger)]/40 bg-[var(--vb-danger-soft)] p-4"
                        >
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
                              className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--vb-elevated)] px-3 py-1.5 text-xs font-medium text-[var(--vb-text)] transition-colors hover:bg-[var(--vb-border)] disabled:opacity-40"
                            >
                              <RotateCcw className="h-3.5 w-3.5" />
                              <span>Retry</span>
                            </button>
                            {!isOffline && (
                              <button
                                type="button"
                                onClick={() => onSelectModel(safeDefaultChoice)}
                                className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--vb-accent-soft)] px-3 py-1.5 text-xs font-medium text-[var(--vb-accent-text)] transition-colors hover:opacity-90"
                              >
                                <Cpu className="h-3.5 w-3.5" />
                                <span>Use Offline AI</span>
                              </button>
                            )}
                          </div>
                        </div>
                      ) : msg.content ? (
                        <div key="content" className="vb-stream-enter">
                          <MarkdownMath
                            content={msg.content}
                            isStreaming={isActiveStreamingAssistant}
                          />
                          {isActiveStreamingAssistant && (
                            <div
                              data-testid="streaming-active-indicator"
                              className="vb-fade-up mt-2 inline-flex items-center gap-2 text-[11px] text-[var(--vb-muted)]"
                            >
                              <span className="vb-stream-dot h-1.5 w-1.5 rounded-full bg-[var(--vb-accent-text)]" />
                              <span>{streamingStatus || 'Generating response...'}</span>
                            </div>
                          )}
                        </div>
                      ) : (
                        <div
                          key="pending"
                          data-testid="streaming-pending-indicator"
                          className="vb-stream-enter flex items-center gap-2 py-1 text-xs text-[var(--vb-muted)]"
                        >
                          <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--vb-accent-text)]" />
                          <span>{streamingStatus || 'Thinking...'}</span>
                        </div>
                      )}

                      {/* Inline Verified Quantum / Math / Matrix Artifacts */}
                      {msg.verifiedArtifacts && msg.verifiedArtifacts.length > 0 && (
                        <div className="mt-3.5 space-y-2.5">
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
                      {msg.sources && msg.sources.length > 0 && (
                        <div
                          data-testid="message-sources"
                          className="vb-fade-up mt-3 border-t border-[var(--vb-border-subtle)] pt-2.5"
                        >
                          <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-medium text-[var(--vb-muted)]">
                            <BookOpen className="h-3 w-3" />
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

                      {/* Quiet Action Bar Beneath Assistant Reply */}
                      {msg.content && !msg.isError && !isActiveStreamingAssistant && (
                        <div className="vb-fade-up mt-2 flex items-center gap-1 text-[11px] text-[var(--vb-muted)]">
                          <button
                            type="button"
                            onClick={() => handleCopyMessage(msg)}
                            aria-label="Copy response"
                            title="Copy"
                            className="inline-flex items-center gap-1 rounded-lg px-2 py-1 transition-colors hover:bg-[var(--vb-elevated)] hover:text-[var(--vb-text)]"
                          >
                            {copiedId === msg.id ? (
                              <>
                                <Check className="h-3.5 w-3.5 text-[var(--vb-accent-text)]" />
                                <span className="text-[var(--vb-accent-text)]">Copied</span>
                              </>
                            ) : (
                              <>
                                <Copy className="h-3.5 w-3.5" />
                                <span>Copy</span>
                              </>
                            )}
                          </button>

                          <button
                            type="button"
                            data-testid="speak-message-btn"
                            onClick={() => {
                              void handleSpeakMessage(msg);
                            }}
                            disabled={ttsLoadingId === msg.id}
                            aria-label={speakingMsgId === msg.id ? 'Stop speaking' : 'Read aloud'}
                            title="Read aloud (Gemini 3.8 Flash TTS)"
                            className="inline-flex items-center gap-1 rounded-lg px-2 py-1 transition-colors hover:bg-[var(--vb-elevated)] hover:text-[var(--vb-text)] disabled:opacity-50"
                          >
                            {ttsLoadingId === msg.id ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : speakingMsgId === msg.id ? (
                              <VolumeX className="h-3.5 w-3.5 text-[var(--vb-accent-text)]" />
                            ) : (
                              <Volume2 className="h-3.5 w-3.5" />
                            )}
                            <span>{speakingMsgId === msg.id ? 'Stop' : 'Listen'}</span>
                          </button>

                          {msg.modelLabel && (
                            <span className="ml-1 text-[11px] text-[var(--vb-muted)]/75">
                              · {msg.modelLabel}
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  </article>
                );
              })}
              <div ref={bottomRef} />
            </div>
          </div>

          {/* Bottom Docked Pill Composer */}
          <div className="bg-[var(--vb-bg)] px-3 pt-1.5 pb-2.5 sm:px-4 sm:pb-3 lg:px-8">
            {composerElement}
          </div>
        </>
      )}
    </div>
  );
};
