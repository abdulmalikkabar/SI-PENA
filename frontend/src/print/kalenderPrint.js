import { escapeHtml } from '../lib/ui.js';
import { callApi } from '../lib/api.js';
import { printHtmlDocument } from './absenPrint.js';

const BULAN_SHORT = [
  '', 'Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun',
  'Jul', 'Ags', 'Sep', 'Okt', 'Nov', 'Des'
];

const BULAN_LONG = [
  '', 'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
];

function classifyDayCell(d) {
  if (d.dow === 0) return 'c-sun';
  const st = String(d.status || '').toUpperCase();
  if (st === 'PTS' || st === 'SAS' || st === 'ASESMEN') return 'c-asesmen';
  if (st === 'LIBUR_SEMESTER' || st === 'RAMADAN') return 'c-libsem';
  if (st === 'MPLS' || st === 'PENGOLAHAN_NILAI' || st === 'RAPOR') return 'c-nonreg';
  if (st === 'LIBUR_NASIONAL' || st === 'LIBUR_KEAGAMAAN' || d.isLibur) return 'c-libnas';
  if (d.keterangan) return 'c-keg';
  return 'c-efektif';
}

function fmtShortDate(iso) {
  const m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return iso || '-';
  return `${Number(m[3])} ${BULAN_SHORT[Number(m[2])]} ${m[1]}`;
}

/**
 * Gabungkan tanggal berurutan (atau terpisah hanya oleh hari Minggu) yang memiliki keterangan & status sama
 * agar daftar uraian kegiatan di bawah matriks kalender ringkas seperti surat resmi Dinas Pendidikan.
 */
function groupAgendaRanges(monthsData) {
  const raw = [];
  for (const m of monthsData) {
    for (const d of (m?.detailHari || [])) {
      if (d.dow === 0) continue;
      if (!d.keterangan) continue;
      raw.push({
        tanggal: d.tanggal,
        status: String(d.status || '').toUpperCase(),
        keterangan: String(d.keterangan || '').trim()
      });
    }
  }
  raw.sort((a, b) => a.tanggal.localeCompare(b.tanggal));

  const merged = [];
  for (const item of raw) {
    const prev = merged[merged.length - 1];
    if (prev && prev.keterangan === item.keterangan && prev.status === item.status) {
      const prevDate = new Date(`${prev.selesai}T00:00:00`);
      const currDate = new Date(`${item.tanggal}T00:00:00`);
      const diffDays = Math.round((currDate - prevDate) / 86400000);
      if (diffDays <= 2) { // izinkan loncat 1 hari Minggu
        prev.selesai = item.tanggal;
        continue;
      }
    }
    merged.push({
      mulai: item.tanggal,
      selesai: item.tanggal,
      status: item.status,
      keterangan: item.keterangan
    });
  }
  return merged;
}

function renderMiniMonthCard(mData) {
  const days = mData?.detailHari || [];
  const namaBulan = BULAN_LONG[mData?.bulan] || '';
  const tahun = mData?.tahun || '';
  const firstDow = days.length > 0 ? days[0].dow : 1;
  const leading = firstDow === 0 ? 6 : firstDow - 1;
  const cells = [];

  for (let i = 0; i < leading; i++) cells.push('<td class="c-empty"></td>');
  for (const d of days) {
    const num = Number(String(d.tanggal || '').slice(8, 10));
    const cls = classifyDayCell(d);
    cells.push(`<td class="${cls}">${num}</td>`);
  }
  while (cells.length % 7 !== 0) cells.push('<td class="c-empty"></td>');

  const rowsHtml = [];
  for (let i = 0; i < cells.length; i += 7) {
    rowsHtml.push(`<tr>${cells.slice(i, i + 7).join('')}</tr>`);
  }

  return `
    <div class="m-card">
      <div class="m-head">
        <span>${escapeHtml(namaBulan)} ${escapeHtml(String(tahun))}</span>
        <span class="m-ef">${mData?.hariEfektif ?? 0} hr efektif</span>
      </div>
      <table class="m-grid">
        <thead>
          <tr><th>Sen</th><th>Sel</th><th>Rab</th><th>Kam</th><th>Jum</th><th>Sab</th><th class="th-sun">Min</th></tr>
        </thead>
        <tbody>${rowsHtml.join('')}</tbody>
      </table>
    </div>
  `;
}

