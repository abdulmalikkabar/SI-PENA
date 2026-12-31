import { callApi, getSession } from '../lib/api.js';
import { escapeHtml, iconSvg, showConfirmDialog } from '../lib/ui.js';
import { extractDocxFromBuffer } from '../../lib/docxParser.js';
import {
  parseStrukturKurikulumConfig,
  normalizeStrukturKurikulum
} from '../../lib/strukturKurikulumEngine.js';
import { printHtmlDocument } from '../print/absenPrint.js';

const ROMAN_GRADE = { '1': 'I', '2': 'II', '3': 'III', '4': 'IV', '5': 'V', '6': 'VI' };

function fmtNumId(n) {
  const num = Number(n || 0);
  if (!num) return '-';
  return num.toLocaleString('id-ID');
}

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
          jpByKelas: { '1': 0, '2': 0, '3': 0, '4': 0, '5': 0, '6': 0 },
          koByKelas: { '1': 0, '2': 0, '3': 0, '4': 0, '5': 0, '6': 0 }
        });
      }
      rowMap.get(key).jpByKelas[kStr] = Number(item.jp || 0);
      rowMap.get(key).koByKelas[kStr] = Number(item.jpKo || 0);
    }
  }
  return Array.from(rowMap.values());
}

function buildStrukturFromState(meta, matrixRows, mingguByKelas) {
  const tingkat = {};
  for (let k = 1; k <= 6; k++) {
    const kStr = String(k);
    const mapel = [];
    let sumIn = 0;
    let sumKo = 0;
    for (const r of matrixRows) {
      const nama = String(r.mapel || '').trim();
      const jp = Math.max(0, Math.min(20, Math.round(Number(r.jpByKelas?.[kStr] || 0))));
      const jpKo = Math.max(0, Math.min(10, Math.round(Number(r.koByKelas?.[kStr] || 0))));
      if (nama && (jp > 0 || jpKo > 0)) {
        mapel.push({ mapel: nama, kategori: r.kategori || 'WAJIB', jp, jpKo });
        sumIn += jp;
        sumKo += jpKo;
      }
    }
    tingkat[kStr] = {
      mingguPerTahun: Math.max(16, Math.min(48, Math.round(Number(mingguByKelas?.[kStr] || (k === 6 ? 32 : 36))))),
      totalIN: sumIn,
      totalKO: sumKo,
      mapel
    };
  }
  return normalizeStrukturKurikulum({
    ...meta,
    tingkat
  });
}

function computeGradeGroups(matrixRows, kStr) {
  const wajib = [];
  const pilihan = [];
  const mulok = [];
  matrixRows.forEach((row, idx) => {
    const jpIn = Math.max(0, Math.round(Number(row.jpByKelas?.[kStr] || 0)));
    const jpKo = Math.max(0, Math.round(Number(row.koByKelas?.[kStr] || 0)));
    const entry = { row, idx, jpIn, jpKo, totalMg: jpIn + jpKo };
    if (row.kategori === 'PILIHAN') pilihan.push(entry);
    else if (row.kategori === 'MULOK') mulok.push(entry);
    else wajib.push(entry);
  });

  const sumOf = (arr) => ({
    inMg: arr.reduce((s, x) => s + x.jpIn, 0),
    koMg: arr.reduce((s, x) => s + x.jpKo, 0),
    totMg: arr.reduce((s, x) => s + x.totalMg, 0)
  });

  const subWajib = sumOf(wajib);
  const subPilihan = sumOf(pilihan);
  const subMulok = sumOf(mulok);
  const grand = {
    inMg: subWajib.inMg + subPilihan.inMg + subMulok.inMg,
    koMg: subWajib.koMg + subPilihan.koMg + subMulok.koMg,
    totMg: subWajib.totMg + subPilihan.totMg + subMulok.totMg
  };
  return { wajib, pilihan, mulok, subWajib, subPilihan, subMulok, grand };
}

