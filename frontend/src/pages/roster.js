import { callApi } from '../lib/api.js';
import { escapeHtml, iconSvg } from '../lib/ui.js';

const BULAN_OPTIONS = [
  { value: '0', label: 'Roster Aktif Saat Ini (Tanpa Siswa Keluar)' },
  { value: '7', label: 'Juli (Semester I)' },
  { value: '8', label: 'Agustus (Semester I)' },
  { value: '9', label: 'September (Semester I)' },
  { value: '10', label: 'Oktober (Semester I)' },
  { value: '11', label: 'November (Semester I)' },
  { value: '12', label: 'Desember (Semester I)' },
  { value: '1', label: 'Januari (Semester II)' },
  { value: '2', label: 'Februari (Semester II)' },
  { value: '3', label: 'Maret (Semester II)' },
  { value: '4', label: 'April (Semester II)' },
  { value: '5', label: 'Mei (Semester II)' },
  { value: '6', label: 'Juni (Semester II)' }
];

function getTahunDariBulan(tp, bulanNum) {
  const m = String(tp || '2026/2027').match(/(\d{4})/);
  const awal = m ? parseInt(m[1], 10) : new Date().getFullYear();
  if (!bulanNum) return 0;
  return bulanNum >= 7 ? awal : awal + 1;
}

