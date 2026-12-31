import { hitungPeringkatSemester, halamanRekap } from '../../lib/rekapMapel.js';
import { escapeHtml } from '../lib/ui.js';
import { printHtmlDocument, resolveKopSuratUrl } from './absenPrint.js';

function renderJudulPenilaian(judulDokumen, subJudul) {
  return `<header style="text-align:center;margin:0 0 3mm">
    <div class="kop-judul">${escapeHtml(judulDokumen)}</div>
    ${subJudul ? `<div class="kop-sub">${escapeHtml(subJudul)}</div>` : ''}
  </header>`;
}

function renderKopPenilaian(config = {}, judulDokumen = '', subJudul = '') {
  const kopUrl = resolveKopSuratUrl(config);
  if (kopUrl) {
    return `
      <div class="sipena-kop-banner" style="margin-bottom:3mm;">
        <img src="${kopUrl}" alt="Kop Surat Sekolah">
      </div>
      ${renderJudulPenilaian(judulDokumen, subJudul)}
    `;
  }
  const namaSekolah = config.nama_sekolah || 'SDN 15 BUNGA PASANG';
  const alamatSekolah = config.alamat_sekolah || 'JL. BUNGA PASANG I';
  const npsn = config.npsn || '10302160';

  return `
    <div class="kop-wrap">
      <img
        src="/logo-tutwuri.png"
        alt="Logo Tut Wuri Handayani"
        width="54"
        height="54"
        style="object-fit:contain;"
        onerror="this.style.display='none';"
      >
      <div class="kop-text">
        <div class="kop-instansi">PEMERINTAH KABUPATEN PESISIR SELATAN - DINAS PENDIDIKAN DAN KEBUDAYAAN</div>
        <div class="kop-sekolah">${escapeHtml(namaSekolah)}</div>
        <div class="kop-alamat">${escapeHtml(alamatSekolah)} | NPSN: ${escapeHtml(npsn)}</div>
        <div class="kop-judul">${escapeHtml(judulDokumen)}</div>
        ${subJudul ? `<div class="kop-sub">${escapeHtml(subJudul)}</div>` : ''}
      </div>
    </div>
  `;
}

function renderTtdPenilaian({ kepsek = null, user = null, waliKelas = null, labelKanan = 'Guru Pengampu', tanggalKota = 'Bunga Pasang, ........................' }) {
  const ks = kepsek || { jabatan: 'Plt. Kepala Sekolah', nama: '.........................', nip: '-' };
  const isGuru = user && (user.role === 'WALI' || user.role === 'GURU_MAPEL');
  const kananNama = isGuru
    ? (user.nama || '.........................')
    : (waliKelas && waliKelas.nama ? waliKelas.nama : '.........................');
  const kananNip = isGuru
    ? (user.nip || '-')
    : (waliKelas && waliKelas.nip ? waliKelas.nip : '-');

  return `
    <div class="ttd-pair">
      <div>
        <div>Mengetahui,<br>${escapeHtml(ks.jabatan || 'Plt. Kepala Sekolah')}</div>
        <div class="ttd-space"></div>
        <div class="ttd-name">${escapeHtml(ks.nama || '.........................')}</div>
        <div>NIP. ${escapeHtml(ks.nip || '-')}</div>
      </div>
      <div>
        <div>${escapeHtml(tanggalKota)}<br>${escapeHtml(labelKanan)}</div>
        <div class="ttd-space"></div>
        <div class="ttd-name">${escapeHtml(kananNama)}</div>
        <div>NIP. ${escapeHtml(kananNip)}</div>
      </div>
    </div>
  `;
}

function basePrintShell({ title, orientation = 'portrait', bodyHtml, extraCss = '' }) {
  const margin = orientation === 'landscape' ? '9mm 10mm' : '11mm 13mm';
  return `<!doctype html>
<html lang="id">
<head>
  <meta charset="UTF-8">
  <title>${escapeHtml(title)}</title>
  <style>
    @page {
      size: A4 ${orientation};
      margin: ${margin};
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
      font-size: 8.8pt;
      line-height: 1.35;
    }
    .kop-wrap {
      display: flex;
      align-items: center;
      gap: 4mm;
      border-bottom: 1.6pt solid #16294d;
      padding-bottom: 2.2mm;
      margin-bottom: 3mm;
    }
    .kop-text {
      flex: 1;
      text-align: center;
    }
    .kop-instansi {
      font-size: 9.5pt;
      font-weight: 700;
      color: #16294d;
    }
    .kop-sekolah {
      font-size: 12.5pt;
      font-weight: 700;
      color: #111111;
    }
    .kop-alamat {
      font-size: 8.2pt;
      color: #444444;
    }
    .kop-judul {
      font-size: 10.5pt;
      font-weight: 700;
      color: #16294d;
      margin-top: 1.2mm;
    }
    .kop-sub {
      font-size: 8.4pt;
      color: #333333;
      margin-top: 0.5mm;
    }
    .meta-strip {
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      gap: 3mm;
      background: #f4f6f9;
      border: 0.5pt solid #bbbbbb;
      padding: 1.8mm 2.8mm;
      margin-bottom: 3mm;
      font-size: 8.5pt;
    }
    table.p-tbl {
      width: 100%;
      border-collapse: collapse;
      table-layout: ${orientation === 'landscape' ? 'auto' : 'fixed'};
    }
    table.p-tbl th,
    table.p-tbl td {
      border: 0.55pt solid #222222;
      padding: 1.4mm 1.8mm;
      vertical-align: middle;
      word-wrap: break-word;
      overflow-wrap: ${orientation === 'landscape' ? 'anywhere' : 'break-word'};
    }
    table.p-tbl thead th {
      background: #e5ecf6;
      font-weight: 700;
      text-align: center;
      font-size: 8.2pt;
    }
    .c { text-align: center; }
    .r { text-align: right; }
    .b { font-weight: 700; }
    .mono { font-family: Consolas, 'Courier New', monospace; font-size: 8pt; }
    .low { color: #a2191f; font-weight: 700; }
    .ttd-pair {
      display: grid;
      grid-template-columns: 1fr 1fr;
      margin-top: 7mm;
      text-align: center;
      font-size: 8.8pt;
      page-break-inside: avoid;
      break-inside: avoid;
    }
    .ttd-space { height: 14mm; }
    .ttd-name { font-weight: 700; text-decoration: underline; }
    ${extraCss}
  </style>
</head>
<body>
  ${bodyHtml}
</body>
</html>`;
}

