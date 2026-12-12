import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { readBoundedJson } from '@/lib/bounded-json';
import { db } from '@/lib/db';
import { identityKeys } from '@/lib/identity-keys';
import { describeInvitation } from '@/lib/invitation-acceptance';
import { assertSameOrigin, failure, HttpError, reply } from '@/lib/tenant-route';

const schema = z.object({ token: z.string().max(100) }).strict();

// Public: the invitee has no session yet. The 256-bit token is the authorization.
export async function POST(request: NextRequest) {
  try {
    assertSameOrigin(request);
    const keys = identityKeys();
    const parsed = schema.safeParse(await readBoundedJson(request, 1024));
    if (!parsed.success) throw new HttpError(400, 'Invalid request');
    return reply(await describeInvitation(db, parsed.data.token, keys.mfa));
  } catch (error) { return failure(error); }
}
