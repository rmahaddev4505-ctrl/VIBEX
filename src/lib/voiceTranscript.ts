export interface SpeechResultAlternativeLike {
  transcript?: string;
}

export interface SpeechResultLike {
  isFinal?: boolean;
  length: number;
  [index: number]: SpeechResultAlternativeLike | undefined;
}

export interface SpeechSegments {
  finalText: string;
  interimText: string;
}

/**
 * Extracts finalized and live interim transcripts from a Web Speech API
 * `SpeechRecognitionResultList` without duplicating segments.
 */
export function extractSpeechRecognitionSegments(
  results: ArrayLike<SpeechResultLike> | null | undefined
): SpeechSegments {
  if (!results || results.length === 0) {
    return { finalText: '', interimText: '' };
  }

  const finalParts: string[] = [];
  const interimParts: string[] = [];

  for (let i = 0; i < results.length; i += 1) {
    const item = results[i];
    const transcript = item?.[0]?.transcript?.trim();
    if (!transcript) continue;
    if (item.isFinal) {
      finalParts.push(transcript);
    } else {
      interimParts.push(transcript);
    }
  }

  return {
    finalText: finalParts.join(' ').replace(/\s+/g, ' ').trim(),
    interimText: interimParts.join(' ').replace(/\s+/g, ' ').trim(),
  };
}

/**
 * Cleanly combines pre-existing composer text with newly dictated final + interim speech.
 */
export function mergeTranscriptWithBase(
  baseInput: string,
  finalText: string,
  interimText = ''
): string {
  const parts = [baseInput.trim(), finalText.trim(), interimText.trim()].filter(Boolean);
  return parts.join(' ').replace(/\s+/g, ' ').trim();
}

/**
 * Picks the best MediaRecorder audio MIME type supported by the current browser.
 */
export function pickSupportedAudioMimeType(
  isTypeSupported: (mime: string) => boolean
): string {
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus',
    'audio/ogg',
  ];
  for (const mime of candidates) {
    try {
      if (isTypeSupported(mime)) return mime;
    } catch {
      // ignore unsupported probe errors
    }
  }
  return '';
}

/**
 * Formats recording elapsed seconds as M:SS (e.g., 0:04, 1:15).
 */
export function formatRecordingDuration(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

/**
 * Converts browser SpeechRecognition / MediaDevices error codes into clear user messages.
 */
export function describeVoiceError(code: string): string {
  switch (code) {
    case 'not-allowed':
    case 'NotAllowedError':
    case 'PermissionDeniedError':
      return 'Microphone access was blocked. Allow microphone permission in your browser and tap the mic again.';
    case 'audio-capture':
    case 'NotFoundError':
    case 'DevicesNotFoundError':
      return 'No microphone was detected on this device. Connect a mic and try again.';
    case 'no-speech':
      return 'No speech detected. Speak clearly near your microphone and try again.';
    case 'network':
    case 'service-not-allowed':
      return 'Browser speech service was unavailable. Switching to Vibex cloud transcription.';
    case 'aborted':
      return '';
    default:
      return 'Voice input could not start. Check your microphone permission and try again.';
  }
}
