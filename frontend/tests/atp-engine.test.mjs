import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ATP_TEMPLATE_HEADERS,
  applySafeTypoFix,
  auditAtpVsJadwal,
  deduplicateAtpForMasterTp,
  findDuplicateMasterTpIds,
  normalizeNoAtp,
  parseAtpExcelRows,
  rebalanceAtpJpToTarget
} from '../lib/atpEngine.js';
import { parseWordDocumentXml } from '../lib/docxParser.js';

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

test('Parser ATP 2 semester: Excel Pesisir Selatan (header baris 12, merged semester, skip STS/SAS/Total)', () => {
  const rows = [
    ['ALUR TUJUAN PEMBELAJARAN TAHUNAN FASE C'],
    [''], [''], [''],
    ['Mata Pelajaran', '', ': Matematika'],
    ['Fase/Kelas', '', ': C / 6'],
    [''], [''], [''], [''], [''],
    ['Semester', 'No. ATP', 'Tujuan Pembelajaran', 'KKTP', 'Materi', 'Sub Materi', 'Alokasi Waktu (JP)', 'Dimensi Profil Lulusan', 'Pengalaman Memahami', 'Pengalaman Mengaplikasi', 'Pengalaman Merefleksi'],
    ['1', 'C.6.1.1', 'Memahami konsep rasio', 'Menjelaskan 3 contoh rasio', 'Rasio', 'Konsep Rasio', '5', 'Penalaran Kritis', 'Diskusi', 'Latihan', 'Refleksi'],
    ['', 'C.6.1.2', 'Menentukan kesamaan rasio', 'Mengisi tabel rasio', 'Rasio', 'Kesamaan Rasio', '5', 'Kolaborasi', 'Observasi', 'Isi tabel', 'Refleksi'],
    ['', 'SUMATIF TENGAH SEMESTER 1', '', '', '', '', '', '', '', '', ''],
    ['', 'C.6.2.1', 'Memahami konsep durasi waktu', 'Menjelaskan durasi', 'Waktu', 'Durasi', '10', 'Kemandirian', 'Diskusi', 'Hitung', 'Refleksi'],
    ['', 'SUMATIF AKHIR SEMESTER 1', '', '', '', '', '', '', '', '', ''],
    ['', 'Total JP Semester 1', '', '', '', '', '20', '', '', '', ''],
    ['2', 'C.6.4.1', 'Menentukan keliling dan luas bangun datar', 'Menghitung 6 bangun', 'Bangun Datar', 'Luas', '10', 'Kreativitas', 'Rumus', 'Hitung', 'Refleksi'],
    ['', 'C.6.5.1', 'Mengonstruksi bangun ruang', 'Merakit model kubus', 'Bangun Ruang', 'Kubus', '10', 'Kolaborasi', 'Model', 'Rakit', 'Refleksi'],
    ['', 'SUMATIF AKHIR SEMESTER 2', '', '', '', '', '', '', '', '', ''],
    ['', 'Total JP Semester 2', '', '', '', '', '20', '', '', '', '']
  ];
  const parsed = parseAtpExcelRows(rows, { kelas: 'Kelas 6 A', mapel: 'Matematika' });
  assert.equal(parsed.length, 5);
  assert.deepEqual(parsed.filter(r => r.semester === 'I').map(r => r.noAtp), ['C.6.1.1', 'C.6.1.2', 'C.6.2.1']);
  assert.deepEqual(parsed.filter(r => r.semester === 'II').map(r => r.noAtp), ['C.6.4.1', 'C.6.5.1']);
  assert.equal(parsed[0].memahami, 'Diskusi');
});

