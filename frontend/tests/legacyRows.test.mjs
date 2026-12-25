import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { convertLegacy, createMapelKey } from '../lib/legacyRows.js';

const tp = '2026/2027';
const scope = [tp, 'I', 'VI-A'];
const subject = [...scope, 'PJOK'];
const who = '0012345678';
const day = '2026-07-06';
const time = `${day} 07:00:00`;
const name = 'Pendidikan Jasmani, Olahraga, dan Kesehatan';
const meta = ['M06', name, 'Olahraga', 'PJOK', 'WAJIB', '6', '001', 'RATA_RATA', '70,5'];
const header = ['H1', ...subject, 'TP1', 'Tes', '', '', '1,5', 'TIDAK', ''];
const settings = [...subject, '', '1', '2', 'BOBOT_TP|40|10|50', 'YA', '', time];
const fixture = {
  pn_config: ['tahun_pelajaran', tp, ''],
  pn_mapel_meta: meta,
  pn_periode_setting: settings,
  pn_kalender: [day, tp, 'I', 'LIBUR', '', '6A', 'TIDAK', time],
  pn_siswa_non_dapodik: ['TEMP-1', '', 'Contoh', '6A', '001', '', '', '', time],
  pn_absen_log: [day, ...scope, 'TEMP-1', 's', '', '', time],
  pn_absen_rekap: [tp, 'II', '2', '6A', who, '1', '0', '2', 'REKAP_MANUAL', time],
  pn_siswa_erapor_map: ['6A|Olahraga', who, 'B', 'C', '0001', '7'],
  pn_master_tp: ['TP1', ...subject, 'TP-1', 'Tujuan', 'uuid', 'H', '15.5', 'YA'],
  pn_formatif: ['F1', day, ...subject, who, 'TP1', '', 'B', '', '', ''],
  pn_nilai_harian_header: header,
  pn_nilai_harian_detail: ['H1', who, '0', '', '0', '', time],
  pn_ujian_periode: [...subject, who, '', '99,25', '{"TP1":"T"}', '', time],
  pn_kokurikuler: [...scope, who, '', '', '', time],
  pn_ekskul_wali: [...scope, who, '[{"nama":"Musik"}]', '', '0', '1', '', time],
  pn_portofolio: ['P1', day, ...scope, '', who, 'Judul', '', ''],
  pn_jurnal_guru: ['J1', day, ...subject, '000000000000000001', 'TP1', '', '20', '', ''],
  pn_rpp_prota_promes: ['R1', 'PROTA', ...subject, '', 'Judul', '{"a":1}', time],
  pn_jadwal_piket: [tp, '6A', 'PIKET', '[[1]]', time],
  pn_inventaris_kelas: ['I1', tp, '6A', 'Meja', '3', '2', '1', '0', '']
};

const tables = Object.fromEntries(Object.entries(fixture).reverse().map(([table, row]) => [table, [row]]));

test('all non-auth GAS columns map to SQL columns, regardless of input order', () => {
  const gas = readFileSync(new URL('../../backend-gas/01_Config_Utils.gs', import.meta.url), 'utf8');
  const schema = runInNewContext(`(${gas.match(/const PN_SCHEMAS = Object.freeze\((\{[\s\S]*?\})\);/)[1]})`);
  const sql = readFileSync(new URL('../../supabase/migrations/20261225163112_init_sipena_hybrid_schema.sql', import.meta.url), 'utf8');
  const { rows, errors } = convertLegacy({ ...tables, pn_auth: [['not imported']], pn_sessions: [[]] });
  assert.deepEqual(errors, []);
  assert.deepEqual(Object.keys(rows).sort(), Object.keys(schema).filter(t => t !== 'pn_auth').sort());
  for (const [table, [row]] of Object.entries(rows)) {
    const declaration = sql.split(`create table if not exists public.${table} (`)[1].split('\n);')[0];
    const fields = [...declaration.matchAll(/^\s+(\w+) (?:text|integer|numeric|boolean|date|jsonb|timestamptz)\b/gm)].map(m => m[1]);
    for (const field of Object.keys(row)) assert.ok(fields.includes(field), `${table}.${field}`);
    schema[table].forEach((field, index) => {
      const target = field.replace(/_json$/, '');
      assert.ok(target in row, `${table}.${field}`);
      if (typeof row[target] === 'string' && fixture[table][index] && !['kelas', 'kelas_baku', 'berlaku_kelas', 'status', 'bulan', 'kelas_mapel_key', 'metode_sas', 'updated_at'].includes(field)) {
        assert.equal(row[target], fixture[table][index], `${table}.${field}`);
      }
    });
  }
});

