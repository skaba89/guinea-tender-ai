import type { Metadata } from 'next';
import { BillingPage } from '@/components/billing/billing-page';
import { requirePageSession } from '@/lib/page-session';

export const metadata: Metadata = { title: 'Abonnement' };

export default async function Page() {
  const { userId } = await requirePageSession();
  return <BillingPage userId={userId} />;
}
