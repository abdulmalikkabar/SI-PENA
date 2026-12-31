import { callApi } from '../lib/api.js';
import { escapeHtml, iconSvg } from '../lib/ui.js';
import { printJadwalKelas } from '../print/admPrint.js';
import {
  DAYS_6,
  DEFAULT_SHIFT1_SLOTS,
  DEFAULT_SHIFT2_SLOTS,
  MAPEL_SUGGESTIONS,
  buildJadwalSummary,
  classifyJadwalCell,
  convertLegacyRowsToGrid,
  extractTingkatKelas,
  getPresetJadwalSDN15,
  gridToLegacyRows,
  normalizeJadwalGrid,
  parseJadwalTabularRows
} from '../../lib/jadwalEngine.js';
import {
  parseStrukturKurikulumConfig,
  auditJadwalVsStrukturKurikulum
} from '../../lib/strukturKurikulumEngine.js';

function statusBadgeKurikulum(status, catatan) {
  if (status === 'SESUAI') return `<span class="tag tag-ok">${escapeHtml(catatan || 'Sesuai')}</span>`;
  if (status === 'KURANG' || status === 'TIDAK_TERJADWAL') return `<span class="tag tag-warn">${escapeHtml(catatan)}</span>`;
  if (status === 'LEBIH' || status === 'TIDAK_BERLAKU') return `<span class="tag tag-err">${escapeHtml(catatan)}</span>`;
  return `<span class="tag tag-info">${escapeHtml(catatan)}</span>`;
}

function cellTagStyle(kind) {
  if (kind === 'KOKURIKULER') return 'background:var(--status-ok-bg);border-color:var(--status-ok-fg);';
  if (kind === 'NON_JP') return 'background:var(--surface-2);color:var(--ink-muted);';
  return '';
}

function renderGridTable(grid, slots, editable, shiftId) {
  return `
    <div tabindex="0" role="region" aria-label="Grid Jadwal Pelajaran ${shiftId === 's1' ? 'Shift I Pagi' : 'Shift II Siang'}" class="table-wrapper" style="margin-bottom:16px;">
      <table class="data-table">
        <thead>
          <tr>
            <th scope="col" style="width:62px;text-align:center;">Jam</th>
            <th scope="col" style="min-width:118px;">Waktu</th>
            ${DAYS_6.map(h => `<th scope="col" style="min-width:136px;">${h}</th>`).join('')}
          </tr>
        </thead>
        <tbody data-shift="${shiftId}">
          ${slots.map(slot => {
            const k = String(slot.jamKe);
            const isRest = slot.jenis === 'ISTIRAHAT';
            const isPemb = slot.jenis === 'PEMBIASAAN';
            if (isRest) {
              return `
                <tr style="background:var(--surface-2);">
                  <td class="mono" style="text-align:center;font-weight:600;">${k}</td>
                  <td class="mono">${escapeHtml(slot.waktu)}</td>
                  <td colspan="6" style="text-align:center;font-weight:600;letter-spacing:0.08em;color:var(--ink-muted);">ISTIRAHAT</td>
                </tr>
              `;
            }
            return `
              <tr data-jam="${k}" style="${isPemb ? 'background:var(--surface-1);' : ''}">
                <td class="mono" style="text-align:center;font-weight:600;">${k}</td>
                <td class="mono" style="font-size:0.8125rem;">${escapeHtml(slot.waktu)}</td>
                ${DAYS_6.map(day => {
                  const val = grid?.[day]?.[k] || '';
                  const cls = classifyJadwalCell(val);
                  return `
                    <td style="padding:4px;">
                      <input
                        type="text"
                        list="jw-mapel-datalist"
                        data-shift="${shiftId}"
                        data-day="${day}"
                        data-jam="${k}"
                        value="${escapeHtml(val)}"
                        placeholder="${isPemb ? 'Pembiasaan' : 'Mapel / Ko'}"
                        style="width:100%;font-size:0.8125rem;${cellTagStyle(cls.kind)}"
                        ${!editable ? 'disabled' : ''}
                      >
                    </td>
                  `;
                }).join('')}
              </tr>
            `;
          }).join('')}
        </tbody>
      </table>
    </div>
  `;
}

