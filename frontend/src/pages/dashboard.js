import { callApi } from '../lib/api.js';
import { escapeHtml, formatRoleLabel, iconSvg } from '../lib/ui.js';

export function renderDashboardPage(container, appState) {
  const { bootstrap, navigate } = appState;
  const user = bootstrap.user || {};
  const cfg = bootstrap.config || {};
  const isSupervisor = user.role === 'ADMIN' || user.role === 'KEPSEK';
  const alpaAlerts = bootstrap.peringatanAlpa || [];
  const ringkasanMutasi = bootstrap.ringkasanRekonsiliasi || {
    belumDapodik: 0,
    perluUpdateDapodik: 0
  };

  let matrixMode = 'PTS';
  let progresData = null;
  let mutasiDetail = null;

  container.innerHTML = `
    <div class="page-header">
      <div>
        <div class="page-eyebrow">
          ${escapeHtml(cfg.nama_sekolah || 'SDN 15 BUNGA PASANG')} | TP ${escapeHtml(cfg.tahun_pelajaran || '2026/2027')} Semester ${escapeHtml(cfg.semester_aktif || 'I')}
        </div>
        <h1 class="page-title">Ringkasan Operasional &amp; Progres Nilai</h1>
        <p class="page-subtitle">
          Masuk sebagai <strong>${escapeHtml(user.nama || '-')}</strong> (${escapeHtml(formatRoleLabel(user.role))}).
          Skema belajar aktif: 6 hari sekolah (Senin s.d. Sabtu).
        </p>
      </div>
      <div class="page-actions">
        <button type="button" id="dash-refresh-btn" class="btn btn-ghost">
          ${iconSvg('refresh')}
          <span>Segarkan Data</span>
        </button>
        <a href="#kalender" class="btn btn-tertiary">Lihat Kalender 6 Hari</a>
      </div>
    </div>

    <section class="summary-strip" aria-label="Indikator Utama Sekolah">
      <div class="summary-cell">
        <div class="summary-label">Periode Aktif</div>
        <div class="summary-value">${escapeHtml(cfg.tahun_pelajaran || '2026/2027')}</div>
        <div class="summary-note">Semester ${escapeHtml(cfg.semester_aktif || 'I')} (6 Hari Sekolah)</div>
      </div>
      <div class="summary-cell">
        <div class="summary-label">Rombel Terhubung</div>
        <div class="summary-value">${(bootstrap.kelasList || []).length}</div>
        <div class="summary-note">${isSupervisor ? 'Seluruh rombel sekolah' : 'Sesuai penugasan db_gtk'}</div>
      </div>
      ${isSupervisor ? `
        <div class="summary-cell">
          <div class="summary-label">Peserta Didik Aktif</div>
          <div class="summary-value">${bootstrap.totalSiswaAktif ?? 0}</div>
          <div class="summary-note">${bootstrap.jumlahGuru ?? 0} GTK aktif di db_gtk</div>
        </div>
        <div class="summary-cell">
          <div class="summary-label">Antrean Rekonsiliasi Dapodik</div>
          <div class="summary-value">${(ringkasanMutasi.belumDapodik || 0) + (ringkasanMutasi.perluUpdateDapodik || 0)}</div>
          <div class="summary-note">${ringkasanMutasi.belumDapodik || 0} belum masuk, ${ringkasanMutasi.perluUpdateDapodik || 0} perlu update keluar</div>
        </div>
      ` : `
        <div class="summary-cell">
          <div class="summary-label">Peringatan Dini Alpa</div>
          <div class="summary-value">${alpaAlerts.length}</div>
          <div class="summary-note">Ambang minimal ${escapeHtml(cfg.ambang_alpa_peringatan || '3')} hari alpa</div>
        </div>
      `}
    </section>

    <section class="section-block" aria-labelledby="sec-progres-heading">
      <div class="section-head">
        <div>
          <h2 id="sec-progres-heading" class="section-title">Matriks Progres Setor Nilai (Kelas x Mata Pelajaran)</h2>
          <p class="section-desc">Persentase keterisian nilai siswa aktif per rombel dan status penguncian periode.</p>
        </div>
        <div style="display:flex;gap:6px;" role="group" aria-label="Pilih jenis nilai matriks">
          <button type="button" id="mode-pts-btn" class="btn btn-sm btn-primary" aria-pressed="true">Nilai PTS (Mid)</button>
          <button type="button" id="mode-sas-btn" class="btn btn-sm btn-ghost" aria-pressed="false">Nilai SAS (Semester)</button>
        </div>
      </div>
      <div id="progres-matrix-slot"></div>
    </section>

    <div class="split-asymmetric">
      <section class="section-block" aria-labelledby="sec-mutasi-heading">
        <div class="section-head">
          <div>
            <h2 id="sec-mutasi-heading" class="section-title">
              ${isSupervisor ? 'Rekonsiliasi Mutasi Dapodik (3 Tab Siswa)' : 'Akses Cepat Kelas &amp; Jadwal'}
            </h2>
            <p class="section-desc">
              ${isSupervisor
                ? 'Perbandingan otomatis db_siswa terhadap rekap_siswa_masuk dan rekap_siswa_keluar.'
                : 'Pilih kelas binaan atau kelas ajar Anda untuk memeriksa daftar siswa dan mutasi bulan berjalan.'}
            </p>
          </div>
          ${user.role === 'ADMIN' ? `<a href="#operator" class="btn btn-tertiary btn-sm">Kelola Override di Panel Operator</a>` : ''}
        </div>
        <div id="mutasi-or-kelas-slot"></div>
      </section>

      <section class="section-block" aria-labelledby="sec-alpa-heading">
        <div class="section-head">
          <div>
            <h2 id="sec-alpa-heading" class="section-title">Peringatan Dini Ketidakhadiran</h2>
            <p class="section-desc">Siswa aktif dengan akumulasi Alpa &gt;= ${escapeHtml(cfg.ambang_alpa_peringatan || '3')} hari pada semester ini.</p>
          </div>
        </div>
        <div id="alpa-alert-slot"></div>
      </section>
    </div>
  `;

  const matrixSlot = container.querySelector('#progres-matrix-slot');
  const mutasiSlot = container.querySelector('#mutasi-or-kelas-slot');
  const alpaSlot = container.querySelector('#alpa-alert-slot');
  const modePtsBtn = container.querySelector('#mode-pts-btn');
  const modeSasBtn = container.querySelector('#mode-sas-btn');
  const refreshBtn = container.querySelector('#dash-refresh-btn');

  function renderAlpaPanel() {
    if (alpaAlerts.length === 0) {
      alpaSlot.innerHTML = `
        <div class="state-box">
          <div class="state-box-title">Tidak ada siswa melewati ambang alpa</div>
          <p class="state-box-desc">
            Belum ada peserta didik aktif dengan jumlah tanpa keterangan (Alpa) mencapai ${escapeHtml(cfg.ambang_alpa_peringatan || '3')} hari pada semester aktif.
          </p>
        </div>
      `;
      return;
    }

    alpaSlot.innerHTML = `
      <div tabindex="0" role="region" aria-label="Tabel peringatan dini alpa" class="table-wrapper">
        <table class="data-table">
          <thead>
            <tr>
              <th scope="col">Nama Siswa</th>
              <th scope="col">Kelas</th>
              <th scope="col">Alpa</th>
              <th scope="col">S / I</th>
            </tr>
          </thead>
          <tbody>
            ${alpaAlerts.map(a => `
              <tr>
                <th scope="row">${escapeHtml(a.nama)}</th>
                <td>${escapeHtml(a.kelas)}</td>
                <td><span class="tag tag-err mono">${a.alpa} hari</span></td>
                <td class="mono">${a.sakit} / ${a.izin}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    `;
  }

  function renderMatrixTable() {
    if (!progresData) return;
    const rows = progresData.matrix || [];
    const mapels = progresData.mapelMeta || [];

    if (rows.length === 0 || mapels.length === 0) {
      matrixSlot.innerHTML = `
        <div class="state-box">
          <div class="state-box-title">Matriks progres belum memiliki kelas atau mata pelajaran</div>
          <p class="state-box-desc">
            Pastikan fungsi <code>initPenilaianSheets()</code> telah dijalankan pada Apps Script sehingga metadata 10 mata pelajaran terbentuk.
          </p>
        </div>
      `;
      return;
    }

    matrixSlot.innerHTML = `
      <div tabindex="0" role="region" aria-labelledby="matrix-caption" class="table-wrapper">
        <table class="data-table">
          <caption id="matrix-caption">
            Keterisian ${matrixMode === 'PTS' ? 'Nilai Ujian PTS' : 'Nilai Ujian SAS'} per Kelas dan Mata Pelajaran. Klik nama kelas untuk membuka roster.
          </caption>
          <thead>
            <tr>
              <th scope="col" class="sticky-corner">Kelas (Siswa)</th>
              ${mapels.map(m => `
                <th scope="col" class="matrix-cell" title="${escapeHtml(m.nama_cetak_pts)}">
                  <div>${escapeHtml(m.kode_nilai_akademik || m.id_mapel)}</div>
                  <div style="font-size:0.6875rem;font-weight:400;color:var(--ink-muted);">${escapeHtml(m.kategori_pts)}</div>
                </th>
              `).join('')}
            </tr>
          </thead>
          <tbody>
            ${rows.map(row => `
              <tr>
                <th scope="row">
                  <button
                    type="button"
                    class="btn-jump-kelas"
                    data-kelas="${escapeHtml(row.kelas)}"
                    style="background:none;border:0;padding:0;color:var(--link);font-weight:600;font-family:inherit;font-size:inherit;text-decoration:underline;"
                  >
                    ${escapeHtml(row.kelas)}
                  </button>
                  <span class="mono" style="font-weight:400;color:var(--ink-muted);font-size:0.75rem;"> (${row.totalSiswa})</span>
                </th>
                ${(row.mapel || []).map(cell => {
                  const pct = matrixMode === 'PTS' ? cell.persenPts : cell.persenSas;
                  const terisi = matrixMode === 'PTS' ? cell.ptsTerisi : cell.sasTerisi;
                  let tagClass = 'tag';
                  if (pct >= 100 && cell.totalSiswa > 0) tagClass = 'tag tag-ok';
                  else if (pct > 0) tagClass = 'tag tag-warn';

                  return `
                    <td class="matrix-cell">
                      <div><span class="${tagClass} mono">${pct}%</span></div>
                      <div class="mono" style="font-size:0.6875rem;color:var(--ink-subtle);margin-top:2px;">
                        ${terisi}/${cell.totalSiswa} | NH:${cell.kolomHarian}
                      </div>
                      ${cell.dikunciAdmin ? `<div style="font-size:0.6875rem;color:var(--status-info-fg);font-weight:600;">Dikunci</div>` : ''}
                    </td>
                  `;
                }).join('')}
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    `;

    matrixSlot.querySelectorAll('.btn-jump-kelas').forEach((btn) => {
      btn.addEventListener('click', () => {
        appState.selectedKelas = btn.dataset.kelas;
        navigate('#roster');
      });
    });
  }

  async function loadProgresMatrix() {
    matrixSlot.innerHTML = `
      <div class="state-box" aria-busy="true">
        <div class="state-box-title">Menghitung matriks progres setor nilai...</div>
        <p class="state-box-desc">Membaca status keterisian nilai harian, PTS, dan SAS pada seluruh rombel Anda.</p>
      </div>
    `;
    try {
      progresData = await callApi('getProgresSetorNilai', {
        tahunPelajaran: cfg.tahun_pelajaran,
        semester: cfg.semester_aktif
      });
      renderMatrixTable();
    } catch (err) {
      matrixSlot.innerHTML = `
        <div class="state-box">
          <div class="state-box-title" style="color:var(--status-err-fg);">Gagal memuat matriks progres nilai</div>
          <p class="state-box-desc">${escapeHtml(err.message)}</p>
          <button type="button" id="retry-matrix-btn" class="btn btn-primary btn-sm">Coba Lagi</button>
        </div>
      `;
      matrixSlot.querySelector('#retry-matrix-btn')?.addEventListener('click', loadProgresMatrix);
    }
  }

  async function loadMutasiOrKelas() {
    if (!isSupervisor) {
      const list = bootstrap.kelasList || [];
      if (list.length === 0) {
        mutasiSlot.innerHTML = `
          <div class="state-box">
            <div class="state-box-title">Belum ada rombel penugasan</div>
            <p class="state-box-desc">Hubungi Operator apabila pembagian tugas mengajar Anda di db_gtk belum diperbarui.</p>
          </div>
        `;
        return;
      }
      mutasiSlot.innerHTML = `
        <div class="panel" style="display:flex;flex-direction:column;gap:12px;">
          <div style="font-size:0.875rem;color:var(--ink-muted);">
            Pilih salah satu kelas di bawah untuk memeriksa peserta didik aktif, siswa masuk belum Dapodik, dan batas arsiran mutasi:
          </div>
          <div style="display:flex;flex-wrap:wrap;gap:8px;">
            ${list.map(kls => `
              <button type="button" class="btn btn-ghost btn-open-kls" data-kelas="${escapeHtml(kls)}">
                ${iconSvg('roster')}
                <span>${escapeHtml(kls)}</span>
              </button>
            `).join('')}
          </div>
        </div>
      `;
      mutasiSlot.querySelectorAll('.btn-open-kls').forEach((btn) => {
        btn.addEventListener('click', () => {
          appState.selectedKelas = btn.dataset.kelas;
          navigate('#roster');
        });
      });
      return;
    }

    mutasiSlot.innerHTML = `
      <div class="state-box" aria-busy="true">
        <div class="state-box-title">Memeriksa rekonsiliasi mutasi 3 tab siswa...</div>
        <p class="state-box-desc">Mencocokkan NISN 10 digit antara db_siswa, rekap_siswa_masuk, dan rekap_siswa_keluar.</p>
      </div>
    `;

    try {
      mutasiDetail = await callApi('getRekonsiliasiMutasi');
      const belum = mutasiDetail.belumDapodik || [];
      const perluUpdate = mutasiDetail.perluUpdateDapodik || mutasiDetail.perluHapusDapodik || [];

      if (belum.length === 0 && perluUpdate.length === 0) {
        mutasiSlot.innerHTML = `
          <div class="state-box">
            <div class="state-box-title">Data mutasi dan Dapodik telah sinkron</div>
            <p class="state-box-desc">
              Tidak ditemukan selisih siswa masuk berstatus diterima yang belum masuk <code>db_siswa</code> maupun siswa keluar yang masih tertinggal di <code>db_siswa</code>.
            </p>
          </div>
        `;
        return;
      }

      mutasiSlot.innerHTML = `
        <div class="split-2col">
          <div class="panel">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
              <strong>Belum Dapodik</strong>
              <span class="tag tag-warn mono">${belum.length} siswa</span>
            </div>
            <p style="font-size:0.8125rem;color:var(--ink-muted);margin-bottom:12px;">
              Tercatat resmi diterima di <code>rekap_siswa_masuk</code>, belum ada di <code>db_siswa</code>.
            </p>
            ${belum.length === 0 ? `<div style="font-size:0.8125rem;color:var(--ink-subtle);">Tidak ada antrean.</div>` : `
              <ul style="list-style:none;padding:0;margin:0;display:flex;flex-direction:column;gap:8px;">
                ${belum.slice(0, 8).map(s => `
                  <li style="padding:8px 10px;background:var(--surface-1);border:1px solid var(--hairline);font-size:0.8125rem;">
                    <div style="font-weight:600;">${escapeHtml(s.nama)}</div>
                    <div style="color:var(--ink-muted);">
                      ${escapeHtml(s.kelas || 'Kelas belum diatur')} | NISN: <span class="mono">${escapeHtml(s.nisn || '-')}</span>
                    </div>
                  </li>
                `).join('')}
              </ul>
            `}
          </div>

          <div class="panel">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
              <strong>Perlu Update Dapodik</strong>
              <span class="tag tag-err mono">${perluUpdate.length} siswa</span>
            </div>
            <p style="font-size:0.8125rem;color:var(--ink-muted);margin-bottom:12px;">
              Tercatat pindah di <code>rekap_siswa_keluar</code>, namun masih muncul aktif di <code>db_siswa</code>.
            </p>
            ${perluUpdate.length === 0 ? `<div style="font-size:0.8125rem;color:var(--ink-subtle);">Tidak ada antrean.</div>` : `
              <ul style="list-style:none;padding:0;margin:0;display:flex;flex-direction:column;gap:8px;">
                ${perluUpdate.slice(0, 8).map(s => `
                  <li style="padding:8px 10px;background:var(--surface-1);border:1px solid var(--hairline);font-size:0.8125rem;">
                    <div style="font-weight:600;">${escapeHtml(s.nama)}</div>
                    <div style="color:var(--ink-muted);">
                      ${escapeHtml(s.kelas)} | Keluar: <span class="mono">${escapeHtml(s.tglKeluar || '-')}</span>
                    </div>
                  </li>
                `).join('')}
              </ul>
            `}
          </div>
        </div>
      `;
    } catch (err) {
      mutasiSlot.innerHTML = `
        <div class="state-box">
          <div class="state-box-title" style="color:var(--status-err-fg);">Gagal memuat rekonsiliasi mutasi</div>
          <p class="state-box-desc">${escapeHtml(err.message)}</p>
        </div>
      `;
    }
  }

  modePtsBtn.addEventListener('click', () => {
    matrixMode = 'PTS';
    modePtsBtn.className = 'btn btn-sm btn-primary';
    modePtsBtn.setAttribute('aria-pressed', 'true');
    modeSasBtn.className = 'btn btn-sm btn-ghost';
    modeSasBtn.setAttribute('aria-pressed', 'false');
    renderMatrixTable();
  });

  modeSasBtn.addEventListener('click', () => {
    matrixMode = 'SAS';
    modeSasBtn.className = 'btn btn-sm btn-primary';
    modeSasBtn.setAttribute('aria-pressed', 'true');
    modePtsBtn.className = 'btn btn-sm btn-ghost';
    modePtsBtn.setAttribute('aria-pressed', 'false');
    renderMatrixTable();
  });

  refreshBtn.addEventListener('click', async () => {
    await appState.refreshBootstrap();
  });

  renderAlpaPanel();
  loadProgresMatrix();
  loadMutasiOrKelas();
}