function renderLegendHtml() {
  return `
    <div class="legend-bar">
      <span class="lg-item"><i class="sw c-efektif"></i>Hari Efektif KBM</span>
      <span class="lg-item"><i class="sw c-asesmen"></i>PTS / SAS / Asesmen</span>
      <span class="lg-item"><i class="sw c-nonreg"></i>MPLS / Pengolahan Nilai / Rapor</span>
      <span class="lg-item"><i class="sw c-libsem"></i>Libur Semester / Ramadan</span>
      <span class="lg-item"><i class="sw c-libnas"></i>Libur Nasional / Keagamaan</span>
      <span class="lg-item"><i class="sw c-keg"></i>Kegiatan Sekolah</span>
      <span class="lg-item"><i class="sw c-sun"></i>Minggu (Libur Rutin)</span>
    </div>
  `;
}

function renderAgendaListHtml(agendas) {
  if (!agendas.length) {
    return '<div class="agenda-empty">Belum ada agenda atau hari libur khusus tercatat pada semester ini.</div>';
  }
  return `
    <div class="agenda-cols">
      ${agendas.map(a => {
        const tglText = a.mulai === a.selesai
          ? fmtShortDate(a.mulai)
          : `${fmtShortDate(a.mulai)} s.d. ${fmtShortDate(a.selesai)}`;
        return `<div class="ag-row"><span class="ag-date">${escapeHtml(tglText)}</span><span class="ag-desc">${escapeHtml(a.keterangan)}</span></div>`;
      }).join('')}
    </div>
  `;
}

