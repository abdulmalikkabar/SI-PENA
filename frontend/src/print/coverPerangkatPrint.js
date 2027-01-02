import { escapeHtml } from '../lib/ui.js';
import { printHtmlDocument } from './absenPrint.js';
import { extractTingkatKelas } from '../../lib/jadwalEngine.js';

function resolveFaseFromKelas(kelas = '') {
  const t = extractTingkatKelas(kelas);
  if (t >= 1 && t <= 2) return 'A';
  if (t >= 3 && t <= 4) return 'B';
  if (t >= 5 && t <= 6) return 'C';
  return '';
}

function getCoverMetaByJenis(jenis, { tahunPelajaran, semester }) {
  const j = String(jenis || 'MODUL_AJAR').toUpperCase();
  const semLabel = semester === 'II' ? 'II (Genap)' : 'I (Ganjil)';
  if (j === 'PROTA') {
    return {
      kicker: 'PERANGKAT PERENCANAAN PEMBELAJARAN',
      docTitle: 'PROGRAM TAHUNAN',
      docSub: `PROTA · TAHUN PELAJARAN ${tahunPelajaran}`,
      pdfPrefix: 'Cover Program Tahunan (Prota)',
      showSemester: false
    };
  }
  if (j === 'PROMES') {
    return {
      kicker: 'PERANGKAT PERENCANAAN PEMBELAJARAN',
      docTitle: 'PROGRAM SEMESTER',
      docSub: `PROMES · SEMESTER ${semLabel.toUpperCase()}`,
      pdfPrefix: `Cover Program Semester ${semester} (Promes)`,
      showSemester: true
    };
  }
  return {
    kicker: 'KURIKULUM MERDEKA · PEMBELAJARAN MENDALAM',
    docTitle: 'MODUL AJAR',
    docSub: `PERANGKAT AJAR · SEMESTER ${semLabel.toUpperCase()}`,
    pdfPrefix: 'Cover Modul Ajar',
    showSemester: true
  };
}

/**
 * Cetak Cover modern A4 Portrait simetris (210mm x 297mm, tanpa TTD, tanpa CDN font)
 * untuk Modul Ajar, Program Tahunan (Prota), dan Program Semester (Promes).
 */
