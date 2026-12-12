import type { Metadata } from 'next';
import { AdministrativeInventory } from '@/components/administrative-inventory';
import { requirePageSession } from '@/lib/page-session';

export const metadata: Metadata = { title: 'Contrôle des pièces' };
export default async function Page() {
  await requirePageSession();
  return <AdministrativeInventory />;
}
