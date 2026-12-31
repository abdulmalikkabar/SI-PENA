/**
 * Mesin Parser & Template-Based Injector untuk berkas Excel resmi e-Rapor Kemendikdasmen.
 * ATURAN KETAT:
 * - Dilarang membuat workbook e-Rapor dari nol; wajib memuat ArrayBuffer template asli f_nilai_...xlsx.
 * - Pertahankan proteksi sheet Worksheet, sel meta B1, B2, C2, D2, kolom tersembunyi B/C/D, baris 4/5/6,
 *   serta kolom rumus COUNTIF dan validasi kolom L.
 * - Hanya menulis nilai pada sel terbuka G7:G[n] (integer 1..100) dan H7:[KolTP][n] ("T" atau "R").
 */

export function colNumToLetter(colIdx) {
  let n = Number(colIdx);
  let out = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

export function normalizeNisnClient(raw) {
  const digits = String(raw ?? '').replace(/\D/g, '');
  if (!digits || /^0+$/.test(digits) || digits.length < 5 || digits.length > 12) {
    return '';
  }
  return digits.length < 10 ? digits.padStart(10, '0') : digits;
}

export function normalizeNamaClient(raw) {
  return String(raw ?? '')
    .trim()
    .toUpperCase()
    .replace(/[.,'`"]/g, '')
    .replace(/\s+/g, ' ');
}

function readCellText(cell) {
  if (!cell || cell.value === null || cell.value === undefined) return '';
  const v = cell.value;
  if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') {
    return String(v).trim();
  }
  if (Array.isArray(v.richText)) {
    return v.richText.map(part => part.text || '').join('').trim();
  }
  if ('result' in v && v.result !== undefined && v.result !== null) {
    return String(v.result).trim();
  }
  if ('text' in v && v.text !== undefined) {
    return String(v.text).trim();
  }
  return String(v).trim();
}

function isFormulaCell(cell) {
  if (!cell) return false;
  if (cell.formula) return true;
  const v = cell.value;
  return Boolean(v && typeof v === 'object' && ('formula' in v || 'sharedFormula' in v));
}

/**
 * Mengevaluasi status validasi baris siswa sesuai rumus kolom L e-Rapor Kemendikdasmen
 * dan ketentuan spesifikasi (G=100 -> R=0 & T>=1; G<100 -> R>=1 & T>=1 bila jumlah TP >= 2).
 */
export function evaluateEraporRowValidity(nilaiAkhir, trByColMap, tpColumns) {
  if (nilaiAkhir === null || nilaiAkhir === undefined || nilaiAkhir === '') {
    return {
      excelFormulaValid: false,
      specValid: false,
      statusLabel: 'Belum Dinilai',
      jmlT: 0,
      jmlR: 0,
      reason: 'Nilai akhir (kolom G) masih kosong.'
    };
  }

  const g = Number(nilaiAkhir);
  if (!Number.isInteger(g) || g < 1 || g > 100) {
    return {
      excelFormulaValid: false,
      specValid: false,
      statusLabel: 'Tidak Valid',
      jmlT: 0,
      jmlR: 0,
      reason: 'Kolom G wajib bilangan bulat antara 1 sampai 100.'
    };
  }

  let jmlT = 0;
  let jmlR = 0;
  (tpColumns || []).forEach((tp) => {
    const code = String((trByColMap && trByColMap[tp.colLetter]) || '').trim().toUpperCase();
    if (code === 'T') jmlT++;
    else if (code === 'R') jmlR++;
  });

  // Rumus asli kolom L e-Rapor:
  // =IF(G7="","",IF(G7=100,IF(J7>0,"Tidak Valid",IF((J7+K7)>0,"Valid","Tidak Valid")),IF(J7=0,"Tidak Valid",IF((J7+K7)>0,"Valid","Tidak Valid"))))
  let excelFormulaValid = false;
  if (g === 100) {
    excelFormulaValid = (jmlR === 0) && ((jmlR + jmlT) > 0);
  } else {
    excelFormulaValid = (jmlR > 0) && ((jmlR + jmlT) > 0);
  }

  const needBothTR = g > 75 && g < 100 && (tpColumns || []).length >= 2;
  const specValid = excelFormulaValid && (!needBothTR || jmlT >= 1);

  let reason = 'Memenuhi rumus validasi e-Rapor.';
  if (!excelFormulaValid) {
    if (g === 100 && jmlR > 0) reason = 'Nilai 100 tidak boleh memiliki TP bertanda R.';
    else if (g === 100 && jmlT === 0) reason = 'Nilai 100 wajib memiliki minimal 1 TP bertanda T.';
    else if (g < 100 && jmlR === 0) reason = 'Nilai di bawah 100 wajib memiliki minimal 1 TP bertanda R.';
    else reason = 'Minimal 1 TP wajib diisi T atau R.';
  } else if (!specValid) {
    reason = 'Disarankan memilih minimal 1 TP bertanda T dan 1 TP bertanda R untuk nilai 76-99.';
  }

  return {
    excelFormulaValid,
    specValid,
    statusLabel: excelFormulaValid ? 'Valid' : 'Tidak Valid',
    jmlT,
    jmlR,
    reason
  };
}

/**
 * Menyusun pilihan otomatis T dan R dari skor TP siswa pada aplikasi.
 */
export function computeAutoTrForTemplateTps(nilaiAkhirInt, tpColumns, appTpScoresByColLetter) {
  const out = {};
  if (
    nilaiAkhirInt === null ||
    nilaiAkhirInt === undefined ||
    nilaiAkhirInt === '' ||
    !tpColumns ||
    tpColumns.length === 0
  ) {
    return out;
  }

  const g = Math.round(Number(nilaiAkhirInt));
  if (!Number.isFinite(g) || g < 1 || g > 100) {
    return out;
  }

  const scored = tpColumns.map((tp, idx) => {
    const sc = appTpScoresByColLetter ? appTpScoresByColLetter[tp.colLetter] : null;
    return {
      colLetter: tp.colLetter,
      idx,
      score: (sc !== null && sc !== undefined && sc !== '' && isFinite(Number(sc))) ? Number(sc) : null
    };
  });

  if (g === 100) {
    const topTwo = scored
      .slice()
      .sort((a, b) => ((b.score !== null ? b.score : -1) - (a.score !== null ? a.score : -1)) || (a.idx - b.idx))
      .slice(0, Math.min(2, scored.length));
    topTwo.forEach((item) => {
      out[item.colLetter] = 'T';
    });
    return out;
  }

  if (scored.length === 1) {
    out[scored[0].colLetter] = 'R';
    return out;
  }

  // Rentang <= 75: pilih hingga 2 TP terendah sebagai R (Perlu Bimbingan)
  if (g <= 75) {
    const bottomTwo = scored
      .slice()
      .sort((a, b) => ((a.score !== null ? a.score : 999) - (b.score !== null ? b.score : 999)) || (a.idx - b.idx))
      .slice(0, Math.min(2, scored.length));
    bottomTwo.forEach((item) => {
      out[item.colLetter] = 'R';
    });
    return out;
  }

  // Rentang 76 - 99: 1 TP tertinggi (T) + 1 TP terendah (R) agar valid di Kolom L e-Rapor
  const withScore = scored.filter(x => x.score !== null);
  if (withScore.length >= 2) {
    const sortedDesc = withScore.slice().sort((a, b) => (b.score - a.score) || (a.idx - b.idx));
    const highest = sortedDesc[0];
    const lowest = sortedDesc[sortedDesc.length - 1];
    out[highest.colLetter] = 'T';
    if (lowest.colLetter !== highest.colLetter) {
      out[lowest.colLetter] = 'R';
    } else {
      const fallbackSecond = scored.find(x => x.colLetter !== highest.colLetter);
      if (fallbackSecond) out[fallbackSecond.colLetter] = 'R';
    }
    return out;
  }

  if (withScore.length === 1) {
    const known = withScore[0];
    const other = scored.find(x => x.colLetter !== known.colLetter);
    if (known.score >= 76) {
      out[known.colLetter] = 'T';
      if (other) out[other.colLetter] = 'R';
    } else {
      out[known.colLetter] = 'R';
      if (other) out[other.colLetter] = 'T';
    }
    return out;
  }

  out[scored[0].colLetter] = 'T';
  out[scored[scored.length - 1].colLetter] = 'R';
  return out;
}

/**
 * Membaca struktur template asli f_nilai_...xlsx dari e-Rapor Kemendikdasmen.
 */
export async function parseEraporTemplate(arrayBuffer) {
  if (!arrayBuffer) {
    throw new Error('Berkas template Excel e-Rapor belum dipilih.');
  }

  const excelMod = await import('exceljs');
  const ExcelJS = excelMod.default || excelMod;
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(arrayBuffer);

  const ws = workbook.getWorksheet('Worksheet') || workbook.worksheets[0];
  if (!ws) {
    throw new Error('Sheet "Worksheet" tidak ditemukan di dalam berkas Excel ini.');
  }

  const meta = {
    sheetName: ws.name,
    isProtected: Boolean(ws.sheetProtection),
    b1: readCellText(ws.getCell('B1')),
    b2: readCellText(ws.getCell('B2')),
    uuidRombelC2: readCellText(ws.getCell('C2')),
    kodeMapelD2: readCellText(ws.getCell('D2'))
  };

  // Deteksi kolom Nama dan NISN pada baris 6 (kolom D=4, E=5, F=6)
  let colNama = 5; // Default E
  let colNisn = 6; // Default F
  const h4 = readCellText(ws.getCell(6, 4)).toUpperCase();
  const h5 = readCellText(ws.getCell(6, 5)).toUpperCase();
  const h6 = readCellText(ws.getCell(6, 6)).toUpperCase();

  if (h5.includes('NISN')) {
    colNisn = 5;
    colNama = h6.includes('NAMA') ? 6 : 4;
  } else if (h6.includes('NISN')) {
    colNisn = 6;
    colNama = 5;
  } else if (h4.includes('NISN')) {
    colNisn = 4;
    colNama = 5;
  } else {
    // Fallback inspeksi baris data ke-7
    const e7 = readCellText(ws.getCell(7, 5));
    const f7 = readCellText(ws.getCell(7, 6));
    if (normalizeNisnClient(e7) && !/[A-Za-z]{3}/.test(e7)) {
      colNisn = 5;
      colNama = 6;
    } else if (normalizeNisnClient(f7) && !/[A-Za-z]{3}/.test(f7)) {
      colNisn = 6;
      colNama = 5;
    }
  }

  // Deteksi kolom TP mulai dari kolom H (8) hingga sebelum kolom rumus COUNTIF / Validasi
  const maxCol = Math.min(Math.max(ws.columnCount, 20), 60);
  const tpColumns = [];
  const summaryLabels = ['JML', 'JUMLAH', 'VALID', 'STATUS', 'DESKRIPSI', 'CAPAIAN'];

  for (let c = 8; c <= maxCol; c++) {
    const cellRow7 = ws.getCell(7, c);
    if (isFormulaCell(cellRow7)) {
      break;
    }

    const uuidRow4 = readCellText(ws.getCell(4, c));
    const descRow5 = readCellText(ws.getCell(5, c));
    const codeRow6 = readCellText(ws.getCell(6, c));

    if (!uuidRow4 && !descRow5 && !codeRow6) {
      if (tpColumns.length > 0) break;
      continue;
    }

    const upper6 = codeRow6.toUpperCase();
    if (!uuidRow4 && summaryLabels.some(lbl => upper6.includes(lbl))) {
      break;
    }

    tpColumns.push({
      colNumber: c,
      colLetter: colNumToLetter(c),
      uuidTpRow4: uuidRow4,
      deskripsiTpRow5: descRow5,
      kodeTpRow6: codeRow6 || `TP-${tpColumns.length + 1}`
    });
  }

  if (tpColumns.length === 0) {
    throw new Error(
      'Tidak ditemukan kolom Tujuan Pembelajaran (TP) pada baris 4/5/6 mulai kolom H. Pastikan file yang diunggah adalah template f_nilai_...xlsx asli dari e-Rapor.'
    );
  }

  // Baca baris peserta didik mulai baris 7
  const students = [];
  for (let r = 7; r <= ws.rowCount; r++) {
    const uuidB = readCellText(ws.getCell(r, 2));
    const uuidC = readCellText(ws.getCell(r, 3));
    const kodeD = readCellText(ws.getCell(r, 4));
    const rawNama = readCellText(ws.getCell(r, colNama));
    const rawNisn = readCellText(ws.getCell(r, colNisn));

    if (!uuidB && !rawNama && !rawNisn) {
      continue;
    }
    if (rawNama.toUpperCase().includes('KETERANGAN') || rawNama.toUpperCase().includes('CATATAN')) {
      break;
    }

    const existingGText = readCellText(ws.getCell(r, 7));
    const existingG = existingGText !== '' && isFinite(Number(existingGText))
      ? Math.round(Number(existingGText))
      : null;

    const existingTr = {};
    tpColumns.forEach((tp) => {
      const v = readCellText(ws.getCell(r, tp.colNumber)).toUpperCase();
      if (v === 'T' || v === 'R') existingTr[tp.colLetter] = v;
    });

    students.push({
      rowNumber: r,
      uuidSiswaB: uuidB,
      uuidAnggotaC: uuidC,
      kodeD: kodeD,
      namaTemplate: rawNama,
      namaKey: normalizeNamaClient(rawNama),
      nisnRaw: rawNisn,
      nisnNorm: normalizeNisnClient(rawNisn) || normalizeNisnClient(kodeD),
      existingNilaiG: existingG,
      existingTr
    });
  }

  if (students.length === 0) {
    throw new Error('Tidak ditemukan daftar siswa mulai baris ke-7 pada template e-Rapor ini.');
  }

  return {
    meta,
    tpColumns,
    students
  };
}

function colLetterToNum(colStr) {
  let n = 0;
  const s = String(colStr || '').toUpperCase();
  for (let i = 0; i < s.length; i++) {
    n = n * 26 + (s.charCodeAt(i) - 64);
  }
  return n;
}

function escapeXmlText(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function buildPatchedCellXml(ref, styleAttr, value, kind) {
  if (value === null || value === undefined || value === '') {
    return `<c r="${ref}"${styleAttr}/>`;
  }
  if (kind === 'number') {
    return `<c r="${ref}"${styleAttr}><v>${value}</v></c>`;
  }
  return `<c r="${ref}"${styleAttr} t="inlineStr"><is><t>${escapeXmlText(value)}</t></is></c>`;
}

function upsertCellInRowXml(rowXml, ref, value, kind) {
  const cellRe = new RegExp(`<c\\s+r="${ref}"([^>]*?)(?:\\/>|>([\\s\\S]*?)<\\/c>)`);
  const match = rowXml.match(cellRe);
  if (match) {
    const attrs = match[1] || '';
    const inner = match[2] || '';
    if (/<f[\s>]/i.test(inner)) {
      throw new Error(`Proteksi keamanan: Sel ${ref} berisi rumus dan batal ditimpa.`);
    }
    const styleMatch = attrs.match(/\s+s="\d+"/);
    const styleAttr = styleMatch ? styleMatch[0] : '';
    const replacement = buildPatchedCellXml(ref, styleAttr, value, kind);
    return rowXml.replace(cellRe, replacement);
  }

  const targetCol = colLetterToNum(ref.replace(/\d+$/, ''));
  const newCell = buildPatchedCellXml(ref, '', value, kind);
  const allCellsRe = /<c\s+r="([A-Z]+)\d+"[^>]*?(?:\/>|>[\s\S]*?<\/c>)/g;
  let m;
  while ((m = allCellsRe.exec(rowXml)) !== null) {
    if (colLetterToNum(m[1]) > targetCol) {
      return rowXml.slice(0, m.index) + newCell + rowXml.slice(m.index);
    }
  }
  return rowXml.replace(/<\/row>$/, `${newCell}</row>`);
}

function updateCachedFormulaCellsInRow(rowXml, rowNum, nilaiG, trByCol, tpColumns) {
  const hasG = nilaiG !== null && nilaiG !== undefined && nilaiG !== '';
  const ev = evaluateEraporRowValidity(hasG ? nilaiG : null, trByCol, tpColumns);
  const validText = !hasG ? '' : (ev.excelFormulaValid ? 'Valid' : 'Tidak Valid');

  return rowXml.replace(/<c\s+r="([A-Z]+)(\d+)"([^>]*)>([\s\S]*?)<\/c>/g, (full, col, rNum, attrs, inner) => {
    if (Number(rNum) !== rowNum || !/<f[\s>]/i.test(inner)) return full;
    const fMatch = inner.match(/<f(?:\s[^>]*)?>([\s\S]*?)<\/f>/i);
    if (!fMatch) return full;
    const formulaTag = fMatch[0];
    const formulaText = fMatch[1] || '';

    const cleanAttrs = attrs.replace(/\s+t="[^"]*"/g, '');
    if (/COUNTIF\([^)]*,\s*(?:"|&quot;)R(?:"|&quot;)\s*\)/i.test(formulaText)) {
      return `<c r="${col}${rNum}"${cleanAttrs}>${formulaTag}<v>${ev.jmlR}</v></c>`;
    }
    if (/COUNTIF\([^)]*,\s*(?:"|&quot;)T(?:"|&quot;)\s*\)/i.test(formulaText)) {
      return `<c r="${col}${rNum}"${cleanAttrs}>${formulaTag}<v>${ev.jmlT}</v></c>`;
    }
    if (new RegExp(`IF\\(G${rowNum}=`, 'i').test(formulaText)) {
      return `<c r="${col}${rNum}"${cleanAttrs} t="str">${formulaTag}<v>${escapeXmlText(validText)}</v></c>`;
    }
    return full;
  });
}

/**
 * Menyuntikkan nilai bulat G7:G[n] dan pilihan "T"/"R" H7:[KolTP][n] langsung ke XML
 * template asli via JSZip tanpa mengubah layout, kolom tersembunyi B/C/D, proteksi sheet,
 * lebar kolom, gaya sel, validasi data, maupun rumus kolom J/K/L.
 */
export async function injectEraporTemplate(originalArrayBuffer, rowsToInject, tpColumns) {
  if (!originalArrayBuffer) {
    throw new Error('Template asli e-Rapor tidak ditemukan di memori. Silakan unggah ulang berkas template.');
  }

  const zipMod = await import('jszip');
  const JSZip = zipMod.default || zipMod;
  const zip = await JSZip.loadAsync(originalArrayBuffer);

  const sheetPath = zip.file('xl/worksheets/sheet1.xml')
    ? 'xl/worksheets/sheet1.xml'
    : Object.keys(zip.files).find((p) => /^xl\/worksheets\/sheet\d+\.xml$/i.test(p));
  if (!sheetPath || !zip.file(sheetPath)) {
    throw new Error('Lembar kerja XML tidak ditemukan di dalam template e-Rapor.');
  }

  let sheetXml = await zip.file(sheetPath).async('string');
  let injectedRows = 0;
  let skippedRows = 0;

  for (const item of rowsToInject || []) {
    const r = Number(item.rowNumber);
    if (!r || r < 7) continue;

    const rowRe = new RegExp(`<row\\s+r="${r}"[^>]*>[\\s\\S]*?<\\/row>`);
    const rowMatch = sheetXml.match(rowRe);
    if (!rowMatch) continue;

    let rowXml = rowMatch[0];
    const hasG = item.nilaiG !== null && item.nilaiG !== undefined && item.nilaiG !== '';
    const valInt = hasG ? Math.min(100, Math.max(1, Math.round(Number(item.nilaiG)))) : null;
    if (hasG) injectedRows++;
    else skippedRows++;

    rowXml = upsertCellInRowXml(rowXml, `G${r}`, valInt, 'number');

    const normalizedTr = {};
    for (const tp of tpColumns || []) {
      const ref = `${tp.colLetter}${r}`;
      const tr = String((item.trByCol && item.trByCol[tp.colLetter]) || '').trim().toUpperCase();
      const val = (tr === 'T' || tr === 'R') ? tr : '';
      if (val) normalizedTr[tp.colLetter] = val;
      rowXml = upsertCellInRowXml(rowXml, ref, val, 'string');
    }

    rowXml = updateCachedFormulaCellsInRow(rowXml, r, valInt, normalizedTr, tpColumns);
    sheetXml = sheetXml.replace(rowRe, () => rowXml);
  }

  zip.file(sheetPath, sheetXml);

  // Pastikan Excel menghitung ulang rumus saat file dibuka bila diperlukan
  if (zip.file('xl/workbook.xml')) {
    let wbXml = await zip.file('xl/workbook.xml').async('string');
    if (/<calcPr\b[^>]*>/i.test(wbXml)) {
      wbXml = wbXml.replace(/<calcPr\b([^>]*?)\/?>/i, (m, attrs) => {
        const cleaned = attrs.replace(/\s+fullCalcOnLoad="[^"]*"/g, '');
        return `<calcPr${cleaned} fullCalcOnLoad="1"/>`;
      });
    } else if (wbXml.includes('</workbook>')) {
      wbXml = wbXml.replace('</workbook>', '<calcPr fullCalcOnLoad="1"/></workbook>');
    }
    zip.file('xl/workbook.xml', wbXml);
  }

  const outBuffer = await zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
  return {
    buffer: outBuffer,
    injectedRows,
    skippedRows
  };
}

export function triggerExcelDownload(buffer, fileName) {
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}
