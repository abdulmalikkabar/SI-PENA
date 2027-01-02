import { callApi, getSession } from '../lib/api.js';
import { escapeHtml, iconSvg, openModal, showConfirmDialog } from '../lib/ui.js';
import { openAiSettingsModal } from '../lib/aiSettingsModal.js';
import { printAtpOrKktp } from '../print/atpPrint.js';
import {
  ATP_TEMPLATE_HEADERS,
  isKktpEmpty,
  parseAtpExcelRows
} from '../../lib/atpEngine.js';
import { extractDocxFromBuffer } from '../../lib/docxParser.js';
import { extractTingkatKelas, isMapelApplicableForKelas } from '../../lib/jadwalEngine.js';
import { canEditMapelForUser } from '../../lib/mapelAccess.js';
import {
  buildAtpGenerationPrompt,
  getCpEntriesForMapelFase,
  parseCpCatalogConfig,
  parseGeneratedAtpResponse
} from '../../lib/cpCatalog046.js';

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
      signal: AbortSignal.timeout(62000)
    });
  } catch (err) {
    if (err?.name === 'TimeoutError' || /timed out|abort/i.test(String(err?.message || ''))) {
      throw new Error('Waktu tunggu layanan AI habis karena server Google Gemini sedang lambat/padat. Coba ulang 1-2 menit lagi, atau gunakan tombol "Impor Excel / Word" (tanpa AI).');
    }
    throw new Error('Gagal terhubung ke server AI. Periksa koneksi internet lalu coba lagi.');
  }
  const json = await res.json().catch(() => null);
  if (!json || json.ok !== true) {
    throw new Error(json?.error || 'Permintaan AI gagal diproses.');
  }
  return json;
}

async function downloadAtpTemplateExcel(kelas, mapel, tp, sem) {
  const { default: ExcelJS } = await import('exceljs');
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Data_ATP');
  ws.addRow([...ATP_TEMPLATE_HEADERS]);
  ws.addRow([
    tp, kelas, '', mapel, sem === 'II' ? '2' : '1', '1.1',
    'Contoh: Peserta didik mampu memahami konsep bilangan cacah sampai 10.000.',
    '1. Menyebutkan nilai tempat bilangan cacah.\n2. Membandingkan dua bilangan cacah dengan tepat.',
    'Bilangan Cacah', 'Nilai Tempat & Perbandingan', 6,
    'Bernalar Kritis, Mandiri',
    'Mengamati kartu bilangan dan mendiskusikan nilai tempat.',
    'Menyelesaikan soal perbandingan bilangan secara berkelompok.',
    'Menyimpulkan aturan membandingkan bilangan.',
    'Tanya jawab cepat nilai tempat', 'Observasi dan LKPD', 'Tes tulis akhir lingkup materi',
    'Buku Siswa Matematika Kemendikdasmen'
  ]);
  ws.getRow(1).font = { bold: true };
  ws.getColumn(6).numFmt = '@';
  ws.columns.forEach((col, i) => { col.width = i === 6 || i === 7 ? 38 : (i < 6 ? 16 : 24); });
  const buf = await wb.xlsx.writeBuffer();
  const blob = new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `Template_ATP_${mapel.replace(/\s+/g, '_')}_${kelas.replace(/\s+/g, '_')}.xlsx`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function readExcelRowsForAtp(file) {
  const name = String(file.name || '').toLowerCase();
  if (name.endsWith('.csv')) {
    const text = await file.text();
    return text.split(/\r?\n/).filter(l => l.trim()).map(line => line.split(/[,;]/).map(c => c.replace(/^"|"$/g, '').trim()));
  }
  const { default: ExcelJS } = await import('exceljs');
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(await file.arrayBuffer());

  // Pilih sheet yang paling cocok berisi tabel ATP (bukan sheet Cover/Prota/Promes)
  const extractSheetRows = (ws) => {
    const out = [];
    ws.eachRow({ includeEmpty: false }, row => {
      const vals = [];
      for (let c = 1; c <= Math.max(row.cellCount, 19); c++) {
        const cell = row.getCell(c);
        // Hindari pengulangan teks pada sel hasil merge horizontal maupun vertikal
        if (cell.isMerged && cell.master && cell.master.address !== cell.address) {
          vals.push('');
          continue;
        }
        const v = cell.value;
        if (v instanceof Date) vals.push(v);
        else if (v && typeof v === 'object' && v.result !== undefined) vals.push(String(v.result ?? ''));
        else if (v && typeof v === 'object' && v.text) vals.push(String(v.text));
        else if (v && typeof v === 'object' && Array.isArray(v.richText)) vals.push(v.richText.map(r => r.text).join(''));
        else vals.push(String(v ?? ''));
      }
      out.push(vals);
    });
    return out;
  };

  const sheets = wb.worksheets || [];
  if (!sheets.length) throw new Error('Sheet tidak ditemukan pada file Excel.');
  const ranked = [...sheets].sort((a, b) => {
    const scoreName = (s) => (/atp/i.test(s.name) ? 2 : (/tp|tujuan/i.test(s.name) ? 1 : 0));
    return scoreName(b) - scoreName(a);
  });

  for (const ws of ranked) {
    const candidateRows = extractSheetRows(ws);
    const hasTpHeader = candidateRows.slice(0, 25).some(r =>
      r.some(c => /tujuan\s*pembelajaran|\balur\s*tujuan/i.test(String(c || '')))
    );
    if (hasTpHeader) return candidateRows;
  }
  return extractSheetRows(sheets[0]);
}

function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Gagal membaca berkas.'));
    reader.readAsDataURL(file);
  });
}

