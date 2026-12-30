const SESSION_KEY = 'sd15bp_hybrid_session_v1';
const LEGACY_SESSION_KEY = 'sd15bp_session_v1';
const connectionError = 'Tidak dapat terhubung ke server sekolah. Periksa koneksi internet atau hubungi operator sekolah.';

const READ_CACHE_TTL_MS = 90 * 1000;
const MAX_CACHE_ENTRIES = 80;
const readCache = new Map();
const inFlightReads = new Map();

function isCacheableReadAction(action) {
  const act = String(action || '');
  if (!act || act === 'getBootstrap' || act === 'getAiKeyStatus') return false;
  return act.startsWith('get') || act.startsWith('hitungEfektif');
}

function makeCacheKey(action, params, token) {
  const tokenTag = token ? String(token).slice(0, 8) : 'anon';
  let serialized = '';
  try {
    serialized = JSON.stringify(params || {});
  } catch {
    serialized = '';
  }
  return `${tokenTag}::${action}::${serialized}`;
}

function cloneSafe(val) {
  if (val === null || val === undefined || typeof val !== 'object') return val;
  if (typeof structuredClone === 'function') return structuredClone(val);
  return JSON.parse(JSON.stringify(val));
}

export function invalidateReadCache() {
  readCache.clear();
  inFlightReads.clear();
}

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
  invalidateReadCache();
  const payload = { token, user, savedAt: Date.now() };
  localStorage.setItem(SESSION_KEY, JSON.stringify(payload));
  return payload;
}

export function clearSession() {
  invalidateReadCache();
  localStorage.removeItem(SESSION_KEY);
}

let unauthorizedHandler = null;

export function setOnUnauthorized(fn) {
  unauthorizedHandler = fn;
}

export async function callApi(action, params = {}, options = {}) {
  const token = action === 'login' ? undefined : getSession()?.token;
  const cacheable = isCacheableReadAction(action) && !options?.bypassCache;
  const cacheKey = cacheable ? makeCacheKey(action, params, token) : '';

  if (cacheable) {
    const hit = readCache.get(cacheKey);
    if (hit && hit.expiresAt > Date.now()) {
      return cloneSafe(hit.data);
    }
    const pending = inFlightReads.get(cacheKey);
    if (pending) {
      return cloneSafe(await pending);
    }
  } else if (!isCacheableReadAction(action)) {
    invalidateReadCache();
  }

  const reqPromise = (async () => {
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

    if (cacheable) {
      if (readCache.size >= MAX_CACHE_ENTRIES) {
        const oldestKey = readCache.keys().next().value;
        if (oldestKey !== undefined) readCache.delete(oldestKey);
      }
      readCache.set(cacheKey, {
        data: cloneSafe(json.data),
        expiresAt: Date.now() + READ_CACHE_TTL_MS
      });
    } else if (!isCacheableReadAction(action)) {
      invalidateReadCache();
    }

    return json.data;
  })();

  if (cacheable) {
    inFlightReads.set(cacheKey, reqPromise);
    try {
      return cloneSafe(await reqPromise);
    } finally {
      inFlightReads.delete(cacheKey);
    }
  }
  return reqPromise;
}
