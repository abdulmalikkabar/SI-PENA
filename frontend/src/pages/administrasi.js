import { callApi, getSession, invalidateReadCache } from '../lib/api.js';
import { escapeHtml, openModal, iconSvg, announcePolite, showConfirmDialog } from '../lib/ui.js';
import { openAiSettingsModal } from '../lib/aiSettingsModal.js';
import { printDokumenPembelajaran, printBundelModulAjar, printJadwalKelas, printInventarisKelas } from '../print/admPrint.js';
import { printCoverPerangkatAjar } from '../print/coverPerangkatPrint.js';
import { renderJadwalPelajaranPanel } from './jadwalPelajaranPanel.js';
import { renderAtpPanel } from './atpPanel.js';
import { renderProtaPromesPanel } from './protaPromesPanel.js';
import { triggerPrintKalender1Tahun } from '../print/kalenderPrint.js';
import { extractTingkatKelas, isMapelApplicableForKelas } from '../../lib/jadwalEngine.js';
import {
  MODEL_PEMBELAJARAN_OPTIONS,
  buildModulAjarDraftFromAtp,
  buildModulAjarPrompt,
  buildPertemuanScheduleFromPromes,
  buildSiblingSubmateriContext,
  normalizeModulAjarPayload,
  parseExternalAiModulResponse,
  sanitizeImageDataUrl,
  sanitizeModulSvg
} from '../../lib/modulAjarEngine.js';

function resizeModulImageToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('File bukan gambar PNG/JPG/WebP yang valid.'));
      img.onload = () => {
        const maxW = 900;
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
        let dataUrl = canvas.toDataURL('image/jpeg', 0.84);
        if (dataUrl.length > 340000) dataUrl = canvas.toDataURL('image/jpeg', 0.68);
        if (dataUrl.length > 370000) {
          reject(new Error('Ukuran gambar masih terlalu besar setelah kompresi. Gunakan gambar lebih kecil.'));
          return;
        }
        resolve(dataUrl);
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}
import { buildPromesViewModel } from '../../lib/protaPromesEngine.js';

async function callAiApi(action, payload = {}) {
  const sess = getSession();
  let res;
  try {
    res = await fetch('/api/ai', {
      method: 'POST',
      mode: 'same-origin',
      redirect: 'error',
      cache: 'no-store',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action, token: sess?.token || '', ...payload }),
      signal: AbortSignal.timeout(65000)
    });
  } catch (err) {
    const msg = String(err?.message || '');
    if (err?.name === 'TimeoutError' || err?.name === 'AbortError' || /timed out/i.test(msg)) {
      throw new Error('Layanan AI terlalu lama merespons (timeout). Silakan coba klik sekali lagi atau gunakan "Isi dari Data ATP".');
    }
    throw err;
  }
  const json = await res.json();
  if (!json || json.ok !== true) {
    const err = new Error(json?.error || 'Permintaan AI gagal diproses.');
    err.code = json?.code || 'AI_ERROR';
    throw err;
  }
  return json;
}

const HARI_6 = ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];

const JENIS_DOK_LIST = [
  { value: 'MODUL_AJAR', label: 'Modul Ajar Pembelajaran Mendalam' },
  { value: 'REMEDIAL_PENGAYAAN', label: 'Program Remedial & Pengayaan' },
  { value: 'REFLEKSI', label: 'Refleksi Pembelajaran Semester' }
];

const JENIS_DOK_SHORT = {
  MODUL_AJAR: 'Modul Ajar',
  REMEDIAL_PENGAYAAN: 'Remedial',
  REFLEKSI: 'Refleksi'
};

