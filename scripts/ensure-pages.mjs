const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;
const token = process.env.CLOUDFLARE_API_TOKEN;
const project = 'sankey-yoy-for-ynab';
const domain = project + '.chekalsky.com';
if (!accountId || !token) throw new Error('Cloudflare deployment settings are missing.');

async function api(path, method = 'GET', body) {
  const response = await fetch('https://api.cloudflare.com/client/v4' + path, {
    method,
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const payload = await response.json();
  return { status: response.status, ok: response.ok && payload.success, result: payload.result };
}
function requireSuccess(response, operation) {
  if (!response.ok) throw new Error(operation + ' failed with HTTP ' + response.status);
  return response.result;
}

const base = '/accounts/' + accountId + '/pages/projects';
const existing = await api(base + '/' + project);
if (existing.status === 404) {
  requireSuccess(await api(base, 'POST', { name: project, production_branch: 'main' }), 'Create Pages project');
} else {
  requireSuccess(existing, 'Read Pages project');
}
console.log('Cloudflare Pages project is ready.');

const bindings = requireSuccess(await api(base + '/' + project + '/domains'), 'List custom domains');
if (!bindings.some(binding => binding.name === domain)) {
  requireSuccess(await api(base + '/' + project + '/domains', 'POST', { name: domain }), 'Attach custom domain');
}

const zoneResponse = await api('/zones?name=chekalsky.com');
if (!zoneResponse.ok || zoneResponse.result.length === 0) {
  console.log('::warning::Pages is configured. DNS access is unavailable to this token. Create a CNAME for ' + domain + ' pointing to ' + project + '.pages.dev in the existing Cloudflare zone.');
  process.exit(0);
}
const zones = zoneResponse.result;
if (zones.length !== 1) throw new Error('Expected the existing chekalsky.com Cloudflare zone.');
const zoneId = zones[0].id;
const records = requireSuccess(await api('/zones/' + zoneId + '/dns_records?name=' + domain), 'Read app DNS records');
if (records.length) {
  if (!records.some(record => record.type === 'CNAME' && record.content === project + '.pages.dev')) {
    throw new Error('This hostname already points somewhere else. Review the existing DNS record.');
  }
} else {
  requireSuccess(await api('/zones/' + zoneId + '/dns_records', 'POST', {
    type: 'CNAME', name: domain, content: project + '.pages.dev', proxied: true, ttl: 1,
  }), 'Create app DNS record');
}
console.log('Custom domain and DNS are configured.');
