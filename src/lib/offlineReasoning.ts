export interface ParsedThinkingStream {
  thinkingTrace: string;
  answerText: string;
  isThinking: boolean;
}

/**
 * Splits streaming output from local reasoning models (e.g. DeepSeek-R1)
 * that emit `<think>...</think>` chain-of-thought blocks before the final answer.
 */
export function splitThinkingStream(rawText: string): ParsedThinkingStream {
  if (!rawText) {
    return { thinkingTrace: '', answerText: '', isThinking: false };
  }

  const lower = rawText.toLowerCase();
  const openIdx = lower.indexOf('<think>');
  const closeIdx = lower.indexOf('</think>');

  // Case 1: Model emitted closing </think> without opening <think> (common when chat template injects <think>)
  if (openIdx === -1 && closeIdx !== -1) {
    const thinkingTrace = rawText.slice(0, closeIdx).trim();
    const answerText = rawText.slice(closeIdx + '</think>'.length).trimStart();
    return {
      thinkingTrace,
      answerText,
      isThinking: false,
    };
  }

  // Case 2: No thinking tags present at all
  if (openIdx === -1) {
    return {
      thinkingTrace: '',
      answerText: rawText,
      isThinking: false,
    };
  }

  // Case 3: Opening <think> found, waiting for </think>
  const afterOpenStart = openIdx + '<think>'.length;
  const matchingCloseIdx = lower.indexOf('</think>', afterOpenStart);

  if (matchingCloseIdx === -1) {
    const prefix = rawText.slice(0, openIdx).trim();
    const thinkingTrace = rawText.slice(afterOpenStart).trimStart();
    return {
      thinkingTrace,
      answerText: prefix,
      isThinking: true,
    };
  }

  // Case 4: Complete <think>...</think> block followed by answer (handles multiple blocks cleanly)
  const thoughtParts: string[] = [];
  let answer = '';
  let cursor = 0;

  while (cursor < rawText.length) {
    const nextOpen = lower.indexOf('<think>', cursor);
    if (nextOpen === -1) {
      answer += rawText.slice(cursor);
      break;
    }
    answer += rawText.slice(cursor, nextOpen);
    const bodyStart = nextOpen + '<think>'.length;
    const nextClose = lower.indexOf('</think>', bodyStart);
    if (nextClose === -1) {
      thoughtParts.push(rawText.slice(bodyStart).trim());
      return {
        thinkingTrace: thoughtParts.filter(Boolean).join('\n\n'),
        answerText: answer.trim(),
        isThinking: true,
      };
    }
    thoughtParts.push(rawText.slice(bodyStart, nextClose).trim());
    cursor = nextClose + '</think>'.length;
  }

  return {
    thinkingTrace: thoughtParts.filter(Boolean).join('\n\n'),
    answerText: answer.trimStart(),
    isThinking: false,
  };
}

export type QuantizationDtype = 'q4f16' | 'q4' | 'fp16';

/**
 * Returns an ordered, deduplicated list of ONNX quantization dtypes to try
 * for a given hardware backend, gracefully falling back if a repo lacks q4f16 or q4.
 */
export function getRecommendedDtypes(
  device: 'webgpu' | 'wasm',
  preferredWebGpuDtype: QuantizationDtype = 'q4f16',
  preferredWasmDtype: QuantizationDtype = 'q4'
): QuantizationDtype[] {
  const ordered: QuantizationDtype[] =
    device === 'webgpu'
      ? [preferredWebGpuDtype, 'q4f16', 'q4']
      : [preferredWasmDtype, 'q4', 'q4f16'];

  const deduped: QuantizationDtype[] = [];
  for (const dt of ordered) {
    if (!deduped.includes(dt)) {
      deduped.push(dt);
    }
  }
  return deduped;
}

export type InstallPlatform = 'ios' | 'android' | 'desktop';

/**
 * Pure platform detector used to show exact, beginner-friendly install steps
 * for the user's current phone or computer.
 */
export function detectInstallPlatform(userAgent: string): InstallPlatform {
  const ua = (userAgent || '').toLowerCase();
  if (/iphone|ipad|ipod/.test(ua)) return 'ios';
  if (/android/.test(ua)) return 'android';
  return 'desktop';
}

/**
 * Returns true when an online cloud chat failure should seamlessly fall back
 * to Vibex's local/offline engine rather than showing a dead-end error card.
 * Never triggers fallback on intentional user cancellation (AbortError).
 */
export function shouldAutoFallbackToOffline(err: unknown, isOnline: boolean): boolean {
  if (err instanceof DOMException && err.name === 'AbortError') {
    return false;
  }
  if (err && typeof err === 'object' && 'name' in err && (err as { name?: string }).name === 'AbortError') {
    return false;
  }
  if (!isOnline) {
    return true;
  }
  const msg = (err instanceof Error ? err.message : String(err || '')).toLowerCase();
  return (
    msg.includes('failed to fetch') ||
    msg.includes('networkerror') ||
    msg.includes('network request failed') ||
    msg.includes('load failed') ||
    msg.includes('internet') ||
    msg.includes('offline') ||
    msg.includes('econnrefused') ||
    msg.includes('timed out') ||
    msg.includes('timeout') ||
    msg.includes('502') ||
    msg.includes('503') ||
    msg.includes('504') ||
    msg.includes('429') ||
    msg.includes('high demand') ||
    msg.includes('overloaded') ||
    msg.includes('temporarily unavailable') ||
    msg.includes('resource exhausted') ||
    msg.includes('try again later') ||
    msg.includes('service unavailable') ||
    msg.includes('returned a web page instead of a json')
  );
}

/**
 * Picks which local model ID should handle an automatic offline fallback:
 * prioritizes whatever local model is already loaded in memory, otherwise
 * returns the user's preferred offline model choice.
 */
export function resolveAutoFallbackOfflineModel<T extends string>(
  loadedChoiceId: T | null,
  preferredOfflineChoice: T
): T {
  return loadedChoiceId ?? preferredOfflineChoice;
}

/**
 * Prevents masking genuine online API/quota/timeout errors with a generic
 * "No saved offline answer" placeholder when no local model or exact solver is ready.
 */
export function canAutoFallbackToLocal(
  err: unknown,
  isOnline: boolean,
  hasLoadedLocalModel: boolean,
  hasDeterministicSolution: boolean
): boolean {
  if (!shouldAutoFallbackToOffline(err, isOnline)) {
    return false;
  }
  return !isOnline || hasLoadedLocalModel || hasDeterministicSolution;
}


