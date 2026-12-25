import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { randomBytes, createHmac } from 'node:crypto';
import api from '../api/sisfo.js';

test('Pratinjau dan simpan melalui router GAS simulasi', async t => {
  const secret = randomBytes(32).toString('hex');
  const url = 'https://script.google.com/macros/s/test/exec';
  const token = randomBytes(24).toString('hex');
  const original = process.env;
  process.env = { GAS_BRIDGE_URL: url, SISFO_BRIDGE_SECRET: secret, SUPABASE_SECRET_KEY: 'mock' };
  t.after(() => { process.env = original; });
  const cache = new Map();
  let name = 'Siswa Uji';
  const sheet = { getLastRow: () => 5, getRange: (_, col) => ({ getDisplayValues: () => col === 43 ? [['I']] : [[name,'001','L','0000000001']] }) };
  const ctx = vm.createContext({
    PropertiesService: { getScriptProperties: () => ({ getProperty: () => secret }) },
    Utilities: { Charset: {}, computeHmacSha256Signature: (text,key) => [...new Int8Array(createHmac('sha256',key).update(text).digest())] },
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) },
    CacheService: { getScriptCache: () => ({ get: k => cache.get(k), put: (k,v) => cache.set(k,v) }) },
    ok_: data => ({ok:true,data}), fail_: (error,code) => ({ok:false,error,code}),
    getSpreadsheet_: () => ({ getSheetByName: () => sheet }), EXISTING_SHEETS: {}, SISWA_HEADER_NOISE_: [],
    normalizeNisn_: s => s, normalizeKelas_: s => s,
    getReferensiGtk_: () => ({ guru: [{nama:'Guru Uji',nik:'private',mapel:['A, B']}] }),
    readMutasiTab_: () => [{nama:'Mutasi',ttl:'private'}]
  });
  for (const file of ['04_Auth_Kalender','08_SisfoBridge','99_Router']) vm.runInContext(readFileSync(new URL(`../../backend-gas/${file}.gs`,import.meta.url),'utf8'),ctx);
  const writes = [];
  let last;
  t.mock.method(globalThis,'fetch',async (target,opts) => {
    if (target === url) {
      last = { postData: {contents:opts.body} };
      const result = ctx.doPost(last);
      if (JSON.parse(JSON.parse(opts.body).request).action === 'previewSisfo') assert.equal(result.data?.snapshot,undefined);
      return {ok:true,json:async()=>result};
    }
    assert.equal(new URL(target).pathname,'/rest/v1/sisfo_snapshot');
    assert.equal(opts.headers.apikey,'mock');
    writes.push(JSON.parse(opts.body));
    return {ok:true};
  });
  const call = (action='previewSisfo',confirmation) => api({method:'POST',body:{action,token,confirmation,role:'ADMIN'}},{setHeader(){},status(status){return {json:body=>({status,...body})}}});
  assert.equal((await call()).status,503);
  process.env.SISFO_SYNC_MODE='preview';
  assert.equal((await call()).status,401);
  cache.set('sess_'+token,JSON.stringify({role:'WALI'}));
  assert.equal((await call()).status,403);
  cache.set('sess_'+token,JSON.stringify({role:'ADMIN',nama:'Operator'}));
  const preview = await call();
  assert.equal(preview.status,200);
  assert.equal(ctx.doPost(last).code,'FORBIDDEN');
  assert.equal(JSON.stringify(preview).includes(name),false);
  assert.equal((await call('syncSisfo',preview.data.confirmation)).status,403);
  process.env.SISFO_SYNC_MODE='write';
  assert.equal((await call('syncSisfo')).status,409);
  name='Berubah';
  assert.equal((await call('syncSisfo',preview.data.confirmation)).status,409);
  assert.equal(writes.length,0);
  assert.equal((await call('syncSisfo',(await call()).data.confirmation)).status,200);
  assert.equal(writes.length,1);
  assert.equal(writes[0].payload.siswa[0].nisn,'0000000001');
  assert.equal(writes[0].payload.gtk[0].mapel[0],'A, B');
  assert.equal(JSON.stringify(writes).includes('private'),false);
});
