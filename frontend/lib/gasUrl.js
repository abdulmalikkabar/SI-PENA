export function normalizeGasUrl(value) {
  const url = String(value ?? '').trim().replace(/^(["'])(.*)\1$/, '$2').trim();
  const match = /^https:\/\/script\.google\.com\/macros\/s\/([\w-]+)\/exec\/?$/.exec(url);
  if (!match || match[1].includes('GANTI_DENGAN_DEPLOYMENT_ID')) return '';
  return `https://script.google.com/macros/s/${match[1]}/exec`;
}

export function resolveGasUrl(env) {
  return normalizeGasUrl(env.VITE_GAS_URL) || normalizeGasUrl(env.GAS_BRIDGE_URL);
}
