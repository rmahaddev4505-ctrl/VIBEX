import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Atom,
  BookOpen,
  Menu,
  MessageSquare,
  Moon,
  Palette,
  Smartphone,
  SquarePen,
  Sun,
  WifiOff,
  X,
} from 'lucide-react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  auth,
  completePendingGoogleRedirect,
  formatFirebaseAuthError,
  signInWithGoogle,
  signOutUser,
} from './firebase';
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
  ModelChoice,
  OfflineModelChoice,
  OnlineModelChoice,
  ReasoningTier,
  SecuritySettings,
  VerifiedArtifact,
  WorkspaceView,
} from './types';
import { solveQuantumQueryLocally, type QuantumGateOp } from './lib/quantumEngine';
import { solveConstraintPuzzle } from './lib/constraintPuzzleSolver';
import { BUILTIN_KNOWLEDGE_PACKS, chunkDocumentText, searchKnowledgeBase } from './lib/localRagEngine';
import {
  browserLlmClient,
  DEFAULT_OFFLINE_CHOICE,
  getOfflineModelInfo,
  SAFE_COMPACT_OFFLINE_CHOICE,
  type LocalLlmMessage,
} from './lib/browserLlmClient';
import type { DeviceCapabilityProfile } from './lib/localDeviceProfile';
import {
  canAutoFallbackToLocal,
  resolveAutoFallbackOfflineModel,
  splitThinkingStream,
} from './lib/offlineReasoning';
import { parseFriendlyApiError } from './lib/chatRouter';
import { streamOnlineChat } from './lib/chatStreamClient';
import { createEncryptedVaultBackup, parseAndDecryptVaultBackup } from './lib/encryptedBackup';
import { buildExportFilename, triggerBlobDownload } from './lib/exportReports';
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
import { PhoneAccessHubModal, type PhoneHubTab } from './components/PhoneAccessHubModal';
import { ThemePickerModal } from './components/ThemePickerModal';
import { AppSidebar, type WorkspaceNavItem } from './components/AppSidebar';
import { usePWAInstall } from './hooks/usePWAInstall';
import {
  DEFAULT_CUSTOM_THEME,
  DEFAULT_THEME_STATE,
  applyThemeToDocument,
  loadThemeState,
  saveThemeState,
  type ColorMode,
  type CustomThemeConfig,
  type ThemePresetId,
  type ThemeState,
} from './lib/themeManager';
import {
  getOrCreateLocalDeviceId,
  loadLocalAccessActivation,
  sanitizePassCode,
  saveLocalAccessActivation,
} from './lib/phoneAccessManager';

const SETTINGS_KEY = 'vibex_security_settings_v1';
const PASSCODE_FLAG_KEY = 'vibex_passcode_enabled_v1';
const PREFERRED_OFFLINE_MODEL_KEY = 'vibex_preferred_offline_model_v1';

function loadPreferredOfflineChoice(): OfflineModelChoice {
  try {
    const saved = localStorage.getItem(PREFERRED_OFFLINE_MODEL_KEY);
    if (saved && saved.startsWith('offline-')) {
      return getOfflineModelInfo(saved).choiceId;
    }
  } catch {
    // ignore storage errors
  }
  return DEFAULT_OFFLINE_CHOICE;
}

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
    title: 'New chat',
    createdAt: now,
    updatedAt: now,
    messages: [],
  };
}

function loadInitialSettings(): SecuritySettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    return raw ? { ...DEFAULT_SETTINGS, ...JSON.parse(raw) } : DEFAULT_SETTINGS;
  } catch {
    return DEFAULT_SETTINGS;
  }
}

function mergeByUpdatedAt<T extends { id: string; updatedAt: number }>(
  localItems: T[],
  cloudItems: T[],
  keepLocalPredicate?: (item: T) => boolean
): T[] {
  const merged = new Map<string, T>();
  for (const item of localItems) {
    if (!keepLocalPredicate || keepLocalPredicate(item)) {
      merged.set(item.id, item);
    }
  }
  for (const item of cloudItems) {
    const existing = merged.get(item.id);
    if (!existing || item.updatedAt >= existing.updatedAt) {
      merged.set(item.id, item);
    }
  }
  return Array.from(merged.values()).sort((a, b) => b.updatedAt - a.updatedAt);
}

const MOBILE_NAV_ITEMS: WorkspaceNavItem[] = [
  { id: 'chat', label: 'Chat', shortLabel: 'Chat', icon: <MessageSquare className="h-4 w-4" /> },
  { id: 'quantum-lab', label: 'Quantum Lab', shortLabel: 'Lab', icon: <Atom className="h-4 w-4" /> },
  { id: 'security', label: 'Library', shortLabel: 'Library', icon: <BookOpen className="h-4 w-4" /> },
  { id: 'apk-builder', label: 'Android APK', shortLabel: 'APK', icon: <Smartphone className="h-4 w-4" /> },
];

