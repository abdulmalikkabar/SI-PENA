import { callApi } from '../lib/api.js';
import { escapeHtml, iconSvg } from '../lib/ui.js';
import { printPromesA4, printProtaA4 } from '../print/protaPromesPrint.js';
import { printCoverPerangkatAjar } from '../print/coverPerangkatPrint.js';
import { isMapelApplicableForKelas } from '../../lib/jadwalEngine.js';

export function renderProtaPromesPanel({
  host,
  kelas,
  tahunPelajaran,
  defaultSemester,
  mapelMeta,
  config = {},
  kepsek = null,
  user,
  onOpenAtpTab
}) {
  const mapelOptions = (mapelMeta || [])
    .filter(m => isMapelApplicableForKelas(m, kelas))
    .map(m => m.mapel_db_gtk || m.nama_cetak_pts)
    .filter(Boolean);
  let selectedMapel = mapelOptions[0] || 'Pendidikan Pancasila';
  let activeMode = 'prota'; // 'prota' | 'promes'
  let selectedSem = String(defaultSemester || 'I').toUpperCase() === 'II' ? 'II' : 'I';
  let data = null;

  const loadData = async () => {
    host.innerHTML = `<div class="state-box" aria-busy="true"><div class="state-box-title">Menyusun Prota &amp; Promes otomatis dari Data ATP + Jadwal Pelajaran x Kalender...</div></div>`;
    try {
      data = await callApi('getProtaPromesData', {
        tahunPelajaran,
        semester: selectedSem,
        kelas,
        mapel: selectedMapel
      });
      draw();
    } catch (err) {
      host.innerHTML = `
        <div class="state-box">
          <div class="state-box-title" style="color:var(--status-err-fg);">Gagal menyusun Prota &amp; Promes</div>
          <p class="state-box-desc">${escapeHtml(err.message)}</p>
        </div>
      `;
    }
  };

  const renderProtaSection = () => {
    const p = data.prota;
    const polaText = p.polaPertemuan.length ? `Pola: ${p.polaPertemuan.join('+')}` : 'Isi tab Jadwal 6 Hari dulu';

    const renderSemRows = (rows, semLabel, totalJp, targetJp) => {
      if (rows.length === 0) {
        return `<tr><td colspan="6" style="text-align:center;color:var(--ink-muted);padding:16px;">Belum ada Data ATP Semester ${escapeHtml(semLabel)}.</td></tr>`;
      }
      return `
        ${rows.map(r => `
          <tr>
            <td class="mono">${r.no}</td>
            <td class="mono">${escapeHtml(r.noAtp)}</td>
            <td>${escapeHtml(r.tp)}</td>
            <td>
              <strong>${escapeHtml(r.materi || '-')}</strong>
              ${r.subMateri ? `<div style="font-size:0.75rem;color:var(--ink-muted);">${escapeHtml(r.subMateri)}</div>` : ''}
            </td>
            <td class="mono"><strong>${r.alokasiJp} JP</strong></td>
            <td style="font-size:0.8125rem;">${escapeHtml(r.dimensiProfil || '-')}</td>
          </tr>
        `).join('')}
        <tr style="background:var(--surface-2);font-weight:600;">
          <td colspan="4" style="text-align:right;">Subtotal Semester ${escapeHtml(semLabel)} ${targetJp > 0 ? `(Target Jadwal x Kalender: ${targetJp} JP)` : ''}</td>
          <td class="mono">${totalJp} JP</td>
          <td>${targetJp > 0 ? (totalJp === targetJp ? '<span class="tag tag-ok">Sesuai Jadwal</span>' : `<span class="tag tag-warn">Selisih ${totalJp - targetJp > 0 ? '+' : ''}${totalJp - targetJp} JP</span>`) : ''}</td>
        </tr>
      `;
    };

    return `
      <div class="summary-strip" style="margin-bottom:16px;">
        <div class="summary-cell">
          <div class="summary-label">Acuan JJM Jadwal Pelajaran</div>
          <div class="summary-value">${p.hasSchedule ? `${p.jpPerMinggu} JP/mg` : 'Belum ada'}</div>
          <div class="summary-note">${escapeHtml(polaText)}</div>
        </div>
        <div class="summary-cell">
          <div class="summary-label">Total Alokasi Prota (1 Tahun)</div>
          <div class="summary-value">${p.totalJpTahun} JP</div>
          <div class="summary-note">Sem I: ${p.totalJpS1} JP | Sem II: ${p.totalJpS2} JP</div>
        </div>
        <div class="summary-cell">
          <div class="summary-label">Target JP Efektif (Jadwal x Kalender)</div>
          <div class="summary-value">${p.hasSchedule ? `${p.targetTahun} JP` : '-'}</div>
          <div class="summary-note">${p.hasSchedule ? `Sem I: ${p.targetS1} JP | Sem II: ${p.targetS2} JP` : 'Menunggu Jadwal Pelajaran'}</div>
        </div>
        <div class="summary-cell">
          <div class="summary-label">Pekan Efektif (Kalender)</div>
          <div class="summary-value">${p.pekanEfektifS1 + p.pekanEfektifS2} pekan</div>
          <div class="summary-note">Sem I: ${p.pekanEfektifS1} pk | Sem II: ${p.pekanEfektifS2} pk</div>
        </div>
      </div>

      ${p.hasSchedule && (p.selisihS1 !== 0 || p.selisihS2 !== 0) && p.allRows.length > 0 ? `
        <div class="notice-banner is-warning" style="margin-bottom:16px;display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;">
          <div>
            <strong>Alokasi JP ATP belum sama persis dengan Target JP Jadwal.</strong>
            Buka tab <strong>2. Data ATP</strong> lalu klik <em>Sesuaikan JP ATP ke Jadwal</em> agar Prota &amp; Promes pas 100%.
          </div>
          <button type="button" id="btn-pp-goto-atp" class="btn btn-tertiary btn-sm">Buka Tab Data ATP</button>
        </div>
      ` : ''}

      <div tabindex="0" role="region" aria-label="Tabel Program Tahunan" class="table-wrapper">
        <table class="data-table">
          <thead>
            <tr>
              <th scope="col" style="width:46px;">No</th>
              <th scope="col" style="width:74px;">Kode TP</th>
              <th scope="col">Tujuan Pembelajaran</th>
              <th scope="col">Materi / Submateri</th>
              <th scope="col" style="width:86px;">Alokasi</th>
              <th scope="col">Dimensi Profil Lulusan</th>
            </tr>
          </thead>
          <tbody>
            <tr style="background:var(--surface-1);"><td colspan="6"><strong>SEMESTER I (GANJIL)</strong></td></tr>
            ${renderSemRows(p.rowsSem1, 'I', p.totalJpS1, p.targetS1)}
            <tr style="background:var(--surface-1);"><td colspan="6"><strong>SEMESTER II (GENAP)</strong></td></tr>
            ${renderSemRows(p.rowsSem2, 'II', p.totalJpS2, p.targetS2)}
          </tbody>
        </table>
      </div>
    `;
  };

  const renderPromesSection = () => {
    const pr = data.promes;
    const polaText = pr.polaPertemuan.length ? `Pola: ${pr.polaPertemuan.join('+')}` : 'Estimasi default';

    return `
      <div class="summary-strip" style="margin-bottom:16px;">
        <div class="summary-cell">
          <div class="summary-label">Acuan JJM Jadwal Pelajaran</div>
          <div class="summary-value">${pr.jpPerMinggu} JP/mg</div>
          <div class="summary-note">${escapeHtml(polaText)}</div>
        </div>
        <div class="summary-cell">
          <div class="summary-label">Kapasitas Promes Sem ${escapeHtml(pr.semester)}</div>
          <div class="summary-value">${pr.kapasitasJp} JP</div>
          <div class="summary-note">${pr.totalMingguEfektif} pekan efektif terjadwal</div>
        </div>
        <div class="summary-cell">
          <div class="summary-label">JP ATP Terjadwal</div>
          <div class="summary-value">${pr.terjadwalJp} / ${pr.totalJpAtp} JP</div>
          <div class="summary-note">${pr.belumTerjadwalJp > 0 ? `Belum terjadwal: ${pr.belumTerjadwalJp} JP` : `Sisa kapasitas: ${pr.sisaKapasitasJp} JP`}</div>
        </div>
      </div>

      ${pr.belumTerjadwalJp > 0 ? `
        <div class="notice-banner is-warning" style="margin-bottom:16px;">
          Terdapat <strong>${pr.belumTerjadwalJp} JP</strong> yang melebihi kapasitas minggu efektif semester ini. Sesuaikan alokasi JP di tab <strong>2. Data ATP</strong>.
        </div>
      ` : ''}

      <div tabindex="0" role="region" aria-label="Matriks Program Semester" class="table-wrapper">
        <table class="data-table" style="font-size:0.8125rem;">
          <thead>
            <tr>
              <th scope="col" rowspan="2" style="width:42px;">No</th>
              <th scope="col" rowspan="2" style="width:68px;">Kode</th>
              <th scope="col" rowspan="2" style="min-width:220px;">Tujuan Pembelajaran &amp; Materi</th>
              <th scope="col" rowspan="2" style="width:52px;">JP</th>
              ${pr.months.map(m => `<th scope="colgroup" colspan="5" style="text-align:center;">${escapeHtml(m)}</th>`).join('')}
            </tr>
            <tr>
              ${pr.weekColumns.map(c => {
                const bg = c.statusMinggu === 'LIBUR' || c.statusMinggu === 'NONREGULER'
                  ? 'background:var(--status-err-bg);color:var(--status-err-fg);'
                  : (c.statusMinggu === 'ASESMEN' ? 'background:var(--status-info-bg);color:var(--status-info-fg);' : '');
                return `<th scope="col" style="text-align:center;min-width:26px;padding:4px 2px;${bg}" title="${escapeHtml(c.kegiatanPenting || c.statusMinggu)}">${c.minggu}</th>`;
              }).join('')}
            </tr>
          </thead>
          <tbody>
            ${pr.rows.length === 0 ? `
              <tr><td colspan="34" style="text-align:center;color:var(--ink-muted);padding:20px;">Belum ada Data ATP untuk Semester ${escapeHtml(pr.semester)}.</td></tr>
            ` : pr.rows.map(r => `
              <tr>
                <td class="mono">${r.no}</td>
                <td class="mono">${escapeHtml(r.noAtp)}</td>
                <td>
                  <div>${escapeHtml(r.tp)}</div>
                  ${r.materi ? `<div style="font-size:0.75rem;color:var(--ink-muted);"><strong>${escapeHtml(r.materi)}</strong> (${escapeHtml(r.mulai)} s.d. ${escapeHtml(r.selesai)})</div>` : ''}
                </td>
                <td class="mono"><strong>${r.alokasiJp}</strong></td>
                ${pr.weekColumns.map(c => {
                  const jp = r.alokasiMingguan[c.key] || 0;
                  if (jp > 0) return `<td class="mono" style="text-align:center;font-weight:700;background:var(--status-info-bg);color:var(--status-info-fg);">${jp}</td>`;
                  if (!c.exists) return `<td style="background:var(--surface-2);"></td>`;
                  if (c.statusMinggu === 'LIBUR' || c.statusMinggu === 'NONREGULER') return `<td style="background:var(--status-err-bg);" title="${escapeHtml(c.kegiatanPenting || 'Libur')}"></td>`;
                  if (c.statusMinggu === 'ASESMEN') return `<td style="background:var(--status-warn-bg);" title="${escapeHtml(c.kegiatanPenting || 'Asesmen')}"></td>`;
                  return '<td></td>';
                }).join('')}
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    `;
  };

  const draw = () => {
    if (!data) return;
    host.innerHTML = `
      <div class="toolbar-row" style="margin-bottom:16px;">
        <div class="field" style="flex:2 1 240px;">
          <label for="pp-mapel-sel">Mata Pelajaran</label>
          <select id="pp-mapel-sel">
            ${mapelOptions.map(m => `<option value="${escapeHtml(m)}" ${m === selectedMapel ? 'selected' : ''}>${escapeHtml(m)}</option>`).join('')}
          </select>
        </div>
        <div class="field">
          <label for="pp-mode-sel">Dokumen Otomatis</label>
          <select id="pp-mode-sel">
            <option value="prota" ${activeMode === 'prota' ? 'selected' : ''}>Program Tahunan (Prota 1 Tahun)</option>
            <option value="promes" ${activeMode === 'promes' ? 'selected' : ''}>Program Semester (Promes Mingguan)</option>
          </select>
        </div>
        ${activeMode === 'promes' ? `
          <div class="field">
            <label for="pp-sem-sel">Semester Promes</label>
            <select id="pp-sem-sel">
              <option value="I" ${selectedSem === 'I' ? 'selected' : ''}>Semester I (Juli s.d. Desember)</option>
              <option value="II" ${selectedSem === 'II' ? 'selected' : ''}>Semester II (Januari s.d. Juni)</option>
            </select>
          </div>
        ` : ''}
      </div>

      <div class="panel" style="margin-bottom:16px;display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:flex-end;">
        <button type="button" id="btn-print-cover-prota" class="btn btn-ghost btn-sm">
          ${iconSvg('print')}
          <span>Cover Prota</span>
        </button>
        <button type="button" id="btn-print-cover-promes" class="btn btn-ghost btn-sm">
          ${iconSvg('print')}
          <span>Cover Promes Sem ${escapeHtml(selectedSem)}</span>
        </button>
        <button type="button" id="btn-print-prota" class="btn btn-primary btn-sm" ${data.prota.allRows.length === 0 ? 'disabled' : ''}>
          ${iconSvg('print')}
          <span>Cetak Prota</span>
        </button>
        <button type="button" id="btn-print-promes" class="btn btn-secondary btn-sm" ${data.promes.rows.length === 0 ? 'disabled' : ''}>
          ${iconSvg('print')}
          <span>Cetak Promes Sem ${escapeHtml(selectedSem)}</span>
        </button>
      </div>

      ${activeMode === 'prota' ? renderProtaSection() : renderPromesSection()}
    `;

    host.querySelector('#pp-mapel-sel')?.addEventListener('change', (e) => {
      selectedMapel = e.target.value;
      loadData();
    });
    host.querySelector('#pp-mode-sel')?.addEventListener('change', (e) => {
      activeMode = e.target.value;
      draw();
    });
    host.querySelector('#pp-sem-sel')?.addEventListener('change', (e) => {
      selectedSem = e.target.value;
      loadData();
    });
    host.querySelector('#btn-print-cover-prota')?.addEventListener('click', () => {
      printCoverPerangkatAjar({
        jenis: 'PROTA',
        kelas,
        fase: data?.fase || '',
        mapel: selectedMapel,
        tahunPelajaran,
        semester: selectedSem,
        namaGuru: user?.nama || data?.waliKelas?.nama || '.........................',
        nipGuru: user?.nip || data?.waliKelas?.nip || '-',
        kepsek: data?.kepsek || kepsek,
        config: data?.config || config
      });
    });
    host.querySelector('#btn-print-cover-promes')?.addEventListener('click', () => {
      printCoverPerangkatAjar({
        jenis: 'PROMES',
        kelas,
        fase: data?.fase || '',
        mapel: selectedMapel,
        tahunPelajaran,
        semester: selectedSem,
        namaGuru: user?.nama || data?.waliKelas?.nama || '.........................',
        nipGuru: user?.nip || data?.waliKelas?.nip || '-',
        kepsek: data?.kepsek || kepsek,
        config: data?.config || config
      });
    });
    host.querySelector('#btn-print-prota')?.addEventListener('click', () => printProtaA4({ data, user }));
    host.querySelector('#btn-print-promes')?.addEventListener('click', () => printPromesA4({ data, user }));
    host.querySelector('#btn-pp-goto-atp')?.addEventListener('click', () => onOpenAtpTab?.());
  };

  loadData();
}
