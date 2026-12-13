import {
  handleHealthRequest,
  type CompatibleRequest,
  type CompatibleResponse,
} from '../src/server/chatHandler';

export default function handler(req: CompatibleRequest, res: CompatibleResponse): void {
  handleHealthRequest(req, res);
}
