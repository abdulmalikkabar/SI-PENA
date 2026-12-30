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
