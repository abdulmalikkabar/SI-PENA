import { resolveBlankoTpList } from '../../lib/blankoPenilaian.js';
import { halamanRekap } from '../../lib/rekapMapel.js';
import { escapeHtml } from '../lib/ui.js';
import { printHtmlDocument } from './absenPrint.js';

function cleanKelasLabel(kelas) {
  const s = String(kelas || '').trim().replace(/^kelas\s*/i, '');
  return s ? `Kelas ${s}` : '-';
}

function renderTtdBlanko({ kepsek = null, user = null, labelKanan = 'Guru Mata Pelajaran' }) {
  const ks = kepsek || { jabatan: 'Plt. Kepala Sekolah', nama: '.........................', nip: '-' };
  const isGuru = user && (user.role === 'WALI' || user.role === 'GURU_MAPEL');
  const kananNama = isGuru && user.nama ? user.nama : '.........................';
  const kananNip = isGuru && user.nip ? user.nip : '-';

  return `
    <div class="ttd-pair">
      <div>
        <div>Mengetahui,<br>${escapeHtml(ks.jabatan || 'Plt. Kepala Sekolah')}</div>
        <div class="ttd-space"></div>
        <div class="ttd-name">${escapeHtml(ks.nama || '.........................')}</div>
        <div>NIP. ${escapeHtml(ks.nip || '-')}</div>
      </div>
      <div>
        <div>Bunga Pasang, ........................<br>${escapeHtml(labelKanan)}</div>
        <div class="ttd-space"></div>
        <div class="ttd-name">${escapeHtml(kananNama)}</div>
        <div>NIP. ${escapeHtml(kananNip)}</div>
      </div>
    </div>
  `;
}

function renderTpLegend(tpInfo, title = 'Keterangan Tujuan Pembelajaran (TP)') {
  const withDesc = (tpInfo?.items || []).filter(t => t.deskripsiTp);
  if (withDesc.length === 0) return '';
  return `
    <div class="tp-legend">
      <div class="tp-legend-title">${escapeHtml(title)}</div>
      <div class="tp-legend-grid">
        ${withDesc.map(t => `<div><strong>${escapeHtml(t.kodeTp)}:</strong> ${escapeHtml(t.deskripsiTp)}</div>`).join('')}
      </div>
    </div>
  `;
}