export function printDaftarTp({
  tpList = [],
  kelas = '',
  mapel = '',
  kktpMin = 70,
  tahunPelajaran = '2026/2027',
  semester = 'I',
  config = {},
  user = null,
  kepsek = null
}) {
  const bodyHtml = `
    ${renderKopPenilaian(config, 'DAFTAR TUJUAN PEMBELAJARAN (TP)', `Semester ${semester} Tahun Pelajaran ${tahunPelajaran}`)}
    <div class="meta-strip">
      <span><strong>Kelas:</strong> ${escapeHtml(kelas)}</span>
      <span><strong>Muatan Pelajaran:</strong> ${escapeHtml(mapel)}</span>
      <span><strong>KKTP Minimal:</strong> ${Number(kktpMin || 70)}</span>
      <span><strong>Jumlah TP:</strong> ${tpList.length}</span>
    </div>
    <table class="p-tbl">
      <colgroup>
        <col style="width:10mm;">
        <col style="width:24mm;">
        <col>
        <col style="width:20mm;">
        <col style="width:24mm;">
      </colgroup>
      <thead>
        <tr>
          <th>No</th>
          <th>Kode TP</th>
          <th>Deskripsi Lengkap Tujuan Pembelajaran</th>
          <th>Bobot (%)</th>
          <th>Masuk PTS</th>
        </tr>
      </thead>
      <tbody>
        ${tpList.length === 0
          ? `<tr><td colspan="5" class="c" style="padding:8mm;">Belum ada Tujuan Pembelajaran tercatat.</td></tr>`
          : tpList.map((t, i) => `
            <tr>
              <td class="c">${i + 1}</td>
              <td class="c mono b">${escapeHtml(t.kodeTp || ('TP-' + (i + 1)))}</td>
              <td>${escapeHtml(t.deskripsiTp || '-')}</td>
              <td class="c">${Number(t.bobotPersen || 0)}</td>
              <td class="c">${t.masukPts !== false ? 'Ya' : 'Tidak'}</td>
            </tr>
          `).join('')}
      </tbody>
    </table>
    ${renderTtdPenilaian({ kepsek, user, labelKanan: `Guru ${mapel}` })}
  `;

  printHtmlDocument(basePrintShell({
    title: `Daftar TP - ${kelas} - ${mapel}`,
    orientation: 'portrait',
    bodyHtml
  }));
}

export function printAsesmenFormatif({
  siswaList = [],
  existingByStudent = {},
  jenisLabel = 'Formatif Proses Pembelajaran',
  targetLabel = '',
  kktpModeLabel = '',
  kelas = '',
  mapel = '',
  tahunPelajaran = '2026/2027',
  semester = 'I',
  config = {},
  user = null,
  kepsek = null
}) {
  const bodyHtml = `
    ${renderKopPenilaian(config, 'LEMBAR OBSERVASI ASESMEN FORMATIF', `${jenisLabel} (Tidak Masuk Pembagi Nilai Rapor)`)}
    <div class="meta-strip">
      <span><strong>Kelas:</strong> ${escapeHtml(kelas)}</span>
      <span><strong>Mapel:</strong> ${escapeHtml(mapel)}</span>
      <span><strong>Fokus / TP:</strong> ${escapeHtml(targetLabel || 'Umum')}</span>
      <span><strong>Pendekatan KKTP:</strong> ${escapeHtml(kktpModeLabel)}</span>
      <span><strong>Sem / TP:</strong> ${escapeHtml(semester)} / ${escapeHtml(tahunPelajaran)}</span>
    </div>
    <table class="p-tbl">
      <colgroup>
        <col style="width:9mm;">
        <col style="width:24mm;">
        <col style="width:44mm;">
        <col style="width:32mm;">
        <col>
        <col style="width:38mm;">
      </colgroup>
      <thead>
        <tr>
          <th>No</th>
          <th>NISN</th>
          <th>Nama Peserta Didik</th>
          <th>Tingkat Capaian</th>
          <th>Catatan Observasi Guru</th>
          <th>Tindak Lanjut</th>
        </tr>
      </thead>
      <tbody>
        ${siswaList.map((s, idx) => {
          const sKey = s.nisn || s.kunci;
          const rec = existingByStudent[sKey] || {};
          return `
            <tr>
              <td class="c">${idx + 1}</td>
              <td class="c mono">${escapeHtml(s.nisn || '-')}</td>
              <td>${escapeHtml(s.nama)}</td>
              <td class="c">${escapeHtml(rec.levelKktp || '')}</td>
              <td>${escapeHtml(rec.catatan || '')}</td>
              <td>${escapeHtml(rec.tindakLanjut || '')}</td>
            </tr>
          `;
        }).join('')}
      </tbody>
    </table>
    ${renderTtdPenilaian({ kepsek, user, labelKanan: `Guru ${mapel}` })}
  `;

  printHtmlDocument(basePrintShell({
    title: `Asesmen Formatif - ${kelas} - ${mapel}`,
    orientation: 'portrait',
    bodyHtml
  }));
}

