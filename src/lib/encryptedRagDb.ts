import type { KnowledgeDocument } from '../types';
import {
  decryptVaultPayload,
  encryptVaultPayload,
  type EncryptedEnvelope,
} from './vaultCrypto';

export interface StoredEncryptedRagRecord {
  id: string;
  updatedAt: number;
  chunkCount: number;
  envelope: EncryptedEnvelope;
}

const RAG_DB_NAME = 'vibex_encrypted_rag_v1';
const RAG_STORE_NAME = 'encrypted_knowledge_docs';
const RAG_FALLBACK_KEY = 'vibex_encrypted_rag_table_v1';

function hasIndexedDb(): boolean {
  return typeof indexedDB !== 'undefined';
}

function openRagDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(RAG_DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(RAG_STORE_NAME)) {
        const store = db.createObjectStore(RAG_STORE_NAME, { keyPath: 'id' });
        store.createIndex('updatedAt', 'updatedAt', { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Failed to open encrypted RAG DB'));
  });
}

function readFallbackRagRecords(): StoredEncryptedRagRecord[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(RAG_FALLBACK_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function listEncryptedRagRecordsRaw(): Promise<StoredEncryptedRagRecord[]> {
  if (hasIndexedDb()) {
    const db = await openRagDb();
    try {
      const records = await new Promise<StoredEncryptedRagRecord[]>((resolve, reject) => {
        const tx = db.transaction(RAG_STORE_NAME, 'readonly');
        const req = tx.objectStore(RAG_STORE_NAME).getAll();
        req.onsuccess = () => resolve((req.result as StoredEncryptedRagRecord[]) || []);
        req.onerror = () => reject(req.error ?? new Error('RAG DB read failed'));
      });
      return records.sort((a, b) => b.updatedAt - a.updatedAt);
    } finally {
      db.close();
    }
  }
  return readFallbackRagRecords().sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function saveEncryptedRagDocument(
  doc: KnowledgeDocument,
  passphrase: string
): Promise<StoredEncryptedRagRecord> {
  const envelope = await encryptVaultPayload(JSON.stringify(doc), passphrase);
  const record: StoredEncryptedRagRecord = {
    id: doc.id,
    updatedAt: doc.updatedAt,
    chunkCount: doc.chunks.length,
    envelope,
  };

  if (hasIndexedDb()) {
    const db = await openRagDb();
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(RAG_STORE_NAME, 'readwrite');
        tx.objectStore(RAG_STORE_NAME).put(record);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error ?? new Error('RAG DB write failed'));
      });
      return record;
    } finally {
      db.close();
    }
  }

  if (typeof localStorage !== 'undefined') {
    const existing = readFallbackRagRecords().filter((r) => r.id !== doc.id);
    existing.push(record);
    localStorage.setItem(RAG_FALLBACK_KEY, JSON.stringify(existing));
  }
  return record;
}

export async function listAndDecryptRagDocuments(passphrase: string): Promise<{
  documents: KnowledgeDocument[];
  rawRecords: StoredEncryptedRagRecord[];
}> {
  const rawRecords = await listEncryptedRagRecordsRaw();
  const documents: KnowledgeDocument[] = [];
  for (const rec of rawRecords) {
    const plain = await decryptVaultPayload(rec.envelope, passphrase);
    documents.push(JSON.parse(plain) as KnowledgeDocument);
  }
  documents.sort((a, b) => b.updatedAt - a.updatedAt);
  return { documents, rawRecords };
}

export async function deleteEncryptedRagDocument(docId: string): Promise<void> {
  if (hasIndexedDb()) {
    const db = await openRagDb();
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(RAG_STORE_NAME, 'readwrite');
        tx.objectStore(RAG_STORE_NAME).delete(docId);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error ?? new Error('RAG DB delete failed'));
      });
      return;
    } finally {
      db.close();
    }
  }
  if (typeof localStorage !== 'undefined') {
    const filtered = readFallbackRagRecords().filter((r) => r.id !== docId);
    localStorage.setItem(RAG_FALLBACK_KEY, JSON.stringify(filtered));
  }
}

export async function reencryptAllRagDocuments(
  docs: KnowledgeDocument[],
  newPassphrase: string
): Promise<StoredEncryptedRagRecord[]> {
  const out: StoredEncryptedRagRecord[] = [];
  for (const d of docs) {
    if (!d.builtIn) {
      out.push(await saveEncryptedRagDocument(d, newPassphrase));
    }
  }
  return out;
}

export async function clearEncryptedRagDatabase(): Promise<void> {
  if (hasIndexedDb()) {
    const db = await openRagDb();
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(RAG_STORE_NAME, 'readwrite');
        tx.objectStore(RAG_STORE_NAME).clear();
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error ?? new Error('RAG DB clear failed'));
      });
    } finally {
      db.close();
    }
  }
  if (typeof localStorage !== 'undefined') {
    localStorage.removeItem(RAG_FALLBACK_KEY);
  }
}
