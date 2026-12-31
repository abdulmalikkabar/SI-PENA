import test from 'node:test';
import assert from 'node:assert/strict';
import { computeAutoTrForTemplateTps, evaluateEraporRowValidity } from '../src/lib/eraporExcel.js';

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
