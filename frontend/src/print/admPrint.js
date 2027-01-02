import { escapeHtml } from '../lib/ui.js';
import { printHtmlDocument, resolveKopSuratUrl } from './absenPrint.js';
import { parseRubrikRows, sanitizeImageDataUrl, sanitizeModulSvg } from '../../lib/modulAjarEngine.js';
import { resolveOfficialCpForAtp } from '../../lib/cpCatalog046.js';
import { naturalCompareNoAtp } from '../../lib/atpEngine.js';

function wrapWithPrintShell(innerHtml) {
  return `
    <table class="print-page-shell">
      <thead><tr><td class="print-margin-top"></td></tr></thead>
      <tbody><tr><td class="print-page-body">${innerHtml}</td></tr></tbody>
      <tfoot><tr><td class="print-margin-bottom"></td></tr></tfoot>
    </table>
  `;
}

const MODUL_PRINT_CSS = `
    @page { size: A4 portrait; margin: 0; }
    * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    html, body { margin: 0; padding: 0; font-family: Arial, sans-serif; font-size: 8.8pt; color: #111; line-height: 1.32; background: #fff; }
    .print-page-shell { width: 100%; border-collapse: collapse; border: 0; }
    .print-page-shell > thead > tr > td,
    .print-page-shell > tbody > tr > td,
    .print-page-shell > tfoot > tr > td { border: 0 !important; padding: 0; vertical-align: top; }
    .print-margin-top { height: 9mm; }
    .print-margin-bottom { height: 9mm; }
    .print-page-body { padding: 0 13mm !important; }
    .meta-bar { display: flex; justify-content: space-between; flex-wrap: wrap; gap: 3mm; margin-bottom: 2.2mm; font-size: 8.4pt; background: #f4f6f9; padding: 1.6mm 2.6mm; border: 0.6pt solid #94a3b8; }
    .sec-h { font-size: 9pt; font-weight: 700; color: #16294d; margin: 2.8mm 0 1.2mm; text-transform: uppercase; letter-spacing: 0.2px; page-break-after: avoid; break-after: avoid; }
    .tbl { width: 100%; border-collapse: collapse; table-layout: fixed; margin-bottom: 2mm; }
    .tbl thead { display: table-header-group; }
    .tbl tbody { page-break-inside: avoid; break-inside: avoid; }
    .tbl th, .tbl td { border: 0.6pt solid #222; padding: 1.3mm 2mm; vertical-align: top; text-align: left; overflow-wrap: break-word; word-break: break-word; }
    .tbl tr { page-break-inside: avoid !important; break-inside: avoid !important; }
    .keep-together { page-break-inside: avoid; break-inside: avoid; }
    .inline-tbl { width: 100%; border-collapse: collapse; margin: 1.8mm 0; font-size: 8.3pt; }
    .inline-tbl th, .inline-tbl td { border: 0.5pt solid #475569; padding: 1.1mm 1.8mm; text-align: left; vertical-align: top; }
    .inline-tbl thead th { background: #e8eef7; color: #16294d; font-weight: 700; text-align: center; }
    .modul-figure { margin: 2.2mm 0 2.8mm; padding: 2.5mm 3mm; border: 0.6pt solid #cbd5e1; border-radius: 4px; background: #ffffff; text-align: center; page-break-inside: avoid; break-inside: avoid; }
    .modul-figure img { max-width: 100%; max-height: 74mm; height: auto; object-fit: contain; display: block; margin: 0 auto; }
    .modul-figure svg { max-width: 100%; max-height: 68mm; height: auto; display: block; margin: 0 auto; }
    .modul-figure figcaption { margin-top: 1.5mm; font-size: 8pt; font-weight: 600; color: #334155; }
    .tbl thead th, .tbl tr > th { background: #e8eef7; font-weight: 700; }
    .tbl-rubrik { font-size: 8pt; }
    .tbl-rubrik thead th { text-align: center; }
    .lampiran-break { page-break-before: always; break-before: page; font-size: 8.1pt; line-height: 1.24; }
    .lampiran-title { font-size: 9.5pt; font-weight: 700; text-align: center; color: #16294d; border-bottom: 1.2pt solid #16294d; padding-bottom: 1mm; margin-bottom: 1.6mm; }
    .lkpd-id-box { border: 0.6pt solid #222; background: #f8fafc; padding: 1.2mm 2.2mm; margin-bottom: 1.6mm; font-size: 8pt; line-height: 1.32; }
    .reading-box { border: 0.6pt solid #222; padding: 1.8mm 2.5mm; background: #fff; white-space: pre-line; text-align: justify; line-height: 1.28; font-size: 8.1pt; }
    .lampiran-break .sec-h { font-size: 8.5pt; margin: 2mm 0 1mm; }
    .lampiran-break .tbl { margin-bottom: 1.4mm; }
    .lampiran-break .tbl th, .lampiran-break .tbl td { padding: 1mm 1.8mm; font-size: 8pt; line-height: 1.24; }
`;
function kopSekolahHtml(config = {}, subTitle = '') {
  const kopUrl = resolveKopSuratUrl(config);
  if (kopUrl) {
    return `
      <div class="sipena-kop-banner" style="margin:0 0 2.5mm 0;">
        <img src="${kopUrl}" alt="Kop Surat Sekolah">
      </div>
      ${subTitle ? `<div style="text-align:center;font-size:11pt;font-weight:700;margin:0 0 3mm 0;color:#16294d;">${escapeHtml(subTitle)}</div>` : ''}
    `;
  }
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
    <table class="ttd-table" width="100%" cellspacing="0" cellpadding="0" style="width:100%;border-collapse:collapse;border:0;margin-top:8mm;text-align:center;font-size:9.5pt;page-break-inside:avoid;">
      <tr>
        <td style="width:50%;border:0 !important;text-align:center;vertical-align:top;padding:0 4mm;">
          <div>Mengetahui,<br>${escapeHtml(ks.jabatan || 'Plt. Kepala Sekolah')}</div>
          <div style="height:16mm;">&nbsp;</div>
          <div style="font-weight:700;text-decoration:underline;">${escapeHtml(ks.nama || '.........................')}</div>
          <div>NIP. ${escapeHtml(ks.nip || '-')}</div>
        </td>
        <td style="width:50%;border:0 !important;text-align:center;vertical-align:top;padding:0 4mm;">
          <div>${escapeHtml(tanggalKota)}<br>${escapeHtml(labelKanan)}</div>
          <div style="height:16mm;">&nbsp;</div>
          <div style="font-weight:700;text-decoration:underline;">${escapeHtml(namaKanan || '.........................')}</div>
          <div>NIP. ${escapeHtml(nipKanan || '-')}</div>
        </td>
      </tr>
    </table>
  `;
}

function cleanAlokasiCetak(raw) {
  return String(raw || '-')
    .replace(/\s*\|\s*Promes:\s*Cadangan Semester/gi, '')
    .replace(/\s*-\s*Cadangan Semester/gi, '')
    .replace(/\s*\|\s*Promes:\s*/gi, ', ')
    .replace(/\s*\|\s*Total ATP:\s*\d+\s*JP/gi, '')
    .replace(/\s{2,}/g, ' ')
    .trim() || '-';
}

function renderRichModulText(rawText) {
  const text = String(rawText || '').replace(/\r\n/g, '\n').trim();
  if (!text) return '-';
  const lines = text.split('\n');
  const blocks = [];
  let i = 0;

  const splitPipeRow = (line) => {
    const trimmed = line.trim().replace(/^\|/, '').replace(/\|$/, '');
    return trimmed.split('|').map((c) => c.trim());
  };
  const isDividerRow = (line) => /^\|?(\s*:?-{2,}:?\s*\|)+\s*:?-{2,}:?\s*\|?$/.test(line.trim());

  while (i < lines.length) {
    if (
      lines[i].includes('|') &&
      i + 1 < lines.length &&
      isDividerRow(lines[i + 1])
    ) {
      const headers = splitPipeRow(lines[i]);
      i += 2;
      const bodyRows = [];
      while (i < lines.length && lines[i].includes('|') && lines[i].trim()) {
        bodyRows.push(splitPipeRow(lines[i]));
        i += 1;
      }
      blocks.push(`
        <table class="inline-tbl">
          <thead><tr>${headers.map((h) => `<th>${escapeHtml(h)}</th>`).join('')}</tr></thead>
          <tbody>
            ${bodyRows.map((row) => `<tr>${headers.map((_, idx) => `<td>${escapeHtml(row[idx] ?? '')}</td>`).join('')}</tr>`).join('')}
          </tbody>
        </table>
      `);
    } else {
      const textBuf = [];
      while (
        i < lines.length &&
        !(lines[i].includes('|') && i + 1 < lines.length && isDividerRow(lines[i + 1]))
      ) {
        textBuf.push(lines[i]);
        i += 1;
      }
      const chunk = textBuf.join('\n').trim();
      if (chunk) {
        blocks.push(`<div style="white-space:pre-line;">${escapeHtml(chunk)}</div>`);
      }
    }
  }
  return blocks.join('') || '-';
}

function buildModulAjarSectionsHtml(dok, namaGuru = '') {
  const p = dok.payload || {};
  const rubrikRows = parseRubrikRows(p.rubrikPenilaian);
  const hasSplitAsesmen = Boolean(p.asesmenAwal || p.asesmenFormatif || p.asesmenSumatif);
  const hasLkpd = Boolean(p.lkpdPetunjuk || p.lkpdAktivitas || p.lkpdPertanyaan || p.lkpdProduk || p.lkpdRingkas);
  const cleanImg = sanitizeImageDataUrl(p.ilustrasiImageDataUrl);
  const cleanSvg = sanitizeModulSvg(p.ilustrasiSvg);
  const hasIlustrasi = Boolean(cleanImg || cleanSvg);
  const hasLampiranLain = Boolean(p.bahanBacaan || hasIlustrasi || p.pengayaan || p.penyederhanaan || p.refleksiGuru || p.refleksiMurid || p.glosarium || p.daftarPustaka || p.sumberBelajar);
  const cpResolved = p.capaianPembelajaran || resolveOfficialCpForAtp({
    mapel: dok.mapel,
    kelas: dok.kelas,
    fase: p.fase,
    tp: p.tujuanPembelajaran,
    materi: p.materi || dok.judul,
    subMateri: p.subMateri
  });

  const identRows = [
    p.karakteristik ? `<tr><th style="width:44mm;">Karakteristik Peserta Didik</th><td style="white-space:pre-line;">${escapeHtml(p.karakteristik)}</td></tr>` : '',
    cpResolved ? `<tr><th style="width:44mm;">Capaian Pembelajaran</th><td style="white-space:pre-line;">${escapeHtml(cpResolved)}</td></tr>` : '',
    p.kompetensiAwal ? `<tr><th style="width:44mm;">Kompetensi Awal</th><td style="white-space:pre-line;">${escapeHtml(p.kompetensiAwal)}</td></tr>` : '',
    `<tr><th style="width:44mm;">Dimensi Profil Lulusan</th><td style="white-space:pre-line;">${escapeHtml(p.dimensiProfil || '-')}</td></tr>`
  ].filter(Boolean).join('');

  const desainRows = [
    p.materi ? `<tr><th style="width:44mm;">Materi Pokok</th><td>${escapeHtml(p.materi)}</td></tr>` : '',
    p.subMateri ? `<tr><th style="width:44mm;">Submateri / Fokus</th><td>${escapeHtml(p.subMateri)}</td></tr>` : '',
    `<tr><th style="width:44mm;">Tujuan Pembelajaran</th><td style="white-space:pre-line;">${escapeHtml(p.tujuanPembelajaran || '-')}</td></tr>`,
    p.peranPertemuan ? `<tr><th>Peran Pertemuan</th><td style="white-space:pre-line;">${escapeHtml(p.peranPertemuan)}</td></tr>` : '',
    p.kktp ? `<tr><th>KKTP</th><td style="white-space:pre-line;">${escapeHtml(p.kktp)}</td></tr>` : '',
    p.pemahamanBermakna ? `<tr><th>Pemahaman Bermakna</th><td style="white-space:pre-line;">${escapeHtml(p.pemahamanBermakna)}</td></tr>` : '',
    p.pertanyaanPemantik ? `<tr><th>Pertanyaan Pemantik</th><td style="white-space:pre-line;">${escapeHtml(p.pertanyaanPemantik)}</td></tr>` : '',
    p.modelPembelajaran ? `<tr><th>Praktik Pedagogis / Model</th><td style="white-space:pre-line;">${escapeHtml(p.modelPembelajaran)}</td></tr>` : '',
    p.kemitraanPembelajaran ? `<tr><th>Kemitraan Pembelajaran</th><td style="white-space:pre-line;">${escapeHtml(p.kemitraanPembelajaran)}</td></tr>` : '',
    p.saranaPrasarana ? `<tr><th>Lingkungan &amp; Sarana Prasarana</th><td style="white-space:pre-line;">${escapeHtml(p.saranaPrasarana)}</td></tr>` : '',
    p.pemanfaatanDigital ? `<tr><th>Pemanfaatan Digital</th><td style="white-space:pre-line;">${escapeHtml(p.pemanfaatanDigital)}</td></tr>` : ''
  ].filter(Boolean).join('');

  const asesmenRows = hasSplitAsesmen
    ? [
        p.asesmenAwal ? `<tr><th style="width:44mm;">1. Asesmen Awal</th><td>${renderRichModulText(p.asesmenAwal)}</td></tr>` : '',
        p.asesmenFormatif ? `<tr><th style="width:44mm;">2. Asesmen Formatif</th><td>${renderRichModulText(p.asesmenFormatif)}</td></tr>` : '',
        p.asesmenSumatif ? `<tr><th style="width:44mm;">3. Asesmen Sumatif</th><td>${renderRichModulText(p.asesmenSumatif)}</td></tr>` : ''
      ].filter(Boolean).join('')
    : `<tr><th style="width:44mm;">Rencana Asesmen</th><td>${renderRichModulText(p.rencanaAsesmen || '-')}</td></tr>`;

  const rubrikHtml = rubrikRows.length > 0 ? `
    <div class="keep-together">
      <div class="sec-h">V. Rubrik Penilaian</div>
      <table class="tbl tbl-rubrik">
        <thead>
          <tr>
            <th style="width:18%;">Aspek</th>
            <th style="width:20.5%;">Sangat Baik (Skor 4)</th>
            <th style="width:20.5%;">Baik (Skor 3)</th>
            <th style="width:20.5%;">Cukup (Skor 2)</th>
            <th style="width:20.5%;">Perlu Bimbingan (Skor 1)</th>
          </tr>
        </thead>
        ${rubrikRows.map((r) => `
          <tbody>
            <tr>
              <td><strong>${escapeHtml(r.aspek)}</strong></td>
              <td>${escapeHtml(r.skor4)}</td>
              <td>${escapeHtml(r.skor3)}</td>
              <td>${escapeHtml(r.skor2)}</td>
              <td>${escapeHtml(r.skor1)}</td>
            </tr>
          </tbody>
        `).join('')}
      </table>
    </div>
  ` : (p.rubrikPenilaian ? `
    <div class="keep-together">
      <div class="sec-h">V. Rubrik Penilaian</div>
      <table class="tbl"><tbody><tr><td style="white-space:pre-line;">${escapeHtml(p.rubrikPenilaian)}</td></tr></tbody></table>
    </div>
  ` : '');

  const rawJudul = String(dok.judul || '').trim();
  const topikRingkas = rawJudul.replace(/^Modul\s+Ajar[^:]*:\s*/i, '').trim() || rawJudul;
  const sudahAdaTp = /\bTP\.?\s*[A-Z0-9]/i.test(topikRingkas);

  const bodyHtml = `
    <table class="tbl" style="margin-bottom:3mm;">
      <tr>
        <th style="width:36mm;">Judul / Topik</th>
        <td><strong>${escapeHtml(topikRingkas)}</strong>${p.noAtp && !sudahAdaTp ? ` (TP.${escapeHtml(String(p.noAtp).replace(/^TP[\s.-]*/i, ''))})` : ''}</td>
        <th style="width:28mm;">Fase / Kelas</th>
        <td style="width:38mm;">${escapeHtml(p.fase ? `${p.fase} / ${dok.kelas}` : dok.kelas)}</td>
      </tr>
      <tr>
        <th>Alokasi Waktu</th>
        <td>${escapeHtml(cleanAlokasiCetak(p.alokasiWaktu))}</td>
        <th>Penyusun</th>
        <td>${escapeHtml(namaGuru || '-')}</td>
      </tr>
    </table>

    <div class="sec-h">I. Identifikasi</div>
    <table class="tbl">${identRows}</table>

    <div class="sec-h">II. Desain Pembelajaran</div>
    <table class="tbl">${desainRows}</table>

    <div class="sec-h">III. Pengalaman Belajar (Pembelajaran Mendalam)</div>
    <table class="tbl">
      <tbody><tr><th style="width:44mm;">1. Memahami</th><td>${renderRichModulText(p.tahapMemahami || '-')}</td></tr></tbody>
      <tbody><tr><th style="width:44mm;">2. Mengaplikasi</th><td>${renderRichModulText(p.tahapMengaplikasi || '-')}</td></tr></tbody>
      <tbody><tr><th style="width:44mm;">3. Merefleksi &amp; Penutup</th><td>${renderRichModulText(p.tahapMerefleksi || '-')}</td></tr></tbody>
    </table>

    <div class="sec-h">IV. Asesmen Pembelajaran</div>
    <table class="tbl">${asesmenRows}</table>
    ${rubrikHtml}
  `;

  const appendixHtml = (hasLkpd || hasLampiranLain) ? `
    <div class="lampiran-break">
      ${hasLkpd ? `
        <div class="lampiran-title">LAMPIRAN 1: LEMBAR KERJA PESERTA DIDIK (LKPD)</div>
        <div class="lkpd-id-box">
          <div><strong>Nama / Kelompok:</strong> .....................................................</div>
          <div><strong>Kelas:</strong> ${escapeHtml(dok.kelas)} &nbsp;&nbsp;|&nbsp;&nbsp; <strong>Tanggal:</strong> ............................</div>
          <div><strong>Mata Pelajaran:</strong> ${escapeHtml(dok.mapel)} &nbsp;&nbsp;|&nbsp;&nbsp; <strong>Topik:</strong> ${escapeHtml(p.subMateri || p.materi || dok.judul)}</div>
        </div>
        <table class="tbl">
          ${p.lkpdPetunjuk ? `<tr><th style="width:36mm;">Petunjuk</th><td>${renderRichModulText(p.lkpdPetunjuk)}</td></tr>` : ''}
          ${p.lkpdAktivitas ? `<tr><th>Aktivitas</th><td>${renderRichModulText(p.lkpdAktivitas)}</td></tr>` : ''}
          ${p.lkpdPertanyaan ? `<tr><th>Pertanyaan / Tugas</th><td>${renderRichModulText(p.lkpdPertanyaan)}</td></tr>` : ''}
          ${p.lkpdProduk ? `<tr><th>Produk Utama</th><td>${renderRichModulText(p.lkpdProduk)}</td></tr>` : ''}
          ${(!p.lkpdAktivitas && p.lkpdRingkas) ? `<tr><th style="width:36mm;">LKPD</th><td>${renderRichModulText(p.lkpdRingkas)}</td></tr>` : ''}
        </table>
      ` : ''}

      ${(p.bahanBacaan || hasIlustrasi) ? `
        <div class="sec-h">Lampiran 2: Bahan Bacaan &amp; Ilustrasi Pembelajaran</div>
        ${hasIlustrasi ? `
          <figure class="modul-figure">
            ${cleanImg ? `<img src="${cleanImg}" alt="${escapeHtml(p.ilustrasiCaption || 'Ilustrasi Pembelajaran')}">` : cleanSvg}
            ${p.ilustrasiCaption ? `<figcaption>Gambar: ${escapeHtml(p.ilustrasiCaption)}</figcaption>` : ''}
          </figure>
        ` : ''}
        ${p.bahanBacaan ? `<div class="reading-box">${renderRichModulText(p.bahanBacaan)}</div>` : ''}
      ` : ''}

      ${(p.pengayaan || p.penyederhanaan || p.refleksiGuru || p.refleksiMurid || p.glosarium || p.daftarPustaka || p.sumberBelajar) ? `
        <div class="sec-h">Lampiran 3: Pengayaan, Dukungan, Refleksi, Glosarium, &amp; Daftar Pustaka</div>
        <table class="tbl">
          ${p.pengayaan ? `<tr><th style="width:42mm;">Pengayaan</th><td style="white-space:pre-line;">${escapeHtml(p.pengayaan)}</td></tr>` : ''}
          ${p.penyederhanaan ? `<tr><th>Penyederhanaan / Dukungan</th><td style="white-space:pre-line;">${escapeHtml(p.penyederhanaan)}</td></tr>` : ''}
          ${p.refleksiGuru ? `<tr><th>Refleksi Guru</th><td style="white-space:pre-line;">${escapeHtml(p.refleksiGuru)}</td></tr>` : ''}
          ${p.refleksiMurid ? `<tr><th>Refleksi Murid</th><td style="white-space:pre-line;">${escapeHtml(p.refleksiMurid)}</td></tr>` : ''}
          ${p.glosarium ? `<tr><th>Glosarium</th><td style="white-space:pre-line;">${escapeHtml(p.glosarium)}</td></tr>` : ''}
          ${(p.daftarPustaka || p.sumberBelajar) ? `<tr><th>Daftar Pustaka / Sumber</th><td style="white-space:pre-line;">${escapeHtml(p.daftarPustaka || p.sumberBelajar)}</td></tr>` : ''}
        </table>
      ` : ''}
    </div>
  ` : '';

  return { bodyHtml, appendixHtml };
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
  let appendixHtml = '';
  if (dok.jenisDok === 'MODUL_AJAR') {
    const built = buildModulAjarSectionsHtml(dok, namaGuru);
    bodyHtml = built.bodyHtml;
    appendixHtml = built.appendixHtml;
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

  const singleDocTitle = dok.jenisDok === 'MODUL_AJAR'
    ? `${dok.judul || docHeading} - ${dok.mapel || ''} - ${dok.kelas || ''}`
    : `${docHeading} - ${dok.mapel || ''} - ${dok.kelas || ''}`;

  const html = `<!doctype html>
<html lang="id">
<head>
  <meta charset="UTF-8">
  <title>${escapeHtml(singleDocTitle)}</title>
  <style>${MODUL_PRINT_CSS}</style>
</head>
<body>
  ${wrapWithPrintShell(`
    ${kopSekolahHtml(config, docHeading)}
    <div class="meta-bar">
      <span><strong>Kelas:</strong> ${escapeHtml(dok.kelas)}</span>
      <span><strong>Mata Pelajaran:</strong> ${escapeHtml(dok.mapel)}</span>
      <span><strong>Semester / TP:</strong> ${escapeHtml(dok.semester)} / ${escapeHtml(dok.tahunPelajaran)}</span>
    </div>
    ${bodyHtml}
    ${ttdPasanganHtml(kepsek, 'Guru Pengampu', namaGuru, nipGuru)}
    ${appendixHtml}
  `)}
</body>
</html>`;

  printHtmlDocument(html);
}

/**
 * Cetak Bundel Gabungan Seluruh Modul Ajar (A4 Portrait) terurut per Mapel -> No. ATP -> Pertemuan ke-N.
 * Memuat Halaman Daftar Isi Bundel + seluruh pertemuan lengkap dengan LKPD & Lampirannya.
 */
export function printBundelModulAjar({
  list = [],
  kelas = '',
  mapelFilter = '',
  tpFilter = '',
  semester = 'I',
  tahunPelajaran = '2026/2027',
  config = {},
  namaGuru = '',
  nipGuru = '-',
  kepsek = null
}) {
  const modulList = (Array.isArray(list) ? list : [])
    .filter((d) => d && d.jenisDok === 'MODUL_AJAR')
    .slice()
    .sort((a, b) => {
      const mCmp = String(a.mapel || '').localeCompare(String(b.mapel || ''), 'id');
      if (mCmp !== 0) return mCmp;
      const aCmp = naturalCompareNoAtp(a.payload?.noAtp || '', b.payload?.noAtp || '');
      if (aCmp !== 0) return aCmp;
      const subA = String(a.payload?.atpId || a.payload?.subMateri || a.payload?.materi || '');
      const subB = String(b.payload?.atpId || b.payload?.subMateri || b.payload?.materi || '');
      const sCmp = subA.localeCompare(subB, 'id');
      if (sCmp !== 0) return sCmp;
      return (Number(a.payload?.pertemuanKe || 0) - Number(b.payload?.pertemuanKe || 0));
    });

  if (modulList.length === 0) return;

  const judulBundel = mapelFilter
    ? `MODUL AJAR PEMBELAJARAN MENDALAM - ${mapelFilter.toUpperCase()}`
    : 'MODUL AJAR PEMBELAJARAN MENDALAM';

  const tocRows = modulList.map((d, idx) => {
    const p = d.payload || {};
    return `
      <tr>
        <td style="text-align:center;">${idx + 1}</td>
        <td>${escapeHtml(d.mapel || '-')}</td>
        <td style="text-align:center;">${escapeHtml(p.noAtp || '-')}</td>
        <td><strong>${escapeHtml(d.judul || '-')}</strong></td>
        <td>${escapeHtml(cleanAlokasiCetak(p.alokasiWaktu))}</td>
      </tr>
    `;
  }).join('');

  const itemsHtml = modulList.map((dok) => {
    const { bodyHtml, appendixHtml } = buildModulAjarSectionsHtml(dok, namaGuru);
    return `
      <div class="lampiran-break">
        ${kopSekolahHtml(config, 'MODUL AJAR PEMBELAJARAN MENDALAM')}
        <div class="meta-bar">
          <span><strong>Kelas:</strong> ${escapeHtml(dok.kelas)}</span>
          <span><strong>Mata Pelajaran:</strong> ${escapeHtml(dok.mapel)}</span>
          <span><strong>Semester / TP:</strong> ${escapeHtml(dok.semester)} / ${escapeHtml(dok.tahunPelajaran)}</span>
        </div>
        ${bodyHtml}
        ${ttdPasanganHtml(kepsek, 'Guru Pengampu', namaGuru, nipGuru)}
        ${appendixHtml}
      </div>
    `;
  }).join('');

  const uniqueMapels = Array.from(new Set(modulList.map(d => String(d.mapel || '').trim()).filter(Boolean)));
  const uniqueAtps = Array.from(new Set(modulList.map(d => String(d.payload?.noAtp || '').trim()).filter(Boolean)));
  const mapelNama = String(mapelFilter || (uniqueMapels.length === 1 ? uniqueMapels[0] : '')).trim();
  const tpRaw = String(tpFilter || (uniqueAtps.length === 1 ? uniqueAtps[0] : '')).trim();
  const tpClean = tpRaw.replace(/^TP[\s.-]*/i, '').trim();
  const tpTag = tpClean ? `TP.${tpClean}` : '';
  const kelasRaw = String(kelas || '').trim();
  const kelasNama = kelasRaw ? (/^kelas\s+/i.test(kelasRaw) ? kelasRaw : `Kelas ${kelasRaw}`) : '';

  const prefixFile = ['Modul Ajar', mapelNama, kelasNama].filter(Boolean).join(' ');
  const fileTitle = tpTag
    ? `${prefixFile}: ${tpTag}`
    : `${prefixFile}${semester ? ` Semester ${semester}` : ''}`;

  const html = `<!doctype html>
<html lang="id">
<head>
  <meta charset="UTF-8">
  <title>${escapeHtml(fileTitle)}</title>
  <style>${MODUL_PRINT_CSS}</style>
</head>
<body>
  ${wrapWithPrintShell(`
    ${kopSekolahHtml(config, judulBundel)}
    <div class="meta-bar">
      <span><strong>Kelas:</strong> ${escapeHtml(kelas)}</span>
      <span><strong>Semester / TP:</strong> ${escapeHtml(semester)} / ${escapeHtml(tahunPelajaran)}</span>
      <span><strong>Total Modul:</strong> ${modulList.length} Pertemuan</span>
    </div>
    <div class="sec-h">Daftar Isi Modul Ajar</div>
    <table class="tbl">
      <thead>
        <tr>
          <th style="width:10mm;text-align:center;">No</th>
          <th style="width:36mm;">Mata Pelajaran</th>
          <th style="width:18mm;text-align:center;">No. ATP</th>
          <th>Judul Modul Ajar</th>
          <th style="width:46mm;">Alokasi Waktu</th>
        </tr>
      </thead>
      <tbody>${tocRows}</tbody>
    </table>
    ${ttdPasanganHtml(kepsek, 'Guru Pengampu', namaGuru, nipGuru)}
    ${itemsHtml}
  `)}
</body>
</html>`;

  printHtmlDocument(html);
}

function classifyJadwalCellKind(val = '') {
  const s = String(val || '').trim();
  if (!s || s === '-') return 'empty';
  if (/kokurikuler|p5|projek/i.test(s)) return 'ko';
  if (/upacara|kaih|lagu\s+nasional|kultum|dhuha|senam|literasi|pembiasaan|pramuka|jumat\s+bersih/i.test(s)) return 'nonjp';
  return 'intra';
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
  const title = isPelajaran ? 'JADWAL PELAJARAN KELAS' : 'JADWAL PIKET KEBERSIHAN KELAS';
  const subtitle = isPelajaran ? 'SKEMA 6 HARI SEKOLAH (SENIN S.D. SABTU)' : 'KEBERSIHAN & KETERTIBAN RUANG KELAS (SENIN S.D. SABTU)';
  const namaSekolah = String(config.nama_sekolah || 'SDN 15 BUNGA PASANG').replace(/^UPT\s+/i, '').trim();
  const wali = waliKelas || { nama: '.........................', nip: '-' };
  const ks = kepsek || { jabatan: 'Plt. Kepala Sekolah', nama: '.........................', nip: '-' };

  const renderTableRows = (list) => {
    let slotNo = 0;
    return list.map((r, i) => {
      if (r.jenis === 'ISTIRAHAT') {
        return `
          <tr class="row-break">
            <td class="col-time">${escapeHtml(r.waktu || '-')}</td>
            <td colspan="6" class="cell-break">I S T I R A H A T</td>
          </tr>
        `;
      }
      slotNo += 1;
      return `
        <tr>
          <td class="col-time">${isPelajaran ? escapeHtml(r.waktu || `Jam ${slotNo}`) : String(i + 1)}</td>
          ${days.map(d => {
            const raw = String(r[d] || '').trim();
            if (!isPelajaran) {
              return `<td class="cell-piket">${escapeHtml(raw || '-')}</td>`;
            }
            const kind = classifyJadwalCellKind(raw);
            return `<td class="cell-${kind}">${escapeHtml(raw || '-')}</td>`;
          }).join('')}
        </tr>
      `;
    }).join('');
  };

  const rekapHtml = isPelajaran && rekap && Array.isArray(rekap.mapelList) && rekap.mapelList.length > 0 ? `
    <div class="rekap-card">
      <div class="rekap-head">
        <span class="rekap-title">Rekap Beban Belajar (1 JP = 35 Menit)</span>
        <div class="rekap-totals">
          <span class="tot-badge tot-intra">Intrakurikuler: <strong>${rekap.totalJpIN} JP</strong></span>
          <span class="tot-badge tot-ko">Kokurikuler: <strong>${rekap.totalJpKO} JP</strong></span>
          <span class="tot-badge tot-all">Total: <strong>${rekap.totalJp} JP/mg</strong></span>
        </div>
      </div>
      <div class="rekap-chips">
        ${rekap.mapelList.map(m => `<span class="mapel-chip">${escapeHtml(m.shortLabel || m.mapel)} <strong>${m.jpPerMinggu} JP</strong></span>`).join('')}
      </div>
    </div>
  ` : '';

  const shift2Html = isPelajaran && Array.isArray(rowsShift2) && rowsShift2.length > 0 ? `
    <div class="shift-label">Shift II (Siang)</div>
    <table class="jadwal-tbl">
      <thead>
        <tr>
          <th class="th-time">Jam / Waktu</th>
          ${days.map(d => `<th>${d}</th>`).join('')}
        </tr>
      </thead>
      <tbody>${renderTableRows(rowsShift2)}</tbody>
    </table>
  ` : '';

  const legendHtml = isPelajaran ? `
    <div class="legend-row">
      <span class="leg-item"><i class="sw sw-intra"></i> Intrakurikuler</span>
      <span class="leg-item"><i class="sw sw-ko"></i> Kokurikuler</span>
      <span class="leg-item"><i class="sw sw-nonjp"></i> Pembiasaan / Non-JP</span>
      <span class="leg-item"><i class="sw sw-break"></i> Istirahat</span>
    </div>
  ` : '';

  const hasShift2 = Boolean(shift2Html);
  const html = `<!doctype html>
<html lang="id">
<head>
  <meta charset="UTF-8">
  <title>${escapeHtml(title)} - ${escapeHtml(kelas)}</title>
  <style>
    @page { size: A4 landscape; margin: 0; }
    * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    html, body {
      margin: 0;
      padding: 0;
      background: #ffffff;
      color: #191c21;
      font-family: 'Segoe UI Variable', 'Segoe UI', Arial, sans-serif;
      font-size: 8.8pt;
    }
    .page-sheet {
      width: 297mm;
      ${hasShift2 ? 'min-height: 209mm;' : 'height: 209mm; max-height: 209mm; overflow: hidden;'}
      padding: 7mm 10mm !important;
      margin: 0 auto;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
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
      font-size: 13pt;
      font-weight: 700;
      letter-spacing: 0.5px;
      color: #ffffff;
    }
    .hdr-sub {
      margin-top: 0.8mm;
      font-size: 8pt;
      color: #dbe6f7;
      letter-spacing: 0.3px;
    }
    .hdr-badges {
      display: flex;
      align-items: center;
      gap: 2.2mm;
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
      font-size: 6.5pt;
      text-transform: uppercase;
      letter-spacing: 0.5px;
      color: #cbd9f2;
    }
    .hdr-pill strong {
      font-size: 9.4pt;
      color: #ffffff;
    }
    .shift-label {
      margin: 2.2mm 0 1mm;
      font-size: 8.4pt;
      font-weight: 700;
      color: #16294d;
    }
    .jadwal-tbl {
      width: 100%;
      border-collapse: collapse;
      table-layout: fixed;
      border: 1pt solid #16294d;
    }
    .jadwal-tbl th,
    .jadwal-tbl td {
      border: 0.6pt solid #cbd5e1;
      padding: 1.55mm 2mm;
      vertical-align: middle;
      overflow-wrap: anywhere;
      line-height: 1.22;
    }
    .jadwal-tbl thead th {
      background: #1b4b91;
      color: #ffffff;
      font-weight: 700;
      font-size: 8.8pt;
      text-align: center;
      letter-spacing: 0.3px;
      border-color: #163d78;
      padding: 2mm 2mm;
    }
    .jadwal-tbl thead th.th-time {
      width: ${isPelajaran ? '30mm' : '16mm'};
      background: #16294d;
    }
    .col-time {
      text-align: center;
      font-weight: 700;
      font-family: 'Cascadia Mono', Consolas, monospace;
      font-size: 8.4pt;
      background: #f8fafc;
      color: #16294d;
      white-space: nowrap;
    }
    .cell-intra {
      text-align: center;
      font-weight: 600;
      color: #191c21;
      background: #ffffff;
    }
    .cell-ko {
      text-align: center;
      font-weight: 600;
      color: #1b4b91;
      background: #eef5ff;
    }
    .cell-nonjp {
      text-align: center;
      font-weight: 600;
      color: #854d0e;
      background: #fef9e7;
    }
    .cell-empty {
      text-align: center;
      color: #94a3b8;
      background: #f8fafc;
    }
    .cell-piket {
      text-align: left;
      font-size: 8.6pt;
    }
    .row-break td {
      background: #eef2f7;
      border-top: 1pt solid #94a3b8;
      border-bottom: 1pt solid #94a3b8;
    }
    .cell-break {
      text-align: center;
      font-weight: 700;
      font-size: 8.4pt;
      letter-spacing: 2.5px;
      color: #334155;
    }
    .legend-row {
      display: flex;
      flex-wrap: wrap;
      gap: 4mm;
      margin-top: 2mm;
      font-size: 7.5pt;
      color: #475569;
    }
    .leg-item {
      display: inline-flex;
      align-items: center;
      gap: 1.4mm;
    }
    .sw {
      display: inline-block;
      width: 3mm;
      height: 3mm;
      border-radius: 2px;
      border: 0.6pt solid #94a3b8;
    }
    .sw-intra { background: #ffffff; }
    .sw-ko { background: #eef5ff; border-color: #93c5fd; }
    .sw-nonjp { background: #fef9e7; border-color: #facc15; }
    .sw-break { background: #eef2f7; border-color: #94a3b8; }
    .rekap-card {
      margin-top: 2.2mm;
      padding: 2mm 3.2mm;
      background: #f8fafc;
      border: 0.8pt solid #cbd5e1;
      border-left: 3pt solid #16294d;
      border-radius: 5px;
    }
    .rekap-head {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 4mm;
      flex-wrap: wrap;
      margin-bottom: 1.4mm;
    }
    .rekap-title {
      font-size: 8.2pt;
      font-weight: 700;
      color: #16294d;
    }
    .rekap-totals {
      display: flex;
      gap: 1.8mm;
      flex-wrap: wrap;
    }
    .tot-badge {
      font-size: 7.5pt;
      padding: 0.5mm 2mm;
      border-radius: 4px;
      border: 0.6pt solid #cbd5e1;
      background: #ffffff;
      color: #334155;
    }
    .tot-ko { background: #eef5ff; border-color: #bfdbfe; color: #1b4b91; }
    .tot-all { background: #16294d; border-color: #16294d; color: #ffffff; }
    .rekap-chips {
      display: flex;
      flex-wrap: wrap;
      gap: 1.2mm 1.8mm;
    }
    .mapel-chip {
      font-size: 7.4pt;
      padding: 0.45mm 1.8mm;
      background: #ffffff;
      border: 0.5pt solid #cbd5e1;
      border-radius: 3px;
      color: #334155;
    }
    .mapel-chip strong { color: #16294d; }
    .ttd-wrap {
      display: flex;
      justify-content: space-between;
      padding: 0 16mm;
      margin-top: 2.5mm;
      font-size: 8.5pt;
      page-break-inside: avoid;
      break-inside: avoid;
    }
    .ttd-col {
      width: 72mm;
      text-align: center;
      line-height: 1.3;
    }
    .ttd-space { height: 11.5mm; }
    .ttd-name { font-weight: 700; text-decoration: underline; color: #16294d; }
    .ttd-nip { font-size: 8pt; color: #334155; margin-top: 0.4mm; }
  </style>
</head>
<body>
  <section class="page-sheet">
    <div>
      <header class="hdr-banner">
        <div class="hdr-left">
          <h1>${escapeHtml(title)}</h1>
          <div class="hdr-sub">${escapeHtml(namaSekolah)} · ${escapeHtml(subtitle)}</div>
        </div>
        <div class="hdr-badges">
          <div class="hdr-pill">
            <small>Kelas</small>
            <strong>${escapeHtml(kelas)}</strong>
          </div>
          <div class="hdr-pill">
            <small>Tahun Pelajaran</small>
            <strong>${escapeHtml(tahunPelajaran)}</strong>
          </div>
        </div>
      </header>

      ${isPelajaran && shift2Html ? '<div class="shift-label">Shift I (Pagi)</div>' : ''}
      <table class="jadwal-tbl">
        <thead>
          <tr>
            <th class="th-time">${isPelajaran ? 'Jam / Waktu' : 'No'}</th>
            ${days.map(d => `<th>${d}</th>`).join('')}
          </tr>
        </thead>
        <tbody>
          ${renderTableRows(rows)}
        </tbody>
      </table>
      ${shift2Html}
      ${legendHtml}
      ${rekapHtml}
    </div>

    <div class="ttd-wrap">
      <div class="ttd-col">
        <div>Mengetahui,</div>
        <div>${escapeHtml(ks.jabatan || 'Plt. Kepala Sekolah')}</div>
        <div class="ttd-space"></div>
        <div class="ttd-name">${escapeHtml(ks.nama || '.........................')}</div>
        <div class="ttd-nip">NIP. ${escapeHtml(ks.nip || '-')}</div>
      </div>
      <div class="ttd-col">
        <div>Bunga Pasang, ...........................</div>
        <div>Wali ${escapeHtml(kelas)}</div>
        <div class="ttd-space"></div>
        <div class="ttd-name">${escapeHtml(wali.nama || '.........................')}</div>
        <div class="ttd-nip">NIP. ${escapeHtml(wali.nip || '-')}</div>
      </div>
    </div>
  </section>
</body>
</html>`;

  printHtmlDocument(html, { title: `${title} - ${kelas}`, skipKop: true });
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
