const SESSION_KEY = 'sd15bp_hybrid_session_v1';
const LEGACY_SESSION_KEY = 'sd15bp_session_v1';
const connectionError = 'Tidak dapat terhubung ke server sekolah. Periksa koneksi internet atau hubungi operator sekolah.';

export function getSession() {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const session = JSON.parse(raw);
    if (!session?.token || !session.user) {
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
    const hadLegacy = Boolean(localStorage.getItem(LEGACY_SESSION_KEY));
    if (hadLegacy) {
      localStorage.removeItem(LEGACY_SESSION_KEY);
      if (!getSession()) {
        return 'Aplikasi telah beralih ke Database Hybrid Supabase. Silakan masuk kembali.';
      }
    }
  } catch {
    return 'Izinkan penyimpanan di browser untuk masuk ke aplikasi.';
  }
  return '';
}

export function setSession(token, user) {
  const payload = { token, user, savedAt: Date.now() };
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
  const token = action === 'login' ? undefined : getSession()?.token;
  let json;
  try {
    const response = await fetch('/api/app', {
      method: 'POST',
      mode: 'same-origin',
      redirect: 'error',
      cache: 'no-store',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...params, action, ...(token ? { token } : {}) }),
      signal: AbortSignal.timeout(45000)
    });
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

  return json.data;
}
