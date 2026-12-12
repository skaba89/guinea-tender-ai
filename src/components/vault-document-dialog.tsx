'use client';

import { useState, type FormEvent } from 'react';
import { Loader2 } from 'lucide-react';
import { NativeSelect } from '@/components/native-select';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ErrorState } from '@/components/workspace-ui';
import { api, errorMessage } from '@/lib/api-client';
import { uploadForm } from '@/lib/file-transfer';
import { MAX_VAULT_FILE_BYTES, vaultKinds } from '@/lib/vault-kinds';
import type { VaultDocument } from '@/components/vault-page';

export type VaultDialog = { mode: 'deposit' } | { mode: 'replace' | 'describe'; document: VaultDocument };

const texts = {
  deposit: { title: 'Déposer une pièce', description: 'PDF, PNG, JPEG, DOCX ou XLSX, 10 Mo au plus. Le fichier est chiffré avant d’être enregistré.', submit: 'Déposer' },
  replace: { title: 'Remplacer par une nouvelle version', description: 'La version actuelle reste dans l’historique. Indiquez les dates du nouveau fichier.', submit: 'Remplacer' },
  describe: { title: 'Modifier les informations', description: 'Le fichier lui-même ne change pas.', submit: 'Enregistrer' },
};

export function VaultDocumentDialog({ companyId, dialog, onClose, onSaved }: { companyId: string; dialog: VaultDialog; onClose: () => void; onSaved: (message: string) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const { mode } = dialog, document = dialog.mode === 'deposit' ? null : dialog.document, text = texts[mode];

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget), value = (name: string) => String(form.get(name) ?? '').trim();
    const dates = { issuedOn: value('issuedOn') || null, expiresOn: value('expiresOn') || null };
    if (dates.issuedOn && dates.expiresOn && dates.expiresOn < dates.issuedOn) return setError('La date d’expiration précède la date d’émission.');
    const described = { label: value('label'), reference: value('reference') || null, reusable: form.get('reusable') === 'on', ...dates };
    const file = form.get('file');
    if (file instanceof File && file.size > MAX_VAULT_FILE_BYTES) return setError('Le fichier dépasse 10 Mo.');
    setBusy(true); setError('');
    try {
      if (mode === 'describe') {
        await api('/api/vault/documents', { method: 'PATCH', body: { action: 'describe', companyId, documentId: document!.id, expectedUpdatedAt: document!.updatedAt, ...described } });
      } else {
        const body = new FormData();
        body.set('data', JSON.stringify(mode === 'deposit' ? { companyId, kind: value('kind'), ...described } : { companyId, documentId: document!.id, expectedVersion: document!.currentVersion, ...dates }));
        body.set('file', file!);
        await uploadForm(mode === 'deposit' ? '/api/vault/documents' : '/api/vault/documents/versions', body);
      }
      onSaved({ deposit: 'Pièce déposée.', replace: 'Nouvelle version enregistrée.', describe: 'Informations enregistrées.' }[mode]);
    } catch (reason) { setError(errorMessage(reason)); setBusy(false); }
  }

  return (
    <Dialog open onOpenChange={open => { if (!open && !busy) onClose(); }}>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{text.title}</DialogTitle>
          <DialogDescription>{document ? `${document.label} — ` : ''}{text.description}</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <fieldset disabled={busy} className="space-y-4">
            {mode === 'deposit' && (
              <div className="space-y-2">
                <Label htmlFor="vault-kind">Type de pièce</Label>
                <NativeSelect id="vault-kind" name="kind" required defaultValue="">
                  <option value="" disabled>Choisir</option>
                  {Object.entries(vaultKinds).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
                </NativeSelect>
              </div>
            )}
            {mode !== 'replace' && <>
              <div className="space-y-2"><Label htmlFor="vault-label">Intitulé</Label><Input id="vault-label" name="label" required maxLength={200} defaultValue={document?.label} /></div>
              <div className="space-y-2"><Label htmlFor="vault-reference">Numéro ou référence (facultatif)</Label><Input id="vault-reference" name="reference" maxLength={200} defaultValue={document?.reference ?? ''} /></div>
            </>}
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2"><Label htmlFor="vault-issued">Date d’émission</Label><Input id="vault-issued" name="issuedOn" type="date" defaultValue={mode === 'describe' ? document?.issuedOn ?? '' : ''} /></div>
              <div className="space-y-2"><Label htmlFor="vault-expires">Date d’expiration</Label><Input id="vault-expires" name="expiresOn" type="date" defaultValue={mode === 'describe' ? document?.expiresOn ?? '' : ''} /></div>
            </div>
            <p className="text-xs text-muted-foreground">Laissez une date vide si la pièce n’en porte pas. Sans date d’expiration, sa validité reste à vérifier par une personne.</p>
            {mode !== 'replace' && (
              <div className="flex items-center gap-2">
                <input id="vault-reusable" name="reusable" type="checkbox" className="size-4 accent-primary" defaultChecked={document?.reusable ?? true} />
                <Label htmlFor="vault-reusable">Réutilisable dans plusieurs dossiers</Label>
              </div>
            )}
            {mode !== 'describe' && (
              <div className="space-y-2"><Label htmlFor="vault-file">Fichier</Label><Input id="vault-file" name="file" type="file" required accept=".pdf,.png,.jpg,.jpeg,.docx,.xlsx" /></div>
            )}
          </fieldset>
          {error && <ErrorState message={error} />}
          <DialogFooter>
            <Button type="button" variant="outline" disabled={busy} onClick={onClose}>Annuler</Button>
            <Button type="submit" disabled={busy}>{busy && <Loader2 className="animate-spin" aria-hidden="true" />}{busy ? 'Envoi en cours' : text.submit}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
