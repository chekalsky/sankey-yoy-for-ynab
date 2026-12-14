import { copyFileSync } from 'node:fs';

// Cloudflare serves standalone HTML files at extensionless URLs without a slash.
copyFileSync('dist/index.html', 'dist/privacy.html');
copyFileSync('dist/index.html', 'dist/example.html');