function formatTanggalSingkat(raw) {
  const s = String(raw || '').trim();
  if (!s) return 'Tgl: -';
  const iso = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (iso) return `${iso[3].padStart(2, '0')}/${iso[2].padStart(2, '0')}/${iso[1]}`;
  return s;
}

export function printSumatifHarian({
  rekapBundle,
  showRemedialCols = false,
  config = {},
  user = null,
  kepsek = null
}) {
  if (!rekapBundle) return;
  const headers = rekapBundle.harian?.headers || [];
  const details = rekapBundle.harian?.details || {};
  const siswaList = rekapBundle.siswa || [];
  const kktp = Number(rekapBundle.kktpMin || 70);
  const pages = halamanRekap(siswaList);
  const kelasLabel = `Kelas ${String(rekapBundle.kelas || '').replace(/^kelas\s*/i, '')}`;
  const baseSub = `${kelasLabel} (Fase ${rekapBundle.fase || '-'}) | ${rekapBundle.mapel} | Semester ${rekapBundle.semester} TP ${rekapBundle.tahunPelajaran} | KKTP: ${kktp}`;

  const bodyHtml = pages.map(({ awal, siswa }, pageIdx) => `
    <section class="page-sheet">
      ${renderJudulPenilaian(
        'DAFTAR NILAI SUMATIF LINGKUP MATERI (HARIAN)',
        baseSub + (pages.length > 1 ? ` | Halaman ${pageIdx + 1} dari ${pages.length}` : '')
      )}
      <table class="p-tbl">
        <thead>
          <tr>
            <th scope="col" rowspan="${headers.length > 0 ? 2 : 1}">No.</th>
            <th scope="col" rowspan="${headers.length > 0 ? 2 : 1}">NISN</th>
            <th scope="col" rowspan="${headers.length > 0 ? 2 : 1}">Nama Peserta Didik</th>
            ${headers.map(h => `
              <th scope="col">
                <div>${escapeHtml(h.namaKolom)}</div>
                <div class="sub-tag">${h.masukPts ? 'PTS' : 'Non-PTS'}</div>
              </th>
            `).join('')}
            <th scope="col" rowspan="${headers.length > 0 ? 2 : 1}">Rerata PTS</th>
            <th scope="col" rowspan="${headers.length > 0 ? 2 : 1}">Rerata Sem.</th>
          </tr>
          ${headers.length > 0 ? `
            <tr class="tgl-row">
              ${headers.map(h => `<th scope="col">${escapeHtml(formatTanggalSingkat(h.tanggal))}</th>`).join('')}
            </tr>
          ` : ''}
        </thead>
        <tbody>
          ${siswa.length === 0
            ? `<tr><td colspan="${headers.length + 5}" class="c">Belum ada peserta didik pada kelas ini.</td></tr>`
            : siswa.map((s, idx) => {
              const sKey = s.nisn || s.kunci;
              return `
                <tr>
                  <td class="c">${awal + idx + 1}</td>
                  <td class="c">${escapeHtml(s.nisn || '-')}</td>
                  <th scope="row">${escapeHtml(s.nama)}${s.statusRoster === 'AKTIF_NON_DAPODIK' ? ' *' : ''}</th>
                  ${headers.map((h) => {
                    const cell = (details[h.idPenilaian] && details[h.idPenilaian][sKey]) || {};
                    const dipakai = cell.nilaiDipakai;
                    const low = dipakai !== null && dipakai !== undefined && Number(dipakai) < kktp;
                    if (showRemedialCols && cell.nilaiRemedial !== null && cell.nilaiRemedial !== undefined) {
                      return `<td class="c ${low ? 'low' : ''}">${cell.nilaiAwal ?? '-'} / R:${cell.nilaiRemedial}</td>`;
                    }
                    return `<td class="c ${low ? 'low' : ''}">${dipakai ?? '-'}</td>`;
                  }).join('')}
                  <td class="c b">${s.rerataHarianPts ?? '-'}</td>
                  <td class="c b">${s.rerataHarianSemester ?? '-'}</td>
                </tr>
              `;
            }).join('')}
        </tbody>
      </table>
      ${pageIdx === pages.length - 1 ? renderTtdPenilaian({ kepsek, user, labelKanan: `Guru ${rekapBundle.mapel}` }) : ''}
    </section>
  `).join('');

  printHtmlDocument(basePrintShell({
    title: `Nilai Sumatif Harian - ${rekapBundle.kelas} - ${rekapBundle.mapel}`,
    orientation: 'landscape',
    bodyHtml,
    extraCss: `
      .page-sheet { width:297mm; padding:8mm 10mm; margin:auto; line-height:1.15; }
      .page-sheet:not(:last-child) { break-after:page; }
      .page-sheet .kop-judul { margin-top:0; }
      .page-sheet table.p-tbl :is(th,td) { padding:.5mm .65mm; height:5.4mm; font-size:8.3pt; font-variant-numeric:tabular-nums; border-color:#566477; }
      .page-sheet table.p-tbl thead th { font-size:8pt; color:#16294d; }
      .page-sheet table.p-tbl thead .sub-tag { font-weight:400; font-size:6.8pt; color:#475569; }
      .page-sheet table.p-tbl thead tr.tgl-row th { background:#f4f7fb; color:#334155; font-weight:400; font-size:7.2pt; height:4.8mm; white-space:nowrap; }
      .page-sheet table.p-tbl tbody th { text-align:left; padding-left:1.3mm; font-weight:400; }
      .page-sheet table.p-tbl tbody td { white-space:nowrap; }
      .page-sheet tr { break-inside:avoid; }
      .page-sheet tbody tr:nth-child(even) { background:#f4f6f9; }
      .page-sheet .ttd-pair { margin-top:4mm; font-size:8pt; }
      .page-sheet .ttd-space { height:11mm; }
      @media screen { .page-sheet + .page-sheet { border-top:1px solid #bbb; } }
    `
  }), { skipKop: true });
}

