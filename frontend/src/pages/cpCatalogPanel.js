import { callApi, getSession } from '../lib/api.js';
import { escapeHtml, iconSvg, openModal, showConfirmDialog } from '../lib/ui.js';
import { extractDocxFromBuffer } from '../../lib/docxParser.js';
import {
  CP_CATALOG_DECISION,
  getDefaultCpCatalog,
  normalizeCpCatalog,
  normalizeCpEntry,
  parseCpCatalogConfig
} from '../../lib/cpCatalog046.js';

const PRESET_MAPEL_CHOICES = [
  'Pendidikan Agama Islam',
  'Pendidikan Pancasila',
  'Bahasa Indonesia',
  'Matematika',
  'IPAS',
  'PJOK',
  'Seni Budaya',
  'Bahasa Inggris',
  'Koding dan Kecerdasan Artifisial',
  'Budaya Alam Minangkabau',
  "Pendidikan Al-Qur'an"
];

function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Gagal membaca berkas dokumen CP.'));
    reader.readAsDataURL(file);
  });
}

async function callAiExtractCp(payload) {
  const sess = getSession();
  let res;
  try {
    res = await fetch('/api/ai', {
      method: 'POST',
      mode: 'same-origin',
      redirect: 'error',
      cache: 'no-store',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'extractCp', token: sess?.token || '', ...payload }),
      signal: AbortSignal.timeout(62000)
    });
  } catch (err) {
    if (err?.name === 'TimeoutError' || /timed out|abort/i.test(String(err?.message || ''))) {
      throw new Error('Waktu tunggu layanan AI habis karena server Google Gemini sedang sibuk. Coba ulang 1-2 menit lagi.');
    }
    throw new Error('Gagal terhubung ke server AI. Periksa koneksi internet lalu coba lagi.');
  }
  const json = await res.json().catch(() => null);
  if (!json || json.ok !== true) {
    throw new Error(json?.error || 'Pemindaian CP oleh AI gagal diproses.');
  }
  return json;
}

