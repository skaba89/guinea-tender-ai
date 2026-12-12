import type { Metadata } from 'next';
import { BidDetailPage } from '@/components/bids/bid-detail-page';
import { requirePageSession } from '@/lib/page-session';

export const metadata: Metadata = { title: 'Candidature' };

export default async function BidPage({ params }: { params: Promise<{ id: string }> }) {
  const { userId } = await requirePageSession();
  return <BidDetailPage userId={userId} draftId={(await params).id} />;
}