export function renderRosterPage(container, appState) {
  const { bootstrap } = appState;
  const kelasList = bootstrap.kelasList || [];
  const tp = bootstrap.config?.tahun_pelajaran || '2026/2027';

  if (kelasList.length === 0) {
    container.innerHTML = `
      <div class="page-header">
        <div>
          <div class="page-eyebrow">Data Peserta Didik</div>
          <h1 class="page-title">Roster Rekonsiliasi Kelas</h1>
        </div>
      </div>
      <div class="state-box">
        <div class="state-box-title">Belum ada kelas yang terhubung dengan akun Anda</div>
        <p class="state-box-desc">
          Pastikan kolom Kelas (AM) pada tab <code>db_gtk</code> sudah terisi untuk akun Anda, atau hubungi Operator Sekolah untuk menyegarkan cache data.
        </p>
      </div>
    `;
    return;
  }

  let selectedKelas = appState.selectedKelas && kelasList.includes(appState.selectedKelas)
    ? appState.selectedKelas
    : kelasList[0];
  let selectedBulan = 0;
  let searchQuery = '';
  let currentRoster = null;

  container.innerHTML = `
    <div class="page-header">
      <div>
        <div class="page-eyebrow">Gabungan db_siswa, rekap_siswa_masuk, dan rekap_siswa_keluar</div>
        <h1 class="page-title">Roster Rekonsiliasi Kelas</h1>
        <p class="page-subtitle">
          Memeriksa daftar peserta didik aktif Dapodik, siswa masuk non-Dapodik, serta batas arsiran tanggal mutasi tengah bulan.
        </p>
      </div>
      <div class="page-actions">
        <button type="button" id="roster-reload-btn" class="btn btn-ghost">
          ${iconSvg('refresh')}
          <span>Muat Ulang Kelas</span>
        </button>
      </div>
    </div>

    <div class="toolbar-row" role="search" aria-label="Filter Roster Kelas">
      <div class="field">
        <label for="roster-kelas-select">Pilih Rombel / Kelas</label>
        <select id="roster-kelas-select">
          ${kelasList.map(k => `<option value="${escapeHtml(k)}" ${k === selectedKelas ? 'selected' : ''}>${escapeHtml(k)}</option>`).join('')}
        </select>
      </div>

      <div class="field">
        <label for="roster-bulan-select">Mode Roster / Bulan Daftar Hadir</label>
        <select id="roster-bulan-select">
          ${BULAN_OPTIONS.map(b => `<option value="${b.value}">${escapeHtml(b.label)}</option>`).join('')}
        </select>
      </div>

      <div class="field">
        <label for="roster-search-input">Cari Nama atau NISN</label>
        <input type="search" id="roster-search-input" placeholder="Ketik nama siswa atau 10 digit NISN">
      </div>
    </div>

    <div id="roster-content-slot"></div>
  `;

  const slot = container.querySelector('#roster-content-slot');
  const kelasSelect = container.querySelector('#roster-kelas-select');
  const bulanSelect = container.querySelector('#roster-bulan-select');
  const searchInput = container.querySelector('#roster-search-input');
  const reloadBtn = container.querySelector('#roster-reload-btn');

  function renderTable() {
    if (!currentRoster) return;
    const q = searchQuery.trim().toLowerCase();
    const filteredSiswa = (currentRoster.siswa || []).filter((s) => {
      if (!q) return true;
      return (
        String(s.nama || '').toLowerCase().includes(q) ||
        String(s.nisn || '').toLowerCase().includes(q) ||
        String(s.nis || '').toLowerCase().includes(q)
      );
    });

    const st = currentRoster.statistik || { L: 0, P: 0, belumDiisi: 0, total: 0, belumDapodik: 0 };
    const wali = currentRoster.waliKelas || { nama: '-', nip: '-' };
    const mapelGuru = currentRoster.guruMapel || [];

    slot.innerHTML = `
      <div class="summary-strip" aria-label="Ringkasan Statistik Kelas">
        <div class="summary-cell">
          <div class="summary-label">Total Peserta Didik</div>
          <div class="summary-value">${st.total}</div>
          <div class="summary-note">${escapeHtml(currentRoster.kelas)} (Fase ${escapeHtml(currentRoster.fase || '-')})</div>
        </div>
        <div class="summary-cell">
          <div class="summary-label">Rincian L / P / Belum Diisi</div>
          <div class="summary-value">${st.L} / ${st.P} / ${st.belumDiisi}</div>
          <div class="summary-note">Laki-laki / Perempuan / Kosong</div>
        </div>
        <div class="summary-cell">
          <div class="summary-label">Siswa Belum Dapodik</div>
          <div class="summary-value">${st.belumDapodik}</div>
          <div class="summary-note">Tetap ikut absen, nilai harian &amp; PTS</div>
        </div>
        <div class="summary-cell">
          <div class="summary-label">Wali Kelas</div>
          <div style="font-size:0.9375rem;font-weight:600;margin-top:6px;">${escapeHtml(wali.nama)}</div>
          <div class="summary-note mono">NIP: ${escapeHtml(wali.nip)}</div>
        </div>
      </div>

      ${mapelGuru.length > 0 ? `
        <div class="panel-muted" style="margin-bottom:20px;padding:12px 16px;font-size:0.8125rem;">
          <strong>Guru Mata Pelajaran di ${escapeHtml(currentRoster.kelas)}:</strong>
          ${mapelGuru.map(g => `${escapeHtml(g.mapel)} (${escapeHtml(g.nama)})`).join(' | ')}
        </div>
      ` : ''}

      ${filteredSiswa.length === 0 ? `
        <div class="state-box">
          <div class="state-box-title">Tidak ada peserta didik yang cocok</div>
          <p class="state-box-desc">
            ${q ? `Pencarian "${escapeHtml(searchQuery)}" tidak menemukan siswa di ${escapeHtml(currentRoster.kelas)}. Kosongkan kotak pencarian untuk melihat seluruh siswa.` : `Belum ada siswa terdaftar di ${escapeHtml(currentRoster.kelas)}.`}
          </p>
        </div>
      ` : `
        <div tabindex="0" role="region" aria-labelledby="roster-table-caption" class="table-wrapper">
          <table class="data-table">
            <caption id="roster-table-caption">
              Daftar peserta didik ${escapeHtml(currentRoster.kelas)} (${filteredSiswa.length} siswa ditampilkan)
            </caption>
            <thead>
              <tr>
                <th scope="col" style="width:48px;">No</th>
                <th scope="col" class="sticky-corner">Nama Peserta Didik</th>
                <th scope="col">NISN</th>
                <th scope="col">NIPD / NIS</th>
                <th scope="col">JK</th>
                <th scope="col">Status Rekonsiliasi</th>
                <th scope="col">Mutasi &amp; Batas Arsiran</th>
              </tr>
            </thead>
            <tbody>
              ${filteredSiswa.map((s, idx) => {
                let statusTag = '<span class="tag tag-ok">Aktif Dapodik</span>';
                if (s.statusRoster === 'AKTIF_NON_DAPODIK') {
                  statusTag = '<span class="tag tag-warn">Belum Dapodik</span>';
                } else if (s.statusRoster === 'PINDAH_KELUAR') {
                  statusTag = s.adaDiDapodik
                    ? '<span class="tag tag-err">Pindah Keluar (Perlu Update Dapodik)</span>'
                    : '<span class="tag">Pindah Keluar</span>';
                }

                const mutasiNotes = [];
                if (s.tglMasuk) mutasiNotes.push('Masuk: ' + s.tglMasuk + (s.sekolahAsal ? ' (' + s.sekolahAsal + ')' : ''));
                if (s.tglKeluar) mutasiNotes.push('Keluar: ' + s.tglKeluar + (s.sekolahTujuan ? ' (' + s.sekolahTujuan + ')' : ''));
                if (s.arsirSebelumHari > 1) mutasiNotes.push('Arsir absen tgl 1 s.d. ' + (s.arsirSebelumHari - 1));
                if (s.arsirSetelahHari > 0) mutasiNotes.push('Arsir absen setelah tgl ' + s.arsirSetelahHari);
                if (s.perluCekNisn) mutasiNotes.push('NISN belum valid');

                return `
                  <tr>
                    <td class="mono">${idx + 1}</td>
                    <th scope="row">${escapeHtml(s.nama)}</th>
                    <td class="mono">${escapeHtml(s.nisn || '-')}</td>
                    <td class="mono">${escapeHtml(s.nis || '-')}</td>
                    <td>${escapeHtml(s.jk || '-')}</td>
                    <td>${statusTag}</td>
                    <td style="font-size:0.8125rem;color:var(--ink-muted);">
                      ${mutasiNotes.length > 0 ? escapeHtml(mutasiNotes.join(' | ')) : '-'}
                    </td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        </div>
      `}
    `;
  }

  async function loadRoster() {
    slot.innerHTML = `
      <div class="state-box" aria-busy="true">
        <div class="state-box-title">Memuat roster ${escapeHtml(selectedKelas)}...</div>
        <p class="state-box-desc">Menyinkronkan data dari db_siswa, rekap_siswa_masuk, dan rekap_siswa_keluar.</p>
      </div>
    `;
    try {
      const tahun = getTahunDariBulan(tp, selectedBulan);
      currentRoster = await callApi('getRosterByKelas', {
        kelas: selectedKelas,
        ...(selectedBulan > 0 ? { tahun, bulan: selectedBulan } : {})
      });
      appState.selectedKelas = selectedKelas;
      renderTable();
    } catch (err) {
      slot.innerHTML = `
        <div class="state-box">
          <div class="state-box-title" style="color:var(--status-err-fg);">Gagal memuat roster kelas</div>
          <p class="state-box-desc">${escapeHtml(err.message)}</p>
          <button type="button" id="roster-retry-btn" class="btn btn-primary btn-sm">Coba Lagi</button>
        </div>
      `;
      const retryBtn = slot.querySelector('#roster-retry-btn');
      if (retryBtn) retryBtn.addEventListener('click', loadRoster);
    }
  }

  kelasSelect.addEventListener('change', () => {
    selectedKelas = kelasSelect.value;
    loadRoster();
  });

  bulanSelect.addEventListener('change', () => {
    selectedBulan = parseInt(bulanSelect.value, 10) || 0;
    loadRoster();
  });

  searchInput.addEventListener('input', () => {
    searchQuery = searchInput.value;
    renderTable();
  });

  reloadBtn.addEventListener('click', loadRoster);

  loadRoster();
}