export function printCoverPerangkatAjar({
  jenis = 'MODUL_AJAR',
  kelas = '',
  fase = '',
  mapel = '',
  tahunPelajaran = '2026/2027',
  semester = 'I',
  labelGuru = '',
  namaGuru = '.........................',
  nipGuru = '-',
  config = {}
}) {
  const namaSekolah = String(config.nama_sekolah || 'SDN 15 BUNGA PASANG').replace(/^UPT\s+/i, '').trim();
  const alamatSekolah = config.alamat_sekolah || 'JL. BUNGA PASANG I';
  const npsn = config.npsn || '10302160';
  const faseFinal = fase || resolveFaseFromKelas(kelas);
  const semClean = String(semester || 'I').toUpperCase() === 'II' ? 'II' : 'I';
  const meta = getCoverMetaByJenis(jenis, { tahunPelajaran, semester: semClean });
  const mapelDisplay = String(mapel || '').trim() || 'Semua Mata Pelajaran';
  const guruRoleLabel = labelGuru || (mapel && /PAI|AGAMA|PJOK/i.test(mapel) ? `Guru ${mapelDisplay}` : 'Guru Kelas');
  const nipClean = String(nipGuru || '').trim();
  const hasNip = nipClean && nipClean !== '-';
  const kelasLabel = `${kelas}${faseFinal ? ` (Fase ${faseFinal})` : ''}`.trim();
  const titleStr = `${meta.pdfPrefix} ${mapel ? `${mapelDisplay} ` : ''}${kelas}`.trim();

  const html = `<!doctype html>
<html lang="id">
<head>
  <meta charset="UTF-8">
  <title>${escapeHtml(titleStr)}</title>
  <style>
    @page { size: A4 portrait; margin: 0; }
    * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    html, body {
      margin: 0;
      padding: 0;
      background: #ffffff;
      color: #191c21;
      font-family: 'Segoe UI Variable', 'Segoe UI', Arial, sans-serif;
    }
    .cover-sheet {
      width: 210mm;
      height: 297mm;
      padding: 12mm;
      margin: 0 auto;
      display: flex;
    }
    .cover-frame {
      width: 100%;
      height: 100%;
      border: 1.5pt solid #16294d;
      border-radius: 6px;
      overflow: hidden;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      background: #ffffff;
      position: relative;
    }
    .cover-top-band {
      background: #16294d;
      color: #ffffff;
      padding: 11mm 14mm 10mm;
      text-align: center;
      border-bottom: 3.5pt solid #a97c26;
    }
    .instansi-line-1 {
      font-size: 10.5pt;
      font-weight: 600;
      letter-spacing: 1.4px;
      color: #dbe6f7;
    }
    .instansi-line-2 {
      font-size: 12.5pt;
      font-weight: 700;
      letter-spacing: 1.1px;
      color: #ffffff;
      margin-top: 1.5mm;
    }
    .cover-body {
      flex: 1;
      padding: 9mm 16mm 7mm;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 6mm;
      text-align: center;
    }
    .hero-block {
      width: 100%;
      display: flex;
      flex-direction: column;
      align-items: center;
    }
    .logo-ring {
      width: 34mm;
      height: 34mm;
      border-radius: 50%;
      border: 1.2pt solid #d8dee9;
      background: #ffffff;
      display: flex;
      align-items: center;
      justify-content: center;
      margin-bottom: 7mm;
    }
    .kicker-pill {
      display: inline-block;
      padding: 2mm 6mm;
      border-radius: 99px;
      background: #eef3fb;
      border: 1pt solid #c9d8ef;
      color: #1b4b91;
      font-size: 9pt;
      font-weight: 700;
      letter-spacing: 1.1px;
      margin-bottom: 5mm;
    }
    .doc-title {
      font-family: Georgia, 'Times New Roman', serif;
      font-size: 29pt;
      font-weight: 700;
      color: #16294d;
      letter-spacing: 1px;
      line-height: 1.15;
      margin: 0;
    }
    .doc-subtitle {
      font-size: 11pt;
      font-weight: 600;
      color: #526071;
      letter-spacing: 0.7px;
      margin-top: 3mm;
    }
    .divider-accent {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 3mm;
      margin: 7mm 0 6mm;
    }
    .divider-accent span.bar {
      width: 28mm;
      height: 1.6pt;
      background: #a97c26;
      border-radius: 2px;
    }
    .divider-accent span.dot {
      width: 2.6mm;
      height: 2.6mm;
      background: #16294d;
      transform: rotate(45deg);
    }
    .highlight-subject {
      font-size: 14.5pt;
      font-weight: 700;
      color: #1b4b91;
      line-height: 1.35;
      max-width: 140mm;
    }
    .highlight-class {
      font-size: 11.5pt;
      font-weight: 600;
      color: #343840;
      margin-top: 1.5mm;
    }
    .meta-card {
      width: 100%;
      max-width: 144mm;
      margin: 0 auto;
      border: 1pt solid #cfd8e3;
      border-left: 4pt solid #16294d;
      border-radius: 8px;
      background: #f8fafc;
      padding: 5mm 8mm;
      text-align: left;
    }
    .meta-table {
      width: 100%;
      border-collapse: collapse;
      font-size: 10.8pt;
    }
    .meta-table tr + tr td {
      border-top: 0.6pt solid #e2e8f0;
    }
    .meta-table td {
      padding: 2.8mm 1.5mm;
      vertical-align: top;
    }
    .meta-table td.lbl {
      width: 45mm;
      font-weight: 600;
      color: #475569;
    }
    .meta-table td.sep {
      width: 4mm;
      color: #94a3b8;
      font-weight: 600;
    }
    .meta-table td.val {
      font-weight: 700;
      color: #16294d;
    }
    .meta-sub {
      font-size: 9.2pt;
      font-weight: 500;
      color: #526071;
      margin-top: 0.8mm;
    }
    .cover-footer {
      background: #f4f6fa;
      border-top: 2pt solid #a97c26;
      min-height: 25mm;
      padding: 4.5mm 14mm;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      text-align: center;
      flex-shrink: 0;
    }
    .school-foot-name {
      font-family: Georgia, 'Times New Roman', serif;
      font-size: 13.5pt;
      font-weight: 700;
      color: #16294d;
      letter-spacing: 0.6px;
    }
    .school-foot-addr {
      font-size: 9.3pt;
      color: #475569;
      margin-top: 1.4mm;
      letter-spacing: 0.3px;
    }
    .school-foot-tp {
      font-size: 9.5pt;
      font-weight: 700;
      color: #1b4b91;
      margin-top: 1.8mm;
      letter-spacing: 0.5px;
    }
  </style>
</head>
<body>
  <section class="cover-sheet">
    <div class="cover-frame">
      <header class="cover-top-band">
        <div class="instansi-line-1">PEMERINTAH KABUPATEN PESISIR SELATAN</div>
        <div class="instansi-line-2">DINAS PENDIDIKAN DAN KEBUDAYAAN</div>
      </header>

      <main class="cover-body">
        <div class="hero-block">
          <div class="logo-ring">
            <img
              src="/logo-tutwuri.png"
              alt="Logo Tut Wuri Handayani"
              width="98"
              height="98"
              onerror="this.style.display='none';"
            >
          </div>

          <div class="kicker-pill">${escapeHtml(meta.kicker)}</div>
          <h1 class="doc-title">${escapeHtml(meta.docTitle)}</h1>
          <div class="doc-subtitle">${escapeHtml(meta.docSub)}</div>

          <div class="divider-accent" aria-hidden="true">
            <span class="bar"></span>
            <span class="dot"></span>
            <span class="bar"></span>
          </div>

          <div class="highlight-subject">${escapeHtml(mapelDisplay)}</div>
          ${kelasLabel ? `<div class="highlight-class">${escapeHtml(kelasLabel)}</div>` : ''}
        </div>

        <div class="meta-card">
          <table class="meta-table">
            <tr>
              <td class="lbl">Satuan Pendidikan</td>
              <td class="sep">:</td>
              <td class="val">${escapeHtml(namaSekolah)}</td>
            </tr>
            <tr>
              <td class="lbl">Mata Pelajaran</td>
              <td class="sep">:</td>
              <td class="val">${escapeHtml(mapelDisplay)}</td>
            </tr>
            <tr>
              <td class="lbl">Kelas / Fase</td>
              <td class="sep">:</td>
              <td class="val">${escapeHtml(kelasLabel || '-')}</td>
            </tr>
            ${meta.showSemester ? `
              <tr>
                <td class="lbl">Semester</td>
                <td class="sep">:</td>
                <td class="val">${escapeHtml(semClean)} (${semClean === 'II' ? 'Genap' : 'Ganjil'})</td>
              </tr>
            ` : ''}
            <tr>
              <td class="lbl">Tahun Pelajaran</td>
              <td class="sep">:</td>
              <td class="val">${escapeHtml(tahunPelajaran)}</td>
            </tr>
            <tr>
              <td class="lbl">Disusun Oleh</td>
              <td class="sep">:</td>
              <td class="val">
                ${escapeHtml(namaGuru)}
                <div class="meta-sub">${escapeHtml(guruRoleLabel)}${hasNip ? ` · NIP. ${escapeHtml(nipClean)}` : ''}</div>
              </td>
            </tr>
          </table>
        </div>
      </main>

      <footer class="cover-footer">
        <div class="school-foot-name">${escapeHtml(namaSekolah)}</div>
        <div class="school-foot-addr">${escapeHtml(alamatSekolah)} · NPSN ${escapeHtml(npsn)}</div>
        <div class="school-foot-tp">TAHUN PELAJARAN ${escapeHtml(tahunPelajaran)}</div>
      </footer>
    </div>
  </section>
</body>
</html>`;

  printHtmlDocument(html, { title: titleStr, skipKop: true });
}
