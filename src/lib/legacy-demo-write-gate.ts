import { NextResponse } from 'next/server';

// The legacy Tender/Alert tables are global demonstration data: they carry no
// company, so no session could authorize a write to them. Writes therefore stay
// limited to a local development server that opted in. Company data goes through
// the authenticated /api/companies, /api/bids and /api/proposals routes.
export function legacyDemoWritesAllowed(env: Readonly<Record<string, string | undefined>> = process.env) {
  return env.NODE_ENV === 'development' && env.ENABLE_LEGACY_DEMO_WRITES === 'true';
}

export function legacyDemoWriteRefused() {
  return NextResponse.json({ error: 'Legacy demo is read-only' }, { status: 403, headers: { 'Cache-Control': 'no-store' } });
}

/** Parses a pagination value and clamps it, so a caller cannot dump or crash a table read. */
export function boundedPage(raw: string | null, fallback: number, max: number) {
  if (raw === null || !/^\d{1,9}$/.test(raw)) return fallback;
  return Math.min(Number(raw), max);
}
