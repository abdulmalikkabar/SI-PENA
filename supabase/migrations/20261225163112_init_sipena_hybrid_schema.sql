-- Skema Database Hybrid SI-PENA SDN 15 Bunga Pasang
-- Transaksi harian berjalan di PostgreSQL; Google Sheets SISFO murni Read-Only untuk sinkronisasi induk.

create table if not exists public.sisfo_snapshot (
  key text primary key,
  payload jsonb not null default '{}'::jsonb,
  synced_by text not null default 'SYSTEM',
  synced_at timestamptz not null default now()
);

create table if not exists public.pn_sessions (
  token text primary key,
  user_data jsonb not null,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);
create index if not exists pn_sessions_expires_idx on public.pn_sessions (expires_at);

create table if not exists public.pn_config (
  key text primary key,
  value text not null default '',
  keterangan text not null default '',
  updated_at timestamptz not null default now()
);

create table if not exists public.pn_auth (
  nip text primary key,
  role text not null check (role in ('ADMIN', 'KEPSEK', 'WALI', 'GURU_MAPEL')),
  pin_hash text not null,
  salt text not null,
  aktif boolean not null default true,
  updated_at timestamptz not null default now()
);

create table if not exists public.pn_mapel_meta (
  id_mapel text primary key,
  mapel_db_gtk text not null,
  nama_cetak_pts text not null,
  kode_nilai_akademik text not null,
  kategori_pts text not null default 'WAJIB',
  urutan_pts integer not null default 99,
  kode_mapel_d2 text not null default '',
  metode_hitung_default text not null default 'RATA_RATA',
  kktp_min numeric(5,2) not null default 70
);

create table if not exists public.pn_periode_setting (
  tahun_pelajaran text not null,
  semester text not null,
  kelas text not null,
  mapel_key text not null,
  mapel text not null,
  mode_pts text not null default 'MODE_2_GABUNGAN',
  bobot_harian_pts numeric(5,2) not null default 50,
  bobot_ujian_pts numeric(5,2) not null default 50,
  metode_sas text not null default 'RATA_RATA',
  bobot_sas jsonb not null default '[50, 0, 50]'::jsonb,
  dikunci_admin boolean not null default false,
  updated_by text not null default '',
  updated_at timestamptz not null default now(),
  primary key (tahun_pelajaran, semester, kelas, mapel_key)
);

create table if not exists public.pn_kalender (
  tanggal date not null,
  berlaku_key text not null,
  tahun_pelajaran text not null,
  semester text not null,
  kategori text not null default 'LIBUR',
  keterangan text not null default '',
  berlaku_kelas text not null default 'SEMUA',
  masuk_efektif boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (tanggal, berlaku_key)
);
create index if not exists pn_kalender_tp_tgl_idx on public.pn_kalender (tahun_pelajaran, tanggal);

create table if not exists public.pn_siswa_non_dapodik (
  kunci_siswa text primary key,
  nisn text not null default '',
  nama text not null default '',
  kelas_baku text not null default '',
  nis_sementara text not null default '',
  jk_override text not null default '',
  aksi_operator text not null default '',
  catatan text not null default '',
  updated_at timestamptz not null default now()
);

create table if not exists public.pn_absen_log (
  tanggal date not null,
  kelas text not null,
  nisn text not null,
  tahun_pelajaran text not null,
  semester text not null,
  status text not null check (status in ('S', 'I', 'A', 'T')),
  catatan text not null default '',
  input_by text not null default '',
  updated_at timestamptz not null default now(),
  primary key (tanggal, kelas, nisn)
);
create index if not exists pn_absen_log_kelas_tgl_idx on public.pn_absen_log (kelas, tanggal);