export default function App() {
  const [activeView, setActiveView] = useState<WorkspaceView>('chat');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);

  // Theme state (Pure Black OLED default + Bright/Dark toggle + Custom Theme Builder)
  const [themeState, setThemeState] = useState<ThemeState>(loadThemeState);
  const [themeModalOpen, setThemeModalOpen] = useState(false);

  useEffect(() => {
    applyThemeToDocument(themeState);
    saveThemeState(themeState);
  }, [themeState]);

  const handleToggleColorMode = useCallback(() => {
    setThemeState((prev) => ({ ...prev, mode: prev.mode === 'dark' ? 'light' : 'dark' }));
  }, []);

  const handleChangeColorMode = useCallback((mode: ColorMode) => {
    setThemeState((prev) => ({ ...prev, mode }));
  }, []);

  const handleSelectThemePreset = useCallback((preset: ThemePresetId) => {
    setThemeState((prev) => ({ ...prev, preset }));
  }, []);

  const handleUpdateCustomTheme = useCallback((patch: Partial<CustomThemeConfig>) => {
    setThemeState((prev) => ({ ...prev, custom: { ...prev.custom, ...patch } }));
  }, []);

  const handleResetTheme = useCallback(() => {
    setThemeState({ ...DEFAULT_THEME_STATE, custom: { ...DEFAULT_CUSTOM_THEME } });
  }, []);

  // Vault & security state
  const [settings, setSettings] = useState<SecuritySettings>(loadInitialSettings);
  const [hasPasscode, setHasPasscode] = useState<boolean>(
    () => localStorage.getItem(PASSCODE_FLAG_KEY) === '1'
  );
  const [isLocked, setIsLocked] = useState<boolean>(
    () => localStorage.getItem(PASSCODE_FLAG_KEY) === '1'
  );
  const [activePasscode, setActivePasscode] = useState<string | null>(null);
  const [windowBlurred, setWindowBlurred] = useState(false);

  // Sessions & local knowledge base
  const [sessions, setSessions] = useState<ChatSession[]>(() => [createEmptySession()]);
  const [activeSessionId, setActiveSessionId] = useState<string>('');
  const [rawDbRecords, setRawDbRecords] = useState<StoredEncryptedSessionRecord[]>([]);
  const [userRagDocs, setUserRagDocs] = useState<KnowledgeDocument[]>([]);
  const [sessionSearch, setSessionSearch] = useState('');

  // AI model & reasoning state
  const [preferredOfflineModel, setPreferredOfflineModel] = useState<OfflineModelChoice>(
    loadPreferredOfflineChoice
  );
  const [selectedModel, setSelectedModel] = useState<ModelChoice>(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      if (params.get('mode') === 'offline' || navigator.onLine === false) {
        return loadPreferredOfflineChoice();
      }
    }
    return 'auto';
  });
  const [reasoningLevel, setReasoningLevel] = useState<ReasoningTier>('MEDIUM');
  const [persona, setPersona] = useState<DomainPersona>('quantum-physicist');
  const [chatStyle, setChatStyle] = useState<ChatStyle>('casual');
  const [enableSearch, setEnableSearch] = useState<boolean>(false);
  const [isStreaming, setIsStreaming] = useState(false);
  const [streamingStatus, setStreamingStatus] = useState<string | null>(null);
  const [externalCircuit, setExternalCircuit] = useState<ExternalQuantumCircuit | null>(null);
  const [localLlmState, setLocalLlmState] = useState<LocalLlmState>(() =>
    browserLlmClient.getState()
  );
  const [cachedOfflineModels, setCachedOfflineModels] = useState<OfflineModelChoice[]>(() =>
    browserLlmClient.getCachedModelChoices()
  );
  const [deviceProfile, setDeviceProfile] = useState<DeviceCapabilityProfile>(() =>
    browserLlmClient.getDeviceProfileSnapshot()
  );
  const [crashRecoveryNotice, setCrashRecoveryNotice] = useState<string | null>(() =>
    browserLlmClient.getCrashRecoveryNotice()
  );

  // Firebase Auth & cloud sync state
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState<boolean>(false);
  const [authBusy, setAuthBusy] = useState<boolean>(false);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [cloudSynced, setCloudSynced] = useState<boolean>(false);

  // Connectivity, PWA & Android config
  const isOnline = useOnlineStatus();
  const pwa = usePWAInstall();
  const [androidConfig, setAndroidConfig] = useState<AndroidBuildConfig>(
    DEFAULT_ANDROID_BUILD_CONFIG
  );

  const [incomingAccessCode] = useState<string | null>(() => {
    if (typeof window !== 'undefined') {
      const urlAccess = new URLSearchParams(window.location.search).get('access');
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
    const wantsInstall = new URLSearchParams(window.location.search).get('install') === '1';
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

  const handleQuickInstall = useCallback(async () => {
    if (pwa.isInstallable) {
      const accepted = await pwa.install();
      if (accepted) return;
    }
    openPhoneHub('install');
  }, [pwa, openPhoneHub]);

  const abortControllerRef = useRef<AbortController | null>(null);
  const profileReadyUidRef = useRef<string | null>(null);
  const autoSwitchedFromOnlineRef = useRef<OnlineModelChoice | null>(null);

  const allRagDocuments = useMemo(
    () => [...userRagDocs, ...BUILTIN_KNOWLEDGE_PACKS],
    [userRagDocs]
  );

  const engineMode: EngineMode = selectedModel.startsWith('offline-')
    ? 'local-offline'
    : 'gemini-4-hydrogen';

  useEffect(() => {
    if (!activeSessionId && sessions.length > 0) {
      setActiveSessionId(sessions[0].id);
    }
  }, [activeSessionId, sessions]);

  useEffect(() => browserLlmClient.subscribe(setLocalLlmState), []);
  useEffect(() => browserLlmClient.subscribeCachedModels(setCachedOfflineModels), []);

  useEffect(() => {
    let active = true;
    void browserLlmClient.ensureDeviceProfile().then((prof) => {
      if (!active) return;
      setDeviceProfile(prof);

      const crashNotice = browserLlmClient.getCrashRecoveryNotice();
      if (crashNotice) {
        setCrashRecoveryNotice(crashNotice);
        setPreferredOfflineModel(SAFE_COMPACT_OFFLINE_CHOICE);
        try {
          localStorage.setItem(PREFERRED_OFFLINE_MODEL_KEY, SAFE_COMPACT_OFFLINE_CHOICE);
        } catch {
          // ignore storage errors
        }
        setSelectedModel((prev) =>
          prev.startsWith('offline-') ? SAFE_COMPACT_OFFLINE_CHOICE : prev
        );
        return;
      }

      // If no custom offline model preference was saved yet, adapt default to the user's device RAM/WebGPU
      let hasSavedPref = false;
      try {
        hasSavedPref = Boolean(localStorage.getItem(PREFERRED_OFFLINE_MODEL_KEY));
      } catch {
        hasSavedPref = false;
      }
      if (!hasSavedPref) {
        const safeDefault = browserLlmClient.getSafeDefaultChoice();
        setPreferredOfflineModel(safeDefault);
        setSelectedModel((prev) => (prev === DEFAULT_OFFLINE_CHOICE ? safeDefault : prev));
      }
    });
    return () => {
      active = false;
    };
  }, []);

  // Subscribe to Firebase Auth & complete any redirect sign-in on startup
  useEffect(() => {
    void completePendingGoogleRedirect().then((redirectUser) => {
      if (redirectUser) {
        setFirebaseUser(redirectUser);
        setAuthNotice(null);
      }
    });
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

  // Seamless automatic switch to local offline AI when internet drops, and auto-restore when back online
  useEffect(() => {
    if (!isOnline && !selectedModel.startsWith('offline-')) {
      autoSwitchedFromOnlineRef.current = selectedModel as OnlineModelChoice;
      const loadedChoice =
        localLlmState.status === 'ready'
          ? getOfflineModelInfo(localLlmState.modelId).choiceId
          : null;
      setSelectedModel(resolveAutoFallbackOfflineModel(loadedChoice, preferredOfflineModel));
    } else if (isOnline && autoSwitchedFromOnlineRef.current && !settings.airGappedEnforced) {
      const restore = autoSwitchedFromOnlineRef.current;
      autoSwitchedFromOnlineRef.current = null;
      setSelectedModel(restore);
    }
  }, [
    isOnline,
    selectedModel,
    localLlmState.status,
    localLlmState.modelId,
    preferredOfflineModel,
    settings.airGappedEnforced,
  ]);

  // Load encrypted sessions & RAG notes from local IndexedDB
  useEffect(() => {
    if (isLocked) {
      listEncryptedRecordsRaw().then(setRawDbRecords).catch(() => {});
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
      .catch(() => {});

    listAndDecryptRagDocuments(cryptoKey)
      .then(({ documents }) => setUserRagDocs(documents))
      .catch(() => {});
  }, [isLocked, activePasscode]);

  // Sync profile, sessions, and RAG notes with Firestore when signed in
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
        if (isOnline && prefs.preferredEngine === 'local-offline') {
          setSelectedModel(browserLlmClient.getSafeDefaultChoice());
        }
        setChatStyle(prefs.preferredStyle);

        const [cloudSessions, cloudDocs] = await Promise.all([
          fetchUserCloudSessions(firebaseUser.uid),
          fetchUserCloudRagDocs(firebaseUser.uid),
        ]);
        if (cancelled) return;

        const cryptoKey = resolveActiveCryptoKey(activePasscode);
        if (cloudSessions.length > 0) {
          setSessions((prev) => {
            const merged = mergeByUpdatedAt(
              prev,
              cloudSessions,
              (s) => s.messages.length > 0 || prev.length === 1
            );
            return merged.length > 0 ? merged : prev;
          });
          await Promise.all(
            cloudSessions.slice(0, 15).map((cs) => saveEncryptedSession(cs, cryptoKey).catch(() => {}))
          );
          const latestRaw = await listEncryptedRecordsRaw().catch(() => []);
          if (!cancelled) setRawDbRecords(latestRaw);
        }

        if (cloudDocs.length > 0) {
          setUserRagDocs((prev) => mergeByUpdatedAt(prev, cloudDocs));
          await Promise.all(
            cloudDocs.slice(0, 15).map((cd) => saveEncryptedRagDocument(cd, cryptoKey).catch(() => {}))
          );
        }

        setCloudSynced(true);
        setAuthNotice(null);
      } catch (err) {
        if (!cancelled) {
          setCloudSynced(false);
          const msg = err instanceof Error ? err.message : '';
          setAuthNotice(
            msg.includes('Quota exceeded')
              ? 'Firestore daily quota reached — local vault remains active.'
              : null
          );
        }
      }
    };

    void syncFromCloud();
    return () => {
      cancelled = true;
    };
  }, [authReady, firebaseUser?.uid, isLocked]);

  useEffect(() => {
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    } catch {
      // ignore storage quota errors
    }
  }, [settings]);

  useEffect(() => {
    if (!settings.privacyBlurOnUnfocus) {
      setWindowBlurred(false);
      return;
    }
    const onBlur = () => setWindowBlurred(true);
    const onFocus = () => setWindowBlurred(false);
    window.addEventListener('blur', onBlur);
    window.addEventListener('focus', onFocus);
    return () => {
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('focus', onFocus);
    };
  }, [settings.privacyBlurOnUnfocus]);

  const activeSession = useMemo(
    () => sessions.find((s) => s.id === activeSessionId) ?? sessions[0],
    [sessions, activeSessionId]
  );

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
      setRawDbRecords(await listEncryptedRecordsRaw());

      if (firebaseUser && profileReadyUidRef.current === firebaseUser.uid && session.messages.length > 0) {
        upsertCloudSession(firebaseUser.uid, session)
          .then(() => setCloudSynced(true))
          .catch(() => {});
      }
    },
    [activePasscode, firebaseUser]
  );

  const handleGoogleSignIn = async () => {
    if (!isOnline) {
      setAuthNotice('Connect to the internet once to sign in with Google.');
      return;
    }
    setAuthBusy(true);
    setAuthNotice(null);
    try {
      const signedInUser = await signInWithGoogle();
      if (signedInUser) {
        setFirebaseUser(signedInUser);
        setAuthNotice(null);
      }
    } catch (err) {
      setAuthNotice(formatFirebaseAuthError(err));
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

  const syncUserPrefs = (nextEngine: EngineMode, nextStyle: ChatStyle) => {
    if (firebaseUser && profileReadyUidRef.current === firebaseUser.uid) {
      updateUserCloudPreferences(firebaseUser, {
        preferredEngine: nextEngine,
        preferredStyle: nextStyle,
      }).catch(() => {});
    }
  };

  const handleSelectModel = (nextModel: ModelChoice) => {
    autoSwitchedFromOnlineRef.current = null;
    setSelectedModel(nextModel);
    if (nextModel.startsWith('offline-')) {
      const offlineChoice = nextModel as OfflineModelChoice;
      setPreferredOfflineModel(offlineChoice);
      try {
        localStorage.setItem(PREFERRED_OFFLINE_MODEL_KEY, offlineChoice);
      } catch {
        // ignore storage errors
      }
    } else if (nextModel === 'hydrogen-xhigh') {
      setReasoningLevel('XHIGH');
    } else if (nextModel === 'hydrogen-pro' && reasoningLevel === 'LOW') {
      setReasoningLevel('HIGH');
    } else if (nextModel === 'auto' && reasoningLevel === 'XHIGH') {
      setReasoningLevel('HIGH');
    }
    const nextEngine: EngineMode = nextModel.startsWith('offline-')
      ? 'local-offline'
      : 'gemini-4-hydrogen';
    syncUserPrefs(nextEngine, chatStyle);
  };

  const handleChangeChatStyle = (nextStyle: ChatStyle) => {
    setChatStyle(nextStyle);
    syncUserPrefs(engineMode, nextStyle);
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

  const handleTogglePinSession = async (sessionId: string) => {
    let updatedTarget: ChatSession | null = null;
    setSessions((prev) =>
      prev.map((s) => {
        if (s.id !== sessionId) return s;
        updatedTarget = { ...s, pinned: !s.pinned };
        return updatedTarget;
      })
    );
    if (updatedTarget) {
      await persistSessionEncrypted(updatedTarget).catch(() => {});
    }
  };

  const handleDeleteSession = async (sessionId: string) => {
    await deleteEncryptedRecordRaw(sessionId);
    setRawDbRecords(await listEncryptedRecordsRaw());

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
    await saveEncryptedRagDocument(doc, resolveActiveCryptoKey(activePasscode));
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
    const records = await reencryptAllSessions(nonEmpty.length > 0 ? nonEmpty : sessions, newPasscode);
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
      const nextSessions = decrypted.length > 0 ? decrypted : [createEmptySession()];
      setSessions(nextSessions);
      setActiveSessionId(nextSessions[0].id);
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

  const handleExportEncryptedVault = useCallback(
    async (customPassphrase?: string) => {
      const trimmed = customPassphrase?.trim() ?? '';
      if (trimmed && trimmed.length < 4) {
        throw new Error('Backup passphrase must be at least 4 characters long.');
      }
      const cryptoKey = trimmed || resolveActiveCryptoKey(activePasscode);
      const { backup, serializedJson } = await createEncryptedVaultBackup({
        sessions,
        knowledgeDocs: userRagDocs,
        passphrase: cryptoKey,
        passcodeProtected: Boolean(trimmed || hasPasscode),
      });
      const filename = `${buildExportFilename('vibex-encrypted-vault', 'backup', 'json').replace(
        /\.json$/,
        ''
      )}.vibex-vault.json`;
      triggerBlobDownload(
        new Blob([serializedJson], { type: 'application/json;charset=utf-8' }),
        filename
      );
      return {
        sessionsCount: backup.counts.sessions,
        docsCount: backup.counts.knowledgeDocs,
      };
    },
    [activePasscode, hasPasscode, sessions, userRagDocs]
  );

  const handleImportEncryptedVault = useCallback(
    async (rawJsonText: string, customPassphrase?: string) => {
      const trimmed = customPassphrase?.trim() ?? '';
      const keyToTry = trimmed || resolveActiveCryptoKey(activePasscode);
      const restored = await parseAndDecryptVaultBackup(rawJsonText, keyToTry);
      const activeStorageKey = resolveActiveCryptoKey(activePasscode);

      if (restored.sessions.length > 0) {
        for (const sess of restored.sessions) {
          await saveEncryptedSession(sess, activeStorageKey);
          if (firebaseUser && profileReadyUidRef.current === firebaseUser.uid && sess.messages.length > 0) {
            upsertCloudSession(firebaseUser.uid, sess).catch(() => {});
          }
        }
        setSessions((prev) => {
          const merged = mergeByUpdatedAt(
            prev,
            restored.sessions,
            (s) => s.messages.length > 0 || prev.length === 1
          );
          return merged.length > 0 ? merged : prev;
        });
        setRawDbRecords(await listEncryptedRecordsRaw());
        setActiveSessionId(restored.sessions[0].id);
      }

      if (restored.knowledgeDocs.length > 0) {
        for (const doc of restored.knowledgeDocs) {
          await saveEncryptedRagDocument(doc, activeStorageKey);
          if (firebaseUser && profileReadyUidRef.current === firebaseUser.uid) {
            upsertCloudRagDoc(firebaseUser.uid, doc).catch(() => {});
          }
        }
        setUserRagDocs((prev) => mergeByUpdatedAt(prev, restored.knowledgeDocs));
      }

      return {
        sessionsRestored: restored.sessions.length,
        docsRestored: restored.knowledgeDocs.length,
      };
    },
    [activePasscode, firebaseUser]
  );

  const handleStopStreaming = () => {
    abortControllerRef.current?.abort();
    browserLlmClient.stopGeneration();
    setIsStreaming(false);
    setStreamingStatus(null);
  };

  const handleSendMessage = async (
    prompt: string,
    imageAttachment?: ImageAttachment,
    baseHistoryOverride?: ChatMessage[]
  ) => {
    if (!activeSession) return;
    const targetSessionId = activeSession.id;
    const useOffline =
      settings.airGappedEnforced || !isOnline || selectedModel.startsWith('offline-');
    const effectiveMode: EngineMode = useOffline ? 'local-offline' : 'gemini-4-hydrogen';
    const now = Date.now();
    const existingMessages = baseHistoryOverride ?? activeSession.messages;

    const msgNonce = Math.random().toString(36).slice(2, 6);
    const userMsg: ChatMessage = {
      id: `u-${now}-${msgNonce}`,
      role: 'user',
      content: prompt,
      timestamp: now,
      ...(imageAttachment ? { imageAttachment } : {}),
    };

    const offlineInfo = getOfflineModelInfo(
      selectedModel.startsWith('offline-') ? selectedModel : localLlmState.modelId
    );
    const assistantId = `a-${now}-${msgNonce}`;
    const placeholderMsg: ChatMessage = {
      id: assistantId,
      role: 'assistant',
      content: '',
      timestamp: now + 1,
      engineUsed: effectiveMode,
      modelLabel: useOffline
        ? localLlmState.status === 'ready'
          ? `${offlineInfo.shortLabel} (${localLlmState.backend === 'webgpu' ? 'WebGPU' : 'Wasm'})`
          : 'Local Verified Engine'
        : 'Vibex Auto',
      reasoningLevel: !useOffline ? reasoningLevel : undefined,
      personaUsed: persona,
    };

    const priorMessages = [...existingMessages, userMsg];
    const baseSession: ChatSession = {
      ...activeSession,
      title:
        existingMessages.length === 0
          ? prompt.slice(0, 44) + (prompt.length > 44 ? '…' : '')
          : activeSession.title,
      updatedAt: now,
      messages: [...priorMessages, placeholderMsg],
    };

    const commitAssistantMessage = async (finalMsg: ChatMessage) => {
      const completedSession: ChatSession = {
        ...baseSession,
        updatedAt: Date.now(),
        messages: [...priorMessages, finalMsg],
      };
      setSessions((prev) => prev.map((s) => (s.id === targetSessionId ? completedSession : s)));
      await persistSessionEncrypted(completedSession).catch(() => {});
    };

    const updateAssistantLive = (patch: Partial<ChatMessage>) => {
      setSessions((prev) =>
        prev.map((s) =>
          s.id === targetSessionId
            ? {
                ...s,
                messages: s.messages.map((m) => (m.id === assistantId ? { ...m, ...patch } : m)),
              }
            : s
        )
      );
    };

    setSessions((prev) => prev.map((s) => (s.id === targetSessionId ? baseSession : s)));

    const runOfflineReply = async (isAutoFallback: boolean) => {
      let localResult: ReturnType<typeof solveQuantumQueryLocally>;
      try {
        localResult = solveQuantumQueryLocally(prompt, allRagDocuments, persona, chatStyle);
      } catch (err) {
        localResult = {
          markdown:
            err instanceof Error
              ? `Could not complete local analysis: ${err.message}`
              : 'Could not complete local analysis for this prompt.',
          thinkingTrace: 'Local solver encountered an unexpected error.',
          verifiedArtifacts: [],
          sources: [],
          durationMs: 1,
        };
      }
      const imageNotice = imageAttachment
        ? '\n\n> **Offline Note:** Image analysis requires cloud mode. Text analysis completed locally.\n'
        : '';
      const fallbackPrefix = isAutoFallback ? 'Auto-Fallback · ' : '';

      const hasExactVerifiedSolution =
        Boolean(localResult.isDeterministicExact) || localResult.verifiedArtifacts.length > 0;

      // Auto-load a safe offline neural model when they ask a general question before clicking Load
      let effectiveLlmState = browserLlmClient.getState();
      if (
        !hasExactVerifiedSolution &&
        !isAutoFallback &&
        selectedModel.startsWith('offline-') &&
        isOnline
      ) {
        await browserLlmClient.ensureDeviceProfile();
        const selectedVerdict = browserLlmClient.getModelCompatibility(selectedModel);
        const safeChoiceToAutoLoad: OfflineModelChoice =
          selectedVerdict.level === 'unsafe'
            ? browserLlmClient.getSafeDefaultChoice()
            : (selectedModel as OfflineModelChoice);
        const targetInfo = getOfflineModelInfo(safeChoiceToAutoLoad);
        if (
          effectiveLlmState.status !== 'ready' ||
          effectiveLlmState.modelId !== targetInfo.hfModelId
        ) {
          setIsStreaming(true);
          setStreamingStatus(`Caching ${targetInfo.shortLabel} (${targetInfo.sizeLabel})...`);
          updateAssistantLive({
            engineUsed: 'local-offline',
            modelLabel: `${targetInfo.shortLabel} (Loading)`,
          });
          const unsubProgress = browserLlmClient.subscribe((st) => {
            if (st.status === 'downloading') {
              setStreamingStatus(st.statusText || `Caching ${targetInfo.shortLabel} (${st.progress}%)...`);
            }
          });
          try {
            effectiveLlmState = await browserLlmClient.loadModelAndWait(safeChoiceToAutoLoad);
          } catch {
            // Fall through gracefully to local engine if download fails or is blocked
          } finally {
            unsubProgress();
          }
        }
      }

      if (effectiveLlmState.status === 'ready' && !hasExactVerifiedSolution) {
        setIsStreaming(true);
        const backendTag = effectiveLlmState.backend === 'webgpu' ? 'WebGPU' : 'Wasm';
        const loadedInfo = getOfflineModelInfo(effectiveLlmState.modelId);
        const genBudget = browserLlmClient.getGenerationBudget(effectiveLlmState.modelId);
        setStreamingStatus(
          isAutoFallback
            ? `Connection dropped — reasoning locally with ${loadedInfo.shortLabel}...`
            : `Generating locally on ${backendTag}...`
        );
        updateAssistantLive({
          engineUsed: 'local-offline',
          modelLabel: `${fallbackPrefix}${loadedInfo.shortLabel} (${backendTag})`,
        });

        const ragHits = searchKnowledgeBase(prompt, allRagDocuments, 2).filter(
          (h) => h.score >= 2.5 || !allRagDocuments.find((d) => d.id === h.documentId)?.builtIn
        );
        const ragSources: CitationSource[] = ragHits.map((h) => ({
          title: `${h.documentTitle} · Chunk #${h.chunkIndex + 1}`,
          snippet: h.snippet,
          kind: 'local-rag',
        }));
        const ragContext =
          ragHits.length > 0
            ? `\n\nReference snippets:\n${ragHits
                .map((h, i) => `[${i + 1}] ${h.documentTitle}: ${h.snippet.slice(0, 260)}`)
                .join('\n')}`
            : '';

        const systemPrompt = `You are Vibex (created by Mahaddev), a helpful, natural, and accurate AI assistant. Adapt naturally to every request: be warm, clear, and practical for everyday life, casual conversation, writing, and general questions; be rigorous, step-by-step, and precise for math, logic, coding, and quantum computing. Never fabricate numbers or skip edge cases. Avoid robotic filler.${ragContext}`;

        const recentTurns: LocalLlmMessage[] = priorMessages
          .filter((m) => !m.isError && m.content.trim().length > 0)
          .slice(-genBudget.maxTurns)
          .map((m) => ({
            role: m.role === 'assistant' ? 'assistant' : 'user',
            content: m.content.slice(0, genBudget.maxCharsPerTurn),
          }));

        let localAccumulated = '';
        let flushTimer: number | null = null;
        const flushLiveChunk = () => {
          flushTimer = null;
          const parsed = splitThinkingStream(localAccumulated);
          if (parsed.isThinking) {
            setStreamingStatus(`Reasoning locally on ${backendTag}...`);
          } else {
            setStreamingStatus(`Generating locally on ${backendTag}...`);
          }
          updateAssistantLive({
            content: parsed.answerText,
            thinkingTrace: parsed.thinkingTrace || undefined,
          });
        };

        try {
          const neuralRes = await browserLlmClient.generateStream(
            [{ role: 'system', content: systemPrompt }, ...recentTurns],
            (chunk) => {
              localAccumulated += chunk;
              if (flushTimer === null) {
                flushTimer = window.setTimeout(flushLiveChunk, 45);
              }
            },
            genBudget.maxNewTokens
          );
          if (flushTimer !== null) {
            window.clearTimeout(flushTimer);
            flushTimer = null;
          }
          const finalParsed = splitThinkingStream(localAccumulated || neuralRes.text);
          const hasUsefulLocalFallback =
            Boolean(localResult.isDeterministicExact) ||
            localResult.verifiedArtifacts.length > 0 ||
            localResult.sources.length > 0;
          const finalBody =
            finalParsed.answerText ||
            (hasUsefulLocalFallback
              ? localResult.markdown
              : finalParsed.thinkingTrace
                ? 'Local reasoning finished without a final summary. Expand **Thought Trace** above or tap **Retry**.'
                : 'The local model returned an empty reply. Tap **Retry** or try rephrasing.');
          await commitAssistantMessage({
            ...placeholderMsg,
            engineUsed: 'local-offline',
            modelLabel: `${fallbackPrefix}${loadedInfo.shortLabel} (${neuralRes.backend === 'webgpu' ? 'WebGPU' : 'Wasm'})`,
            content: finalBody + imageNotice,
            thinkingTrace: finalParsed.thinkingTrace || undefined,
            sources: ragSources.length > 0 ? ragSources : undefined,
            durationMs: neuralRes.durationMs,
          });
        } catch (err) {
          if (flushTimer !== null) {
            window.clearTimeout(flushTimer);
            flushTimer = null;
          }
          const partialParsed = splitThinkingStream(localAccumulated);
          await commitAssistantMessage({
            ...placeholderMsg,
            engineUsed: 'local-offline',
            modelLabel: `${fallbackPrefix}Local Verified Engine`,
            content: partialParsed.answerText
              ? `${partialParsed.answerText}\n\n*(Local generation stopped)*`
              : err instanceof Error
                ? err.message
                : localResult.markdown,
            thinkingTrace: partialParsed.thinkingTrace || undefined,
            isError: !partialParsed.answerText,
            durationMs: localResult.durationMs,
          });
        } finally {
          setIsStreaming(false);
          setStreamingStatus(null);
        }
        return;
      }

      try {
        await commitAssistantMessage({
          ...placeholderMsg,
          engineUsed: 'local-offline',
          modelLabel: `${fallbackPrefix}Local Verified Engine`,
          content: localResult.markdown + imageNotice,
          thinkingTrace: localResult.thinkingTrace,
          verifiedArtifacts: localResult.verifiedArtifacts,
          sources: localResult.sources,
          durationMs: localResult.durationMs,
        });
      } finally {
        setIsStreaming(false);
        setStreamingStatus(null);
      }
    };

    // 1. Offline hybrid engine (deterministic math/logic/quantum verifier + optional local ONNX LLM)
    let hasExactConstraintPuzzle = false;
    if (!useOffline && !imageAttachment) {
      try {
        hasExactConstraintPuzzle = solveConstraintPuzzle(prompt) !== null;
      } catch {
        hasExactConstraintPuzzle = false;
      }
    }
    if (useOffline || hasExactConstraintPuzzle) {
      await runOfflineReply(false);
      return;
    }

    // 2. Online Gemini SSE streaming with seamless automatic offline fallback on network drops
    setIsStreaming(true);
    setStreamingStatus('Thinking...');
    const controller = new AbortController();
    abortControllerRef.current = controller;
    const startTime = performance.now();
    let liveContent = '';
    let liveThought = '';
    let liveModelLabel = 'Vibex Auto';
    const liveArtifacts: VerifiedArtifact[] = [];
    let liveSources: CitationSource[] = [];

    const preferredModel: OnlineModelChoice =
      selectedModel === 'hydrogen-xhigh' ||
      selectedModel === 'hydrogen-pro' ||
      selectedModel === 'flash-lite'
        ? selectedModel
        : 'auto';

    try {
      const result = await streamOnlineChat({
        messages: priorMessages,
        reasoningLevel,
        persona,
        chatStyle,
        enableSearch,
        preferredModel,
        signal: controller.signal,
        onModelLabel: (label) => {
          liveModelLabel = label;
          updateAssistantLive({ modelLabel: label });
        },
        onStatus: setStreamingStatus,
        onThoughtDelta: (thought) => {
          liveThought = thought;
          updateAssistantLive({ thinkingTrace: thought });
        },
        onTextDelta: (text) => {
          liveContent = text;
          updateAssistantLive({ content: text });
        },
        onArtifact: (artifact) => {
          liveArtifacts.push(artifact);
          updateAssistantLive({ verifiedArtifacts: [...liveArtifacts] });
        },
        onSources: (sources) => {
          liveSources = sources;
          updateAssistantLive({ sources });
        },
      });

      await commitAssistantMessage({
        ...placeholderMsg,
        modelLabel: result.modelLabel,
        content: result.content,
        thinkingTrace: result.thinkingTrace || undefined,
        verifiedArtifacts: result.artifacts.length > 0 ? result.artifacts : undefined,
        sources: result.sources.length > 0 ? result.sources : undefined,
        durationMs: result.durationMs,
      });
    } catch (err: unknown) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        await commitAssistantMessage({
          ...placeholderMsg,
          modelLabel: liveModelLabel,
          content: liveContent ? `${liveContent}\n\n*(Generation stopped)*` : '*(Generation stopped)*',
          thinkingTrace: liveThought || undefined,
          verifiedArtifacts: liveArtifacts.length > 0 ? liveArtifacts : undefined,
          sources: liveSources.length > 0 ? liveSources : undefined,
          durationMs: Math.round(performance.now() - startTime),
        });
      } else {
        const hasLoadedLocal = browserLlmClient.getState().status === 'ready';
        let hasDeterministicLocal = false;
        if (!liveContent && !hasLoadedLocal) {
          try {
            const probe = solveQuantumQueryLocally(prompt, allRagDocuments, persona, chatStyle);
            hasDeterministicLocal =
              Boolean(probe.isDeterministicExact) || probe.verifiedArtifacts.length > 0;
          } catch {
            hasDeterministicLocal = false;
          }
        }

        if (!liveContent && canAutoFallbackToLocal(err, isOnline, hasLoadedLocal, hasDeterministicLocal)) {
          // Network is offline, local ONNX model is loaded, or deterministic solver answered cleanly
          await runOfflineReply(true);
        } else {
          await commitAssistantMessage({
            ...placeholderMsg,
            modelLabel: liveModelLabel,
            content: parseFriendlyApiError(err).message,
            isError: true,
            durationMs: Math.round(performance.now() - startTime),
          });
        }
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
    void handleSendMessage(prevUser.content, prevUser.imageAttachment, activeSession.messages.slice(0, idx - 1));
  };

  const handleAnswerUserMessage = (userMsgId: string) => {
    if (!activeSession || isStreaming) return;
    const idx = activeSession.messages.findIndex((m) => m.id === userMsgId);
    if (idx < 0) return;
    const targetUser = activeSession.messages[idx];
    if (!targetUser || targetUser.role !== 'user') return;
    void handleSendMessage(targetUser.content, targetUser.imageAttachment, activeSession.messages.slice(0, idx));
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

  const activeNavLabel = MOBILE_NAV_ITEMS.find((n) => n.id === activeView)?.label ?? 'Vibex';
  const sidebarNode = (
    <AppSidebar
      activeView={activeView}
      sessions={sessions}
      filteredSessions={filteredSessions}
      activeSessionId={activeSession?.id}
      sessionSearch={sessionSearch}
      firebaseUser={firebaseUser}
      authReady={authReady}
      authBusy={authBusy}
      authNotice={authNotice}
      isOnline={isOnline}
      cloudSynced={cloudSynced}
      hasPasscode={hasPasscode}
      onNewSession={handleNewSession}
      onSelectView={(view) => {
        setActiveView(view);
        setMobileMenuOpen(false);
      }}
      onSelectSession={(id) => {
        setActiveSessionId(id);
        setActiveView('chat');
        setMobileMenuOpen(false);
      }}
      onTogglePinSession={(id) => {
        void handleTogglePinSession(id);
      }}
      onDeleteSession={(id) => {
        void handleDeleteSession(id);
      }}
      onSearchChange={setSessionSearch}
      onSignIn={() => {
        void handleGoogleSignIn();
      }}
      onSignOut={() => {
        void handleGoogleSignOut();
      }}
      onDismissAuthNotice={() => setAuthNotice(null)}
      onOpenHub={openPhoneHub}
      onLockVault={handleLockVaultNow}
      onCollapseSidebar={() => {
        setSidebarCollapsed(true);
        setMobileMenuOpen(false);
      }}
    />
  );

  return (
    <div
      className={`relative flex h-[100dvh] w-full overflow-hidden bg-[var(--vb-bg)] text-[var(--vb-text)] transition-colors duration-200 ${
        windowBlurred ? 'blur-md select-none' : ''
      }`}
    >
      {/* Smooth Collapsible Desktop Sidebar */}
      <aside
        className={`hidden shrink-0 overflow-hidden border-r border-[var(--vb-border-subtle)] transition-[width,opacity] duration-200 ease-out md:block ${
          sidebarCollapsed ? 'w-0 border-r-0 opacity-0' : 'w-[256px] opacity-100'
        }`}
      >
        <div className="h-full w-[256px]">{sidebarNode}</div>
      </aside>

      {/* Mobile Slide-Over Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex md:hidden">
          <div className="vb-fade-up w-[272px] max-w-[82vw] border-r border-[var(--vb-border)] bg-[var(--vb-bg)]">
            {sidebarNode}
          </div>
          <button
            type="button"
            aria-label="Close navigation menu"
            onClick={() => setMobileMenuOpen(false)}
            className="flex-1 bg-black/70 backdrop-blur-xs"
          />
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Clean Mobile Top Bar */}
        <header className="flex items-center justify-between gap-2 border-b border-[var(--vb-border-subtle)] bg-[var(--vb-bg)] px-3 py-2 pt-[max(0.5rem,env(safe-area-inset-top))] md:hidden">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label={mobileMenuOpen ? 'Close menu' : 'Open menu'}
              className="inline-flex h-9 w-9 items-center justify-center rounded-xl text-[var(--vb-text)] transition-colors hover:bg-[var(--vb-elevated)]"
            >
              {mobileMenuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </button>
            <div className="flex items-center gap-2">
              <img
                src="/assets/aistudio/vibex_grok_3d_redesigned_v_d3da4192.jpeg"
                alt="Vibex app icon"
                className="h-6 w-6 rounded-md object-cover"
              />
              <span className="text-[15px] font-semibold tracking-tight text-[var(--vb-text)]">
                Vibex
              </span>
            </div>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              data-testid="mobile-theme-mode-toggle"
              onClick={handleToggleColorMode}
              aria-label={themeState.mode === 'dark' ? 'Switch to Bright Mode' : 'Switch to Dark Mode'}
              className="inline-flex h-9 w-9 items-center justify-center rounded-xl text-[var(--vb-muted)] hover:bg-[var(--vb-elevated)] hover:text-[var(--vb-text)]"
            >
              {themeState.mode === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
            <button
              type="button"
              data-testid="mobile-open-themes-btn"
              onClick={() => setThemeModalOpen(true)}
              aria-label="Open Themes"
              className="inline-flex h-9 w-9 items-center justify-center rounded-xl text-[var(--vb-muted)] hover:bg-[var(--vb-elevated)] hover:text-[var(--vb-text)]"
            >
              <Palette className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={handleNewSession}
              aria-label="New chat"
              className="inline-flex h-9 w-9 items-center justify-center rounded-xl text-[var(--vb-text)] hover:bg-[var(--vb-elevated)]"
            >
              <SquarePen className="h-4 w-4" />
            </button>
          </div>
        </header>

        {/* Desktop Secondary View Header */}
        {activeView !== 'chat' && (
          <div className="vb-simple-black hidden items-center justify-between border-b border-[var(--vb-border-subtle)] bg-[var(--vb-bg)] px-6 py-2.5 md:flex">
            <span className="text-sm font-semibold text-[var(--vb-text)]">{activeNavLabel}</span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={handleToggleColorMode}
                aria-label={themeState.mode === 'dark' ? 'Switch to Bright Mode' : 'Switch to Dark Mode'}
                className="inline-flex h-8 w-8 items-center justify-center rounded-xl text-[var(--vb-muted)] hover:bg-[var(--vb-elevated)] hover:text-[var(--vb-text)]"
              >
                {themeState.mode === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
              </button>
              <button
                type="button"
                onClick={() => setThemeModalOpen(true)}
                aria-label="Open Themes"
                className="inline-flex h-8 w-8 items-center justify-center rounded-xl text-[var(--vb-muted)] hover:bg-[var(--vb-elevated)] hover:text-[var(--vb-text)]"
              >
                <Palette className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}

        {!isOnline && (
          <div
            data-testid="offline-banner"
            className="flex items-center justify-center gap-2 border-b border-[var(--vb-border-subtle)] bg-[var(--vb-surface)] px-4 py-1.5 text-xs text-[var(--vb-muted)]"
          >
            <WifiOff className="h-3.5 w-3.5 shrink-0 text-[var(--vb-accent-text)]" />
            <span>Offline Mode — Local AI Active</span>
          </div>
        )}

        <main className="min-h-0 flex-1">
          {activeView === 'chat' && activeSession && (
            <ChatWorkspace
              activeSession={activeSession}
              sessions={sessions}
              messages={activeSession.messages}
              selectedModel={selectedModel}
              reasoningLevel={reasoningLevel}
              persona={persona}
              chatStyle={chatStyle}
              enableSearch={enableSearch}
              airGappedEnforced={settings.airGappedEnforced}
              isOnline={isOnline}
              isStreaming={isStreaming}
              streamingStatus={streamingStatus}
              localLlmState={localLlmState}
              deviceProfile={deviceProfile}
              cachedOfflineModels={cachedOfflineModels}
              onRefreshCachedModels={() => browserLlmClient.scanCachedModels()}
              crashRecoveryNotice={crashRecoveryNotice}
              onDismissCrashRecovery={() => {
                browserLlmClient.dismissCrashRecoveryNotice();
                setCrashRecoveryNotice(null);
              }}
              colorMode={themeState.mode}
              sidebarCollapsed={sidebarCollapsed}
              onExpandSidebar={() => setSidebarCollapsed(false)}
              onToggleColorMode={handleToggleColorMode}
              onOpenThemes={() => setThemeModalOpen(true)}
              onOpenShareHub={() => openPhoneHub('share')}
              showInstallBanner={!pwa.isInstalled && !pwa.installBannerDismissed}
              isInstallable={pwa.isInstallable}
              onQuickInstall={() => {
                void handleQuickInstall();
              }}
              onDismissInstallBanner={pwa.dismissInstallBanner}
              onSelectModel={handleSelectModel}
              onChangeReasoningLevel={setReasoningLevel}
              onChangePersona={setPersona}
              onChangeChatStyle={handleChangeChatStyle}
              onToggleSearch={setEnableSearch}
              onSendMessage={(p, img) => {
                void handleSendMessage(p, img);
              }}
              onRetryMessage={handleRetryMessage}
              onAnswerUserMessage={handleAnswerUserMessage}
              onStopStreaming={handleStopStreaming}
              onLoadLocalLlm={(choiceId?: OfflineModelChoice, forceUnsafe?: boolean) =>
                browserLlmClient.loadModel(choiceId, { forceUnsafe })
              }
              onUnloadLocalLlm={() => browserLlmClient.unloadModel()}
              onClearLocalLlmCache={() => browserLlmClient.clearModelCache()}
              onDisableAirGap={() => setSettings((s) => ({ ...s, airGappedEnforced: false }))}
              onOpenCircuitInLab={(numQubits: number, gates: QuantumGateOp[]) => {
                setExternalCircuit({ numQubits, gates, key: Date.now() });
                setActiveView('quantum-lab');
              }}
              onExportEncryptedVault={handleExportEncryptedVault}
            />
          )}

          {activeView === 'quantum-lab' && (
            <QuantumLabView
              externalCircuit={externalCircuit}
              onSendCircuitToChat={(prompt) => {
                setActiveView('chat');
                void handleSendMessage(prompt);
              }}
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
              onExportEncryptedVault={handleExportEncryptedVault}
              onImportEncryptedVault={handleImportEncryptedVault}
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

        {/* Mobile Bottom Navigation */}
        <nav
          aria-label="Mobile Workspace Navigation"
          data-testid="mobile-bottom-nav"
          className="grid grid-cols-4 border-t border-[var(--vb-border-subtle)] bg-[var(--vb-bg)] pb-[env(safe-area-inset-bottom)] md:hidden"
        >
          {MOBILE_NAV_ITEMS.map((item) => {
            const active = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveView(item.id)}
                className={`flex min-h-[48px] flex-col items-center justify-center gap-1 py-1.5 text-[11px] font-medium transition-colors ${
                  active
                    ? 'text-[var(--vb-text)]'
                    : 'text-[var(--vb-muted)] hover:text-[var(--vb-text)]'
                }`}
              >
                <span>{item.icon}</span>
                <span>{item.shortLabel}</span>
              </button>
            );
          })}
        </nav>

        <MahaddevWatermark variant="bar" />
      </div>

      <ThemePickerModal
        open={themeModalOpen}
        themeState={themeState}
        onClose={() => setThemeModalOpen(false)}
        onChangeMode={handleChangeColorMode}
        onSelectPreset={handleSelectThemePreset}
        onUpdateCustom={handleUpdateCustomTheme}
        onResetTheme={handleResetTheme}
      />

      <PhoneAccessHubModal
        open={phoneHubOpen}
        initialTab={phoneHubTab}
        onClose={() => setPhoneHubOpen(false)}
        isInstallable={pwa.isInstallable}
        isInstalled={pwa.isInstalled}
        isIOS={pwa.isIOS}
        platform={pwa.platform}
        isOnline={isOnline}
        onInstallPWA={pwa.install}
        onOpenApkBuilder={() => {
          setActiveView('apk-builder');
          setMobileMenuOpen(false);
        }}
        localLlmState={localLlmState}
        deviceProfile={deviceProfile}
        onLoadLocalLlm={(choiceId?: OfflineModelChoice, forceUnsafe?: boolean) =>
          browserLlmClient.loadModel(choiceId, { forceUnsafe })
        }
        onUnloadLocalLlm={() => browserLlmClient.unloadModel()}
        onClearLocalLlmCache={() => browserLlmClient.clearModelCache()}
        onSelectOfflineModel={(choiceId: OfflineModelChoice) => {
          handleSelectModel(choiceId);
          setActiveView('chat');
        }}
        firebaseUser={firebaseUser}
        authBusy={authBusy}
        onSignIn={handleGoogleSignIn}
        incomingAccessCode={incomingAccessCode}
      />
    </div>
  );
}
