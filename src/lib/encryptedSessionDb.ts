import type { ChatSession } from '../types';
import {
  decryptVaultPayload,
  encryptVaultPayload,
  type EncryptedEnvelope,
} from './vaultCrypto';

export interface StoredEncryptedSessionRecord {
  id: string;
  updatedAt: number;
  messageCount: number;
  envelope: EncryptedEnvelope;
}

const DB_NAME = 'vibex_sqlcipher_vault_v1';
const STORE_NAME = 'encrypted_chat_sessions';
const FALLBACK_STORAGE_KEY = 'vibex_encrypted_sessions_table_v1';
const DEVICE_KEY_STORAGE_KEY = 'vibex_device_keystore_seed_v1';

function hasIndexedDb(): boolean {
  return typeof indexedDB !== 'undefined';
}

function getOrCreateDeviceKey(storage?: Storage): string {
  const store = storage ?? (typeof localStorage !== 'undefined' ? localStorage : undefined);
  if (store) {
    const existing = store.getItem(DEVICE_KEY_STORAGE_KEY);
    if (existing && existing.length >= 32) {
      return existing;
    }
  }
  const bytes = new Uint8Array(32);
  globalThis.crypto.getRandomValues(bytes);
  const hex = Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  if (store) {
    store.setItem(DEVICE_KEY_STORAGE_KEY, hex);
  }
  return hex;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        store.createIndex('updatedAt', 'updatedAt', { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Failed to open encrypted session DB'));
  });
}

async function writeRecordRaw(record: StoredEncryptedSessionRecord): Promise<void> {
  if (hasIndexedDb()) {
    const db = await openDb();
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).put(record);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error ?? new Error('IndexedDB write failed'));
      });
      return;
    } finally {
      db.close();
    }
  }

  if (typeof localStorage !== 'undefined') {
    const existing = readAllFallbackRecords();
    const filtered = existing.filter((r) => r.id !== record.id);
    filtered.push(record);
    localStorage.setItem(FALLBACK_STORAGE_KEY, JSON.stringify(filtered));
  }
}

function readAllFallbackRecords(): StoredEncryptedSessionRecord[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(FALLBACK_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function listEncryptedRecordsRaw(): Promise<StoredEncryptedSessionRecord[]> {
  if (hasIndexedDb()) {
    const db = await openDb();
    try {
      const records = await new Promise<StoredEncryptedSessionRecord[]>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const req = tx.objectStore(STORE_NAME).getAll();
        req.onsuccess = () => resolve((req.result as StoredEncryptedSessionRecord[]) || []);
        req.onerror = () => reject(req.error ?? new Error('IndexedDB read failed'));
      });
      return records.sort((a, b) => b.updatedAt - a.updatedAt);
    } finally {
      db.close();
    }
  }
  return readAllFallbackRecords().sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function deleteEncryptedRecordRaw(sessionId: string): Promise<void> {
  if (hasIndexedDb()) {
    const db = await openDb();
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).delete(sessionId);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error ?? new Error('IndexedDB delete failed'));
      });
      return;
    } finally {
      db.close();
    }
  }
  if (typeof localStorage !== 'undefined') {
    const filtered = readAllFallbackRecords().filter((r) => r.id !== sessionId);
    localStorage.setItem(FALLBACK_STORAGE_KEY, JSON.stringify(filtered));
  }
}

export async function clearEncryptedDatabase(): Promise<void> {
  if (hasIndexedDb()) {
    const db = await openDb();
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).clear();
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error ?? new Error('IndexedDB clear failed'));
      });
    } finally {
      db.close();
    }
  }
  if (typeof localStorage !== 'undefined') {
    localStorage.removeItem(FALLBACK_STORAGE_KEY);
    localStorage.removeItem(DEVICE_KEY_STORAGE_KEY);
  }
}

/**
 * Pure encryption-at-rest session store supporting both user-passcode mode and
 * automatic local-keystore AES-256-GCM encryption.
 */
export function resolveActiveCryptoKey(userPasscode: string | null): string {
  return userPasscode && userPasscode.length >= 4 ? userPasscode : getOrCreateDeviceKey();
}

export async function saveEncryptedSession(
  session: ChatSession,
  passphrase: string
): Promise<StoredEncryptedSessionRecord> {
  const serialized = JSON.stringify(session);
  const envelope = await encryptVaultPayload(serialized, passphrase);
  const record: StoredEncryptedSessionRecord = {
    id: session.id,
    updatedAt: session.updatedAt,
    messageCount: session.messages.length,
    envelope,
  };
  await writeRecordRaw(record);
  return record;
}

export async function listAndDecryptSessions(passphrase: string): Promise<{
  sessions: ChatSession[];
  rawRecords: StoredEncryptedSessionRecord[];
}> {
  const rawRecords = await listEncryptedRecordsRaw();
  const sessions: ChatSession[] = [];

  for (const rec of rawRecords) {
    const plain = await decryptVaultPayload(rec.envelope, passphrase);
    const parsed = JSON.parse(plain) as ChatSession;
    sessions.push(parsed);
  }

  sessions.sort((a, b) => b.updatedAt - a.updatedAt);
  return { sessions, rawRecords };
}

export async function reencryptAllSessions(
  sessions: ChatSession[],
  newPassphrase: string
): Promise<StoredEncryptedSessionRecord[]> {
  const records: StoredEncryptedSessionRecord[] = [];
  for (const session of sessions) {
    const rec = await saveEncryptedSession(session, newPassphrase);
    records.push(rec);
  }
  return records;
}
