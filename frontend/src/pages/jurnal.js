import { callApi } from '../lib/api.js';
import { escapeHtml, openModal, iconSvg, announcePolite } from '../lib/ui.js';
import { printJurnalMengajar } from '../print/absenPrint.js';

function todayIso() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function renderJurnalPage(container, appState) {
  const { bootstrap } = appState;
  const user = bootstrap.user || {};
  const cfg = bootstrap.config || {};
  const tp = cfg.tahun_pelajaran || '2026/2027';
  const sem = String(cfg.semester_aktif || 'I').toUpperCase();
  const kelasList = bootstrap.kelasList || [];
  const canCreate = user.role !== 'KEPSEK';

  const mapelChoices = Array.from(new Set([
    ...((user.mapelList || []).filter(m => m && m.toUpperCase() !== 'GURU KELAS')),
    ...((bootstrap.mapelMeta || []).map(m => m.mapel_db_gtk || m.nama_cetak_pts).filter(Boolean))
  ]));

  if (kelasList.length === 0) {
    container.innerHTML = `
      <div class="page-header">
        <div>
          <div class="page-eyebrow">Administrasi Pembelajaran</div>
          <h1 class="page-title">Jurnal Harian Mengajar</h1>
        </div>
      </div>
      <div class="state-box">
        <div class="state-box-title">Belum ada kelas terhubung</div>
        <p class="state-box-desc">Pastikan penugasan kelas Anda telah tercatat di db_gtk.</p>
      </div>
    `;
    return;
  }

  let filterKelas = appState.selectedKelas && kelasList.includes(appState.selectedKelas)
    ? appState.selectedKelas
    : kelasList[0];
  let filterMapel = '';
  let searchQ = '';
  let jurnalList = [];
  let deleteTargetId = '';

  container.innerHTML = `
    <div class="page-header">
      <div>
        <div class="page-eyebrow">Terhubung Otomatis dengan Log Kehadiran Harian</div>
        <h1 class="page-title">Jurnal Harian Mengajar</h1>
        <p class="page-subtitle">
          Catat pelaksanaan pembelajaran harian per mata pelajaran dengan penarikan jumlah siswa hadir dan daftar tidak hadir otomatis.
        </p>
      </div>
      <div class="page-actions">
        <button type="button" id="jrn-print-btn" class="btn btn-ghost">
          ${iconSvg('print')}
          <span>Cetak Jurnal (A4)</span>
        </button>
        ${canCreate ? `
          <button type="button" id="jrn-add-btn" class="btn btn-primary">
            ${iconSvg('plus')}
            <span>Catat Jurnal Baru</span>
          </button>
        ` : ''}
      </div>
    </div>

    <div id="jrn-banner-slot" aria-live="polite"></div>

    <div class="toolbar-row" aria-label="Filter Jurnal Mengajar">
      <div class="field">
        <label for="jrn-kelas-sel">Kelas</label>
        <select id="jrn-kelas-sel">
          ${kelasList.map(k => `<option value="${escapeHtml(k)}" ${k === filterKelas ? 'selected' : ''}>${escapeHtml(k)}</option>`).join('')}
        </select>
      </div>

      <div class="field">
        <label for="jrn-mapel-sel">Mata Pelajaran</label>
        <select id="jrn-mapel-sel">
          <option value="">Semua Mata Pelajaran</option>
          ${mapelChoices.map(m => `<option value="${escapeHtml(m)}">${escapeHtml(m)}</option>`).join('')}
        </select>
      </div>

      <div class="field">
        <label for="jrn-search-inp">Cari Materi atau Kode TP</label>
        <input type="search" id="jrn-search-inp" placeholder="Ketik kata kunci materi atau TP">
      </div>
    </div>

    <div id="jrn-list-slot"></div>

    <dialog id="jrn-form-dialog" class="carbon-dialog" closedby="any" aria-labelledby="jrn-dialog-title">
      <div class="carbon-dialog-head">
        <h1 id="jrn-dialog-title">Catat Jurnal Harian Mengajar</h1>
        <button type="button" class="btn btn-ghost btn-sm btn-close-jrn" aria-label="Tutup dialog">${iconSvg('close')}</button>
      </div>
      <form id="jrn-form" novalidate>
        <div class="carbon-dialog-body">
          <div id="jrn-dialog-err"></div>
          <input type="hidden" id="jrn-f-id">

          <div class="split-2col">
            <div class="field">
              <label for="jrn-f-tanggal">Tanggal Mengajar</label>
              <input type="date" id="jrn-f-tanggal" required data-error="jrn-f-tanggal-err">
              <div id="jrn-f-tanggal-err" class="error-msg">Tanggal mengajar wajib diisi.</div>
            </div>
            <div class="field">
              <label for="jrn-f-kelas">Kelas</label>
              <select id="jrn-f-kelas">
                ${kelasList.map(k => `<option value="${escapeHtml(k)}">${escapeHtml(k)}</option>`).join('')}
              </select>
            </div>
          </div>

          <div class="split-2col">
            <div class="field">
              <label for="jrn-f-mapel">Mata Pelajaran</label>
              <select id="jrn-f-mapel" required>
                ${mapelChoices.map(m => `<option value="${escapeHtml(m)}">${escapeHtml(m)}</option>`).join('')}
              </select>
            </div>
            <div class="field">
              <label for="jrn-f-tp">Kode Tujuan Pembelajaran (TP)</label>
              <input type="text" id="jrn-f-tp" list="jrn-tp-datalist" placeholder="Contoh: TP-1.2">
              <datalist id="jrn-tp-datalist"></datalist>
            </div>
          </div>

          <div class="field">
            <label for="jrn-f-materi">Ringkasan Materi &amp; Aktivitas Pembelajaran</label>
            <textarea id="jrn-f-materi" required data-error="jrn-f-materi-err" placeholder="Tuliskan pokok bahasan dan aktivitas siswa hari ini"></textarea>
            <div id="jrn-f-materi-err" class="error-msg">Ringkasan materi pembelajaran wajib diisi.</div>
          </div>

          <div class="panel-muted">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:10px;">
              <strong style="font-size:0.8125rem;">Rekap Kehadiran Siswa (Otomatis dari Absensi Kelas)</strong>
              <button type="button" id="jrn-pull-absen-btn" class="btn btn-tertiary btn-sm">
                ${iconSvg('refresh')}
                <span>Tarik Kehadiran</span>
              </button>
            </div>
            <div class="split-2col">
              <div class="field">
                <label for="jrn-f-hadir">Jumlah Siswa Hadir</label>
                <input type="number" id="jrn-f-hadir" min="0" style="background:var(--canvas);">
              </div>
              <div class="field">
                <label for="jrn-f-absen-text">Daftar Tidak Hadir (S/I/A)</label>
                <input type="text" id="jrn-f-absen-text" style="background:var(--canvas);" placeholder="NIHIL">
              </div>
            </div>
          </div>

          <div class="field">
            <label for="jrn-f-catatan">Catatan Tindak Lanjut / Kendala (Opsional)</label>
            <input type="text" id="jrn-f-catatan" placeholder="Contoh: 2 siswa perlu bimbingan tambahan">
          </div>
        </div>
        <div class="carbon-dialog-foot">
          <button type="button" class="btn btn-ghost btn-close-jrn">Batal</button>
          <button type="submit" id="jrn-save-btn" class="btn btn-primary">Simpan Jurnal</button>
        </div>
      </form>
    </dialog>

    <dialog id="jrn-del-dialog" class="carbon-dialog" closedby="any" aria-labelledby="jrn-del-title">
      <div class="carbon-dialog-head">
        <h1 id="jrn-del-title">Hapus Catatan Jurnal?</h1>
      </div>
      <div class="carbon-dialog-body">
        <p>Catatan jurnal mengajar yang dipilih akan dihapus permanen dari tab <code>pn_jurnal_guru</code>.</p>
      </div>
      <div class="carbon-dialog-foot">
        <button type="button" id="jrn-del-cancel" class="btn btn-ghost" autofocus>Batal</button>
        <button type="button" id="jrn-del-confirm" class="btn btn-danger">Hapus Jurnal</button>
      </div>
    </dialog>
  `;

  const bannerSlot = container.querySelector('#jrn-banner-slot');
  const listSlot = container.querySelector('#jrn-list-slot');
  const kelasSel = container.querySelector('#jrn-kelas-sel');
  const mapelSel = container.querySelector('#jrn-mapel-sel');
  const searchInp = container.querySelector('#jrn-search-inp');

  const formDialog = container.querySelector('#jrn-form-dialog');
  const jrnForm = container.querySelector('#jrn-form');
  const fId = container.querySelector('#jrn-f-id');
  const fTgl = container.querySelector('#jrn-f-tanggal');
  const fKelas = container.querySelector('#jrn-f-kelas');
  const fMapel = container.querySelector('#jrn-f-mapel');
  const fTp = container.querySelector('#jrn-f-tp');
  const tpDatalist = container.querySelector('#jrn-tp-datalist');
  const fMateri = container.querySelector('#jrn-f-materi');
  const fHadir = container.querySelector('#jrn-f-hadir');
  const fAbsenText = container.querySelector('#jrn-f-absen-text');
  const fCatatan = container.querySelector('#jrn-f-catatan');
  const dialogErr = container.querySelector('#jrn-dialog-err');
  const delDialog = container.querySelector('#jrn-del-dialog');

  function showBanner(msg, kind = 'is-success') {
    bannerSlot.innerHTML = msg
      ? `<div class="notice-banner ${kind}">${escapeHtml(msg)}</div>`
      : '';
    if (msg) announcePolite(msg);
  }

  async function pullAttendanceSnapshot() {
    if (!fKelas.value || !fTgl.value) return;
    const pullBtn = container.querySelector('#jrn-pull-absen-btn');
    pullBtn.disabled = true;
    try {
      const snap = await callApi('tarikHadirJurnal', {
        kelas: fKelas.value,
        tanggal: fTgl.value
      });
      fHadir.value = snap.jmlHadir ?? 0;
      fAbsenText.value = snap.tidakHadirText || 'NIHIL';
    } catch (_) {
      // Biarkan guru mengisi manual bila tarik otomatis gagal
    } finally {
      pullBtn.disabled = false;
    }
  }

  async function refreshTpSuggestions() {
    if (!fKelas.value || !fMapel.value) return;
    try {
      const tps = await callApi('getMasterTp', {
        kelas: fKelas.value,
        mapel: fMapel.value,
        tahunPelajaran: tp,
        semester: sem
      });
      tpDatalist.innerHTML = (tps || []).map(t =>
        `<option value="${escapeHtml(t.kodeTp)}">${escapeHtml(t.deskripsiTp)}</option>`
      ).join('');
    } catch (_) {
      tpDatalist.innerHTML = '';
    }
  }

  function openJurnalModal(item = null) {
    dialogErr.innerHTML = '';
    fId.value = item ? item.id : '';
    fTgl.value = item ? item.tanggal : todayIso();
    fKelas.value = item ? item.kelas : filterKelas;
    fMapel.value = item && item.mapel ? item.mapel : (filterMapel || mapelChoices[0] || '');
    fTp.value = item ? (item.idTp || '') : '';
    fMateri.value = item ? (item.ringkasanMateri || '') : '';
    fHadir.value = item ? item.jmlHadir : '';
    fAbsenText.value = item ? (item.tidakHadirText || 'NIHIL') : '';
    fCatatan.value = item ? (item.catatan || '') : '';

    openModal(formDialog);
    refreshTpSuggestions();
    if (!item) pullAttendanceSnapshot();
  }

  function renderTable() {
    const q = searchQ.trim().toLowerCase();
    const filtered = jurnalList.filter((it) => {
      if (!q) return true;
      return (
        String(it.ringkasanMateri || '').toLowerCase().includes(q) ||
        String(it.idTp || '').toLowerCase().includes(q) ||
        String(it.mapel || '').toLowerCase().includes(q) ||
        String(it.tidakHadirText || '').toLowerCase().includes(q)
      );
    });

    if (filtered.length === 0) {
      listSlot.innerHTML = `
        <div class="state-box">
          <div class="state-box-title">Belum ada catatan jurnal mengajar</div>
          <p class="state-box-desc">
            ${q
              ? `Tidak ditemukan jurnal dengan kata kunci "${escapeHtml(searchQ)}".`
              : `Klik tombol Catat Jurnal Baru untuk merekam kegiatan mengajar di ${escapeHtml(filterKelas)} beserta rekap hadir siswa otomatis.`}
          </p>
        </div>
      `;
      return;
    }

    listSlot.innerHTML = `
      <div tabindex="0" role="region" aria-label="Tabel jurnal harian mengajar" class="table-wrapper">
        <table class="data-table">
          <caption>Menampilkan ${filtered.length} catatan jurnal mengajar di ${escapeHtml(filterKelas)}</caption>
          <thead>
            <tr>
              <th scope="col">Tanggal</th>
              <th scope="col">Mata Pelajaran</th>
              <th scope="col">Kode TP</th>
              <th scope="col">Ringkasan Materi</th>
              <th scope="col">Hadir</th>
              <th scope="col">Tidak Hadir</th>
              <th scope="col">Catatan</th>
              ${canCreate ? `<th scope="col">Aksi</th>` : ''}
            </tr>
          </thead>
          <tbody>
            ${filtered.map((it, idx) => `
              <tr>
                <td class="mono" style="white-space:nowrap;">${escapeHtml(it.tanggal)}</td>
                <td><strong>${escapeHtml(it.mapel)}</strong></td>
                <td class="mono">${escapeHtml(it.idTp || '-')}</td>
                <td style="min-width:220px;">${escapeHtml(it.ringkasanMateri)}</td>
                <td class="mono" style="text-align:center;">${it.jmlHadir}</td>
                <td style="font-size:0.8125rem;">${escapeHtml(it.tidakHadirText || 'NIHIL')}</td>
                <td style="font-size:0.8125rem;color:var(--ink-muted);">${escapeHtml(it.catatan || '-')}</td>
                ${canCreate ? `
                  <td>
                    <div style="display:flex;gap:6px;">
                      <button type="button" class="btn btn-ghost btn-sm btn-edit-jrn" data-idx="${idx}">Ubah</button>
                      <button type="button" class="btn btn-danger btn-sm btn-del-jrn" data-id="${escapeHtml(it.id)}">Hapus</button>
                    </div>
                  </td>
                ` : ''}
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    `;

    listSlot.querySelectorAll('.btn-edit-jrn').forEach((btn) => {
      btn.addEventListener('click', () => openJurnalModal(filtered[Number(btn.dataset.idx)]));
    });

    listSlot.querySelectorAll('.btn-del-jrn').forEach((btn) => {
      btn.addEventListener('click', () => {
        deleteTargetId = btn.dataset.id;
        openModal(delDialog);
      });
    });
  }

  async function loadJurnal() {
    listSlot.innerHTML = `
      <div class="state-box" aria-busy="true">
        <div class="state-box-title">Memuat jurnal mengajar ${escapeHtml(filterKelas)}...</div>
      </div>
    `;
    try {
      jurnalList = await callApi('getJurnalGuru', {
        tahunPelajaran: tp,
        semester: sem,
        kelas: filterKelas,
        mapel: filterMapel
      });
      appState.selectedKelas = filterKelas;
      renderTable();
    } catch (err) {
      listSlot.innerHTML = `
        <div class="state-box">
          <div class="state-box-title" style="color:var(--status-err-fg);">Gagal memuat jurnal mengajar</div>
          <p class="state-box-desc">${escapeHtml(err.message)}</p>
          <button type="button" id="jrn-retry-btn" class="btn btn-primary btn-sm">Coba Lagi</button>
        </div>
      `;
      listSlot.querySelector('#jrn-retry-btn')?.addEventListener('click', loadJurnal);
    }
  }

  kelasSel.addEventListener('change', () => {
    filterKelas = kelasSel.value;
    loadJurnal();
  });

  mapelSel.addEventListener('change', () => {
    filterMapel = mapelSel.value;
    loadJurnal();
  });

  searchInp.addEventListener('input', () => {
    searchQ = searchInp.value;
    renderTable();
  });

  container.querySelector('#jrn-add-btn')?.addEventListener('click', () => openJurnalModal(null));
  container.querySelector('#jrn-pull-absen-btn').addEventListener('click', pullAttendanceSnapshot);
  fTgl.addEventListener('change', pullAttendanceSnapshot);
  fKelas.addEventListener('change', () => {
    pullAttendanceSnapshot();
    refreshTpSuggestions();
  });
  fMapel.addEventListener('change', refreshTpSuggestions);

  container.querySelectorAll('.btn-close-jrn').forEach(b => b.addEventListener('click', () => formDialog.close()));

  jrnForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    dialogErr.innerHTML = '';
    if (!jrnForm.checkValidity()) {
      jrnForm.querySelector(':invalid')?.focus();
      return;
    }

    const saveBtn = container.querySelector('#jrn-save-btn');
    saveBtn.disabled = true;
    saveBtn.textContent = 'Menyimpan...';
    try {
      await callApi('saveJurnalGuru', {
        item: {
          id: fId.value.trim(),
          tanggal: fTgl.value,
          tahunPelajaran: tp,
          semester: sem,
          kelas: fKelas.value,
          mapel: fMapel.value,
          idTp: fTp.value.trim(),
          ringkasanMateri: fMateri.value.trim(),
          jmlHadir: fHadir.value !== '' ? Number(fHadir.value) : '',
          tidakHadirText: fAbsenText.value.trim(),
          catatan: fCatatan.value.trim()
        }
      });
      formDialog.close();
      showBanner('Jurnal harian mengajar berhasil disimpan.', 'is-success');
      await loadJurnal();
    } catch (err) {
      dialogErr.innerHTML = `<div class="notice-banner is-error">${escapeHtml(err.message)}</div>`;
    } finally {
      saveBtn.disabled = false;
      saveBtn.textContent = 'Simpan Jurnal';
    }
  });

  container.querySelector('#jrn-del-cancel').addEventListener('click', () => delDialog.close());
  container.querySelector('#jrn-del-confirm').addEventListener('click', async (e) => {
    if (!deleteTargetId) return;
    const btn = e.currentTarget;
    btn.disabled = true;
    try {
      await callApi('deleteJurnalGuru', { id: deleteTargetId });
      delDialog.close();
      showBanner('Catatan jurnal berhasil dihapus.', 'is-success');
      await loadJurnal();
    } catch (err) {
      showBanner(err.message, 'is-error');
    } finally {
      btn.disabled = false;
      deleteTargetId = '';
    }
  });

  container.querySelector('#jrn-print-btn').addEventListener('click', () => {
    printJurnalMengajar({
      items: jurnalList,
      config: cfg,
      kelas: filterKelas,
      mapel: filterMapel,
      tahunPelajaran: tp,
      semester: sem,
      namaGuru: user.nama || '.........................',
      nipGuru: user.nip || '-',
      kepsek: bootstrap.kepsek
    });
  });

  loadJurnal();
}
