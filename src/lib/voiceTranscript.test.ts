import test from 'node:test';
import assert from 'node:assert/strict';
import {
  describeVoiceError,
  extractSpeechRecognitionSegments,
  formatRecordingDuration,
  mergeTranscriptWithBase,
  pickSupportedAudioMimeType,
} from './voiceTranscript';

test('extractSpeechRecognitionSegments separates final and interim spoken words cleanly', () => {
  const results = [
    { isFinal: true, length: 1, 0: { transcript: 'What is a quick dinner' } },
    { isFinal: true, length: 1, 0: { transcript: 'with eggs and rice' } },
    { isFinal: false, length: 1, 0: { transcript: 'tonight' } },
  ];

  const segments = extractSpeechRecognitionSegments(results);
  assert.equal(segments.finalText, 'What is a quick dinner with eggs and rice');
  assert.equal(segments.interimText, 'tonight');
});

test('mergeTranscriptWithBase preserves existing composer text with single spaces', () => {
  assert.equal(
    mergeTranscriptWithBase('Hey Vibex,', 'help me plan', 'a weekend trip'),
    'Hey Vibex, help me plan a weekend trip'
  );
  assert.equal(mergeTranscriptWithBase('', 'hello world', ''), 'hello world');
  assert.equal(mergeTranscriptWithBase('   ', '  ', 'testing live speech  '), 'testing live speech');
});

test('pickSupportedAudioMimeType selects best supported format with graceful fallback', () => {
  assert.equal(
    pickSupportedAudioMimeType((m) => m === 'audio/mp4'),
    'audio/mp4'
  );
  assert.equal(
    pickSupportedAudioMimeType((m) => m.startsWith('audio/webm')),
    'audio/webm;codecs=opus'
  );
  assert.equal(
    pickSupportedAudioMimeType(() => false),
    ''
  );
});

test('formatRecordingDuration formats seconds as M:SS', () => {
  assert.equal(formatRecordingDuration(0), '0:00');
  assert.equal(formatRecordingDuration(7), '0:07');
  assert.equal(formatRecordingDuration(65), '1:05');
  assert.equal(formatRecordingDuration(-3), '0:00');
});

test('describeVoiceError gives actionable messages and ignores user abort', () => {
  assert.match(describeVoiceError('not-allowed'), /microphone/i);
  assert.match(describeVoiceError('NotFoundError'), /no microphone/i);
  assert.equal(describeVoiceError('aborted'), '');
});
