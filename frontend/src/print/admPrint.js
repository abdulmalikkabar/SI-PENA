import { escapeHtml } from '../lib/ui.js';
import { printHtmlDocument } from './absenPrint.js';
import { parseRubrikRows } from '../../lib/modulAjarEngine.js';

function kopSekolahHtml(config = {}, subTitle = '') {
  const nama = config.nama_sekolah || 'SDN 15 BUNGA PASANG';
  const alamat = config.alamat_sekolah || 'JL. BUNGA PASANG I';
  const npsn = config.npsn || '10302160';
  return `
    <div style="display:flex;align-items:center;gap:4mm;border-bottom:1.8pt solid #16294d;padding-bottom:2.5mm;margin-bottom:4mm;">
      <img
        src="/logo-tutwuri.png"
        alt="Logo Tut Wuri Handayani"
        width="54"
        height="54"
        style="object-fit:contain;"
        onerror="this.style.display='none';"
      >
      <div style="flex:1;text-align:center;">
        <div style="font-size:10pt;font-weight:700;color:#16294d;">PEMERINTAH KABUPATEN PESISIR SELATAN - DINAS PENDIDIKAN DAN KEBUDAYAAN</div>
        <div style="font-size:13pt;font-weight:700;color:#111;">${escapeHtml(nama)}</div>
        <div style="font-size:8.5pt;color:#444;">${escapeHtml(alamat)} | NPSN: ${escapeHtml(npsn)}</div>
        ${subTitle ? `<div style="font-size:10.5pt;font-weight:700;margin-top:1.5mm;color:#16294d;">${escapeHtml(subTitle)}</div>` : ''}
      </div>
    </div>
  `;
}

function ttdPasanganHtml(kepsek, labelKanan, namaKanan, nipKanan, tanggalKota = 'Bunga Pasang, ........................') {
  const ks = kepsek || { jabatan: 'Plt. Kepala Sekolah', nama: '.........................', nip: '-' };
  return `
    <div style="display:grid;grid-template-columns:1fr 1fr;margin-top:8mm;text-align:center;font-size:9.5pt;page-break-inside:avoid;">
      <div>
        <div>Mengetahui,<br>${escapeHtml(ks.jabatan || 'Plt. Kepala Sekolah')}</div>
        <div style="height:16mm;"></div>
        <div style="font-weight:700;text-decoration:underline;">${escapeHtml(ks.nama || '.........................')}</div>
        <div>NIP. ${escapeHtml(ks.nip || '-')}</div>
      </div>
      <div>
        <div>${escapeHtml(tanggalKota)}<br>${escapeHtml(labelKanan)}</div>
        <div style="height:16mm;"></div>
        <div style="font-weight:700;text-decoration:underline;">${escapeHtml(namaKanan || '.........................')}</div>
        <div>NIP. ${escapeHtml(nipKanan || '-')}</div>
      </div>
    </div>
  `;
}

/**
 * Cetak Dokumen Pembelajaran (Prota, Promes, Modul Ajar Pembelajaran Mendalam, Remedial/Pengayaan, Refleksi).
 */
