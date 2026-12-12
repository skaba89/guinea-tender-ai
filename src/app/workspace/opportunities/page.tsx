import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { OpportunityExplorer } from '@/components/opportunity-explorer';
import { db } from '@/lib/db';
import { SESSION_COOKIE } from '@/lib/session-http';
import { resolveSession } from '@/lib/session-repository';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Opportunités — Tender360 Africa' };

export default async function OpportunitiesPage() {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token || !await resolveSession(db, token)) redirect('/login');
  return <OpportunityExplorer />;
}
