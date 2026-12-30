import { callApi, invalidateReadCache } from '../lib/api.js';
import { escapeHtml, openModal, iconSvg, announcePolite } from '../lib/ui.js';
import { printDokumenPembelajaran, printJadwalKelas, printInventarisKelas } from '../print/admPrint.js';
import { renderJadwalPelajaranPanel } from './jadwalPelajaranPanel.js';
import { renderAtpPanel } from './atpPanel.js';
import { renderProtaPromesPanel } from './protaPromesPanel.js';
import { triggerPrintKalender1Tahun } from '../print/kalenderPrint.js';

const HARI_6 = ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];

const JENIS_DOK_LIST = [
  { value: 'MODUL_AJAR', label: 'Modul Ajar Pembelajaran Mendalam' },
  { value: 'REMEDIAL_PENGAYAAN', label: 'Program Remedial & Pengayaan' },
  { value: 'REFLEKSI', label: 'Refleksi Pembelajaran Semester' }
];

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
    <div class="page-header">
      <div>
        <h1 class="page-title">Administrasi Kelas</h1>
      </div>
      <div class="page-actions">
        <button type="button" id="adm-print-kaldik-btn" class="btn btn-secondary btn-sm">
          ${iconSvg('print')}
          <span>Cetak Kalender 1 Tahun</span>
        </button>
      </div>
    </div>

    <div id="adm-banner-slot" aria-live="polite"></div>

    <div class="toolbar-row" aria-label="Pilih Kelas Administrasi">
      <div class="field" style="max-width:260px;">
        <label for="adm-kelas-sel">Rombel / Kelas</label>
        <select id="adm-kelas-sel">
          ${kelasList.map(k => `<option value="${escapeHtml(k)}" ${k === selectedKelas ? 'selected' : ''}>${escapeHtml(k)}</option>`).join('')}
        </select>
      </div>
      <button type="button" id="adm-reload-btn" class="btn btn-ghost">
        ${iconSvg('refresh')}
        <span>Segarkan</span>
      </button>
    </div>

    <div class="carbon-tabs" role="tablist" aria-label="Menu Rak Administrasi" style="margin-top:16px;">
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

    <div id="adm-stage" role="tabpanel" aria-labelledby="adm-tab-perangkat"></div>

    <dialog id="dok-dialog" class="carbon-dialog" closedby="any" aria-labelledby="dok-dialog-title" style="width:min(760px,calc(100vw - 24px));">
      <div class="carbon-dialog-head">
        <h1 id="dok-dialog-title">Susun Dokumen Administrasi Pembelajaran</h1>
        <button type="button" class="btn btn-ghost btn-sm btn-close-dok" aria-label="Tutup dialog">${iconSvg('close')}</button>
      </div>
      <form id="dok-form" novalidate>
        <div class="carbon-dialog-body">
          <div id="dok-err"></div>
          <input type="hidden" id="dok-f-id">
          <div class="split-2col">
            <div class="field">
              <label for="dok-f-jenis">Jenis Dokumen</label>
              <select id="dok-f-jenis">
                ${JENIS_DOK_LIST.map(j => `<option value="${j.value}">${escapeHtml(j.label)}</option>`).join('')}
              </select>
            </div>
            <div class="field">
              <label for="dok-f-mapel">Muatan Pelajaran</label>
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
            <input type="text" id="dok-f-judul" required data-error="dok-f-judul-err" placeholder="Contoh: Modul Ajar Bab 1 Bilangan Cacah atau Promes Ganjil">
            <div id="dok-f-judul-err" class="error-msg">Judul dokumen wajib diisi.</div>
          </div>

          <div id="dok-dynamic-fields"></div>
        </div>
        <div class="carbon-dialog-foot">
          <button type="button" class="btn btn-ghost btn-close-dok">Batal</button>
          <button type="submit" id="dok-save-btn" class="btn btn-primary">Simpan Dokumen</button>
        </div>
      </form>
    </dialog>

    <dialog id="dok-del-dialog" class="carbon-dialog" closedby="any" aria-labelledby="dok-del-title">
      <div class="carbon-dialog-head"><h1 id="dok-del-title">Hapus Dokumen Administrasi?</h1></div>
      <div class="carbon-dialog-body"><p>Dokumen ini akan dihapus dari tab <code>pn_rpp_prota_promes</code>.</p></div>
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

  function showBanner(msg, kind = 'is-success') {
    bannerSlot.innerHTML = msg
      ? `<div class="notice-banner ${kind}">${escapeHtml(msg)}</div>`
      : '';
    if (msg) announcePolite(msg);
  }

  /* Form Dinamis Dokumen Pembelajaran */
  function renderDynamicDokFields(jenis, payload = {}) {
    if (jenis === 'MODUL_AJAR') {
      dokDynamicSlot.innerHTML = `
        <div class="split-2col">
          <div class="field">
            <label for="ma-alokasi">Alokasi Waktu (JP / Pertemuan)</label>
            <input type="text" id="ma-alokasi" value="${escapeHtml(payload.alokasiWaktu || '2 Pertemuan (4 x 35 menit)')}">
          </div>
          <div class="field">
            <label for="ma-dimensi">Target 8 Dimensi Profil Lulusan</label>
            <input type="text" id="ma-dimensi" value="${escapeHtml(payload.dimensiProfil || 'Penalaran Kritis, Kolaborasi, Kemandirian')}">
          </div>
        </div>
        <div class="field">
          <label for="ma-tp">Tujuan Pembelajaran</label>
          <textarea id="ma-tp" placeholder="Rumusan Tujuan Pembelajaran yang ingin dicapai">${escapeHtml(payload.tujuanPembelajaran || '')}</textarea>
        </div>
        <div class="field">
          <label for="ma-memahami">1. Pengalaman Belajar: Memahami (Berkesadaran, Bermakna, Menggembirakan)</label>
          <textarea id="ma-memahami" placeholder="Aktivitas eksplorasi konsep, pertanyaan pemantik, dan konstruksi pemahaman awal">${escapeHtml(payload.tahapMemahami || '')}</textarea>
        </div>
        <div class="field">
          <label for="ma-mengaplikasi">2. Pengalaman Belajar: Mengaplikasi</label>
          <textarea id="ma-mengaplikasi" placeholder="Aktivitas pemecahan masalah nyata, praktik/proyek kontekstual siswa">${escapeHtml(payload.tahapMengaplikasi || '')}</textarea>
        </div>
        <div class="field">
          <label for="ma-merefleksi">3. Pengalaman Belajar: Merefleksi</label>
          <textarea id="ma-merefleksi" placeholder="Evaluasi diri siswa atas proses belajar dan koneksi ke kehidupan sehari-hari">${escapeHtml(payload.tahapMerefleksi || '')}</textarea>
        </div>
        <div class="field">
          <label for="ma-asesmen">Rencana Asesmen (Awal, Formatif Proses, &amp; Sumatif)</label>
          <textarea id="ma-asesmen" placeholder="Teknik dan instrumen asesmen yang digunakan">${escapeHtml(payload.rencanaAsesmen || '')}</textarea>
        </div>
      `;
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
      return {
        alokasiWaktu: dokDynamicSlot.querySelector('#ma-alokasi')?.value.trim() || '',
        dimensiProfil: dokDynamicSlot.querySelector('#ma-dimensi')?.value.trim() || '',
        tujuanPembelajaran: dokDynamicSlot.querySelector('#ma-tp')?.value.trim() || '',
        tahapMemahami: dokDynamicSlot.querySelector('#ma-memahami')?.value.trim() || '',
        tahapMengaplikasi: dokDynamicSlot.querySelector('#ma-mengaplikasi')?.value.trim() || '',
        tahapMerefleksi: dokDynamicSlot.querySelector('#ma-merefleksi')?.value.trim() || '',
        rencanaAsesmen: dokDynamicSlot.querySelector('#ma-asesmen')?.value.trim() || ''
      };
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
    dokMapelSel.value = item ? item.mapel : selectedMapel;
    container.querySelector('#dok-f-judul').value = item ? item.judul : '';
    renderDynamicDokFields(jenis, item ? (item.payload || {}) : {});
    openModal(dokDialog);
  }

  /* Tab 1: Perangkat Pembelajaran */
  function renderPerangkatTab() {
    const filtered = dokList.filter(d => !filterJenisDok || d.jenisDok === filterJenisDok);

    stageSlot.innerHTML = `
      <div class="panel" style="margin-bottom:16px;display:flex;flex-wrap:wrap;justify-content:space-between;align-items:flex-end;gap:12px;">
        <div class="field" style="max-width:320px;flex:1 1 240px;">
          <label for="adm-filter-jenis">Saring Jenis Dokumen</label>
          <select id="adm-filter-jenis">
            <option value="">Semua Jenis Perangkat (${dokList.length})</option>
            ${JENIS_DOK_LIST.map(j => `<option value="${j.value}" ${filterJenisDok === j.value ? 'selected' : ''}>${escapeHtml(j.label)}</option>`).join('')}
          </select>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button type="button" id="btn-goto-protapromes" class="btn btn-tertiary btn-sm">
            ${iconSvg('print')}
            <span>Prota &amp; Promes</span>
          </button>
          ${canEditTeaching ? `
            <button type="button" id="btn-new-dok" class="btn btn-primary btn-sm">
              ${iconSvg('plus')}
              <span>Buat Dokumen</span>
            </button>
          ` : ''}
        </div>
      </div>

      ${filtered.length === 0 ? `
        <div class="state-box">
          <div class="state-box-title">Belum ada perangkat ajar di ${escapeHtml(selectedKelas)}</div>
          <p class="state-box-desc">Susun Modul Ajar, Remedial, atau Refleksi di sini. Prota &amp; Promes tersedia otomatis pada tab 3.</p>
        </div>
      ` : `
        <div tabindex="0" role="region" aria-label="Tabel perangkat pembelajaran" class="table-wrapper">
          <table class="data-table">
            <thead>
              <tr>
                <th scope="col">Jenis Dokumen</th>
                <th scope="col" class="sticky-corner">Judul Dokumen</th>
                <th scope="col">Mata Pelajaran</th>
                <th scope="col">Diperbarui</th>
                <th scope="col">Aksi &amp; Cetak</th>
              </tr>
            </thead>
            <tbody>
              ${filtered.map((d, idx) => {
                const labelJenis = JENIS_DOK_LIST.find(x => x.value === d.jenisDok)?.label || d.jenisDok;
                return `
                  <tr>
                    <td><span class="tag tag-info">${escapeHtml(labelJenis)}</span></td>
                    <th scope="row">${escapeHtml(d.judul)}</th>
                    <td>${escapeHtml(d.mapel)}</td>
                    <td class="mono" style="font-size:0.75rem;">${escapeHtml(d.updatedAt || '-')}</td>
                    <td>
                      <div style="display:flex;gap:6px;flex-wrap:wrap;">
                        <button type="button" class="btn btn-secondary btn-sm btn-print-dok" data-idx="${idx}">${iconSvg('print')}<span>Cetak A4</span></button>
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

    stageSlot.querySelector('#adm-filter-jenis').addEventListener('change', (e) => {
      filterJenisDok = e.target.value;
      renderPerangkatTab();
    });

    stageSlot.querySelector('#btn-goto-protapromes')?.addEventListener('click', () => switchTab('protapromes'));
    stageSlot.querySelector('#btn-new-dok')?.addEventListener('click', () => openDokModal(null));
    stageSlot.querySelectorAll('.btn-print-dok').forEach((btn) => {
      btn.addEventListener('click', () => {
        printDokumenPembelajaran({
          dok: filtered[Number(btn.dataset.idx)],
          config: cfg,
          namaGuru: user.nama || '.........................',
          nipGuru: user.nip || '-',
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
    if (activeTab === 'atp') {
      renderAtpPanel({
        host: stageSlot,
        kelas: selectedKelas,
        tahunPelajaran: tp,
        defaultSemester: sem,
        mapelMeta,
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
        callApi('getDokumenPembelajaran', { tahunPelajaran: tp, semester: sem, kelas: selectedKelas }),
        callApi('getJadwalPiket', { tahunPelajaran: tp, kelas: selectedKelas }),
        callApi('getInventarisKelas', { tahunPelajaran: tp, kelas: selectedKelas }),
        callApi('getRosterByKelas', { kelas: selectedKelas })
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

  dokJenisSel.addEventListener('change', () => {
    renderDynamicDokFields(dokJenisSel.value, {});
  });

  dokForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!dokForm.checkValidity()) {
      dokForm.querySelector(':invalid')?.focus();
      return;
    }
    const saveBtn = container.querySelector('#dok-save-btn');
    saveBtn.disabled = true;
    saveBtn.textContent = 'Menyimpan...';
    try {
      const jenis = dokJenisSel.value;
      await callApi('saveDokumenPembelajaran', {
        item: {
          id: container.querySelector('#dok-f-id').value.trim(),
          jenisDok: jenis,
          tahunPelajaran: tp,
          semester: sem,
          kelas: selectedKelas,
          mapel: dokMapelSel.value,
          judul: container.querySelector('#dok-f-judul').value.trim(),
          payload: collectDokPayload(jenis)
        }
      });
      dokDialog.close();
      showBanner('Dokumen administrasi pembelajaran berhasil disimpan.', 'is-success');
      await loadAllAdministrasi();
    } catch (err) {
      container.querySelector('#dok-err').innerHTML = `<div class="notice-banner is-error">${escapeHtml(err.message)}</div>`;
    } finally {
      saveBtn.disabled = false;
      saveBtn.textContent = 'Simpan Dokumen';
    }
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
