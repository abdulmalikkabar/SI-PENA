import test from 'node:test';
import assert from 'node:assert/strict';
import { computeAutoTrForTemplateTps, evaluateEraporRowValidity } from '../src/lib/eraporExcel.js';

const TWO_TPS = [
  { colLetter: 'H', kodeTpRow6: 'TP.611' },
  { colLetter: 'I', kodeTpRow6: 'TP.612' }
];

test('computeAutoTrForTemplateTps: nilai 100 selalu mendapat T tanpa R dan valid', () => {
  const tr = computeAutoTrForTemplateTps(100, TWO_TPS, { H: 100, I: 100 });
  const ev = evaluateEraporRowValidity(100, tr, TWO_TPS);
  assert.equal(ev.excelFormulaValid, true);
  assert.equal(ev.jmlT, 1);
  assert.equal(ev.jmlR, 0);
});

test('computeAutoTrForTemplateTps: nilai < 100 dengan skor TP berbeda memilih tertinggi T dan terendah R', () => {
  const tr = computeAutoTrForTemplateTps(85, TWO_TPS, { H: 78, I: 92 });
  assert.deepEqual(tr, { I: 'T', H: 'R' });
  const ev = evaluateEraporRowValidity(85, tr, TWO_TPS);
  assert.equal(ev.excelFormulaValid, true);
  assert.equal(ev.specValid, true);
});

test('computeAutoTrForTemplateTps: nilai < 100 dengan skor TP seri atau kosong tetap menghasilkan T dan R valid', () => {
  const trTied = computeAutoTrForTemplateTps(80, TWO_TPS, { H: 80, I: 80 });
  assert.deepEqual(trTied, { H: 'T', I: 'R' });
  assert.equal(evaluateEraporRowValidity(80, trTied, TWO_TPS).excelFormulaValid, true);

  const trNoTpScores = computeAutoTrForTemplateTps(70, TWO_TPS, {});
  assert.deepEqual(trNoTpScores, { H: 'T', I: 'R' });
  assert.equal(evaluateEraporRowValidity(70, trNoTpScores, TWO_TPS).excelFormulaValid, true);
});

test('computeAutoTrForTemplateTps: 1 kolom TP dengan nilai < 100 memberi R agar valid di e-Rapor', () => {
  const oneTp = [{ colLetter: 'H', kodeTpRow6: 'TP.1' }];
  const tr = computeAutoTrForTemplateTps(75, oneTp, {});
  assert.deepEqual(tr, { H: 'R' });
  assert.equal(evaluateEraporRowValidity(75, tr, oneTp).excelFormulaValid, true);
});
