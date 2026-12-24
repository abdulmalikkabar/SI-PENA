import { callApi } from '../lib/api.js';
import { escapeHtml, openModal, iconSvg, announcePolite } from '../lib/ui.js';

const NAMA_BULAN = [
  '', 'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
];

const KATEGORI_KALENDER = [
  { value: 'LIBUR_NASIONAL', label: 'Libur Nasional / Cuti Bersama', defaultEfektif: false },
  { value: 'LIBUR_SEMESTER', label: 'Libur Akhir Semester / Libur Khusus', defaultEfektif: false },
  { value: 'PTS', label: 'Pekan Penilaian Tengah Semester (PTS)', defaultEfektif: true },
  { value: 'SAS', label: 'Pekan Sumatif Akhir Semester (SAS)', defaultEfektif: true },
  { value: 'KEGIATAN_SEKOLAH', label: 'Kegiatan Sekolah (Masuk Hari Efektif)', defaultEfektif: true }
];

function getDefaultYearMonth(tp, sem) {
  const m = String(tp || '2026/2027').match(/(\d{4})/);
  const yAwal = m ? parseInt(m[1], 10) : new Date().getFullYear();
  const isGenap = String(sem || 'I').toUpperCase() === 'II';
  return {
    tahun: isGenap ? yAwal + 1 : yAwal,
    bulan: isGenap ? 1 : 7
  };
}

function enumerateDatesInclusive(startIso, endIso) {
  const start = new Date(startIso + 'T00:00:00');
  const end = endIso ? new Date(endIso + 'T00:00:00') : start;
  if (isNaN(start.getTime()) || isNaN(end.getTime()) || end < start) return [startIso];

  const dates = [];
  const cursor = new Date(start);
  let guard = 0;
  while (cursor <= end && guard < 90) {
    const y = cursor.getFullYear();
    const m = String(cursor.getMonth() + 1).padStart(2, '0');
    const d = String(cursor.getDate()).padStart(2, '0');
    dates.push(`${y}-${m}-${d}`);
    cursor.setDate(cursor.getDate() + 1);
    guard++;
  }
  return dates;
}

export function renderKalenderPage(container, appState) {
  const { bootstrap } = appState;
  const user = bootstrap.user || {};
  const isAdmin = user.role === 'ADMIN';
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

  container.innerHTML = `
    <div class="page-header">
      <div>
        <div class="page-eyebrow">Skema 6 Hari Sekolah (Senin s.d. Sabtu Aktif, Minggu Libur Rutin)</div>
        <h1 class="page-title">Kalender Pendidikan &amp; Kalkulator Pekan Efektif</h1>
        <p class="page-subtitle">
          Dasar perhitungan arsir otomatis cetak Daftar Hadir A4 Landscape serta alokasi Pekan &amp; Jam Pelajaran (JP) Efektif Prota/Promes.
        </p>
      </div>
      <div class="page-actions">
        ${isAdmin ? `
          <button type="button" id="cal-add-btn" class="btn btn-primary">
            ${iconSvg('plus')}
            <span>Tambah Libur / Agenda</span>
          </button>
        ` : ''}
      </div>
    </div>

    <div id="cal-flash-slot" aria-live="polite"></div>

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

  const dialog = container.querySelector('#cal-entry-dialog');
  const form = container.querySelector('#cal-entry-form');
  const fStart = container.querySelector('#cal-f-start');
  const fEnd = container.querySelector('#cal-f-end');
  const fKategori = container.querySelector('#cal-f-kategori');
  const fBerlaku = container.querySelector('#cal-f-berlaku');
  const fKet = container.querySelector('#cal-f-ket');
  const fEfektif = container.querySelector('#cal-f-efektif');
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
          <div class="summary-note">Dari ${semesterData.totalHariKalender} hari kalender (${semesterData.totalMinggu} Minggu, ${semesterData.totalLiburKhusus} libur)</div>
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

    const dates = enumerateDatesInclusive(fStart.value, fEnd.value);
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

  loadAllKalender();
}