function buildBlankoShell(title, sectionsHtml) {
  return `<!doctype html>
<html lang="id">
<head>
  <meta charset="UTF-8">
  <title>${escapeHtml(title)}</title>
  <style>
    @page { size: A4 landscape; margin: 0; }
    * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    html, body { margin: 0; padding: 0; background: #ffffff; color: #111111; font-family: Arial, Helvetica, sans-serif; font-size: 8.5pt; line-height: 1.2; }
    .page-sheet { width: 297mm; padding: 8mm 10mm; margin: auto; }
    .page-sheet:not(:last-child) { break-after: page; }
    .doc-head { text-align: center; margin: 0 0 2.5mm; }
    .doc-title { font-size: 10.5pt; font-weight: 700; color: #16294d; letter-spacing: 0.2px; }
    .doc-sub { font-size: 8.3pt; color: #222222; margin-top: 0.6mm; }
    table.b-tbl { width: 100%; border-collapse: collapse; table-layout: auto; }
    table.b-tbl th, table.b-tbl td {
      border: 0.55pt solid #3b4a5e;
      padding: 0.55mm 0.85mm;
      height: 5.8mm;
      font-size: 8.3pt;
      vertical-align: middle;
      overflow-wrap: anywhere;
    }
    table.b-tbl thead th {
      background: #e5ecf6;
      color: #16294d;
      font-weight: 700;
      text-align: center;
      height: 6.8mm;
      font-size: 8pt;
    }
    table.b-tbl thead tr.tgl-row th {
      background: #f4f7fb;
      color: #334155;
      font-weight: 400;
      font-size: 7.4pt;
      height: 5.6mm;
      white-space: nowrap;
    }
    table.b-tbl tbody th { text-align: left; font-weight: 400; padding-left: 1.4mm; }
    table.b-tbl tbody td.c { text-align: center; white-space: nowrap; }
    table.b-tbl tbody td.fill { min-width: 12mm; }
    table.b-tbl tbody td.fill-wide { min-width: 34mm; }
    table.b-tbl tbody tr:nth-child(even) { background: #f8fafc; }
    table.b-tbl tr { break-inside: avoid; }
    table.b-tbl.tp-blank tbody td { height: 10mm; }
    .tp-legend { margin-top: 2mm; padding: 1.4mm 2mm; border: 0.5pt solid #cbd5e1; background: #f8fafc; font-size: 7.3pt; line-height: 1.25; }
    .tp-legend-title { font-weight: 700; color: #16294d; margin-bottom: 0.6mm; }
    .tp-legend-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0.5mm 4mm; }
    .teknik-strip {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 1.5mm 4mm;
      margin: 0 0 1.8mm;
      padding: 1.1mm 2mm;
      border: 0.5pt solid #cbd5e1;
      background: #f8fafc;
      font-size: 7.5pt;
      color: #1e293b;
    }
    .teknik-strip strong { color: #16294d; }
    .chk-box {
      display: inline-block;
      width: 2.7mm;
      height: 2.7mm;
      border: 0.55pt solid #334155;
      background: #ffffff;
      vertical-align: -0.4mm;
      margin-right: 0.8mm;
    }
    .ttd-pair { display: grid; grid-template-columns: 1fr 1fr; gap: 16mm; margin-top: 4mm; text-align: center; font-size: 8.2pt; page-break-inside: avoid; }
    .ttd-space { height: 11mm; }
    .ttd-name { font-weight: 700; text-decoration: underline; }
    @media screen { .page-sheet + .page-sheet { border-top: 1px solid #cbd5e1; } }
  </style>
</head>
<body>
  ${sectionsHtml}
</body>
</html>`;
}

function buildBlankoTpSections({ tpInfo, kelas, mapel, kktpMin, tahunPelajaran, semester, user, kepsek }) {
  const isKosong = tpInfo.source === 'KOSONG';
  const rows = isKosong
    ? Array.from({ length: 8 }, (_, i) => ({ kodeTp: `TP ${i + 1}`, deskripsiTp: '', masukPts: null }))
    : tpInfo.items;
  const sub = `${cleanKelasLabel(kelas)} | ${mapel} | Semester ${semester} Tahun Pelajaran ${tahunPelajaran} | KKTP: ${Number(kktpMin || 70)}`;

  return `
    <section class="page-sheet">
      <header class="doc-head">
        <div class="doc-title">BLANKO DAFTAR TUJUAN PEMBELAJARAN (TP)</div>
        <div class="doc-sub">${escapeHtml(sub)}</div>
      </header>
      <table class="b-tbl ${isKosong ? 'tp-blank' : ''}">
        <thead>
          <tr>
            <th scope="col" style="width:9mm;">No.</th>
            <th scope="col" style="width:20mm;">Kode TP</th>
            <th scope="col">Deskripsi Tujuan Pembelajaran</th>
            <th scope="col" style="width:18mm;">Masuk PTS</th>
            <th scope="col" style="width:26mm;">Tgl Pelaksanaan</th>
            <th scope="col" style="width:42mm;">Catatan Guru</th>
          </tr>
        </thead>
        <tbody>
          ${rows.map((t, i) => `
            <tr>
              <td class="c">${i + 1}</td>
              <td class="c"><strong>${escapeHtml(t.kodeTp)}</strong></td>
              <td>${escapeHtml(t.deskripsiTp)}</td>
              <td class="c">${t.masukPts === null ? '' : (tpInfo.source === 'MASTER_TP' ? (t.masukPts ? 'Ya' : 'Tidak') : '')}</td>
              <td class="fill"></td>
              <td class="fill-wide"></td>
            </tr>
          `).join('')}
        </tbody>
      </table>
      ${renderTtdBlanko({ kepsek, user, labelKanan: `Guru ${mapel}` })}
    </section>
  `;
}

