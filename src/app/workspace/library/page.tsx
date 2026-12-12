import type { Metadata } from 'next';
import { KnowledgeLibrary } from '@/components/knowledge-library';
import { requirePageSession } from '@/lib/page-session';

export const metadata: Metadata = { title: 'Bibliothèque' };
export default async function Page() {
  await requirePageSession();
  return <KnowledgeLibrary />;
}
