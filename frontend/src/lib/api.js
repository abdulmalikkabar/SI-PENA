/**
 * Klien komunikasi ke Google Apps Script Web App (/exec).
 * Memakai POST dengan Content-Type: text/plain;charset=utf-8 agar bebas preflight CORS.
 */

const SESSION_KEY = 'sd15bp_session_v1';
const URL_OVERRIDE_KEY = 'sd15bp_gas_url_override';

export function getEnvGasUrl() {
  return String(import.meta.env.VITE_GAS_URL || '').trim();
}

export function getOverrideGasUrl() {
  try {
    return String(localStorage.getItem(URL_OVERRIDE_KEY) || '').trim();
  } catch (_) {
    return '';
  }
}

export function setOverrideGasUrl(url) {
  const clean = String(url || '').trim();
  if (!clean) {
    localStorage.removeItem(URL_OVERRIDE_KEY);
    return getEnvGasUrl();
  }
  localStorage.setItem(URL_OVERRIDE_KEY, clean);
  return clean;
}

export function getGasUrl() {
  return getOverrideGasUrl() || getEnvGasUrl();
}

export async function testGasConnection(candidateUrl) {
  const url = String(candidateUrl || getGasUrl()).trim();
  if (!url || !url.startsWith('https://script.google.com/macros/s/')) {
    throw new Error('Masukkan URL Web App Apps Script yang diawali https://script.google.com/macros/s/ dan diakhiri /exec.');
  }
  let res;
  try {
    res = await fetch(url, { method: 'GET', redirect: 'follow' });
  } catch (_) {
    throw new Error('Tidak dapat menjangkau URL tersebut. Pastikan koneksi internet aktif dan akses Web App disetel ke Anyone.');
  }
  if (!res.ok) {
    throw new Error(
      'URL mengembalikan HTTP ' + res.status + '. Buat deployment baru dari Editor Apps Script (Deploy > New deployment > Web app > Who has access: Anyone).'
    );
  }
  const json = await res.json();
  if (!json || json.ok !== true) {
    throw new Error('Respons bukan dari API Penilaian SDN 15 Bunga Pasang.');
  }
  return json.data;
}

export function getSession() {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || !parsed.token || !parsed.user) return null;
    return parsed;
  } catch (_) {
    return null;
  }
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

export async function callApi(action, params = {}, options = {}) {
  const url = getGasUrl();
  if (!url || url.includes('GANTI_DENGAN_DEPLOYMENT_ID')) {
    throw new Error('URL backend (VITE_GAS_URL) belum diatur. Klik tombol Pengaturan Server di halaman Login atau isi frontend/.env.');
  }

  const sess = getSession();
  const token = options.token !== undefined ? options.token : (sess ? sess.token : '');

  const bodyObj = {
    ...params,
    action,
    ...(token ? { token } : {})
  };

  let response;
  try {
    response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'text/plain;charset=utf-8'
      },
      body: JSON.stringify(bodyObj),
      redirect: 'follow'
    });
  } catch (_) {
    throw new Error(
      'Gagal menghubungi server Google Apps Script. Klik Pengaturan Server untuk memastikan URL /exec aktif dan dideploy melalui Editor Apps Script (Who has access: Anyone).'
    );
  }

  if (!response.ok) {
    throw new Error(
      'Server mengembalikan HTTP ' + response.status + '. Buat deployment Web App baru di Editor Apps Script lalu perbarui URL /exec.'
    );
  }

  let json;
  try {
    json = await response.json();
  } catch (_) {
    throw new Error('Respons server bukan JSON. Pastikan Web App di-deploy dengan akses Anyone.');
  }

  if (!json || json.ok !== true) {
    const code = (json && json.code) || 'ERR';
    const errMsg = (json && json.error) || 'Permintaan ditolak oleh server.';
    if (code === 'UNAUTHORIZED' && action !== 'login') {
      clearSession();
      if (typeof unauthorizedHandler === 'function') {
        unauthorizedHandler(errMsg);
      }
    }
    const err = new Error(errMsg);
    err.code = code;
    throw err;
  }

  if (action === 'login') return { ...json.data, gasUrl: url };
  return json.data;
}