function buildBlankoFormatifSections({ siswaList, tpInfo, kelas, mapel, tahunPelajaran, semester, user, kepsek }) {
  const tpCols = tpInfo.items;
  const pages = halamanRekap(siswaList);
  const baseSub = `${cleanKelasLabel(kelas)} | ${mapel} | Semester ${semester} Tahun Pelajaran ${tahunPelajaran} | Tanggal: ..../..../20....`;

  return pages.map(({ awal, siswa }, idx) => `
    <section class="page-sheet">
      <header class="doc-head">
        <div class="doc-title">BLANKO ASESMEN FORMATIF (OBSERVASI PER TP)</div>
        <div class="doc-sub">${escapeHtml(baseSub + (pages.length > 1 ? ` | Halaman ${idx + 1} dari ${pages.length}` : ''))}</div>
      </header>
      <table class="b-tbl">
        <thead>
          <tr>
            <th scope="col">No.</th>
            <th scope="col">NISN</th>
            <th scope="col">Nama Peserta Didik</th>
            ${tpCols.map(t => `<th scope="col">${escapeHtml(t.kodeTp)}</th>`).join('')}
            <th scope="col">Catatan / Tindak Lanjut</th>
          </tr>
        </thead>
        <tbody>
          ${siswa.length === 0
            ? `<tr><td colspan="${tpCols.length + 4}" class="c">Belum ada peserta didik pada kelas ini.</td></tr>`
            : siswa.map((s, i) => `
              <tr>
                <td class="c">${awal + i + 1}</td>
                <td class="c">${escapeHtml(s.nisn || '-')}</td>
                <th scope="row">${escapeHtml(s.nama || '-')}</th>
                ${tpCols.map(() => '<td class="fill"></td>').join('')}
                <td class="fill-wide"></td>
              </tr>
            `).join('')}
        </tbody>
      </table>
      ${idx === pages.length - 1 ? renderTpLegend(tpInfo) : ''}
      ${idx === pages.length - 1 ? renderTtdBlanko({ kepsek, user, labelKanan: `Guru ${mapel}` }) : ''}
    </section>
  `).join('');
}

function buildBlankoSumatifSections({ siswaList, tpInfo, kelas, mapel, kktpMin, tahunPelajaran, semester, user, kepsek }) {
  const tpCols = tpInfo.items;
  const pages = halamanRekap(siswaList);
  const baseSub = `${cleanKelasLabel(kelas)} | ${mapel} | Semester ${semester} Tahun Pelajaran ${tahunPelajaran} | KKTP: ${Number(kktpMin || 70)}`;

  const teknikOpts = [
    ['Tes Tulis', 'TT'],
    ['Tes Lisan', 'TL'],
    ['Praktik / Kinerja', 'PK'],
    ['Proyek', 'PY'],
    ['Produk', 'PR']
  ];

  return pages.map(({ awal, siswa }, idx) => `
    <section class="page-sheet">
      <header class="doc-head">
        <div class="doc-title">BLANKO NILAI SUMATIF HARIAN (LINGKUP MATERI)</div>
        <div class="doc-sub">${escapeHtml(baseSub + (pages.length > 1 ? ` | Halaman ${idx + 1} dari ${pages.length}` : ''))}</div>
      </header>
      <div class="teknik-strip">
        <strong>Teknik Asesmen:</strong>
        ${teknikOpts.map(([label, kode]) => `<span><span class="chk-box"></span>${label} (${kode})</span>`).join('')}
      </div>
      <table class="b-tbl">
        <thead>
          <tr>
            <th scope="col" rowspan="3">No.</th>
            <th scope="col" rowspan="3">NISN</th>
            <th scope="col" rowspan="3">Nama Peserta Didik</th>
            ${tpCols.map(t => `<th scope="col">${escapeHtml(t.kodeTp)}</th>`).join('')}
            <th scope="col" rowspan="3">Rata-rata</th>
            <th scope="col" rowspan="3">Ket.</th>
          </tr>
          <tr class="tgl-row">
            ${tpCols.map(() => '<th scope="col">Tgl: ..../....</th>').join('')}
          </tr>
          <tr class="tgl-row">
            ${tpCols.map(() => '<th scope="col">Teknik: ......</th>').join('')}
          </tr>
        </thead>
        <tbody>
          ${siswa.length === 0
            ? `<tr><td colspan="${tpCols.length + 5}" class="c">Belum ada peserta didik pada kelas ini.</td></tr>`
            : siswa.map((s, i) => `
              <tr>
                <td class="c">${awal + i + 1}</td>
                <td class="c">${escapeHtml(s.nisn || '-')}</td>
                <th scope="row">${escapeHtml(s.nama || '-')}</th>
                ${tpCols.map(() => '<td class="fill"></td>').join('')}
                <td class="fill"></td>
                <td class="fill"></td>
              </tr>
            `).join('')}
        </tbody>
      </table>
      ${idx === pages.length - 1 ? renderTpLegend(tpInfo) : ''}
      ${idx === pages.length - 1 ? renderTtdBlanko({ kepsek, user, labelKanan: `Guru ${mapel}` }) : ''}
    </section>
  `).join('');
}

