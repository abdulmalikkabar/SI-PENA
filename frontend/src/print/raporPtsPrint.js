import { escapeHtml } from '../lib/ui.js';
import { printHtmlDocument } from './absenPrint.js';

function deskripsiKualitatifPts(nilai, kktp = 70) {
  if (nilai === null || nilai === undefined || nilai === '') return '-';
  const n = Number(nilai);
  if (!isFinite(n)) return '-';
  if (n >= 90) return 'Sangat berkembang dan melampaui kriteria ketercapaian tujuan pembelajaran.';
  if (n >= kktp) return 'Berkembang sesuai harapan dan telah mencapai tujuan pembelajaran.';
  return 'Mulai berkembang dan memerlukan pendampingan penguatan pada materi esensial.';
}

/**
 * Cetak Cover Rapor PTS A4 Portrait (Tunggal atau Massal 1 Kelas) via window.onafterprint.
 */
export function printCoverRaporPts({
  raporData,
  siswaSubset = null
}) {
  if (!raporData) return;
  const sekolah = raporData.sekolah || {};
  const list = siswaSubset || raporData.siswa || [];
  if (list.length === 0) return;

  const pages = list.map((s) => {
    const nisGabung = [s.nis || '-', s.nisn || '-'].join(' / ');
    return `
      <section class="cover-sheet">
        <div class="cover-frame-outer">
          <div class="cover-frame-inner">
            <div style="margin-top:4mm;">
              <img
                src="/logo-tutwuri.png"
                alt="Logo Tut Wuri Handayani"
                width="96"
                height="96"
                style="object-fit:contain;"
                onerror="this.style.display='none';this.nextElementSibling.style.display='flex';"
              >
              <div class="logo-fallback">[LOGO TUT WURI]</div>

              <div class="cover-main-title">
                LAPORAN HASIL<br>
                PENILAIAN TENGAH SEMESTER (PTS)
              </div>
              <div class="cover-sub-title">SEKOLAH DASAR (SD)</div>
              <div class="gold-bar"></div>
            </div>

            <div>
              <div class="student-label">Nama Peserta Didik:</div>
              <div class="student-box">${escapeHtml(s.nama)}</div>

              <div class="student-label" style="margin-top:6mm;">NIS / NISN:</div>
              <div class="student-box mono-val">${escapeHtml(nisGabung)}</div>
            </div>

            <div class="cover-bottom">
              <div class="school-name">${escapeHtml(sekolah.nama || 'SDN 15 BUNGA PASANG')}</div>
              <div class="school-meta">NPSN: ${escapeHtml(sekolah.npsn || '10302160')}</div>
              <div class="school-meta">${escapeHtml(sekolah.alamat || 'JL. BUNGA PASANG I')}</div>
              <div class="ministry-foot">
                KEMENTERIAN PENDIDIKAN DASAR DAN MENENGAH<br>
                REPUBLIK INDONESIA
              </div>
            </div>
          </div>
        </div>
      </section>
    `;
  }).join('');

  const html = `<!doctype html>
<html lang="id">
<head>
  <meta charset="UTF-8">
  <title>Cover Rapor PTS - ${escapeHtml(raporData.kelas)}</title>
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
      color: #111111;
      font-family: 'Source Sans 3', Arial, sans-serif;
    }
    .cover-sheet {
      width: 186mm;
      height: 273mm;
      margin: 0 auto;
      page-break-after: always;
      break-after: page;
    }
    .cover-sheet:last-child {
      page-break-after: auto;
      break-after: auto;
    }
    .cover-frame-outer {
      width: 100%;
      height: 100%;
      border: 4.5pt solid #16294d;
      padding: 4mm;
      display: flex;
    }
    .cover-frame-inner {
      flex: 1;
      border: 1.6pt solid #a97c26;
      padding: 14mm 16mm;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      text-align: center;
    }
    .logo-fallback {
      display: none;
      width: 96px;
      height: 96px;
      margin: 0 auto;
      border: 1.5pt dashed #a97c26;
      align-items: center;
      justify-content: center;
      font-size: 8pt;
      font-weight: 700;
      color: #16294d;
    }
    .cover-main-title {
      font-family: 'Libre Baskerville', Georgia, serif;
      font-size: 17pt;
      font-weight: 700;
      color: #16294d;
      line-height: 1.4;
      margin-top: 8mm;
    }
    .cover-sub-title {
      font-size: 13pt;
      font-weight: 700;
      color: #333333;
      margin-top: 2mm;
      letter-spacing: 1px;
    }
    .gold-bar {
      width: 68mm;
      height: 2pt;
      background: #a97c26;
      margin: 5mm auto 0;
    }
    .student-label {
      font-size: 11pt;
      font-weight: 600;
      color: #333333;
      margin-bottom: 2mm;
    }
    .student-box {
      width: 124mm;
      margin: 0 auto;
      border: 1.4pt solid #16294d;
      padding: 3.5mm 5mm;
      font-size: 13pt;
      font-weight: 700;
      color: #111111;
      background: #fafbfd;
    }
    .mono-val {
      font-family: Consolas, 'Courier New', monospace;
      font-size: 12pt;
    }
    .school-name {
      font-family: 'Libre Baskerville', Georgia, serif;
      font-size: 14pt;
      font-weight: 700;
      color: #16294d;
    }
    .school-meta {
      font-size: 10.5pt;
      color: #333333;
      margin-top: 1mm;
    }
    .ministry-foot {
      margin-top: 7mm;
      padding-top: 4mm;
      border-top: 1pt solid #a97c26;
      font-size: 11pt;
      font-weight: 700;
      color: #16294d;
      line-height: 1.4;
    }
  </style>
</head>
<body>
  ${pages}
</body>
</html>`;

  printHtmlDocument(html, { skipKop: true });
}

