import assert from 'node:assert/strict';
import test from 'node:test';
import type { ChatSession, KnowledgeDocument } from '../types';
import { createEncryptedVaultBackup, parseAndDecryptVaultBackup } from './encryptedBackup';
import { chunkDocumentText } from './localRagEngine';

const SAMPLE_SESSIONS: ChatSession[] = [
  {
    id: 'sess-alpha',
    title: 'Quantum Bell State Proof',
    pinned: true,
    createdAt: 1730000000000,
    updatedAt: 1730000100000,
    messages: [
      {
        id: 'm1',
        role: 'user',
        content: 'SECRET_PROMPT_PHRASE: Verify CHSH Tsirelson bound 2*sqrt(2).',
        timestamp: 1730000010000,
      },
      {
        id: 'm2',
        role: 'assistant',
        content: 'SECRET_ANSWER_PHRASE: Maximum quantum violation is 2*sqrt(2) ≈ 2.8284.',
        timestamp: 1730000020000,
        modelLabel: 'Gemini 4 Hydrogen',
      },
      {
        id: 'm3',
        role: 'assistant',
        content: 'Transient failure should not be backed up.',
        timestamp: 1730000030000,
        isError: true,
      },
    ],
  },
  {
    id: 'sess-empty',
    title: 'New chat',
    createdAt: 1730000200000,
    updatedAt: 1730000200000,
    messages: [],
  },
];

const SAMPLE_DOCS: KnowledgeDocument[] = [
  {
    id: 'rag-custom-1',
    title: 'SECRET_DOC_TITLE: Stabilizer Notes',
    category: 'Quantum Error Correction',
    content: 'SECRET_RAG_CONTENT: [[7,1,3]] Steane code corrects arbitrary single-qubit errors.',
    chunks: chunkDocumentText('SECRET_RAG_CONTENT: [[7,1,3]] Steane code corrects arbitrary single-qubit errors.'),
    createdAt: 1730000000000,
    updatedAt: 1730000050000,
    builtIn: false,
  },
  {
    id: 'builtin-pack',
    title: 'Built-In Quantum Pack',
    category: 'Built-In',
    content: 'Built-in pack should not be exported.',
    chunks: ['Built-in pack should not be exported.'],
    createdAt: 1730000000000,
    updatedAt: 1730000000000,
    builtIn: true,
  },
];

test('createEncryptedVaultBackup encrypts sessions & custom RAG docs with zero plaintext leakage', async () => {
  const { backup, serializedJson } = await createEncryptedVaultBackup({
    sessions: SAMPLE_SESSIONS,
    knowledgeDocs: SAMPLE_DOCS,
    passphrase: 'strong-backup-passphrase',
    passcodeProtected: true,
    exportedAt: 1730000500000,
  });

  assert.equal(backup.app, 'Vibex');
  assert.equal(backup.creator, 'Mahaddev');
  assert.equal(backup.backupType, 'vibex-encrypted-vault');
  assert.equal(backup.cipher, 'AES-256-GCM');
  assert.equal(backup.kdf, 'PBKDF2-SHA256');
  assert.equal(backup.passcodeProtected, true);
  assert.deepEqual(backup.counts, {
    sessions: 1,
    messages: 2,
    knowledgeDocs: 1,
  });
  assert.match(backup.ciphertextSha256, /^[a-f0-9]{64}$/);

  // Guarantee zero plaintext leaks in exported JSON
  assert.equal(serializedJson.includes('SECRET_PROMPT_PHRASE'), false);
  assert.equal(serializedJson.includes('SECRET_ANSWER_PHRASE'), false);
  assert.equal(serializedJson.includes('SECRET_DOC_TITLE'), false);
  assert.equal(serializedJson.includes('SECRET_RAG_CONTENT'), false);
  assert.equal(serializedJson.includes('Quantum Bell State Proof'), false);

  // Round-trip decryption restores exact filtered sessions & custom RAG docs
  const restored = await parseAndDecryptVaultBackup(serializedJson, 'strong-backup-passphrase');
  assert.equal(restored.sessions.length, 1);
  assert.equal(restored.sessions[0].id, 'sess-alpha');
  assert.equal(restored.sessions[0].messages.length, 2);
  assert.equal(restored.knowledgeDocs.length, 1);
  assert.equal(restored.knowledgeDocs[0].id, 'rag-custom-1');
  assert.match(restored.knowledgeDocs[0].content, /Steane code/);
});

test('parseAndDecryptVaultBackup rejects wrong passphrase and tampered ciphertext', async () => {
  const { backup, serializedJson } = await createEncryptedVaultBackup({
    sessions: SAMPLE_SESSIONS,
    knowledgeDocs: SAMPLE_DOCS,
    passphrase: 'correct-password',
    passcodeProtected: false,
  });

  await assert.rejects(
    () => parseAndDecryptVaultBackup(serializedJson, 'wrong-password'),
    /Incorrect backup passphrase/i
  );

  // Tamper ciphertext without updating SHA-256 digest
  const tampered = {
    ...backup,
    envelope: {
      ...backup.envelope,
      ciphertextB64: 'AAAA' + backup.envelope.ciphertextB64.slice(4),
    },
  };
  await assert.rejects(
    () => parseAndDecryptVaultBackup(JSON.stringify(tampered), 'correct-password'),
    /integrity check failed/i
  );
});
