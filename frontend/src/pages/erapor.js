import { renderTpErapor } from './tpErapor.js';
import { renderCatatanWaliErapor } from './catatanWaliErapor.js';
import { callApi } from '../lib/api.js';
import { escapeHtml, iconSvg, announcePolite } from '../lib/ui.js';
import {
  parseEraporTemplate,
  injectEraporTemplate,
  evaluateEraporRowValidity,
  computeAutoTrForTemplateTps,
  normalizeNisnClient,
  normalizeNamaClient,
  triggerExcelDownload
} from '../lib/eraporExcel.js';
import { printPratinjauFeederErapor, printRekapNilaiAkademik } from '../print/penilaianPrint.js';

import { mapelRekap } from '../../lib/rekapMapel.js';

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

export function renderEraporPage(container, appState) {
  const { bootstrap } = appState;
  const user = bootstrap.user || {};
  const cfg = bootstrap.config || {};
  const kepsek = bootstrap.kepsek || null;
  const tp = cfg.tahun_pelajaran || '2026/2027';
  const sem = String(cfg.semester_aktif || 'I').toUpperCase();
  const kelasList = bootstrap.kelasList || [];
  const mapelMeta = bootstrap.mapelMeta || [];
  const canViewAkademikAll = user.role === 'ADMIN' || user.role === 'KEPSEK' || user.role === 'WALI';

  if (kelasList.length === 0 || mapelMeta.length === 0) {
    container.innerHTML = `
      <div class="page-header">
        <div>
          <div class="page-eyebrow">Integrasi e-Rapor Kemendikdasmen</div>
          <h1 class="page-title">Feeder Excel e-Rapor</h1>
        </div>
      </div>
      <div class="state-box">
        <div class="state-box-title">Kelas atau mata pelajaran belum tersedia</div>
        <p class="state-box-desc">Pastikan akun Anda memiliki rombel aktif dan metadata mata pelajaran telah siap.</p>
      </div>
    `;
    return;
  }

  let selectedKelas = appState.selectedKelas && kelasList.includes(appState.selectedKelas)
    ? appState.selectedKelas
    : kelasList[0];
  let selectedMapel = mapelMeta[0].mapel_db_gtk || mapelMeta[0].nama_cetak_pts;
  let activeTab = 'tp';
  const tpDrafts = new Map();

  let rekapBundle = null;
  let templateBuffer = null;
  let templateFileName = '';
  let parsedTemplate = null;
  let rowPlans = [];

  let lastCopyAnnouncement = '';
  let copyTimer = null;

  container.innerHTML = `
    <div class="page-header">
      <div>
        <h1 class="page-title">Feeder e-Rapor</h1>
        <p class="page-subtitle">Siapkan tujuan pembelajaran dan nilai untuk diimpor ke e-Rapor.</p>
      </div>
    </div>

    <div id="erp-banner-slot" aria-live="polite"></div>

    <div class="carbon-tabs" role="tablist" aria-label="Menu Feeder e-Rapor dan Rekap Nilai Akademik">
      <button type="button" role="tab" class="carbon-tab" id="erp-tab-tp" data-tab="tp" aria-selected="true" aria-controls="erp-stage">1. Siapkan TP</button>
      <button type="button" role="tab" class="carbon-tab" id="erp-tab-feeder" data-tab="feeder" aria-selected="false" aria-controls="erp-stage">
        2. Isi Nilai e-Rapor
      </button>
      ${canViewAkademikAll ? `
        <button type="button" role="tab" class="carbon-tab" id="erp-tab-akademik" data-tab="akademik" aria-selected="false" aria-controls="erp-stage">
          3. Rekap Akhir Semester
        </button>
        <button type="button" role="tab" class="carbon-tab" id="erp-tab-catatan" data-tab="catatan" aria-selected="false" aria-controls="erp-stage">
          4. Catatan Wali Kelas
        </button>
      ` : ''}
    </div>

    <div id="erp-stage" role="tabpanel" aria-labelledby="erp-tab-tp"></div>
  `;

  const bannerSlot = container.querySelector('#erp-banner-slot');
  const stageSlot = container.querySelector('#erp-stage');
  const tabBtns = Array.from(container.querySelectorAll('.carbon-tab'));

  function showBanner(msg, kind = 'is-success') {
    bannerSlot.innerHTML = msg
      ? `<div class="notice-banner ${kind}">${escapeHtml(msg)}</div>`
      : '';
    if (msg) announcePolite(msg);
  }

  function handlePrintFeederA4() {
    if (!rekapBundle && !parsedTemplate) {
      showBanner('Data nilai belum selesai dimuat untuk dicetak.', 'is-warning');
      return;
    }
    const tpCols = parsedTemplate ? parsedTemplate.tpColumns : [];
    const evaluatedRows = parsedTemplate
      ? rowPlans.map(rp => ({ rp, ev: evaluateEraporRowValidity(rp.nilaiG, rp.trByCol, tpCols) }))
      : [];

    printPratinjauFeederErapor({
      kelas: selectedKelas,
      mapel: selectedMapel,
      tahunPelajaran: tp,
      semester: sem,
      tpCols,
      evaluatedRows,
      rekapBundle,
      config: cfg,
      user,
      kepsek
    });
  }

  function matchTemplateWithApp() {
    if (!parsedTemplate || !rekapBundle) {
      rowPlans = [];
      return;
    }

    const appStudents = rekapBundle.siswa || [];
    const byNisn = {};
    const byNama = {};
    appStudents.forEach((s) => {
      const n = normalizeNisnClient(s.nisn);
      if (n) byNisn[n] = s;
      const nm = normalizeNamaClient(s.nama);
      if (nm) byNama[nm] = s;
    });

    // Hubungkan kolom TP template (H, I, ...) dengan masterTp aplikasi (berdasarkan UUID baris 4, kolom Excel, kode TP, atau urutan)
    const appTps = rekapBundle.masterTp || [];
    const appTpIdByColLetter = {};
    parsedTemplate.tpColumns.forEach((tpCol, idx) => {
      const found =
        appTps.find(t => t.uuidTpRow4 && tpCol.uuidTpRow4 && t.uuidTpRow4 === tpCol.uuidTpRow4) ||
        appTps.find(t => String(t.kolomExcel || '').toUpperCase() === tpCol.colLetter) ||
        appTps.find(t => String(t.kodeTp || '').toUpperCase() === String(tpCol.kodeTpRow6 || '').toUpperCase()) ||
        appTps[idx] ||
        null;
      if (found) appTpIdByColLetter[tpCol.colLetter] = found.idTp;
    });

    rowPlans = parsedTemplate.students.map((tStu) => {
      const matched = (tStu.nisnNorm && byNisn[tStu.nisnNorm]) || byNama[tStu.namaKey] || null;
      const matchMethod = matched
        ? (tStu.nisnNorm && byNisn[tStu.nisnNorm] ? 'NISN' : 'NAMA')
        : 'TIDAK_COCOK';

      const nilaiG = matched && matched.nilaiAkhirSemester !== null && matched.nilaiAkhirSemester !== undefined
        ? Math.min(100, Math.max(1, Math.round(Number(matched.nilaiAkhirSemester))))
        : (tStu.existingNilaiG ?? null);

      const scoresByCol = {};
      parsedTemplate.tpColumns.forEach((tpCol) => {
        const appTpId = appTpIdByColLetter[tpCol.colLetter];
        if (matched && appTpId && matched.nilaiPerTp && matched.nilaiPerTp[appTpId] !== undefined) {
          scoresByCol[tpCol.colLetter] = matched.nilaiPerTp[appTpId];
        }
      });

      const autoTr = computeAutoTrForTemplateTps(nilaiG, parsedTemplate.tpColumns, scoresByCol);

      // Utamakan override manual guru jika ada; jika tidak, pakai capaian tersimpan yang valid, lalu fallback otomatis dari nilai
      const hasManualOverride = Boolean(
        matched && matched.overrideTr && typeof matched.overrideTr === 'object' && Object.keys(matched.overrideTr).length > 0
      );
      const savedTrByCol = {};
      parsedTemplate.tpColumns.forEach((tpCol) => {
        const appTpId = appTpIdByColLetter[tpCol.colLetter];
        const savedCode = matched && appTpId && matched.trByTp ? matched.trByTp[appTpId] : '';
        if (savedCode === 'T' || savedCode === 'R') {
          savedTrByCol[tpCol.colLetter] = savedCode;
        }
      });

      let trByCol = {};
      if (hasManualOverride && Object.keys(savedTrByCol).length > 0) {
        trByCol = { ...savedTrByCol };
      } else if (
        Object.keys(savedTrByCol).length > 0 &&
        evaluateEraporRowValidity(nilaiG, savedTrByCol, parsedTemplate.tpColumns).excelFormulaValid
      ) {
        trByCol = { ...savedTrByCol };
      } else if (nilaiG !== null && nilaiG !== '') {
        trByCol = { ...autoTr };
      } else if (!matched && tStu.existingTr) {
        trByCol = { ...tStu.existingTr };
      }

      return {
        rowNumber: tStu.rowNumber,
        uuidSiswaB: tStu.uuidSiswaB,
        uuidAnggotaC: tStu.uuidAnggotaC,
        kodeD: tStu.kodeD,
        namaTemplate: tStu.namaTemplate,
        nisnTemplate: tStu.nisnNorm || tStu.nisnRaw || '-',
        matchedStudent: matched,
        matchMethod,
        nilaiG,
        scoresByCol,
        trByCol,
        appTpIdByColLetter
      };
    });
  }

  function renderFeederPreviewBox(previewContainer) {
    if (!parsedTemplate) {
      previewContainer.innerHTML = `
        <div class="state-box">
          <div class="state-box-title">Menunggu unggahan berkas template e-Rapor</div>
          <p class="state-box-desc">
            Unduh terlebih dahulu template nilai kosong (<code>f_nilai_...xlsx</code>) dari aplikasi e-Rapor Kemendikdasmen resmi, lalu pilih berkasnya pada kotak unggah di atas.
          </p>
        </div>
      `;
      return;
    }

    const tpCols = parsedTemplate.tpColumns;
    let validCount = 0;
    let invalidCount = 0;
    let emptyCount = 0;

    const evaluatedRows = rowPlans.map((rp) => {
      const ev = evaluateEraporRowValidity(rp.nilaiG, rp.trByCol, tpCols);
      if (rp.nilaiG === null || rp.nilaiG === '') emptyCount++;
      else if (ev.excelFormulaValid) validCount++;
      else invalidCount++;
      return { rp, ev };
    });

    previewContainer.innerHTML = `
      <div class="summary-strip" aria-label="Metadata Template e-Rapor">
        <div class="summary-cell">
          <div class="summary-label">Berkas &amp; Proteksi Sheet</div>
          <div style="font-weight:600;font-size:0.875rem;margin-top:6px;word-break:break-all;">${escapeHtml(templateFileName)}</div>
          <div class="summary-note">
            Sheet: <strong>${escapeHtml(parsedTemplate.meta.sheetName)}</strong>
            (${parsedTemplate.meta.isProtected ? 'Proteksi Aktif Dipertahankan' : 'Tanpa Proteksi'})
          </div>
        </div>
        <div class="summary-cell">
          <div class="summary-label">UUID Rombel (C2) &amp; Kode Mapel (D2)</div>
          <div class="mono" style="font-size:0.8125rem;margin-top:6px;word-break:break-all;">C2: ${escapeHtml(parsedTemplate.meta.uuidRombelC2 || '-')}</div>
          <div class="summary-note mono">D2: ${escapeHtml(parsedTemplate.meta.kodeMapelD2 || '-')}</div>
        </div>
        <div class="summary-cell">
          <div class="summary-label">Kolom TP Terdeteksi</div>
          <div class="summary-value">${tpCols.length}</div>
          <div class="summary-note">Kolom ${escapeHtml(tpCols[0].colLetter)} s.d. ${escapeHtml(tpCols[tpCols.length - 1].colLetter)}</div>
        </div>
        <div class="summary-cell">
          <div class="summary-label">Validasi Kolom L e-Rapor</div>
          <div class="summary-value">${validCount} / ${rowPlans.length}</div>
          <div class="summary-note">${invalidCount} Tidak Valid | ${emptyCount} Belum Dinilai</div>
        </div>
      </div>

      <div class="panel" style="margin-bottom:16px;">
        <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:12px;">
          <div>
            <h3 class="section-title">Aksi Sinkronisasi &amp; Unduh Berkas Injeksi</h3>
            <p class="section-desc">Sel yang diinjeksi hanya <code>G7:G${6 + rowPlans.length}</code> dan <code>${escapeHtml(tpCols[0].colLetter)}7:${escapeHtml(tpCols[tpCols.length - 1].colLetter)}${6 + rowPlans.length}</code>.</p>
          </div>
          <div style="display:flex;flex-wrap:wrap;gap:8px;">
            <button type="button" id="btn-print-erapor-box" class="btn btn-ghost btn-sm">
              ${iconSvg('print')}
              <span>Cetak Pratinjau (A4)</span>
            </button>
            <button type="button" id="btn-sync-tp-uuid" class="btn btn-ghost btn-sm">
              Simpan TP &amp; UUID Template ke Database
            </button>
            <button type="button" id="btn-auto-balance-tr" class="btn btn-tertiary btn-sm">
              Otomatiskan T/R dari Nilai
            </button>
            ${invalidCount > 0 ? `
              <button type="button" id="btn-fill-invalid-tr" class="btn btn-secondary btn-sm">
                Lengkapi T/R Otomatis (${invalidCount})
              </button>
            ` : ''}
            <button type="button" id="btn-download-erapor" class="btn btn-primary btn-sm">
              ${iconSvg('download')}
              <span>Unduh File Siap Import e-Rapor (.xlsx)</span>
            </button>
          </div>
        </div>
        <div id="erp-download-feedback" aria-live="polite" style="margin-top:10px;">
          ${invalidCount > 0 ? `
            <div class="notice-banner is-warning">
              <div>
                <strong>${invalidCount} siswa masih berstatus Tidak Valid:</strong>
                Aturan e-Rapor mewajibkan nilai &lt; 100 memiliki minimal 1 tanda <strong>R</strong> (dan disarankan 1 <strong>T</strong>), sedangkan nilai 100 wajib minimal 1 tanda <strong>T</strong> tanpa <strong>R</strong>.
                Klik <strong>Lengkapi T/R Otomatis (${invalidCount})</strong> atau pilih tombol T/R manual di tabel agar file siap diunduh.
              </div>
            </div>
          ` : ''}
        </div>
      </div>

      <div tabindex="0" role="region" aria-label="Pratinjau injeksi nilai dan capaian T/R e-Rapor" class="table-wrapper">
        <table class="data-table">
          <caption>Klik tombol T atau R pada tiap kolom TP untuk mengubah pilihan capaian sebelum mengunduh berkas Excel.</caption>
          <thead>
            <tr>
              <th scope="col">Brs</th>
              <th scope="col" class="sticky-corner">Nama Siswa di Template</th>
              <th scope="col">NISN &amp; Pencocokan</th>
              <th scope="col" style="text-align:center;width:96px;">Nilai Akhir (G)</th>
              ${tpCols.map(tpCol => `
                <th scope="col" style="text-align:center;min-width:108px;" title="${escapeHtml(tpCol.deskripsiTpRow5)}">
                  <div>Kol. ${escapeHtml(tpCol.colLetter)} (${escapeHtml(tpCol.kodeTpRow6)})</div>
                  <div style="font-size:0.6875rem;font-weight:400;color:var(--ink-muted);max-width:140px;overflow:hidden;text-overflow:ellipsis;">
                    ${escapeHtml((tpCol.deskripsiTpRow5 || '').slice(0, 28))}
                  </div>
                </th>
              `).join('')}
              <th scope="col">Validasi Kolom L</th>
            </tr>
          </thead>
          <tbody>
            ${evaluatedRows.map(({ rp, ev }, idx) => `
              <tr data-pidx="${idx}">
                <td class="mono">${rp.rowNumber}</td>
                <th scope="row">${escapeHtml(rp.namaTemplate)}</th>
                <td>
                  <div class="mono" style="font-size:0.75rem;">${escapeHtml(rp.nisnTemplate)}</div>
                  ${rp.matchMethod === 'NISN'
                    ? '<span class="tag tag-ok">Cocok NISN</span>'
                    : (rp.matchMethod === 'NAMA'
                      ? '<span class="tag tag-info">Cocok Nama</span>'
                      : '<span class="tag tag-err">Tidak Cocok Roster</span>')}
                </td>
                <td style="text-align:center;">
                  <input
                    type="number"
                    min="1"
                    max="100"
                    step="1"
                    class="score-grid-input inp-erapor-g"
                    data-pidx="${idx}"
                    value="${rp.nilaiG !== null && rp.nilaiG !== undefined ? rp.nilaiG : ''}"
                    aria-label="Nilai akhir kolom G baris ${rp.rowNumber}"
                  >
                </td>
                ${tpCols.map(tpCol => {
                  const cur = rp.trByCol[tpCol.colLetter] || '';
                  return `
                    <td style="text-align:center;">
                      <div class="tr-cycle-group" role="group" aria-label="Pilihan T atau R ${escapeHtml(tpCol.kodeTpRow6)} untuk ${escapeHtml(rp.namaTemplate)}">
                        <button
                          type="button"
                          class="tr-chip-btn"
                          data-pidx="${idx}"
                          data-col="${escapeHtml(tpCol.colLetter)}"
                          data-tr="T"
                          aria-pressed="${cur === 'T' ? 'true' : 'false'}"
                          title="Capaian tertinggi (T)"
                        >T</button>
                        <button
                          type="button"
                          class="tr-chip-btn"
                          data-pidx="${idx}"
                          data-col="${escapeHtml(tpCol.colLetter)}"
                          data-tr="R"
                          aria-pressed="${cur === 'R' ? 'true' : 'false'}"
                          title="Perlu Peningkatan (R)"
                        >R</button>
                      </div>
                    </td>
                  `;
                }).join('')}
                <td class="cell-val-status">
                  <div>
                    <span class="tag ${ev.excelFormulaValid ? (ev.specValid ? 'tag-ok' : 'tag-info') : 'tag-err'}">
                      ${escapeHtml(ev.statusLabel)} (T:${ev.jmlT} R:${ev.jmlR})
                    </span>
                  </div>
                  <div style="font-size:0.75rem;color:var(--ink-muted);margin-top:2px;">${escapeHtml(ev.reason)}</div>
                </td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    `;

    previewContainer.querySelectorAll('.inp-erapor-g').forEach((inp) => {
      inp.addEventListener('change', () => {
        const pidx = Number(inp.dataset.pidx);
        const raw = inp.value.trim();
        const nextVal = raw === '' ? null : Math.min(100, Math.max(1, Math.round(Number(raw))));
        rowPlans[pidx].nilaiG = nextVal;
        if (nextVal !== null && !evaluateEraporRowValidity(nextVal, rowPlans[pidx].trByCol, tpCols).excelFormulaValid) {
          rowPlans[pidx].trByCol = computeAutoTrForTemplateTps(nextVal, tpCols, rowPlans[pidx].scoresByCol);
        } else if (nextVal === null) {
          rowPlans[pidx].trByCol = {};
        }
        renderFeederPreviewBox(previewContainer);
      });
    });

    previewContainer.querySelectorAll('.tr-chip-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const pidx = Number(btn.dataset.pidx);
        const col = btn.dataset.col;
        const code = btn.dataset.tr;
        const cur = rowPlans[pidx].trByCol[col] || '';
        if (cur === code) delete rowPlans[pidx].trByCol[col];
        else rowPlans[pidx].trByCol[col] = code;
        renderFeederPreviewBox(previewContainer);
      });
    });

    previewContainer.querySelector('#btn-print-erapor-box').addEventListener('click', handlePrintFeederA4);

    previewContainer.querySelector('#btn-auto-balance-tr').addEventListener('click', () => {
      rowPlans.forEach((rp) => {
        if (rp.nilaiG === null || rp.nilaiG === '') {
          rp.trByCol = {};
        } else {
          rp.trByCol = computeAutoTrForTemplateTps(rp.nilaiG, tpCols, rp.scoresByCol);
        }
      });
      renderFeederPreviewBox(previewContainer);
      showBanner('Pilihan T/R seluruh siswa telah diisi otomatis berdasarkan nilai.', 'is-success');
    });

    const fillInvalidBtn = previewContainer.querySelector('#btn-fill-invalid-tr');
    if (fillInvalidBtn) {
      fillInvalidBtn.addEventListener('click', () => {
        let fixed = 0;
        rowPlans.forEach((rp) => {
          if (rp.nilaiG === null || rp.nilaiG === '') return;
          const ev = evaluateEraporRowValidity(rp.nilaiG, rp.trByCol, tpCols);
          if (ev.excelFormulaValid) return;

          const scored = tpCols.map((tc, idx) => {
            const raw = rp.scoresByCol ? rp.scoresByCol[tc.colLetter] : null;
            return {
              colLetter: tc.colLetter,
              idx,
              score: (raw !== null && raw !== undefined && isFinite(Number(raw))) ? Number(raw) : null
            };
          });

          if (rp.nilaiG === 100) {
            tpCols.forEach((tc) => {
              if (rp.trByCol[tc.colLetter] === 'R') delete rp.trByCol[tc.colLetter];
            });
            const hasT = tpCols.some(tc => rp.trByCol[tc.colLetter] === 'T');
            if (!hasT && scored.length > 0) {
              const best = scored.slice().sort((a, b) =>
                ((b.score !== null ? b.score : -1) - (a.score !== null ? a.score : -1)) || (a.idx - b.idx)
              )[0];
              rp.trByCol[best.colLetter] = 'T';
            }
          } else {
            const hasR = tpCols.some(tc => rp.trByCol[tc.colLetter] === 'R');
            let rCol = tpCols.find(tc => rp.trByCol[tc.colLetter] === 'R')?.colLetter || '';
            if (!hasR && scored.length > 0) {
              const worst = scored.slice().sort((a, b) =>
                ((a.score !== null ? a.score : 999) - (b.score !== null ? b.score : 999)) || (b.idx - a.idx)
              )[0];
              rp.trByCol[worst.colLetter] = 'R';
              rCol = worst.colLetter;
            }
            const hasT = tpCols.some(tc => rp.trByCol[tc.colLetter] === 'T');
            if (!hasT && scored.length >= 2) {
              const best = scored
                .filter(x => x.colLetter !== rCol)
                .sort((a, b) =>
                  ((b.score !== null ? b.score : -1) - (a.score !== null ? a.score : -1)) || (a.idx - b.idx)
                )[0];
              if (best) rp.trByCol[best.colLetter] = 'T';
            }
          }
          fixed++;
        });
        renderFeederPreviewBox(previewContainer);
        showBanner(
          `${fixed} baris siswa dilengkapi T/R otomatis sesuai aturan validasi e-Rapor. Periksa tabel lalu klik "Unduh File Siap Import e-Rapor (.xlsx)".`,
          'is-success'
        );
      });
    }

    previewContainer.querySelector('#btn-sync-tp-uuid').addEventListener('click', async (e) => {
      const btn = e.currentTarget;
      btn.disabled = true;
      btn.textContent = 'Menyinkronkan...';
      try {
        const existingTps = rekapBundle?.masterTp || [];
        const tpPayload = tpCols.map((tc, idx) => {
          const prev = existingTps[idx] || {};
          return {
            idTp: prev.idTp || '',
            kodeTp: tc.kodeTpRow6 || prev.kodeTp || ('TP-' + (idx + 1)),
            deskripsiTp: tc.deskripsiTpRow5 || prev.deskripsiTp || tc.kodeTpRow6,
            uuidTpRow4: tc.uuidTpRow4,
            kolomExcel: tc.colLetter,
            bobotPersen: prev.bobotPersen || 0,
            masukPts: prev.masukPts !== false
          };
        });

        const mapPayload = rowPlans
          .filter(rp => rp.matchedStudent || rp.nisnTemplate !== '-')
          .map(rp => ({
            nisn: (rp.matchedStudent && rp.matchedStudent.nisn) || rp.nisnTemplate,
            kunci: rp.matchedStudent ? rp.matchedStudent.kunci : rp.nisnTemplate,
            uuidSiswaB: rp.uuidSiswaB,
            uuidAnggotaC: rp.uuidAnggotaC,
            kodeD: rp.kodeD,
            barisExcel: rp.rowNumber
          }));

        await Promise.all([
          callApi('saveMasterTpBatch', {
            kelas: selectedKelas,
            mapel: selectedMapel,
            tahunPelajaran: tp,
            semester: sem,
            items: tpPayload
          }),
          callApi('saveEraporMapBatch', {
            kelas: selectedKelas,
            mapel: selectedMapel,
            items: mapPayload
          })
        ]);

        showBanner(
          `${tpPayload.length} Tujuan Pembelajaran dan ${mapPayload.length} UUID siswa e-Rapor berhasil disimpan ke database.`,
          'is-success'
        );
        await loadFeederData();
      } catch (err) {
        showBanner(err.message, 'is-error');
      } finally {
        btn.disabled = false;
        btn.textContent = 'Simpan TP & UUID Template ke Database';
      }
    });

    previewContainer.querySelector('#btn-download-erapor').addEventListener('click', async (e) => {
      const feedbackSlot = previewContainer.querySelector('#erp-download-feedback');
      const invalidRows = rowPlans.filter((rp) => {
        if (rp.nilaiG === null || rp.nilaiG === '') return false;
        return !evaluateEraporRowValidity(rp.nilaiG, rp.trByCol, tpCols).excelFormulaValid;
      });

      if (invalidRows.length > 0) {
        const msg = `Belum bisa mengunduh: masih ada ${invalidRows.length} siswa berstatus "Tidak Valid" (contoh: ${invalidRows[0].namaTemplate}). Klik "Lengkapi T/R Otomatis (${invalidRows.length})" atau pilih T/R manual di tabel terlebih dahulu.`;
        if (feedbackSlot) {
          feedbackSlot.innerHTML = `<div class="notice-banner is-error"><div>${escapeHtml(msg)}</div></div>`;
          feedbackSlot.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }
        showBanner(msg, 'is-error');
        return;
      }

      const btn = e.currentTarget;
      btn.disabled = true;
      btn.textContent = 'Menyuntikkan Nilai...';
      try {
        const result = await injectEraporTemplate(templateBuffer, rowPlans, tpCols);
        const cleanBase = templateFileName.replace(/\.xlsx$/i, '');
        const outName = `${cleanBase}_SIAP_IMPORT_${selectedKelas.replace(/\s+/g, '_')}.xlsx`;
        triggerExcelDownload(result.buffer, outName);
        const okMsg = `Berkas e-Rapor berhasil diunduh (${result.injectedRows} siswa terisi, ${result.skippedRows} baris dikosongkan).`;
        if (feedbackSlot) {
          feedbackSlot.innerHTML = `<div class="notice-banner is-success"><div>${escapeHtml(okMsg)}</div></div>`;
        }
        showBanner(okMsg, 'is-success');
      } catch (err) {
        if (feedbackSlot) {
          feedbackSlot.innerHTML = `<div class="notice-banner is-error"><div>${escapeHtml(err.message)}</div></div>`;
        }
        showBanner(err.message, 'is-error');
      } finally {
        btn.disabled = false;
        btn.innerHTML = `${iconSvg('download')}<span>Unduh File Siap Import e-Rapor (.xlsx)</span>`;
      }
    });
  }

  async function loadFeederData() {
    stageSlot.innerHTML = `
      <div class="toolbar-row" aria-label="Filter Kelas dan Mapel Feeder e-Rapor">
        <div class="field">
          <label for="erp-kelas-sel">Rombel / Kelas</label>
          <select id="erp-kelas-sel">
            ${kelasList.map(k => `<option value="${escapeHtml(k)}" ${k === selectedKelas ? 'selected' : ''}>${escapeHtml(k)}</option>`).join('')}
          </select>
        </div>
        <div class="field" style="flex:2 1 260px;">
          <label for="erp-mapel-sel">Muatan Pelajaran</label>
          <select id="erp-mapel-sel">
            ${mapelMeta.map(m => {
              const v = m.mapel_db_gtk || m.nama_cetak_pts;
              return `<option value="${escapeHtml(v)}" ${v === selectedMapel ? 'selected' : ''}>[${escapeHtml(m.kategori_pts)}] ${escapeHtml(m.nama_cetak_pts)}</option>`;
            }).join('')}
          </select>
        </div>
        <button type="button" id="btn-print-erapor-toolbar" class="btn btn-ghost">
          ${iconSvg('print')}
          <span>Cetak Arsip Nilai e-Rapor (A4)</span>
        </button>
      </div>

      <div id="erp-nondapodik-alert"></div>

      <div class="upload-dropzone" style="margin-bottom:20px;">
        <label for="erp-file-inp" style="font-weight:600;font-size:0.9375rem;">
          Unggah Template Asli e-Rapor Kemendikdasmen (<code>f_nilai_...xlsx</code>)
        </label>
        <p style="font-size:0.8125rem;color:var(--ink-muted);">
          Sistem memproses injeksi 100% di peramban Anda tanpa mengubah proteksi sheet <code>Worksheet</code>, UUID tersembunyi kolom B/C/D, maupun rumus validasi kolom L.
        </p>
        <input type="file" id="erp-file-inp" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet">
      </div>

      <div id="erp-preview-slot">
        <div class="state-box" aria-busy="true">
          <div class="state-box-title">Memuat rekap nilai akhir semester ${escapeHtml(selectedKelas)}...</div>
        </div>
      </div>
    `;

    const kelasSel = stageSlot.querySelector('#erp-kelas-sel');
    const mapelSel = stageSlot.querySelector('#erp-mapel-sel');
    const fileInp = stageSlot.querySelector('#erp-file-inp');
    const nonDapodikSlot = stageSlot.querySelector('#erp-nondapodik-alert');
    const previewSlot = stageSlot.querySelector('#erp-preview-slot');

    stageSlot.querySelector('#btn-print-erapor-toolbar').addEventListener('click', handlePrintFeederA4);

    kelasSel.addEventListener('change', () => {
      selectedKelas = kelasSel.value;
      parsedTemplate = null;
      templateBuffer = null;
      loadFeederData();
    });

    mapelSel.addEventListener('change', () => {
      selectedMapel = mapelSel.value;
      parsedTemplate = null;
      templateBuffer = null;
      loadFeederData();
    });

    fileInp.addEventListener('change', async () => {
      const file = fileInp.files && fileInp.files[0];
      if (!file) return;
      try {
        const buf = await file.arrayBuffer();
        const parsed = await parseEraporTemplate(buf);
        templateBuffer = buf;
        templateFileName = file.name;
        parsedTemplate = parsed;
        matchTemplateWithApp();
        renderFeederPreviewBox(previewSlot);
        showBanner(`Template "${file.name}" berhasil dibaca (${parsed.students.length} siswa, ${parsed.tpColumns.length} TP).`, 'is-success');
      } catch (err) {
        showBanner(err.message, 'is-error');
      }
    });

    try {
      rekapBundle = await callApi('getRekapPenilaianKelasMapel', {
        kelas: selectedKelas,
        mapel: selectedMapel,
        tahunPelajaran: tp,
        semester: sem
      });
      appState.selectedKelas = selectedKelas;

      const nonDapodikStudents = (rekapBundle.siswa || []).filter(s => s.statusRoster === 'AKTIF_NON_DAPODIK');
      if (nonDapodikStudents.length > 0) {
        nonDapodikSlot.innerHTML = `
          <div class="notice-banner is-warning" style="margin-top:16px;">
            <div>
              <strong>Peringatan Siswa Belum Dapodik (${nonDapodikStudents.length} siswa):</strong>
              ${escapeHtml(nonDapodikStudents.map(s => s.nama).join(', '))} tercatat sebagai siswa masuk aktif namun belum masuk <code>db_siswa</code> / Dapodik.
              Template e-Rapor resmi hanya memuat siswa yang sudah tarik data di Dapodik; nilai siswa tersebut tetap tersimpan aman di aplikasi ini dan otomatis tersambung melalui NISN saat sudah masuk Dapodik.
            </div>
          </div>
        `;
      } else {
        nonDapodikSlot.innerHTML = '';
      }

      if (parsedTemplate) {
        matchTemplateWithApp();
      }
      renderFeederPreviewBox(previewSlot);
    } catch (err) {
      previewSlot.innerHTML = `
        <div class="state-box">
          <div class="state-box-title" style="color:var(--status-err-fg);">Gagal memuat nilai akhir semester</div>
          <p class="state-box-desc">${escapeHtml(err.message)}</p>
        </div>
      `;
    }
  }

  async function renderAkademikTab() {
    const kelasRekap = selectedKelas;
    const daftar = mapelRekap(mapelMeta, kelasRekap);
    const kodeColumns = daftar.map(m => m.kode);
    let akademikMatrix = null;
    stageSlot.innerHTML = `
      <div class="toolbar-row">
        <div class="field" style="max-width:260px;">
          <label for="akd-kelas-sel">Pilih Rombel / Kelas</label>
          <select id="akd-kelas-sel">
            ${kelasList.map(k => `<option value="${escapeHtml(k)}" ${k === selectedKelas ? 'selected' : ''}>${escapeHtml(k)}</option>`).join('')}
          </select>
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;">
          <button type="button" id="btn-print-akd" class="btn btn-ghost btn-sm">
            ${iconSvg('print')}
            <span>Cetak Rekap Semester (A4)</span>
          </button>
          <div class="copy-feedback-wrap">
            <button type="button" id="btn-copy-tsv-akd" class="btn btn-secondary btn-sm">
              ${iconSvg('copy')}
              <span>Salin TSV</span>
            </button>
            <span id="akd-copy-tip" class="copy-status-tip" role="status"></span>
          </div>
          <button type="button" id="btn-xlsx-akd" class="btn btn-primary btn-sm">
            ${iconSvg('download')}
            <span>Unduh Excel Nilai_Akademik (.xlsx)</span>
          </button>
        </div>
      </div>
      <div class="notice-banner" style="margin-top:16px;">
        <div>
          Urutan mata pelajaran mengikuti pengaturan admin. Cocokkan judul kolom sebelum menempelkan nilai ke SISFO.
        </div>
      </div>
      <div id="akd-table-slot">
        <div class="state-box" aria-busy="true">
          <div class="state-box-title">Menghimpun nilai akhir semester seluruh muatan pelajaran ${escapeHtml(selectedKelas)}...</div>
        </div>
      </div>
    `;

    const akdKelasSel = stageSlot.querySelector('#akd-kelas-sel');
    const tableSlot = stageSlot.querySelector('#akd-table-slot');
    const copyBtn = stageSlot.querySelector('#btn-copy-tsv-akd');
    const copyTip = stageSlot.querySelector('#akd-copy-tip');
    const xlsxBtn = stageSlot.querySelector('#btn-xlsx-akd');
    const printAkdBtn = stageSlot.querySelector('#btn-print-akd');

    printAkdBtn.disabled = copyBtn.disabled = xlsxBtn.disabled = true;
    printAkdBtn.addEventListener('click', () => {
      if (!akademikMatrix) return;
      printRekapNilaiAkademik({
        kelas: selectedKelas,
        tahunPelajaran: tp,
        semester: sem,
        kodeColumns,
        rows: akademikMatrix,
        config: cfg,
        user,
        kepsek
      });
    });

    akdKelasSel.addEventListener('change', () => {
      selectedKelas = akdKelasSel.value;
      renderAkademikTab();
    });

    try {
      if (!daftar.length) throw new Error('Belum ada mata pelajaran untuk kelas ini. Periksa menu Mapel & Kunci.');
      const duplicate = kodeColumns.find((k,i) => kodeColumns.indexOf(k) !== i);
      if (duplicate) throw new Error('Kode ' + duplicate + ' digunakan lebih dari sekali. Periksa menu Mapel & Kunci.');
      const results = await Promise.all(
        daftar.map(m =>
          callApi('getRekapPenilaianKelasMapel', {
            kelas: kelasRekap,
            mapel: m.mapel,
            tahunPelajaran: tp,
            semester: sem
          }).then(res => ({ meta: m, res }))
        )
      );

      if (!tableSlot.isConnected) return;
      const baseStudents = results[0]?.res?.siswa || [];
      const scoreByKodeAndStudent = Object.create(null);
      results.forEach(({ meta, res }) => {
        const kode = meta.kode;
        scoreByKodeAndStudent[kode] = Object.create(null);
        (res.siswa || []).forEach((s) => {
          scoreByKodeAndStudent[kode][s.nisn || s.kunci] = s.nilaiAkhirSemester;
        });
      });

      akademikMatrix = baseStudents.map((s) => {
        const sKey = s.nisn || s.kunci;
        const scores = Object.create(null);
        kodeColumns.forEach((kode) => {
          const val = scoreByKodeAndStudent[kode]?.[sKey];
          scores[kode] = (val !== null && val !== undefined) ? val : '';
        });
        return {
          nis: s.nis || '',
          nisn: s.nisn || '',
          nama: s.nama,
          kelas: selectedKelas,
          statusRoster: s.statusRoster,
          scores
        };
      });

      printAkdBtn.disabled = copyBtn.disabled = xlsxBtn.disabled = !akademikMatrix.length;
      tableSlot.innerHTML = `
        <div tabindex="0" role="region" aria-label="Tabel rekap akhir semester format Nilai_Akademik" class="table-wrapper">
          <table class="data-table">
            <thead>
              <tr>
                <th scope="col">No</th>
                <th scope="col" class="sticky-corner">Nama Siswa</th>
                <th scope="col">NISN</th>
                ${daftar.map(m => `<th scope="col" title="${escapeHtml(m.nama)}" style="text-align:center;">${escapeHtml(m.kode)}</th>`).join('')}
              </tr>
            </thead>
            <tbody>
              ${akademikMatrix.map((row, i) => `
                <tr>
                  <td class="mono">${i + 1}</td>
                  <th scope="row">${escapeHtml(row.nama)}</th>
                  <td class="mono">${escapeHtml(row.nisn || '-')}</td>
                  ${kodeColumns.map(k => `<td class="mono" style="text-align:center;">${row.scores[k] !== '' ? row.scores[k] : '-'}</td>`).join('')}
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      `;

      copyBtn.addEventListener('click', async () => {
        if (!akademikMatrix || akademikMatrix.length === 0) return;
        const headerLine = ['NISN', 'Nama Siswa', 'Kelas', ...kodeColumns].join('\t');
        const bodyLines = akademikMatrix.map(r =>
          [r.nisn, r.nama, r.kelas, ...kodeColumns.map(k => r.scores[k])].join('\t')
        );
        const tsv = [headerLine, ...bodyLines].join('\n');

        let copiedOk = true;
        try {
          await navigator.clipboard.writeText(tsv);
        } catch (_) {
          copiedOk = legacyCopyText(tsv);
        }

        clearTimeout(copyTimer);
        let msg = copiedOk ? 'Tersalin' : 'Gagal menyalin';
        if (msg === lastCopyAnnouncement) msg += '\u00A0';
        lastCopyAnnouncement = msg;

        copyTip.textContent = '';
        copyTip.classList.add('is-visible');
        window.requestAnimationFrame(() => { copyTip.textContent = msg; });
        copyTimer = window.setTimeout(() => {
          copyTip.classList.remove('is-visible');
          copyTip.textContent = '';
        }, 2200);
      });

      xlsxBtn.addEventListener('click', async () => {
        if (!akademikMatrix) return;
        xlsxBtn.disabled = true;
        try {
          const excelMod = await import('exceljs');
          const ExcelJS = excelMod.default || excelMod;
          const wb = new ExcelJS.Workbook();
          const ws = wb.addWorksheet('Nilai_Akademik');
          ws.addRow(['NIS', 'NISN', 'Nama Siswa', 'Kelas', 'Tahun Pelajaran', 'Semester', ...kodeColumns]);
          ws.getRow(1).font = { bold: true };
          akademikMatrix.forEach((r) => {
            ws.addRow([
              r.nis, r.nisn, r.nama, r.kelas, tp, sem,
              ...kodeColumns.map(k => (r.scores[k] !== '' ? Number(r.scores[k]) : null))
            ]);
          });
          ws.getColumn(2).width = 14;
          ws.getColumn(3).width = 28;
          const buf = await wb.xlsx.writeBuffer();
          triggerExcelDownload(buf, `Nilai_Akademik_${kelasRekap.replace(/\s+/g, '_')}_Sem_${sem}.xlsx`);
        } catch (err) {
          showBanner(err.message, 'is-error');
        } finally {
          xlsxBtn.disabled = false;
        }
      });
    } catch (err) {
      tableSlot.innerHTML = `
        <div class="state-box">
          <div class="state-box-title" style="color:var(--status-err-fg);">Gagal memuat rekap Nilai_Akademik</div>
          <p class="state-box-desc">${escapeHtml(err.message)}</p>
        </div>
      `;
    }
  }

  function switchTab(tabName) {
    activeTab = tabName;
    tabBtns.forEach((b) => {
      const sel = b.dataset.tab === tabName;
      b.setAttribute('aria-selected', sel ? 'true' : 'false');
      if (sel) stageSlot.setAttribute('aria-labelledby', b.id);
    });
    showBanner('');
    if (tabName === 'tp') renderTpErapor(stageSlot, { kelasList, mapelMeta, selectedKelas, selectedMapel, tp, sem, tpDrafts, canUseAi: user.role !== 'KEPSEK' });
    else if (tabName === 'akademik') renderAkademikTab();
    else if (tabName === 'catatan') renderCatatanWaliErapor(stageSlot, {
      kelasList,
      mapelMeta,
      selectedKelas,
      tp,
      sem,
      user,
      cfg,
      kepsek,
      onKelasChange: (k) => { selectedKelas = k; appState.selectedKelas = k; }
    });
    else loadFeederData();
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

  switchTab(activeTab);
}