export function printDokumenPembelajaran({
  dok,
  config = {},
  namaGuru = '',
  nipGuru = '-',
  kepsek = null
}) {
  if (!dok) return;
  const p = dok.payload || {};
  const jenisLabelMap = {
    MODUL_AJAR: 'MODUL AJAR PEMBELAJARAN MENDALAM',
    PROTA: 'PROGRAM TAHUNAN (PROTA)',
    PROMES: 'PROGRAM SEMESTER (PROMES) - 6 HARI SEKOLAH',
    REMEDIAL_PENGAYAAN: 'PROGRAM TINDAK LANJUT REMEDIAL DAN PENGAYAAN',
    REFLEKSI: 'CATATAN REFLEKSI PEMBELAJARAN SEMESTER'
  };
  const docHeading = jenisLabelMap[dok.jenisDok] || dok.jenisDok;

  let bodyHtml = '';
  if (dok.jenisDok === 'MODUL_AJAR') {
    const rubrikRows = parseRubrikRows(p.rubrikPenilaian);
    const desainRows = [
      p.capaianPembelajaran ? `<tr><th style="width:44mm;">Capaian Pembelajaran</th><td style="white-space:pre-line;">${escapeHtml(p.capaianPembelajaran)}</td></tr>` : '',
      `<tr><th style="width:44mm;">Tujuan Pembelajaran</th><td style="white-space:pre-line;">${escapeHtml(p.tujuanPembelajaran || '-')}</td></tr>`,
      p.kktp ? `<tr><th>KKTP</th><td style="white-space:pre-line;">${escapeHtml(p.kktp)}</td></tr>` : '',
      p.praktikPedagogis ? `<tr><th>Praktik Pedagogis</th><td style="white-space:pre-line;">${escapeHtml(p.praktikPedagogis)}</td></tr>` : '',
      p.kemitraanPembelajaran ? `<tr><th>Kemitraan Pembelajaran</th><td style="white-space:pre-line;">${escapeHtml(p.kemitraanPembelajaran)}</td></tr>` : '',
      p.lingkunganBelajar ? `<tr><th>Lingkungan Belajar</th><td style="white-space:pre-line;">${escapeHtml(p.lingkunganBelajar)}</td></tr>` : '',
      p.pemanfaatanDigital ? `<tr><th>Pemanfaatan Digital</th><td style="white-space:pre-line;">${escapeHtml(p.pemanfaatanDigital)}</td></tr>` : ''
    ].filter(Boolean).join('');

    const rubrikHtml = rubrikRows.length > 0 ? `
      <div class="sec-h">Rubrik Penilaian</div>
      <table class="tbl tbl-rubrik">
        <thead>
          <tr>
            <th style="width:18%;">Aspek</th>
            <th style="width:20.5%;">Skor 4 (Sangat Baik)</th>
            <th style="width:20.5%;">Skor 3 (Baik)</th>
            <th style="width:20.5%;">Skor 2 (Cukup)</th>
            <th style="width:20.5%;">Skor 1 (Perlu Bimbingan)</th>
          </tr>
        </thead>
        <tbody>
          ${rubrikRows.map((r) => `
            <tr>
              <td><strong>${escapeHtml(r.aspek)}</strong></td>
              <td>${escapeHtml(r.skor4)}</td>
              <td>${escapeHtml(r.skor3)}</td>
              <td>${escapeHtml(r.skor2)}</td>
              <td>${escapeHtml(r.skor1)}</td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    ` : (p.rubrikPenilaian ? `
      <div class="sec-h">Rubrik Penilaian</div>
      <table class="tbl"><tr><td style="white-space:pre-line;">${escapeHtml(p.rubrikPenilaian)}</td></tr></table>
    ` : '');

    bodyHtml = `
      <div class="sec-h">A. Identitas Modul</div>
      <table class="tbl">
        <tr><th style="width:44mm;">Judul / Topik</th><td><strong>${escapeHtml(dok.judul)}</strong>${p.noAtp ? ` <span style="color:#444;">(ATP ${escapeHtml(p.noAtp)})</span>` : ''}</td></tr>
        ${p.materi ? `<tr><th>Materi / Submateri</th><td>${escapeHtml(p.materi)}${p.subMateri ? ` / ${escapeHtml(p.subMateri)}` : ''}</td></tr>` : ''}
        <tr><th>Alokasi Waktu</th><td>${escapeHtml(p.alokasiWaktu || '-')}</td></tr>
        ${p.modelPembelajaran ? `<tr><th>Model Pembelajaran</th><td>${escapeHtml(p.modelPembelajaran)}</td></tr>` : ''}
        <tr><th>Dimensi Profil Lulusan</th><td>${escapeHtml(p.dimensiProfil || '-')}</td></tr>
      </table>

      <div class="sec-h">B. Desain Pembelajaran</div>
      <table class="tbl">${desainRows}</table>

      <div class="sec-h">C. Pengalaman Belajar (Pembelajaran Mendalam)</div>
      <table class="tbl">
        ${p.kegiatanAwal ? `<tr><th style="width:44mm;">Kegiatan Awal</th><td style="white-space:pre-line;">${escapeHtml(p.kegiatanAwal)}</td></tr>` : ''}
        <tr><th style="width:44mm;">1. Memahami</th><td style="white-space:pre-line;">${escapeHtml(p.tahapMemahami || '-')}</td></tr>
        <tr><th>2. Mengaplikasi</th><td style="white-space:pre-line;">${escapeHtml(p.tahapMengaplikasi || '-')}</td></tr>
        <tr><th>3. Merefleksi &amp; Penutup</th><td style="white-space:pre-line;">${escapeHtml(p.tahapMerefleksi || '-')}</td></tr>
      </table>

      <div class="sec-h">D. Asesmen Pembelajaran</div>
      <table class="tbl">
        <tr><th style="width:44mm;">Rencana Asesmen</th><td style="white-space:pre-line;">${escapeHtml(p.rencanaAsesmen || '-')}</td></tr>
      </table>
      ${rubrikHtml}

      ${(p.sumberBelajar || p.lkpdRingkas) ? `
        <div class="sec-h">E. Media, Sumber Belajar, &amp; Lampiran LKPD</div>
        <table class="tbl">
          ${p.sumberBelajar ? `<tr><th style="width:44mm;">Media &amp; Sumber Belajar</th><td style="white-space:pre-line;">${escapeHtml(p.sumberBelajar)}</td></tr>` : ''}
          ${p.lkpdRingkas ? `<tr><th style="width:44mm;">LKPD Ringkas</th><td style="white-space:pre-line;">${escapeHtml(p.lkpdRingkas)}</td></tr>` : ''}
        </table>
      ` : ''}
    `;
  } else if (dok.jenisDok === 'PROTA' || dok.jenisDok === 'PROMES') {
    const baris = Array.isArray(p.barisAlokasi) ? p.barisAlokasi : [];
    bodyHtml = `
      <div style="margin-bottom:3mm;font-size:9pt;">
        <strong>Ringkasan Kalender 6 Hari:</strong> Pekan Efektif = <strong>${escapeHtml(p.pekanEfektif || '-')} pekan</strong> |
        JP per Pekan = <strong>${escapeHtml(p.jpPerPekan || '-')} JP</strong> |
        Estimasi Total JP Efektif = <strong>${escapeHtml(p.estimasiJpEfektif || '-')} JP</strong>
      </div>
      <table class="tbl">
        <thead>
          <tr>
            <th style="width:12mm;">No</th>
            <th style="width:32mm;">Kode TP / Unit</th>
            <th>Tujuan Pembelajaran / Lingkup Materi</th>
            <th style="width:24mm;">Alokasi JP</th>
            <th style="width:36mm;">Bulan / Pekan</th>
          </tr>
        </thead>
        <tbody>
          ${baris.length === 0
            ? `<tr><td colspan="5" style="text-align:center;">Belum ada rincian alokasi TP.</td></tr>`
            : baris.map((b, i) => `
              <tr>
                <td style="text-align:center;">${i + 1}</td>
                <td>${escapeHtml(b.kode || '-')}</td>
                <td>${escapeHtml(b.materi || '-')}</td>
                <td style="text-align:center;">${escapeHtml(b.jp || '-')} JP</td>
                <td>${escapeHtml(b.waktu || '-')}</td>
              </tr>
            `).join('')}
        </tbody>
      </table>
      ${p.catatan ? `<div style="margin-top:3mm;font-size:9pt;"><strong>Catatan:</strong> ${escapeHtml(p.catatan)}</div>` : ''}
    `;
  } else {
    bodyHtml = `
      <table class="tbl">
        <tr><th style="width:48mm;">Judul Dokumen</th><td><strong>${escapeHtml(dok.judul)}</strong></td></tr>
        <tr><th>Sasaran / Fokus</th><td style="white-space:pre-line;">${escapeHtml(p.sasaran || '-')}</td></tr>
        <tr><th>Rincian Pelaksanaan / Analisis</th><td style="white-space:pre-line;">${escapeHtml(p.rincian || '-')}</td></tr>
        <tr><th>Tindak Lanjut &amp; Hasil</th><td style="white-space:pre-line;">${escapeHtml(p.tindakLanjut || '-')}</td></tr>
      </table>
    `;
  }

  const html = `<!doctype html>
<html lang="id">
<head>
  <meta charset="UTF-8">
  <title>${escapeHtml(docHeading)} - ${escapeHtml(dok.kelas)}</title>
  <style>
    @page { size: A4 portrait; margin: 12mm 14mm; }
    * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    body { margin: 0; font-family: Arial, sans-serif; font-size: 9.5pt; color: #111; line-height: 1.4; }
    .meta-bar { display: flex; justify-content: space-between; margin-bottom: 3mm; font-size: 9pt; background: #f4f6f9; padding: 2mm 3mm; border: 0.5pt solid #ccc; }
    .sec-h { font-size: 9.5pt; font-weight: 700; color: #16294d; margin: 3.5mm 0 1.5mm; text-transform: uppercase; letter-spacing: 0.2px; page-break-after: avoid; }
    .tbl { width: 100%; border-collapse: collapse; margin-bottom: 2mm; }
    .tbl th, .tbl td { border: 0.6pt solid #222; padding: 1.8mm 2.3mm; vertical-align: top; text-align: left; }
    .tbl tr { page-break-inside: avoid; }
    .tbl thead th, .tbl tr > th { background: #e8eef7; font-weight: 700; }
    .tbl-rubrik { font-size: 8.3pt; }
    .tbl-rubrik thead th { text-align: center; }
  </style>
</head>
<body>
  ${kopSekolahHtml(config, docHeading)}
  <div class="meta-bar">
    <span><strong>Kelas:</strong> ${escapeHtml(dok.kelas)}</span>
    <span><strong>Mata Pelajaran:</strong> ${escapeHtml(dok.mapel)}</span>
    <span><strong>Semester / TP:</strong> ${escapeHtml(dok.semester)} / ${escapeHtml(dok.tahunPelajaran)}</span>
  </div>
  ${bodyHtml}
  ${ttdPasanganHtml(kepsek, 'Guru Pengampu', namaGuru, nipGuru)}
</body>
</html>`;

  printHtmlDocument(html);
}

/**
 * Cetak Jadwal Pelajaran & Jadwal Piket 6 Hari Sekolah (Senin s.d. Sabtu) A4 Landscape.
 */
export function printJadwalKelas({
  jenis = 'JADWAL_PELAJARAN',
  kelas = '',
  tahunPelajaran = '2026/2027',
  rows = [],
  rowsShift2 = null,
  rekap = null,
  config = {},
  waliKelas = null,
  kepsek = null
}) {
  const days = ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
  const isPelajaran = jenis === 'JADWAL_PELAJARAN';
  const title = isPelajaran ? 'JADWAL PELAJARAN KELAS (6 HARI SEKOLAH)' : 'JADWAL PIKET KEBERSIHAN KELAS (SENIN S.D. SABTU)';
  const wali = waliKelas || { nama: '.........................', nip: '-' };

  const renderTableRows = (list) => list.map((r, i) => {
    if (r.jenis === 'ISTIRAHAT') {
      return `<tr style="background:#f1f5f9;"><td style="text-align:center;font-weight:700;">${escapeHtml(r.waktu || String(i + 1))}</td><td colspan="6" style="text-align:center;font-weight:700;letter-spacing:1px;">ISTIRAHAT</td></tr>`;
    }
    return `
      <tr>
        <td style="text-align:center;font-weight:700;">${escapeHtml(r.waktu || String(i + 1))}</td>
        ${days.map(d => `<td style="text-align:${isPelajaran ? 'center' : 'left'};">${escapeHtml(r[d] || '-')}</td>`).join('')}
      </tr>
    `;
  }).join('');

  const rekapHtml = isPelajaran && rekap && Array.isArray(rekap.mapelList) && rekap.mapelList.length > 0 ? `
    <div style="margin-top:4mm;font-size:8.2pt;">
      <strong>Rekap JJM (1 JP = 35 Menit):</strong>
      Intrakurikuler <strong>${rekap.totalJpIN} JP</strong> | Kokurikuler <strong>${rekap.totalJpKO} JP</strong> | Total <strong>${rekap.totalJp} JP/minggu</strong>
      (${rekap.mapelList.map(m => `${escapeHtml(m.shortLabel || m.mapel)}: ${m.jpPerMinggu} JP`).join(', ')})
    </div>
  ` : '';

  const shift2Html = isPelajaran && Array.isArray(rowsShift2) && rowsShift2.length > 0 ? `
    <div style="margin-top:5mm;font-weight:700;font-size:9pt;margin-bottom:1.5mm;">Shift II (Siang)</div>
    <table>
      <thead>
        <tr>
          <th style="width:28mm;">Jam / Waktu</th>
          ${days.map(d => `<th>${d}</th>`).join('')}
        </tr>
      </thead>
      <tbody>${renderTableRows(rowsShift2)}</tbody>
    </table>
  ` : '';

  const html = `<!doctype html>
<html lang="id">
<head>
  <meta charset="UTF-8">
  <title>${escapeHtml(title)} - ${escapeHtml(kelas)}</title>
  <style>
    @page { size: A4 landscape; margin: 10mm; }
    * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    body { margin: 0; font-family: Arial, sans-serif; font-size: 9pt; color: #111; }
    table { width: 100%; border-collapse: collapse; table-layout: fixed; }
    th, td { border: 0.6pt solid #222; padding: 1.8mm; vertical-align: middle; word-wrap: break-word; }
    thead th { background: #e8eef7; font-weight: 700; text-align: center; }
  </style>
</head>
<body>
  ${kopSekolahHtml(config, `${title} - ${kelas} (TP ${tahunPelajaran})`)}
  ${isPelajaran && shift2Html ? '<div style="font-weight:700;font-size:9pt;margin-bottom:1.5mm;">Shift I (Pagi)</div>' : ''}
  <table>
    <thead>
      <tr>
        <th style="width:${isPelajaran ? '28mm' : '16mm'};">${isPelajaran ? 'Jam / Waktu' : 'Urut'}</th>
        ${days.map(d => `<th>${d}</th>`).join('')}
      </tr>
    </thead>
    <tbody>
      ${renderTableRows(rows)}
    </tbody>
  </table>
  ${shift2Html}
  ${rekapHtml}
  ${ttdPasanganHtml(kepsek, `Wali ${kelas}`, wali.nama, wali.nip)}
</body>
</html>`;

  printHtmlDocument(html);
}

/**
 * Cetak Daftar Inventaris Ruang Kelas A4 Portrait.
 */
export function printInventarisKelas({
  kelas = '',
  tahunPelajaran = '2026/2027',
  items = [],
  config = {},
  waliKelas = null,
  kepsek = null
}) {
  const wali = waliKelas || { nama: '.........................', nip: '-' };
  const html = `<!doctype html>
<html lang="id">
<head>
  <meta charset="UTF-8">
  <title>Inventaris Ruang ${escapeHtml(kelas)}</title>
  <style>
    @page { size: A4 portrait; margin: 12mm; }
    * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    body { margin: 0; font-family: Arial, sans-serif; font-size: 9.5pt; color: #111; }
    table { width: 100%; border-collapse: collapse; }
    th, td { border: 0.6pt solid #222; padding: 2mm; }
    thead th { background: #e8eef7; font-weight: 700; text-align: center; }
  </style>
</head>
<body>
  ${kopSekolahHtml(config, `DAFTAR INVENTARIS RUANG ${kelas.toUpperCase()} - TP ${tahunPelajaran}`)}
  <table>
    <thead>
      <tr>
        <th rowspan="2" style="width:10mm;">No</th>
        <th rowspan="2">Nama Barang / Sarana Kelas</th>
        <th rowspan="2" style="width:18mm;">Jumlah Total</th>
        <th colspan="3">Kondisi Barang</th>
        <th rowspan="2" style="width:38mm;">Keterangan</th>
      </tr>
      <tr>
        <th style="width:16mm;">Baik</th>
        <th style="width:18mm;">Rusak Ringan</th>
        <th style="width:18mm;">Rusak Berat</th>
      </tr>
    </thead>
    <tbody>
      ${items.length === 0
        ? `<tr><td colspan="7" style="text-align:center;padding:8mm;">Belum ada data inventaris kelas.</td></tr>`
        : items.map((it, idx) => `
          <tr>
            <td style="text-align:center;">${idx + 1}</td>
            <td>${escapeHtml(it.namaBarang)}</td>
            <td style="text-align:center;font-weight:700;">${it.jumlah}</td>
            <td style="text-align:center;">${it.kondisiBaik}</td>
            <td style="text-align:center;">${it.kondisiRusakRingan}</td>
            <td style="text-align:center;">${it.kondisiRusakBerat}</td>
            <td>${escapeHtml(it.keterangan || '-')}</td>
          </tr>
        `).join('')}
    </tbody>
  </table>
  ${ttdPasanganHtml(kepsek, `Wali ${kelas}`, wali.nama, wali.nip)}
</body>
</html>`;

  printHtmlDocument(html);
}
