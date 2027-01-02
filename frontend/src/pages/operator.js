import { callApi } from '../lib/api.js';
import { callSisfo } from '../lib/sisfo.js';
import { callMigration } from '../lib/migration.js';
import { escapeHtml, openModal, iconSvg, announcePolite, formatRoleLabel, showConfirmDialog } from '../lib/ui.js';
import { openAiSettingsModal } from '../lib/aiSettingsModal.js';
import { setGlobalKopSurat } from '../print/absenPrint.js';
import { renderStrukturKurikulumPanel } from './strukturKurikulumPanel.js';
import { renderCpCatalogPanel } from './cpCatalogPanel.js';
import { getDefaultTingkatMapel } from '../../lib/jadwalEngine.js';

function resizeKopImageToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Gagal membaca berkas gambar KOP Surat.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Berkas bukan gambar PNG/JPG yang valid.'));
      img.onload = () => {
        const maxW = 1500;
        const scale = img.width > maxW ? (maxW / img.width) : 1;
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.88);
        if (dataUrl.length > 450000) {
          resolve(canvas.toDataURL('image/jpeg', 0.72));
        } else {
          resolve(dataUrl);
        }
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

const CONFIG_FIELDS = [
  { key: 'nama_sekolah', label: 'Nama Resmi Sekolah (Tanpa Awalan UPT)', type: 'text' },
  { key: 'alamat_sekolah', label: 'Alamat Sekolah', type: 'text' },
  { key: 'npsn', label: 'NPSN Sekolah', type: 'text' },
  { key: 'tahun_pelajaran', label: 'Tahun Pelajaran Aktif (Format YYYY/YYYY)', type: 'text' },
  { key: 'semester_aktif', label: 'Semester Aktif', type: 'select', options: ['I', 'II'] },
  { key: 'status_masuk_diterima', label: 'Status Valid Siswa Masuk (Kolom L rekap_siswa_masuk)', type: 'text' },
  { key: 'tempat_tanggal_pts', label: 'Tempat & Tanggal Tanda Tangan Rapor PTS', type: 'text' },
  { key: 'opsi_rapor_fase_a', label: 'Opsi Tampilan Nilai Rapor PTS Fase A (Kelas 1 & 2)', type: 'select', options: ['DENGAN_ANGKA', 'TANPA_ANGKA'] },
  { key: 'ambang_alpa_peringatan', label: 'Ambang Hari Alpa untuk Peringatan Dini', type: 'number' },
  { key: 'kertas_absen_default', label: 'Ukuran Cetak Daftar Hadir Default', type: 'select', options: ['A4_LANDSCAPE'] },
  { key: 'tampilkan_rekap_absen', label: 'Tampilkan Kolom Rekap S|I|A|Jml di Cetak Absen', type: 'select', options: ['YA', 'TIDAK'] },
  { key: 'drive_folder_portofolio_id', label: 'ID Folder Google Drive Portofolio (Opsional)', type: 'text' }
];

