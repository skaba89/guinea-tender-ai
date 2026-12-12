import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { readBoundedJson } from '@/lib/bounded-json';
import { db } from '@/lib/db';
import { identityKeys } from '@/lib/identity-keys';
import { clientNetwork, reserveLogin } from '@/lib/login-attempts';
import { changePassword } from '@/lib/password-change';
import { assertSameOrigin, failure, HttpError, reply, requireSession } from '@/lib/tenant-route';

const schema = z.object({
  currentPassword: z.string().min(1).max(1024),
  newPassword: z.string().min(1).max(1024),
  code: z.string().regex(/^\d{6}$/),
}).strict();

// Not a writeRoute: the attempt limit needs the network the request comes from.
export async function POST(request: NextRequest) {
  try {
    assertSameOrigin(request);
    const session = await requireSession(request);
    const keys = identityKeys();
    const parsed = schema.safeParse(await readBoundedJson(request, 8192));
    if (!parsed.success) throw new HttpError(400, 'Invalid request');
    const network = clientNetwork(request.headers.get('x-forwarded-for'));
    return reply(await changePassword(db, session, parsed.data, keys.mfa, email => reserveLogin(db, email, network, keys.rate)));
  } catch (error) { return failure(error); }
}
