import { extractTingkatKelas } from './jadwalEngine.js';

export function ringkasTp(teks) {
  if (teks.length <= 100) return teks;
  let hasil = teks.replace(/\s+/g, ' ').trim();
  const aturan = [
    [/^(?:peserta didik|siswa|murid) (?:diharapkan )?(?:dapat|mampu) (?=\p{L})/iu, ''],
    [/\bUndang-Undang Dasar Negara Republik Indonesia Tahun 1945\b/gi, 'UUD NRI Tahun 1945'],
    [/\bNegara Kesatuan Republik Indonesia\b/g, 'NKRI'],
    [/\bdalam rangka\b/gi, 'untuk'],
    [/\byang berkaitan dengan\b/gi, 'terkait'],
    [/\bberbagai macam\b/gi, 'berbagai'],
    [/\bdi dalam kehidupan sehari-hari\b/gi, 'dalam keseharian'],
    [/\bsikap kegiatan pelestarian\b/gi, 'sikap pelestarian'],
    [/\bsesuai semboyan Bhinneka Tunggal Ika\b/gi, 'sesuai Bhinneka Tunggal Ika'],
    [/\b(keragaman budaya|kearifan lokal|sumber daya alam) (sesuai [^,;.]+) di lingkungan sekitar(?=\.?$)/i, '$1 setempat $2'],
    [/\bdi lingkungan sekitar\b/gi, 'di sekitar kita'],
    [/^Menyajikan hasil identifikasi\b/i, 'Menyajikan identifikasi']
  ];
  for (const [pola, pengganti] of aturan) {
    hasil = hasil.replace(pola, pengganti);
    if (hasil.length <= 100) return hasil.charAt(0).toUpperCase() + hasil.slice(1);
  }
  return teks;
}

export function pilihTp(items, jumlah = 2) {
  const rows = items.map((it, i) => ({
    kode: it.noAtp || it.kodeTp || String(i + 1),
    konteks: { materi: it.materi, subMateri: it.subMateri, cp: it.capaianPembelajaran, kktp: it.kktp },
    teks: String(it.tp || it.deskripsiTp || '').trim(),
    jp: Number(it.alokasiJp || 0), bobot: Number(it.bobotPersen || 0), dipilih: false
  })).filter(r => r.teks);
  for (const row of rows) {
    row.asli = row.teks;
    row.teks = ringkasTp(row.asli);
    row.metode = row.teks !== row.asli ? 'Diringkas otomatis' : '';
  }
  rekomendasikan(rows, jumlah);
  return rows;
}

export function rekomendasikan(rows, jumlah) {
  const ranked = [...rows].sort((a,b) => b.jp - a.jp || b.bobot - a.bobot);
  ranked.forEach((row, i) => { row.dipilih = i < jumlah; });
}

function namaMapel(s) {
  const key = String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (/^(PENDIDIKANPANCASILA(DANKEWARGANEGARAAN)?|PP?KN)$/.test(key)) return 'PKN';
  return key;
}

export async function isiFormTp(buffer, kelas, meta, rows) {
  const tingkat = extractTingkatKelas(kelas);
  if (!tingkat || !rows.length || rows.length > 100) throw new Error('Pilih kelas dan 1 sampai 100 TP.');
  const fase = 'ABC'[Math.floor((tingkat - 1) / 2)];
  const [{ default: Excel }, { default: Zip }] = await Promise.all([import('exceljs'), import('jszip')]);
  const book = new Excel.Workbook();
  await book.xlsx.load(buffer);
  const sheet = book.getWorksheet('Worksheet');
  const title = sheet?.getCell('A1').text.match(/^FORMAT IMPORT TP\s+(.+?)\s*,\s*JENJANG SD\s*$/i);
  if (!title || !sheet.getCell('C2').value || sheet.getCell('D2').text !== 'SD' ||
      !['NO','TINGKAT','FASE','SEMESTER','TUJUAN PEMBELAJARAN'].every((h,i) => sheet.getRow(3).getCell(i+1).text.trim().startsWith(h))) {
    throw new Error('Gunakan formulir kosong dari menu Impor TP e-Rapor SD.');
  }
  const aliases = [meta.nama_cetak_pts, meta.mapel_db_gtk, meta.kode_nilai_akademik, meta.nama_erapor];
  if (!aliases.some(name => namaMapel(name) === namaMapel(title[1]))) throw new Error(`Formulir untuk ${title[1]}. Pilih formulir yang sesuai dengan mata pelajaran.`);
  for (let i = 4; i <= 103; i++) {
    if ([2,3,4,5].some(c => sheet.getRow(i).getCell(c).value != null)) throw new Error('Formulir sudah berisi data. Gunakan formulir kosong agar TP lama tidak tertimpa.');
  }
  const zip = await Zip.loadAsync(buffer);
  const path = 'xl/worksheets/sheet1.xml';
  if (book.worksheets.length !== 1 || !zip.file(path)) throw new Error('Struktur lembar kerja tidak sesuai.');
  let xml = await zip.file(path).async('string');
  const cells = new Map();
  rows.forEach(({ semester, teks }, i) => {
    const n = i + 4;
    const text = teks.trim();
    if (![1,2].includes(semester) || !text || text.length > 100 || /[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(text)) throw new Error(`Periksa semester dan isi TP ke-${i+1} (1 sampai 100 karakter).`);
    if (Number(sheet.getCell(`A${n}`).value) !== i+1) throw new Error('Nomor baris formulir tidak sesuai.');
    cells.set(`B${n}`, tingkat);
    cells.set(`C${n}`, fase);
    cells.set(`D${n}`, semester);
    cells.set(`E${n}`, text);
  });
  xml = xml.replace(/<c r="([B-E]\d+)"(\s+s="\d+")\s*\/>/g, (original, ref, style) => {
    if (!cells.has(ref)) return original;
    const value = cells.get(ref);
    cells.delete(ref);
    const start = `<c r="${ref}"${style}`;
    if (typeof value === 'number') return `${start}><v>${value}</v></c>`;
    const safe = value.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
    return `${start} t="inlineStr"><is><t>${safe}</t></is></c>`;
  });
  if (cells.size) throw new Error('Gunakan formulir asli yang belum disimpan ulang di Excel.');
  zip.file(path, xml);
  return zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
}
