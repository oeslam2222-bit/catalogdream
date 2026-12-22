import type { IncomingMessage, ServerResponse } from 'node:http';
import { handleImage } from '../src/server/handlers.ts';

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  await handleImage(req, res);
}
