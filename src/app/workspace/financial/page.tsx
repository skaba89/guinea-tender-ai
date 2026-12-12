import type { Metadata } from 'next';
import { FinancialPage } from '@/components/financial-page';
import { requirePageSession } from '@/lib/page-session';

export const metadata: Metadata = { title: 'Offre financière' };
export default async function Page() {
  await requirePageSession();
  return <FinancialPage />;
}