create table if not exists public.pn_absen_rekap (
  kelas text not null,
  bulan text not null,
  nisn text not null,
  tahun_pelajaran text not null,
  semester text not null,
  sakit integer not null default 0,
  izin integer not null default 0,
  alpa integer not null default 0,
  mode_input text not null default 'HARIAN',
  updated_at timestamptz not null default now(),
  primary key (kelas, bulan, nisn)
);
create index if not exists pn_absen_rekap_tp_sem_kls_idx on public.pn_absen_rekap (tahun_pelajaran, semester, kelas);

create table if not exists public.pn_siswa_erapor_map (
  kelas_mapel_key text not null,
  nisn text not null,
  uuid_siswa_b text not null default '',
  uuid_anggota_c text not null default '',
  kode_d text not null default '',
  baris_excel integer not null default 0,
  primary key (kelas_mapel_key, nisn)
);

create table if not exists public.pn_master_tp (
  id_tp text primary key,
  tahun_pelajaran text not null,
  semester text not null,
  kelas text not null,
  mapel_key text not null,
  mapel text not null,
  kode_tp text not null,
  deskripsi_tp text not null default '',
  uuid_tp_row4 text not null default '',
  kolom_excel text not null default '',
  bobot_persen numeric(6,2) not null default 0,
  masuk_pts boolean not null default true,
  urutan integer not null default 0
);
create index if not exists pn_master_tp_scope_idx on public.pn_master_tp (tahun_pelajaran, semester, kelas, mapel_key, urutan);

create table if not exists public.pn_formatif (
  id text primary key,
  tanggal date not null,
  tahun_pelajaran text not null,
  semester text not null,
  kelas text not null,
  mapel_key text not null,
  mapel text not null,
  nisn text not null,
  id_tp text not null default '',
  jenis text not null default 'FORMATIF_PROSES',
  level_kktp text not null default '',
  catatan text not null default '',
  tindak_lanjut text not null default '',
  input_by text not null default '',
  updated_at timestamptz not null default now()
);
create index if not exists pn_formatif_scope_idx on public.pn_formatif (tahun_pelajaran, semester, kelas, mapel_key);

create table if not exists public.pn_nilai_harian_header (
  id_penilaian text primary key,
  tahun_pelajaran text not null,
  semester text not null,
  kelas text not null,
  mapel_key text not null,
  mapel text not null,
  id_tp text not null default '',
  nama_kolom text not null,
  teknik text not null default 'TES_TULIS',
  tanggal date,
  bobot numeric(6,2) not null default 1,
  masuk_pts boolean not null default true,
  urutan integer not null default 0,
  created_by text not null default '',
  created_at timestamptz not null default now()
);
create index if not exists pn_nh_header_scope_idx on public.pn_nilai_harian_header (tahun_pelajaran, semester, kelas, mapel_key, urutan);

create table if not exists public.pn_nilai_harian_detail (
  id_penilaian text not null references public.pn_nilai_harian_header(id_penilaian) on delete cascade,
  nisn text not null,
  nilai_awal numeric(5,2),
  nilai_remedial numeric(5,2),
  nilai_dipakai numeric(5,2),
  updated_by text not null default '',
  updated_at timestamptz not null default now(),
  primary key (id_penilaian, nisn)
);

create table if not exists public.pn_ujian_periode (
  tahun_pelajaran text not null,
  semester text not null,
  kelas text not null,
  mapel_key text not null,
  mapel text not null,
  nisn text not null,
  nilai_pts numeric(5,2),
  nilai_sas numeric(5,2),
  override_tr jsonb not null default '{}'::jsonb,
  updated_by text not null default '',
  updated_at timestamptz not null default now(),
  primary key (tahun_pelajaran, semester, kelas, mapel_key, nisn)
);

create table if not exists public.pn_kokurikuler (
  tahun_pelajaran text not null,
  semester text not null,
  kelas text not null,
  nisn text not null,
  dimensi_kuat text not null default '',
  dimensi_penguatan text not null default '',
  deskripsi_final text not null default '',
  updated_at timestamptz not null default now(),
  primary key (tahun_pelajaran, semester, kelas, nisn)
);

