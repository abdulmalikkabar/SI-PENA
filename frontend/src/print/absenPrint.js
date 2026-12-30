import { escapeHtml } from '../lib/ui.js';

const NAMA_BULAN_INDO = [
  '', 'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
];

let activePrintIframe = null;
let globalKopSuratDataUrl = '';

export function setGlobalKopSurat(dataUrl) {
  const s = String(dataUrl || '').trim();
  globalKopSuratDataUrl = s.startsWith('data:image/') ? s : '';
}

export function getGlobalKopSurat() {
  return globalKopSuratDataUrl;
}

export function resolveKopSuratUrl(config = {}) {
  const fromCfg = String(config?.kop_surat_data_url || '').trim();
  if (fromCfg.startsWith('data:image/')) return fromCfg;
  return globalKopSuratDataUrl;
}

function extractPrintTitle(html, fallback = 'Pratinjau Dokumen A4') {
  const m = String(html || '').match(/<title>([\s\S]*?)<\/title>/i);
  if (!m) return fallback;
  return m[1].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim() || fallback;
}

function enhancePrintHtml(rawHtml, opts = {}) {
  let html = String(rawHtml || '');
  const isCover = html.includes('cover-outer') || html.includes('cover-sheet');
  const isLandscape = /size\s*:\s*A4\s+landscape/i.test(html);
  const orientation = isLandscape ? 'landscape' : 'portrait';
  const pagePadding = isCover ? '10mm' : (isLandscape ? '8mm 10mm' : '10mm 12mm');

  const hasMultiSheet =
    html.includes('<section class="page-sheet">') ||
    html.includes('<section class="absen-sheet">') ||
    html.includes('<section class="rapor-page">') ||
    html.includes('print-page-shell');
  const bodyPadRule = hasMultiSheet
    ? 'html, body { margin: 0 !important; padding: 0 !important; }'
    : `html, body { margin: 0 !important; padding: ${pagePadding} !important; }`;

  // Hilangkan header & footer browser (URL, tanggal, judul) dengan @page margin: 0 + padding per halaman
  const cleanPageStyle = `<style id="sipena-clean-print">
    @page { size: A4 ${orientation} !important; margin: 0 !important; }
    @media screen {
      html, body { background: #ffffff; margin: 0 !important; padding: ${hasMultiSheet ? '0' : pagePadding} !important; }
    }
    @media print {
      ${bodyPadRule}
      .page-sheet, .absen-sheet, .rapor-page { padding: ${pagePadding} !important; box-sizing: border-box !important; }
      html, body { -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
    }
    .sipena-kop-banner { width: 100%; text-align: center; margin: 0 0 6px 0; padding: 0; }
    .sipena-kop-banner img { width: 100%; max-height: ${isLandscape ? '28mm' : '34mm'}; object-fit: contain; display: block; margin: 0 auto; }
  </style>`;

  if (html.includes('</head>')) {
    html = html.replace('</head>', `${cleanPageStyle}\n</head>`);
  }

  const skipKop = Boolean(opts && typeof opts === 'object' && opts.skipKop) || isCover;
  if (globalKopSuratDataUrl && !skipKop && !html.includes('sipena-kop-banner')) {
    const kopHtml = `<div class="sipena-kop-banner"><img src="${globalKopSuratDataUrl}" alt="Kop Surat Sekolah"></div>`;
    if (html.includes('<section class="page-sheet">')) {
      html = html.replace(/<section class="page-sheet">/g, `<section class="page-sheet">\n${kopHtml}`);
    } else if (html.includes('<section class="absen-sheet">')) {
      html = html.replace(/<section class="absen-sheet">/g, `<section class="absen-sheet">\n${kopHtml}`);
    } else if (html.includes('<section class="rapor-page">')) {
      html = html.replace(/<section class="rapor-page">/g, `<section class="rapor-page">\n${kopHtml}`);
    } else if (/<body[^>]*>/i.test(html)) {
      html = html.replace(/<body([^>]*)>/i, `<body$1>\n${kopHtml}`);
    }
  }
  return html;
}

function printViaHiddenIframe(preparedHtml) {
  if (activePrintIframe && activePrintIframe.parentNode) {
    activePrintIframe.parentNode.removeChild(activePrintIframe);
    activePrintIframe = null;
  }

  const iframe = document.createElement('iframe');
  iframe.setAttribute('title', 'Bingkai Cetak Dokumen');
  iframe.setAttribute('aria-hidden', 'true');
  iframe.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden;';
  document.body.appendChild(iframe);
  activePrintIframe = iframe;

  const win = iframe.contentWindow;
  const doc = win.document;
  doc.open();
  doc.write(preparedHtml);
  doc.close();

  const cleanup = () => {
    if (iframe.parentNode) {
      iframe.parentNode.removeChild(iframe);
    }
    if (activePrintIframe === iframe) {
      activePrintIframe = null;
    }
  };

  win.onafterprint = cleanup;

  const waitImages = Array.from(doc.images || []).map((img) => {
    if (img.complete) return Promise.resolve();
    return new Promise((resolve) => {
      img.addEventListener('load', resolve, { once: true });
      img.addEventListener('error', resolve, { once: true });
    });
  });

  const waitFonts = doc.fonts && doc.fonts.ready ? doc.fonts.ready : Promise.resolve();

  Promise.all([waitFonts, ...waitImages]).then(() => {
    win.focus();
    win.print();
  });
}

