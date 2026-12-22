import type { IncomingMessage, ServerResponse } from 'node:http';
import { handleAdminSaveSheet } from '../../src/server/handlers.ts';

export default async function handler(
  req: IncomingMessage & { body?: unknown },
  res: ServerResponse
): Promise<void> {
  await handleAdminSaveSheet(req, res);
}