function printStrukturKurikulumA4({ meta, matrixRows, mingguByKelas, selectedKelasFilter, config = {} }) {
  const grades = selectedKelasFilter === 'ALL' ? ['1', '2', '3', '4', '5', '6'] : [String(selectedKelasFilter)];
  const namaSekolah = config.nama_sekolah || 'SDN 15 BUNGA PASANG';

  const sheetsHtml = grades.map((kStr, gIdx) => {
    const mg = Number(mingguByKelas[kStr] || (kStr === '6' ? 32 : 36));
    const { wajib, pilihan, mulok, subWajib, subPilihan, subMulok, grand } = computeGradeGroups(matrixRows, kStr);
    const activeWajib = wajib.filter(x => x.jpIn > 0 || x.jpKo > 0);
    const activePilihan = pilihan.filter(x => x.jpIn > 0 || x.jpKo > 0);
    const activeMulok = mulok.filter(x => x.jpIn > 0 || x.jpKo > 0);

    let no = 1;
    const renderPrintRow = (x) => `
      <tr>
        <td class="c">${no++}</td>
        <td>${escapeHtml(x.row.mapel)}</td>
        <td class="c b">${fmtNumId(x.jpIn * mg)}</td>
        <td class="c b">${fmtNumId(x.jpKo * mg)}</td>
        <td class="c b">${fmtNumId(x.totalMg * mg)}</td>
        <td class="c b">${x.jpIn || '-'}</td>
        <td class="c b">${x.jpKo || '-'}</td>
        <td class="c b">${x.totalMg || '-'}</td>
      </tr>
    `;

    return `
      <section class="page-sheet" ${gIdx > 0 ? 'style="page-break-before:always;"' : ''}>
        <div class="sk-print-title">
          Tabel ${kStr}. Alokasi Waktu Mata Pelajaran ${escapeHtml(namaSekolah)} Kelas ${ROMAN_GRADE[kStr]}<br>
          <span>(Asumsi 1 Tahun = ${mg} minggu dan 1 JP = ${meta.durasiJpMenit} menit)</span>
        </div>
        <div class="sk-print-sub">Acuan: ${escapeHtml(meta.namaDokumen)} | ${escapeHtml(meta.nomorSurat)} | TP ${escapeHtml(meta.tahunBerlaku)}</div>
        <table class="sk-tbl">
          <thead>
            <tr>
              <th rowspan="1" class="th-warm" style="width:8mm;">No</th>
              <th class="th-warm">Mata Pelajaran</th>
              <th class="th-warm" style="width:20mm;">Alokasi Intrakurikuler Per Tahun</th>
              <th class="th-warm" style="width:20mm;">Alokasi Kokurikuler Per Tahun</th>
              <th class="th-warm" style="width:18mm;">Total JP Per Tahun</th>
              <th class="th-hl" style="width:20mm;">Alokasi Intrakurikuler Per Minggu</th>
              <th class="th-hl" style="width:20mm;">Alokasi Kokurikuler Per Minggu</th>
              <th class="th-hl" style="width:18mm;">Total JP Per Minggu</th>
            </tr>
          </thead>
          <tbody>
            <tr class="tr-grp"><td colspan="8">Mata Pelajaran Wajib</td></tr>
            ${activeWajib.map(renderPrintRow).join('')}
            <tr class="tr-sub">
              <td></td>
              <td>Total JP Mata Pelajaran Wajib</td>
              <td class="c">${fmtNumId(subWajib.inMg * mg)}</td>
              <td class="c">${fmtNumId(subWajib.koMg * mg)}</td>
              <td class="c">${fmtNumId(subWajib.totMg * mg)}</td>
              <td class="c">${subWajib.inMg}</td>
              <td class="c">${subWajib.koMg || '-'}</td>
              <td class="c">${subWajib.totMg}</td>
            </tr>
            ${activePilihan.length ? `
              <tr class="tr-grp"><td colspan="8">Mata Pelajaran Pilihan</td></tr>
              ${activePilihan.map(renderPrintRow).join('')}
            ` : ''}
            ${activeMulok.length ? `
              <tr class="tr-grp"><td colspan="8">Muatan Lokal</td></tr>
              ${activeMulok.map(renderPrintRow).join('')}
            ` : ''}
            <tr class="tr-grand">
              <td></td>
              <td>Total JP Mata Pelajaran Wajib${activePilihan.length ? ' + Pilihan' : ''}${activeMulok.length ? ' + Muatan Lokal' : ''}</td>
              <td class="c">${fmtNumId(grand.inMg * mg)}</td>
              <td class="c">${fmtNumId(grand.koMg * mg)}</td>
              <td class="c">${fmtNumId(grand.totMg * mg)}</td>
              <td class="c">${grand.inMg}</td>
              <td class="c">${grand.koMg || '-'}</td>
              <td class="c">${grand.totMg}</td>
            </tr>
          </tbody>
        </table>
      </section>
    `;
  }).join('');

  const html = `<!doctype html>
<html lang="id">
<head>
  <meta charset="UTF-8">
  <title>Struktur Kurikulum ${selectedKelasFilter === 'ALL' ? 'Kelas 1-6' : `Kelas ${selectedKelasFilter}`}</title>
  <style>
    @page { size: A4 portrait; margin: 0; }
    * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    body { font-family: 'Segoe UI', Arial, sans-serif; color: #111827; font-size: 9.5pt; }
    .sk-print-title { text-align: center; font-weight: 700; font-size: 11pt; margin-bottom: 3px; line-height: 1.35; }
    .sk-print-title span { font-size: 9.5pt; font-weight: 600; }
    .sk-print-sub { text-align: center; font-size: 8.5pt; color: #4b5563; margin-bottom: 10px; }
    .sk-tbl { width: 100%; border-collapse: collapse; font-size: 9pt; }
    .sk-tbl th, .sk-tbl td { border: 1px solid #1f2937; padding: 5px 6px; vertical-align: middle; }
    .sk-tbl th { font-weight: 700; text-align: center; font-size: 8.5pt; line-height: 1.25; }
    .th-warm { background: #f8d4b4; color: #111827; }
    .th-hl { background: #fef08a; color: #111827; }
    .tr-grp td { font-weight: 700; background: #f3f4f6; }
    .tr-sub td { font-weight: 700; background: #f9fafb; }
    .tr-grand td { font-weight: 700; background: #e5edf8; }
    .c { text-align: center; }
    .b { font-weight: 700; }
  </style>
</head>
<body>${sheetsHtml}</body>
</html>`;

  printHtmlDocument(html, { title: `Struktur Kurikulum ${selectedKelasFilter === 'ALL' ? 'Kelas 1-6' : `Kelas ${selectedKelasFilter}`}` });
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
  let mingguByKelas = {
    '1': current.tingkat['1'].mingguPerTahun || 36,
    '2': current.tingkat['2'].mingguPerTahun || 36,
    '3': current.tingkat['3'].mingguPerTahun || 36,
    '4': current.tingkat['4'].mingguPerTahun || 36,
    '5': current.tingkat['5'].mingguPerTahun || 36,
    '6': current.tingkat['6'].mingguPerTahun || 32
  };
  let selectedKelasFilter = '1';
  let showJuknisConfig = false;
  let aiStatusMsg = '';
  let aiStatusKind = 'is-info';

  function renderPerKelasTable(kStr) {
    const mg = Number(mingguByKelas[kStr] || (kStr === '6' ? 32 : 36));
    const { wajib, pilihan, mulok, subWajib, subPilihan, subMulok, grand } = computeGradeGroups(matrixRows, kStr);
    let rowNo = 1;

    const renderDataRow = (x) => `
      <tr data-row-idx="${x.idx}">
        <td class="mono" style="text-align:center;padding:6px 4px;">${rowNo++}</td>
        <td style="padding:6px 8px;">
          <div style="display:flex;gap:6px;align-items:center;">
            <input type="text" class="sk-inp-mapel" data-idx="${x.idx}" value="${escapeHtml(x.row.mapel)}" style="flex:1;min-width:150px;padding:6px 8px;">
            <select class="sk-sel-kat" data-idx="${x.idx}" style="width:92px;padding:6px 4px;" aria-label="Kategori ${escapeHtml(x.row.mapel)}">
              <option value="WAJIB" ${x.row.kategori === 'WAJIB' ? 'selected' : ''}>WAJIB</option>
              <option value="PILIHAN" ${x.row.kategori === 'PILIHAN' ? 'selected' : ''}>PILIHAN</option>
              <option value="MULOK" ${x.row.kategori === 'MULOK' ? 'selected' : ''}>MULOK</option>
            </select>
          </div>
        </td>
        <td class="mono sk-cell-in-yr" data-idx="${x.idx}" style="text-align:center;font-weight:600;padding:6px 6px;">${fmtNumId(x.jpIn * mg)}</td>
        <td class="mono sk-cell-ko-yr" data-idx="${x.idx}" style="text-align:center;font-weight:600;padding:6px 6px;">${fmtNumId(x.jpKo * mg)}</td>
        <td class="mono sk-cell-tot-yr" data-idx="${x.idx}" style="text-align:center;font-weight:700;padding:6px 6px;">${fmtNumId(x.totalMg * mg)}</td>
        <td style="text-align:center;padding:6px 4px;background:rgba(250, 204, 21, 0.14);">
          <input
            type="number"
            min="0"
            max="20"
            class="score-grid-input sk-inp-jp"
            data-idx="${x.idx}"
            data-kls="${kStr}"
            value="${x.jpIn}"
            style="width:58px;text-align:center;padding:5px 4px;"
            aria-label="Intrakurikuler per minggu ${escapeHtml(x.row.mapel)} Kelas ${kStr}"
          >
        </td>
        <td style="text-align:center;padding:6px 4px;background:rgba(250, 204, 21, 0.14);">
          <input
            type="number"
            min="0"
            max="10"
            class="score-grid-input sk-inp-ko-mapel"
            data-idx="${x.idx}"
            data-kls="${kStr}"
            value="${x.jpKo}"
            style="width:54px;text-align:center;padding:5px 4px;"
            aria-label="Kokurikuler per minggu ${escapeHtml(x.row.mapel)} Kelas ${kStr}"
          >
        </td>
        <td class="mono sk-cell-tot-mg" data-idx="${x.idx}" style="text-align:center;font-weight:700;padding:6px 6px;background:rgba(250, 204, 21, 0.14);">${x.totalMg || '-'}</td>
        <td style="text-align:center;padding:6px 4px;">
          <button type="button" class="btn btn-ghost btn-sm sk-btn-del" data-idx="${x.idx}" aria-label="Hapus baris ${escapeHtml(x.row.mapel)}">&times;</button>
        </td>
      </tr>
    `;

    return `
      <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px;margin-bottom:10px;padding:10px 12px;border-radius:8px;background:var(--surface-subtle);">
        <div>
          <strong>Tabel ${kStr}. Alokasi Waktu Mata Pelajaran SD Kelas ${ROMAN_GRADE[kStr]}</strong>
          <div style="font-size:0.8125rem;color:var(--ink-muted);">
            Asumsi 1 Tahun = <strong>${mg} minggu</strong> dan 1 JP = <strong>${meta.durasiJpMenit} menit</strong>. Ubah angka kolom Per Minggu untuk menghitung otomatis Per Tahun.
          </div>
        </div>
        <div style="display:flex;align-items:center;gap:8px;">
          <label for="sk-minggu-kls" style="font-size:0.8125rem;font-weight:600;white-space:nowrap;">Minggu / Tahun:</label>
          <input type="number" id="sk-minggu-kls" min="16" max="48" value="${mg}" style="width:74px;text-align:center;padding:6px 8px;">
        </div>
      </div>

      <div tabindex="0" role="region" aria-label="Tabel Alokasi Waktu Mata Pelajaran Kelas ${kStr}" class="table-wrapper">
        <table class="data-table" style="width:100%;">
          <thead>
            <tr>
              <th scope="col" rowspan="2" style="width:44px;text-align:center;vertical-align:middle;">No</th>
              <th scope="col" rowspan="2" style="width:36%;min-width:250px;vertical-align:middle;">Mata Pelajaran &amp; Kategori</th>
              <th scope="colgroup" colspan="3" style="text-align:center;white-space:normal;padding:6px 4px;border-bottom:1px solid var(--border-subtle);">Alokasi Per Tahun (${mg} mg)</th>
              <th scope="colgroup" colspan="3" style="text-align:center;white-space:normal;padding:6px 4px;background:rgba(250, 204, 21, 0.24);border-bottom:1px solid var(--border-subtle);">Alokasi Per Minggu</th>
              <th scope="col" rowspan="2" style="width:54px;text-align:center;vertical-align:middle;">Aksi</th>
            </tr>
            <tr>
              <th scope="col" style="text-align:center;width:9%;white-space:normal;padding:5px 4px;">Intra</th>
              <th scope="col" style="text-align:center;width:9%;white-space:normal;padding:5px 4px;">Ko</th>
              <th scope="col" style="text-align:center;width:9%;white-space:normal;padding:5px 4px;">Total</th>
              <th scope="col" style="text-align:center;width:10%;white-space:normal;padding:5px 4px;background:rgba(250, 204, 21, 0.24);">Intra</th>
              <th scope="col" style="text-align:center;width:10%;white-space:normal;padding:5px 4px;background:rgba(250, 204, 21, 0.24);">Ko</th>
              <th scope="col" style="text-align:center;width:9%;white-space:normal;padding:5px 4px;background:rgba(250, 204, 21, 0.24);">Total</th>
            </tr>
          </thead>
          <tbody>
            <tr style="background:var(--surface-subtle);font-weight:700;">
              <td></td>
              <td colspan="8">Mata Pelajaran Wajib</td>
            </tr>
            ${wajib.map(renderDataRow).join('')}
            <tr style="font-weight:700;background:var(--surface-subtle);">
              <td></td>
              <td>Total JP Mata Pelajaran Wajib</td>
              <td class="mono" style="text-align:center;" id="sk-sub-wajib-inyr">${fmtNumId(subWajib.inMg * mg)}</td>
              <td class="mono" style="text-align:center;" id="sk-sub-wajib-koyr">${fmtNumId(subWajib.koMg * mg)}</td>
              <td class="mono" style="text-align:center;" id="sk-sub-wajib-totyr">${fmtNumId(subWajib.totMg * mg)}</td>
              <td class="mono" style="text-align:center;background:rgba(250, 204, 21, 0.14);" id="sk-sub-wajib-inmg">${subWajib.inMg}</td>
              <td class="mono" style="text-align:center;background:rgba(250, 204, 21, 0.14);" id="sk-sub-wajib-komg">${subWajib.koMg || '-'}</td>
              <td class="mono" style="text-align:center;background:rgba(250, 204, 21, 0.14);" id="sk-sub-wajib-totmg">${subWajib.totMg}</td>
              <td></td>
            </tr>
            ${pilihan.length ? `
              <tr style="background:var(--surface-subtle);font-weight:700;">
                <td></td>
                <td colspan="8">Mata Pelajaran Pilihan</td>
              </tr>
              ${pilihan.map(renderDataRow).join('')}
            ` : ''}
            ${mulok.length ? `
              <tr style="background:var(--surface-subtle);font-weight:700;">
                <td></td>
                <td colspan="8">Muatan Lokal</td>
              </tr>
              ${mulok.map(renderDataRow).join('')}
            ` : ''}
          </tbody>
          <tfoot>
            <tr style="font-weight:700;background:var(--surface-2);">
              <td></td>
              <td>Total JP Mata Pelajaran Wajib${pilihan.length ? ' + Pilihan' : ''}${mulok.length ? ' + Muatan Lokal' : ''}</td>
              <td class="mono" style="text-align:center;" id="sk-grand-inyr">${fmtNumId(grand.inMg * mg)}</td>
              <td class="mono" style="text-align:center;" id="sk-grand-koyr">${fmtNumId(grand.koMg * mg)}</td>
              <td class="mono" style="text-align:center;" id="sk-grand-totyr">${fmtNumId(grand.totMg * mg)}</td>
              <td class="mono" style="text-align:center;background:rgba(250, 204, 21, 0.22);" id="sk-grand-inmg">${grand.inMg}</td>
              <td class="mono" style="text-align:center;background:rgba(250, 204, 21, 0.22);" id="sk-grand-komg">${grand.koMg || '-'}</td>
              <td class="mono" style="text-align:center;background:rgba(250, 204, 21, 0.22);" id="sk-grand-totmg">${grand.totMg}</td>
              <td></td>
            </tr>
          </tfoot>
        </table>
      </div>
    `;
  }

  function renderAllGradesTable() {
    const totalsIn = {};
    const totalsKo = {};
    for (let k = 1; k <= 6; k++) {
      const kStr = String(k);
      const { grand } = computeGradeGroups(matrixRows, kStr);
      totalsIn[kStr] = grand.inMg;
      totalsKo[kStr] = grand.koMg;
    }

    return `
      <div tabindex="0" role="region" aria-label="Tabel Ringkasan Matriks Struktur Kurikulum Kelas 1-6" class="table-wrapper">
        <table class="data-table">
          <thead>
            <tr>
              <th scope="col" style="min-width:200px;">Mata Pelajaran</th>
              <th scope="col" style="width:110px;">Kategori</th>
              ${[1, 2, 3, 4, 5, 6].map(k => `<th scope="col" style="text-align:center;width:72px;">Kls ${k} (IN)</th>`).join('')}
              <th scope="col" style="width:60px;text-align:center;">Hapus</th>
            </tr>
          </thead>
          <tbody>
            ${matrixRows.map((row, idx) => `
              <tr>
                <td><input type="text" class="sk-inp-mapel" data-idx="${idx}" value="${escapeHtml(row.mapel)}" style="width:100%;min-width:170px;"></td>
                <td>
                  <select class="sk-sel-kat" data-idx="${idx}" style="width:100%;">
                    <option value="WAJIB" ${row.kategori === 'WAJIB' ? 'selected' : ''}>WAJIB</option>
                    <option value="PILIHAN" ${row.kategori === 'PILIHAN' ? 'selected' : ''}>PILIHAN</option>
                    <option value="MULOK" ${row.kategori === 'MULOK' ? 'selected' : ''}>MULOK</option>
                  </select>
                </td>
                ${[1, 2, 3, 4, 5, 6].map(k => `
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
              <td colspan="2">Total Intrakurikuler (IN) / Minggu</td>
              ${[1, 2, 3, 4, 5, 6].map(k => `<td class="mono" style="text-align:center;" id="sk-tot-in-${k}">${totalsIn[String(k)]}</td>`).join('')}
              <td></td>
            </tr>
            <tr style="font-weight:600;">
              <td colspan="2">Total Kokurikuler (Ko) / Minggu</td>
              ${[1, 2, 3, 4, 5, 6].map(k => `<td class="mono" style="text-align:center;" id="sk-tot-ko-${k}">${totalsKo[String(k)]}</td>`).join('')}
              <td></td>
            </tr>
            <tr style="font-weight:700;background:var(--surface-2);">
              <td colspan="2">Total Keseluruhan (IN + Ko) / Minggu</td>
              ${[1, 2, 3, 4, 5, 6].map(k => `<td class="mono" style="text-align:center;" id="sk-tot-all-${k}">${totalsIn[String(k)] + totalsKo[String(k)]}</td>`).join('')}
              <td></td>
            </tr>
          </tfoot>
        </table>
      </div>
    `;
  }

  function refreshLiveCalculations() {
    if (selectedKelasFilter === 'ALL') {
      for (let k = 1; k <= 6; k++) {
        const kStr = String(k);
        const { grand } = computeGradeGroups(matrixRows, kStr);
        const elIn = panelSlot.querySelector(`#sk-tot-in-${k}`);
        const elKo = panelSlot.querySelector(`#sk-tot-ko-${k}`);
        const elAll = panelSlot.querySelector(`#sk-tot-all-${k}`);
        if (elIn) elIn.textContent = String(grand.inMg);
        if (elKo) elKo.textContent = String(grand.koMg);
        if (elAll) elAll.textContent = String(grand.totMg);
      }
      return;
    }

    const kStr = String(selectedKelasFilter);
    const mg = Number(mingguByKelas[kStr] || (kStr === '6' ? 32 : 36));
    matrixRows.forEach((row, idx) => {
      const jpIn = Math.max(0, Math.round(Number(row.jpByKelas?.[kStr] || 0)));
      const jpKo = Math.max(0, Math.round(Number(row.koByKelas?.[kStr] || 0)));
      const totMg = jpIn + jpKo;
      const cInYr = panelSlot.querySelector(`.sk-cell-in-yr[data-idx="${idx}"]`);
      const cKoYr = panelSlot.querySelector(`.sk-cell-ko-yr[data-idx="${idx}"]`);
      const cTotYr = panelSlot.querySelector(`.sk-cell-tot-yr[data-idx="${idx}"]`);
      const cTotMg = panelSlot.querySelector(`.sk-cell-tot-mg[data-idx="${idx}"]`);
      if (cInYr) cInYr.textContent = fmtNumId(jpIn * mg);
      if (cKoYr) cKoYr.textContent = fmtNumId(jpKo * mg);
      if (cTotYr) cTotYr.textContent = fmtNumId(totMg * mg);
      if (cTotMg) cTotMg.textContent = totMg ? String(totMg) : '-';
    });

    const { subWajib, grand } = computeGradeGroups(matrixRows, kStr);
    const setTxt = (id, val) => {
      const el = panelSlot.querySelector(`#${id}`);
      if (el) el.textContent = String(val);
    };
    setTxt('sk-sub-wajib-inyr', fmtNumId(subWajib.inMg * mg));
    setTxt('sk-sub-wajib-koyr', fmtNumId(subWajib.koMg * mg));
    setTxt('sk-sub-wajib-totyr', fmtNumId(subWajib.totMg * mg));
    setTxt('sk-sub-wajib-inmg', subWajib.inMg);
    setTxt('sk-sub-wajib-komg', subWajib.koMg || '-');
    setTxt('sk-sub-wajib-totmg', subWajib.totMg);
    setTxt('sk-grand-inyr', fmtNumId(grand.inMg * mg));
    setTxt('sk-grand-koyr', fmtNumId(grand.koMg * mg));
    setTxt('sk-grand-totyr', fmtNumId(grand.totMg * mg));
    setTxt('sk-grand-inmg', grand.inMg);
    setTxt('sk-grand-komg', grand.koMg || '-');
    setTxt('sk-grand-totmg', grand.totMg);
  }

  function draw() {
    panelSlot.innerHTML = `
      <details id="sk-juknis-details" class="panel" style="margin-bottom:14px;" ${showJuknisConfig ? 'open' : ''}>
        <summary style="cursor:pointer;display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px;list-style:none;">
          <div style="display:flex;flex-wrap:wrap;align-items:center;gap:8px;">
            <strong>Upload Juknis AI &amp; Identitas Dasar Hukum</strong>
            <span style="font-size:0.8125rem;color:var(--ink-muted);">
              ${escapeHtml(meta.namaDokumen)} (${escapeHtml(meta.nomorSurat)} | TP ${escapeHtml(meta.tahunBerlaku)} | ${meta.durasiJpMenit} mnt/JP)
            </span>
          </div>
          <div style="display:flex;align-items:center;gap:8px;">
            <span class="tag-pill ${current.isCustom ? 'is-blue' : 'is-green'}">
              ${current.isCustom ? 'Acuan Kustom Aktif' : 'Standar Bawaan SD'}
            </span>
            <span class="btn btn-ghost btn-sm" style="pointer-events:none;">${showJuknisConfig ? 'Tutup' : 'Buka Pengaturan'}</span>
          </div>
        </summary>

        <div style="margin-top:14px;padding-top:14px;border-top:1px solid var(--border-subtle);">
          <p class="section-desc" style="margin-bottom:10px;">
            Unggah surat Permendikdasmen, Permendikbudristek, atau Juknis Dinas Pendidikan (format <strong>PDF</strong>, <strong>Word .docx</strong>, atau <strong>Gambar JPG/PNG</strong>, maks. 4 MB) agar Gemini AI membaca tabel alokasi waktu Kelas 1 s.d. 6.
          </p>

          <div class="toolbar-row" style="align-items:flex-end;gap:10px;margin-bottom:14px;">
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
      </details>

      <div id="sk-ai-status" aria-live="polite" style="margin-bottom:${aiStatusMsg ? '14px' : '0'};">
        ${aiStatusMsg ? `<div class="notice-banner ${aiStatusKind}"><div>${escapeHtml(aiStatusMsg)}</div></div>` : ''}
      </div>

      <div class="panel">
        <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px;margin-bottom:12px;">
          <div>
            <h3 class="section-title">Matriks Acuan Beban Belajar (Alokasi Waktu SD)</h3>
            <p class="section-desc">Pilih per kelas untuk melihat format resmi 8 kolom (Per Tahun &amp; Per Minggu), atau pilih Semua Kelas untuk perbandingan lintas tingkat.</p>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
            <label for="sk-filter-kelas" class="sr-only">Filter Kelas</label>
            <select id="sk-filter-kelas" style="width:auto;min-width:155px;height:36px;">
              <option value="ALL" ${selectedKelasFilter === 'ALL' ? 'selected' : ''}>Semua Kelas (1-6)</option>
              ${[1, 2, 3, 4, 5, 6].map(k => `<option value="${k}" ${selectedKelasFilter === String(k) ? 'selected' : ''}>Kelas ${k} (${ROMAN_GRADE[String(k)]})</option>`).join('')}
            </select>
            <button type="button" id="sk-btn-print" class="btn btn-ghost btn-sm">
              ${iconSvg('print')}
              <span>Cetak A4</span>
            </button>
            <button type="button" id="sk-btn-add-row" class="btn btn-secondary btn-sm">+ Tambah Mapel</button>
            <button type="button" id="sk-btn-save" class="btn btn-primary btn-sm">Simpan Acuan Kurikulum</button>
          </div>
        </div>

        ${selectedKelasFilter === 'ALL' ? renderAllGradesTable() : renderPerKelasTable(String(selectedKelasFilter))}
      </div>
    `;

    panelSlot.querySelector('#sk-juknis-details')?.addEventListener('toggle', (e) => {
      showJuknisConfig = Boolean(e.currentTarget.open);
      const toggleBadge = e.currentTarget.querySelector('summary .btn');
      if (toggleBadge) toggleBadge.textContent = showJuknisConfig ? 'Tutup' : 'Buka Pengaturan';
    });

    panelSlot.querySelector('#sk-filter-kelas')?.addEventListener('change', (e) => {
      selectedKelasFilter = e.target.value;
      draw();
    });

    panelSlot.querySelector('#sk-minggu-kls')?.addEventListener('input', (e) => {
      const kStr = String(selectedKelasFilter);
      mingguByKelas[kStr] = Math.max(16, Math.min(48, Math.round(Number(e.target.value) || 36)));
      refreshLiveCalculations();
    });

    panelSlot.querySelector('#sk-nama-dok')?.addEventListener('input', (e) => { meta.namaDokumen = e.target.value; });
    panelSlot.querySelector('#sk-nomor-surat')?.addEventListener('input', (e) => { meta.nomorSurat = e.target.value; });
    panelSlot.querySelector('#sk-tahun')?.addEventListener('input', (e) => { meta.tahunBerlaku = e.target.value; });
    panelSlot.querySelector('#sk-durasi')?.addEventListener('input', (e) => {
      meta.durasiJpMenit = Math.max(20, Math.min(60, Number(e.target.value) || 35));
    });

    panelSlot.querySelectorAll('.sk-inp-mapel').forEach((inp) => {
      inp.addEventListener('input', () => {
        const idx = Number(inp.dataset.idx);
        if (matrixRows[idx]) matrixRows[idx].mapel = inp.value;
      });
    });

    panelSlot.querySelectorAll('.sk-sel-kat').forEach((sel) => {
      sel.addEventListener('change', () => {
        const idx = Number(sel.dataset.idx);
        if (matrixRows[idx]) {
          matrixRows[idx].kategori = sel.value;
          draw();
        }
      });
    });

    panelSlot.querySelectorAll('.sk-inp-jp').forEach((inp) => {
      inp.addEventListener('input', () => {
        const idx = Number(inp.dataset.idx);
        const kls = String(inp.dataset.kls);
        if (matrixRows[idx]) {
          matrixRows[idx].jpByKelas[kls] = Math.max(0, Math.min(20, Math.round(Number(inp.value) || 0)));
          refreshLiveCalculations();
        }
      });
    });

    panelSlot.querySelectorAll('.sk-inp-ko-mapel').forEach((inp) => {
      inp.addEventListener('input', () => {
        const idx = Number(inp.dataset.idx);
        const kls = String(inp.dataset.kls);
        if (matrixRows[idx]) {
          matrixRows[idx].koByKelas[kls] = Math.max(0, Math.min(10, Math.round(Number(inp.value) || 0)));
          refreshLiveCalculations();
        }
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
        jpByKelas: { '1': 0, '2': 0, '3': 0, '4': 0, '5': 0, '6': 0 },
        koByKelas: { '1': 0, '2': 0, '3': 0, '4': 0, '5': 0, '6': 0 }
      });
      draw();
    });

    panelSlot.querySelector('#sk-btn-print')?.addEventListener('click', () => {
      printStrukturKurikulumA4({
        meta,
        matrixRows,
        mingguByKelas,
        selectedKelasFilter,
        config: cfg
      });
    });

    panelSlot.querySelector('#sk-btn-reset-default')?.addEventListener('click', async () => {
      const okReset = await showConfirmDialog({
        title: 'Muat Standar Bawaan SD',
        message: 'Muat ulang tabel dengan Standar Bawaan SD (Permendikbudristek 12/2024 & KKA 13/2025)?',
        note: 'Perubahan belum disimpan ke database sebelum Anda menekan tombol "Simpan Acuan Kurikulum".',
        confirmText: 'Muat Standar',
        tone: 'warning'
      });
      if (!okReset.confirmed) return;
      current = parseStrukturKurikulumConfig('');
      meta = {
        namaDokumen: current.namaDokumen,
        nomorSurat: current.nomorSurat,
        tahunBerlaku: current.tahunBerlaku,
        durasiJpMenit: current.durasiJpMenit,
        catatan: current.catatan
      };
      matrixRows = buildMatrixRowsFromStruktur(current);
      mingguByKelas = {
        '1': current.tingkat['1'].mingguPerTahun || 36,
        '2': current.tingkat['2'].mingguPerTahun || 36,
        '3': current.tingkat['3'].mingguPerTahun || 36,
        '4': current.tingkat['4'].mingguPerTahun || 36,
        '5': current.tingkat['5'].mingguPerTahun || 36,
        '6': current.tingkat['6'].mingguPerTahun || 32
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
        mingguByKelas = {
          '1': current.tingkat['1'].mingguPerTahun || 36,
          '2': current.tingkat['2'].mingguPerTahun || 36,
          '3': current.tingkat['3'].mingguPerTahun || 36,
          '4': current.tingkat['4'].mingguPerTahun || 36,
          '5': current.tingkat['5'].mingguPerTahun || 36,
          '6': current.tingkat['6'].mingguPerTahun || 32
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
        const finalObj = buildStrukturFromState(meta, matrixRows, mingguByKelas);
        const jsonStr = JSON.stringify(finalObj);
        const updatedCfg = await callApi('saveConfigBatch', {
          updates: [
            {
              key: 'struktur_kurikulum_json',
              value: jsonStr,
              keterangan: 'Acuan Struktur Kurikulum SD (JP/minggu & JP/tahun Kelas 1-6) untuk validasi Jadwal Pelajaran'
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
