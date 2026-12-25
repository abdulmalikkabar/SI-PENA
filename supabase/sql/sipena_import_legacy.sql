begin;

create or replace function public.sipena_import_legacy(
  p_rows jsonb, p_commit boolean, p_expected jsonb default null
) returns jsonb
language plpgsql security invoker
set search_path = pg_catalog
set timezone = 'UTC'
set lock_timeout = '5s'
as $fn$
declare
  tables constant text[] := array[
    'pn_config', 'pn_mapel_meta', 'pn_periode_setting', 'pn_kalender',
    'pn_siswa_non_dapodik', 'pn_absen_log', 'pn_absen_rekap', 'pn_siswa_erapor_map',
    'pn_master_tp', 'pn_formatif', 'pn_nilai_harian_header', 'pn_nilai_harian_detail',
    'pn_ujian_periode', 'pn_kokurikuler', 'pn_ekskul_wali', 'pn_portofolio',
    'pn_jurnal_guru', 'pn_rpp_prota_promes', 'pn_jadwal_piket', 'pn_inventaris_kelas'
  ];
  tbl text;
  pk text;
  required text[];
  defaults jsonb;
  seeds jsonb;
  batch jsonb;
  counts jsonb;
  inserts jsonb;
  updates jsonb;
  summary jsonb := '[]';
  affected integer;