function canEditMapelAtp(user, kelas, mapel, mapelMetaList, guruMapelByKelas = null) {
  return canEditMapelForUser(user, kelas, mapel, mapelMetaList, guruMapelByKelas);
}

export function renderAtpPanel({
  host,
  kelas,
  allKelasList = [],
  tahunPelajaran,
  defaultSemester,
  mapelMeta,
  guruMapelByKelas = {},
  config,
  kepsek,
  user,
  rosterMeta,
  showBanner
}) {
  const curTingkat = extractTingkatKelas(kelas);
  const parallelClasses = (allKelasList || []).filter(
    k => k && k !== kelas && curTingkat > 0 && extractTingkatKelas(k) === curTingkat
  );
  const mapelOptions = (mapelMeta || [])
    .filter(m => isMapelApplicableForKelas(m, kelas))
    .map(m => m.mapel_db_gtk || m.nama_cetak_pts)
    .filter(Boolean);
  const firstEditableMapel = mapelOptions.find(m => canEditMapelAtp(user, kelas, m, mapelMeta, guruMapelByKelas));
  let selectedMapel = firstEditableMapel || mapelOptions[0] || 'Matematika';
  let selectedSem = String(defaultSemester || 'I').toUpperCase() === 'II' ? 'II' : 'I';
  let atpData = null;
  let stagingRows = [];
  const isKepsek = user?.role === 'KEPSEK';

  const loadAtp = async () => {
    host.innerHTML = `<div class="state-box" aria-busy="true"><div class="state-box-title">Memuat Data ATP &amp; Acuan JJM Jadwal...</div></div>`;
    try {
      atpData = await callApi('getAtpList', {
        tahunPelajaran,
        semester: selectedSem,
        kelas,
        mapel: selectedMapel
      });
      draw();
    } catch (err) {
      host.innerHTML = `<div class="state-box"><div class="state-box-title" style="color:var(--status-err-fg);">Gagal memuat Data ATP</div><p class="state-box-desc">${escapeHtml(err.message)}</p></div>`;
    }
  };

  const draw = () => {
    const items = atpData?.items || [];
    const audit = atpData?.audit || null;
    const totalJp = items.reduce((s, r) => s + (parseInt(r.alokasiJp || 0, 10) || 0), 0);
    const canEdit = canEditMapelAtp(user, kelas, selectedMapel, mapelMeta, guruMapelByKelas);

    host.innerHTML = `
      <div class="toolbar-row" style="margin-bottom:16px;">
        <div class="field">
          <label for="atp-mapel-select">Mata Pelajaran</label>
          <select id="atp-mapel-select">
            ${mapelOptions.map(m => `<option value="${escapeHtml(m)}" ${m === selectedMapel ? 'selected' : ''}>${escapeHtml(m)}</option>`).join('')}
          </select>
        </div>
        <div class="field">
          <label for="atp-sem-select">Semester</label>
          <select id="atp-sem-select">
            <option value="I" ${selectedSem === 'I' ? 'selected' : ''}>Semester I (Ganjil)</option>
            <option value="II" ${selectedSem === 'II' ? 'selected' : ''}>Semester II (Genap)</option>
          </select>
        </div>
      </div>

      <div class="summary-strip" style="margin-bottom:16px;">
        <div class="summary-cell">
          <div class="summary-label">Jumlah ATP (${escapeHtml(selectedSem)})</div>
          <div class="summary-value">${items.length} <span style="font-size:0.875rem;">TP</span></div>
          <div class="summary-note">Total Alokasi ATP: <strong>${totalJp} JP</strong></div>
        </div>
        <div class="summary-cell">
          <div class="summary-label">Acuan JJM Jadwal Pelajaran</div>
          <div class="summary-value">${audit?.hasSchedule ? `${audit.jpPerMinggu} JP/mg` : 'Belum ada'}</div>
          <div class="summary-note">${audit?.hasSchedule ? `Pola: ${(audit.polaPertemuan || []).join('+') || '-'}` : 'Isi tab Jadwal Pelajaran dulu'}</div>
        </div>
        <div class="summary-cell">
          <div class="summary-label">Target JP Efektif (Jadwal x Kalender)</div>
          <div class="summary-value">${audit?.hasSchedule ? `${audit.targetJp} JP` : '-'}</div>
          <div class="summary-note">${audit?.hasSchedule ? `Selisih ATP vs Jadwal: ${audit.selisih > 0 ? '+' : ''}${audit.selisih} JP` : 'Menunggu Jadwal Pelajaran'}</div>
        </div>
      </div>

      ${!canEdit && !isKepsek ? `
        <div class="notice-banner is-info" style="margin-bottom:16px;">
          Mode baca untuk <strong>${escapeHtml(selectedMapel)}</strong> (${escapeHtml(kelas)}).
        </div>
      ` : ''}

      ${audit?.hasSchedule && audit.selisih !== 0 && items.length > 0 && canEdit ? `
        <div class="notice-banner is-warning" style="margin-bottom:16px;display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;">
          <div>
            JP ATP (<strong>${totalJp} JP</strong>) belum sama dengan target Jadwal (<strong>${audit.targetJp} JP</strong>).
          </div>
          <button type="button" id="btn-atp-rebalance" class="btn btn-primary btn-sm">Sesuaikan JP</button>
        </div>
      ` : ''}

      <div class="panel" style="margin-bottom:16px;display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:space-between;">
        <div style="display:flex;flex-wrap:wrap;gap:8px;">
          ${canEdit ? `
            <button type="button" id="btn-atp-add" class="btn btn-primary btn-sm">${iconSvg('plus')}<span>Tambah ATP</span></button>
            <button type="button" id="btn-atp-gen-ai" class="btn btn-secondary btn-sm">Buat ATP dengan AI</button>
            <button type="button" id="btn-atp-tpl" class="btn btn-ghost btn-sm">Template Excel</button>
            <label class="btn btn-tertiary btn-sm" style="margin:0;cursor:pointer;">
              <span>Impor Excel / Word</span>
              <input type="file" id="atp-excel-input" accept=".xlsx,.csv,.docx" style="display:none;">
            </label>
            <label class="btn btn-ghost btn-sm" style="margin:0;cursor:pointer;">
              <span>Upload AI</span>
              <input type="file" id="atp-ai-input" accept=".pdf,.docx,.txt,.csv,.xlsx,.png,.jpg,.jpeg" style="display:none;">
            </label>
            <button type="button" id="btn-atp-ai-key" class="btn btn-ghost btn-sm">${iconSvg('settings')}<span>API Key</span></button>
            ${parallelClasses.length > 0 ? `
              <button type="button" id="btn-atp-copy-parallel" class="btn btn-secondary btn-sm">
                ${iconSvg('copy')}
                <span>${parallelClasses.length === 1 ? `Salin dari ${escapeHtml(parallelClasses[0])}` : 'Salin dari Kelas Paralel'}</span>
              </button>
            ` : ''}
            <button type="button" id="btn-atp-sync-tp" class="btn btn-secondary btn-sm" ${items.length === 0 ? 'disabled' : ''}>Sinkron ke TP</button>
          ` : ''}
          ${!isKepsek && !canEdit ? `
            <button type="button" id="btn-atp-ai-key" class="btn btn-ghost btn-sm">${iconSvg('settings')}<span>API Key</span></button>
          ` : ''}
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:8px;">
          <button type="button" id="btn-atp-print" class="btn btn-secondary btn-sm" ${items.length === 0 ? 'disabled' : ''}>${iconSvg('print')}<span>Cetak ATP</span></button>
          <button type="button" id="btn-kktp-print" class="btn btn-ghost btn-sm" ${items.length === 0 ? 'disabled' : ''}>${iconSvg('print')}<span>Cetak KKTP</span></button>
        </div>
      </div>

      ${stagingRows.length > 0 ? (() => {
        const cntS1 = stagingRows.filter(r => r.semester === 'I').length;
        const cntS2 = stagingRows.filter(r => r.semester === 'II').length;
        return `
        <section class="panel" style="margin-bottom:20px;border:1px solid var(--accent-primary);">
          <div class="section-head" style="margin-bottom:10px;">
            <div>
              <h3 class="section-title">Pratinjau Staging Impor (${stagingRows.length} baris)</h3>
              <p class="section-desc">
                Terdeteksi: <strong>Semester I: ${cntS1} TP</strong> | <strong>Semester II: ${cntS2} TP</strong>.
                Periksa kolom Semester dan isi TP sebelum menyetujui dan menyimpan ke Master ATP.
              </p>
            </div>
            <div style="display:flex;gap:8px;flex-wrap:wrap;">
              <button type="button" id="btn-stg-kktp-ai" class="btn btn-ghost btn-sm">Buat Draf KKTP Kosong (AI)</button>
              <button type="button" id="btn-stg-cancel" class="btn btn-ghost btn-sm">Batalkan Staging</button>
              <button type="button" id="btn-stg-approve" class="btn btn-primary btn-sm">Setujui &amp; Simpan ke Master ATP</button>
            </div>
          </div>
          <div tabindex="0" role="region" aria-label="Tabel Staging Impor ATP" class="table-wrapper">
            <table class="data-table">
              <thead>
                <tr>
                  <th scope="col" style="width:76px;">Sem.</th>
                  <th scope="col">No. ATP</th>
                  <th scope="col">Tujuan Pembelajaran</th>
                  <th scope="col">Materi</th>
                  <th scope="col">KKTP</th>
                  <th scope="col">JP</th>
                  <th scope="col">Validasi</th>
                </tr>
              </thead>
              <tbody>
                ${stagingRows.map((r, i) => `
                  <tr>
                    <td>
                      <select class="stg-sem-sel" data-idx="${i}" aria-label="Semester baris ${i + 1}" style="width:64px;min-width:64px;min-height:34px;padding:4px 24px 4px 10px;">
                        <option value="I" ${r.semester !== 'II' ? 'selected' : ''}>I</option>
                        <option value="II" ${r.semester === 'II' ? 'selected' : ''}>II</option>
                      </select>
                    </td>
                    <td class="mono" style="white-space:nowrap;">${escapeHtml(r.noAtp)}</td>
                    <td>${escapeHtml(r.tp)}</td>
                    <td>${escapeHtml(r.materi || '-')}</td>
                    <td style="font-size:0.8125rem;white-space:pre-line;">${escapeHtml(r.kktp || '(Kosong)')}</td>
                    <td class="mono" style="white-space:nowrap;">${r.alokasiJp} JP</td>
                    <td>${(r.errors || []).length === 0 ? '<span class="tag tag-ok">Valid</span>' : `<span class="tag tag-err">${escapeHtml(r.errors.join('; '))}</span>`}</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </section>
      `;
      })() : ''}

      ${items.length === 0 ? `
        <div class="state-box">
          <div class="state-box-title">Belum ada Data ATP untuk ${escapeHtml(selectedMapel)} ${escapeHtml(kelas)} Semester ${escapeHtml(selectedSem)}</div>
          <p class="state-box-desc">Gunakan <strong>Impor Excel Langsung</strong> (kompatibel Template ATS), <strong>Upload dengan AI</strong>, atau <strong>Tambah ATP Manual</strong>.</p>
        </div>
      ` : `
        <div tabindex="0" role="region" aria-label="Tabel Master ATP" class="table-wrapper">
          <table class="data-table">
            <thead>
              <tr>
                <th scope="col" style="width:82px;">No. ATP</th>
                <th scope="col">Tujuan Pembelajaran</th>
                <th scope="col">Materi / Submateri</th>
                <th scope="col">KKTP</th>
                <th scope="col" style="width:74px;">Alokasi</th>
                ${canEdit ? '<th scope="col" style="width:130px;">Aksi</th>' : ''}
              </tr>
            </thead>
            <tbody>
              ${items.map(it => `
                <tr>
                  <th scope="row" class="mono">${escapeHtml(it.noAtp)}</th>
                  <td>${escapeHtml(it.tp)}</td>
                  <td>
                    <strong>${escapeHtml(it.materi || '-')}</strong>
                    ${it.subMateri ? `<div style="font-size:0.75rem;color:var(--ink-muted);">${escapeHtml(it.subMateri)}</div>` : ''}
                  </td>
                  <td style="font-size:0.8125rem;white-space:pre-line;">${escapeHtml(it.kktp || '-')}</td>
                  <td class="mono"><strong>${it.alokasiJp} JP</strong></td>
                  ${canEdit ? `
                    <td>
                      <div style="display:flex;gap:6px;">
                        <button type="button" class="btn btn-ghost btn-sm btn-atp-edit" data-id="${escapeHtml(it.id)}">Ubah</button>
                        <button type="button" class="btn btn-danger btn-sm btn-atp-del" data-id="${escapeHtml(it.id)}">Hapus</button>
                      </div>
                    </td>
                  ` : ''}
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      `}

      <dialog id="atp-edit-dialog" class="carbon-dialog" closedby="any" aria-labelledby="atp-dlg-title">
        <div class="carbon-dialog-head">
          <h1 id="atp-dlg-title">Tambah / Ubah Data ATP</h1>
          <button type="button" id="atp-dlg-close" class="btn btn-ghost btn-sm" aria-label="Tutup">${iconSvg('close')}</button>
        </div>
        <form id="atp-edit-form" novalidate>
          <div class="carbon-dialog-body">
            <input type="hidden" id="atp-f-id">
            <div class="split-2col">
              <div class="field">
                <label for="atp-f-no">Nomor ATP / Kode TP</label>
                <input type="text" id="atp-f-no" required placeholder="Contoh: 1.1 atau TP-1">
              </div>
              <div class="field">
                <label for="atp-f-jp">Alokasi Waktu (JP)</label>
                <input type="number" id="atp-f-jp" min="1" max="100" value="4" required>
              </div>
            </div>
            <div class="split-2col">
              <div class="field">
                <label for="atp-f-materi">Materi Pokok</label>
                <input type="text" id="atp-f-materi" placeholder="Contoh: Bilangan Cacah">
              </div>
              <div class="field">
                <label for="atp-f-sub">Submateri</label>
                <input type="text" id="atp-f-sub" placeholder="Opsional">
              </div>
            </div>
            <div class="field">
              <label for="atp-f-tp">Tujuan Pembelajaran (TP)</label>
              <textarea id="atp-f-tp" rows="3" required placeholder="Rumusan tujuan pembelajaran..."></textarea>
            </div>
            <div class="field">
              <label for="atp-f-kktp">KKTP (Indikator Ketercapaian, 1 baris per indikator)</label>
              <textarea id="atp-f-kktp" rows="3" placeholder="1. Indikator pertama&#10;2. Indikator kedua"></textarea>
            </div>
            <div class="field">
              <label for="atp-f-dimensi">Dimensi Profil Lulusan (Opsional)</label>
              <input type="text" id="atp-f-dimensi" placeholder="Contoh: Bernalar Kritis, Mandiri">
            </div>
            <div class="field">
              <label for="atp-f-cp">Capaian Pembelajaran (CP) (Opsional)</label>
              <textarea id="atp-f-cp" rows="2" placeholder="Opsional: salinan CP resmi terkait TP ini"></textarea>
            </div>
          </div>
          <div class="carbon-dialog-foot">
            <button type="button" id="atp-dlg-cancel" class="btn btn-ghost">Batal</button>
            <button type="submit" id="atp-dlg-save" class="btn btn-primary">Simpan ATP</button>
          </div>
        </form>
      </dialog>
    `;

    host.querySelector('#atp-mapel-select').addEventListener('change', (e) => {
      selectedMapel = e.target.value;
      stagingRows = [];
      loadAtp();
    });
    host.querySelector('#atp-sem-select').addEventListener('change', (e) => {
      selectedSem = e.target.value;
      stagingRows = [];
      loadAtp();
    });

    const dlg = host.querySelector('#atp-edit-dialog');
    const openAtpModal = (item = null) => {
      host.querySelector('#atp-f-id').value = item?.id || '';
      host.querySelector('#atp-f-no').value = item?.noAtp || `${items.length + 1}`;
      host.querySelector('#atp-f-jp').value = item?.alokasiJp || 4;
      host.querySelector('#atp-f-materi').value = item?.materi || '';
      host.querySelector('#atp-f-sub').value = item?.subMateri || '';
      host.querySelector('#atp-f-tp').value = item?.tp || '';
      host.querySelector('#atp-f-kktp').value = item?.kktp || '';
      host.querySelector('#atp-f-dimensi').value = item?.dimensiProfil || '';
      host.querySelector('#atp-f-cp').value = item?.capaianPembelajaran || '';
      openModal(dlg);
    };

    host.querySelector('#btn-atp-add')?.addEventListener('click', () => openAtpModal(null));
    host.querySelector('#btn-atp-ai-key')?.addEventListener('click', () => openAiSettingsModal({ user }));
    host.querySelector('#atp-dlg-close')?.addEventListener('click', () => dlg.close());
    host.querySelector('#atp-dlg-cancel')?.addEventListener('click', () => dlg.close());

    host.querySelectorAll('.btn-atp-edit').forEach(btn => {
      btn.addEventListener('click', () => {
        const found = items.find(x => x.id === btn.dataset.id);
        if (found) openAtpModal(found);
      });
    });

    host.querySelectorAll('.btn-atp-del').forEach(btn => {
      btn.addEventListener('click', async () => {
        const delConfirm = await showConfirmDialog({
          title: 'Hapus Baris ATP',
          message: 'Apakah Anda yakin ingin menghapus baris Tujuan Pembelajaran (ATP) ini?',
          confirmText: 'Ya, Hapus',
          tone: 'danger'
        });
        if (!delConfirm.confirmed) return;
        try {
          await callApi('deleteAtpItem', { id: btn.dataset.id });
          showBanner('Baris ATP dihapus.', 'is-success');
          await loadAtp();
        } catch (err) {
          showBanner(err.message, 'is-error');
        }
      });
    });

    host.querySelector('#atp-edit-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const saveBtn = host.querySelector('#atp-dlg-save');
      saveBtn.disabled = true;
      saveBtn.textContent = 'Menyimpan...';
      try {
        await callApi('saveAtpBatch', {
          tahunPelajaran,
          semester: selectedSem,
          kelas,
          mapel: selectedMapel,
          items: [{
            id: host.querySelector('#atp-f-id').value,
            noAtp: host.querySelector('#atp-f-no').value.trim(),
            alokasiJp: Number(host.querySelector('#atp-f-jp').value || 2),
            materi: host.querySelector('#atp-f-materi').value.trim(),
            subMateri: host.querySelector('#atp-f-sub').value.trim(),
            tp: host.querySelector('#atp-f-tp').value.trim(),
            kktp: host.querySelector('#atp-f-kktp').value.trim(),
            dimensiProfil: host.querySelector('#atp-f-dimensi').value.trim(),
            capaianPembelajaran: host.querySelector('#atp-f-cp').value.trim()
          }]
        });
        dlg.close();
        showBanner('Data ATP berhasil disimpan ke Supabase.', 'is-success');
        await loadAtp();
      } catch (err) {
        showBanner(err.message, 'is-error');
      } finally {
        saveBtn.disabled = false;
        saveBtn.textContent = 'Simpan ATP';
      }
    });

    host.querySelector('#btn-atp-tpl')?.addEventListener('click', () => {
      downloadAtpTemplateExcel(kelas, selectedMapel, tahunPelajaran, selectedSem)
        .catch(err => showBanner(err.message, 'is-error'));
    });

    host.querySelector('#btn-atp-gen-ai')?.addEventListener('click', () => {
      const cpCatalog = parseCpCatalogConfig(config);
      const faseAktif = atpData?.fase || '';
      const cpMatches = getCpEntriesForMapelFase(cpCatalog, selectedMapel, faseAktif || kelas);
      const jadwalAcuan = atpData?.jadwalAcuan || null;
      const targetJpS1 = Number(jadwalAcuan?.totalJpEfektifS1 || 0);
      const targetJpS2 = Number(jadwalAcuan?.totalJpEfektifS2 || 0);

      const dlg = document.createElement('dialog');
      dlg.className = 'carbon-dialog';
      dlg.style.maxWidth = '720px';
      dlg.innerHTML = `
        <div class="carbon-dialog-head">
          <h2>Buat ATP Otomatis dengan AI</h2>
          <button type="button" class="btn btn-ghost btn-sm btn-close-gen" aria-label="Tutup">${iconSvg('close')}</button>
        </div>
        <div class="carbon-dialog-body" style="display:flex;flex-direction:column;gap:14px;">
          <div id="gen-atp-err"></div>
          <div class="notice-banner ${cpMatches.length > 0 ? 'is-success' : 'is-warning'}" style="margin:0;">
            <div>
              <strong>${escapeHtml(selectedMapel)} · ${escapeHtml(kelas)}</strong>
              ${cpMatches.length > 0
                ? `<div style="font-size:0.8125rem;margin-top:2px;">Terdeteksi <strong>${cpMatches.length} elemen CP resmi</strong> dari Katalog CP (${escapeHtml(cpCatalog.dasarHukum)}).</div>`
                : `<div style="font-size:0.8125rem;margin-top:2px;">Belum ada CP khusus untuk mapel ini di Katalog CP. Admin dapat menambahkannya di <strong>Panel Operator → 8. Katalog CP</strong>, atau isi singkat di kotak CP Tambahan di bawah.</div>`}
              <div style="font-size:0.8125rem;margin-top:2px;">Target JP Jadwal: <strong>Sem I = ${targetJpS1 || '-'} JP</strong> · <strong>Sem II = ${targetJpS2 || '-'} JP</strong></div>
            </div>
          </div>

          <div class="split-2col">
            <div class="field">
              <label for="gen-atp-scope">Cakupan ATP</label>
              <select id="gen-atp-scope">
                <option value="TAHUN">1 Tahun Penuh (Semester I &amp; II)</option>
                <option value="SEMESTER">Hanya Semester ${escapeHtml(selectedSem)} Aktif</option>
              </select>
            </div>
            <div class="field">
              <label for="gen-atp-count">Perkiraan Jumlah TP per Semester</label>
              <input type="number" id="gen-atp-count" min="3" max="14" value="6">
            </div>
          </div>

          <div class="field">
            <label for="gen-atp-materi">Daftar Bab / Materi Buku Paket (Opsional)</label>
            <textarea id="gen-atp-materi" rows="3" placeholder="Contoh (boleh dikosongkan agar AI mengacu ke Buku Siswa Kurikulum Merdeka):&#10;Bab 1: Bilangan Cacah&#10;Bab 2: Pecahan&#10;Bab 3: Pengukuran"></textarea>
          </div>

          <div class="field">
            <label for="gen-atp-cp-extra">CP Tambahan / Catatan Khusus Guru (Opsional)</label>
            <textarea id="gen-atp-cp-extra" rows="2" placeholder="Opsional: tempel CP tambahan (misal untuk PAI/BAM/Mulok) atau penekanan materi tertentu..."></textarea>
          </div>

          <details style="border:1px solid var(--hairline);border-radius:var(--radius-md);padding:10px 12px;background:var(--surface-1);">
            <summary style="cursor:pointer;font-weight:600;font-size:0.875rem;">
              Mode Cadangan: Pakai Gemini / ChatGPT Web (Gratis tanpa API Key &amp; Anti 503)
            </summary>
            <div style="margin-top:10px;display:flex;flex-direction:column;gap:10px;">
              <p style="margin:0;font-size:0.8125rem;color:var(--ink-muted);">
                1. Klik <strong>Salin Prompt ATP</strong> lalu tempel di Gemini Web / ChatGPT.<br>
                2. Salin hasil JSON dari AI Web, tempel di kotak bawah, lalu klik <strong>Muat Hasil JSON ke Staging</strong>.
              </p>
              <div style="display:flex;gap:8px;flex-wrap:wrap;">
                <button type="button" id="gen-atp-copy-prompt" class="btn btn-secondary btn-sm">${iconSvg('copy')}<span>Salin Prompt ATP</span></button>
              </div>
              <div class="field">
                <label for="gen-atp-web-json">Tempel Hasil JSON dari Gemini / ChatGPT Web</label>
                <textarea id="gen-atp-web-json" rows="4" placeholder='Tempel jawaban AI mulai dari [ ... ] di sini...'></textarea>
              </div>
              <div>
                <button type="button" id="gen-atp-import-json" class="btn btn-tertiary btn-sm">Muat Hasil JSON ke Staging</button>
              </div>
            </div>
          </details>
        </div>
        <div class="carbon-dialog-foot">
          <button type="button" class="btn btn-ghost btn-close-gen">Batal</button>
          <button type="button" id="gen-atp-run-btn" class="btn btn-primary">Susun ATP dengan AI Sekarang</button>
        </div>
      `;
      document.body.appendChild(dlg);
      const closeDlg = () => { dlg.close(); dlg.remove(); };
      dlg.querySelectorAll('.btn-close-gen').forEach((b) => b.addEventListener('click', closeDlg));

      const readParams = () => ({
        mapel: selectedMapel,
        kelas,
        fase: faseAktif,
        tahunPelajaran,
        semester: selectedSem,
        cakupan: dlg.querySelector('#gen-atp-scope').value,
        jumlahTpPerSemester: Number(dlg.querySelector('#gen-atp-count').value || 6),
        targetJpS1,
        targetJpS2,
        cpEntries: cpMatches,
        cpTambahan: dlg.querySelector('#gen-atp-cp-extra').value.trim(),
        daftarMateri: dlg.querySelector('#gen-atp-materi').value.trim(),
        dasarHukum: cpCatalog.dasarHukum
      });

      const showDlgErr = (msg) => {
        dlg.querySelector('#gen-atp-err').innerHTML = `<div class="notice-banner is-error" style="margin:0;">${escapeHtml(msg)}</div>`;
      };

      dlg.querySelector('#gen-atp-copy-prompt').addEventListener('click', async (ev) => {
        const promptText = buildAtpGenerationPrompt(readParams());
        try {
          await navigator.clipboard.writeText(promptText);
          ev.currentTarget.textContent = 'Prompt Disalin!';
          setTimeout(() => { ev.currentTarget.textContent = 'Salin Prompt ATP'; }, 2000);
        } catch {
          showDlgErr('Browser memblokir salin otomatis. Silakan beri izin clipboard atau gunakan tombol AI Langsung.');
        }
      });

      dlg.querySelector('#gen-atp-import-json').addEventListener('click', () => {
        const raw = dlg.querySelector('#gen-atp-web-json').value.trim();
        if (!raw) {
          showDlgErr('Tempel hasil JSON dari Gemini / ChatGPT Web terlebih dahulu.');
          return;
        }
        try {
          const parsed = parseGeneratedAtpResponse(raw, {
            tahunPelajaran,
            kelas,
            fase: faseAktif,
            mapel: selectedMapel,
            semester: selectedSem
          });
          if (!parsed.length) throw new Error('Tidak ada baris ATP yang terbaca dari JSON tersebut.');
          stagingRows = parsed;
          const s1 = stagingRows.filter(r => r.semester === 'I').length;
          const s2 = stagingRows.filter(r => r.semester === 'II').length;
          closeDlg();
          showBanner(`Berhasil memuat ${stagingRows.length} baris ATP dari AI Web (Sem I: ${s1}, Sem II: ${s2}) ke Pratinjau Staging.`, 'is-success');
          draw();
        } catch (err) {
          showDlgErr(`Format JSON belum valid: ${err.message}`);
        }
      });

      dlg.querySelector('#gen-atp-run-btn').addEventListener('click', async (ev) => {
        const btn = ev.currentTarget;
        btn.disabled = true;
        btn.textContent = 'Menyusun ATP dengan AI...';
        dlg.querySelector('#gen-atp-err').innerHTML = '';
        try {
          const res = await callAiApi('generateAtp', readParams());
          const records = res.data?.records || [];
          if (!records.length) throw new Error('AI belum menghasilkan baris ATP.');
          stagingRows = records;
          const s1 = stagingRows.filter(r => r.semester === 'I').length;
          const s2 = stagingRows.filter(r => r.semester === 'II').length;
          closeDlg();
          showBanner(`${res.message || 'ATP berhasil disusun AI'} (Sem I: ${s1}, Sem II: ${s2}).`, 'is-success');
          draw();
        } catch (err) {
          showDlgErr(err.message);
        } finally {
          btn.disabled = false;
          btn.textContent = 'Susun ATP dengan AI Sekarang';
        }
      });

      openModal(dlg);
    });

    host.querySelectorAll('.stg-sem-sel').forEach(sel => {
      sel.addEventListener('change', (e) => {
        const idx = Number(e.target.dataset.idx);
        if (stagingRows[idx]) {
          stagingRows[idx].semester = e.target.value === 'II' ? 'II' : 'I';
          draw();
        }
      });
    });

    host.querySelector('#atp-excel-input')?.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        const name = String(file.name || '').toLowerCase();
        let rows;
        if (name.endsWith('.docx')) {
          const parsedDoc = await extractDocxFromBuffer(await file.arrayBuffer());
          rows = parsedDoc.rows;
        } else {
          rows = await readExcelRowsForAtp(file);
        }
        const parsed = parseAtpExcelRows(rows, { tahunPelajaran, kelas, semester: selectedSem, mapel: selectedMapel });
        stagingRows = parsed;
        const s1 = stagingRows.filter(r => r.semester === 'I').length;
        const s2 = stagingRows.filter(r => r.semester === 'II').length;
        showBanner(`Berkas terbaca: ${stagingRows.length} baris (Sem I: ${s1}, Sem II: ${s2}) masuk Pratinjau Staging.`, 'is-success');
        draw();
      } catch (err) {
        showBanner(err.message, 'is-error');
      }
    });

    host.querySelector('#atp-ai-input')?.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      showBanner('Mengirim dokumen ke Gemini AI untuk ekstraksi ATP...', 'is-info');
      try {
        const name = String(file.name || '').toLowerCase();
        let res;
        if (name.endsWith('.docx')) {
          const parsedDoc = await extractDocxFromBuffer(await file.arrayBuffer());
          const textContent = parsedDoc.plainText;
          if (!textContent) throw new Error('Teks di dalam dokumen Word (.docx) kosong.');
          res = await callAiApi('extractAtp', { textContent, hints: { tahunPelajaran, kelas, semester: selectedSem, mapel: selectedMapel } });
        } else if (name.endsWith('.xlsx') || name.endsWith('.csv')) {
          const rows = await readExcelRowsForAtp(file);
          const textContent = rows.map(r => r.join('\t')).join('\n');
          res = await callAiApi('extractAtp', { textContent, hints: { tahunPelajaran, kelas, semester: selectedSem, mapel: selectedMapel } });
        } else if (name.endsWith('.txt')) {
          const textContent = await file.text();
          res = await callAiApi('extractAtp', { textContent, hints: { tahunPelajaran, kelas, semester: selectedSem, mapel: selectedMapel } });
        } else {
          const base64Data = await fileToBase64(file);
          res = await callAiApi('extractAtp', { base64Data, mimeType: file.type || 'application/pdf', hints: { tahunPelajaran, kelas, semester: selectedSem, mapel: selectedMapel } });
        }
        stagingRows = res.data?.records || [];
        const s1 = stagingRows.filter(r => r.semester === 'I').length;
        const s2 = stagingRows.filter(r => r.semester === 'II').length;
        showBanner(`AI mendeteksi ${stagingRows.length} baris ATP (Sem I: ${s1}, Sem II: ${s2}). Periksa lalu klik Setujui & Simpan.`, 'is-success');
        draw();
      } catch (err) {
        showBanner(err.message, 'is-error');
      }
    });

    host.querySelector('#btn-stg-kktp-ai')?.addEventListener('click', async (e) => {
      const emptyOnes = stagingRows.map((r, idx) => ({ r, idx })).filter(x => isKktpEmpty(x.r.kktp));
      if (emptyOnes.length === 0) {
        showBanner('Semua baris staging sudah memiliki KKTP.', 'is-success');
        return;
      }
      const btn = e.currentTarget;
      btn.disabled = true;
      btn.textContent = 'Menyusun draf KKTP AI...';
      try {
        const res = await callAiApi('draftKktp', {
          items: emptyOnes.slice(0, 15).map(x => ({
            kelas, fase: atpData?.fase || '', mapel: selectedMapel,
            tp: x.r.tp, materi: x.r.materi, subMateri: x.r.subMateri
          }))
        });
        const map = res.data?.kktpById || {};
        emptyOnes.slice(0, 15).forEach((x, i) => {
          if (map[i + 1]) stagingRows[x.idx].kktp = map[i + 1];
        });
        showBanner(res.message || 'Draf KKTP AI diterapkan ke staging.', 'is-success');
        draw();
      } catch (err) {
        showBanner(err.message, 'is-error');
      } finally {
        btn.disabled = false;
        btn.textContent = 'Buat Draf KKTP Kosong (AI)';
      }
    });

    host.querySelector('#btn-stg-cancel')?.addEventListener('click', () => {
      stagingRows = [];
      draw();
    });

    host.querySelector('#btn-stg-approve')?.addEventListener('click', async (e) => {
      const valid = stagingRows.filter(r => !(r.errors && r.errors.length));
      if (valid.length === 0) {
        showBanner('Tidak ada baris valid untuk disimpan.', 'is-error');
        return;
      }
      const btn = e.currentTarget;
      btn.disabled = true;
      btn.textContent = 'Menyimpan...';
      try {
        const res = await callApi('saveAtpBatch', {
          tahunPelajaran,
          semester: selectedSem,
          kelas,
          mapel: selectedMapel,
          items: valid
        });
        stagingRows = [];
        const bs = res?.bySemester || {};
        const detail = (bs.I || bs.II) ? ` (Sem I: ${bs.I || 0} TP, Sem II: ${bs.II || 0} TP)` : '';
        showBanner(`${valid.length} baris ATP berhasil disimpan ke Supabase${detail}.`, 'is-success');
        await loadAtp();
      } catch (err) {
        showBanner(err.message, 'is-error');
      } finally {
        btn.disabled = false;
        btn.textContent = 'Setujui & Simpan ke Master ATP';
      }
    });

    host.querySelector('#btn-atp-rebalance')?.addEventListener('click', async (e) => {
      const btn = e.currentTarget;
      btn.disabled = true;
      btn.textContent = 'Menyesuaikan...';
      try {
        const res = await callApi('rebalanceAtpJpFromJadwal', {
          tahunPelajaran,
          semester: selectedSem,
          kelas,
          mapel: selectedMapel
        });
        showBanner(`Alokasi JP ${res.adjusted} ATP disesuaikan menjadi tepat ${res.targetJp} JP mengikuti Jadwal Pelajaran.`, 'is-success');
        await loadAtp();
      } catch (err) {
        showBanner(err.message, 'is-error');
      } finally {
        btn.disabled = false;
        btn.textContent = 'Sesuaikan JP ATP ke Jadwal';
      }
    });

    host.querySelector('#btn-atp-copy-parallel')?.addEventListener('click', async (e) => {
      if (!parallelClasses.length) return;
      const dlgRes = await showConfirmDialog({
        title: 'Salin Data ATP dari Kelas Paralel',
        message: parallelClasses.length === 1
          ? `Salin Data ATP ${selectedMapel} (Semester I & II) dari ${parallelClasses[0]} ke ${kelas}?`
          : `Salin Data ATP ${selectedMapel} (Semester I & II) ke ${kelas}?`,
        selectOptions: parallelClasses.length > 1
          ? { label: 'Pilih Kelas Paralel Sumber', options: parallelClasses, defaultValue: parallelClasses[0] }
          : null,
        note: `Setelah disalin, Prota & Promes untuk ${kelas} akan otomatis terhitung mengikuti jadwal kelas ${kelas}.`,
        confirmText: 'Salin ATP',
        cancelText: 'Batal'
      });
      if (!dlgRes.confirmed) return;
      const srcKelas = parallelClasses.length > 1 ? dlgRes.selectedValue : parallelClasses[0];

      const btn = e.currentTarget;
      const origHtml = btn.innerHTML;
      btn.disabled = true;
      btn.textContent = 'Menyalin ATP...';
      try {
        const res = await callApi('copyAtpFromParallelClass', {
          tahunPelajaran,
          semester: selectedSem,
          sourceKelas: srcKelas,
          targetKelas: kelas,
          mapel: selectedMapel,
          includeBothSemesters: true
        });
        showBanner(
          `${res.copiedCount} baris ATP ${selectedMapel} (Semester ${(res.semestersCopied || []).join(' & ')}) berhasil disalin dari ${srcKelas} ke ${kelas}.`,
          'is-success'
        );
        await loadAtp();
      } catch (err) {
        showBanner(err.message || 'Gagal menyalin Data ATP dari kelas paralel.', 'is-error');
      } finally {
        btn.disabled = false;
        btn.innerHTML = origHtml;
      }
    });

    host.querySelector('#btn-atp-sync-tp')?.addEventListener('click', async (e) => {
      const btn = e.currentTarget;
      btn.disabled = true;
      btn.textContent = 'Menyinkronkan...';
      try {
        const res = await callApi('syncAtpToMasterTp', {
          tahunPelajaran,
          semester: selectedSem,
          kelas,
          mapel: selectedMapel
        });
        const dupInfo = res.duplicatesRemoved > 0
          ? ` (${res.duplicatesRemoved} baris TP ganda lama dibersihkan)`
          : (res.totalAtpRows > res.synced ? ` (diringkas dari ${res.totalAtpRows} baris submateri ATP)` : '');
        showBanner(`${res.synced} TP unik berhasil disinkronkan ke menu Penilaian & e-Rapor${dupInfo}. UUID dan bobot e-Rapor tetap aman.`, 'is-success');
      } catch (err) {
        showBanner(err.message, 'is-error');
      } finally {
        btn.disabled = false;
        btn.textContent = 'Sinkron ke Master TP Penilaian';
      }
    });

    const handlePrint = (mode) => {
      printAtpOrKktp({
        mode,
        tahunPelajaran,
        semester: selectedSem,
        kelas,
        fase: atpData?.fase || '',
        mapel: selectedMapel,
        items,
        audit,
        config,
        kepsek,
        guru: rosterMeta?.waliKelas || { nama: user?.nama || '.........................', nip: user?.nip || '-' }
      });
    };

    host.querySelector('#btn-atp-print')?.addEventListener('click', () => handlePrint('atp'));
    host.querySelector('#btn-kktp-print')?.addEventListener('click', () => handlePrint('kktp'));
  };

  loadAtp();
}
