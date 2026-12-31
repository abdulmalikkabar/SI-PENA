import test from 'node:test';
import assert from 'node:assert/strict';
import JSZip from 'jszip';
import {
  computeAutoTrForTemplateTps,
  evaluateEraporRowValidity,
  injectEraporTemplate
} from '../src/lib/eraporExcel.js';

const TWO_TPS = [
  { colLetter: 'H', kodeTpRow6: 'TP.611' },
  { colLetter: 'I', kodeTpRow6: 'TP.612' }
];

const THREE_TPS = [
  { colLetter: 'H', kodeTpRow6: 'TP.611' },
  { colLetter: 'I', kodeTpRow6: 'TP.612' },
  { colLetter: 'J', kodeTpRow6: 'TP.613' }
];

test('computeAutoTrForTemplateTps: nilai 100 memilih 2 TP Tuntas (T, T) tanpa R dan valid', () => {
  const tr = computeAutoTrForTemplateTps(100, TWO_TPS, { H: 100, I: 100 });
  assert.deepEqual(tr, { H: 'T', I: 'T' });
  const ev = evaluateEraporRowValidity(100, tr, TWO_TPS);
  assert.equal(ev.excelFormulaValid, true);
  assert.equal(ev.specValid, true);
  assert.equal(ev.jmlT, 2);
  assert.equal(ev.jmlR, 0);

  const tr3 = computeAutoTrForTemplateTps(100, THREE_TPS, { H: 95, I: 100, J: 98 });
  assert.deepEqual(tr3, { I: 'T', J: 'T' });
});

test('computeAutoTrForTemplateTps: nilai 76-99 memilih 1 TP Tuntas (tertinggi) dan 1 TP Perlu Bimbingan (terendah)', () => {
  const tr = computeAutoTrForTemplateTps(85, TWO_TPS, { H: 78, I: 92 });
  assert.deepEqual(tr, { I: 'T', H: 'R' });
  const ev = evaluateEraporRowValidity(85, tr, TWO_TPS);
  assert.equal(ev.excelFormulaValid, true);
  assert.equal(ev.specValid, true);

  const trHigh = computeAutoTrForTemplateTps(92, TWO_TPS, { H: 92, I: 92 });
  assert.deepEqual(trHigh, { H: 'T', I: 'R' });
  assert.equal(evaluateEraporRowValidity(92, trHigh, TWO_TPS).excelFormulaValid, true);
});

test('computeAutoTrForTemplateTps: nilai <= 75 memilih 2 TP Perlu Bimbingan (R, R) dan valid di Kolom L', () => {
  const tr = computeAutoTrForTemplateTps(70, TWO_TPS, { H: 70, I: 65 });
  assert.deepEqual(tr, { H: 'R', I: 'R' });
  const ev = evaluateEraporRowValidity(70, tr, TWO_TPS);
  assert.equal(ev.excelFormulaValid, true);
  assert.equal(ev.specValid, true);
  assert.equal(ev.jmlT, 0);
  assert.equal(ev.jmlR, 2);

  const tr3 = computeAutoTrForTemplateTps(60, THREE_TPS, { H: 72, I: 55, J: 60 });
  assert.deepEqual(tr3, { I: 'R', J: 'R' });
});

test('computeAutoTrForTemplateTps: 1 kolom TP dengan nilai < 100 memberi R agar valid di e-Rapor', () => {
  const oneTp = [{ colLetter: 'H', kodeTpRow6: 'TP.1' }];
  const tr = computeAutoTrForTemplateTps(80, oneTp, {});
  assert.deepEqual(tr, { H: 'R' });
  assert.equal(evaluateEraporRowValidity(80, tr, oneTp).excelFormulaValid, true);
});

