import { mkdirSync, copyFileSync } from 'node:fs';

// A real directory keeps Cloudflare's canonical redirects on /privacy/.
mkdirSync('dist/privacy', { recursive: true });
copyFileSync('dist/index.html', 'dist/privacy/index.html');
