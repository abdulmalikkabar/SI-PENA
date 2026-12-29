import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ATP_TEMPLATE_HEADERS,
  applySafeTypoFix,
  auditAtpVsJadwal,
  normalizeNoAtp,
  parseAtpExcelRows,
  rebalanceAtpJpToTarget
} from '../lib/atpEngine.js';

test('Parser Excel ATP membaca Template ATS, memperbaiki typo aman, dan memulihkan No_ATP Date', () => {
  const rows = [
    [...ATP_TEMPLATE_HEADERS],
    ['2026/2027', '5', 'C', 'Matematika', '1', new Date(2026, 0, 5), 'Peseta didik mampu melakukan analisa bilangan', '1. Menjelaskan nilai tempat', 'Bilangan', 'Nilai Tempat', '6 JP', 'Mandiri', '', '', '', '', '', '', 'Buku Siswa'],
    ['2026/2027', '5', 'C', 'Matematika', '1', '5.2', 'Peserta didik memahami pecahan sederhana', '-', 'Pecahan', '', '4', '', '', '', '', '', '', '', '']
  ];
  const parsed = parseAtpExcelRows(rows);
  assert.equal(parsed.length, 2);
  assert.equal(parsed[0].noAtp, '5.1');
  assert.equal(parsed[0].tp, 'peserta didik mampu melakukan analisis bilangan');
  assert.equal(parsed[0].alokasiJp, 6);
  assert.equal(parsed[1].kktp, '');
  assert.equal(parsed[0].errors.length, 0);
  assert.equal(normalizeNoAtp('6.1'), '6.1');
  assert.equal(applySafeTypoFix('assesmen praktek peserta peserta didik'), 'asesmen praktik peserta didik');
});

test('Audit dan Rebalance Alokasi JP ATP menyesuaikan tepat ke Target JP Jadwal Pelajaran', () => {
  const items = [
    { noAtp: '1.1', alokasiJp: 10 },
    { noAtp: '1.2', alokasiJp: 10 },
    { noAtp: '1.3', alokasiJp: 10 }
  ];
  const acuan = { jpPerMinggu: 5, polaPertemuan: [2, 2, 1], totalJpEfektifS1: 88, totalJpEfektifS2: 85 };
  const audit = auditAtpVsJadwal(items, acuan, 'I');
  assert.equal(audit.hasSchedule, true);
  assert.equal(audit.targetJp, 88);
  assert.equal(audit.selisih, 30 - 88);

  const rebalanced = rebalanceAtpJpToTarget(items, audit.targetJp, audit.polaPertemuan);
  const sum = rebalanced.reduce((s, r) => s + r.alokasiJp, 0);
  assert.equal(sum, 88);
});
