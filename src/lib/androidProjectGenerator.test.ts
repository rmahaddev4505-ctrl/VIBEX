import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_ANDROID_BUILD_CONFIG,
  generateAndroidProjectFiles,
} from './androidProjectGenerator';

test('Android project includes Room + SQLCipher + AES-256-GCM encrypted session repository', () => {
  const files = generateAndroidProjectFiles({
    ...DEFAULT_ANDROID_BUILD_CONFIG,
    airGapped: true,
    expectedSha256: 'deadbeef1234',
  });

  const manifest = files.find((f) => f.path.endsWith('AndroidManifest.xml'));
  const mainActivity = files.find((f) => f.path.endsWith('MainActivity.kt'));
  const engine = files.find((f) => f.path.endsWith('VibexEngine.kt'));
  const security = files.find((f) => f.path.endsWith('SecurityManager.kt'));
  const entities = files.find((f) => f.path.endsWith('ChatDatabaseEntities.kt'));
  const dao = files.find((f) => f.path.endsWith('ChatDao.kt'));
  const db = files.find((f) => f.path.endsWith('VibexDatabase.kt'));
  const repo = files.find((f) => f.path.endsWith('ChatRepository.kt'));
  const gradle = files.find((f) => f.path === 'app/build.gradle.kts');

  assert.ok(manifest && mainActivity && engine && security && entities && dao && db && repo && gradle);
  assert.ok(!manifest.content.includes('android.permission.INTERNET'));
  assert.ok(manifest.content.includes('android:allowBackup="false"'));
  assert.ok(mainActivity.content.includes('Vibex - created by Mahaddev'));
  assert.ok(mainActivity.content.includes('FLAG_SECURE'));
  assert.ok(mainActivity.content.includes('repository.saveSession'));
  assert.ok(mainActivity.content.includes('repository.deleteSession'));
  assert.ok(engine.content.includes('"deadbeef1234"'));
  assert.ok(security.content.includes('AES/GCM/NoPadding'));
  assert.ok(security.content.includes('getOrCreateDatabasePassphrase'));
  assert.ok(entities.content.includes('tableName = "chat_sessions"'));
  assert.ok(entities.content.includes('ForeignKey.CASCADE'));
  assert.ok(dao.content.includes('deleteSessionById'));
  assert.ok(db.content.includes('SupportOpenHelperFactory'));
  assert.ok(repo.content.includes('SecurityManager.encryptText'));
  assert.ok(repo.content.includes('SecurityManager.decryptText'));
  assert.ok(gradle.content.includes('sqlcipher-android'));
  assert.ok(gradle.content.includes('room-runtime'));

  const modelRegistry = files.find((f) => f.path.endsWith('ModelRegistry.kt'));
  const localRag = files.find((f) => f.path.endsWith('LocalRagEngine.kt'));
  const localApi = files.find((f) => f.path === 'vibex-local-api.json');
  assert.ok(modelRegistry && localRag && localApi);
  assert.ok(modelRegistry.content.includes('gemma-4-E4B-it.litertlm'));
  assert.ok(modelRegistry.content.includes('phi-4-mini-reasoning.litertlm'));
  assert.ok(modelRegistry.content.includes('gemma-4-E2B-it.litertlm'));
  assert.ok(modelRegistry.content.includes('ActivityManager.MemoryInfo'));
  assert.ok(localRag.content.includes('retrieveTopPassages'));
  assert.ok(localRag.content.includes('buildGroundedPrompt'));
  assert.ok(entities.content.includes('tableName = "knowledge_chunks"'));
  assert.ok(engine.content.includes('loadModel'));
  assert.ok(mainActivity.content.includes('ElectricBlue'));
  assert.ok(!mainActivity.content.includes('0xFF00E676'));
  assert.ok(!mainActivity.content.includes('CyberGreen'));
  assert.ok(mainActivity.content.includes('hyperFocusMode'));
  assert.ok(mainActivity.content.includes('Ask anything'));
  assert.ok(localApi.content.includes('gemma-4-E4B-it.litertlm'));
  assert.ok(localApi.content.includes('QALR'));
});

test('Hybrid mode includes INTERNET permission when airGapped is false', () => {
  const files = generateAndroidProjectFiles({
    ...DEFAULT_ANDROID_BUILD_CONFIG,
    airGapped: false,
    packageName: 'org.quantum.vibexpro',
  });

  const manifest = files.find((f) => f.path.endsWith('AndroidManifest.xml'));
  const repo = files.find((f) => f.path.includes('org/quantum/vibexpro/data/ChatRepository.kt'));

  assert.ok(manifest && repo);
  assert.ok(manifest.content.includes('android.permission.INTERNET'));
});
