const LEGACY_TABLES_ = Object.freeze([
  'pn_config', 'pn_mapel_meta', 'pn_periode_setting', 'pn_kalender', 'pn_siswa_non_dapodik',
  'pn_absen_log', 'pn_absen_rekap', 'pn_siswa_erapor_map', 'pn_master_tp', 'pn_formatif',
  'pn_nilai_harian_header', 'pn_nilai_harian_detail', 'pn_ujian_periode', 'pn_kokurikuler',
  'pn_ekskul_wali', 'pn_portofolio', 'pn_jurnal_guru', 'pn_rpp_prota_promes',
  'pn_jadwal_piket', 'pn_inventaris_kelas'
]);

function exportLegacyTables_(nonce, sign) {
  const ss = getSpreadsheet_();
  const configKeys = new Set(['nama_sekolah', 'alamat_sekolah', 'npsn', 'tahun_pelajaran', 'semester_aktif',
    'hari_sekolah', 'status_masuk_diterima', 'kertas_absen_default', 'tampilkan_rekap_absen', 'tempat_tanggal_pts',
    'opsi_rapor_fase_a', 'ambang_alpa_peringatan', 'drive_folder_portofolio_id']);
  const tables = {};
  const errors = [];
  const numeric = new Set(['urutan_pts', 'kktp_min', 'bobot_harian_pts', 'bobot_ujian_pts', 'sakit', 'izin', 'alpa',
    'baris_excel', 'bobot_persen', 'bobot', 'nilai_awal', 'nilai_remedial', 'nilai_dipakai', 'nilai_pts', 'nilai_sas',
    'sakit_manual', 'izin_manual', 'alpa_manual', 'jml_hadir', 'jumlah', 'kondisi_baik', 'kondisi_rusak_ringan', 'kondisi_rusak_berat']);
  let cells = 0;
  for (const table of LEGACY_TABLES_) {
    const sh = ss.getSheetByName(table);
    const columns = PN_SCHEMAS[table];
    if (!sh || sh.getLastRow() < 1 || sh.getLastColumn() !== columns.length) {
      errors.push({ table, row: 1, code: 'HEADER' });
      continue;
    }
    const size = sh.getLastRow();
    cells += size * columns.length;
    if (cells > 400000) return fail_('Data terlalu besar untuk satu migrasi.', 'TOO_LARGE');
    const range = sh.getRange(1, 1, size, columns.length);
    const display = range.getDisplayValues();
    if (columns.some((name, i) => display[0][i].trim() !== name)) {
      errors.push({ table, row: 1, code: 'HEADER' });
      continue;
    }
    if (table === 'pn_config') {
      display.slice(1).forEach((row, index) => {
        if (row.some(text => text.trim()) && !configKeys.has(row[0].trim())) {
          errors.push({ table, row: index + 2, code: 'CONFIG' });
        }
      });
      if (errors.length) continue;
    }
    const raw = range.getValues();
    tables[table] = display.slice(1).map((row, index) => row.map((text, i) => {
      const value = raw[index + 1][i];
      const field = columns[i];
      if (Object.prototype.toString.call(value) === '[object Date]') {
        if (field === 'updated_at') return value.toISOString();
        if (field === 'tanggal') return parseTanggalID_(value);
        if (field === 'bulan') return Utilities.formatDate(value, 'Asia/Jakarta', 'yyyy-MM');
      }
      if (typeof value === 'number' && numeric.has(field)) return String(value);
      return text;
    }));
  }
  const payload = JSON.stringify(errors.length ? { errors } : { tables });
  if (payload.length > 6000000) return fail_('Data terlalu besar untuk satu migrasi.', 'TOO_LARGE');
  return ok_({ payload, signature: sign(nonce + ':' + payload) });
}
