import type { Metadata } from 'next';
import { OpportunityExplorer } from '@/components/opportunity-explorer';
import { requirePageSession } from '@/lib/page-session';

export const metadata: Metadata = { title: 'Opportunités' };
export default async function Page() {
  await requirePageSession();
  return <OpportunityExplorer />;
}
