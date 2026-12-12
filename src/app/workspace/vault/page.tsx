import type { Metadata } from 'next';
import { VaultPage } from '@/components/vault-page';
import { requirePageSession } from '@/lib/page-session';

export const metadata: Metadata = { title: 'Coffre administratif' };
export default async function Page() {
  await requirePageSession();
  return <VaultPage />;
}
