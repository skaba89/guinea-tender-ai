import type { Metadata } from 'next';
import localFont from 'next/font/local';
import { connection } from 'next/server';
import './globals.css';
import { QueryProvider } from '@/components/providers';

// Geist, Latin subset (SIL OFL 1.1, see fonts/OFL.txt). Served by the application itself.
const geist = localFont({ src: './fonts/geist-latin.woff2', variable: '--font-geist', weight: '100 900', display: 'swap' });

export const metadata: Metadata = {
  title: { default: 'Tender360 Africa', template: '%s · Tender360 Africa' },
  description: 'Suivi des avis d’appels d’offres et préparation des candidatures pour les entreprises en Guinée.',
  authors: [{ name: 'DSIG Consulting' }],
};

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  // Rendered per request: a page built in advance could not carry the script nonce.
  await connection();
  return (
    <html lang="fr" className={geist.variable}>
      <body className="bg-background text-foreground antialiased">
        <QueryProvider>{children}</QueryProvider>
      </body>
    </html>
  );
}