test('injectEraporTemplate via JSZip mempertahankan kolom tersembunyi, proteksi sheet, gaya, dan memperbarui cache rumus J/K/L', async () => {
  const zip = new JSZip();
  const sampleSheetXml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">',
    '<cols><col min="2" max="4" width="12" hidden="1" customWidth="1"/></cols>',
    '<sheetData>',
    '<row r="7">',
    '<c r="A7" s="5"><v>1</v></c>',
    '<c r="G7" s="12"/>',
    '<c r="H7" s="13"/>',
    '<c r="I7" s="13"/>',
    '<c r="J7" s="15"><f>COUNTIF(H7:I7,"R")</f><v>0</v></c>',
    '<c r="K7" s="15"><f>COUNTIF(H7:I7,"T")</f><v>0</v></c>',
    '<c r="L7" s="15" t="str"><f>IF(G7="","",IF(G7=100,IF(J7&gt;0,"Tidak Valid",IF((J7+K7)&gt;0,"Valid","Tidak Valid")),IF(J7=0,"Tidak Valid",IF((J7+K7)&gt;0,"Valid","Tidak Valid"))))</f><v>Tidak Valid</v></c>',
    '</row>',
    '<row r="8">',
    '<c r="A8" s="5"><v>2</v></c>',
    '<c r="G8" s="12"><v>50</v></c>',
    '<c r="H8" s="13" t="inlineStr"><is><t>T</t></is></c>',
    '<c r="I8" s="13"/>',
    '<c r="J8" s="15"><f>COUNTIF(H8:I8,"R")</f><v>0</v></c>',
    '<c r="K8" s="15"><f>COUNTIF(H8:I8,"T")</f><v>1</v></c>',
    '<c r="L8" s="15" t="str"><f>IF(G8="","",IF(G8=100,IF(J8&gt;0,"Tidak Valid",IF((J8+K8)&gt;0,"Valid","Tidak Valid")),IF(J8=0,"Tidak Valid",IF((J8+K8)&gt;0,"Valid","Tidak Valid"))))</f><v>Tidak Valid</v></c>',
    '</row>',
    '</sheetData>',
    '<sheetProtection sheet="1" objects="1" scenarios="1"/>',
    '</worksheet>'
  ].join('');
  zip.file('xl/worksheets/sheet1.xml', sampleSheetXml);
  zip.file('xl/workbook.xml', '<?xml version="1.0" encoding="UTF-8"?><workbook><calcPr calcId="124519"/></workbook>');
  zip.file('xl/styles.xml', '<styleSheet>ORIGINAL_STYLES</styleSheet>');

  const origBuf = await zip.generateAsync({ type: 'uint8array' });
  const { buffer, injectedRows, skippedRows } = await injectEraporTemplate(
    origBuf,
    [
      { rowNumber: 7, nilaiG: 100, trByCol: { H: 'T', I: 'T' } },
      { rowNumber: 8, nilaiG: 70, trByCol: { H: 'R', I: 'R' } }
    ],
    TWO_TPS
  );

  assert.equal(injectedRows, 2);
  assert.equal(skippedRows, 0);

  const outZip = await JSZip.loadAsync(buffer);
  const outSheet = await outZip.file('xl/worksheets/sheet1.xml').async('string');
  const outWb = await outZip.file('xl/workbook.xml').async('string');
  const outStyles = await outZip.file('xl/styles.xml').async('string');

  assert.equal(outStyles, '<styleSheet>ORIGINAL_STYLES</styleSheet>');
  assert.ok(outSheet.includes('hidden="1"'));
  assert.ok(outSheet.includes('<sheetProtection sheet="1" objects="1" scenarios="1"/>'));
  assert.ok(outSheet.includes('<c r="G7" s="12"><v>100</v></c>'));
  assert.ok(outSheet.includes('<c r="H7" s="13" t="inlineStr"><is><t>T</t></is></c>'));
  assert.ok(outSheet.includes('<c r="I7" s="13" t="inlineStr"><is><t>T</t></is></c>'));
  assert.ok(outSheet.includes('<c r="J7" s="15"><f>COUNTIF(H7:I7,"R")</f><v>0</v></c>'));
  assert.ok(outSheet.includes('<c r="K7" s="15"><f>COUNTIF(H7:I7,"T")</f><v>2</v></c>'));
  assert.ok(outSheet.includes('<v>Valid</v></c>'));
  assert.ok(outSheet.includes('<c r="G8" s="12"><v>70</v></c>'));
  assert.ok(outSheet.includes('<c r="J8" s="15"><f>COUNTIF(H8:I8,"R")</f><v>2</v></c>'));
  assert.ok(outSheet.includes('<c r="K8" s="15"><f>COUNTIF(H8:I8,"T")</f><v>0</v></c>'));
  assert.ok(outWb.includes('fullCalcOnLoad="1"'));
});
