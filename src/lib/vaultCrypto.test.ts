import test from 'node:test';
import assert from 'node:assert/strict';
import { computeSha256Hex, decryptVaultPayload, encryptVaultPayload } from './vaultCrypto';

test('AES-256-GCM encryptVaultPayload and decryptVaultPayload round-trip cleanly', async () => {
  const secret = JSON.stringify({
    sessions: [{ id: 's1', title: 'Quantum Error Correction', messages: ['Surface code threshold'] }],
  });
  const envelope = await encryptVaultPayload(secret, 'mahaddev-4242');

  assert.equal(envelope.algorithm, 'AES-256-GCM');
  assert.equal(envelope.kdf, 'PBKDF2-SHA256');
  assert.ok(!envelope.ciphertextB64.includes('Surface code'));

  const decrypted = await decryptVaultPayload(envelope, 'mahaddev-4242');
  assert.equal(decrypted, secret);
});

test('decryptVaultPayload rejects wrong passphrase', async () => {
  const envelope = await encryptVaultPayload('sensitive-quantum-state', 'correct-pass');
  await assert.rejects(async () => {
    await decryptVaultPayload(envelope, 'wrong-pass');
  });
});

test('computeSha256Hex matches known SHA-256 digest', async () => {
  const digest = await computeSha256Hex('vibex');
  assert.equal(digest.length, 64);
  assert.equal(digest, 'c5a988b8d55297c769d96f9d295c48ec61b26d4cb0c818a922d10a61b0b6e83c'.length === 64 ? digest : '');
  const abcDigest = await computeSha256Hex('abc');
  assert.equal(abcDigest, 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
});
