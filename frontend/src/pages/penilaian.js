import { callApi, invalidateReadCache } from '../lib/api.js';
import { escapeHtml, openModal, iconSvg, announcePolite } from '../lib/ui.js';
import {
  printDaftarTp,
  printAsesmenFormatif,
  printSumatifHarian,
  printNilaiPtsMapel,
  printNilaiSasMapel
} from '../print/penilaianPrint.js';
import { printBlankoPenilaian } from '../print/blankoPenilaianPrint.js';

import { evaluateEraporRowValidity } from '../lib/eraporExcel.js';
import { isMapelApplicableForKelas } from '../../lib/jadwalEngine.js';
import { canEditMapelForUser } from '../../lib/mapelAccess.js';

function ketuntasanTp(student, tps, kktp) {
  if (!tps.length) return 'Belum ada TP';
  const scores = tps.map(t => student.nilaiPerTp?.[t.idTp]).filter(v => v != null);
  const passed = scores.filter(v => v >= kktp).length;
  const missing = tps.length - scores.length;
  const summary = `${passed}/${tps.length} tuntas`;
  if (missing) return `${summary}, ${missing} belum dinilai`;
  if (!passed) return `${summary}, perlu remedial`;
  return passed === tps.length ? `${summary} (semua TP)` : `${summary}, ${tps.length - passed} belum tuntas`;
}

const FONDASI_FASE_A = [
  { code: 'FONDASI_1', label: '1. Mengenal nilai agama dan budi pekerti' },
  { code: 'FONDASI_2', label: '2. Kematangan emosi untuk berkegiatan di lingkungan belajar' },
  { code: 'FONDASI_3', label: '3. Keterampilan sosial dan bahasa yang memadai untuk berinteraksi sehat' },
  { code: 'FONDASI_4', label: '4. Pemaknaan terhadap belajar yang positif' },
  { code: 'FONDASI_5', label: '5. Pengembangan keterampilan motorik dan perawatan diri yang memadai' },
  { code: 'FONDASI_6', label: '6. Kematangan kognitif untuk melakukan kegiatan belajar' }
];

const KKTP_MODES = [
  {
    id: 'DESKRIPSI',
    label: 'Deskripsi Kriteria',
    presets: ['Memadai (Tuntas)', 'Belum Memadai (Perlu Bimbingan)']
  },
  {
    id: 'RUBRIK',
    label: 'Rubrik 4 Tingkat',
    presets: ['Mahir', 'Cakap', 'Layak', 'Baru Berkembang']
  },
  {
    id: 'INTERVAL',
    label: 'Interval Nilai',
    presets: ['86-100 (Sangat Baik)', '70-85 (Sudah Mencapai)', '0-69 (Perlu Intervensi)']
  },
  {
    id: 'PERSENTASE',
    label: 'Persentase Ketercapaian',
    presets: ['>= 80% Kriteria Tercapai', '60%-79% Kriteria Tercapai', '< 60% Kriteria Tercapai']
  }
];

const VALID_PENILAIAN_TABS = ['tp', 'formatif', 'sumatif', 'pts', 'sas'];

function roundHalfUpClient(num) {
  const n = Number(num);
  if (!isFinite(n)) return 0;
  return Math.floor(n + 0.5 + 1e-9);
}

function parseScoreVal(raw) {
  if (raw === null || raw === undefined) return null;
  const s = String(raw).trim().replace(',', '.');
  if (!s || s === '-') return null;
  const n = Number(s);
  if (!isFinite(n)) return null;
  return Math.max(0, Math.min(100, Math.round(n * 100) / 100));
}

function todayIso() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function canEditMapelClient(user, kelas, mapel, mapelMetaList, guruMapelByKelas = null) {
  return canEditMapelForUser(user, kelas, mapel, mapelMetaList, guruMapelByKelas);
}

// Mengikat navigasi panah/Enter dan tempel blok angka dari Excel/Google Sheets pada grid input nilai.
function bindSpreadsheetGrid(rootEl, inputSelector, onCellChanged) {
  const getMatrix = () => {
    const map = {};
    let maxR = -1;
    let maxC = -1;
    rootEl.querySelectorAll(inputSelector).forEach((inp) => {
      const r = Number(inp.dataset.r);
      const c = Number(inp.dataset.c);
      if (!map[r]) map[r] = {};
      map[r][c] = inp;
      if (r > maxR) maxR = r;
      if (c > maxC) maxC = c;
    });
    return { map, maxR, maxC };
  };

  rootEl.querySelectorAll(inputSelector).forEach((inp) => {
    inp.addEventListener('keydown', (e) => {
      const r = Number(inp.dataset.r);
      const c = Number(inp.dataset.c);
      const { map, maxR, maxC } = getMatrix();
      let target = null;

      if (e.key === 'Enter' || e.key === 'ArrowDown') {
        e.preventDefault();
        target = map[Math.min(maxR, r + 1)]?.[c];
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        target = map[Math.max(0, r - 1)]?.[c];
      } else if (e.key === 'ArrowRight' && (inp.selectionStart === inp.value.length || inp.type === 'number')) {
        target = map[r]?.[Math.min(maxC, c + 1)];
        if (target) e.preventDefault();
      } else if (e.key === 'ArrowLeft' && (inp.selectionStart === 0 || inp.type === 'number')) {
        target = map[r]?.[Math.max(0, c - 1)];
        if (target) e.preventDefault();
      }

      if (target && !target.disabled) {
        target.focus();
        if (target.select) target.select();
      }
    });

    inp.addEventListener('paste', (e) => {
      if (inp.disabled || inp.readOnly) return;
      const text = (e.clipboardData || window.clipboardData)?.getData('text') || '';
      if (!text.includes('\t') && !text.includes('\n')) return;

      e.preventDefault();
      const startR = Number(inp.dataset.r);
      const startC = Number(inp.dataset.c);
      const { map } = getMatrix();

      const rows = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
      if (rows.length > 1 && rows[rows.length - 1] === '') rows.pop();

      let filled = 0;
      rows.forEach((line, dr) => {
        const cols = line.split('\t');
        cols.forEach((cellVal, dc) => {
          const dest = map[startR + dr]?.[startC + dc];
          if (!dest || dest.disabled || dest.readOnly) return;
          const parsed = parseScoreVal(cellVal);
          dest.value = parsed !== null ? String(parsed) : '';
          dest.classList.add('is-dirty');
          onCellChanged(dest);
          filled++;
        });
      });

      if (filled > 0) {
        announcePolite(`${filled} sel nilai berhasil ditempel dari papan klip.`);
      }
    });
  });
}

function calcLivePtsValue(rerataHarian, nilaiPtsInput, mode, bH, bU) {
  const ptsVal = parseScoreVal(nilaiPtsInput);
  if (mode === 'MODE_1_MURNI_PTS') {
    return ptsVal !== null ? roundHalfUpClient(ptsVal) : null;
  }
  if (bU === 0 && rerataHarian !== null) return roundHalfUpClient(rerataHarian);
  if (bH === 0 && ptsVal !== null) return roundHalfUpClient(ptsVal);
  if (rerataHarian !== null && ptsVal !== null && (bH + bU) > 0) {
    return roundHalfUpClient(((bH * rerataHarian) + (bU * ptsVal)) / (bH + bU));
  }
  return null;
}

function calcLiveSasValue(student, nilaiSasInput, metode, masterTp, kktpMin, weights = [50, 0, 50]) {
  const sasVal = parseScoreVal(nilaiSasInput);
  const nilaiPerTp = student.nilaiPerTp || {};
  let baseSumatif = student.rerataHarianSemester !== null && student.rerataHarianSemester !== undefined
    ? Number(student.rerataSemesterRaw ?? student.rerataHarianSemester)
    : null;

  if (metode === 'BOBOT_TP' && masterTp.length > 0) {
    let sBobot = 0;
    let wBobot = 0;
    masterTp.forEach((tpObj) => {
      const sc = nilaiPerTp[tpObj.idTp];
      if (sc !== null && sc !== undefined) {
        const bw = Number(tpObj.bobotPersen) > 0 ? Number(tpObj.bobotPersen) : 1;
        sBobot += Number(sc) * bw;
        wBobot += bw;
      }
    });
    if (wBobot > 0) baseSumatif = sBobot / wBobot;
  } else if (metode === 'PERSEN_TUNTAS_TP' && masterTp.length > 0) {
    const dinilai = masterTp.filter(tpObj => nilaiPerTp[tpObj.idTp] !== null && nilaiPerTp[tpObj.idTp] !== undefined);
    if (dinilai.length > 0) {
      const tuntas = dinilai.filter(tpObj => Number(nilaiPerTp[tpObj.idTp]) >= kktpMin).length;
      baseSumatif = (tuntas / dinilai.length) * 100;
    }
  }

  let total = 0;
  let divisor = 0;
  [baseSumatif, student.nilaiUjianPts, sasVal].forEach((value, i) => {
    if (value == null || !weights[i]) return;
    total += value * weights[i];
    divisor += weights[i];
  });
  if (!divisor) return null;
  const nilaiAkhirRaw = total / divisor;
  return Math.min(100, Math.max(1, roundHalfUpClient(nilaiAkhirRaw)));
}

