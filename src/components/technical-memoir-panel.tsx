import Link from 'next/link';
import { PenLine } from 'lucide-react';
import { Button } from '@/components/ui/button';

/** The memoir is written, versioned and validated on its own page. `reviewerId` is kept for the page that renders this panel. */
export function TechnicalMemoirPanel(_props: { reviewerId: string }) {
  return (
    <section aria-label="Mémoire technique" className="mx-auto w-full max-w-7xl px-4 pb-8 sm:px-6 lg:px-8">
      <div className="bg-card flex flex-wrap items-center justify-between gap-3 rounded-lg border p-4">
        <div className="min-w-0"><h2 className="font-semibold">Mémoire technique</h2><p className="text-muted-foreground text-sm">Rédigez et validez chaque section à partir de vos références approuvées.</p></div>
        <Button asChild variant="outline"><Link href="/workspace/memoir"><PenLine aria-hidden="true" />Ouvrir le mémoire</Link></Button>
      </div>
    </section>
  );
}
