import type { IncomingMessage, ServerResponse } from 'http';
import { handleTranscribeRequest } from '../src/server/audioHandler';

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  return handleTranscribeRequest(req, res);
}
