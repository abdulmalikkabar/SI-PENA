import { escapeHtml } from '../lib/ui.js';

const NAMA_BULAN_INDO = [
  '', 'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
];

let activePrintIframe = null;

/**
 * Mencetak dokumen HTML terisolasi melalui iframe tersembunyi dan membersihkan DOM
 * menggunakan event window.onafterprint (tanpa setTimeout(300)).
 */
export function printHtmlDocument(fullHtml) {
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
  doc.write(fullHtml);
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

  const colNo = tampilkanRekap ? '6.8mm' : '7.8mm';
  const colNisn = tampilkanRekap ? '21.5mm' : '23.0mm';
  const colNama = tampilkanRekap ? '57.6mm' : '54.0mm';
  const colJk = tampilkanRekap ? '6.8mm' : '7.1mm';
  const colDay = tampilkanRekap ? '5.26mm' : '6.10mm';
  const colRek = '6.3mm';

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
          <td class="td-nisn">${escapeHtml(s.nisn || s.nis || '-')}</td>
          <td class="td-nama">${escapeHtml(s.nama)}${nonDapodikMark}</td>
          <td class="td-center">${escapeHtml(s.jk || '-')}</td>
          ${dayCells}
          ${rekapCells}
        </tr>
      `;
    }).join('');

    return `
      <section class="sheet-page">
        <div class="doc-head">
          <div>
            <div class="doc-head-title">DAFTAR HADIR PESERTA DIDIK (${modeIsi === 'BLANKO' ? 'BLANKO' : 'REKAP'}) - ${escapeHtml(namaSekolah)}</div>
            <div class="doc-head-sub">NPSN: ${escapeHtml(npsn)} | Skema 6 Hari Sekolah (Senin s.d. Sabtu Aktif, Minggu Libur)</div>
          </div>
          <div class="doc-head-meta">
            <span><strong>Kelas:</strong> ${escapeHtml(bData.kelas)}</span>
            <span><strong>Bulan:</strong> ${escapeHtml(NAMA_BULAN_INDO[bData.bulan])} ${bData.tahun}</span>
            <span><strong>Sem / TP:</strong> ${escapeHtml(bData.semester)} / ${escapeHtml(bData.tahunPelajaran)}</span>
            <span><strong>Hari Efektif:</strong> ${kal.hariEfektif || 0} hari</span>
          </div>
        </div>

        <table class="absen-table">
          <colgroup>
            <col style="width:${colNo};">
            <col style="width:${colNisn};">
            <col style="width:${colNama};">
            <col style="width:${colJk};">
            ${dayColsGroup}
            ${rekapColsGroup}
          </colgroup>
          <thead>
            <tr>
              <th rowspan="2">No</th>
              <th rowspan="2">NISN / NIS</th>
              <th rowspan="2">Nama Peserta Didik</th>
              <th rowspan="2">L/P</th>
              <th colspan="31">Tanggal (${escapeHtml(NAMA_BULAN_INDO[bData.bulan])} ${bData.tahun})</th>
              ${tampilkanRekap ? `<th colspan="4">Rekap</th>` : ''}
            </tr>
            <tr>
              ${dayHeaders}
              ${tampilkanRekap ? `<th>S</th><th>I</th><th>A</th><th>Jml</th>` : ''}
            </tr>
          </thead>
          <tbody>
            ${rowsHtml || `<tr><td colspan="${tampilkanRekap ? 39 : 35}" style="padding:8mm;text-align:center;">Belum ada peserta didik pada kelas ini.</td></tr>`}
          </tbody>
        </table>

        <div class="foot-grid">
          <div class="rekap-box">
            <div><strong>Rekapitulasi Peserta Didik:</strong> Laki-laki = <strong>${st.L}</strong> | Perempuan = <strong>${st.P}</strong> | Belum diisi = <strong>${st.belumDiisi}</strong> | Total = <strong>${st.total}</strong></div>
            <div style="margin-top:1mm;color:#333;">
              Keterangan: Arsir merah muda = Minggu | Arsir kuning = Libur Kalender | Arsir abu = Sebelum masuk / sesudah pindah keluar.
              ${st.belumDapodik > 0 ? ` | <strong>(*) Belum Dapodik: ${st.belumDapodik} siswa</strong>.` : ''}
            </div>
            ${liburNotes.length > 0 ? `<div style="margin-top:0.8mm;color:#444;">Libur khusus bulan ini: ${escapeHtml(liburNotes.join('; '))}.</div>` : ''}
          </div>

          <div class="ttd-pair">
            <div class="ttd-col">
              <div>Mengetahui,<br>${escapeHtml(ks.jabatan || 'Plt. Kepala Sekolah')}</div>
              <div class="ttd-gap"></div>
              <div class="ttd-person">${escapeHtml(ks.nama || '.........................')}</div>
              <div>NIP. ${escapeHtml(ks.nip || '-')}</div>
            </div>
            <div class="ttd-col">
              <div>${escapeHtml(tempatKota)}, ${escapeHtml(tglTtd)}<br>${escapeHtml(labelGuru || 'Guru Kelas')}</div>
              <div class="ttd-gap"></div>
              <div class="ttd-person">${escapeHtml(ttdNama)}</div>
              <div>NIP. ${escapeHtml(ttdNip)}</div>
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
  <title>Daftar Hadir Peserta Didik</title>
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
    .sheet-page {
      width: 281mm;
      margin: 0 auto;
      page-break-after: always;
      break-after: page;
    }
    .sheet-page:last-child {
      page-break-after: auto;
      break-after: auto;
    }
    .doc-head {
      display: flex;
      justify-content: space-between;
      align-items: flex-end;
      border-bottom: 1.2pt solid #16294d;
      padding-bottom: 1.8mm;
      margin-bottom: 2mm;
    }
    .doc-head-title {
      font-size: 10.5pt;
      font-weight: 700;
      color: #16294d;
    }
    .doc-head-sub {
      font-size: 7.5pt;
      color: #444444;
      margin-top: 0.5mm;
    }
    .doc-head-meta {
      display: flex;
      gap: 4mm;
      font-size: 8pt;
    }
    .absen-table {
      width: 281mm;
      table-layout: fixed;
      border-collapse: collapse;
    }
    .absen-table th,
    .absen-table td {
      border: 0.5pt solid #222222;
      padding: 0.7mm 0.8mm;
      line-height: 1.15;
      overflow: hidden;
    }
    .absen-table thead th {
      background: #e5ecf6;
      font-weight: 700;
      text-align: center;
      font-size: 7pt;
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