function buildBlankoPtsSections({ siswaList, tpInfo, kelas, mapel, kktpMin, tahunPelajaran, semester, user, kepsek }) {
  const pages = halamanRekap(siswaList);
  const tpPtsItems = tpInfo.items.filter(t => t.masukPts !== false);
  const tpPtsInfo = { ...tpInfo, items: tpPtsItems.length > 0 ? tpPtsItems : tpInfo.items };
  const baseSub = `${cleanKelasLabel(kelas)} | ${mapel} | Semester ${semester} Tahun Pelajaran ${tahunPelajaran} | Tgl PTS: ..../..../20.... | KKTP: ${Number(kktpMin || 70)}`;

  return pages.map(({ awal, siswa }, idx) => `
    <section class="page-sheet">
      <header class="doc-head">
        <div class="doc-title">BLANKO NILAI PENILAIAN TENGAH SEMESTER (PTS)</div>
        <div class="doc-sub">${escapeHtml(baseSub + (pages.length > 1 ? ` | Halaman ${idx + 1} dari ${pages.length}` : ''))}</div>
      </header>
      <table class="b-tbl">
        <thead>
          <tr>
            <th scope="col">No.</th>
            <th scope="col">NISN</th>
            <th scope="col">Nama Peserta Didik</th>
            <th scope="col">Rerata Harian PTS</th>
            <th scope="col">Nilai Ujian PTS</th>
            <th scope="col">Remedial</th>
            <th scope="col">Nilai Rapor PTS</th>
            <th scope="col">Keterangan</th>
          </tr>
        </thead>
        <tbody>
          ${siswa.length === 0
            ? `<tr><td colspan="8" class="c">Belum ada peserta didik pada kelas ini.</td></tr>`
            : siswa.map((s, i) => `
              <tr>
                <td class="c">${awal + i + 1}</td>
                <td class="c">${escapeHtml(s.nisn || '-')}</td>
                <th scope="row">${escapeHtml(s.nama || '-')}</th>
                <td class="fill"></td>
                <td class="fill"></td>
                <td class="fill"></td>
                <td class="fill"></td>
                <td class="fill-wide"></td>
              </tr>
            `).join('')}
        </tbody>
      </table>
      ${idx === pages.length - 1 ? renderTpLegend(tpPtsInfo, 'Cakupan Tujuan Pembelajaran (TP) PTS') : ''}
      ${idx === pages.length - 1 ? renderTtdBlanko({ kepsek, user, labelKanan: `Guru ${mapel}` }) : ''}
    </section>
  `).join('');
}

