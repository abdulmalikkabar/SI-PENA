import { callApi } from '../lib/api.js';
import { escapeHtml, openModal, iconSvg, announcePolite } from '../lib/ui.js';
import { printCoverDaftarHadir, printDaftarHadirLandscape } from '../print/absenPrint.js';
import { downloadAbsenExcel } from '../lib/absenExcel.js';

const NAMA_BULAN = [
  '', 'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
];

const STATUS_CODES = [
  { code: 'H', label: 'Hadir' },
  { code: 'S', label: 'Sakit' },
  { code: 'I', label: 'Izin' },
  { code: 'A', label: 'Alpa' },
  { code: 'T', label: 'Terlambat' }
];

function getSemesterMonths(tp, sem) {
  const m = String(tp || '2026/2027').match(/(\d{4})/);
  const yAwal = m ? parseInt(m[1], 10) : new Date().getFullYear();
  const isGenap = String(sem || 'I').toUpperCase() === 'II';
  return isGenap
    ? [1, 2, 3, 4, 5, 6].map(b => ({ tahun: yAwal + 1, bulan: b }))
    : [7, 8, 9, 10, 11, 12].map(b => ({ tahun: yAwal, bulan: b }));
}

function canUserEditAbsen(user, kelas) {
  if (!user) return false;
  if (user.role === 'ADMIN') return true;
  if (user.role === 'WALI') {
    return user.waliKelasOf === kelas || (user.kelasList || []).includes(kelas);
  }
  return false;
}

