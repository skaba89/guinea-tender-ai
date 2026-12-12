import { Badge } from '@/components/ui/badge';
import type { Currency, OfferLine, OfferTax } from '@/lib/financial-calculation';

export type TaxRule = { id: string; label: string; rateBasisPoints: number; validatedAt: string | null };
type OfferSummary = { id: string; title: string; currency: Currency; status: string; currentVersion: number; updatedAt: string; netMinor: string | null; grossMinor: string | null };
export type Finance = { offers: OfferSummary[]; taxRules: TaxRule[]; bids: { id: string; title: string }[] };
export type Offer = {
  id: string; title: string; currency: Currency; status: string; currentVersion: number; version: number; bidDraftId: string | null; bidDraft: { title: string; stage: string } | null;
  lines: OfferLine[]; discountBasisPoints: number; taxes: OfferTax[]; unitCosts: Record<string, string>;
  versions: { version: number; createdAt: string; netMinor: string; grossMinor: string }[];
};

export function OfferStatus({ status }: { status: string }) {
  return status === 'validated'
    ? <Badge variant="outline" className="border-emerald-300 bg-emerald-50 text-emerald-800">Validée</Badge>
    : <Badge variant="outline">Brouillon</Badge>;
}
