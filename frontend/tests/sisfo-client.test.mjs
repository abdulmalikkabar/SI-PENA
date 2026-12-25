import { test } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'vite';
import { fileURLToPath } from 'node:url';

const server = 'https://script.google.com/macros/s/example/exec';
const other = 'https://script.google.com/macros/s/other/exec';
const token = 'a'.repeat(48);
const confirmation = `${Date.now() + 300000}.${'b'.repeat(64)}`;
const counts = { siswa: 3, gtk: 1, masuk: 0, keluar: 1 };

test('Klien SISFO membatasi sesi, tujuan, dan konfirmasi', async t => {
  const output = await build({
    configFile: false, envFile: false, logLevel: 'silent',
    define: { 'import.meta.env.VITE_GAS_URL': JSON.stringify(server) },
    root: fileURLToPath(new URL('../', import.meta.url)),
    build: { write: false, lib: { entry: 'tests/sisfo-entry.js', formats: ['es'], fileName: 'test' } }
  });
  const client = await import('data:text/javascript;base64,' + Buffer.from(output[0].output[0].code).toString('base64'));
  const store = new Map();
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: k => store.get(k), setItem: (k,v) => store.set(k,v), removeItem: k => store.delete(k)
  } });
  t.after(() => { if (original) Object.defineProperty(globalThis, 'localStorage', original); else delete globalThis.localStorage; });
  const user = { role: 'ADMIN' };
  const requests = [];
  let reply = { ok: true, data: { counts, canSave: true, confirmation } };
  t.mock.method(globalThis, 'fetch', async (url, opts) => {
    if (url === server) {
      const body = JSON.parse(opts.body);
      assert.equal(body.token, body.action === 'login' ? undefined : token);
      return Response.json({ ok: true, data: { token, user, gasUrl: other } });
    }
    requests.push({url, opts});
    return Response.json(reply);
  });
  const preview = () => client.callSisfo('previewSisfo');
  await assert.rejects(preview, /Sesi/);
  client.setSession(token, {role:'KEPSEK'}, server);
  await assert.rejects(preview, /ditolak/);
  const legacyKey = 'sd15bp_gas_url_override';
  store.set(legacyKey, other);
  for (const source of [other, undefined]) {
    client.setSession(token, user, source);
    assert.match(client.prepareSession(), /masuk kembali/);
    assert.equal(client.getSession(), null);
    await assert.rejects(preview, /Sesi/);
  }
  assert.equal(store.has(legacyKey), false);
  store.set(legacyKey, other);
  const login = await client.callApi('login');
  assert.equal(login.gasUrl, server);
  client.setSession(login.token, login.user, login.gasUrl);
  assert.equal(client.prepareSession(), '');
  assert.equal(store.has(legacyKey), false);
  assert.equal(client.getSession().token, token);
  await client.callApi('getBootstrap');
  await assert.rejects(client.callSisfo('syncSisfo'), /pratinjau/);
  assert.equal(requests.length, 0);
  assert.deepEqual(await preview(), reply.data);
  assert.equal(requests[0].url, '/api/sisfo');
  assert.equal(requests[0].opts.redirect, 'error');
  assert.deepEqual(JSON.parse(requests[0].opts.body), {action:'previewSisfo',token});
  reply = {ok:true,data:{counts}};
  assert.deepEqual(await client.callSisfo('syncSisfo', confirmation), {counts});
  assert.equal(JSON.parse(requests[1].opts.body).confirmation, confirmation);
  await assert.rejects(preview, /gagal/);
  reply = {ok:false,code:'CHANGED',error:'internal'};
  await assert.rejects(preview, /berubah/);
});
