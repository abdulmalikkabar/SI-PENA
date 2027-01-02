import { escapeHtml } from '../lib/ui.js';
import { printHtmlDocument } from './absenPrint.js';

function resolvePenandaTangan(data, user) {
  const kepsek = data.kepsek || { nama: '.........................', nip: '-', jabatan: 'Plt. Kepala Sekolah' };
  const guru = (user && user.role !== 'ADMIN' && user.role !== 'KEPSEK' && user.nama)
    ? { nama: user.nama, nip: user.nip || '-', label: user.role === 'WALI' ? `Wali ${data.kelas}` : 'Guru Mata Pelajaran' }
    : { nama: (data.waliKelas && data.waliKelas.nama) || '.........................', nip: (data.waliKelas && data.waliKelas.nip) || '-', label: `Wali ${data.kelas}` };
  return { kepsek, guru };
}

/**
 * Cetak Program Tahunan (PROTA) A4 Landscape (Semester I & Semester II)
 * dengan acuan JJM dari Jadwal Pelajaran x Kalender Pendidikan.
 */
export function printProtaA4({ data, user }) {
  if (!data || !data.prota) return;
  const p = data.prota;
  const sekolah = data.sekolah || {};
  const namaSekolah = String(sekolah.nama || 'SDN 15 BUNGA PASANG').replace(/^UPT\s+/i, '');
  const { kepsek, guru } = resolvePenandaTangan(data, user);

  const renderGroupRows = (rows, semLabel, subtotalJp, targetJp) => {
    const headerRow = `
      <tr class="sem-divider">
        <td colspan="7">SEMESTER ${escapeHtml(semLabel.toUpperCase())}</td>
      </tr>
    `;
    if (!rows.length) {
      return `
        ${headerRow}
        <tr><td colspan="7" style="text-align:center;font-style:italic;color:#64748b;padding:4mm;">Belum ada data ATP untuk Semester ${escapeHtml(semLabel)}.</td></tr>
      `;
    }
    const body = rows.map((r, idx) => `
      <tr class="${idx % 2 === 1 ? 'row-alt' : ''}">
        <td class="c muted-num">${r.no}</td>
        <td class="c"><span class="sem-chip">${escapeHtml(r.semester)}</span></td>
        <td class="c mono">${escapeHtml(r.noAtp)}</td>
        <td>${escapeHtml(r.tp)}</td>
        <td>
          <div class="materi-main">${escapeHtml(r.materi || '-')}</div>
          ${r.subMateri ? `<div class="materi-sub">${escapeHtml(r.subMateri)}</div>` : ''}
        </td>
        <td class="c"><span class="jp-pill">${r.alokasiJp} JP</span></td>
        <td style="font-size:7.8pt;color:#334155;">${escapeHtml(r.dimensiProfil || '-')}</td>
      </tr>
    `).join('');
    const targetNote = targetJp > 0 ? ` (Acuan Jadwal x Kalender: ${targetJp} JP)` : '';
    return `
      ${headerRow}
      ${body}
      <tr class="sub-row">
        <td colspan="5" style="text-align:right;">Jumlah Alokasi Waktu Semester ${escapeHtml(semLabel)}${escapeHtml(targetNote)}</td>
        <td class="c"><strong>${subtotalJp} JP</strong></td>
        <td></td>
      </tr>
    `;
  };

  const polaText = p.polaPertemuan && p.polaPertemuan.length ? ` (Pola ${p.polaPertemuan.join('+')})` : '';
  const jjmText = p.hasSchedule ? `${p.jpPerMinggu} JP/minggu${polaText}` : 'Belum diatur di Jadwal Pelajaran';

  const html = `<!doctype html>
<html lang="id">
<head>
  <meta charset="utf-8">
  <title>Program Tahunan (Prota) - ${escapeHtml(data.mapel)} ${escapeHtml(data.kelas)}</title>
  <style>
    @page { size: A4 landscape; margin: 0; }
    * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    html, body {
      font-family: 'Segoe UI Variable', 'Segoe UI', Arial, sans-serif;
      color: #191c21;
      font-size: 8.6pt;
      line-height: 1.32;
      margin: 0;
      padding: 0;
      background: #fff;
    }
    .hdr-banner {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6mm;
      padding: 3.2mm 4.8mm;
      background: #16294d;
      color: #ffffff;
      border-radius: 6px;
      border-bottom: 2.5pt solid #a97c26;
      margin-bottom: 3mm;
    }
    .hdr-left h1 {
      margin: 0;
      font-size: 13pt;
      font-weight: 700;
      letter-spacing: 0.5px;
      color: #ffffff;
    }
    .hdr-sub {
      margin-top: 0.8mm;
      font-size: 8pt;
      color: #dbe6f7;
    }
    .hdr-badges {
      display: flex;
      align-items: center;
      gap: 2mm;
      flex-shrink: 0;
    }
    .hdr-pill {
      background: rgba(255, 255, 255, 0.14);
      border: 0.8pt solid rgba(255, 255, 255, 0.28);
      border-radius: 5px;
      padding: 1.4mm 3.2mm;
      text-align: center;
      line-height: 1.22;
    }
    .hdr-pill small {
      display: block;
      font-size: 6.4pt;
      text-transform: uppercase;
      letter-spacing: 0.5px;
      color: #cbd9f2;
    }
    .hdr-pill strong {
      font-size: 9pt;
      color: #ffffff;
    }
    .meta-strip {
      display: grid;
      grid-template-columns: 1.15fr 1.1fr 0.95fr 1.25fr;
      gap: 2.2mm;
      margin-bottom: 3mm;
    }
    .meta-item {
      background: #f8fafc;
      border: 0.7pt solid #cbd5e1;
      border-left: 2.6pt solid #1b4b91;
      border-radius: 4px;
      padding: 1.5mm 2.6mm;
    }
    .meta-item small {
      display: block;
      font-size: 6.6pt;
      text-transform: uppercase;
      letter-spacing: 0.4px;
      color: #64748b;
      font-weight: 600;
    }
    .meta-item strong {
      display: block;
      margin-top: 0.4mm;
      font-size: 8.3pt;
      color: #16294d;
    }
    table.grid {
      width: 100%;
      border-collapse: collapse;
      table-layout: fixed;
      font-size: 8.2pt;
      border: 0.9pt solid #16294d;
    }
    table.grid thead { display: table-header-group; }
    table.grid tr { page-break-inside: avoid; break-inside: avoid; }
    table.grid th, table.grid td {
      border: 0.6pt solid #cbd5e1;
      padding: 1.6mm 2mm;
      vertical-align: top;
      overflow-wrap: break-word;
      word-break: break-word;
    }
    table.grid thead th {
      background: #1b4b91;
      color: #ffffff;
      text-align: center;
      font-weight: 700;
      border-color: #163d78;
      padding: 2mm 1.8mm;
    }
    table.grid thead th.th-dark { background: #16294d; }
    table.grid tr.sem-divider td {
      background: #e8eef7;
      color: #16294d;
      font-weight: 700;
      font-size: 8pt;
      letter-spacing: 0.5px;
      padding: 1.4mm 2.5mm;
      border-top: 0.9pt solid #16294d;
      border-bottom: 0.8pt solid #94a3b8;
    }
    table.grid tr.row-alt td { background: #f8fafc; }
    table.grid tr.sub-row td {
      background: #f1f5f9;
      color: #16294d;
      font-weight: 700;
      border-top: 0.8pt solid #94a3b8;
    }
    table.grid tr.tot-row td {
      background: #16294d;
      color: #ffffff;
      font-weight: 700;
      border-color: #16294d;
      padding: 2mm 2.2mm;
    }
    .c { text-align: center; }
    .muted-num { color: #475569; font-weight: 600; }
    .mono {
      font-family: 'Cascadia Mono', Consolas, monospace;
      font-weight: 700;
      color: #16294d;
      font-size: 7.9pt;
    }
    .sem-chip {
      display: inline-block;
      padding: 0.3mm 1.6mm;
      background: #f1f5f9;
      border: 0.5pt solid #cbd5e1;
      border-radius: 3px;
      font-weight: 700;
      font-size: 7.4pt;
      color: #334155;
    }
    .jp-pill {
      display: inline-block;
      padding: 0.4mm 1.8mm;
      background: #eef5ff;
      border: 0.6pt solid #bfdbfe;
      border-radius: 99px;
      font-weight: 700;
      font-size: 7.8pt;
      color: #1b4b91;
      white-space: nowrap;
    }
    .materi-main { font-weight: 700; color: #16294d; }
    .materi-sub { font-size: 7.5pt; color: #475569; margin-top: 0.4mm; }
    .note-box {
      margin-top: 3mm;
      padding: 2mm 3mm;
      border: 0.7pt solid #cbd5e1;
      border-left: 3pt solid #a97c26;
      border-radius: 4px;
      background: #f8fafc;
      font-size: 7.9pt;
      color: #334155;
    }
    .note-box strong { color: #16294d; }
    .ttd-wrap {
      display: flex;
      justify-content: space-between;
      padding: 0 18mm;
      margin-top: 5mm;
      font-size: 8.6pt;
      page-break-inside: avoid;
      break-inside: avoid;
    }
    .ttd-col {
      width: 74mm;
      text-align: center;
      line-height: 1.32;
    }
    .ttd-space { height: 14mm; }
    .ttd-name { font-weight: 700; text-decoration: underline; color: #16294d; }
    .ttd-nip { font-size: 8pt; color: #334155; margin-top: 0.4mm; }
  </style>
</head>
<body>
  <header class="hdr-banner">
    <div class="hdr-left">
      <h1>PROGRAM TAHUNAN (PROTA)</h1>
      <div class="hdr-sub">${escapeHtml(namaSekolah)}${sekolah.alamat ? ' · ' + escapeHtml(sekolah.alamat) : ''}${sekolah.npsn ? ' · NPSN ' + escapeHtml(sekolah.npsn) : ''}</div>
    </div>
    <div class="hdr-badges">
      <div class="hdr-pill">
        <small>Kelas / Fase</small>
        <strong>${escapeHtml(data.kelas)} · Fase ${escapeHtml(data.fase || '-')}</strong>
      </div>
      <div class="hdr-pill">
        <small>Tahun Pelajaran</small>
        <strong>${escapeHtml(data.tahunPelajaran)}</strong>
      </div>
    </div>
  </header>

  <div class="meta-strip">
    <div class="meta-item">
      <small>Mata Pelajaran</small>
      <strong>${escapeHtml(data.mapel)}</strong>
    </div>
    <div class="meta-item">
      <small>Acuan JJM Jadwal</small>
      <strong>${escapeHtml(jjmText)}</strong>
    </div>
    <div class="meta-item">
      <small>Pekan Efektif (6 Hari)</small>
      <strong>Sem I: ${p.pekanEfektifS1} pkn · Sem II: ${p.pekanEfektifS2} pkn</strong>
    </div>
    <div class="meta-item">
      <small>Target JP Efektif</small>
      <strong>${p.hasSchedule ? `Sem I: ${p.targetS1} JP · Sem II: ${p.targetS2} JP (Total ${p.targetTahun} JP)` : 'Menunggu Jadwal'}</strong>
    </div>
  </div>

  <table class="grid">
    <thead>
      <tr>
        <th class="th-dark" style="width:4%;">No</th>
        <th class="th-dark" style="width:5%;">Sem</th>
        <th class="th-dark" style="width:8%;">Kode TP</th>
        <th style="width:35%;">Tujuan Pembelajaran (TP)</th>
        <th style="width:22%;">Materi / Submateri</th>
        <th style="width:8%;">Alokasi</th>
        <th style="width:18%;">Dimensi Profil Lulusan</th>
      </tr>
    </thead>
    <tbody>
      ${renderGroupRows(p.rowsSem1, 'I (Ganjil)', p.totalJpS1, p.targetS1)}
      ${renderGroupRows(p.rowsSem2, 'II (Genap)', p.totalJpS2, p.targetS2)}
      <tr class="tot-row">
        <td colspan="5" style="text-align:right;">TOTAL ALOKASI WAKTU 1 TAHUN PELAJARAN</td>
        <td class="c">${p.totalJpTahun} JP</td>
        <td style="font-size:7.6pt;font-weight:500;">${p.hasSchedule ? `Target Jadwal x Kalender: ${p.targetTahun} JP` : ''}</td>
      </tr>
    </tbody>
  </table>

  <div class="note-box">
    <strong>Kerangka Pembelajaran Mendalam:</strong> Pelaksanaan seluruh tujuan pembelajaran mengintegrasikan pengalaman belajar <em>Memahami</em>, <em>Mengaplikasi</em>, dan <em>Merefleksi</em> secara berkesadaran, bermakna, dan menggembirakan dengan skema 6 hari sekolah.
  </div>

  <div class="ttd-wrap">
    <div class="ttd-col">
      <div>Mengetahui,</div>
      <div>${escapeHtml(kepsek.jabatan || 'Plt. Kepala Sekolah')}</div>
      <div class="ttd-space"></div>
      <div class="ttd-name">${escapeHtml(kepsek.nama || '.........................')}</div>
      <div class="ttd-nip">NIP. ${escapeHtml(kepsek.nip || '-')}</div>
    </div>
    <div class="ttd-col">
      <div>Bunga Pasang, ...........................</div>
      <div>${escapeHtml(guru.label)}</div>
      <div class="ttd-space"></div>
      <div class="ttd-name">${escapeHtml(guru.nama)}</div>
      <div class="ttd-nip">NIP. ${escapeHtml(guru.nip)}</div>
    </div>
  </div>
</body>
</html>`;

  printHtmlDocument(html, {
    title: `Prota - ${data.mapel} ${data.kelas}`,
    skipKop: true
  });
}

