import { createHmac, randomUUID } from 'node:crypto';
import { normalizeGasUrl } from '../gasUrl.js';
import { ApiError } from './db.js';

export async function callGasBridge(action, payload = {}, timeoutMs = 25000) {
  const url = normalizeGasUrl(process.env.GAS_BRIDGE_URL);
  const secret = String(process.env.SISFO_BRIDGE_SECRET || '');
  if (!url || secret.length < 32) {
    throw new ApiError('Konfigurasi jembatan GAS belum lengkap.', 'CONFIG_ERROR', 503);
  }
  const sign = text => createHmac('sha256', secret).update(text).digest('hex');
  const request = JSON.stringify({
    action,
    time: Date.now(),
    nonce: randomUUID(),
    ...payload
  });
  let res;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action: 'sisfoBridge', request, signature: sign(request) }),
      signal: AbortSignal.timeout(timeoutMs)
    });
  } catch {
    throw new ApiError('Gagal menghubungi jembatan Google Apps Script.', 'BRIDGE_ERROR', 502);
  }
  if (!res.ok) throw new ApiError('Jembatan GAS mengembalikan error HTTP.', 'BRIDGE_ERROR', 502);
  const json = await res.json();
  if (!json || json.ok !== true) {
    const code = json?.code || 'BRIDGE_ERROR';
    const status = code === 'UNAUTHORIZED' ? 401 : code === 'FORBIDDEN' ? 403 : 502;
    throw new ApiError(json?.error || 'Permintaan jembatan GAS ditolak.', code, status);
  }
  return json.data;
}
