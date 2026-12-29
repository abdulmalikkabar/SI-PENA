import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { ApiError, dbDelete, dbSelect, dbUpsert, eq } from './db.js';
import { normalizeNip } from './utils.js';

const SCHOOL_KEY = 'ai_key_school';
const USER_KEY_PREFIX = 'ai_key_user:';

function getEncryptionKey() {
  const secret = String(process.env.SISFO_BRIDGE_SECRET || process.env.SUPABASE_SECRET_KEY || '');
  if (secret.length < 16) {
    throw new ApiError('Kunci enkripsi server belum tersedia.', 'CONFIG_ERROR', 503);
  }
  return createHash('sha256').update(`sipena-ai-key-v1:${secret}`, 'utf8').digest();
}

export function encryptSecret(plain) {
  const key = getEncryptionKey();
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const enc = Buffer.concat([cipher.update(String(plain), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1:${iv.toString('hex')}:${tag.toString('hex')}:${enc.toString('hex')}`;
}

export function decryptSecret(stored) {
  const raw = String(stored || '').trim();
  if (!raw.startsWith('v1:')) return '';
  const parts = raw.split(':');
  if (parts.length !== 4) return '';
  try {
    const key = getEncryptionKey();
    const iv = Buffer.from(parts[1], 'hex');
    const tag = Buffer.from(parts[2], 'hex');
    const enc = Buffer.from(parts[3], 'hex');
    const decipher = createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(enc), decipher.final()]).toString('utf8');
  } catch {
    return '';
  }
}

function userKeyId(user) {
  const raw = (user?.nip && user.nip !== '-' ? user.nip : user?.idGtk) || user?.nama || '';
  const norm = normalizeNip(raw) || String(raw).trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '_');
  if (!norm) throw new ApiError('Identitas akun tidak ditemukan.', 'INVALID_INPUT', 400);
  return `${USER_KEY_PREFIX}${norm}`;
}

function maskHint(key) {
  const clean = String(key || '').trim();
  if (clean.length < 8) return '****';
  return `${clean.slice(0, 4)}...${clean.slice(-4)}`;
}

export async function getAiKeyStatus(user) {
  const uKey = userKeyId(user);
  const rows = await dbSelect('pn_config', { select: 'key,value,keterangan' });
  const personalRow = rows.find(r => r.key === uKey);
  const schoolRow = rows.find(r => r.key === SCHOOL_KEY);

  const hasPersonalKey = Boolean(personalRow && personalRow.value && decryptSecret(personalRow.value));
  const hasSchoolKey = Boolean(schoolRow && schoolRow.value && decryptSecret(schoolRow.value));
  const hasEnvKey = Boolean(String(process.env.GEMINI_API_KEY || '').trim());

  let activeSource = 'BELUM_DIATUR';
  if (hasPersonalKey) activeSource = 'PRIBADI';
  else if (hasSchoolKey) activeSource = 'SEKOLAH';
  else if (hasEnvKey) activeSource = 'SERVER';

  return {
    hasPersonalKey,
    personalHint: hasPersonalKey ? (personalRow.keterangan || 'Tersimpan') : '',
    hasSchoolKey,
    schoolHint: hasSchoolKey ? (schoolRow.keterangan || 'Tersimpan') : '',
    hasEnvKey,
    activeSource
  };
}

export async function saveAiKey({ scope = 'personal', apiKey = '' } = {}, user) {
  const cleanScope = String(scope || 'personal').trim().toLowerCase();
  if (cleanScope === 'school' && user?.role !== 'ADMIN') {
    throw new ApiError('FORBIDDEN: Hanya Operator (ADMIN) yang dapat mengatur API Key sekolah.', 'FORBIDDEN', 403);
  }
  if (cleanScope !== 'personal' && cleanScope !== 'school') {
    throw new ApiError('Scope API Key tidak valid.', 'INVALID_INPUT', 400);
  }

  const dbKey = cleanScope === 'school' ? SCHOOL_KEY : userKeyId(user);
  const trimmed = String(apiKey || '').trim();

  if (!trimmed) {
    await dbDelete('pn_config', { key: eq(dbKey) });
    return { ...(await getAiKeyStatus(user)), action: 'deleted', scope: cleanScope };
  }

  if (trimmed.length < 20 || trimmed.length > 200 || /\s/.test(trimmed)) {
    throw new ApiError('Format Gemini API Key tidak valid. Pastikan tidak ada spasi dan salin kunci lengkap dari Google AI Studio.', 'INVALID_INPUT', 400);
  }

  const encrypted = encryptSecret(trimmed);
  await dbUpsert(
    'pn_config',
    {
      key: dbKey,
      value: encrypted,
      keterangan: maskHint(trimmed),
      updated_at: new Date().toISOString()
    },
    { onConflict: 'key' }
  );

  return { ...(await getAiKeyStatus(user)), action: 'saved', scope: cleanScope };
}

export async function resolveActiveGeminiKey(user) {
  try {
    const uKey = userKeyId(user);
    const rows = await dbSelect('pn_config', { select: 'key,value' });
    const personalRow = rows.find(r => r.key === uKey);
    if (personalRow?.value) {
      const dec = decryptSecret(personalRow.value);
      if (dec) return { apiKey: dec, source: 'PRIBADI' };
    }
    const schoolRow = rows.find(r => r.key === SCHOOL_KEY);
    if (schoolRow?.value) {
      const dec = decryptSecret(schoolRow.value);
      if (dec) return { apiKey: dec, source: 'SEKOLAH' };
    }
  } catch {
    // Fallback to env var
  }
  const envKey = String(process.env.GEMINI_API_KEY || '').trim();
  if (envKey) return { apiKey: envKey, source: 'SERVER' };
  return { apiKey: '', source: 'BELUM_DIATUR' };
}
