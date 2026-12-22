import type { IncomingMessage, ServerResponse } from 'node:http';
import { handleAdminTestSheet } from '../../src/server/handlers.ts';

export default async function handler(
  req: IncomingMessage & { body?: unknown },
  res: ServerResponse
): Promise<void> {
  await handleAdminTestSheet(req, res);
}