export function printNilaiPtsMapel({
  rekapBundle,
  liveSetting = null,
  liveRows = null,
  config = {},
  user = null,
  kepsek = null
}) {
  if (!rekapBundle) return;
  const st = liveSetting || rekapBundle.setting || {};
  const kktp = Number(rekapBundle.kktpMin || 70);
  const rumusDesc = st.modePts === 'MODE_1_MURNI_PTS'
    ? 'MODE 1 (100% Nilai Ujian PTS)'
    : `MODE 2 Gabungan (${st.bobotHarianPts ?? 50}% Rerata Harian PTS + ${st.bobotUjianPts ?? 50}% Nilai Ujian PTS)`;

  const rows = liveRows || (rekapBundle.siswa || []).map(s => ({
    nisn: s.nisn,
    nama: s.nama,
    statusRoster: s.statusRoster,
    rerataHarianPts: s.rerataHarianPts,
    nilaiUjianPts: s.nilaiUjianPts,
    nilaiRaporPts: s.nilaiRaporPts
  }));

  const bodyHtml = `
    ${renderKopPenilaian(config, 'DAFTAR NILAI PENILAIAN TENGAH SEMESTER (PTS)', `Semester ${rekapBundle.semester} Tahun Pelajaran ${rekapBundle.tahunPelajaran}`)}
    <div class="meta-strip">
      <span><strong>Kelas:</strong> ${escapeHtml(rekapBundle.kelas)}</span>
      <span><strong>Muatan Pelajaran:</strong> ${escapeHtml(rekapBundle.mapel)}</span>
      <span><strong>KKTP:</strong> ${kktp}</span>
      <span><strong>Rumus PTS:</strong> ${escapeHtml(rumusDesc)}</span>
    </div>
    <table class="p-tbl">
      <colgroup>
        <col style="width:10mm;">
        <col style="width:26mm;">
        <col>
        <col style="width:26mm;">
        <col style="width:24mm;">
        <col style="width:26mm;">
        <col style="width:28mm;">
      </colgroup>
      <thead>
        <tr>
          <th>No</th>
          <th>NISN</th>
          <th>Nama Peserta Didik</th>
          <th>Rerata Harian PTS</th>
          <th>Ujian PTS</th>
          <th>Nilai Rapor PTS</th>
          <th>Ketuntasan</th>
        </tr>
      </thead>
      <tbody>
        ${rows.map((r, idx) => {
          const val = r.nilaiRaporPts;
          const low = val !== null && val !== undefined && Number(val) < kktp;
          const ket = val === null || val === undefined
            ? '-'
            : (low ? 'Perlu Bimbingan' : 'Tuntas');
          return `
            <tr>
              <td class="c">${idx + 1}</td>
              <td class="c mono">${escapeHtml(r.nisn || '-')}</td>
              <td>${escapeHtml(r.nama)}${r.statusRoster === 'AKTIF_NON_DAPODIK' ? ' *' : ''}</td>
              <td class="c mono">${r.rerataHarianPts ?? '-'}</td>
              <td class="c mono">${r.nilaiUjianPts ?? '-'}</td>
              <td class="c mono b ${low ? 'low' : ''}">${val ?? '-'}</td>
              <td class="c ${low ? 'low' : ''}">${ket}</td>
            </tr>
          `;
        }).join('')}
      </tbody>
    </table>
    ${renderTtdPenilaian({ kepsek, user, labelKanan: `Guru ${rekapBundle.mapel}` })}
  `;

  printHtmlDocument(basePrintShell({
    title: `Daftar Nilai PTS - ${rekapBundle.kelas} - ${rekapBundle.mapel}`,
    orientation: 'portrait',
    bodyHtml
  }));
}