test('Parser ATP 2 semester: Word (.docx) tanpa kolom Semester dipisah otomatis lewat Asesmen Sumatif Semester 1', () => {
  const xml = `<w:document><w:body><w:tbl>
    <w:tr>
      <w:tc><w:p><w:r><w:t>No. ATP</w:t></w:r></w:p></w:tc>
      <w:tc><w:p><w:r><w:t>Tujuan Pembelajaran</w:t></w:r></w:p></w:tc>
      <w:tc><w:p><w:r><w:t>Indikator Ketercapaian Tujuan Pembelajaran (SMART)</w:t></w:r></w:p></w:tc>
      <w:tc><w:p><w:r><w:t>Materi</w:t></w:r></w:p></w:tc>
      <w:tc><w:p><w:r><w:t>Alokasi Waktu (JP)</w:t></w:r></w:p></w:tc>
    </w:tr>
    <w:tr>
      <w:tc><w:p><w:r><w:t>1</w:t></w:r></w:p></w:tc>
      <w:tc><w:p><w:r><w:t>Memahami kronologi sejarah kelahiran Pancasila</w:t></w:r></w:p></w:tc>
      <w:tc><w:p><w:r><w:t>1. Mengidentifikasi peristiwa penting.</w:t></w:r></w:p></w:tc>
      <w:tc><w:p><w:r><w:t>Sejarah Pancasila</w:t></w:r></w:p></w:tc>
      <w:tc><w:p><w:r><w:t>12</w:t></w:r></w:p></w:tc>
    </w:tr>
    <w:tr><w:tc><w:p><w:r><w:t>Asesmen Sumatif Tengah Semester 1</w:t></w:r></w:p></w:tc></w:tr>
    <w:tr>
      <w:tc><w:p><w:r><w:t>2</w:t></w:r></w:p></w:tc>
      <w:tc><w:p><w:r><w:t>Menerapkan norma, hak, dan kewajiban</w:t></w:r></w:p></w:tc>
      <w:tc><w:p><w:r><w:t>1. Membedakan norma dan hak.</w:t></w:r></w:p></w:tc>
      <w:tc><w:p><w:r><w:t>Norma</w:t></w:r></w:p></w:tc>
      <w:tc><w:p><w:r><w:t>16</w:t></w:r></w:p></w:tc>
    </w:tr>
    <w:tr><w:tc><w:p><w:r><w:t>Asesmen Sumatif Semester 1</w:t></w:r></w:p></w:tc></w:tr>
    <w:tr>
      <w:tc><w:p><w:r><w:t>3</w:t></w:r></w:p></w:tc>
      <w:tc><w:p><w:r><w:t>Menggambarkan wilayah NKRI</w:t></w:r></w:p></w:tc>
      <w:tc><w:p><w:r><w:t>1. Membuat peta sederhana.</w:t></w:r></w:p></w:tc>
      <w:tc><w:p><w:r><w:t>Wilayah NKRI</w:t></w:r></w:p></w:tc>
      <w:tc><w:p><w:r><w:t>14</w:t></w:r></w:p></w:tc>
    </w:tr>
    <w:tr><w:tc><w:p><w:r><w:t>Asesmen Sumatif Semester 2</w:t></w:r></w:p></w:tc></w:tr>
  </w:tbl></w:body></w:document>`;
  const doc = parseWordDocumentXml(xml);
  const parsed = parseAtpExcelRows(doc.rows, { kelas: 'Kelas 6 A', mapel: 'Pendidikan Pancasila' });
  assert.equal(parsed.length, 3);
  assert.deepEqual(parsed.filter(r => r.semester === 'I').map(r => r.noAtp), ['1', '2']);
  assert.deepEqual(parsed.filter(r => r.semester === 'II').map(r => r.noAtp), ['3']);
  assert.equal(parsed[0].kktp, '1. Mengidentifikasi peristiwa penting.');
});

test('Parser ATP menyaring nomor kolom (1)(2), baris merge SEMESTER I/II, tanda tangan, dan menggabungkan duplikat merge vertikal', () => {
  const rows = [
    ['No. ATP', 'Tujuan Pembelajaran', 'KKTP', 'Materi', 'Alokasi Waktu (JP)'],
    ['(1)', '(2)', '(3)', '(4)', '(5)'],
    ['SEMESTER I', 'SEMESTER I', 'SEMESTER I', 'SEMESTER I', 'SEMESTER I'],
    ['A.1.1.1', 'Mengidentifikasi identitas diri sesuai jenis kelamin.', 'Menyebutkan >= 2 ciri identitas diri', 'Identitas Diri', '4'],
    ['A.1.1.1', 'Mengidentifikasi identitas diri sesuai jenis kelamin.', 'Menyebutkan >= 2 ciri identitas diri', 'Identitas Diri', '2'],
    ['', '', '', '', '2'],
    ['SEMESTER II', 'SEMESTER II', 'SEMESTER II', 'SEMESTER II', 'SEMESTER II'],
    ['A.1.2.1', 'Mengenal aturan di lingkungan keluarga.', 'Menyebutkan 3 aturan di rumah', 'Aturan', '6'],
    ['Mengetahui,', '', '', '', ''],
    ['Plt. Kepala Sekolah', '', '', '', ''],
    ['NIP. 196808121989052001', '', '', '', '']
  ];
  const parsed = parseAtpExcelRows(rows, { kelas: 'Kelas 1 B', semester: 'II', mapel: 'Pendidikan Pancasila' });
  assert.equal(parsed.length, 2);
  assert.equal(parsed[0].semester, 'I');
  assert.equal(parsed[0].noAtp, 'A.1.1.1');
  assert.equal(parsed[0].alokasiJp, 8);
  assert.equal(parsed[1].semester, 'II');
  assert.equal(parsed[1].noAtp, 'A.1.2.1');
  assert.equal(parsed[1].alokasiJp, 6);
});

