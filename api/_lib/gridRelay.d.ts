import type { IncomingMessage, ServerResponse } from 'node:http';

export type GridRelayResult =
  | { ok: true; payload: Buffer }
  | { ok: false; status: number; error: string };

export declare function applyApiCorsHeaders(
  req: IncomingMessage,
  res: ServerResponse
): void;

export declare function fetchGridSubset(
  dataset: string,
  rawQuery: string
): Promise<GridRelayResult>;