export function printNilaiSasMapel({
  rekapBundle,
  metodeSasOverride = '',
  bobotSas = rekapBundle?.setting?.bobotSas ?? [50, 0, 50],
  liveRows = null,
  config = {},
  user = null,
  kepsek = null
}) {
  if (!rekapBundle) return;
  const kktp = Number(rekapBundle.kktpMin || 70);
  const metode = metodeSasOverride || rekapBundle.setting?.metodeSas || 'RATA_RATA';
  const rows = liveRows || (rekapBundle.siswa || []);

  const bodyHtml = `
    ${renderKopPenilaian(config, 'DAFTAR NILAI SUMATIF AKHIR SEMESTER (SAS)', `Semester ${rekapBundle.semester} Tahun Pelajaran ${rekapBundle.tahunPelajaran}`)}
    <div class="meta-strip">
      <span><strong>Kelas:</strong> ${escapeHtml(rekapBundle.kelas)}</span>
      <span><strong>Muatan Pelajaran:</strong> ${escapeHtml(rekapBundle.mapel)}</span>
      <span><strong>KKTP:</strong> ${kktp}</span>
      <span><strong>Metode harian:</strong> ${escapeHtml(metode)}</span>
      <span>Harian / Ujian PTS / SAS: ${escapeHtml(bobotSas.join('% / '))}%</span>
    </div>
    <table class="p-tbl">
      <colgroup>
        <col style="width:10mm;">
        <col style="width:25mm;">
        <col>
        <col style="width:20mm;">
        <col style="width:16mm;">
        <col style="width:16mm;">
        <col style="width:20mm;">
        <col style="width:28mm;">
      </colgroup>
      <thead>
        <tr>
          <th>No</th>
          <th>NISN</th>
          <th>Nama Peserta Didik</th>
          <th>Rerata Sumatif</th>
          <th>Ujian PTS</th>
          <th>Ujian SAS</th>
          <th>Nilai Akhir Sem.</th>
          <th>Ketuntasan TP / T/R e-Rapor</th>
        </tr>
      </thead>
      <tbody>
        ${rows.map((s, idx) => {
          const na = s.nilaiAkhirSemester;
          const low = na !== null && na !== undefined && Number(na) < kktp;
          const trInfo = s.statusValidasiErapor
            ? `${s.statusValidasiErapor} (T:${s.jmlT || 0} R:${s.jmlR || 0})`
            : '-';
          return `
            <tr>
              <td class="c">${idx + 1}</td>
              <td class="c mono">${escapeHtml(s.nisn || '-')}</td>
              <td>${escapeHtml(s.nama)}${s.statusRoster === 'AKTIF_NON_DAPODIK' ? ' *' : ''}</td>
              <td class="c mono">${s.rerataHarianSemester ?? '-'}</td>
              <td class="c mono">${s.nilaiUjianPts ?? '-'}</td>
              <td class="c mono">${s.nilaiUjianSas ?? '-'}</td>
              <td class="c mono b ${low ? 'low' : ''}">${na ?? '-'}</td>
              <td class="c">${escapeHtml(s.ketuntasanTp || '')}<br>${escapeHtml(s.statusValidasiErapor === 'Pilih capaian' ? 'Pilih capaian' : trInfo)}</td>
            </tr>
          `;
        }).join('')}
      </tbody>
    </table>
    ${renderTtdPenilaian({ kepsek, user, labelKanan: `Guru ${rekapBundle.mapel}` })}
  `;

  printHtmlDocument(basePrintShell({
    title: `Daftar Nilai SAS - ${rekapBundle.kelas} - ${rekapBundle.mapel}`,
    orientation: 'portrait',
    bodyHtml
  }));
}

export function printTabelLegerPts({ raporData, config = {} }) {
  if (!raporData) return;
  const allMapel = [...(raporData.mapelWajib || []), ...(raporData.mapelMulok || [])];
  const siswaList = raporData.siswa || [];

  const bodyHtml = `
    ${renderJudulPenilaian('LEGER NILAI PENILAIAN TENGAH SEMESTER (PTS)', `Kelas ${raporData.kelas} | Semester ${raporData.semester} Tahun Pelajaran ${raporData.tahunPelajaran}`)}
    <table class="p-tbl">
      <thead>
        <tr>
          <th style="width:9mm;">No</th>
          <th style="width:23mm;">NISN</th>
          <th style="width:52mm;">Nama Peserta Didik</th>
          <th style="width:9mm;">JK</th>
          ${allMapel.map(m => `<th>${escapeHtml(m.kode_nilai_akademik || m.id_mapel)}</th>`).join('')}
          <th style="width:16mm;">Total</th>
          <th style="width:16mm;">Rerata</th>
          <th style="width:18mm;">S/I/A</th>
        </tr>
      </thead>
      <tbody>
        ${siswaList.map((s, idx) => {
          const abs = s.ketidakhadiran || { sakit: 0, izin: 0, alpa: 0 };
          return `
            <tr>
              <td class="c">${idx + 1}</td>
              <td class="c mono">${escapeHtml(s.nisn || '-')}</td>
              <td>${escapeHtml(s.nama)}</td>
              <td class="c">${escapeHtml(s.jk || '-')}</td>
              ${allMapel.map((m) => {
                const v = s.nilaiMapel ? s.nilaiMapel[m.id_mapel] : null;
                const low = v !== null && v !== undefined && Number(v) < Number(m.kktp_min || 70);
                return `<td class="c mono ${low ? 'low' : ''}">${v ?? '-'}</td>`;
              }).join('')}
              <td class="c mono b">${s.totalNilai ?? '-'}</td>
              <td class="c mono">${s.rataRata ?? '-'}</td>
              <td class="c mono">${abs.sakit}/${abs.izin}/${abs.alpa}</td>
            </tr>
          `;
        }).join('')}
      </tbody>
    </table>
    ${renderTtdPenilaian({
      kepsek: raporData.kepsek,
      waliKelas: raporData.waliKelas,
      labelKanan: `Wali ${raporData.kelas}`,
      tanggalKota: raporData.tempatTanggalPts || 'Bunga Pasang, ........................'
    })}
  `;

  printHtmlDocument(basePrintShell({
    title: `Leger PTS - ${raporData.kelas}`,
    orientation: 'landscape',
    bodyHtml
  }));
}

