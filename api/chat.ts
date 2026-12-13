import {
  handleChatRequest,
  type CompatibleRequest,
  type CompatibleResponse,
} from '../src/server/chatHandler';

export const config = {
  maxDuration: 60,
};

export default async function handler(
  req: CompatibleRequest,
  res: CompatibleResponse
): Promise<void> {
  await handleChatRequest(req, res);
}
