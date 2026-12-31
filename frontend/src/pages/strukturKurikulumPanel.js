import { callApi, getSession } from '../lib/api.js';
import { escapeHtml } from '../lib/ui.js';
import { extractDocxFromBuffer } from '../../lib/docxParser.js';
import {
  DEFAULT_STRUKTUR_KURIKULUM_SD,
  parseStrukturKurikulumConfig,
  normalizeStrukturKurikulum
} from '../../lib/strukturKurikulumEngine.js';

function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Gagal membaca berkas unggahan.'));
    reader.onload = () => {
      const s = String(reader.result || '');
      const idx = s.indexOf(',');
      resolve(idx >= 0 ? s.slice(idx + 1) : s);
    };
    reader.readAsDataURL(file);
  });
}

function buildMatrixRowsFromStruktur(struktur) {
  const rowMap = new Map();
  for (let k = 1; k <= 6; k++) {
    const kStr = String(k);
    const list = struktur.tingkat?.[kStr]?.mapel || [];
    for (const item of list) {
      const key = `${item.mapel.toLowerCase()}`;
      if (!rowMap.has(key)) {
        rowMap.set(key, {
          mapel: item.mapel,
          kategori: item.kategori || 'WAJIB',
          jpByKelas: { '1': 0, '2': 0, '3': 0, '4': 0, '5': 0, '6': 0 }
        });
      }
      rowMap.get(key).jpByKelas[kStr] = Number(item.jp || 0);
    }
  }
  return Array.from(rowMap.values());
}

function buildStrukturFromMatrix(meta, matrixRows, koByKelas) {
  const tingkat = {};
  for (let k = 1; k <= 6; k++) {
    const kStr = String(k);
    const mapel = [];
    let sumIn = 0;
    for (const r of matrixRows) {
      const nama = String(r.mapel || '').trim();
      const jp = Math.max(0, Math.min(20, Math.round(Number(r.jpByKelas?.[kStr] || 0))));
      if (nama && jp > 0) {
        mapel.push({ mapel: nama, kategori: r.kategori || 'WAJIB', jp });
        sumIn += jp;
      }
    }
    tingkat[kStr] = {
      totalIN: sumIn,
      totalKO: Math.max(0, Math.min(20, Math.round(Number(koByKelas?.[kStr] || 0)))),
      mapel
    };
  }
  return normalizeStrukturKurikulum({
    ...meta,
    tingkat
  });
}