export function printCatatanWaliPts({ raporData, waliExtraMap = {}, tempatTanggalOverride = '', config = {} }) {
  if (!raporData) return;
  const siswaList = raporData.siswa || [];

  const bodyHtml = `
    ${renderKopPenilaian(config, 'REKAP CATATAN WALI KELAS & KETIDAKHADIRAN PTS', `Kelas ${raporData.kelas} | Semester ${raporData.semester} Tahun Pelajaran ${raporData.tahunPelajaran}`)}
    <table class="p-tbl">
      <colgroup>
        <col style="width:10mm;">
        <col style="width:25mm;">
        <col style="width:46mm;">
        <col style="width:15mm;">
        <col style="width:15mm;">
        <col style="width:15mm;">
        <col>
      </colgroup>
      <thead>
        <tr>
          <th>No</th>
          <th>NISN</th>
          <th>Nama Peserta Didik</th>
          <th>Sakit</th>
          <th>Izin</th>
          <th>Alpa</th>
          <th>Catatan Wali Kelas</th>
        </tr>
      </thead>
      <tbody>
        ${siswaList.map((s, idx) => {
          const sKey = s.nisn || s.kunci;
          const extra = waliExtraMap[sKey] || {};
          const abs = s.ketidakhadiran || { sakit: 0, izin: 0, alpa: 0 };
          const sakit = extra.sakitManual ?? abs.sakit ?? 0;
          const izin = extra.izinManual ?? abs.izin ?? 0;
          const alpa = extra.alpaManual ?? abs.alpa ?? 0;
          const cat = extra.catatanWali !== undefined ? extra.catatanWali : (s.catatanWali || '-');
          return `
            <tr>
              <td class="c">${idx + 1}</td>
              <td class="c mono">${escapeHtml(s.nisn || '-')}</td>
              <td>${escapeHtml(s.nama)}</td>
              <td class="c mono">${sakit}</td>
              <td class="c mono">${izin}</td>
              <td class="c mono">${alpa}</td>
              <td>${escapeHtml(cat || '-')}</td>
            </tr>
          `;
        }).join('')}
      </tbody>
    </table>
    ${renderTtdPenilaian({
      kepsek: raporData.kepsek,
      waliKelas: raporData.waliKelas,
      labelKanan: `Wali ${raporData.kelas}`,
      tanggalKota: tempatTanggalOverride || raporData.tempatTanggalPts || 'Bunga Pasang, ........................'
    })}
  `;

  printHtmlDocument(basePrintShell({
    title: `Catatan Wali PTS - ${raporData.kelas}`,
    orientation: 'portrait',
    bodyHtml
  }));
}

export function printCatatanWaliSemester({
  kelas,
  tahunPelajaran,
  semester,
  rows = [],
  config = {},
  user = null,
  kepsek = null
}) {
  if (!rows || !rows.length) return;
  const wali = user && user.role === 'WALI'
    ? { nama: user.nama, nip: user.nip }
    : { nama: '.........................', nip: '-' };

  const bodyHtml = `
    ${renderKopPenilaian(config, 'REKAP CATATAN WALI KELAS SEMESTER (e-RAPOR)', `Kelas ${kelas} | Semester ${semester} Tahun Pelajaran ${tahunPelajaran}`)}
    <table class="p-tbl">
      <colgroup>
        <col style="width:9mm;">
        <col style="width:24mm;">
        <col style="width:42mm;">
        <col style="width:16mm;">
        <col>
      </colgroup>
      <thead>
        <tr>
          <th>No</th>
          <th>NISN</th>
          <th>Nama Peserta Didik</th>
          <th>Rerata</th>
          <th>Catatan Wali Kelas</th>
        </tr>
      </thead>
      <tbody>
        ${rows.map((r, idx) => `
          <tr>
            <td class="c">${idx + 1}</td>
            <td class="c mono">${escapeHtml(r.nisn || '-')}</td>
            <td>${escapeHtml(r.nama)}</td>
            <td class="c mono">${r.profil?.rataRata !== null && r.profil?.rataRata !== undefined ? r.profil.rataRata : '-'}</td>
            <td>${escapeHtml(r.catatanWali || '-')}</td>
          </tr>
        `).join('')}
      </tbody>
    </table>
    ${renderTtdPenilaian({
      kepsek,
      waliKelas: wali,
      labelKanan: `Wali ${kelas}`,
      tanggalKota: config?.tempat_tanggal_pts || 'Bunga Pasang, ........................'
    })}
  `;

  printHtmlDocument(basePrintShell({
    title: `Catatan Wali Kelas Semester ${semester} - ${kelas}`,
    orientation: 'portrait',
    bodyHtml
  }));
}

