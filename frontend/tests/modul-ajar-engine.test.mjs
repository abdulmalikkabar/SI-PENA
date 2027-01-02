import test from 'node:test';
import assert from 'node:assert/strict';

import {
  buildModulAjarDraftFromAtp,
  buildModulAjarPrompt,
  buildPertemuanScheduleFromPromes,
  buildSiblingSubmateriContext,
  extractFaseFromKelas,
  getAturanKhususMapel,
  hitungEstimasiPertemuan,
  hitungRencanaPertemuan,
  normalizeModulAjarPayload,
  parseExternalAiModulResponse,
  parseRubrikRows,
  sanitizeImageDataUrl,
  sanitizeModulSvg
} from '../lib/modulAjarEngine.js';
import { buildPromesViewModel } from '../lib/protaPromesEngine.js';
import { resolveOfficialCpForAtp } from '../lib/cpCatalog046.js';

test('extractFaseFromKelas memetakan kelas 1-6 ke Fase A/B/C', () => {
  assert.equal(extractFaseFromKelas('Kelas 1 A'), 'Fase A');
  assert.equal(extractFaseFromKelas('Kelas 2 B'), 'Fase A');
  assert.equal(extractFaseFromKelas('Kelas 3 A'), 'Fase B');
  assert.equal(extractFaseFromKelas('Kelas 4 A'), 'Fase B');
  assert.equal(extractFaseFromKelas('Kelas 5 A'), 'Fase C');
  assert.equal(extractFaseFromKelas('Kelas 6 A'), 'Fase C');
});

test('hitungRencanaPertemuan membagi JP ATP maks 4 JP/pertemuan dengan total menit terkunci tepat', () => {
  const r = hitungRencanaPertemuan(6, 4, '2+2', 2);
  assert.equal(r.totalJpAtp, 6);
  assert.equal(r.jumlahPertemuan, 3);
  assert.equal(r.pertemuanKe, 2);
  assert.equal(r.jpPertemuan, 2);
  assert.equal(r.totalMenit, 70);
  assert.equal(r.menitMemahami + r.menitMengaplikasi + r.menitMerefleksi, 70);

  const est = hitungEstimasiPertemuan(6, 4, '2+2');
  assert.equal(est.jumlahPertemuan, 3);
  assert.equal(est.totalMenit, 210);
});

test('getAturanKhususMapel mengenali mapel khusus SD termasuk KKA dan BAM', () => {
  assert.equal(getAturanKhususMapel('Koding dan Kecerdasan Artifisial').nama, 'Koding dan Kecerdasan Artifisial');
  assert.match(getAturanKhususMapel('KKA').aturan, /unplugged/i);
  assert.equal(getAturanKhususMapel('Budaya Alam Minangkabau').nama, 'Budaya Alam Minangkabau (BAM)');
  assert.match(getAturanKhususMapel('BAM').aturan, /Bunga Pasang Salido/i);
});

test('buildModulAjarDraftFromAtp menghasilkan seluruh 6 bagian (33 bidang standar ATS) lengkap', () => {
  const draft = buildModulAjarDraftFromAtp({
    atpItem: {
      id: 'atp-1',
      noAtp: '1.1',
      tp: 'Peserta didik mampu memahami kronologi sejarah kelahiran Pancasila.',
      kktp: '1. Menyebutkan tokoh perumus Pancasila.\n2. Mengurutkan peristiwa lahirnya Pancasila.',
      materi: 'Sejarah Kelahiran Pancasila',
      alokasiJp: 6,
      dimensiProfil: 'Keimanan, Penalaran Kritis, Kolaborasi'
    },
    kelas: 'Kelas 6 A',
    mapel: 'Pendidikan Pancasila',
    semester: 'I',
    acuanJadwal: { jpPerMinggu: 4, polaPertemuan: '2+2' },
    pertemuanKe: 1
  });

  const p = draft.payload;
  assert.equal(draft.judul, 'Modul Ajar Pendidikan Pancasila Kelas 6 A: TP.1.1 Sejarah Kelahiran Pancasila (Pertemuan 1)');
  assert.equal(p.fase, 'Fase C');
  assert.equal(p.pertemuanKe, 1);
  assert.equal(p.jumlahPertemuan, 3);
  assert.equal(p.alokasiJp, 2);
  assert.equal(p.totalMenit, 70);

  // Verifikasi 6 bagian lengkap
  assert.ok(p.karakteristik && p.kompetensiAwal && p.dimensiProfil);
  assert.ok(p.peranPertemuan && p.pemahamanBermakna && p.pertanyaanPemantik && p.saranaPrasarana && p.pemanfaatanDigital);
  assert.match(p.tahapMengaplikasi, /murid yang memerlukan dukungan/i);
  assert.ok(p.asesmenAwal && p.asesmenFormatif && p.asesmenSumatif);
  assert.equal(parseRubrikRows(p.rubrikPenilaian).length, 3);
  assert.ok(p.lkpdPetunjuk && p.lkpdAktivitas && p.lkpdPertanyaan && p.lkpdProduk);
  assert.ok(p.bahanBacaan && p.pengayaan && p.penyederhanaan && p.refleksiGuru && p.refleksiMurid && p.glosarium && p.daftarPustaka);
});

