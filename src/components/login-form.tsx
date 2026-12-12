'use client';
import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ErrorState } from '@/components/workspace-ui';

const refusals: Record<number, string> = {
  401: 'Identifiants ou code de sécurité incorrects. Un code ne sert qu’une fois : attendez le suivant avant de réessayer.',
  429: 'Trop de tentatives. Réessayez plus tard.',
};

export function LoginForm() {
  const router = useRouter();
  const [email, setEmail] = useState(''), [password, setPassword] = useState(''), [code, setCode] = useState('');
  const [busy, setBusy] = useState(false), [error, setError] = useState('');

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true); setError('');
    try {
      const response = await fetch('/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password, code }) });
      if (response.ok) { router.replace('/workspace'); router.refresh(); return; }
      setError(refusals[response.status] ?? 'La connexion est indisponible pour le moment.');
    } catch { setError('Le serveur ne répond pas. Vérifiez votre réseau.'); }
    setBusy(false); setCode('');
  }

  return (
    <form onSubmit={submit} className="space-y-5">
      <div className="space-y-1.5"><Label htmlFor="email">E-mail professionnel</Label>
        <Input id="email" type="email" autoComplete="username" required maxLength={254} value={email} onChange={event => setEmail(event.target.value)} /></div>
      <div className="space-y-1.5"><Label htmlFor="password">Mot de passe</Label>
        <Input id="password" type="password" autoComplete="current-password" required maxLength={1024} value={password} onChange={event => setPassword(event.target.value)} /></div>
      <div className="space-y-1.5"><Label htmlFor="code">Code de votre application d’authentification</Label>
        <Input id="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" title="Six chiffres" required maxLength={6} value={code} onChange={event => setCode(event.target.value)} className="max-w-40 tabular-nums tracking-widest" /></div>
      {error && <ErrorState message={error} />}
      <Button type="submit" size="lg" className="w-full" disabled={busy}>{busy ? 'Connexion…' : 'Se connecter'}</Button>
    </form>
  );
}