begin
  if p_commit is null or jsonb_typeof(p_rows) is distinct from 'object'
     or p_rows - tables <> '{}'::jsonb
     or (p_commit and jsonb_typeof(p_expected) is distinct from 'array') then
    raise exception 'Invalid legacy import request';
  end if;

  if p_commit then
    select jsonb_agg(entry order by array_position(tables, entry->>'table')) into p_expected
    from jsonb_array_elements(p_expected) entry;
    foreach tbl in array tables loop
      execute format('lock table public.%I in share row exclusive mode', tbl);
    end loop;
  end if;

  foreach tbl in array tables loop
    batch := coalesce(p_rows -> tbl, '[]'::jsonb);
    if jsonb_typeof(batch) <> 'array' then
      raise exception 'Expected an array for %', tbl;
    end if;
    if jsonb_array_length(batch) = 0 then
      summary := summary || jsonb_build_object('table',tbl,'source',0,'insert',0,'skip',0,'updated',0,'conflict',0);
      continue;
    end if;

    select string_agg(quote_ident(a.attname), ', ' order by a.attnum) filter (where a.attnum = any(i.indkey)),
           array_agg(a.attname::text) filter (where a.attnotnull),
           coalesce(jsonb_object_agg(a.attname, now()) filter (where a.attname in ('created_at','updated_at')), '{}')
      into strict pk, required, defaults
      from pg_attribute a join pg_index i on i.indrelid = a.attrelid and i.indisprimary
      where a.attrelid = format('public.%I', tbl)::regclass and a.attnum > 0 and not a.attisdropped;
    if pk is null then raise exception 'Missing primary key for %', tbl; end if;

    -- Compare every business column to the original migration, not just the seed ID.
    seeds := '[]';
    if tbl = 'pn_config' then
      select jsonb_agg(to_jsonb(s)) into seeds from (values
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
      ) as s(key, value, keterangan);
    elsif tbl = 'pn_mapel_meta' then
      select jsonb_agg(to_jsonb(s)) into seeds from (values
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
      ) as s(id_mapel, mapel_db_gtk, nama_cetak_pts, kode_nilai_akademik, kategori_pts,
             urutan_pts, kode_mapel_d2, metode_hitung_default, kktp_min);
    end if;

    -- Only identifiers from the fixed table list and the PostgreSQL catalog enter the SQL.
    execute format($plan$
      with src as (
        select raw, t.*, count(*) over (partition by %2$s) as copies
        from jsonb_array_elements($1) b(raw)
        cross join lateral jsonb_populate_record(null::public.%1$I, $2 || raw) t
      ), compared as (
        select s.raw, s.copies, to_jsonb(s) - 'raw' - 'copies' as incoming,
               to_jsonb(d) - 'created_at' - 'updated_at' as existing
        from src s left join public.%1$I d using (%2$s)
      ), classified as (
        select incoming, case
          when copies > 1 then 'conflict'
          when $3 = 'pn_config' and incoming->>'key' = 'gas_bridge_url' then 'skip'
          when not (jsonb_strip_nulls(incoming) ?& $4)
            or raw - 'created_at' - 'updated_at' <> incoming - 'created_at' - 'updated_at'
            or ($3 = 'pn_absen_log' and incoming->>'status' not in ('S','I','A','T')) then 'conflict'
          when $3 = 'pn_nilai_harian_detail'
            and not exists (select 1 from public.pn_nilai_harian_header h where h.id_penilaian = incoming->>'id_penilaian')
            and not exists (select 1 from jsonb_array_elements($5) h where h->>'id_penilaian' = incoming->>'id_penilaian') then 'conflict'
          when existing is null then 'insert'
          when existing = incoming - 'created_at' - 'updated_at' then 'skip'
          when exists (select 1 from jsonb_array_elements($6) seed where seed = existing) then 'updated'
          else 'conflict'
        end as action from compared
      )
      select jsonb_build_object('table',$3,'source',count(*),
               'insert',count(*) filter (where action='insert'), 'skip',count(*) filter (where action='skip'),
               'updated',count(*) filter (where action='updated'), 'conflict',count(*) filter (where action='conflict')),
             jsonb_agg(incoming) filter (where action='insert'),
             jsonb_agg(incoming) filter (where action='updated')
      from classified
    $plan$, tbl, pk) into counts, inserts, updates
      using batch, defaults, tbl, required, coalesce(p_rows->'pn_nilai_harian_header','[]'), seeds;

    summary := summary || counts;
    if not p_commit then continue; end if;
    if (counts->>'conflict')::integer > 0 or counts is distinct from p_expected->(jsonb_array_length(summary)-1) then
      raise exception 'Legacy import conflict or stale preview for %', tbl;
    end if;

    if inserts is not null then
      execute format('insert into public.%1$I select * from jsonb_populate_recordset(null::public.%1$I, $1)', tbl) using inserts;
      get diagnostics affected = row_count;
      if affected <> jsonb_array_length(inserts) then raise exception 'Incomplete insert for %', tbl; end if;
    end if;
    if updates is not null then
      if tbl = 'pn_config' then
        update public.pn_config d set value=s.value, keterangan=s.keterangan, updated_at=s.updated_at
        from jsonb_populate_recordset(null::public.pn_config, updates) s
        where d.key=s.key and d.key <> 'gas_bridge_url';
      elsif tbl = 'pn_mapel_meta' then
        update public.pn_mapel_meta d set mapel_db_gtk=s.mapel_db_gtk, nama_cetak_pts=s.nama_cetak_pts,
          kode_nilai_akademik=s.kode_nilai_akademik, kategori_pts=s.kategori_pts, urutan_pts=s.urutan_pts,
          kode_mapel_d2=s.kode_mapel_d2, metode_hitung_default=s.metode_hitung_default, kktp_min=s.kktp_min
        from jsonb_populate_recordset(null::public.pn_mapel_meta, updates) s where d.id_mapel=s.id_mapel;
      else
        raise exception 'Unexpected seed update';
      end if;
      get diagnostics affected = row_count;
      if affected <> jsonb_array_length(updates) then raise exception 'Incomplete update for %', tbl; end if;
    end if;
  end loop;
  if p_commit and p_expected is distinct from summary then raise exception 'Stale legacy preview'; end if;
  return jsonb_build_object('summary',summary);
exception
  when data_exception or integrity_constraint_violation then
    raise exception 'Invalid legacy data for %', tbl;
end;
$fn$;

revoke all on function public.sipena_import_legacy(jsonb,boolean,jsonb) from public, anon, authenticated;
grant execute on function public.sipena_import_legacy(jsonb,boolean,jsonb) to service_role;

grant select, insert, update on
  public.pn_config, public.pn_mapel_meta, public.pn_periode_setting, public.pn_kalender,
  public.pn_siswa_non_dapodik, public.pn_absen_log, public.pn_absen_rekap, public.pn_siswa_erapor_map,
  public.pn_master_tp, public.pn_formatif, public.pn_nilai_harian_header, public.pn_nilai_harian_detail,
  public.pn_ujian_periode, public.pn_kokurikuler, public.pn_ekskul_wali, public.pn_portofolio,
  public.pn_jurnal_guru, public.pn_rpp_prota_promes, public.pn_jadwal_piket, public.pn_inventaris_kelas
  to service_role;

commit;