import {
  buildAtpGenerationPrompt,
  getCpEntriesForMapelFase,
  parseCpCatalogConfig,
  parseGeneratedAtpResponse
} from '../lib/cpCatalog046.js';

test('Katalog CP kustom mendukung penambahan PAI/BAM dan menyusun prompt serta parsing hasil Generate ATP AI', () => {
  const customCfg = {
    cp_catalog_json: JSON.stringify({
      dasarHukum: 'SK Kurikulum Terbaru 2026',
      entries: [
        { mapel: 'Pendidikan Agama Islam', fase: 'A', elemen: 'Akidah', cp: 'Mengenal rukun iman dengan baik.' },
        { mapel: 'BAM', fase: 'B', elemen: 'Adat', cp: 'Mengenal adat sopan santun Minangkabau.' }
      ]
    })
  };
  const catalog = parseCpCatalogConfig(customCfg);
  assert.equal(catalog.dasarHukum, 'SK Kurikulum Terbaru 2026');
  const paiEntries = getCpEntriesForMapelFase(catalog, 'PAIBP', 'Kelas 1 A');
  assert.equal(paiEntries.length, 1);
  assert.equal(paiEntries[0].elemen, 'Akidah');

  const prompt = buildAtpGenerationPrompt({
    mapel: 'Pendidikan Agama Islam',
    kelas: 'Kelas 1 A',
    fase: 'A',
    cakupan: 'TAHUN',
    jumlahTpPerSemester: 4,
    targetJpS1: 54,
    targetJpS2: 54,
    cpEntries: paiEntries,
    dasarHukum: catalog.dasarHukum
  });
  assert.ok(prompt.includes('54 JP'));
  assert.ok(prompt.includes('Mengenal rukun iman'));

  const aiText = '```json\n[{"noAtp":"1.1","semester":"I","tp":"Menyebutkan 6 rukun iman","kktp":"Menghafal 6 rukun iman","materi":"Rukun Iman","alokasiJp":6},{"noAtp":"2.1","semester":"II","tp":"Mempraktikkan adab bertamu","kktp":"Menunjukkan sikap sopan","materi":"Adab","alokasiJp":6}]\n```';
  const rows = parseGeneratedAtpResponse(aiText, { kelas: 'Kelas 1 A', mapel: 'Pendidikan Agama Islam' });
  assert.equal(rows.length, 2);
  assert.equal(rows[0].semester, 'I');
  assert.equal(rows[1].semester, 'II');
});

test('deduplicateAtpForMasterTp dan findDuplicateMasterTpIds menggabungkan TP ganda dari submateri ATP dan mempertahankan UUID e-Rapor', () => {
  const atpRows = [
    { noAtp: 'A.1.2.6', tp: 'Mengenal bendera negara Indonesia.', subMateri: 'Bendera negara', statusValidasi: 'SIAP' },
    { noAtp: 'A.1.2.6', tp: 'Mengenal bendera negara Indonesia.', subMateri: 'Arti warna merah', statusValidasi: 'SIAP' },
    { noAtp: 'A.1.2.6', tp: 'Mengenal bendera negara Indonesia.', subMateri: 'Arti warna putih', statusValidasi: 'SIAP' },
    { noAtp: 'A.1.2.7', tp: 'Mengenal lagu kebangsaan Indonesia Raya.', subMateri: 'Lirik lagu', statusValidasi: 'SIAP' },
    { noAtp: 'A.1.2.7', tp: 'Mengenal lagu kebangsaan Indonesia Raya.', subMateri: 'Sikap hormat', statusValidasi: 'SIAP' }
  ];
  const unique = deduplicateAtpForMasterTp(atpRows);
  assert.equal(unique.length, 2);
  assert.deepEqual(unique.map(u => u.noAtp), ['A.1.2.6', 'A.1.2.7']);

  const existing = [
    { id_tp: 'TP-1', kode_tp: 'A.1.2.6', uuid_tp_row4: '', bobot_persen: 0, urutan: 1 },
    { id_tp: 'TP-2', kode_tp: 'A.1.2.6', uuid_tp_row4: 'uuid-erapor-6', bobot_persen: 25, urutan: 2 },
    { id_tp: 'TP-3', kode_tp: 'A.1.2.6', uuid_tp_row4: '', bobot_persen: 0, urutan: 3 },
    { id_tp: 'TP-4', kode_tp: 'A.1.2.7', uuid_tp_row4: '', bobot_persen: 0, urutan: 4 }
  ];
  const { canonicalByKode, duplicateIds } = findDuplicateMasterTpIds(existing);
  assert.equal(canonicalByKode.get('A.1.2.6').id_tp, 'TP-2');
  assert.deepEqual(duplicateIds.sort(), ['TP-1', 'TP-3']);
});
