import { test } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'vite';
import { fileURLToPath } from 'node:url';

const token = 'a'.repeat(48);
const confirmation = `${Date.now() + 300000}.${'b'.repeat(64)}`;
const counts = { siswa: 3, gtk: 1, masuk: 0, keluar: 1 };

test('Klien Hybrid dan SISFO membatasi sesi, tujuan same-origin, dan konfirmasi', async t => {
  const output = await build({
    configFile: false, envFile: false, logLevel: 'silent',
    root: fileURLToPath(new URL('../', import.meta.url)),
    build: { write: false, lib: { entry: 'tests/sisfo-entry.js', formats: ['es'], fileName: 'test' } }
  });
  const client = await import('data:text/javascript;base64,' + Buffer.from(output[0].output[0].code).toString('base64'));
  const store = new Map();
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: k => store.delete(k)
  } });
  t.after(() => { if (original) Object.defineProperty(globalThis, 'localStorage', original); else delete globalThis.localStorage; });
  const user = { role: 'ADMIN' };
  const requests = [];
  let reply = { ok: true, data: { counts, canSave: true, confirmation } };
  t.mock.method(globalThis, 'fetch', async (url, opts) => {
    if (url === '/api/app') {
      const body = JSON.parse(opts.body);
      assert.equal(body.token, body.action === 'login' ? undefined : token);
      return Response.json({ ok: true, data: { token, user } });
    }
    requests.push({ url, opts });
    return Response.json(reply);
  });
  const preview = () => client.callSisfo('previewSisfo');
  await assert.rejects(preview, /Sesi/);
  client.setSession(token, { role: 'KEPSEK' });
  await assert.rejects(preview, /ditolak/);

  store.clear();
  store.set('sd15bp_session_v1', JSON.stringify({ token, user }));
  store.set('sd15bp_gas_url_override', 'https://script.google.com/macros/s/other/exec');
  assert.match(client.prepareSession(), /Database Hybrid/);
  assert.equal(store.has('sd15bp_session_v1'), false);
  assert.equal(store.has('sd15bp_gas_url_override'), false);

  const login = await client.callApi('login');
  client.setSession(login.token, login.user);
  assert.equal(client.prepareSession(), '');
  assert.equal(client.getSession().token, token);
  await client.callApi('getBootstrap');

  await assert.rejects(client.callSisfo('syncSisfo'), /pratinjau/);
  assert.equal(requests.length, 0);
  assert.deepEqual(await preview(), reply.data);
  assert.equal(requests[0].url, '/api/sisfo');
  assert.equal(requests[0].opts.redirect, 'error');
  assert.deepEqual(JSON.parse(requests[0].opts.body), { action: 'previewSisfo', token });
  reply = { ok: true, data: { counts } };
  assert.deepEqual(await client.callSisfo('syncSisfo', confirmation), { counts });
  assert.equal(JSON.parse(requests[1].opts.body).confirmation, confirmation);
  await assert.rejects(preview, /gagal/);
  reply = { ok: false, code: 'CHANGED', error: 'internal' };
  await assert.rejects(preview, /berubah/);
});