test('buildPertemuanScheduleFromPromes menyinkronkan pertemuan dengan distribusi Promes (pola 3+2 melewati libur)', () => {
  const promesVm = buildPromesViewModel({
    semester: 'I',
    atpItems: [{ noAtp: '1.1', tp: 'TP 1', materi: 'Bilangan', alokasiJp: 5 }],
    jadwalMapelAcuan: { jpPerMinggu: 5, polaPertemuan: [3, 2], totalJpEfektifS1: 5 },
    kalenderSemester: {
      rincianMingguan: [
        { namaBulan: 'Juli', mulai: '2026-07-06', selesai: '2026-07-11', statusMinggu: 'LIBUR', hariEfektifReguler: 0, hariLibur: 6 },
        { namaBulan: 'Juli', mulai: '2026-07-13', selesai: '2026-07-18', statusMinggu: 'EFEKTIF', hariEfektifReguler: 6, hariLibur: 0 }
      ]
    }
  });

  const sch = buildPertemuanScheduleFromPromes({
    atpItem: { noAtp: '1.1', alokasiJp: 5 },
    promesVm
  });
  assert.equal(sch.sumberJadwal, 'PROMES');
  assert.equal(sch.jumlahPertemuan, 2);
  assert.equal(sch.meetings[0].jpPertemuan, 3);
  assert.equal(sch.meetings[0].jadwalLabel, 'Juli M2');
  assert.equal(sch.meetings[1].jpPertemuan, 2);
  assert.equal(sch.meetings[1].jadwalLabel, 'Juli M2');
});

test('resolveOfficialCpForAtp otomatis mengisi CP resmi BSKAP 046/2025 untuk Pancasila Kelas 6 dan KKA', () => {
  const cpPancasila = resolveOfficialCpForAtp({
    mapel: 'Pendidikan Pancasila',
    kelas: 'Kelas 6 A',
    tp: 'Memahami kronologi sejarah kelahiran Pancasila',
    materi: 'Sejarah Kelahiran Pancasila'
  });
  assert.match(cpPancasila, /\[Elemen: Pancasila\]/);
  assert.match(cpPancasila, /kronologi sejarah kelahiran Pancasila/i);

  const cpUud = resolveOfficialCpForAtp({
    mapel: 'Pendidikan Pancasila',
    kelas: 'Kelas 6 A',
    tp: 'Mengenal makna Pembukaan UUD 1945 dan menerapkan norma hak kewajiban'
  });
  assert.match(cpUud, /Undang-Undang Dasar/i);

  const cpKka = resolveOfficialCpForAtp({
    mapel: 'KKA',
    kelas: 'Kelas 6 A',
    tp: 'Menuliskan instruksi logis pemecahan masalah sistematis'
  });
  assert.match(cpKka, /Berpikir Komputasional/i);
});

test('buildModulAjarPrompt dan parseExternalAiModulResponse mendukung alur Gemini/ChatGPT Web tanpa API Key', () => {
  const { prompt, baseDraft } = buildModulAjarPrompt({
    kelas: 'Kelas 6 A',
    mapel: 'Pendidikan Pancasila',
    tahunPelajaran: '2026/2027',
    semester: 'I',
    atpItem: {
      id: 'atp-1',
      noAtp: '1.1',
      tp: 'Memahami kronologi sejarah kelahiran Pancasila',
      materi: 'Sejarah Kelahiran Pancasila',
      alokasiJp: 4
    },
    pertemuanKe: 1,
    jpPertemuan: 2
  });

  assert.match(prompt, /Sejarah Kelahiran Pancasila/);
  assert.match(prompt, /70 menit/);

  const rawFromChatGpt = [
    'Berikut hasil JSON Modul Ajar untuk Bapak:',
    '```json',
    '{',
    '  "judul": "Modul Ajar Pendidikan Pancasila Kelas 6 UPT SDN 15 Bunga Pasang",',
    '  "daftarPustaka": "Buku Siswa PAI Kelas 1 Kemendikbudristek (catatan verifikasi guru: sesuaikan tahun cetak dan edisi buku PAI Kelas 1 yang digunakan di SDN 15 Bunga Pasang).\\nCatatan guru: cek kembali edisi terbaru.",',
    '  "tahapMemahami": "(15 menit) Siswa UPT SDN 15 Bunga Pasang membaca ringkasan sidang BPUPKI.",',
    '  "rubrikPenilaian": ["Pemahaman | Sangat tepat | Tepat | Cukup | Perlu bimbingan",]',
    '}',
    '```',
    'Semoga bermanfaat!'
  ].join('\n');

  const res = parseExternalAiModulResponse(rawFromChatGpt, baseDraft);
  assert.equal(res.ok, true);
  assert.equal(res.judul, 'Modul Ajar Pendidikan Pancasila Kelas 6 A: TP.1.1 Sejarah Kelahiran Pancasila (Pertemuan 1)');
  assert.match(res.payload.tahapMemahami, /Siswa SDN 15 Bunga Pasang membaca ringkasan sidang BPUPKI/);
  assert.doesNotMatch(res.judul, /\bUPT\b/i);
  assert.equal(res.payload.daftarPustaka, 'Buku Siswa PAI Kelas 1 Kemendikbudristek.');
  assert.doesNotMatch(res.payload.daftarPustaka, /catatan verifikasi|catatan guru/i);
  assert.equal(parseRubrikRows(res.payload.rubrikPenilaian).length, 1);

  const bad = parseExternalAiModulResponse('Bukan JSON sama sekali', baseDraft);
  assert.equal(bad.ok, false);
});

