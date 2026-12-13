import test from 'node:test';
import assert from 'node:assert/strict';
import type { ChatSession } from '../types';
import {
  clearEncryptedDatabase,
  deleteEncryptedRecordRaw,
  listAndDecryptSessions,
  listEncryptedRecordsRaw,
  saveEncryptedSession,
} from './encryptedSessionDb';

// Polyfill minimal localStorage for Node test environment
const memoryStore = new Map<string, string>();
(globalThis as unknown as { localStorage: Storage }).localStorage = {
  get length() {
    return memoryStore.size;
  },
  clear() {
    memoryStore.clear();
  },
  getItem(key: string) {
    return memoryStore.has(key) ? memoryStore.get(key)! : null;
  },
  key(index: number) {
    return Array.from(memoryStore.keys())[index] ?? null;
  },
  removeItem(key: string) {
    memoryStore.delete(key);
  },
  setItem(key: string, value: string) {
    memoryStore.set(key, value);
  },
};

test('encryptedSessionDb saves, lists, decrypts, and deletes sessions with AES-256-GCM at rest', async () => {
  await clearEncryptedDatabase();
  const key = 'quantum-vault-pass-2026';

  const sessionA: ChatSession = {
    id: 'sess-bell',
    title: 'Bell State Entanglement Proof',
    createdAt: 1000,
    updatedAt: 2000,
    messages: [
      { id: 'm1', role: 'user', content: 'Derive Bell state entropy', timestamp: 1500 },
      { id: 'm2', role: 'assistant', content: 'Entropy is 1.0000 bit', timestamp: 2000 },
    ],
  };

  const sessionB: ChatSession = {
    id: 'sess-grover',
    title: 'Grover Search Oracle',
    createdAt: 3000,
    updatedAt: 4000,
    messages: [{ id: 'm3', role: 'user', content: 'Grover 2 qubit search', timestamp: 4000 }],
  };

  await saveEncryptedSession(sessionA, key);
  await saveEncryptedSession(sessionB, key);

  // Verify raw records on disk are strictly encrypted ciphertext
  const raw = await listEncryptedRecordsRaw();
  assert.equal(raw.length, 2);
  assert.equal(raw[0].envelope.algorithm, 'AES-256-GCM');
  assert.ok(!JSON.stringify(raw).includes('Bell State Entanglement Proof'));
  assert.ok(!JSON.stringify(raw).includes('Grover 2 qubit search'));

  // Verify decrypted list ordering (most recently updated first)
  const { sessions } = await listAndDecryptSessions(key);
  assert.equal(sessions.length, 2);
  assert.equal(sessions[0].id, 'sess-grover');
  assert.equal(sessions[1].id, 'sess-bell');
  assert.equal(sessions[1].messages.length, 2);

  // Verify delete removes session cleanly
  await deleteEncryptedRecordRaw('sess-bell');
  const afterDelete = await listAndDecryptSessions(key);
  assert.equal(afterDelete.sessions.length, 1);
  assert.equal(afterDelete.sessions[0].id, 'sess-grover');
});