export function renderCpCatalogPanel(container, { appState, showBanner }) {
  const cfg = appState?.bootstrap?.config || {};
  let catalog = parseCpCatalogConfig(cfg);
  let filterMapel = 'ALL';
  let filterFase = 'ALL';
  let searchQ = '';
  let dirty = false;
  let stagingScan = null; // { dasarHukum, entries: [...], model }

  const getMapelOptions = () => {
    const set = new Set(PRESET_MAPEL_CHOICES);
    (catalog.entries || []).forEach((e) => {
      if (e.mapel) set.add(e.mapel);
    });
    return [...set];
  };

  function draw() {
    const mapelOpts = getMapelOptions();
    const qLower = searchQ.trim().toLowerCase();
    const filtered = (catalog.entries || [])
      .map((item, idx) => ({ ...item, _idx: idx }))
      .filter((item) => {
        if (filterMapel !== 'ALL' && item.mapel !== filterMapel) return false;
        if (filterFase !== 'ALL' && item.fase !== filterFase) return false;
        if (qLower) {
          const hay = `${item.mapel} ${item.fase} ${item.elemen} ${item.cp}`.toLowerCase();
          if (!hay.includes(qLower)) return false;
        }
        return true;
      });

    const isCustom = Boolean(cfg.cp_catalog_json);

    container.innerHTML = `
      <div class="panel" style="margin-bottom:14px;">
        <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:12px;">
          <div>
            <h2 class="section-title" style="margin:0;">Katalog Capaian Pembelajaran (CP) Resmi Sekolah</h2>
            <p class="section-desc" style="margin:4px 0 0;">
              Acuan otomatis untuk <strong>Buat ATP dengan AI</strong> dan <strong>Modul Ajar</strong>. Anda dapat memperbarui CP kapan saja atau menambahkan CP PAI, BAM, dan Mulok lainnya.
            </p>
          </div>
          <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;">
            <span class="tag ${isCustom ? 'tag-info' : 'tag-ok'}">${isCustom ? 'Katalog Kustom Aktif' : 'Bawaan BSKAP 046/2025'}</span>
            ${dirty ? '<span class="tag tag-warn">Belum Disimpan</span>' : ''}
            <button type="button" id="cp-btn-add" class="btn btn-secondary btn-sm">+ Tambah CP</button>
            <button type="button" id="cp-btn-reset" class="btn btn-ghost btn-sm">Reset Bawaan 046/2025</button>
            <button type="button" id="cp-btn-save" class="btn btn-primary btn-sm">Simpan Katalog CP</button>
          </div>
        </div>

        <div class="split-2col" style="margin-top:14px;">
          <div class="field">
            <label for="cp-dasar-hukum">Dasar Hukum / Nomor SK CP Aktif</label>
            <input type="text" id="cp-dasar-hukum" value="${escapeHtml(catalog.dasarHukum || CP_CATALOG_DECISION)}" placeholder="Contoh: KepKa BSKAP No. 046/H/KR/2025">
          </div>
          <div class="field">
            <label>Ringkasan Isi Katalog</label>
            <div style="padding:10px 12px;border:1px solid var(--hairline);border-radius:var(--radius-md);background:var(--surface-1);font-size:0.875rem;">
              Total <strong>${(catalog.entries || []).length}</strong> entri CP ·
              Fase A: <strong>${(catalog.entries || []).filter(e => e.fase === 'A').length}</strong> ·
              Fase B: <strong>${(catalog.entries || []).filter(e => e.fase === 'B').length}</strong> ·
              Fase C: <strong>${(catalog.entries || []).filter(e => e.fase === 'C').length}</strong>
            </div>
          </div>
        </div>
      </div>

      <details class="panel" style="margin-bottom:14px;" ${stagingScan ? 'open' : ''}>
        <summary style="cursor:pointer;font-weight:700;color:var(--ink);display:flex;align-items:center;justify-content:space-between;gap:8px;list-style:none;">
          <span>Scan CP Terbaru dari PDF / Word / Gambar (AI)</span>
          <span class="tag tag-info">Klik untuk buka/tutup</span>
        </summary>
        <div style="margin-top:12px;padding-top:12px;border-top:1px solid var(--hairline);">
          <p class="section-desc" style="margin:0 0 12px;">
            Unggah dokumen resmi CP terbaru (<strong>PDF, Word .docx, atau Gambar JPG/PNG</strong>, maks. 4 MB) dari Kemendikdasmen, Kemenag (PAI), atau Dinas Pendidikan (BAM/Mulok). AI akan mengekstrak seluruh elemen CP per Fase A/B/C ke pratinjau sebelum digabung.
          </p>
          <div style="display:flex;flex-wrap:wrap;gap:10px;align-items:flex-end;">
            <div class="field" style="flex:1 1 240px;">
              <label for="cp-scan-file">Pilih Berkas Dokumen CP (PDF / .docx / Gambar)</label>
              <input type="file" id="cp-scan-file" accept=".pdf,.docx,.png,.jpg,.jpeg,.webp">
            </div>
            <div class="field" style="flex:1 1 200px;">
              <label for="cp-scan-mapel-hint">Petunjuk Mapel (Opsional)</label>
              <input type="text" id="cp-scan-mapel-hint" placeholder="Contoh: Pendidikan Agama Islam / BAM">
            </div>
            <button type="button" id="cp-btn-scan-ai" class="btn btn-primary btn-sm">
              ${iconSvg('upload')}
              <span>Scan CP dengan AI</span>
            </button>
          </div>

          ${stagingScan ? `
            <div style="margin-top:14px;padding:12px;border:1px solid var(--status-info-border);border-radius:var(--radius-md);background:var(--status-info-bg);">
              <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px;margin-bottom:10px;">
                <div>
                  <strong>Hasil Pindai AI (${escapeHtml(stagingScan.model || 'Gemini')}): ${stagingScan.entries.length} entri CP</strong>
                  <div style="font-size:0.8125rem;color:var(--ink-muted);">Dasar hukum terdeteksi: ${escapeHtml(stagingScan.dasarHukum || catalog.dasarHukum)}</div>
                </div>
                <div style="display:flex;flex-wrap:wrap;gap:8px;">
                  <button type="button" id="cp-stg-merge" class="btn btn-primary btn-sm">Gabung &amp; Perbarui Mapel Terkait</button>
                  <button type="button" id="cp-stg-replace" class="btn btn-secondary btn-sm">Ganti Seluruh Katalog</button>
                  <button type="button" id="cp-stg-cancel" class="btn btn-ghost btn-sm">Batal</button>
                </div>
              </div>
              <div class="table-wrapper" style="max-block-size:260px;overflow:auto;">
                <table class="data-table">
                  <thead>
                    <tr>
                      <th scope="col">Mata Pelajaran</th>
                      <th scope="col" style="width:72px;">Fase</th>
                      <th scope="col">Elemen</th>
                      <th scope="col">Rumusan CP</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${stagingScan.entries.map((e) => `
                      <tr>
                        <td><strong>${escapeHtml(e.mapel)}</strong></td>
                        <td class="mono">Fase ${escapeHtml(e.fase)}</td>
                        <td>${escapeHtml(e.elemen)}</td>
                        <td style="font-size:0.8125rem;">${escapeHtml(e.cp)}</td>
                      </tr>
                    `).join('')}
                  </tbody>
                </table>
              </div>
            </div>
          ` : ''}
        </div>
      </details>

      <div class="toolbar-row" style="margin-bottom:12px;">
        <div class="field" style="flex:1 1 200px;">
          <label for="cp-filter-mapel">Filter Mata Pelajaran</label>
          <select id="cp-filter-mapel">
            <option value="ALL" ${filterMapel === 'ALL' ? 'selected' : ''}>Semua Mata Pelajaran (${(catalog.entries || []).length})</option>
            ${mapelOpts.map((m) => {
              const cnt = (catalog.entries || []).filter(e => e.mapel === m).length;
              return `<option value="${escapeHtml(m)}" ${filterMapel === m ? 'selected' : ''}>${escapeHtml(m)} (${cnt})</option>`;
            }).join('')}
          </select>
        </div>
        <div class="field" style="flex:0 1 150px;">
          <label for="cp-filter-fase">Filter Fase</label>
          <select id="cp-filter-fase">
            <option value="ALL" ${filterFase === 'ALL' ? 'selected' : ''}>Semua Fase</option>
            <option value="A" ${filterFase === 'A' ? 'selected' : ''}>Fase A (Kelas 1-2)</option>
            <option value="B" ${filterFase === 'B' ? 'selected' : ''}>Fase B (Kelas 3-4)</option>
            <option value="C" ${filterFase === 'C' ? 'selected' : ''}>Fase C (Kelas 5-6)</option>
          </select>
        </div>
        <div class="field" style="flex:1 1 220px;">
          <label for="cp-filter-search">Cari Elemen atau Isi CP</label>
          <input type="search" id="cp-filter-search" value="${escapeHtml(searchQ)}" placeholder="Ketik kata kunci...">
        </div>
      </div>

      ${filtered.length === 0 ? `
        <div class="state-box">
          <div class="state-box-title">Belum ada entri CP untuk filter ini</div>
          <p class="state-box-desc">Klik <strong>+ Tambah CP</strong> untuk mengisi manual, atau buka panel <strong>Scan CP Terbaru dari PDF / Word (AI)</strong> di atas.</p>
        </div>
      ` : `
        <div tabindex="0" role="region" aria-label="Tabel Katalog Capaian Pembelajaran" class="table-wrapper">
          <table class="data-table">
            <thead>
              <tr>
                <th scope="col" class="sticky-corner" style="min-width:170px;">Mata Pelajaran</th>
                <th scope="col" style="width:82px;">Fase</th>
                <th scope="col" style="min-width:170px;">Elemen</th>
                <th scope="col" style="min-width:340px;">Rumusan Capaian Pembelajaran (CP)</th>
                <th scope="col" style="width:130px;">Aksi</th>
              </tr>
            </thead>
            <tbody>
              ${filtered.map((item) => `
                <tr>
                  <th scope="row" style="white-space:normal;">${escapeHtml(item.mapel)}</th>
                  <td class="mono"><span class="tag">Fase ${escapeHtml(item.fase)}</span></td>
                  <td><strong>${escapeHtml(item.elemen)}</strong></td>
                  <td style="font-size:0.84rem;line-height:1.5;white-space:normal;">${escapeHtml(item.cp)}</td>
                  <td>
                    <div style="display:flex;gap:6px;flex-wrap:wrap;">
                      <button type="button" class="btn btn-ghost btn-sm btn-cp-edit" data-idx="${item._idx}">Ubah</button>
                      <button type="button" class="btn btn-ghost btn-sm btn-cp-del" data-idx="${item._idx}" style="color:var(--status-err-fg);">Hapus</button>
                    </div>
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      `}
    `;

    bindEvents();
  }

  function openCpEntryModal(existingIdx = -1) {
    const existing = existingIdx >= 0 ? catalog.entries[existingIdx] : null;
    const mapelOpts = getMapelOptions();
    const dlg = document.createElement('dialog');
    dlg.className = 'carbon-dialog';
    dlg.style.maxWidth = '640px';
    dlg.innerHTML = `
      <div class="carbon-dialog-head">
        <h2>${existing ? 'Ubah Entri Capaian Pembelajaran' : 'Tambah Entri Capaian Pembelajaran'}</h2>
        <button type="button" class="btn btn-ghost btn-sm btn-x" aria-label="Tutup">${iconSvg('close')}</button>
      </div>
      <form id="cp-entry-form">
        <div class="carbon-dialog-body" style="display:flex;flex-direction:column;gap:12px;">
          <div class="split-2col">
            <div class="field">
              <label for="cp-m-mapel">Mata Pelajaran</label>
              <input type="text" id="cp-m-mapel" list="cp-mapel-datalist" required value="${escapeHtml(existing?.mapel || (filterMapel !== 'ALL' ? filterMapel : ''))}" placeholder="Contoh: Pendidikan Agama Islam">
              <datalist id="cp-mapel-datalist">
                ${mapelOpts.map(m => `<option value="${escapeHtml(m)}"></option>`).join('')}
              </datalist>
            </div>
            <div class="field">
              <label for="cp-m-fase">Fase</label>
              <select id="cp-m-fase" required>
                <option value="A" ${(existing?.fase || (filterFase !== 'ALL' ? filterFase : 'A')) === 'A' ? 'selected' : ''}>Fase A (Kelas 1 &amp; 2)</option>
                <option value="B" ${(existing?.fase || filterFase) === 'B' ? 'selected' : ''}>Fase B (Kelas 3 &amp; 4)</option>
                <option value="C" ${(existing?.fase || filterFase) === 'C' ? 'selected' : ''}>Fase C (Kelas 5 &amp; 6)</option>
              </select>
            </div>
          </div>
          <div class="field">
            <label for="cp-m-elemen">Elemen</label>
            <input type="text" id="cp-m-elemen" required value="${escapeHtml(existing?.elemen || '')}" placeholder="Contoh: Al-Qur'an dan Hadis / Akidah / Adat Minangkabau">
          </div>
          <div class="field">
            <label for="cp-m-cp">Rumusan Capaian Pembelajaran (CP)</label>
            <textarea id="cp-m-cp" rows="5" required placeholder="Tuliskan rumusan lengkap CP resmi untuk elemen ini...">${escapeHtml(existing?.cp || '')}</textarea>
          </div>
        </div>
        <div class="carbon-dialog-foot">
          <button type="button" class="btn btn-ghost btn-x">Batal</button>
          <button type="submit" class="btn btn-primary">Terapkan ke Daftar</button>
        </div>
      </form>
    `;
    document.body.appendChild(dlg);
    const close = () => { dlg.close(); dlg.remove(); };
    dlg.querySelectorAll('.btn-x').forEach((b) => b.addEventListener('click', close));
    dlg.querySelector('#cp-entry-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const clean = normalizeCpEntry({
        mapel: dlg.querySelector('#cp-m-mapel').value,
        fase: dlg.querySelector('#cp-m-fase').value,
        elemen: dlg.querySelector('#cp-m-elemen').value,
        cp: dlg.querySelector('#cp-m-cp').value
      });
      if (!clean) {
        showBanner('Mata Pelajaran, Fase, dan Rumusan CP wajib diisi.', 'is-error');
        return;
      }
      if (existingIdx >= 0) {
        catalog.entries[existingIdx] = clean;
      } else {
        catalog.entries.push(clean);
      }
      dirty = true;
      close();
      draw();
      showBanner('Entri CP diterapkan di draf. Klik "Simpan Katalog CP" agar tersimpan permanen.', 'is-info');
    });
    openModal(dlg);
  }

  function bindEvents() {
    container.querySelector('#cp-dasar-hukum')?.addEventListener('input', (e) => {
      catalog.dasarHukum = e.target.value;
      dirty = true;
    });
    container.querySelector('#cp-filter-mapel')?.addEventListener('change', (e) => {
      filterMapel = e.target.value;
      draw();
    });
    container.querySelector('#cp-filter-fase')?.addEventListener('change', (e) => {
      filterFase = e.target.value;
      draw();
    });
    container.querySelector('#cp-filter-search')?.addEventListener('input', (e) => {
      searchQ = e.target.value;
      draw();
    });

    container.querySelector('#cp-btn-add')?.addEventListener('click', () => openCpEntryModal(-1));

    container.querySelectorAll('.btn-cp-edit').forEach((btn) => {
      btn.addEventListener('click', () => openCpEntryModal(Number(btn.dataset.idx)));
    });

    container.querySelectorAll('.btn-cp-del').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const idx = Number(btn.dataset.idx);
        const item = catalog.entries[idx];
        if (!item) return;
        const ok = await showConfirmDialog({
          title: 'Hapus Entri CP',
          message: `Hapus CP "${item.mapel} - Fase ${item.fase} (${item.elemen})"?`,
          confirmText: 'Hapus',
          cancelText: 'Batal',
          danger: true
        });
        if (!ok.confirmed) return;
        catalog.entries.splice(idx, 1);
        dirty = true;
        draw();
      });
    });

    container.querySelector('#cp-btn-reset')?.addEventListener('click', async () => {
      const ok = await showConfirmDialog({
        title: 'Reset Katalog CP ke Bawaan',
        message: 'Kembalikan seluruh daftar CP ke bawaan KepKa BSKAP No. 046/H/KR/2025?',
        note: 'Jangan lupa klik "Simpan Katalog CP" setelah reset jika ingin menerapkannya ke server.',
        confirmText: 'Reset ke Bawaan',
        cancelText: 'Batal'
      });
      if (!ok.confirmed) return;
      catalog = getDefaultCpCatalog();
      stagingScan = null;
      dirty = true;
      draw();
      showBanner('Katalog CP dikembalikan ke bawaan BSKAP 046/2025. Klik "Simpan Katalog CP" untuk menyimpan.', 'is-info');
    });

    container.querySelector('#cp-btn-save')?.addEventListener('click', async (e) => {
      const btn = e.currentTarget;
      btn.disabled = true;
      btn.textContent = 'Menyimpan...';
      try {
        const normalized = normalizeCpCatalog({
          ...catalog,
          updatedAt: new Date().toISOString()
        });
        const jsonStr = JSON.stringify(normalized);
        await callApi('saveConfigBatch', {
          items: [{ key: 'cp_catalog_json', value: jsonStr }]
        });
        if (appState?.bootstrap?.config) {
          appState.bootstrap.config.cp_catalog_json = jsonStr;
        }
        catalog = normalized;
        dirty = false;
        showBanner(`Katalog CP (${catalog.entries.length} entri) berhasil disimpan dan langsung aktif di ATP & Modul Ajar.`, 'is-success');
        draw();
      } catch (err) {
        showBanner(err.message, 'is-error');
      } finally {
        btn.disabled = false;
        btn.textContent = 'Simpan Katalog CP';
      }
    });

    container.querySelector('#cp-btn-scan-ai')?.addEventListener('click', async (e) => {
      const fileInput = container.querySelector('#cp-scan-file');
      const mapelHint = String(container.querySelector('#cp-scan-mapel-hint')?.value || '').trim();
      const file = fileInput?.files?.[0];
      if (!file) {
        showBanner('Pilih berkas PDF, Word (.docx), atau Gambar CP terlebih dahulu.', 'is-error');
        return;
      }
      if (file.size > 4 * 1024 * 1024) {
        showBanner('Ukuran berkas melebihi 4 MB. Kompres PDF atau pecah per mapel terlebih dahulu.', 'is-error');
        return;
      }

      const btn = e.currentTarget;
      const origHtml = btn.innerHTML;
      btn.disabled = true;
      btn.innerHTML = '<span>Memindai dokumen CP dengan AI...</span>';
      try {
        const lower = file.name.toLowerCase();
        let payload = { mapelHint };
        if (lower.endsWith('.docx')) {
          const parsedDocx = await extractDocxFromBuffer(await file.arrayBuffer());
          const lines = (parsedDocx.rows || []).map(r => r.filter(Boolean).join(' | ')).filter(Boolean);
          const textBody = [parsedDocx.text || '', lines.join('\n')].filter(Boolean).join('\n\n').slice(0, 58000);
          if (!textBody.trim()) throw new Error('Teks dokumen Word tidak dapat dibaca.');
          payload.textContent = textBody;
        } else {
          payload.base64Data = await fileToBase64(file);
          payload.mimeType = file.type || (lower.endsWith('.pdf') ? 'application/pdf' : 'image/png');
        }

        const res = await callAiExtractCp(payload);
        const rawEntries = res.data?.entries || [];
        if (rawEntries.length === 0) {
          throw new Error('AI tidak menemukan rumusan CP yang valid pada berkas tersebut.');
        }
        stagingScan = {
          dasarHukum: res.data?.dasarHukum || catalog.dasarHukum,
          entries: rawEntries,
          model: res.data?.model || 'Gemini'
        };
        showBanner(res.message || `Berhasil memindai ${rawEntries.length} entri CP.`, 'is-success');
        draw();
      } catch (err) {
        showBanner(err.message, 'is-error');
      } finally {
        btn.disabled = false;
        btn.innerHTML = origHtml;
      }
    });

    container.querySelector('#cp-stg-cancel')?.addEventListener('click', () => {
      stagingScan = null;
      draw();
    });

    container.querySelector('#cp-stg-merge')?.addEventListener('click', () => {
      if (!stagingScan) return;
      const incomingPairs = new Set(stagingScan.entries.map(e => `${e.mapel.toLowerCase()}|${e.fase}`));
      const kept = (catalog.entries || []).filter(e => !incomingPairs.has(`${e.mapel.toLowerCase()}|${e.fase}`));
      catalog = normalizeCpCatalog({
        dasarHukum: stagingScan.dasarHukum || catalog.dasarHukum,
        entries: [...kept, ...stagingScan.entries]
      });
      stagingScan = null;
      dirty = true;
      showBanner('Hasil pindai AI digabungkan ke Katalog CP. Klik "Simpan Katalog CP" untuk menyimpan ke server.', 'is-info');
      draw();
    });

    container.querySelector('#cp-stg-replace')?.addEventListener('click', () => {
      if (!stagingScan) return;
      catalog = normalizeCpCatalog({
        dasarHukum: stagingScan.dasarHukum || catalog.dasarHukum,
        entries: stagingScan.entries
      });
      stagingScan = null;
      dirty = true;
      showBanner('Seluruh Katalog CP diganti dengan hasil pindai AI. Klik "Simpan Katalog CP" untuk menyimpan.', 'is-info');
      draw();
    });
  }

  draw();
}
