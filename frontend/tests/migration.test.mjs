import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { randomBytes, createHmac } from 'node:crypto';
import migration from '../api/migration.js';

const script = name => readFileSync(new URL(`../../backend-gas/${name}.gs`, import.meta.url), 'utf8');

test('Migrasi dari router GAS ke RPC simulasi: akses, validasi, konfirmasi dan perubahan data', async t => {
  const original = process.env;
  const url = 'https://script.google.com/macros/s/test/exec';
  const secret = randomBytes(32).toString('hex');
  const token = randomBytes(24).toString('hex');
  process.env = { GAS_BRIDGE_URL: url, SISFO_BRIDGE_SECRET: secret, SUPABASE_SECRET_KEY: 'mock', SISFO_SYNC_MODE: 'write' };
  t.after(() => { process.env = original; });
  const cache = new Map();
  const requested = new Set();
  const ctx = vm.createContext({
    PropertiesService: { getScriptProperties: () => ({getProperty: () => secret}) },
    Utilities: { Charset: {}, computeHmacSha256Signature: (s,k) => [...new Int8Array(createHmac('sha256',k).update(s).digest())] },
    LockService: { getScriptLock: () => ({tryLock: () => true, releaseLock(){}}) },
    CacheService: { getScriptCache: () => ({ get: k => cache.get(k), put: (k,v) => cache.set(k,v) }) }
  });
  for (const name of ['01_Config_Utils','04_Auth_Kalender','08_SisfoBridge','10_LegacyExport','99_Router']) vm.runInContext(script(name), ctx);
  const schema = vm.runInContext('PN_SCHEMAS',ctx);
  const sheets = Object.fromEntries(Object.entries(schema).map(([table,fields]) => [table,[[...fields]]]));
  sheets.pn_config.push(['nama_sekolah','privat','']);
  sheets.pn_ujian_periode.push(['2026/2027','I','Kelas 1','Matematika','0012345678','0','','{}','','']);
  ctx.ok_ = data => ({ok:true,data});
  ctx.fail_ = (error,code) => ({ok:false,error,code});
  ctx.getSpreadsheet_ = () => ({ getSheetByName(table) {
    requested.add(table);
    const values = sheets[table];
    return {getLastRow:()=>values.length,getLastColumn:()=>values[0].length,
      getRange:()=>({getValues:()=>values,getDisplayValues:()=>values})};
  } });
  let writes = 0, conflict = false, committed = false, lastRequest, badSignature = false;
  const rpcBodies = [];
  t.mock.method(globalThis, 'fetch', async (target,options) => {
    const body = JSON.parse(options.body);
    if (target === url) {
      lastRequest = {postData:{contents:options.body}};
      const result = ctx.doPost(lastRequest);
      if (badSignature) result.data.signature = '0'.repeat(64);
      return Response.json(result);
    }
    assert.equal(new URL(target).pathname,'/rest/v1/rpc/sipena_import_legacy');
    assert.equal(options.headers.apikey,'mock');
    rpcBodies.push(body);
    const summary = Object.entries(body.p_rows).map(([table,rows])=>({table,source:rows.length,
      insert: conflict || committed ? 0 : rows.length, updated:0, skip:committed ? rows.length : 0, conflict:conflict ? rows.length : 0}));
    if (body.p_commit) {
      assert.deepEqual(body.p_expected, summary);
      writes++;
      committed = true;
    }
    return Response.json({summary});
  });
  const call = (confirmation, session=token) => migration({method:'POST', body:{action:confirmation?'commitMigration':'previewMigration',token:session,confirmation,role:'ADMIN',p_rows:{pn_auth:[]}}},
    {setHeader(){},status(status){return {json:body=>({status,...body})}}});
  assert.equal((await call()).code,'DISABLED');
  process.env.SISFO_MIGRATION_MODE = 'preview';
  assert.equal((await call()).status,401);
  cache.set('sess_'+token,JSON.stringify({role:'WALI'}));
  assert.equal((await call()).status,403);
  assert.equal(requested.size,0);
  cache.set('sess_'+token,JSON.stringify({role:'ADMIN'}));
  const first = await call();
  assert.equal(first.status,200);
  assert.equal(first.data.canSave,false);
  assert.equal(first.data.summary.length,20);
  assert.equal(requested.has('pn_auth'),false);
  assert.equal(requested.size,20);
  assert.equal(ctx.doPost(lastRequest).code,'FORBIDDEN');
  assert.equal(JSON.stringify(first).includes('privat'),false);
  assert.equal(JSON.stringify(first).includes('0012345678'),false);
  assert.equal(rpcBodies[0].p_rows.pn_ujian_periode[0].nilai_pts,0);
  assert.equal(rpcBodies[0].p_rows.pn_ujian_periode[0].nilai_sas,null);
  assert.equal((await call('x')).code,'READ_ONLY');
  process.env.SISFO_MIGRATION_MODE='write';
  badSignature=true;
  assert.equal((await call()).code,'SOURCE_ERROR');
  badSignature=false;
  sheets.pn_config.push(['unknown','privat','']);
  assert.equal((await call()).data.errors[0].row,3);
  sheets.pn_config.pop();
  sheets.pn_config[0][0]='bad';
  assert.equal((await call()).data.errors[0].row,1);
  sheets.pn_config[0][0]='key';
  sheets.pn_ujian_periode[1][5]='101';
  assert.equal((await call()).data.errors[0].row,2);
  sheets.pn_ujian_periode[1][5]='0';
  assert.equal(rpcBodies.length,1);
  const preview = await call();
  assert.equal(preview.data.canSave,true);
  const ticket = preview.data.confirmation;
  assert.equal((await call('1000000000000.'+'f'.repeat(64))).code,'PREVIEW_REQUIRED');
  const other = 'c'.repeat(48);
  cache.set('sess_'+other,JSON.stringify({role:'ADMIN'}));
  assert.equal((await call(ticket,other)).code,'CHANGED');
  sheets.pn_ujian_periode[1][5]='90';
  assert.equal((await call(ticket)).code,'CHANGED');
  sheets.pn_ujian_periode[1][5]='0';
  conflict=true;
  assert.equal((await call()).data.canSave,false);
  assert.equal((await call(ticket)).code,'CHANGED');
  conflict=false;
  assert.equal(writes,0);
  assert.equal((await call(ticket)).data.saved,true);
  assert.equal((await call(ticket)).code,'CHANGED');
  assert.equal((await call()).data.canSave,false);
  assert.equal(writes,1);
});
