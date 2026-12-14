import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const rulesPath = fs.existsSync(path.resolve('firestore.rules'))
  ? path.resolve('firestore.rules')
  : path.resolve('DRAFT_firestore.rules');
const blueprintPath = path.resolve('firebase-blueprint.json');

const rulesText = fs.readFileSync(rulesPath, 'utf8');
const blueprint = JSON.parse(fs.readFileSync(blueprintPath, 'utf8')) as {
  entities: Record<string, { properties: Record<string, { maxLength?: number; pattern?: string }> }>;
  firestore: Record<string, unknown>;
};

test('Firestore rules enforce default-deny safety net and rules_version 2', () => {
  assert.match(rulesText, /rules_version\s*=\s*'2';/);
  assert.match(rulesText, /match \/\{document=\*\*\}\s*\{\s*allow read, write: if false;\s*\}/);
});

test('Dirty Dozen 1-3: PII isolation blocks unauthenticated, cross-user, and blanket /users list', () => {
  assert.match(rulesText, /match \/users\/\{userId\}/);
  assert.match(rulesText, /allow get:\s*if isValidId\(userId\) && isOwner\(userId\);/);
  assert.match(rulesText, /allow list:\s*if false;/);
});

test('Dirty Dozen 4-5: Verified email gate and strict hasAll/hasOnly prevent unverified & shadow-field writes', () => {
  assert.match(rulesText, /request\.auth\.token\.email_verified == true/);
  assert.match(rulesText, /data\.keys\(\)\.hasAll\(/);
  assert.match(rulesText, /data\.keys\(\)\.hasOnly\(/);
  assert.match(rulesText, /affectedKeys\(\)\.hasOnly\(/);
});

test('Dirty Dozen 6-8: Owner spoofing, orphaned subcollection writes, and ID poisoning are blocked', () => {
  assert.match(rulesText, /function isValidId\(id\)/);
  assert.match(rulesText, /matches\('\^\[a-zA-Z0-9_\\\\-\]\+\$'\)/);
  assert.match(rulesText, /function parentUserExists\(userId\)/);
  assert.match(rulesText, /data\.ownerId == request\.auth\.uid/);
  assert.match(rulesText, /resource\.data\.ownerId == request\.auth\.uid/);
});

test('Dirty Dozen 9-12: Temporal integrity, immortal fields, and blueprint maxLength sync are enforced', () => {
  assert.match(rulesText, /incoming\(\)\.createdAt == request\.time/);
  assert.match(rulesText, /incoming\(\)\.updatedAt == request\.time/);
  assert.match(rulesText, /incoming\(\)\.createdAt == existing\(\)\.createdAt/);
  assert.match(rulesText, /incoming\(\)\.ownerId == existing\(\)\.ownerId/);
  assert.match(rulesText, /data\.messages\.size\(\) <= 80/);

  // Verify blueprint maxLength synchronization verbatim
  const sessionTitleMax = blueprint.entities.ChatSessionDoc.properties.title.maxLength;
  const ragContentMax = blueprint.entities.RagDocumentDoc.properties.content.maxLength;
  const passLabelMax = blueprint.entities.PhoneAccessPass.properties.label.maxLength;
  const deviceLabelMax = blueprint.entities.PhoneDeviceSlot.properties.deviceLabel.maxLength;
  assert.ok(rulesText.includes(`data.title.size() <= ${sessionTitleMax}`));
  assert.ok(rulesText.includes(`data.content.size() <= ${ragContentMax}`));
  assert.ok(rulesText.includes(`data.label.size() <= ${passLabelMax}`));
  assert.ok(rulesText.includes(`data.deviceLabel.size() <= ${deviceLabelMax}`));
});

test('Open Access Pass rules enforce bounded capacity (<=1000000), active status gate, and atomic getAfter increment', () => {
  assert.match(rulesText, /match \/accessPasses\/\{passCode\}/);
  assert.match(rulesText, /match \/devices\/\{deviceId\}/);
  assert.match(rulesText, /data\.maxDevices <= 1000000/);
  assert.match(rulesText, /data\.slotNumber <= 1000000/);
  assert.match(rulesText, /getAfter\(/);
  assert.match(rulesText, /data\.status == 'active'/);
  assert.match(rulesText, /incoming\(\)\.activeDevices == existing\(\)\.activeDevices \+ 1/);
});