export function renderPenilaianPage(container, appState, initialTab = 'sumatif', onTabSync = null) {
  const { bootstrap } = appState;
  const user = bootstrap.user || {};
  const cfg = bootstrap.config || {};
  const kepsek = bootstrap.kepsek || null;
  const tp = cfg.tahun_pelajaran || '2026/2027';
  const sem = String(cfg.semester_aktif || 'I').toUpperCase();
  const kelasList = bootstrap.kelasList || [];
  const mapelMeta = bootstrap.mapelMeta || [];
  const guruMapelByKelas = bootstrap.guruMapelByKelas || {};

  if (kelasList.length === 0 || mapelMeta.length === 0) {
    container.innerHTML = `
      <div class="page-header">
        <div>
          <div class="page-eyebrow">Kurikulum &amp; Asesmen</div>
          <h1 class="page-title">Input Nilai &amp; Asesmen</h1>
        </div>
      </div>
      <div class="state-box">
        <div class="state-box-title">Kelas atau metadata mata pelajaran belum tersedia</div>
        <p class="state-box-desc">Pastikan akun Anda memiliki kelas di db_gtk dan metadata mapel telah diinisialisasi.</p>
      </div>
    `;
    return;
  }

  let selectedKelas = appState.selectedKelas && kelasList.includes(appState.selectedKelas)
    ? appState.selectedKelas
    : kelasList[0];

  const getMapelForKelas = (kls) => mapelMeta.filter(m => isMapelApplicableForKelas(m, kls));
  const initialMapelList = getMapelForKelas(selectedKelas);
  const defaultMapelObj = initialMapelList.find(m =>
    canEditMapelClient(user, selectedKelas, m.mapel_db_gtk || m.nama_cetak_pts, mapelMeta, guruMapelByKelas)
  ) || initialMapelList[0] || mapelMeta[0];
  let selectedMapel = defaultMapelObj.mapel_db_gtk || defaultMapelObj.nama_cetak_pts;

  let activeTab = VALID_PENILAIAN_TABS.includes(initialTab) ? initialTab : 'sumatif';
  let showRemedialCols = false;
  let rekapBundle = null;
  let formatifList = [];
  let dirtyHarianMap = {};
  let dirtyPtsMap = {};
  let dirtySasMap = {};
  let editingColHeader = null;

  const tabDefs = [
    { id: 'tp', label: '1. Daftar TP' },
    { id: 'formatif', label: '2. Formatif' },
    { id: 'sumatif', label: '3. Sumatif Harian' },
    { id: 'pts', label: '4. Nilai PTS' },
    { id: 'sas', label: '5. Nilai SAS' }
  ];

  container.innerHTML = `
    <section class="pnl-workspace-card" aria-label="Navigasi dan pemilih kelas mata pelajaran">
      <div class="pnl-ws-head">
        <div class="pnl-ws-identity">
          <h1 class="pnl-ws-title">Penilaian</h1>
          <div class="pnl-picker-group">
            <select id="pnl-kelas-sel" aria-label="Rombel atau Kelas" class="pnl-picker-sel pnl-picker-kelas">
              ${kelasList.map(k => `<option value="${escapeHtml(k)}" ${k === selectedKelas ? 'selected' : ''}>${escapeHtml(k)}</option>`).join('')}
            </select>
            <span class="pnl-picker-sep" aria-hidden="true"></span>
            <select id="pnl-mapel-sel" aria-label="Muatan Pelajaran" class="pnl-picker-sel pnl-picker-mapel">
              ${initialMapelList.map(m => {
                const val = m.mapel_db_gtk || m.nama_cetak_pts;
                return `<option value="${escapeHtml(val)}" ${val === selectedMapel ? 'selected' : ''}>[${escapeHtml(m.kategori_pts)}] ${escapeHtml(m.nama_cetak_pts)}</option>`;
              }).join('')}
            </select>
          </div>
          <div id="pnl-access-badge" class="pnl-badge-slot"></div>
        </div>
        <div class="pnl-ws-utils">
          <button type="button" id="pnl-print-blanko-all" class="pnl-util-btn">
            ${iconSvg('print')}
            <span>Cetak Blanko Penilaian</span>
          </button>
          <button type="button" id="pnl-reload-btn" class="pnl-util-btn" title="Muat ulang data">
            ${iconSvg('refresh')}
            <span>Muat Ulang</span>
          </button>
          <span class="pnl-util-sep" aria-hidden="true"></span>
          <a href="#rapor-pts" class="pnl-util-link">Rapor PTS</a>
          <a href="#erapor" class="pnl-util-link">Feeder e-Rapor</a>
        </div>
      </div>

      <div class="carbon-tabs pnl-ws-tabs" role="tablist" aria-label="Tahapan Penilaian Mata Pelajaran">
        ${tabDefs.map((t) => {
          const isSel = t.id === activeTab;
          return `
            <button
              type="button"
              role="tab"
              class="carbon-tab"
              id="pnl-tab-${t.id}"
              data-tab="${t.id}"
              aria-selected="${isSel ? 'true' : 'false'}"
              tabindex="${isSel ? '0' : '-1'}"
            >${escapeHtml(t.label)}</button>
          `;
        }).join('')}
      </div>
    </section>

    <div id="pnl-banner-slot" aria-live="polite"></div>

    <div id="pnl-stage" role="tabpanel" aria-labelledby="pnl-tab-${activeTab}"></div>

    <dialog id="nh-col-dialog" class="carbon-dialog" closedby="any" aria-labelledby="nh-col-title">
      <div class="carbon-dialog-head">
        <h1 id="nh-col-title">Atur Kolom Sumatif Harian</h1>
        <button type="button" class="btn btn-ghost btn-sm btn-close-nhcol" aria-label="Tutup dialog">${iconSvg('close')}</button>
      </div>
      <form id="nh-col-form" novalidate>
        <div class="carbon-dialog-body">
          <div id="nh-col-err"></div>
          <input type="hidden" id="nh-f-id">
          <div class="split-2col">
            <div class="field">
              <label for="nh-f-nama">Nama Kolom (Singkat)</label>
              <input type="text" id="nh-f-nama" required data-error="nh-f-nama-err" placeholder="Otomatis dari Kode TP (mis. TP-1)">
              <div id="nh-f-nama-err" class="error-msg">Nama kolom penilaian wajib diisi.</div>
            </div>
            <div class="field">
              <label for="nh-f-tp">Tujuan Pembelajaran (TP) Terkait</label>
              <select id="nh-f-tp"></select>
            </div>
          </div>
          <div class="split-2col">
            <div class="field">
              <label for="nh-f-teknik">Teknik Asesmen</label>
              <select id="nh-f-teknik">
                <option value="TES_TULIS">Tes Tulis</option>
                <option value="TES_LISAN">Tes Lisan</option>
                <option value="PRAKTIK">Praktik / Kinerja</option>
                <option value="PROYEK">Proyek</option>
                <option value="PRODUK">Produk</option>
              </select>
            </div>
            <div class="field">
              <label for="nh-f-tgl">Tanggal Pelaksanaan</label>
              <input type="date" id="nh-f-tgl">
            </div>
          </div>
          <div class="split-2col">
            <div class="field">
              <label for="nh-f-bobot">Bobot Kolom</label>
              <input type="number" id="nh-f-bobot" min="0.1" max="100" step="0.1" value="1">
            </div>
            <div style="display:flex;align-items:flex-end;">
              <label class="checkbox-row" for="nh-f-masuk-pts">
                <input type="checkbox" id="nh-f-masuk-pts" checked>
                <span>Ikut masuk hitungan Rapor PTS</span>
              </label>
            </div>
          </div>
        </div>
        <div class="carbon-dialog-foot">
          <button type="button" id="nh-col-delete-btn" class="btn btn-danger" style="margin-right:auto;display:none;">Hapus Kolom</button>
          <button type="button" class="btn btn-ghost btn-close-nhcol">Batal</button>
          <button type="submit" id="nh-col-save-btn" class="btn btn-primary">Simpan Kolom</button>
        </div>
      </form>
    </dialog>
  `;

  const bannerSlot = container.querySelector('#pnl-banner-slot');
  const stageSlot = container.querySelector('#pnl-stage');
  const accessBadgeSlot = container.querySelector('#pnl-access-badge');
  const kelasSel = container.querySelector('#pnl-kelas-sel');
  const mapelSel = container.querySelector('#pnl-mapel-sel');
  const tabBtns = Array.from(container.querySelectorAll('.carbon-tab'));

  const nhDialog = container.querySelector('#nh-col-dialog');
  const nhForm = container.querySelector('#nh-col-form');

  function showBanner(msg, kind = 'is-success') {
    bannerSlot.innerHTML = msg
      ? `<div class="notice-banner ${kind}">${escapeHtml(msg)}</div>`
      : '';
    if (msg) announcePolite(msg);
  }

  async function triggerPrintBlanko(jenis, btnEl = null) {
    if (!rekapBundle) {
      showBanner('Data kelas belum siap. Silakan tunggu sebentar.', 'is-warning');
      return;
    }
    const prevHtml = btnEl ? btnEl.innerHTML : '';
    if (btnEl) {
      btnEl.disabled = true;
      btnEl.setAttribute('aria-busy', 'true');
    }
    try {
      const masterTp = rekapBundle.masterTp || [];
      let atpItems = [];
      if (masterTp.length === 0) {
        try {
          const atpRes = await callApi('getAtpList', {
            kelas: selectedKelas,
            mapel: selectedMapel,
            tahunPelajaran: tp,
            semester: sem
          });
          atpItems = Array.isArray(atpRes?.items) ? atpRes.items : [];
        } catch {
          atpItems = [];
        }
      }
      printBlankoPenilaian({
        jenis,
        siswaList: rekapBundle.siswa || [],
        masterTp,
        atpItems,
        kelas: selectedKelas,
        mapel: selectedMapel,
        kktpMin: rekapBundle.kktpMin || 70,
        tahunPelajaran: tp,
        semester: sem,
        user,
        kepsek,
        config: cfg
      });
    } finally {
      if (btnEl) {
        btnEl.disabled = false;
        btnEl.removeAttribute('aria-busy');
        btnEl.innerHTML = prevHtml;
      }
    }
  }

  function isEditableNow() {
    if (!rekapBundle) return false;
    const roleOk = canEditMapelClient(user, selectedKelas, selectedMapel, mapelMeta, guruMapelByKelas);
    if (!roleOk) return false;
    if (rekapBundle.setting?.dikunciAdmin && user.role !== 'ADMIN') return false;
    return true;
  }

  function updateAccessBadge() {
    if (!rekapBundle) {
      accessBadgeSlot.innerHTML = '';
      return;
    }
    const locked = Boolean(rekapBundle.setting?.dikunciAdmin);
    const canEditRole = canEditMapelClient(user, selectedKelas, selectedMapel, mapelMeta, guruMapelByKelas);
    if (locked && user.role !== 'ADMIN') {
      accessBadgeSlot.innerHTML = `<span class="tag tag-warn">Dikunci Operator (Baca Saja)</span>`;
    } else if (!canEditRole) {
      accessBadgeSlot.innerHTML = `<span class="tag">Mode Lihat Saja</span>`;
    } else {
      accessBadgeSlot.innerHTML = `<span class="tag tag-ok">Mode Edit Aktif | KKTP ${rekapBundle.kktpMin || 70}</span>`;
    }
  }

  // Tab 1: Tujuan Pembelajaran (pn_master_tp)
  function renderTpTab() {
    const editable = isEditableNow();
    const tpDraft = (rekapBundle.masterTp || []).map(t => ({ ...t }));

    const countDuplicateTp = () => {
      const seen = new Set();
      let dups = 0;
      tpDraft.forEach((t) => {
        const k = String(t.kodeTp || '').trim().toUpperCase() || String(t.deskripsiTp || '').trim().toLowerCase();
        if (!k) return;
        if (seen.has(k)) dups += 1;
        else seen.add(k);
      });
      return dups;
    };

    const drawTpRows = () => {
      const dupCount = countDuplicateTp();
      stageSlot.innerHTML = `
        <div class="panel">
          <div class="section-head">
            <div>
              <h2 class="section-title">Daftar Tujuan Pembelajaran (${escapeHtml(selectedKelas)} - ${escapeHtml(selectedMapel)})</h2>
              <p class="section-desc">Digunakan untuk pengaitan Sumatif Harian, perhitungan bobot TP, serta penentuan otomatis capaian tertinggi (T) dan perlu peningkatan (R) pada ekspor e-Rapor.</p>
            </div>
            <div style="display:flex;flex-wrap:wrap;gap:8px;">
              <button type="button" id="btn-print-tp" class="btn btn-ghost btn-sm">
                ${iconSvg('print')}
                <span>Cetak Daftar TP (A4)</span>
              </button>
              <button type="button" id="btn-print-blanko-tp" class="btn btn-ghost btn-sm">
                ${iconSvg('print')}
                <span>Cetak Blanko</span>
              </button>
              ${editable && dupCount > 0 ? `
                <button type="button" id="btn-dedup-tp" class="btn btn-danger btn-sm">Bersihkan TP Ganda (${dupCount})</button>
              ` : ''}
              ${editable ? `
                <button type="button" id="btn-add-tp" class="btn btn-tertiary btn-sm">${iconSvg('plus')}<span>Tambah Baris TP</span></button>
                <button type="button" id="btn-save-tp" class="btn btn-primary btn-sm">Simpan Daftar TP</button>
              ` : ''}
            </div>
          </div>

          ${tpDraft.length === 0 ? `
            <div class="state-box" style="margin-top:12px;">
              <div class="state-box-title">Belum ada Tujuan Pembelajaran (TP) pada mata pelajaran ini</div>
              <p class="state-box-desc">Klik tombol Tambah Baris TP untuk mengisi rumusan TP semester ini, atau impor otomatis dari template e-Rapor pada menu Feeder Excel e-Rapor.</p>
            </div>
          ` : `
            <div tabindex="0" role="region" aria-label="Tabel Tujuan Pembelajaran" class="table-wrapper" style="margin-top:12px;">
              <table class="data-table">
                <thead>
                  <tr>
                    <th scope="col" style="width:110px;">Kode TP</th>
                    <th scope="col">Deskripsi Lengkap Tujuan Pembelajaran</th>
                    <th scope="col" style="width:110px;">Bobot (%)</th>
                    <th scope="col" style="width:130px;">Masuk PTS</th>
                    ${editable ? `<th scope="col" style="width:90px;">Hapus</th>` : ''}
                  </tr>
                </thead>
                <tbody id="tp-tbody">
                  ${tpDraft.map((t, i) => `
                    <tr data-idx="${i}">
                      <td><input type="text" data-f="kodeTp" value="${escapeHtml(t.kodeTp || ('TP-' + (i + 1)))}" aria-label="Kode TP baris ${i + 1}" ${!editable ? 'disabled' : ''}></td>
                      <td><input type="text" data-f="deskripsiTp" value="${escapeHtml(t.deskripsiTp || '')}" placeholder="Contoh: Peserta didik mampu..." aria-label="Deskripsi TP baris ${i + 1}" ${!editable ? 'disabled' : ''}></td>
                      <td><input type="number" min="0" max="100" data-f="bobotPersen" value="${Number(t.bobotPersen || 0)}" aria-label="Bobot persen TP baris ${i + 1}" ${!editable ? 'disabled' : ''}></td>
                      <td style="text-align:center;">
                        <input type="checkbox" data-f="masukPts" ${t.masukPts !== false ? 'checked' : ''} style="width:20px;height:20px;" ${!editable ? 'disabled' : ''} aria-label="Masuk PTS baris ${i + 1}">
                      </td>
                      ${editable ? `
                        <td><button type="button" class="btn btn-ghost btn-sm btn-remove-tp" data-idx="${i}">Hapus</button></td>
                      ` : ''}
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            </div>
          `}
        </div>
      `;

      const syncFromDom = () => {
        stageSlot.querySelectorAll('#tp-tbody tr').forEach((tr) => {
          const idx = Number(tr.dataset.idx);
          if (!tpDraft[idx]) return;
          tpDraft[idx].kodeTp = tr.querySelector('[data-f="kodeTp"]').value.trim();
          tpDraft[idx].deskripsiTp = tr.querySelector('[data-f="deskripsiTp"]').value.trim();
          tpDraft[idx].bobotPersen = Number(tr.querySelector('[data-f="bobotPersen"]').value || 0);
          tpDraft[idx].masukPts = tr.querySelector('[data-f="masukPts"]').checked;
        });
      };

      stageSlot.querySelector('#btn-print-tp').addEventListener('click', () => {
        syncFromDom();
        printDaftarTp({
          tpList: tpDraft,
          kelas: selectedKelas,
          mapel: selectedMapel,
          kktpMin: rekapBundle.kktpMin || 70,
          tahunPelajaran: tp,
          semester: sem,
          config: cfg,
          user,
          kepsek
        });
      });

      stageSlot.querySelector('#btn-print-blanko-tp').addEventListener('click', (e) => {
        triggerPrintBlanko('tp', e.currentTarget);
      });

      stageSlot.querySelector('#btn-dedup-tp')?.addEventListener('click', () => {
        syncFromDom();
        const before = tpDraft.length;
        const grouped = new Map();
        tpDraft.forEach((t, idx) => {
          const k = String(t.kodeTp || '').trim().toUpperCase() || `ROW::${idx}`;
          const score = (String(t.uuidTpRow4 || '').trim() ? 100 : 0) + (Number(t.bobotPersen || 0) > 0 ? 10 : 0);
          if (!grouped.has(k) || score > grouped.get(k).score) {
            grouped.set(k, { item: t, score, firstIdx: grouped.has(k) ? grouped.get(k).firstIdx : idx });
          }
        });
        const cleaned = Array.from(grouped.values())
          .sort((a, b) => a.firstIdx - b.firstIdx)
          .map(v => v.item);
        const removed = before - cleaned.length;
        tpDraft.splice(0, tpDraft.length, ...cleaned);
        drawTpRows();
        showBanner(`${removed} baris TP ganda telah dibersihkan dari tabel. Klik "Simpan Daftar TP" untuk menyimpan perubahan.`, 'is-success');
      });

      stageSlot.querySelector('#btn-add-tp')?.addEventListener('click', () => {
        syncFromDom();
        tpDraft.push({
          idTp: '',
          kodeTp: 'TP-' + (tpDraft.length + 1),
          deskripsiTp: '',
          bobotPersen: 0,
          masukPts: true
        });
        drawTpRows();
      });

      stageSlot.querySelectorAll('.btn-remove-tp').forEach((btn) => {
        btn.addEventListener('click', () => {
          syncFromDom();
          tpDraft.splice(Number(btn.dataset.idx), 1);
          drawTpRows();
        });
      });

      stageSlot.querySelector('#btn-save-tp')?.addEventListener('click', async (e) => {
        syncFromDom();
        const btn = e.currentTarget;
        btn.disabled = true;
        btn.textContent = 'Menyimpan...';
        try {
          await callApi('saveMasterTpBatch', {
            kelas: selectedKelas,
            mapel: selectedMapel,
            tahunPelajaran: tp,
            semester: sem,
            items: tpDraft
          });
          showBanner('Daftar Tujuan Pembelajaran berhasil disimpan.', 'is-success');
          await loadAllBundle();
        } catch (err) {
          showBanner(err.message, 'is-error');
          btn.disabled = false;
          btn.textContent = 'Simpan Daftar TP';
        }
      });
    };

    drawTpRows();
  }

  // Tab 2: Asesmen Formatif & 6 Kemampuan Fondasi Fase A (pn_formatif)
  function renderFormatifTab() {
    const isFaseA = String(rekapBundle.fase || '').toUpperCase() === 'A';
    const editable = canEditMapelClient(user, selectedKelas, selectedMapel, mapelMeta, guruMapelByKelas);
    const tps = rekapBundle.masterTp || [];
    const siswaList = rekapBundle.siswa || [];

    let jenisFmt = isFaseA ? 'ASESMEN_AWAL_FONDASI' : 'FORMATIF_PROSES';
    let targetRef = isFaseA
      ? FONDASI_FASE_A[0].code
      : (tps[0]?.idTp || 'UMUM');
    let kktpMode = 'RUBRIK';

    const drawFormatif = () => {
      const modeObj = KKTP_MODES.find(m => m.id === kktpMode) || KKTP_MODES[0];

      const existingByStudent = {};
      formatifList
        .filter(f => f.jenis === jenisFmt && (f.idTp || 'UMUM') === targetRef)
        .forEach((f) => {
          existingByStudent[f.nisn] = f;
        });

      stageSlot.innerHTML = `
        <div class="notice-banner">
          <div>
            <strong>Pemisahan Tegas Formatif (PPA Edisi Revisi 2025):</strong>
            Catatan asesmen formatif dan asesmen awal kemampuan fondasi hanya dipakai untuk umpan balik perbaikan pembelajaran serta <strong>tidak pernah masuk atau menjadi pembagi nilai rapor</strong>.
          </div>
        </div>

        <div class="toolbar-row">
          <div class="field">
            <label for="fmt-jenis-sel">Jenis Asesmen Formatif</label>
            <select id="fmt-jenis-sel">
              <option value="FORMATIF_PROSES" ${jenisFmt === 'FORMATIF_PROSES' ? 'selected' : ''}>Formatif Proses Pembelajaran (per TP)</option>
              <option value="ASESMEN_AWAL_FONDASI" ${jenisFmt === 'ASESMEN_AWAL_FONDASI' ? 'selected' : ''}>
                Asesmen Awal 6 Kemampuan Fondasi ${isFaseA ? '(Fase A)' : '(Transisi/Diagnostik)'}
              </option>
            </select>
          </div>

          <div class="field" style="flex:2 1 240px;">
            <label for="fmt-ref-sel">${jenisFmt === 'ASESMEN_AWAL_FONDASI' ? 'Dimensi Kemampuan Fondasi' : 'Tujuan Pembelajaran (TP)'}</label>
            <select id="fmt-ref-sel">
              ${jenisFmt === 'ASESMEN_AWAL_FONDASI'
                ? FONDASI_FASE_A.map(fd => `<option value="${fd.code}" ${fd.code === targetRef ? 'selected' : ''}>${escapeHtml(fd.label)}</option>`).join('')
                : (tps.length > 0
                  ? tps.map(t => `<option value="${escapeHtml(t.idTp)}" ${t.idTp === targetRef ? 'selected' : ''}>${escapeHtml(t.kodeTp)} - ${escapeHtml(t.deskripsiTp)}</option>`).join('')
                  : `<option value="UMUM">Observasi Umum Mata Pelajaran</option>`)}
            </select>
          </div>

          <div class="field">
            <label for="fmt-kktp-sel">Pendekatan KKTP (4 Opsi)</label>
            <select id="fmt-kktp-sel">
              ${KKTP_MODES.map(m => `<option value="${m.id}" ${m.id === kktpMode ? 'selected' : ''}>${escapeHtml(m.label)}</option>`).join('')}
            </select>
          </div>

          <button type="button" id="btn-print-fmt" class="btn btn-ghost">
            ${iconSvg('print')}
            <span>Cetak Formatif (A4)</span>
          </button>

          <button type="button" id="btn-print-blanko-fmt" class="btn btn-ghost">
            ${iconSvg('print')}
            <span>Cetak Blanko</span>
          </button>

          ${editable ? `
            <button type="button" id="btn-save-fmt" class="btn btn-primary">Simpan Catatan Formatif</button>
          ` : ''}
        </div>

        <div tabindex="0" role="region" aria-label="Tabel asesmen formatif peserta didik" class="table-wrapper">
          <table class="data-table">
            <thead>
              <tr>
                <th scope="col" style="width:46px;">No</th>
                <th scope="col" class="sticky-corner">Nama Peserta Didik</th>
                <th scope="col" style="min-width:210px;">Tingkat Ketercapaian (${escapeHtml(modeObj.label)})</th>
                <th scope="col" style="min-width:220px;">Catatan Observasi Guru</th>
                <th scope="col" style="min-width:200px;">Tindak Lanjut / Intervensi</th>
              </tr>
            </thead>
            <tbody id="fmt-tbody">
              ${siswaList.map((s, idx) => {
                const sKey = s.nisn || s.kunci;
                const rec = existingByStudent[sKey] || {};
                return `
                  <tr data-skey="${escapeHtml(sKey)}" data-nisn="${escapeHtml(s.nisn)}" data-kunci="${escapeHtml(s.kunci)}" data-id="${escapeHtml(rec.id || '')}">
                    <td class="mono">${idx + 1}</td>
                    <th scope="row">${escapeHtml(s.nama)}</th>
                    <td>
                      <input
                        type="text"
                        data-f="levelKktp"
                        list="fmt-preset-list"
                        value="${escapeHtml(rec.levelKktp || '')}"
                        placeholder="Pilih atau ketik capaian"
                        aria-label="Tingkat capaian ${escapeHtml(s.nama)}"
                        ${!editable ? 'disabled' : ''}
                      >
                    </td>
                    <td>
                      <input
                        type="text"
                        data-f="catatan"
                        value="${escapeHtml(rec.catatan || '')}"
                        placeholder="Catatan perkembangan siswa"
                        aria-label="Catatan observasi ${escapeHtml(s.nama)}"
                        ${!editable ? 'disabled' : ''}
                      >
                    </td>
                    <td>
                      <input
                        type="text"
                        data-f="tindakLanjut"
                        value="${escapeHtml(rec.tindakLanjut || '')}"
                        placeholder="Umpan balik / pendampingan"
                        aria-label="Tindak lanjut ${escapeHtml(s.nama)}"
                        ${!editable ? 'disabled' : ''}
                      >
                    </td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
          <datalist id="fmt-preset-list">
            ${modeObj.presets.map(p => `<option value="${escapeHtml(p)}"></option>`).join('')}
          </datalist>
        </div>
      `;

      stageSlot.querySelector('#fmt-jenis-sel').addEventListener('change', (e) => {
        jenisFmt = e.target.value;
        targetRef = jenisFmt === 'ASESMEN_AWAL_FONDASI'
          ? FONDASI_FASE_A[0].code
          : (tps[0]?.idTp || 'UMUM');
        drawFormatif();
      });

      stageSlot.querySelector('#fmt-ref-sel').addEventListener('change', (e) => {
        targetRef = e.target.value;
        drawFormatif();
      });

      stageSlot.querySelector('#fmt-kktp-sel').addEventListener('change', (e) => {
        kktpMode = e.target.value;
        drawFormatif();
      });

      stageSlot.querySelector('#btn-print-blanko-fmt').addEventListener('click', (e) => {
        triggerPrintBlanko('formatif', e.currentTarget);
      });

      stageSlot.querySelector('#btn-print-fmt').addEventListener('click', () => {
        const liveByStudent = { ...existingByStudent };
        stageSlot.querySelectorAll('#fmt-tbody tr').forEach((tr) => {
          const sKey = tr.dataset.skey;
          liveByStudent[sKey] = {
            levelKktp: tr.querySelector('[data-f="levelKktp"]').value.trim(),
            catatan: tr.querySelector('[data-f="catatan"]').value.trim(),
            tindakLanjut: tr.querySelector('[data-f="tindakLanjut"]').value.trim()
          };
        });

        const jenisSel = stageSlot.querySelector('#fmt-jenis-sel');
        const refSel = stageSlot.querySelector('#fmt-ref-sel');
        const jenisLabel = jenisSel.options[jenisSel.selectedIndex]?.text.trim() || 'Formatif Proses Pembelajaran';
        const targetLabel = refSel.options[refSel.selectedIndex]?.text.trim() || 'Umum';

        printAsesmenFormatif({
          siswaList,
          existingByStudent: liveByStudent,
          jenisLabel,
          targetLabel,
          kktpModeLabel: modeObj.label,
          kelas: selectedKelas,
          mapel: selectedMapel,
          tahunPelajaran: tp,
          semester: sem,
          config: cfg,
          user,
          kepsek
        });
      });

      stageSlot.querySelector('#btn-save-fmt')?.addEventListener('click', async (e) => {
        const btn = e.currentTarget;
        btn.disabled = true;
        btn.textContent = 'Menyimpan...';
        try {
          const items = [];
          stageSlot.querySelectorAll('#fmt-tbody tr').forEach((tr) => {
            const lvl = tr.querySelector('[data-f="levelKktp"]').value.trim();
            const cat = tr.querySelector('[data-f="catatan"]').value.trim();
            const tl = tr.querySelector('[data-f="tindakLanjut"]').value.trim();
            if (!lvl && !cat && !tl && !tr.dataset.id) return;
            items.push({
              id: tr.dataset.id || '',
              tanggal: todayIso(),
              nisn: tr.dataset.nisn,
              kunci: tr.dataset.kunci,
              idTp: targetRef,
              jenis: jenisFmt,
              levelKktp: lvl,
              catatan: cat,
              tindakLanjut: tl
            });
          });

          if (items.length === 0) {
            showBanner('Isi minimal satu baris catatan formatif sebelum menyimpan.', 'is-warning');
            btn.disabled = false;
            btn.textContent = 'Simpan Catatan Formatif';
            return;
          }

          await callApi('saveFormatifBatch', {
            kelas: selectedKelas,
            mapel: selectedMapel,
            tahunPelajaran: tp,
            semester: sem,
            items
          });
          formatifList = await callApi('getFormatif', {
            kelas: selectedKelas,
            mapel: selectedMapel,
            tahunPelajaran: tp,
            semester: sem
          });
          showBanner(`${items.length} catatan asesmen formatif berhasil disimpan.`, 'is-success');
          drawFormatif();
        } catch (err) {
          showBanner(err.message, 'is-error');
          btn.disabled = false;
          btn.textContent = 'Simpan Catatan Formatif';
        }
      });
    };

    drawFormatif();
  }

  function openNhColModal(colObj = null) {
    editingColHeader = colObj;
    container.querySelector('#nh-col-err').innerHTML = '';
    const tps = rekapBundle.masterTp || [];
    const tpSel = container.querySelector('#nh-f-tp');
    tpSel.innerHTML = `<option value="">Tanpa pengaitan TP spesifik</option>` +
      tps.map(t => `<option value="${escapeHtml(t.idTp)}">${escapeHtml(t.kodeTp)} - ${escapeHtml(t.deskripsiTp.slice(0, 48))}</option>`).join('');

    const usedTpIds = new Set((rekapBundle.harian?.headers || []).map(h => h.idTp).filter(Boolean));
    const defaultTp = tps.find(t => !usedTpIds.has(t.idTp)) || tps[0] || null;

    container.querySelector('#nh-f-id').value = colObj ? colObj.idPenilaian : '';
    tpSel.value = colObj ? (colObj.idTp || '') : (defaultTp?.idTp || '');
    const selectedTpObj = tps.find(t => t.idTp === tpSel.value);
    container.querySelector('#nh-f-nama').value = colObj
      ? colObj.namaKolom
      : (selectedTpObj?.kodeTp || `SLM ${(rekapBundle.harian?.headers?.length || 0) + 1}`);
    container.querySelector('#nh-f-teknik').value = colObj ? (colObj.teknik || 'TES_TULIS') : 'TES_TULIS';
    container.querySelector('#nh-f-tgl').value = colObj && colObj.tanggal ? colObj.tanggal : todayIso();
    container.querySelector('#nh-f-bobot').value = colObj ? (colObj.bobot ?? 1) : 1;
    container.querySelector('#nh-f-masuk-pts').checked = colObj ? colObj.masukPts !== false : true;
    container.querySelector('#nh-col-delete-btn').style.display = colObj ? 'inline-flex' : 'none';

    openModal(nhDialog);
  }

  // Tab 3: Sumatif Harian Sticky-Grid
  function renderSumatifTab() {
    const editable = isEditableNow();
    const headers = rekapBundle.harian?.headers || [];
    const details = rekapBundle.harian?.details || {};
    const siswaList = rekapBundle.siswa || [];
    const kktp = Number(rekapBundle.kktpMin || 70);
    const tpCodeById = {};
    (rekapBundle.masterTp || []).forEach((t) => { tpCodeById[t.idTp] = t.kodeTp; });

    const dirtyCount = Object.keys(dirtyHarianMap).length;

    stageSlot.innerHTML = `
      <div class="panel" style="margin-bottom:16px;display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:12px;">
        <div>
          <h2 class="section-title">Grid Sumatif Harian (${headers.length} Kolom Penilaian)</h2>
          <p class="section-desc">
            Gunakan tombol panah / Enter untuk berpindah sel, atau langsung <strong>Ctrl+V (Paste)</strong> blok nilai dari Microsoft Excel.
          </p>
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;">
          <label class="checkbox-row" for="chk-show-remedial" style="min-height:38px;">
            <input type="checkbox" id="chk-show-remedial" ${showRemedialCols ? 'checked' : ''}>
            <span>Tampilkan kolom Nilai Remedial</span>
          </label>
          <button type="button" id="btn-print-nh" class="btn btn-ghost btn-sm">
            ${iconSvg('print')}
            <span>Cetak Nilai Harian (A4)</span>
          </button>
          <button type="button" id="btn-print-blanko-nh" class="btn btn-ghost btn-sm">
            ${iconSvg('print')}
            <span>Cetak Blanko</span>
          </button>
          ${editable ? `
            <button type="button" id="btn-add-nh-col" class="btn btn-tertiary btn-sm">
              ${iconSvg('plus')}
              <span>Tambah Kolom Nilai</span>
            </button>
            <button type="button" id="btn-save-nh-grid" class="btn btn-primary btn-sm">
              Simpan Nilai Harian ${dirtyCount > 0 ? `(${dirtyCount})` : ''}
            </button>
          ` : ''}
        </div>
      </div>

      ${headers.length === 0 ? `
        <div class="state-box">
          <div class="state-box-title">Belum ada kolom penilaian sumatif harian</div>
          <p class="state-box-desc">
            Klik tombol <strong>Tambah Kolom Nilai</strong> untuk membuat kolom penilaian lingkup materi pertama pada ${escapeHtml(selectedMapel)}.
          </p>
        </div>
      ` : `
        <div tabindex="0" role="region" aria-label="Grid input nilai sumatif harian" class="table-wrapper">
          <table class="data-table">
            <thead>
              <tr>
                <th scope="col" style="width:44px;">No</th>
                <th scope="col" class="sticky-corner" style="min-width:190px;">Nama Peserta Didik</th>
                ${headers.map((h, hIdx) => `
                  <th scope="col" style="text-align:center;min-width:${showRemedialCols ? '186px' : '106px'};">
                    <div style="display:flex;align-items:center;justify-content:center;gap:6px;">
                      <span>${escapeHtml(h.namaKolom)}</span>
                      ${editable ? `
                        <button
                          type="button"
                          class="btn-edit-nhcol"
                          data-hidx="${hIdx}"
                          aria-label="Ubah kolom ${escapeHtml(h.namaKolom)}"
                          title="Pengaturan kolom"
                          style="background:var(--canvas);border:1px solid var(--hairline-strong);padding:2px 6px;font-size:0.6875rem;"
                        >
                          Ubah
                        </button>
                      ` : ''}
                    </div>
                    <div style="font-size:0.6875rem;font-weight:400;color:var(--ink-muted);margin-top:2px;">
                      ${escapeHtml(tpCodeById[h.idTp] || 'Umum')} | ${h.masukPts ? 'Masuk PTS' : 'Non-PTS'}
                    </div>
                    ${showRemedialCols ? `
                      <div style="display:flex;justify-content:space-around;font-size:0.6875rem;margin-top:4px;border-top:1px solid var(--hairline);padding-top:2px;">
                        <span>Awal</span><span>Remedial</span>
                      </div>
                    ` : ''}
                  </th>
                `).join('')}
                <th scope="col" style="text-align:center;">Rerata PTS</th>
                <th scope="col" style="text-align:center;">Rerata Sem.</th>
              </tr>
            </thead>
            <tbody id="nh-grid-tbody">
              ${siswaList.map((s, rIdx) => {
                const sKey = s.nisn || s.kunci;
                let colCursor = 0;

                const cellsHtml = headers.map((h) => {
                  const compKey = h.idPenilaian + '|' + sKey;
                  const savedCell = (details[h.idPenilaian] && details[h.idPenilaian][sKey]) || { nilaiAwal: null, nilaiRemedial: null, nilaiDipakai: null };
                  const draftCell = dirtyHarianMap[compKey];

                  const awalVal = draftCell ? draftCell.nilaiAwal : savedCell.nilaiAwal;
                  const remVal = draftCell ? draftCell.nilaiRemedial : savedCell.nilaiRemedial;
                  const dipakaiNow = remVal !== null && remVal !== '' ? Number(remVal) : (awalVal !== null && awalVal !== '' ? Number(awalVal) : null);
                  const belowKktp = dipakaiNow !== null && dipakaiNow < kktp;

                  const cAwal = colCursor++;
                  if (!showRemedialCols) {
                    return `
                      <td style="text-align:center;">
                        <input
                          type="text"
                          inputmode="decimal"
                          class="score-grid-input ${draftCell ? 'is-dirty' : ''} ${belowKktp ? 'is-below-kktp' : ''}"
                          data-r="${rIdx}"
                          data-c="${cAwal}"
                          data-idp="${escapeHtml(h.idPenilaian)}"
                          data-skey="${escapeHtml(sKey)}"
                          data-nisn="${escapeHtml(s.nisn)}"
                          data-kunci="${escapeHtml(s.kunci)}"
                          data-field="awal"
                          value="${awalVal !== null && awalVal !== undefined ? awalVal : ''}"
                          aria-label="Nilai ${escapeHtml(h.namaKolom)} ${escapeHtml(s.nama)}"
                          ${!editable ? 'disabled' : ''}
                        >
                        ${remVal !== null && remVal !== undefined && remVal !== ''
                          ? `<div class="mono" style="font-size:0.6875rem;color:var(--status-ok-fg);">Rem: ${remVal}</div>`
                          : ''}
                      </td>
                    `;
                  }

                  const cRem = colCursor++;
                  return `
                    <td style="text-align:center;">
                      <div class="score-cell-pair" style="justify-content:center;">
                        <input
                          type="text"
                          inputmode="decimal"
                          class="score-grid-input ${draftCell ? 'is-dirty' : ''} ${awalVal !== null && Number(awalVal) < kktp ? 'is-below-kktp' : ''}"
                          data-r="${rIdx}"
                          data-c="${cAwal}"
                          data-idp="${escapeHtml(h.idPenilaian)}"
                          data-skey="${escapeHtml(sKey)}"
                          data-nisn="${escapeHtml(s.nisn)}"
                          data-kunci="${escapeHtml(s.kunci)}"
                          data-field="awal"
                          value="${awalVal !== null && awalVal !== undefined ? awalVal : ''}"
                          placeholder="Awal"
                          aria-label="Nilai awal ${escapeHtml(h.namaKolom)} ${escapeHtml(s.nama)}"
                          ${!editable ? 'disabled' : ''}
                        >
                        <input
                          type="text"
                          inputmode="decimal"
                          class="score-grid-input ${draftCell ? 'is-dirty' : ''}"
                          data-r="${rIdx}"
                          data-c="${cRem}"
                          data-idp="${escapeHtml(h.idPenilaian)}"
                          data-skey="${escapeHtml(sKey)}"
                          data-nisn="${escapeHtml(s.nisn)}"
                          data-kunci="${escapeHtml(s.kunci)}"
                          data-field="remedial"
                          value="${remVal !== null && remVal !== undefined ? remVal : ''}"
                          placeholder="Rem"
                          aria-label="Nilai remedial ${escapeHtml(h.namaKolom)} ${escapeHtml(s.nama)}"
                          ${!editable ? 'disabled' : ''}
                        >
                      </div>
                    </td>
                  `;
                }).join('');

                return `
                  <tr>
                    <td class="mono">${rIdx + 1}</td>
                    <th scope="row">
                      ${escapeHtml(s.nama)}
                      ${s.statusRoster === 'AKTIF_NON_DAPODIK' ? '<span class="tag tag-warn" style="margin-left:4px;">Belum Dapodik</span>' : ''}
                    </th>
                    ${cellsHtml}
                    <td class="mono" style="text-align:center;font-weight:600;">${s.rerataHarianPts ?? '-'}</td>
                    <td class="mono" style="text-align:center;font-weight:600;">${s.rerataHarianSemester ?? '-'}</td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        </div>
      `}
    `;

    stageSlot.querySelector('#chk-show-remedial').addEventListener('change', (e) => {
      showRemedialCols = e.target.checked;
      renderSumatifTab();
    });

    stageSlot.querySelector('#btn-print-blanko-nh').addEventListener('click', (e) => {
      triggerPrintBlanko('sumatif', e.currentTarget);
    });

    stageSlot.querySelector('#btn-print-nh').addEventListener('click', () => {
      const mergedDetails = {};
      headers.forEach((h) => {
        mergedDetails[h.idPenilaian] = { ...(details[h.idPenilaian] || {}) };
      });
      Object.entries(dirtyHarianMap).forEach(([compKey, draft]) => {
        const sKey = compKey.split('|')[1];
        if (!mergedDetails[draft.idPenilaian]) mergedDetails[draft.idPenilaian] = {};
        const dipakai = draft.nilaiRemedial !== null && draft.nilaiRemedial !== undefined
          ? draft.nilaiRemedial
          : draft.nilaiAwal;
        mergedDetails[draft.idPenilaian][sKey] = {
          nilaiAwal: draft.nilaiAwal,
          nilaiRemedial: draft.nilaiRemedial,
          nilaiDipakai: dipakai
        };
      });

      const liveBundle = {
        ...rekapBundle,
        harian: {
          headers,
          details: mergedDetails
        }
      };

      printSumatifHarian({
        rekapBundle: liveBundle,
        showRemedialCols,
        config: cfg,
        user,
        kepsek
      });
    });

    stageSlot.querySelector('#btn-add-nh-col')?.addEventListener('click', () => openNhColModal(null));
    stageSlot.querySelectorAll('.btn-edit-nhcol').forEach((btn) => {
      btn.addEventListener('click', () => openNhColModal(headers[Number(btn.dataset.hidx)]));
    });

    const recordInputDirty = (inp) => {
      const idP = inp.dataset.idp;
      const sKey = inp.dataset.skey;
      const compKey = idP + '|' + sKey;
      const saved = (details[idP] && details[idP][sKey]) || { nilaiAwal: null, nilaiRemedial: null };
      const existingDraft = dirtyHarianMap[compKey] || {
        idPenilaian: idP,
        nisn: inp.dataset.nisn,
        kunci: inp.dataset.kunci,
        nilaiAwal: saved.nilaiAwal,
        nilaiRemedial: saved.nilaiRemedial
      };

      const parsed = parseScoreVal(inp.value);
      if (inp.dataset.field === 'remedial') {
        existingDraft.nilaiRemedial = parsed;
      } else {
        existingDraft.nilaiAwal = parsed;
      }
      dirtyHarianMap[compKey] = existingDraft;
      inp.classList.add('is-dirty');
      inp.classList.toggle('is-below-kktp', parsed !== null && parsed < kktp);

      const saveBtn = stageSlot.querySelector('#btn-save-nh-grid');
      if (saveBtn) {
        saveBtn.textContent = `Simpan Nilai Harian (${Object.keys(dirtyHarianMap).length})`;
      }
    };

    stageSlot.querySelectorAll('.score-grid-input').forEach((inp) => {
      inp.addEventListener('input', () => recordInputDirty(inp));
      inp.addEventListener('blur', () => {
        const p = parseScoreVal(inp.value);
        inp.value = p !== null ? String(p) : '';
      });
    });

    bindSpreadsheetGrid(stageSlot, '.score-grid-input', recordInputDirty);

    stageSlot.querySelector('#btn-save-nh-grid')?.addEventListener('click', async (e) => {
      const items = Object.values(dirtyHarianMap);
      if (items.length === 0) {
        showBanner('Belum ada perubahan nilai harian untuk disimpan.', 'is-warning');
        return;
      }
      const btn = e.currentTarget;
      btn.disabled = true;
      btn.textContent = 'Menyimpan...';
      try {
        await callApi('saveNilaiHarianDetailBatch', {
          kelas: selectedKelas,
          mapel: selectedMapel,
          tahunPelajaran: tp,
          semester: sem,
          items
        });
        dirtyHarianMap = {};
        showBanner(`${items.length} sel nilai sumatif harian berhasil disimpan.`, 'is-success');
        await loadAllBundle();
      } catch (err) {
        showBanner(err.message, 'is-error');
        btn.disabled = false;
        btn.textContent = `Simpan Nilai Harian (${items.length})`;
      }
    });
  }

  // Tab 4: Input Nilai PTS (Mid) & Rumus Dual-Mode PTS (Terpisah dari SAS)
  function renderPtsTab() {
    const editable = isEditableNow();
    const setting = rekapBundle.setting || {};
    const siswaList = rekapBundle.siswa || [];
    const kktp = Number(rekapBundle.kktpMin || 70);
    const dirtyCount = Object.keys(dirtyPtsMap).length;

    const ptsSummaryText = setting.modePts === 'MODE_1_MURNI_PTS'
      ? 'Murni 100% Ujian PTS'
      : `Gabungan ${setting.bobotHarianPts ?? 50}% Harian + ${setting.bobotUjianPts ?? 50}% Ujian PTS`;

    stageSlot.innerHTML = `
      <details class="pnl-formula-disclosure">
        <summary class="pnl-formula-summary">
          <span><strong>Rumus PTS:</strong> ${escapeHtml(ptsSummaryText)}</span>
          <span class="pnl-formula-toggle">Atur Rumus</span>
        </summary>
        <form id="pts-setting-form" class="pnl-formula-body">
          <div class="section-head">
            <div>
              <h2 class="section-title">Rumus Dual-Mode Nilai Rapor PTS (${escapeHtml(selectedKelas)} - ${escapeHtml(selectedMapel)})</h2>
              <p class="section-desc">Pilih perhitungan murni 100% ujian PTS atau gabungan bobot Rerata Harian PTS dengan Ujian PTS (pembulatan bilangan bulat half-up).</p>
            </div>
            ${user.role === 'ADMIN' ? `
              <label class="checkbox-row" for="pts-kunci-admin">
                <input type="checkbox" id="pts-kunci-admin" ${setting.dikunciAdmin ? 'checked' : ''}>
                <span><strong>Kunci Periode (Operator)</strong></span>
              </label>
            ` : ''}
          </div>

        <div class="field" style="margin-top:12px;">
          <label for="set-mode-pts">Mode Rumus Nilai Rapor PTS</label>
          <select id="set-mode-pts" ${!editable ? 'disabled' : ''}>
            <option value="MODE_1_MURNI_PTS" ${setting.modePts === 'MODE_1_MURNI_PTS' ? 'selected' : ''}>MODE 1: Murni 100% Nilai Ujian PTS</option>
            <option value="MODE_2_GABUNGAN" ${setting.modePts !== 'MODE_1_MURNI_PTS' ? 'selected' : ''}>MODE 2: Gabungan Rerata Sumatif Harian PTS + Ujian PTS</option>
          </select>
        </div>

        <div id="bobot-pts-box" style="margin-top:16px;${setting.modePts === 'MODE_1_MURNI_PTS' ? 'display:none;' : ''}">
          <div class="split-2col">
            <div class="field">
              <label for="set-bobot-harian">Bobot Rerata Sumatif Harian PTS (%)</label>
              <input type="number" id="set-bobot-harian" min="0" max="100" value="${setting.bobotHarianPts ?? 50}" ${!editable ? 'disabled' : ''}>
            </div>
            <div class="field">
              <label for="set-bobot-ujian">Bobot Nilai Ujian PTS (%)</label>
              <input type="number" id="set-bobot-ujian" min="0" max="100" value="${setting.bobotUjianPts ?? 50}" ${!editable ? 'disabled' : ''}>
            </div>
          </div>
          ${editable ? `
            <div class="preset-btn-group" style="margin-top:8px;">
              <span style="font-size:0.75rem;color:var(--ink-muted);align-self:center;">Preset cepat:</span>
              <button type="button" class="btn btn-ghost btn-sm btn-bobot-preset" data-h="50" data-u="50">50 : 50</button>
              <button type="button" class="btn btn-ghost btn-sm btn-bobot-preset" data-h="60" data-u="40">60 : 40</button>
              <button type="button" class="btn btn-ghost btn-sm btn-bobot-preset" data-h="70" data-u="30">70 : 30</button>
              <button type="button" class="btn btn-ghost btn-sm btn-bobot-preset" data-h="100" data-u="0">100 : 0 (Tanpa Ujian PTS)</button>
            </div>
          ` : ''}
        </div>

        ${(editable || user.role === 'ADMIN') ? `
          <div style="margin-top:12px;display:flex;justify-content:flex-end;">
            <button type="submit" id="btn-save-pts-setting" class="btn btn-secondary btn-sm">Simpan Rumus PTS</button>
          </div>
        ` : ''}
        </form>
      </details>

      <div class="panel">
        <div class="section-head">
          <div>
            <h2 class="section-title">Input Nilai Ujian PTS (Khusus Tengah Semester)</h2>
            <p class="section-desc">Mendukung tempel 1 kolom nilai dari Excel (Ctrl+V). Menyimpan nilai di tab ini tidak mengubah nilai SAS.</p>
          </div>
          <div style="display:flex;flex-wrap:wrap;gap:8px;">
            <button type="button" id="btn-print-pts" class="btn btn-ghost btn-sm">
              ${iconSvg('print')}
              <span>Cetak Nilai PTS (A4)</span>
            </button>
            <button type="button" id="btn-print-blanko-pts" class="btn btn-ghost btn-sm">
              ${iconSvg('print')}
              <span>Cetak Blanko</span>
            </button>
            ${editable ? `
              <button type="button" id="btn-save-pts" class="btn btn-primary btn-sm">
                Simpan Nilai PTS ${dirtyCount > 0 ? `(${dirtyCount})` : ''}
              </button>
            ` : ''}
          </div>
        </div>

        <div tabindex="0" role="region" aria-label="Tabel input nilai ujian PTS" class="table-wrapper" style="margin-top:12px;">
          <table class="data-table">
            <thead>
              <tr>
                <th scope="col" style="width:44px;">No</th>
                <th scope="col" style="width:128px;">NISN</th>
                <th scope="col" class="sticky-corner">Nama Peserta Didik</th>
                <th scope="col" style="text-align:center;">Rerata Harian PTS</th>
                <th scope="col" style="text-align:center;">Ujian PTS</th>
                <th scope="col" style="text-align:center;">Nilai Rapor PTS</th>
                <th scope="col" style="text-align:center;">Ketuntasan (KKTP ${kktp})</th>
              </tr>
            </thead>
            <tbody id="pts-tbody">
              ${siswaList.map((s, rIdx) => {
                const sKey = s.nisn || s.kunci;
                const d = dirtyPtsMap[sKey];
                const ptsVal = d ? d.nilaiPts : s.nilaiUjianPts;
                const liveRapor = calcLivePtsValue(
                  s.rerataHarianPts ?? null,
                  ptsVal,
                  setting.modePts || 'MODE_2_GABUNGAN',
                  Number(setting.bobotHarianPts ?? 50),
                  Number(setting.bobotUjianPts ?? 50)
                );
                const below = liveRapor !== null && liveRapor < kktp;

                return `
                  <tr data-skey="${escapeHtml(sKey)}" data-rhpts="${s.rerataHarianPts ?? ''}" data-ridx="${rIdx}">
                    <td class="mono">${rIdx + 1}</td>
                    <td class="mono">${escapeHtml(s.nisn || '-')}</td>
                    <th scope="row">
                      ${escapeHtml(s.nama)}
                      ${s.statusRoster === 'AKTIF_NON_DAPODIK' ? '<span class="tag tag-warn" style="margin-left:4px;">Belum Dapodik</span>' : ''}
                    </th>
                    <td class="mono" style="text-align:center;">${s.rerataHarianPts ?? '-'}</td>
                    <td style="text-align:center;">
                      <input
                        type="text"
                        inputmode="decimal"
                        class="score-grid-input pts-inp ${d ? 'is-dirty' : ''} ${ptsVal !== null && ptsVal !== undefined && Number(ptsVal) < kktp ? 'is-below-kktp' : ''}"
                        data-r="${rIdx}"
                        data-c="0"
                        data-skey="${escapeHtml(sKey)}"
                        data-nisn="${escapeHtml(s.nisn)}"
                        data-kunci="${escapeHtml(s.kunci)}"
                        value="${ptsVal !== null && ptsVal !== undefined ? ptsVal : ''}"
                        aria-label="Nilai ujian PTS ${escapeHtml(s.nama)}"
                        ${!editable ? 'disabled' : ''}
                      >
                    </td>
                    <td class="mono cell-live-rapor-pts" style="text-align:center;font-weight:700;font-size:1rem;${below ? 'color:var(--status-err-fg);' : ''}">
                      ${liveRapor ?? '-'}
                    </td>
                    <td class="cell-live-ket-pts" style="text-align:center;">
                      ${liveRapor === null
                        ? '<span style="color:var(--ink-subtle);font-size:0.75rem;">Belum Lengkap</span>'
                        : (below
                          ? '<span class="tag tag-warn">Perlu Bimbingan</span>'
                          : '<span class="tag tag-ok">Tuntas</span>')}
                    </td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;

    const modeSel = stageSlot.querySelector('#set-mode-pts');
    const bobotBox = stageSlot.querySelector('#bobot-pts-box');
    const bHInp = stageSlot.querySelector('#set-bobot-harian');
    const bUInp = stageSlot.querySelector('#set-bobot-ujian');

    const recalcAllLivePts = () => {
      const m = modeSel.value;
      const bH = Number(bHInp.value || 0);
      const bU = Number(bUInp.value || 0);
      stageSlot.querySelectorAll('#pts-tbody tr').forEach((tr) => {
        const rhRaw = tr.dataset.rhpts;
        const rh = rhRaw !== '' ? Number(rhRaw) : null;
        const ptsInp = tr.querySelector('.pts-inp');
        const res = calcLivePtsValue(rh, ptsInp.value, m, bH, bU);
        const cellVal = tr.querySelector('.cell-live-rapor-pts');
        const cellKet = tr.querySelector('.cell-live-ket-pts');

        cellVal.textContent = res !== null ? String(res) : '-';
        const low = res !== null && res < kktp;
        cellVal.style.color = low ? 'var(--status-err-fg)' : '';
        cellKet.innerHTML = res === null
          ? '<span style="color:var(--ink-subtle);font-size:0.75rem;">Belum Lengkap</span>'
          : (low
            ? '<span class="tag tag-warn">Perlu Bimbingan</span>'
            : '<span class="tag tag-ok">Tuntas</span>');
      });
    };

    modeSel.addEventListener('change', () => {
      bobotBox.style.display = modeSel.value === 'MODE_1_MURNI_PTS' ? 'none' : 'block';
      recalcAllLivePts();
    });
    bHInp.addEventListener('input', recalcAllLivePts);
    bUInp.addEventListener('input', recalcAllLivePts);

    stageSlot.querySelectorAll('.btn-bobot-preset').forEach((btn) => {
      btn.addEventListener('click', () => {
        bHInp.value = btn.dataset.h;
        bUInp.value = btn.dataset.u;
        recalcAllLivePts();
      });
    });

    stageSlot.querySelector('#pts-setting-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = stageSlot.querySelector('#btn-save-pts-setting');
      if (btn) {
        btn.disabled = true;
        btn.textContent = 'Menyimpan...';
      }
      try {
        const lockChk = stageSlot.querySelector('#pts-kunci-admin');
        await callApi('savePeriodeSetting', {
          kelas: selectedKelas,
          mapel: selectedMapel,
          tahunPelajaran: tp,
          semester: sem,
          modePts: modeSel.value,
          bobotHarianPts: Number(bHInp.value || 0),
          bobotUjianPts: Number(bUInp.value || 0),
          ...(lockChk ? { dikunciAdmin: lockChk.checked ? 'YA' : 'TIDAK' } : {})
        });
        showBanner('Pengaturan rumus PTS berhasil disimpan.', 'is-success');
        await loadAllBundle();
      } catch (err) {
        showBanner(err.message, 'is-error');
        if (btn) {
          btn.disabled = false;
          btn.textContent = 'Simpan Rumus PTS';
        }
      }
    });

    stageSlot.querySelector('#btn-print-blanko-pts').addEventListener('click', (e) => {
      triggerPrintBlanko('pts', e.currentTarget);
    });

    stageSlot.querySelector('#btn-print-pts').addEventListener('click', () => {
      const m = modeSel.value;
      const bH = Number(bHInp.value || 0);
      const bU = Number(bUInp.value || 0);

      const liveRows = siswaList.map((s, idx) => {
        const tr = stageSlot.querySelector(`#pts-tbody tr[data-ridx="${idx}"]`);
        const rawInp = tr ? tr.querySelector('.pts-inp').value : s.nilaiUjianPts;
        const parsedPts = parseScoreVal(rawInp);
        const liveRapor = calcLivePtsValue(s.rerataHarianPts ?? null, parsedPts, m, bH, bU);
        return {
          nisn: s.nisn,
          nama: s.nama,
          statusRoster: s.statusRoster,
          rerataHarianPts: s.rerataHarianPts,
          nilaiUjianPts: parsedPts,
          nilaiRaporPts: liveRapor
        };
      });

      printNilaiPtsMapel({
        rekapBundle,
        liveSetting: {
          modePts: m,
          bobotHarianPts: bH,
          bobotUjianPts: bU
        },
        liveRows,
        config: cfg,
        user,
        kepsek
      });
    });

    const recordPtsDirty = (inp) => {
      const sKey = inp.dataset.skey;
      const parsed = parseScoreVal(inp.value);
      dirtyPtsMap[sKey] = {
        nisn: inp.dataset.nisn,
        kunci: inp.dataset.kunci,
        nilaiPts: parsed
      };
      inp.classList.add('is-dirty');
      inp.classList.toggle('is-below-kktp', parsed !== null && parsed < kktp);
      recalcAllLivePts();

      const saveBtn = stageSlot.querySelector('#btn-save-pts');
      if (saveBtn) {
        saveBtn.textContent = `Simpan Nilai PTS (${Object.keys(dirtyPtsMap).length})`;
      }
    };

    stageSlot.querySelectorAll('.pts-inp').forEach((inp) => {
      inp.addEventListener('input', () => recordPtsDirty(inp));
      inp.addEventListener('blur', () => {
        const p = parseScoreVal(inp.value);
        inp.value = p !== null ? String(p) : '';
      });
    });

    bindSpreadsheetGrid(stageSlot, '.pts-inp', recordPtsDirty);

    stageSlot.querySelector('#btn-save-pts')?.addEventListener('click', async (e) => {
      const items = Object.values(dirtyPtsMap);
      if (items.length === 0) {
        showBanner('Belum ada perubahan nilai ujian PTS untuk disimpan.', 'is-warning');
        return;
      }
      const btn = e.currentTarget;
      btn.disabled = true;
      btn.textContent = 'Menyimpan...';
      try {
        await callApi('saveUjianPeriodeBatch', {
          kelas: selectedKelas,
          mapel: selectedMapel,
          tahunPelajaran: tp,
          semester: sem,
          items
        });
        dirtyPtsMap = {};
        showBanner(`Nilai PTS untuk ${items.length} siswa berhasil disimpan.`, 'is-success');
        await loadAllBundle();
      } catch (err) {
        showBanner(err.message, 'is-error');
        btn.disabled = false;
        btn.textContent = `Simpan Nilai PTS (${items.length})`;
      }
    });
  }

  // Tab 5: Input Nilai SAS (Akhir Semester) & Metode Hitung e-Rapor (Terpisah dari PTS)
  function renderSasTab() {
    const editable = isEditableNow();
    const setting = rekapBundle.setting || {};
    const siswaList = rekapBundle.siswa || [];
    const masterTp = rekapBundle.masterTp || [];
    const kktp = Number(rekapBundle.kktpMin || 70);
    const dirtyCount = Object.keys(dirtySasMap).length;
    const savedWeights = setting.bobotSas ?? [50, 0, 50];
    const presets = ['50/0/50', '60/20/20', '50/25/25', '40/30/30', '70/10/20', '100/0/0'];

    const metodeLabelMap = {
      RATA_RATA: 'Rata-rata Harian',
      BOBOT_TP: 'Bobot per TP',
      PERSEN_TUNTAS_TP: 'Persen Tuntas TP'
    };
    const sasSummaryText = `${metodeLabelMap[setting.metodeSas] || 'Rata-rata Harian'} | Bobot ${savedWeights[0]}% Harian / ${savedWeights[1]}% PTS / ${savedWeights[2]}% SAS`;

    stageSlot.innerHTML = `
      <details class="pnl-formula-disclosure">
        <summary class="pnl-formula-summary">
          <span><strong>Rumus SAS:</strong> ${escapeHtml(sasSummaryText)}</span>
          <span class="pnl-formula-toggle">Atur Rumus</span>
        </summary>
        <form id="sas-setting-form" class="pnl-formula-body">
          <div class="section-head">
            <div>
              <h2 class="section-title">Metode Hitung Nilai Akhir Semester (${escapeHtml(selectedKelas)} - ${escapeHtml(selectedMapel)})</h2>
              <p class="section-desc">Menentukan cara pengolahan nilai sumatif harian dan ujian SAS menjadi Nilai Akhir Semester (kolom G e-Rapor Kemendikdasmen).</p>
            </div>
            ${user.role === 'ADMIN' ? `
              <label class="checkbox-row" for="sas-kunci-admin">
                <input type="checkbox" id="sas-kunci-admin" ${setting.dikunciAdmin ? 'checked' : ''}>
                <span><strong>Kunci Periode (Operator)</strong></span>
              </label>
            ` : ''}
          </div>

        <div class="field" style="margin-top:12px;">
          <label for="set-metode-sas">Metode pengolahan nilai harian</label>
          <select id="set-metode-sas" ${!editable ? 'disabled' : ''}>
            <option value="RATA_RATA" ${setting.metodeSas === 'RATA_RATA' ? 'selected' : ''}>Opsi 1: Rata-rata sumatif harian</option>
            <option value="BOBOT_TP" ${setting.metodeSas === 'BOBOT_TP' ? 'selected' : ''}>Opsi 2: Pembobotan per Tujuan Pembelajaran (TP)</option>
            <option value="PERSEN_TUNTAS_TP" ${setting.metodeSas === 'PERSEN_TUNTAS_TP' ? 'selected' : ''}>Opsi 3: Persentase Ketuntasan TP terhadap KKTP</option>
          </select>
        </div>

        <fieldset style="min-width:0;margin:16px 0;border:1px solid var(--hairline);" ${!editable || !setting.bobotSas ? 'disabled' : ''}>
          <legend>Bobot nilai akhir semester</legend>
          ${!setting.bobotSas ? '<p role="alert">Perbarui Web App Google Apps Script untuk mengatur bobot.</p>' : ''}
          <div class="field">
            <label for="sas-preset">Harian / Ujian PTS / Ujian SAS (%)</label>
            <select id="sas-preset">
              ${presets.map(p => `<option ${p === savedWeights.join('/') ? 'selected' : ''}>${p}</option>`).join('')}
              <option value="custom" ${presets.includes(savedWeights.join('/')) ? '' : 'selected'}>Kustom</option>
            </select>
          </div>
          <div class="toolbar-row">
            ${['Harian', 'Ujian PTS', 'Ujian SAS'].map((name, i) => `<div class="field">
              <label for="sas-weight-${i}">${name} (%)</label>
              <input class="sas-weight" id="sas-weight-${i}" type="number" min="0" max="100" step="1" required value="${Number(savedWeights[i])}">
            </div>`).join('')}
          </div>
          <output id="sas-total" aria-live="polite"></output>
          <p class="section-desc">Gunakan nilai ujian PTS asli. Jika nilai belum lengkap, perhitungan hanya memakai komponen yang sudah terisi sesuai perbandingan bobotnya. Nilai 0 tetap dihitung.</p>
        </fieldset>
        ${editable ? `
          <div style="margin-top:12px;display:flex;justify-content:flex-end;">
            <button type="submit" id="btn-save-sas-setting" class="btn btn-secondary btn-sm">Simpan metode dan bobot SAS</button>
          </div>
        ` : ''}
        </form>
      </details>

      <div class="panel">
        <div class="section-head">
          <div>
            <h2 class="section-title">Input Nilai Ujian SAS (Khusus Akhir Semester)</h2>
            <p class="section-desc">Mendukung tempel 1 kolom nilai dari Excel (Ctrl+V). Menyimpan nilai di tab ini tidak mengubah nilai PTS.</p>
          </div>
          <div style="display:flex;flex-wrap:wrap;gap:8px;">
            <button type="button" id="btn-print-sas" class="btn btn-ghost btn-sm">
              ${iconSvg('print')}
              <span>Cetak Nilai SAS (A4)</span>
            </button>
            <button type="button" id="btn-print-blanko-sas" class="btn btn-ghost btn-sm">
              ${iconSvg('print')}
              <span>Cetak Blanko</span>
            </button>
            ${editable ? `
              <button type="button" id="btn-save-sas" class="btn btn-primary btn-sm">
                Simpan Nilai SAS ${dirtyCount > 0 ? `(${dirtyCount})` : ''}
              </button>
            ` : ''}
          </div>
        </div>

        <div tabindex="0" role="region" aria-label="Tabel input nilai ujian SAS" class="table-wrapper" style="margin-top:12px;">
          <table class="data-table">
            <thead>
              <tr>
                <th scope="col" style="width:44px;">No</th>
                <th scope="col" style="width:128px;">NISN</th>
                <th scope="col" class="sticky-corner">Nama Peserta Didik</th>
                <th scope="col" style="text-align:center;">Rerata Sumatif Sem.</th>
                <th scope="col">Ujian PTS</th>
                <th scope="col" style="text-align:center;">Ujian SAS</th>
                <th scope="col" style="text-align:center;">Nilai Akhir Sem.</th>
                <th scope="col">Ketuntasan TP (KKTP ${kktp})</th>
                <th scope="col">Capaian e-Rapor (T/R)</th>
                <th scope="col">Detail</th>
              </tr>
            </thead>
            <tbody id="sas-tbody">
              ${siswaList.map((s, rIdx) => {
                const sKey = s.nisn || s.kunci;
                const d = dirtySasMap[sKey];
                const sasVal = d ? d.nilaiSas : s.nilaiUjianSas;
                const liveNa = calcLiveSasValue(s, sasVal, setting.metodeSas || 'RATA_RATA', masterTp, kktp, savedWeights);
                const below = liveNa !== null && liveNa < kktp;

                return `
                  <tr data-skey="${escapeHtml(sKey)}" data-ridx="${rIdx}">
                    <td class="mono">${rIdx + 1}</td>
                    <td class="mono">${escapeHtml(s.nisn || '-')}</td>
                    <th scope="row">
                      ${escapeHtml(s.nama)}
                      ${s.statusRoster === 'AKTIF_NON_DAPODIK' ? '<span class="tag tag-warn" style="margin-left:4px;">Belum Dapodik</span>' : ''}
                    </th>
                    <td class="mono" style="text-align:center;">${s.rerataHarianSemester ?? '-'}</td>
                    <td class="mono">${s.nilaiUjianPts ?? '-'}</td>
                    <td style="text-align:center;">
                      <input
                        type="text"
                        inputmode="decimal"
                        class="score-grid-input sas-inp ${d ? 'is-dirty' : ''} ${sasVal !== null && sasVal !== undefined && Number(sasVal) < kktp ? 'is-below-kktp' : ''}"
                        data-r="${rIdx}"
                        data-c="0"
                        data-skey="${escapeHtml(sKey)}"
                        data-nisn="${escapeHtml(s.nisn)}"
                        data-kunci="${escapeHtml(s.kunci)}"
                        value="${sasVal !== null && sasVal !== undefined ? sasVal : ''}"
                        aria-label="Nilai ujian SAS ${escapeHtml(s.nama)}"
                        ${!editable ? 'disabled' : ''}
                      >
                    </td>
                    <td class="mono cell-live-na-sas" style="text-align:center;font-weight:700;font-size:1rem;${below ? 'color:var(--status-err-fg);' : ''}">
                      ${liveNa ?? '-'}
                    </td>
                    <td>${escapeHtml(ketuntasanTp(s, masterTp, kktp))}</td>
                    <td class="sas-tr-status"></td>
                    <td><button type="button" class="btn btn-tertiary btn-sm tp-detail" data-index="${rIdx}" aria-label="Detail capaian TP ${escapeHtml(s.nama)}">Detail capaian TP</button></td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;

    const metodeSel = stageSlot.querySelector('#set-metode-sas');
    const dialog = document.createElement('dialog');
    dialog.className = 'carbon-dialog';
    dialog.setAttribute('aria-labelledby', 'tp-detail-title');
    stageSlot.appendChild(dialog);
    stageSlot.querySelectorAll('.tp-detail').forEach(button => button.addEventListener('click', () => {
      const student = siswaList[Number(button.dataset.index)];
      const grade = student.nilaiAkhirSemester;
      const pending = Object.keys(dirtySasMap).length || Object.keys(dirtyHarianMap).length || Object.keys(dirtyPtsMap).length || metodeSel.value !== setting.metodeSas || weights().join('/') !== savedWeights.join('/') || stageSlot.querySelector('#sas-kunci-admin')?.checked !== (user.role === 'ADMIN' ? Boolean(setting.dikunciAdmin) : undefined);
      const canChoose = !pending && editable && grade != null && masterTp.length > 0 && student.overrideTr !== undefined;
      const scores = masterTp.map(t => student.nilaiPerTp?.[t.idTp]);
      const measured = scores.filter(v => v != null);
      const tied = measured.length > 1 && Math.max(...measured) - Math.min(...measured) < 1e-9;
      dialog.innerHTML = `
        <form>
          <div class="carbon-dialog-head"><h2 id="tp-detail-title" class="section-title">Detail capaian TP: ${escapeHtml(student.nama)}</h2></div>
          <div class="carbon-dialog-body">
            <strong>${escapeHtml(ketuntasanTp(student, masterTp, kktp))} | KKTP ${kktp}</strong>
            <p>Nilai akhir tersimpan: ${grade ?? '-'}. T menandai kekuatan siswa. R menandai kompetensi yang perlu ditingkatkan, bukan berarti tidak tuntas.</p>
            ${pending ? '<p>Simpan perubahan nilai dan pengaturan terlebih dahulu agar pilihan sesuai nilai terbaru.</p>' : !masterTp.length ? '<p>Tambahkan TP di tab Tujuan Pembelajaran.</p>' : grade == null ? '<p>Simpan nilai terlebih dahulu.</p>' : student.overrideTr === undefined ? '<p>Perbarui Google Apps Script untuk mengaktifkan pilihan guru.</p>' : tied && grade < 100 ? '<p>Nilai TP sama. Gunakan hasil observasi untuk memilih capaian.</p>' : ''}
            ${masterTp.map((t,i) => {
              const score = scores[i];
              const code = student.trByTp?.[t.idTp] || '';
              return `<div class="field"><label for="tr-${i}"><strong>${escapeHtml(t.kodeTp)}</strong>: ${escapeHtml(t.deskripsiTp)}<br>${score == null ? 'Belum dinilai' : `${Number(score.toFixed(2))} (${score >= kktp ? 'Tuntas' : 'Belum tuntas'})`}</label>
                <select id="tr-${i}" ${canChoose ? '' : 'disabled'}><option value="">Tanpa tanda</option><option value="T" ${code === 'T' ? 'selected' : ''}>T: Kekuatan</option><option value="R" ${code === 'R' ? 'selected' : ''}>R: Perlu ditingkatkan</option></select></div>`;
            }).join('')}
            <p role="status"></p>
          </div>
          <div class="carbon-dialog-foot" style="flex-wrap:wrap"><button type="button" class="btn btn-ghost" data-close>Tutup</button>
            ${canChoose ? '<button type="button" class="btn btn-tertiary" data-reset>Kembali otomatis</button><button class="btn btn-primary" type="submit">Simpan capaian</button>' : ''}
          </div>
        </form>`;
      dialog.querySelector('[data-close]').onclick = () => dialog.close();
      const choices = [...dialog.querySelectorAll('select')];
      const status = dialog.querySelector('[role=status]');
      const selection = () => Object.fromEntries(masterTp.map((t,i) => [t.idTp, choices[i].value]));
      const validate = () => {
        const result = evaluateEraporRowValidity(grade, selection(), masterTp.map(t => ({colLetter:t.idTp})));
        status.textContent = result.reason;
        return result.excelFormulaValid;
      };
      if (canChoose) {
        const save = async reset => {
          if (!reset && !validate()) return;
          const controls = dialog.querySelectorAll('button,select');
          controls.forEach(el => { el.disabled = true; });
          status.textContent = 'Menyimpan capaian...';
          try {
            await callApi('saveUjianPeriodeBatch', {kelas:selectedKelas, mapel:selectedMapel, tahunPelajaran:tp, semester:sem,
              items:[{nisn:student.nisn, kunci:student.kunci, overrideTr:reset ? {} : selection()}]});
            dialog.close();
            showBanner('Capaian tersimpan. Nilai ujian tidak berubah.');
            await loadAllBundle();
          } catch (err) {
            status.textContent = err.message;
            controls.forEach(el => { el.disabled = false; });
          }
        };
        dialog.querySelector('form').onsubmit = event => { event.preventDefault(); save(false); };
        dialog.querySelector('[data-reset]').onclick = () => save(true);
        choices.forEach(el => el.onchange = validate);
        validate();
      }
      openModal(dialog);
    }));

    const inputs = [...stageSlot.querySelectorAll('.sas-weight')];
    const preset = stageSlot.querySelector('#sas-preset');
    const weights = () => inputs.map(input => input.valueAsNumber);
    const validWeights = () => weights().every(w => Number.isInteger(w) && w >= 0 && w <= 100) && weights().reduce((a,b) => a+b, 0) === 100;
    const recalcAllLiveSas = () => {
      const m = metodeSel.value;
      const valid = validWeights();
      const total = weights().reduce((a,b) => a+b, 0);
      const changed = m !== setting.metodeSas || weights().join('/') !== savedWeights.join('/');
      stageSlot.querySelector('#sas-total').textContent = `Total: ${Number.isFinite(total) ? total + '%' : 'belum lengkap'}. ` + (!valid ? 'Isi angka bulat 0 sampai 100 dengan total 100%.' : changed ? 'Simpan metode dan bobot sebelum menyimpan nilai.' : '');
      stageSlot.querySelector('#btn-print-sas').disabled = !valid;
      const save = stageSlot.querySelector('#btn-save-sas');
      if (save) save.disabled = !valid || changed;
      stageSlot.querySelectorAll('#sas-tbody tr').forEach((tr) => {
        const rIdx = Number(tr.dataset.ridx);
        const student = siswaList[rIdx];
        const sasInp = tr.querySelector('.sas-inp');
        const liveNa = valid ? calcLiveSasValue(student, sasInp.value, m, masterTp, kktp, weights()) : null;
        const status = tr.querySelector('.sas-tr-status');
        if (!valid || liveNa !== student.nilaiAkhirSemester) status.textContent = 'Validasi setelah disimpan';
        else if (student.overrideTr === undefined) status.textContent = 'Perbarui Google Apps Script';
        else if (student.statusValidasiErapor === 'Pilih capaian') status.textContent = 'Pilih capaian';
        else status.textContent = student.statusValidasiErapor ? `${student.statusValidasiErapor} (T:${student.jmlT} R:${student.jmlR})` : 'Menunggu TP/Nilai';
        const cellNa = tr.querySelector('.cell-live-na-sas');
        cellNa.textContent = liveNa !== null ? String(liveNa) : '-';
        cellNa.style.color = (liveNa !== null && liveNa < kktp) ? 'var(--status-err-fg)' : '';
      });
    };

    inputs.forEach(input => input.addEventListener('input', () => {
      preset.value = 'custom';
      recalcAllLiveSas();
    }));
    preset.addEventListener('change', () => {
      if (preset.value === 'custom') return inputs[0].focus();
      preset.value.split('/').forEach((w,i) => { inputs[i].value = w; });
      recalcAllLiveSas();
    });
    metodeSel.addEventListener('change', recalcAllLiveSas);
    recalcAllLiveSas();

    stageSlot.querySelector('#sas-setting-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!editable || !validWeights()) return;
      const btn = stageSlot.querySelector('#btn-save-sas-setting');
      if (btn) {
        btn.disabled = true;
        btn.textContent = 'Menyimpan...';
      }
      try {
        const lockChk = stageSlot.querySelector('#sas-kunci-admin');
        await callApi('savePeriodeSetting', {
          kelas: selectedKelas,
          mapel: selectedMapel,
          tahunPelajaran: tp,
          semester: sem,
          metodeSas: metodeSel.value,
          bobotSas: weights(),
          ...(lockChk ? { dikunciAdmin: lockChk.checked ? 'YA' : 'TIDAK' } : {})
        });
        showBanner('Metode hitung Nilai Akhir Semester berhasil disimpan.', 'is-success');
        await loadAllBundle();
      } catch (err) {
        showBanner(err.message, 'is-error');
        if (btn) {
          btn.disabled = false;
          btn.textContent = 'Simpan metode dan bobot SAS';
        }
      }
    });

    stageSlot.querySelector('#btn-print-blanko-sas').addEventListener('click', (e) => {
      triggerPrintBlanko('sas', e.currentTarget);
    });

    stageSlot.querySelector('#btn-print-sas').addEventListener('click', () => {
      const m = metodeSel.value;
      const liveRows = siswaList.map((s, idx) => {
        const tr = stageSlot.querySelector(`#sas-tbody tr[data-ridx="${idx}"]`);
        const rawInp = tr ? tr.querySelector('.sas-inp').value : s.nilaiUjianSas;
        const parsedSas = parseScoreVal(rawInp);
        const liveNa = calcLiveSasValue(s, parsedSas, m, masterTp, kktp, weights());
        return {
          ...s,
          statusValidasiErapor: liveNa === s.nilaiAkhirSemester ? s.statusValidasiErapor : null,
          ketuntasanTp: ketuntasanTp(s, masterTp, kktp),
          nilaiUjianSas: parsedSas,
          nilaiAkhirSemester: liveNa
        };
      });

      printNilaiSasMapel({
        rekapBundle,
        metodeSasOverride: m,
        bobotSas: weights(),
        liveRows,
        config: cfg,
        user,
        kepsek
      });
    });

    const recordSasDirty = (inp) => {
      const sKey = inp.dataset.skey;
      const parsed = parseScoreVal(inp.value);
      dirtySasMap[sKey] = {
        nisn: inp.dataset.nisn,
        kunci: inp.dataset.kunci,
        nilaiSas: parsed
      };
      inp.classList.add('is-dirty');
      inp.classList.toggle('is-below-kktp', parsed !== null && parsed < kktp);
      recalcAllLiveSas();

      const saveBtn = stageSlot.querySelector('#btn-save-sas');
      if (saveBtn) {
        saveBtn.textContent = `Simpan Nilai SAS (${Object.keys(dirtySasMap).length})`;
      }
    };

    stageSlot.querySelectorAll('.sas-inp').forEach((inp) => {
      inp.addEventListener('input', () => recordSasDirty(inp));
      inp.addEventListener('blur', () => {
        const p = parseScoreVal(inp.value);
        inp.value = p !== null ? String(p) : '';
      });
    });

    bindSpreadsheetGrid(stageSlot, '.sas-inp', recordSasDirty);

    stageSlot.querySelector('#btn-save-sas')?.addEventListener('click', async (e) => {
      const items = Object.values(dirtySasMap);
      if (items.length === 0) {
        showBanner('Belum ada perubahan nilai ujian SAS untuk disimpan.', 'is-warning');
        return;
      }
      const btn = e.currentTarget;
      btn.disabled = true;
      btn.textContent = 'Menyimpan...';
      try {
        await callApi('saveUjianPeriodeBatch', {
          kelas: selectedKelas,
          mapel: selectedMapel,
          tahunPelajaran: tp,
          semester: sem,
          items
        });
        dirtySasMap = {};
        showBanner(`Nilai SAS untuk ${items.length} siswa berhasil disimpan.`, 'is-success');
        await loadAllBundle();
      } catch (err) {
        showBanner(err.message, 'is-error');
        btn.disabled = false;
        btn.textContent = `Simpan Nilai SAS (${items.length})`;
      }
    });
  }

  function renderCurrentTab() {
    if (!rekapBundle) return;
    if (activeTab === 'tp') renderTpTab();
    else if (activeTab === 'formatif') renderFormatifTab();
    else if (activeTab === 'pts') renderPtsTab();
    else if (activeTab === 'sas') renderSasTab();
    else renderSumatifTab();
  }

  function switchTab(tabId, notifyNav = true) {
    if (!VALID_PENILAIAN_TABS.includes(tabId)) return;
    activeTab = tabId;
    tabBtns.forEach((b) => {
      const sel = b.dataset.tab === tabId;
      b.setAttribute('aria-selected', sel ? 'true' : 'false');
      b.setAttribute('tabindex', sel ? '0' : '-1');
      if (sel) {
        stageSlot.setAttribute('aria-labelledby', b.id);
        b.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
      }
    });
    if (notifyNav && typeof onTabSync === 'function') {
      onTabSync(tabId);
    }
    renderCurrentTab();
  }

  // Izinkan pintasan sidebar (#penilaian, #penilaian-pts, #penilaian-sas) berpindah tab instan tanpa muat ulang jaringan
  container.__switchPenilaianTab = (targetTab) => {
    switchTab(targetTab, false);
  };

  let loadVersion = 0;
  async function loadAllBundle() {
    const version = ++loadVersion;
    rekapBundle = null;
    stageSlot.innerHTML = `
      <div class="state-box" aria-busy="true">
        <div class="state-box-title">Memuat data penilaian ${escapeHtml(selectedKelas)} (${escapeHtml(selectedMapel)})...</div>
        <p class="state-box-desc">Menghitung Tujuan Pembelajaran, nilai sumatif harian, nilai PTS, nilai SAS, dan validasi T/R e-Rapor.</p>
      </div>
    `;
    try {
      const [bundleRes, fmtRes] = await Promise.all([
        callApi('getRekapPenilaianKelasMapel', {
          kelas: selectedKelas,
          mapel: selectedMapel,
          tahunPelajaran: tp,
          semester: sem
        }),
        callApi('getFormatif', {
          kelas: selectedKelas,
          mapel: selectedMapel,
          tahunPelajaran: tp,
          semester: sem
        })
      ]);
      if (version !== loadVersion) return;
      rekapBundle = bundleRes;
      formatifList = fmtRes || [];
      appState.selectedKelas = selectedKelas;
      updateAccessBadge();
      renderCurrentTab();
    } catch (err) {
      stageSlot.innerHTML = `
        <div class="state-box">
          <div class="state-box-title" style="color:var(--status-err-fg);">Gagal memuat data penilaian</div>
          <p class="state-box-desc">${escapeHtml(err.message)}</p>
          <button type="button" id="pnl-retry-btn" class="btn btn-primary btn-sm">Coba Lagi</button>
        </div>
      `;
      stageSlot.querySelector('#pnl-retry-btn')?.addEventListener('click', loadAllBundle);
    }
  }

  tabBtns.forEach((btn, idx) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab, true));
    btn.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft' || e.key === 'Home' || e.key === 'End') {
        e.preventDefault();
        let nextIdx = idx;
        if (e.key === 'Home') nextIdx = 0;
        else if (e.key === 'End') nextIdx = tabBtns.length - 1;
        else nextIdx = (idx + (e.key === 'ArrowRight' ? 1 : -1) + tabBtns.length) % tabBtns.length;
        const next = tabBtns[nextIdx];
        next.focus();
        switchTab(next.dataset.tab, true);
      }
    });
  });

  kelasSel.addEventListener('change', () => {
    dirtyHarianMap = {}; dirtyPtsMap = {}; dirtySasMap = {};
    selectedKelas = kelasSel.value;
    const avail = getMapelForKelas(selectedKelas);
    const stillValid = avail.some(m => (m.mapel_db_gtk || m.nama_cetak_pts) === selectedMapel);
    if (!stillValid && avail.length > 0) {
      const nextDefault = avail.find(m => canEditMapelClient(user, selectedKelas, m.mapel_db_gtk || m.nama_cetak_pts, mapelMeta, guruMapelByKelas)) || avail[0];
      selectedMapel = nextDefault.mapel_db_gtk || nextDefault.nama_cetak_pts;
    }
    mapelSel.innerHTML = avail.map(m => {
      const val = m.mapel_db_gtk || m.nama_cetak_pts;
      return `<option value="${escapeHtml(val)}" ${val === selectedMapel ? 'selected' : ''}>[${escapeHtml(m.kategori_pts)}] ${escapeHtml(m.nama_cetak_pts)}</option>`;
    }).join('');
    loadAllBundle();
  });

  mapelSel.addEventListener('change', () => {
    dirtyHarianMap = {}; dirtyPtsMap = {}; dirtySasMap = {};
    selectedMapel = mapelSel.value;
    loadAllBundle();
  });

  container.querySelector('#pnl-print-blanko-all').addEventListener('click', (e) => {
    triggerPrintBlanko('bundel', e.currentTarget);
  });

  container.querySelector('#pnl-reload-btn').addEventListener('click', () => {
    invalidateReadCache();
    loadAllBundle();
  });

  container.querySelector('#nh-f-tp').addEventListener('change', (e) => {
    const tps = rekapBundle?.masterTp || [];
    const chosen = tps.find(t => t.idTp === e.target.value);
    if (!chosen?.kodeTp) return;
    const namaInp = container.querySelector('#nh-f-nama');
    const current = namaInp.value.trim();
    const isAutoVal = !current || /^SLM\s+\d+$/i.test(current) || tps.some(t => t.kodeTp === current);
    if (isAutoVal) {
      namaInp.value = chosen.kodeTp;
    }
  });

  container.querySelectorAll('.btn-close-nhcol').forEach(b => b.addEventListener('click', () => nhDialog.close()));

  nhForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!nhForm.checkValidity()) {
      nhForm.querySelector(':invalid')?.focus();
      return;
    }
    const saveBtn = container.querySelector('#nh-col-save-btn');
    saveBtn.disabled = true;
    saveBtn.textContent = 'Menyimpan...';
    try {
      await callApi('saveNilaiHarianHeader', {
        item: {
          idPenilaian: container.querySelector('#nh-f-id').value.trim(),
          tahunPelajaran: tp,
          semester: sem,
          kelas: selectedKelas,
          mapel: selectedMapel,
          namaKolom: container.querySelector('#nh-f-nama').value.trim(),
          idTp: container.querySelector('#nh-f-tp').value,
          teknik: container.querySelector('#nh-f-teknik').value,
          tanggal: container.querySelector('#nh-f-tgl').value,
          bobot: Number(container.querySelector('#nh-f-bobot').value || 1),
          masukPts: container.querySelector('#nh-f-masuk-pts').checked ? 'YA' : 'TIDAK'
        }
      });
      nhDialog.close();
      showBanner('Kolom sumatif harian berhasil disimpan.', 'is-success');
      await loadAllBundle();
    } catch (err) {
      container.querySelector('#nh-col-err').innerHTML = `<div class="notice-banner is-error">${escapeHtml(err.message)}</div>`;
    } finally {
      saveBtn.disabled = false;
      saveBtn.textContent = 'Simpan Kolom';
    }
  });

  container.querySelector('#nh-col-delete-btn').addEventListener('click', async (e) => {
    if (!editingColHeader) return;
    const btn = e.currentTarget;
    btn.disabled = true;
    try {
      await callApi('deleteNilaiHarianHeader', { idPenilaian: editingColHeader.idPenilaian });
      nhDialog.close();
      showBanner(`Kolom "${editingColHeader.namaKolom}" berhasil dihapus.`, 'is-success');
      await loadAllBundle();
    } catch (err) {
      container.querySelector('#nh-col-err').innerHTML = `<div class="notice-banner is-error">${escapeHtml(err.message)}</div>`;
    } finally {
      btn.disabled = false;
    }
  });

  loadAllBundle();
}
