import {
  handleHealthRequest,
  type CompatibleRequest,
  type CompatibleResponse,
} from '../src/server/chatHandler.js';

export default function handler(req: CompatibleRequest, res: CompatibleResponse): void {
  try {
    handleHealthRequest(req, res);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Health check failed.';
    if (!res.writableEnded && !res.headersSent) {
      res.statusCode = 500;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(JSON.stringify({ status: 'error', error: message }));
    }
  }
}
