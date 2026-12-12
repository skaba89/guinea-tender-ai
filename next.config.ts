import { existsSync, readdirSync } from 'node:fs';
import path from 'node:path';
import type { NextConfig } from 'next';

// The navigation only links to workspace pages present in this build.
const workspaceDir = path.join(process.cwd(), 'src/app/workspace');
const workspacePages = existsSync(workspaceDir)
  ? readdirSync(workspaceDir).filter(name => existsSync(path.join(workspaceDir, name, 'page.tsx')))
  : [];

const nextConfig: NextConfig = {
  output: 'standalone',
  env: { WORKSPACE_PAGES: workspacePages.join(',') },
  redirects: async () => [{ source: '/presentation', destination: '/', permanent: true }],
  typescript: { ignoreBuildErrors: false },
  reactStrictMode: false,
};

export default nextConfig;
