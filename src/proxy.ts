import { NextResponse, type NextRequest } from 'next/server';

// Content-Security-Policy of the pages. Next.js reads the nonce from the request
// header and puts it on its own scripts. Inline styles stay allowed: Radix and the
// notifications position their elements with them.
export function contentSecurityPolicy(nonce: string, development = false) {
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${development ? " 'unsafe-eval'" : ''}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self'",
    `connect-src 'self'${development ? ' ws:' : ''}`,
    "worker-src 'self'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; ');
}

export function proxy(request: NextRequest) {
  const policy = contentSecurityPolicy(btoa(crypto.randomUUID()), process.env.NODE_ENV === 'development');
  const headers = new Headers(request.headers);
  headers.set('Content-Security-Policy', policy);
  const response = NextResponse.next({ request: { headers } });
  response.headers.set('Content-Security-Policy', policy);
  // Read when the server runs: the same image serves a demonstration and production.
  if (process.env.NO_INDEX === 'true') response.headers.set('X-Robots-Tag', 'noindex, nofollow');
  return response;
}

// API answers have their own policy in next.config.ts; static files need none.
export const config = { matcher: ['/((?!api/|_next/static|.*\\.(?:svg|webp|png|ico|txt|js|webmanifest)$).*)'] };
