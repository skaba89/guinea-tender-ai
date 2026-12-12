import type { Metadata } from 'next';
import { WorkspaceCockpit } from '@/components/workspace-cockpit';
import { requirePageSession } from '@/lib/page-session';

export const metadata: Metadata = { title: 'Vue d’ensemble' };
export default async function Page() {
  await requirePageSession();
  return <WorkspaceCockpit />;
}
