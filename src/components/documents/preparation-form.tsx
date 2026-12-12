'use client';

import { useState } from 'react';
import Link from 'next/link';
import { AlertTriangle, CheckCircle2, FileArchive, FileSpreadsheet, FileText, Loader2, PenLine } from 'lucide-react';
import type { Preparation } from '@/components/documents/types';
import { NativeSelect } from '@/components/native-select';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ErrorState, Panel } from '@/components/workspace-ui';
import { api, errorMessage } from '@/lib/api-client';
import { documentKinds, type DocumentKind } from '@/lib/document-factory/kinds';
import { correctionPath, remarks } from '@/lib/document-factory/remarks';
import { vaultKinds } from '@/lib/vault-kinds';

const groups: { title: string; kinds: DocumentKind[] }[] = [
  { title: 'Mémoire technique', kinds: ['memoir_docx', 'memoir_pdf'] },
  { title: 'Lettre de soumission', kinds: ['letter_docx', 'letter_pdf'] },
  { title: 'Matrice de conformité', kinds: ['compliance_xlsx', 'compliance_pdf'] },
  { title: 'Offre financière', kinds: ['offer_pdf'] },
];
const formats = { docx: 'Word', pdf: 'PDF', xlsx: 'Excel', zip: 'ZIP' } as const;
const validityNotes: Record<string, string> = { expired: 'expirée', expiring: 'expire bientôt', not_yet_valid: 'pas encore valable', expiry_unknown: 'expiration non renseignée' };
const formatDay = (value: string) => value.split('-').reverse().join('/');

type Choices = { offerId: string; pieceIds: string[]; letter: { signatoryName: string; signatoryRole: string; place: string; validityDays: string } };
/** What was typed for each bid, kept while the workspace stays open. Only a browser event writes here. */
const saved = new Map<string, Choices>();

