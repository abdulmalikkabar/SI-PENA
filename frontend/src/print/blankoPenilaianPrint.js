import { resolveBlankoTpList } from '../../lib/blankoPenilaian.js';
import { halamanRekap } from '../../lib/rekapMapel.js';
import { extractTingkatKelas } from '../../lib/jadwalEngine.js';
import { escapeHtml } from '../lib/ui.js';
import { printHtmlDocument } from './absenPrint.js';

function cleanKelasLabel(kelas) {
  const s = String(kelas || '').trim().replace(/^kelas\s*/i, '');
  return s ? `Kelas ${s}` : '-';
}

function resolveFaseFromKelas(kelas = '') {
  const t = extractTingkatKelas(kelas);
  if (t >= 1 && t <= 2) return 'A';
  if (t >= 3 && t <= 4) return 'B';
  if (t >= 5 && t <= 6) return 'C';
  return '';
}

function buildBlankoCoverSection({
  kelas = '',
  mapel = '',
  kktpMin = 70,
  tahunPelajaran = '2026/2027',
  semester = 'I',
  user = null,
  config = {}
}) {
  const namaSekolah = String(config.nama_sekolah || 'SDN 15 BUNGA PASANG').replace(/^UPT\s+/i, '').trim();
  const alamatSekolah = config.alamat_sekolah || 'JL. BUNGA PASANG I';
  const npsn = config.npsn || '10302160';
  const fase = resolveFaseFromKelas(kelas);
  const semClean = String(semester || 'I').toUpperCase() === 'II' ? 'II' : 'I';
  const semLabel = semClean === 'II' ? 'II (Genap)' : 'I (Ganjil)';
  const kelasLabel = `${cleanKelasLabel(kelas)}${fase ? ` (Fase ${fase})` : ''}`;
  const isGuru = user && (user.role === 'WALI' || user.role === 'GURU_MAPEL');
  const guruNama = isGuru && user.nama ? user.nama : '.........................';
  const guruNip = isGuru && user.nip && user.nip !== '-' ? user.nip : '';
  const guruRole = mapel && /PAI|AGAMA|PJOK/i.test(mapel) ? `Guru ${mapel}` : 'Guru Kelas';

  return `
    <section class="page-sheet blanko-cover-sheet">
      <div class="b-cover-frame">
        <header class="b-cover-top">
          <div class="b-inst-1">PEMERINTAH KABUPATEN PESISIR SELATAN</div>
          <div class="b-inst-2">DINAS PENDIDIKAN DAN KEBUDAYAAN</div>
        </header>

        <main class="b-cover-body">
          <div class="b-cover-hero">
            <div class="b-logo-ring">
              <img
                src="/logo-tutwuri.png"
                alt="Logo Tut Wuri Handayani"
                width="82"
                height="82"
                onerror="this.style.display='none';"
              >
            </div>
            <div class="b-kicker">KURIKULUM MERDEKA · ASESMEN PEMBELAJARAN</div>
            <h1 class="b-cover-title">BLANKO PENILAIAN</h1>
            <div class="b-cover-sub">SEMESTER ${escapeHtml(semLabel.toUpperCase())}</div>
            <div class="b-divider" aria-hidden="true">
              <span class="bar"></span>
              <span class="dot"></span>
              <span class="bar"></span>
            </div>
            <div class="b-cover-mapel">${escapeHtml(mapel || '-')}</div>
            <div class="b-cover-kelas">${escapeHtml(kelasLabel)}</div>
          </div>

          <div class="b-cover-right">
            <div class="b-meta-card">
              <table class="b-meta-tbl">
                <tr>
                  <td class="lbl">Satuan Pendidikan</td>
                  <td class="sep">:</td>
                  <td class="val">${escapeHtml(namaSekolah)}</td>
                </tr>
                <tr>
                  <td class="lbl">Mata Pelajaran</td>
                  <td class="sep">:</td>
                  <td class="val">${escapeHtml(mapel || '-')}</td>
                </tr>
                <tr>
                  <td class="lbl">Kelas / Fase</td>
                  <td class="sep">:</td>
                  <td class="val">${escapeHtml(kelasLabel)}</td>
                </tr>
                <tr>
                  <td class="lbl">Semester / TP</td>
                  <td class="sep">:</td>
                  <td class="val">${escapeHtml(semLabel)} · ${escapeHtml(tahunPelajaran)}</td>
                </tr>
                <tr>
                  <td class="lbl">KKTP Minimal</td>
                  <td class="sep">:</td>
                  <td class="val">${Number(kktpMin || 70)}</td>
                </tr>
                <tr>
                  <td class="lbl">Disusun Oleh</td>
                  <td class="sep">:</td>
                  <td class="val">
                    ${escapeHtml(guruNama)}
                    <div class="b-meta-sub">${escapeHtml(guruRole)}${guruNip ? ` · NIP. ${escapeHtml(guruNip)}` : ''}</div>
                  </td>
                </tr>
              </table>
            </div>

            <div class="b-toc-card">
              <div class="b-toc-title">Daftar Isi Blanko Penilaian</div>
              <ol class="b-toc-list">
                <li>Blanko Daftar Tujuan Pembelajaran (TP)</li>
                <li>Blanko Asesmen Formatif (Observasi per TP)</li>
                <li>Blanko Nilai Sumatif Harian (Lingkup Materi)</li>
                <li>Blanko Nilai Penilaian Tengah Semester (PTS)</li>
                <li>Blanko Nilai Sumatif Akhir Semester (SAS)</li>
              </ol>
            </div>
          </div>
        </main>

        <footer class="b-cover-footer">
          <div class="b-foot-name">${escapeHtml(namaSekolah)}</div>
          <div class="b-foot-addr">${escapeHtml(alamatSekolah)} · NPSN ${escapeHtml(npsn)} · TAHUN PELAJARAN ${escapeHtml(tahunPelajaran)}</div>
        </footer>
      </div>
    </section>
  `;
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
    html, body { margin: 0; padding: 0; background: #ffffff; color: #111111; font-family: Arial, Helvetica, sans-serif; font-size: 8.2pt; line-height: 1.16; }
    .page-sheet { width: 297mm; padding: 5.5mm 9mm !important; margin: auto; }
    .page-sheet:not(:last-child) { break-after: page; }
    .doc-head { text-align: center; margin: 0 0 1.8mm; }
    .doc-title { font-size: 10.2pt; font-weight: 700; color: #16294d; letter-spacing: 0.2px; }
    .doc-sub { font-size: 8pt; color: #222222; margin-top: 0.4mm; }
    table.b-tbl { width: 100%; border-collapse: collapse; table-layout: auto; }
    table.b-tbl th, table.b-tbl td {
      border: 0.55pt solid #3b4a5e;
      padding: 0.4mm 0.8mm;
      height: 5.1mm;
      font-size: 8pt;
      line-height: 1.15;
      vertical-align: middle;
      overflow-wrap: anywhere;
    }
    table.b-tbl thead th {
      background: #e5ecf6;
      color: #16294d;
      font-weight: 700;
      text-align: center;
      height: 5.8mm;
      font-size: 7.8pt;
    }
    table.b-tbl thead tr.tgl-row th {
      background: #f4f7fb;
      color: #334155;
      font-weight: 400;
      font-size: 7.1pt;
      height: 4.8mm;
      white-space: nowrap;
    }
    table.b-tbl tbody th { text-align: left; font-weight: 400; padding-left: 1.4mm; }
    table.b-tbl th.col-no, table.b-tbl td.col-no { width: 8mm; max-width: 9mm; text-align: center; white-space: nowrap; }
    table.b-tbl th.col-nisn, table.b-tbl td.col-nisn { width: 22mm; max-width: 24mm; text-align: center; white-space: nowrap; font-family: 'Cascadia Mono', Consolas, monospace; font-size: 7.7pt; }
    table.b-tbl th.col-nama, table.b-tbl tbody th.col-nama { width: 48mm; max-width: 54mm; text-align: left; }
    table.b-tbl tbody td.c { text-align: center; white-space: nowrap; }
    table.b-tbl tbody td.fill { min-width: 14mm; }
    table.b-tbl tbody td.fill-wide { min-width: 34mm; }
    table.b-tbl tbody tr:nth-child(even) { background: #f8fafc; }
    table.b-tbl tr { break-inside: avoid; }
    table.b-tbl.tp-blank tbody td { height: 10mm; }
    .blanko-cover-sheet {
      width: 297mm;
      height: 209mm;
      max-height: 209mm;
      padding: 8mm 10mm !important;
      display: flex;
      overflow: hidden;
      font-family: 'Segoe UI Variable', 'Segoe UI', Arial, sans-serif;
    }
    .b-cover-frame {
      width: 100%;
      height: 100%;
      border: 1.5pt solid #16294d;
      border-radius: 6px;
      overflow: hidden;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      background: #ffffff;
    }
    .b-cover-top {
      background: #16294d;
      color: #ffffff;
      padding: 6mm 12mm 5.5mm;
      text-align: center;
      border-bottom: 3pt solid #a97c26;
      flex-shrink: 0;
    }
    .b-inst-1 { font-size: 9.5pt; font-weight: 600; letter-spacing: 1.3px; color: #dbe6f7; }
    .b-inst-2 { font-size: 11.5pt; font-weight: 700; letter-spacing: 1px; color: #ffffff; margin-top: 1mm; }
    .b-cover-body {
      flex: 1;
      display: grid;
      grid-template-columns: 1.05fr 1.15fr;
      gap: 10mm;
      align-items: center;
      padding: 6mm 12mm;
    }
    .b-cover-hero {
      display: flex;
      flex-direction: column;
      align-items: center;
      text-align: center;
    }
    .b-logo-ring {
      width: 28mm;
      height: 28mm;
      border-radius: 50%;
      border: 1.2pt solid #d8dee9;
      background: #ffffff;
      display: flex;
      align-items: center;
      justify-content: center;
      margin-bottom: 4.5mm;
    }
    .b-kicker {
      display: inline-block;
      padding: 1.4mm 4.5mm;
      border-radius: 99px;
      background: #eef3fb;
      border: 0.9pt solid #c9d8ef;
      color: #1b4b91;
      font-size: 8pt;
      font-weight: 700;
      letter-spacing: 0.9px;
      margin-bottom: 3.5mm;
    }
    .b-cover-title {
      font-family: Georgia, 'Times New Roman', serif;
      font-size: 24pt;
      font-weight: 700;
      color: #16294d;
      letter-spacing: 0.8px;
      line-height: 1.15;
      margin: 0;
    }
    .b-cover-sub {
      font-size: 9.8pt;
      font-weight: 600;
      color: #526071;
      letter-spacing: 0.7px;
      margin-top: 2mm;
    }
    .b-divider {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 2.5mm;
      margin: 4.5mm 0 4mm;
    }
    .b-divider .bar { width: 22mm; height: 1.5pt; background: #a97c26; border-radius: 2px; }
    .b-divider .dot { width: 2.2mm; height: 2.2mm; background: #16294d; transform: rotate(45deg); }
    .b-cover-mapel { font-size: 13pt; font-weight: 700; color: #1b4b91; line-height: 1.3; }
    .b-cover-kelas { font-size: 10.5pt; font-weight: 600; color: #343840; margin-top: 1.2mm; }
    .b-cover-right {
      display: flex;
      flex-direction: column;
      gap: 4mm;
    }
    .b-meta-card {
      border: 0.9pt solid #cfd8e3;
      border-left: 3.5pt solid #16294d;
      border-radius: 7px;
      background: #f8fafc;
      padding: 3.8mm 6mm;
    }
    .b-meta-tbl { width: 100%; border-collapse: collapse; font-size: 9.4pt; }
    .b-meta-tbl tr + tr td { border-top: 0.5pt solid #e2e8f0; }
    .b-meta-tbl td { padding: 1.8mm 1mm; vertical-align: top; }
    .b-meta-tbl td.lbl { width: 38mm; font-weight: 600; color: #475569; }
    .b-meta-tbl td.sep { width: 3.5mm; color: #94a3b8; font-weight: 600; }
    .b-meta-tbl td.val { font-weight: 700; color: #16294d; }
    .b-meta-sub { font-size: 8.2pt; font-weight: 500; color: #526071; margin-top: 0.5mm; }
    .b-toc-card {
      border: 0.8pt solid #cbd5e1;
      border-left: 3pt solid #a97c26;
      border-radius: 6px;
      background: #ffffff;
      padding: 3mm 5.5mm;
    }
    .b-toc-title {
      font-size: 8.4pt;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.5px;
      color: #16294d;
      margin-bottom: 1.6mm;
    }
    .b-toc-list {
      margin: 0;
      padding-left: 4.5mm;
      font-size: 8.6pt;
      color: #334155;
      line-height: 1.48;
    }
    .b-cover-footer {
      background: #f4f6fa;
      border-top: 2pt solid #a97c26;
      min-height: 18mm;
      padding: 3.2mm 12mm;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      text-align: center;
      flex-shrink: 0;
    }
    .b-foot-name {
      font-family: Georgia, 'Times New Roman', serif;
      font-size: 12pt;
      font-weight: 700;
      color: #16294d;
      letter-spacing: 0.6px;
    }
    .b-foot-addr {
      font-size: 8.4pt;
      color: #475569;
      margin-top: 1mm;
      letter-spacing: 0.3px;
    }
    .tp-legend { margin-top: 1.5mm; padding: 1.1mm 1.8mm; border: 0.5pt solid #cbd5e1; background: #f8fafc; font-size: 7pt; line-height: 1.18; }
    .tp-legend-title { font-weight: 700; color: #16294d; margin-bottom: 0.4mm; }
    .tp-legend-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0.4mm 4mm; }
    .teknik-strip {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 1.2mm 3.5mm;
      margin: 0 0 1.2mm;
      padding: 0.85mm 1.8mm;
      border: 0.5pt solid #cbd5e1;
      background: #f8fafc;
      font-size: 7.2pt;
      color: #1e293b;
    }
    .teknik-strip strong { color: #16294d; }
    .chk-box {
      display: inline-block;
      width: 2.5mm;
      height: 2.5mm;
      border: 0.55pt solid #334155;
      background: #ffffff;
      vertical-align: -0.35mm;
      margin-right: 0.7mm;
    }
    .ttd-pair { display: grid; grid-template-columns: 1fr 1fr; gap: 16mm; margin-top: 2.5mm; text-align: center; font-size: 8pt; line-height: 1.2; page-break-inside: avoid; break-inside: avoid; }
    .ttd-space { height: 9.5mm; }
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
            <th scope="col" class="col-no">No.</th>
            <th scope="col" class="col-nisn">NISN</th>
            <th scope="col" class="col-nama">Nama Peserta Didik</th>
            ${tpCols.map(t => `<th scope="col">${escapeHtml(t.kodeTp)}</th>`).join('')}
            <th scope="col">Catatan / Tindak Lanjut</th>
          </tr>
        </thead>
        <tbody>
          ${siswa.length === 0
            ? `<tr><td colspan="${tpCols.length + 4}" class="c">Belum ada peserta didik pada kelas ini.</td></tr>`
            : siswa.map((s, i) => `
              <tr>
                <td class="col-no">${awal + i + 1}</td>
                <td class="col-nisn">${escapeHtml(s.nisn || '-')}</td>
                <th scope="row" class="col-nama">${escapeHtml(s.nama || '-')}</th>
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
            <th scope="col" rowspan="3" class="col-no">No.</th>
            <th scope="col" rowspan="3" class="col-nisn">NISN</th>
            <th scope="col" rowspan="3" class="col-nama">Nama Peserta Didik</th>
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
                <td class="col-no">${awal + i + 1}</td>
                <td class="col-nisn">${escapeHtml(s.nisn || '-')}</td>
                <th scope="row" class="col-nama">${escapeHtml(s.nama || '-')}</th>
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
            <th scope="col" class="col-no">No.</th>
            <th scope="col" class="col-nisn">NISN</th>
            <th scope="col" class="col-nama">Nama Peserta Didik</th>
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
                <td class="col-no">${awal + i + 1}</td>
                <td class="col-nisn">${escapeHtml(s.nisn || '-')}</td>
                <th scope="row" class="col-nama">${escapeHtml(s.nama || '-')}</th>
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
            <th scope="col" class="col-no">No.</th>
            <th scope="col" class="col-nisn">NISN</th>
            <th scope="col" class="col-nama">Nama Peserta Didik</th>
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
                <td class="col-no">${awal + i + 1}</td>
                <td class="col-nisn">${escapeHtml(s.nisn || '-')}</td>
                <th scope="row" class="col-nama">${escapeHtml(s.nama || '-')}</th>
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
  kepsek = null,
  config = {}
}) {
  const tpInfo = resolveBlankoTpList(masterTp, atpItems, 5);
  const ctx = { siswaList, tpInfo, kelas, mapel, kktpMin, tahunPelajaran, semester, user, kepsek, config };

  const builders = {
    tp: { title: `Blanko Daftar TP - ${kelas} - ${mapel}`, fn: buildBlankoTpSections },
    formatif: { title: `Blanko Asesmen Formatif - ${kelas} - ${mapel}`, fn: buildBlankoFormatifSections },
    sumatif: { title: `Blanko Sumatif Harian - ${kelas} - ${mapel}`, fn: buildBlankoSumatifSections },
    pts: { title: `Blanko Nilai PTS - ${kelas} - ${mapel}`, fn: buildBlankoPtsSections },
    sas: { title: `Blanko Nilai SAS - ${kelas} - ${mapel}`, fn: buildBlankoSasSections }
  };

  if (jenis === 'bundel') {
    const allSections = [
      buildBlankoCoverSection(ctx),
      buildBlankoTpSections(ctx),
      buildBlankoFormatifSections(ctx),
      buildBlankoSumatifSections(ctx),
      buildBlankoPtsSections(ctx),
      buildBlankoSasSections(ctx)
    ].join('');
    return buildBlankoShell(`Blanko Penilaian - ${kelas} - ${mapel}`, allSections);
  }

  const target = builders[jenis] || builders.sumatif;
  return buildBlankoShell(target.title, target.fn(ctx));
}

export function printBlankoPenilaian(opts = {}) {
  printHtmlDocument(buildBlankoPenilaianHtml(opts), { skipKop: true });
}