create table if not exists public.pn_ekskul_wali (
  tahun_pelajaran text not null,
  semester text not null,
  kelas text not null,
  nisn text not null,
  ekskul jsonb not null default '[]'::jsonb,
  sakit_manual integer,
  izin_manual integer,
  alpa_manual integer,
  catatan_wali text not null default '',
  updated_at timestamptz not null default now(),
  primary key (tahun_pelajaran, semester, kelas, nisn)
);

create table if not exists public.pn_portofolio (
  id text primary key,
  tanggal date not null,
  tahun_pelajaran text not null,
  semester text not null,
  kelas text not null,
  mapel_key text not null default '',
  mapel text not null default '',
  nisn text not null,
  judul_karya text not null,
  file_id_drive text not null default '',
  refleksi_guru text not null default '',
  updated_at timestamptz not null default now()
);
create index if not exists pn_portofolio_scope_idx on public.pn_portofolio (tahun_pelajaran, semester, kelas);

create table if not exists public.pn_jurnal_guru (
  id text primary key,
  tanggal date not null,
  tahun_pelajaran text not null,
  semester text not null,
  kelas text not null,
  mapel_key text not null,
  mapel text not null,
  nip_guru text not null default '',
  id_tp text not null default '',
  ringkasan_materi text not null default '',
  jml_hadir integer not null default 0,
  tidak_hadir_text text not null default 'NIHIL',
  catatan text not null default '',
  updated_at timestamptz not null default now()
);
create index if not exists pn_jurnal_scope_idx on public.pn_jurnal_guru (tahun_pelajaran, semester, kelas, tanggal desc);