export function printPratinjauFeederErapor({
  kelas = '',
  mapel = '',
  tahunPelajaran = '2026/2027',
  semester = 'I',
  tpCols = [],
  evaluatedRows = [],
  rekapBundle = null,
  config = {},
  user = null,
  kepsek = null
}) {
  let tableHtml = '';

  if (tpCols.length > 0 && evaluatedRows.length > 0) {
    tableHtml = `
      <table class="p-tbl">
        <thead>
          <tr>
            <th style="width:10mm;">Brs</th>
            <th style="width:58mm;">Nama Siswa di Template e-Rapor</th>
            <th style="width:26mm;">NISN</th>
            <th style="width:20mm;">Nilai (G)</th>
            ${tpCols.map(t => `<th>${escapeHtml(t.colLetter)} (${escapeHtml(t.kodeTpRow6)})</th>`).join('')}
            <th style="width:36mm;">Validasi Kolom L</th>
          </tr>
        </thead>
        <tbody>
          ${evaluatedRows.map(({ rp, ev }) => `
            <tr>
              <td class="c mono">${rp.rowNumber}</td>
              <td>${escapeHtml(rp.namaTemplate)}</td>
              <td class="c mono">${escapeHtml(rp.nisnTemplate)}</td>
              <td class="c mono b">${rp.nilaiG ?? '-'}</td>
              ${tpCols.map(t => `<td class="c mono b">${escapeHtml(rp.trByCol[t.colLetter] || '')}</td>`).join('')}
              <td class="c ${ev.excelFormulaValid ? '' : 'low'}">${escapeHtml(ev.statusLabel)} (T:${ev.jmlT} R:${ev.jmlR})</td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    `;
  } else if (rekapBundle) {
    const tps = rekapBundle.masterTp || [];
    tableHtml = `
      <table class="p-tbl">
        <thead>
          <tr>
            <th style="width:10mm;">No</th>
            <th style="width:26mm;">NISN</th>
            <th style="width:62mm;">Nama Peserta Didik</th>
            <th style="width:24mm;">Nilai Akhir (G)</th>
            ${tps.map(t => `<th>${escapeHtml(t.kodeTp)}</th>`).join('')}
            <th style="width:38mm;">Validasi T/R</th>
          </tr>
        </thead>
        <tbody>
          ${(rekapBundle.siswa || []).map((s, idx) => `
            <tr>
              <td class="c">${idx + 1}</td>
              <td class="c mono">${escapeHtml(s.nisn || '-')}</td>
              <td>${escapeHtml(s.nama)}${s.statusRoster === 'AKTIF_NON_DAPODIK' ? ' *' : ''}</td>
              <td class="c mono b">${s.nilaiAkhirSemester ?? '-'}</td>
              ${tps.map(t => `<td class="c mono b">${escapeHtml((s.trByTp && s.trByTp[t.idTp]) || '')}</td>`).join('')}
              <td class="c">${escapeHtml(s.statusValidasiErapor || '-')}</td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    `;
  }

  const bodyHtml = `
    ${renderJudulPenilaian('ARSIP PRATINJAU NILAI IMPOR E-RAPOR KEMENDIKDASMEN', `Kelas ${kelas} | ${mapel} | Semester ${semester} TP ${tahunPelajaran}`)}
    ${tableHtml || '<p>Data pratinjau belum tersedia.</p>'}
    ${renderTtdPenilaian({ kepsek, user, labelKanan: `Guru ${mapel}` })}
  `;

  printHtmlDocument(basePrintShell({
    title: `Pratinjau e-Rapor - ${kelas} - ${mapel}`,
    orientation: 'landscape',
    bodyHtml
  }));
}

export function printRekapNilaiAkademik({
  kelas = '',
  tahunPelajaran = '2026/2027',
  semester = 'I',
  kodeColumns = [],
  rows = [],
  config = {},
  user = null,
  kepsek = null
}) {
  const hasil = hitungPeringkatSemester(rows, kodeColumns);
  const pages = halamanRekap(hasil);
  const label = `Kelas ${String(kelas).replace(/^kelas\s*/i, '')} | Semester ${semester} | Tahun Pelajaran ${tahunPelajaran}`;
  const desimal = new Intl.NumberFormat('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const bodyHtml = pages.map(({ awal, siswa }, index) => `
    <section class="page-sheet">
      ${renderJudulPenilaian('REKAPITULASI NILAI AKHIR SEMESTER', label + (pages.length > 1 ? ` | Halaman ${index+1} dari ${pages.length}` : ''))}
      <table class="p-tbl">
        <thead><tr>
          <th scope="col">No.</th><th scope="col">NISN</th><th scope="col">Nama Peserta Didik</th>
          ${kodeColumns.map(k => `<th scope="col">${escapeHtml(k)}</th>`).join('')}
          <th scope="col">Total</th><th scope="col">Rata-rata</th><th scope="col">Peringkat</th>
        </tr></thead>
        <tbody>${siswa.map((r, i) => `
          <tr>
            <td>${awal+i+1}</td><td>${escapeHtml(r.nisn || '-')}</td>
            <th scope="row">${escapeHtml(r.nama)}</th>
            ${kodeColumns.map(k => `<td>${escapeHtml(r.scores[k] === '' ? '-' : r.scores[k] ?? '-')}</td>`).join('')}
            <td class="b">${r.total ?? '-'}</td>
            <td class="b">${r.rata === null ? '-' : desimal.format(r.rata)}</td>
            <td class="b" data-rank="${r.peringkat ?? ''}">${r.peringkat ?? '-'}</td>
          </tr>`).join('')}</tbody>
      </table>
      ${hasil.some(r => !r.lengkap) ? '<p>Total dan rata-rata dihitung dari nilai yang terisi. Peringkat hanya untuk peserta didik dengan nilai lengkap.</p>' : ''}
      ${index === pages.length - 1 ? renderTtdPenilaian({ kepsek, user, labelKanan: 'Operator / Wali Kelas' }) : ''}
    </section>`).join('');
  printHtmlDocument(basePrintShell({
    title: `Rekap Nilai Akhir Semester ${semester} - ${kelas} - ${tahunPelajaran}`,
    orientation: 'landscape', bodyHtml,
    extraCss: `
      .page-sheet { width:297mm; padding:8mm 10mm; margin:auto; line-height:1.15; }
      .page-sheet:not(:last-child) { break-after:page; }
      .page-sheet table.p-tbl tbody td { white-space:nowrap; }
      .page-sheet .kop-judul { margin-top:0; }
      .page-sheet table.p-tbl :is(th,td) { padding:.55mm .65mm; height:5.6mm; font-size:8.5pt; text-align:center; font-variant-numeric:tabular-nums; border-color:#566477; }
      .page-sheet table.p-tbl thead th { height:7mm; font-size:8pt; color:#16294d; }
      .page-sheet table.p-tbl tbody th { text-align:left; padding-left:1.2mm; font-weight:400; }
      .page-sheet tr { break-inside:avoid; }
      .page-sheet tbody tr:nth-child(even) { background:#f4f6f9; }
      td[data-rank="1"] { background:#ffdf75; color:#523700; }
      td[data-rank="2"] { background:#d6e0eb; color:#213650; }
      td[data-rank="3"] { background:#efbb92; color:#572905; }
      .page-sheet p { margin:1.2mm 0 0; font-size:7.5pt; }
      .page-sheet .ttd-pair { margin-top:4mm; font-size:8pt; }
      .page-sheet .ttd-space { height:11mm; }
      @media screen { .page-sheet + .page-sheet { border-top:1px solid #bbb; } }
    `
  }), { skipKop: true });
}

export function printRekapPortofolio({
  kelas = '',
  mapelFilter = '',
  tahunPelajaran = '2026/2027',
  semester = 'I',
  items = [],
  namaByKey = {},
  config = {},
  user = null,
  kepsek = null
}) {
  const bodyHtml = `
    ${renderKopPenilaian(config, 'DAFTAR PORTOFOLIO KARYA PESERTA DIDIK', `Kelas ${kelas} | ${mapelFilter || 'Semua Muatan Pelajaran'} | Semester ${semester} TP ${tahunPelajaran}`)}
    <table class="p-tbl">
      <colgroup>
        <col style="width:10mm;">
        <col style="width:22mm;">
        <col style="width:42mm;">
        <col style="width:34mm;">
        <col style="width:36mm;">
        <col>
      </colgroup>
      <thead>
        <tr>
          <th>No</th>
          <th>Tanggal</th>
          <th>Nama Siswa</th>
          <th>Muatan Pelajaran</th>
          <th>Judul Karya</th>
          <th>Refleksi &amp; Umpan Balik Guru</th>
        </tr>
      </thead>
      <tbody>
        ${items.length === 0
          ? `<tr><td colspan="6" class="c" style="padding:8mm;">Belum ada karya portofolio tercatat.</td></tr>`
          : items.map((p, i) => `
            <tr>
              <td class="c">${i + 1}</td>
              <td class="c mono">${escapeHtml(p.tanggal)}</td>
              <td>${escapeHtml(namaByKey[p.nisn] || p.nisn)}</td>
              <td>${escapeHtml(p.mapel || 'Proyek Kelas')}</td>
              <td class="b">${escapeHtml(p.judulKarya)}</td>
              <td>${escapeHtml(p.refleksiGuru || '-')}</td>
            </tr>
          `).join('')}
      </tbody>
    </table>
    ${renderTtdPenilaian({ kepsek, user, labelKanan: 'Guru Kelas / Guru Mapel' })}
  `;

  printHtmlDocument(basePrintShell({
    title: `Portofolio Karya - ${kelas}`,
    orientation: 'portrait',
    bodyHtml
  }));
}
