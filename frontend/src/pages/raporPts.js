import { callApi } from '../lib/api.js';
import { escapeHtml, iconSvg, announcePolite } from '../lib/ui.js';
import { printCoverRaporPts, printLembarRaporPts } from '../print/raporPtsPrint.js';
import { printTabelLegerPts, printCatatanWaliPts } from '../print/penilaianPrint.js';

function canEditWaliData(user, kelas) {
  if (!user) return false;
  if (user.role === 'ADMIN') return true;
  if (user.role === 'WALI') {
    return user.waliKelasOf === kelas || (user.kelasList || []).includes(kelas);
  }
  return false;
}

async function downloadLegerPtsExcel(raporData) {
  const excelMod = await import('exceljs');
  const ExcelJS = excelMod.default || excelMod;
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet(`Leger PTS ${raporData.kelas}`.slice(0, 31), {
    pageSetup: { paperSize: 9, orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 }
  });

  const allMapel = [
    ...(raporData.mapelWajib || []),
    ...(raporData.mapelPilihan || []),
    ...(raporData.mapelMulok || [])
  ];
  const headers = [
    'No', 'NIS', 'NISN', 'Nama Peserta Didik', 'L/P',
    ...allMapel.map(m => m.kode_nilai_akademik || m.id_mapel),
    'Total Nilai', 'Rata-rata', 'Sakit', 'Izin', 'Alpa'
  ];

  ws.addRow([`LEGER NILAI RAPOR PTS - ${(raporData.sekolah && raporData.sekolah.nama) || 'SDN 15 BUNGA PASANG'}`]);
  ws.getRow(1).font = { bold: true, size: 12 };
  ws.addRow([`Kelas: ${raporData.kelas} | Semester ${raporData.semester} | Tahun Pelajaran ${raporData.tahunPelajaran}`]);
  ws.addRow([]);

  const hRow = ws.addRow(headers);
  hRow.font = { bold: true, size: 9 };

  (raporData.siswa || []).forEach((s, idx) => {
    const abs = s.ketidakhadiran || { sakit: 0, izin: 0, alpa: 0 };
    ws.addRow([
      idx + 1,
      s.nis || '-',
      s.nisn || '-',
      s.nama,
      s.jk || '-',
      ...allMapel.map(m => (s.nilaiMapel && s.nilaiMapel[m.id_mapel] !== null ? s.nilaiMapel[m.id_mapel] : '')),
      s.totalNilai !== null ? s.totalNilai : '',
      s.rataRata !== null ? s.rataRata : '',
      abs.sakit || 0,
      abs.izin || 0,
      abs.alpa || 0
    ]);
  });

  ws.getColumn(3).width = 14;
  ws.getColumn(4).width = 28;

  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `Leger_PTS_${raporData.kelas.replace(/\s+/g, '_')}_${raporData.tahunPelajaran.replace('/', '-')}.xlsx`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export function renderRaporPtsPage(container, appState) {
  const { bootstrap } = appState;
  const user = bootstrap.user || {};
  const cfg = bootstrap.config || {};
  const tp = cfg.tahun_pelajaran || '2026/2027';
  const sem = String(cfg.semester_aktif || 'I').toUpperCase();
  const kelasList = bootstrap.kelasList || [];

  if (kelasList.length === 0) {
    container.innerHTML = `
      <div class="page-header">
        <div>
          <div class="page-eyebrow">Laporan Tengah Semester</div>
          <h1 class="page-title">Leger &amp; Cetak Rapor PTS</h1>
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
    : (user.waliKelasOf && kelasList.includes(user.waliKelasOf) ? user.waliKelasOf : kelasList[0]);
  let activeTab = 'leger';
  let opsiFaseA = String(cfg.opsi_rapor_fase_a || 'DENGAN_ANGKA').toUpperCase();
  let tempatTanggal = cfg.tempat_tanggal_pts || 'Bunga Pasang, 10 Oktober 2026';
  let raporData = null;
  let waliExtraMap = {};

  container.innerHTML = `
    <div class="page-header">
      <div>
        <div class="page-eyebrow">8 Muatan Wajib + 2 Muatan Lokal (Budaya Alam Minangkabau &amp; Pendidikan Al-Qur'an)</div>
        <h1 class="page-title">Leger Nilai &amp; Cetak Rapor PTS (A4 Portrait)</h1>
        <p class="page-subtitle">
          Rekapitulasi nilai tengah semester seluruh muatan pelajaran, baris Total Nilai, catatan wali kelas, dan cetak massal Cover + Rapor PTS.
        </p>
      </div>
      <div class="page-actions">
        <button type="button" id="pts-print-leger-btn" class="btn btn-ghost">
          ${iconSvg('print')}
          <span>Cetak Leger (A4)</span>
        </button>
        <button type="button" id="pts-xlsx-btn" class="btn btn-ghost">
          ${iconSvg('download')}
          <span>Unduh Leger (.xlsx)</span>
        </button>
        <button type="button" id="pts-print-cover-all" class="btn btn-secondary">
          ${iconSvg('print')}
          <span>Cetak Semua Cover</span>
        </button>
        <button type="button" id="pts-print-rapor-all" class="btn btn-primary">
          ${iconSvg('print')}
          <span>Cetak Semua Rapor PTS</span>
        </button>
      </div>
    </div>

    <div id="pts-banner-slot" aria-live="polite"></div>

    <div class="toolbar-row" aria-label="Pengaturan Kelas dan Opsi Cetak Rapor PTS">
      <div class="field">
        <label for="pts-kelas-sel">Rombel / Kelas</label>
        <select id="pts-kelas-sel">
          ${kelasList.map(k => `<option value="${escapeHtml(k)}" ${k === selectedKelas ? 'selected' : ''}>${escapeHtml(k)}</option>`).join('')}
        </select>
      </div>

      <div class="field">
        <label for="pts-fasea-sel">Opsi Rapor Fase A (Kelas 1 &amp; 2)</label>
        <select id="pts-fasea-sel">
          <option value="DENGAN_ANGKA" ${opsiFaseA === 'DENGAN_ANGKA' ? 'selected' : ''}>Tampilkan Nilai Angka &amp; Capaian</option>
          <option value="TANPA_ANGKA" ${opsiFaseA === 'TANPA_ANGKA' ? 'selected' : ''}>Tanpa Angka (Deskripsi Kualitatif Saja)</option>
        </select>
      </div>

      <div class="field" style="flex:2 1 230px;">
        <label for="pts-tgl-inp">Tempat &amp; Tanggal Tanda Tangan</label>
        <input type="text" id="pts-tgl-inp" value="${escapeHtml(tempatTanggal)}">
      </div>

      <button type="button" id="pts-reload-btn" class="btn btn-ghost">
        ${iconSvg('refresh')}
        <span>Segarkan</span>
      </button>
    </div>

    <div class="carbon-tabs" role="tablist" aria-label="Tampilan Leger dan Catatan Wali" style="margin-top:16px;">
      <button type="button" role="tab" class="carbon-tab" id="pts-tab-leger" data-tab="leger" aria-selected="true" aria-controls="pts-stage">
        1. Leger Nilai &amp; Cetak Per Siswa
      </button>
      <button type="button" role="tab" class="carbon-tab" id="pts-tab-catatan" data-tab="catatan" aria-selected="false" aria-controls="pts-stage">
        2. Catatan Wali Kelas &amp; Ketidakhadiran
      </button>
    </div>

    <div id="pts-stage" role="tabpanel" aria-labelledby="pts-tab-leger"></div>
  `;

  const bannerSlot = container.querySelector('#pts-banner-slot');
  const stageSlot = container.querySelector('#pts-stage');
  const kelasSel = container.querySelector('#pts-kelas-sel');
  const faseASel = container.querySelector('#pts-fasea-sel');
  const tglInp = container.querySelector('#pts-tgl-inp');
  const tabBtns = Array.from(container.querySelectorAll('.carbon-tab'));

  function showBanner(msg, kind = 'is-success') {
    bannerSlot.innerHTML = msg
      ? `<div class="notice-banner ${kind}">${escapeHtml(msg)}</div>`
      : '';
    if (msg) announcePolite(msg);
  }

  function renderLegerTab() {
    if (!raporData) return;
    const allMapel = [
      ...(raporData.mapelWajib || []),
      ...(raporData.mapelPilihan || []),
      ...(raporData.mapelMulok || [])
    ];
    const siswaList = raporData.siswa || [];
    const wali = raporData.waliKelas || { nama: '-', nip: '-' };
    const ks = raporData.kepsek || { nama: '-', nip: '-', jabatan: 'Plt. Kepala Sekolah' };
    const nWajib = (raporData.mapelWajib || []).length;
    const nPilihan = (raporData.mapelPilihan || []).length;
    const nMulok = (raporData.mapelMulok || []).length;

    stageSlot.innerHTML = `
      <div class="summary-strip">
        <div class="summary-cell">
          <div class="summary-label">Kelas / Fase</div>
          <div class="summary-value">${escapeHtml(raporData.kelas)}</div>
          <div class="summary-note">Fase ${escapeHtml(raporData.fase || '-')} (${siswaList.length} siswa aktif)</div>
        </div>
        <div class="summary-cell">
          <div class="summary-label">Muatan Pelajaran</div>
          <div class="summary-value">${nPilihan > 0 ? `${nWajib} + ${nPilihan} + ${nMulok}` : `${nWajib} + ${nMulok}`}</div>
          <div class="summary-note">${nPilihan > 0 ? 'Wajib + Pilihan + Mulok' : 'Wajib + Muatan Lokal'}</div>
        </div>
        <div class="summary-cell">
          <div class="summary-label">Wali Kelas (TTD)</div>
          <div style="font-weight:600;font-size:0.9375rem;margin-top:6px;">${escapeHtml(wali.nama)}</div>
          <div class="summary-note mono">NIP: ${escapeHtml(wali.nip)}</div>
        </div>
        <div class="summary-cell">
          <div class="summary-label">${escapeHtml(ks.jabatan || 'Plt. Kepala Sekolah')}</div>
          <div style="font-weight:600;font-size:0.9375rem;margin-top:6px;">${escapeHtml(ks.nama)}</div>
          <div class="summary-note mono">NIP: ${escapeHtml(ks.nip)}</div>
        </div>
      </div>

      ${siswaList.length === 0 ? `
        <div class="state-box">
          <div class="state-box-title">Belum ada peserta didik aktif pada kelas ini</div>
        </div>
      ` : `
        <div tabindex="0" role="region" aria-label="Tabel Leger Nilai PTS" class="table-wrapper">
          <table class="data-table">
            <thead>
              <tr>
                <th scope="col" style="width:42px;">No</th>
                <th scope="col" class="sticky-corner">Nama Peserta Didik</th>
                ${allMapel.map(m => `
                  <th scope="col" style="text-align:center;" title="${escapeHtml(m.nama_cetak_pts)}">
                    ${escapeHtml(m.kode_nilai_akademik || m.id_mapel)}
                  </th>
                `).join('')}
                <th scope="col" style="text-align:center;">Total</th>
                <th scope="col" style="text-align:center;">Rerata</th>
                <th scope="col" style="text-align:center;">S/I/A</th>
                <th scope="col">Cetak Tunggal</th>
              </tr>
            </thead>
            <tbody>
              ${siswaList.map((s, idx) => {
                const abs = s.ketidakhadiran || { sakit: 0, izin: 0, alpa: 0 };
                return `
                  <tr>
                    <td class="mono">${idx + 1}</td>
                    <th scope="row">
                      ${escapeHtml(s.nama)}
                      ${s.statusRoster === 'AKTIF_NON_DAPODIK' ? '<span class="tag tag-warn" style="margin-left:4px;">Belum Dapodik</span>' : ''}
                    </th>
                    ${allMapel.map(m => {
                      const val = s.nilaiMapel ? s.nilaiMapel[m.id_mapel] : null;
                      const low = val !== null && val !== undefined && val < Number(m.kktp_min || 70);
                      return `<td class="mono" style="text-align:center;${low ? 'color:var(--status-err-fg);font-weight:700;' : ''}">${val ?? '-'}</td>`;
                    }).join('')}
                    <td class="mono" style="text-align:center;font-weight:700;">${s.totalNilai ?? '-'}</td>
                    <td class="mono" style="text-align:center;">${s.rataRata ?? '-'}</td>
                    <td class="mono" style="text-align:center;font-size:0.75rem;">${abs.sakit}/${abs.izin}/${abs.alpa}</td>
                    <td>
                      <div style="display:flex;gap:4px;">
                        <button type="button" class="btn btn-ghost btn-sm btn-one-cover" data-idx="${idx}">Cover</button>
                        <button type="button" class="btn btn-tertiary btn-sm btn-one-rapor" data-idx="${idx}">Rapor</button>
                      </div>
                    </td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        </div>
      `}
    `;

    stageSlot.querySelectorAll('.btn-one-cover').forEach((btn) => {
      btn.addEventListener('click', () => {
        const s = siswaList[Number(btn.dataset.idx)];
        printCoverRaporPts({ raporData, siswaSubset: [s] });
      });
    });

    stageSlot.querySelectorAll('.btn-one-rapor').forEach((btn) => {
      btn.addEventListener('click', () => {
        const s = siswaList[Number(btn.dataset.idx)];
        printLembarRaporPts({
          raporData,
          siswaSubset: [s],
          opsiFaseAOverride: faseASel.value,
          tempatTanggalOverride: tglInp.value.trim()
        });
      });
    });
  }

  function renderCatatanTab() {
    if (!raporData) return;
    const editable = canEditWaliData(user, selectedKelas);
    const siswaList = raporData.siswa || [];

    stageSlot.innerHTML = `
      <div class="panel" style="margin-bottom:16px;display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:12px;">
        <div>
          <h2 class="section-title">Catatan Wali Kelas &amp; Verifikasi Ketidakhadiran Rapor</h2>
          <p class="section-desc">Ketidakhadiran ditarik otomatis dari rekap absensi digital; Wali Kelas dapat menyesuaikan angka atau menulis catatan motivasi siswa.</p>
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;">
          <button type="button" id="btn-print-catatan-wali" class="btn btn-ghost btn-sm">
            ${iconSvg('print')}
            <span>Cetak Catatan &amp; Absen (A4)</span>
          </button>
          ${editable ? `
            <button type="button" id="btn-save-catatan-wali" class="btn btn-primary btn-sm">Simpan Catatan &amp; Absen Rapor</button>
          ` : `<span class="tag">Hanya Wali Kelas / Operator dapat mengubah</span>`}
        </div>
      </div>

      <div tabindex="0" role="region" aria-label="Tabel catatan wali kelas" class="table-wrapper">
        <table class="data-table">
          <thead>
            <tr>
              <th scope="col" style="width:42px;">No</th>
              <th scope="col" class="sticky-corner">Nama Peserta Didik</th>
              <th scope="col" style="width:92px;">Sakit</th>
              <th scope="col" style="width:92px;">Izin</th>
              <th scope="col" style="width:92px;">Alpa</th>
              <th scope="col" style="min-width:280px;">Catatan Wali Kelas</th>
            </tr>
          </thead>
          <tbody id="wali-catatan-tbody">
            ${siswaList.map((s, idx) => {
              const sKey = s.nisn || s.kunci;
              const extra = waliExtraMap[sKey] || {};
              const abs = s.ketidakhadiran || { sakit: 0, izin: 0, alpa: 0 };
              return `
                <tr data-skey="${escapeHtml(sKey)}" data-nisn="${escapeHtml(s.nisn)}" data-kunci="${escapeHtml(s.kunci)}">
                  <td class="mono">${idx + 1}</td>
                  <th scope="row">${escapeHtml(s.nama)}</th>
                  <td><input type="number" min="0" data-f="sakit" value="${extra.sakitManual ?? abs.sakit ?? 0}" ${!editable ? 'disabled' : ''}></td>
                  <td><input type="number" min="0" data-f="izin" value="${extra.izinManual ?? abs.izin ?? 0}" ${!editable ? 'disabled' : ''}></td>
                  <td><input type="number" min="0" data-f="alpa" value="${extra.alpaManual ?? abs.alpa ?? 0}" ${!editable ? 'disabled' : ''}></td>
                  <td>
                    <input
                      type="text"
                      data-f="catatan"
                      value="${escapeHtml(s.catatanWali || '')}"
                      placeholder="Contoh: Terus pertahankan semangat belajar dan ketelitian."
                      ${!editable ? 'disabled' : ''}
                    >
                  </td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>
      </div>
    `;

    stageSlot.querySelector('#btn-print-catatan-wali').addEventListener('click', () => {
      const liveWaliMap = { ...waliExtraMap };
      stageSlot.querySelectorAll('#wali-catatan-tbody tr').forEach((tr) => {
        const sKey = tr.dataset.skey;
        liveWaliMap[sKey] = {
          ...(liveWaliMap[sKey] || {}),
          sakitManual: Number(tr.querySelector('[data-f="sakit"]').value || 0),
          izinManual: Number(tr.querySelector('[data-f="izin"]').value || 0),
          alpaManual: Number(tr.querySelector('[data-f="alpa"]').value || 0),
          catatanWali: tr.querySelector('[data-f="catatan"]').value.trim()
        };
      });
      printCatatanWaliPts({
        raporData,
        waliExtraMap: liveWaliMap,
        tempatTanggalOverride: tglInp.value.trim(),
        config: cfg
      });
    });

    stageSlot.querySelector('#btn-save-catatan-wali')?.addEventListener('click', async (e) => {
      const btn = e.currentTarget;
      btn.disabled = true;
      btn.textContent = 'Menyimpan...';
      try {
        const items = Array.from(stageSlot.querySelectorAll('#wali-catatan-tbody tr')).map((tr) => {
          const sKey = tr.dataset.skey;
          const prev = waliExtraMap[sKey] || {};
          return {
            nisn: tr.dataset.nisn,
            kunci: tr.dataset.kunci,
            ekskul: prev.ekskul || [],
            sakitManual: Number(tr.querySelector('[data-f="sakit"]').value || 0),
            izinManual: Number(tr.querySelector('[data-f="izin"]').value || 0),
            alpaManual: Number(tr.querySelector('[data-f="alpa"]').value || 0),
            catatanWali: tr.querySelector('[data-f="catatan"]').value.trim()
          };
        });

        await callApi('saveEkskulWaliBatch', {
          kelas: selectedKelas,
          tahunPelajaran: tp,
          semester: sem,
          items
        });
        showBanner('Catatan Wali Kelas dan ketidakhadiran rapor berhasil disimpan.', 'is-success');
        await loadRaporData();
      } catch (err) {
        showBanner(err.message, 'is-error');
        btn.disabled = false;
        btn.textContent = 'Simpan Catatan & Absen Rapor';
      }
    });
  }

  function renderActive() {
    if (activeTab === 'catatan') renderCatatanTab();
    else renderLegerTab();
  }

  function switchTab(tabId) {
    activeTab = tabId;
    tabBtns.forEach((b) => {
      const sel = b.dataset.tab === tabId;
      b.setAttribute('aria-selected', sel ? 'true' : 'false');
      if (sel) stageSlot.setAttribute('aria-labelledby', b.id);
    });
    renderActive();
  }

  async function loadRaporData() {
    stageSlot.innerHTML = `
      <div class="state-box" aria-busy="true">
        <div class="state-box-title">Menghimpun Leger 10 Muatan Pelajaran ${escapeHtml(selectedKelas)}...</div>
        <p class="state-box-desc">Menghitung nilai Rapor PTS seluruh mata pelajaran, Total Nilai, dan rekap ketidakhadiran.</p>
      </div>
    `;
    try {
      const [ptsRes, waliRes] = await Promise.all([
        callApi('getRaporPtsKelas', {
          kelas: selectedKelas,
          tahunPelajaran: tp,
          semester: sem
        }),
        callApi('getEkskulWali', {
          kelas: selectedKelas,
          tahunPelajaran: tp,
          semester: sem
        })
      ]);
      raporData = ptsRes;
      waliExtraMap = (waliRes && waliRes.items) || {};
      appState.selectedKelas = selectedKelas;
      renderActive();
    } catch (err) {
      stageSlot.innerHTML = `
        <div class="state-box">
          <div class="state-box-title" style="color:var(--status-err-fg);">Gagal memuat Leger Rapor PTS</div>
          <p class="state-box-desc">${escapeHtml(err.message)}</p>
          <button type="button" id="pts-retry-btn" class="btn btn-primary btn-sm">Coba Lagi</button>
        </div>
      `;
      stageSlot.querySelector('#pts-retry-btn')?.addEventListener('click', loadRaporData);
    }
  }

  tabBtns.forEach((btn, idx) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
    btn.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        e.preventDefault();
        const dir = e.key === 'ArrowRight' ? 1 : -1;
        const next = tabBtns[(idx + dir + tabBtns.length) % tabBtns.length];
        next.focus();
        switchTab(next.dataset.tab);
      }
    });
  });

  kelasSel.addEventListener('change', () => {
    selectedKelas = kelasSel.value;
    loadRaporData();
  });

  container.querySelector('#pts-reload-btn').addEventListener('click', loadRaporData);

  container.querySelector('#pts-print-leger-btn').addEventListener('click', () => {
    if (!raporData) return;
    printTabelLegerPts({
      raporData: {
        ...raporData,
        tempatTanggalPts: tglInp.value.trim() || raporData.tempatTanggalPts
      },
      config: cfg
    });
  });

  container.querySelector('#pts-print-cover-all').addEventListener('click', () => {
    if (!raporData) return;
    printCoverRaporPts({ raporData });
  });

  container.querySelector('#pts-print-rapor-all').addEventListener('click', () => {
    if (!raporData) return;
    printLembarRaporPts({
      raporData,
      opsiFaseAOverride: faseASel.value,
      tempatTanggalOverride: tglInp.value.trim()
    });
  });

  container.querySelector('#pts-xlsx-btn').addEventListener('click', async (e) => {
    if (!raporData) return;
    const btn = e.currentTarget;
    btn.disabled = true;
    try {
      await downloadLegerPtsExcel(raporData);
      showBanner(`Leger Excel ${raporData.kelas} berhasil diunduh.`, 'is-success');
    } catch (err) {
      showBanner(err.message, 'is-error');
    } finally {
      btn.disabled = false;
    }
  });

  loadRaporData();
}
