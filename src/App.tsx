import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  MessageSquare,
  Atom,
  Shield,
  Smartphone,
  Plus,
  Trash2,
  Lock,
  Menu,
  X,
  Search,
  Save,
  Check,
  Database,
  LogIn,
  LogOut,
  Cloud,
  WifiOff,
} from 'lucide-react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { auth, signInWithGoogle, signOutUser } from './firebase';
import {
  deleteCloudRagDoc,
  deleteCloudSession,
  ensureAndLoadUserProfile,
  fetchUserCloudRagDocs,
  fetchUserCloudSessions,
  updateUserCloudPreferences,
  upsertCloudRagDoc,
  upsertCloudSession,
} from './lib/firestoreSync';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import type {
  ChatMessage,
  ChatSession,
  ChatStyle,
  CitationSource,
  DomainPersona,
  EngineMode,
  ImageAttachment,
  KnowledgeDocument,
  LocalLlmState,
  ReasoningTier,
  SecuritySettings,
  VerifiedArtifact,
  WorkspaceView,
} from './types';
import { solveQuantumQueryLocally, type QuantumGateOp } from './lib/quantumEngine';
import { BUILTIN_KNOWLEDGE_PACKS, chunkDocumentText, searchKnowledgeBase } from './lib/localRagEngine';
import { browserLlmClient, type LocalLlmMessage } from './lib/browserLlmClient';
import { parseFriendlyApiError } from './lib/chatRouter';
import {
  DEFAULT_ANDROID_BUILD_CONFIG,
  type AndroidBuildConfig,
} from './lib/androidProjectGenerator';
import {
  clearEncryptedDatabase,
  deleteEncryptedRecordRaw,
  listAndDecryptSessions,
  listEncryptedRecordsRaw,
  reencryptAllSessions,
  resolveActiveCryptoKey,
  saveEncryptedSession,
  type StoredEncryptedSessionRecord,
} from './lib/encryptedSessionDb';
import {
  clearEncryptedRagDatabase,
  deleteEncryptedRagDocument,
  listAndDecryptRagDocuments,
  reencryptAllRagDocuments,
  saveEncryptedRagDocument,
} from './lib/encryptedRagDb';
import { ChatWorkspace } from './components/ChatWorkspace';
import { QuantumLabView, type ExternalQuantumCircuit } from './components/QuantumLabView';
import { SecurityVaultView } from './components/SecurityVaultView';
import { AndroidApkStudioView } from './components/AndroidApkStudioView';
import { VaultLockScreen } from './components/VaultLockScreen';
import { MahaddevWatermark } from './components/MahaddevWatermark';
import { PWAInstallButton } from './components/PWAInstallButton';
import { PhoneAccessHubModal, type PhoneHubTab } from './components/PhoneAccessHubModal';
import { usePWAInstall } from './hooks/usePWAInstall';
import {
  getOrCreateLocalDeviceId,
  loadLocalAccessActivation,
  sanitizePassCode,
  saveLocalAccessActivation,
} from './lib/phoneAccessManager';

const SETTINGS_KEY = 'vibex_security_settings_v1';
const PASSCODE_FLAG_KEY = 'vibex_passcode_enabled_v1';

const DEFAULT_SETTINGS: SecuritySettings = {
  airGappedEnforced: false,
  privacyBlurOnUnfocus: false,
  vaultEncryptionEnabled: true,
  autoLockMinutes: 0,
};

function createEmptySession(): ChatSession {
  const now = Date.now();
  return {
    id: `sess-${now}-${Math.random().toString(36).slice(2, 7)}`,
    title: 'New Quantum Session',
    createdAt: now,
    updatedAt: now,
    messages: [],
  };
}

