import { existsSync, readdirSync } from 'node:fs';
import path from 'node:path';
import type { NextConfig } from 'next';

// The navigation only links to workspace pages present in this build.
const workspaceDir = path.join(process.cwd(), 'src/app/workspace');
const workspacePages = existsSync(workspaceDir)
  ? readdirSync(workspaceDir).filter(name => existsSync(path.join(workspaceDir, name, 'page.tsx')))
  : [];

const securityHeaders = [
  // Browsers ignore this one over plain http, so the local REC is not affected.
  { key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=(), usb=()' },
  { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
];

const nextConfig: NextConfig = {
  output: 'standalone',
  env: { WORKSPACE_PAGES: workspacePages.join(',') },
  redirects: async () => [{ source: '/presentation', destination: '/', permanent: true }],
  poweredByHeader: false,
  // No page uses next/image: this closes the public /_next/image endpoint.
  images: { unoptimized: true },
  // The policy of the pages carries a nonce and is set in src/proxy.ts.
  headers: async () => [
    { source: '/:path*', headers: securityHeaders },
    { source: '/api/:path*', headers: [{ key: 'Content-Security-Policy', value: "default-src 'none'; frame-ancestors 'none'" }] },
  ],
  typescript: { ignoreBuildErrors: false },
  reactStrictMode: false,
};

export default nextConfig;
