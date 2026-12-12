import { TriangleAlert } from 'lucide-react';
import type { BidDetail } from './types';

type Points = BidDetail['points'];

export const hasPoints = (points: Points) => points.unvalidatedSections.length > 0 || points.emptySections.length > 0 || points.hasDraftOffer;

/** What is still open in the dossier. A warning only: the decision stays with the person. */
export function ReviewPoints({ points }: { points: Points }) {
  if (!hasPoints(points)) return null;
  const { unvalidatedSections, emptySections, draftOffers, hasDraftOffer } = points;
  return (
    <div className="flex items-start gap-2 rounded-md border bg-muted/40 p-3 text-sm">
      <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <div className="min-w-0 space-y-1.5">
        <p className="font-medium">Points encore ouverts</p>
        <ul className="list-disc space-y-1 break-words pl-4">
          {unvalidatedSections.length > 0 && <li>Sections écrites mais non validées ({unvalidatedSections.length}) : {unvalidatedSections.join(', ')}</li>}
          {emptySections.length > 0 && <li>Sections vides ({emptySections.length}) : {emptySections.join(', ')}</li>}
          {hasDraftOffer && <li>{draftOffers ? `Offres financières en brouillon (${draftOffers.length}) : ${draftOffers.join(', ')}` : 'Une offre financière rattachée est encore en brouillon.'}</li>}
        </ul>
      </div>
    </div>
  );
}
