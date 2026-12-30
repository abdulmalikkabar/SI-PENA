import assert from 'node:assert/strict';
import test from 'node:test';
import {
  decryptSecret,
  encryptSecret,
  getAiKeyStatus,
  resolveActiveGeminiKey,
  saveAiKey
} from '../lib/hybrid/aiKeyStore.js';
import { getConfig, saveConfigBatch } from '../lib/hybrid/roster.js';
import { buildGeminiEndpoint } from '../api/ai.js';

function createMockSupabaseFetch(initialRows = []) {
  const rows = initialRows.map(r => ({ ...r }));
  return async (url, options = {}) => {
    const parsed = new URL(url);
    const method = (options.method || 'GET').toUpperCase();
    const isPnConfig = parsed.pathname.endsWith('/pn_config');
    if (!isPnConfig) {
      return new Response(JSON.stringify([]), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    if (method === 'GET') {
      return new Response(JSON.stringify(rows), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    if (method === 'POST') {
      const payload = JSON.parse(options.body || '[]');
      const list = Array.isArray(payload) ? payload : [payload];
      for (const item of list) {
        const idx = rows.findIndex(r => r.key === item.key);
        if (idx >= 0) rows[idx] = { ...rows[idx], ...item };
        else rows.push({ ...item });
      }
      return new Response(JSON.stringify(list), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    if (method === 'DELETE') {
      const keyFilter = parsed.searchParams.get('key') || '';
      const targetKey = keyFilter.replace(/^eq\./, '');
      const idx = rows.findIndex(r => r.key === targetKey);
      if (idx >= 0) rows.splice(idx, 1);
      return new Response(null, { status: 204 });
    }
    return new Response(JSON.stringify([]), { status: 200, headers: { 'content-type': 'application/json' } });
  };
}

test('encryptSecret dan decryptSecret melakukan enkripsi AES-256-GCM bolak-balik dan menolak manipulasi', () => {
  const prevSecret = process.env.SISFO_BRIDGE_SECRET;
  process.env.SISFO_BRIDGE_SECRET = 'test-secret-key-minimum-16-chars-ok';
  try {
    const plain = 'AIzaSyTEST1234567890ABCDEFGHIJKLMN';
    const cipher = encryptSecret(plain);
    assert.ok(cipher.startsWith('v1:'));
    assert.ok(!cipher.includes(plain));
    assert.equal(decryptSecret(cipher), plain);
    // Manipulasi ciphertext harus gagal (mengembalikan string kosong)
    const tampered = `${cipher.slice(0, -2)}00`;
    assert.equal(decryptSecret(tampered), '');
  } finally {
    if (prevSecret === undefined) delete process.env.SISFO_BRIDGE_SECRET;
    else process.env.SISFO_BRIDGE_SECRET = prevSecret;
  }
});

test('saveAiKey menegakkan RBAC, prioritas Pribadi > Sekolah > Server, dan getConfig menyaring kunci rahasia', async () => {
  const prevFetch = globalThis.fetch;
  const prevEnv = {
    SUPABASE_URL: process.env.SUPABASE_URL,
    SUPABASE_SECRET_KEY: process.env.SUPABASE_SECRET_KEY,
    SISFO_BRIDGE_SECRET: process.env.SISFO_BRIDGE_SECRET,
    GEMINI_API_KEY: process.env.GEMINI_API_KEY
  };

  process.env.SUPABASE_URL = 'https://example.supabase.co';
  process.env.SUPABASE_SECRET_KEY = 'sb_secret_test_key_0123456789';
  process.env.SISFO_BRIDGE_SECRET = 'test-secret-key-minimum-16-chars-ok';
  process.env.GEMINI_API_KEY = 'AIzaSyENV_FALLBACK_KEY_1234567890';

  const guru = { role: 'WALI', nip: '198001012005011001', nama: 'Guru Uji' };
  const admin = { role: 'ADMIN', nip: '197901012005011002', nama: 'Operator Uji' };

  globalThis.fetch = createMockSupabaseFetch([
    { key: 'nama_sekolah', value: 'SDN 15 Bunga Pasang', keterangan: '' },
    { key: 'gas_bridge_url', value: 'https://script.google.com/macros/s/secret/exec', keterangan: '' }
  ]);

  try {
    // 1. Awal: belum ada kunci DB -> jatuh ke SERVER env
    let st = await getAiKeyStatus(guru);
    assert.equal(st.activeSource, 'SERVER');
    assert.equal(st.hasPersonalKey, false);
    assert.equal(st.hasSchoolKey, false);

    // 2. Guru dilarang menyimpan kunci sekolah
    await assert.rejects(
      () => saveAiKey({ scope: 'school', apiKey: 'AIzaSySCHOOL_KEY_123456789012345' }, guru),
      (err) => err.code === 'FORBIDDEN' && err.status === 403
    );

    // 3. Admin menyimpan kunci sekolah -> Guru otomatis mendapat prioritas SEKOLAH
    await saveAiKey({ scope: 'school', apiKey: 'AIzaSySCHOOL_KEY_123456789012345' }, admin);
    st = await getAiKeyStatus(guru);
    assert.equal(st.activeSource, 'SEKOLAH');
    assert.equal(st.hasSchoolKey, true);
    assert.equal(st.schoolHint, 'AIza...2345');
    let resolved = await resolveActiveGeminiKey(guru);
    assert.equal(resolved.source, 'SEKOLAH');
    assert.equal(resolved.apiKey, 'AIzaSySCHOOL_KEY_123456789012345');

    // 4. Guru menyimpan kunci pribadi -> prioritas berubah ke PRIBADI
    await saveAiKey({ scope: 'personal', apiKey: 'AIzaSyPERSONAL_KEY_9876543210987' }, guru);
    st = await getAiKeyStatus(guru);
    assert.equal(st.activeSource, 'PRIBADI');
    assert.equal(st.hasPersonalKey, true);
    assert.equal(st.personalHint, 'AIza...0987');
    resolved = await resolveActiveGeminiKey(guru);
    assert.equal(resolved.source, 'PRIBADI');
    assert.equal(resolved.apiKey, 'AIzaSyPERSONAL_KEY_9876543210987');

    // 5. getConfig() tidak pernah membocorkan ai_key_* atau gas_bridge_url
    const cfg = await getConfig();
    assert.equal(cfg.nama_sekolah, 'SDN 15 Bunga Pasang');
    assert.equal(cfg.gas_bridge_url, undefined);
    assert.equal(cfg.ai_key_school, undefined);
    assert.equal(Object.keys(cfg).some(k => k.startsWith('ai_key_')), false);

    // 6. saveConfigBatch() mengabaikan percobaan menimpa ai_key_*
    await saveConfigBatch({ ai_key_school: 'plain-overwrite', nama_sekolah: 'SDN 15 BP' });
    resolved = await resolveActiveGeminiKey(admin);
    assert.equal(resolved.apiKey, 'AIzaSySCHOOL_KEY_123456789012345');

    // 7. Hapus kunci pribadi -> kembali ke SEKOLAH
    await saveAiKey({ scope: 'personal', apiKey: '' }, guru);
    st = await getAiKeyStatus(guru);
    assert.equal(st.activeSource, 'SEKOLAH');
    assert.equal(st.hasPersonalKey, false);
  } finally {
    globalThis.fetch = prevFetch;
    for (const [k, v] of Object.entries(prevEnv)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
});

test('buildGeminiEndpoint mengarahkan kunci AQ.* ke Vertex AI Express dan AIza* ke Google AI Studio', () => {
  const vertex = buildGeminiEndpoint('gemini-2.5-flash', 'AQ.Ab8RN6ExampleKeyW96A');
  assert.equal(vertex.provider, 'Vertex AI Express');
  assert.equal(vertex.url, 'https://aiplatform.googleapis.com/v1/publishers/google/models/gemini-2.5-flash:generateContent');

  const studio = buildGeminiEndpoint('gemini-2.5-flash', 'AIzaSyExampleStudioKey1234');
  assert.equal(studio.provider, 'Google AI Studio');
  assert.equal(studio.url, 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent');
});