export function renderAbsenPage(container, appState) {
  const { bootstrap } = appState;
  const user = bootstrap.user || {};
  const cfg = bootstrap.config || {};
  const tp = cfg.tahun_pelajaran || '2026/2027';
  const sem = String(cfg.semester_aktif || 'I').toUpperCase() === 'II' ? 'II' : 'I';
  const kelasList = bootstrap.kelasList || [];

  if (kelasList.length === 0) {
    container.innerHTML = `
      <div class="page-header">
        <div>
          <div class="page-eyebrow">Kehadiran Peserta Didik</div>
          <h1 class="page-title">Absensi Digital &amp; Cetak Daftar Hadir</h1>
        </div>
      </div>
      <div class="state-box">
        <div class="state-box-title">Belum ada kelas yang terhubung dengan akun Anda</div>
        <p class="state-box-desc">Hubungi Operator Sekolah untuk memeriksa pembagian kelas pada tab db_gtk.</p>
      </div>
    `;
    return;
  }

  const semMonths = getSemesterMonths(tp, sem);
  const now = new Date();
  const matchingNow = semMonths.find(x => x.bulan === (now.getMonth() + 1));
  let selectedKelas = appState.selectedKelas && kelasList.includes(appState.selectedKelas)
    ? appState.selectedKelas
    : kelasList[0];
  let selectedTahun = matchingNow ? matchingNow.tahun : semMonths[0].tahun;
  let selectedBulan = matchingNow ? matchingNow.bulan : semMonths[0].bulan;
  let selectedDay = matchingNow ? now.getDate() : 1;

  let activeMode = 'harian';
  let absenData = null;
  let draftHarian = {};
  let bannerText = '';
  let bannerKind = 'is-success';

  container.innerHTML = `
    <div class="page-header">
      <div>
        <div class="page-eyebrow">Skema 6 Hari Sekolah (Senin s.d. Sabtu Aktif, Minggu Libur)</div>
        <h1 class="page-title">Absensi Digital &amp; Cetak Daftar Hadir</h1>
        <p class="page-subtitle">
          Penyimpanan ramping (hanya mencatat S/I/A/T, status H otomatis), cetak Cover Portrait &amp; Daftar Hadir A4 Landscape, serta ekspor ExcelJS.
        </p>
      </div>
      <div class="page-actions">
        <button type="button" id="absen-open-print-btn" class="btn btn-primary">
          ${iconSvg('print')}
          <span>Cetak &amp; Ekspor Excel</span>
        </button>
      </div>
    </div>

    <div id="absen-banner-slot" aria-live="polite"></div>

    <div class="toolbar-row" aria-label="Filter Kelas dan Bulan Absensi">
      <div class="field">
        <label for="absen-kelas-sel">Rombel / Kelas</label>
        <select id="absen-kelas-sel">
          ${kelasList.map(k => `<option value="${escapeHtml(k)}" ${k === selectedKelas ? 'selected' : ''}>${escapeHtml(k)}</option>`).join('')}
        </select>
      </div>

      <div class="field">
        <label for="absen-bulan-sel">Bulan (Semester ${escapeHtml(sem)})</label>
        <select id="absen-bulan-sel">
          ${semMonths.map(m => `
            <option value="${m.tahun}-${m.bulan}" ${m.tahun === selectedTahun && m.bulan === selectedBulan ? 'selected' : ''}>
              ${NAMA_BULAN[m.bulan]} ${m.tahun}
            </option>
          `).join('')}
        </select>
      </div>

      <div style="display:flex;gap:8px;">
        <button type="button" id="absen-reload-btn" class="btn btn-ghost">
          ${iconSvg('refresh')}
          <span>Segarkan</span>
        </button>
      </div>
    </div>

    <div class="carbon-tabs" role="tablist" aria-label="Mode Pengelolaan Absensi" style="margin-top:16px;">
      <button type="button" role="tab" class="carbon-tab" id="absen-tab-harian" data-mode="harian" aria-selected="true" aria-controls="absen-panel">
        1. Input Harian Cepat (H Default)
      </button>
      <button type="button" role="tab" class="carbon-tab" id="absen-tab-matriks" data-mode="matriks" aria-selected="false" aria-controls="absen-panel">
        2. Matriks Bulanan (1 s.d. 31)
      </button>
      <button type="button" role="tab" class="carbon-tab" id="absen-tab-rekap" data-mode="rekap" aria-selected="false" aria-controls="absen-panel">
        3. Input Rekap Total Bulanan
      </button>
    </div>

    <div id="absen-panel" role="tabpanel" aria-labelledby="absen-tab-harian"></div>

    <dialog id="absen-print-dialog" class="carbon-dialog" closedby="any" aria-labelledby="absen-print-title">
      <div class="carbon-dialog-head">
        <h1 id="absen-print-title">Cetak Daftar Hadir &amp; Ekspor Excel (.xlsx)</h1>
        <button type="button" id="absen-print-close-x" class="btn btn-ghost btn-sm" aria-label="Tutup dialog">${iconSvg('close')}</button>
      </div>
      <div class="carbon-dialog-body">
        <div id="absen-print-msg" aria-live="polite"></div>

        <div class="split-2col">
          <div class="field">
            <label for="pr-mode-isi">Mode Pengisian Sel</label>
            <select id="pr-mode-isi">
              <option value="TERISI">Terisi Otomatis dari Data Digital</option>
              <option value="BLANKO">Blanko Kosong (Tulis Tangan di Kelas)</option>
            </select>
          </div>
          <div class="field">
            <label for="pr-penandatangan">Label &amp; Nama Penandatangan</label>
            <select id="pr-penandatangan"></select>
          </div>
        </div>

        <label class="checkbox-row" for="pr-toggle-rekap">
          <input type="checkbox" id="pr-toggle-rekap" ${String(cfg.tampilkan_rekap_absen || 'YA').toUpperCase() !== 'TIDAK' ? 'checked' : ''}>
          <span>Tampilkan kolom rekap <strong>S | I | A | Jml</strong> (lebar kotak tanggal menyesuaikan otomatis 5,26 mm vs 6,10 mm)</span>
        </label>

        <div class="panel-muted" style="display:flex;flex-direction:column;gap:10px;">
          <strong style="font-size:0.875rem;">Cetak PDF / Kertas (A4):</strong>
          <div style="display:flex;flex-wrap:wrap;gap:8px;">
            <button type="button" id="btn-do-print-cover" class="btn btn-secondary btn-sm">
              ${iconSvg('print')}
              <span>Cover Daftar Hadir (A4 Portrait)</span>
            </button>
            <button type="button" id="btn-do-print-month" class="btn btn-primary btn-sm">
              ${iconSvg('print')}
              <span>Daftar Hadir Bulan Ini (A4 Landscape)</span>
            </button>
            <button type="button" id="btn-do-print-bundle" class="btn btn-tertiary btn-sm">
              ${iconSvg('print')}
              <span>Bundel 1 Semester / 6 Bulan</span>
            </button>
          </div>
        </div>

        <div class="panel-muted" style="display:flex;flex-direction:column;gap:10px;">
          <strong style="font-size:0.875rem;">Unduh Berkas Excel (ExcelJS, Landscape Fit-to-1-Page-Wide):</strong>
          <div style="display:flex;flex-wrap:wrap;gap:8px;">
            <button type="button" id="btn-do-xlsx-month" class="btn btn-ghost btn-sm">
              ${iconSvg('download')}
              <span>Unduh Excel Bulan Ini (.xlsx)</span>
            </button>
            <button type="button" id="btn-do-xlsx-bundle" class="btn btn-ghost btn-sm">
              ${iconSvg('download')}
              <span>Unduh Excel Bundel 6 Bulan (.xlsx)</span>
            </button>
          </div>
        </div>
      </div>
      <div class="carbon-dialog-foot">
        <button type="button" id="absen-print-cancel" class="btn btn-ghost">Tutup</button>
      </div>
    </dialog>
  `;

  const bannerSlot = container.querySelector('#absen-banner-slot');
  const panelSlot = container.querySelector('#absen-panel');
  const kelasSel = container.querySelector('#absen-kelas-sel');
  const bulanSel = container.querySelector('#absen-bulan-sel');
  const tabBtns = Array.from(container.querySelectorAll('.carbon-tab'));
  const printDialog = container.querySelector('#absen-print-dialog');
  const prSignerSel = container.querySelector('#pr-penandatangan');
  const prModeIsi = container.querySelector('#pr-mode-isi');
  const prToggleRekap = container.querySelector('#pr-toggle-rekap');
  const prMsg = container.querySelector('#absen-print-msg');

  function setBanner(msg, kind = 'is-success') {
    bannerText = msg;
    bannerKind = kind;
    bannerSlot.innerHTML = msg
      ? `<div class="notice-banner ${bannerKind}">${escapeHtml(msg)}</div>`
      : '';
    if (msg) announcePolite(msg);
  }

  function buildDraftForDay(dayNum) {
    draftHarian = {};
    if (!absenData) return;
    (absenData.siswa || []).forEach((s) => {
      const sKey = s.nisn || s.kunci;
      const entry = (absenData.logHarian && absenData.logHarian[sKey] && absenData.logHarian[sKey][dayNum]) || null;
      draftHarian[sKey] = {
        status: entry ? entry.status : 'H',
        catatan: entry ? entry.catatan : ''
      };
    });
  }

  function populateSignerOptions() {
    if (!absenData) return;
    const wali = absenData.waliKelas || { nama: '.........................', nip: '-' };
    const options = [
      {
        label: `Guru Kelas (${wali.nama})`,
        roleLabel: 'Guru Kelas',
        nama: wali.nama,
        nip: wali.nip
      }
    ];
    (absenData.guruMapel || []).forEach((gm) => {
      options.push({
        label: `Guru ${gm.mapel} (${gm.nama})`,
        roleLabel: `Guru ${gm.mapel}`,
        nama: gm.nama,
        nip: gm.nip
      });
    });

    prSignerSel.innerHTML = options.map((o, idx) => `
      <option value="${idx}" data-role="${escapeHtml(o.roleLabel)}" data-nama="${escapeHtml(o.nama)}" data-nip="${escapeHtml(o.nip)}">
        ${escapeHtml(o.label)}
      </option>
    `).join('');
  }

  function getSelectedSigner() {
    const opt = prSignerSel.options[prSignerSel.selectedIndex];
    if (!opt) return { labelGuru: 'Guru Kelas', namaGuru: '', nipGuru: '-' };
    return {
      labelGuru: opt.dataset.role || 'Guru Kelas',
      namaGuru: opt.dataset.nama || '',
      nipGuru: opt.dataset.nip || '-'
    };
  }

  function renderHarianTab() {
    if (!absenData) return;
    const detailHari = absenData.kalender?.detailHari || [];
    if (selectedDay > detailHari.length) selectedDay = 1;
    const dayObj = detailHari.find(d => d.hari === selectedDay) || detailHari[0];
    const editable = canUserEditAbsen(user, selectedKelas);
    const siswaList = absenData.siswa || [];

    buildDraftForDay(dayObj.hari);

    panelSlot.innerHTML = `
      <div class="panel" style="margin-bottom:16px;">
        <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:flex-end;gap:16px;">
          <div class="field" style="max-width:320px;flex:1 1 240px;">
            <label for="absen-day-sel">Pilih Tanggal di Bulan ${escapeHtml(NAMA_BULAN[absenData.bulan])}</label>
            <select id="absen-day-sel">
              ${detailHari.map(dh => `
                <option value="${dh.hari}" ${dh.hari === dayObj.hari ? 'selected' : ''}>
                  ${dh.hari} ${NAMA_BULAN[absenData.bulan]} (${dh.namaHari}${dh.isLibur ? ' - ' + dh.status : ' - Efektif'})
                </option>
              `).join('')}
            </select>
          </div>

          <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;">
            ${dayObj.isLibur
              ? `<span class="tag tag-warn">Tanggal ini bukan hari efektif (${escapeHtml(dayObj.keterangan || dayObj.status)})</span>`
              : `<span class="tag tag-ok">${escapeHtml(dayObj.namaHari)} Aktif (Hari Efektif)</span>`}

            ${editable ? `
              <button type="button" id="btn-all-hadir" class="btn btn-ghost btn-sm">Set Semua Hadir (H)</button>
              <button type="button" id="btn-save-harian" class="btn btn-primary btn-sm">Simpan Tanggal ${dayObj.hari}</button>
            ` : `<span class="tag">Mode Baca (Hanya Wali Kelas / Operator dapat menyimpan)</span>`}
          </div>
        </div>
      </div>

      ${siswaList.length === 0 ? `
        <div class="state-box">
          <div class="state-box-title">Tidak ada siswa pada bulan ini</div>
          <p class="state-box-desc">Periksa kembali data peserta didik kelas ${escapeHtml(selectedKelas)}.</p>
        </div>
      ` : `
        <div tabindex="0" role="region" aria-label="Tabel input absensi harian" class="table-wrapper">
          <table class="data-table">
            <thead>
              <tr>
                <th scope="col" style="width:46px;">No</th>
                <th scope="col" class="sticky-corner">Nama Peserta Didik</th>
                <th scope="col">Status Kehadiran (${escapeHtml(dayObj.tanggal)})</th>
                <th scope="col">Keterangan / Catatan</th>
              </tr>
            </thead>
            <tbody>
              ${siswaList.map((s, idx) => {
                const sKey = s.nisn || s.kunci;
                const isMutasiInactive =
                  (s.arsirSebelumHari && dayObj.hari < s.arsirSebelumHari) ||
                  (s.arsirSetelahHari && dayObj.hari > s.arsirSetelahHari);
                const cur = draftHarian[sKey] || { status: 'H', catatan: '' };

                return `
                  <tr data-skey="${escapeHtml(sKey)}">
                    <td class="mono">${idx + 1}</td>
                    <th scope="row">
                      <div>${escapeHtml(s.nama)}</div>
                      <div style="font-weight:400;font-size:0.75rem;color:var(--ink-muted);">
                        <span class="mono">${escapeHtml(s.nisn || '-')}</span>
                        ${s.statusRoster === 'AKTIF_NON_DAPODIK' ? ' | <span class="tag tag-warn">Belum Dapodik</span>' : ''}
                      </div>
                    </th>
                    <td>
                      ${isMutasiInactive ? `
                        <span class="tag">Di luar masa aktif mutasi (Diarsir)</span>
                      ` : `
                        <div class="absen-status-group" role="group" aria-label="Status kehadiran ${escapeHtml(s.nama)}">
                          ${STATUS_CODES.map(sc => `
                            <button
                              type="button"
                              class="absen-chip-btn"
                              data-st="${sc.code}"
                              aria-pressed="${cur.status === sc.code ? 'true' : 'false'}"
                              title="${sc.label}"
                              ${!editable ? 'disabled' : ''}
                            >
                              ${sc.code}
                            </button>
                          `).join('')}
                        </div>
                      `}
                    </td>
                    <td>
                      <input
                        type="text"
                        class="absen-note-inp"
                        value="${escapeHtml(cur.catatan)}"
                        placeholder="Opsional (mis. surat dokter)"
                        ${(!editable || isMutasiInactive) ? 'disabled' : ''}
                      >
                    </td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        </div>
      `}
    `;

    panelSlot.querySelector('#absen-day-sel').addEventListener('change', (e) => {
      selectedDay = Number(e.target.value);
      renderHarianTab();
    });

    panelSlot.querySelectorAll('tbody tr[data-skey]').forEach((tr) => {
      const sKey = tr.dataset.skey;
      const btns = Array.from(tr.querySelectorAll('.absen-chip-btn'));
      const noteInp = tr.querySelector('.absen-note-inp');

      btns.forEach((btn) => {
        btn.addEventListener('click', () => {
          const code = btn.dataset.st;
          draftHarian[sKey].status = code;
          btns.forEach(b => b.setAttribute('aria-pressed', b.dataset.st === code ? 'true' : 'false'));
        });
      });

      noteInp?.addEventListener('input', () => {
        draftHarian[sKey].catatan = noteInp.value;
      });
    });

    panelSlot.querySelector('#btn-all-hadir')?.addEventListener('click', () => {
      Object.keys(draftHarian).forEach((k) => { draftHarian[k].status = 'H'; });
      panelSlot.querySelectorAll('.absen-chip-btn').forEach((b) => {
        b.setAttribute('aria-pressed', b.dataset.st === 'H' ? 'true' : 'false');
      });
    });

    panelSlot.querySelector('#btn-save-harian')?.addEventListener('click', async (e) => {
      const btn = e.currentTarget;
      btn.disabled = true;
      btn.textContent = 'Menyimpan...';
      try {
        const items = (absenData.siswa || [])
          .filter(s => !((s.arsirSebelumHari && dayObj.hari < s.arsirSebelumHari) || (s.arsirSetelahHari && dayObj.hari > s.arsirSetelahHari)))
          .map((s) => {
            const sKey = s.nisn || s.kunci;
            const d = draftHarian[sKey] || { status: 'H', catatan: '' };
            return {
              tanggal: dayObj.tanggal,
              nisn: s.nisn,
              kunci: s.kunci,
              status: d.status,
              catatan: d.catatan
            };
          });

        await callApi('saveAbsenHarianBatch', {
          kelas: selectedKelas,
          tahunPelajaran: tp,
          semester: sem,
          items
        });
        setBanner(`Absensi tanggal ${dayObj.tanggal} (${selectedKelas}) berhasil disimpan.`, 'is-success');
        await loadAbsenMonth();
      } catch (err) {
        setBanner(err.message, 'is-error');
        btn.disabled = false;
        btn.textContent = `Simpan Tanggal ${dayObj.hari}`;
      }
    });
  }

  function renderMatriksTab() {
    if (!absenData) return;
    const detailHari = absenData.kalender?.detailHari || [];
    const siswaList = absenData.siswa || [];
    const st = absenData.statistikSiswa || { L: 0, P: 0, belumDiisi: 0, total: 0, belumDapodik: 0 };

    panelSlot.innerHTML = `
      <div class="summary-strip">
        <div class="summary-cell">
          <div class="summary-label">Hari Efektif ${escapeHtml(NAMA_BULAN[absenData.bulan])}</div>
          <div class="summary-value">${absenData.kalender?.hariEfektif ?? 0}</div>
          <div class="summary-note">6 hari sekolah (Sabtu aktif, Minggu libur)</div>
        </div>
        <div class="summary-cell">
          <div class="summary-label">L / P / Belum Diisi / Total</div>
          <div class="summary-value">${st.L} / ${st.P} / ${st.belumDiisi} / ${st.total}</div>
          <div class="summary-note">${st.belumDapodik} siswa Belum Dapodik</div>
        </div>
      </div>

      <div tabindex="0" role="region" aria-label="Matriks daftar hadir satu bulan penuh" class="table-wrapper">
        <table class="data-table">
          <caption>Klik angka tanggal pada kepala kolom untuk langsung mengedit kehadiran hari tersebut.</caption>
          <thead>
            <tr>
              <th scope="col" class="sticky-corner">Nama Siswa</th>
              ${detailHari.map(dh => `
                <th
                  scope="col"
                  class="${dh.dow === 0 ? 'cell-grid-sunday' : (dh.isLibur ? 'cell-grid-holiday' : '')}"
                  style="text-align:center;padding:8px 6px;min-width:34px;"
                >
                  <button
                    type="button"
                    class="btn-jump-day mono"
                    data-day="${dh.hari}"
                    style="background:none;border:0;color:inherit;font-weight:700;padding:2px 4px;"
                    title="${dh.hari} ${NAMA_BULAN[absenData.bulan]} (${dh.namaHari})"
                  >
                    ${dh.hari}
                  </button>
                </th>
              `).join('')}
              <th scope="col" style="text-align:center;">S</th>
              <th scope="col" style="text-align:center;">I</th>
              <th scope="col" style="text-align:center;">A</th>
              <th scope="col" style="text-align:center;">Jml</th>
            </tr>
          </thead>
          <tbody>
            ${siswaList.map((s) => {
              const sKey = s.nisn || s.kunci;
              const logs = (absenData.logHarian && absenData.logHarian[sKey]) || {};
              const rek = (absenData.rekapPerSiswa && absenData.rekapPerSiswa[sKey]) || { sakit: 0, izin: 0, alpa: 0, jumlahTidakHadir: 0 };

              return `
                <tr>
                  <th scope="row">
                    ${escapeHtml(s.nama)}
                    ${s.statusRoster === 'AKTIF_NON_DAPODIK' ? '<span class="tag tag-warn" style="margin-left:4px;">Belum Dapodik</span>' : ''}
                  </th>
                  ${detailHari.map(dh => {
                    const isMut = (s.arsirSebelumHari && dh.hari < s.arsirSebelumHari) || (s.arsirSetelahHari && dh.hari > s.arsirSetelahHari);
                    if (isMut) return `<td class="cell-grid-mutasi mono" style="text-align:center;">-</td>`;
                    if (dh.dow === 0) return `<td class="cell-grid-sunday"></td>`;
                    if (dh.isLibur) return `<td class="cell-grid-holiday"></td>`;
                    const code = logs[dh.hari] ? logs[dh.hari].status : '.';
                    return `<td class="mono" style="text-align:center;font-weight:${code === '.' ? '400' : '700'};">${escapeHtml(code)}</td>`;
                  }).join('')}
                  <td class="mono" style="text-align:center;">${rek.sakit}</td>
                  <td class="mono" style="text-align:center;">${rek.izin}</td>
                  <td class="mono" style="text-align:center;">${rek.alpa}</td>
                  <td class="mono" style="text-align:center;font-weight:700;">${rek.jumlahTidakHadir}</td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>
      </div>
    `;

    panelSlot.querySelectorAll('.btn-jump-day').forEach((btn) => {
      btn.addEventListener('click', () => {
        selectedDay = Number(btn.dataset.day);
        switchMode('harian');
      });
    });
  }

  function renderRekapManualTab() {
    if (!absenData) return;
    const editable = canUserEditAbsen(user, selectedKelas);
    const siswaList = absenData.siswa || [];

    panelSlot.innerHTML = `
      <div class="panel" style="margin-bottom:16px;display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:12px;">
        <div>
          <h2 class="section-title">Rekap Total Bulanan (${escapeHtml(NAMA_BULAN[absenData.bulan])} ${absenData.tahun})</h2>
          <p class="section-desc">Gunakan jika Wali Kelas menginput akumulasi Sakit, Izin, dan Alpa langsung pada akhir bulan.</p>
        </div>
        ${editable ? `
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button type="button" id="btn-sync-harian-mode" class="btn btn-ghost btn-sm">Kembalikan ke Hitungan Harian</button>
            <button type="button" id="btn-save-rekap-manual" class="btn btn-primary btn-sm">Simpan Rekap Bulanan</button>
          </div>
        ` : ''}
      </div>

      <div tabindex="0" role="region" aria-label="Tabel input rekap total bulanan" class="table-wrapper">
        <table class="data-table">
          <thead>
            <tr>
              <th scope="col" style="width:46px;">No</th>
              <th scope="col" class="sticky-corner">Nama Peserta Didik</th>
              <th scope="col">Sumber Aktif</th>
              <th scope="col" style="width:120px;">Sakit (S)</th>
              <th scope="col" style="width:120px;">Izin (I)</th>
              <th scope="col" style="width:120px;">Alpa (A)</th>
            </tr>
          </thead>
          <tbody id="rekap-manual-tbody">
            ${siswaList.map((s, idx) => {
              const sKey = s.nisn || s.kunci;
              const rek = (absenData.rekapPerSiswa && absenData.rekapPerSiswa[sKey]) || { sakit: 0, izin: 0, alpa: 0, modeInput: 'HARIAN' };
              return `
                <tr data-nisn="${escapeHtml(s.nisn)}" data-kunci="${escapeHtml(s.kunci)}">
                  <td class="mono">${idx + 1}</td>
                  <th scope="row">${escapeHtml(s.nama)}</th>
                  <td>
                    <span class="tag ${rek.modeInput === 'REKAP_MANUAL' ? 'tag-info' : 'tag-ok'}">
                      ${rek.modeInput === 'REKAP_MANUAL' ? 'Rekap Manual' : 'Otomatis Harian'}
                    </span>
                  </td>
                  <td><input type="number" min="0" max="31" data-f="sakit" value="${rek.sakit}" ${!editable ? 'disabled' : ''}></td>
                  <td><input type="number" min="0" max="31" data-f="izin" value="${rek.izin}" ${!editable ? 'disabled' : ''}></td>
                  <td><input type="number" min="0" max="31" data-f="alpa" value="${rek.alpa}" ${!editable ? 'disabled' : ''}></td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>
      </div>
    `;

    const submitRekap = async (modeInputVal, btnEl) => {
      btnEl.disabled = true;
      try {
        const items = Array.from(panelSlot.querySelectorAll('#rekap-manual-tbody tr')).map((tr) => ({
          nisn: tr.dataset.nisn,
          kunci: tr.dataset.kunci,
          sakit: Number(tr.querySelector('[data-f="sakit"]').value || 0),
          izin: Number(tr.querySelector('[data-f="izin"]').value || 0),
          alpa: Number(tr.querySelector('[data-f="alpa"]').value || 0)
        }));
        await callApi('saveAbsenRekapBulananBatch', {
          kelas: selectedKelas,
          tahun: selectedTahun,
          bulan: selectedBulan,
          tahunPelajaran: tp,
          semester: sem,
          modeInput: modeInputVal,
          items
        });
        setBanner(`Rekap absensi ${NAMA_BULAN[selectedBulan]} ${selectedTahun} disimpan (${modeInputVal}).`, 'is-success');
        await loadAbsenMonth();
      } catch (err) {
        setBanner(err.message, 'is-error');
        btnEl.disabled = false;
      }
    };

    panelSlot.querySelector('#btn-save-rekap-manual')?.addEventListener('click', (e) => submitRekap('REKAP_MANUAL', e.currentTarget));
    panelSlot.querySelector('#btn-sync-harian-mode')?.addEventListener('click', (e) => submitRekap('HARIAN', e.currentTarget));
  }

  function renderActiveMode() {
    if (activeMode === 'matriks') renderMatriksTab();
    else if (activeMode === 'rekap') renderRekapManualTab();
    else renderHarianTab();
  }

  function switchMode(mode) {
    activeMode = mode;
    tabBtns.forEach((b) => {
      const sel = b.dataset.mode === mode;
      b.setAttribute('aria-selected', sel ? 'true' : 'false');
      if (sel) panelSlot.setAttribute('aria-labelledby', b.id);
    });
    renderActiveMode();
  }

  async function loadAbsenMonth() {
    panelSlot.innerHTML = `
      <div class="state-box" aria-busy="true">
        <div class="state-box-title">Memuat data absensi ${escapeHtml(selectedKelas)} (${escapeHtml(NAMA_BULAN[selectedBulan])} ${selectedTahun})...</div>
        <p class="state-box-desc">Menyinkronkan roster mutasi, kalender 6 hari, dan log kehadiran sparse.</p>
      </div>
    `;
    try {
      absenData = await callApi('getAbsenBulanan', {
        kelas: selectedKelas,
        tahun: selectedTahun,
        bulan: selectedBulan,
        tahunPelajaran: tp,
        semester: sem
      });
      appState.selectedKelas = selectedKelas;
      populateSignerOptions();
      renderActiveMode();
    } catch (err) {
      panelSlot.innerHTML = `
        <div class="state-box">
          <div class="state-box-title" style="color:var(--status-err-fg);">Gagal memuat absensi bulanan</div>
          <p class="state-box-desc">${escapeHtml(err.message)}</p>
          <button type="button" id="absen-retry-btn" class="btn btn-primary btn-sm">Coba Lagi</button>
        </div>
      `;
      panelSlot.querySelector('#absen-retry-btn')?.addEventListener('click', loadAbsenMonth);
    }
  }

  tabBtns.forEach((btn, idx) => {
    btn.addEventListener('click', () => switchMode(btn.dataset.mode));
    btn.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        e.preventDefault();
        const dir = e.key === 'ArrowRight' ? 1 : -1;
        const next = tabBtns[(idx + dir + tabBtns.length) % tabBtns.length];
        next.focus();
        switchMode(next.dataset.mode);
      }
    });
  });

  kelasSel.addEventListener('change', () => {
    selectedKelas = kelasSel.value;
    loadAbsenMonth();
  });

  bulanSel.addEventListener('change', () => {
    const [y, m] = bulanSel.value.split('-').map(Number);
    selectedTahun = y;
    selectedBulan = m;
    selectedDay = 1;
    loadAbsenMonth();
  });

  container.querySelector('#absen-reload-btn').addEventListener('click', loadAbsenMonth);

  container.querySelector('#absen-open-print-btn').addEventListener('click', () => {
    prMsg.innerHTML = '';
    openModal(printDialog);
  });
  container.querySelector('#absen-print-close-x').addEventListener('click', () => printDialog.close());
  container.querySelector('#absen-print-cancel').addEventListener('click', () => printDialog.close());

  container.querySelector('#btn-do-print-cover').addEventListener('click', () => {
    if (!absenData) return;
    const signer = getSelectedSigner();
    printCoverDaftarHadir({
      config: cfg,
      kelas: absenData.kelas,
      fase: absenData.fase,
      tahunPelajaran: tp,
      semester: sem,
      labelGuru: signer.labelGuru,
      namaGuru: signer.namaGuru,
      nipGuru: signer.nipGuru,
      kepsek: absenData.kepsek
    });
  });

  container.querySelector('#btn-do-print-month').addEventListener('click', () => {
    if (!absenData) return;
    const signer = getSelectedSigner();
    printDaftarHadirLandscape({
      bulanDataList: [absenData],
      config: cfg,
      tampilkanRekap: prToggleRekap.checked,
      modeIsi: prModeIsi.value,
      labelGuru: signer.labelGuru,
      namaGuru: signer.namaGuru,
      nipGuru: signer.nipGuru
    });
  });

  container.querySelector('#btn-do-print-bundle').addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    prMsg.innerHTML = `<div class="notice-banner">Menyiapkan bundel 6 bulan Semester ${escapeHtml(sem)}...</div>`;
    try {
      const bundel = await callApi('getAbsenBundelSemester', {
        kelas: selectedKelas,
        tahunPelajaran: tp,
        semester: sem
      });
      const signer = getSelectedSigner();
      prMsg.innerHTML = '';
      printDaftarHadirLandscape({
        bulanDataList: bundel.bulanList || [],
        config: cfg,
        tampilkanRekap: prToggleRekap.checked,
        modeIsi: prModeIsi.value,
        labelGuru: signer.labelGuru,
        namaGuru: signer.namaGuru,
        nipGuru: signer.nipGuru
      });
    } catch (err) {
      prMsg.innerHTML = `<div class="notice-banner is-error">${escapeHtml(err.message)}</div>`;
    } finally {
      btn.disabled = false;
    }
  });

  container.querySelector('#btn-do-xlsx-month').addEventListener('click', async (e) => {
    if (!absenData) return;
    const btn = e.currentTarget;
    btn.disabled = true;
    try {
      const signer = getSelectedSigner();
      const klsSlug = absenData.kelas.replace(/\s+/g, '_');
      await downloadAbsenExcel({
        bulanDataList: [absenData],
        config: cfg,
        tampilkanRekap: prToggleRekap.checked,
        modeIsi: prModeIsi.value,
        labelGuru: signer.labelGuru,
        namaGuru: signer.namaGuru,
        nipGuru: signer.nipGuru,
        fileName: `Daftar_Hadir_${klsSlug}_${NAMA_BULAN[absenData.bulan]}_${absenData.tahun}.xlsx`
      });
      prMsg.innerHTML = `<div class="notice-banner is-success">Berkas Excel bulan ${escapeHtml(NAMA_BULAN[absenData.bulan])} berhasil diunduh.</div>`;
    } catch (err) {
      prMsg.innerHTML = `<div class="notice-banner is-error">${escapeHtml(err.message)}</div>`;
    } finally {
      btn.disabled = false;
    }
  });

  container.querySelector('#btn-do-xlsx-bundle').addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    prMsg.innerHTML = `<div class="notice-banner">Menyusun workbook Excel 6 bulan...</div>`;
    try {
      const bundel = await callApi('getAbsenBundelSemester', {
        kelas: selectedKelas,
        tahunPelajaran: tp,
        semester: sem
      });
      const signer = getSelectedSigner();
      const klsSlug = selectedKelas.replace(/\s+/g, '_');
      await downloadAbsenExcel({
        bulanDataList: bundel.bulanList || [],
        config: cfg,
        tampilkanRekap: prToggleRekap.checked,
        modeIsi: prModeIsi.value,
        labelGuru: signer.labelGuru,
        namaGuru: signer.namaGuru,
        nipGuru: signer.nipGuru,
        fileName: `Daftar_Hadir_${klsSlug}_Sem_${sem}_${tp.replace('/', '-')}.xlsx`
      });
      prMsg.innerHTML = `<div class="notice-banner is-success">Bundel Excel 6 bulan berhasil diunduh.</div>`;
    } catch (err) {
      prMsg.innerHTML = `<div class="notice-banner is-error">${escapeHtml(err.message)}</div>`;
    } finally {
      btn.disabled = false;
    }
  });

  loadAbsenMonth();
}
