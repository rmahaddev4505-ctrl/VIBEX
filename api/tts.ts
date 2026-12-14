import type { IncomingMessage, ServerResponse } from 'http';
import { handleTtsRequest } from '../src/server/audioHandler';

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  return handleTtsRequest(req, res);
}
