'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { ShieldCheck } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { FormError } from '@/components/form-parts';
import { LoadingState } from '@/components/workspace-ui';
import { api, errorMessage } from '@/lib/api-client';
import { COMPANY_COOKIE } from '@/lib/company-cookie';
import { roleLabels } from '@/lib/labels';

type Invitation = { companyName: string; email: string; role: string; hasAccount: boolean; enrollment?: { uri: string; sealed: string } };

export function InvitationForm() {
  const [token, setToken] = useState('');
  const [invitation, setInvitation] = useState<Invitation | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [fields, setFields] = useState({ name: '', password: '', confirmation: '', code: '' });
  const set = (name: keyof typeof fields) => (event: { target: { value: string } }) => setFields(current => ({ ...current, [name]: event.target.value }));

  useEffect(() => {
    const abort = new AbortController();
    const value = window.location.hash.slice(1);
    api<Invitation>('/api/invitations/lookup', { method: 'POST', body: { token: value }, signal: abort.signal })
      .then(found => { setToken(value); setInvitation(found); })
      .catch(failure => { if (!abort.signal.aborted) setError(errorMessage(failure)); });
    return () => abort.abort();
  }, []);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!invitation || busy) return;
    if (!invitation.hasAccount && fields.password !== fields.confirmation) { setError('Les deux mots de passe sont différents.'); return; }
    setBusy(true);
    setError(null);
    try {
      const { companyId } = await api<{ companyId: string }>('/api/invitations/accept', { method: 'POST', body: {
        token, password: fields.password, code: fields.code, ...(invitation.enrollment ? { name: fields.name, sealed: invitation.enrollment.sealed } : {}),
      } });
      document.cookie = `${COMPANY_COOKIE}=${encodeURIComponent(companyId)}; Path=/; Max-Age=31536000; SameSite=Lax; Secure`;
      // Full navigation: the token leaves the address bar and no earlier page state is kept.
      window.location.replace('/workspace');
    } catch (failure) {
      setError(errorMessage(failure));
      setBusy(false);
    }
  }

  const secret = invitation?.enrollment ? new URL(invitation.enrollment.uri).searchParams.get('secret')! : '';
  return (
    <main className="flex min-h-screen items-center justify-center bg-muted/40 p-4">
      <div className="w-full max-w-lg space-y-5 rounded-lg border bg-card p-6">
        <div className="flex items-center gap-2 text-sm text-muted-foreground"><ShieldCheck className="size-4" aria-hidden="true" />Tender360 Africa</div>
        {!invitation ? (error ? <><h1 className="text-xl font-semibold">Invitation non utilisable</h1><FormError message={error} /></> : <LoadingState label="Vérification de l’invitation…" />) : (
          <>
            <div className="space-y-1">
              <h1 className="text-xl font-semibold">Rejoindre {invitation.companyName}</h1>
              <p className="text-sm text-muted-foreground">Compte : {invitation.email} · rôle proposé : {roleLabels[invitation.role] ?? invitation.role}</p>
            </div>
            <form onSubmit={submit}>
              <fieldset disabled={busy} className="space-y-4">
                {invitation.enrollment && <div className="space-y-1.5"><Label htmlFor="name">Nom et prénom</Label><Input id="name" required maxLength={200} autoComplete="name" value={fields.name} onChange={set('name')} /></div>}
                <div className="space-y-1.5">
                  <Label htmlFor="password">{invitation.hasAccount ? 'Votre mot de passe actuel' : 'Choisir un mot de passe (12 caractères minimum)'}</Label>
                  <Input id="password" type="password" required minLength={invitation.hasAccount ? 1 : 12} maxLength={256} autoComplete={invitation.hasAccount ? 'current-password' : 'new-password'} value={fields.password} onChange={set('password')} />
                </div>
                {invitation.enrollment && (
                  <>
                    <div className="space-y-1.5"><Label htmlFor="confirmation">Confirmer le mot de passe</Label><Input id="confirmation" type="password" required maxLength={256} autoComplete="new-password" value={fields.confirmation} onChange={set('confirmation')} /></div>
                    <div className="space-y-2 rounded-md border bg-muted/40 p-4 text-sm">
                      <p className="font-medium">Double authentification</p>
                      <p className="text-muted-foreground">Ajoutez ce compte dans votre application d’authentification : scannez le code, saisissez la clé, ou ouvrez le lien si vous êtes sur votre téléphone.</p>
                      {/* Drawn in the browser. White margin in every theme, or phones cannot read it. */}
                      <QRCodeSVG value={invitation.enrollment.uri} size={192} level="M" marginSize={4} role="img" aria-label="Code QR à scanner avec l’application d’authentification" className="h-auto w-full max-w-48 rounded-md border" data-testid="totp-qr" />
                      <p className="text-muted-foreground">Clé à saisir à la main :</p>
                      <p className="break-all font-mono text-sm" data-testid="totp-secret">{secret.match(/.{1,4}/g)?.join(' ')}</p>
                      <a className="text-primary underline underline-offset-4" href={invitation.enrollment.uri}>Ouvrir l’application d’authentification</a>
                    </div>
                  </>
                )}
                <div className="space-y-1.5"><Label htmlFor="code">Code à six chiffres</Label><Input id="code" required inputMode="numeric" pattern="[0-9]{6}" maxLength={6} autoComplete="one-time-code" value={fields.code} onChange={set('code')} /></div>
                <FormError message={error} />
                <Button type="submit" className="w-full">{invitation.hasAccount ? 'Se connecter et rejoindre' : 'Créer mon compte et rejoindre'}</Button>
              </fieldset>
            </form>
          </>
        )}
      </div>
    </main>
  );
}