/**
 * Cetak Program Semester (PROMES) A4 Landscape dengan matriks distribusi mingguan
 * 6 bulan x M1..M5 berbasis kapasitas JP Jadwal Pelajaran x Kalender Pendidikan.
 */
export function printPromesA4({ data, user }) {
  if (!data || !data.promes) return;
  const pr = data.promes;
  const sekolah = data.sekolah || {};
  const namaSekolah = String(sekolah.nama || 'SDN 15 BUNGA PASANG').replace(/^UPT\s+/i, '');
  const { kepsek, guru } = resolvePenandaTangan(data, user);

  const semLabel = pr.semester === 'II' ? 'II (Genap)' : 'I (Ganjil)';
  const polaText = pr.polaPertemuan && pr.polaPertemuan.length ? ` (Pola ${pr.polaPertemuan.join('+')})` : '';
  const jjmText = pr.hasSchedule ? `${pr.jpPerMinggu} JP/minggu${polaText}` : `${pr.jpPerMinggu} JP/minggu (estimasi)`;

  const monthHeaderHtml = pr.months.map((m, idx) => `<th colspan="5" class="m-hdr ${idx % 2 === 1 ? 'm-hdr-alt' : ''}">${escapeHtml(m)}</th>`).join('');
  const weekSubHeaderHtml = pr.weekColumns.map(c => {
    const cls = c.statusMinggu === 'LIBUR' || c.statusMinggu === 'NONREGULER'
      ? 'w-lib'
      : (c.statusMinggu === 'ASESMEN' ? 'w-asm' : (c.exists ? 'w-ok' : 'w-nil'));
    return `<th class="w-sub ${cls}">${c.minggu}</th>`;
  }).join('');

  const bodyRowsHtml = pr.rows.map((r, idx) => {
    const cells = pr.weekColumns.map(c => {
      const jp = r.alokasiMingguan[c.key] || 0;
      if (jp > 0) return `<td class="c cell-jp">${jp}</td>`;
      if (!c.exists) return '<td class="cell-nil"></td>';
      if (c.statusMinggu === 'LIBUR' || c.statusMinggu === 'NONREGULER') return '<td class="cell-lib"></td>';
      if (c.statusMinggu === 'ASESMEN') return '<td class="cell-asm"></td>';
      return '<td></td>';
    }).join('');
    return `
      <tr class="${idx % 2 === 1 ? 'row-alt' : ''}">
        <td class="c muted-num">${r.no}</td>
        <td class="c mono">${escapeHtml(r.noAtp)}</td>
        <td>
          <div class="tp-text">${escapeHtml(r.tp)}</div>
          ${r.materi ? `<div class="materi-line"><strong>Materi:</strong> ${escapeHtml(r.materi)}</div>` : ''}
        </td>
        <td class="c jp-col"><strong>${r.alokasiJp}</strong></td>
        ${cells}
      </tr>
    `;
  }).join('');

  const capFooterCells = pr.weekColumns.map(c => {
    if (c.kapasitasJp > 0) return `<td class="c cap-ok">${c.kapasitasJp}</td>`;
    if (c.statusMinggu === 'ASESMEN') return '<td class="c cell-asm cap-tag">AS</td>';
    if (c.statusMinggu === 'LIBUR' || c.statusMinggu === 'NONREGULER') return '<td class="c cell-lib cap-tag">L</td>';
    return '<td class="cell-nil"></td>';
  }).join('');

  const html = `<!doctype html>
<html lang="id">
<head>
  <meta charset="utf-8">
  <title>Program Semester (Promes) - ${escapeHtml(data.mapel)} ${escapeHtml(data.kelas)} Sem ${escapeHtml(pr.semester)}</title>
  <style>
    @page { size: A4 landscape; margin: 0; }
    * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    html, body {
      font-family: 'Segoe UI Variable', 'Segoe UI', Arial, sans-serif;
      color: #191c21;
      font-size: 8pt;
      line-height: 1.28;
      margin: 0;
      padding: 0;
      background: #fff;
    }
    .hdr-banner {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6mm;
      padding: 2.8mm 4.5mm;
      background: #16294d;
      color: #ffffff;
      border-radius: 6px;
      border-bottom: 2.5pt solid #a97c26;
      margin-bottom: 2.6mm;
    }
    .hdr-left h1 {
      margin: 0;
      font-size: 12.2pt;
      font-weight: 700;
      letter-spacing: 0.4px;
      color: #ffffff;
    }
    .hdr-sub {
      margin-top: 0.6mm;
      font-size: 7.8pt;
      color: #dbe6f7;
    }
    .hdr-badges {
      display: flex;
      align-items: center;
      gap: 2mm;
      flex-shrink: 0;
    }
    .hdr-pill {
      background: rgba(255, 255, 255, 0.14);
      border: 0.8pt solid rgba(255, 255, 255, 0.28);
      border-radius: 5px;
      padding: 1.2mm 2.8mm;
      text-align: center;
      line-height: 1.2;
    }
    .hdr-pill small {
      display: block;
      font-size: 6.2pt;
      text-transform: uppercase;
      letter-spacing: 0.5px;
      color: #cbd9f2;
    }
    .hdr-pill strong {
      font-size: 8.6pt;
      color: #ffffff;
    }
    .meta-strip {
      display: grid;
      grid-template-columns: 1.15fr 1.15fr 1.4fr;
      gap: 2mm;
      margin-bottom: 2.6mm;
    }
    .meta-item {
      background: #f8fafc;
      border: 0.7pt solid #cbd5e1;
      border-left: 2.4pt solid #1b4b91;
      border-radius: 4px;
      padding: 1.3mm 2.4mm;
    }
    .meta-item small {
      display: block;
      font-size: 6.4pt;
      text-transform: uppercase;
      letter-spacing: 0.4px;
      color: #64748b;
      font-weight: 600;
    }
    .meta-item strong {
      display: block;
      margin-top: 0.3mm;
      font-size: 8pt;
      color: #16294d;
    }
    table.promes {
      width: 100%;
      border-collapse: collapse;
      font-size: 7.3pt;
      table-layout: fixed;
      border: 0.9pt solid #16294d;
    }
    table.promes thead { display: table-header-group; }
    table.promes tr { page-break-inside: avoid; break-inside: avoid; }
    table.promes th, table.promes td {
      border: 0.55pt solid #cbd5e1;
      padding: 1.2mm 1.1mm;
      vertical-align: middle;
      overflow-wrap: break-word;
    }
    table.promes thead th {
      background: #16294d;
      color: #fff;
      text-align: center;
      font-weight: 700;
      border-color: #254070;
    }
    table.promes thead th.m-hdr { background: #1b4b91; font-size: 7.4pt; }
    table.promes thead th.m-hdr-alt { background: #16294d; font-size: 7.4pt; }
    table.promes th.w-sub { font-size: 6.6pt; padding: 1mm 0.4mm; background: #334155; }
    table.promes th.w-lib { background: #b91c1c; }
    table.promes th.w-asm { background: #1d4ed8; }
    table.promes th.w-nil { background: #64748b; }
    table.promes tr.row-alt td { background: #fafcff; }
    .c { text-align: center; }
    .muted-num { color: #475569; font-weight: 600; }
    .mono {
      font-family: 'Cascadia Mono', Consolas, monospace;
      font-weight: 700;
      color: #16294d;
      font-size: 6.9pt;
    }
    .tp-text { color: #191c21; line-height: 1.24; }
    .materi-line { font-size: 6.8pt; color: #475569; margin-top: 0.5mm; }
    .materi-line strong { color: #16294d; }
    .jp-col { color: #16294d; background: #f8fafc; }
    .cell-jp { background: #dbeafe !important; color: #1e3a8a; font-weight: 700; font-size: 7.3pt; }
    .cell-lib { background: #fee2e2 !important; }
    .cell-asm { background: #e0e7ff !important; }
    .cell-nil { background: #f1f5f9 !important; }
    tr.sum-row td {
      background: #eef5ff;
      color: #16294d;
      font-weight: 700;
      border-top: 0.9pt solid #16294d;
    }
    .cap-ok { font-size: 6.7pt; color: #16294d; }
    .cap-tag { font-size: 6pt; font-weight: 700; color: #334155; }
    .legend {
      display: flex;
      flex-wrap: wrap;
      gap: 4.5mm;
      margin-top: 2.4mm;
      padding: 1.4mm 2.6mm;
      background: #f8fafc;
      border: 0.6pt solid #cbd5e1;
      border-radius: 4px;
      font-size: 7.3pt;
      color: #475569;
      align-items: center;
    }
    .lg { display: inline-flex; align-items: center; gap: 1.4mm; }
    .sw { display: inline-block; width: 3mm; height: 3mm; border-radius: 2px; border: 0.6pt solid #64748b; }
    .ttd-wrap {
      display: flex;
      justify-content: space-between;
      padding: 0 18mm;
      margin-top: 4.5mm;
      font-size: 8.2pt;
      page-break-inside: avoid;
      break-inside: avoid;
    }
    .ttd-col {
      width: 72mm;
      text-align: center;
      line-height: 1.3;
    }
    .ttd-space { height: 12.5mm; }
    .ttd-name { font-weight: 700; text-decoration: underline; color: #16294d; }
    .ttd-nip { font-size: 7.8pt; color: #334155; margin-top: 0.3mm; }
  </style>
</head>
<body>
  <header class="hdr-banner">
    <div class="hdr-left">
      <h1>PROGRAM SEMESTER (PROMES)</h1>
      <div class="hdr-sub">${escapeHtml(namaSekolah)}${sekolah.alamat ? ' · ' + escapeHtml(sekolah.alamat) : ''} · Skema 6 Hari Sekolah</div>
    </div>
    <div class="hdr-badges">
      <div class="hdr-pill">
        <small>Semester</small>
        <strong>${escapeHtml(semLabel)}</strong>
      </div>
      <div class="hdr-pill">
        <small>Kelas / Fase</small>
        <strong>${escapeHtml(data.kelas)} · Fase ${escapeHtml(data.fase || '-')}</strong>
      </div>
      <div class="hdr-pill">
        <small>Tahun Pelajaran</small>
        <strong>${escapeHtml(data.tahunPelajaran)}</strong>
      </div>
    </div>
  </header>

  <div class="meta-strip">
    <div class="meta-item">
      <small>Mata Pelajaran</small>
      <strong>${escapeHtml(data.mapel)}</strong>
    </div>
    <div class="meta-item">
      <small>Acuan JJM Jadwal</small>
      <strong>${escapeHtml(jjmText)}</strong>
    </div>
    <div class="meta-item">
      <small>Kapasitas &amp; Distribusi JP</small>
      <strong>${pr.kapasitasJp} JP (${pr.totalMingguEfektif} pekan efektif) · Terjadwal: ${pr.terjadwalJp} JP</strong>
    </div>
  </div>

  <table class="promes">
    <thead>
      <tr>
        <th rowspan="2" style="width:22px;">No</th>
        <th rowspan="2" style="width:40px;">Kode</th>
        <th rowspan="2" style="width:29%;">Tujuan Pembelajaran &amp; Materi</th>
        <th rowspan="2" style="width:26px;">JP</th>
        ${monthHeaderHtml}
      </tr>
      <tr>
        ${weekSubHeaderHtml}
      </tr>
    </thead>
    <tbody>
      ${bodyRowsHtml || '<tr><td colspan="34" class="c" style="padding:10px;color:#64748b;">Belum ada Data ATP untuk semester ini.</td></tr>'}
      <tr class="sum-row">
        <td colspan="3" style="text-align:right;padding-right:2mm;">Total JP ATP / Kapasitas JP per Minggu</td>
        <td class="c">${pr.totalJpAtp}</td>
        ${capFooterCells}
      </tr>
    </tbody>
  </table>

  <div class="legend">
    <span class="lg"><i class="sw cell-jp"></i>Angka = Alokasi JP Terjadwal</span>
    <span class="lg"><i class="sw cell-asm"></i>AS = Pekan Asesmen (PTS/SAS)</span>
    <span class="lg"><i class="sw cell-lib"></i>L = Libur / Non-KBM</span>
    <span class="lg"><i class="sw cell-nil"></i>Tidak ada pekan pada bulan tsb</span>
  </div>

  <div class="ttd-wrap">
    <div class="ttd-col">
      <div>Mengetahui,</div>
      <div>${escapeHtml(kepsek.jabatan || 'Plt. Kepala Sekolah')}</div>
      <div class="ttd-space"></div>
      <div class="ttd-name">${escapeHtml(kepsek.nama || '.........................')}</div>
      <div class="ttd-nip">NIP. ${escapeHtml(kepsek.nip || '-')}</div>
    </div>
    <div class="ttd-col">
      <div>Bunga Pasang, ...........................</div>
      <div>${escapeHtml(guru.label)}</div>
      <div class="ttd-space"></div>
      <div class="ttd-name">${escapeHtml(guru.nama)}</div>
      <div class="ttd-nip">NIP. ${escapeHtml(guru.nip)}</div>
    </div>
  </div>
</body>
</html>`;

  printHtmlDocument(html, {
    title: `Promes - ${data.mapel} ${data.kelas} Sem ${pr.semester}`,
    skipKop: true
  });
}
