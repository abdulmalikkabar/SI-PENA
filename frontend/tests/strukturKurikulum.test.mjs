import test from 'node:test';
import assert from 'node:assert/strict';
import { buildJadwalSummary, getPresetJadwalSDN15 } from '../lib/jadwalEngine.js';
import {
  DEFAULT_STRUKTUR_KURIKULUM_SD,
  parseStrukturKurikulumConfig,
  normalizeStrukturKurikulum,
  auditJadwalVsStrukturKurikulum
} from '../lib/strukturKurikulumEngine.js';

test('parseStrukturKurikulumConfig mengembalikan standar bawaan saat kosong dan mendukung JSON kustom', () => {
  const def = parseStrukturKurikulumConfig('');
  assert.equal(def.isCustom, false);
  assert.equal(def.tingkat['6'].totalIN, 35);
  assert.equal(def.tingkat['6'].totalKO, 7);

  const custom = parseStrukturKurikulumConfig(JSON.stringify({
    namaDokumen: 'Juknis Dinas Pessel 2027',
    nomorSurat: 'SK 123/2027',
    tingkat: {
      '6': {
        totalIN: 36,
        totalKO: 6,
        mapel: [{ mapel: 'MTK', kategori: 'WAJIB', jp: 6 }]
      }
    }
  }));
  assert.equal(custom.isCustom, true);
  assert.equal(custom.namaDokumen, 'Juknis Dinas Pessel 2027');
  assert.equal(custom.tingkat['6'].totalIN, 36);
  assert.equal(custom.tingkat['6'].mapel[0].mapel, 'Matematika');
  assert.equal(custom.tingkat['6'].mapel[0].jp, 6);
});

test('auditJadwalVsStrukturKurikulum mendeteksi kesesuaian per mapel, kekurangan, dan larangan KKA di Kelas 4', () => {
  const preset6 = getPresetJadwalSDN15('Kelas 6 A');
  const rekap6 = buildJadwalSummary(preset6.grid, 'Kelas 6 A');
  const audit6 = auditJadwalVsStrukturKurikulum(rekap6, DEFAULT_STRUKTUR_KURIKULUM_SD);

  assert.equal(audit6.hasStandard, true);
  assert.equal(audit6.totalIN.status, 'SESUAI');
  assert.equal(audit6.totalKO.status, 'SESUAI');
  const mtk6 = audit6.rows.find(r => r.mapel === 'Matematika');
  assert.equal(mtk6.jpAktual, 5);
  assert.equal(mtk6.jpStandar, 5);
  assert.equal(mtk6.status, 'SESUAI');

  // Simulasikan Kelas 4 dengan KKA dan Matematika kurang 1 JP
  const audit4 = auditJadwalVsStrukturKurikulum(
    {
      kelas: 4,
      totalJpIN: 32,
      totalJpKO: 7,
      totalJp: 39,
      mapelList: [
        { mapel: 'Matematika', jpPerMinggu: 4 },
        { mapel: 'Koding dan Kecerdasan Artifisial', jpPerMinggu: 2 }
      ]
    },
    DEFAULT_STRUKTUR_KURIKULUM_SD
  );

  assert.equal(audit4.totalIN.status, 'KURANG');
  const mtk4 = audit4.rows.find(r => r.mapel === 'Matematika');
  assert.equal(mtk4.status, 'KURANG');
  assert.equal(mtk4.selisih, -1);
  const kka4 = audit4.rows.find(r => r.mapel === 'Koding dan Kecerdasan Artifisial');
  assert.equal(kka4.status, 'TIDAK_BERLAKU');
  assert.equal(audit4.summary.isAllSesuai, false);
});

test('normalizeStrukturKurikulum menggabungkan alias mapel dan menghapus em-dash', () => {
  const norm = normalizeStrukturKurikulum({
    namaDokumen: 'Panduan — Kurikulum SD',
    tingkat: {
      '5': {
        mapel: [
          { mapel: 'Seni Rupa', jp: 2 },
          { mapel: 'Seni Musik', jp: 1 },
          { mapel: 'PPKn', jp: 4 }
        ]
      }
    }
  });
  assert.equal(norm.namaDokumen.includes('\u2014'), false);
  const seni = norm.tingkat['5'].mapel.find(m => m.mapel === 'Seni Budaya');
  assert.equal(seni.jp, 3);
  const pp = norm.tingkat['5'].mapel.find(m => m.mapel === 'Pendidikan Pancasila');
  assert.equal(pp.jp, 4);
});
