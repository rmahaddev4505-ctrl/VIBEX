import type { ChatSession, KnowledgeDocument } from '../types';
import { chunkDocumentText } from './localRagEngine';
import {
  computeSha256Hex,
  decryptVaultPayload,
  encryptVaultPayload,
  type EncryptedEnvelope,
} from './vaultCrypto';

export interface EncryptedVaultBackupPayload {
  sessions: ChatSession[];
  knowledgeDocs: KnowledgeDocument[];
}

export interface EncryptedVaultBackupFile {
  app: 'Vibex';
  creator: 'Mahaddev';
  backupType: 'vibex-encrypted-vault';
  schemaVersion: 1;
  exportedAt: string;
  cipher: 'AES-256-GCM';
  kdf: 'PBKDF2-SHA256';
  passcodeProtected: boolean;
  counts: {
    sessions: number;
    messages: number;
    knowledgeDocs: number;
  };
  ciphertextSha256: string;
  envelope: EncryptedEnvelope;
}

export interface CreateEncryptedBackupInput {
  sessions: ChatSession[];
  knowledgeDocs: KnowledgeDocument[];
  passphrase: string;
  passcodeProtected: boolean;
  exportedAt?: number;
}

export interface CreateEncryptedBackupResult {
  backup: EncryptedVaultBackupFile;
  serializedJson: string;
}

export interface DecryptedVaultBackupResult {
  backup: EncryptedVaultBackupFile;
  sessions: ChatSession[];
  knowledgeDocs: KnowledgeDocument[];
}

function sanitizeSessionsForBackup(sessions: ChatSession[]): ChatSession[] {
  return sessions
    .filter((s) => s && typeof s.id === 'string' && Array.isArray(s.messages) && s.messages.length > 0)
    .map((s) => ({
      ...s,
      messages: s.messages.filter((m) => !m.isError),
    }))
    .filter((s) => s.messages.length > 0)
    .sort((a, b) => b.updatedAt - a.updatedAt);
}

function sanitizeKnowledgeDocsForBackup(docs: KnowledgeDocument[]): KnowledgeDocument[] {
  return docs
    .filter((d) => d && !d.builtIn && typeof d.id === 'string' && typeof d.content === 'string')
    .map((d) => ({
      ...d,
      builtIn: false,
      chunks:
        Array.isArray(d.chunks) && d.chunks.length > 0
          ? d.chunks
          : chunkDocumentText(d.content, 460, 80),
    }))
    .sort((a, b) => b.updatedAt - a.updatedAt);
}

/**
 * Encrypts all persisted chat sessions and custom knowledge base documents into a
 * portable AES-256-GCM JSON backup file with SHA-256 tamper verification.
 * Plaintext session contents and RAG documents never appear anywhere in the output JSON.
 */
export async function createEncryptedVaultBackup(
  input: CreateEncryptedBackupInput
): Promise<CreateEncryptedBackupResult> {
  const exportedAt = input.exportedAt ?? Date.now();
  const cleanSessions = sanitizeSessionsForBackup(input.sessions);
  const cleanDocs = sanitizeKnowledgeDocsForBackup(input.knowledgeDocs);

  const totalMessages = cleanSessions.reduce((sum, s) => sum + s.messages.length, 0);
  const payload: EncryptedVaultBackupPayload = {
    sessions: cleanSessions,
    knowledgeDocs: cleanDocs,
  };

  const envelope = await encryptVaultPayload(JSON.stringify(payload), input.passphrase);
  const ciphertextSha256 = await computeSha256Hex(envelope.ciphertextB64);

  const backup: EncryptedVaultBackupFile = {
    app: 'Vibex',
    creator: 'Mahaddev',
    backupType: 'vibex-encrypted-vault',
    schemaVersion: 1,
    exportedAt: new Date(exportedAt).toISOString(),
    cipher: 'AES-256-GCM',
    kdf: 'PBKDF2-SHA256',
    passcodeProtected: Boolean(input.passcodeProtected),
    counts: {
      sessions: cleanSessions.length,
      messages: totalMessages,
      knowledgeDocs: cleanDocs.length,
    },
    ciphertextSha256,
    envelope,
  };

  return {
    backup,
    serializedJson: JSON.stringify(backup, null, 2),
  };
}

function isValidEnvelope(value: unknown): value is EncryptedEnvelope {
  if (!value || typeof value !== 'object') return false;
  const env = value as Partial<EncryptedEnvelope>;
  return (
    env.version === 1 &&
    env.algorithm === 'AES-256-GCM' &&
    typeof env.saltB64 === 'string' &&
    env.saltB64.length > 0 &&
    typeof env.ivB64 === 'string' &&
    env.ivB64.length > 0 &&
    typeof env.ciphertextB64 === 'string' &&
    env.ciphertextB64.length > 0
  );
}

/**
 * Validates integrity (SHA-256) and decrypts a `.vibex-vault.json` backup file.
 * Accepts either a backup passphrase or the device's active vault key.
 */
export async function parseAndDecryptVaultBackup(
  rawJsonText: string,
  passphrase: string
): Promise<DecryptedVaultBackupResult> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJsonText);
  } catch {
    throw new Error('Invalid backup file: expected valid JSON.');
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Invalid encrypted vault backup structure.');
  }

  const backup = parsed as Partial<EncryptedVaultBackupFile>;
  if (backup.backupType !== 'vibex-encrypted-vault' || backup.schemaVersion !== 1) {
    throw new Error('Unsupported file format: select a Vibex encrypted vault backup (.json).');
  }

  if (!isValidEnvelope(backup.envelope) || typeof backup.ciphertextSha256 !== 'string') {
    throw new Error('Backup file is missing required AES-256-GCM envelope fields.');
  }

  const expectedDigest = await computeSha256Hex(backup.envelope.ciphertextB64);
  if (expectedDigest.toLowerCase() !== backup.ciphertextSha256.toLowerCase()) {
    throw new Error('Backup integrity check failed: SHA-256 ciphertext digest mismatch.');
  }

  let decryptedJson: string;
  try {
    decryptedJson = await decryptVaultPayload(backup.envelope, passphrase);
  } catch {
    throw new Error('Incorrect backup passphrase or wrong device key for this encrypted backup.');
  }

  let payload: unknown;
  try {
    payload = JSON.parse(decryptedJson);
  } catch {
    throw new Error('Decrypted backup payload is corrupted.');
  }

  const rec = payload as Partial<EncryptedVaultBackupPayload>;
  const rawSessions = Array.isArray(rec.sessions) ? rec.sessions : [];
  const rawDocs = Array.isArray(rec.knowledgeDocs) ? rec.knowledgeDocs : [];

  const sessions = rawSessions.filter(
    (s): s is ChatSession =>
      Boolean(s) &&
      typeof s.id === 'string' &&
      typeof s.title === 'string' &&
      Array.isArray(s.messages)
  );

  const knowledgeDocs = sanitizeKnowledgeDocsForBackup(rawDocs);

  return {
    backup: backup as EncryptedVaultBackupFile,
    sessions,
    knowledgeDocs,
  };
}
