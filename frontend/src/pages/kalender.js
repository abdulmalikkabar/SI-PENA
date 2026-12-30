import { callApi, getSession } from '../lib/api.js';
import { escapeHtml, openModal, iconSvg, announcePolite } from '../lib/ui.js';
import { printHtmlDocument } from '../print/absenPrint.js';
import { printMatriksKalenderTahunan } from '../print/kalenderPrint.js';
import {
  KALENDER_TEMPLATE_HEADERS,
  expandKalenderEventsToEntries,
  getPresetKalenderPessel20262027,
  parseKalenderExcelRows
} from '../../lib/kalenderEngine.js';
import { extractDocxFromBuffer } from '../../lib/docxParser.js';

const NAMA_BULAN = [
  '', 'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
];

const KATEGORI_KALENDER = [
  { value: 'LIBUR_NASIONAL', label: 'Libur Nasional / Cuti Bersama', defaultEfektif: false },
  { value: 'LIBUR_KEAGAMAAN', label: 'Libur Keagamaan / Hari Besar', defaultEfektif: false },
  { value: 'LIBUR_SEMESTER', label: 'Libur Akhir Semester / Libur Khusus', defaultEfektif: false },
  { value: 'MPLS', label: 'Masa Pengenalan Lingkungan Sekolah (MPLS)', defaultEfektif: true },
  { value: 'PTS', label: 'Pekan Penilaian Tengah Semester (PTS)', defaultEfektif: true },
  { value: 'SAS', label: 'Pekan Sumatif Akhir Semester (SAS)', defaultEfektif: true },
  { value: 'ASESMEN', label: 'Asesmen / ANBK / Ujian Sekolah', defaultEfektif: true },
  { value: 'PENGOLAHAN_NILAI', label: 'Pengolahan Nilai & Class Meeting', defaultEfektif: true },
  { value: 'RAPOR', label: 'Pembagian Rapor Semester', defaultEfektif: true },
  { value: 'RAMADAN', label: 'Kegiatan Khusus Ramadan', defaultEfektif: true },
  { value: 'KEGIATAN_SEKOLAH', label: 'Kegiatan Sekolah / Peringatan Hari Besar', defaultEfektif: true },
  { value: 'INFORMASI', label: 'Catatan / Informasi Kalender', defaultEfektif: true }
];

const STATUS_MINGGU_BADGE = {
  EFEKTIF: { label: 'Efektif', cls: 'tag-ok' },
  ASESMEN: { label: 'Asesmen', cls: 'tag-info' },
  CAMPURAN_ASESMEN: { label: 'Efektif + Asesmen', cls: 'tag-info' },
  NONREGULER: { label: 'Non-Reguler', cls: 'tag-warn' },
  LIBUR: { label: 'Libur', cls: 'tag-err' }
};

function getDefaultYearMonth(tp, sem) {
  const m = String(tp || '2026/2027').match(/(\d{4})/);
  const yAwal = m ? parseInt(m[1], 10) : new Date().getFullYear();
  const isGenap = String(sem || 'I').toUpperCase() === 'II';
  return {
    tahun: isGenap ? yAwal + 1 : yAwal,
    bulan: isGenap ? 1 : 7
  };
}

function enumerateDatesInclusive(startIso, endIso, skipSunday = false) {
  const start = new Date(startIso + 'T00:00:00');
  const end = endIso ? new Date(endIso + 'T00:00:00') : start;
  if (isNaN(start.getTime()) || isNaN(end.getTime()) || end < start) return [startIso];

  const dates = [];
  const cursor = new Date(start);
  let guard = 0;
  while (cursor <= end && guard < 180) {
    if (!skipSunday || cursor.getDay() !== 0) {
      const y = cursor.getFullYear();
      const m = String(cursor.getMonth() + 1).padStart(2, '0');
      const d = String(cursor.getDate()).padStart(2, '0');
      dates.push(`${y}-${m}-${d}`);
    }
    cursor.setDate(cursor.getDate() + 1);
    guard++;
  }
  return dates.length > 0 ? dates : [startIso];
}

function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Gagal membaca berkas.'));
    reader.readAsDataURL(file);
  });
}

