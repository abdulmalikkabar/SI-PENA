import { callApi } from '../lib/api.js';
import { escapeHtml, formatRoleLabel, iconSvg } from '../lib/ui.js';
import { triggerPrintKalender1Tahun } from '../print/kalenderPrint.js';
import { extractTingkatKelas, isMapelApplicableForKelas } from '../../lib/jadwalEngine.js';

function isMapelBerlakuDiMatriks(mapelObj, kelasName) {
  if (!isMapelApplicableForKelas(mapelObj, kelasName)) return false;
  const tingkat = extractTingkatKelas(kelasName);
  const token = String(mapelObj?.kode_nilai_akademik || mapelObj?.id_mapel || mapelObj?.nama_cetak_pts || '').toUpperCase();
  if (tingkat > 0 && tingkat <= 2 && (token.includes('IPAS') || token.includes('INGG') || token.includes('INGGRIS'))) {
    return false;
  }
  return true;
}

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
        <h1 class="page-title">Dashboard</h1>
        <p class="page-subtitle">
          ${escapeHtml(user.nama || '-')} · ${escapeHtml(formatRoleLabel(user.role))}
        </p>
      </div>
      <div class="page-actions">
        <button type="button" id="dash-print-kaldik-btn" class="btn btn-secondary btn-sm">
          ${iconSvg('print')}
          <span>Kalender 1 Tahun</span>
        </button>
        <button type="button" id="dash-refresh-btn" class="btn btn-ghost btn-sm">
          ${iconSvg('refresh')}
          <span>Segarkan</span>
        </button>
        ${user.role === 'ADMIN' ? `<a href="#kalender" class="btn btn-tertiary btn-sm">Kelola Kalender</a>` : ''}
      </div>
    </div>

    <section class="summary-strip" aria-label="Indikator Utama">
      <div class="summary-cell">
        <div class="summary-label">Periode</div>
        <div class="summary-value">${escapeHtml(cfg.tahun_pelajaran || '2026/2027')}</div>
        <div class="summary-note">Semester ${escapeHtml(cfg.semester_aktif || 'I')}</div>
      </div>
      <div class="summary-cell">
        <div class="summary-label">Rombel</div>
        <div class="summary-value">${(bootstrap.kelasList || []).length}</div>
        <div class="summary-note">${isSupervisor ? 'Semua kelas' : 'Kelas diampu'}</div>
      </div>
      ${isSupervisor ? `
        <div class="summary-cell">
          <div class="summary-label">Siswa Aktif</div>
          <div class="summary-value">${bootstrap.totalSiswaAktif ?? 0}</div>
          <div class="summary-note">${bootstrap.jumlahGuru ?? 0} GTK aktif</div>
        </div>
        <div class="summary-cell">
          <div class="summary-label">Antrean Mutasi</div>
          <div class="summary-value">${(ringkasanMutasi.belumDapodik || 0) + (ringkasanMutasi.perluUpdateDapodik || 0)}</div>
          <div class="summary-note">${ringkasanMutasi.belumDapodik || 0} masuk · ${ringkasanMutasi.perluUpdateDapodik || 0} keluar</div>
        </div>
      ` : `
        <div class="summary-cell">
          <div class="summary-label">Peringatan Alpa</div>
          <div class="summary-value">${alpaAlerts.length}</div>
          <div class="summary-note">Min. ${escapeHtml(cfg.ambang_alpa_peringatan || '3')} hari alpa</div>
        </div>
      `}
    </section>

    <section class="section-block" aria-labelledby="sec-progres-heading">
      <details id="dash-progres-details" class="panel" style="padding:14px 16px;">
        <summary style="cursor:pointer;display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px;list-style:none;">
          <div style="display:flex;flex-wrap:wrap;align-items:center;gap:10px;">
            <h2 id="sec-progres-heading" class="section-title" style="margin:0;">Progres Setor Nilai</h2>
            <span id="dash-progres-summary" class="tag tag-info">Memuat ringkasan...</span>
          </div>
          <span id="dash-progres-toggle-lbl" class="btn btn-ghost btn-sm" style="pointer-events:none;">Tampilkan Matriks</span>
        </summary>

        <div style="margin-top:14px;padding-top:12px;border-top:1px solid var(--hairline);">
          <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px;margin-bottom:10px;">
            <div style="display:flex;flex-wrap:wrap;align-items:center;gap:10px;font-size:0.75rem;color:var(--ink-muted);">
              <span>Klik nama kelas untuk membuka roster.</span>
              <span><span class="tag tag-ok" style="padding:1px 6px;font-size:0.7rem;">100%</span> Tuntas</span>
              <span><span class="tag tag-warn" style="padding:1px 6px;font-size:0.7rem;">1-99%</span> Sebagian</span>
              <span><span class="tag" style="padding:1px 6px;font-size:0.7rem;">0%</span> Belum</span>
            </div>
            <div style="display:flex;gap:6px;" role="group" aria-label="Pilih jenis nilai">
              <button type="button" id="mode-pts-btn" class="btn btn-sm btn-primary" aria-pressed="true">PTS</button>
              <button type="button" id="mode-sas-btn" class="btn btn-sm btn-ghost" aria-pressed="false">SAS</button>
            </div>
          </div>
          <div id="progres-matrix-slot"></div>
        </div>
      </details>
    </section>

    <div class="split-asymmetric">
      <section class="section-block" aria-labelledby="sec-mutasi-heading">
        <div class="section-head">
          <div>
            <h2 id="sec-mutasi-heading" class="section-title">
              ${isSupervisor ? 'Rekonsiliasi Mutasi' : 'Kelas Anda'}
            </h2>
          </div>
          ${user.role === 'ADMIN' ? `<a href="#operator" class="btn btn-tertiary btn-sm">Kelola Override</a>` : ''}
        </div>
        <div id="mutasi-or-kelas-slot"></div>
      </section>

      <section class="section-block" aria-labelledby="sec-alpa-heading">
        <div class="section-head">
          <div>
            <h2 id="sec-alpa-heading" class="section-title">Peringatan Alpa</h2>
          </div>
        </div>
        <div id="alpa-alert-slot"></div>
      </section>
    </div>
  `;

  const matrixSlot = container.querySelector('#progres-matrix-slot');
  const progresDetails = container.querySelector('#dash-progres-details');
  const progresSummaryEl = container.querySelector('#dash-progres-summary');
  const progresToggleLbl = container.querySelector('#dash-progres-toggle-lbl');
  const mutasiSlot = container.querySelector('#mutasi-or-kelas-slot');
  const alpaSlot = container.querySelector('#alpa-alert-slot');
  const modePtsBtn = container.querySelector('#mode-pts-btn');
  const modeSasBtn = container.querySelector('#mode-sas-btn');
  const refreshBtn = container.querySelector('#dash-refresh-btn');

  progresDetails?.addEventListener('toggle', () => {
    if (progresToggleLbl) {
      progresToggleLbl.textContent = progresDetails.open ? 'Sembunyikan' : 'Tampilkan Matriks';
    }
  });
  container.querySelector('#dash-print-kaldik-btn')?.addEventListener('click', (e) => {
    triggerPrintKalender1Tahun({ appState, button: e.currentTarget }).catch(() => {});
  });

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

    let applicableTotal = 0;
    let applicableDone = 0;
    let sumPct = 0;
    rows.forEach((row) => {
      (row.mapel || []).forEach((cell, idx) => {
        const mObj = mapels[idx];
        if (!isMapelBerlakuDiMatriks(mObj, row.kelas)) return;
        const pct = matrixMode === 'PTS' ? Number(cell.persenPts || 0) : Number(cell.persenSas || 0);
        applicableTotal++;
        sumPct += pct;
        if (pct >= 100 && cell.totalSiswa > 0) applicableDone++;
      });
    });
    const avgPct = applicableTotal > 0 ? Math.round(sumPct / applicableTotal) : 0;
    if (progresSummaryEl) {
      progresSummaryEl.className = avgPct >= 100 ? 'tag tag-ok mono' : (avgPct > 0 ? 'tag tag-warn mono' : 'tag mono');
      progresSummaryEl.textContent = `${matrixMode}: ${avgPct}% (${applicableDone}/${applicableTotal} mapel tuntas)`;
    }

    matrixSlot.innerHTML = `
      <div tabindex="0" role="region" aria-label="Matriks Keterisian Nilai ${matrixMode}" class="table-wrapper">
        <table class="data-table">
          <thead>
            <tr>
              <th scope="col" class="sticky-corner" style="min-width:124px;">Kelas</th>
              ${mapels.map(m => `
                <th scope="col" class="matrix-cell" style="padding:8px 6px;min-width:66px;text-align:center;" title="${escapeHtml(m.nama_cetak_pts)} (${escapeHtml(m.kategori_pts)})">
                  <div style="font-size:0.75rem;">${escapeHtml(m.kode_nilai_akademik || m.id_mapel)}</div>
                </th>
              `).join('')}
            </tr>
          </thead>
          <tbody>
            ${rows.map(row => `
              <tr>
                <th scope="row" style="padding:7px 10px;white-space:nowrap;">
                  <button
                    type="button"
                    class="btn-jump-kelas"
                    data-kelas="${escapeHtml(row.kelas)}"
                    style="background:none;border:0;padding:0;color:var(--link);font-weight:600;font-family:inherit;font-size:inherit;text-decoration:underline;cursor:pointer;"
                  >
                    ${escapeHtml(row.kelas)}
                  </button>
                  <span class="mono" style="font-weight:400;color:var(--ink-muted);font-size:0.72rem;"> (${row.totalSiswa})</span>
                </th>
                ${(row.mapel || []).map((cell, idx) => {
                  const mObj = mapels[idx];
                  if (!isMapelBerlakuDiMatriks(mObj, row.kelas)) {
                    return `<td class="matrix-cell" style="text-align:center;color:var(--ink-subtle);padding:6px 4px;" title="Tidak berlaku untuk ${escapeHtml(row.kelas)}">-</td>`;
                  }
                  const pct = matrixMode === 'PTS' ? Number(cell.persenPts || 0) : Number(cell.persenSas || 0);
                  const terisi = matrixMode === 'PTS' ? Number(cell.ptsTerisi || 0) : Number(cell.sasTerisi || 0);
                  let tagClass = 'tag';
                  let barColor = 'var(--hairline-strong)';
                  if (pct >= 100 && cell.totalSiswa > 0) {
                    tagClass = 'tag tag-ok';
                    barColor = 'var(--status-ok-fg)';
                  } else if (pct > 0) {
                    tagClass = 'tag tag-warn';
                    barColor = 'var(--status-warn-fg)';
                  }
                  const tip = `${mObj?.nama_cetak_pts || ''}: ${terisi}/${cell.totalSiswa} siswa (${pct}%) | Nilai Harian: ${cell.kolomHarian} kolom${cell.dikunciAdmin ? ' | Dikunci Admin' : ''}`;

                  return `
                    <td class="matrix-cell" style="text-align:center;padding:6px 4px;" title="${escapeHtml(tip)}">
                      <span class="${tagClass} mono" style="font-size:0.72rem;padding:1px 6px;">${pct}%</span>
                      <div style="height:3px;width:42px;margin:4px auto 2px;background:var(--surface-2);border-radius:99px;overflow:hidden;">
                        <div style="height:100%;width:${Math.min(100, Math.max(0, pct))}%;background:${barColor};"></div>
                      </div>
                      <div class="mono" style="font-size:0.65rem;color:var(--ink-muted);">${terisi}/${cell.totalSiswa}${cell.dikunciAdmin ? ' · Kunci' : ''}</div>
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
