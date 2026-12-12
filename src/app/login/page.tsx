import type { Metadata } from 'next';
import Link from 'next/link';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { Brand } from '@/components/brand';
import { LoginForm } from '@/components/login-form';
import { db } from '@/lib/db';
import { SESSION_COOKIE } from '@/lib/session-http';
import { resolveSession } from '@/lib/session-repository';

export const metadata: Metadata = { title: 'Connexion' };

export default async function LoginPage() {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (token && await resolveSession(db, token)) redirect('/workspace');
  return (
    <div className="flex min-h-svh flex-col bg-muted">
      <header className="bg-dsig-night px-4 py-4 sm:px-8">
        <Link href="/" className="inline-flex rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring"><Brand /></Link>
      </header>
      <main className="flex flex-1 items-start justify-center px-4 py-10 sm:items-center">
        <div className="w-full max-w-md space-y-6 rounded-lg border bg-card p-6 sm:p-8">
          <div className="space-y-1">
            <h1 className="text-2xl font-semibold tracking-tight">Connexion</h1>
            <p className="text-sm text-muted-foreground">Les comptes sont ouverts par DSIG Consulting.</p>
          </div>
          <LoginForm />
        </div>
      </main>
    </div>
  );
}