export function printMatriksKalenderTahunan({
  tahunPelajaran,
  kelasLabel = 'SEMUA KELAS',
  sekolah = {},
  kepsek = {},
  user = {},
  sem1Months = [],
  sem2Months = [],
  sem1Summary = {},
  sem2Summary = {}
}) {
  const namaSekolah = sekolah.nama || 'SDN 15 BUNGA PASANG';
  const alamatSekolah = sekolah.alamat || '';
  const npsn = sekolah.npsn || '';
  const ag1 = groupAgendaRanges(sem1Months);
  const ag2 = groupAgendaRanges(sem2Months);

  const totalEfektifTahun = (sem1Summary.totalHariEfektif || 0) + (sem2Summary.totalHariEfektif || 0);
  const totalPekanTahun = (sem1Summary.pekanEfektifBulat || 0) + (sem2Summary.pekanEfektifBulat || 0);

  const html = `<!doctype html>
<html lang="id">
<head>
  <meta charset="utf-8">
  <title>Matriks Kalender Pendidikan ${escapeHtml(tahunPelajaran)}</title>
  <style>
    @page { size: A4 landscape; margin: 9mm 10mm; }
    * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    body { font-family: Arial, Helvetica, sans-serif; color: #111; font-size: 8.5pt; margin: 0; background: #fff; }
    .page-sheet { page-break-after: always; break-after: page; }
    .page-sheet:last-child { page-break-after: auto; break-after: auto; }
    .kop { display: flex; justify-content: space-between; align-items: flex-end; border-bottom: 2px solid #111; padding-bottom: 4px; margin-bottom: 7px; }
    .kop h1 { font-size: 12pt; margin: 0; text-transform: uppercase; letter-spacing: 0.3px; }
    .kop .sub { font-size: 8.2pt; color: #333; margin-top: 2px; }
    .kop .sem-badge { font-size: 9pt; font-weight: 700; border: 1.5px solid #111; padding: 3px 10px; background: #f1f5f9; }
    .months-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 7px; margin-bottom: 7px; }
    .m-card { border: 1px solid #444; break-inside: avoid; }
    .m-head { display: flex; justify-content: space-between; align-items: center; background: #1e293b; color: #fff; padding: 3px 6px; font-weight: 700; font-size: 8.2pt; }
    .m-ef { font-weight: 400; font-size: 7.4pt; opacity: 0.9; }
    table.m-grid { width: 100%; border-collapse: collapse; table-layout: fixed; }
    table.m-grid th, table.m-grid td { border: 1px solid #cbd5e1; text-align: center; padding: 2.2px 1px; font-size: 7.8pt; height: 17px; }
    table.m-grid th { background: #f1f5f9; font-weight: 700; font-size: 7.2pt; }
    table.m-grid th.th-sun { color: #b91c1c; background: #fef2f2; }
    .c-empty { background: #f8fafc; }
    .c-efektif { background: #ffffff; color: #111; }
    .c-sun { background: #fee2e2; color: #b91c1c; font-weight: 700; }
    .c-libnas { background: #fca5a5; color: #7f1d1d; font-weight: 700; }
    .c-libsem { background: #fef08a; color: #854d0e; font-weight: 700; }
    .c-nonreg { background: #fed7aa; color: #9a3412; font-weight: 700; }
    .c-asesmen { background: #bfdbfe; color: #1e3a8a; font-weight: 700; }
    .c-keg { background: #bbf7d0; color: #14532d; font-weight: 700; }
    .legend-bar { display: flex; flex-wrap: wrap; gap: 10px; padding: 4px 7px; border: 1px solid #94a3b8; background: #f8fafc; font-size: 7.4pt; margin-bottom: 6px; }
    .lg-item { display: inline-flex; align-items: center; gap: 4px; }
    .sw { display: inline-block; width: 11px; height: 11px; border: 1px solid #64748b; }
    .sum-bar { display: flex; justify-content: space-between; flex-wrap: wrap; gap: 8px; padding: 4px 8px; background: #e2e8f0; font-size: 8pt; font-weight: 700; margin-bottom: 6px; }
    .agenda-box { border: 1px solid #94a3b8; padding: 5px 8px; }
    .agenda-title { font-weight: 700; font-size: 8pt; margin-bottom: 4px; text-transform: uppercase; }
    .agenda-cols { column-count: 2; column-gap: 16px; font-size: 7.5pt; }
    .ag-row { break-inside: avoid; display: flex; gap: 6px; padding: 1.5px 0; border-bottom: 1px dotted #cbd5e1; }
    .ag-date { font-weight: 700; white-space: nowrap; min-width: 118px; color: #1e293b; }
    .ag-desc { flex: 1; }
    .agenda-empty { font-size: 7.6pt; color: #555; font-style: italic; }
    .ttd { width: 100%; margin-top: 10px; border-collapse: collapse; font-size: 8.2pt; page-break-inside: avoid; }
    .ttd td { width: 50%; text-align: center; vertical-align: top; }
  </style>
</head>
<body>
  <section class="page-sheet">
    <div class="kop">
      <div>
        <h1>MATRIKS KALENDER PENDIDIKAN TAHUN PELAJARAN ${escapeHtml(tahunPelajaran)}</h1>
        <div class="sub">${escapeHtml(namaSekolah)}${alamatSekolah ? ' | ' + escapeHtml(alamatSekolah) : ''}${npsn ? ' | NPSN ' + escapeHtml(npsn) : ''} | Lingkup: ${escapeHtml(kelasLabel)} (6 Hari Sekolah)</div>
      </div>
      <div class="sem-badge">SEMESTER I (GANJIL)</div>
    </div>
    <div class="months-grid">
      ${sem1Months.map(renderMiniMonthCard).join('')}
    </div>
    ${renderLegendHtml()}
    <div class="sum-bar">
      <span>Rekap Semester I: ${sem1Summary.totalHariEfektif || 0} Hari Efektif (${sem1Summary.totalHariEfektifReguler ?? (sem1Summary.totalHariEfektif || 0)} Reguler + ${sem1Summary.totalHariAsesmen || 0} Asesmen)</span>
      <span>Pekan Efektif: ${sem1Summary.pekanEfektifBulat || 0} Pekan (${sem1Summary.pekanEfektifDesimal || 0})</span>
      <span>Libur Khusus / Non-KBM: ${sem1Summary.totalLiburKhusus || 0} Hari</span>
    </div>
    <div class="agenda-box">
      <div class="agenda-title">Uraian Hari Libur &amp; Kegiatan Semester I</div>
      ${renderAgendaListHtml(ag1)}
    </div>
  </section>

  <section class="page-sheet">
    <div class="kop">
      <div>
        <h1>MATRIKS KALENDER PENDIDIKAN TAHUN PELAJARAN ${escapeHtml(tahunPelajaran)}</h1>
        <div class="sub">${escapeHtml(namaSekolah)}${alamatSekolah ? ' | ' + escapeHtml(alamatSekolah) : ''}${npsn ? ' | NPSN ' + escapeHtml(npsn) : ''} | Lingkup: ${escapeHtml(kelasLabel)} (6 Hari Sekolah)</div>
      </div>
      <div class="sem-badge">SEMESTER II (GENAP)</div>
    </div>
    <div class="months-grid">
      ${sem2Months.map(renderMiniMonthCard).join('')}
    </div>
    ${renderLegendHtml()}
    <div class="sum-bar">
      <span>Rekap Semester II: ${sem2Summary.totalHariEfektif || 0} Hari Efektif (${sem2Summary.totalHariEfektifReguler ?? (sem2Summary.totalHariEfektif || 0)} Reguler + ${sem2Summary.totalHariAsesmen || 0} Asesmen)</span>
      <span>Pekan Efektif Sem II: ${sem2Summary.pekanEfektifBulat || 0} Pekan</span>
      <span>Total 1 Tahun Pelajaran: ${totalEfektifTahun} Hari Efektif (${totalPekanTahun} Pekan)</span>
    </div>
    <div class="agenda-box">
      <div class="agenda-title">Uraian Hari Libur &amp; Kegiatan Semester II</div>
      ${renderAgendaListHtml(ag2)}
    </div>
    <table class="ttd">
      <tr>
        <td>Mengetahui,<br>${escapeHtml(kepsek.jabatan || 'Kepala Sekolah')}<br><br><br><strong>${escapeHtml(kepsek.nama || '.........................')}</strong><br>NIP. ${escapeHtml(kepsek.nip || '-')}</td>
        <td>Bunga Pasang, .........................<br>Operator Sekolah<br><br><br><strong>${escapeHtml(user.nama || '.........................')}</strong><br>NIP. ${escapeHtml(user.nip || '-')}</td>
      </tr>
    </table>
  </section>
</body>
</html>`;

  printHtmlDocument(html, `Matriks_Kalender_${String(tahunPelajaran || '').replace('/', '-')}`);
}

