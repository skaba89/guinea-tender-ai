import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from './db';
import { resolveRequestSession } from './session-http';
import { readBoundedJson, RequestBodyError } from './bounded-json';
import { TenantForbiddenError } from './tenant-scope';

/** Thrown by a handler to answer with a chosen status; the message is shown to the caller. */
export class HttpError extends Error {
  constructor(readonly status: 400 | 403 | 404 | 409 | 413 | 415 | 422 | 429 | 502 | 503, message: string, readonly extra: Record<string, unknown> = {}) { super(message); }
}

// Prisma returns BigInt amounts, which JSON.stringify refuses. They are sent as
// strings so that no precision is lost in the browser.
export function reply(body: unknown, status = 200) {
  const text = JSON.stringify(body, (_key, item) => typeof item === 'bigint' ? item.toString() : item);
  return new NextResponse(text, { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
}

/** Same-origin check for every state-changing request. Fails closed when APP_ORIGIN is unset. */
export function assertSameOrigin(request: NextRequest) {
  const site = request.headers.get('sec-fetch-site');
  if (!process.env.APP_ORIGIN || request.headers.get('origin') !== process.env.APP_ORIGIN || (site !== null && site !== 'same-origin' && site !== 'none')) throw new HttpError(403, 'Forbidden');
}

export async function requireSession(request: NextRequest) {
  const session = await resolveRequestSession(db, request);
  if (!session) throw new UnauthorizedError();
  return session;
}
class UnauthorizedError extends Error {}

/** Maps the expected failures to a status. Anything else is a 500 without detail. */
export function failure(error: unknown) {
  if (error instanceof HttpError) return reply({ error: error.message, ...error.extra }, error.status);
  if (error instanceof UnauthorizedError) return reply({ error: 'Unauthorized' }, 401);
  if (error instanceof TenantForbiddenError) return reply({ error: 'Forbidden' }, 403);
  if (error instanceof RequestBodyError) return reply({ error: error.message }, error.status);
  console.error('Request failed:', error instanceof Error ? error.name : 'unknown');
  return reply({ error: 'Service unavailable' }, 500);
}

type Session = { userId: string; sessionId: string };

/** GET route: session, validated query string, then the handler. Authorize with withTenant inside it. */
export function readRoute<S extends z.ZodType>(schema: S, handler: (input: z.infer<S>, session: Session) => Promise<unknown>) {
  return async (request: NextRequest) => {
    try {
      const session = await requireSession(request);
      const parsed = schema.safeParse(Object.fromEntries(request.nextUrl.searchParams));
      if (!parsed.success) return reply({ error: 'Invalid request' }, 400);
      const result = await handler(parsed.data, session);
      return result instanceof NextResponse ? result : reply(result);
    } catch (error) { return failure(error); }
  };
}

/** State-changing JSON route: origin, session, bounded body, validation, then the handler. */
export function writeRoute<S extends z.ZodType>(schema: S, handler: (input: z.infer<S>, session: Session) => Promise<unknown>, options: { maxBytes?: number; status?: number } = {}) {
  return async (request: NextRequest) => {
    try {
      assertSameOrigin(request);
      const session = await requireSession(request);
      const parsed = schema.safeParse(await readBoundedJson(request, options.maxBytes ?? 65536));
      if (!parsed.success) return reply({ error: 'Invalid request' }, 400);
      const result = await handler(parsed.data, session);
      return result instanceof NextResponse ? result : reply(result, options.status ?? 200);
    } catch (error) { return failure(error); }
  };
}
