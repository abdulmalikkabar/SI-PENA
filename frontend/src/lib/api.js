const SESSION_KEY = 'sd15bp_session_v1';
const configuredUrl = String(import.meta.env.VITE_GAS_URL || '').trim();
const server = /^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(configuredUrl)
  && !configuredUrl.includes('GANTI_DENGAN_DEPLOYMENT_ID') ? configuredUrl : '';
const connectionError = 'Tidak dapat terhubung ke server sekolah. Periksa koneksi internet atau hubungi operator sekolah.';

export function getSession() {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const session = JSON.parse(raw);
    if (!server || !session?.token || !session.user || session.gasUrl !== server) {
      clearSession();
      return null;
    }
    return session;
  } catch {
    return null;
  }
}

export function prepareSession() {
  try {
    localStorage.removeItem('sd15bp_gas_url_override');
    if (localStorage.getItem(SESSION_KEY) && !getSession()) {
      clearSession();
      return 'Koneksi server telah diperbarui. Silakan masuk kembali.';
    }
  } catch {
    return 'Izinkan penyimpanan di browser untuk masuk ke aplikasi.';
  }
  return '';
}

export function setSession(token, user, gasUrl) {
  const payload = { token, user, gasUrl, savedAt: Date.now() };
  localStorage.setItem(SESSION_KEY, JSON.stringify(payload));
  return payload;
}

export function clearSession() {
  localStorage.removeItem(SESSION_KEY);
}

let unauthorizedHandler = null;

export function setOnUnauthorized(fn) {
  unauthorizedHandler = fn;
}

export async function callApi(action, params = {}) {
  if (!server) throw new Error('Server sekolah belum dikonfigurasi dengan benar. Hubungi operator sekolah.');
  const token = action === 'login' ? undefined : getSession()?.token;
  let json;
  try {
    const response = await fetch(server, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ ...params, action, token }),
      redirect: 'follow'
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    json = await response.json();
  } catch (cause) {
    throw new Error(connectionError, { cause });
  }

  if (!json || json.ok !== true) {
    const code = json?.code || 'ERR';
    const errMsg = json?.error || 'Permintaan ditolak oleh server.';
    if (code === 'UNAUTHORIZED' && action !== 'login' && getSession()?.token === token) {
      clearSession();
      unauthorizedHandler?.(errMsg);
    }
    const err = new Error(errMsg);
    err.code = code;
    throw err;
  }

  if (action === 'login') return { ...json.data, gasUrl: server };
  return json.data;
}
