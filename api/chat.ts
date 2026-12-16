import {
  handleChatRequest,
  type CompatibleRequest,
  type CompatibleResponse,
} from '../src/server/chatHandler.js';

export const config = {
  maxDuration: 60,
};

export default async function handler(
  req: CompatibleRequest,
  res: CompatibleResponse
): Promise<void> {
  try {
    await handleChatRequest(req, res);
  } catch (err: unknown) {
    const message =
      err instanceof Error && err.message
        ? err.message
        : 'Unexpected server error while processing chat request.';
    console.error('[Vibex /api/chat fatal]', err);
    if (!res.writableEnded) {
      if (!res.headersSent) {
        res.statusCode = 500;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(JSON.stringify({ error: message }));
      } else {
        res.write(`data: ${JSON.stringify({ type: 'error', error: message })}\n\n`);
        res.end();
      }
    }
  }
}
