import { cache } from 'react';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { db } from './db';
import { SESSION_COOKIE } from './session-http';
import { resolveSession } from './session-repository';

/**
 * Session of the current page request, or a redirect to /login. Call it in every
 * protected page: a layout is not rendered again on client-side navigation.
 */
export const requirePageSession = cache(async () => {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  const session = token ? await resolveSession(db, token) : null;
  if (!session) redirect('/login');
  return session;
});
