import type { IncomingMessage, ServerResponse } from 'node:http';
import { handleCatalogLookup } from '../../src/server/handlers.ts';

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  await handleCatalogLookup(req, res);
}
