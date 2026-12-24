import { callApi } from '../lib/api.js';
import { escapeHtml, openModal, iconSvg, announcePolite } from '../lib/ui.js';
import { printRekapPortofolio } from '../print/penilaianPrint.js';

function readFileAsBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Gagal membaca berkas unggahan.'));
    reader.readAsDataURL(file);
  });
}

function todayIso() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function renderPortofolioPage(container, appState) {
  const { bootstrap } = appState;
  const user = bootstrap.user || {};
  const cfg = bootstrap.config || {};
  const tp = cfg.tahun_pelajaran || '2026/2027';
  const sem = String(cfg.semester_aktif || 'I').toUpperCase();
  const kelasList = bootstrap.kelasList || [];
  const mapelMeta = bootstrap.mapelMeta || [];
  const canWrite = user.role !== 'KEPSEK';

  if (kelasList.length === 0) {
    container.innerHTML = `
      <div class="page-header">
        <div>
          <div class="page-eyebrow">Dokumentasi Bukti Belajar</div>
          <h1 class="page-title">Portofolio Karya Siswa</h1>
        </div>
      </div>
      <div class="state-box">
        <div class="state-box-title">Belum ada kelas terhubung</div>
        <p class="state-box-desc">Pastikan penugasan kelas Anda tercatat pada tab db_gtk.</p>
      </div>
    `;
    return;
  }

  let selectedKelas = appState.selectedKelas && kelasList.includes(appState.selectedKelas)
    ? appState.selectedKelas
    : kelasList[0];
  let filterMapel = '';
  let searchQ = '';
  let rosterSiswa = [];
  let portofolioList = [];
  let currentKepsek = bootstrap.kepsek || null;
  let deletePortoId = '';

  container.innerHTML = `
    <div class="page-header">
      <div>
        <div class="page-eyebrow">Dokumentasi Bukti Karya Autentik ke Google Drive</div>
        <h1 class="page-title">Portofolio Karya Peserta Didik</h1>
        <p class="page-subtitle">
          Unggah foto atau dokumen PDF hasil karya siswa langsung ke folder Google Drive sekolah beserta refleksi perkembangan kompetensi.
        </p>
      </div>
      <div class="page-actions">
        <button type="button" id="btn-print-porto" class="btn btn-ghost">
          ${iconSvg('print')}
          <span>Cetak Portofolio (A4)</span>
        </button>
        ${canWrite ? `
          <button type="button" id="btn-add-porto" class="btn btn-primary">
            ${iconSvg('plus')}
            <span>Tambah Karya Portofolio</span>
          </button>
        ` : ''}
      </div>
    </div>

    <div id="prt-banner-slot" aria-live="polite"></div>

    <div class="toolbar-row" aria-label="Filter Portofolio Karya Siswa">
      <div class="field">
        <label for="prt-kelas-sel">Rombel / Kelas</label>
        <select id="prt-kelas-sel">
          ${kelasList.map(k => `<option value="${escapeHtml(k)}" ${k === selectedKelas ? 'selected' : ''}>${escapeHtml(k)}</option>`).join('')}
        </select>
      </div>

      <div class="field">
        <label for="prt-mapel-filter">Muatan Pelajaran</label>
        <select id="prt-mapel-filter">
          <option value="">Semua Muatan Pelajaran</option>
          ${mapelMeta.map(m => {
            const v = m.mapel_db_gtk || m.nama_cetak_pts;
            return `<option value="${escapeHtml(v)}">${escapeHtml(m.nama_cetak_pts)}</option>`;
          }).join('')}
        </select>
      </div>

      <div class="field">
        <label for="prt-search-inp">Cari Nama Siswa atau Judul Karya</label>
        <input type="search" id="prt-search-inp" placeholder="Ketik nama siswa atau judul karya">
      </div>

      <button type="button" id="prt-reload-btn" class="btn btn-ghost">
        ${iconSvg('refresh')}
        <span>Segarkan</span>
      </button>
    </div>

    <div id="prt-stage"></div>

    <dialog id="porto-dialog" class="carbon-dialog" closedby="any" aria-labelledby="porto-dialog-title">
      <div class="carbon-dialog-head">
        <h1 id="porto-dialog-title">Unggah / Catat Portofolio Karya Siswa</h1>
        <button type="button" class="btn btn-ghost btn-sm btn-close-porto" aria-label="Tutup dialog">${iconSvg('close')}</button>
      </div>
      <form id="porto-form" novalidate>
        <div class="carbon-dialog-body">
          <div id="porto-err"></div>
          <input type="hidden" id="prt-f-id">
          <div class="split-2col">
            <div class="field">
              <label for="prt-f-siswa">Peserta Didik</label>
              <select id="prt-f-siswa" required></select>
            </div>
            <div class="field">
              <label for="prt-f-tgl">Tanggal Karya</label>
              <input type="date" id="prt-f-tgl" required>
            </div>
          </div>
          <div class="split-2col">
            <div class="field">
              <label for="prt-f-mapel">Muatan Pelajaran (Opsional)</label>
              <select id="prt-f-mapel">
                <option value="">Lintas Mapel / Proyek Kelas</option>
                ${mapelMeta.map(m => {
                  const v = m.mapel_db_gtk || m.nama_cetak_pts;
                  return `<option value="${escapeHtml(v)}">${escapeHtml(m.nama_cetak_pts)}</option>`;
                }).join('')}
              </select>
            </div>
            <div class="field">
              <label for="prt-f-judul">Judul Karya / Artefak</label>
              <input type="text" id="prt-f-judul" required data-error="prt-f-judul-err" placeholder="Contoh: Poster Siklus Air atau Karya Puisi">
              <div id="prt-f-judul-err" class="error-msg">Judul karya wajib diisi.</div>
            </div>
          </div>

          <div class="upload-dropzone">
            <label for="prt-f-file" style="font-weight:600;font-size:0.875rem;">Unggah Berkas ke Google Drive Sekolah (Maks. 5 MB)</label>
            <input type="file" id="prt-f-file" accept="image/*,application/pdf">
            <div class="field">
              <label for="prt-f-driveid">Atau masukkan File ID / Tautan Google Drive yang sudah ada</label>
              <input type="text" id="prt-f-driveid" placeholder="Contoh: 1AbCdEfGhIjKlMnOpQrStUvWxYz">
            </div>
          </div>

          <div class="field">
            <label for="prt-f-refleksi">Umpan Balik &amp; Refleksi Guru</label>
            <textarea id="prt-f-refleksi" placeholder="Catatan perkembangan kompetensi dari karya siswa ini"></textarea>
          </div>
        </div>
        <div class="carbon-dialog-foot">
          <button type="button" class="btn btn-ghost btn-close-porto">Batal</button>
          <button type="submit" id="prt-save-btn" class="btn btn-primary">Simpan Portofolio</button>
        </div>
      </form>
    </dialog>

    <dialog id="porto-del-dialog" class="carbon-dialog" closedby="any" aria-labelledby="porto-del-title">
      <div class="carbon-dialog-head"><h1 id="porto-del-title">Hapus Portofolio Karya?</h1></div>
      <div class="carbon-dialog-body"><p>Catatan portofolio ini akan dihapus dari tab <code>pn_portofolio</code>.</p></div>
      <div class="carbon-dialog-foot">
        <button type="button" id="prt-del-cancel" class="btn btn-ghost" autofocus>Batal</button>
        <button type="button" id="prt-del-confirm" class="btn btn-danger">Hapus</button>
      </div>
    </dialog>
  `;

  const bannerSlot = container.querySelector('#prt-banner-slot');
  const stageSlot = container.querySelector('#prt-stage');
  const kelasSel = container.querySelector('#prt-kelas-sel');
  const mapelFilterSel = container.querySelector('#prt-mapel-filter');
  const searchInp = container.querySelector('#prt-search-inp');

  const portoDialog = container.querySelector('#porto-dialog');
  const portoForm = container.querySelector('#porto-form');
  const portoDelDialog = container.querySelector('#porto-del-dialog');

  function showBanner(msg, kind = 'is-success') {
    bannerSlot.innerHTML = msg
      ? `<div class="notice-banner ${kind}">${escapeHtml(msg)}</div>`
      : '';
    if (msg) announcePolite(msg);
  }

  function openPortoModal(item = null) {
    container.querySelector('#porto-err').innerHTML = '';
    const selSiswa = container.querySelector('#prt-f-siswa');
    selSiswa.innerHTML = rosterSiswa.map(s =>
      `<option value="${escapeHtml(s.nisn || s.kunci)}">${escapeHtml(s.nama)} (${escapeHtml(s.nisn || '-')})</option>`
    ).join('');

    container.querySelector('#prt-f-id').value = item ? item.id : '';
    if (item && item.nisn) selSiswa.value = item.nisn;
    container.querySelector('#prt-f-tgl').value = item ? item.tanggal : todayIso();
    container.querySelector('#prt-f-mapel').value = item ? (item.mapel || '') : (filterMapel || '');
    container.querySelector('#prt-f-judul').value = item ? (item.judulKarya || '') : '';
    container.querySelector('#prt-f-file').value = '';
    container.querySelector('#prt-f-driveid').value = item ? (item.fileIdDrive || '') : '';
    container.querySelector('#prt-f-refleksi').value = item ? (item.refleksiGuru || '') : '';
    openModal(portoDialog);
  }

  function getFilteredPortofolio() {
    const namaByKey = {};
    rosterSiswa.forEach((s) => { namaByKey[s.nisn || s.kunci] = s.nama; });

    const q = searchQ.trim().toLowerCase();
    const filtered = portofolioList.filter((p) => {
      if (filterMapel && p.mapel !== filterMapel) return false;
      if (!q) return true;
      const nama = (namaByKey[p.nisn] || p.nisn || '').toLowerCase();
      return (
        nama.includes(q) ||
        String(p.judulKarya || '').toLowerCase().includes(q) ||
        String(p.refleksiGuru || '').toLowerCase().includes(q)
      );
    });
    return { filtered, namaByKey };
  }

  function renderTable() {
    const { filtered, namaByKey } = getFilteredPortofolio();

    if (filtered.length === 0) {
      stageSlot.innerHTML = `
        <div class="state-box">
          <div class="state-box-title">Belum ada karya portofolio yang cocok di ${escapeHtml(selectedKelas)}</div>
          <p class="state-box-desc">
            ${q || filterMapel
              ? 'Ubah saringan mata pelajaran atau kosongkan kata kunci pencarian.'
              : 'Klik tombol Tambah Karya Portofolio di kanan atas untuk mengunggah karya siswa ke Google Drive.'}
          </p>
        </div>
      `;
      return;
    }

    stageSlot.innerHTML = `
      <div tabindex="0" role="region" aria-label="Tabel portofolio karya siswa" class="table-wrapper">
        <table class="data-table">
          <caption>Menampilkan ${filtered.length} karya portofolio di ${escapeHtml(selectedKelas)}</caption>
          <thead>
            <tr>
              <th scope="col">Tanggal</th>
              <th scope="col" class="sticky-corner">Nama Siswa</th>
              <th scope="col">Muatan Pelajaran</th>
              <th scope="col">Judul Karya</th>
              <th scope="col">Berkas Drive</th>
              <th scope="col">Refleksi Guru</th>
              ${canWrite ? `<th scope="col">Aksi</th>` : ''}
            </tr>
          </thead>
          <tbody>
            ${filtered.map((p, idx) => {
              const rawDrive = String(p.fileIdDrive || '').trim();
              const driveHref = rawDrive
                ? (rawDrive.startsWith('http') ? rawDrive : `https://drive.google.com/file/d/${encodeURIComponent(rawDrive)}/view`)
                : '';
              return `
                <tr>
                  <td class="mono">${escapeHtml(p.tanggal)}</td>
                  <th scope="row">${escapeHtml(namaByKey[p.nisn] || p.nisn)}</th>
                  <td>${escapeHtml(p.mapel || 'Proyek Kelas')}</td>
                  <td><strong>${escapeHtml(p.judulKarya)}</strong></td>
                  <td>
                    ${driveHref
                      ? `<a href="${escapeHtml(driveHref)}" target="_blank" rel="noopener noreferrer" style="color:var(--link);font-weight:600;">Buka di Drive</a>`
                      : '<span style="color:var(--ink-subtle);">Tanpa lampiran</span>'}
                  </td>
                  <td style="font-size:0.8125rem;">${escapeHtml(p.refleksiGuru || '-')}</td>
                  ${canWrite ? `
                    <td>
                      <div style="display:flex;gap:6px;">
                        <button type="button" class="btn btn-ghost btn-sm btn-edit-prt" data-idx="${idx}">Ubah</button>
                        <button type="button" class="btn btn-danger btn-sm btn-del-prt" data-id="${escapeHtml(p.id)}">Hapus</button>
                      </div>
                    </td>
                  ` : ''}
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>
      </div>
    `;

    stageSlot.querySelectorAll('.btn-edit-prt').forEach((btn) => {
      btn.addEventListener('click', () => openPortoModal(filtered[Number(btn.dataset.idx)]));
    });
    stageSlot.querySelectorAll('.btn-del-prt').forEach((btn) => {
      btn.addEventListener('click', () => {
        deletePortoId = btn.dataset.id;
        openModal(portoDelDialog);
      });
    });
  }

  async function loadPortofolio() {
    stageSlot.innerHTML = `
      <div class="state-box" aria-busy="true">
        <div class="state-box-title">Memuat portofolio karya siswa ${escapeHtml(selectedKelas)}...</div>
      </div>
    `;
    try {
      const [rosRes, portoRes] = await Promise.all([
        callApi('getRosterByKelas', { kelas: selectedKelas }),
        callApi('getPortofolio', { kelas: selectedKelas, tahunPelajaran: tp, semester: sem })
      ]);
      rosterSiswa = rosRes.siswa || [];
      if (rosRes.kepsek) currentKepsek = rosRes.kepsek;
      portofolioList = portoRes || [];
      appState.selectedKelas = selectedKelas;
      renderTable();
    } catch (err) {
      stageSlot.innerHTML = `
        <div class="state-box">
          <div class="state-box-title" style="color:var(--status-err-fg);">Gagal memuat portofolio karya</div>
          <p class="state-box-desc">${escapeHtml(err.message)}</p>
        </div>
      `;
    }
  }

  kelasSel.addEventListener('change', () => {
    selectedKelas = kelasSel.value;
    loadPortofolio();
  });

  mapelFilterSel.addEventListener('change', () => {
    filterMapel = mapelFilterSel.value;
    renderTable();
  });

  searchInp.addEventListener('input', () => {
    searchQ = searchInp.value;
    renderTable();
  });

  container.querySelector('#prt-reload-btn').addEventListener('click', loadPortofolio);
  container.querySelector('#btn-print-porto').addEventListener('click', () => {
    const { filtered, namaByKey } = getFilteredPortofolio();
    printRekapPortofolio({
      kelas: selectedKelas,
      mapelFilter: filterMapel,
      tahunPelajaran: tp,
      semester: sem,
      items: filtered,
      namaByKey,
      config: cfg,
      user,
      kepsek: currentKepsek
    });
  });
  container.querySelector('#btn-add-porto')?.addEventListener('click', () => openPortoModal(null));
  container.querySelectorAll('.btn-close-porto').forEach(b => b.addEventListener('click', () => portoDialog.close()));

  portoForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!portoForm.checkValidity()) {
      portoForm.querySelector(':invalid')?.focus();
      return;
    }

    const fileInput = container.querySelector('#prt-f-file');
    const file = fileInput.files && fileInput.files[0];
    if (file && file.size > 5 * 1024 * 1024) {
      container.querySelector('#porto-err').innerHTML =
        `<div class="notice-banner is-error">Ukuran berkas melebihi 5 MB. Kompres berkas atau unggah ke Google Drive lalu tempel ID berkasnya.</div>`;
      return;
    }

    const saveBtn = container.querySelector('#prt-save-btn');
    saveBtn.disabled = true;
    saveBtn.textContent = file ? 'Mengunggah ke Drive...' : 'Menyimpan...';

    try {
      let base64Data = '';
      if (file) {
        base64Data = await readFileAsBase64(file);
      }
      await callApi('savePortofolio', {
        item: {
          id: container.querySelector('#prt-f-id').value.trim(),
          tanggal: container.querySelector('#prt-f-tgl').value,
          tahunPelajaran: tp,
          semester: sem,
          kelas: selectedKelas,
          mapel: container.querySelector('#prt-f-mapel').value,
          nisn: container.querySelector('#prt-f-siswa').value,
          judulKarya: container.querySelector('#prt-f-judul').value.trim(),
          fileIdDrive: container.querySelector('#prt-f-driveid').value.trim(),
          refleksiGuru: container.querySelector('#prt-f-refleksi').value.trim(),
          ...(file ? { base64Data, fileName: file.name, mimeType: file.type } : {})
        }
      });
      portoDialog.close();
      showBanner('Portofolio karya siswa berhasil disimpan.', 'is-success');
      await loadPortofolio();
    } catch (err) {
      container.querySelector('#porto-err').innerHTML = `<div class="notice-banner is-error">${escapeHtml(err.message)}</div>`;
    } finally {
      saveBtn.disabled = false;
      saveBtn.textContent = 'Simpan Portofolio';
    }
  });

  container.querySelector('#prt-del-cancel').addEventListener('click', () => portoDelDialog.close());
  container.querySelector('#prt-del-confirm').addEventListener('click', async (e) => {
    if (!deletePortoId) return;
    const btn = e.currentTarget;
    btn.disabled = true;
    try {
      await callApi('deletePortofolio', { id: deletePortoId });
      portoDelDialog.close();
      showBanner('Portofolio karya dihapus.', 'is-success');
      await loadPortofolio();
    } catch (err) {
      showBanner(err.message, 'is-error');
    } finally {
      btn.disabled = false;
      deletePortoId = '';
    }
  });

  loadPortofolio();
}