export function renderOperatorPage(container, appState) {
  const { bootstrap } = appState;
  const user = bootstrap.user || {};

  if (user.role !== 'ADMIN') {
    container.innerHTML = `
      <div class="state-box">
        <div class="state-box-title" style="color:var(--status-err-fg);">Akses Terbatas Operator Sekolah</div>
        <p class="state-box-desc">Halaman Panel Operator hanya dapat diakses oleh akun dengan hak akses ADMIN (Operator).</p>
      </div>
    `;
    return;
  }

  let activeTab = 'config';
  const transferPanels = new Map();
  let akunList = null;
  let akunSearch = '';
  let mutasiData = null;
  let mapelDraft = (bootstrap.mapelMeta || []).map(m => ({ ...m }));
  let bannerMsg = '';
  let bannerType = 'is-success';

  container.innerHTML = `
    <div class="page-sticky-header">
      <div class="page-header">
        <div>
          <h1 class="page-title">Panel Operator</h1>
        </div>
        <div class="page-actions" style="display:flex;gap:8px;flex-wrap:wrap;">
          <button type="button" id="op-ai-key-btn" class="btn btn-tertiary btn-sm">
            ${iconSvg('settings')}
            <span>API Key AI</span>
          </button>
          <button type="button" id="op-clear-cache-btn" class="btn btn-ghost btn-sm">
            ${iconSvg('refresh')}
            <span>Bersihkan Cache</span>
          </button>
        </div>
      </div>

      <div id="op-banner-slot" aria-live="polite"></div>

      <div class="carbon-tabs" role="tablist" aria-label="Menu Panel Operator">
        <button type="button" role="tab" class="carbon-tab" id="tab-btn-config" data-tab="config" aria-selected="true" aria-controls="op-tabpanel">
          1. Sekolah
        </button>
        <button type="button" role="tab" class="carbon-tab" id="tab-btn-auth" data-tab="auth" aria-selected="false" aria-controls="op-tabpanel">
          2. Akun &amp; PIN
        </button>
        <button type="button" role="tab" class="carbon-tab" id="tab-btn-mapel" data-tab="mapel" aria-selected="false" aria-controls="op-tabpanel">
          3. Mapel &amp; Kunci
        </button>
        <button type="button" role="tab" class="carbon-tab" id="tab-btn-mutasi" data-tab="mutasi" aria-selected="false" aria-controls="op-tabpanel">
          4. Mutasi
        </button>
        <button type="button" role="tab" class="carbon-tab" id="tab-btn-sisfo" data-tab="sisfo" aria-selected="false" aria-controls="op-tabpanel">
          5. Sinkron SISFO
        </button>
        <button type="button" role="tab" class="carbon-tab" id="tab-btn-migration" data-tab="migration" aria-selected="false" aria-controls="op-tabpanel">
          6. Migrasi
        </button>
        <button type="button" role="tab" class="carbon-tab" id="tab-btn-kurikulum" data-tab="kurikulum" aria-selected="false" aria-controls="op-tabpanel">
          7. Struktur Kurikulum
        </button>
        <button type="button" role="tab" class="carbon-tab" id="tab-btn-cp" data-tab="cp" aria-selected="false" aria-controls="op-tabpanel">
          8. Katalog CP
        </button>
      </div>
    </div>

    <div id="op-tabpanel" role="tabpanel" aria-labelledby="tab-btn-config"></div>

    <dialog id="pin-dialog" class="carbon-dialog" closedby="any" aria-labelledby="pin-dialog-title">
      <div class="carbon-dialog-head">
        <h1 id="pin-dialog-title">Atur PIN &amp; Peran Akun</h1>
        <button type="button" class="btn btn-ghost btn-sm btn-close-pin" aria-label="Tutup dialog">${iconSvg('close')}</button>
      </div>
      <form id="pin-form" novalidate>
        <div class="carbon-dialog-body">
          <div id="pin-dialog-err"></div>
          <div class="field">
            <label for="pin-f-nama">Nama Guru / Staf</label>
            <input type="text" id="pin-f-nama" readonly>
          </div>
          <div class="split-2col">
            <div class="field">
              <label for="pin-f-nip">NIP atau ID Login</label>
              <input type="text" id="pin-f-nip" required spellcheck="false" data-error="pin-f-nip-err">
              <div id="pin-f-nip-err" class="error-msg">NIP atau ID Login wajib diisi.</div>
            </div>
            <div class="field">
              <label for="pin-f-role">Peran Akses (RBAC)</label>
              <select id="pin-f-role">
                <option value="WALI">WALI (Wali Kelas)</option>
                <option value="GURU_MAPEL">GURU_MAPEL (Guru Mapel)</option>
                <option value="KEPSEK">KEPSEK (Kepala Sekolah)</option>
                <option value="ADMIN">ADMIN (Operator)</option>
              </select>
            </div>
          </div>
          <div class="field">
            <label for="pin-f-secret">PIN Baru (Minimal 4 Karakter)</label>
            <input type="text" id="pin-f-secret" required minlength="4" autocomplete="off" spellcheck="false" data-error="pin-f-secret-err" placeholder="Contoh: 246810">
            <span class="field-hint">PIN disimpan di pn_auth menggunakan hash SHA-256 + salt unik.</span>
            <div id="pin-f-secret-err" class="error-msg">PIN wajib diisi minimal 4 karakter.</div>
          </div>
        </div>
        <div class="carbon-dialog-foot">
          <button type="button" class="btn btn-ghost btn-close-pin">Batal</button>
          <button type="submit" id="pin-save-btn" class="btn btn-primary">Simpan PIN</button>
        </div>
      </form>
    </dialog>

    <dialog id="bulk-pin-dialog" class="carbon-dialog" closedby="any" aria-labelledby="bulk-pin-title">
      <div class="carbon-dialog-head">
        <h1 id="bulk-pin-title">Buat PIN / Password Massal</h1>
        <button type="button" class="btn btn-ghost btn-sm btn-close-bulk-pin" aria-label="Tutup dialog">${iconSvg('close')}</button>
      </div>
      <form id="bulk-pin-form" novalidate>
        <div class="carbon-dialog-body">
          <div id="bulk-pin-err"></div>
          <div id="bulk-pin-info" class="notice-banner is-info" style="margin-bottom:12px;"></div>
          <div class="field">
            <label for="bulk-pin-scope">Sasaran Akun</label>
            <select id="bulk-pin-scope">
              <option value="BELUM_ADA_PIN">Hanya akun yang BELUM punya PIN (Disarankan)</option>
              <option value="SEMUA_NON_ADMIN">Semua akun Guru &amp; Kepsek (kecuali Admin)</option>
            </select>
          </div>
          <div class="field">
            <label for="bulk-pin-mode">Pola PIN / Password Awal</label>
            <select id="bulk-pin-mode">
              <option value="NIP_LAST6">6 digit terakhir NIP / ID Login masing-masing</option>
              <option value="CUSTOM">PIN / Password seragam (tentukan sendiri)</option>
            </select>
          </div>
          <div class="field" id="bulk-pin-custom-wrap" hidden>
            <label for="bulk-pin-custom">PIN / Password Seragam (minimal 4 karakter)</label>
            <input type="text" id="bulk-pin-custom" placeholder="Contoh: 123456" autocomplete="off">
            <span class="field-hint">Semua akun sasaran akan memakai PIN awal ini dan disimpan terenkripsi SHA-256 + salt unik.</span>
          </div>
        </div>
        <div class="carbon-dialog-foot">
          <button type="button" class="btn btn-ghost btn-close-bulk-pin">Batal</button>
          <button type="submit" id="bulk-pin-save-btn" class="btn btn-primary">Terapkan PIN Massal</button>
        </div>
      </form>
    </dialog>

    <dialog id="override-dialog" class="carbon-dialog" closedby="any" aria-labelledby="ov-dialog-title">
      <div class="carbon-dialog-head">
        <h1 id="ov-dialog-title">Override Data Siswa Non-Dapodik</h1>
        <button type="button" class="btn btn-ghost btn-sm btn-close-ov" aria-label="Tutup dialog">${iconSvg('close')}</button>
      </div>
      <form id="override-form" novalidate>
        <div class="carbon-dialog-body">
          <div id="ov-dialog-err"></div>
          <input type="hidden" id="ov-f-kunci">
          <div class="split-2col">
            <div class="field">
              <label for="ov-f-nama">Nama Siswa</label>
              <input type="text" id="ov-f-nama" required>
            </div>
            <div class="field">
              <label for="ov-f-nisn">NISN (10 Digit)</label>
              <input type="text" id="ov-f-nisn" inputmode="numeric" placeholder="Contoh: 0123456789">
            </div>
          </div>
          <div class="split-2col">
            <div class="field">
              <label for="ov-f-kelas">Penempatan Rombel / Kelas Baku</label>
              <select id="ov-f-kelas">
                <option value="">Ikuti Surat Masuk</option>
                ${(bootstrap.allKelasList || []).map(k => `<option value="${escapeHtml(k)}">${escapeHtml(k)}</option>`).join('')}
              </select>
            </div>
            <div class="field">
              <label for="ov-f-nis">NIS Sementara (Opsional)</label>
              <input type="text" id="ov-f-nis" placeholder="Nomor induk sementara">
            </div>
          </div>
          <div class="split-2col">
            <div class="field">
              <label for="ov-f-jk">Override Jenis Kelamin</label>
              <select id="ov-f-jk">
                <option value="">Ikuti Surat Masuk</option>
                <option value="L">L (Laki-laki)</option>
                <option value="P">P (Perempuan)</option>
              </select>
            </div>
            <div class="field">
              <label for="ov-f-aksi">Aksi Operator</label>
              <select id="ov-f-aksi">
                <option value="">NORMAL (Ikuti aturan rekonsiliasi)</option>
                <option value="AKTIFKAN">AKTIFKAN (Paksa aktif di roster)</option>
                <option value="ARSIPKAN">ARSIPKAN (Sembunyikan dari roster)</option>
              </select>
            </div>
          </div>
          <div class="field">
            <label for="ov-f-catatan">Catatan Operator</label>
            <input type="text" id="ov-f-catatan" placeholder="Contoh: Menunggu sinkronisasi Dapodik tarik siswa">
          </div>
        </div>
        <div class="carbon-dialog-foot">
          <button type="button" class="btn btn-ghost btn-close-ov">Batal</button>
          <button type="submit" id="ov-save-btn" class="btn btn-primary">Simpan Override</button>
        </div>
      </form>
    </dialog>
  `;

  const bannerSlot = container.querySelector('#op-banner-slot');
  const panelSlot = container.querySelector('#op-tabpanel');
  const tabBtns = Array.from(container.querySelectorAll('.carbon-tab'));

  const pinDialog = container.querySelector('#pin-dialog');
  const pinForm = container.querySelector('#pin-form');
  const bulkPinDialog = container.querySelector('#bulk-pin-dialog');
  const bulkPinForm = container.querySelector('#bulk-pin-form');
  const ovDialog = container.querySelector('#override-dialog');
  const ovForm = container.querySelector('#override-form');

  function showBanner(msg, type = 'is-success') {
    bannerMsg = msg;
    bannerType = type;
    bannerSlot.innerHTML = bannerMsg
      ? `<div class="notice-banner ${bannerType}">${escapeHtml(bannerMsg)}</div>`
      : '';
    if (msg) announcePolite(msg);
  }

  function renderConfigTab() {
    const cfg = appState.bootstrap.config || {};
    const kopUrl = String(cfg.kop_surat_data_url || '').trim();
    panelSlot.innerHTML = `
      <section class="panel" style="margin-bottom:20px;">
        <div class="section-head">
          <div>
            <h2 class="section-title">KOP Surat Sekolah (Otomatis di Setiap Cetak)</h2>
            <p class="section-desc">Unggah gambar KOP Surat (PNG/JPG). KOP ini otomatis tampil di bagian atas semua dokumen cetak A4.</p>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <label class="btn btn-primary btn-sm" style="margin:0;cursor:pointer;">
              <span>Upload Gambar KOP</span>
              <input type="file" id="op-kop-input" accept="image/png,image/jpeg,image/webp" style="display:none;">
            </label>
            ${kopUrl ? `<button type="button" id="op-kop-del-btn" class="btn btn-danger btn-sm">Hapus KOP</button>` : ''}
          </div>
        </div>
        <div style="margin-top:12px;">
          ${kopUrl
            ? `<div style="border:1px solid var(--hairline);border-radius:var(--radius-md);padding:10px;background:#ffffff;text-align:center;">
                 <img src="${kopUrl}" alt="Pratinjau KOP Surat" style="max-width:100%;max-height:140px;object-fit:contain;">
               </div>`
            : `<div style="font-size:0.8125rem;color:var(--ink-muted);padding:12px;border:1px dashed var(--hairline-strong);border-radius:var(--radius-md);">Belum ada gambar KOP Surat. Dokumen cetak akan memakai kop teks bawaan.</div>`}
        </div>
      </section>

      <form id="op-config-form" class="panel">
        <div class="section-head">
          <div>
            <h2 class="section-title">Identitas &amp; Pengaturan Sekolah</h2>
          </div>
        </div>
        <div class="split-2col" style="margin-top:16px;">
          ${CONFIG_FIELDS.map(f => {
            const val = f.key === 'semester_aktif'
              ? (cfg.semester_aktif_sekolah || cfg.semester_aktif || 'I')
              : (f.key === 'tahun_pelajaran'
                ? (cfg.tahun_pelajaran_sekolah || cfg.tahun_pelajaran || '2026/2027')
                : (cfg[f.key] ?? ''));
            if (f.type === 'select') {
              return `
                <div class="field">
                  <label for="cfg-${f.key}">${escapeHtml(f.label)}</label>
                  <select id="cfg-${f.key}" name="${f.key}">
                    ${f.options.map(opt => `<option value="${opt}" ${String(val).toUpperCase() === opt ? 'selected' : ''}>${opt}</option>`).join('')}
                  </select>
                </div>
              `;
            }
            return `
              <div class="field">
                <label for="cfg-${f.key}">${escapeHtml(f.label)}</label>
                <input type="${f.type}" id="cfg-${f.key}" name="${f.key}" value="${escapeHtml(val)}">
              </div>
            `;
          }).join('')}
        </div>
        <p class="section-desc" style="margin-top:12px;">Saat mengganti Tahun Pelajaran, daftar siswa tahun sebelumnya otomatis diarsipkan agar nilai, absensi, dan siswa lulus tetap dapat dibuka melalui pemilih periode di bilah atas.</p>
        <div style="margin-top:16px;display:flex;justify-content:flex-end;">
          <button type="submit" id="cfg-submit-btn" class="btn btn-primary">Simpan Konfigurasi</button>
        </div>
      </form>
    `;

    panelSlot.querySelector('#op-kop-input')?.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        const dataUrl = await resizeKopImageToDataUrl(file);
        const updatedCfg = await callApi('saveConfigBatch', {
          updates: [{ key: 'kop_surat_data_url', value: dataUrl }]
        });
        appState.bootstrap.config = updatedCfg;
        setGlobalKopSurat(updatedCfg.kop_surat_data_url || '');
        showBanner('KOP Surat berhasil diunggah dan aktif untuk seluruh dokumen cetak.', 'is-success');
        renderConfigTab();
      } catch (err) {
        showBanner('Gagal mengunggah KOP Surat: ' + err.message, 'is-error');
      } finally {
        e.target.value = '';
      }
    });

    panelSlot.querySelector('#op-kop-del-btn')?.addEventListener('click', async () => {
      try {
        const updatedCfg = await callApi('saveConfigBatch', {
          updates: [{ key: 'kop_surat_data_url', value: '' }]
        });
        appState.bootstrap.config = updatedCfg;
        setGlobalKopSurat('');
        showBanner('KOP Surat telah dihapus.', 'is-success');
        renderConfigTab();
      } catch (err) {
        showBanner('Gagal menghapus KOP Surat: ' + err.message, 'is-error');
      }
    });

    const cfgForm = panelSlot.querySelector('#op-config-form');
    const cfgBtn = panelSlot.querySelector('#cfg-submit-btn');
    cfgForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      cfgBtn.disabled = true;
      cfgBtn.textContent = 'Menyimpan...';
      try {
        const updates = CONFIG_FIELDS.map(f => ({
          key: f.key,
          value: cfgForm.elements[f.key].value.trim()
        }));
        const updatedCfg = await callApi('saveConfigBatch', { updates });
        const newSchoolTp = String(updatedCfg.tahun_pelajaran || '2026/2027').trim();
        const newSchoolSem = String(updatedCfg.semester_aktif || 'I').toUpperCase() === 'II' ? 'II' : 'I';
        updatedCfg.tahun_pelajaran_sekolah = newSchoolTp;
        updatedCfg.semester_aktif_sekolah = newSchoolSem;
        appState.activeSchoolTp = newSchoolTp;
        appState.viewTp = newSchoolTp;
        appState.activeSchoolSemester = newSchoolSem;
        appState.viewSemester = newSchoolSem;
        appState.bootstrap.config = updatedCfg;
        if (Array.isArray(appState.bootstrap.tahunPelajaranList) && !appState.bootstrap.tahunPelajaranList.includes(newSchoolTp)) {
          appState.bootstrap.tahunPelajaranList.unshift(newSchoolTp);
        }
        showBanner('Konfigurasi sekolah berhasil diperbarui. Arsip tahun sebelumnya tersimpan otomatis.', 'is-success');
      } catch (err) {
        showBanner('Gagal menyimpan konfigurasi: ' + err.message, 'is-error');
      } finally {
        cfgBtn.disabled = false;
        cfgBtn.textContent = 'Simpan Konfigurasi';
      }
    });
  }

  function openPinModal(item) {
    container.querySelector('#pin-dialog-err').innerHTML = '';
    const fNama = container.querySelector('#pin-f-nama');
    const fNip = container.querySelector('#pin-f-nip');
    const fRole = container.querySelector('#pin-f-role');
    const fSecret = container.querySelector('#pin-f-secret');

    fNama.value = item ? item.nama : 'Akun Khusus Baru';
    fNip.value = item ? item.loginId : '';
    fNip.readOnly = Boolean(item);
    fRole.value = item && item.role ? item.role : 'GURU_MAPEL';
    fSecret.value = '';
    openModal(pinDialog);
  }

  function renderAuthTable() {
    if (activeTab !== 'auth' || !akunList) return;
    const q = akunSearch.trim().toLowerCase();
    const filtered = akunList.filter((a) => {
      if (!q) return true;
      return (
        String(a.nama || '').toLowerCase().includes(q) ||
        String(a.loginId || '').toLowerCase().includes(q) ||
        String(a.nip || '').toLowerCase().includes(q) ||
        String(a.jabatan || '').toLowerCase().includes(q)
      );
    });

    const tableBox = panelSlot.querySelector('#op-auth-table-box');
    if (!tableBox) return;

    if (filtered.length === 0) {
      tableBox.innerHTML = `
        <div class="state-box">
          <div class="state-box-title">Tidak ada akun guru yang cocok</div>
          <p class="state-box-desc">Ubah kata kunci pencarian atau periksa data aktif pada tab db_gtk.</p>
        </div>
      `;
      return;
    }

    tableBox.innerHTML = `
      <div tabindex="0" role="region" aria-label="Tabel manajemen akun dan PIN guru" class="table-wrapper">
        <table class="data-table">
          <thead>
            <tr>
              <th scope="col" class="sticky-corner">Nama GTK</th>
              <th scope="col">ID Login / NIP</th>
              <th scope="col">Penugasan db_gtk</th>
              <th scope="col">Role RBAC</th>
              <th scope="col">Status PIN</th>
              <th scope="col">Tindakan</th>
            </tr>
          </thead>
          <tbody>
            ${filtered.map((a, idx) => `
              <tr>
                <th scope="row">
                  <div>${escapeHtml(a.nama)}</div>
                  <div style="font-weight:400;font-size:0.75rem;color:var(--ink-muted);">${escapeHtml(a.jabatan)}</div>
                </th>
                <td class="mono">${escapeHtml(a.loginId)}</td>
                <td style="font-size:0.8125rem;">
                  <div><strong>Kelas:</strong> ${escapeHtml((a.kelas || []).join(', ') || '-')}</div>
                  <div style="color:var(--ink-muted);"><strong>Mapel:</strong> ${escapeHtml((a.mapel || []).join('; ') || '-')}</div>
                </td>
                <td><span class="tag tag-info">${escapeHtml(formatRoleLabel(a.role))}</span></td>
                <td>
                  ${a.hasPin
                    ? (a.aktif ? '<span class="tag tag-ok">PIN Aktif</span>' : '<span class="tag tag-err">Nonaktif</span>')
                    : '<span class="tag tag-warn">Belum Ada PIN</span>'}
                </td>
                <td>
                  <div style="display:flex;gap:6px;flex-wrap:wrap;">
                    <button type="button" class="btn btn-primary btn-sm btn-set-pin" data-idx="${idx}">
                      ${a.hasPin ? 'Reset PIN' : 'Buat PIN'}
                    </button>
                    ${a.hasPin ? `
                      <button type="button" class="btn btn-ghost btn-sm btn-toggle-auth" data-id="${escapeHtml(a.loginId)}" data-next="${a.aktif ? 'TIDAK' : 'YA'}">
                        ${a.aktif ? 'Nonaktifkan' : 'Aktifkan'}
                      </button>
                    ` : ''}
                  </div>
                </td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    `;

    tableBox.querySelectorAll('.btn-set-pin').forEach((btn) => {
      btn.addEventListener('click', () => {
        const item = filtered[Number(btn.dataset.idx)];
        openPinModal(item);
      });
    });

    tableBox.querySelectorAll('.btn-toggle-auth').forEach((btn) => {
      btn.addEventListener('click', async () => {
        btn.disabled = true;
        try {
          await callApi('toggleStatusAkunAuth', {
            nip: btn.dataset.id,
            aktif: btn.dataset.next
          });
          showBanner(`Status akun ${btn.dataset.id} diperbarui.`, 'is-success');
          await loadAuthTab(true);
        } catch (err) {
          showBanner(err.message, 'is-error');
          btn.disabled = false;
        }
      });
    });
  }

  async function loadAuthTab(force = false) {
    panelSlot.innerHTML = `
      <div class="toolbar-row">
        <div class="field">
          <label for="op-auth-search">Cari Nama Guru, NIP, atau Jabatan</label>
          <input type="search" id="op-auth-search" value="${escapeHtml(akunSearch)}" placeholder="Ketik nama guru atau NIP">
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button type="button" id="op-bulk-pin-btn" class="btn btn-primary">
            ${iconSvg('settings')}
            <span>Buat PIN Massal</span>
          </button>
          <button type="button" id="op-add-custom-acc" class="btn btn-tertiary">
            ${iconSvg('plus')}
            <span>Akun Khusus Non-GTK</span>
          </button>
        </div>
      </div>
      <div id="op-auth-table-box">
        <div class="state-box" aria-busy="true">
          <div class="state-box-title">Memuat daftar guru (whitelist db_gtk) &amp; status PIN...</div>
        </div>
      </div>
    `;

    panelSlot.querySelector('#op-auth-search').addEventListener('input', (e) => {
      akunSearch = e.target.value;
      renderAuthTable();
    });

    panelSlot.querySelector('#op-add-custom-acc').addEventListener('click', () => openPinModal(null));
    panelSlot.querySelector('#op-bulk-pin-btn').addEventListener('click', () => {
      const list = Array.isArray(akunList) ? akunList : [];
      const nonAdmin = list.filter(a => String(a.role || '').toUpperCase() !== 'ADMIN');
      const belumAdaPin = nonAdmin.filter(a => !a.hasPin);
      container.querySelector('#bulk-pin-err').innerHTML = '';
      container.querySelector('#bulk-pin-info').innerHTML = `<div>Terdapat <strong>${belumAdaPin.length} akun</strong> belum memiliki PIN dari total <strong>${nonAdmin.length} akun</strong> non-Admin. Akun Admin tidak pernah diubah.</div>`;
      container.querySelector('#bulk-pin-scope').value = 'BELUM_ADA_PIN';
      container.querySelector('#bulk-pin-mode').value = 'NIP_LAST6';
      container.querySelector('#bulk-pin-custom').value = '';
      container.querySelector('#bulk-pin-custom-wrap').hidden = true;
      openModal(bulkPinDialog);
    });

    if (!akunList || force) {
      try {
        akunList = await callApi('getDaftarAkunAuth');
      } catch (err) {
        if (activeTab !== 'auth') return;
        panelSlot.querySelector('#op-auth-table-box').innerHTML = `
          <div class="state-box">
            <div class="state-box-title" style="color:var(--status-err-fg);">Gagal memuat akun guru</div>
            <p class="state-box-desc">${escapeHtml(err.message)}</p>
          </div>
        `;
        return;
      }
    }
    renderAuthTable();
  }

  function renderMapelTab() {
    const allKelas = bootstrap.allKelasList || [];
    panelSlot.innerHTML = `
      <section class="panel-muted" style="margin-bottom:24px;">
        <div class="section-head">
          <div>
            <h2 class="section-title">Kunci / Buka Kunci Periode Penilaian (PTS &amp; SAS)</h2>
            <p class="section-desc">Saat periode dikunci, guru tidak dapat mengubah nilai harian, TP, atau ujian hingga dibuka kembali oleh Operator.</p>
          </div>
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:12px;align-items:flex-end;margin-top:12px;">
          <div class="field" style="min-width:200px;">
            <label for="lock-kelas-sel">Target Kelas</label>
            <select id="lock-kelas-sel" style="background:var(--canvas);">
              <option value="">Seluruh Kelas</option>
              ${allKelas.map(k => `<option value="${escapeHtml(k)}">${escapeHtml(k)}</option>`).join('')}
            </select>
          </div>
          <button type="button" id="btn-lock-all" class="btn btn-secondary">
            ${iconSvg('lock')}
            <span>Kunci Periode</span>
          </button>
          <button type="button" id="btn-unlock-all" class="btn btn-tertiary">
            <span>Buka Kunci Periode</span>
          </button>
        </div>
      </section>

      <section class="panel">
        <div class="section-head">
          <div>
            <h2 class="section-title">Pemetaan Mata Pelajaran Rapor PTS &amp; e-Rapor (pn_mapel_meta)</h2>
            <p class="section-desc">Kelompok Mapel Wajib, Mapel Pilihan (mis. Koding dan Kecerdasan Artifisial / KKA), dan Muatan Lokal.</p>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            ${!mapelDraft.some(m => String(m.kode_nilai_akademik || '').toUpperCase() === 'KKA' || String(m.mapel_db_gtk || '').toUpperCase().includes('KODING')) ? `
              <button type="button" id="btn-add-kka-row" class="btn btn-tertiary btn-sm">
                ${iconSvg('plus')}
                <span>Tambah Mapel KKA (Pilihan)</span>
              </button>
            ` : ''}
            <button type="button" id="btn-add-mapel-row" class="btn btn-ghost btn-sm">
              ${iconSvg('plus')}
              <span>Tambah Baris</span>
            </button>
            <button type="button" id="btn-save-mapel" class="btn btn-primary btn-sm">Simpan Metadata Mapel</button>
          </div>
        </div>

        <div tabindex="0" role="region" aria-label="Tabel pemetaan mata pelajaran" class="table-wrapper" style="margin-top:12px;">
          <table class="data-table">
            <thead>
              <tr>
                <th scope="col">ID</th>
                <th scope="col">Nama di db_gtk</th>
                <th scope="col" class="sticky-corner">Nama Cetak Rapor PTS</th>
                <th scope="col">Kode Akademik</th>
                <th scope="col">Kategori</th>
                <th scope="col">Urut</th>
                <th scope="col">Kode D2 e-Rapor</th>
                <th scope="col">KKTP</th>
                <th scope="col" style="min-width:190px;">Berlaku di Kelas (1-6)</th>
              </tr>
            </thead>
            <tbody id="mapel-edit-tbody">
              ${mapelDraft.map((m, idx) => {
                const activeGrades = Array.isArray(m.tingkat_berlaku) ? m.tingkat_berlaku.map(Number) : getDefaultTingkatMapel(m);
                return `
                <tr data-row="${idx}">
                  <td><input type="text" data-col="id_mapel" value="${escapeHtml(m.id_mapel)}" style="min-width:68px;"></td>
                  <td><input type="text" data-col="mapel_db_gtk" value="${escapeHtml(m.mapel_db_gtk)}" style="min-width:185px;"></td>
                  <th scope="row"><input type="text" data-col="nama_cetak_pts" value="${escapeHtml(m.nama_cetak_pts)}" style="min-width:185px;"></th>
                  <td><input type="text" data-col="kode_nilai_akademik" value="${escapeHtml(m.kode_nilai_akademik)}" style="min-width:82px;"></td>
                  <td>
                    <select data-col="kategori_pts" style="min-width:118px;">
                      <option value="WAJIB" ${String(m.kategori_pts).toUpperCase() === 'WAJIB' ? 'selected' : ''}>WAJIB</option>
                      <option value="PILIHAN" ${String(m.kategori_pts).toUpperCase() === 'PILIHAN' ? 'selected' : ''}>Mapel Pilihan</option>
                      <option value="MULOK" ${String(m.kategori_pts).toUpperCase() === 'MULOK' ? 'selected' : ''}>MULOK</option>
                    </select>
                  </td>
                  <td><input type="number" data-col="urutan_pts" value="${Number(m.urutan_pts || idx + 1)}" style="width:66px;"></td>
                  <td><input type="text" data-col="kode_mapel_d2" value="${escapeHtml(m.kode_mapel_d2 || '')}" style="min-width:96px;"></td>
                  <td><input type="number" data-col="kktp_min" value="${Number(m.kktp_min || 70)}" style="width:68px;"></td>
                  <td>
                    <div style="display:flex;gap:6px;flex-wrap:nowrap;align-items:center;">
                      ${[1, 2, 3, 4, 5, 6].map(g => `
                        <label style="display:inline-flex;align-items:center;gap:3px;font-size:0.78rem;cursor:pointer;margin:0;">
                          <input type="checkbox" class="mapel-tingkat-cb" data-tingkat="${g}" ${activeGrades.includes(g) ? 'checked' : ''} style="width:15px;height:15px;min-width:15px;min-height:15px;margin:0;">
                          <span>${g}</span>
                        </label>
                      `).join('')}
                    </div>
                  </td>
                </tr>
              `;
              }).join('')}
            </tbody>
          </table>
        </div>
      </section>
    `;

    const syncDraftFromDom = () => {
      const trs = Array.from(panelSlot.querySelectorAll('#mapel-edit-tbody tr'));
      mapelDraft = trs.map((tr, i) => {
        const prev = mapelDraft[i] || { metode_hitung_default: 'RATA_RATA' };
        const obj = { ...prev };
        tr.querySelectorAll('[data-col]').forEach((inp) => {
          obj[inp.dataset.col] = inp.value.trim();
        });
        const checkedGrades = Array.from(tr.querySelectorAll('.mapel-tingkat-cb:checked'))
          .map(cb => Number(cb.dataset.tingkat))
          .filter(n => Number.isInteger(n) && n >= 1 && n <= 6);
        obj.tingkat_berlaku = checkedGrades;
        return obj;
      });
    };

    panelSlot.querySelector('#btn-add-kka-row')?.addEventListener('click', () => {
      syncDraftFromDom();
      const nextNum = String(mapelDraft.length + 1).padStart(2, '0');
      mapelDraft.push({
        id_mapel: 'M' + nextNum,
        mapel_db_gtk: 'Koding dan Kecerdasan Artifisial',
        nama_cetak_pts: 'Koding dan Kecerdasan Artifisial (KKA)',
        kode_nilai_akademik: 'KKA',
        kategori_pts: 'PILIHAN',
        urutan_pts: mapelDraft.length + 1,
        kode_mapel_d2: 'KKA',
        metode_hitung_default: 'RATA_RATA',
        kktp_min: 70
      });
      renderMapelTab();
      showBanner('Baris Koding dan Kecerdasan Artifisial (KKA) ditambahkan ke daftar. Klik "Simpan Metadata Mapel" untuk mengaktifkan di Penilaian & ATP.', 'is-info');
    });

    panelSlot.querySelector('#btn-add-mapel-row').addEventListener('click', () => {
      syncDraftFromDom();
      const nextNum = String(mapelDraft.length + 1).padStart(2, '0');
      mapelDraft.push({
        id_mapel: 'M' + nextNum,
        mapel_db_gtk: '',
        nama_cetak_pts: '',
        kode_nilai_akademik: '',
        kategori_pts: 'MULOK',
        urutan_pts: mapelDraft.length + 1,
        kode_mapel_d2: '',
        metode_hitung_default: 'RATA_RATA',
        kktp_min: 70
      });
      renderMapelTab();
    });

    panelSlot.querySelector('#btn-save-mapel').addEventListener('click', async (e) => {
      syncDraftFromDom();
      const btn = e.currentTarget;
      btn.disabled = true;
      btn.textContent = 'Menyimpan...';
      try {
        const saved = await callApi('saveMapelMetaBatch', { items: mapelDraft });
        mapelDraft = saved.map(m => ({ ...m }));
        appState.bootstrap.mapelMeta = saved;
        showBanner('Metadata mata pelajaran berhasil disimpan.', 'is-success');
        renderMapelTab();
      } catch (err) {
        showBanner(err.message, 'is-error');
      } finally {
        btn.disabled = false;
        btn.textContent = 'Simpan Metadata Mapel';
      }
    });

    const handleLockAction = async (dikunci) => {
      const kls = panelSlot.querySelector('#lock-kelas-sel').value;
      try {
        const res = await callApi('setKunciPeriodeAdmin', {
          kelas: kls,
          dikunci: dikunci ? 'YA' : 'TIDAK'
        });
        showBanner(
          `Periode penilaian ${kls || 'seluruh kelas'} berhasil ${dikunci ? 'dikunci' : 'dibuka'} (${res.totalUpdated} kombinasi kelas-mapel).`,
          'is-success'
        );
      } catch (err) {
        showBanner(err.message, 'is-error');
      }
    };

    panelSlot.querySelector('#btn-lock-all').addEventListener('click', () => handleLockAction(true));
    panelSlot.querySelector('#btn-unlock-all').addEventListener('click', () => handleLockAction(false));
  }

  function openOverrideModal(s) {
    container.querySelector('#ov-dialog-err').innerHTML = '';
    container.querySelector('#ov-f-kunci').value = s.kunci || s.kunciSiswa || '';
    container.querySelector('#ov-f-nama').value = s.nama || s.namaOverride || '';
    container.querySelector('#ov-f-nisn').value = s.nisn || s.nisnOverride || '';
    container.querySelector('#ov-f-kelas').value = s.kelas || s.kelasOverride || '';
    container.querySelector('#ov-f-nis').value = s.nis || s.nisSementara || '';
    container.querySelector('#ov-f-jk').value = s.jk || s.jkOverride || '';
    container.querySelector('#ov-f-aksi').value = s.aksiOperator || '';
    container.querySelector('#ov-f-catatan').value = s.catatanOperator || s.catatan || '';
    openModal(ovDialog);
  }

  async function loadMutasiTab() {
    panelSlot.innerHTML = `
      <div class="state-box" aria-busy="true">
        <div class="state-box-title">Memuat data rekonsiliasi mutasi &amp; override non-Dapodik...</div>
      </div>
    `;
    try {
      mutasiData = await callApi('getRekonsiliasiMutasi');
      if (activeTab !== 'mutasi') return;
      const belum = mutasiData.belumDapodik || [];
      const arsip = mutasiData.diarsipkan || [];
      const perluUpdate = mutasiData.perluUpdateDapodik || [];

      panelSlot.innerHTML = `
        <div class="section-block">
          <div class="section-head">
            <div>
              <h2 class="section-title">Siswa Masuk Belum Terdaftar di db_siswa (${belum.length})</h2>
              <p class="section-desc">Gunakan tombol Kelola Override untuk menetapkan rombel spesifik, NIS sementara, atau mengarsipkan baris.</p>
            </div>
          </div>
          ${belum.length === 0 ? `
            <div class="state-box">
              <div class="state-box-title">Tidak ada siswa non-Dapodik aktif</div>
              <p class="state-box-desc">Seluruh siswa masuk berstatus diterima sudah masuk ke tab db_siswa.</p>
            </div>
          ` : `
            <div tabindex="0" role="region" aria-label="Tabel siswa belum Dapodik" class="table-wrapper">
              <table class="data-table">
                <thead>
                  <tr>
                    <th scope="col">Nama Siswa</th>
                    <th scope="col">NISN</th>
                    <th scope="col">Kelas</th>
                    <th scope="col">JK</th>
                    <th scope="col">Tgl Masuk &amp; Asal</th>
                    <th scope="col">Catatan</th>
                    <th scope="col">Tindakan</th>
                  </tr>
                </thead>
                <tbody>
                  ${belum.map((s, i) => `
                    <tr>
                      <th scope="row">${escapeHtml(s.nama)}</th>
                      <td class="mono">${escapeHtml(s.nisn || '-')}</td>
                      <td>${escapeHtml(s.kelas || 'Belum diatur')}</td>
                      <td>${escapeHtml(s.jk || '-')}</td>
                      <td>${escapeHtml(s.tglMasuk || '-')} ${s.sekolahAsal ? '(' + escapeHtml(s.sekolahAsal) + ')' : ''}</td>
                      <td>${escapeHtml(s.catatanOperator || '-')}</td>
                      <td>
                        <button type="button" class="btn btn-primary btn-sm btn-ov-belum" data-idx="${i}">Kelola Override</button>
                      </td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            </div>
          `}
        </div>

        <div class="split-2col">
          <div class="panel">
            <h3 class="section-title" style="margin-bottom:8px;">Siswa Keluar Masih di db_siswa (${perluUpdate.length})</h3>
            <p class="section-desc" style="margin-bottom:12px;">Siswa ini sudah berstatus PINDAH_KELUAR di aplikasi; silakan mutasikan pada Dapodik &amp; perbarui db_siswa.</p>
            ${perluUpdate.length === 0
              ? `<div style="font-size:0.8125rem;color:var(--ink-subtle);">Tidak ada siswa keluar yang tertinggal di db_siswa.</div>`
              : `<ul style="padding-left:18px;margin:0;font-size:0.875rem;">
                  ${perluUpdate.map(s => `<li><strong>${escapeHtml(s.nama)}</strong> (${escapeHtml(s.kelas)}) | Tgl Keluar: ${escapeHtml(s.tglKeluar || '-')}</li>`).join('')}
                </ul>`}
          </div>

          <div class="panel">
            <h3 class="section-title" style="margin-bottom:8px;">Baris Masuk Diarsipkan Operator (${arsip.length})</h3>
            <p class="section-desc" style="margin-bottom:12px;">Siswa masuk yang disembunyikan dari roster melalui aksi ARSIPKAN.</p>
            ${arsip.length === 0
              ? `<div style="font-size:0.8125rem;color:var(--ink-subtle);">Tidak ada data diarsipkan.</div>`
              : `<div style="display:flex;flex-direction:column;gap:8px;">
                  ${arsip.map((s, idx) => `
                    <div style="display:flex;justify-content:space-between;align-items:center;padding:8px;background:var(--surface-1);border:1px solid var(--hairline);">
                      <span style="font-size:0.8125rem;"><strong>${escapeHtml(s.nama)}</strong> (${escapeHtml(s.kelas || '-')})</span>
                      <button type="button" class="btn btn-ghost btn-sm btn-ov-arsip" data-idx="${idx}">Pulihkan</button>
                    </div>
                  `).join('')}
                </div>`}
          </div>
        </div>
      `;

      panelSlot.querySelectorAll('.btn-ov-belum').forEach((btn) => {
        btn.addEventListener('click', () => openOverrideModal(belum[Number(btn.dataset.idx)]));
      });
      panelSlot.querySelectorAll('.btn-ov-arsip').forEach((btn) => {
        btn.addEventListener('click', () => openOverrideModal(arsip[Number(btn.dataset.idx)]));
      });
    } catch (err) {
      if (activeTab !== 'mutasi') return;
      panelSlot.innerHTML = `
        <div class="state-box">
          <div class="state-box-title" style="color:var(--status-err-fg);">Gagal memuat data rekonsiliasi</div>
          <p class="state-box-desc">${escapeHtml(err.message)}</p>
        </div>
      `;
    }
  }

  function migrationTables({ summary, errors = [], saved }) {
    const counts = summary.length ? `
      <div class="table-wrapper" style="margin-bottom:16px;" tabindex="0" role="region" aria-label="Jumlah baris per tabel">
        <table class="data-table" aria-label="${saved ? 'Hasil migrasi' : 'Pratinjau migrasi'}">
          <thead><tr>
            <th scope="col">Tabel</th><th scope="col">Sumber</th><th scope="col">Baru</th>
            <th scope="col">Pembaruan</th><th scope="col">Identik</th><th scope="col">Konflik</th>
          </tr></thead>
          <tbody>${summary.map(item => `
            <tr><th scope="row">${escapeHtml(item.table)}</th>
              ${[item.source, item.insert, item.updated, item.skip, item.conflict].map(n => `<td>${n.toLocaleString('id-ID')}</td>`).join('')}
            </tr>`).join('')}</tbody>
        </table>
      </div>` : '';
    if (!errors.length) return counts;
    return `${counts}
      <div class="table-wrapper" tabindex="0" role="region" aria-label="Masalah pada data sumber">
        <table class="data-table" aria-label="Kesalahan validasi migrasi">
          <thead><tr><th scope="col">Tabel</th><th scope="col">Baris</th><th scope="col">Masalah</th></tr></thead>
          <tbody>${errors.map(item => `
            <tr><th scope="row">${escapeHtml(item.table)}</th><td>${item.row || 'Seluruh tabel'}</td>
              <td>${escapeHtml(item.message)}</td></tr>`).join('')}</tbody>
        </table>
      </div>`;
  }

  function createTransferPanel(kind) {
    const migration = kind === 'migration';
    const title = migration ? 'Migrasi Data Lama ke Supabase' : 'Sinkronisasi SISFO ke Supabase';
    const description = migration
      ? 'Google Sheets tetap utuh. Migrasi melewati baris identik dan hanya memperbarui setelan awal sekolah atau mata pelajaran yang belum diubah. Akun dan PIN (pn_auth) dikelola terpisah.'
      : 'Sinkronkan data induk siswa, GTK, dan mutasi dari Google Sheets SISFO ke Supabase PostgreSQL. Data di Google Sheets tidak berubah.';
    const panel = document.createElement('section');
    panel.className = 'panel';
    panel.innerHTML = `
      <div class="section-head">
        <div>
          <h2 class="section-title">${title}</h2>
          <p class="section-desc">${description}</p>
        </div>
        <button type="button" id="${kind}-preview" class="btn btn-tertiary">Pratinjau data</button>
      </div>
      <div id="${kind}-counts"></div>
      <div role="status" aria-atomic="true" tabindex="-1"></div>
      <div id="${kind}-actions" hidden>
        <button type="button" class="btn btn-primary">Simpan ke Supabase</button>
      </div>
      <dialog class="carbon-dialog" aria-labelledby="${kind}-title" aria-describedby="${kind}-detail">
        <div class="carbon-dialog-head"><h2 id="${kind}-title">${migration ? 'Simpan data lama ke Supabase?' : 'Simpan salinan data SISFO?'}</h2></div>
        <div class="carbon-dialog-body" id="${kind}-detail">${migration ? '' : 'Supabase akan menerima data siswa, GTK, dan mutasi sesuai pratinjau, bukan hanya jumlah baris. Data di Google Sheets tidak berubah.'}</div>
        <div class="carbon-dialog-foot" style="flex-wrap:wrap;">
          <button type="button" class="btn btn-ghost" autofocus>Batal</button>
          <button type="button" id="${kind}-confirm" class="btn btn-primary">Ya, simpan</button>
        </div>
      </dialog>
    `;
    const preview = panel.querySelector(`#${kind}-preview`);
    const summary = panel.querySelector(`#${kind}-counts`);
    const status = panel.querySelector('[role="status"]');
    const actions = panel.querySelector(`#${kind}-actions`);
    const dialog = panel.querySelector('dialog');
    let confirmation;
    let expiresAt;
    let expiryTimer;

    function notify(message, type = '') {
      status.className = `notice-banner ${type}`;
      status.textContent = message;
    }

    function clearPreview() {
      clearTimeout(expiryTimer);
      confirmation = null;
      if (dialog.open) dialog.close();
      if (actions.contains(document.activeElement)) preview.focus();
      actions.hidden = true;
    }

    function expire() {
      clearPreview();
      summary.replaceChildren();
      notify('Pratinjau kedaluwarsa. Buat pratinjau baru untuk melanjutkan.', 'is-warning');
    }

    async function request(save) {
      if (preview.disabled) return;
      if (save && (!confirmation || Date.now() >= expiresAt)) return expire();
      const proof = confirmation;
      clearPreview();
      preview.disabled = true;
      summary.replaceChildren();
      notify(save ? 'Menyimpan salinan ke Supabase…' : migration ? 'Memeriksa data lama…' : 'Memeriksa data SISFO…');
      status.focus();
      try {
        const data = migration
          ? await callMigration(save ? 'commitMigration' : 'previewMigration', proof)
          : await callSisfo(save ? 'syncSisfo' : 'previewSisfo', proof);
        const groups = { siswa: 'Siswa', gtk: 'GTK', masuk: 'Mutasi masuk', keluar: 'Mutasi keluar' };
        summary.innerHTML = migration ? migrationTables(data) : `
          <div class="table-wrapper" style="margin-bottom:16px;">
            <table class="data-table" aria-label="Jumlah baris SISFO">
              <thead><tr><th scope="col">Data</th><th scope="col">Jumlah baris</th></tr></thead>
              <tbody>${Object.entries(groups).map(([key, label]) => `
                <tr><th scope="row">${label}</th><td>${escapeHtml(data.counts[key].toLocaleString('id-ID'))}</td></tr>
              `).join('')}</tbody>
            </table>
          </div>`;
        preview.textContent = 'Ulangi pratinjau';
        if (migration) {
          if (save) return notify('Migrasi selesai. Data di Google Sheets tetap utuh.', 'is-success');
          if (data.errors.length || data.summary.some(item => item.conflict)) {
            return notify('Migrasi terhenti. Periksa tabel yang bermasalah, lalu ulangi pratinjau. Belum ada data yang disimpan.', 'is-warning');
          }
          const added = data.summary.reduce((sum, item) => sum + item.insert, 0);
          const updated = data.summary.reduce((sum, item) => sum + item.updated, 0);
          if (!added && !updated) return notify('Tidak ada baris yang perlu ditambahkan atau diperbarui.');
          dialog.querySelector('.carbon-dialog-body').textContent = `Supabase akan menerima ${added.toLocaleString('id-ID')} baris baru dan ${updated.toLocaleString('id-ID')} pembaruan setelan awal sesuai pratinjau. Data di Google Sheets tidak berubah.`;
        } else if (save) return notify('Salinan data SISFO tersedia di Supabase.', 'is-success');
        if (data.canSave !== true) return notify('Hanya pratinjau. Server belum mengizinkan penyimpanan.');
        expiresAt = Number(data.confirmation?.split('.')[0]);
        if (!Number.isSafeInteger(expiresAt) || expiresAt <= Date.now()) return expire();
        confirmation = data.confirmation;
        expiryTimer = setTimeout(expire, expiresAt - Date.now());
        const time = new Date(expiresAt).toLocaleTimeString('id-ID', { timeZone: 'Asia/Jakarta' });
        notify(`Pratinjau berlaku hingga pukul ${time} WIB. Belum ada data yang disimpan.`);
        actions.hidden = false;
      } catch (err) {
        preview.textContent = 'Coba pratinjau lagi';
        notify(err.message, 'is-error');
      } finally {
        preview.disabled = false;
      }
    }

    preview.addEventListener('click', () => request(false));
    actions.querySelector('button').addEventListener('click', () => {
      if (!confirmation || Date.now() >= expiresAt) return expire();
      openModal(dialog);
    });
    dialog.querySelector('.btn-ghost').addEventListener('click', () => dialog.close());
    dialog.querySelector(`#${kind}-confirm`).addEventListener('click', () => {
      if (dialog.open) request(true);
    });
    return panel;
  }

  function switchTab(tabName) {
    activeTab = tabName;
    tabBtns.forEach((btn) => {
      const selected = btn.dataset.tab === tabName;
      btn.setAttribute('aria-selected', selected ? 'true' : 'false');
      if (selected) panelSlot.setAttribute('aria-labelledby', btn.id);
    });
    if (tabName === 'config') renderConfigTab();
    else if (tabName === 'auth') loadAuthTab(false);
    else if (tabName === 'mapel') renderMapelTab();
    else if (tabName === 'mutasi') loadMutasiTab();
    else if (tabName === 'kurikulum') renderStrukturKurikulumPanel(panelSlot, { appState, showBanner });
    else if (tabName === 'cp') renderCpCatalogPanel(panelSlot, { appState, showBanner });
    else if (tabName === 'sisfo' || tabName === 'migration') {
      if (!transferPanels.has(tabName)) transferPanels.set(tabName, createTransferPanel(tabName));
      panelSlot.replaceChildren(transferPanels.get(tabName));
    }
  }

  tabBtns.forEach((btn, idx) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
    btn.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        e.preventDefault();
        const dir = e.key === 'ArrowRight' ? 1 : -1;
        const nextBtn = tabBtns[(idx + dir + tabBtns.length) % tabBtns.length];
        nextBtn.focus();
        switchTab(nextBtn.dataset.tab);
      }
    });
  });

  container.querySelectorAll('.btn-close-pin').forEach(b => b.addEventListener('click', () => pinDialog.close()));
  container.querySelectorAll('.btn-close-bulk-pin').forEach(b => b.addEventListener('click', () => bulkPinDialog.close()));
  container.querySelectorAll('.btn-close-ov').forEach(b => b.addEventListener('click', () => ovDialog.close()));

  container.querySelector('#bulk-pin-mode')?.addEventListener('change', (e) => {
    const isCustom = e.target.value === 'CUSTOM';
    container.querySelector('#bulk-pin-custom-wrap').hidden = !isCustom;
  });

  bulkPinForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const errBox = container.querySelector('#bulk-pin-err');
    errBox.innerHTML = '';
    const scope = container.querySelector('#bulk-pin-scope').value;
    const mode = container.querySelector('#bulk-pin-mode').value;
    const customPin = container.querySelector('#bulk-pin-custom').value.trim();

    if (mode === 'CUSTOM' && customPin.length < 4) {
      errBox.innerHTML = '<div class="notice-banner is-error">PIN seragam minimal terdiri dari 4 karakter.</div>';
      container.querySelector('#bulk-pin-custom').focus();
      return;
    }

    if (scope === 'SEMUA_NON_ADMIN') {
      const okReset = await showConfirmDialog({
        title: 'Konfirmasi Reset PIN Massal',
        message: 'Yakin ingin mereset PIN seluruh akun Guru dan Kepala Sekolah?',
        note: 'Akun Admin tetap aman dan tidak akan berubah.',
        confirmText: 'Ya, Reset Semua',
        tone: 'danger'
      });
      if (!okReset.confirmed) return;
    }

    const saveBtn = container.querySelector('#bulk-pin-save-btn');
    saveBtn.disabled = true;
    saveBtn.textContent = 'Memproses...';
    try {
      const res = await callApi('setPinGuruMassal', { scope, mode, customPin });
      bulkPinDialog.close();
      const polaText = mode === 'NIP_LAST6' ? '6 digit terakhir NIP/ID' : 'PIN seragam';
      showBanner(
        res.updatedCount > 0
          ? `PIN massal berhasil dibuat untuk ${res.updatedCount} akun (${polaText}). ${res.skippedCount} akun dilewati.`
          : 'Tidak ada akun yang perlu dibuatkan PIN pada sasaran yang dipilih.',
        res.updatedCount > 0 ? 'is-success' : 'is-info'
      );
      await loadAuthTab(true);
    } catch (err) {
      errBox.innerHTML = `<div class="notice-banner is-error">${escapeHtml(err.message)}</div>`;
    } finally {
      saveBtn.disabled = false;
      saveBtn.textContent = 'Terapkan PIN Massal';
    }
  });

  pinForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!pinForm.checkValidity()) {
      pinForm.querySelector(':invalid')?.focus();
      return;
    }
    const saveBtn = container.querySelector('#pin-save-btn');
    saveBtn.disabled = true;
    saveBtn.textContent = 'Menyimpan...';
    try {
      const nipVal = container.querySelector('#pin-f-nip').value.trim();
      const roleVal = container.querySelector('#pin-f-role').value;
      const pinVal = container.querySelector('#pin-f-secret').value;
      await callApi('setPinGuru', { nip: nipVal, role: roleVal, pin: pinVal, aktif: 'YA' });
      pinDialog.close();
      showBanner(`PIN untuk akun ${nipVal} (${roleVal}) berhasil disimpan.`, 'is-success');
      await loadAuthTab(true);
    } catch (err) {
      container.querySelector('#pin-dialog-err').innerHTML = `<div class="notice-banner is-error">${escapeHtml(err.message)}</div>`;
    } finally {
      saveBtn.disabled = false;
      saveBtn.textContent = 'Simpan PIN';
    }
  });

  ovForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const saveBtn = container.querySelector('#ov-save-btn');
    saveBtn.disabled = true;
    saveBtn.textContent = 'Menyimpan...';
    try {
      const item = {
        kunciSiswa: container.querySelector('#ov-f-kunci').value,
        nama: container.querySelector('#ov-f-nama').value.trim(),
        nisn: container.querySelector('#ov-f-nisn').value.trim(),
        kelasBaku: container.querySelector('#ov-f-kelas').value,
        nisSementara: container.querySelector('#ov-f-nis').value.trim(),
        jkOverride: container.querySelector('#ov-f-jk').value,
        aksiOperator: container.querySelector('#ov-f-aksi').value,
        catatan: container.querySelector('#ov-f-catatan').value.trim()
      };
      await callApi('saveOverrideNonDapodik', { item });
      ovDialog.close();
      showBanner(`Override siswa ${item.nama} berhasil disimpan.`, 'is-success');
      await loadMutasiTab();
    } catch (err) {
      container.querySelector('#ov-dialog-err').innerHTML = `<div class="notice-banner is-error">${escapeHtml(err.message)}</div>`;
    } finally {
      saveBtn.disabled = false;
      saveBtn.textContent = 'Simpan Override';
    }
  });

  container.querySelector('#op-ai-key-btn')?.addEventListener('click', () => {
    openAiSettingsModal({ user });
  });

  container.querySelector('#op-clear-cache-btn').addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    try {
      await callApi('clearAllCache');
      await appState.refreshBootstrap();
      showBanner('Cache server berhasil dibersihkan dan data referensi disegarkan.', 'is-success');
    } catch (err) {
      showBanner(err.message, 'is-error');
    } finally {
      btn.disabled = false;
    }
  });

  switchTab(activeTab);
}