function buildBlankoSasSections({ siswaList, tpInfo, kelas, mapel, kktpMin, tahunPelajaran, semester, user, kepsek }) {
  const pages = halamanRekap(siswaList);
  const baseSub = `${cleanKelasLabel(kelas)} | ${mapel} | Semester ${semester} Tahun Pelajaran ${tahunPelajaran} | Tgl SAS: ..../..../20.... | KKTP: ${Number(kktpMin || 70)}`;

  return pages.map(({ awal, siswa }, idx) => `
    <section class="page-sheet">
      <header class="doc-head">
        <div class="doc-title">BLANKO NILAI SUMATIF AKHIR SEMESTER (SAS)</div>
        <div class="doc-sub">${escapeHtml(baseSub + (pages.length > 1 ? ` | Halaman ${idx + 1} dari ${pages.length}` : ''))}</div>
      </header>
      <table class="b-tbl">
        <thead>
          <tr>
            <th scope="col">No.</th>
            <th scope="col">NISN</th>
            <th scope="col">Nama Peserta Didik</th>
            <th scope="col">Rerata Harian</th>
            <th scope="col">Nilai PTS</th>
            <th scope="col">Nilai SAS</th>
            <th scope="col">Nilai Rapor</th>
            <th scope="col">TP Tertinggi (T)</th>
            <th scope="col">TP Perlu Bimbingan (R)</th>
          </tr>
        </thead>
        <tbody>
          ${siswa.length === 0
            ? `<tr><td colspan="9" class="c">Belum ada peserta didik pada kelas ini.</td></tr>`
            : siswa.map((s, i) => `
              <tr>
                <td class="c">${awal + i + 1}</td>
                <td class="c">${escapeHtml(s.nisn || '-')}</td>
                <th scope="row">${escapeHtml(s.nama || '-')}</th>
                <td class="fill"></td>
                <td class="fill"></td>
                <td class="fill"></td>
                <td class="fill"></td>
                <td class="fill"></td>
                <td class="fill"></td>
              </tr>
            `).join('')}
        </tbody>
      </table>
      ${idx === pages.length - 1 ? renderTpLegend(tpInfo, 'Kode Tujuan Pembelajaran (TP) untuk Acuan T / R') : ''}
      ${idx === pages.length - 1 ? renderTtdBlanko({ kepsek, user, labelKanan: `Guru ${mapel}` }) : ''}
    </section>
  `).join('');
}

export function buildBlankoPenilaianHtml({
  jenis = 'sumatif',
  siswaList = [],
  masterTp = [],
  atpItems = [],
  kelas = '',
  mapel = '',
  kktpMin = 70,
  tahunPelajaran = '2026/2027',
  semester = 'I',
  user = null,
  kepsek = null
}) {
  const tpInfo = resolveBlankoTpList(masterTp, atpItems, 5);
  const ctx = { siswaList, tpInfo, kelas, mapel, kktpMin, tahunPelajaran, semester, user, kepsek };

  const builders = {
    tp: { title: `Blanko Daftar TP - ${kelas} - ${mapel}`, fn: buildBlankoTpSections },
    formatif: { title: `Blanko Asesmen Formatif - ${kelas} - ${mapel}`, fn: buildBlankoFormatifSections },
    sumatif: { title: `Blanko Sumatif Harian - ${kelas} - ${mapel}`, fn: buildBlankoSumatifSections },
    pts: { title: `Blanko Nilai PTS - ${kelas} - ${mapel}`, fn: buildBlankoPtsSections },
    sas: { title: `Blanko Nilai SAS - ${kelas} - ${mapel}`, fn: buildBlankoSasSections }
  };

  if (jenis === 'bundel') {
    const allSections = [
      buildBlankoTpSections(ctx),
      buildBlankoFormatifSections(ctx),
      buildBlankoSumatifSections(ctx),
      buildBlankoPtsSections(ctx),
      buildBlankoSasSections(ctx)
    ].join('');
    return buildBlankoShell(`Bundel 5 Blanko Penilaian - ${kelas} - ${mapel}`, allSections);
  }

  const target = builders[jenis] || builders.sumatif;
  return buildBlankoShell(target.title, target.fn(ctx));
}

export function printBlankoPenilaian(opts = {}) {
  printHtmlDocument(buildBlankoPenilaianHtml(opts), { skipKop: true });
}
