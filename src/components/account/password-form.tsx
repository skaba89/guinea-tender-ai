'use client';

import { useState, type FormEvent } from 'react';
import { FormError } from '@/components/form-parts';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { api, errorMessage } from '@/lib/api-client';

const empty = { currentPassword: '', newPassword: '', confirmation: '', code: '' };

function doneMessage(sessionsRevoked: number) {
  const closed = sessionsRevoked === 0 ? 'Aucune autre session n’était ouverte.'
    : sessionsRevoked === 1 ? 'Une autre session a été fermée.' : `${sessionsRevoked} autres sessions ont été fermées.`;
  return `Mot de passe changé. ${closed}`;
}

export function PasswordForm({ email }: { email: string }) {
  const [fields, setFields] = useState(empty);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState('');
  const set = (name: keyof typeof empty) => (event: { target: { value: string } }) => setFields(current => ({ ...current, [name]: event.target.value }));

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setDone('');
    if (fields.newPassword !== fields.confirmation) { setError('Les deux nouveaux mots de passe sont différents.'); return; }
    setBusy(true);
    setError(null);
    try {
      const { currentPassword, newPassword, code } = fields;
      const { sessionsRevoked } = await api<{ sessionsRevoked: number }>('/api/account/password', { method: 'POST', body: { currentPassword, newPassword, code } });
      setFields(empty);
      setDone(doneMessage(sessionsRevoked));
    } catch (failure) {
      setError(errorMessage(failure));
      setFields(current => ({ ...current, code: '' }));
    } finally { setBusy(false); }
  }

  return (
    <form onSubmit={submit} className="max-w-md">
      <fieldset disabled={busy} className="space-y-4">
        {/* Tells password managers which account is being updated. */}
        <div className="space-y-1.5"><Label htmlFor="account-email">Compte</Label><Input id="account-email" type="email" readOnly autoComplete="username" value={email} /></div>
        <div className="space-y-1.5"><Label htmlFor="current-password">Mot de passe actuel</Label><Input id="current-password" type="password" required maxLength={1024} autoComplete="current-password" value={fields.currentPassword} onChange={set('currentPassword')} /></div>
        <div className="space-y-1.5"><Label htmlFor="new-password">Nouveau mot de passe (12 caractères minimum)</Label><Input id="new-password" type="password" required minLength={12} maxLength={256} autoComplete="new-password" value={fields.newPassword} onChange={set('newPassword')} /></div>
        <div className="space-y-1.5"><Label htmlFor="confirmation">Confirmer le nouveau mot de passe</Label><Input id="confirmation" type="password" required maxLength={256} autoComplete="new-password" value={fields.confirmation} onChange={set('confirmation')} /></div>
        <div className="space-y-1.5">
          <Label htmlFor="code">Code à six chiffres</Label>
          <Input id="code" required inputMode="numeric" pattern="[0-9]{6}" maxLength={6} autoComplete="one-time-code" aria-describedby="code-help" value={fields.code} onChange={set('code')} />
          <p id="code-help" className="text-sm text-muted-foreground">Chaque code ne sert qu’une fois. Si vous venez de vous connecter, attendez le suivant.</p>
        </div>
        <FormError message={error} />
        <p role="status" className="text-sm font-medium empty:hidden">{done}</p>
        <Button type="submit">Changer le mot de passe</Button>
      </fieldset>
    </form>
  );
}