async function downloadKalenderTemplateExcel(tp) {
  const { default: ExcelJS } = await import('exceljs');
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Kalender_Pendidikan');
  ws.addRow([...KALENDER_TEMPLATE_HEADERS]);
  const sample = getPresetKalenderPessel20262027().slice(0, 6);
  sample.forEach(ev => {
    ws.addRow([
      ev.mulai,
      ev.selesai,
      ev.namaKegiatan,
      ev.kategori,
      ev.isHariEfektif ? 'YA' : 'TIDAK',
      ev.berlakuUntuk || 'SEMUA'
    ]);
  });
  ws.getRow(1).font = { bold: true };
  ws.columns.forEach((col, i) => { col.width = i === 2 ? 42 : 18; });
  const buf = await wb.xlsx.writeBuffer();
  const blob = new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `Template_Kalender_Pendidikan_${String(tp || '2026_2027').replace(/\//g, '_')}.xlsx`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function readKalenderExcelRows(file) {
  const name = String(file.name || '').toLowerCase();
  if (name.endsWith('.csv')) {
    const text = await file.text();
    return text.split(/\r?\n/).filter(l => l.trim()).map(line => line.split(/[,;]/).map(c => c.replace(/^"|"$/g, '').trim()));
  }
  const { default: ExcelJS } = await import('exceljs');
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(await file.arrayBuffer());
  const ws = wb.worksheets[0];
  if (!ws) throw new Error('Sheet pertama tidak ditemukan.');
  const rows = [];
  ws.eachRow({ includeEmpty: false }, row => {
    const vals = [];
    for (let c = 1; c <= Math.max(row.cellCount, 6); c++) {
      const v = row.getCell(c).value;
      if (v instanceof Date) vals.push(v);
      else if (v && typeof v === 'object' && v.text) vals.push(String(v.text));
      else if (v && typeof v === 'object' && Array.isArray(v.richText)) vals.push(v.richText.map(r => r.text).join(''));
      else vals.push(String(v ?? ''));
    }
    rows.push(vals);
  });
  return rows;
}

export function renderKalenderPage(container, appState) {
  const { bootstrap } = appState;
  const user = bootstrap.user || {};
  const isAdmin = user.role === 'ADMIN';
  if (!isAdmin) {
    container.innerHTML = `
      <div class="state-box">
        <div class="state-box-title" style="color:var(--status-err-fg);">Akses Khusus Operator Sekolah (Admin)</div>
        <p class="state-box-desc">Pengaturan Kalender Pendidikan dikelola terpusat oleh Operator (Admin) dan otomatis digunakan pada Jadwal Pelajaran, Data ATP, Prota/Promes, dan Absensi seluruh guru.</p>
      </div>
    `;
    return;
  }
  const cfg = bootstrap.config || {};
  const tp = cfg.tahun_pelajaran || '2026/2027';
  const allKelas = bootstrap.allKelasList || bootstrap.kelasList || [];

  let activeSem = String(cfg.semester_aktif || 'I').toUpperCase() === 'II' ? 'II' : 'I';
  let filterKelas = '';
  let jpPerPekan = 4;
  const initYm = getDefaultYearMonth(tp, activeSem);
  let viewTahun = initYm.tahun;
  let viewBulan = initYm.bulan;

  let bulanData = null;
  let semesterData = null;
  let flashBanner = '';
  let stagingEvents = [];

  container.innerHTML = `
    <div class="page-header">
      <div>
        <div class="page-eyebrow">Skema 6 Hari Sekolah (Senin s.d. Sabtu Aktif, Minggu Libur Rutin)</div>
        <h1 class="page-title">Kalender Pendidikan &amp; Kalkulator Pekan Efektif</h1>
        <p class="page-subtitle">
          Dasar perhitungan arsir otomatis cetak Daftar Hadir A4 Landscape serta alokasi Pekan &amp; Jam Pelajaran (JP) Efektif Prota/Promes.
        </p>
      </div>
      <div class="page-actions" style="display:flex;gap:8px;flex-wrap:wrap;">
        <button type="button" id="cal-print-matrix-btn" class="btn btn-secondary">
          ${iconSvg('print')}
          <span>Cetak Matriks 1 Tahun (A4)</span>
        </button>
        <button type="button" id="cal-print-btn" class="btn btn-tertiary">
          ${iconSvg('print')}
          <span>Cetak Pekan Efektif (A4)</span>
        </button>
        ${isAdmin ? `
          <button type="button" id="cal-add-btn" class="btn btn-primary">
            ${iconSvg('plus')}
            <span>Tambah Libur / Agenda</span>
          </button>
        ` : ''}
      </div>
    </div>

    <div id="cal-flash-slot" aria-live="polite"></div>

    <div class="panel" style="margin-bottom:16px;display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:space-between;">
      <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;">
        <button type="button" id="cal-preset-pessel-btn" class="btn btn-secondary btn-sm">
          Muat Preset Pessel 2026/2027
        </button>
        <button type="button" id="cal-tpl-excel-btn" class="btn btn-ghost btn-sm">
          Unduh Template Excel
        </button>
        <label class="btn btn-tertiary btn-sm" style="margin:0;cursor:pointer;">
          <span>Impor Excel / CSV</span>
          <input type="file" id="cal-excel-input" accept=".xlsx,.csv" style="display:none;">
        </label>
        <label class="btn btn-ghost btn-sm" style="margin:0;cursor:pointer;">
          <span>Upload Surat Kalender dengan AI (PDF / Word / Gambar)</span>
          <input type="file" id="cal-ai-input" accept=".pdf,.docx,.xlsx,.csv,.txt,.png,.jpg,.jpeg" style="display:none;">
        </label>
      </div>
      <span style="font-size:0.75rem;color:var(--ink-muted);">Impor otomatis melewati hari Minggu dan menyimpan Semester I &amp; II sekaligus.</span>
    </div>

    <div id="cal-staging-slot"></div>

    <div class="toolbar-row" aria-label="Pengaturan Kalkulator Kalender">
      <div class="field">
        <label for="cal-sem-select">Semester</label>
        <select id="cal-sem-select">
          <option value="I" ${activeSem === 'I' ? 'selected' : ''}>Semester I (Juli s.d. Desember)</option>
          <option value="II" ${activeSem === 'II' ? 'selected' : ''}>Semester II (Januari s.d. Juni)</option>
        </select>
      </div>

      <div class="field">
        <label for="cal-bulan-select">Bulan Kalender</label>
        <select id="cal-bulan-select"></select>
      </div>

      <div class="field">
        <label for="cal-kelas-select">Berlaku untuk Kelas</label>
        <select id="cal-kelas-select">
          <option value="">Semua Kelas (Umum)</option>
          ${allKelas.map(k => `<option value="${escapeHtml(k)}">${escapeHtml(k)}</option>`).join('')}
        </select>
      </div>

      <div class="field">
        <label for="cal-jp-input">Alokasi JP Mapel / Pekan</label>
        <input type="number" id="cal-jp-input" min="1" max="40" step="1" value="${jpPerPekan}">
      </div>
    </div>

    <div id="cal-semester-summary-slot" style="margin-top:20px;"></div>

    <div class="split-asymmetric" style="margin-top:24px;">
      <section class="section-block" aria-labelledby="cal-grid-heading">
        <div class="section-head">
          <h2 id="cal-grid-heading" class="section-title">Kalender Bulanan (Sabtu Aktif, Minggu Libur)</h2>
          <span class="section-desc">
            ${isAdmin ? 'Klik tanggal mana pun untuk menambah atau menyunting agenda/libur.' : 'Tampilan baca sesuai kalender sekolah.'}
          </span>
        </div>
        <div id="cal-month-grid-slot"></div>
      </section>

      <section class="section-block" aria-labelledby="cal-rincian-heading">
        <div class="section-head">
          <h2 id="cal-rincian-heading" class="section-title">Rincian Hari &amp; Pekan Efektif Semester</h2>
          <span class="section-desc">Distribusi Senin s.d. Sabtu untuk Prota/Promes</span>
        </div>
        <div id="cal-semester-table-slot"></div>
      </section>
    </div>

    <section class="section-block" style="margin-top:24px;" aria-labelledby="cal-weekly-heading">
      <div class="section-head">
        <h2 id="cal-weekly-heading" class="section-title">Rekap Mingguan Semester (Acuan Prota &amp; Promes)</h2>
        <span class="section-desc">Memisahkan Hari Efektif Reguler, Hari Asesmen, dan Hari Libur per pekan</span>
      </div>
      <div id="cal-weekly-table-slot"></div>
    </section>

    <dialog id="cal-entry-dialog" class="carbon-dialog" closedby="any" aria-labelledby="cal-dialog-title">
      <div class="carbon-dialog-head">
        <h1 id="cal-dialog-title">Atur Hari Libur atau Agenda Sekolah</h1>
        <button type="button" id="cal-dialog-close-x" class="btn btn-ghost btn-sm" aria-label="Tutup dialog">
          ${iconSvg('close')}
        </button>
      </div>
      <form id="cal-entry-form" novalidate>
        <div class="carbon-dialog-body">
          <div id="cal-dialog-err" aria-live="polite"></div>

          <div class="split-2col">
            <div class="field">
              <label for="cal-f-start">Mulai Tanggal</label>
              <input type="date" id="cal-f-start" required data-error="cal-f-start-err">
              <div id="cal-f-start-err" class="error-msg">Tanggal mulai wajib diisi.</div>
            </div>
            <div class="field">
              <label for="cal-f-end">Sampai Tanggal (Opsional)</label>
              <input type="date" id="cal-f-end">
              <span class="field-hint">Isi jika libur berlangsung beberapa hari berturut-turut.</span>
            </div>
          </div>

          <div class="split-2col">
            <div class="field">
              <label for="cal-f-kategori">Kategori</label>
              <select id="cal-f-kategori">
                ${KATEGORI_KALENDER.map(k => `<option value="${k.value}">${escapeHtml(k.label)}</option>`).join('')}
              </select>
            </div>
            <div class="field">
              <label for="cal-f-berlaku">Berlaku bagi</label>
              <select id="cal-f-berlaku">
                <option value="SEMUA">SEMUA KELAS</option>
                ${allKelas.map(k => `<option value="${escapeHtml(k)}">${escapeHtml(k)}</option>`).join('')}
              </select>
            </div>
          </div>

          <div class="field">
            <label for="cal-f-ket">Keterangan Agenda / Nama Hari Libur</label>
            <input type="text" id="cal-f-ket" required data-error="cal-f-ket-err" placeholder="Contoh: Hari Kemerdekaan RI atau Pekan PTS Ganjil">
            <div id="cal-f-ket-err" class="error-msg">Keterangan agenda atau hari libur wajib diisi.</div>
          </div>

          <label class="checkbox-row" for="cal-f-efektif">
            <input type="checkbox" id="cal-f-efektif">
            <span>Tetap dihitung sebagai Hari Efektif Belajar (tidak mengarsir kolom absen)</span>
          </label>

          <label class="checkbox-row" for="cal-f-skip-sun">
            <input type="checkbox" id="cal-f-skip-sun" checked>
            <span>Lewati hari Minggu otomatis saat menyimpan rentang tanggal</span>
          </label>
        </div>
        <div class="carbon-dialog-foot">
          <button type="button" id="cal-delete-btn" class="btn btn-danger" style="margin-right:auto;display:none;">Hapus Tanggal Ini</button>
          <button type="button" id="cal-cancel-btn" class="btn btn-ghost">Batal</button>
          <button type="submit" id="cal-save-btn" class="btn btn-primary">Simpan ke Kalender</button>
        </div>
      </form>
    </dialog>
  `;

  const semSelect = container.querySelector('#cal-sem-select');
  const bulanSelect = container.querySelector('#cal-bulan-select');
  const kelasSelect = container.querySelector('#cal-kelas-select');
  const jpInput = container.querySelector('#cal-jp-input');
  const flashSlot = container.querySelector('#cal-flash-slot');
  const summarySlot = container.querySelector('#cal-semester-summary-slot');
  const gridSlot = container.querySelector('#cal-month-grid-slot');
  const tableSlot = container.querySelector('#cal-semester-table-slot');
  const weeklySlot = container.querySelector('#cal-weekly-table-slot');

  const dialog = container.querySelector('#cal-entry-dialog');
  const form = container.querySelector('#cal-entry-form');
  const fStart = container.querySelector('#cal-f-start');
  const fEnd = container.querySelector('#cal-f-end');
  const fKategori = container.querySelector('#cal-f-kategori');
  const fBerlaku = container.querySelector('#cal-f-berlaku');
  const fKet = container.querySelector('#cal-f-ket');
  const fEfektif = container.querySelector('#cal-f-efektif');
  const fSkipSun = container.querySelector('#cal-f-skip-sun');
  const deleteBtn = container.querySelector('#cal-delete-btn');
  const saveBtn = container.querySelector('#cal-save-btn');
  const dialogErr = container.querySelector('#cal-dialog-err');

  let editingExistingDate = '';
  let editingExistingBerlaku = 'SEMUA';

  function populateBulanOptions() {
    const m = String(tp).match(/(\d{4})/);
    const yAwal = m ? parseInt(m[1], 10) : new Date().getFullYear();
    const months = activeSem === 'II'
      ? [1, 2, 3, 4, 5, 6].map(b => ({ tahun: yAwal + 1, bulan: b }))
      : [7, 8, 9, 10, 11, 12].map(b => ({ tahun: yAwal, bulan: b }));

    const currentValid = months.some(x => x.tahun === viewTahun && x.bulan === viewBulan);
    if (!currentValid) {
      viewTahun = months[0].tahun;
      viewBulan = months[0].bulan;
    }

    bulanSelect.innerHTML = months.map(x => `
      <option value="${x.tahun}-${x.bulan}" ${x.tahun === viewTahun && x.bulan === viewBulan ? 'selected' : ''}>
        ${NAMA_BULAN[x.bulan]} ${x.tahun}
      </option>
    `).join('');
  }

  function renderFlash() {
    flashSlot.innerHTML = flashBanner
      ? `<div class="notice-banner is-success">${escapeHtml(flashBanner)}</div>`
      : '';
  }

  function renderSemesterSummary() {
    if (!semesterData) return;
    const jpEstimasi = Math.max(0, semesterData.pekanEfektifBulat * (Number(jpPerPekan) || 0));

    summarySlot.innerHTML = `
      <div class="summary-strip" aria-label="Hasil Kalkulator Pekan dan JP Efektif">
        <div class="summary-cell">
          <div class="summary-label">Hari Efektif Semester ${escapeHtml(semesterData.semester)}</div>
          <div class="summary-value">${semesterData.totalHariEfektif}</div>
          <div class="summary-note">Reguler: ${semesterData.totalHariEfektifReguler ?? semesterData.totalHariEfektif} hr | Asesmen: ${semesterData.totalHariAsesmen || 0} hr | Libur: ${semesterData.totalLiburKhusus} hr</div>
        </div>
        <div class="summary-cell">
          <div class="summary-label">Pekan Efektif Belajar</div>
          <div class="summary-value">${semesterData.pekanEfektifBulat} <span style="font-size:0.9375rem;">pekan</span></div>
          <div class="summary-note">Presisi desimal: ${semesterData.pekanEfektifDesimal} pekan (pembagi 6 hari)</div>
        </div>
        <div class="summary-cell">
          <div class="summary-label">Pekan Tidak Efektif</div>
          <div class="summary-value">${semesterData.pekanTidakEfektif}</div>
          <div class="summary-note">Dari total ${semesterData.pekanKalender} pekan kalender</div>
        </div>
        <div class="summary-cell">
          <div class="summary-label">Estimasi JP Efektif (${jpPerPekan} JP/pekan)</div>
          <div class="summary-value">${jpEstimasi} <span style="font-size:0.9375rem;">JP</span></div>
          <div class="summary-note">${semesterData.pekanEfektifBulat} pekan efektif x ${jpPerPekan} JP</div>
        </div>
      </div>
    `;

    const rincian = semesterData.rincianBulan || [];
    const totDow = semesterData.efektifPerHari || {};

    tableSlot.innerHTML = `
      <div tabindex="0" role="region" aria-label="Tabel rincian pekan efektif per bulan" class="table-wrapper">
        <table class="data-table">
          <thead>
            <tr>
              <th scope="col">Bulan</th>
              <th scope="col">Efektif</th>
              <th scope="col">Libur</th>
              <th scope="col">Pekan</th>
              <th scope="col">Sen..Sab</th>
            </tr>
          </thead>
          <tbody>
            ${rincian.map(b => {
              const d = b.efektifPerHari || {};
              return `
                <tr>
                  <th scope="row">${escapeHtml(b.namaBulan)} ${b.tahun}</th>
                  <td class="mono"><strong>${b.hariEfektif}</strong> hr</td>
                  <td class="mono">${b.hariMinggu + b.hariLiburKhusus}</td>
                  <td class="mono">${b.pekanEfektif} (${b.pekanEfektifDesimal})</td>
                  <td class="mono" style="font-size:0.75rem;">
                    ${d.Senin || 0}/${d.Selasa || 0}/${d.Rabu || 0}/${d.Kamis || 0}/${d.Jumat || 0}/${d.Sabtu || 0}
                  </td>
                </tr>
              `;
            }).join('')}
          </tbody>
          <tfoot>
            <tr style="background:var(--surface-2);font-weight:600;">
              <td style="padding:10px 14px;">Total Sem. ${escapeHtml(semesterData.semester)}</td>
              <td class="mono" style="padding:10px 14px;">${semesterData.totalHariEfektif} hr</td>
              <td class="mono" style="padding:10px 14px;">${semesterData.totalMinggu + semesterData.totalLiburKhusus}</td>
              <td class="mono" style="padding:10px 14px;">${semesterData.pekanEfektifBulat} pkn</td>
              <td class="mono" style="padding:10px 14px;font-size:0.75rem;">
                ${totDow.Senin || 0}/${totDow.Selasa || 0}/${totDow.Rabu || 0}/${totDow.Kamis || 0}/${totDow.Jumat || 0}/${totDow.Sabtu || 0}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
    `;

    const mingguan = semesterData.rincianMingguan || [];
    weeklySlot.innerHTML = mingguan.length === 0 ? `
      <div class="state-box"><div class="state-box-title">Belum ada data pekan semester</div></div>
    ` : `
      <div tabindex="0" role="region" aria-label="Tabel rekap mingguan semester" class="table-wrapper">
        <table class="data-table">
          <thead>
            <tr>
              <th scope="col">Pekan</th>
              <th scope="col">Rentang Tanggal</th>
              <th scope="col">Bulan</th>
              <th scope="col">Reguler</th>
              <th scope="col">Asesmen</th>
              <th scope="col">Libur</th>
              <th scope="col">Status</th>
              <th scope="col">Kegiatan Penting</th>
            </tr>
          </thead>
          <tbody>
            ${mingguan.map(w => {
              const badge = STATUS_MINGGU_BADGE[w.statusMinggu] || { label: w.statusMinggu, cls: 'tag-info' };
              return `
                <tr>
                  <th scope="row" class="mono">M-${w.mingguKe}</th>
                  <td class="mono" style="white-space:nowrap;">${escapeHtml(w.mulai)} s.d. ${escapeHtml(w.selesai)}</td>
                  <td>${escapeHtml(w.namaBulan)}</td>
                  <td class="mono">${w.hariEfektifReguler} hr</td>
                  <td class="mono">${w.hariAsesmen} hr</td>
                  <td class="mono">${w.hariLibur} hr</td>
                  <td><span class="tag ${badge.cls}">${escapeHtml(badge.label)}</span></td>
                  <td>${escapeHtml(w.kegiatanPenting || '-')}</td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>
      </div>
    `;
  }

  function printKalenderSemester() {
    if (!semesterData) return;
    const kepsek = bootstrap.kepsek || { nama: '.........................', nip: '-' };
    const sekolah = cfg.nama_sekolah || 'SDN 15 BUNGA PASANG';
    const alamat = cfg.alamat_sekolah || '';
    const rincian = semesterData.rincianBulan || [];
    const mingguan = semesterData.rincianMingguan || [];
    const jpEstimasi = Math.max(0, semesterData.pekanEfektifBulat * (Number(jpPerPekan) || 0));

    const html = `
      <!DOCTYPE html><html lang="id"><head><meta charset="utf-8"><title>Kalender Pendidikan &amp; Pekan Efektif</title>
      <style>
        @page { size: A4 portrait; margin: 12mm; }
        body { font-family: Arial, Helvetica, sans-serif; color: #111; font-size: 10pt; margin: 0; }
        h1 { font-size: 13pt; margin: 0 0 2px; text-align: center; text-transform: uppercase; }
        h2 { font-size: 10.5pt; margin: 14px 0 6px; }
        .sub { text-align: center; font-size: 9pt; margin: 0 0 12px; border-bottom: 2px solid #111; padding-bottom: 6px; }
        .meta { width: 100%; border-collapse: collapse; margin-bottom: 10px; font-size: 9.5pt; }
        .meta td { padding: 2px 6px; }
        table.grid { width: 100%; border-collapse: collapse; margin-bottom: 12px; font-size: 8.8pt; }
        table.grid th, table.grid td { border: 1px solid #333; padding: 4px 6px; }
        table.grid th { background: #e8eef5; text-align: left; }
        .num { text-align: center; }
        .ttd { width: 100%; margin-top: 18px; border-collapse: collapse; page-break-inside: avoid; }
        .ttd td { width: 50%; text-align: center; vertical-align: top; }
      </style></head><body>
      <h1>PERHITUNGAN HARI &amp; PEKAN EFEKTIF BELAJAR</h1>
      <div class="sub">${escapeHtml(sekolah)}${alamat ? ' | ' + escapeHtml(alamat) : ''} | Tahun Pelajaran ${escapeHtml(tp)} Semester ${escapeHtml(semesterData.semester)}</div>
      <table class="meta">
        <tr><td><strong>Kelas / Lingkup</strong></td><td>: ${escapeHtml(semesterData.kelas || 'SEMUA')}</td><td><strong>Hari Efektif Total</strong></td><td>: ${semesterData.totalHariEfektif} hari (${semesterData.pekanEfektifBulat} pekan bulat)</td></tr>
        <tr><td><strong>Skema Hari Sekolah</strong></td><td>: 6 Hari (Senin s.d. Sabtu)</td><td><strong>Hari Reguler / Asesmen</strong></td><td>: ${semesterData.totalHariEfektifReguler ?? semesterData.totalHariEfektif} hr reguler, ${semesterData.totalHariAsesmen || 0} hr asesmen</td></tr>
        <tr><td><strong>Estimasi JP (${jpPerPekan} JP/pekan)</strong></td><td>: ${jpEstimasi} JP</td><td><strong>Libur Khusus</strong></td><td>: ${semesterData.totalLiburKhusus} hari</td></tr>
      </table>
      <h2>A. Rincian Per Bulan</h2>
      <table class="grid">
        <thead><tr><th>Bulan</th><th class="num">Efektif</th><th class="num">Reguler</th><th class="num">Asesmen</th><th class="num">Libur</th><th class="num">Pekan Efektif</th></tr></thead>
        <tbody>${rincian.map(b => `<tr><td>${escapeHtml(b.namaBulan)} ${b.tahun}</td><td class="num">${b.hariEfektif}</td><td class="num">${b.hariEfektifReguler ?? b.hariEfektif}</td><td class="num">${b.hariAsesmen || 0}</td><td class="num">${b.hariMinggu + b.hariLiburKhusus}</td><td class="num">${b.pekanEfektif} (${b.pekanEfektifDesimal})</td></tr>`).join('')}</tbody>
      </table>
      <h2>B. Rincian Mingguan Semester</h2>
      <table class="grid">
        <thead><tr><th class="num">Pekan</th><th>Rentang Tanggal</th><th>Bulan</th><th class="num">Reguler</th><th class="num">Asesmen</th><th class="num">Libur</th><th>Status</th><th>Kegiatan</th></tr></thead>
        <tbody>${mingguan.map(w => `<tr><td class="num">M-${w.mingguKe}</td><td>${escapeHtml(w.mulai)} s.d. ${escapeHtml(w.selesai)}</td><td>${escapeHtml(w.namaBulan)}</td><td class="num">${w.hariEfektifReguler}</td><td class="num">${w.hariAsesmen}</td><td class="num">${w.hariLibur}</td><td>${escapeHtml((STATUS_MINGGU_BADGE[w.statusMinggu] || {}).label || w.statusMinggu)}</td><td>${escapeHtml(w.kegiatanPenting || '-')}</td></tr>`).join('')}</tbody>
      </table>
      <table class="ttd"><tr><td>Mengetahui,<br>Kepala Sekolah<br><br><br><br><strong>${escapeHtml(kepsek.nama || '.........................')}</strong><br>NIP. ${escapeHtml(kepsek.nip || '-')}</td><td>Bunga Pasang, .........................<br>Operator / Guru<br><br><br><br><strong>${escapeHtml(user.nama || '.........................')}</strong><br>NIP. ${escapeHtml(user.nip || '-')}</td></tr></table>
      </body></html>
    `;
    printHtmlDocument(html, `Pekan_Efektif_${tp.replace('/', '-')}_Sem_${semesterData.semester}`);
  }

  function openEntryModal(prefill = {}) {
    if (!isAdmin) return;
    dialogErr.innerHTML = '';
    fStart.value = prefill.tanggal || `${viewTahun}-${String(viewBulan).padStart(2, '0')}-01`;
    fEnd.value = '';
    fKategori.value = prefill.kategori && KATEGORI_KALENDER.some(k => k.value === prefill.kategori)
      ? prefill.kategori
      : 'LIBUR_NASIONAL';
    fBerlaku.value = prefill.berlakuKelas || (filterKelas || 'SEMUA');
    fKet.value = prefill.keterangan || '';
    fEfektif.checked = Boolean(prefill.masukEfektif);

    editingExistingDate = prefill.isExisting ? prefill.tanggal : '';
    editingExistingBerlaku = prefill.isExisting ? (prefill.berlakuKelas || 'SEMUA') : 'SEMUA';
    deleteBtn.style.display = editingExistingDate ? 'inline-flex' : 'none';

    openModal(dialog);
  }

  function renderMonthGrid() {
    if (!bulanData) return;
    const days = bulanData.detailHari || [];
    if (days.length === 0) {
      gridSlot.innerHTML = `<div class="state-box"><div class="state-box-title">Data hari bulan ini kosong</div></div>`;
      return;
    }

    // Urutan kolom Senin (1) .. Sabtu (6), Minggu (0) di kolom ke-7
    const firstDow = days[0].dow;
    const leadingBlanks = firstDow === 0 ? 6 : firstDow - 1;
    const blanksHtml = Array.from({ length: leadingBlanks })
      .map(() => `<div class="cal-day is-empty" aria-hidden="true"></div>`)
      .join('');

    const daysHtml = days.map((d) => {
      const isSunday = d.dow === 0;
      const isCustomHoliday = !isSunday && d.isLibur;
      const hasNote = Boolean(d.keterangan);
      let badgeHtml = '';

      if (isSunday) {
        badgeHtml = '<span class="tag tag-err">Minggu</span>';
      } else if (isCustomHoliday) {
        badgeHtml = `<span class="tag tag-warn">${escapeHtml(d.status)}</span>`;
      } else if (d.dow === 6) {
        badgeHtml = '<span class="tag tag-ok">Sabtu Aktif</span>';
      } else if (hasNote) {
        badgeHtml = `<span class="tag tag-info">${escapeHtml(d.status)}</span>`;
      }

      const inner = `
        <div class="cal-day-top">
          <span class="cal-day-num">${d.hari} <span style="font-weight:400;font-size:0.75rem;color:var(--ink-muted);">${escapeHtml(d.namaHari.slice(0, 3))}</span></span>
          ${badgeHtml}
        </div>
        <div class="cal-day-note">${hasNote ? escapeHtml(d.keterangan) : (isSunday ? 'Libur rutin' : 'Hari efektif')}</div>
      `;

      const classes = [
        'cal-day',
        isSunday ? 'is-sunday' : '',
        isCustomHoliday ? 'is-holiday' : '',
        isAdmin ? 'is-interactive' : ''
      ].filter(Boolean).join(' ');

      if (isAdmin) {
        return `
          <button
            type="button"
            class="${classes}"
            data-tgl="${escapeHtml(d.tanggal)}"
            data-status="${escapeHtml(d.status)}"
            data-ket="${escapeHtml(d.keterangan || '')}"
            data-efektif="${d.isEfektif ? '1' : '0'}"
            aria-label="${d.hari} ${escapeHtml(NAMA_BULAN[bulanData.bulan])} (${escapeHtml(d.namaHari)}): ${escapeHtml(d.keterangan || d.status)}"
          >
            ${inner}
          </button>
        `;
      }
      return `<div class="${classes}">${inner}</div>`;
    }).join('');

    gridSlot.innerHTML = `
      <div style="margin-bottom:10px;font-size:0.875rem;color:var(--ink-muted);">
        <strong>${escapeHtml(NAMA_BULAN[bulanData.bulan])} ${bulanData.tahun}:</strong>
        ${bulanData.hariEfektif} hari efektif belajar | ${bulanData.hariMinggu} Minggu | ${bulanData.hariLiburKhusus} hari libur khusus
      </div>
      <div class="cal-weekday-header" aria-hidden="true">
        <div>Senin</div>
        <div>Selasa</div>
        <div>Rabu</div>
        <div>Kamis</div>
        <div>Jumat</div>
        <div>Sabtu (Aktif)</div>
        <div class="is-sunday">Minggu (Libur)</div>
      </div>
      <div class="cal-grid">
        ${blanksHtml}
        ${daysHtml}
      </div>
    `;

    if (isAdmin) {
      gridSlot.querySelectorAll('button.cal-day').forEach((btn) => {
        btn.addEventListener('click', () => {
          const ket = btn.dataset.ket || '';
          const st = btn.dataset.status || '';
          const isExisting = Boolean(ket) || (st !== 'EFEKTIF' && st !== 'MINGGU');
          openEntryModal({
            tanggal: btn.dataset.tgl,
            kategori: st,
            keterangan: ket,
            masukEfektif: btn.dataset.efektif === '1' && Boolean(ket),
            berlakuKelas: filterKelas || 'SEMUA',
            isExisting
          });
        });
      });
    }
  }

  async function loadAllKalender() {
    gridSlot.innerHTML = `
      <div class="state-box" aria-busy="true">
        <div class="state-box-title">Menghitung kalender 6 hari sekolah...</div>
        <p class="state-box-desc">Memuat hari efektif ${escapeHtml(NAMA_BULAN[viewBulan])} ${viewTahun} dan kalkulasi Semester ${activeSem}.</p>
      </div>
    `;
    try {
      const [bRes, sRes] = await Promise.all([
        callApi('hitungEfektifBulan', {
          tahunPelajaran: tp,
          tahun: viewTahun,
          bulan: viewBulan,
          kelas: filterKelas
        }),
        callApi('hitungEfektifSemester', {
          tahunPelajaran: tp,
          semester: activeSem,
          kelas: filterKelas,
          jpPerPekan: jpPerPekan
        })
      ]);
      bulanData = bRes;
      semesterData = sRes;
      renderFlash();
      renderSemesterSummary();
      renderMonthGrid();
    } catch (err) {
      gridSlot.innerHTML = `
        <div class="state-box">
          <div class="state-box-title" style="color:var(--status-err-fg);">Gagal memuat Kalender Pendidikan</div>
          <p class="state-box-desc">${escapeHtml(err.message)}</p>
          <button type="button" id="cal-retry-btn" class="btn btn-primary btn-sm">Coba Lagi</button>
        </div>
      `;
      gridSlot.querySelector('#cal-retry-btn')?.addEventListener('click', loadAllKalender);
    }
  }

  populateBulanOptions();

  semSelect.addEventListener('change', () => {
    activeSem = semSelect.value;
    populateBulanOptions();
    loadAllKalender();
  });

  bulanSelect.addEventListener('change', () => {
    const [y, m] = bulanSelect.value.split('-').map(Number);
    viewTahun = y;
    viewBulan = m;
    loadAllKalender();
  });

  kelasSelect.addEventListener('change', () => {
    filterKelas = kelasSelect.value;
    loadAllKalender();
  });

  jpInput.addEventListener('input', () => {
    jpPerPekan = Math.max(1, parseInt(jpInput.value || '1', 10) || 1);
    renderSemesterSummary();
  });

  fKategori.addEventListener('change', () => {
    const found = KATEGORI_KALENDER.find(k => k.value === fKategori.value);
    if (found) fEfektif.checked = found.defaultEfektif;
  });

  container.querySelector('#cal-print-matrix-btn')?.addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    const orig = btn.innerHTML;
    btn.textContent = 'Menyiapkan 12 bulan...';
    try {
      const mTp = String(tp || '2026/2027').match(/(\d{4})/);
      const yAwal = mTp ? parseInt(mTp[1], 10) : new Date().getFullYear();
      const s1MonthsReq = [7, 8, 9, 10, 11, 12].map(b =>
        callApi('hitungEfektifBulan', { tahunPelajaran: tp, tahun: yAwal, bulan: b, kelas: filterKelas })
      );
      const s2MonthsReq = [1, 2, 3, 4, 5, 6].map(b =>
        callApi('hitungEfektifBulan', { tahunPelajaran: tp, tahun: yAwal + 1, bulan: b, kelas: filterKelas })
      );
      const [s1Months, s2Months, s1Sum, s2Sum] = await Promise.all([
        Promise.all(s1MonthsReq),
        Promise.all(s2MonthsReq),
        callApi('hitungEfektifSemester', { tahunPelajaran: tp, semester: 'I', kelas: filterKelas, jpPerPekan }),
        callApi('hitungEfektifSemester', { tahunPelajaran: tp, semester: 'II', kelas: filterKelas, jpPerPekan })
      ]);
      printMatriksKalenderTahunan({
        tahunPelajaran: tp,
        kelasLabel: filterKelas || 'SEMUA KELAS',
        sekolah: {
          nama: cfg.nama_sekolah || 'SDN 15 BUNGA PASANG',
          alamat: cfg.alamat_sekolah || '',
          npsn: cfg.npsn || ''
        },
        kepsek: bootstrap.kepsek || {},
        user,
        sem1Months: s1Months,
        sem2Months: s2Months,
        sem1Summary: s1Sum,
        sem2Summary: s2Sum
      });
    } catch (err) {
      flashSlot.innerHTML = `<div class="notice-banner is-error">Gagal menyiapkan cetak matriks kalender: ${escapeHtml(err.message)}</div>`;
    } finally {
      btn.disabled = false;
      btn.innerHTML = orig;
    }
  });

  container.querySelector('#cal-print-btn')?.addEventListener('click', printKalenderSemester);
  container.querySelector('#cal-add-btn')?.addEventListener('click', () => openEntryModal());
  container.querySelector('#cal-dialog-close-x')?.addEventListener('click', () => dialog.close());
  container.querySelector('#cal-cancel-btn')?.addEventListener('click', () => dialog.close());

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    dialogErr.innerHTML = '';
    if (!form.checkValidity()) {
      form.querySelector(':invalid')?.focus();
      return;
    }

    const dates = enumerateDatesInclusive(fStart.value, fEnd.value, fSkipSun.checked);
    const items = dates.map(tgl => ({
      tanggal: tgl,
      tahunPelajaran: tp,
      semester: activeSem,
      kategori: fKategori.value,
      keterangan: fKet.value.trim(),
      berlakuKelas: fBerlaku.value,
      masukEfektif: fEfektif.checked
    }));

    saveBtn.disabled = true;
    saveBtn.textContent = 'Menyimpan...';
    try {
      await callApi('saveKalenderBatch', { items });
      dialog.close();
      flashBanner = `${items.length} tanggal kalender berhasil disimpan.`;
      announcePolite(flashBanner);
      await loadAllKalender();
    } catch (err) {
      dialogErr.innerHTML = `<div class="notice-banner is-error">${escapeHtml(err.message)}</div>`;
    } finally {
      saveBtn.disabled = false;
      saveBtn.textContent = 'Simpan ke Kalender';
    }
  });

  deleteBtn.addEventListener('click', async () => {
    if (!editingExistingDate) return;
    deleteBtn.disabled = true;
    deleteBtn.textContent = 'Menghapus...';
    try {
      await callApi('deleteKalender', {
        tanggal: editingExistingDate,
        berlakuKelas: editingExistingBerlaku
      });
      dialog.close();
      flashBanner = `Entri kalender tanggal ${editingExistingDate} berhasil dihapus.`;
      announcePolite(flashBanner);
      await loadAllKalender();
    } catch (err) {
      dialogErr.innerHTML = `<div class="notice-banner is-error">${escapeHtml(err.message)}</div>`;
    } finally {
      deleteBtn.disabled = false;
      deleteBtn.textContent = 'Hapus Tanggal Ini';
    }
  });

  const stagingSlot = container.querySelector('#cal-staging-slot');

  function renderStaging() {
    if (!stagingSlot) return;
    if (stagingEvents.length === 0) {
      stagingSlot.innerHTML = '';
      return;
    }
    const expandedCount = expandKalenderEventsToEntries(stagingEvents).length;
    stagingSlot.innerHTML = `
      <section class="panel" style="margin-bottom:20px;border:1px solid var(--accent-primary);">
        <div class="section-head" style="margin-bottom:10px;">
          <div>
            <h2 class="section-title">Pratinjau Staging Kalender (${stagingEvents.length} agenda | ${expandedCount} tanggal efektif/libur)</h2>
            <p class="section-desc">Periksa daftar agenda sebelum disimpan ke kalender sekolah. Klik Hapus jika ada baris yang tidak diperlukan.</p>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button type="button" id="cal-stg-cancel" class="btn btn-ghost btn-sm">Batalkan</button>
            <button type="button" id="cal-stg-apply" class="btn btn-primary btn-sm">Terapkan &amp; Simpan ke Kalender Sekolah</button>
          </div>
        </div>
        <div tabindex="0" role="region" aria-label="Tabel Pratinjau Staging Kalender" class="table-wrapper">
          <table class="data-table">
            <thead>
              <tr>
                <th scope="col">Mulai</th>
                <th scope="col">Selesai</th>
                <th scope="col">Nama Kegiatan / Libur</th>
                <th scope="col">Kategori</th>
                <th scope="col">Status KBM</th>
                <th scope="col" style="width:80px;">Aksi</th>
              </tr>
            </thead>
            <tbody>
              ${stagingEvents.map((ev, idx) => `
                <tr>
                  <td class="mono">${escapeHtml(ev.mulai)}</td>
                  <td class="mono">${escapeHtml(ev.selesai || ev.mulai)}</td>
                  <td>${escapeHtml(ev.namaKegiatan)}</td>
                  <td><span class="tag tag-info">${escapeHtml(ev.kategori)}</span></td>
                  <td>${ev.isHariEfektif ? '<span class="tag tag-ok">Efektif / Asesmen</span>' : '<span class="tag tag-err">Libur / Non-KBM</span>'}</td>
                  <td><button type="button" class="btn btn-danger btn-sm btn-cal-stg-del" data-idx="${idx}">Hapus</button></td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </section>
    `;

    stagingSlot.querySelectorAll('.btn-cal-stg-del').forEach(btn => {
      btn.addEventListener('click', () => {
        stagingEvents.splice(Number(btn.dataset.idx), 1);
        renderStaging();
      });
    });

    stagingSlot.querySelector('#cal-stg-cancel')?.addEventListener('click', () => {
      stagingEvents = [];
      renderStaging();
    });

    stagingSlot.querySelector('#cal-stg-apply')?.addEventListener('click', async (e) => {
      const btn = e.currentTarget;
      btn.disabled = true;
      btn.textContent = 'Menyimpan ke Supabase...';
      try {
        const expanded = expandKalenderEventsToEntries(stagingEvents);
        const items = expanded.map(en => {
          const monthNum = parseInt(en.tanggal.slice(5, 7), 10) || 7;
          return {
            tanggal: en.tanggal,
            tahunPelajaran: tp,
            semester: monthNum >= 7 ? 'I' : 'II',
            kategori: en.kategori,
            keterangan: en.keterangan,
            berlakuKelas: en.berlakuUntuk || 'SEMUA',
            masukEfektif: en.isHariEfektif === 'YA'
          };
        });
        await callApi('saveKalenderBatch', { items });
        stagingEvents = [];
        renderStaging();
        flashBanner = `Berhasil menerapkan ${items.length} tanggal Kalender Pendidikan ke Supabase. Seluruh Target JP Jadwal & ATP kini otomatis terbarui.`;
        announcePolite(flashBanner);
        await loadAllKalender();
      } catch (err) {
        flashSlot.innerHTML = `<div class="notice-banner is-error">${escapeHtml(err.message)}</div>`;
      } finally {
        btn.disabled = false;
        btn.textContent = 'Terapkan & Simpan ke Kalender Sekolah';
      }
    });
  }

  container.querySelector('#cal-preset-pessel-btn')?.addEventListener('click', () => {
    stagingEvents = getPresetKalenderPessel20262027();
    flashSlot.innerHTML = `<div class="notice-banner is-info">Preset resmi Kalender Pendidikan Kabupaten Pesisir Selatan 2026/2027 (${stagingEvents.length} agenda) dimuat ke pratinjau. Klik "Terapkan &amp; Simpan ke Kalender Sekolah" untuk menyimpan.</div>`;
    renderStaging();
  });

  container.querySelector('#cal-tpl-excel-btn')?.addEventListener('click', () => {
    downloadKalenderTemplateExcel(tp).catch(err => {
      flashSlot.innerHTML = `<div class="notice-banner is-error">${escapeHtml(err.message)}</div>`;
    });
  });

  container.querySelector('#cal-excel-input')?.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const rows = await readKalenderExcelRows(file);
      stagingEvents = parseKalenderExcelRows(rows);
      flashSlot.innerHTML = `<div class="notice-banner is-success">Excel/CSV terbaca: ${stagingEvents.length} agenda masuk pratinjau. Periksa lalu klik Terapkan &amp; Simpan.</div>`;
      renderStaging();
    } catch (err) {
      flashSlot.innerHTML = `<div class="notice-banner is-error">${escapeHtml(err.message)}</div>`;
    } finally {
      e.target.value = '';
    }
  });

  container.querySelector('#cal-ai-input')?.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    flashSlot.innerHTML = `<div class="notice-banner is-info">Mengirim dokumen surat Kalender Pendidikan ke Gemini AI...</div>`;
    try {
      const name = String(file.name || '').toLowerCase();
      const sess = getSession();
      let payload = { action: 'extractKalender', token: sess?.token || '', tahunPelajaran: tp };
      if (name.endsWith('.docx')) {
        const doc = await extractDocxFromBuffer(await file.arrayBuffer());
        payload.textContent = doc.plainText;
      } else if (name.endsWith('.xlsx') || name.endsWith('.csv')) {
        const rows = await readKalenderExcelRows(file);
        payload.textContent = rows.map(r => r.join('\t')).join('\n');
      } else if (name.endsWith('.txt')) {
        payload.textContent = await file.text();
      } else {
        payload.base64Data = await fileToBase64(file);
        payload.mimeType = file.type || 'application/pdf';
      }
      const res = await fetch('/api/ai', {
        method: 'POST',
        mode: 'same-origin',
        redirect: 'error',
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(55000)
      });
      const json = await res.json();
      if (!json || json.ok !== true) throw new Error(json?.error || 'Pemindaian AI gagal.');
      stagingEvents = json.data?.events || [];
      flashSlot.innerHTML = `<div class="notice-banner is-success">${escapeHtml(json.message || `AI mendeteksi ${stagingEvents.length} agenda.`)}</div>`;
      renderStaging();
    } catch (err) {
      flashSlot.innerHTML = `<div class="notice-banner is-error">${escapeHtml(err.message)}</div>`;
    } finally {
      e.target.value = '';
    }
  });

  loadAllKalender();
}