function formatTanggalRingkas(isoStr) {
  const s = String(isoStr || '').trim();
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[3]}/${m[2]}/${m[1]}`;
  return s || '-';
}

function defaultJadwalPelajaranRows() {
  return [
    { waktu: '07.30 - 08.05', Senin: 'Upacara', Selasa: '', Rabu: '', Kamis: '', Jumat: 'Kultum / Yasin', Sabtu: 'Senam Pagi' },
    { waktu: '08.05 - 08.40', Senin: '', Selasa: '', Rabu: '', Kamis: '', Jumat: '', Sabtu: '' },
    { waktu: '08.40 - 09.15', Senin: '', Selasa: '', Rabu: '', Kamis: '', Jumat: '', Sabtu: '' },
    { waktu: '09.15 - 09.50', Senin: '', Selasa: '', Rabu: '', Kamis: '', Jumat: '', Sabtu: '' },
    { waktu: '09.50 - 10.10', Senin: 'Istirahat', Selasa: 'Istirahat', Rabu: 'Istirahat', Kamis: 'Istirahat', Jumat: 'Istirahat', Sabtu: 'Istirahat' },
    { waktu: '10.10 - 10.45', Senin: '', Selasa: '', Rabu: '', Kamis: '', Jumat: '', Sabtu: '' },
    { waktu: '10.45 - 11.20', Senin: '', Selasa: '', Rabu: '', Kamis: '', Jumat: '', Sabtu: '' },
    { waktu: '11.20 - 11.55', Senin: '', Selasa: '', Rabu: '', Kamis: '', Jumat: '', Sabtu: '' }
  ];
}

function defaultJadwalPiketRows() {
  return Array.from({ length: 6 }, (_, i) => ({
    waktu: `Anggota ${i + 1}`,
    Senin: '', Selasa: '', Rabu: '', Kamis: '', Jumat: '', Sabtu: ''
  }));
}

export function renderAdministrasiPage(container, appState) {
  const { bootstrap } = appState;
  const user = bootstrap.user || {};
  const cfg = bootstrap.config || {};
  const tp = cfg.tahun_pelajaran || '2026/2027';
  const sem = String(cfg.semester_aktif || 'I').toUpperCase();
  const kelasList = bootstrap.kelasList || [];
  const mapelMeta = bootstrap.mapelMeta || [];
  const canEditTeaching = user.role !== 'KEPSEK';

  if (kelasList.length === 0) {
    container.innerHTML = `
      <div class="page-header">
        <div>
          <div class="page-eyebrow">Perangkat Guru &amp; Kelas</div>
          <h1 class="page-title">Rak Administrasi Kelas &amp; Pembelajaran</h1>
        </div>
      </div>
      <div class="state-box">
        <div class="state-box-title">Belum ada kelas terhubung</div>
      </div>
    `;
    return;
  }

  let selectedKelas = appState.selectedKelas && kelasList.includes(appState.selectedKelas)
    ? appState.selectedKelas
    : kelasList[0];
  let selectedMapel = mapelMeta[0] ? (mapelMeta[0].mapel_db_gtk || mapelMeta[0].nama_cetak_pts) : 'Matematika';
  let filterJenisDok = '';
  let filterMapelDok = '';
  let filterTpDok = '';
  let filterSemDok = sem;
  let activeTab = 'perangkat';

  let dokList = [];
  let jadwalBundle = { JADWAL_PELAJARAN: null, JADWAL_PIKET: null };
  let inventarisList = [];
  let rosterMeta = null;
  let deleteDokId = '';
  let protaRowsDraft = [];

  const canManageWali = () =>
    user.role === 'ADMIN' ||
    (user.role === 'WALI' && (user.waliKelasOf === selectedKelas || (user.kelasList || []).includes(selectedKelas)));

  container.innerHTML = `
    <div class="adm-sticky-header">
      <div class="page-header" style="padding-bottom:10px;margin-bottom:10px;align-items:center;">
        <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap;">
          <h1 class="page-title" style="font-size:1.35rem;">Administrasi Kelas</h1>
          <select id="adm-kelas-sel" aria-label="Pilih Rombel atau Kelas" style="width:auto;min-width:136px;min-height:38px;padding:6px 10px;">
            ${kelasList.map(k => `<option value="${escapeHtml(k)}" ${k === selectedKelas ? 'selected' : ''}>${escapeHtml(k)}</option>`).join('')}
          </select>
        </div>
        <div class="page-actions">
          <button type="button" id="adm-reload-btn" class="btn btn-ghost btn-sm">
            ${iconSvg('refresh')}
            <span>Segarkan</span>
          </button>
          <button type="button" id="adm-print-kaldik-btn" class="btn btn-secondary btn-sm">
            ${iconSvg('print')}
            <span>Cetak Kalender 1 Tahun</span>
          </button>
        </div>
      </div>

      <div id="adm-banner-slot" aria-live="polite"></div>

      <div class="carbon-tabs" role="tablist" aria-label="Menu Rak Administrasi" style="margin-bottom:10px;">
        <button type="button" role="tab" class="carbon-tab" id="adm-tab-perangkat" data-tab="perangkat" aria-selected="true" aria-controls="adm-stage">
          1. Perangkat Ajar
        </button>
        <button type="button" role="tab" class="carbon-tab" id="adm-tab-atp" data-tab="atp" aria-selected="false" aria-controls="adm-stage">
          2. Data ATP
        </button>
        <button type="button" role="tab" class="carbon-tab" id="adm-tab-protapromes" data-tab="protapromes" aria-selected="false" aria-controls="adm-stage">
          3. Prota &amp; Promes
        </button>
        <button type="button" role="tab" class="carbon-tab" id="adm-tab-jadwal" data-tab="jadwal" aria-selected="false" aria-controls="adm-stage">
          4. Jadwal 6 Hari
        </button>
        <button type="button" role="tab" class="carbon-tab" id="adm-tab-inv" data-tab="inventaris" aria-selected="false" aria-controls="adm-stage">
          5. Inventaris Kelas
        </button>
      </div>

      <div id="adm-sticky-subbar"></div>
    </div>

    <div id="adm-stage" role="tabpanel" aria-labelledby="adm-tab-perangkat"></div>

    <dialog id="dok-dialog" class="carbon-dialog dok-dialog-compact" closedby="any" aria-labelledby="dok-dialog-title" style="width:min(820px,calc(100vw - 24px));">
      <div class="carbon-dialog-head">
        <h1 id="dok-dialog-title">Susun Perangkat Ajar</h1>
        <button type="button" class="btn btn-ghost btn-sm btn-close-dok" aria-label="Tutup dialog">${iconSvg('close')}</button>
      </div>
      <form id="dok-form" novalidate>
        <div class="carbon-dialog-body">
          <div id="dok-err"></div>
          <input type="hidden" id="dok-f-id">
          <div class="split-2col" style="gap:10px;">
            <div class="field">
              <label for="dok-f-jenis">Jenis Dokumen</label>
              <select id="dok-f-jenis">
                ${JENIS_DOK_LIST.map(j => `<option value="${j.value}">${escapeHtml(j.label)}</option>`).join('')}
              </select>
            </div>
            <div class="field">
              <label for="dok-f-mapel">Mata Pelajaran</label>
              <select id="dok-f-mapel">
                ${mapelMeta.map(m => {
                  const v = m.mapel_db_gtk || m.nama_cetak_pts;
                  return `<option value="${escapeHtml(v)}">${escapeHtml(m.nama_cetak_pts)}</option>`;
                }).join('')}
              </select>
            </div>
          </div>
          <div class="field">
            <label for="dok-f-judul">Judul Dokumen / Topik</label>
            <input type="text" id="dok-f-judul" required data-error="dok-f-judul-err" placeholder="Otomatis terisi dari ATP/AI atau ketik manual">
            <div id="dok-f-judul-err" class="error-msg">Judul dokumen wajib diisi.</div>
          </div>

          <div id="dok-dynamic-fields"></div>
        </div>
        <div class="carbon-dialog-foot dok-foot-split">
          <div id="dok-foot-wizard-nav" class="dok-foot-group"></div>
          <div class="dok-foot-group">
            <button type="button" id="dok-print-modal-btn" class="btn btn-secondary btn-sm">
              ${iconSvg('print')}
              <span>Cetak A4</span>
            </button>
            <button type="button" class="btn btn-ghost btn-sm btn-close-dok">Tutup</button>
            <button type="button" id="dok-save-next-btn" class="btn btn-tertiary btn-sm" hidden>Simpan &amp; Lanjut</button>
            <button type="submit" id="dok-save-btn" class="btn btn-primary btn-sm">Simpan</button>
          </div>
        </div>
      </form>
    </dialog>

    <dialog id="dok-del-dialog" class="carbon-dialog" closedby="any" aria-labelledby="dok-del-title">
      <div class="carbon-dialog-head"><h1 id="dok-del-title">Hapus Dokumen Pembelajaran?</h1></div>
      <div class="carbon-dialog-body"><p>Dokumen ini akan dihapus secara permanen dari arsip kelas.</p></div>
      <div class="carbon-dialog-foot">
        <button type="button" id="dok-del-cancel" class="btn btn-ghost" autofocus>Batal</button>
        <button type="button" id="dok-del-confirm" class="btn btn-danger">Hapus</button>
      </div>
    </dialog>
  `;

  const bannerSlot = container.querySelector('#adm-banner-slot');
  const stageSlot = container.querySelector('#adm-stage');
  const kelasSel = container.querySelector('#adm-kelas-sel');
  const tabBtns = Array.from(container.querySelectorAll('.carbon-tab'));

  const dokDialog = container.querySelector('#dok-dialog');
  const dokForm = container.querySelector('#dok-form');
  const dokJenisSel = container.querySelector('#dok-f-jenis');
  const dokMapelSel = container.querySelector('#dok-f-mapel');
  const dokDynamicSlot = container.querySelector('#dok-dynamic-fields');
  const dokDelDialog = container.querySelector('#dok-del-dialog');
  const stickySubbar = container.querySelector('#adm-sticky-subbar');

  function showBanner(msg, kind = 'is-success') {
    bannerSlot.innerHTML = msg
      ? `<div class="notice-banner ${kind}">${escapeHtml(msg)}</div>`
      : '';
    if (msg) announcePolite(msg);
  }

  let atpOptionsCache = [];
  let acuanJadwalCache = null;
  let promesVmCache = null;
  let currentPromesSchedule = null;
  let modulMetaDraft = {};
  let modulModalHooks = null;

  function resolvePenandatanganDok(mapelName = '') {
    if (user.role !== 'ADMIN' && user.role !== 'KEPSEK') {
      return { nama: user.nama || '.........................', nip: user.nip || '-' };
    }
    const mLow = String(mapelName || '').trim().toLowerCase();
    const gmList = Array.isArray(bootstrap?.guruMapelByKelas?.[selectedKelas])
      ? bootstrap.guruMapelByKelas[selectedKelas]
      : [];
    if (mLow && gmList.length > 0) {
      const matchedGm = gmList.find((g) => {
        const gMapel = String(g.mapel || '').toLowerCase();
        return gMapel && (mLow.includes(gMapel) || gMapel.includes(mLow) || (/pai|agama/.test(mLow) && /pai|agama/.test(gMapel)) || (/pjok|jasmani/.test(mLow) && /pjok|jasmani/.test(gMapel)));
      });
      if (matchedGm?.nama) {
        return { nama: matchedGm.nama, nip: matchedGm.nip || '-' };
      }
    }
    if (rosterMeta?.waliKelas?.nama) {
      return { nama: rosterMeta.waliKelas.nama, nip: rosterMeta.waliKelas.nip || '-' };
    }
    return { nama: user.nama || '.........................', nip: user.nip || '-' };
  }

  function getExistingModulsByMapel(mapelName) {
    return dokList.filter((d) => d.jenisDok === 'MODUL_AJAR' && d.mapel === mapelName);
  }

  function getExistingModulsForAtp(mapelName, atpItemOrNo) {
    const isObj = atpItemOrNo && typeof atpItemOrNo === 'object';
    const targetId = isObj ? String(atpItemOrNo.id || '').trim() : '';
    const targetNo = String(isObj ? atpItemOrNo.noAtp : atpItemOrNo || '').trim().toLowerCase();
    const targetMateri = isObj ? String(atpItemOrNo.materi || '').trim().toLowerCase() : '';
    const targetSub = isObj ? String(atpItemOrNo.subMateri || '').trim().toLowerCase() : '';
    if (!targetId && !targetNo) return [];

    const hasDupNo = Boolean(targetNo) && atpOptionsCache.filter(
      (x) => String(x.noAtp || '').trim().toLowerCase() === targetNo
    ).length > 1;

    return dokList.filter((d) => {
      if (d.jenisDok !== 'MODUL_AJAR' || d.mapel !== mapelName) return false;
      const docAtpId = String(d.payload?.atpId || '').trim();
      if (targetId && docAtpId) {
        return docAtpId === targetId;
      }
      const docNo = String(d.payload?.noAtp || '').trim().toLowerCase();
      if (!targetNo || docNo !== targetNo) return false;
      if (hasDupNo) {
        const docSub = String(d.payload?.subMateri || '').trim().toLowerCase();
        const docMateri = String(d.payload?.materi || '').trim().toLowerCase();
        if (targetSub && docSub) return docSub === targetSub;
        if (targetMateri && docMateri) return docMateri === targetMateri;
        return false;
      }
      return true;
    });
  }

  function populateDokMapelOptions(currentValue = '') {
    const allowed = mapelMeta.filter((m) => isMapelApplicableForKelas(m, selectedKelas));
    const list = allowed.length > 0 ? allowed : mapelMeta;
    dokMapelSel.innerHTML = list.map((m) => {
      const v = m.mapel_db_gtk || m.nama_cetak_pts;
      const count = getExistingModulsByMapel(v).length;
      const badge = count > 0 ? ` [✓ ${count} Modul]` : '';
      return `<option value="${escapeHtml(v)}">${escapeHtml(m.nama_cetak_pts + badge)}</option>`;
    }).join('');
    const vals = list.map((m) => m.mapel_db_gtk || m.nama_cetak_pts);
    if (currentValue && vals.includes(currentValue)) {
      dokMapelSel.value = currentValue;
    } else if (vals.length > 0) {
      dokMapelSel.value = vals[0];
    }
  }

  function renderAtpSelectOptions(preselectAtpId = '') {
    const atpSel = dokDynamicSlot.querySelector('#ma-atp-sel');
    const infoEl = dokDynamicSlot.querySelector('#ma-atp-info');
    if (!atpSel) return;
    if (atpOptionsCache.length === 0) {
      atpSel.innerHTML = '<option value="">Belum ada Data ATP untuk mapel & semester ini</option>';
      if (infoEl) infoEl.textContent = 'Isi Data ATP di tab 2. Data ATP terlebih dahulu, atau isi form Modul Ajar secara manual.';
      return;
    }
    atpSel.innerHTML = [
      '<option value="">-- Pilih Tujuan Pembelajaran (ATP) --</option>',
      ...atpOptionsCache.map((it) => {
        const sch = buildPertemuanScheduleFromPromes({ atpItem: it, promesVm: promesVmCache, acuanJadwal: acuanJadwalCache });
        const existingForTp = getExistingModulsForAtp(dokMapelSel.value, it);
        const doneSet = new Set(existingForTp.map((d) => Number(d.payload?.pertemuanKe || 0)).filter(Boolean));
        const doneCount = doneSet.size;
        let statusTag = '[Belum]';
        if (doneCount >= sch.jumlahPertemuan && sch.jumlahPertemuan > 0) {
          statusTag = `[✓ Lengkap ${doneCount}/${sch.jumlahPertemuan}]`;
        } else if (doneCount > 0) {
          statusTag = `[Sebagian ${doneCount}/${sch.jumlahPertemuan}]`;
        }
        const topikPart = [it.materi, it.subMateri].filter(Boolean).join(' - ') || it.tp || '';
        const label = `${statusTag} ${it.noAtp || '-'} | ${String(topikPart).slice(0, 65)} (${it.alokasiJp || 2} JP, ${sch.jumlahPertemuan} Ptn)`;
        return `<option value="${escapeHtml(it.id)}" ${it.id === preselectAtpId ? 'selected' : ''}>${escapeHtml(label)}</option>`;
      })
    ].join('');
    const mapelTotal = getExistingModulsByMapel(dokMapelSel.value).length;
    const mapelInfo = mapelTotal > 0 ? `Mapel ini sudah memiliki ${mapelTotal} Modul Ajar.` : 'Mapel ini belum memiliki Modul Ajar.';
    if (infoEl) infoEl.textContent = `${atpOptionsCache.length} TP tersedia (Sem. ${filterSemDok}). ${mapelInfo}`;
  }

  async function loadAtpOptionsForModul(preselectAtpId = '') {
    const atpSel = dokDynamicSlot.querySelector('#ma-atp-sel');
    const infoEl = dokDynamicSlot.querySelector('#ma-atp-info');
    if (!atpSel) return;
    atpSel.innerHTML = '<option value="">Memuat Data ATP...</option>';
    atpSel.disabled = true;
    try {
      const [res, ppRes] = await Promise.all([
        callApi('getAtpList', {
          kelas: selectedKelas,
          mapel: dokMapelSel.value,
          tahunPelajaran: tp,
          semester: filterSemDok
        }),
        callApi('getProtaPromesData', {
          kelas: selectedKelas,
          mapel: dokMapelSel.value,
          tahunPelajaran: tp
        }).catch(() => null)
      ]);
      atpOptionsCache = Array.isArray(res?.items) ? res.items : [];
      acuanJadwalCache = res?.acuanJadwal || null;

      if (ppRes) {
        const kalSem = filterSemDok === 'II' ? ppRes.kalenderSem2 : ppRes.kalenderSem1;
        promesVmCache = buildPromesViewModel({
          semester: filterSemDok,
          atpItems: atpOptionsCache,
          jadwalMapelAcuan: ppRes.jadwalMapelAcuan || acuanJadwalCache,
          kalenderSemester: kalSem
        });
      } else {
        promesVmCache = null;
      }

      renderAtpSelectOptions(preselectAtpId);
    } catch (err) {
      atpOptionsCache = [];
      promesVmCache = null;
      atpSel.innerHTML = '<option value="">Gagal memuat Data ATP</option>';
      if (infoEl) infoEl.textContent = err.message;
    } finally {
      atpSel.disabled = false;
    }
  }

  /* Form Dinamis Dokumen Pembelajaran */
  function renderDynamicDokFields(jenis, payload = {}) {
    const wizardFootSlot = container.querySelector('#dok-foot-wizard-nav');
    const saveNextBtn = container.querySelector('#dok-save-next-btn');
    if (wizardFootSlot) wizardFootSlot.innerHTML = '';
    if (saveNextBtn) saveNextBtn.hidden = jenis !== 'MODUL_AJAR';
    modulModalHooks = null;

    if (jenis === 'MODUL_AJAR') {
      modulMetaDraft = {
        atpId: payload.atpId || '',
        noAtp: payload.noAtp || '',
        semester: payload.semester || sem,
        fase: payload.fase || '',
        pertemuanKe: Number(payload.pertemuanKe || 1) || 1,
        jumlahPertemuan: Number(payload.jumlahPertemuan || 1) || 1,
        alokasiJp: Number(payload.alokasiJp || 2) || 2,
        totalJpAtp: Number(payload.totalJpAtp || payload.alokasiJp || 2) || 2,
        totalMenit: Number(payload.totalMenit || 70) || 70,
        jadwalPromes: payload.jadwalPromes || ''
      };
      currentPromesSchedule = null;
      const selectedModel = payload.modelPembelajaran || MODEL_PEMBELAJARAN_OPTIONS[0];
      const MA_SLIDES = [
        { key: 0, short: '1. Sumber & AI' },
        { key: 1, short: '2. Identifikasi' },
        { key: 2, short: '3. Desain' },
        { key: 3, short: '4. Pengalaman' },
        { key: 4, short: '5. Asesmen' },
        { key: 5, short: '6. LKPD & Lamp.' }
      ];
      dokDynamicSlot.innerHTML = `
        <div class="ma-wizard-stepper" role="tablist" aria-label="Langkah Penyusunan Modul Ajar">
          ${MA_SLIDES.map((s) => `
            <button type="button" class="ma-step-pill" data-ma-step="${s.key}" ${s.key === 0 ? 'aria-current="step"' : ''}>
              ${escapeHtml(s.short)}
            </button>
          `).join('')}
        </div>

        <section class="ma-slide-pane is-active" data-ma-pane="0">
          <div class="field">
            <label for="ma-atp-sel">Tujuan Pembelajaran dari Data ATP (Semester ${escapeHtml(filterSemDok)})</label>
            <select id="ma-atp-sel"></select>
            <div id="ma-atp-info" class="field-hint">Memuat Data ATP...</div>
          </div>

          <div id="ma-existing-notice"></div>

          <div class="ma-grid-3">
            <div class="field">
              <label for="ma-ptn-ke">Pertemuan</label>
              <select id="ma-ptn-ke">
                <option value="${modulMetaDraft.pertemuanKe}">Pertemuan ${modulMetaDraft.pertemuanKe} dari ${modulMetaDraft.jumlahPertemuan}</option>
              </select>
            </div>
            <div class="field">
              <label for="ma-jp-ptn">JP (1-4)</label>
              <input type="number" id="ma-jp-ptn" min="1" max="4" value="${Math.min(4, Math.max(1, modulMetaDraft.alokasiJp || 2))}">
            </div>
            <div class="field">
              <label for="ma-model">Model Pembelajaran</label>
              <select id="ma-model">
                ${MODEL_PEMBELAJARAN_OPTIONS.map((m) => `<option value="${escapeHtml(m)}" ${m === selectedModel ? 'selected' : ''}>${escapeHtml(m)}</option>`).join('')}
              </select>
            </div>
          </div>

          <div class="field">
            <label for="ma-catatan-ai">Catatan Khusus AI (Opsional)</label>
            <input type="text" id="ma-catatan-ai" placeholder="Contoh: fokus submateri tertentu, tanpa proyektor">
          </div>

          <div class="ma-action-bar">
            <button type="button" id="ma-btn-gen-ai" class="btn btn-primary btn-sm">Susun 1 Pertemuan (AI)</button>
            <button type="button" id="ma-btn-gen-all-ai" class="btn btn-secondary btn-sm">Susun Semua Pertemuan (AI)</button>
            <button type="button" id="ma-btn-fill-atp" class="btn btn-ghost btn-sm">Susun Manual (Tanpa AI)</button>
            <button type="button" id="ma-btn-toggle-web" class="btn btn-tertiary btn-sm">Prompt Web (Tanpa API Key)</button>
          </div>

          <div id="ma-web-prompt-box" class="ma-web-box" hidden>
            <div class="field">
              <label for="ma-web-prompt-preview">1. Prompt Siap Kirim (Otomatis dari Data ATP &amp; Pertemuan)</label>
              <textarea id="ma-web-prompt-preview" rows="4" readonly style="background:var(--canvas);font-family:var(--font-mono);font-size:0.78rem;color:var(--text-secondary);" placeholder="Pilih Tujuan Pembelajaran (ATP) terlebih dahulu agar prompt muncul otomatis di sini..."></textarea>
            </div>
            <div style="display:flex;flex-wrap:wrap;gap:6px;align-items:center;">
              <button type="button" id="ma-btn-copy-prompt" class="btn btn-primary btn-sm">1. Salin Prompt</button>
              <a href="https://gemini.google.com/" target="_blank" rel="noopener noreferrer" class="btn btn-ghost btn-sm">2a. Buka Gemini Web</a>
              <a href="https://chatgpt.com/" target="_blank" rel="noopener noreferrer" class="btn btn-ghost btn-sm">2b. Buka ChatGPT Web</a>
            </div>
            <div class="field">
              <label for="ma-web-json-input">3. Tempel Hasil JSON dari Gemini / ChatGPT Web</label>
              <textarea id="ma-web-json-input" rows="3" style="background:var(--canvas);font-family:var(--font-mono);font-size:0.8rem;" placeholder='Tempel seluruh balasan JSON (mulai dari { sampai }) di sini...'></textarea>
            </div>
            <button type="button" id="ma-btn-apply-web-json" class="btn btn-secondary btn-sm" style="width:100%;">Terapkan Hasil ke 6 Slide</button>
          </div>

          <div id="ma-ai-status"></div>
        </section>

        <section class="ma-slide-pane" data-ma-pane="1">
          <div class="split-2col">
            <div class="field">
              <label for="ma-alokasi">Alokasi Waktu</label>
              <input type="text" id="ma-alokasi" value="${escapeHtml(payload.alokasiWaktu || 'Pertemuan 1 dari 1 (2 JP = 70 menit)')}">
            </div>
            <div class="field">
              <label for="ma-dimensi">Target 8 Dimensi Profil Lulusan</label>
              <input type="text" id="ma-dimensi" value="${escapeHtml(payload.dimensiProfil || 'Penalaran Kritis, Kolaborasi, Kemandirian')}">
            </div>
          </div>
          <div class="field">
            <label for="ma-karakteristik">Karakteristik Peserta Didik</label>
            <textarea id="ma-karakteristik" rows="2">${escapeHtml(payload.karakteristik || '')}</textarea>
          </div>
          <div class="field">
            <label for="ma-cp">Capaian Pembelajaran (CP Resmi BSKAP 046/2025)</label>
            <textarea id="ma-cp" rows="3">${escapeHtml(payload.capaianPembelajaran || '')}</textarea>
          </div>
          <div class="field">
            <label for="ma-kompetensi-awal">Kompetensi Awal / Prasyarat</label>
            <textarea id="ma-kompetensi-awal" rows="2">${escapeHtml(payload.kompetensiAwal || '')}</textarea>
          </div>
        </section>

        <section class="ma-slide-pane" data-ma-pane="2">
          <div class="split-2col">
            <div class="field">
              <label for="ma-materi">Materi Pokok</label>
              <input type="text" id="ma-materi" value="${escapeHtml(payload.materi || '')}">
            </div>
            <div class="field">
              <label for="ma-submateri">Submateri / Fokus Pertemuan</label>
              <input type="text" id="ma-submateri" value="${escapeHtml(payload.subMateri || '')}">
            </div>
          </div>
          <div class="field">
            <label for="ma-tp">Tujuan Pembelajaran (TP)</label>
            <textarea id="ma-tp" rows="2">${escapeHtml(payload.tujuanPembelajaran || '')}</textarea>
          </div>
          <div class="field">
            <label for="ma-peran">Peran Pertemuan dalam Mencapai TP</label>
            <textarea id="ma-peran" rows="2">${escapeHtml(payload.peranPertemuan || '')}</textarea>
          </div>
          <div class="field">
            <label for="ma-kktp">Kriteria Ketercapaian Tujuan Pembelajaran (KKTP)</label>
            <textarea id="ma-kktp" rows="2">${escapeHtml(payload.kktp || '')}</textarea>
          </div>
          <div class="split-2col">
            <div class="field">
              <label for="ma-bermakna">Pemahaman Bermakna</label>
              <textarea id="ma-bermakna" rows="2">${escapeHtml(payload.pemahamanBermakna || '')}</textarea>
            </div>
            <div class="field">
              <label for="ma-pemantik">Pertanyaan Pemantik</label>
              <textarea id="ma-pemantik" rows="2">${escapeHtml(payload.pertanyaanPemantik || '')}</textarea>
            </div>
          </div>
          <div class="field">
            <label for="ma-kemitraan">Kemitraan Pembelajaran</label>
            <textarea id="ma-kemitraan" rows="2">${escapeHtml(payload.kemitraanPembelajaran || '')}</textarea>
          </div>
          <div class="split-2col">
            <div class="field">
              <label for="ma-sarana">Lingkungan Belajar / Sarana &amp; Prasarana</label>
              <textarea id="ma-sarana" rows="2">${escapeHtml(payload.saranaPrasarana || '')}</textarea>
            </div>
            <div class="field">
              <label for="ma-digital">Pemanfaatan Digital &amp; Alternatif Non-Digital</label>
              <textarea id="ma-digital" rows="2">${escapeHtml(payload.pemanfaatanDigital || '')}</textarea>
            </div>
          </div>
        </section>

        <section class="ma-slide-pane" data-ma-pane="3">
          <div class="field">
            <label for="ma-memahami">1. Memahami (Berkesadaran, Bermakna, Menggembirakan)</label>
            <textarea id="ma-memahami" rows="3">${escapeHtml(payload.tahapMemahami || '')}</textarea>
          </div>
          <div class="field">
            <label for="ma-mengaplikasi">2. Mengaplikasi (Aktivitas Inti &amp; Diferensiasi 3 Jalur)</label>
            <textarea id="ma-mengaplikasi" rows="5">${escapeHtml(payload.tahapMengaplikasi || '')}</textarea>
          </div>
          <div class="field">
            <label for="ma-merefleksi">3. Merefleksi &amp; Penutup</label>
            <textarea id="ma-merefleksi" rows="3">${escapeHtml(payload.tahapMerefleksi || '')}</textarea>
          </div>
        </section>

        <section class="ma-slide-pane" data-ma-pane="4">
          <div class="field">
            <label for="ma-as-awal">Asesmen Awal (Diagnostik)</label>
            <textarea id="ma-as-awal" rows="2">${escapeHtml(payload.asesmenAwal || '')}</textarea>
          </div>
          <div class="field">
            <label for="ma-as-formatif">Asesmen Formatif (Soal/Tugas &amp; Kunci/Acuan Jawaban)</label>
            <textarea id="ma-as-formatif" rows="4">${escapeHtml(payload.asesmenFormatif || payload.rencanaAsesmen || '')}</textarea>
          </div>
          <div class="field">
            <label for="ma-as-sumatif">Asesmen Sumatif (Produk/Unjuk Kerja)</label>
            <textarea id="ma-as-sumatif" rows="2">${escapeHtml(payload.asesmenSumatif || '')}</textarea>
          </div>
          <div class="field">
            <label for="ma-rubrik">Rubrik Penilaian (Aspek | Skor 4 | Skor 3 | Skor 2 | Skor 1)</label>
            <textarea id="ma-rubrik" rows="3">${escapeHtml(payload.rubrikPenilaian || '')}</textarea>
          </div>
        </section>

        <section class="ma-slide-pane" data-ma-pane="5">
          <div class="split-2col">
            <div class="field">
              <label for="ma-lkpd-petunjuk">Petunjuk Pengerjaan LKPD</label>
              <textarea id="ma-lkpd-petunjuk" rows="2">${escapeHtml(payload.lkpdPetunjuk || '')}</textarea>
            </div>
            <div class="field">
              <label for="ma-lkpd-produk">Produk Utama / Bukti Belajar</label>
              <textarea id="ma-lkpd-produk" rows="2">${escapeHtml(payload.lkpdProduk || '')}</textarea>
            </div>
          </div>
          <div class="field">
            <label for="ma-lkpd-aktivitas">Aktivitas LKPD</label>
            <textarea id="ma-lkpd-aktivitas" rows="3">${escapeHtml(payload.lkpdAktivitas || payload.lkpdRingkas || '')}</textarea>
          </div>
          <div class="field">
            <label for="ma-lkpd-pertanyaan">Pertanyaan / Tugas LKPD</label>
            <textarea id="ma-lkpd-pertanyaan" rows="3">${escapeHtml(payload.lkpdPertanyaan || '')}</textarea>
          </div>
          <div class="field">
            <label for="ma-bahan-bacaan">Bahan Bacaan / Stimulus Utuh Siap Pakai (Mendukung Tabel Markdown <code>| Kolom 1 | Kolom 2 |</code>)</label>
            <textarea id="ma-bahan-bacaan" rows="4">${escapeHtml(payload.bahanBacaan || '')}</textarea>
          </div>

          <div class="panel-muted" style="padding:12px 14px;">
            <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px;margin-bottom:8px;">
              <div>
                <strong style="font-size:0.875rem;">Gambar / Diagram Ilustrasi Pembelajaran (Opsional)</strong>
                <div style="font-size:0.78rem;color:var(--ink-muted);">Terisi otomatis oleh diagram SVG dari AI atau unggah foto/ilustrasi JPG/PNG dari perangkat Anda.</div>
              </div>
              <div style="display:flex;gap:6px;flex-wrap:wrap;">
                <label class="btn btn-secondary btn-sm" style="margin:0;cursor:pointer;">
                  <span>+ Unggah Gambar</span>
                  <input type="file" id="ma-ilustrasi-file" accept="image/png,image/jpeg,image/webp" style="display:none;">
                </label>
                <button type="button" id="ma-ilustrasi-clear" class="btn btn-ghost btn-sm">Hapus Gambar</button>
              </div>
            </div>
            <div class="field" style="margin-bottom:8px;">
              <label for="ma-ilustrasi-caption">Keterangan Gambar / Diagram</label>
              <input type="text" id="ma-ilustrasi-caption" value="${escapeHtml(payload.ilustrasiCaption || '')}" placeholder="Contoh: Bagan Siklus Air / Ilustrasi Pecahan 1/2 dan 1/4">
            </div>
            <input type="hidden" id="ma-ilustrasi-svg" value="${escapeHtml(payload.ilustrasiSvg || '')}">
            <input type="hidden" id="ma-ilustrasi-img" value="${escapeHtml(payload.ilustrasiImageDataUrl || '')}">
            <div id="ma-ilustrasi-preview" style="border:1px dashed var(--hairline-strong);border-radius:var(--radius-md);padding:10px;background:var(--surface-card);text-align:center;min-height:48px;"></div>
          </div>
          <div class="split-2col">
            <div class="field">
              <label for="ma-pengayaan">Pengayaan</label>
              <textarea id="ma-pengayaan" rows="2">${escapeHtml(payload.pengayaan || '')}</textarea>
            </div>
            <div class="field">
              <label for="ma-penyederhanaan">Penyederhanaan / Dukungan</label>
              <textarea id="ma-penyederhanaan" rows="2">${escapeHtml(payload.penyederhanaan || '')}</textarea>
            </div>
          </div>
          <div class="split-2col">
            <div class="field">
              <label for="ma-ref-guru">Refleksi Guru</label>
              <textarea id="ma-ref-guru" rows="2">${escapeHtml(payload.refleksiGuru || '')}</textarea>
            </div>
            <div class="field">
              <label for="ma-ref-murid">Refleksi Murid</label>
              <textarea id="ma-ref-murid" rows="2">${escapeHtml(payload.refleksiMurid || '')}</textarea>
            </div>
          </div>
          <div class="split-2col">
            <div class="field">
              <label for="ma-glosarium">Glosarium</label>
              <textarea id="ma-glosarium" rows="2">${escapeHtml(payload.glosarium || '')}</textarea>
            </div>
            <div class="field">
              <label for="ma-pustaka">Daftar Pustaka / Sumber Belajar</label>
              <textarea id="ma-pustaka" rows="2">${escapeHtml(payload.daftarPustaka || payload.sumberBelajar || '')}</textarea>
            </div>
          </div>
        </section>
      `;

      if (wizardFootSlot) {
        wizardFootSlot.innerHTML = `
          <button type="button" id="ma-slide-prev" class="btn btn-ghost btn-sm" disabled>Sebelumnya</button>
          <span id="ma-slide-indicator" class="ma-slide-badge">1 / 6</span>
          <button type="button" id="ma-slide-next" class="btn btn-tertiary btn-sm">Lanjut</button>
        `;
      }

      let activeSlideIdx = 0;
      const slidePills = Array.from(dokDynamicSlot.querySelectorAll('.ma-step-pill'));
      const slidePanes = Array.from(dokDynamicSlot.querySelectorAll('.ma-slide-pane'));
      const btnPrevSlide = container.querySelector('#ma-slide-prev');
      const btnNextSlide = container.querySelector('#ma-slide-next');
      const indicatorEl = container.querySelector('#ma-slide-indicator');

      const goToSlide = (nextIdx) => {
        activeSlideIdx = Math.max(0, Math.min(MA_SLIDES.length - 1, nextIdx));
        slidePills.forEach((pill, i) => {
          if (i === activeSlideIdx) pill.setAttribute('aria-current', 'step');
          else pill.removeAttribute('aria-current');
        });
        slidePanes.forEach((pane, i) => {
          pane.classList.toggle('is-active', i === activeSlideIdx);
        });
        if (btnPrevSlide) btnPrevSlide.disabled = activeSlideIdx === 0;
        if (btnNextSlide) btnNextSlide.disabled = activeSlideIdx === MA_SLIDES.length - 1;
        if (indicatorEl) indicatorEl.textContent = `${activeSlideIdx + 1} / ${MA_SLIDES.length}`;
        const dlgBody = dokDialog.querySelector('.carbon-dialog-body');
        if (dlgBody) dlgBody.scrollTop = 0;
      };

      slidePills.forEach((pill) => {
        pill.addEventListener('click', () => goToSlide(Number(pill.dataset.maStep || 0)));
      });
      btnPrevSlide?.addEventListener('click', () => goToSlide(activeSlideIdx - 1));
      btnNextSlide?.addEventListener('click', () => goToSlide(activeSlideIdx + 1));

      const refreshWebPromptPreview = () => {
        const previewEl = dokDynamicSlot.querySelector('#ma-web-prompt-preview');
        if (!previewEl) return '';
        const picked = getSelectedAtpItem();
        if (!picked) {
          previewEl.value = '';
          return '';
        }
        const ptnKe = Number(dokDynamicSlot.querySelector('#ma-ptn-ke')?.value || 1) || 1;
        const jpPtn = Number(dokDynamicSlot.querySelector('#ma-jp-ptn')?.value || 0) || 0;
        const { prompt } = buildModulAjarPrompt({
          kelas: selectedKelas,
          mapel: dokMapelSel.value,
          tahunPelajaran: tp,
          semester: filterSemDok,
          atpItem: picked,
          acuanJadwal: acuanJadwalCache,
          promesSchedule: currentPromesSchedule,
          modelPembelajaran: dokDynamicSlot.querySelector('#ma-model')?.value || MODEL_PEMBELAJARAN_OPTIONS[0],
          pertemuanKe: ptnKe,
          jpPertemuan: jpPtn,
          fokusPertemuan: dokDynamicSlot.querySelector('#ma-submateri')?.value.trim() || '',
          rangkaianSubmateri: buildSiblingSubmateriContext(picked, atpOptionsCache),
          catatanGuru: dokDynamicSlot.querySelector('#ma-catatan-ai')?.value.trim() || '',
          wrapInCodeBlock: true
        });
        previewEl.value = prompt;
        return prompt;
      };

      dokDynamicSlot.querySelector('#ma-btn-toggle-web')?.addEventListener('click', () => {
        const box = dokDynamicSlot.querySelector('#ma-web-prompt-box');
        if (!box) return;
        box.hidden = !box.hidden;
        if (!box.hidden) refreshWebPromptPreview();
      });

      const updateExistingNotice = (atpItem, selectedPtn, sch) => {
        const slot = dokDynamicSlot.querySelector('#ma-existing-notice');
        if (!slot) return;
        if (!atpItem || !sch) {
          slot.innerHTML = '';
          return;
        }
        const existingForTp = getExistingModulsForAtp(dokMapelSel.value, atpItem);
        const doneNums = Array.from(new Set(existingForTp.map((d) => Number(d.payload?.pertemuanKe || 0)).filter(Boolean))).sort((a, b) => a - b);
        if (doneNums.length === 0) {
          slot.innerHTML = '';
          return;
        }
        const isCurrentDone = doneNums.includes(selectedPtn);
        const isAllDone = doneNums.length >= sch.jumlahPertemuan;
        if (isAllDone) {
          slot.innerHTML = `<div class="notice-banner is-success" style="margin-bottom:0;padding:8px 12px;font-size:0.8125rem;">TP ${escapeHtml(atpItem.noAtp || '-')} sudah lengkap (${doneNums.length}/${sch.jumlahPertemuan} pertemuan tersimpan). Pilih TP lain yang bertanda [Belum] atau ubah pertemuan yang sudah ada.</div>`;
        } else if (isCurrentDone) {
          const nextMissing = sch.meetings.find((m) => !doneNums.includes(m.pertemuanKe));
          const hintNext = nextMissing ? ` Pilih Pertemuan ${nextMissing.pertemuanKe} untuk melanjutkan.` : '';
          slot.innerHTML = `<div class="notice-banner is-warning" style="margin-bottom:0;padding:8px 12px;font-size:0.8125rem;">Pertemuan ${selectedPtn} pada TP ${escapeHtml(atpItem.noAtp || '-')} sudah pernah dibuat (tersimpan: Ptn ${doneNums.join(', ')}).${hintNext}</div>`;
        } else {
          slot.innerHTML = `<div class="notice-banner is-info" style="margin-bottom:0;padding:8px 12px;font-size:0.8125rem;">TP ${escapeHtml(atpItem.noAtp || '-')} sudah memiliki ${doneNums.length} dari ${sch.jumlahPertemuan} pertemuan (Ptn ${doneNums.join(', ')}). Pertemuan ${selectedPtn} belum dibuat dan siap disusun.</div>`;
        }
      };

      const syncPertemuanSelector = (atpItem, keepPtn = 0) => {
        const ptnSel = dokDynamicSlot.querySelector('#ma-ptn-ke');
        const jpInp = dokDynamicSlot.querySelector('#ma-jp-ptn');
        if (!ptnSel || !atpItem) return;
        const sch = buildPertemuanScheduleFromPromes({
          atpItem,
          promesVm: promesVmCache,
          acuanJadwal: acuanJadwalCache
        });
        currentPromesSchedule = sch;
        const existingForTp = getExistingModulsForAtp(dokMapelSel.value, atpItem);
        const doneSet = new Set(existingForTp.map((d) => Number(d.payload?.pertemuanKe || 0)).filter(Boolean));

        let selectedPtn = Number(keepPtn || 0) || 0;
        if (selectedPtn < 1) {
          const firstMissing = sch.meetings.find((m) => !doneSet.has(m.pertemuanKe));
          selectedPtn = firstMissing ? firstMissing.pertemuanKe : 1;
        }
        selectedPtn = Math.max(1, Math.min(sch.jumlahPertemuan, selectedPtn));

        ptnSel.innerHTML = sch.meetings.map((m) => {
          const promesPart = m.jadwalLabel ? ` - ${m.jadwalLabel}` : '';
          const doneTag = doneSet.has(m.pertemuanKe) ? ' [✓ Sudah dibuat]' : '';
          return `<option value="${m.pertemuanKe}" ${m.pertemuanKe === selectedPtn ? 'selected' : ''}>Pertemuan ${m.pertemuanKe}/${sch.jumlahPertemuan}${promesPart} (${m.jpPertemuan} JP)${doneTag}</option>`;
        }).join('');
        const activeSlot = sch.meetings[selectedPtn - 1];
        if (jpInp && activeSlot) jpInp.value = String(activeSlot.jpPertemuan);
        updateExistingNotice(atpItem, selectedPtn, sch);
      };

      const renderIlustrasiPreview = () => {
        const box = dokDynamicSlot.querySelector('#ma-ilustrasi-preview');
        if (!box) return;
        const imgUrl = sanitizeImageDataUrl(dokDynamicSlot.querySelector('#ma-ilustrasi-img')?.value || '');
        const svgStr = sanitizeModulSvg(dokDynamicSlot.querySelector('#ma-ilustrasi-svg')?.value || '');
        const cap = dokDynamicSlot.querySelector('#ma-ilustrasi-caption')?.value.trim() || '';
        if (imgUrl) {
          box.innerHTML = `<img src="${imgUrl}" alt="${escapeHtml(cap || 'Ilustrasi Pembelajaran')}" style="max-width:100%;max-height:220px;object-fit:contain;border-radius:6px;">${cap ? `<div style="font-size:0.78rem;color:var(--ink-muted);margin-top:6px;">${escapeHtml(cap)}</div>` : ''}`;
        } else if (svgStr) {
          box.innerHTML = `<div style="max-width:520px;margin:0 auto;">${svgStr}</div>${cap ? `<div style="font-size:0.78rem;color:var(--ink-muted);margin-top:6px;">Diagram AI: ${escapeHtml(cap)}</div>` : ''}`;
        } else {
          box.innerHTML = `<span style="font-size:0.8125rem;color:var(--ink-muted);">Belum ada gambar atau diagram. Otomatis terisi jika AI membuat diagram, atau klik "+ Unggah Gambar".</span>`;
        }
      };

      dokDynamicSlot.querySelector('#ma-ilustrasi-file')?.addEventListener('change', async (ev) => {
        const file = ev.target.files?.[0];
        if (!file) return;
        try {
          const dataUrl = await resizeModulImageToDataUrl(file);
          const imgHidden = dokDynamicSlot.querySelector('#ma-ilustrasi-img');
          if (imgHidden) imgHidden.value = dataUrl;
          renderIlustrasiPreview();
        } catch (err) {
          showBanner(err.message, 'is-error');
        } finally {
          ev.target.value = '';
        }
      });

      dokDynamicSlot.querySelector('#ma-ilustrasi-clear')?.addEventListener('click', () => {
        const imgHidden = dokDynamicSlot.querySelector('#ma-ilustrasi-img');
        const svgHidden = dokDynamicSlot.querySelector('#ma-ilustrasi-svg');
        const capInp = dokDynamicSlot.querySelector('#ma-ilustrasi-caption');
        if (imgHidden) imgHidden.value = '';
        if (svgHidden) svgHidden.value = '';
        if (capInp) capInp.value = '';
        renderIlustrasiPreview();
      });

      dokDynamicSlot.querySelector('#ma-ilustrasi-caption')?.addEventListener('input', renderIlustrasiPreview);
      renderIlustrasiPreview();

      const applyModulValuesToDom = (judulText, nextPayload) => {
        if (judulText) container.querySelector('#dok-f-judul').value = judulText;
        modulMetaDraft = {
          atpId: nextPayload.atpId || '',
          noAtp: nextPayload.noAtp || '',
          semester: nextPayload.semester || sem,
          fase: nextPayload.fase || '',
          pertemuanKe: Number(nextPayload.pertemuanKe || 1) || 1,
          jumlahPertemuan: Number(nextPayload.jumlahPertemuan || 1) || 1,
          alokasiJp: Number(nextPayload.alokasiJp || 2) || 2,
          totalJpAtp: Number(nextPayload.totalJpAtp || nextPayload.alokasiJp || 2) || 2,
          totalMenit: Number(nextPayload.totalMenit || 70) || 70,
          jadwalPromes: nextPayload.jadwalPromes || ''
        };
        const setVal = (sel, val) => {
          const el = dokDynamicSlot.querySelector(sel);
          if (el) el.value = val || '';
        };
        setVal('#ma-alokasi', nextPayload.alokasiWaktu);
        setVal('#ma-dimensi', nextPayload.dimensiProfil);
        setVal('#ma-model', nextPayload.modelPembelajaran || MODEL_PEMBELAJARAN_OPTIONS[0]);
        setVal('#ma-karakteristik', nextPayload.karakteristik);
        setVal('#ma-cp', nextPayload.capaianPembelajaran);
        setVal('#ma-kompetensi-awal', nextPayload.kompetensiAwal);
        setVal('#ma-materi', nextPayload.materi);
        setVal('#ma-submateri', nextPayload.subMateri);
        setVal('#ma-tp', nextPayload.tujuanPembelajaran);
        setVal('#ma-peran', nextPayload.peranPertemuan);
        setVal('#ma-kktp', nextPayload.kktp);
        setVal('#ma-bermakna', nextPayload.pemahamanBermakna);
        setVal('#ma-pemantik', nextPayload.pertanyaanPemantik);
        setVal('#ma-kemitraan', nextPayload.kemitraanPembelajaran);
        setVal('#ma-sarana', nextPayload.saranaPrasarana);
        setVal('#ma-digital', nextPayload.pemanfaatanDigital);
        setVal('#ma-memahami', nextPayload.tahapMemahami);
        setVal('#ma-mengaplikasi', nextPayload.tahapMengaplikasi);
        setVal('#ma-merefleksi', nextPayload.tahapMerefleksi);
        setVal('#ma-as-awal', nextPayload.asesmenAwal);
        setVal('#ma-as-formatif', nextPayload.asesmenFormatif);
        setVal('#ma-as-sumatif', nextPayload.asesmenSumatif);
        setVal('#ma-rubrik', nextPayload.rubrikPenilaian);
        setVal('#ma-lkpd-petunjuk', nextPayload.lkpdPetunjuk);
        setVal('#ma-lkpd-aktivitas', nextPayload.lkpdAktivitas);
        setVal('#ma-lkpd-pertanyaan', nextPayload.lkpdPertanyaan);
        setVal('#ma-lkpd-produk', nextPayload.lkpdProduk);
        setVal('#ma-bahan-bacaan', nextPayload.bahanBacaan);
        setVal('#ma-ilustrasi-caption', nextPayload.ilustrasiCaption);
        setVal('#ma-ilustrasi-svg', nextPayload.ilustrasiSvg);
        setVal('#ma-ilustrasi-img', nextPayload.ilustrasiImageDataUrl);
        if (typeof renderIlustrasiPreview === 'function') renderIlustrasiPreview();
        setVal('#ma-pengayaan', nextPayload.pengayaan);
        setVal('#ma-penyederhanaan', nextPayload.penyederhanaan);
        setVal('#ma-ref-guru', nextPayload.refleksiGuru);
        setVal('#ma-ref-murid', nextPayload.refleksiMurid);
        setVal('#ma-glosarium', nextPayload.glosarium);
        setVal('#ma-pustaka', nextPayload.daftarPustaka);
      };

      const setAiStatus = (msg, kind = 'is-info') => {
        const slot = dokDynamicSlot.querySelector('#ma-ai-status');
        if (slot) slot.innerHTML = msg ? `<div class="notice-banner ${kind}">${escapeHtml(msg)}</div>` : '';
      };

      const getSelectedAtpItem = () => {
        const selId = dokDynamicSlot.querySelector('#ma-atp-sel')?.value || '';
        const found = atpOptionsCache.find((x) => x.id === selId);
        if (found) return found;
        const tpManual = dokDynamicSlot.querySelector('#ma-tp')?.value.trim() || '';
        const materiManual = dokDynamicSlot.querySelector('#ma-materi')?.value.trim() || container.querySelector('#dok-f-judul')?.value.trim() || '';
        if (tpManual || materiManual) {
          return {
            id: modulMetaDraft.atpId || '',
            noAtp: modulMetaDraft.noAtp || '',
            tp: tpManual,
            kktp: dokDynamicSlot.querySelector('#ma-kktp')?.value.trim() || '',
            materi: materiManual,
            subMateri: dokDynamicSlot.querySelector('#ma-submateri')?.value.trim() || '',
            alokasiJp: modulMetaDraft.totalJpAtp || modulMetaDraft.alokasiJp || 2,
            dimensiProfil: dokDynamicSlot.querySelector('#ma-dimensi')?.value.trim() || '',
            capaianPembelajaran: dokDynamicSlot.querySelector('#ma-cp')?.value.trim() || ''
          };
        }
        return null;
      };

      dokDynamicSlot.querySelector('#ma-atp-sel')?.addEventListener('change', (e) => {
        const picked = atpOptionsCache.find((x) => x.id === e.target.value);
        if (picked) syncPertemuanSelector(picked, 0);
        else updateExistingNotice(null, 1, null);
        const box = dokDynamicSlot.querySelector('#ma-web-prompt-box');
        if (box && !box.hidden) refreshWebPromptPreview();
      });

      dokDynamicSlot.querySelector('#ma-ptn-ke')?.addEventListener('change', (e) => {
        const ptnNum = Number(e.target.value || 1) || 1;
        const slot = currentPromesSchedule?.meetings?.[ptnNum - 1];
        const jpInp = dokDynamicSlot.querySelector('#ma-jp-ptn');
        if (slot && jpInp) jpInp.value = String(slot.jpPertemuan);
        const selId = dokDynamicSlot.querySelector('#ma-atp-sel')?.value || '';
        const picked = atpOptionsCache.find((x) => x.id === selId);
        if (picked) updateExistingNotice(picked, ptnNum, currentPromesSchedule);
        const box = dokDynamicSlot.querySelector('#ma-web-prompt-box');
        if (box && !box.hidden) refreshWebPromptPreview();
      });

      ['#ma-jp-ptn', '#ma-model', '#ma-catatan-ai'].forEach((sel) => {
        dokDynamicSlot.querySelector(sel)?.addEventListener('change', () => {
          const box = dokDynamicSlot.querySelector('#ma-web-prompt-box');
          if (box && !box.hidden) refreshWebPromptPreview();
        });
      });

      dokDynamicSlot.querySelector('#ma-btn-ai-cfg')?.addEventListener('click', () => {
        openAiSettingsModal({ user });
      });

      dokDynamicSlot.querySelector('#ma-btn-fill-atp')?.addEventListener('click', () => {
        const selId = dokDynamicSlot.querySelector('#ma-atp-sel')?.value || '';
        const picked = atpOptionsCache.find((x) => x.id === selId);
        if (!picked) {
          setAiStatus('Pilih salah satu TP dari dropdown Data ATP terlebih dahulu.', 'is-warning');
          return;
        }
        const ptnKe = Number(dokDynamicSlot.querySelector('#ma-ptn-ke')?.value || 1) || 1;
        const jpPtn = Number(dokDynamicSlot.querySelector('#ma-jp-ptn')?.value || 0) || 0;
        const draft = buildModulAjarDraftFromAtp({
          atpItem: picked,
          kelas: selectedKelas,
          mapel: dokMapelSel.value,
          semester: filterSemDok,
          acuanJadwal: acuanJadwalCache,
          promesSchedule: currentPromesSchedule,
          modelPembelajaran: dokDynamicSlot.querySelector('#ma-model')?.value,
          pertemuanKe: ptnKe,
          jpPertemuan: jpPtn,
          rangkaianSubmateri: buildSiblingSubmateriContext(picked, atpOptionsCache)
        });
        applyModulValuesToDom(draft.judul, draft.payload);
        setAiStatus(`Draf lengkap 6 bagian diisi dari ATP ${picked.noAtp || ''} (${draft.payload.alokasiWaktu}).`, 'is-success');
      });

      dokDynamicSlot.querySelector('#ma-btn-gen-ai')?.addEventListener('click', async (e) => {
        const picked = getSelectedAtpItem();
        if (!picked) {
          setAiStatus('Pilih satu TP dari Data ATP atau isi Tujuan Pembelajaran terlebih dahulu.', 'is-warning');
          return;
        }
        const btn = e.currentTarget;
        const fillBtn = dokDynamicSlot.querySelector('#ma-btn-fill-atp');
        const allBtn = dokDynamicSlot.querySelector('#ma-btn-gen-all-ai');
        btn.disabled = true;
        if (fillBtn) fillBtn.disabled = true;
        if (allBtn) allBtn.disabled = true;
        btn.textContent = 'Menyusun dengan AI...';
        setAiStatus('Gemini AI sedang menyusun Modul Ajar lengkap (estimasi 10-20 detik)...', 'is-info');
        try {
          const ptnKe = Number(dokDynamicSlot.querySelector('#ma-ptn-ke')?.value || 1) || 1;
          const jpPtn = Number(dokDynamicSlot.querySelector('#ma-jp-ptn')?.value || 0) || 0;
          const res = await callAiApi('generateModulAjar', {
            kelas: selectedKelas,
            mapel: dokMapelSel.value,
            tahunPelajaran: tp,
            semester: filterSemDok,
            atpItem: picked,
            acuanJadwal: acuanJadwalCache,
            promesSchedule: currentPromesSchedule,
            modelPembelajaran: dokDynamicSlot.querySelector('#ma-model')?.value || MODEL_PEMBELAJARAN_OPTIONS[0],
            pertemuanKe: ptnKe,
            jpPertemuan: jpPtn,
            fokusPertemuan: dokDynamicSlot.querySelector('#ma-submateri')?.value.trim() || '',
            rangkaianSubmateri: buildSiblingSubmateriContext(picked, atpOptionsCache),
            catatanGuru: dokDynamicSlot.querySelector('#ma-catatan-ai')?.value.trim() || ''
          });
          applyModulValuesToDom(res.data?.judul, res.data?.payload || {});
          setAiStatus(res.message || 'Modul Ajar lengkap selesai disusun oleh AI. Silakan tinjau lalu klik Simpan Dokumen.', 'is-success');
        } catch (err) {
          setAiStatus(err.message, 'is-error');
          if (err?.code === 'AI_QUOTA_EXCEEDED' || err?.code === 'AI_DISABLED' || err?.code === 'AI_KEY_INVALID') {
            const box = dokDynamicSlot.querySelector('#ma-web-prompt-box');
            if (box) {
              box.hidden = false;
              refreshWebPromptPreview();
            }
          }
        } finally {
          btn.disabled = false;
          if (fillBtn) fillBtn.disabled = false;
          if (allBtn) allBtn.disabled = false;
          btn.textContent = 'Susun 1 Pertemuan (AI)';
        }
      });

      dokDynamicSlot.querySelector('#ma-btn-copy-prompt')?.addEventListener('click', async () => {
        const prompt = refreshWebPromptPreview();
        if (!prompt) {
          setAiStatus('Pilih satu TP dari Data ATP atau isi Tujuan Pembelajaran terlebih dahulu sebelum menyalin prompt.', 'is-warning');
          return;
        }
        const ptnKe = Number(dokDynamicSlot.querySelector('#ma-ptn-ke')?.value || 1) || 1;
        try {
          await navigator.clipboard.writeText(prompt);
          setAiStatus(`Prompt Pertemuan ${ptnKe} berhasil disalin ke clipboard! Klik "2a. Buka Gemini Web" atau "2b. Buka ChatGPT Web", lalu tempel (Ctrl+V).`, 'is-success');
        } catch (_) {
          const previewEl = dokDynamicSlot.querySelector('#ma-web-prompt-preview');
          if (previewEl) {
            previewEl.focus();
            previewEl.select();
          }
          setAiStatus('Izin clipboard browser dibatasi. Teks prompt sudah dipilih pada kotak "1. Prompt Siap Kirim" di atas, silakan salin dengan Ctrl+C.', 'is-warning');
        }
      });

      dokDynamicSlot.querySelector('#ma-btn-apply-web-json')?.addEventListener('click', () => {
        const rawText = dokDynamicSlot.querySelector('#ma-web-json-input')?.value || '';
        const picked = getSelectedAtpItem();
        const ptnKe = Number(dokDynamicSlot.querySelector('#ma-ptn-ke')?.value || 1) || 1;
        const jpPtn = Number(dokDynamicSlot.querySelector('#ma-jp-ptn')?.value || 0) || 0;
        const baseDraft = picked
          ? buildModulAjarDraftFromAtp({
              atpItem: picked,
              kelas: selectedKelas,
              mapel: dokMapelSel.value,
              semester: filterSemDok,
              acuanJadwal: acuanJadwalCache,
              promesSchedule: currentPromesSchedule,
              modelPembelajaran: dokDynamicSlot.querySelector('#ma-model')?.value || MODEL_PEMBELAJARAN_OPTIONS[0],
              pertemuanKe: ptnKe,
              jpPertemuan: jpPtn,
              rangkaianSubmateri: buildSiblingSubmateriContext(picked, atpOptionsCache)
            })
          : null;
        const parsed = parseExternalAiModulResponse(rawText, baseDraft);
        if (!parsed.ok) {
          setAiStatus(parsed.error, 'is-error');
          return;
        }
        applyModulValuesToDom(parsed.judul, parsed.payload);
        const box = dokDynamicSlot.querySelector('#ma-web-json-input');
        if (box) box.value = '';
        setAiStatus('Hasil dari Gemini / ChatGPT Web berhasil diterapkan ke seluruh 6 slide! Silakan periksa lalu klik "Simpan Dokumen" atau "Cetak A4".', 'is-success');
      });

      dokDynamicSlot.querySelector('#ma-btn-gen-all-ai')?.addEventListener('click', async (e) => {
        const selId = dokDynamicSlot.querySelector('#ma-atp-sel')?.value || '';
        const picked = atpOptionsCache.find((x) => x.id === selId);
        if (!picked) {
          setAiStatus('Pilih satu TP dari dropdown Data ATP terlebih dahulu untuk menyusun semua pertemuan.', 'is-warning');
          return;
        }
        const sch = currentPromesSchedule || buildPertemuanScheduleFromPromes({
          atpItem: picked,
          promesVm: promesVmCache,
          acuanJadwal: acuanJadwalCache
        });
        const totalPtn = Math.max(1, sch.jumlahPertemuan);
        const btn = e.currentTarget;
        const fillBtn = dokDynamicSlot.querySelector('#ma-btn-fill-atp');
        const singleBtn = dokDynamicSlot.querySelector('#ma-btn-gen-ai');
        const saveBtn = container.querySelector('#dok-save-btn');
        btn.disabled = true;
        if (fillBtn) fillBtn.disabled = true;
        if (singleBtn) singleBtn.disabled = true;
        if (saveBtn) saveBtn.disabled = true;

        const modelDipilih = dokDynamicSlot.querySelector('#ma-model')?.value || MODEL_PEMBELAJARAN_OPTIONS[0];
        const catatanDipilih = dokDynamicSlot.querySelector('#ma-catatan-ai')?.value.trim() || '';
        let suksesAi = 0;
        let fallbackAtp = 0;
        let quotaExhausted = false;
        let ringkasanSebelumnya = '';

        try {
          for (let i = 0; i < totalPtn; i++) {
            const slot = sch.meetings[i] || { pertemuanKe: i + 1, jpPertemuan: 2, jadwalLabel: '' };
            const ptnKe = slot.pertemuanKe;
            btn.textContent = `Menyusun Pertemuan ${ptnKe} dari ${totalPtn}...`;
            setAiStatus(
              quotaExhausted
                ? `Kuota API Key AI habis. Melanjutkan Pertemuan ${ptnKe} dari ${totalPtn} dengan draf lengkap Data ATP...`
                : `Menyusun & menyimpan Pertemuan ${ptnKe} dari ${totalPtn} (${slot.jpPertemuan} JP${slot.jadwalLabel ? ', ' + slot.jadwalLabel : ''})... Mohon tunggu hingga selesai.`,
              quotaExhausted ? 'is-warning' : 'is-info'
            );

            let judulFinal = '';
            let payloadFinal = null;
            if (!quotaExhausted) {
              if (i > 0) {
                // Jeda ringan antar-pertemuan agar tidak terkena batas RPM API Gemini
                await new Promise(resolve => setTimeout(resolve, 2500));
              }
              const aiPayload = {
                kelas: selectedKelas,
                mapel: dokMapelSel.value,
                tahunPelajaran: tp,
                semester: filterSemDok,
                atpItem: picked,
                acuanJadwal: acuanJadwalCache,
                promesSchedule: sch,
                modelPembelajaran: modelDipilih,
                pertemuanKe: ptnKe,
                jpPertemuan: slot.jpPertemuan,
                ringkasanSebelumnya,
                rangkaianSubmateri: buildSiblingSubmateriContext(picked, atpOptionsCache),
                catatanGuru: catatanDipilih
              };
              for (let attempt = 1; attempt <= 2; attempt++) {
                try {
                  const res = await callAiApi('generateModulAjar', aiPayload);
                  judulFinal = res.data?.judul || '';
                  payloadFinal = res.data?.payload || null;
                  suksesAi += 1;
                  break;
                } catch (aiErr) {
                  if (aiErr?.code === 'AI_QUOTA_EXCEEDED' || aiErr?.code === 'AI_KEY_INVALID') {
                    quotaExhausted = true;
                    break;
                  }
                  if (attempt === 1) {
                    setAiStatus(
                      `Server AI sedang sibuk pada Pertemuan ${ptnKe}. Mencoba ulang otomatis dalam 4 detik...`,
                      'is-warning'
                    );
                    await new Promise(resolve => setTimeout(resolve, 4000));
                  }
                }
              }
            }

            if (!payloadFinal) {
              const fallbackDraft = buildModulAjarDraftFromAtp({
                atpItem: picked,
                kelas: selectedKelas,
                mapel: dokMapelSel.value,
                semester: filterSemDok,
                acuanJadwal: acuanJadwalCache,
                promesSchedule: sch,
                modelPembelajaran: modelDipilih,
                pertemuanKe: ptnKe,
                jpPertemuan: slot.jpPertemuan,
                rangkaianSubmateri: buildSiblingSubmateriContext(picked, atpOptionsCache)
              });
              judulFinal = fallbackDraft.judul;
              payloadFinal = fallbackDraft.payload;
              fallbackAtp += 1;
            }

            if (payloadFinal) {
              ringkasanSebelumnya = `Ptn ${ptnKe}: ${payloadFinal.subMateri || payloadFinal.materi || ''} | Produk: ${payloadFinal.lkpdProduk || ''}`.slice(0, 320);
              const existing = dokList.find((d) =>
                d.jenisDok === 'MODUL_AJAR' &&
                d.mapel === dokMapelSel.value &&
                String(d.payload?.noAtp || '') === String(picked.noAtp || '') &&
                Number(d.payload?.pertemuanKe || 0) === ptnKe
              );
              await callApi('saveDokumenPembelajaran', {
                item: {
                  id: existing ? existing.id : '',
                  jenisDok: 'MODUL_AJAR',
                  tahunPelajaran: tp,
                  semester: filterSemDok,
                  kelas: selectedKelas,
                  mapel: dokMapelSel.value,
                  judul: judulFinal || createModulAjarFromAtp({
                    atpItem: picked,
                    kelas: selectedKelas,
                    mapel: maMapelSel.value,
                    semester: sem,
                    pertemuanKe: ptnKe
                  }).judul,
                  payload: payloadFinal
                }
              });
              if (i === totalPtn - 1) applyModulValuesToDom(judulFinal, payloadFinal);
            }
          }

          dokDialog.close();
          if (quotaExhausted) {
            showBanner(`Perhatian: Kuota API Key AI sudah habis. ${suksesAi} pertemuan disusun AI dan ${fallbackAtp} pertemuan sisanya otomatis diisi draf Data ATP. Silakan ganti API Key di "Pengaturan API Key AI" atau cetak langsung.`, 'is-warning');
          } else {
            const noteFallback = fallbackAtp > 0 ? ` (${fallbackAtp} pertemuan memakai draf otomatis ATP karena AI sibuk)` : '';
            showBanner(`Selesai! ${totalPtn} Modul Ajar (${suksesAi} dari AI${noteFallback}) otomatis tersimpan. Bapak dapat langsung klik "Cetak Semua Modul".`, 'is-success');
          }
          await loadAllAdministrasi();
        } catch (err) {
          setAiStatus(`Berhenti di tengah proses: ${err.message}`, 'is-error');
        } finally {
          btn.disabled = false;
          if (fillBtn) fillBtn.disabled = false;
          if (singleBtn) singleBtn.disabled = false;
          if (saveBtn) saveBtn.disabled = false;
          btn.textContent = 'Susun Semua Pertemuan (AI)';
        }
      });

      modulModalHooks = {
        onSavedKeepOpen(savedPtnKe) {
          const currentMapel = dokMapelSel.value;
          const selAtpId = dokDynamicSlot.querySelector('#ma-atp-sel')?.value || '';
          populateDokMapelOptions(currentMapel);
          container.querySelector('#dok-f-id').value = '';
          container.querySelector('#dok-f-judul').value = '';
          const jsonInp = dokDynamicSlot.querySelector('#ma-web-json-input');
          if (jsonInp) jsonInp.value = '';
          const subInp = dokDynamicSlot.querySelector('#ma-submateri');
          if (subInp) subInp.value = '';
          const imgHidden = dokDynamicSlot.querySelector('#ma-ilustrasi-img');
          const svgHidden = dokDynamicSlot.querySelector('#ma-ilustrasi-svg');
          const capInp = dokDynamicSlot.querySelector('#ma-ilustrasi-caption');
          if (imgHidden) imgHidden.value = '';
          if (svgHidden) svgHidden.value = '';
          if (capInp) capInp.value = '';
          renderIlustrasiPreview();

          const webBox = dokDynamicSlot.querySelector('#ma-web-prompt-box');
          const curIdx = atpOptionsCache.findIndex((x) => x.id === selAtpId);
          const picked = curIdx >= 0 ? atpOptionsCache[curIdx] : null;

          if (picked) {
            syncPertemuanSelector(picked, 0);
            const totalPtn = currentPromesSchedule?.jumlahPertemuan || 1;
            const existingForTp = getExistingModulsForAtp(currentMapel, picked);
            const doneCount = new Set(existingForTp.map((d) => Number(d.payload?.pertemuanKe || 0)).filter(Boolean)).size;

            if (doneCount >= totalPtn) {
              // Cari TP / submateri berikutnya yang masih belum lengkap
              const orderedCandidates = [
                ...atpOptionsCache.slice(curIdx + 1),
                ...atpOptionsCache.slice(0, curIdx)
              ];
              const nextIncomplete = orderedCandidates.find((cand) => {
                const candSch = buildPertemuanScheduleFromPromes({ atpItem: cand, promesVm: promesVmCache, acuanJadwal: acuanJadwalCache });
                const candDone = new Set(
                  getExistingModulsForAtp(currentMapel, cand)
                    .map((d) => Number(d.payload?.pertemuanKe || 0))
                    .filter(Boolean)
                ).size;
                return candDone < (candSch.jumlahPertemuan || 1);
              });

              if (nextIncomplete) {
                renderAtpSelectOptions(nextIncomplete.id);
                syncPertemuanSelector(nextIncomplete, 0);
                if (webBox && !webBox.hidden) refreshWebPromptPreview();
                goToSlide(0);
                const nextTopik = [nextIncomplete.materi, nextIncomplete.subMateri].filter(Boolean).join(' - ') || nextIncomplete.tp || '';
                const promptNote = webBox && !webBox.hidden ? ' Kotak Prompt Web sudah otomatis diperbarui.' : '';
                setAiStatus(
                  `Tersimpan! Otomatis lanjut ke TP berikutnya: ${nextIncomplete.noAtp || '-'} (${nextTopik.slice(0, 60)}).${promptNote}`,
                  'is-success'
                );
                return;
              }

              renderAtpSelectOptions(selAtpId);
              if (webBox && !webBox.hidden) refreshWebPromptPreview();
              goToSlide(0);
              setAiStatus(`Tersimpan! Seluruh TP pada mapel ${currentMapel} (Semester ${filterSemDok}) sudah lengkap semua.`, 'is-success');
              return;
            }

            renderAtpSelectOptions(selAtpId);
            const nextPtn = Number(dokDynamicSlot.querySelector('#ma-ptn-ke')?.value || 1) || 1;
            if (webBox && !webBox.hidden) refreshWebPromptPreview();
            goToSlide(0);
            const promptNote = webBox && !webBox.hidden ? ' Kotak Prompt Web sudah otomatis diperbarui.' : '';
            setAiStatus(`Pertemuan ${savedPtnKe} tersimpan! Form otomatis siap untuk Pertemuan ${nextPtn} dari ${totalPtn}.${promptNote}`, 'is-success');
          } else {
            renderAtpSelectOptions(selAtpId);
            goToSlide(0);
            setAiStatus('Dokumen tersimpan! Silakan lanjut menyusun pertemuan berikutnya.', 'is-success');
          }
        }
      };

      loadAtpOptionsForModul(payload.atpId || '').then(() => {
        if (payload.atpId) {
          const picked = atpOptionsCache.find((x) => x.id === payload.atpId);
          if (picked) syncPertemuanSelector(picked, modulMetaDraft.pertemuanKe);
        }
      });
      return;
    }

    if (jenis === 'PROTA' || jenis === 'PROMES') {
      protaRowsDraft = Array.isArray(payload.barisAlokasi) && payload.barisAlokasi.length > 0
        ? payload.barisAlokasi.map(r => ({ ...r }))
        : [{ kode: 'TP-1', materi: '', jp: 8, waktu: 'Bulan Juli' }];

      const drawProtaBox = () => {
        dokDynamicSlot.innerHTML = `
          <div class="panel-muted">
            <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:10px;">
              <strong style="font-size:0.8125rem;">Integrasi Kalender Pendidikan 6 Hari Sekolah</strong>
              <button type="button" id="btn-pull-pekan-tp" class="btn btn-tertiary btn-sm">
                ${iconSvg('refresh')}
                <span>Tarik Pekan Efektif &amp; Daftar TP</span>
              </button>
            </div>
            <div class="split-2col">
              <div class="field">
                <label for="pr-pekan">Pekan Efektif Semester</label>
                <input type="number" id="pr-pekan" value="${Number(payload.pekanEfektif || 18)}" style="background:var(--canvas);">
              </div>
              <div class="field">
                <label for="pr-jp-pekan">JP Mapel per Pekan</label>
                <input type="number" id="pr-jp-pekan" value="${Number(payload.jpPerPekan || 4)}" style="background:var(--canvas);">
              </div>
            </div>
          </div>

          <div style="display:flex;justify-content:space-between;align-items:center;margin-top:8px;">
            <strong style="font-size:0.875rem;">Rincian Alokasi Jam Pelajaran (JP) per TP</strong>
            <button type="button" id="btn-add-prota-row" class="btn btn-ghost btn-sm">${iconSvg('plus')}<span>Tambah Baris</span></button>
          </div>

          <div class="table-wrapper" style="max-block-size:240px;">
            <table class="data-table">
              <thead>
                <tr>
                  <th style="width:90px;">Kode</th>
                  <th>Tujuan Pembelajaran / Materi</th>
                  <th style="width:86px;">JP</th>
                  <th style="width:130px;">Bulan / Pekan</th>
                </tr>
              </thead>
              <tbody id="prota-rows-tbody">
                ${protaRowsDraft.map((r, idx) => `
                  <tr data-idx="${idx}">
                    <td><input type="text" data-pf="kode" value="${escapeHtml(r.kode || '')}"></td>
                    <td><input type="text" data-pf="materi" value="${escapeHtml(r.materi || '')}"></td>
                    <td><input type="number" min="1" data-pf="jp" value="${Number(r.jp || 4)}"></td>
                    <td><input type="text" data-pf="waktu" value="${escapeHtml(r.waktu || '')}" placeholder="Juli Pkn 3-4"></td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
          <div class="field">
            <label for="pr-catatan">Catatan Cadangan Waktu / Asesmen</label>
            <input type="text" id="pr-catatan" value="${escapeHtml(payload.catatan || '')}" placeholder="Contoh: Cadangan PTS dan SAS 2 pekan">
          </div>
        `;

        const syncProtaDom = () => {
          payload.pekanEfektif = Number(dokDynamicSlot.querySelector('#pr-pekan').value || 0);
          payload.jpPerPekan = Number(dokDynamicSlot.querySelector('#pr-jp-pekan').value || 0);
          payload.catatan = dokDynamicSlot.querySelector('#pr-catatan').value.trim();
          dokDynamicSlot.querySelectorAll('#prota-rows-tbody tr').forEach((tr) => {
            const idx = Number(tr.dataset.idx);
            protaRowsDraft[idx] = {
              kode: tr.querySelector('[data-pf="kode"]').value.trim(),
              materi: tr.querySelector('[data-pf="materi"]').value.trim(),
              jp: Number(tr.querySelector('[data-pf="jp"]').value || 0),
              waktu: tr.querySelector('[data-pf="waktu"]').value.trim()
            };
          });
        };

        dokDynamicSlot.querySelector('#btn-add-prota-row').addEventListener('click', () => {
          syncProtaDom();
          protaRowsDraft.push({ kode: `TP-${protaRowsDraft.length + 1}`, materi: '', jp: 4, waktu: '' });
          drawProtaBox();
        });

        dokDynamicSlot.querySelector('#btn-pull-pekan-tp').addEventListener('click', async (e) => {
          syncProtaDom();
          const btn = e.currentTarget;
          btn.disabled = true;
          try {
            const [efRes, tpRes] = await Promise.all([
              callApi('hitungEfektifSemester', {
                tahunPelajaran: tp,
                semester: sem,
                kelas: selectedKelas,
                jpPerPekan: payload.jpPerPekan || 4
              }),
              callApi('getMasterTp', {
                kelas: selectedKelas,
                mapel: dokMapelSel.value,
                tahunPelajaran: tp,
                semester: sem
              })
            ]);
            payload.pekanEfektif = efRes.pekanEfektifBulat;
            if (Array.isArray(tpRes) && tpRes.length > 0) {
              const jpEach = Math.max(2, Math.floor((efRes.estimasiJpEfektif || 36) / tpRes.length));
              protaRowsDraft = tpRes.map(t => ({
                kode: t.kodeTp,
                materi: t.deskripsiTp,
                jp: jpEach,
                waktu: `Semester ${sem}`
              }));
            }
            drawProtaBox();
          } catch (_) {
            btn.disabled = false;
          }
        });
      };

      drawProtaBox();
      return;
    }

    // REMEDIAL_PENGAYAAN atau REFLEKSI
    dokDynamicSlot.innerHTML = `
      <div class="field">
        <label for="gen-sasaran">${jenis === 'REMEDIAL_PENGAYAAN' ? 'Sasaran Peserta Didik &amp; TP Belum Tuntas' : 'Fokus Evaluasi Pembelajaran Semester'}</label>
        <textarea id="gen-sasaran" placeholder="${jenis === 'REMEDIAL_PENGAYAAN' ? 'Daftar siswa remedial / pengayaan beserta TP terkait' : 'Capaian positif kelas selama satu semester'}">${escapeHtml(payload.sasaran || '')}</textarea>
      </div>
      <div class="field">
        <label for="gen-rincian">${jenis === 'REMEDIAL_PENGAYAAN' ? 'Bentuk Bimbingan Remedial &amp; Tantangan Pengayaan' : 'Kendala &amp; Tantangan yang Dihadapi'}</label>
        <textarea id="gen-rincian" placeholder="Uraian pelaksanaan kegiatan">${escapeHtml(payload.rincian || '')}</textarea>
      </div>
      <div class="field">
        <label for="gen-tl">${jenis === 'REMEDIAL_PENGAYAAN' ? 'Hasil Penilaian Ulang / Perkembangan' : 'Rencana Perbaikan Semester Berikutnya'}</label>
        <textarea id="gen-tl" placeholder="Kesimpulan dan rencana tindak lanjut">${escapeHtml(payload.tindakLanjut || '')}</textarea>
      </div>
    `;
  }

  function collectDokPayload(jenis) {
    if (jenis === 'MODUL_AJAR') {
      const ptnKe = Number(dokDynamicSlot.querySelector('#ma-ptn-ke')?.value || modulMetaDraft.pertemuanKe || 1) || 1;
      const jpPtn = Number(dokDynamicSlot.querySelector('#ma-jp-ptn')?.value || modulMetaDraft.alokasiJp || 2) || 2;
      return normalizeModulAjarPayload({
        ...modulMetaDraft,
        pertemuanKe: ptnKe,
        alokasiJp: jpPtn,
        totalMenit: jpPtn * 35,
        alokasiWaktu: dokDynamicSlot.querySelector('#ma-alokasi')?.value.trim() || '',
        dimensiProfil: dokDynamicSlot.querySelector('#ma-dimensi')?.value.trim() || '',
        modelPembelajaran: dokDynamicSlot.querySelector('#ma-model')?.value.trim() || '',
        karakteristik: dokDynamicSlot.querySelector('#ma-karakteristik')?.value.trim() || '',
        capaianPembelajaran: dokDynamicSlot.querySelector('#ma-cp')?.value.trim() || '',
        kompetensiAwal: dokDynamicSlot.querySelector('#ma-kompetensi-awal')?.value.trim() || '',
        materi: dokDynamicSlot.querySelector('#ma-materi')?.value.trim() || '',
        subMateri: dokDynamicSlot.querySelector('#ma-submateri')?.value.trim() || '',
        tujuanPembelajaran: dokDynamicSlot.querySelector('#ma-tp')?.value.trim() || '',
        peranPertemuan: dokDynamicSlot.querySelector('#ma-peran')?.value.trim() || '',
        kktp: dokDynamicSlot.querySelector('#ma-kktp')?.value.trim() || '',
        pemahamanBermakna: dokDynamicSlot.querySelector('#ma-bermakna')?.value.trim() || '',
        pertanyaanPemantik: dokDynamicSlot.querySelector('#ma-pemantik')?.value.trim() || '',
        kemitraanPembelajaran: dokDynamicSlot.querySelector('#ma-kemitraan')?.value.trim() || '',
        saranaPrasarana: dokDynamicSlot.querySelector('#ma-sarana')?.value.trim() || '',
        pemanfaatanDigital: dokDynamicSlot.querySelector('#ma-digital')?.value.trim() || '',
        tahapMemahami: dokDynamicSlot.querySelector('#ma-memahami')?.value.trim() || '',
        tahapMengaplikasi: dokDynamicSlot.querySelector('#ma-mengaplikasi')?.value.trim() || '',
        tahapMerefleksi: dokDynamicSlot.querySelector('#ma-merefleksi')?.value.trim() || '',
        asesmenAwal: dokDynamicSlot.querySelector('#ma-as-awal')?.value.trim() || '',
        asesmenFormatif: dokDynamicSlot.querySelector('#ma-as-formatif')?.value.trim() || '',
        asesmenSumatif: dokDynamicSlot.querySelector('#ma-as-sumatif')?.value.trim() || '',
        rubrikPenilaian: dokDynamicSlot.querySelector('#ma-rubrik')?.value.trim() || '',
        lkpdPetunjuk: dokDynamicSlot.querySelector('#ma-lkpd-petunjuk')?.value.trim() || '',
        lkpdAktivitas: dokDynamicSlot.querySelector('#ma-lkpd-aktivitas')?.value.trim() || '',
        lkpdPertanyaan: dokDynamicSlot.querySelector('#ma-lkpd-pertanyaan')?.value.trim() || '',
        lkpdProduk: dokDynamicSlot.querySelector('#ma-lkpd-produk')?.value.trim() || '',
        bahanBacaan: dokDynamicSlot.querySelector('#ma-bahan-bacaan')?.value.trim() || '',
        ilustrasiCaption: dokDynamicSlot.querySelector('#ma-ilustrasi-caption')?.value.trim() || '',
        ilustrasiSvg: dokDynamicSlot.querySelector('#ma-ilustrasi-svg')?.value || '',
        ilustrasiImageDataUrl: dokDynamicSlot.querySelector('#ma-ilustrasi-img')?.value || '',
        pengayaan: dokDynamicSlot.querySelector('#ma-pengayaan')?.value.trim() || '',
        penyederhanaan: dokDynamicSlot.querySelector('#ma-penyederhanaan')?.value.trim() || '',
        refleksiGuru: dokDynamicSlot.querySelector('#ma-ref-guru')?.value.trim() || '',
        refleksiMurid: dokDynamicSlot.querySelector('#ma-ref-murid')?.value.trim() || '',
        glosarium: dokDynamicSlot.querySelector('#ma-glosarium')?.value.trim() || '',
        daftarPustaka: dokDynamicSlot.querySelector('#ma-pustaka')?.value.trim() || ''
      });
    }
    if (jenis === 'PROTA' || jenis === 'PROMES') {
      const pekanEfektif = Number(dokDynamicSlot.querySelector('#pr-pekan')?.value || 0);
      const jpPerPekan = Number(dokDynamicSlot.querySelector('#pr-jp-pekan')?.value || 0);
      const barisAlokasi = Array.from(dokDynamicSlot.querySelectorAll('#prota-rows-tbody tr')).map((tr) => ({
        kode: tr.querySelector('[data-pf="kode"]').value.trim(),
        materi: tr.querySelector('[data-pf="materi"]').value.trim(),
        jp: Number(tr.querySelector('[data-pf="jp"]').value || 0),
        waktu: tr.querySelector('[data-pf="waktu"]').value.trim()
      }));
      return {
        pekanEfektif,
        jpPerPekan,
        estimasiJpEfektif: pekanEfektif * jpPerPekan,
        barisAlokasi,
        catatan: dokDynamicSlot.querySelector('#pr-catatan')?.value.trim() || ''
      };
    }
    return {
      sasaran: dokDynamicSlot.querySelector('#gen-sasaran')?.value.trim() || '',
      rincian: dokDynamicSlot.querySelector('#gen-rincian')?.value.trim() || '',
      tindakLanjut: dokDynamicSlot.querySelector('#gen-tl')?.value.trim() || ''
    };
  }

  function openDokModal(item = null) {
    container.querySelector('#dok-err').innerHTML = '';
    const jenis = item ? item.jenisDok : (filterJenisDok || 'MODUL_AJAR');
    container.querySelector('#dok-f-id').value = item ? item.id : '';
    dokJenisSel.value = jenis;
    populateDokMapelOptions(item ? item.mapel : selectedMapel);
    container.querySelector('#dok-f-judul').value = item ? item.judul : '';
    renderDynamicDokFields(jenis, item ? (item.payload || {}) : {});
    openModal(dokDialog);
  }

  /* Tab 1: Perangkat Pembelajaran */
  function renderPerangkatTab() {
    const byJenisAndMapel = dokList.filter((d) =>
      (!filterJenisDok || d.jenisDok === filterJenisDok) &&
      (!filterMapelDok || d.mapel === filterMapelDok)
    );

    const tpOptionsMap = new Map();
    for (const d of byJenisAndMapel) {
      const noAtp = String(d.payload?.noAtp || '').trim();
      if (!noAtp || tpOptionsMap.has(noAtp)) continue;
      const materi = String(d.payload?.materi || d.payload?.tujuanPembelajaran || '').trim();
      tpOptionsMap.set(noAtp, materi ? `${noAtp} - ${materi.slice(0, 48)}` : `TP ${noAtp}`);
    }
    const tpOptions = Array.from(tpOptionsMap.entries()).sort((a, b) => a[0].localeCompare(b[0], 'id', { numeric: true }));
    if (filterTpDok && !tpOptionsMap.has(filterTpDok)) {
      filterTpDok = '';
    }

    const filtered = byJenisAndMapel.filter((d) =>
      !filterTpDok || String(d.payload?.noAtp || '').trim() === filterTpDok
    );
    const modulAjarList = filtered.filter((d) => d.jenisDok === 'MODUL_AJAR');
    const uniqueMapelsInDok = Array.from(new Set(dokList.map((d) => d.mapel).filter(Boolean))).sort((a, b) => a.localeCompare(b, 'id'));

    const filterBarHtml = `
      <div class="panel" style="margin-bottom:0;padding:10px 14px;display:flex;flex-wrap:wrap;align-items:flex-end;gap:10px;">
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:8px;flex:1 1 320px;min-width:0;width:100%;">
          <div class="field">
            <label for="adm-filter-sem">Semester</label>
            <select id="adm-filter-sem" style="min-height:38px;padding:6px 10px;">
              <option value="I" ${filterSemDok === 'I' ? 'selected' : ''}>Semester I (Ganjil)</option>
              <option value="II" ${filterSemDok === 'II' ? 'selected' : ''}>Semester II (Genap)</option>
            </select>
          </div>
          <div class="field">
            <label for="adm-filter-jenis">Jenis Dokumen</label>
            <select id="adm-filter-jenis" style="min-height:38px;padding:6px 10px;">
              <option value="">Semua Jenis (${dokList.length})</option>
              ${JENIS_DOK_LIST.map(j => `<option value="${j.value}" ${filterJenisDok === j.value ? 'selected' : ''}>${escapeHtml(j.label)}</option>`).join('')}
            </select>
          </div>
          <div class="field">
            <label for="adm-filter-mapel">Mata Pelajaran</label>
            <select id="adm-filter-mapel" style="min-height:38px;padding:6px 10px;">
              <option value="">Semua Mapel</option>
              ${uniqueMapelsInDok.map(m => `<option value="${escapeHtml(m)}" ${filterMapelDok === m ? 'selected' : ''}>${escapeHtml(m)}</option>`).join('')}
            </select>
          </div>
          <div class="field">
            <label for="adm-filter-tp">TP / No. ATP</label>
            <select id="adm-filter-tp" style="min-height:38px;padding:6px 10px;">
              <option value="">Semua TP (${tpOptions.length})</option>
              ${tpOptions.map(([kode, label]) => `<option value="${escapeHtml(kode)}" ${filterTpDok === kode ? 'selected' : ''}>${escapeHtml(label)}</option>`).join('')}
            </select>
          </div>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button type="button" id="btn-print-cover-ma" class="btn btn-ghost btn-sm">
            ${iconSvg('print')}
            <span>Cover Modul</span>
          </button>
          ${modulAjarList.length > 0 ? `
            <button type="button" id="btn-print-bundel-ma" class="btn btn-secondary btn-sm">
              ${iconSvg('print')}
              <span>Cetak Semua Modul (${modulAjarList.length})</span>
            </button>
          ` : ''}
          ${(() => {
            const curTingkat = extractTingkatKelas(selectedKelas);
            const allKls = bootstrap.allKelasList || kelasList;
            const par = allKls.filter(k => k && k !== selectedKelas && curTingkat > 0 && extractTingkatKelas(k) === curTingkat);
            if (!canEditTeaching || par.length === 0) return '';
            return `
              <button type="button" id="btn-copy-dok-parallel" class="btn btn-secondary btn-sm">
                ${iconSvg('copy')}
                <span>${par.length === 1 ? `Salin dari ${escapeHtml(par[0])}` : 'Salin dari Kelas Paralel'}</span>
              </button>
            `;
          })()}
          ${canEditTeaching ? `
            <button type="button" id="btn-new-dok" class="btn btn-primary btn-sm">
              ${iconSvg('plus')}
              <span>Buat Dokumen</span>
            </button>
          ` : ''}
        </div>
      </div>
    `;
    if (stickySubbar) stickySubbar.innerHTML = filterBarHtml;

    stageSlot.innerHTML = `
      ${filtered.length === 0 ? `
        <div class="state-box">
          <div class="state-box-title">Belum ada perangkat ajar di ${escapeHtml(selectedKelas)} (Semester ${escapeHtml(filterSemDok)})</div>
          <p class="state-box-desc">Susun Modul Ajar, Remedial, atau Refleksi melalui tombol Buat Dokumen di atas.</p>
        </div>
      ` : `
        <div tabindex="0" role="region" aria-label="Tabel perangkat pembelajaran" class="table-wrapper mobile-card-table">
          <table class="data-table compact-dok-table">
            <thead>
              <tr>
                <th scope="col" style="width:104px;">Jenis</th>
                <th scope="col">Judul Dokumen</th>
                <th scope="col" style="min-width:190px;">Materi / Submateri</th>
                <th scope="col" style="width:68px;">JP</th>
                <th scope="col" style="width:140px;">Mata Pelajaran</th>
                <th scope="col" style="width:94px;">Tanggal</th>
                <th scope="col" style="width:210px;">Aksi &amp; Cetak</th>
              </tr>
            </thead>
            <tbody>
              ${filtered.map((d, idx) => {
                const labelJenis = JENIS_DOK_SHORT[d.jenisDok] || JENIS_DOK_LIST.find(x => x.value === d.jenisDok)?.label || d.jenisDok;
                const p = d.payload || {};
                const materiTxt = String(p.materi || p.sasaran || '').trim();
                const subMateriTxt = String(p.subMateri || '').trim();
                const jpVal = Number(p.alokasiJp || p.estimasiJpEfektif || 0) || 0;
                return `
                  <tr>
                    <td><span class="tag tag-info">${escapeHtml(labelJenis)}</span></td>
                    <th scope="row" class="dok-title-cell">${escapeHtml(d.judul)}</th>
                    <td style="white-space:normal;">
                      ${materiTxt ? `<div style="font-weight:600;">${escapeHtml(materiTxt)}</div>` : ''}
                      ${subMateriTxt ? `<div style="font-size:0.78rem;color:var(--ink-muted);margin-top:2px;">${escapeHtml(subMateriTxt)}</div>` : (!materiTxt ? '<span style="color:var(--ink-muted);">-</span>' : '')}
                    </td>
                    <td class="mono" style="white-space:nowrap;font-weight:600;">${jpVal > 0 ? `${jpVal} JP` : '-'}</td>
                    <td>${escapeHtml(d.mapel)}</td>
                    <td class="mono" style="font-size:0.75rem;color:var(--ink-muted);white-space:nowrap;">${escapeHtml(formatTanggalRingkas(d.updatedAt))}</td>
                    <td>
                      <div class="table-actions">
                        <button type="button" class="btn btn-secondary btn-sm btn-print-dok" data-idx="${idx}">${iconSvg('print')}<span>Cetak</span></button>
                        ${canEditTeaching ? `
                          <button type="button" class="btn btn-ghost btn-sm btn-edit-dok" data-idx="${idx}">Ubah</button>
                          <button type="button" class="btn btn-danger btn-sm btn-del-dok" data-id="${escapeHtml(d.id)}">Hapus</button>
                        ` : ''}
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

    const barRoot = stickySubbar || stageSlot;
    barRoot.querySelector('#adm-filter-sem')?.addEventListener('change', (e) => {
      filterSemDok = e.target.value;
      filterTpDok = '';
      loadAllAdministrasi();
    });

    barRoot.querySelector('#adm-filter-jenis')?.addEventListener('change', (e) => {
      filterJenisDok = e.target.value;
      filterTpDok = '';
      renderPerangkatTab();
    });

    barRoot.querySelector('#adm-filter-mapel')?.addEventListener('change', (e) => {
      filterMapelDok = e.target.value;
      filterTpDok = '';
      renderPerangkatTab();
    });

    barRoot.querySelector('#adm-filter-tp')?.addEventListener('change', (e) => {
      filterTpDok = e.target.value;
      renderPerangkatTab();
    });

    barRoot.querySelector('#btn-print-cover-ma')?.addEventListener('click', () => {
      const signer = resolvePenandatanganDok(filterMapelDok || '');
      printCoverPerangkatAjar({
        jenis: 'MODUL_AJAR',
        kelas: selectedKelas,
        mapel: filterMapelDok || '',
        tahunPelajaran: tp,
        semester: filterSemDok,
        namaGuru: signer.nama,
        nipGuru: signer.nip,
        kepsek: bootstrap.kepsek,
        config: cfg
      });
    });

    barRoot.querySelector('#btn-print-bundel-ma')?.addEventListener('click', () => {
      const signer = resolvePenandatanganDok(filterMapelDok || modulAjarList[0]?.mapel || '');
      printBundelModulAjar({
        list: modulAjarList,
        kelas: selectedKelas,
        mapelFilter: filterMapelDok,
        tpFilter: filterTpDok,
        semester: filterSemDok,
        tahunPelajaran: tp,
        config: cfg,
        namaGuru: signer.nama,
        nipGuru: signer.nip,
        kepsek: bootstrap.kepsek
      });
    });

    barRoot.querySelector('#btn-copy-dok-parallel')?.addEventListener('click', async (e) => {
      const curTingkat = extractTingkatKelas(selectedKelas);
      const allKls = bootstrap.allKelasList || kelasList;
      const par = allKls.filter(k => k && k !== selectedKelas && curTingkat > 0 && extractTingkatKelas(k) === curTingkat);
      if (!par.length) return;

      const scopeLabel = filterMapelDok ? `mapel ${filterMapelDok}` : 'semua mapel yang Anda ampu';
      const dlgRes = await showConfirmDialog({
        title: 'Salin Perangkat Ajar dari Kelas Paralel',
        message: par.length === 1
          ? `Salin Perangkat Ajar (${scopeLabel}, Semester ${filterSemDok}) dari ${par[0]} ke ${selectedKelas}?`
          : `Salin Perangkat Ajar (${scopeLabel}, Semester ${filterSemDok}) ke ${selectedKelas}?`,
        selectOptions: par.length > 1
          ? { label: 'Pilih Kelas Paralel Sumber', options: par, defaultValue: par[0] }
          : null,
        note: `Nama kelas dan identitas guru penyusun akan otomatis disesuaikan ke ${selectedKelas}. Dokumen yang sudah ada tidak akan diduplikasi.`,
        confirmText: 'Salin Perangkat',
        cancelText: 'Batal'
      });
      if (!dlgRes.confirmed) return;
      const srcKelas = par.length > 1 ? dlgRes.selectedValue : par[0];

      const btn = e.currentTarget;
      const origHtml = btn.innerHTML;
      btn.disabled = true;
      btn.textContent = 'Menyalin...';
      try {
        const res = await callApi('copyDokumenFromParallelClass', {
          tahunPelajaran: tp,
          semester: filterSemDok,
          sourceKelas: srcKelas,
          targetKelas: selectedKelas,
          mapel: filterMapelDok || '',
          jenisDok: filterJenisDok || ''
        });
        const skipNote = res.skippedCount > 0 ? ` (${res.skippedCount} dokumen yang sudah ada dilewati)` : '';
        showBanner(
          `${res.copiedCount} perangkat ajar berhasil disalin dari ${srcKelas} ke ${selectedKelas}${skipNote}.`,
          res.copiedCount > 0 ? 'is-success' : 'is-info'
        );
        invalidateReadCache();
        await loadAllAdministrasi();
      } catch (err) {
        showBanner(err.message || 'Gagal menyalin perangkat ajar dari kelas paralel.', 'is-error');
      } finally {
        btn.disabled = false;
        btn.innerHTML = origHtml;
      }
    });

    barRoot.querySelector('#btn-new-dok')?.addEventListener('click', () => openDokModal(null));
    stageSlot.querySelectorAll('.btn-print-dok').forEach((btn) => {
      btn.addEventListener('click', () => {
        const dokObj = filtered[Number(btn.dataset.idx)];
        const signer = resolvePenandatanganDok(dokObj?.mapel || '');
        printDokumenPembelajaran({
          dok: dokObj,
          config: cfg,
          namaGuru: signer.nama,
          nipGuru: signer.nip,
          kepsek: bootstrap.kepsek
        });
      });
    });
    stageSlot.querySelectorAll('.btn-edit-dok').forEach((btn) => {
      btn.addEventListener('click', () => openDokModal(filtered[Number(btn.dataset.idx)]));
    });
    stageSlot.querySelectorAll('.btn-del-dok').forEach((btn) => {
      btn.addEventListener('click', () => {
        deleteDokId = btn.dataset.id;
        openModal(dokDelDialog);
      });
    });
  }

  /* Tab 2: Jadwal Pelajaran & Jadwal Piket 6 Hari */
  function renderJadwalTab() {
    const editable = canManageWali();
    let subJenis = 'JADWAL_PELAJARAN';

    const getRowsForJenis = (j) => {
      const saved = jadwalBundle[j]?.payload?.rows;
      if (Array.isArray(saved) && saved.length > 0) return saved.map(r => ({ ...r }));
      return j === 'JADWAL_PELAJARAN' ? defaultJadwalPelajaranRows() : defaultJadwalPiketRows();
    };

    let rowsDraft = getRowsForJenis(subJenis);

    const drawJadwal = () => {
      if (subJenis === 'JADWAL_PELAJARAN') {
        renderJadwalPelajaranPanel({
          host: stageSlot,
          kelas: selectedKelas,
          tahunPelajaran: tp,
          config: cfg,
          rosterMeta,
          kepsek: bootstrap.kepsek,
          editable,
          savedEntry: jadwalBundle.JADWAL_PELAJARAN,
          onSaved: (entry) => { jadwalBundle.JADWAL_PELAJARAN = entry; },
          showBanner,
          onSwitchToPiket: () => {
            subJenis = 'JADWAL_PIKET';
            rowsDraft = getRowsForJenis(subJenis);
            drawJadwal();
          }
        });
        return;
      }

      stageSlot.innerHTML = `
        <div class="panel" style="margin-bottom:16px;display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:12px;">
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button type="button" id="btn-jw-pel" class="btn btn-sm ${subJenis === 'JADWAL_PELAJARAN' ? 'btn-primary' : 'btn-ghost'}" aria-pressed="${subJenis === 'JADWAL_PELAJARAN'}">
              Jadwal Pelajaran (Senin s.d. Sabtu)
            </button>
            <button type="button" id="btn-jw-pik" class="btn btn-sm ${subJenis === 'JADWAL_PIKET' ? 'btn-primary' : 'btn-ghost'}" aria-pressed="${subJenis === 'JADWAL_PIKET'}">
              Jadwal Piket Siswa (6 Hari)
            </button>
          </div>

          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button type="button" id="btn-print-jadwal" class="btn btn-secondary btn-sm">
              ${iconSvg('print')}
              <span>Cetak Jadwal (A4 Landscape)</span>
            </button>
            ${editable ? `
              <button type="button" id="btn-add-jw-row" class="btn btn-ghost btn-sm">${iconSvg('plus')}<span>Tambah Baris</span></button>
              <button type="button" id="btn-save-jadwal" class="btn btn-primary btn-sm">Simpan Jadwal</button>
            ` : ''}
          </div>
        </div>

        <div tabindex="0" role="region" aria-label="Tabel jadwal 6 hari sekolah" class="table-wrapper">
          <table class="data-table">
            <thead>
              <tr>
                <th scope="col" style="min-width:130px;">${subJenis === 'JADWAL_PELAJARAN' ? 'Jam / Waktu' : 'Kelompok / Urut'}</th>
                ${HARI_6.map(h => `<th scope="col" style="min-width:150px;">${h}</th>`).join('')}
              </tr>
            </thead>
            <tbody id="jw-tbody">
              ${rowsDraft.map((r, idx) => `
                <tr data-idx="${idx}">
                  <td><input type="text" data-jf="waktu" value="${escapeHtml(r.waktu || '')}" ${!editable ? 'disabled' : ''}></td>
                  ${HARI_6.map(h => `
                    <td><input type="text" data-jf="${h}" value="${escapeHtml(r[h] || '')}" placeholder="${subJenis === 'JADWAL_PELAJARAN' ? 'Mapel' : 'Nama siswa'}" ${!editable ? 'disabled' : ''}></td>
                  `).join('')}
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      `;

      const syncJwDom = () => {
        stageSlot.querySelectorAll('#jw-tbody tr').forEach((tr) => {
          const i = Number(tr.dataset.idx);
          const obj = { waktu: tr.querySelector('[data-jf="waktu"]').value.trim() };
          HARI_6.forEach((h) => { obj[h] = tr.querySelector(`[data-jf="${h}"]`).value.trim(); });
          rowsDraft[i] = obj;
        });
      };

      stageSlot.querySelector('#btn-jw-pel').addEventListener('click', () => {
        subJenis = 'JADWAL_PELAJARAN';
        rowsDraft = getRowsForJenis(subJenis);
        drawJadwal();
      });

      stageSlot.querySelector('#btn-jw-pik').addEventListener('click', () => {
        subJenis = 'JADWAL_PIKET';
        rowsDraft = getRowsForJenis(subJenis);
        drawJadwal();
      });

      stageSlot.querySelector('#btn-add-jw-row')?.addEventListener('click', () => {
        syncJwDom();
        rowsDraft.push({ waktu: '', Senin: '', Selasa: '', Rabu: '', Kamis: '', Jumat: '', Sabtu: '' });
        drawJadwal();
      });

      stageSlot.querySelector('#btn-print-jadwal').addEventListener('click', () => {
        syncJwDom();
        printJadwalKelas({
          jenis: subJenis,
          kelas: selectedKelas,
          tahunPelajaran: tp,
          rows: rowsDraft,
          config: cfg,
          waliKelas: rosterMeta?.waliKelas,
          kepsek: bootstrap.kepsek
        });
      });

      stageSlot.querySelector('#btn-save-jadwal')?.addEventListener('click', async (e) => {
        syncJwDom();
        const btn = e.currentTarget;
        btn.disabled = true;
        btn.textContent = 'Menyimpan...';
        try {
          await callApi('saveJadwalPiket', {
            tahunPelajaran: tp,
            kelas: selectedKelas,
            jenis: subJenis,
            payload: { rows: rowsDraft }
          });
          jadwalBundle[subJenis] = { jenis: subJenis, payload: { rows: rowsDraft } };
          showBanner(`Data ${subJenis === 'JADWAL_PELAJARAN' ? 'Jadwal Pelajaran' : 'Jadwal Piket'} ${selectedKelas} berhasil disimpan.`, 'is-success');
        } catch (err) {
          showBanner(err.message, 'is-error');
        } finally {
          btn.disabled = false;
          btn.textContent = 'Simpan Jadwal';
        }
      });
    };

    drawJadwal();
  }

  /* Tab 3: Inventaris Ruang Kelas */
  function renderInventarisTab() {
    const editable = canManageWali();
    let invDraft = inventarisList.length > 0
      ? inventarisList.map(x => ({ ...x }))
      : [
          { id: '', namaBarang: 'Meja Belajar Siswa', jumlah: 24, kondisiBaik: 24, kondisiRusakRingan: 0, kondisiRusakBerat: 0, keterangan: '' },
          { id: '', namaBarang: 'Kursi Belajar Siswa', jumlah: 24, kondisiBaik: 24, kondisiRusakRingan: 0, kondisiRusakBerat: 0, keterangan: '' },
          { id: '', namaBarang: 'Papan Tulis Putih', jumlah: 1, kondisiBaik: 1, kondisiRusakRingan: 0, kondisiRusakBerat: 0, keterangan: '' }
        ];

    const drawInv = () => {
      stageSlot.innerHTML = `
        <div class="panel" style="margin-bottom:16px;display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:12px;">
          <div>
            <h2 class="section-title">Inventaris Ruang ${escapeHtml(selectedKelas)}</h2>
            <p class="section-desc">Jumlah total dihitung otomatis dari penjumlahan kondisi Baik + Rusak Ringan + Rusak Berat.</p>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button type="button" id="btn-print-inv" class="btn btn-secondary btn-sm">
              ${iconSvg('print')}
              <span>Cetak Inventaris (A4)</span>
            </button>
            ${editable ? `
              <button type="button" id="btn-add-inv" class="btn btn-ghost btn-sm">${iconSvg('plus')}<span>Tambah Barang</span></button>
              <button type="button" id="btn-save-inv" class="btn btn-primary btn-sm">Simpan Inventaris</button>
            ` : ''}
          </div>
        </div>

        <div tabindex="0" role="region" aria-label="Tabel inventaris ruang kelas" class="table-wrapper">
          <table class="data-table">
            <thead>
              <tr>
                <th scope="col" style="width:42px;">No</th>
                <th scope="col" class="sticky-corner" style="min-width:200px;">Nama Barang / Sarana</th>
                <th scope="col" style="width:96px;">Kondisi Baik</th>
                <th scope="col" style="width:106px;">Rusak Ringan</th>
                <th scope="col" style="width:106px;">Rusak Berat</th>
                <th scope="col" style="width:86px;text-align:center;">Total</th>
                <th scope="col" style="min-width:170px;">Keterangan</th>
                ${editable ? `<th scope="col" style="width:84px;">Hapus</th>` : ''}
              </tr>
            </thead>
            <tbody id="inv-tbody">
              ${invDraft.map((it, idx) => `
                <tr data-idx="${idx}" data-id="${escapeHtml(it.id || '')}">
                  <td class="mono">${idx + 1}</td>
                  <th scope="row"><input type="text" data-if="nama" value="${escapeHtml(it.namaBarang || '')}" placeholder="Nama sarana kelas" ${!editable ? 'disabled' : ''}></th>
                  <td><input type="number" min="0" data-if="baik" value="${Number(it.kondisiBaik || 0)}" ${!editable ? 'disabled' : ''}></td>
                  <td><input type="number" min="0" data-if="ringan" value="${Number(it.kondisiRusakRingan || 0)}" ${!editable ? 'disabled' : ''}></td>
                  <td><input type="number" min="0" data-if="berat" value="${Number(it.kondisiRusakBerat || 0)}" ${!editable ? 'disabled' : ''}></td>
                  <td class="mono cell-inv-total" style="text-align:center;font-weight:700;">${Number(it.kondisiBaik || 0) + Number(it.kondisiRusakRingan || 0) + Number(it.kondisiRusakBerat || 0)}</td>
                  <td><input type="text" data-if="ket" value="${escapeHtml(it.keterangan || '')}" placeholder="Opsional" ${!editable ? 'disabled' : ''}></td>
                  ${editable ? `<td><button type="button" class="btn btn-ghost btn-sm btn-del-inv" data-idx="${idx}">Hapus</button></td>` : ''}
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      `;

      const syncInvDom = () => {
        invDraft = Array.from(stageSlot.querySelectorAll('#inv-tbody tr')).map((tr) => {
          const baik = Math.max(0, Number(tr.querySelector('[data-if="baik"]').value || 0));
          const ringan = Math.max(0, Number(tr.querySelector('[data-if="ringan"]').value || 0));
          const berat = Math.max(0, Number(tr.querySelector('[data-if="berat"]').value || 0));
          return {
            id: tr.dataset.id || '',
            namaBarang: tr.querySelector('[data-if="nama"]').value.trim(),
            kondisiBaik: baik,
            kondisiRusakRingan: ringan,
            kondisiRusakBerat: berat,
            jumlah: baik + ringan + berat,
            keterangan: tr.querySelector('[data-if="ket"]').value.trim()
          };
        });
      };

      stageSlot.querySelectorAll('#inv-tbody tr').forEach((tr) => {
        ['baik', 'ringan', 'berat'].forEach((k) => {
          tr.querySelector(`[data-if="${k}"]`).addEventListener('input', () => {
            const tot =
              Math.max(0, Number(tr.querySelector('[data-if="baik"]').value || 0)) +
              Math.max(0, Number(tr.querySelector('[data-if="ringan"]').value || 0)) +
              Math.max(0, Number(tr.querySelector('[data-if="berat"]').value || 0));
            tr.querySelector('.cell-inv-total').textContent = String(tot);
          });
        });
      });

      stageSlot.querySelector('#btn-add-inv')?.addEventListener('click', () => {
        syncInvDom();
        invDraft.push({ id: '', namaBarang: '', jumlah: 0, kondisiBaik: 0, kondisiRusakRingan: 0, kondisiRusakBerat: 0, keterangan: '' });
        drawInv();
      });

      stageSlot.querySelectorAll('.btn-del-inv').forEach((btn) => {
        btn.addEventListener('click', () => {
          syncInvDom();
          invDraft.splice(Number(btn.dataset.idx), 1);
          drawInv();
        });
      });

      stageSlot.querySelector('#btn-print-inv').addEventListener('click', () => {
        syncInvDom();
        printInventarisKelas({
          kelas: selectedKelas,
          tahunPelajaran: tp,
          items: invDraft.filter(x => x.namaBarang),
          config: cfg,
          waliKelas: rosterMeta?.waliKelas,
          kepsek: bootstrap.kepsek
        });
      });

      stageSlot.querySelector('#btn-save-inv')?.addEventListener('click', async (e) => {
        syncInvDom();
        const btn = e.currentTarget;
        btn.disabled = true;
        btn.textContent = 'Menyimpan...';
        try {
          await callApi('saveInventarisBatch', {
            tahunPelajaran: tp,
            kelas: selectedKelas,
            items: invDraft.filter(x => x.namaBarang)
          });
          showBanner(`Inventaris ruang ${selectedKelas} berhasil disimpan.`, 'is-success');
          await loadAllAdministrasi();
        } catch (err) {
          showBanner(err.message, 'is-error');
          btn.disabled = false;
          btn.textContent = 'Simpan Inventaris';
        }
      });
    };

    drawInv();
  }

  function renderCurrent() {
    if (stickySubbar && activeTab !== 'perangkat') {
      stickySubbar.innerHTML = '';
    }
    if (activeTab === 'atp') {
      renderAtpPanel({
        host: stageSlot,
        kelas: selectedKelas,
        allKelasList: bootstrap.allKelasList || kelasList,
        tahunPelajaran: tp,
        defaultSemester: sem,
        mapelMeta,
        guruMapelByKelas: bootstrap.guruMapelByKelas || {},
        config: cfg,
        kepsek: bootstrap.kepsek,
        user,
        rosterMeta,
        showBanner
      });
    } else if (activeTab === 'protapromes') {
      renderProtaPromesPanel({
        host: stageSlot,
        kelas: selectedKelas,
        tahunPelajaran: tp,
        defaultSemester: sem,
        mapelMeta,
        config: cfg,
        kepsek: bootstrap.kepsek,
        user,
        onOpenAtpTab: () => switchTab('atp')
      });
    } else if (activeTab === 'jadwal') renderJadwalTab();
    else if (activeTab === 'inventaris') renderInventarisTab();
    else renderPerangkatTab();
  }

  function switchTab(tabId) {
    activeTab = tabId;
    tabBtns.forEach((b) => {
      const sel = b.dataset.tab === tabId;
      b.setAttribute('aria-selected', sel ? 'true' : 'false');
      if (sel) stageSlot.setAttribute('aria-labelledby', b.id);
    });
    renderCurrent();
  }

  async function loadAllAdministrasi() {
    stageSlot.innerHTML = `
      <div class="state-box" aria-busy="true">
        <div class="state-box-title">Memuat perangkat pembelajaran, jadwal 6 hari, dan inventaris ${escapeHtml(selectedKelas)}...</div>
      </div>
    `;
    try {
      const [dokRes, jwRes, invRes, rosRes] = await Promise.all([
        callApi('getDokumenPembelajaran', { tahunPelajaran: tp, semester: filterSemDok, kelas: selectedKelas }),
        callApi('getJadwalPiket', { tahunPelajaran: tp, kelas: selectedKelas }),
        callApi('getInventarisKelas', { tahunPelajaran: tp, kelas: selectedKelas }),
        callApi('getRosterByKelas', { kelas: selectedKelas, tahunPelajaran: tp })
      ]);
      dokList = dokRes || [];
      jadwalBundle = jwRes || { JADWAL_PELAJARAN: null, JADWAL_PIKET: null };
      inventarisList = invRes || [];
      rosterMeta = rosRes;
      appState.selectedKelas = selectedKelas;
      renderCurrent();
    } catch (err) {
      stageSlot.innerHTML = `
        <div class="state-box">
          <div class="state-box-title" style="color:var(--status-err-fg);">Gagal memuat data administrasi</div>
          <p class="state-box-desc">${escapeHtml(err.message)}</p>
        </div>
      `;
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
    loadAllAdministrasi();
  });

  container.querySelector('#adm-print-kaldik-btn')?.addEventListener('click', (e) => {
    triggerPrintKalender1Tahun({ appState, kelas: selectedKelas, button: e.currentTarget })
      .catch(err => showBanner('Gagal mencetak kalender: ' + err.message, 'is-error'));
  });

  container.querySelector('#adm-reload-btn').addEventListener('click', () => {
    invalidateReadCache();
    loadAllAdministrasi();
  });
  container.querySelectorAll('.btn-close-dok').forEach(b => b.addEventListener('click', () => dokDialog.close()));

  container.querySelector('#dok-print-modal-btn')?.addEventListener('click', () => {
    const jenis = dokJenisSel.value;
    const judul = container.querySelector('#dok-f-judul').value.trim() || 'Dokumen Pembelajaran';
    const signer = resolvePenandatanganDok(dokMapelSel.value);
    printDokumenPembelajaran({
      dok: {
        id: container.querySelector('#dok-f-id').value.trim(),
        jenisDok: jenis,
        tahunPelajaran: tp,
        semester: filterSemDok,
        kelas: selectedKelas,
        mapel: dokMapelSel.value,
        judul,
        payload: collectDokPayload(jenis)
      },
      config: cfg,
      namaGuru: signer.nama,
      nipGuru: signer.nip,
      kepsek: bootstrap.kepsek
    });
  });

  dokJenisSel.addEventListener('change', () => {
    renderDynamicDokFields(dokJenisSel.value, {});
  });

  dokMapelSel.addEventListener('change', () => {
    if (dokJenisSel.value === 'MODUL_AJAR') {
      loadAtpOptionsForModul('');
    }
  });

  async function submitDokumen({ keepOpenForNext = false } = {}) {
    container.querySelector('#dok-err').innerHTML = '';
    if (!dokForm.checkValidity()) {
      dokForm.querySelector(':invalid')?.focus();
      return;
    }
    const saveBtn = container.querySelector('#dok-save-btn');
    const saveNextBtn = container.querySelector('#dok-save-next-btn');
    if (saveBtn) saveBtn.disabled = true;
    if (saveNextBtn) saveNextBtn.disabled = true;
    if (keepOpenForNext && saveNextBtn) saveNextBtn.textContent = 'Menyimpan...';
    else if (saveBtn) saveBtn.textContent = 'Menyimpan...';

    try {
      const jenis = dokJenisSel.value;
      const savedPayload = collectDokPayload(jenis);
      selectedMapel = dokMapelSel.value || selectedMapel;
      await callApi('saveDokumenPembelajaran', {
        item: {
          id: container.querySelector('#dok-f-id').value.trim(),
          jenisDok: jenis,
          tahunPelajaran: tp,
          semester: filterSemDok,
          kelas: selectedKelas,
          mapel: dokMapelSel.value,
          judul: container.querySelector('#dok-f-judul').value.trim(),
          payload: savedPayload
        }
      });

      if (keepOpenForNext && jenis === 'MODUL_AJAR' && modulModalHooks?.onSavedKeepOpen) {
        const freshList = await callApi('getDokumenPembelajaran', {
          tahunPelajaran: tp,
          semester: filterSemDok,
          kelas: selectedKelas
        });
        dokList = freshList || [];
        renderPerangkatTab();
        modulModalHooks.onSavedKeepOpen(savedPayload.pertemuanKe || 1);
      } else {
        dokDialog.close();
        showBanner('Dokumen administrasi pembelajaran berhasil disimpan.', 'is-success');
        await loadAllAdministrasi();
      }
    } catch (err) {
      container.querySelector('#dok-err').innerHTML = `<div class="notice-banner is-error">${escapeHtml(err.message)}</div>`;
    } finally {
      if (saveBtn) {
        saveBtn.disabled = false;
        saveBtn.textContent = 'Simpan';
      }
      if (saveNextBtn) {
        saveNextBtn.disabled = false;
        saveNextBtn.textContent = 'Simpan & Lanjut';
      }
    }
  }

  dokForm.addEventListener('submit', (e) => {
    e.preventDefault();
    submitDokumen({ keepOpenForNext: false });
  });

  container.querySelector('#dok-save-next-btn')?.addEventListener('click', () => {
    submitDokumen({ keepOpenForNext: true });
  });

  container.querySelector('#dok-del-cancel').addEventListener('click', () => dokDelDialog.close());
  container.querySelector('#dok-del-confirm').addEventListener('click', async (e) => {
    if (!deleteDokId) return;
    const btn = e.currentTarget;
    btn.disabled = true;
    try {
      await callApi('deleteDokumenPembelajaran', { id: deleteDokId });
      dokDelDialog.close();
      showBanner('Dokumen administrasi dihapus.', 'is-success');
      await loadAllAdministrasi();
    } catch (err) {
      showBanner(err.message, 'is-error');
    } finally {
      btn.disabled = false;
      deleteDokId = '';
    }
  });

  loadAllAdministrasi();
}
