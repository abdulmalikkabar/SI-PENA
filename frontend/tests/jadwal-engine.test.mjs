import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_SHIFT1_SLOTS,
  bagiPertemuanDariPola,
  buildJadwalSummary,
  classifyJadwalCell,
  getPresetJadwalSDN15,
  hitungJpEfektifMapelDariKalender,
  parseJadwalTabularRows
} from '../lib/jadwalEngine.js';

test('Klasifikasi sel Jadwal memisahkan IN, Kokurikuler, Non-JP, dan BAM/PQ SDN 15', () => {
  assert.equal(classifyJadwalCell('Upacara').kind, 'NON_JP');
  assert.equal(classifyJadwalCell('ISTIRAHAT').kind, 'NON_JP');
  assert.equal(classifyJadwalCell('Kokurikuler').kind, 'KOKURIKULER');
  assert.equal(classifyJadwalCell('MTK').canonical, 'Matematika');
  assert.equal(classifyJadwalCell('PJOK').canonical, 'Pendidikan Jasmani, Olahraga, dan Kesehatan');
  assert.equal(classifyJadwalCell('PQ').canonical, "Pendidikan Al-Qur'an");
  assert.equal(classifyJadwalCell('BAM', 1).guruRole, 'GURU_KELAS');
  assert.equal(classifyJadwalCell('BAM', 5).guruRole, 'GURU_MAPEL');
});

test('Preset SDN 15 (1A s.d. 6A) memenuhi standar kurikulum SD dan menghitung pola pertemuan', () => {
  const expected = { 1: [26, 6], 2: [28, 6], 3: [33, 7], 4: [33, 7], 5: [35, 7], 6: [35, 7] };
  for (const [kls, [inJp, koJp]] of Object.entries(expected)) {
    const preset = getPresetJadwalSDN15(`Kelas ${kls}`);
    const summary = buildJadwalSummary(preset.grid, `Kelas ${kls}`, DEFAULT_SHIFT1_SLOTS);
    assert.equal(summary.totalJpIN, inJp, `Kelas ${kls} IN`);
    assert.equal(summary.totalJpKO, koJp, `Kelas ${kls} KO`);
    assert.equal(summary.warnings.length, 0, `Kelas ${kls} warnings`);
  }
  const preset5 = getPresetJadwalSDN15('Kelas 5');
  assert.ok(preset5.gridShift2 !== null);
  assert.deepEqual(bagiPertemuanDariPola(7, [2, 2, 1]), [2, 2, 1, 2]);
});

test('Hitung JP Efektif x Kalender Harian hanya mengurangi JP pada hari libur sesuai jadwal', () => {
  const mtk = { jpPerMinggu: 5, jpPerHari: { Senin: 2, Selasa: 0, Rabu: 2, Kamis: 0, Jumat: 1, Sabtu: 0 } };
  const daysS1 = [
    { tanggal: '2026-08-17', namaHari: 'Senin', dampak: 'LIBUR' },
    { tanggal: '2026-08-18', namaHari: 'Selasa', dampak: 'EFEKTIF' },
    { tanggal: '2026-08-19', namaHari: 'Rabu', dampak: 'EFEKTIF' },
    { tanggal: '2026-08-21', namaHari: 'Jumat', dampak: 'EFEKTIF' }
  ];
  const calc = hitungJpEfektifMapelDariKalender(mtk, daysS1, []);
  assert.equal(calc.modeHitung, 'JADWAL_X_KALENDER_HARIAN');
  assert.equal(calc.totalJpEfektifS1, 3); // Rabu (2) + Jumat (1), Senin libur tidak dihitung
  assert.equal(calc.totalJpEfektifS2, 0);
});

test('Parser tabular Excel/CSV membaca Shift I dan Shift II dengan benar', () => {
  const rows = [
    ['WALI KELAS', 'Guru Uji'],
    ['KELAS', 'SHIFT', 'JAM KE', 'WAKTU', 'SENIN', 'SELASA', 'RABU', 'KAMIS', 'JUMAT', 'SABTU'],
    ['5A', 'I', '0', '07.00-07.30', 'Upacara', 'KAIH', 'KAIH', 'Lagu Nasional', 'Kultum', 'Dhuha'],
    ['5A', 'I', '1', '07.30-08.05', 'MTK', 'IPAS', 'PJOK', 'PAIBP', 'BAM', 'Kokurikuler'],
    ['5A', 'II', '1', '13.00-13.35', 'MTK', 'IPAS', 'PJOK', 'PAIBP', 'BAM', '']
  ];
  const parsed = parseJadwalTabularRows(rows);
  assert.equal(parsed.useShift2, true);
  assert.equal(parsed.grid.Senin['1'], 'MTK');
  assert.equal(parsed.gridShift2.Selasa['1'], 'IPAS');
});
