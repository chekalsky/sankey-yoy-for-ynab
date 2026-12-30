import { readFileSync, writeFileSync } from 'node:fs';

// Cloudflare serves standalone HTML files at extensionless URLs without a slash.
const html = readFileSync('dist/index.html', 'utf8');
for (const [path, title] of Object.entries({ app: 'Dashboard', privacy: 'Privacy', example: 'Demo' })) {
  const page = html
    .replace('<title>', `<title>${title} · `)
    .replace('href="/">Reload page', `href="/${path}">Reload page`);
  writeFileSync(`dist/${path}.html`, page);
}
