const DEFAULT_SUPABASE_URL = 'https://mtzcnnjyhqpznrcvddhv.supabase.co';
const PAGE_SIZE = 1000;

export class ApiError extends Error {
  constructor(message, code = 'SERVER_ERROR', status = 400) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.status = status;
  }
}

function getDbConfig() {
  const url = String(process.env.SUPABASE_URL || DEFAULT_SUPABASE_URL).trim().replace(/\/+$/, '');
  const key = String(process.env.SUPABASE_SECRET_KEY || '').trim();
  if (!key) throw new ApiError('Konfigurasi database server belum lengkap.', 'CONFIG_ERROR', 503);
  return { url, key };
}

function buildQuery(params = {}) {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null || v === '') continue;
    if (Array.isArray(v)) {
      v.forEach(item => qs.append(k, String(item)));
    } else {
      qs.append(k, String(v));
    }
  }
  const str = qs.toString();
  return str ? `?${str}` : '';
}

async function pgFetch(path, { method = 'GET', headers = {}, body, timeoutMs = 15000 } = {}) {
  const { url, key } = getDbConfig();
  const res = await fetch(`${url}/rest/v1/${path}`, {
    method,
    redirect: 'error',
    signal: AbortSignal.timeout(timeoutMs),
    headers: {
      apikey: key,
      Accept: 'application/json',
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...headers
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {})
  });

  if (!res.ok) {
    let detail = '';
    try {
      const errJson = await res.json();
      detail = errJson?.message || errJson?.error || '';
    } catch {
      detail = `HTTP ${res.status}`;
    }
    throw new ApiError(
      detail ? `Database error: ${detail}` : `Permintaan database gagal (HTTP ${res.status}).`,
      'DATABASE_ERROR',
      res.status >= 500 ? 502 : 400
    );
  }

  if (res.status === 204) return null;
  const text = await res.text();
  return text ? JSON.parse(text) : null;
}

export async function dbSelect(table, query = {}, { paginate = true, timeoutMs = 15000 } = {}) {
  const hasLimit = query.limit !== undefined && query.limit !== null;
  const qs = buildQuery(query);
  if (!paginate || hasLimit) {
    const data = await pgFetch(`${table}${qs}`, { method: 'GET', timeoutMs });
    return Array.isArray(data) ? data : [];
  }

  const all = [];
  for (let offset = 0; offset < 50000; offset += PAGE_SIZE) {
    const chunk = await pgFetch(`${table}${qs}`, {
      method: 'GET',
      headers: { Range: `${offset}-${offset + PAGE_SIZE - 1}`, 'Range-Unit': 'items' },
      timeoutMs
    });
    if (!Array.isArray(chunk) || chunk.length === 0) break;
    all.push(...chunk);
    if (chunk.length < PAGE_SIZE) break;
  }
  return all;
}

export async function dbSelectOne(table, query = {}) {
  const rows = await dbSelect(table, { ...query, limit: 1 }, { paginate: false });
  return rows[0] || null;
}

export async function dbInsert(table, rows, { returning = false } = {}) {
  const list = Array.isArray(rows) ? rows : [rows];
  if (list.length === 0) return [];
  return pgFetch(table, {
    method: 'POST',
    headers: { Prefer: returning ? 'return=representation' : 'return=minimal' },
    body: list
  });
}

export async function dbUpsert(table, rows, { onConflict, returning = false } = {}) {
  const list = Array.isArray(rows) ? rows : [rows];
  if (list.length === 0) return [];
  const qs = onConflict ? `?on_conflict=${encodeURIComponent(onConflict)}` : '';
  const prefer = `resolution=merge-duplicates,${returning ? 'return=representation' : 'return=minimal'}`;
  return pgFetch(`${table}${qs}`, {
    method: 'POST',
    headers: { Prefer: prefer },
    body: list
  });
}

export async function dbUpdate(table, matchQuery, patch, { returning = false } = {}) {
  const qs = buildQuery(matchQuery);
  if (!qs) throw new ApiError('Filter pembaruan wajib diisi.', 'INVALID_INPUT', 400);
  return pgFetch(`${table}${qs}`, {
    method: 'PATCH',
    headers: { Prefer: returning ? 'return=representation' : 'return=minimal' },
    body: patch
  });
}

export async function dbDelete(table, matchQuery) {
  const qs = buildQuery(matchQuery);
  if (!qs) throw new ApiError('Filter penghapusan wajib diisi.', 'INVALID_INPUT', 400);
  return pgFetch(`${table}${qs}`, {
    method: 'DELETE',
    headers: { Prefer: 'return=minimal' }
  });
}

export function eq(val) {
  return `eq.${val}`;
}

export function inList(values) {
  const clean = (values || []).map(v => `"${String(v).replace(/"/g, '\\"')}"`).join(',');
  return `in.(${clean})`;
}
