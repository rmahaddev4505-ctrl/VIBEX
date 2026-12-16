import {
  handleTranscribeRequest,
  type CompatibleRequest,
  type CompatibleResponse,
} from '../src/server/audioHandler.js';

export default async function handler(
  req: CompatibleRequest,
  res: CompatibleResponse
): Promise<void> {
  try {
    await handleTranscribeRequest(req, res);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Transcription request failed unexpectedly.';
    console.error('[Vibex /api/transcribe fatal]', err);
    if (!res.writableEnded && !res.headersSent) {
      res.statusCode = 500;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(JSON.stringify({ error: message }));
    }
  }
}
