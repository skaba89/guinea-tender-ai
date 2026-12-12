import type { Metadata } from 'next';
import { MemoirEditor } from '@/components/memoir-editor';
import { requirePageSession } from '@/lib/page-session';

export const metadata: Metadata = { title: 'Mémoire technique' };
export default async function Page({ searchParams }: { searchParams: Promise<{ draft?: string | string[] }> }) {
  await requirePageSession();
  const { draft } = await searchParams;
  return <MemoirEditor initialDraftId={typeof draft === 'string' ? draft : ''} />;
}
