import type { Metadata } from 'next';
import { TeamPage } from '@/components/team/team-page';
import { requirePageSession } from '@/lib/page-session';

export const metadata: Metadata = { title: 'Équipe' };

export default async function Page() {
  const { userId } = await requirePageSession();
  return <TeamPage userId={userId} />;
}
