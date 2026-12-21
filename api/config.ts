import type { IncomingMessage, ServerResponse } from 'node:http';
import { handleConfig } from '../src/server/handlers.ts';

export default function handler(req: IncomingMessage, res: ServerResponse): void {
  handleConfig(req, res, false);
}
