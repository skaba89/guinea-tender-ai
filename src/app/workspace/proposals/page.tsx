import type { Metadata } from 'next';
import { DocumentsPage } from '@/components/documents/documents-page';
import { requirePageSession } from '@/lib/page-session';

export const metadata: Metadata = { title: 'Dossier de candidature' };
export default async function Page() {
  await requirePageSession();
  return <DocumentsPage />;
}