export function PreparationForm({ companyId, preparation, onRequested }: { companyId: string; preparation: Preparation; onRequested: () => Promise<void> }) {
  const { bid, offers, pieces, sections, requirements } = preparation;
  const key = `${companyId}/${bid.id}`;
  const [choices, setChoices] = useState<Choices>(() => saved.get(key) ?? {
    offerId: offers[0]?.id ?? '', pieceIds: pieces.filter(piece => piece.hasFile && piece.validity !== 'expired').map(piece => piece.id),
    letter: { signatoryName: '', signatoryRole: '', place: '', validityDays: '' },
  });
  const change = (part: Partial<Choices>) => { const next = { ...choices, ...part }; saved.set(key, next); setChoices(next); };
  // An offer or a piece kept from earlier may have been removed since.
  const { letter } = choices, offerId = offers.some(offer => offer.id === choices.offerId) ? choices.offerId : '', pieceIds = choices.pieceIds.filter(id => pieces.some(piece => piece.id === id && piece.hasFile));
  const [busy, setBusy] = useState<DocumentKind | ''>('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const offerStatus = offers.find(offer => offer.id === offerId)?.status, points = remarks(preparation, offerStatus, letter), path = correctionPath(preparation, offerStatus);
  const claims = sections.filter(section => section.unverified.length);
  const unavailable = (kind: DocumentKind) => kind.startsWith('memoir') ? sections.length === 0 : kind.startsWith('compliance') ? requirements.total === 0 : kind === 'offer_pdf' && !offerId;

  async function request(kind: DocumentKind) {
    const days = letter.validityDays.trim();
    if (days && (!/^\d{1,3}$/.test(days) || Number(days) < 1 || Number(days) > 730)) return setError('Durée de validité invalide : de 1 à 730 jours.');
    setBusy(kind); setError(''); setNotice('');
    try {
      await api('/api/documents', { method: 'POST', body: { companyId, bidDraftId: bid.id, kind, offerId: offerId || null, pieceIds, letter: { ...letter, validityDays: days ? Number(days) : null } } });
      await onRequested();
      setNotice('Production demandée. Suivez son avancement dans la liste ci-dessous.');
    } catch (reason) { setError(errorMessage(reason)); } finally { setBusy(''); }
  }
  const field = (name: keyof typeof letter, label: string, extra: React.ComponentProps<typeof Input> = {}) => (
    <div className="space-y-2">
      <Label htmlFor={`letter-${name}`}>{label}</Label>
      <Input id={`letter-${name}`} maxLength={150} value={letter[name]} onChange={event => change({ letter: { ...letter, [name]: event.target.value } })} {...extra} />
    </div>
  );

  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      <Panel title="Contenu" description="Ce contenu est figé au moment de la demande.">
        <div className="space-y-6">
          <div className="space-y-2">
            <Label htmlFor="document-offer">Offre financière</Label>
            <NativeSelect id="document-offer" value={offerId} onChange={event => change({ offerId: event.target.value })}>
              <option value="">Aucune</option>
              {offers.map(offer => <option key={offer.id} value={offer.id}>{offer.title} — version {offer.currentVersion}{offer.status === 'validated' ? '' : ' (brouillon)'}</option>)}
            </NativeSelect>
            {offers.length === 0 && <p className="text-sm text-muted-foreground">Aucune offre n’est rattachée à cette candidature.</p>}
          </div>
          <fieldset className="space-y-2">
            <legend className="mb-2 text-sm font-medium">Pièces administratives du coffre</legend>
            {pieces.length === 0 && <p className="text-sm text-muted-foreground">Le coffre ne contient aucune pièce en service.</p>}
            <div className="max-h-72 space-y-2 overflow-y-auto">
              {pieces.map(piece => (
                <label key={piece.id} className="flex items-start gap-3 rounded-md border p-3 text-sm">
                  <input type="checkbox" className="mt-0.5 size-4" disabled={!piece.hasFile} checked={pieceIds.includes(piece.id)} onChange={event => change({ pieceIds: event.target.checked ? [...pieceIds, piece.id] : pieceIds.filter(id => id !== piece.id) })} />
                  <span className="min-w-0"><span className="block font-medium break-words">{piece.label}</span><span className="text-muted-foreground">{vaultKinds[piece.kind] ?? piece.kind}{piece.expiresOn && ` · expire le ${formatDay(piece.expiresOn)}`}</span>
                    {validityNotes[piece.validity] && <span className={piece.validity === 'expired' ? 'text-destructive' : 'text-amber-700'}> · {validityNotes[piece.validity]}</span>}
                    {!piece.hasFile && <span className="text-destructive"> · aucun fichier dans le coffre</span>}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <fieldset className="space-y-4">
            <legend className="mb-2 text-sm font-medium">Lettre de soumission</legend>
            <div className="grid gap-4 sm:grid-cols-2">
              {field('signatoryName', 'Nom du signataire', { autoComplete: 'off' })}
              {field('signatoryRole', 'Qualité du signataire')}
              {field('place', 'Lieu de signature', { maxLength: 100 })}
              {field('validityDays', 'Validité de l’offre, en jours (facultatif)', { inputMode: 'numeric', maxLength: 3 })}
            </div>
          </fieldset>
        </div>
      </Panel>

      <div className="space-y-6">
        <Panel title="Points à vérifier" actions={<Button asChild size="sm" variant="outline"><Link href={`/workspace/memoir?draft=${encodeURIComponent(bid.id)}`}><PenLine aria-hidden="true" />Ouvrir le mémoire</Link></Button>}>
          {points.length === 0
            ? <p className="flex items-start gap-2 text-sm"><CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-700" aria-hidden="true" />Aucun point relevé automatiquement. La relecture humaine reste nécessaire.</p>
            : <ul className="space-y-2 text-sm">{points.map(point => <li key={point} className="flex items-start gap-2"><AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-700" aria-hidden="true" /><span>{point}</span></li>)}</ul>}
          {path && <div className="mt-4 space-y-2 border-t pt-4 text-sm"><p>{path}</p><Button asChild size="sm" variant="outline"><Link href={`/workspace/bids/${encodeURIComponent(bid.id)}`}>Ouvrir la candidature</Link></Button></div>}
        </Panel>
        {claims.length > 0 && (
          <Panel title="Affirmations sans source" description="Aucune référence approuvée ne les confirme. Vérifiez-les avant de produire le mémoire.">
            <ul className="max-h-96 space-y-4 overflow-y-auto text-sm" tabIndex={0} aria-label="Affirmations sans source">
              {claims.map(section => (
                <li key={section.title}>
                  <p className="font-medium">{section.title} <span className="font-normal text-muted-foreground">· {section.validated ? 'acceptées à la validation' : 'section non validée'}</span></p>
                  <ul className="mt-1 list-disc space-y-1 pl-5 break-words">{section.unverified.map((claim, index) => <li key={index}>{claim}</li>)}</ul>
                </li>
              ))}
            </ul>
          </Panel>
        )}
        <Panel title="Produire">
          <div className="space-y-4">
            {error && <ErrorState message={error} />}
            <p role="status" className="text-sm text-muted-foreground empty:hidden">{notice}</p>
            <Button className="h-auto w-full py-3 whitespace-normal" disabled={busy !== ''} onClick={() => request('dossier_zip')}>{busy === 'dossier_zip' ? <Loader2 className="animate-spin" aria-hidden="true" /> : <FileArchive aria-hidden="true" />}Dossier complet (ZIP)</Button>
            <p className="text-sm">Avant la remise, supprimez du ZIP le dossier <span className="font-mono text-xs">99_Interne_a_retirer</span> : il contient la fiche de contrôle et <span className="font-mono text-xs">manifest.json</span>, qui nomment les points faibles de la candidature.</p>
            <ul className="divide-y">
              {groups.map(group => (
                <li key={group.title} className="flex flex-wrap items-center justify-between gap-2 py-3">
                  <span className="text-sm font-medium">{group.title}</span>
                  <span className="flex gap-2">
                    {group.kinds.map(kind => {
                      const format = formats[documentKinds[kind].extension], Icon = format === 'Excel' ? FileSpreadsheet : FileText;
                      return <Button key={kind} size="sm" variant="outline" aria-label={`${group.title} en ${format}`} disabled={busy !== '' || unavailable(kind)} onClick={() => request(kind)}>{busy === kind ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Icon aria-hidden="true" />}{format}</Button>;
                    })}
                  </span>
                </li>
              ))}
            </ul>
            <p className="text-sm text-muted-foreground">Le BPU et le DQE Excel sont inclus dans le dossier complet.</p>
          </div>
        </Panel>
      </div>
    </div>
  );
}
