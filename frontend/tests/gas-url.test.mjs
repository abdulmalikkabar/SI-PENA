import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeGasUrl, resolveGasUrl } from '../lib/gasUrl.js';

const login = 'https://script.google.com/macros/s/example-test/exec';
const bridge = 'https://script.google.com/macros/s/example_bridge/exec';

test('URL login valid tetap diutamakan', () => {
  assert.equal(resolveGasUrl({ VITE_GAS_URL: ` "${login}/" `, GAS_BRIDGE_URL: bridge }), login);
});

test('URL kosong atau placeholder memakai URL penghubung yang valid', () => {
  for (const value of [undefined, '', ' ', login.replace('example-test', 'GANTI_DENGAN_DEPLOYMENT_ID')]) {
    assert.equal(resolveGasUrl({ VITE_GAS_URL: value, GAS_BRIDGE_URL: bridge }), bridge);
  }
});

test('Alamat asing dan URL dengan parameter tidak diteruskan ke browser', () => {
  for (const value of ['https://example.org/exec', `${login}?key=test`, `${login}#test`, login.replace('https:', 'http:'), login.replace('/exec', '/dev')]) {
    assert.equal(normalizeGasUrl(value), '');
    assert.equal(resolveGasUrl({ GAS_BRIDGE_URL: value }), '');
  }
});