function downloadHtmlAsWord(preparedHtml, titleText = 'Dokumen_SI_PENA') {
  const isLandscape = /size\s*:\s*A4\s+landscape/i.test(preparedHtml);
  const safeName = String(titleText || 'Dokumen_SI_PENA')
    .replace(/[^a-zA-Z0-9\s_-]+/g, '')
    .replace(/\s+/g, '_')
    .slice(0, 72) || 'Dokumen_SI_PENA';

  const bodyMatch = String(preparedHtml || '').match(/<body[^>]*>([\s\S]*?)<\/body>/i);
  const styleMatches = Array.from(String(preparedHtml || '').matchAll(/<style[^>]*>([\s\S]*?)<\/style>/gi))
    .map((m) => m[1])
    .filter((css) => !css.includes('sipena-clean-print'))
    .join('\n');

  let innerBody = bodyMatch ? bodyMatch[1] : preparedHtml;

  // Lepaskan wrapper tabel margin print-page-shell agar Word tidak membuat tabel bersarang melebar
  const shellMatch = innerBody.match(/<td class="print-page-body">([\s\S]*?)<\/td>\s*<\/tr>\s*<\/tbody>/i);
  if (shellMatch) {
    innerBody = shellMatch[1];
  }

  // Kunci ukuran piksel eksplisit pada gambar KOP Surat agar pas dengan lebar A4 di Microsoft Word
  const kopWidthPx = isLandscape ? 940 : 650;
  innerBody = innerBody.replace(
    /<div class="sipena-kop-banner"[^>]*>\s*<img([^>]*?)src="([^"]+)"([^>]*?)>\s*<\/div>/gi,
    `<p align="center" style="margin:0 0 6pt 0;text-align:center;"><img src="$2" width="${kopWidthPx}" style="width:${isLandscape ? '26.5cm' : '17.8cm'};height:auto;" alt="Kop Surat Sekolah"></p>`
  );

  // Ubah meta-bar flex menjadi tabel 3 kolom yang kompatibel penuh dengan Word
  innerBody = innerBody.replace(
    /<div class="meta-bar">([\s\S]*?)<\/div>/gi,
    (_, spansHtml) => {
      const spans = Array.from(spansHtml.matchAll(/<span[^>]*>([\s\S]*?)<\/span>/gi)).map((m) => m[1]);
      if (spans.length === 0) return `<p style="background:#f4f6f9;border:0.5pt solid #94a3b8;padding:4pt 6pt;">${spansHtml}</p>`;
      const wPct = Math.floor(100 / spans.length);
      return `<table width="100%" cellspacing="0" cellpadding="4" style="width:100%;border-collapse:collapse;background:#f4f6f9;border:0.5pt solid #94a3b8;margin-bottom:8pt;font-size:8.8pt;"><tr>${spans.map((s) => `<td style="width:${wPct}%;border:0;">${s}</td>`).join('')}</tr></table>`;
    }
  );

  // Sisipkan page break resmi Word sebelum setiap pertemuan/lampiran baru
  innerBody = innerBody.replace(
    /<div class="lampiran-break">/gi,
    `<br clear="all" style="page-break-before:always;"><div class="lampiran-break">`
  );

  // Pastikan semua tabel utama memiliki atribut width="100%" eksplisit untuk Word
  innerBody = innerBody.replace(/<table class="tbl/gi, '<table width="100%" class="tbl');

  const wordHtml = `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40">
<head>
<meta charset="utf-8">
<title>${escapeHtml(titleText)}</title>
<!--[if gte mso 9]><xml><w:WordDocument><w:View>Print</w:View><w:Zoom>100</w:Zoom><w:DoNotOptimizeForBrowser/></w:WordDocument></xml><![endif]-->
<style>
  @page WordSection1 {
    size: ${isLandscape ? '29.7cm 21.0cm' : '21.0cm 29.7cm'};
    mso-page-orientation: ${isLandscape ? 'landscape' : 'portrait'};
    margin: 1.3cm 1.4cm 1.3cm 1.4cm;
  }
  div.WordSection1 { page: WordSection1; width: 100%; }
  body { font-family: Arial, sans-serif; font-size: 9.5pt; color: #111; margin: 0; }
  ${styleMatches}
  .tbl { width: 100% !important; border-collapse: collapse; table-layout: fixed; }
  .tbl th, .tbl td { border: 0.6pt solid #222; padding: 4pt 5pt; vertical-align: top; word-wrap: break-word; }
  .tbl thead th, .tbl tr > th { background: #e8eef7; font-weight: 700; }
  .ttd-table, .ttd-table td { border: 0 !important; }
</style>
</head>
<body><div class="WordSection1">${innerBody}</div></body>
</html>`;

  const blob = new Blob(['\ufeff', wordHtml], { type: 'application/msword;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${safeName}.doc`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function openPrintPreviewModal(preparedHtml, opts = {}) {
  const existing = document.getElementById('sipena-print-preview-dialog');
  if (existing && existing.parentNode) {
    if (existing.open) existing.close();
    existing.parentNode.removeChild(existing);
  }

  const isLandscape = /size\s*:\s*A4\s+landscape/i.test(preparedHtml);
  const titleText = opts.title || extractPrintTitle(preparedHtml, 'Pratinjau Dokumen A4');

  const dlg = document.createElement('dialog');
  dlg.id = 'sipena-print-preview-dialog';
  dlg.className = `carbon-dialog print-preview-dialog ${isLandscape ? 'is-landscape' : 'is-portrait'}`;
  dlg.setAttribute('closedby', 'any');
  dlg.setAttribute('aria-labelledby', 'sipena-pp-title');

  dlg.innerHTML = `
    <div class="carbon-dialog-head">
      <h1 id="sipena-pp-title">Pratinjau: ${escapeHtml(titleText)}</h1>
      <button type="button" id="sipena-pp-x" class="btn btn-ghost btn-sm" aria-label="Tutup pratinjau">&times;</button>
    </div>
    <div class="print-preview-stage">
      <div class="print-preview-paper">
        <iframe id="sipena-pp-iframe" class="print-preview-frame" title="Pratinjau Dokumen Cetak"></iframe>
      </div>
    </div>
    <div class="carbon-dialog-foot">
      <button type="button" id="sipena-pp-close" class="btn btn-ghost">Tutup</button>
      <button type="button" id="sipena-pp-word" class="btn btn-secondary">Unduh Word (.doc)</button>
      <button type="button" id="sipena-pp-print" class="btn btn-primary">Cetak / Simpan PDF</button>
    </div>
  `;

  document.body.appendChild(dlg);
  const iframe = dlg.querySelector('#sipena-pp-iframe');
  const wordBtn = dlg.querySelector('#sipena-pp-word');
  const printBtn = dlg.querySelector('#sipena-pp-print');
  const closePreview = () => {
    if (dlg.open) dlg.close();
  };

  dlg.addEventListener('close', () => {
    if (dlg.parentNode) dlg.parentNode.removeChild(dlg);
  });
  dlg.querySelector('#sipena-pp-x')?.addEventListener('click', closePreview);
  dlg.querySelector('#sipena-pp-close')?.addEventListener('click', closePreview);
  wordBtn?.addEventListener('click', () => downloadHtmlAsWord(preparedHtml, titleText));

  if (typeof dlg.showModal === 'function') {
    dlg.showModal();
  } else {
    dlg.setAttribute('open', '');
  }

  const win = iframe.contentWindow;
  const doc = win.document;
  doc.open();
  doc.write(preparedHtml);
  doc.close();

  printBtn?.addEventListener('click', () => {
    const waitImages = Array.from(doc.images || []).map((img) => {
      if (img.complete) return Promise.resolve();
      return new Promise((resolve) => {
        img.addEventListener('load', resolve, { once: true });
        img.addEventListener('error', resolve, { once: true });
      });
    });
    const waitFonts = doc.fonts && doc.fonts.ready ? doc.fonts.ready : Promise.resolve();
    Promise.all([waitFonts, ...waitImages]).then(() => {
      win.focus();
      win.print();
    });
  });
}

/**
 * Menampilkan Pratinjau Cetak A4 di browser, lalu mencetak langsung dari iframe pratinjau.
 * Di lingkungan headless/test tanpa <dialog>, otomatis memakai jalur iframe tersembunyi + onafterprint.
 */
export function printHtmlDocument(fullHtml, opts = {}) {
  const preparedHtml = enhancePrintHtml(fullHtml, opts);
  const canShowPreview =
    !opts?.directPrint &&
    typeof HTMLDialogElement !== 'undefined' &&
    typeof document.getElementById === 'function';

  if (canShowPreview) {
    openPrintPreviewModal(preparedHtml, opts);
    return;
  }
  printViaHiddenIframe(preparedHtml);
}

function formatAkhirBulanIndo(tahun, bulan, detailHari = []) {
  let lastEfektifDay = new Date(tahun, bulan, 0).getDate();
  for (let i = detailHari.length - 1; i >= 0; i--) {
    if (detailHari[i].dow !== 0) {
      lastEfektifDay = detailHari[i].hari;
      break;
    }
  }
  return `${lastEfektifDay} ${NAMA_BULAN_INDO[bulan]} ${tahun}`;
}

/**
 * Cetak Cover Daftar Hadir A4 Portrait:
 * Bingkai ganda navy #16294d & emas #a97c26, Libre Baskerville + Source Sans 3,
 * aset lokal /logo-tutwuri.png, dan label TTD otomatis (Guru Kelas / Guru [Nama Mapel]).
 */
export function printCoverDaftarHadir({
  config = {},
  kelas = '',
  fase = '',
  tahunPelajaran = '2026/2027',
  semester = 'I',
  periodeLabel = '',
  labelGuru = 'Guru Kelas',
  namaGuru = '.........................',
  nipGuru = '-',
  kepsek = null
}) {
  const namaSekolah = config.nama_sekolah || 'SDN 15 BUNGA PASANG';
  const alamatSekolah = config.alamat_sekolah || 'JL. BUNGA PASANG I';
  const npsn = config.npsn || '10302160';
  const ks = kepsek || { jabatan: 'Plt. Kepala Sekolah', nama: '.........................', nip: '-' };

  const html = `<!doctype html>
<html lang="id">
<head>
  <meta charset="UTF-8">
  <title>Cover Daftar Hadir - ${escapeHtml(kelas)}</title>
  <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Libre+Baskerville:wght@400;700&family=Source+Sans+3:wght@400;600;700&display=swap">
  <style>
    @page {
      size: A4 portrait;
      margin: 12mm;
    }
    * {
      box-sizing: border-box;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    html, body {
      margin: 0;
      padding: 0;
      background: #ffffff;
      color: #161616;
      font-family: 'Source Sans 3', 'Segoe UI', Arial, sans-serif;
    }
    .cover-outer {
      width: 186mm;
      height: 273mm;
      margin: 0 auto;
      border: 4.5pt solid #16294d;
      padding: 4mm;
      display: flex;
    }
    .cover-inner {
      flex: 1;
      border: 1.6pt solid #a97c26;
      padding: 14mm 14mm 12mm;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      text-align: center;
    }
    .instansi-top {
      font-size: 11.5pt;
      font-weight: 700;
      letter-spacing: 0.8px;
      color: #16294d;
      line-height: 1.45;
    }
    .logo-slot {
      margin: 8mm auto 6mm;
      display: flex;
      justify-content: center;
      align-items: center;
      min-height: 96px;
    }
    .logo-fallback {
      display: none;
      width: 92px;
      height: 92px;
      border: 1.5pt dashed #a97c26;
      color: #16294d;
      font-size: 8pt;
      font-weight: 600;
      padding: 8px;
      align-items: center;
      justify-content: center;
      text-align: center;
    }
    .doc-title {
      font-family: 'Libre Baskerville', Georgia, serif;
      font-size: 20pt;
      font-weight: 700;
      color: #16294d;
      letter-spacing: 0.6px;
      margin: 2mm 0 2mm;
    }
    .doc-subtitle {
      font-size: 12pt;
      font-weight: 600;
      color: #525252;
      margin-bottom: 6mm;
    }
    .divider-gold {
      width: 72mm;
      height: 2pt;
      background: #a97c26;
      margin: 0 auto 8mm;
    }
    .meta-box {
      width: 126mm;
      margin: 0 auto;
      border: 1.2pt solid #16294d;
      padding: 5mm 7mm;
      text-align: left;
      font-size: 11pt;
    }
    .meta-table {
      width: 100%;
      border-collapse: collapse;
    }
    .meta-table td {
      padding: 2.2mm 1.5mm;
      vertical-align: top;
    }
    .meta-table td.lbl {
      width: 44mm;
      font-weight: 600;
      color: #16294d;
    }
    .meta-table td.sep {
      width: 4mm;
    }
    .meta-table td.val {
      font-weight: 700;
      color: #161616;
    }
    .ttd-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 10mm;
      margin-top: 8mm;
      text-align: center;
      font-size: 10.5pt;
    }
    .ttd-role {
      font-weight: 600;
      min-height: 11mm;
    }
    .ttd-space {
      height: 19mm;
    }
    .ttd-name {
      font-weight: 700;
      text-decoration: underline;
    }
    .school-foot {
      border-top: 1pt solid #a97c26;
      padding-top: 4mm;
      margin-top: 6mm;
    }
    .school-foot-name {
      font-family: 'Libre Baskerville', Georgia, serif;
      font-size: 13pt;
      font-weight: 700;
      color: #16294d;
    }
    .school-foot-addr {
      font-size: 9.5pt;
      color: #525252;
      margin-top: 1mm;
    }
  </style>
</head>
<body>
  <div class="cover-outer">
    <div class="cover-inner">
      <div>
        <div class="instansi-top">
          PEMERINTAH KABUPATEN PESISIR SELATAN<br>
          DINAS PENDIDIKAN DAN KEBUDAYAAN
        </div>

        <div class="logo-slot">
          <img
            src="/logo-tutwuri.png"
            alt="Logo Tut Wuri Handayani"
            width="92"
            height="92"
            onerror="this.style.display='none';this.nextElementSibling.style.display='flex';"
          >
          <div class="logo-fallback">[LOGO TUT WURI: public/logo-tutwuri.png]</div>
        </div>

        <div class="doc-title">DAFTAR HADIR PESERTA DIDIK</div>
        <div class="doc-subtitle">${escapeHtml(periodeLabel || ('SEMESTER ' + semester + ' TAHUN PELAJARAN ' + tahunPelajaran))}</div>
        <div class="divider-gold"></div>

        <div class="meta-box">
          <table class="meta-table">
            <tr>
              <td class="lbl">Satuan Pendidikan</td>
              <td class="sep">:</td>
              <td class="val">${escapeHtml(namaSekolah)}</td>
            </tr>
            <tr>
              <td class="lbl">NPSN</td>
              <td class="sep">:</td>
              <td class="val">${escapeHtml(npsn)}</td>
            </tr>
            <tr>
              <td class="lbl">Kelas / Fase</td>
              <td class="sep">:</td>
              <td class="val">${escapeHtml(kelas)}${fase ? ' (Fase ' + escapeHtml(fase) + ')' : ''}</td>
            </tr>
            <tr>
              <td class="lbl">Semester</td>
              <td class="sep">:</td>
              <td class="val">${escapeHtml(semester)} (${semester === 'II' ? 'Genap' : 'Ganjil'})</td>
            </tr>
            <tr>
              <td class="lbl">Tahun Pelajaran</td>
              <td class="sep">:</td>
              <td class="val">${escapeHtml(tahunPelajaran)}</td>
            </tr>
            <tr>
              <td class="lbl">Skema Belajar</td>
              <td class="sep">:</td>
              <td class="val">6 Hari Sekolah (Senin s.d. Sabtu)</td>
            </tr>
          </table>
        </div>
      </div>

      <div>
        <div class="ttd-grid">
          <div>
            <div class="ttd-role">Mengetahui,<br>${escapeHtml(ks.jabatan || 'Plt. Kepala Sekolah')}</div>
            <div class="ttd-space"></div>
            <div class="ttd-name">${escapeHtml(ks.nama || '.........................')}</div>
            <div>NIP. ${escapeHtml(ks.nip || '-')}</div>
          </div>
          <div>
            <div class="ttd-role"><br>${escapeHtml(labelGuru || 'Guru Kelas')}</div>
            <div class="ttd-space"></div>
            <div class="ttd-name">${escapeHtml(namaGuru || '.........................')}</div>
            <div>NIP. ${escapeHtml(nipGuru || '-')}</div>
          </div>
        </div>

        <div class="school-foot">
          <div class="school-foot-name">${escapeHtml(namaSekolah)}</div>
          <div class="school-foot-addr">${escapeHtml(alamatSekolah)} | NPSN: ${escapeHtml(npsn)}</div>
        </div>
      </div>
    </div>
  </div>
</body>
</html>`;

  printHtmlDocument(html);
}

/**
 * Cetak Daftar Hadir A4 Landscape (1 Bulan atau Bundel 6 Bulan / 1 Semester):
 * - Margin 8mm, lebar efektif 281mm, table-layout: fixed agar nama siswa tidak terpotong.
 * - Arsir Minggu & libur pn_kalender, Sabtu tetap aktif.
 * - Toggle S|I|A|Jml (dengan rekap: kotak tanggal 5.26mm; tanpa rekap: 6.10mm).
 * - Arsir tanggal sebelum masuk / sesudah keluar untuk mutasi tengah bulan.
 */
export function printDaftarHadirLandscape({
  bulanDataList = [],
  config = {},
  tampilkanRekap = true,
  modeIsi = 'TERISI',
  labelGuru = 'Guru Kelas',
  namaGuru = '',
  nipGuru = '',
  tempatKota = 'Bunga Pasang'
}) {
  if (!Array.isArray(bulanDataList) || bulanDataList.length === 0) return;

  const namaSekolah = config.nama_sekolah || 'SDN 15 BUNGA PASANG';
  const npsn = config.npsn || '10302160';

  const colNo = tampilkanRekap ? '6.0mm' : '6.5mm';
  const colNisn = tampilkanRekap ? '16.0mm' : '17.5mm';
  const colNis = tampilkanRekap ? '10.5mm' : '11.5mm';
  const colNama = tampilkanRekap ? '48.0mm' : '54.0mm';
  const colJk = tampilkanRekap ? '6.0mm' : '6.5mm';
  const colDay = tampilkanRekap ? '5.20mm' : '5.65mm';
  const colRek = '6.0mm';

  const pagesHtml = bulanDataList.map((bData) => {
    const kal = bData.kalender || {};
    const detailHari = kal.detailHari || [];
    const dayByNum = {};
    const liburNotes = [];

    detailHari.forEach((dh) => {
      dayByNum[dh.hari] = dh;
      if (dh.dow !== 0 && dh.isLibur) {
        liburNotes.push(`${dh.hari} ${NAMA_BULAN_INDO[bData.bulan].slice(0, 3)}: ${dh.keterangan || dh.status}`);
      }
    });

    const st = bData.statistikSiswa || { L: 0, P: 0, belumDiisi: 0, total: 0, belumDapodik: 0 };
    const wali = bData.waliKelas || { nama: '.........................', nip: '-' };
    const ks = bData.kepsek || { jabatan: 'Plt. Kepala Sekolah', nama: '.........................', nip: '-' };
    const ttdNama = namaGuru || wali.nama;
    const ttdNip = nipGuru || wali.nip;
    const tglTtd = formatAkhirBulanIndo(bData.tahun, bData.bulan, detailHari);

    const dayColsGroup = Array.from({ length: 31 })
      .map(() => `<col style="width:${colDay};">`)
      .join('');
    const rekapColsGroup = tampilkanRekap
      ? `<col style="width:${colRek};"><col style="width:${colRek};"><col style="width:${colRek};"><col style="width:${colRek};">`
      : '';

    const dayHeaders = Array.from({ length: 31 }).map((_, i) => {
      const d = i + 1;
      const dh = dayByNum[d];
      let cls = 'th-day';
      if (!dh) cls += ' cell-unused';
      else if (dh.dow === 0) cls += ' cell-sunday';
      else if (dh.isLibur) cls += ' cell-holiday';
      return `<th class="${cls}">${d}</th>`;
    }).join('');

    const rowsHtml = (bData.siswa || []).map((s, idx) => {
      const sKey = s.nisn || s.kunci;
      const logs = (bData.logHarian && bData.logHarian[sKey]) || {};
      const rek = (bData.rekapPerSiswa && bData.rekapPerSiswa[sKey]) || { sakit: 0, izin: 0, alpa: 0, jumlahTidakHadir: 0 };
      const nonDapodikMark = s.statusRoster === 'AKTIF_NON_DAPODIK' ? ' *' : '';

      const dayCells = Array.from({ length: 31 }).map((_, i) => {
        const d = i + 1;
        const dh = dayByNum[d];
        if (!dh) return `<td class="td-day cell-unused"></td>`;

        const isMutasiOut = (s.arsirSebelumHari && d < s.arsirSebelumHari) ||
                            (s.arsirSetelahHari && d > s.arsirSetelahHari);

        if (isMutasiOut) {
          return `<td class="td-day cell-mutasi" title="Di luar masa aktif siswa">-</td>`;
        }
        if (dh.dow === 0) {
          return `<td class="td-day cell-sunday"></td>`;
        }
        if (dh.isLibur) {
          return `<td class="td-day cell-holiday"></td>`;
        }

        if (modeIsi === 'BLANKO') {
          return `<td class="td-day"></td>`;
        }

        const logEntry = logs[d];
        const stCode = logEntry ? logEntry.status : '.';
        const isAbs = stCode === 'S' || stCode === 'I' || stCode === 'A' || stCode === 'T';
        return `<td class="td-day ${isAbs ? 'is-code' : 'is-dot'}">${escapeHtml(stCode)}</td>`;
      }).join('');

      const rekapCells = tampilkanRekap
        ? (modeIsi === 'BLANKO'
          ? `<td class="td-rek"></td><td class="td-rek"></td><td class="td-rek"></td><td class="td-rek"></td>`
          : `
            <td class="td-rek">${rek.sakit || ''}</td>
            <td class="td-rek">${rek.izin || ''}</td>
            <td class="td-rek">${rek.alpa || ''}</td>
            <td class="td-rek"><strong>${rek.jumlahTidakHadir || ''}</strong></td>
          `)
        : '';

      return `
        <tr>
          <td class="td-center">${idx + 1}</td>
          <td class="td-nisn">${escapeHtml(s.nisn || '-')}</td>
          <td class="td-nisn">${escapeHtml(s.nis || '-')}</td>
          <td class="td-nama">${escapeHtml(s.nama)}${nonDapodikMark}</td>
          <td class="td-center">${escapeHtml(s.jk || '-')}</td>
          ${dayCells}
          ${rekapCells}
        </tr>
      `;
    }).join('');

    const bulanLabel = modeIsi === 'BLANKO'
      ? `Bulan: ........................ ${bData.tahun}`
      : `Bulan: ${escapeHtml(NAMA_BULAN_INDO[bData.bulan])} ${bData.tahun}`;
    const tglTtdLabel = modeIsi === 'BLANKO'
      ? `${escapeHtml(tempatKota)}, ........................ ${bData.tahun}`
      : `${escapeHtml(tempatKota)}, ${escapeHtml(tglTtd)}`;

    return `
      <section class="absen-sheet">
        <div class="doc-title-center">
          <div class="doc-head-title">DAFTAR ABSENSI PESERTA DIDIK</div>
          <div class="doc-head-sub">${escapeHtml(namaSekolah)} SEMESTER ${escapeHtml(bData.semester)} TP ${escapeHtml(bData.tahunPelajaran)}</div>
        </div>
        <div class="doc-meta-row">
          <div><strong>${escapeHtml(bData.kelas)}</strong></div>
          <div><strong>${bulanLabel}</strong></div>
        </div>

        <table class="absen-table">
          <colgroup>
            <col style="width:${colNo};">
            <col style="width:${colNisn};">
            <col style="width:${colNis};">
            <col style="width:${colNama};">
            <col style="width:${colJk};">
            ${dayColsGroup}
            ${rekapColsGroup}
          </colgroup>
          <thead>
            <tr>
              <th rowspan="2">NO</th>
              <th colspan="2">NOMOR</th>
              <th rowspan="2">NAMA SISWA</th>
              <th rowspan="2">L/P</th>
              <th colspan="31">Tanggal</th>
              ${tampilkanRekap ? `<th colspan="4">Rekap</th>` : ''}
            </tr>
            <tr>
              <th>NISN</th>
              <th>NIS</th>
              ${dayHeaders}
              ${tampilkanRekap ? `<th>S</th><th>I</th><th>A</th><th>Jml</th>` : ''}
            </tr>
          </thead>
          <tbody>
            ${rowsHtml || `<tr><td colspan="${tampilkanRekap ? 40 : 36}" style="padding:8mm;text-align:center;">Belum ada peserta didik pada kelas ini.</td></tr>`}
          </tbody>
        </table>

        <div class="foot-3col">
          <div class="ket-box">
            <div class="ket-head"><strong>Keterangan:</strong></div>
            <div>S : Sakit</div>
            <div>I : Izin</div>
            <div>A : Alpha</div>
            <div class="ket-divider"></div>
            <div><strong>L: ${st.L} | P: ${st.P} | Total: ${st.total}</strong></div>
          </div>

          <div class="ttd-col">
            <div>Mengetahui<br>${escapeHtml(ks.jabatan || 'Plt. Kepala Sekolah')}</div>
            <div class="ttd-gap"></div>
            <div class="ttd-person">${escapeHtml(ks.nama || '.........................')}</div>
            <div>NIP. ${escapeHtml(ks.nip || '-')}</div>
          </div>

          <div class="ttd-col">
            <div>${tglTtdLabel}<br>${escapeHtml(labelGuru || 'Guru Kelas')}</div>
            <div class="ttd-gap"></div>
            <div class="ttd-person">${escapeHtml(ttdNama)}</div>
            <div>NIP. ${escapeHtml(ttdNip)}</div>
          </div>
        </div>
      </section>
    `;
  }).join('');

  const html = `<!doctype html>
<html lang="id">
<head>
  <meta charset="UTF-8">
  <title>Daftar Absensi Peserta Didik</title>
  <style>
    @page {
      size: A4 landscape;
      margin: 8mm;
    }
    * {
      box-sizing: border-box;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    html, body {
      margin: 0;
      padding: 0;
      background: #ffffff;
      color: #111111;
      font-family: Arial, Helvetica, sans-serif;
      font-size: 7.5pt;
    }
    .absen-sheet {
      width: 100%;
      margin: 0 auto;
      page-break-after: always;
      break-after: page;
    }
    .absen-sheet:last-child {
      page-break-after: auto;
      break-after: auto;
    }
    .doc-title-center {
      text-align: center;
      margin-bottom: 2.5mm;
    }
    .doc-head-title {
      font-size: 11pt;
      font-weight: 700;
      color: #111111;
      letter-spacing: 0.2px;
    }
    .doc-head-sub {
      font-size: 9.5pt;
      font-weight: 700;
      color: #111111;
      margin-top: 0.5mm;
    }
    .doc-meta-row {
      display: flex;
      justify-content: space-between;
      align-items: center;
      font-size: 8.2pt;
      margin-bottom: 1.5mm;
    }
    .absen-table {
      width: 100%;
      table-layout: fixed;
      border-collapse: collapse;
    }
    .absen-table th,
    .absen-table td {
      border: 0.65pt solid #111111;
      padding: 0.7mm 0.8mm;
      line-height: 1.18;
      overflow: hidden;
    }
    .absen-table thead th {
      background: #dce6f2;
      font-weight: 700;
      text-align: center;
      font-size: 7pt;
    }
    .foot-3col {
      display: grid;
      grid-template-columns: 44mm 1fr 1fr;
      gap: 6mm;
      align-items: start;
      margin-top: 4mm;
      page-break-inside: avoid;
    }
    .ket-box {
      border: 0.8pt solid #111111;
      padding: 2mm 2.5mm;
      font-size: 7.4pt;
      line-height: 1.35;
    }
    .ket-divider {
      border-top: 0.6pt solid #111111;
      margin: 1.5mm 0;
    }
    .ttd-col {
      text-align: center;
      font-size: 8pt;
      line-height: 1.35;
    }
    .ttd-gap {
      height: 13mm;
    }
    .ttd-person {
      font-weight: 700;
      text-decoration: underline;
    }
    .th-day, .td-day, .td-rek, .td-center {
      text-align: center;
      padding-left: 0;
      padding-right: 0;
    }
    .td-nisn {
      font-family: Consolas, 'Courier New', monospace;
      font-size: 6.8pt;
      text-align: center;
      white-space: nowrap;
    }
    .td-nama {
      text-align: left;
      padding-left: 1.4mm !important;
      padding-right: 1mm !important;
      word-wrap: break-word;
      overflow-wrap: break-word;
      font-size: 7.4pt;
    }
    .is-dot {
      color: #333333;
      font-weight: 700;
    }
    .is-code {
      font-weight: 700;
      font-size: 7.2pt;
    }
    .cell-sunday {
      background-color: #f4d6d6 !important;
    }
    .cell-holiday {
      background-color: #fde8b9 !important;
    }
    .cell-mutasi {
      background-color: #cbd5e1 !important;
      color: #475569;
    }
    .cell-unused {
      background-color: #e5e7eb !important;
    }
    .foot-grid {
      display: grid;
      grid-template-columns: 1.25fr 1fr;
      gap: 6mm;
      margin-top: 2.5mm;
      align-items: start;
      page-break-inside: avoid;
      break-inside: avoid;
    }
    .rekap-box {
      border: 0.5pt solid #444444;
      padding: 2mm 2.5mm;
      font-size: 7.2pt;
      line-height: 1.35;
      background: #fafafa;
    }
    .ttd-pair {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 4mm;
      text-align: center;
      font-size: 7.8pt;
    }
    .ttd-gap {
      height: 12mm;
    }
    .ttd-person {
      font-weight: 700;
      text-decoration: underline;
    }
  </style>
</head>
<body>
  ${pagesHtml}
</body>
</html>`;

  printHtmlDocument(html);
}

/**
 * Cetak Jurnal Harian Mengajar A4 Landscape menggunakan window.onafterprint.
 */
export function printJurnalMengajar({
  items = [],
  config = {},
  kelas = '',
  mapel = '',
  tahunPelajaran = '2026/2027',
  semester = 'I',
  namaGuru = '.........................',
  nipGuru = '-',
  kepsek = null
}) {
  const namaSekolah = config.nama_sekolah || 'SDN 15 BUNGA PASANG';
  const npsn = config.npsn || '10302160';
  const ks = kepsek || { jabatan: 'Plt. Kepala Sekolah', nama: '.........................', nip: '-' };
  const sorted = items.slice().sort((a, b) => String(a.tanggal).localeCompare(String(b.tanggal)));

  const html = `<!doctype html>
<html lang="id">
<head>
  <meta charset="UTF-8">
  <title>Jurnal Harian Mengajar - ${escapeHtml(kelas)}</title>
  <style>
    @page { size: A4 landscape; margin: 10mm; }
    * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    body { margin: 0; font-family: Arial, sans-serif; font-size: 9pt; color: #111; }
    .head { border-bottom: 1.5pt solid #16294d; padding-bottom: 2.5mm; margin-bottom: 3.5mm; display: flex; justify-content: space-between; align-items: flex-end; }
    .title { font-size: 12pt; font-weight: 700; color: #16294d; }
    table { width: 100%; border-collapse: collapse; table-layout: fixed; }
    th, td { border: 0.6pt solid #222; padding: 2mm; vertical-align: top; word-wrap: break-word; }
    thead th { background: #e5ecf6; font-weight: 700; text-align: center; }
    .ttd { display: grid; grid-template-columns: 1fr 1fr; margin-top: 8mm; text-align: center; page-break-inside: avoid; }
    .gap { height: 16mm; }
  </style>
</head>
<body>
  <div class="head">
    <div>
      <div class="title">JURNAL HARIAN MENGAJAR - ${escapeHtml(namaSekolah)}</div>
      <div style="font-size:8.5pt;color:#444;">NPSN: ${escapeHtml(npsn)} | Tahun Pelajaran ${escapeHtml(tahunPelajaran)} Semester ${escapeHtml(semester)}</div>
    </div>
    <div style="font-size:9pt;">
      <strong>Kelas:</strong> ${escapeHtml(kelas || 'Semua')} | <strong>Mapel:</strong> ${escapeHtml(mapel || 'Semua')}
    </div>
  </div>
  <table>
    <colgroup>
      <col style="width:10mm;">
      <col style="width:24mm;">
      <col style="width:22mm;">
      <col style="width:42mm;">
      <col style="width:24mm;">
      <col style="width:74mm;">
      <col style="width:18mm;">
      <col style="width:36mm;">
      <col style="width:27mm;">
    </colgroup>
    <thead>
      <tr>
        <th>No</th>
        <th>Tanggal</th>
        <th>Kelas</th>
        <th>Mata Pelajaran</th>
        <th>Kode TP</th>
        <th>Ringkasan Materi &amp; Kegiatan</th>
        <th>Jml Hadir</th>
        <th>Siswa Tidak Hadir</th>
        <th>Catatan</th>
      </tr>
    </thead>
    <tbody>
      ${sorted.length === 0
        ? `<tr><td colspan="9" style="text-align:center;padding:8mm;">Belum ada catatan jurnal mengajar.</td></tr>`
        : sorted.map((it, i) => `
          <tr>
            <td style="text-align:center;">${i + 1}</td>
            <td style="text-align:center;">${escapeHtml(it.tanggal)}</td>
            <td style="text-align:center;">${escapeHtml(it.kelas)}</td>
            <td>${escapeHtml(it.mapel)}</td>
            <td>${escapeHtml(it.idTp || '-')}</td>
            <td>${escapeHtml(it.ringkasanMateri)}</td>
            <td style="text-align:center;">${it.jmlHadir}</td>
            <td>${escapeHtml(it.tidakHadirText || 'NIHIL')}</td>
            <td>${escapeHtml(it.catatan || '-')}</td>
          </tr>
        `).join('')}
    </tbody>
  </table>
  <div class="ttd">
    <div>
      <div>Mengetahui,<br>${escapeHtml(ks.jabatan || 'Plt. Kepala Sekolah')}</div>
      <div class="gap"></div>
      <div style="font-weight:700;text-decoration:underline;">${escapeHtml(ks.nama || '.........................')}</div>
      <div>NIP. ${escapeHtml(ks.nip || '-')}</div>
    </div>
    <div>
      <div>Bunga Pasang, ........................<br>Guru Pengampu</div>
      <div class="gap"></div>
      <div style="font-weight:700;text-decoration:underline;">${escapeHtml(namaGuru)}</div>
      <div>NIP. ${escapeHtml(nipGuru)}</div>
    </div>
  </div>
</body>
</html>`;

  printHtmlDocument(html);
}
