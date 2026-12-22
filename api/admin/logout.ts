import type { IncomingMessage, ServerResponse } from 'node:http';
import { handleAdminLogout } from '../../src/server/handlers.ts';

export default function handler(req: IncomingMessage, res: ServerResponse): void {
  handleAdminLogout(req, res);
}
