import test from 'node:test';
import assert from 'node:assert/strict';
import { pilihTp, rekomendasikan, isiFormTp } from '../lib/tpErapor.js';
import fs from 'node:fs/promises';

test('Rekomendasi TP mempertahankan urutan dan suntingan', () => {
  const rows = pilihTp([2,6,4].map(alokasiJp => ({ tp: 'Contoh', alokasiJp })));
  assert.deepEqual(rows.map(r => r.dipilih), [false,true,true]);
  rows[1].teks = 'Edit';
  rekomendasikan(rows,1);
  assert.deepEqual(rows.filter(r=>r.dipilih).map(r=>r.teks), ['Edit']);
  assert.equal(pilihTp([{deskripsiTp:'Master'}])[0].teks, 'Master');
});

test('Form TP asli: dua semester, kode mapel, validasi, dan proteksi', { skip: !process.env.TP_TEMPLATE }, async () => {
  const {default: Excel} = await import('exceljs');
  const src = await fs.readFile(process.env.TP_TEMPLATE);
  const meta = {nama_cetak_pts:'Pendidikan Pancasila'};
  const rows = [{semester:1,teks:'Hak & kewajiban'}, {semester:2,teks:'A'.repeat(100)}];
  const result = await isiFormTp(src, 'Kelas 6 A', meta, rows);
  const book = new Excel.Workbook();
  await book.xlsx.load(result);
  const sheet = book.getWorksheet('Worksheet');
  assert.equal(sheet.getCell('C2').value,200010000);
  assert.deepEqual(sheet.getRow(4).values.slice(1,6),[1,6,'C',1,rows[0].teks]);
  assert.deepEqual(sheet.getRow(5).values.slice(1,6),[2,6,'C',2,rows[1].teks]);
  assert.equal(sheet.getCell('E6').value,null);
  assert.equal(sheet.getCell('E4').dataValidation.formulae[0],'LEN(E4)<=100');
  assert.ok(sheet.sheetProtection.sheet);
  await assert.rejects(isiFormTp(result,'6 A',meta,rows),/berisi data/);
  await assert.rejects(isiFormTp(src,'6 A',{nama_cetak_pts:'Matematika'},rows),/Formulir untuk/);
  await assert.rejects(isiFormTp(src,'6 A',meta,[{semester:1,teks:'a'.repeat(101)}]),/100 karakter/);
});

test('TP panjang diringkas tanpa mengubah sumber atau memotong teks yang tidak dikenali', () => {
  const tp = 'Menyajikan hasil identifikasi sikap kegiatan pelestarian keragaman budaya sesuai semboyan Bhinneka Tunggal Ika di lingkungan sekitar';
  const items = [{ tp }, { tp: 'x'.repeat(100) }, { deskripsiTp: 'y'.repeat(101) }];
  const [r, batas, panjang] = pilihTp(items);
  assert.equal(r.asli, tp);
  assert.equal(items[0].tp, tp);
  assert.ok(r.teks.length <= 100, r.teks);
  assert.match(r.teks, /^Menyajikan .*keragaman budaya.*Bhinneka Tunggal Ika/);
  assert.equal(r.metode, 'Diringkas otomatis');
  assert.equal(batas.teks, items[1].tp);
  assert.equal(panjang.teks, items[2].deskripsiTp);
  assert.equal(panjang.metode, '');
});
