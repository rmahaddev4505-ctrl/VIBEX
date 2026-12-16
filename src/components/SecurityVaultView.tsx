import React, { useState } from 'react';
import {
  Shield,
  Lock,
  WifiOff,
  EyeOff,
  Trash2,
  FileCheck2,
  CheckCircle2,
  AlertTriangle,
  KeyRound,
  Database,
  BookOpen,
  Upload,
  Plus,
  FileDown,
} from 'lucide-react';
import type { ChatSession, KnowledgeDocument, SecuritySettings } from '../types';
import { computeSha256Hex } from '../lib/vaultCrypto';
import type { StoredEncryptedSessionRecord } from '../lib/encryptedSessionDb';
import {
  buildChatHistoryPdfBlob,
  buildExportFilename,
  serializeChatHistoryJson,
  serializeChatHistoryMarkdown,
  triggerBlobDownload,
} from '../lib/exportReports';

interface SecurityVaultViewProps {
  settings: SecuritySettings;
  hasPasscode: boolean;
  sessions: ChatSession[];
  rawRecords: StoredEncryptedSessionRecord[];
  ragDocuments: KnowledgeDocument[];
  onUpdateSettings: (patch: Partial<SecuritySettings>) => void;
  onSetPasscode: (passcode: string) => Promise<void>;
  onLockVaultNow: () => void;
  onWipeAllData: () => void;
  onDeleteSession: (sessionId: string) => void;
  onAddRagDocument: (title: string, category: string, content: string) => Promise<void>;
  onDeleteRagDocument: (docId: string) => Promise<void>;
  onExportEncryptedVault: (
    customPassphrase?: string
  ) => Promise<{ sessionsCount: number; docsCount: number }>;
  onImportEncryptedVault: (
    rawJson: string,
    customPassphrase?: string
  ) => Promise<{ sessionsRestored: number; docsRestored: number }>;
  onPinSha256ToApk: (hash: string) => void;
}