export function renderStrukturKurikulumPanel(panelSlot, { appState, showBanner }) {
  const cfg = appState.bootstrap?.config || {};
  let current = parseStrukturKurikulumConfig(cfg.struktur_kurikulum_json);
  let meta = {
    namaDokumen: current.namaDokumen,
    nomorSurat: current.nomorSurat,
    tahunBerlaku: current.tahunBerlaku,
    durasiJpMenit: current.durasiJpMenit,
    catatan: current.catatan
  };
  let matrixRows = buildMatrixRowsFromStruktur(current);
  let koByKelas = {
    '1': current.tingkat['1'].totalKO,
    '2': current.tingkat['2'].totalKO,
    '3': current.tingkat['3'].totalKO,
    '4': current.tingkat['4'].totalKO,
    '5': current.tingkat['5'].totalKO,
    '6': current.tingkat['6'].totalKO
  };
  let selectedKelasFilter = 'ALL';
  let aiStatusMsg = '';
  let aiStatusKind = 'is-info';

  function computeTotalsIn() {
    const totals = { '1': 0, '2': 0, '3': 0, '4': 0, '5': 0, '6': 0 };
    for (const r of matrixRows) {
      for (let k = 1; k <= 6; k++) {
        totals[String(k)] += Math.max(0, Math.round(Number(r.jpByKelas[String(k)] || 0)));
      }
    }
    return totals;
  }

  function draw() {
    const totalsIn = computeTotalsIn();
    const visibleGrades = selectedKelasFilter === 'ALL'
      ? [1, 2, 3, 4, 5, 6]
      : [Number(selectedKelasFilter)];
    panelSlot.innerHTML = `
      <div class="panel" style="margin-bottom:16px;">
        <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:flex-start;gap:12px;">
          <div>
            <h2 class="section-title">Upload Juknis / Surat Struktur Kurikulum (Pindai AI)</h2>
            <p class="section-desc">
              Unggah surat Permendikdasmen, Permendikbudristek, atau Juknis Dinas Pendidikan (format <strong>PDF</strong>, <strong>Word .docx</strong>, atau <strong>Gambar JPG/PNG</strong>, maks. 4 MB).
              Gemini AI akan membaca tabel beban belajar Kelas 1 s.d. 6 agar otomatis menjadi acuan validasi di menu <strong>Jadwal 6 Hari</strong>.
            </p>
          </div>
          <span class="tag-pill ${current.isCustom ? 'is-blue' : 'is-green'}">
            ${current.isCustom ? 'Acuan Kustom Sekolah Aktif' : 'Standar Bawaan SD Aktif'}
          </span>
        </div>

        <div class="toolbar-row" style="margin-top:12px;align-items:flex-end;gap:10px;">
          <div class="field" style="flex:2 1 280px;">
            <label for="sk-upload-file">Pilih Berkas Juknis / Surat Struktur Kurikulum</label>
            <input type="file" id="sk-upload-file" accept=".pdf,.docx,.png,.jpg,.jpeg,.webp,.txt">
          </div>
          <button type="button" id="sk-btn-scan-ai" class="btn btn-primary btn-sm">
            Pindai Surat dengan AI
          </button>
          <button type="button" id="sk-btn-reset-default" class="btn btn-ghost btn-sm">
            Muat Standar Bawaan SD
          </button>
        </div>

        <div id="sk-ai-status" aria-live="polite" style="margin-top:10px;">
          ${aiStatusMsg ? `<div class="notice-banner ${aiStatusKind}"><div>${escapeHtml(aiStatusMsg)}</div></div>` : ''}
        </div>
      </div>

      <div class="panel" style="margin-bottom:16px;">
        <h3 class="section-title" style="margin-bottom:10px;">Identitas Dasar Hukum Kurikulum</h3>
        <div class="toolbar-row" style="gap:12px;">
          <div class="field" style="flex:2 1 260px;">
            <label for="sk-nama-dok">Nama Dokumen / Juknis</label>
            <input type="text" id="sk-nama-dok" value="${escapeHtml(meta.namaDokumen)}">
          </div>
          <div class="field" style="flex:2 1 220px;">
            <label for="sk-nomor-surat">Nomor Surat / Peraturan</label>
            <input type="text" id="sk-nomor-surat" value="${escapeHtml(meta.nomorSurat)}">
          </div>
          <div class="field" style="max-width:140px;">
            <label for="sk-tahun">Tahun Berlaku</label>
            <input type="text" id="sk-tahun" value="${escapeHtml(meta.tahunBerlaku)}">
          </div>
          <div class="field" style="max-width:130px;">
            <label for="sk-durasi">Menit / JP</label>
            <input type="number" id="sk-durasi" min="20" max="60" value="${meta.durasiJpMenit}">
          </div>
        </div>
      </div>

      <div class="panel">
        <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px;margin-bottom:12px;">
          <div>
            <h3 class="section-title">Matriks Acuan Beban Belajar (JP / Minggu) Kelas 1 s.d. 6</h3>
            <p class="section-desc">Isi angka <code>0</code> jika mata pelajaran tidak berlaku pada tingkat kelas tersebut (misal IPAS &amp; B. Inggris di Kelas 1-2, atau KKA di Kelas 1-4).</p>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
            <label for="sk-filter-kelas" class="sr-only">Filter Kelas</label>
            <select id="sk-filter-kelas" style="min-width:155px;height:36px;">
              <option value="ALL" ${selectedKelasFilter === 'ALL' ? 'selected' : ''}>Semua Kelas (1-6)</option>
              ${[1, 2, 3, 4, 5, 6].map(k => `<option value="${k}" ${selectedKelasFilter === String(k) ? 'selected' : ''}>Kelas ${k}</option>`).join('')}
            </select>
            <button type="button" id="sk-btn-add-row" class="btn btn-secondary btn-sm">+ Tambah Mapel</button>
            <button type="button" id="sk-btn-save" class="btn btn-primary btn-sm">Simpan Acuan Kurikulum</button>
          </div>
        </div>

        <div tabindex="0" role="region" aria-label="Tabel Matriks Struktur Kurikulum SD" class="table-wrapper">
          <table class="data-table">
            <thead>
              <tr>
                <th scope="col" style="min-width:200px;">Mata Pelajaran</th>
                <th scope="col" style="width:120px;">Kategori</th>
                ${visibleGrades.map(k => `<th scope="col" style="text-align:center;width:${visibleGrades.length === 1 ? '110px' : '68px'};">Kls ${k}</th>`).join('')}
                <th scope="col" style="width:68px;text-align:center;">Hapus</th>
              </tr>
            </thead>
            <tbody>
              ${matrixRows.map((row, idx) => `
                <tr>
                  <td>
                    <input type="text" class="sk-inp-mapel" data-idx="${idx}" value="${escapeHtml(row.mapel)}" style="width:100%;min-width:170px;">
                  </td>
                  <td>
                    <select class="sk-sel-kat" data-idx="${idx}" style="width:100%;">
                      <option value="WAJIB" ${row.kategori === 'WAJIB' ? 'selected' : ''}>WAJIB</option>
                      <option value="PILIHAN" ${row.kategori === 'PILIHAN' ? 'selected' : ''}>PILIHAN</option>
                      <option value="MULOK" ${row.kategori === 'MULOK' ? 'selected' : ''}>MULOK</option>
                    </select>
                  </td>
                  ${visibleGrades.map(k => `
                    <td style="text-align:center;">
                      <input
                        type="number"
                        min="0"
                        max="20"
                        class="score-grid-input sk-inp-jp"
                        data-idx="${idx}"
                        data-kls="${k}"
                        value="${row.jpByKelas[String(k)] ?? 0}"
                        aria-label="JP ${escapeHtml(row.mapel)} Kelas ${k}"
                      >
                    </td>
                  `).join('')}
                  <td style="text-align:center;">
                    <button type="button" class="btn btn-ghost btn-sm sk-btn-del" data-idx="${idx}" aria-label="Hapus baris ${escapeHtml(row.mapel)}">&times;</button>
                  </td>
                </tr>
              `).join('')}
            </tbody>
            <tfoot>
              <tr style="font-weight:700;background:var(--surface-subtle);">
                <td colspan="2">Total JP Intrakurikuler (IN) / Minggu</td>
                ${visibleGrades.map(k => `<td class="mono" style="text-align:center;" id="sk-tot-in-${k}">${totalsIn[String(k)]}</td>`).join('')}
                <td></td>
              </tr>
              <tr style="font-weight:600;">
                <td colspan="2">JP Kokurikuler (Ko / P5) / Minggu</td>
                ${visibleGrades.map(k => `
                  <td style="text-align:center;">
                    <input
                      type="number"
                      min="0"
                      max="20"
                      class="score-grid-input sk-inp-ko"
                      data-kls="${k}"
                      value="${koByKelas[String(k)] ?? 0}"
                      aria-label="JP Kokurikuler Kelas ${k}"
                    >
                  </td>
                `).join('')}
                <td></td>
              </tr>
              <tr style="font-weight:700;background:var(--surface-subtle);">
                <td colspan="2">Total Keseluruhan (IN + Ko) / Minggu</td>
                ${visibleGrades.map(k => `<td class="mono" style="text-align:center;" id="sk-tot-all-${k}">${totalsIn[String(k)] + Number(koByKelas[String(k)] || 0)}</td>`).join('')}
                <td></td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
    `;

    panelSlot.querySelector('#sk-filter-kelas')?.addEventListener('change', (e) => {
      selectedKelasFilter = e.target.value;
      draw();
    });

    // Bind metadata inputs
    panelSlot.querySelector('#sk-nama-dok')?.addEventListener('input', (e) => { meta.namaDokumen = e.target.value; });
    panelSlot.querySelector('#sk-nomor-surat')?.addEventListener('input', (e) => { meta.nomorSurat = e.target.value; });
    panelSlot.querySelector('#sk-tahun')?.addEventListener('input', (e) => { meta.tahunBerlaku = e.target.value; });
    panelSlot.querySelector('#sk-durasi')?.addEventListener('input', (e) => {
      meta.durasiJpMenit = Math.max(20, Math.min(60, Number(e.target.value) || 35));
    });

    // Bind table inputs
    const refreshTotalsDom = () => {
      const tIn = computeTotalsIn();
      for (let k = 1; k <= 6; k++) {
        const kStr = String(k);
        const elIn = panelSlot.querySelector(`#sk-tot-in-${k}`);
        const elAll = panelSlot.querySelector(`#sk-tot-all-${k}`);
        if (elIn) elIn.textContent = String(tIn[kStr]);
        if (elAll) elAll.textContent = String(tIn[kStr] + Number(koByKelas[kStr] || 0));
      }
    };

    panelSlot.querySelectorAll('.sk-inp-mapel').forEach((inp) => {
      inp.addEventListener('input', () => {
        const idx = Number(inp.dataset.idx);
        if (matrixRows[idx]) matrixRows[idx].mapel = inp.value;
      });
    });

    panelSlot.querySelectorAll('.sk-sel-kat').forEach((sel) => {
      sel.addEventListener('change', () => {
        const idx = Number(sel.dataset.idx);
        if (matrixRows[idx]) matrixRows[idx].kategori = sel.value;
      });
    });

    panelSlot.querySelectorAll('.sk-inp-jp').forEach((inp) => {
      inp.addEventListener('input', () => {
        const idx = Number(inp.dataset.idx);
        const kls = String(inp.dataset.kls);
        if (matrixRows[idx]) {
          matrixRows[idx].jpByKelas[kls] = Math.max(0, Math.min(20, Math.round(Number(inp.value) || 0)));
          refreshTotalsDom();
        }
      });
    });

    panelSlot.querySelectorAll('.sk-inp-ko').forEach((inp) => {
      inp.addEventListener('input', () => {
        const kls = String(inp.dataset.kls);
        koByKelas[kls] = Math.max(0, Math.min(20, Math.round(Number(inp.value) || 0)));
        refreshTotalsDom();
      });
    });

    panelSlot.querySelectorAll('.sk-btn-del').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.idx);
        matrixRows.splice(idx, 1);
        draw();
      });
    });

    panelSlot.querySelector('#sk-btn-add-row')?.addEventListener('click', () => {
      matrixRows.push({
        mapel: '',
        kategori: 'MULOK',
        jpByKelas: { '1': 0, '2': 0, '3': 0, '4': 0, '5': 0, '6': 0 }
      });
      draw();
    });

    panelSlot.querySelector('#sk-btn-reset-default')?.addEventListener('click', () => {
      if (!window.confirm('Muat ulang tabel dengan Standar Bawaan SD (Permendikbudristek 12/2024 & KKA 13/2025)?')) return;
      current = parseStrukturKurikulumConfig('');
      meta = {
        namaDokumen: current.namaDokumen,
        nomorSurat: current.nomorSurat,
        tahunBerlaku: current.tahunBerlaku,
        durasiJpMenit: current.durasiJpMenit,
        catatan: current.catatan
      };
      matrixRows = buildMatrixRowsFromStruktur(current);
      koByKelas = {
        '1': current.tingkat['1'].totalKO,
        '2': current.tingkat['2'].totalKO,
        '3': current.tingkat['3'].totalKO,
        '4': current.tingkat['4'].totalKO,
        '5': current.tingkat['5'].totalKO,
        '6': current.tingkat['6'].totalKO
      };
      aiStatusMsg = 'Standar bawaan SD dimuat ke editor. Klik "Simpan Acuan Kurikulum" untuk menerapkannya.';
      aiStatusKind = 'is-info';
      draw();
    });

    panelSlot.querySelector('#sk-btn-scan-ai')?.addEventListener('click', async () => {
      const fileInput = panelSlot.querySelector('#sk-upload-file');
      const file = fileInput?.files?.[0];
      if (!file) {
        aiStatusMsg = 'Pilih terlebih dahulu berkas Juknis/Surat (PDF, Word .docx, atau Gambar) sebelum memindai.';
        aiStatusKind = 'is-warning';
        draw();
        return;
      }
      if (file.size > 4 * 1024 * 1024) {
        aiStatusMsg = 'Ukuran berkas melebihi 4 MB. Kompres PDF/gambar atau unggah halaman tabel struktur kurikulumnya saja.';
        aiStatusKind = 'is-error';
        draw();
        return;
      }

      const scanBtn = panelSlot.querySelector('#sk-btn-scan-ai');
      const statusSlot = panelSlot.querySelector('#sk-ai-status');
      scanBtn.disabled = true;
      scanBtn.setAttribute('aria-busy', 'true');
      scanBtn.textContent = 'Memindai dengan AI...';
      if (statusSlot) {
        statusSlot.innerHTML = '<div class="state-box" aria-busy="true"><div class="state-box-title">Gemini AI sedang membaca tabel Struktur Kurikulum dari surat...</div></div>';
      }

      try {
        const payload = {
          action: 'extractStrukturKurikulum',
          token: getSession()?.token,
          tahunPelajaran: cfg.tahun_pelajaran || '2026/2027'
        };

        const lowerName = file.name.toLowerCase();
        if (lowerName.endsWith('.docx')) {
          const buf = await file.arrayBuffer();
          const parsedDocx = await extractDocxFromBuffer(buf);
          const tableLines = (parsedDocx.tables || []).map(tbl => tbl.map(row => row.join(' | ')).join('\n')).join('\n\n');
          const paraLines = (parsedDocx.paragraphs || []).join('\n');
          payload.textContent = `${paraLines}\n\n${tableLines}`.trim();
        } else if (lowerName.endsWith('.txt')) {
          payload.textContent = await file.text();
        } else {
          payload.base64Data = await fileToBase64(file);
          payload.mimeType = file.type || (lowerName.endsWith('.pdf') ? 'application/pdf' : 'image/jpeg');
        }

        const resp = await fetch('/api/ai', {
          method: 'POST',
          mode: 'same-origin',
          redirect: 'error',
          cache: 'no-store',
          headers: { 'Content-Type': 'application/json' },
          signal: AbortSignal.timeout(65000),
          body: JSON.stringify(payload)
        });
        const json = await resp.json();
        if (!json.ok) throw new Error(json.error || 'Gagal memindai berkas dengan AI.');

        const extracted = json.data?.struktur;
        if (!extracted || !extracted.tingkat) {
          throw new Error('AI belum menemukan tabel Struktur Kurikulum SD pada berkas ini.');
        }

        current = { ...extracted, isCustom: true };
        meta = {
          namaDokumen: current.namaDokumen,
          nomorSurat: current.nomorSurat,
          tahunBerlaku: current.tahunBerlaku,
          durasiJpMenit: current.durasiJpMenit,
          catatan: current.catatan
        };
        matrixRows = buildMatrixRowsFromStruktur(current);
        koByKelas = {
          '1': current.tingkat['1'].totalKO,
          '2': current.tingkat['2'].totalKO,
          '3': current.tingkat['3'].totalKO,
          '4': current.tingkat['4'].totalKO,
          '5': current.tingkat['5'].totalKO,
          '6': current.tingkat['6'].totalKO
        };
        aiStatusMsg = json.message || 'Struktur Kurikulum selesai dipindai. Periksa angka pada tabel lalu klik "Simpan Acuan Kurikulum".';
        aiStatusKind = 'is-success';
        draw();
      } catch (err) {
        aiStatusMsg = err.message || 'Gagal memindai berkas Juknis dengan AI.';
        aiStatusKind = 'is-error';
        draw();
      }
    });

    panelSlot.querySelector('#sk-btn-save')?.addEventListener('click', async (e) => {
      const btn = e.currentTarget;
      btn.disabled = true;
      btn.textContent = 'Menyimpan...';
      try {
        const finalObj = buildStrukturFromMatrix(meta, matrixRows, koByKelas);
        const jsonStr = JSON.stringify(finalObj);
        const updatedCfg = await callApi('saveConfigBatch', {
          updates: [
            {
              key: 'struktur_kurikulum_json',
              value: jsonStr,
              keterangan: 'Acuan Struktur Kurikulum SD (JP/minggu Kelas 1-6) untuk validasi Jadwal Pelajaran'
            }
          ]
        });
        if (appState.bootstrap) {
          appState.bootstrap.config = { ...(appState.bootstrap.config || {}), ...(updatedCfg || {}), struktur_kurikulum_json: jsonStr };
        }
        current = { ...finalObj, isCustom: true };
        aiStatusMsg = 'Acuan Struktur Kurikulum berhasil disimpan dan langsung aktif di menu Jadwal 6 Hari seluruh kelas.';
        aiStatusKind = 'is-success';
        showBanner('Acuan Struktur Kurikulum SD berhasil disimpan.', 'is-success');
        draw();
      } catch (err) {
        showBanner(err.message || 'Gagal menyimpan Struktur Kurikulum.', 'is-error');
      } finally {
        btn.disabled = false;
        btn.textContent = 'Simpan Acuan Kurikulum';
      }
    });
  }

  draw();
}
