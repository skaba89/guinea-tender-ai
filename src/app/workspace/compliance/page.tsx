import type { Metadata } from 'next';
import { DaoCompliance } from '@/components/dao-compliance';
import { requirePageSession } from '@/lib/page-session';

export const metadata: Metadata = { title: 'Conformité du DAO' };
export default async function Page() {
  await requirePageSession();
  return <DaoCompliance />;
}
