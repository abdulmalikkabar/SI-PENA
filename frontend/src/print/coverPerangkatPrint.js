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
      docTitle: 'PROGRAM TAHUNAN',
      docSub: `(PROTA) · TAHUN PELAJARAN ${tahunPelajaran}`,
      pdfPrefix: 'Cover Program Tahunan (Prota)',
      showSemester: false
    };
  }
  if (j === 'PROMES') {
    return {
      docTitle: 'PROGRAM SEMESTER',
      docSub: `(PROMES) · SEMESTER ${semLabel.toUpperCase()}`,
      pdfPrefix: `Cover Program Semester ${semester} (Promes)`,
      showSemester: true
    };
  }
  return {
    docTitle: 'MODUL AJAR',
    docSub: 'PEMBELAJARAN MENDALAM · KURIKULUM MERDEKA',
    pdfPrefix: 'Cover Modul Ajar',
    showSemester: true
  };
}

/**
 * Cetak Cover resmi A4 Portrait simetris (210mm x 297mm, padding 12mm, tanpa CDN font)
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
  kepsek = null,
  config = {}
}) {
  const namaSekolah = String(config.nama_sekolah || 'SDN 15 BUNGA PASANG').replace(/^UPT\s+/i, '').trim();
  const alamatSekolah = config.alamat_sekolah || 'JL. BUNGA PASANG I';
  const npsn = config.npsn || '10302160';
  const ks = kepsek || { jabatan: 'Plt. Kepala Sekolah', nama: '.........................', nip: '-' };
  const faseFinal = fase || resolveFaseFromKelas(kelas);
  const semClean = String(semester || 'I').toUpperCase() === 'II' ? 'II' : 'I';
  const meta = getCoverMetaByJenis(jenis, { tahunPelajaran, semester: semClean });
  const mapelDisplay = String(mapel || '').trim() || 'Semua Mata Pelajaran';
  const guruRoleLabel = labelGuru || (mapel && /PAI|AGAMA|PJOK/i.test(mapel) ? `Guru ${mapelDisplay}` : 'Guru Kelas');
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
      color: #161616;
      font-family: 'Segoe UI', Arial, sans-serif;
    }
    .cover-sheet {
      width: 210mm;
      height: 297mm;
      padding: 12mm;
      margin: 0 auto;
      display: flex;
    }
    .cover-outer {
      width: 100%;
      height: 100%;
      border: 4.5pt solid #16294d;
      padding: 4mm;
      display: flex;
    }
    .cover-inner {
      flex: 1;
      border: 1.6pt solid #a97c26;
      padding: 13mm 14mm 11mm;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      text-align: center;
    }
    .instansi-top {
      font-size: 11pt;
      font-weight: 700;
      letter-spacing: 0.7px;
      color: #16294d;
      line-height: 1.45;
    }
    .logo-slot {
      margin: 7mm auto 5mm;
      display: flex;
      justify-content: center;
      align-items: center;
      min-height: 92px;
    }
    .doc-title {
      font-family: Georgia, 'Times New Roman', serif;
      font-size: 22pt;
      font-weight: 700;
      color: #16294d;
      letter-spacing: 0.8px;
      margin: 2mm 0 2mm;
    }
    .doc-subtitle {
      font-size: 11pt;
      font-weight: 600;
      color: #475569;
      margin-bottom: 5mm;
      letter-spacing: 0.4px;
    }
    .divider-gold {
      width: 76mm;
      height: 2pt;
      background: #a97c26;
      margin: 0 auto 7mm;
    }
    .meta-box {
      width: 132mm;
      margin: 0 auto;
      border: 1.2pt solid #16294d;
      background: #f8fafc;
      padding: 5mm 7mm;
      text-align: left;
      font-size: 10.8pt;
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
    .meta-table td.sep { width: 4mm; }
    .meta-table td.val { font-weight: 700; color: #161616; }
    .ttd-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 10mm;
      margin-top: 7mm;
      text-align: center;
      font-size: 10.2pt;
    }
    .ttd-role { font-weight: 600; min-height: 11mm; }
    .ttd-space { height: 18mm; }
    .ttd-name { font-weight: 700; text-decoration: underline; }
    .school-foot {
      border-top: 1pt solid #a97c26;
      padding-top: 4mm;
      margin-top: 5mm;
    }
    .school-foot-name {
      font-family: Georgia, 'Times New Roman', serif;
      font-size: 13pt;
      font-weight: 700;
      color: #16294d;
    }
    .school-foot-addr {
      font-size: 9.2pt;
      color: #525252;
      margin-top: 1mm;
    }
  </style>
</head>
<body>
  <section class="cover-sheet">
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
              width="90"
              height="90"
              onerror="this.style.display='none';"
            >
          </div>

          <div class="doc-title">${escapeHtml(meta.docTitle)}</div>
          <div class="doc-subtitle">${escapeHtml(meta.docSub)}</div>
          <div class="divider-gold"></div>

          <div class="meta-box">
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
                <td class="val">${escapeHtml(kelas)}${faseFinal ? ` (Fase ${escapeHtml(faseFinal)})` : ''}</td>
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
                <td class="lbl">Penyusun</td>
                <td class="sep">:</td>
                <td class="val">${escapeHtml(namaGuru)}</td>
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
              <div class="ttd-role"><br>${escapeHtml(guruRoleLabel)}</div>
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
  </section>
</body>
</html>`;

  printHtmlDocument(html, { title: titleStr, skipKop: true });
}
