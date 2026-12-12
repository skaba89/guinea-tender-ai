import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { readBoundedJson } from '@/lib/bounded-json';
import { db } from '@/lib/db';
import { identityKeys } from '@/lib/identity-keys';
import { acceptInvitation } from '@/lib/invitation-acceptance';
import { reserveLoginAttempt } from '@/lib/login-attempts';
import { setSessionCookie } from '@/lib/session-http';
import { createAuthenticatedSession } from '@/lib/session-repository';
import { assertSameOrigin, failure, HttpError, reply } from '@/lib/tenant-route';

const schema = z.object({
  token: z.string().max(100),
  password: z.string().min(1).max(1024),
  code: z.string().regex(/^\d{6}$/),
  name: z.string().trim().min(1).max(200).optional(),
  sealed: z.string().max(200).optional(),
}).strict();

// Public: verifies a password and a code, so it shares the login attempt budget.
export async function POST(request: NextRequest) {
  try {
    assertSameOrigin(request);
    const keys = identityKeys();
    const parsed = schema.safeParse(await readBoundedJson(request, 8192));
    if (!parsed.success) throw new HttpError(400, 'Invalid request');
    const reserve = async (email: string) => await reserveLoginAttempt(db, 'global', keys.rate) && await reserveLoginAttempt(db, 'account:' + email, keys.rate);
    const accepted = await acceptInvitation(db, parsed.data, keys.mfa, reserve);
    const session = await createAuthenticatedSession(db, accepted.userId);
    const response = reply({ companyId: accepted.companyId });
    setSessionCookie(response, session.token, session.expiresAt);
    return response;
  } catch (error) { return failure(error); }
}
