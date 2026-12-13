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
} from 'lucide-react';
import type { ChatSession, KnowledgeDocument, SecuritySettings } from '../types';
import { computeSha256Hex } from '../lib/vaultCrypto';
import type { StoredEncryptedSessionRecord } from '../lib/encryptedSessionDb';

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
  onPinSha256ToApk,
}) => {
  const sessionCount = sessions.length;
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

  // SHA-256 Verifier State
  const [shaInputText, setShaInputText] = useState('');
  const [expectedHash, setExpectedHash] = useState('');
  const [computedHash, setComputedHash] = useState<string | null>(null);
  const [hashedLabel, setHashedLabel] = useState<string>('');
  const [confirmWipe, setConfirmWipe] = useState(false);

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
    const buffer = await file.arrayBuffer();
    const digest = await computeSha256Hex(buffer);
    setComputedHash(digest);
    setHashedLabel(`${file.name} (${(file.size / 1024).toFixed(1)} KB)`);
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
    <div className="h-full overflow-y-auto bg-[#050507] px-4 py-6 pb-14 lg:px-8">
      <div className="mx-auto max-w-5xl space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#1f1419] pb-4">
          <div>
            <p className="font-mono text-xs text-[#60a5fa]">
              Web Crypto AES-256-GCM · PBKDF2-SHA256 · Encrypted Offline RAG Vault
            </p>
            <h1 className="mt-1 font-display text-2xl font-bold text-white">
              Security &amp; Encryption Vault
            </h1>
          </div>

          <button
            type="button"
            onClick={onLockVaultNow}
            disabled={!hasPasscode}
            className="vibex-glow-red inline-flex items-center gap-2 rounded-lg bg-[#ff1744] px-4 py-2 text-xs font-semibold text-[#050507] transition-colors hover:bg-[#ff335a] disabled:cursor-not-allowed disabled:opacity-40 disabled:shadow-none"
          >
            <Lock className="h-3.5 w-3.5" />
            <span>Lock Vault Now</span>
          </button>
        </div>

        {/* Cryptographic Passcode Vault & Runtime Guards */}
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <section className="rounded-xl border border-[#22151a] bg-[#0b0b10] p-5 lg:col-span-6">
            <div className="flex items-center gap-2.5">
              <KeyRound className="h-4 w-4 text-[#ff1744]" />
              <h2 className="font-display text-base font-semibold text-white">
                AES-256-GCM Passcode Protection
              </h2>
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-[#98a0b0]">
              Encrypt all {sessionCount} chat session{sessionCount === 1 ? '' : 's'} and custom RAG
              documents at rest using 256-bit AES-GCM with a random 128-bit salt and 96-bit IV.
            </p>

            <form onSubmit={handleSavePasscode} className="mt-4 space-y-3">
              <div>
                <label htmlFor="vault-new-passcode" className="mb-1 block text-xs text-[#cfd5e2]">
                  {hasPasscode ? 'New Vault Passcode' : 'Set Vault Passcode'}
                </label>
                <input
                  id="vault-new-passcode"
                  type="password"
                  value={newPasscode}
                  onChange={(e) => setNewPasscode(e.target.value)}
                  placeholder="Minimum 4 characters"
                  className="w-full rounded-lg border border-[#261820] bg-[#07070a] px-3 py-2 text-sm text-white placeholder-[#687082] outline-none focus:border-[#ff1744]"
                />
              </div>

              <div>
                <label htmlFor="vault-confirm-passcode" className="mb-1 block text-xs text-[#cfd5e2]">
                  Confirm Passcode
                </label>
                <input
                  id="vault-confirm-passcode"
                  type="password"
                  value={confirmPasscode}
                  onChange={(e) => setConfirmPasscode(e.target.value)}
                  placeholder="Re-enter passcode"
                  className="w-full rounded-lg border border-[#261820] bg-[#07070a] px-3 py-2 text-sm text-white placeholder-[#687082] outline-none focus:border-[#ff1744]"
                />
              </div>

              {passcodeMsg && (
                <div
                  role={passcodeMsg.type === 'err' ? 'alert' : 'status'}
                  className={`flex items-start gap-2 rounded-lg border px-3 py-2 text-xs ${
                    passcodeMsg.type === 'ok'
                      ? 'border-[#2979ff]/45 bg-[#071224] text-[#93c5fd]'
                      : 'border-[#ff1744]/50 bg-[#1a090d] text-[#ff8a9e]'
                  }`}
                >
                  {passcodeMsg.type === 'ok' ? (
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#60a5fa]" />
                  ) : (
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#ff1744]" />
                  )}
                  <span>{passcodeMsg.text}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={isSavingPasscode}
                className="w-full rounded-lg border border-[#ff1744]/60 bg-[#1a090e] px-4 py-2 text-xs font-semibold text-[#ff6b81] transition-colors hover:bg-[#ff1744] hover:text-[#050507]"
              >
                {isSavingPasscode
                  ? 'Deriving Key & Encrypting...'
                  : hasPasscode
                    ? 'Rotate Passcode & Re-Encrypt'
                    : 'Enable AES-256 Vault Lock'}
              </button>
            </form>
          </section>

          <section className="flex flex-col justify-between gap-4 rounded-xl border border-[#22151a] bg-[#0b0b10] p-5 lg:col-span-6">
            <div className="space-y-4">
              <div className="flex items-center gap-2.5">
                <Shield className="h-4 w-4 text-[#60a5fa]" />
                <h2 className="font-display text-base font-semibold text-white">
                  Runtime Security Guards
                </h2>
              </div>

              <div className="flex items-start justify-between gap-4 border-b border-[#191620] pb-4">
                <div>
                  <div className="flex items-center gap-2 text-sm font-medium text-white">
                    <WifiOff className="h-4 w-4 text-[#60a5fa]" />
                    <span>Air-Gapped Network Lock</span>
                  </div>
                  <p className="mt-1 text-xs text-[#939bad]">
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
                      ? 'border-[#2979ff] bg-[#2979ff]/25'
                      : 'border-[#2d2430] bg-[#13131b]'
                  }`}
                >
                  <span
                    className={`inline-block h-4 w-4 rounded-full transition-transform ${
                      settings.airGappedEnforced
                        ? 'translate-x-5.5 bg-[#60a5fa]'
                        : 'translate-x-1 bg-[#757d8e]'
                    }`}
                  />
                </button>
              </div>

              <div className="flex items-start justify-between gap-4 border-b border-[#191620] pb-4">
                <div>
                  <div className="flex items-center gap-2 text-sm font-medium text-white">
                    <EyeOff className="h-4 w-4 text-[#ff4d6d]" />
                    <span>Anti-Shoulder Privacy Blur</span>
                  </div>
                  <p className="mt-1 text-xs text-[#939bad]">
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
                      ? 'border-[#ff1744] bg-[#ff1744]/25'
                      : 'border-[#2d2430] bg-[#13131b]'
                  }`}
                >
                  <span
                    className={`inline-block h-4 w-4 rounded-full transition-transform ${
                      settings.privacyBlurOnUnfocus
                        ? 'translate-x-5.5 bg-[#ff1744]'
                        : 'translate-x-1 bg-[#757d8e]'
                    }`}
                  />
                </button>
              </div>
            </div>

            <div className="rounded-lg border border-[#3a121b] bg-[#14070a] p-3.5">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <div className="text-xs font-semibold text-[#ff6b81]">Zero-Trace Memory Wipe</div>
                  <p className="mt-0.5 text-[11px] text-[#a88d94]">
                    Erases all encrypted chats, custom RAG notes, passcodes, and cryptographic salts.
                  </p>
                </div>
                {!confirmWipe ? (
                  <button
                    type="button"
                    onClick={() => setConfirmWipe(true)}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-[#ff1744]/60 px-3 py-1.5 text-xs font-semibold text-[#ff6b81] transition-colors hover:bg-[#ff1744] hover:text-[#050507]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Wipe Vault</span>
                  </button>
                ) : (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setConfirmWipe(false)}
                      className="rounded px-2.5 py-1 text-xs text-[#98a0b0] hover:text-white"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setConfirmWipe(false);
                        onWipeAllData();
                      }}
                      className="rounded-lg bg-[#ff1744] px-3 py-1.5 text-xs font-semibold text-[#050507]"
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
          className="rounded-xl border border-[#22151a] bg-[#0b0b10] p-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <BookOpen className="h-4 w-4 text-[#60a5fa]" />
              <h2 className="font-display text-base font-semibold text-white">
                Encrypted Offline RAG Knowledge Base
              </h2>
            </div>
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#2979ff]/55 bg-[#0a1a33] px-3 py-1.5 text-xs font-medium text-[#60a5fa] transition-colors hover:bg-[#2979ff] hover:text-white">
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
          <p className="mt-1 text-xs text-[#98a0b0]">
            Documents stored here are chunked for offline BM25 retrieval in Local Offline Mode and
            encrypted at rest with AES-256-GCM (mirroring the Android Room + SQLCipher{' '}
            <code className="font-mono text-[#d4dae6]">knowledge_chunks</code> pipeline).
          </p>

          <form onSubmit={handleAddRagNote} className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-12">
            <div className="md:col-span-5">
              <label htmlFor="rag-note-title" className="mb-1 block text-xs text-[#cfd5e2]">
                Knowledge Note Title
              </label>
              <input
                id="rag-note-title"
                data-testid="rag-note-title-input"
                type="text"
                value={ragTitle}
                onChange={(e) => setRagTitle(e.target.value)}
                placeholder="e.g., Stabilizer Codes Lecture Notes"
                className="w-full rounded-lg border border-[#261820] bg-[#07070a] px-3 py-2 text-xs text-white placeholder-[#687082] outline-none focus:border-[#2979ff]"
              />
            </div>
            <div className="md:col-span-3">
              <label htmlFor="rag-note-category" className="mb-1 block text-xs text-[#cfd5e2]">
                Category
              </label>
              <input
                id="rag-note-category"
                type="text"
                value={ragCategory}
                onChange={(e) => setRagCategory(e.target.value)}
                placeholder="QALR / VCAR / Quantum"
                className="w-full rounded-lg border border-[#261820] bg-[#07070a] px-3 py-2 text-xs text-white placeholder-[#687082] outline-none focus:border-[#2979ff]"
              />
            </div>
            <div className="flex items-end md:col-span-4">
              <button
                type="submit"
                data-testid="rag-add-note-btn"
                disabled={isSavingRag}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-[#ff1744]/60 bg-[#1a090e] px-3 py-2 text-xs font-semibold text-[#ff6b81] transition-colors hover:bg-[#ff1744] hover:text-[#050507] disabled:opacity-50"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>{isSavingRag ? 'Encrypting...' : 'Encrypt & Index Note'}</span>
              </button>
            </div>
            <div className="md:col-span-12">
              <label htmlFor="rag-note-content" className="mb-1 block text-xs text-[#cfd5e2]">
                Technical Content / Formulas
              </label>
              <textarea
                id="rag-note-content"
                data-testid="rag-note-content-input"
                rows={3}
                value={ragContent}
                onChange={(e) => setRagContent(e.target.value)}
                placeholder="Paste equations, QALR shortcuts, VCAR rules, quantum circuits, or cryptography notes for offline citation..."
                className="w-full resize-y rounded-lg border border-[#261820] bg-[#07070a] px-3 py-2 text-xs text-white placeholder-[#687082] outline-none focus:border-[#2979ff]"
              />
            </div>
          </form>

          {ragStatus && (
            <div
              role="status"
              data-testid="rag-status-message"
              className="mt-3 rounded-lg border border-[#2979ff]/45 bg-[#071224] px-3 py-2 text-xs text-[#93c5fd]"
            >
              {ragStatus}
            </div>
          )}

          <div
            data-testid="rag-documents-list"
            className="mt-4 divide-y divide-[#181620] rounded-lg border border-[#1d1720] bg-[#07070b]"
          >
            {ragDocuments.map((doc) => (
              <div
                key={doc.id}
                className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5 text-xs"
              >
                <div className="min-w-0 flex-1">
                  <div className="font-medium text-white">{doc.title}</div>
                  <div className="mt-0.5 font-mono text-[11px] text-[#8d96a8]">
                    {doc.category} · {doc.chunks.length} chunk{doc.chunks.length === 1 ? '' : 's'} ·{' '}
                    <span className="text-[#60a5fa]">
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
                    className="inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] text-[#ff6b81] transition-colors hover:bg-[#2a0c14] hover:text-white"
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
        <section className="rounded-xl border border-[#22151a] bg-[#0b0b10] p-5">
          <div className="flex items-center gap-2.5">
            <FileCheck2 className="h-4 w-4 text-[#60a5fa]" />
            <h2 className="font-display text-base font-semibold text-white">
              Local Model SHA-256 Integrity Verifier
            </h2>
          </div>
          <p className="mt-1 text-xs text-[#98a0b0]">
            Verify any local weights file (such as{' '}
            <code className="font-mono text-[#d4dae6]">gemma-4-E4B-it.litertlm</code>) or artifact
            before pushing it to your 8 GB RAM Android phone, then pin its hash directly into{' '}
            <code className="font-mono text-[#d4dae6]">VibexEngine.kt</code>.
          </p>

          <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
            <div>
              <label htmlFor="model-file-hash-input" className="mb-1 block text-xs text-[#cfd5e2]">
                Select File to Hash Locally
              </label>
              <input
                id="model-file-hash-input"
                type="file"
                onChange={handleFileHash}
                className="block w-full cursor-pointer rounded-lg border border-[#261820] bg-[#07070a] px-3 py-2 text-xs text-[#cfd5e2] file:mr-3 file:rounded file:border-0 file:bg-[#1e1015] file:px-2.5 file:py-1 file:text-xs file:font-medium file:text-[#ff6b81]"
              />
              <div className="mt-2.5 flex gap-2">
                <input
                  type="text"
                  value={shaInputText}
                  onChange={(e) => setShaInputText(e.target.value)}
                  placeholder="Or enter text to compute SHA-256..."
                  className="flex-1 rounded-lg border border-[#261820] bg-[#07070a] px-3 py-1.5 font-mono text-xs text-white placeholder-[#687082] outline-none focus:border-[#ff1744]"
                />
                <button
                  type="button"
                  onClick={handleTextHash}
                  className="rounded-lg border border-[#2b1d24] bg-[#13131b] px-3 py-1.5 text-xs font-medium text-white hover:border-[#2979ff]"
                >
                  Hash
                </button>
              </div>
            </div>

            <div>
              <label htmlFor="expected-sha-input" className="mb-1 block text-xs text-[#cfd5e2]">
                Expected Official SHA-256 (Optional Comparison)
              </label>
              <input
                id="expected-sha-input"
                type="text"
                value={expectedHash}
                onChange={(e) => setExpectedHash(e.target.value)}
                placeholder="Paste 64-char hex checksum to compare..."
                className="w-full rounded-lg border border-[#261820] bg-[#07070a] px-3 py-2 font-mono text-xs text-white placeholder-[#687082] outline-none focus:border-[#2979ff]"
              />
            </div>
          </div>

          {computedHash && (
            <div className="mt-4 rounded-lg border border-[#1d3557] bg-[#071224] p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-mono text-[#98a0b0]">Computed ({hashedLabel}):</span>
                {expectedHash.trim() && (
                  <span
                    className={`font-mono font-semibold ${
                      hashMatches ? 'text-[#60a5fa]' : 'text-[#ff4d6d]'
                    }`}
                  >
                    {hashMatches ? 'Verified Match' : 'Checksum Mismatch'}
                  </span>
                )}
              </div>
              <div className="mt-1.5 break-all font-mono text-xs text-[#60a5fa]">{computedHash}</div>
              <div className="mt-2.5">
                <button
                  type="button"
                  onClick={() => onPinSha256ToApk(computedHash)}
                  className="inline-flex items-center gap-1.5 rounded-md border border-[#2979ff]/55 bg-[#0a1a33] px-3 py-1.5 text-xs font-medium text-[#60a5fa] transition-colors hover:bg-[#2979ff] hover:text-white"
                >
                  <span>Pin SHA-256 into Android APK Project</span>
                </button>
              </div>
            </div>
          )}
        </section>

        {/* Encrypted Local Database Table Inspector */}
        <section className="rounded-xl border border-[#22151a] bg-[#0b0b10] p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <Database className="h-4 w-4 text-[#60a5fa]" />
              <h2 className="font-display text-base font-semibold text-white">
                Encrypted Local Database Records
              </h2>
            </div>
            <span className="font-mono text-xs tabular-nums text-[#60a5fa]">
              {rawRecords.length} AES-256-GCM row{rawRecords.length === 1 ? '' : 's'} at rest
            </span>
          </div>
          <p className="mt-1 text-xs text-[#98a0b0]">
            Live inspection of persisted session rows stored in IndexedDB (matching the Android Room
            + SQLCipher <code className="font-mono text-[#d4dae6]">chat_sessions</code> schema).
            Only authenticated AES-256-GCM ciphertext and random IVs are written to disk.
          </p>

          {rawRecords.length === 0 ? (
            <div className="mt-4 rounded-lg border border-[#1d1822] bg-[#07070b] p-4 text-xs text-[#8d96a8]">
              No encrypted session rows persisted yet. Send a prompt in Quantum Chat or click Save
              in the sidebar to write an AES-256-GCM encrypted record.
            </div>
          ) : (
            <div className="mt-4 overflow-x-auto rounded-lg border border-[#1d1720]">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-[#1f1722] bg-[#0e0e15] text-[#98a0b0]">
                    <th className="px-3 py-2 font-medium">Decrypted Title</th>
                    <th className="px-3 py-2 font-medium">Cipher</th>
                    <th className="px-3 py-2 font-medium">Stored Ciphertext (Base64 Preview)</th>
                    <th className="px-3 py-2 text-right font-medium">Msgs</th>
                    <th className="px-3 py-2 text-right font-medium">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#17141d] bg-[#07070b]">
                  {rawRecords.map((rec) => {
                    const matched = sessions.find((s) => s.id === rec.id);
                    return (
                      <tr key={rec.id} className="hover:bg-[#100c12]">
                        <td className="max-w-[200px] truncate px-3 py-2 font-medium text-white">
                          {matched?.title ?? rec.id}
                        </td>
                        <td className="px-3 py-2 font-mono text-[11px] text-[#60a5fa]">
                          {rec.envelope.algorithm}
                        </td>
                        <td className="max-w-[260px] truncate px-3 py-2 font-mono text-[11px] text-[#8f98ab]">
                          iv:{rec.envelope.ivB64.slice(0, 10)}… ct:
                          {rec.envelope.ciphertextB64.slice(0, 26)}…
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums text-[#cfd5e2]">
                          {rec.messageCount}
                        </td>
                        <td className="px-3 py-2 text-right">
                          <button
                            type="button"
                            onClick={() => onDeleteSession(rec.id)}
                            aria-label={`Delete encrypted record ${matched?.title ?? rec.id}`}
                            className="inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] text-[#ff6b81] transition-colors hover:bg-[#2a0c14] hover:text-white"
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
