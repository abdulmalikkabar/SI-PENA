import { callApi, getSession } from '../lib/api.js';
import { escapeHtml, iconSvg, announcePolite, showConfirmDialog } from '../lib/ui.js';
import { triggerExcelDownload } from '../lib/eraporExcel.js';
import { mapelRekap } from '../../lib/rekapMapel.js';
import {
  ringkasProfilNilaiSiswa,
  buildCatatanWaliLokal,
  terapkanHasilCatatanAi
} from '../../lib/catatanWaliEngine.js';
import { printCatatanWaliSemester } from '../print/penilaianPrint.js';

function legacyCopyText(text) {
  const prev = document.activeElement;
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.setAttribute('readonly', '');
  ta.style.cssText = 'position:fixed;inset-block-start:0;opacity:0;';
  document.body.appendChild(ta);
  ta.select();
  try {
    return document.execCommand('copy');
  } finally {
    ta.remove();
    prev?.focus?.({ preventScroll: true });
  }
}

async function copyToClipboard(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return legacyCopyText(text);
  }
}

function canEditCatatanWali(user, kelas) {
  if (!user) return false;
  if (user.role === 'ADMIN') return true;
  if (user.role === 'WALI') {
    return user.waliKelasOf === kelas || (user.kelasList || []).includes(kelas);
  }
  return false;
}

function kategoriBadge(kategori, rataRata) {
  if (rataRata === null || rataRata === undefined) {
    return '<span class="tag-pill">Belum ada nilai</span>';
  }
  if (kategori === 'SANGAT_BAIK') {
    return `<span class="tag-pill is-green">Rerata ${rataRata} (Sangat Baik)</span>`;
  }
  if (kategori === 'BAIK') {
    return `<span class="tag-pill is-blue">Rerata ${rataRata} (Baik)</span>`;
  }
  if (kategori === 'CUKUP') {
    return `<span class="tag-pill is-amber">Rerata ${rataRata} (Cukup)</span>`;
  }
  return `<span class="tag-pill is-red">Rerata ${rataRata} (Perlu Bimbingan)</span>`;
}