function loadInitialSettings(): SecuritySettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export default function App() {
  const [activeView, setActiveView] = useState<WorkspaceView>('chat');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [settings, setSettings] = useState<SecuritySettings>(loadInitialSettings);
  const [hasPasscode, setHasPasscode] = useState<boolean>(
    () => localStorage.getItem(PASSCODE_FLAG_KEY) === '1'
  );
  const [isLocked, setIsLocked] = useState<boolean>(
    () => localStorage.getItem(PASSCODE_FLAG_KEY) === '1'
  );
  const [activePasscode, setActivePasscode] = useState<string | null>(null);
  const [windowBlurred, setWindowBlurred] = useState(false);

  const [sessions, setSessions] = useState<ChatSession[]>(() => [createEmptySession()]);
  const [activeSessionId, setActiveSessionId] = useState<string>(() => '');
  const [rawDbRecords, setRawDbRecords] = useState<StoredEncryptedSessionRecord[]>([]);
  const [userRagDocs, setUserRagDocs] = useState<KnowledgeDocument[]>([]);
  const [sessionSearch, setSessionSearch] = useState('');
  const [saveFeedback, setSaveFeedback] = useState(false);

  const [engineMode, setEngineMode] = useState<EngineMode>(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      if (params.get('mode') === 'offline' || navigator.onLine === false) {
        return 'local-offline';
      }
    }
    return 'gemini-4-hydrogen';
  });
  const [reasoningLevel, setReasoningLevel] = useState<ReasoningTier>('HIGH');
  const [persona, setPersona] = useState<DomainPersona>('quantum-physicist');
  const [chatStyle, setChatStyle] = useState<ChatStyle>('casual');
  const [enableSearch, setEnableSearch] = useState<boolean>(false);
  const [apiConfigured, setApiConfigured] = useState<boolean | null>(null);
  const [isStreaming, setIsStreaming] = useState(false);
  const [streamingStatus, setStreamingStatus] = useState<string | null>(null);
  const [externalCircuit, setExternalCircuit] = useState<ExternalQuantumCircuit | null>(null);
  const [localLlmState, setLocalLlmState] = useState<LocalLlmState>(() =>
    browserLlmClient.getState()
  );

  // Firebase Auth & Cloud Sync state
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState<boolean>(false);
  const [authBusy, setAuthBusy] = useState<boolean>(false);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [cloudSynced, setCloudSynced] = useState<boolean>(false);

  // Offline-first phone connectivity & PWA install tracking
  const isOnline = useOnlineStatus();
  const pwa = usePWAInstall();

  const [incomingAccessCode, setIncomingAccessCode] = useState<string | null>(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const urlAccess = params.get('access');
      if (urlAccess && urlAccess.trim().length >= 6) {
        const clean = sanitizePassCode(urlAccess);
        saveLocalAccessActivation({
          passCode: clean,
          deviceId: getOrCreateLocalDeviceId(),
          activatedAt: Date.now(),
        });
        return clean;
      }
    }
    return loadLocalAccessActivation()?.passCode ?? null;
  });

  const [phoneHubOpen, setPhoneHubOpen] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    const params = new URLSearchParams(window.location.search);
    const wantsInstall = params.get('install') === '1';
    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
    return wantsInstall && !isStandalone;
  });
  const [phoneHubTab, setPhoneHubTab] = useState<PhoneHubTab>('install');

  const openPhoneHub = useCallback((tab: PhoneHubTab) => {
    setPhoneHubTab(tab);
    setPhoneHubOpen(true);
    setMobileMenuOpen(false);
  }, []);

  // Keep local access activation synced if URL changes
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const urlAccess = params.get('access');
    if (urlAccess && urlAccess.trim().length >= 6) {
      const clean = sanitizePassCode(urlAccess);
      setIncomingAccessCode(clean);
      saveLocalAccessActivation({
        passCode: clean,
        deviceId: getOrCreateLocalDeviceId(),
        activatedAt: Date.now(),
      });
    }
  }, []);

  const [androidConfig, setAndroidConfig] = useState<AndroidBuildConfig>(
    DEFAULT_ANDROID_BUILD_CONFIG
  );

  const abortControllerRef = useRef<AbortController | null>(null);
  const profileReadyUidRef = useRef<string | null>(null);

  const allRagDocuments = useMemo(
    () => [...userRagDocs, ...BUILTIN_KNOWLEDGE_PACKS],
    [userRagDocs]
  );

  // Sync activeSessionId initially
  useEffect(() => {
    if (!activeSessionId && sessions.length > 0) {
      setActiveSessionId(sessions[0].id);
    }
  }, [activeSessionId, sessions]);

  // Subscribe to in-browser WebGPU/Wasm neural model state
  useEffect(() => {
    return browserLlmClient.subscribe(setLocalLlmState);
  }, []);

  // Subscribe to Firebase Authentication state
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      setAuthReady(true);
      if (!user) {
        profileReadyUidRef.current = null;
        setCloudSynced(false);
      }
    });
    return unsubscribe;
  }, []);

  // Automatically switch to Local Offline mode if the phone loses internet connection
  useEffect(() => {
    if (!isOnline) {
      setEngineMode('local-offline');
    }
  }, [isOnline]);

  // Check backend health once on mount (only when online)
  useEffect(() => {
    if (!isOnline) {
      setApiConfigured(false);
      return;
    }
    fetch('/api/health')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data && typeof data.apiConfigured === 'boolean') {
          setApiConfigured(data.apiConfigured);
        }
      })
      .catch(() => {
        setApiConfigured(false);
      });
  }, [isOnline]);

  // Load encrypted sessions & encrypted custom RAG documents on mount when not passcode-locked
  useEffect(() => {
    if (isLocked) {
      listEncryptedRecordsRaw()
        .then(setRawDbRecords)
        .catch(() => {});
      return;
    }

    const cryptoKey = resolveActiveCryptoKey(activePasscode);
    listAndDecryptSessions(cryptoKey)
      .then(({ sessions: loaded, rawRecords }) => {
        setRawDbRecords(rawRecords);
        if (loaded.length > 0) {
          setSessions(loaded);
          setActiveSessionId(loaded[0].id);
        }
      })
      .catch(() => {
        // Fresh vault or mismatched device key
      });

    listAndDecryptRagDocuments(cryptoKey)
      .then(({ documents }) => {
        setUserRagDocs(documents);
      })
      .catch(() => {
        // Fresh RAG vault
      });
  }, [isLocked, activePasscode]);

  // Sync user profile, sessions, and offline RAG notes with Firestore when signed in
  useEffect(() => {
    if (!authReady || !firebaseUser || isLocked) return;

    let cancelled = false;
    const syncFromCloud = async () => {
      try {
        const prefs = await ensureAndLoadUserProfile(firebaseUser, {
          preferredEngine: isOnline ? engineMode : 'local-offline',
          preferredStyle: chatStyle,
        });
        if (cancelled) return;
        profileReadyUidRef.current = firebaseUser.uid;
        if (isOnline) {
          setEngineMode(prefs.preferredEngine);
        }
        setChatStyle(prefs.preferredStyle);

        const [cloudSessions, cloudDocs] = await Promise.all([
          fetchUserCloudSessions(firebaseUser.uid),
          fetchUserCloudRagDocs(firebaseUser.uid),
        ]);
        if (cancelled) return;

        if (cloudSessions.length > 0) {
          const cryptoKey = resolveActiveCryptoKey(activePasscode);
          setSessions((prev) => {
            const mergedMap = new Map<string, ChatSession>();
            for (const s of prev) {
              if (s.messages.length > 0 || prev.length === 1) {
                mergedMap.set(s.id, s);
              }
            }
            for (const cs of cloudSessions) {
              const existing = mergedMap.get(cs.id);
              if (!existing || cs.updatedAt >= existing.updatedAt) {
                mergedMap.set(cs.id, cs);
              }
            }
            const merged = Array.from(mergedMap.values()).sort((a, b) => b.updatedAt - a.updatedAt);
            return merged.length > 0 ? merged : prev;
          });
          // Cache synced sessions in encrypted local IndexedDB for 100% offline phone availability
          await Promise.all(
            cloudSessions.slice(0, 15).map((cs) => saveEncryptedSession(cs, cryptoKey).catch(() => {}))
          );
          const latestRaw = await listEncryptedRecordsRaw().catch(() => []);
          if (!cancelled) setRawDbRecords(latestRaw);
        }

        if (cloudDocs.length > 0) {
          const cryptoKey = resolveActiveCryptoKey(activePasscode);
          setUserRagDocs((prev) => {
            const docMap = new Map<string, KnowledgeDocument>();
            for (const d of prev) docMap.set(d.id, d);
            for (const cd of cloudDocs) {
              const existing = docMap.get(cd.id);
              if (!existing || cd.updatedAt >= existing.updatedAt) {
                docMap.set(cd.id, cd);
              }
            }
            return Array.from(docMap.values()).sort((a, b) => b.updatedAt - a.updatedAt);
          });
          await Promise.all(
            cloudDocs.slice(0, 15).map((cd) => saveEncryptedRagDocument(cd, cryptoKey).catch(() => {}))
          );
        }

        setCloudSynced(true);
        setAuthNotice(null);
      } catch (err) {
        if (!cancelled) {
          setCloudSynced(false);
          const msg = err instanceof Error ? err.message : 'Cloud sync paused (using offline vault).';
          setAuthNotice(msg.includes('Quota exceeded') ? 'Firestore daily quota reached — local vault still active.' : null);
        }
      }
    };

    void syncFromCloud();
    return () => {
      cancelled = true;
    };
  }, [authReady, firebaseUser?.uid, isLocked]);

  // Persist security settings
  useEffect(() => {
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    } catch {
      // ignore storage quota errors
    }
  }, [settings]);

  // Anti-shoulder privacy blur when browser loses focus
  useEffect(() => {
    if (!settings.privacyBlurOnUnfocus) {
      setWindowBlurred(false);
      return;
    }
    const handleBlur = () => setWindowBlurred(true);
    const handleFocus = () => setWindowBlurred(false);
    window.addEventListener('blur', handleBlur);
    window.addEventListener('focus', handleFocus);
    return () => {
      window.removeEventListener('blur', handleBlur);
      window.removeEventListener('focus', handleFocus);
    };
  }, [settings.privacyBlurOnUnfocus]);

  const activeSession = useMemo(() => {
    return sessions.find((s) => s.id === activeSessionId) ?? sessions[0];
  }, [sessions, activeSessionId]);

  const filteredSessions = useMemo(() => {
    const q = sessionSearch.trim().toLowerCase();
    if (!q) return sessions;
    return sessions.filter(
      (s) =>
        s.title.toLowerCase().includes(q) ||
        s.messages.some((m) => m.content.toLowerCase().includes(q))
    );
  }, [sessions, sessionSearch]);

  const persistSessionEncrypted = useCallback(
    async (session: ChatSession) => {
      const cryptoKey = resolveActiveCryptoKey(activePasscode);
      await saveEncryptedSession(session, cryptoKey);
      const latestRaw = await listEncryptedRecordsRaw();
      setRawDbRecords(latestRaw);

      if (firebaseUser && profileReadyUidRef.current === firebaseUser.uid && session.messages.length > 0) {
        upsertCloudSession(firebaseUser.uid, session)
          .then(() => setCloudSynced(true))
          .catch(() => {
            // Keep offline local copy intact when network/cloud is unavailable
          });
      }
    },
    [activePasscode, firebaseUser]
  );

  const handleGoogleSignIn = async () => {
    if (!isOnline) {
      setAuthNotice('Connect to Wi-Fi or mobile data once to sign in with Google.');
      return;
    }
    setAuthBusy(true);
    setAuthNotice(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Sign-in cancelled.';
      if (!msg.includes('popup-closed-by-user')) {
        setAuthNotice('Google Sign-In could not complete. Try again or continue offline.');
      }
    } finally {
      setAuthBusy(false);
    }
  };

  const handleGoogleSignOut = async () => {
    setAuthBusy(true);
    try {
      await signOutUser();
      setAuthNotice(null);
    } finally {
      setAuthBusy(false);
    }
  };

  const handleChangeEngineMode = (nextMode: EngineMode) => {
    setEngineMode(nextMode);
    if (firebaseUser && profileReadyUidRef.current === firebaseUser.uid) {
      updateUserCloudPreferences(firebaseUser, {
        preferredEngine: nextMode,
        preferredStyle: chatStyle,
      }).catch(() => {});
    }
  };

  const handleChangeChatStyle = (nextStyle: ChatStyle) => {
    setChatStyle(nextStyle);
    if (firebaseUser && profileReadyUidRef.current === firebaseUser.uid) {
      updateUserCloudPreferences(firebaseUser, {
        preferredEngine: engineMode,
        preferredStyle: nextStyle,
      }).catch(() => {});
    }
  };

  const handleSaveCurrentSession = async () => {
    if (!activeSession) return;
    await persistSessionEncrypted({
      ...activeSession,
      updatedAt: Date.now(),
    });
    setSaveFeedback(true);
    window.setTimeout(() => setSaveFeedback(false), 1500);
  };

  const handleNewSession = () => {
    if (isStreaming) {
      abortControllerRef.current?.abort();
      setIsStreaming(false);
      setStreamingStatus(null);
    }
    const fresh = createEmptySession();
    setSessions((prev) => [fresh, ...prev]);
    setActiveSessionId(fresh.id);
    setActiveView('chat');
    setMobileMenuOpen(false);
  };

  const handleDeleteSession = async (sessionId: string) => {
    await deleteEncryptedRecordRaw(sessionId);
    const latestRaw = await listEncryptedRecordsRaw();
    setRawDbRecords(latestRaw);

    if (firebaseUser && profileReadyUidRef.current === firebaseUser.uid) {
      deleteCloudSession(firebaseUser.uid, sessionId).catch(() => {});
    }

    setSessions((prev) => {
      const remaining = prev.filter((s) => s.id !== sessionId);
      if (remaining.length === 0) {
        const fresh = createEmptySession();
        setActiveSessionId(fresh.id);
        return [fresh];
      }
      if (activeSessionId === sessionId) {
        setActiveSessionId(remaining[0].id);
      }
      return remaining;
    });
  };

  const handleAddRagDocument = async (title: string, category: string, content: string) => {
    const now = Date.now();
    const doc: KnowledgeDocument = {
      id: `rag-${now}-${Math.random().toString(36).slice(2, 6)}`,
      title,
      category,
      content,
      chunks: chunkDocumentText(content, 460, 80),
      createdAt: now,
      updatedAt: now,
      builtIn: false,
    };
    const cryptoKey = resolveActiveCryptoKey(activePasscode);
    await saveEncryptedRagDocument(doc, cryptoKey);
    setUserRagDocs((prev) => [doc, ...prev]);

    if (firebaseUser && profileReadyUidRef.current === firebaseUser.uid) {
      upsertCloudRagDoc(firebaseUser.uid, doc).catch(() => {});
    }
  };

  const handleDeleteRagDocument = async (docId: string) => {
    await deleteEncryptedRagDocument(docId);
    setUserRagDocs((prev) => prev.filter((d) => d.id !== docId));

    if (firebaseUser && profileReadyUidRef.current === firebaseUser.uid) {
      deleteCloudRagDoc(firebaseUser.uid, docId).catch(() => {});
    }
  };

  const handleSetPasscode = async (newPasscode: string) => {
    const nonEmpty = sessions.filter((s) => s.messages.length > 0);
    const toPersist = nonEmpty.length > 0 ? nonEmpty : sessions;
    const records = await reencryptAllSessions(toPersist, newPasscode);
    await reencryptAllRagDocuments(userRagDocs, newPasscode);
    setRawDbRecords(records);
    setActivePasscode(newPasscode);
    setHasPasscode(true);
    localStorage.setItem(PASSCODE_FLAG_KEY, '1');
  };

  const handleUnlockVault = async (passcode: string): Promise<boolean> => {
    try {
      const { sessions: decrypted, rawRecords } = await listAndDecryptSessions(passcode);
      const { documents: decryptedDocs } = await listAndDecryptRagDocuments(passcode).catch(() => ({
        documents: [] as KnowledgeDocument[],
      }));
      setRawDbRecords(rawRecords);
      setUserRagDocs(decryptedDocs);
      setActivePasscode(passcode);
      setIsLocked(false);
      if (decrypted.length > 0) {
        setSessions(decrypted);
        setActiveSessionId(decrypted[0].id);
      } else {
        const fresh = createEmptySession();
        setSessions([fresh]);
        setActiveSessionId(fresh.id);
      }
      return true;
    } catch {
      return false;
    }
  };

  const handleLockVaultNow = () => {
    if (!hasPasscode) return;
    setActivePasscode(null);
    setIsLocked(true);
  };

  const handleWipeAllData = async () => {
    await clearEncryptedDatabase();
    await clearEncryptedRagDatabase();
    localStorage.removeItem(PASSCODE_FLAG_KEY);
    localStorage.removeItem(SETTINGS_KEY);
    setRawDbRecords([]);
    setUserRagDocs([]);
    setHasPasscode(false);
    setIsLocked(false);
    setActivePasscode(null);
    setSettings(DEFAULT_SETTINGS);
    const fresh = createEmptySession();
    setSessions([fresh]);
    setActiveSessionId(fresh.id);
  };

  const handleStopStreaming = () => {
    abortControllerRef.current?.abort();
    browserLlmClient.stopGeneration();
    setIsStreaming(false);
    setStreamingStatus(null);
  };

  const handleLoadLocalLlm = () => {
    browserLlmClient.loadModel();
  };

  const handleUnloadLocalLlm = () => {
    browserLlmClient.unloadModel();
  };

  const handleOpenCircuitInLab = (numQubits: number, gates: QuantumGateOp[]) => {
    setExternalCircuit({ numQubits, gates, key: Date.now() });
    setActiveView('quantum-lab');
  };

  const handleSendMessage = async (
    prompt: string,
    imageAttachment?: ImageAttachment,
    baseHistoryOverride?: ChatMessage[]
  ) => {
    if (!activeSession) return;
    const targetSessionId = activeSession.id;
    const effectiveMode: EngineMode =
      settings.airGappedEnforced || !isOnline ? 'local-offline' : engineMode;
    const now = Date.now();
    const existingMessages = baseHistoryOverride ?? activeSession.messages;

    const userMsg: ChatMessage = {
      id: `u-${now}`,
      role: 'user',
      content: prompt,
      timestamp: now,
      ...(imageAttachment ? { imageAttachment } : {}),
    };

    const assistantId = `a-${now + 1}`;
    const placeholderMsg: ChatMessage = {
      id: assistantId,
      role: 'assistant',
      content: '',
      timestamp: now + 1,
      engineUsed: effectiveMode,
      modelLabel:
        effectiveMode === 'local-offline'
          ? localLlmState.status === 'ready'
            ? `Local Qwen2.5 Neural (${localLlmState.backend === 'webgpu' ? 'WebGPU' : 'Wasm'})`
            : 'Local Verified Engine'
          : 'Gemini Auto',
      reasoningLevel: effectiveMode === 'gemini-4-hydrogen' ? reasoningLevel : undefined,
      personaUsed: persona,
    };

    const computedTitle =
      existingMessages.length === 0
        ? prompt.slice(0, 48) + (prompt.length > 48 ? '…' : '')
        : activeSession.title;

    const priorMessages = [...existingMessages, userMsg];

    const updatedWithPlaceholder: ChatSession = {
      ...activeSession,
      title: computedTitle,
      updatedAt: now,
      messages: [...priorMessages, placeholderMsg],
    };

    setSessions((prev) =>
      prev.map((s) => (s.id === targetSessionId ? updatedWithPlaceholder : s))
    );

    const updateAssistantLive = (patch: Partial<ChatMessage>) => {
      setSessions((prev) =>
        prev.map((s) =>
          s.id === targetSessionId
            ? {
                ...s,
                messages: s.messages.map((m) =>
                  m.id === assistantId ? { ...m, ...patch } : m
                ),
              }
            : s
        )
      );
    };

    // Local 100% Offline Hybrid Mode:
    // 1) Exact deterministic QALR/Circuit/Matrix/Calculus verification whenever applicable
    // 2) Genuine in-browser WebGPU/Wasm neural LLM (Qwen2.5-0.5B-Instruct) with multi-turn memory + BM25 RAG when loaded
    if (effectiveMode === 'local-offline') {
      const localResult = solveQuantumQueryLocally(prompt, allRagDocuments, persona, chatStyle);
      const imageNotice = imageAttachment
        ? '\n\n> **Offline Note:** Image OCR requires Gemini Auto (or on-device Android Gemma 4 E4B multimodal weights). Text analysis completed locally.\n'
        : '';

      const shouldUseNeuralLlm =
        localLlmState.status === 'ready' && localResult.verifiedArtifacts.length === 0;

      if (shouldUseNeuralLlm) {
        setIsStreaming(true);
        const backendTag = localLlmState.backend === 'webgpu' ? 'WebGPU' : 'Wasm';
        const neuralLabel = `Local Qwen2.5 Neural (${backendTag})`;
        setStreamingStatus(`Generating locally on ${backendTag}...`);
        updateAssistantLive({ modelLabel: neuralLabel });

        const ragHits = searchKnowledgeBase(prompt, allRagDocuments, 2);
        const ragSources: CitationSource[] = ragHits.map((h) => ({
          title: `${h.documentTitle} · Chunk #${h.chunkIndex + 1}`,
          snippet: h.snippet,
          kind: 'local-rag',
        }));

        const ragContext =
          ragHits.length > 0
            ? `\n\nRelevant local reference snippets:\n${ragHits
                .map((h, i) => `[${i + 1}] ${h.documentTitle}: ${h.snippet.slice(0, 320)}`)
                .join('\n')}`
            : '';

        const systemPrompt =
          chatStyle === 'hyper-focus'
            ? `You are Vibex, created by Mahaddev, running 100% locally in Hyper-Focus Mode. Zero greetings, zero small talk. Solve QALR, VCAR, quantum physics, math, and technical problems directly and concisely.${ragContext}`
            : `You are Vibex, a warm, smart, conversational AI created by Mahaddev, running 100% free and offline inside the user's browser. Chat naturally on everyday topics and solve QALR, VCAR, quantum physics, and math questions clearly.${ragContext}`;

        const recentTurns: LocalLlmMessage[] = priorMessages
          .filter((m) => !m.isError && m.content.trim().length > 0)
          .slice(-10)
          .map((m) => ({
            role: m.role === 'assistant' ? 'assistant' : 'user',
            content: m.content.slice(0, 1200),
          }));

        let localAccumulated = '';
        try {
          const neuralRes = await browserLlmClient.generateStream(
            [{ role: 'system', content: systemPrompt }, ...recentTurns],
            (chunk) => {
              localAccumulated += chunk;
              updateAssistantLive({ content: localAccumulated });
            },
            384
          );

          const finalText = (localAccumulated || neuralRes.text || localResult.markdown) + imageNotice;
          const completedMsg: ChatMessage = {
            ...placeholderMsg,
            modelLabel: `Local Qwen2.5 Neural (${neuralRes.backend === 'webgpu' ? 'WebGPU' : 'Wasm'})`,
            content: finalText,
            sources: ragSources.length > 0 ? ragSources : undefined,
            durationMs: neuralRes.durationMs,
          };
          const completedSession: ChatSession = {
            ...updatedWithPlaceholder,
            updatedAt: Date.now(),
            messages: [...priorMessages, completedMsg],
          };
          setSessions((prev) =>
            prev.map((s) => (s.id === targetSessionId ? completedSession : s))
          );
          await persistSessionEncrypted(completedSession);
        } catch (err) {
          const fallbackMsg: ChatMessage = {
            ...placeholderMsg,
            modelLabel: 'Local Verified Engine',
            content: localAccumulated
              ? `${localAccumulated}\n\n*(Local generation stopped)*`
              : err instanceof Error
                ? err.message
                : localResult.markdown,
            isError: !localAccumulated,
            durationMs: localResult.durationMs,
          };
          const fallbackSession: ChatSession = {
            ...updatedWithPlaceholder,
            updatedAt: Date.now(),
            messages: [...priorMessages, fallbackMsg],
          };
          setSessions((prev) =>
            prev.map((s) => (s.id === targetSessionId ? fallbackSession : s))
          );
          await persistSessionEncrypted(fallbackSession);
        } finally {
          setIsStreaming(false);
          setStreamingStatus(null);
        }
        return;
      }

      const completedMsg: ChatMessage = {
        ...placeholderMsg,
        modelLabel: 'Local Verified Engine',
        content: localResult.markdown + imageNotice,
        thinkingTrace: localResult.thinkingTrace,
        verifiedArtifacts: localResult.verifiedArtifacts,
        sources: localResult.sources,
        durationMs: localResult.durationMs,
      };
      const completedSession: ChatSession = {
        ...updatedWithPlaceholder,
        updatedAt: Date.now(),
        messages: [...priorMessages, completedMsg],
      };
      setSessions((prev) =>
        prev.map((s) => (s.id === targetSessionId ? completedSession : s))
      );
      await persistSessionEncrypted(completedSession);
      return;
    }

    // Cloud Smart Auto-Routed Gemini SSE Streaming (Gemini 3.1 Flash Lite + Gemini 4 Hydrogen)
    setIsStreaming(true);
    setStreamingStatus('Thinking...');
    const controller = new AbortController();
    abortControllerRef.current = controller;
    const startTime = performance.now();
    let accumulated = '';
    let accumulatedThought = '';
    let resolvedModelLabel = 'Gemini Auto';
    const collectedArtifacts: VerifiedArtifact[] = [];
    let collectedSources: CitationSource[] = [];

    try {
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          reasoningLevel,
          persona,
          chatStyle,
          enableSearch,
          messages: priorMessages
            .filter((m) => !m.isError)
            .map((m) => ({
              role: m.role,
              content: m.content,
              ...(m.imageAttachment ? { imageAttachment: m.imageAttachment } : {}),
            })),
        }),
      });

      if (!response.ok) {
        let errorMessage = `Request failed (${response.status})`;
        try {
          const errJson = await response.json();
          if (errJson?.error) errorMessage = parseFriendlyApiError(errJson.error).message;
        } catch {
          // ignore
        }
        throw new Error(errorMessage);
      }

      if (!response.body) {
        throw new Error('Streaming response body unavailable.');
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let finalDuration = Math.round(performance.now() - startTime);

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const lines = buffer.split('\n\n');
        buffer = lines.pop() ?? '';

        for (const chunk of lines) {
          const dataLine = chunk
            .split('\n')
            .find((l) => l.startsWith('data: '));
          if (!dataLine) continue;
          const payload = JSON.parse(dataLine.slice(6));

          if (payload.type === 'meta' && typeof payload.modelLabel === 'string') {
            resolvedModelLabel = payload.modelLabel;
            updateAssistantLive({ modelLabel: resolvedModelLabel });
            setStreamingStatus(`Streaming via ${resolvedModelLabel}...`);
          } else if (payload.type === 'thought' && typeof payload.text === 'string') {
            accumulatedThought += payload.text;
            updateAssistantLive({ thinkingTrace: accumulatedThought });
          } else if (payload.type === 'status' && typeof payload.label === 'string') {
            setStreamingStatus(payload.label);
          } else if (payload.type === 'tool_result' && payload.artifact) {
            collectedArtifacts.push(payload.artifact as VerifiedArtifact);
            updateAssistantLive({ verifiedArtifacts: [...collectedArtifacts] });
          } else if (payload.type === 'delta' && typeof payload.text === 'string') {
            accumulated += payload.text;
            updateAssistantLive({ content: accumulated });
          } else if (payload.type === 'sources' && Array.isArray(payload.sources)) {
            collectedSources = payload.sources as CitationSource[];
            updateAssistantLive({ sources: collectedSources });
          } else if (payload.type === 'done') {
            if (typeof payload.modelLabel === 'string') {
              resolvedModelLabel = payload.modelLabel;
            }
            finalDuration = payload.durationMs ?? Math.round(performance.now() - startTime);
          } else if (payload.type === 'error') {
            throw new Error(parseFriendlyApiError(payload.error).message);
          }
        }
      }

      const finalSession: ChatSession = {
        ...updatedWithPlaceholder,
        updatedAt: Date.now(),
        messages: [
          ...priorMessages,
          {
            ...placeholderMsg,
            modelLabel: resolvedModelLabel,
            content: accumulated || 'No output returned by model.',
            thinkingTrace: accumulatedThought || undefined,
            verifiedArtifacts: collectedArtifacts.length > 0 ? collectedArtifacts : undefined,
            sources: collectedSources.length > 0 ? collectedSources : undefined,
            durationMs: finalDuration,
          },
        ],
      };

      setSessions((prev) =>
        prev.map((s) => (s.id === targetSessionId ? finalSession : s))
      );
      await persistSessionEncrypted(finalSession);
    } catch (err: unknown) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        const stoppedSession: ChatSession = {
          ...updatedWithPlaceholder,
          updatedAt: Date.now(),
          messages: [
            ...priorMessages,
            {
              ...placeholderMsg,
              modelLabel: resolvedModelLabel,
              content: accumulated
                ? `${accumulated}\n\n*(Generation stopped)*`
                : '*(Generation stopped)*',
              thinkingTrace: accumulatedThought || undefined,
              verifiedArtifacts: collectedArtifacts.length > 0 ? collectedArtifacts : undefined,
              sources: collectedSources.length > 0 ? collectedSources : undefined,
              durationMs: Math.round(performance.now() - startTime),
            },
          ],
        };
        setSessions((prev) =>
          prev.map((s) => (s.id === targetSessionId ? stoppedSession : s))
        );
        await persistSessionEncrypted(stoppedSession);
      } else {
        const message = parseFriendlyApiError(err).message;
        const erroredSession: ChatSession = {
          ...updatedWithPlaceholder,
          updatedAt: Date.now(),
          messages: [
            ...priorMessages,
            {
              ...placeholderMsg,
              modelLabel: resolvedModelLabel,
              content: message,
              isError: true,
              durationMs: Math.round(performance.now() - startTime),
            },
          ],
        };
        setSessions((prev) =>
          prev.map((s) => (s.id === targetSessionId ? erroredSession : s))
        );
        await persistSessionEncrypted(erroredSession);
      }
    } finally {
      setIsStreaming(false);
      setStreamingStatus(null);
      abortControllerRef.current = null;
    }
  };

  const handleRetryMessage = (failedAssistantMsgId: string) => {
    if (!activeSession || isStreaming) return;
    const idx = activeSession.messages.findIndex((m) => m.id === failedAssistantMsgId);
    if (idx <= 0) return;
    const prevUser = activeSession.messages[idx - 1];
    if (!prevUser || prevUser.role !== 'user') return;
    const trimmedHistory = activeSession.messages.slice(0, idx - 1);
    void handleSendMessage(prevUser.content, prevUser.imageAttachment, trimmedHistory);
  };

  const handleSendCircuitToChat = (prompt: string) => {
    setActiveView('chat');
    void handleSendMessage(prompt);
  };

  if (isLocked) {
    return (
      <VaultLockScreen
        onUnlock={handleUnlockVault}
        onEmergencyWipe={() => {
          void handleWipeAllData();
        }}
      />
    );
  }

  const navItems: { id: WorkspaceView; label: string; icon: React.ReactNode }[] = [
    { id: 'chat', label: 'Quantum Chat', icon: <MessageSquare className="h-4 w-4" /> },
    { id: 'quantum-lab', label: 'Quantum Lab', icon: <Atom className="h-4 w-4" /> },
    { id: 'security', label: 'Security Vault', icon: <Shield className="h-4 w-4" /> },
    { id: 'apk-builder', label: 'Android APK', icon: <Smartphone className="h-4 w-4" /> },
  ];

  const sidebarContent = (
    <div className="flex h-full flex-col bg-[#09090e] text-[#f2f4f8]">
      {/* Brand Header */}
      <div className="flex items-center justify-between border-b border-[#1e1318] px-4 py-3.5">
        <span className="font-display text-lg font-bold tracking-[0.14em] text-[#ff1744]">
          VIBEX
        </span>
        <button
          type="button"
          onClick={handleNewSession}
          aria-label="New Quantum Session"
          className="inline-flex items-center gap-1 rounded-md border border-[#ff1744]/50 bg-[#1a090e] px-2.5 py-1 text-xs font-medium text-[#ff6b81] transition-colors hover:bg-[#ff1744] hover:text-[#050507]"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>New</span>
        </button>
      </div>

      {/* Primary Workspace Navigation */}
      <nav aria-label="Primary Workspace" className="space-y-1 border-b border-[#1a151e] p-3">
        {navItems.map((item) => {
          const active = activeView === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setActiveView(item.id);
                setMobileMenuOpen(false);
              }}
              className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium whitespace-nowrap transition-colors ${
                active
                  ? 'border border-[#ff1744]/50 bg-[#18090e] text-white'
                  : 'border border-transparent text-[#9fa7b8] hover:bg-[#12121a] hover:text-white'
              }`}
            >
              <span className={active ? 'text-[#ff1744]' : 'text-[#7c8496]'}>{item.icon}</span>
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Encrypted Past Sessions List (Save / Search / Load / Delete) */}
      <div className="flex min-h-0 flex-1 flex-col p-3">
        <div className="mb-2 flex items-center justify-between px-1">
          <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#8e96a8]">
            <Database className="h-3.5 w-3.5 text-[#60a5fa]" />
            <span>Encrypted Sessions ({sessions.length})</span>
          </div>
          <button
            type="button"
            onClick={() => {
              void handleSaveCurrentSession();
            }}
            aria-label="Save active session to encrypted vault"
            className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-mono text-[10px] font-medium text-[#60a5fa] transition-colors hover:bg-[#0a1a33]"
          >
            {saveFeedback ? (
              <>
                <Check className="h-3 w-3" />
                <span>Saved</span>
              </>
            ) : (
              <>
                <Save className="h-3 w-3" />
                <span>Save</span>
              </>
            )}
          </button>
        </div>

        <div className="relative mb-2">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[#6b7385]" />
          <input
            type="search"
            value={sessionSearch}
            onChange={(e) => setSessionSearch(e.target.value)}
            placeholder="Filter encrypted history..."
            aria-label="Filter encrypted history"
            className="w-full rounded-lg border border-[#201924] bg-[#060609] py-1.5 pr-2.5 pl-8 text-xs text-white placeholder-[#687082] outline-none focus:border-[#ff1744]"
          />
        </div>

        <div
          data-testid="encrypted-sessions-list"
          className="min-h-0 flex-1 space-y-1 overflow-y-auto pr-0.5"
        >
          {filteredSessions.length === 0 ? (
            <p className="px-2 py-4 text-center text-xs text-[#6f7789]">
              No matching encrypted sessions.
            </p>
          ) : (
            filteredSessions.map((session) => {
              const isCurrent = session.id === activeSession?.id;
              return (
                <div
                  key={session.id}
                  className={`group flex items-center justify-between gap-1 rounded-lg border px-2.5 py-2 transition-colors ${
                    isCurrent
                      ? 'border-[#ff1744]/40 bg-[#15090d]'
                      : 'border-transparent hover:border-[#221924] hover:bg-[#111118]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setActiveSessionId(session.id);
                      setActiveView('chat');
                      setMobileMenuOpen(false);
                    }}
                    className="min-w-0 flex-1 text-left"
                  >
                    <div className="truncate text-xs font-medium text-[#edf0f7]">
                      {session.title}
                    </div>
                    <div className="mt-0.5 font-mono text-[10px] tabular-nums text-[#7e8699]">
                      {session.messages.length} msgs · AES-256
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      void handleDeleteSession(session.id);
                    }}
                    aria-label={`Delete session ${session.title}`}
                    className="rounded p-1 text-[#788092] opacity-70 transition-colors hover:bg-[#2a0c14] hover:text-[#ff4d6d] group-hover:opacity-100"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Sidebar Cloud Account + Phone PWA Install + Security Footer */}
      <div className="space-y-2.5 border-t border-[#1e1318] p-3">
        <div data-testid="firebase-auth-card" className="rounded-lg border border-[#1a2235] bg-[#06070c] p-2.5">
          {firebaseUser ? (
            <div className="space-y-2">
              <div className="flex items-center gap-2">
                {firebaseUser.photoURL ? (
                  <img
                    src={firebaseUser.photoURL}
                    alt={firebaseUser.displayName || 'Account avatar'}
                    referrerPolicy="no-referrer"
                    className="h-7 w-7 rounded-full border border-[#2979ff]/50 object-cover"
                  />
                ) : (
                  <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#102348] font-mono text-xs font-bold text-[#60a5fa]">
                    {(firebaseUser.displayName || firebaseUser.email || 'U').slice(0, 1).toUpperCase()}
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <div className="truncate text-xs font-medium text-white">
                    {firebaseUser.displayName || 'Vibex User'}
                  </div>
                  <div className="truncate font-mono text-[10px] text-[#7f8aa0]">
                    {firebaseUser.email}
                  </div>
                </div>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1 font-mono text-[10px] text-[#60a5fa]">
                  <Cloud className="h-3 w-3" />
                  <span>{isOnline ? (cloudSynced ? 'Cloud Synced' : 'Syncing...') : 'Offline Cache'}</span>
                </span>
                <button
                  type="button"
                  data-testid="google-signout-btn"
                  disabled={authBusy}
                  onClick={() => {
                    void handleGoogleSignOut();
                  }}
                  className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-[10px] font-medium text-[#ff6b81] transition-colors hover:bg-[#2a0c14] hover:text-white disabled:opacity-50"
                >
                  <LogOut className="h-3 w-3" />
                  <span>Sign out</span>
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              data-testid="google-signin-btn"
              disabled={authBusy || !authReady}
              onClick={() => {
                void handleGoogleSignIn();
              }}
              className="flex w-full items-center justify-center gap-1.5 rounded-md border border-[#2a334a] bg-[#0c111e] px-2.5 py-1.5 text-xs font-medium text-[#e2e8f4] transition-colors hover:border-[#2979ff] hover:bg-[#111b33] hover:text-white disabled:opacity-50"
            >
              <LogIn className="h-3.5 w-3.5 text-[#60a5fa]" />
              <span>{authBusy ? 'Signing in...' : 'Sign in with Google'}</span>
            </button>
          )}
          {authNotice && (
            <p className="mt-1.5 text-[10px] leading-snug text-[#ff6b81]">{authNotice}</p>
          )}
        </div>

        <PWAInstallButton
          isInstallable={pwa.isInstallable}
          isInstalled={pwa.isInstalled}
          isIOS={pwa.isIOS}
          onOpenHub={openPhoneHub}
        />

        <div className="flex items-center justify-between text-[11px] font-mono text-[#60a5fa]">
          <span>AES-256-GCM At Rest</span>
          <span className="tabular-nums text-[#8d96a8]">{rawDbRecords.length} rows</span>
        </div>
        {hasPasscode && (
          <button
            type="button"
            onClick={handleLockVaultNow}
            className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-[#2d161e] bg-[#12080b] px-3 py-1.5 text-xs font-medium text-[#ff6b81] transition-colors hover:border-[#ff1744] hover:text-white"
          >
            <Lock className="h-3.5 w-3.5" />
            <span>Lock Vault</span>
          </button>
        )}
      </div>
    </div>
  );

  return (
    <div
      className={`relative flex h-[100dvh] w-full overflow-hidden bg-[#050507] text-[#f2f4f8] transition-all ${
        windowBlurred ? 'blur-md select-none' : ''
      }`}
    >
      {/* Desktop Sidebar */}
      <aside className="hidden w-64 shrink-0 border-r border-[#1f1419] md:block">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer Overlay */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex md:hidden">
          <div className="w-72 max-w-[82vw] border-r border-[#2a151c] bg-[#09090e]">
            {sidebarContent}
          </div>
          <button
            type="button"
            aria-label="Close navigation menu"
            onClick={() => setMobileMenuOpen(false)}
            className="flex-1 bg-black/70"
          />
        </div>
      )}

      {/* Main Content Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Mobile Top Bar */}
        <header className="flex items-center justify-between gap-2 border-b border-[#1f1419] bg-[#09090e] px-3 py-2 pt-[max(0.5rem,env(safe-area-inset-top))] md:hidden">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label={mobileMenuOpen ? 'Close menu' : 'Open menu'}
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#24161b] text-[#edf0f7]"
            >
              {mobileMenuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </button>
            <span className="font-display text-base font-bold tracking-[0.14em] text-[#ff1744]">
              VIBEX
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <PWAInstallButton
              compact
              isInstallable={pwa.isInstallable}
              isInstalled={pwa.isInstalled}
              isIOS={pwa.isIOS}
              onOpenHub={openPhoneHub}
            />
            <button
              type="button"
              onClick={handleNewSession}
              aria-label="Start new session"
              className="inline-flex h-9 items-center gap-1 rounded-lg bg-[#ff1744] px-2.5 text-xs font-semibold text-[#050507]"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>New</span>
            </button>
          </div>
        </header>

        {/* Automatic Offline Phone Mode Banner */}
        {!isOnline && (
          <div
            data-testid="offline-banner"
            className="flex items-center justify-between gap-2 border-b border-[#1e3a6e] bg-[#08152b] px-4 py-1.5 text-xs text-[#93c5fd]"
          >
            <div className="flex items-center gap-2">
              <WifiOff className="h-3.5 w-3.5 shrink-0 text-[#60a5fa]" />
              <span>Offline on Device — Local AI &amp; AES-256 Vault Active</span>
            </div>
            <span className="hidden font-mono text-[10px] text-[#60a5fa] sm:inline">
              0 Network Required
            </span>
          </div>
        )}

        <main className="min-h-0 flex-1">
          {activeView === 'chat' && activeSession && (
            <ChatWorkspace
              messages={activeSession.messages}
              engineMode={engineMode}
              reasoningLevel={reasoningLevel}
              persona={persona}
              chatStyle={chatStyle}
              enableSearch={enableSearch}
              airGappedEnforced={settings.airGappedEnforced}
              apiConfigured={apiConfigured}
              isStreaming={isStreaming}
              streamingStatus={streamingStatus}
              ragDocumentCount={allRagDocuments.length}
              localLlmState={localLlmState}
              onChangeEngineMode={handleChangeEngineMode}
              onChangeReasoningLevel={setReasoningLevel}
              onChangePersona={setPersona}
              onChangeChatStyle={handleChangeChatStyle}
              onToggleSearch={setEnableSearch}
              onSendMessage={(p, img) => {
                void handleSendMessage(p, img);
              }}
              onRetryMessage={handleRetryMessage}
              onStopStreaming={handleStopStreaming}
              onLoadLocalLlm={handleLoadLocalLlm}
              onUnloadLocalLlm={handleUnloadLocalLlm}
              onDisableAirGap={() => setSettings((s) => ({ ...s, airGappedEnforced: false }))}
              onOpenCircuitInLab={handleOpenCircuitInLab}
            />
          )}

          {activeView === 'quantum-lab' && (
            <QuantumLabView
              externalCircuit={externalCircuit}
              onSendCircuitToChat={handleSendCircuitToChat}
            />
          )}

          {activeView === 'security' && (
            <SecurityVaultView
              settings={settings}
              hasPasscode={hasPasscode}
              sessions={sessions}
              rawRecords={rawDbRecords}
              ragDocuments={allRagDocuments}
              onUpdateSettings={(patch) => setSettings((prev) => ({ ...prev, ...patch }))}
              onSetPasscode={handleSetPasscode}
              onLockVaultNow={handleLockVaultNow}
              onWipeAllData={() => {
                void handleWipeAllData();
              }}
              onDeleteSession={(id) => {
                void handleDeleteSession(id);
              }}
              onAddRagDocument={handleAddRagDocument}
              onDeleteRagDocument={handleDeleteRagDocument}
              onPinSha256ToApk={(hash) => {
                setAndroidConfig((prev) => ({ ...prev, expectedSha256: hash }));
                setActiveView('apk-builder');
              }}
            />
          )}

          {activeView === 'apk-builder' && (
            <AndroidApkStudioView
              config={androidConfig}
              onUpdateConfig={(patch) => setAndroidConfig((prev) => ({ ...prev, ...patch }))}
            />
          )}
        </main>

        {/* Mobile Bottom Navigation Bar for Native One-Thumb Phone Ergonomics */}
        <nav
          aria-label="Mobile Workspace Navigation"
          data-testid="mobile-bottom-nav"
          className="grid grid-cols-4 border-t border-[#1e141a] bg-[#08090f] pb-[env(safe-area-inset-bottom)] md:hidden"
        >
          {navItems.map((item) => {
            const active = activeView === item.id;
            const shortLabel =
              item.id === 'chat'
                ? 'Chat'
                : item.id === 'quantum-lab'
                  ? 'Lab'
                  : item.id === 'security'
                    ? 'Vault'
                    : 'APK';
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveView(item.id)}
                className={`flex min-h-[48px] flex-col items-center justify-center gap-1 py-1.5 text-[11px] font-medium transition-colors ${
                  active ? 'text-[#ff1744]' : 'text-[#8e97ab] hover:text-white'
                }`}
              >
                <span className={active ? 'text-[#ff1744]' : 'text-[#7b8499]'}>{item.icon}</span>
                <span>{shortLabel}</span>
              </button>
            );
          })}
        </nav>

        {/* Persistent Bottom-Right Branding Bar (Zero Overlap) */}
        <MahaddevWatermark variant="bar" />
      </div>

      {/* Unified Phone Install & 100-Phone Access Hub */}
      <PhoneAccessHubModal
        open={phoneHubOpen}
        initialTab={phoneHubTab}
        onClose={() => setPhoneHubOpen(false)}
        isInstallable={pwa.isInstallable}
        isInstalled={pwa.isInstalled}
        isIOS={pwa.isIOS}
        isOnline={isOnline}
        onInstallPWA={pwa.install}
        onOpenApkBuilder={() => {
          setActiveView('apk-builder');
          setMobileMenuOpen(false);
        }}
        localLlmState={localLlmState}
        onLoadLocalLlm={handleLoadLocalLlm}
        firebaseUser={firebaseUser}
        authBusy={authBusy}
        onSignIn={handleGoogleSignIn}
        incomingAccessCode={incomingAccessCode}
      />
    </div>
  );
}