test('normalizeModulAjarPayload menormalisasi array rubrik AI dan menghapus em-dash', () => {
  const norm = normalizeModulAjarPayload({
    alokasiWaktu: 'Pertemuan 1 — 2 JP',
    rubrikPenilaian: [
      'Pemahaman | Sangat tepat | Tepat | Cukup | Perlu bimbingan',
      { aspek: 'Kerja Sama', skor4: 'Aktif', skor3: 'Baik', skor2: 'Cukup', skor1: 'Pasif' }
    ]
  });

  assert.equal(norm.alokasiWaktu, 'Pertemuan 1 - 2 JP');
  const rows = parseRubrikRows(norm.rubrikPenilaian);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].aspek, 'Pemahaman');
  assert.equal(rows[1].aspek, 'Kerja Sama');
});

test('parseRubrikRows dan normalizeModulAjarPayload menjaga rubrik dan karakteristik', () => {
  const raw = [
    '| Aspek | Skor 4 (Sangat Baik) | Skor 3 (Baik) | Skor 2 (Cukup) | Skor 1 (Perlu Bimbingan) |',
    '| --- | --- | --- | --- | --- |',
    '| Pemahaman | Skor 4 (Sangat Baik): Menjelaskan runtut | Skor 3 (Baik): Menjelaskan cukup | Cukup: Menjelaskan sebagian | Perlu Bimbingan: Butuh arahan |'
  ].join('\n');
  const rows = parseRubrikRows(raw);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].aspek, 'Pemahaman');
  assert.equal(rows[0].skor4, 'Menjelaskan runtut');
  assert.equal(rows[0].skor3, 'Menjelaskan cukup');
  assert.equal(rows[0].skor2, 'Menjelaskan sebagian');
  assert.equal(rows[0].skor1, 'Butuh arahan');

  const norm = normalizeModulAjarPayload(
    { karakteristik: 'Pendidikan Pancasila' },
    { karakteristik: 'Peserta didik kelas tinggi mampu bernalar kritis dan berdiskusi mandiri.' }
  );
  assert.match(norm.karakteristik, /Peserta didik kelas tinggi/);
});

test('sanitizeModulSvg dan sanitizeImageDataUrl menyaring script berbahaya dan mempertahankan diagram SVG/gambar valid', () => {
  const dirtySvg = '<svg viewBox="0 0 200 100" onclick="alert(1)"><script>evil()</script><rect width="100" height="50" fill="#1b4b91"/><text x="10" y="30">Pecahan 1/2</text></svg>';
  const clean = sanitizeModulSvg(dirtySvg);
  assert.match(clean, /<rect width="100"/);
  assert.match(clean, /Pecahan 1\/2/);
  assert.doesNotMatch(clean, /<script|onclick|evil/i);

  const validImg = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAAB';
  assert.equal(sanitizeImageDataUrl(validImg), validImg);
  assert.equal(sanitizeImageDataUrl('javascript:alert(1)'), '');
});

test('buildSiblingSubmateriContext menghubungkan rangkaian submateri pada No. ATP sama dan membedakan judul', () => {
  const list = [
    { id: '1', noAtp: 'A.1.2.6', materi: 'NKRI', subMateri: 'Bendera negara', tp: 'Mengenal bendera negara Indonesia.', alokasiJp: 3 },
    { id: '2', noAtp: 'A.1.2.6', materi: 'NKRI', subMateri: 'Bentuk dan ciri-ciri bendera Merah Putih', tp: 'Mengenal bendera negara Indonesia.', alokasiJp: 3 },
    { id: '3', noAtp: 'A.1.2.6', materi: 'NKRI', subMateri: 'Arti warna merah', tp: 'Mengenal bendera negara Indonesia.', alokasiJp: 3 }
  ];
  const ctx = buildSiblingSubmateriContext(list[1], list);
  assert.equal(ctx.urutanKe, 2);
  assert.equal(ctx.totalBagian, 3);
  assert.deepEqual(ctx.sudahDibahas, ['1. Bendera negara']);
  assert.deepEqual(ctx.belumDibahas, ['3. Arti warna merah']);

  const { prompt, baseDraft } = buildModulAjarPrompt({
    kelas: 'Kelas 1 B',
    mapel: 'Pendidikan Pancasila',
    atpItem: list[1],
    rangkaianSubmateri: ctx
  });
  assert.match(baseDraft.judul, /NKRI - Bentuk dan ciri-ciri bendera Merah Putih/);
  assert.match(prompt, /BAGIAN 2 DARI 3/);
  assert.match(prompt, /DILARANG mendahului/);
});