/**
 * Cetak Lembar Rapor PTS A4 Portrait (Tunggal atau Massal 1 Kelas):
 * - format 'RINGKAS' (default): 1 halaman A4 ringkas (Identitas, Muatan Pelajaran Wajib,
 *   Mata Pelajaran Pilihan, Keterangan Total Nilai, dan TTD 3 pihak sesuai EYD V).
 * - format 'LENGKAP': versi lengkap dengan Keterangan Capaian, Rata-rata, Ketidakhadiran,
 *   dan Catatan Wali Kelas.
 */
export function printLembarRaporPts({
  raporData,
  siswaSubset = null,
  opsiFaseAOverride = '',
  tempatTanggalOverride = '',
  format = 'RINGKAS'
}) {
  if (!raporData) return;
  const sekolah = raporData.sekolah || {};
  const list = siswaSubset || raporData.siswa || [];
  if (list.length === 0) return;

  const isFaseA = String(raporData.fase || '').toUpperCase() === 'A';
  const opsiFaseA = String(opsiFaseAOverride || raporData.opsiRaporFaseA || 'DENGAN_ANGKA').toUpperCase();
  const hideNumbers = isFaseA && opsiFaseA === 'TANPA_ANGKA';
  const tempatTanggal = tempatTanggalOverride || raporData.tempatTanggalPts || 'Bunga Pasang, 10 Oktober 2026';
  const isLengkap = String(format || 'RINGKAS').toUpperCase() === 'LENGKAP';

  const wajib = raporData.mapelWajib || [];
  const pilihan = raporData.mapelPilihan || [];
  const mulok = raporData.mapelMulok || [];
  const pilihanDanMulok = [...pilihan, ...mulok];
  const wali = raporData.waliKelas || { nama: '.........................', nip: '-' };
  const ks = raporData.kepsek || { jabatan: 'Plt. Kepala Sekolah', nama: '.........................', nip: '-' };
  const semKode = String(raporData.semester || 'I').toUpperCase();
  const semTextLengkap = semKode === 'II' ? 'II (Dua)' : 'I (Satu)';
  const kelasSingkat = String(raporData.kelas || '').replace(/^kelas\s+/i, '').trim() || raporData.kelas || '-';
  const suffixFormat = isLengkap ? ' Lengkap' : '';
  const docTitle = list.length === 1
    ? `Rapor PTS${suffixFormat} - ${list[0].nama} - ${raporData.kelas}`
    : `Rapor PTS${suffixFormat} - ${raporData.kelas}`;

  if (isLengkap) {
    const renderLengkapRows = (arr, s) => arr.map((m, idx) => {
      const val = s.nilaiMapel ? s.nilaiMapel[m.id_mapel] : null;
      const kktp = Number(m.kktp_min || 70);
      if (hideNumbers) {
        return `
          <tr>
            <td class="c-no">${idx + 1}</td>
            <td class="c-mapel">${escapeHtml(m.nama_cetak_pts)}</td>
            <td class="c-ket">${escapeHtml(deskripsiKualitatifPts(val, kktp))}</td>
          </tr>
        `;
      }
      return `
        <tr>
          <td class="c-no">${idx + 1}</td>
          <td class="c-mapel">${escapeHtml(m.nama_cetak_pts)}</td>
          <td class="c-nilai">${val !== null && val !== undefined ? val : '-'}</td>
          <td class="c-ket">${escapeHtml(deskripsiKualitatifPts(val, kktp))}</td>
        </tr>
      `;
    }).join('');

    const pagesLengkap = list.map((s) => {
      const abs = s.ketidakhadiran || { sakit: 0, izin: 0, alpa: 0 };
      return `
        <section class="rapor-page">
          <div class="rapor-title">LAPORAN HASIL PENILAIAN TENGAH SEMESTER (PTS)</div>

          <table class="identitas-table">
            <tr>
              <td class="id-lbl">Nama Peserta Didik</td>
              <td class="id-sep">:</td>
              <td class="id-val"><strong>${escapeHtml(s.nama)}</strong></td>
              <td class="id-lbl">Kelas</td>
              <td class="id-sep">:</td>
              <td class="id-val">${escapeHtml(raporData.kelas)}</td>
            </tr>
            <tr>
              <td class="id-lbl">NIS/NISN</td>
              <td class="id-sep">:</td>
              <td class="id-val">${escapeHtml((s.nis || '-') + ' / ' + (s.nisn || '-'))}</td>
              <td class="id-lbl">Fase</td>
              <td class="id-sep">:</td>
              <td class="id-val">${escapeHtml(raporData.fase || '-')}</td>
            </tr>
            <tr>
              <td class="id-lbl">Nama Sekolah</td>
              <td class="id-sep">:</td>
              <td class="id-val">${escapeHtml(sekolah.nama || 'SDN 15 Bunga Pasang')}</td>
              <td class="id-lbl">Semester</td>
              <td class="id-sep">:</td>
              <td class="id-val">${escapeHtml(semTextLengkap)}</td>
            </tr>
            <tr>
              <td class="id-lbl">Alamat</td>
              <td class="id-sep">:</td>
              <td class="id-val">${escapeHtml(sekolah.alamat || 'Jl. Bunga Pasang I')}</td>
              <td class="id-lbl">Tahun Pelajaran</td>
              <td class="id-sep">:</td>
              <td class="id-val">${escapeHtml(raporData.tahunPelajaran || '-')}</td>
            </tr>
          </table>

          <table class="nilai-table">
            <thead>
              <tr>
                <th style="width:10mm;">No.</th>
                <th style="width:${hideNumbers ? '76mm' : '68mm'};">Muatan Pelajaran</th>
                ${hideNumbers ? '' : '<th style="width:20mm;">Nilai Akhir</th>'}
                <th>Keterangan Capaian</th>
              </tr>
            </thead>
            <tbody>
              <tr class="group-row">
                <td colspan="${hideNumbers ? 3 : 4}">Muatan Pelajaran Wajib</td>
              </tr>
              ${renderLengkapRows(wajib, s)}

              ${pilihan.length > 0 ? `
                <tr class="group-row">
                  <td colspan="${hideNumbers ? 3 : 4}">Mata Pelajaran Pilihan</td>
                </tr>
                ${renderLengkapRows(pilihan, s)}
              ` : ''}

              ${mulok.length > 0 ? `
                <tr class="group-row">
                  <td colspan="${hideNumbers ? 3 : 4}">Muatan Lokal</td>
                </tr>
                ${renderLengkapRows(mulok, s)}
              ` : ''}

              ${!hideNumbers ? `
                <tr class="total-row">
                  <td colspan="2" style="text-align:right;padding-right:3mm;">Total Nilai</td>
                  <td class="c-nilai">${s.totalNilai !== null && s.totalNilai !== undefined ? s.totalNilai : '-'}</td>
                  <td style="font-size:8.5pt;">Rata-rata: <strong>${s.rataRata !== null && s.rataRata !== undefined ? s.rataRata : '-'}</strong> (${s.mapelTerisi} muatan pelajaran)</td>
                </tr>
              ` : ''}
            </tbody>
          </table>

          <div class="bottom-split">
            <div>
              <div class="sub-box-title">Ketidakhadiran</div>
              <table class="absen-mini">
                <tr>
                  <td>Sakit</td>
                  <td style="width:6mm;text-align:center;">:</td>
                  <td style="width:24mm;">${abs.sakit || 0} hari</td>
                </tr>
                <tr>
                  <td>Izin</td>
                  <td style="text-align:center;">:</td>
                  <td>${abs.izin || 0} hari</td>
                </tr>
                <tr>
                  <td>Tanpa Keterangan</td>
                  <td style="text-align:center;">:</td>
                  <td>${abs.alpa || 0} hari</td>
                </tr>
              </table>
            </div>

            <div>
              <div class="sub-box-title">Catatan Wali Kelas</div>
              <div class="catatan-box">
                ${escapeHtml(s.catatanWali || 'Terus tingkatkan semangat belajar, kedisiplinan, dan keaktifan di kelas.')}
              </div>
            </div>
          </div>

          <div class="ttd-top-row">
            <div class="ttd-cell">
              <div>Mengetahui,<br>Orang Tua/Wali Murid</div>
              <div class="ttd-space"></div>
              <div class="ttd-line">(............................................)</div>
            </div>
            <div class="ttd-cell">
              <div>${escapeHtml(tempatTanggal)}<br>Wali ${escapeHtml(raporData.kelas)}</div>
              <div class="ttd-space"></div>
              <div class="ttd-name">${escapeHtml(wali.nama)}</div>
              <div>NIP ${escapeHtml(wali.nip)}</div>
            </div>
          </div>

          <div class="ttd-kepsek-row">
            <div class="ttd-cell">
              <div>Mengetahui,<br>${escapeHtml(ks.jabatan || 'Plt. Kepala Sekolah')}</div>
              <div class="ttd-space"></div>
              <div class="ttd-name">${escapeHtml(ks.nama)}</div>
              <div>NIP ${escapeHtml(ks.nip)}</div>
            </div>
          </div>
        </section>
      `;
    }).join('');

    const htmlLengkap = `<!doctype html>
<html lang="id">
<head>
  <meta charset="UTF-8">
  <title>${escapeHtml(docTitle)}</title>
  <style>
    @page { size: A4 portrait; margin: 11mm 13mm; }
    * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    html, body { margin: 0; padding: 0; background: #ffffff; color: #111111; font-family: Arial, Helvetica, sans-serif; font-size: 9pt; }
    .rapor-page { width: 100%; max-width: 184mm; margin: 0 auto; page-break-after: always; break-after: page; }
    .rapor-page:last-child { page-break-after: auto; break-after: auto; }
    .rapor-title { text-align: center; font-size: 11.5pt; font-weight: 700; letter-spacing: 0.3px; padding: 6mm 0 2.5mm; border-bottom: 1.4pt solid #111111; margin-bottom: 3.5mm; }
    .identitas-table { width: 100%; border-collapse: collapse; margin-bottom: 3.5mm; font-size: 8.8pt; }
    .identitas-table td { padding: 0.9mm 1mm; vertical-align: top; }
    .id-lbl { width: 34mm; color: #222; white-space: nowrap; }
    .id-sep { width: 3mm; }
    .id-val { width: 57mm; }
    .nilai-table { width: 100%; border-collapse: collapse; table-layout: fixed; font-size: 8.6pt; }
    .nilai-table th, .nilai-table td { border: 0.6pt solid #111111; padding: 1.4mm 2mm; vertical-align: middle; line-height: 1.25; }
    .nilai-table thead th { background: #e8eef7; font-weight: 700; text-align: center; }
    .group-row td { background: #f4f6f9; font-weight: 700; padding: 1.2mm 2mm; }
    .total-row td { background: #f4f6f9; font-weight: 700; }
    .c-no { text-align: center; }
    .c-mapel { text-align: left; }
    .c-nilai { text-align: center; font-weight: 700; font-size: 9.2pt; }
    .c-ket { text-align: left; font-size: 8.1pt; }
    .bottom-split { display: grid; grid-template-columns: 68mm 1fr; gap: 5mm; margin-top: 3.5mm; align-items: start; }
    .sub-box-title { font-weight: 700; font-size: 8.8pt; margin-bottom: 1.2mm; }
    .absen-mini { width: 100%; border-collapse: collapse; font-size: 8.5pt; }
    .absen-mini td { border: 0.6pt solid #111111; padding: 1.3mm 2mm; }
    .catatan-box { border: 0.6pt solid #111111; min-height: 19mm; padding: 2mm 2.5mm; font-size: 8.5pt; line-height: 1.35; }
    .ttd-top-row { display: grid; grid-template-columns: 1fr 1fr; margin-top: 5mm; text-align: center; font-size: 8.8pt; page-break-inside: avoid; }
    .ttd-kepsek-row { display: flex; justify-content: center; margin-top: 3mm; text-align: center; font-size: 8.8pt; page-break-inside: avoid; }
    .ttd-space { height: 14mm; }
    .ttd-name { font-weight: 700; text-decoration: underline; }
  </style>
</head>
<body>
  ${pagesLengkap}
</body>
</html>`;

    printHtmlDocument(htmlLengkap, { skipKop: true });
    return;
  }

  const renderMapelRows = (arr, s) => arr.map((m, idx) => {
    const val = s.nilaiMapel ? s.nilaiMapel[m.id_mapel] : null;
    const kktp = Number(m.kktp_min || 70);
    if (hideNumbers) {
      return `
        <tr>
          <td class="c-no">${idx + 1}</td>
          <td class="c-mapel">${escapeHtml(m.nama_cetak_pts)}</td>
          <td class="c-ket">${escapeHtml(deskripsiKualitatifPts(val, kktp))}</td>
        </tr>
      `;
    }
    return `
      <tr>
        <td class="c-no">${idx + 1}</td>
        <td class="c-mapel">${escapeHtml(m.nama_cetak_pts)}</td>
        <td class="c-nilai">${val !== null && val !== undefined ? val : '-'}</td>
      </tr>
    `;
  }).join('');

  const pages = list.map((s) => `
      <section class="rapor-page">
        <div class="rapor-title">
          <div>LAPORAN PENILAIAN TENGAH SEMESTER</div>
          <div>(RAPOR PTS)</div>
        </div>

        <table class="identitas-table">
          <tr>
            <td class="id-lbl">Nama Peserta Didik</td>
            <td class="id-sep">:</td>
            <td class="id-val">${escapeHtml(String(s.nama || '').toUpperCase())}</td>
            <td class="id-lbl-r">Kelas</td>
            <td class="id-sep">:</td>
            <td class="id-val-r">${escapeHtml(kelasSingkat)}</td>
          </tr>
          <tr>
            <td class="id-lbl">NISN</td>
            <td class="id-sep">:</td>
            <td class="id-val">${escapeHtml(s.nisn || s.nis || '-')}</td>
            <td class="id-lbl-r">Fase</td>
            <td class="id-sep">:</td>
            <td class="id-val-r">${escapeHtml(raporData.fase || '-')}</td>
          </tr>
          <tr>
            <td class="id-lbl">Sekolah</td>
            <td class="id-sep">:</td>
            <td class="id-val">${escapeHtml(sekolah.nama || 'SDN 15 Bunga Pasang')}</td>
            <td class="id-lbl-r">Semester</td>
            <td class="id-sep">:</td>
            <td class="id-val-r">${escapeHtml(semKode)}</td>
          </tr>
          <tr>
            <td class="id-lbl">Alamat</td>
            <td class="id-sep">:</td>
            <td class="id-val">${escapeHtml(sekolah.alamat || 'Jl. Bunga Pasang I')}</td>
            <td class="id-lbl-r">Tahun Pelajaran</td>
            <td class="id-sep">:</td>
            <td class="id-val-r">${escapeHtml(raporData.tahunPelajaran || '-')}</td>
          </tr>
        </table>

        <div class="table-wrap">
          <table class="nilai-table">
            <colgroup>
              <col style="width:15mm;">
              <col>
              <col style="width:${hideNumbers ? '62mm' : '22mm'};">
            </colgroup>
            <thead>
              <tr>
                <th class="col-no">No.</th>
                <th class="col-mapel">Muatan Pelajaran</th>
                ${hideNumbers ? '<th class="col-ket">Keterangan Capaian</th>' : '<th class="col-nilai">Nilai</th>'}
              </tr>
            </thead>
            <tbody>
              ${renderMapelRows(wajib, s)}
            </tbody>
          </table>

          ${pilihanDanMulok.length > 0 ? `
            <table class="nilai-table sub-table">
              <colgroup>
                <col style="width:15mm;">
                <col>
                <col style="width:${hideNumbers ? '62mm' : '22mm'};">
              </colgroup>
              <tbody>
                <tr class="sec-head-row">
                  <td colspan="3">MATA PELAJARAN PILIHAN</td>
                </tr>
                ${renderMapelRows(pilihanDanMulok, s)}
              </tbody>
            </table>
          ` : ''}

          ${!hideNumbers ? `
            <table class="nilai-table sub-table">
              <colgroup>
                <col>
                <col style="width:22mm;">
              </colgroup>
              <tbody>
                <tr class="sec-head-row">
                  <td colspan="2">KETERANGAN</td>
                </tr>
                <tr>
                  <td class="ket-lbl">Total Nilai</td>
                  <td class="c-nilai col-nilai">${s.totalNilai !== null && s.totalNilai !== undefined ? s.totalNilai : '-'}</td>
                </tr>
              </tbody>
            </table>
          ` : ''}
        </div>

        <div class="ttd-top-row">
          <div class="ttd-cell">
            <div>Mengetahui,<br>Orang Tua/Wali Murid</div>
            <div class="ttd-space"></div>
            <div class="ttd-line">.....................................</div>
          </div>
          <div class="ttd-cell">
            <div>${escapeHtml(tempatTanggal)}<br>Wali Kelas</div>
            <div class="ttd-space"></div>
            <div class="ttd-name">${escapeHtml(wali.nama)}</div>
            <div>NIP ${escapeHtml(wali.nip)}</div>
          </div>
        </div>

        <div class="ttd-kepsek-row">
          <div class="ttd-cell">
            <div>Mengetahui,<br>${escapeHtml(ks.jabatan || 'Plt. Kepala Sekolah')}</div>
            <div class="ttd-space"></div>
            <div class="ttd-name">${escapeHtml(ks.nama)}</div>
            <div>NIP ${escapeHtml(ks.nip)}</div>
          </div>
        </div>
      </section>
    `).join('');

  const html = `<!doctype html>
<html lang="id">
<head>
  <meta charset="UTF-8">
  <title>${escapeHtml(docTitle)}</title>
  <style>
    @page {
      size: A4 portrait;
      margin: 12mm 16mm;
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
      font-family: 'Times New Roman', Georgia, serif;
      font-size: 10pt;
      line-height: 1.3;
    }
    .rapor-page {
      width: 100%;
      max-width: 184mm;
      margin: 0 auto;
      page-break-after: always;
      break-after: page;
    }
    .rapor-page:last-child {
      page-break-after: auto;
      break-after: auto;
    }
    .rapor-title {
      text-align: center;
      font-size: 12pt;
      font-weight: 700;
      line-height: 1.35;
      margin: 6mm 0 5mm;
    }
    .identitas-table {
      width: 100%;
      border-collapse: collapse;
      margin-bottom: 6mm;
      font-size: 9.8pt;
    }
    .identitas-table td {
      padding: 0.9mm 1mm;
      vertical-align: top;
    }
    .id-lbl { width: 35mm; }
    .id-sep { width: 3mm; text-align: center; }
    .id-val { width: 66mm; }
    .id-lbl-r { width: 31mm; }
    .id-val-r { width: 32mm; }
    .table-wrap {
      width: 84%;
      margin: 0 auto;
    }
    .nilai-table {
      width: 100%;
      border-collapse: collapse;
      table-layout: fixed;
      font-size: 10pt;
    }
    .nilai-table.sub-table {
      margin-top: 4.5mm;
    }
    .nilai-table th,
    .nilai-table td {
      border: 0.75pt solid #111111;
      padding: 1.8mm 2.4mm;
      vertical-align: middle;
      line-height: 1.25;
    }
    .nilai-table thead th {
      font-weight: 700;
      text-align: center;
      padding: 2.6mm 2.4mm;
    }
    .col-no { width: 15mm; }
    .col-mapel { width: auto; }
    .col-nilai { width: 22mm; }
    .col-ket { width: 62mm; }
    .sec-head-row td {
      font-weight: 700;
      text-align: left;
      padding: 2.2mm 2.4mm;
    }
    .ket-lbl {
      font-weight: 700;
      text-align: left;
    }
    .c-no { text-align: center; width: 15mm; }
    .c-mapel { text-align: left; }
    .c-nilai { text-align: center; width: 22mm; }
    .c-ket { text-align: left; font-size: 9pt; }
    .ttd-top-row {
      display: grid;
      grid-template-columns: 1fr 1fr;
      margin-top: 8mm;
      text-align: center;
      font-size: 10pt;
      page-break-inside: avoid;
    }
    .ttd-kepsek-row {
      display: flex;
      justify-content: center;
      margin-top: 5mm;
      text-align: center;
      font-size: 10pt;
      page-break-inside: avoid;
    }
    .ttd-space {
      height: 18mm;
    }
    .ttd-name {
      font-weight: 700;
      text-decoration: underline;
    }
  </style>
</head>
<body>
  ${pages}
</body>
</html>`;

  printHtmlDocument(html, { skipKop: true });
}
