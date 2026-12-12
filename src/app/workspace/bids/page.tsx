import type { Metadata } from 'next';
import { BidList } from '@/components/bids/bid-list';
import { requirePageSession } from '@/lib/page-session';

export const metadata: Metadata = { title: 'Candidatures' };

export default async function BidsPage() {
  const { userId } = await requirePageSession();
  return <BidList userId={userId} />;
}