test('typed values retain zeroes, nulls, identities, order, and WIB instants', () => {
  const { rows } = convertLegacy(tables);
  const [setting] = rows.pn_periode_setting;
  assert.equal(setting.mapel_key, 'M06');
  assert.equal(setting.metode_sas, 'BOBOT_TP');
  assert.deepEqual(setting.bobot_sas, [40, 10, 50]);
  assert.equal(setting.dikunci_admin, true);
  assert.equal(setting.updated_at, `${day}T00:00:00.000Z`);
  assert.equal(rows.pn_kalender[0].berlaku_key, 'KELAS 6 A');
  assert.equal(rows.pn_kalender[0].masuk_efektif, false);
  assert.equal(rows.pn_absen_log[0].nisn, 'TEMP-1');
  assert.equal(rows.pn_absen_rekap[0].bulan, '2027-02');
  assert.equal(rows.pn_siswa_erapor_map[0].kelas_mapel_key, 'Kelas 6 A|M06');
  assert.equal(rows.pn_master_tp[0].urutan, 1);
  assert.equal(rows.pn_nilai_harian_header[0].tanggal, null);
  assert.equal(rows.pn_nilai_harian_header[0].masuk_pts, false);
  assert.equal(rows.pn_nilai_harian_header[0].bobot, 1.5);
  assert.equal(rows.pn_nilai_harian_detail[0].nilai_awal, 0);
  assert.equal(rows.pn_nilai_harian_detail[0].nilai_remedial, null);
  assert.equal(rows.pn_ujian_periode[0].nilai_sas, 99.25);
  assert.deepEqual(rows.pn_ujian_periode[0].override_tr, { TP1: 'T' });
  assert.equal(rows.pn_ekskul_wali[0].sakit_manual, null);
  assert.equal(rows.pn_ekskul_wali[0].izin_manual, 0);
  assert.deepEqual(rows.pn_ekskul_wali[0].ekskul, [{ nama: 'Musik' }]);
  assert.deepEqual(rows.pn_jadwal_piket[0].payload, [[1]]);
  assert.equal(rows.pn_inventaris_kelas[0].jumlah, 3);
});

test('normalizes aliases, detects composite duplicates and skips blank sheet rows', () => {
  const { rows, errors } = convertLegacy({ pn_mapel_meta: [meta], pn_periode_setting: [
    [...subject, '', '', '', 'RATA_RATA', '', '', `${day}T00:00:00.000Z`],
    Array(11).fill(''), [tp, 'I', 'Kelas 6 A', name, ...settings.slice(4)]
  ] });
  assert.deepEqual(rows.pn_periode_setting[0].bobot_sas, [50, 0, 50]);
  assert.deepEqual(errors.map(e => [e.table, e.row]), [['pn_periode_setting', 4]]);
  const key = createMapelKey(rows.pn_mapel_meta);
  assert.equal(key(' olahraga '), 'M06');
  assert.equal(key('Al-Qur’an  Dasar'), "AL-QUR'AN DASAR");
});

test('rejects malformed input without quoting private data', () => {
  const { errors } = convertLegacy({
    pn_config: [['PRIVATE']],
    pn_periode_setting: [[...subject, '', '1', '2', 'BOBOT_TP|50|60|0', 'YA', '', time]],
    pn_absen_log: [['2026-02-29', ...scope, who, 'S', '', '', time], [day, ...scope, who, 'H', '', '', time]],
    pn_nilai_harian_header: [[...header.slice(0, 10), 'PRIVATE', '']],
    pn_nilai_harian_detail: [fixture.pn_nilai_harian_detail],
    pn_ujian_periode: [[...subject, who, '101', '', '', '', time], [...subject, who, '0', '', '{PRIVATE', '', time]],
    pn_jadwal_piket: [[tp, '6A', 'PIKET', '{}', 'PRIVATE']]
  });
  assert.equal(errors.length, 9);
  assert.ok(!JSON.stringify(errors).includes('PRIVATE'));
  assert.ok(!JSON.stringify(errors).includes(who));
});