export function renderCatatanWaliErapor(host, ctx) {
  const {
    kelasList,
    mapelMeta,
    tp,
    sem,
    user,
    cfg,
    kepsek,
    onKelasChange
  } = ctx;

  let selectedKelas = ctx.selectedKelas || kelasList[0];
  let selectedGaya = 'standar';
  let rows = [];
  let ekskulItemsMap = {};
  let isDirty = false;
  let requestId = 0;

  host.innerHTML = `
    <div id="cw-banner-slot" aria-live="polite"></div>

    <div class="toolbar-row" style="align-items:flex-end;gap:12px;">
      <div class="field" style="max-width:220px;">
        <label for="cw-kelas-sel">Rombel / Kelas</label>
        <select id="cw-kelas-sel">
          ${kelasList.map(k => `<option value="${escapeHtml(k)}" ${k === selectedKelas ? 'selected' : ''}>${escapeHtml(k)}</option>`).join('')}
        </select>
      </div>
      <div class="field" style="max-width:260px;">
        <label for="cw-gaya-sel">Gaya Bahasa Catatan</label>
        <select id="cw-gaya-sel">
          <option value="standar">Standar e-Rapor (Seimbang)</option>
          <option value="apresiatif">Apresiatif &amp; Memotivasi</option>
          <option value="pendampingan">Fokus Pendampingan Belajar</option>
        </select>
      </div>
      <div id="cw-action-bar" style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;"></div>
    </div>

    <div class="notice-banner" style="margin-top:14px;">
      <div>
        <strong>Catatan Wali Kelas Semester ${escapeHtml(sem)} (${escapeHtml(tp)}):</strong>
        AI menyusun catatan otomatis berdasarkan capaian nilai akhir semester tiap siswa pada seluruh mata pelajaran tanpa mengirim nama atau NISN siswa ke layanan AI. Periksa dan simpan sebelum disalin ke e-Rapor.
      </div>
    </div>

    <div id="cw-summary-slot" style="margin-top:12px;"></div>
    <div id="cw-table-slot" style="margin-top:12px;">
      <div class="state-box" aria-busy="true">
        <div class="state-box-title">Menghimpun nilai akhir semester dan catatan wali kelas...</div>
      </div>
    </div>
  `;

  const bannerSlot = host.querySelector('#cw-banner-slot');
  const kelasSel = host.querySelector('#cw-kelas-sel');
  const gayaSel = host.querySelector('#cw-gaya-sel');
  const actionBar = host.querySelector('#cw-action-bar');
  const summarySlot = host.querySelector('#cw-summary-slot');
  const tableSlot = host.querySelector('#cw-table-slot');

  function showNotice(msg, kind = 'is-success') {
    bannerSlot.innerHTML = msg
      ? `<div class="notice-banner ${kind}" style="margin-bottom:12px;">${escapeHtml(msg)}</div>`
      : '';
    if (msg) announcePolite(msg);
  }

  function updateSummary() {
    const total = rows.length;
    const terisi = rows.filter(r => r.catatanWali.trim().length > 0).length;
    const bernilai = rows.filter(r => r.profil.jumlahMapelTerisi > 0).length;
    summarySlot.innerHTML = `
      <div class="summary-strip" aria-label="Ringkasan Catatan Wali Kelas">
        <div class="summary-cell">
          <div class="summary-label">Total Peserta Didik</div>
          <div class="summary-value">${total}</div>
          <div class="summary-note">${bernilai} siswa sudah memiliki nilai semester</div>
        </div>
        <div class="summary-cell">
          <div class="summary-label">Catatan Terisi</div>
          <div class="summary-value">${terisi} / ${total}</div>
          <div class="summary-note">${isDirty ? 'Ada perubahan belum disimpan' : 'Tersinkronisasi dengan database'}</div>
        </div>
      </div>
    `;
  }

  async function callAiCatatanBatch(targetRows) {
    const studentById = {};
    const items = targetRows.map((r, idx) => {
      const id = `S${idx + 1}`;
      studentById[id] = { sKey: r.sKey, nama: r.nama };
      return {
        id,
        rataRata: r.profil.rataRata,
        kategori: r.profil.kategori,
        jumlahMapelTerisi: r.profil.jumlahMapelTerisi,
        mapelUnggul: r.profil.mapelUnggul.map(m => ({ mapel: m.nama, nilai: m.nilai })),
        mapelPerluBimbingan: r.profil.mapelPerluBimbingan.map(m => ({ mapel: m.nama, nilai: m.nilai })),
        ekskul: r.profil.ekskul
      };
    });

    const response = await fetch('/api/ai', {
      method: 'POST',
      mode: 'same-origin',
      redirect: 'error',
      cache: 'no-store',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(65000),
      body: JSON.stringify({
        action: 'generateCatatanWali',
        token: getSession()?.token,
        kelas: selectedKelas,
        semester: sem,
        tahunPelajaran: tp,
        gaya: selectedGaya,
        items
      })
    });
    const json = await response.json();
    if (!json.ok) {
      throw new Error(json.error || 'Gagal menyusun catatan wali kelas dengan AI.');
    }
    return {
      model: json.data?.model || 'Gemini',
      mapped: terapkanHasilCatatanAi(json.data?.items || [], studentById)
    };
  }

  async function handleSaveAll(saveBtn) {
    if (!canEditCatatanWali(user, selectedKelas)) return;
    if (saveBtn) {
      saveBtn.disabled = true;
      saveBtn.setAttribute('aria-busy', 'true');
    }
    try {
      const payloadItems = rows.map((r) => {
        const prev = ekskulItemsMap[r.sKey] || {};
        return {
          nisn: r.sKey,
          ekskul: Array.isArray(prev.ekskul) ? prev.ekskul : [],
          sakitManual: prev.sakitManual ?? null,
          izinManual: prev.izinManual ?? null,
          alpaManual: prev.alpaManual ?? null,
          catatanWali: r.catatanWali.trim()
        };
      });
      await callApi('saveEkskulWaliBatch', {
        kelas: selectedKelas,
        tahunPelajaran: tp,
        semester: sem,
        items: payloadItems
      });
      rows.forEach((r) => {
        ekskulItemsMap[r.sKey] = {
          ...(ekskulItemsMap[r.sKey] || {}),
          catatanWali: r.catatanWali.trim()
        };
      });
      isDirty = false;
      updateSummary();
      showNotice(`Catatan Wali Kelas untuk ${rows.length} siswa (${selectedKelas}) berhasil disimpan.`, 'is-success');
    } catch (err) {
      showNotice(err.message || 'Gagal menyimpan catatan wali kelas.', 'is-error');
    } finally {
      if (saveBtn) {
        saveBtn.disabled = false;
        saveBtn.removeAttribute('aria-busy');
      }
    }
  }

  function renderActionBar() {
    const editable = canEditCatatanWali(user, selectedKelas);
    const hasRows = rows.length > 0;

    actionBar.innerHTML = `
      ${editable ? `
        <button type="button" id="cw-btn-ai-all" class="btn btn-primary btn-sm" ${hasRows ? '' : 'disabled'}>
          <span>Buat Semua dengan AI</span>
        </button>
        <button type="button" id="cw-btn-local-all" class="btn btn-secondary btn-sm" ${hasRows ? '' : 'disabled'}>
          <span>Isi Draf Tanpa AI</span>
        </button>
        <button type="button" id="cw-btn-save" class="btn btn-primary btn-sm" ${hasRows ? '' : 'disabled'}>
          <span>Simpan Catatan</span>
        </button>
      ` : ''}
      <button type="button" id="cw-btn-copy-all" class="btn btn-ghost btn-sm" ${hasRows ? '' : 'disabled'}>
        ${iconSvg('copy')}
        <span>Salin TSV</span>
      </button>
      <button type="button" id="cw-btn-xlsx" class="btn btn-ghost btn-sm" ${hasRows ? '' : 'disabled'}>
        ${iconSvg('download')}
        <span>Excel (.xlsx)</span>
      </button>
      <button type="button" id="cw-btn-print" class="btn btn-ghost btn-sm" ${hasRows ? '' : 'disabled'}>
        ${iconSvg('print')}
        <span>Cetak A4</span>
      </button>
    `;

    const aiAllBtn = actionBar.querySelector('#cw-btn-ai-all');
    const localAllBtn = actionBar.querySelector('#cw-btn-local-all');
    const saveBtn = actionBar.querySelector('#cw-btn-save');
    const copyAllBtn = actionBar.querySelector('#cw-btn-copy-all');
    const xlsxBtn = actionBar.querySelector('#cw-btn-xlsx');
    const printBtn = actionBar.querySelector('#cw-btn-print');

    if (aiAllBtn) {
      aiAllBtn.addEventListener('click', async () => {
        if (!rows.length) return;
        const alreadyFilled = rows.filter(r => r.catatanWali.trim().length > 0).length;
        let targets = rows;
        if (alreadyFilled > 0 && alreadyFilled < rows.length) {
          const choice = await showConfirmDialog({
            title: 'Susun Catatan Wali Kelas dengan AI',
            message: `Sudah ada ${alreadyFilled} siswa yang memiliki catatan. Pilih mode penyusunan yang diinginkan:`,
            confirmText: `Isi yang Kosong (${rows.length - alreadyFilled})`,
            secondaryText: `Buat Ulang Semua (${rows.length})`,
            cancelText: 'Batal'
          });
          if (!choice.confirmed) return;
          if (choice.action === 'confirm') {
            targets = rows.filter(r => !r.catatanWali.trim());
          }
        } else if (alreadyFilled === rows.length) {
          const overwrite = await showConfirmDialog({
            title: 'Buat Ulang Semua Catatan (AI)',
            message: `Semua ${rows.length} siswa sudah memiliki catatan. Apakah Anda ingin menyusun ulang seluruh catatan dengan AI?`,
            confirmText: 'Ya, Buat Ulang Semua',
            tone: 'warning'
          });
          if (!overwrite.confirmed) return;
        }

        const CHUNK_SIZE = 10;
        const origLabel = aiAllBtn.textContent;
        aiAllBtn.disabled = true;
        aiAllBtn.setAttribute('aria-busy', 'true');
        if (localAllBtn) localAllBtn.disabled = true;
        if (saveBtn) saveBtn.disabled = true;

        let successCount = 0;
        let lastModel = 'Gemini';
        let firstError = '';

        try {
          for (let i = 0; i < targets.length; i += CHUNK_SIZE) {
            if (!tableSlot.isConnected) return;
            const batch = targets.slice(i, i + CHUNK_SIZE);
            const doneSoFar = Math.min(targets.length, i + batch.length);
            aiAllBtn.textContent = `Menyusun AI (${i + 1}-${doneSoFar}/${targets.length})...`;
            showNotice(`AI sedang menyusun Catatan Wali Kelas untuk siswa ${i + 1} sampai ${doneSoFar} dari ${targets.length}...`, 'is-info');

            try {
              const { model, mapped } = await callAiCatatanBatch(batch);
              lastModel = model;
              batch.forEach((r) => {
                if (mapped[r.sKey]) {
                  r.catatanWali = mapped[r.sKey];
                  successCount++;
                }
              });
              isDirty = true;
              renderTable();
              updateSummary();
            } catch (err) {
              if (!firstError) firstError = err.message || 'Gagal menghubungi AI.';
              break;
            }
          }

          if (successCount > 0 && !firstError) {
            showNotice(
              `Selesai! ${successCount} Catatan Wali Kelas disusun oleh AI (${lastModel}). Silakan tinjau lalu klik "Simpan Catatan".`,
              'is-success'
            );
          } else if (successCount > 0 && firstError) {
            showNotice(
              `${successCount} catatan berhasil disusun, namun batch berikutnya terkendala: ${firstError}`,
              'is-warning'
            );
          } else {
            showNotice(
              `${firstError || 'Gagal menyusun dengan AI.'} Anda tetap dapat menggunakan tombol "Isi Draf Tanpa AI".`,
              'is-error'
            );
          }
        } finally {
          aiAllBtn.disabled = false;
          aiAllBtn.removeAttribute('aria-busy');
          aiAllBtn.textContent = origLabel;
          if (localAllBtn) localAllBtn.disabled = false;
          if (saveBtn) saveBtn.disabled = false;
        }
      });
    }

    if (localAllBtn) {
      localAllBtn.addEventListener('click', async () => {
        if (!rows.length) return;
        const alreadyFilled = rows.filter(r => r.catatanWali.trim().length > 0).length;
        let targets = rows;
        if (alreadyFilled > 0 && alreadyFilled < rows.length) {
          const choice = await showConfirmDialog({
            title: 'Isi Draf Catatan Tanpa AI',
            message: `Sudah ada ${alreadyFilled} catatan terisi. Pilih siswa yang ingin diisi draf otomatis:`,
            confirmText: `Isi yang Kosong (${rows.length - alreadyFilled})`,
            secondaryText: `Timpa Semua (${rows.length})`,
            cancelText: 'Batal'
          });
          if (!choice.confirmed) return;
          if (choice.action === 'confirm') targets = rows.filter(r => !r.catatanWali.trim());
        } else if (alreadyFilled === rows.length) {
          const ok = await showConfirmDialog({
            title: 'Timpa Semua Catatan',
            message: 'Timpa seluruh catatan yang sudah ada dengan draf otomatis berbasis nilai?',
            confirmText: 'Ya, Timpa Semua',
            tone: 'warning'
          });
          if (!ok.confirmed) return;
        }

        targets.forEach((r) => {
          r.catatanWali = buildCatatanWaliLokal(r.profil, r.nama, {
            gaya: selectedGaya,
            semester: sem
          });
        });
        isDirty = true;
        renderTable();
        updateSummary();
        showNotice(`Draf catatan otomatis tanpa AI diterapkan untuk ${targets.length} siswa. Klik "Simpan Catatan" untuk menyimpan.`, 'is-success');
      });
    }

    if (saveBtn) {
      saveBtn.addEventListener('click', () => handleSaveAll(saveBtn));
    }

    if (copyAllBtn) {
      copyAllBtn.addEventListener('click', async () => {
        const header = ['No', 'NISN', 'Nama Peserta Didik', 'Rerata', 'Catatan Wali Kelas'].join('\t');
        const body = rows.map((r, i) => [
          i + 1,
          r.nisn || '-',
          r.nama,
          r.profil.rataRata ?? '',
          r.catatanWali.replace(/\r?\n/g, ' ').trim()
        ].join('\t'));
        const ok = await copyToClipboard([header, ...body].join('\n'));
        showNotice(ok ? 'Seluruh catatan wali kelas berhasil disalin (format TSV).' : 'Gagal menyalin ke clipboard.', ok ? 'is-success' : 'is-warning');
      });
    }

    if (xlsxBtn) {
      xlsxBtn.addEventListener('click', async () => {
        xlsxBtn.disabled = true;
        try {
          const excelMod = await import('exceljs');
          const ExcelJS = excelMod.default || excelMod;
          const wb = new ExcelJS.Workbook();
          const ws = wb.addWorksheet('Catatan_Wali_Kelas');
          ws.addRow(['No', 'NIS', 'NISN', 'Nama Peserta Didik', 'Rerata Semester', 'Mapel Unggul', 'Perlu Bimbingan', 'Catatan Wali Kelas']);
          ws.getRow(1).font = { bold: true };
          rows.forEach((r, i) => {
            ws.addRow([
              i + 1,
              r.nis || '',
              r.nisn || '',
              r.nama,
              r.profil.rataRata ?? '',
              r.profil.mapelUnggul.map(m => `${m.nama} (${m.nilai})`).join(', '),
              r.profil.mapelPerluBimbingan.map(m => `${m.nama} (${m.nilai})`).join(', '),
              r.catatanWali.trim()
            ]);
          });
          ws.getColumn(3).width = 14;
          ws.getColumn(4).width = 26;
          ws.getColumn(5).width = 15;
          ws.getColumn(6).width = 26;
          ws.getColumn(7).width = 26;
          ws.getColumn(8).width = 62;
          ws.getColumn(8).alignment = { wrapText: true, vertical: 'top' };
          const buf = await wb.xlsx.writeBuffer();
          triggerExcelDownload(buf, `Catatan_Wali_Kelas_${selectedKelas.replace(/\s+/g, '_')}_Sem_${sem}.xlsx`);
        } catch (err) {
          showNotice(err.message || 'Gagal mengunduh Excel.', 'is-error');
        } finally {
          xlsxBtn.disabled = false;
        }
      });
    }

    if (printBtn) {
      printBtn.addEventListener('click', () => {
        printCatatanWaliSemester({
          kelas: selectedKelas,
          tahunPelajaran: tp,
          semester: sem,
          rows,
          config: cfg,
          user,
          kepsek
        });
      });
    }
  }

  function renderTable() {
    const editable = canEditCatatanWali(user, selectedKelas);
    if (!rows.length) {
      tableSlot.innerHTML = `
        <div class="state-box">
          <div class="state-box-title">Belum ada peserta didik pada ${escapeHtml(selectedKelas)}</div>
        </div>
      `;
      return;
    }

    tableSlot.innerHTML = `
      <div tabindex="0" role="region" aria-label="Tabel Catatan Wali Kelas Semester" class="table-wrapper">
        <table class="data-table">
          <thead>
            <tr>
              <th scope="col" style="width:44px;">No</th>
              <th scope="col" class="sticky-corner" style="min-width:220px;">Peserta Didik &amp; Ringkasan Nilai</th>
              <th scope="col" style="min-width:320px;">Catatan Wali Kelas (Siap Tempel e-Rapor)</th>
              <th scope="col" style="width:136px;">Aksi</th>
            </tr>
          </thead>
          <tbody>
            ${rows.map((r, idx) => {
              const unggulStr = r.profil.mapelUnggul.map(m => `${m.nama} (${m.nilai})`).join(', ');
              const bimbingStr = r.profil.mapelPerluBimbingan.map(m => `${m.nama} (${m.nilai})`).join(', ');
              const charLen = r.catatanWali.trim().length;
              return `
                <tr data-skey="${escapeHtml(r.sKey)}">
                  <td class="mono">${idx + 1}</td>
                  <th scope="row" style="white-space:normal;font-weight:400;">
                    <div style="font-weight:600;color:var(--text-primary);">${escapeHtml(r.nama)}</div>
                    <div class="mono" style="font-size:0.75rem;color:var(--text-secondary);margin-top:2px;">NISN: ${escapeHtml(r.nisn || '-')}</div>
                    <div style="margin-top:6px;display:flex;flex-wrap:wrap;gap:4px;">
                      ${kategoriBadge(r.profil.kategori, r.profil.rataRata)}
                    </div>
                    ${unggulStr ? `<div style="font-size:0.75rem;color:var(--status-ok-fg);margin-top:4px;"><strong>Unggul:</strong> ${escapeHtml(unggulStr)}</div>` : ''}
                    ${bimbingStr ? `<div style="font-size:0.75rem;color:var(--status-warn-fg);margin-top:2px;"><strong>Bimbingan:</strong> ${escapeHtml(bimbingStr)}</div>` : ''}
                  </th>
                  <td>
                    <textarea
                      class="cw-textarea"
                      data-idx="${idx}"
                      rows="3"
                      style="width:100%;min-height:84px;resize:vertical;font-size:0.9375rem;line-height:1.45;"
                      placeholder="Klik 'Buat Semua dengan AI' atau ketik catatan wali kelas..."
                      ${editable ? '' : 'readonly'}
                    >${escapeHtml(r.catatanWali)}</textarea>
                    <div class="cw-char-hint field-hint" style="margin-top:3px;">${charLen} karakter</div>
                  </td>
                  <td>
                    <div style="display:flex;flex-direction:column;gap:6px;">
                      ${editable ? `
                        <button type="button" class="btn btn-secondary btn-sm cw-row-ai" data-idx="${idx}">
                          Susun AI
                        </button>
                      ` : ''}
                      <button type="button" class="btn btn-ghost btn-sm cw-row-copy" data-idx="${idx}">
                        ${iconSvg('copy')}
                        <span>Salin</span>
                      </button>
                    </div>
                  </td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>
      </div>
    `;

    tableSlot.querySelectorAll('.cw-textarea').forEach((ta) => {
      ta.addEventListener('input', () => {
        const idx = Number(ta.dataset.idx);
        if (!Number.isInteger(idx) || !rows[idx]) return;
        rows[idx].catatanWali = ta.value;
        isDirty = true;
        const hint = ta.parentElement?.querySelector('.cw-char-hint');
        if (hint) hint.textContent = `${ta.value.trim().length} karakter`;
        updateSummary();
      });
    });

    tableSlot.querySelectorAll('.cw-row-ai').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const idx = Number(btn.dataset.idx);
        const row = rows[idx];
        if (!row) return;
        const orig = btn.textContent;
        btn.disabled = true;
        btn.setAttribute('aria-busy', 'true');
        btn.textContent = 'Menyusun...';
        try {
          const { model, mapped } = await callAiCatatanBatch([row]);
          if (mapped[row.sKey]) {
            row.catatanWali = mapped[row.sKey];
            isDirty = true;
            const tr = btn.closest('tr');
            const ta = tr?.querySelector('.cw-textarea');
            const hint = tr?.querySelector('.cw-char-hint');
            if (ta) ta.value = row.catatanWali;
            if (hint) hint.textContent = `${row.catatanWali.trim().length} karakter`;
            updateSummary();
            showNotice(`Catatan untuk ${row.nama} berhasil disusun oleh AI (${model}).`, 'is-success');
          }
        } catch (err) {
          showNotice(err.message || 'Gagal menyusun catatan siswa dengan AI.', 'is-error');
        } finally {
          btn.disabled = false;
          btn.removeAttribute('aria-busy');
          btn.textContent = orig;
        }
      });
    });

    tableSlot.querySelectorAll('.cw-row-copy').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const idx = Number(btn.dataset.idx);
        const row = rows[idx];
        if (!row) return;
        const text = row.catatanWali.trim();
        if (!text) {
          showNotice(`Catatan untuk ${row.nama} masih kosong.`, 'is-warning');
          return;
        }
        const ok = await copyToClipboard(text);
        if (ok) {
          const span = btn.querySelector('span');
          if (span) span.textContent = 'Tersalin!';
          announcePolite(`Catatan ${row.nama} disalin.`);
          window.setTimeout(() => {
            if (span && span.isConnected) span.textContent = 'Salin';
          }, 1800);
        }
      });
    });
  }

  async function loadData() {
    const reqId = ++requestId;
    isDirty = false;
    showNotice('');
    tableSlot.innerHTML = `
      <div class="state-box" aria-busy="true">
        <div class="state-box-title">Menghimpun nilai seluruh mata pelajaran &amp; catatan wali ${escapeHtml(selectedKelas)}...</div>
      </div>
    `;
    summarySlot.innerHTML = '';

    try {
      const daftar = mapelRekap(mapelMeta, selectedKelas);
      if (!daftar.length) {
        throw new Error('Belum ada mata pelajaran untuk kelas ini. Periksa Panel Operator -> Mapel & Kunci.');
      }

      const [ekskulRes, ...mapelResults] = await Promise.all([
        callApi('getEkskulWali', {
          kelas: selectedKelas,
          tahunPelajaran: tp,
          semester: sem
        }).catch(() => ({ items: {} })),
        ...daftar.map((m) =>
          callApi('getRekapPenilaianKelasMapel', {
            kelas: selectedKelas,
            mapel: m.mapel,
            tahunPelajaran: tp,
            semester: sem
          }).then((res) => ({ meta: m, res }))
        )
      ]);

      if (reqId !== requestId || !tableSlot.isConnected) return;

      ekskulItemsMap = (ekskulRes && ekskulRes.items) || {};
      const baseStudents = mapelResults[0]?.res?.siswa || [];
      const scoreByKodeAndStudent = Object.create(null);

      mapelResults.forEach(({ meta, res }) => {
        scoreByKodeAndStudent[meta.kode] = Object.create(null);
        (res.siswa || []).forEach((s) => {
          const sKey = s.nisn || s.kunci;
          if (sKey) scoreByKodeAndStudent[meta.kode][sKey] = s.nilaiAkhirSemester;
        });
      });

      rows = baseStudents.map((s) => {
        const sKey = s.nisn || s.kunci;
        const scores = Object.create(null);
        daftar.forEach((m) => {
          const val = scoreByKodeAndStudent[m.kode]?.[sKey];
          scores[m.kode] = (val !== null && val !== undefined) ? val : '';
        });
        const extra = ekskulItemsMap[sKey] || {};
        const profil = ringkasProfilNilaiSiswa(daftar, scores, extra.ekskul || []);
        return {
          sKey,
          nis: s.nis || '',
          nisn: s.nisn || '',
          nama: s.nama,
          profil,
          catatanWali: String(extra.catatanWali || '')
        };
      });

      renderActionBar();
      updateSummary();
      renderTable();
    } catch (err) {
      if (reqId !== requestId || !tableSlot.isConnected) return;
      rows = [];
      renderActionBar();
      tableSlot.innerHTML = `
        <div class="state-box">
          <div class="state-box-title" style="color:var(--status-err-fg);">Gagal memuat data Catatan Wali Kelas</div>
          <p class="state-box-desc">${escapeHtml(err.message)}</p>
        </div>
      `;
    }
  }

  kelasSel.addEventListener('change', () => {
    selectedKelas = kelasSel.value;
    if (typeof onKelasChange === 'function') onKelasChange(selectedKelas);
    loadData();
  });

  gayaSel.addEventListener('change', () => {
    selectedGaya = gayaSel.value;
  });

  loadData();
}
