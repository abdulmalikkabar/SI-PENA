import { escapeHtml } from '../lib/ui.js';
import { printHtmlDocument } from './absenPrint.js';

function resolvePenandaTangan(data, user) {
  const kepsek = data.kepsek || { nama: '.........................', nip: '-', jabatan: 'Kepala Sekolah' };
  const guru = (user && user.role !== 'ADMIN' && user.role !== 'KEPSEK' && user.nama)
    ? { nama: user.nama, nip: user.nip || '-', label: user.role === 'WALI' ? `Wali Kelas ${data.kelas}` : 'Guru Mata Pelajaran' }
    : { nama: (data.waliKelas && data.waliKelas.nama) || '.........................', nip: (data.waliKelas && data.waliKelas.nip) || '-', label: `Wali Kelas ${data.kelas}` };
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
  const { kepsek, guru } = resolvePenandaTangan(data, user);

  const renderGroupRows = (rows, semLabel, subtotalJp, targetJp) => {
    if (!rows.length) {
      return `<tr><td colspan="7" style="text-align:center;font-style:italic;color:#555;">Belum ada data ATP untuk Semester ${escapeHtml(semLabel)}.</td></tr>`;
    }
    const body = rows.map(r => `
      <tr>
        <td class="c">${r.no}</td>
        <td class="c">${escapeHtml(r.semester)}</td>
        <td class="c mono">${escapeHtml(r.noAtp)}</td>
        <td>${escapeHtml(r.tp)}</td>
        <td>
          <strong>${escapeHtml(r.materi || '-')}</strong>
          ${r.subMateri ? `<div style="font-size:7.6pt;color:#444;">${escapeHtml(r.subMateri)}</div>` : ''}
        </td>
        <td class="c"><strong>${r.alokasiJp} JP</strong></td>
        <td style="font-size:7.8pt;">${escapeHtml(r.dimensiProfil || '-')}</td>
      </tr>
    `).join('');
    const targetNote = targetJp > 0 ? ` (Acuan Jadwal x Kalender: ${targetJp} JP)` : '';
    return `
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
    @page { size: A4 landscape; margin: 11mm 12mm; }
    * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    body { font-family: Arial, Helvetica, sans-serif; color: #111; font-size: 9pt; margin: 0; background: #fff; }
    .kop { text-align: center; border-bottom: 2.5px solid #111; padding-bottom: 6px; margin-bottom: 10px; }
    .kop h1 { font-size: 13pt; margin: 0 0 2px; text-transform: uppercase; letter-spacing: 0.4px; }
    .kop .sub { font-size: 9pt; color: #222; }
    table.meta { width: 100%; border-collapse: collapse; margin-bottom: 10px; font-size: 8.8pt; }
    table.meta td { padding: 2px 6px; vertical-align: top; }
    table.grid { width: 100%; border-collapse: collapse; font-size: 8.4pt; }
    table.grid th, table.grid td { border: 1px solid #333; padding: 4px 6px; vertical-align: top; }
    table.grid th { background: #1e293b; color: #fff; text-align: center; }
    table.grid tr.sub-row td { background: #e2e8f0; font-weight: 700; }
    table.grid tr.tot-row td { background: #dbeafe; font-weight: 700; }
    .c { text-align: center; }
    .mono { font-family: 'Courier New', monospace; }
    .note-box { margin-top: 8px; padding: 6px 8px; border: 1px solid #94a3b8; background: #f8fafc; font-size: 8pt; }
    table.ttd { width: 100%; margin-top: 16px; border-collapse: collapse; font-size: 8.8pt; page-break-inside: avoid; }
    table.ttd td { width: 50%; text-align: center; vertical-align: top; }
  </style>
</head>
<body>
  <div class="kop">
    <h1>PROGRAM TAHUNAN (PROTA)</h1>
    <div class="sub">${escapeHtml(sekolah.nama || 'SDN 15 BUNGA PASANG')}${sekolah.alamat ? ' | ' + escapeHtml(sekolah.alamat) : ''}${sekolah.npsn ? ' | NPSN ' + escapeHtml(sekolah.npsn) : ''}</div>
  </div>

  <table class="meta">
    <tr>
      <td style="width:16%;"><strong>Mata Pelajaran</strong></td><td style="width:34%;">: ${escapeHtml(data.mapel)}</td>
      <td style="width:18%;"><strong>Tahun Pelajaran</strong></td><td style="width:32%;">: ${escapeHtml(data.tahunPelajaran)}</td>
    </tr>
    <tr>
      <td><strong>Kelas / Fase</strong></td><td>: ${escapeHtml(data.kelas)} / Fase ${escapeHtml(data.fase || '-')}</td>
      <td><strong>Acuan JJM Jadwal</strong></td><td>: ${escapeHtml(jjmText)}</td>
    </tr>
    <tr>
      <td><strong>Pekan Efektif</strong></td><td>: Sem I: ${p.pekanEfektifS1} pekan | Sem II: ${p.pekanEfektifS2} pekan</td>
      <td><strong>Target JP Efektif</strong></td><td>: ${p.hasSchedule ? `Sem I: ${p.targetS1} JP | Sem II: ${p.targetS2} JP (Total ${p.targetTahun} JP)` : '-'}</td>
    </tr>
  </table>

  <table class="grid">
    <thead>
      <tr>
        <th style="width:28px;">No</th>
        <th style="width:34px;">Sem</th>
        <th style="width:56px;">Kode TP</th>
        <th style="width:36%;">Tujuan Pembelajaran (TP)</th>
        <th style="width:24%;">Materi / Submateri</th>
        <th style="width:62px;">Alokasi</th>
        <th>Dimensi Profil Lulusan</th>
      </tr>
    </thead>
    <tbody>
      ${renderGroupRows(p.rowsSem1, 'I (Ganjil)', p.totalJpS1, p.targetS1)}
      ${renderGroupRows(p.rowsSem2, 'II (Genap)', p.totalJpS2, p.targetS2)}
      <tr class="tot-row">
        <td colspan="5" style="text-align:right;">TOTAL ALOKASI WAKTU 1 TAHUN PELAJARAN</td>
        <td class="c">${p.totalJpTahun} JP</td>
        <td>${p.hasSchedule ? `Target Jadwal x Kalender: ${p.targetTahun} JP` : ''}</td>
      </tr>
    </tbody>
  </table>

  <div class="note-box">
    <strong>Kerangka Pembelajaran Mendalam:</strong> Pelaksanaan seluruh tujuan pembelajaran mengintegrasikan pengalaman belajar <em>Memahami</em>, <em>Mengaplikasi</em>, dan <em>Merefleksi</em> secara berkesadaran, bermakna, dan menggembirakan dengan skema 6 hari sekolah.
  </div>

  <table class="ttd">
    <tr>
      <td>Mengetahui,<br>${escapeHtml(kepsek.jabatan || 'Kepala Sekolah')}<br><br><br><br><strong>${escapeHtml(kepsek.nama || '.........................')}</strong><br>NIP. ${escapeHtml(kepsek.nip || '-')}</td>
      <td>Bunga Pasang, .........................<br>${escapeHtml(guru.label)}<br><br><br><br><strong>${escapeHtml(guru.nama)}</strong><br>NIP. ${escapeHtml(guru.nip)}</td>
    </tr>
  </table>
</body>
</html>`;

  printHtmlDocument(html, `Prota_${data.mapel.replace(/\s+/g, '_')}_${data.kelas.replace(/\s+/g, '_')}`);
}

/**
 * Cetak Program Semester (PROMES) A4 Landscape dengan matriks distribusi mingguan
 * 6 bulan x M1..M5 berbasis kapasitas JP Jadwal Pelajaran x Kalender Pendidikan.
 */
export function printPromesA4({ data, user }) {
  if (!data || !data.promes) return;
  const pr = data.promes;
  const sekolah = data.sekolah || {};
  const { kepsek, guru } = resolvePenandaTangan(data, user);

  const semLabel = pr.semester === 'II' ? 'II (Genap)' : 'I (Ganjil)';
  const polaText = pr.polaPertemuan && pr.polaPertemuan.length ? ` (Pola ${pr.polaPertemuan.join('+')})` : '';
  const jjmText = pr.hasSchedule ? `${pr.jpPerMinggu} JP/minggu${polaText}` : `${pr.jpPerMinggu} JP/minggu (estimasi)`;

  const monthHeaderHtml = pr.months.map(m => `<th colspan="5" class="m-hdr">${escapeHtml(m)}</th>`).join('');
  const weekSubHeaderHtml = pr.weekColumns.map(c => {
    const cls = c.statusMinggu === 'LIBUR' || c.statusMinggu === 'NONREGULER'
      ? 'w-lib'
      : (c.statusMinggu === 'ASESMEN' ? 'w-asm' : (c.exists ? 'w-ok' : 'w-nil'));
    return `<th class="w-sub ${cls}">${c.minggu}</th>`;
  }).join('');

  const bodyRowsHtml = pr.rows.map(r => {
    const cells = pr.weekColumns.map(c => {
      const jp = r.alokasiMingguan[c.key] || 0;
      if (jp > 0) return `<td class="c cell-jp">${jp}</td>`;
      if (!c.exists) return '<td class="cell-nil"></td>';
      if (c.statusMinggu === 'LIBUR' || c.statusMinggu === 'NONREGULER') return '<td class="cell-lib"></td>';
      if (c.statusMinggu === 'ASESMEN') return '<td class="cell-asm"></td>';
      return '<td></td>';
    }).join('');
    return `
      <tr>
        <td class="c">${r.no}</td>
        <td class="c mono">${escapeHtml(r.noAtp)}</td>
        <td>
          <div>${escapeHtml(r.tp)}</div>
          ${r.materi ? `<div style="font-size:7pt;color:#444;"><strong>Materi:</strong> ${escapeHtml(r.materi)}</div>` : ''}
        </td>
        <td class="c"><strong>${r.alokasiJp}</strong></td>
        ${cells}
      </tr>
    `;
  }).join('');

  const capFooterCells = pr.weekColumns.map(c => {
    if (c.kapasitasJp > 0) return `<td class="c" style="font-size:6.8pt;">${c.kapasitasJp}</td>`;
    if (c.statusMinggu === 'ASESMEN') return '<td class="c cell-asm" style="font-size:6pt;">AS</td>';
    if (c.statusMinggu === 'LIBUR' || c.statusMinggu === 'NONREGULER') return '<td class="c cell-lib" style="font-size:6pt;">L</td>';
    return '<td class="cell-nil"></td>';
  }).join('');

  const html = `<!doctype html>
<html lang="id">
<head>
  <meta charset="utf-8">
  <title>Program Semester (Promes) - ${escapeHtml(data.mapel)} ${escapeHtml(data.kelas)} Sem ${escapeHtml(pr.semester)}</title>
  <style>
    @page { size: A4 landscape; margin: 9mm 9mm; }
    * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    body { font-family: Arial, Helvetica, sans-serif; color: #111; font-size: 8.2pt; margin: 0; background: #fff; }
    .kop { text-align: center; border-bottom: 2px solid #111; padding-bottom: 4px; margin-bottom: 8px; }
    .kop h1 { font-size: 12pt; margin: 0 0 2px; text-transform: uppercase; }
    .kop .sub { font-size: 8.2pt; color: #222; }
    table.meta { width: 100%; border-collapse: collapse; margin-bottom: 7px; font-size: 8pt; }
    table.meta td { padding: 1.5px 5px; }
    table.promes { width: 100%; border-collapse: collapse; font-size: 7.4pt; table-layout: fixed; }
    table.promes th, table.promes td { border: 1px solid #333; padding: 2.5px 3px; vertical-align: middle; }
    table.promes thead th { background: #1e293b; color: #fff; text-align: center; }
    table.promes th.w-sub { font-size: 6.8pt; padding: 2px 1px; background: #334155; }
    table.promes th.w-lib { background: #b91c1c; }
    table.promes th.w-asm { background: #1d4ed8; }
    table.promes th.w-nil { background: #64748b; }
    .c { text-align: center; }
    .mono { font-family: 'Courier New', monospace; }
    .cell-jp { background: #dbeafe; color: #1e3a8a; font-weight: 700; font-size: 7.4pt; }
    .cell-lib { background: #fecaca; }
    .cell-asm { background: #bfdbfe; }
    .cell-nil { background: #e2e8f0; }
    tr.sum-row td { background: #f1f5f9; font-weight: 700; }
    .legend { display: flex; flex-wrap: wrap; gap: 12px; margin-top: 6px; font-size: 7.4pt; align-items: center; }
    .lg { display: inline-flex; align-items: center; gap: 4px; }
    .sw { display: inline-block; width: 11px; height: 11px; border: 1px solid #475569; }
    table.ttd { width: 100%; margin-top: 12px; border-collapse: collapse; font-size: 8.2pt; page-break-inside: avoid; }
    table.ttd td { width: 50%; text-align: center; vertical-align: top; }
  </style>
</head>
<body>
  <div class="kop">
    <h1>PROGRAM SEMESTER (PROMES) SEMESTER ${escapeHtml(semLabel)}</h1>
    <div class="sub">${escapeHtml(sekolah.nama || 'SDN 15 BUNGA PASANG')}${sekolah.alamat ? ' | ' + escapeHtml(sekolah.alamat) : ''} | Tahun Pelajaran ${escapeHtml(data.tahunPelajaran)}</div>
  </div>

  <table class="meta">
    <tr>
      <td style="width:15%;"><strong>Mata Pelajaran</strong></td><td style="width:35%;">: ${escapeHtml(data.mapel)}</td>
      <td style="width:17%;"><strong>Acuan JJM Jadwal</strong></td><td style="width:33%;">: ${escapeHtml(jjmText)}</td>
    </tr>
    <tr>
      <td><strong>Kelas / Fase</strong></td><td>: ${escapeHtml(data.kelas)} / Fase ${escapeHtml(data.fase || '-')}</td>
      <td><strong>Kapasitas / Terjadwal</strong></td><td>: ${pr.kapasitasJp} JP (${pr.totalMingguEfektif} pekan efektif) | Terjadwal: ${pr.terjadwalJp} JP</td>
    </tr>
  </table>

  <table class="promes">
    <thead>
      <tr>
        <th rowspan="2" style="width:22px;">No</th>
        <th rowspan="2" style="width:38px;">Kode</th>
        <th rowspan="2" style="width:29%;">Tujuan Pembelajaran &amp; Materi</th>
        <th rowspan="2" style="width:28px;">JP</th>
        ${monthHeaderHtml}
      </tr>
      <tr>
        ${weekSubHeaderHtml}
      </tr>
    </thead>
    <tbody>
      ${bodyRowsHtml || '<tr><td colspan="34" class="c" style="padding:10px;">Belum ada Data ATP untuk semester ini.</td></tr>'}
      <tr class="sum-row">
        <td colspan="3" style="text-align:right;">Total JP ATP / Kapasitas JP per Minggu</td>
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

  <table class="ttd">
    <tr>
      <td>Mengetahui,<br>${escapeHtml(kepsek.jabatan || 'Kepala Sekolah')}<br><br><br><strong>${escapeHtml(kepsek.nama || '.........................')}</strong><br>NIP. ${escapeHtml(kepsek.nip || '-')}</td>
      <td>Bunga Pasang, .........................<br>${escapeHtml(guru.label)}<br><br><br><strong>${escapeHtml(guru.nama)}</strong><br>NIP. ${escapeHtml(guru.nip)}</td>
    </tr>
  </table>
</body>
</html>`;

  printHtmlDocument(html, `Promes_${data.mapel.replace(/\s+/g, '_')}_${data.kelas.replace(/\s+/g, '_')}_Sem_${pr.semester}`);
}
