import assert from 'node:assert/strict';
import test from 'node:test';
import {
  KALENDER_TEMPLATE_HEADERS,
  expandKalenderEventsToEntries,
  getPresetKalenderPessel20262027,
  parseKalenderExcelRows
} from '../lib/kalenderEngine.js';

test('Preset Kalender Pesisir Selatan 2026/2027 lengkap dan melewati hari Minggu saat diekspansi', () => {
  const preset = getPresetKalenderPessel20262027();
  assert.ok(preset.length >= 25);
  const expanded = expandKalenderEventsToEntries(preset);
  assert.ok(expanded.length >= 60);
  // Pastikan tidak ada hari Minggu yang masuk
  for (const en of expanded) {
    const day = new Date(`${en.tanggal}T00:00:00`).getDay();
    assert.notEqual(day, 0, `Tanggal ${en.tanggal} adalah hari Minggu`);
  }
  const sasGanjil = expanded.find(e => e.tanggal === '2026-12-07');
  assert.equal(sasGanjil?.kategori, 'SAS');
  assert.equal(sasGanjil?.isHariEfektif, 'YA');
  const hutRi = expanded.find(e => e.tanggal === '2026-08-17');
  assert.equal(hutRi?.kategori, 'LIBUR_NASIONAL');
  assert.equal(hutRi?.isHariEfektif, 'TIDAK');
});

test('Parser Excel/CSV Kalender membaca template dan format tanggal DD/MM/YYYY', () => {
  const rows = [
    [...KALENDER_TEMPLATE_HEADERS],
    ['17/08/2026', '17/08/2026', 'HUT Kemerdekaan RI', 'LIBUR_NASIONAL', 'TIDAK', 'SEMUA'],
    ['2026-12-07', '2026-12-12', 'Sumatif Akhir Semester Ganjil', 'SAS', 'YA', 'SEMUA']
  ];
  const parsed = parseKalenderExcelRows(rows);
  assert.equal(parsed.length, 2);
  assert.equal(parsed[0].mulai, '2026-08-17');
  assert.equal(parsed[0].isHariEfektif, false);
  assert.equal(parsed[1].kategori, 'SAS');
  assert.equal(parsed[1].isHariEfektif, true);
});