export const SecurityVaultView: React.FC<SecurityVaultViewProps> = ({
  settings,
  hasPasscode,
  sessions,
  rawRecords,
  ragDocuments,
  onUpdateSettings,
  onSetPasscode,
  onLockVaultNow,
  onWipeAllData,
  onDeleteSession,
  onAddRagDocument,
  onDeleteRagDocument,
  onExportEncryptedVault,
  onImportEncryptedVault,
  onPinSha256ToApk,
}) => {
  const sessionCount = sessions.length;
  const customDocCount = ragDocuments.filter((d) => !d.builtIn).length;
  const [newPasscode, setNewPasscode] = useState('');
  const [confirmPasscode, setConfirmPasscode] = useState('');
  const [passcodeMsg, setPasscodeMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [isSavingPasscode, setIsSavingPasscode] = useState(false);

  // Encrypted Offline RAG Note Composer
  const [ragTitle, setRagTitle] = useState('');
  const [ragCategory, setRagCategory] = useState('Research Notes');
  const [ragContent, setRagContent] = useState('');
  const [ragStatus, setRagStatus] = useState<string | null>(null);
  const [isSavingRag, setIsSavingRag] = useState(false);

  // Portable Encrypted JSON Backup & Restore
  const [backupPassphrase, setBackupPassphrase] = useState('');
  const [backupBusy, setBackupBusy] = useState(false);
  const [backupStatus, setBackupStatus] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // SHA-256 Verifier State
  const [shaInputText, setShaInputText] = useState('');
  const [expectedHash, setExpectedHash] = useState('');
  const [computedHash, setComputedHash] = useState<string | null>(null);
  const [hashedLabel, setHashedLabel] = useState<string>('');
  const [confirmWipe, setConfirmWipe] = useState(false);
  const [historyExportNotice, setHistoryExportNotice] = useState<string | null>(null);

  const handleExportEncryptedBackup = async () => {
    setBackupBusy(true);
    setBackupStatus(null);
    try {
      const res = await onExportEncryptedVault(backupPassphrase || undefined);
      setBackupStatus({
        type: 'ok',
        text: `Exported AES-256-GCM encrypted backup (${res.sessionsCount} session${
          res.sessionsCount === 1 ? '' : 's'
        }, ${res.docsCount} custom knowledge doc${res.docsCount === 1 ? '' : 's'}).`,
      });
    } catch (err) {
      setBackupStatus({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to export encrypted vault backup.',
      });
    } finally {
      setBackupBusy(false);
    }
  };

  const handleImportEncryptedBackup = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBackupBusy(true);
    setBackupStatus(null);
    try {
      const text = await file.text();
      const res = await onImportEncryptedVault(text, backupPassphrase || undefined);
      setBackupStatus({
        type: 'ok',
        text: `Verified SHA-256 & restored ${res.sessionsRestored} chat session${
          res.sessionsRestored === 1 ? '' : 's'
        } and ${res.docsRestored} knowledge doc${res.docsRestored === 1 ? '' : 's'}.`,
      });
    } catch (err) {
      setBackupStatus({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to decrypt and restore vault backup.',
      });
    } finally {
      setBackupBusy(false);
      e.target.value = '';
    }
  };

  const handleExportHistory = (format: 'pdf' | 'json' | 'md') => {
    if (format === 'pdf') {
      const blob = buildChatHistoryPdfBlob(sessions);
      triggerBlobDownload(blob, buildExportFilename('vibex-chat-history', 'all', 'pdf'));
    } else if (format === 'json') {
      const json = serializeChatHistoryJson(sessions);
      triggerBlobDownload(
        new Blob([json], { type: 'application/json;charset=utf-8' }),
        buildExportFilename('vibex-chat-history', 'all', 'json')
      );
    } else {
      const md = serializeChatHistoryMarkdown(sessions);
      triggerBlobDownload(
        new Blob([md], { type: 'text/markdown;charset=utf-8' }),
        buildExportFilename('vibex-chat-history', 'all', 'md')
      );
    }
    setHistoryExportNotice(
      `Exported ${sessions.length} chat session${sessions.length === 1 ? '' : 's'} as ${format.toUpperCase()}.`
    );
    window.setTimeout(() => setHistoryExportNotice(null), 2600);
  };

  const handleSavePasscode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPasscode.length < 4) {
      setPasscodeMsg({ type: 'err', text: 'Passcode must be at least 4 characters.' });
      return;
    }
    if (newPasscode !== confirmPasscode) {
      setPasscodeMsg({ type: 'err', text: 'Passcodes do not match.' });
      return;
    }
    setIsSavingPasscode(true);
    setPasscodeMsg(null);
    try {
      await onSetPasscode(newPasscode);
      setNewPasscode('');
      setConfirmPasscode('');
      setPasscodeMsg({
        type: 'ok',
        text: 'AES-256-GCM vault key derived via PBKDF2-SHA256 (250,000 rounds). Sessions and RAG notes encrypted.',
      });
    } catch (err) {
      setPasscodeMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to encrypt vault.',
      });
    } finally {
      setIsSavingPasscode(false);
    }
  };

  const handleAddRagNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ragTitle.trim() || !ragContent.trim()) {
      setRagStatus('Enter both a document title and technical content to encrypt.');
      return;
    }
    setIsSavingRag(true);
    setRagStatus(null);
    try {
      await onAddRagDocument(ragTitle.trim(), ragCategory.trim() || 'Custom Note', ragContent.trim());
      setRagTitle('');
      setRagContent('');
      setRagStatus('Note chunked, indexed for offline BM25 retrieval, and encrypted with AES-256-GCM.');
    } catch (err) {
      setRagStatus(err instanceof Error ? err.message : 'Failed to save encrypted note.');
    } finally {
      setIsSavingRag(false);
    }
  };

  const handleUploadRagFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsSavingRag(true);
    setRagStatus(null);
    try {
      const text = await file.text();
      if (!text.trim()) {
        setRagStatus('Uploaded file is empty.');
        return;
      }
      const cleanTitle = file.name.replace(/\.(md|txt)$/i, '');
      await onAddRagDocument(cleanTitle, 'Uploaded File', text.trim());
      setRagStatus(`Encrypted and indexed "${file.name}" into your offline RAG vault.`);
    } catch (err) {
      setRagStatus(err instanceof Error ? err.message : 'Failed to read uploaded file.');
    } finally {
      setIsSavingRag(false);
      e.target.value = '';
    }
  };

  const handleFileHash = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const buffer = await file.arrayBuffer();
      const digest = await computeSha256Hex(buffer);
      setComputedHash(digest);
      setHashedLabel(`${file.name} (${(file.size / 1024).toFixed(1)} KB)`);
    } catch {
      setComputedHash(null);
      setHashedLabel('Failed to read selected file');
    } finally {
      e.target.value = '';
    }
  };

  const handleTextHash = async () => {
    if (!shaInputText.trim()) return;
    const digest = await computeSha256Hex(shaInputText);
    setComputedHash(digest);
    setHashedLabel('Custom payload string');
  };

  const hashMatches =
    Boolean(computedHash && expectedHash.trim()) &&
    computedHash!.toLowerCase() === expectedHash.trim().toLowerCase();

  return (
    <div
      data-testid="security-vault-view"
      className="vb-simple-black h-full overflow-y-auto bg-[var(--vb-bg)] px-4 py-6 pb-14 text-[var(--vb-text)] transition-colors duration-200 lg:px-8"
    >
      <div className="mx-auto max-w-5xl space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--vb-border-subtle)] pb-4">
          <div>
            <p className="font-mono text-xs text-[var(--vb-accent-text)]">
              Web Crypto AES-256-GCM · PBKDF2-SHA256 · Encrypted Offline RAG Vault
            </p>
            <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-[var(--vb-text)]">
              Library &amp; Encryption Vault
            </h1>
          </div>

          <button
            type="button"
            onClick={onLockVaultNow}
            disabled={!hasPasscode}
            className="inline-flex items-center gap-2 rounded-xl bg-[var(--vb-accent)] px-4 py-2 text-xs font-semibold text-[var(--vb-accent-fg)] transition-colors hover:bg-[var(--vb-accent-hover)] disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Lock className="h-3.5 w-3.5" />
            <span>Lock Vault Now</span>
          </button>
        </div>

        {/* Cryptographic Passcode Vault & Runtime Guards */}
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <section className="rounded-2xl border border-[var(--vb-border)] bg-[var(--vb-surface)] p-5 lg:col-span-6">
            <div className="flex items-center gap-2.5">
              <KeyRound className="h-4 w-4 text-[var(--vb-accent-text)]" />
              <h2 className="font-display text-base font-semibold text-[var(--vb-text)]">
                AES-256-GCM Passcode Protection
              </h2>
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-[var(--vb-muted)]">
              Encrypt all {sessionCount} chat session{sessionCount === 1 ? '' : 's'} and custom RAG
              documents at rest using 256-bit AES-GCM with a random 128-bit salt and 96-bit IV.
            </p>

            <form onSubmit={handleSavePasscode} className="mt-4 space-y-3">
              <div>
                <label htmlFor="vault-new-passcode" className="mb-1 block text-xs text-[var(--vb-text)]/85">
                  {hasPasscode ? 'New Vault Passcode' : 'Set Vault Passcode'}
                </label>
                <input
                  id="vault-new-passcode"
                  type="password"
                  value={newPasscode}
                  onChange={(e) => setNewPasscode(e.target.value)}
                  placeholder="Minimum 4 characters"
                  className="w-full rounded-xl border border-[var(--vb-border)] bg-[var(--vb-input)] px-3 py-2 text-sm text-[var(--vb-text)] placeholder-[var(--vb-muted)] outline-none focus:border-[var(--vb-accent)]"
                />
              </div>

              <div>
                <label htmlFor="vault-confirm-passcode" className="mb-1 block text-xs text-[var(--vb-text)]/85">
                  Confirm Passcode
                </label>
                <input
                  id="vault-confirm-passcode"
                  type="password"
                  value={confirmPasscode}
                  onChange={(e) => setConfirmPasscode(e.target.value)}
                  placeholder="Re-enter passcode"
                  className="w-full rounded-xl border border-[var(--vb-border)] bg-[var(--vb-input)] px-3 py-2 text-sm text-[var(--vb-text)] placeholder-[var(--vb-muted)] outline-none focus:border-[var(--vb-accent)]"
                />
              </div>

              {passcodeMsg && (
                <div
                  role={passcodeMsg.type === 'err' ? 'alert' : 'status'}
                  className={`flex items-start gap-2 rounded-xl border px-3 py-2 text-xs ${
                    passcodeMsg.type === 'ok'
                      ? 'border-[var(--vb-accent)]/40 bg-[var(--vb-accent-soft)] text-[var(--vb-accent-text)]'
                      : 'border-[var(--vb-danger)]/40 bg-[var(--vb-danger-soft)] text-[var(--vb-danger-text)]'
                  }`}
                >
                  {passcodeMsg.type === 'ok' ? (
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[var(--vb-accent-text)]" />
                  ) : (
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--vb-danger-text)]" />
                  )}
                  <span>{passcodeMsg.text}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={isSavingPasscode}
                className="w-full rounded-xl border border-[var(--vb-border)] bg-[var(--vb-accent-soft)] px-4 py-2 text-xs font-semibold text-[var(--vb-accent-text)] transition-colors hover:bg-[var(--vb-accent)] hover:text-[var(--vb-accent-fg)]"
              >
                {isSavingPasscode
                  ? 'Deriving Key & Encrypting...'
                  : hasPasscode
                    ? 'Rotate Passcode & Re-Encrypt'
                    : 'Enable AES-256 Vault Lock'}
              </button>
            </form>
          </section>

          <section className="flex flex-col justify-between gap-4 rounded-2xl border border-[var(--vb-border)] bg-[var(--vb-surface)] p-5 lg:col-span-6">
            <div className="space-y-4">
              <div className="flex items-center gap-2.5">
                <Shield className="h-4 w-4 text-[var(--vb-accent-text)]" />
                <h2 className="font-display text-base font-semibold text-[var(--vb-text)]">
                  Runtime Security Guards
                </h2>
              </div>

              <div className="flex items-start justify-between gap-4 border-b border-[var(--vb-border-subtle)] pb-4">
                <div>
                  <div className="flex items-center gap-2 text-sm font-medium text-[var(--vb-text)]">
                    <WifiOff className="h-4 w-4 text-[var(--vb-accent-text)]" />
                    <span>Air-Gapped Network Lock</span>
                  </div>
                  <p className="mt-1 text-xs text-[var(--vb-muted)]">
                    Hard-blocks outbound cloud API requests and routes all queries strictly to the
                    local offline solver and encrypted RAG engine.
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={settings.airGappedEnforced}
                  aria-label="Toggle Air-Gapped Network Lock"
                  onClick={() =>
                    onUpdateSettings({ airGappedEnforced: !settings.airGappedEnforced })
                  }
                  className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors ${
                    settings.airGappedEnforced
                      ? 'border-[var(--vb-accent)] bg-[var(--vb-accent)]'
                      : 'border-[var(--vb-border)] bg-[var(--vb-elevated)]'
                  }`}
                >
                  <span
                    className={`inline-block h-4 w-4 rounded-full transition-transform ${
                      settings.airGappedEnforced
                        ? 'translate-x-5.5 bg-[var(--vb-accent-fg)]'
                        : 'translate-x-1 bg-[var(--vb-muted)]'
                    }`}
                  />
                </button>
              </div>

              <div className="flex items-start justify-between gap-4 border-b border-[var(--vb-border-subtle)] pb-4">
                <div>
                  <div className="flex items-center gap-2 text-sm font-medium text-[var(--vb-text)]">
                    <EyeOff className="h-4 w-4 text-[var(--vb-accent-text)]" />
                    <span>Anti-Shoulder Privacy Blur</span>
                  </div>
                  <p className="mt-1 text-xs text-[var(--vb-muted)]">
                    Blurs the interface whenever the browser window loses focus (web counterpart to
                    Android FLAG_SECURE).
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={settings.privacyBlurOnUnfocus}
                  aria-label="Toggle Anti-Shoulder Privacy Blur"
                  onClick={() =>
                    onUpdateSettings({ privacyBlurOnUnfocus: !settings.privacyBlurOnUnfocus })
                  }
                  className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors ${
                    settings.privacyBlurOnUnfocus
                      ? 'border-[var(--vb-accent)] bg-[var(--vb-accent)]'
                      : 'border-[var(--vb-border)] bg-[var(--vb-elevated)]'
                  }`}
                >
                  <span
                    className={`inline-block h-4 w-4 rounded-full transition-transform ${
                      settings.privacyBlurOnUnfocus
                        ? 'translate-x-5.5 bg-[var(--vb-accent-fg)]'
                        : 'translate-x-1 bg-[var(--vb-muted)]'
                    }`}
                  />
                </button>
              </div>
            </div>

            <div className="rounded-xl border border-[var(--vb-danger)]/35 bg-[var(--vb-danger-soft)] p-3.5">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <div className="text-xs font-semibold text-[var(--vb-danger-text)]">
                    Zero-Trace Memory Wipe
                  </div>
                  <p className="mt-0.5 text-[11px] text-[var(--vb-muted)]">
                    Erases all encrypted chats, custom RAG notes, passcodes, and cryptographic salts.
                  </p>
                </div>
                {!confirmWipe ? (
                  <button
                    type="button"
                    onClick={() => setConfirmWipe(true)}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-[var(--vb-danger)]/50 px-3 py-1.5 text-xs font-semibold text-[var(--vb-danger-text)] transition-colors hover:bg-[var(--vb-danger)] hover:text-white"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Wipe Vault</span>
                  </button>
                ) : (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setConfirmWipe(false)}
                      className="rounded-lg px-2.5 py-1 text-xs text-[var(--vb-muted)] hover:text-[var(--vb-text)]"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setConfirmWipe(false);
                        onWipeAllData();
                      }}
                      className="rounded-xl bg-[var(--vb-danger)] px-3 py-1.5 text-xs font-semibold text-white"
                    >
                      Confirm Wipe
                    </button>
                  </div>
                )}
              </div>
            </div>
          </section>
        </div>

        {/* Encrypted Offline RAG Knowledge Base */}
        <section
          data-testid="rag-vault-section"
          className="rounded-2xl border border-[var(--vb-border)] bg-[var(--vb-surface)] p-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <BookOpen className="h-4 w-4 text-[var(--vb-accent-text)]" />
              <h2 className="font-display text-base font-semibold text-[var(--vb-text)]">
                Encrypted Offline RAG Knowledge Base
              </h2>
            </div>
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[var(--vb-border)] bg-[var(--vb-accent-soft)] px-3 py-1.5 text-xs font-medium text-[var(--vb-accent-text)] transition-colors hover:bg-[var(--vb-accent)] hover:text-[var(--vb-accent-fg)]">
              <Upload className="h-3.5 w-3.5" />
              <span>Upload .txt / .md</span>
              <input
                type="file"
                accept=".txt,.md,text/plain,text/markdown"
                onChange={handleUploadRagFile}
                className="hidden"
              />
            </label>
          </div>
          <p className="mt-1 text-xs text-[var(--vb-muted)]">
            Documents stored here are chunked for offline BM25 retrieval in Local Offline Mode and
            encrypted at rest with AES-256-GCM (mirroring the Android Room + SQLCipher{' '}
            <code className="rounded bg-[var(--vb-code-inline-bg)] px-1 py-0.5 font-mono text-[var(--vb-code-inline-text)]">
              knowledge_chunks
            </code>{' '}
            pipeline).
          </p>

          <form onSubmit={handleAddRagNote} className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-12">
            <div className="md:col-span-5">
              <label htmlFor="rag-note-title" className="mb-1 block text-xs text-[var(--vb-text)]/85">
                Knowledge Note Title
              </label>
              <input
                id="rag-note-title"
                data-testid="rag-note-title-input"
                type="text"
                value={ragTitle}
                onChange={(e) => setRagTitle(e.target.value)}
                placeholder="e.g., Stabilizer Codes Lecture Notes"
                className="w-full rounded-xl border border-[var(--vb-border)] bg-[var(--vb-input)] px-3 py-2 text-xs text-[var(--vb-text)] placeholder-[var(--vb-muted)] outline-none focus:border-[var(--vb-accent)]"
              />
            </div>
            <div className="md:col-span-3">
              <label htmlFor="rag-note-category" className="mb-1 block text-xs text-[var(--vb-text)]/85">
                Category
              </label>
              <input
                id="rag-note-category"
                type="text"
                value={ragCategory}
                onChange={(e) => setRagCategory(e.target.value)}
                placeholder="QALR / VCAR / Quantum"
                className="w-full rounded-xl border border-[var(--vb-border)] bg-[var(--vb-input)] px-3 py-2 text-xs text-[var(--vb-text)] placeholder-[var(--vb-muted)] outline-none focus:border-[var(--vb-accent)]"
              />
            </div>
            <div className="flex items-end md:col-span-4">
              <button
                type="submit"
                data-testid="rag-add-note-btn"
                disabled={isSavingRag}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-[var(--vb-accent)] px-3 py-2 text-xs font-semibold text-[var(--vb-accent-fg)] transition-colors hover:bg-[var(--vb-accent-hover)] disabled:opacity-50"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>{isSavingRag ? 'Encrypting...' : 'Encrypt & Index Note'}</span>
              </button>
            </div>
            <div className="md:col-span-12">
              <label htmlFor="rag-note-content" className="mb-1 block text-xs text-[var(--vb-text)]/85">
                Technical Content / Formulas
              </label>
              <textarea
                id="rag-note-content"
                data-testid="rag-note-content-input"
                rows={3}
                value={ragContent}
                onChange={(e) => setRagContent(e.target.value)}
                placeholder="Paste equations, QALR shortcuts, VCAR rules, quantum circuits, or cryptography notes for offline citation..."
                className="w-full resize-y rounded-xl border border-[var(--vb-border)] bg-[var(--vb-input)] px-3 py-2 text-xs text-[var(--vb-text)] placeholder-[var(--vb-muted)] outline-none focus:border-[var(--vb-accent)]"
              />
            </div>
          </form>

          {ragStatus && (
            <div
              role="status"
              data-testid="rag-status-message"
              className="mt-3 rounded-xl border border-[var(--vb-accent)]/40 bg-[var(--vb-accent-soft)] px-3 py-2 text-xs text-[var(--vb-accent-text)]"
            >
              {ragStatus}
            </div>
          )}

          <div
            data-testid="rag-documents-list"
            className="mt-4 divide-y divide-[var(--vb-border-subtle)] rounded-xl border border-[var(--vb-border)] bg-[var(--vb-bg)]"
          >
            {ragDocuments.map((doc) => (
              <div
                key={doc.id}
                className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5 text-xs"
              >
                <div className="min-w-0 flex-1">
                  <div className="font-medium text-[var(--vb-text)]">{doc.title}</div>
                  <div className="mt-0.5 font-mono text-[11px] text-[var(--vb-muted)]">
                    {doc.category} · {doc.chunks.length} chunk{doc.chunks.length === 1 ? '' : 's'} ·{' '}
                    <span className="text-[var(--vb-accent-text)]">
                      {doc.builtIn ? 'Built-In Pack' : 'AES-256-GCM Encrypted'}
                    </span>
                  </div>
                </div>
                {!doc.builtIn && (
                  <button
                    type="button"
                    onClick={() => {
                      void onDeleteRagDocument(doc.id);
                    }}
                    aria-label={`Delete RAG document ${doc.title}`}
                    className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] text-[var(--vb-danger-text)] transition-colors hover:bg-[var(--vb-danger-soft)]"
                  >
                    <Trash2 className="h-3 w-3" />
                    <span>Remove</span>
                  </button>
                )}
              </div>
            ))}
          </div>
        </section>

        {/* Model SHA-256 Tamper Verifier */}
        <section className="rounded-2xl border border-[var(--vb-border)] bg-[var(--vb-surface)] p-5">
          <div className="flex items-center gap-2.5">
            <FileCheck2 className="h-4 w-4 text-[var(--vb-accent-text)]" />
            <h2 className="font-display text-base font-semibold text-[var(--vb-text)]">
              Local Model SHA-256 Integrity Verifier
            </h2>
          </div>
          <p className="mt-1 text-xs text-[var(--vb-muted)]">
            Verify any local weights file (such as{' '}
            <code className="rounded bg-[var(--vb-code-inline-bg)] px-1 py-0.5 font-mono text-[var(--vb-code-inline-text)]">
              gemma-4-E4B-it.litertlm
            </code>
            ) or artifact before pushing it to your 8 GB RAM Android phone, then pin its hash directly into{' '}
            <code className="rounded bg-[var(--vb-code-inline-bg)] px-1 py-0.5 font-mono text-[var(--vb-code-inline-text)]">
              VibexEngine.kt
            </code>
            .
          </p>

          <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
            <div>
              <label htmlFor="model-file-hash-input" className="mb-1 block text-xs text-[var(--vb-text)]/85">
                Select File to Hash Locally
              </label>
              <input
                id="model-file-hash-input"
                type="file"
                onChange={handleFileHash}
                className="block w-full cursor-pointer rounded-xl border border-[var(--vb-border)] bg-[var(--vb-input)] px-3 py-2 text-xs text-[var(--vb-text)] file:mr-3 file:rounded-lg file:border-0 file:bg-[var(--vb-accent-soft)] file:px-2.5 file:py-1 file:text-xs file:font-medium file:text-[var(--vb-accent-text)]"
              />
              <div className="mt-2.5 flex gap-2">
                <input
                  type="text"
                  value={shaInputText}
                  onChange={(e) => setShaInputText(e.target.value)}
                  placeholder="Or enter text to compute SHA-256..."
                  className="flex-1 rounded-xl border border-[var(--vb-border)] bg-[var(--vb-input)] px-3 py-1.5 font-mono text-xs text-[var(--vb-text)] placeholder-[var(--vb-muted)] outline-none focus:border-[var(--vb-accent)]"
                />
                <button
                  type="button"
                  onClick={handleTextHash}
                  className="rounded-xl border border-[var(--vb-border)] bg-[var(--vb-elevated)] px-3 py-1.5 text-xs font-medium text-[var(--vb-text)] transition-colors hover:border-[var(--vb-accent)]"
                >
                  Hash
                </button>
              </div>
            </div>

            <div>
              <label htmlFor="expected-sha-input" className="mb-1 block text-xs text-[var(--vb-text)]/85">
                Expected Official SHA-256 (Optional Comparison)
              </label>
              <input
                id="expected-sha-input"
                type="text"
                value={expectedHash}
                onChange={(e) => setExpectedHash(e.target.value)}
                placeholder="Paste 64-char hex checksum to compare..."
                className="w-full rounded-xl border border-[var(--vb-border)] bg-[var(--vb-input)] px-3 py-2 font-mono text-xs text-[var(--vb-text)] placeholder-[var(--vb-muted)] outline-none focus:border-[var(--vb-accent)]"
              />
            </div>
          </div>

          {computedHash && (
            <div className="mt-4 rounded-xl border border-[var(--vb-accent)]/40 bg-[var(--vb-accent-soft)] p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-mono text-[var(--vb-muted)]">Computed ({hashedLabel}):</span>
                {expectedHash.trim() && (
                  <span
                    className={`font-mono font-semibold ${
                      hashMatches ? 'text-[var(--vb-accent-text)]' : 'text-[var(--vb-danger-text)]'
                    }`}
                  >
                    {hashMatches ? 'Verified Match' : 'Checksum Mismatch'}
                  </span>
                )}
              </div>
              <div className="mt-1.5 break-all font-mono text-xs text-[var(--vb-accent-text)]">
                {computedHash}
              </div>
              <div className="mt-2.5">
                <button
                  type="button"
                  onClick={() => onPinSha256ToApk(computedHash)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--vb-accent)] px-3 py-1.5 text-xs font-medium text-[var(--vb-accent-fg)] transition-colors hover:bg-[var(--vb-accent-hover)]"
                >
                  <span>Pin SHA-256 into Android APK Project</span>
                </button>
              </div>
            </div>
          )}
        </section>

        {/* Portable Encrypted JSON Vault Backup & Restore */}
        <section
          data-testid="encrypted-vault-backup-section"
          className="rounded-2xl border border-[var(--vb-border)] bg-[var(--vb-surface)] p-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Shield className="h-4 w-4 text-[var(--vb-accent-text)]" />
              <h2 className="font-display text-base font-semibold text-[var(--vb-text)]">
                Encrypted Vault Backup &amp; Restore (.json)
              </h2>
            </div>
            <span className="font-mono text-xs tabular-nums text-[var(--vb-muted)]">
              {sessions.filter((s) => s.messages.length > 0).length} chats · {customDocCount} docs
            </span>
          </div>
          <p className="mt-1 text-xs text-[var(--vb-muted)]">
            Export all encrypted chat sessions and custom knowledge base documents into a portable
            AES-256-GCM JSON bundle with SHA-256 tamper verification, or restore an existing{' '}
            <code className="rounded bg-[var(--vb-code-inline-bg)] px-1 py-0.5 font-mono text-[var(--vb-code-inline-text)]">
              .vibex-vault.json
            </code>{' '}
            backup.
          </p>

          <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-12">
            <div className="md:col-span-5">
              <label htmlFor="vault-backup-passphrase" className="mb-1 block text-xs text-[var(--vb-text)]/85">
                Backup Passphrase (Optional)
              </label>
              <input
                id="vault-backup-passphrase"
                data-testid="vault-backup-passphrase-input"
                type="password"
                value={backupPassphrase}
                onChange={(e) => setBackupPassphrase(e.target.value)}
                placeholder={hasPasscode ? 'Blank uses active vault passcode' : 'Blank uses local keystore key'}
                className="w-full rounded-xl border border-[var(--vb-border)] bg-[var(--vb-input)] px-3 py-2 text-xs text-[var(--vb-text)] placeholder-[var(--vb-muted)] outline-none focus:border-[var(--vb-accent)]"
              />
            </div>

            <div className="flex flex-wrap items-end gap-2.5 md:col-span-7">
              <button
                type="button"
                data-testid="vault-export-encrypted-json-btn"
                disabled={backupBusy}
                onClick={() => {
                  void handleExportEncryptedBackup();
                }}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[var(--vb-accent)] px-3.5 py-2 text-xs font-semibold text-[var(--vb-accent-fg)] transition-colors hover:bg-[var(--vb-accent-hover)] disabled:opacity-50"
              >
                <FileDown className="h-3.5 w-3.5" />
                <span>{backupBusy ? 'Encrypting...' : 'Export Encrypted Vault (.json)'}</span>
              </button>

              <label className="inline-flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-[var(--vb-border)] bg-[var(--vb-bg)] px-3.5 py-2 text-xs font-medium text-[var(--vb-text)] transition-colors hover:bg-[var(--vb-elevated)]">
                <Upload className="h-3.5 w-3.5" />
                <span>Restore Backup (.json)</span>
                <input
                  type="file"
                  data-testid="vault-import-encrypted-json-input"
                  accept=".json,application/json"
                  disabled={backupBusy}
                  onChange={(e) => {
                    void handleImportEncryptedBackup(e);
                  }}
                  className="hidden"
                />
              </label>
            </div>
          </div>

          {backupStatus && (
            <div
              role={backupStatus.type === 'err' ? 'alert' : 'status'}
              data-testid="vault-backup-status"
              className="mt-3 flex items-start gap-2 rounded-xl border border-[var(--vb-border)] bg-[var(--vb-elevated)] px-3 py-2 text-xs text-[var(--vb-text)]"
            >
              {backupStatus.type === 'ok' ? (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[var(--vb-accent-text)]" />
              ) : (
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--vb-danger-text)]" />
              )}
              <span>{backupStatus.text}</span>
            </div>
          )}
        </section>

        {/* Encrypted Local Database Table Inspector */}
        <section className="rounded-2xl border border-[var(--vb-border)] bg-[var(--vb-surface)] p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Database className="h-4 w-4 text-[var(--vb-accent-text)]" />
              <h2 className="font-display text-base font-semibold text-[var(--vb-text)]">
                Encrypted Local Database Records
              </h2>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                data-testid="vault-export-history-pdf-btn"
                onClick={() => handleExportHistory('pdf')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--vb-border)] bg-[var(--vb-bg)] px-2.5 py-1 text-xs font-medium text-[var(--vb-text)] transition-colors hover:bg-[var(--vb-elevated)]"
              >
                <FileDown className="h-3.5 w-3.5" />
                <span>History PDF</span>
              </button>
              <button
                type="button"
                data-testid="vault-export-history-json-btn"
                onClick={() => handleExportHistory('json')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--vb-border)] bg-[var(--vb-bg)] px-2.5 py-1 text-xs font-medium text-[var(--vb-text)] transition-colors hover:bg-[var(--vb-elevated)]"
              >
                <span>JSON</span>
              </button>
              <button
                type="button"
                data-testid="vault-export-history-md-btn"
                onClick={() => handleExportHistory('md')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--vb-border)] bg-[var(--vb-bg)] px-2.5 py-1 text-xs font-medium text-[var(--vb-text)] transition-colors hover:bg-[var(--vb-elevated)]"
              >
                <span>Markdown</span>
              </button>
              <span className="font-mono text-xs tabular-nums text-[var(--vb-muted)]">
                {rawRecords.length} row{rawRecords.length === 1 ? '' : 's'}
              </span>
            </div>
          </div>
          {historyExportNotice && (
            <div
              role="status"
              data-testid="vault-export-status"
              className="mt-3 rounded-xl border border-[var(--vb-border)] bg-[var(--vb-elevated)] px-3 py-2 text-xs text-[var(--vb-text)]"
            >
              {historyExportNotice}
            </div>
          )}
          <p className="mt-1 text-xs text-[var(--vb-muted)]">
            Live inspection of persisted session rows stored in IndexedDB (matching the Android Room
            + SQLCipher{' '}
            <code className="rounded bg-[var(--vb-code-inline-bg)] px-1 py-0.5 font-mono text-[var(--vb-code-inline-text)]">
              chat_sessions
            </code>{' '}
            schema). Only authenticated AES-256-GCM ciphertext and random IVs are written to disk.
          </p>

          {rawRecords.length === 0 ? (
            <div className="mt-4 rounded-xl border border-[var(--vb-border)] bg-[var(--vb-bg)] p-4 text-xs text-[var(--vb-muted)]">
              No encrypted session rows persisted yet. Send a prompt in Chat to write an AES-256-GCM
              encrypted record.
            </div>
          ) : (
            <div className="mt-4 overflow-x-auto rounded-xl border border-[var(--vb-border)]">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-[var(--vb-border)] bg-[var(--vb-elevated)] text-[var(--vb-muted)]">
                    <th className="px-3 py-2 font-medium">Decrypted Title</th>
                    <th className="px-3 py-2 font-medium">Cipher</th>
                    <th className="px-3 py-2 font-medium">Stored Ciphertext (Base64 Preview)</th>
                    <th className="px-3 py-2 text-right font-medium">Msgs</th>
                    <th className="px-3 py-2 text-right font-medium">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--vb-border-subtle)] bg-[var(--vb-bg)]">
                  {rawRecords.map((rec) => {
                    const matched = sessions.find((s) => s.id === rec.id);
                    return (
                      <tr key={rec.id} className="transition-colors hover:bg-[var(--vb-elevated)]/50">
                        <td className="max-w-[200px] truncate px-3 py-2 font-medium text-[var(--vb-text)]">
                          {matched?.title ?? rec.id}
                        </td>
                        <td className="px-3 py-2 font-mono text-[11px] text-[var(--vb-accent-text)]">
                          {rec.envelope.algorithm}
                        </td>
                        <td className="max-w-[260px] truncate px-3 py-2 font-mono text-[11px] text-[var(--vb-muted)]">
                          iv:{rec.envelope.ivB64.slice(0, 10)}… ct:
                          {rec.envelope.ciphertextB64.slice(0, 26)}…
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums text-[var(--vb-text)]/85">
                          {rec.messageCount}
                        </td>
                        <td className="px-3 py-2 text-right">
                          <button
                            type="button"
                            onClick={() => onDeleteSession(rec.id)}
                            aria-label={`Delete encrypted record ${matched?.title ?? rec.id}`}
                            className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] text-[var(--vb-danger-text)] transition-colors hover:bg-[var(--vb-danger-soft)]"
                          >
                            <Trash2 className="h-3 w-3" />
                            <span>Delete</span>
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