export async function triggerPrintKalender1Tahun({ appState, kelas = '', button = null } = {}) {
  const cfg = appState?.bootstrap?.config || {};
  const user = appState?.bootstrap?.user || {};
  const kepsek = appState?.bootstrap?.kepsek || {};
  const tp = cfg.tahun_pelajaran || '2026/2027';
  const mTp = String(tp).match(/(\d{4})/);
  const yAwal = mTp ? parseInt(mTp[1], 10) : new Date().getFullYear();

  const origHtml = button ? button.innerHTML : '';
  if (button) {
    button.disabled = true;
    button.textContent = 'Menyiapkan...';
  }
  try {
    const s1Req = [7, 8, 9, 10, 11, 12].map(b =>
      callApi('hitungEfektifBulan', { tahunPelajaran: tp, tahun: yAwal, bulan: b, kelas })
    );
    const s2Req = [1, 2, 3, 4, 5, 6].map(b =>
      callApi('hitungEfektifBulan', { tahunPelajaran: tp, tahun: yAwal + 1, bulan: b, kelas })
    );
    const [s1Months, s2Months, s1Sum, s2Sum] = await Promise.all([
      Promise.all(s1Req),
      Promise.all(s2Req),
      callApi('hitungEfektifSemester', { tahunPelajaran: tp, semester: 'I', kelas, jpPerPekan: 4 }),
      callApi('hitungEfektifSemester', { tahunPelajaran: tp, semester: 'II', kelas, jpPerPekan: 4 })
    ]);
    printMatriksKalenderTahunan({
      tahunPelajaran: tp,
      kelasLabel: kelas || 'SEMUA KELAS',
      sekolah: {
        nama: cfg.nama_sekolah || 'SDN 15 BUNGA PASANG',
        alamat: cfg.alamat_sekolah || '',
        npsn: cfg.npsn || ''
      },
      kepsek,
      user,
      sem1Months: s1Months,
      sem2Months: s2Months,
      sem1Summary: s1Sum,
      sem2Summary: s2Sum
    });
  } finally {
    if (button) {
      button.disabled = false;
      button.innerHTML = origHtml;
    }
  }
}
