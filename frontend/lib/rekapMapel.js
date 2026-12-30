import { isMapelApplicableForKelas } from './jadwalEngine.js';

export function mapelRekap(metadata, kelas) {
  return metadata.filter(m => isMapelApplicableForKelas(m, kelas))
    .map(m => ({
      kode: (String(m.kode_nilai_akademik || '').trim() || String(m.id_mapel || '').trim()).toUpperCase(),
      mapel: m.mapel_db_gtk || m.nama_cetak_pts,
      nama: m.nama_cetak_pts || m.mapel_db_gtk,
      urutan: Number(m.urutan_pts ?? 99)
    }))
    .filter(m => m.kode && m.mapel && m.kode !== 'TKA' && !/^(?:TKA|Tes Kemampuan Akademik)(?:\s*\(TKA\))?$/i.test(m.mapel.trim()) && !/^TKA$/i.test(m.nama.trim()))
    .sort((a,b) => a.urutan - b.urutan);
}

export function hitungPeringkatSemester(rows, kodeColumns) {
  const hasil = rows.map(row => {
    const nilai = kodeColumns.map(k => row.scores[k])
      .filter(v => (typeof v === 'number' || (typeof v === 'string' && v.trim())) && Number.isFinite(Number(v)))
      .map(Number);
    const total = nilai.length ? nilai.reduce((a,b) => a + b, 0) : null;
    const rata = nilai.length ? Math.round(total * 100 / nilai.length) / 100 : null;
    return { ...row, total, rata, lengkap: total !== null && nilai.length === kodeColumns.length, peringkat: null };
  });
  const urut = hasil.filter(r => r.lengkap).sort((a,b) => b.total - a.total);
  urut.forEach((row, i) => {
    row.peringkat = i && row.total === urut[i-1].total ? urut[i-1].peringkat : i + 1;
  });
  return hasil;
}

export function halamanRekap(rows) {
  const jumlah = Math.max(1, Math.ceil(rows.length / 20));
  const ukuran = Math.ceil(rows.length / jumlah);
  return Array.from({ length: jumlah }, (_, i) => ({
    awal: i * ukuran, siswa: rows.slice(i * ukuran, (i + 1) * ukuran)
  }));
}