create table if not exists public.pn_rpp_prota_promes (
  id text primary key,
  jenis_dok text not null,
  tahun_pelajaran text not null,
  semester text not null,
  kelas text not null,
  mapel_key text not null,
  mapel text not null,
  nip_guru text not null default '',
  judul text not null,
  payload jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
create index if not exists pn_rpp_scope_idx on public.pn_rpp_prota_promes (tahun_pelajaran, semester, kelas);

create table if not exists public.pn_jadwal_piket (
  tahun_pelajaran text not null,
  kelas text not null,
  jenis text not null,
  payload jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (tahun_pelajaran, kelas, jenis)
);

create table if not exists public.pn_inventaris_kelas (
  id text primary key,
  tahun_pelajaran text not null,
  kelas text not null,
  nama_barang text not null,
  jumlah integer not null default 0,
  kondisi_baik integer not null default 0,
  kondisi_rusak_ringan integer not null default 0,
  kondisi_rusak_berat integer not null default 0,
  keterangan text not null default '',
  updated_at timestamptz not null default now()
);
create index if not exists pn_inventaris_scope_idx on public.pn_inventaris_kelas (tahun_pelajaran, kelas);

insert into public.pn_config (key, value, keterangan) values
  ('nama_sekolah', 'SDN 15 BUNGA PASANG', 'Nama resmi sekolah tanpa awalan UPT'),
  ('alamat_sekolah', 'JL. BUNGA PASANG I', 'Alamat sekolah pada kop dokumen'),
  ('npsn', '10302160', 'NPSN resmi sekolah'),
  ('tahun_pelajaran', '2026/2027', 'Tahun pelajaran aktif'),
  ('semester_aktif', 'I', 'Semester aktif (I atau II)'),
  ('hari_sekolah', '6', 'Skema 6 hari sekolah (Senin-Sabtu, Minggu libur)'),
  ('status_masuk_diterima', 'SELESAI', 'Daftar status valid di rekap_siswa_masuk kol. L'),
  ('kertas_absen_default', 'A4_LANDSCAPE', 'Ukuran kertas default cetak daftar hadir'),
  ('tampilkan_rekap_absen', 'YA', 'Tampilkan kolom S|I|A|Jml pada cetak daftar hadir'),
  ('tempat_tanggal_pts', 'Bunga Pasang, 10 Oktober 2026', 'Tempat dan tanggal tanda tangan Rapor PTS'),
  ('opsi_rapor_fase_a', 'DENGAN_ANGKA', 'Opsi cetak Rapor PTS Fase A (DENGAN_ANGKA / TANPA_ANGKA)'),
  ('ambang_alpa_peringatan', '3', 'Ambang jumlah alpa untuk peringatan dini di dashboard'),
  ('drive_folder_portofolio_id', '', 'Opsional: Folder ID Google Drive untuk unggah portofolio karya'),
  ('gas_bridge_url', '', 'URL Web App GAS khusus baca SISFO dan upload Drive')
on conflict (key) do nothing;

insert into public.pn_mapel_meta (
  id_mapel, mapel_db_gtk, nama_cetak_pts, kode_nilai_akademik,
  kategori_pts, urutan_pts, kode_mapel_d2, metode_hitung_default, kktp_min
) values
  ('M01', 'Pendidikan Agama dan Budi Pekerti', 'Pendidikan Agama dan Budi Pekerti', 'AGAMA', 'WAJIB', 1, '', 'RATA_RATA', 70),
  ('M02', 'Pendidikan Pancasila', 'Pendidikan Pancasila', 'PKN', 'WAJIB', 2, '200010000', 'RATA_RATA', 70),
  ('M03', 'Bahasa Indonesia', 'Bahasa Indonesia', 'B_INDO', 'WAJIB', 3, '', 'RATA_RATA', 70),
  ('M04', 'Matematika', 'Matematika', 'MM', 'WAJIB', 4, '', 'RATA_RATA', 70),
  ('M05', 'Ilmu Pengetahuan Alam dan Sosial', 'Ilmu Pengetahuan Alam dan Sosial', 'IPAS', 'WAJIB', 5, '', 'RATA_RATA', 70),
  ('M06', 'Pendidikan Jasmani, Olahraga, dan Kesehatan', 'Pendidikan Jasmani, Olahraga, dan Kesehatan', 'PJOK', 'WAJIB', 6, '', 'RATA_RATA', 70),
  ('M07', 'Seni dan Budaya', 'Seni dan Budaya', 'SBDP', 'WAJIB', 7, '', 'RATA_RATA', 70),
  ('M08', 'Bahasa Inggris', 'Bahasa Inggris', 'B_INGG', 'WAJIB', 8, '', 'RATA_RATA', 70),
  ('M09', 'Budaya Alam Minangkabau', 'Budaya Alam Minangkabau', 'BAM', 'MULOK', 1, '', 'RATA_RATA', 70),
  ('M10', 'Pendidikan Al-Qur''an', 'Pendidikan Al-Qur''an', 'PQ', 'MULOK', 2, '', 'RATA_RATA', 70)
on conflict (id_mapel) do nothing;

do $$
declare
  tbl text;
begin
  foreach tbl in array array[
    'sisfo_snapshot', 'pn_sessions', 'pn_config', 'pn_auth', 'pn_mapel_meta',
    'pn_periode_setting', 'pn_kalender', 'pn_siswa_non_dapodik', 'pn_absen_log',
    'pn_absen_rekap', 'pn_siswa_erapor_map', 'pn_master_tp', 'pn_formatif',
    'pn_nilai_harian_header', 'pn_nilai_harian_detail', 'pn_ujian_periode',
    'pn_kokurikuler', 'pn_ekskul_wali', 'pn_portofolio', 'pn_jurnal_guru',
    'pn_rpp_prota_promes', 'pn_jadwal_piket', 'pn_inventaris_kelas'
  ] loop
    execute format('alter table public.%I enable row level security;', tbl);
    execute format('revoke all on table public.%I from anon, authenticated;', tbl);
  end loop;
end $$;