async function downloadTemplateExcel(kelas) {
  const { default: ExcelJS } = await import('exceljs');
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Template_Jadwal');
  const preset = getPresetJadwalSDN15(kelas);
  const rombel = `${extractTingkatKelas(kelas) || 1}A`;

  ws.addRow(['WALI KELAS', '', '', '', '', '', '', '', '', '']);
  ws.addRow(['KELAS', 'SHIFT', 'JAM KE', 'WAKTU', 'SENIN', 'SELASA', 'RABU', 'KAMIS', 'JUMAT', 'SABTU']);
  DEFAULT_SHIFT1_SLOTS.forEach(slot => {
    const k = String(slot.jamKe);
    ws.addRow([
      rombel, 'I', k, slot.waktu,
      ...DAYS_6.map(day => (slot.jenis === 'ISTIRAHAT' ? 'ISTIRAHAT' : (preset.grid[day]?.[k] || '')))
    ]);
  });
  if (preset.gridShift2) {
    DEFAULT_SHIFT2_SLOTS.forEach(slot => {
      const k = String(slot.jamKe);
      ws.addRow([
        rombel, 'II', k, slot.waktu,
        ...DAYS_6.map(day => (slot.jenis === 'ISTIRAHAT' ? 'ISTIRAHAT' : (preset.gridShift2[day]?.[k] || '')))
      ]);
    });
  }
  ws.getRow(2).font = { bold: true };
  ws.columns.forEach((col, i) => { col.width = i < 3 ? 10 : (i === 3 ? 16 : 18); });

  const buf = await wb.xlsx.writeBuffer();
  const blob = new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `Template_Jadwal_${kelas.replace(/\s+/g, '_')}.xlsx`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function parseUploadedJadwalFile(file) {
  const name = String(file.name || '').toLowerCase();
  if (name.endsWith('.csv')) {
    const text = await file.text();
    const rows = text.split(/\r?\n/).filter(l => l.trim()).map(line => line.split(/[,;]/).map(c => c.replace(/^"|"$/g, '').trim()));
    return parseJadwalTabularRows(rows);
  }
  const { default: ExcelJS } = await import('exceljs');
  const wb = new ExcelJS.Workbook();
  const buf = await file.arrayBuffer();
  await wb.xlsx.load(buf);
  const ws = wb.worksheets[0];
  if (!ws) throw new Error('Sheet pertama tidak ditemukan pada berkas Excel.');
  const rows = [];
  ws.eachRow({ includeEmpty: false }, row => {
    const vals = [];
    for (let c = 1; c <= Math.max(row.cellCount, 10); c++) {
      const v = row.getCell(c).value;
      vals.push(v && typeof v === 'object' && v.text ? String(v.text) : String(v ?? ''));
    }
    rows.push(vals);
  });
  return parseJadwalTabularRows(rows);
}

export function renderJadwalPelajaranPanel({
  host,
  kelas,
  tahunPelajaran,
  config,
  rosterMeta,
  kepsek,
  editable,
  savedEntry,
  onSaved,
  showBanner,
  onSwitchToPiket
}) {
  const payload = savedEntry?.payload || {};
  const shift1Slots = Array.isArray(payload.shift1Slots) && payload.shift1Slots.length ? payload.shift1Slots : DEFAULT_SHIFT1_SLOTS;
  const shift2Slots = Array.isArray(payload.shift2Slots) && payload.shift2Slots.length ? payload.shift2Slots : DEFAULT_SHIFT2_SLOTS;

  let grid1 = payload.grid
    ? normalizeJadwalGrid(payload.grid, shift1Slots)
    : (Array.isArray(payload.rows) && payload.rows.length > 0
        ? convertLegacyRowsToGrid(payload.rows, shift1Slots)
        : normalizeJadwalGrid({}, shift1Slots));
  let grid2 = payload.gridShift2 ? normalizeJadwalGrid(payload.gridShift2, shift2Slots) : null;
  let useShift2 = Boolean(payload.useShift2 && grid2);
  let acuanData = null;

  const draw = () => {
    const rekap = buildJadwalSummary(grid1, kelas, shift1Slots);
    const strukturAktif = parseStrukturKurikulumConfig(config?.struktur_kurikulum_json);
    const auditKurikulum = auditJadwalVsStrukturKurikulum(rekap, strukturAktif);
    const std = auditKurikulum.hasStandard
      ? { totalIN: auditKurikulum.totalIN.standar, totalKO: auditKurikulum.totalKO.standar }
      : rekap.standar;

    host.innerHTML = `
      <datalist id="jw-mapel-datalist">
        ${MAPEL_SUGGESTIONS.map(m => `<option value="${escapeHtml(m)}"></option>`).join('')}
      </datalist>

      <div class="panel" style="margin-bottom:16px;display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:12px;">
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button type="button" id="btn-jw-pel" class="btn btn-sm btn-primary" aria-pressed="true">
            Jadwal Pelajaran (Acuan JJM)
          </button>
          <button type="button" id="btn-jw-pik" class="btn btn-sm btn-ghost" aria-pressed="false">
            Jadwal Piket Siswa (6 Hari)
          </button>
        </div>

        <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
          ${editable ? `
            <button type="button" id="btn-jw-preset" class="btn btn-ghost btn-sm">Muat Preset SDN 15</button>
            <button type="button" id="btn-jw-shift2" class="btn btn-ghost btn-sm" aria-pressed="${useShift2}">${useShift2 ? 'Sembunyikan Shift II' : 'Tambah Shift II (Siang)'}</button>
            <button type="button" id="btn-jw-tpl" class="btn btn-ghost btn-sm">Unduh Template Excel</button>
            <label class="btn btn-ghost btn-sm" style="margin:0;cursor:pointer;">
              <span>Impor Excel / CSV</span>
              <input type="file" id="jw-import-file" accept=".xlsx,.csv" style="display:none;">
            </label>
          ` : ''}
          <button type="button" id="btn-print-jadwal" class="btn btn-secondary btn-sm">
            ${iconSvg('print')}
            <span>Cetak Jadwal (A4)</span>
          </button>
          ${editable ? `<button type="button" id="btn-save-jadwal" class="btn btn-primary btn-sm">Simpan Jadwal</button>` : ''}
        </div>
      </div>

      <div class="summary-strip" style="margin-bottom:16px;" aria-label="Ringkasan Beban JJM Mingguan">
        <div class="summary-cell">
          <div class="summary-label">JP Intrakurikuler (IN)</div>
          <div class="summary-value">${rekap.totalJpIN} <span style="font-size:0.875rem;">JP/mg</span></div>
          <div class="summary-note">${std ? `Acuan Kelas ${rekap.kelas}: ${std.totalIN} JP` : '1 JP = 35 menit'}</div>
        </div>
        <div class="summary-cell">
          <div class="summary-label">JP Kokurikuler (Ko)</div>
          <div class="summary-value">${rekap.totalJpKO} <span style="font-size:0.875rem;">JP/mg</span></div>
          <div class="summary-note">${std ? `Acuan Kelas ${rekap.kelas}: ${std.totalKO} JP` : 'Terpisah dari IN'}</div>
        </div>
        <div class="summary-cell">
          <div class="summary-label">Total Beban Mingguan</div>
          <div class="summary-value">${rekap.totalJp} <span style="font-size:0.875rem;">JP</span></div>
          <div class="summary-note">Guru Kelas: ${rekap.totalGuruKelas} JP | Guru Mapel: ${rekap.totalGuruMapel} JP</div>
        </div>
        <div class="summary-cell">
          <div class="summary-label">Jumlah Mapel Terjadwal</div>
          <div class="summary-value">${rekap.mapelList.length}</div>
          <div class="summary-note">Acuan JJM untuk ATP, Prota &amp; Promes</div>
        </div>
      </div>

      ${auditKurikulum.hasStandard ? `
        <details class="panel" style="margin-bottom:16px;" ${auditKurikulum.summary.isAllSesuai ? '' : 'open'}>
          <summary style="cursor:pointer;display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px;list-style:none;">
            <div>
              <strong>Validasi Struktur Kurikulum (Kelas ${auditKurikulum.kelasNum})</strong>
              <span style="font-size:0.8125rem;color:var(--ink-muted);margin-left:6px;">
                Acuan: ${escapeHtml(auditKurikulum.dasarHukum)} (${auditKurikulum.durasiJpMenit} menit/JP)
              </span>
            </div>
            <div>
              ${auditKurikulum.summary.isAllSesuai
                ? '<span class="tag tag-ok">Semua Mapel &amp; Total JP Sesuai</span>'
                : `<span class="tag tag-warn">${auditKurikulum.summary.tidakSesuaiCount} Mapel / Beban Perlu Penyesuaian</span>`}
            </div>
          </summary>

          <div style="margin-top:12px;">
            <div tabindex="0" role="region" aria-label="Tabel Validasi Struktur Kurikulum per Mata Pelajaran" class="table-wrapper">
              <table class="data-table">
                <thead>
                  <tr>
                    <th scope="col">Mata Pelajaran</th>
                    <th scope="col" style="width:96px;">Kategori</th>
                    <th scope="col" style="text-align:center;width:110px;">Jadwal Aktual</th>
                    <th scope="col" style="text-align:center;width:110px;">Acuan Kurikulum</th>
                    <th scope="col" style="text-align:center;width:90px;">Selisih</th>
                    <th scope="col">Status Validasi</th>
                  </tr>
                </thead>
                <tbody>
                  ${auditKurikulum.rows.map(r => `
                    <tr>
                      <td><strong>${escapeHtml(r.mapel)}</strong></td>
                      <td><span class="tag">${escapeHtml(r.kategori)}</span></td>
                      <td class="mono" style="text-align:center;">${r.jpAktual} JP</td>
                      <td class="mono" style="text-align:center;">${r.jpStandar > 0 ? `${r.jpStandar} JP` : '-'}</td>
                      <td class="mono" style="text-align:center;">${r.selisih > 0 ? `+${r.selisih}` : r.selisih} JP</td>
                      <td>${statusBadgeKurikulum(r.status, r.catatan)}</td>
                    </tr>
                  `).join('')}
                </tbody>
                <tfoot>
                  <tr style="font-weight:700;background:var(--surface-subtle);">
                    <td colspan="2">Total Intrakurikuler (IN)</td>
                    <td class="mono" style="text-align:center;">${auditKurikulum.totalIN.aktual} JP</td>
                    <td class="mono" style="text-align:center;">${auditKurikulum.totalIN.standar} JP</td>
                    <td class="mono" style="text-align:center;">${auditKurikulum.totalIN.selisih > 0 ? `+${auditKurikulum.totalIN.selisih}` : auditKurikulum.totalIN.selisih} JP</td>
                    <td>${statusBadgeKurikulum(auditKurikulum.totalIN.status, auditKurikulum.totalIN.status === 'SESUAI' ? 'Sesuai' : (auditKurikulum.totalIN.selisih < 0 ? `Kurang ${Math.abs(auditKurikulum.totalIN.selisih)} JP` : `Lebih ${auditKurikulum.totalIN.selisih} JP`))}</td>
                  </tr>
                  <tr style="font-weight:600;">
                    <td colspan="2">Total Kokurikuler (Ko)</td>
                    <td class="mono" style="text-align:center;">${auditKurikulum.totalKO.aktual} JP</td>
                    <td class="mono" style="text-align:center;">${auditKurikulum.totalKO.standar} JP</td>
                    <td class="mono" style="text-align:center;">${auditKurikulum.totalKO.selisih > 0 ? `+${auditKurikulum.totalKO.selisih}` : auditKurikulum.totalKO.selisih} JP</td>
                    <td>${statusBadgeKurikulum(auditKurikulum.totalKO.status, auditKurikulum.totalKO.status === 'SESUAI' ? 'Sesuai' : (auditKurikulum.totalKO.selisih < 0 ? `Kurang ${Math.abs(auditKurikulum.totalKO.selisih)} JP` : `Lebih ${auditKurikulum.totalKO.selisih} JP`))}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
            <p class="field-hint" style="margin-top:8px;">
              Operator sekolah dapat memperbarui acuan ini lewat <strong>Panel Operator -&gt; 7. Struktur Kurikulum</strong> (termasuk unggah surat/Juknis PDF/Word dengan Pindai AI).
            </p>
          </div>
        </details>
      ` : ''}

      <h3 class="section-title" style="margin-bottom:8px;">Shift I (Pagi) - Acuan Perhitungan JJM</h3>
      ${renderGridTable(grid1, shift1Slots, editable, 's1')}

      ${useShift2 ? `
        <h3 class="section-title" style="margin:18px 0 8px;">Shift II (Siang) - Khusus Cetak Jam Bel</h3>
        ${renderGridTable(grid2, shift2Slots, editable, 's2')}
      ` : ''}

      <section class="section-block" style="margin-top:20px;">
        <div class="section-head">
          <div>
            <h3 class="section-title">Rekap JJM &amp; Target JP Efektif Riil (Jadwal x Kalender 6 Hari)</h3>
            <p class="section-desc">Dihitung otomatis dari pola hari mengajar dikali hari efektif reguler di Kalender Pendidikan.</p>
          </div>
          <button type="button" id="btn-jw-refresh-acuan" class="btn btn-ghost btn-sm">Hitung JP x Kalender</button>
        </div>
        <div id="jw-acuan-slot"></div>
      </section>
    `;

    const renderAcuanTable = () => {
      const slot = host.querySelector('#jw-acuan-slot');
      if (!slot) return;
      const list = acuanData?.found && Array.isArray(acuanData.mapelAcuan)
        ? acuanData.mapelAcuan
        : rekap.mapelList.map(m => ({ ...m, totalJpEfektifS1: m.jpPerMinggu * 18, totalJpEfektifS2: m.jpPerMinggu * 18, totalJpEfektifTahun: m.jpPerMinggu * 36, modeHitung: 'ESTIMASI_LOKAL' }));

      if (list.length === 0) {
        slot.innerHTML = `<div class="state-box"><div class="state-box-title">Belum ada mapel pada grid jadwal</div><p class="state-box-desc">Isi grid di atas atau klik <strong>Muat Preset SDN 15</strong>.</p></div>`;
        return;
      }

      const kok = acuanData?.found ? acuanData.kokurikulerAcuan : {
        ...rekap.kokurikuler,
        totalJpEfektifS1: rekap.kokurikuler.jpPerMinggu * 18,
        totalJpEfektifS2: rekap.kokurikuler.jpPerMinggu * 18,
        totalJpEfektifTahun: rekap.kokurikuler.jpPerMinggu * 36
      };

      slot.innerHTML = `
        <div style="margin-bottom:8px;font-size:0.8125rem;color:var(--ink-muted);">
          Sumber hitungan: <strong>${acuanData?.found ? 'Jadwal Tersimpan x Kalender Harian Supabase' : 'Pratinjau Lokal (18 pekan/sem. Simpan jadwal lalu klik Hitung JP x Kalender untuk angka riil)'}</strong>
        </div>
        <div tabindex="0" role="region" aria-label="Tabel Rekap JJM dan Target JP Efektif" class="table-wrapper">
          <table class="data-table">
            <thead>
              <tr>
                <th scope="col">Mata Pelajaran</th>
                <th scope="col">JJM / Mg</th>
                <th scope="col">Pola Pertemuan</th>
                <th scope="col">Hari Mengajar</th>
                <th scope="col">Target JP Sem. I</th>
                <th scope="col">Target JP Sem. II</th>
                <th scope="col">Total 1 Tahun</th>
              </tr>
            </thead>
            <tbody>
              ${list.map(m => `
                <tr>
                  <th scope="row">${escapeHtml(m.mapel)}</th>
                  <td class="mono"><strong>${m.jpPerMinggu}</strong> JP</td>
                  <td class="mono">${(m.polaPertemuan || []).join(' + ') || '-'}</td>
                  <td style="font-size:0.8125rem;">${(m.hariMengajar || []).map(h => `${h.hari} (${h.jp})`).join(', ') || '-'}</td>
                  <td class="mono">${m.totalJpEfektifS1} JP</td>
                  <td class="mono">${m.totalJpEfektifS2} JP</td>
                  <td class="mono"><strong>${m.totalJpEfektifTahun} JP</strong></td>
                </tr>
              `).join('')}
              ${kok && kok.jpPerMinggu > 0 ? `
                <tr style="background:var(--surface-1);">
                  <th scope="row">Kokurikuler (Ko)</th>
                  <td class="mono"><strong>${kok.jpPerMinggu}</strong> JP</td>
                  <td class="mono">${(kok.polaPertemuan || []).join(' + ') || '-'}</td>
                  <td style="font-size:0.8125rem;">${(kok.hariMengajar || []).map(h => `${h.hari} (${h.jp})`).join(', ') || '-'}</td>
                  <td class="mono">${kok.totalJpEfektifS1} JP</td>
                  <td class="mono">${kok.totalJpEfektifS2} JP</td>
                  <td class="mono"><strong>${kok.totalJpEfektifTahun} JP</strong></td>
                </tr>
              ` : ''}
            </tbody>
          </table>
        </div>
      `;
    };

    const syncInputsToState = () => {
      host.querySelectorAll('input[data-shift="s1"]').forEach(inp => {
        grid1[inp.dataset.day][inp.dataset.jam] = inp.value.trim();
      });
      if (useShift2 && grid2) {
        host.querySelectorAll('input[data-shift="s2"]').forEach(inp => {
          grid2[inp.dataset.day][inp.dataset.jam] = inp.value.trim();
        });
      }
    };

    host.querySelectorAll('input[data-shift="s1"]').forEach(inp => {
      inp.addEventListener('change', () => {
        syncInputsToState();
        acuanData = null;
        draw();
      });
    });

    host.querySelector('#btn-jw-pik').addEventListener('click', onSwitchToPiket);

    host.querySelector('#btn-jw-preset')?.addEventListener('click', () => {
      const preset = getPresetJadwalSDN15(kelas);
      grid1 = normalizeJadwalGrid(preset.grid, shift1Slots);
      grid2 = preset.gridShift2 ? normalizeJadwalGrid(preset.gridShift2, shift2Slots) : null;
      useShift2 = Boolean(grid2);
      acuanData = null;
      showBanner(`Preset Jadwal SDN 15 untuk ${kelas} dimuat. Klik Simpan Jadwal untuk menyimpan ke Supabase.`, 'is-success');
      draw();
    });

    host.querySelector('#btn-jw-shift2')?.addEventListener('click', () => {
      syncInputsToState();
      useShift2 = !useShift2;
      if (useShift2 && !grid2) grid2 = normalizeJadwalGrid({}, shift2Slots);
      draw();
    });

    host.querySelector('#btn-jw-tpl')?.addEventListener('click', async () => {
      try {
        await downloadTemplateExcel(kelas);
      } catch (err) {
        showBanner(err.message, 'is-error');
      }
    });

    host.querySelector('#jw-import-file')?.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        const parsed = await parseUploadedJadwalFile(file);
        grid1 = parsed.grid;
        grid2 = parsed.gridShift2;
        useShift2 = parsed.useShift2;
        acuanData = null;
        showBanner(`Berhasil membaca jadwal dari "${file.name}". Periksa grid lalu klik Simpan Jadwal.`, 'is-success');
        draw();
      } catch (err) {
        showBanner(err.message, 'is-error');
      }
    });

    host.querySelector('#btn-print-jadwal').addEventListener('click', () => {
      syncInputsToState();
      const summary = buildJadwalSummary(grid1, kelas, shift1Slots);
      printJadwalKelas({
        jenis: 'JADWAL_PELAJARAN',
        kelas,
        tahunPelajaran,
        rows: gridToLegacyRows(grid1, shift1Slots),
        rowsShift2: useShift2 && grid2 ? gridToLegacyRows(grid2, shift2Slots) : null,
        rekap: summary,
        config,
        waliKelas: rosterMeta?.waliKelas,
        kepsek
      });
    });

    host.querySelector('#btn-save-jadwal')?.addEventListener('click', async (e) => {
      syncInputsToState();
      const btn = e.currentTarget;
      btn.disabled = true;
      btn.textContent = 'Menyimpan...';
      try {
        const payloadOut = {
          version: 2,
          shift1Slots,
          shift2Slots,
          useShift2,
          grid: grid1,
          gridShift2: useShift2 ? grid2 : null,
          rows: gridToLegacyRows(grid1, shift1Slots)
        };
        const res = await callApi('saveJadwalPiket', {
          tahunPelajaran,
          kelas,
          jenis: 'JADWAL_PELAJARAN',
          payload: payloadOut
        });
        onSaved({ jenis: 'JADWAL_PELAJARAN', payload: { ...payloadOut, rekap: res.rekap } });
        acuanData = await callApi('getJadwalAcuanMapel', { kelas, tahunPelajaran });
        showBanner(`Jadwal Pelajaran ${kelas} berhasil disimpan ke Supabase dan disinkronkan dengan Kalender.`, 'is-success');
        draw();
      } catch (err) {
        showBanner(err.message, 'is-error');
      } finally {
        btn.disabled = false;
        btn.textContent = 'Simpan Jadwal';
      }
    });

    host.querySelector('#btn-jw-refresh-acuan')?.addEventListener('click', async (e) => {
      const btn = e.currentTarget;
      btn.disabled = true;
      btn.textContent = 'Menghitung...';
      try {
        acuanData = await callApi('getJadwalAcuanMapel', { kelas, tahunPelajaran });
        renderAcuanTable();
      } catch (err) {
        showBanner(err.message, 'is-error');
      } finally {
        btn.disabled = false;
        btn.textContent = 'Hitung JP x Kalender';
      }
    });

    renderAcuanTable();
  };

  draw();
  callApi('getJadwalAcuanMapel', { kelas, tahunPelajaran })
    .then(res => { if (res?.found) { acuanData = res; draw(); } })
    .catch(() => {});
}
