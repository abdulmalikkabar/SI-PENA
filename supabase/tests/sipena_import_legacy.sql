-- Run only in a disposable database after the initial schema and the import RPC.
begin;
set local role service_role;
do $test$
declare
  rows_in jsonb := '{
    "pn_config":[{"key":"tahun_pelajaran","value":"2027/2028","keterangan":"Test"},
                 {"key":"gas_bridge_url","value":"ignored","keterangan":"ignored"}],
    "pn_nilai_harian_header":[{"id_penilaian":"test-h","tahun_pelajaran":"2027/2028","semester":"I","kelas":"1","mapel_key":"mm","mapel":"MM","id_tp":"","nama_kolom":"Test","teknik":"TES_TULIS","tanggal":null,"bobot":1,"masuk_pts":true,"urutan":1,"created_by":""}],
    "pn_nilai_harian_detail":[{"id_penilaian":"test-h","nisn":"test-a","nilai_awal":0,"nilai_remedial":null,"nilai_dipakai":0,"updated_by":""}]
  }';
  plan jsonb;
  changed jsonb;
  bridge text := (select value from public.pn_config where key='gas_bridge_url');
begin
  assert not has_function_privilege('anon','public.sipena_import_legacy(jsonb,boolean,jsonb)','execute');
  assert not has_function_privilege('authenticated','public.sipena_import_legacy(jsonb,boolean,jsonb)','execute');
  rows_in := rows_in || jsonb_build_object('pn_mapel_meta', (select jsonb_build_array(to_jsonb(m) || '{"kktp_min":71}'::jsonb) from public.pn_mapel_meta m where id_mapel='M01'));
  plan := public.sipena_import_legacy(rows_in,false)->'summary';
  assert jsonb_array_length(plan)=20;
  assert plan @> '[{"table":"pn_config","updated":1,"skip":1},{"table":"pn_mapel_meta","updated":1},{"table":"pn_nilai_harian_header","insert":1},{"table":"pn_nilai_harian_detail","insert":1}]';
  assert not exists(select 1 from public.pn_nilai_harian_header where id_penilaian='test-h');
  assert public.sipena_import_legacy(rows_in-'pn_nilai_harian_header',false)->'summary' @> '[{"table":"pn_nilai_harian_detail","conflict":1}]';
  changed := jsonb_set(rows_in,'{pn_nilai_harian_detail}',(rows_in->'pn_nilai_harian_detail') || (rows_in->'pn_nilai_harian_detail'));
  assert public.sipena_import_legacy(changed,false)->'summary' @> '[{"table":"pn_nilai_harian_detail","conflict":2}]';
  begin
    perform public.sipena_import_legacy(rows_in,true,jsonb_set(plan,'{19,skip}','1'));
    raise assert_failure;
  exception when raise_exception then
    assert sqlerrm = 'Stale legacy preview';
  end;
  assert not exists(select 1 from public.pn_nilai_harian_header where id_penilaian='test-h');
  assert public.sipena_import_legacy(rows_in,true,(select jsonb_agg(x order by x->>'table') from jsonb_array_elements(plan) x))->'summary' = plan;
  assert (select value from public.pn_config where key='gas_bridge_url') = bridge;
  assert (select nilai_awal=0 and nilai_remedial is null from public.pn_nilai_harian_detail where id_penilaian='test-h' and nisn='test-a');
  changed := jsonb_set(rows_in,'{pn_nilai_harian_detail,0,updated_at}','"2025-01-01T00:00:00Z"');
  assert public.sipena_import_legacy(changed,false)->'summary' @> '[{"table":"pn_config","skip":2},{"table":"pn_mapel_meta","skip":1},{"table":"pn_nilai_harian_detail","skip":1}]';
  changed := jsonb_set(rows_in,'{pn_config,0,value}','"changed"');
  changed := jsonb_set(changed,'{pn_mapel_meta,0,kktp_min}','72');
  plan := public.sipena_import_legacy(changed,false)->'summary';
  assert plan @> '[{"table":"pn_config","conflict":1},{"table":"pn_mapel_meta","conflict":1}]';
  begin
    perform public.sipena_import_legacy(changed,true,plan);
    raise assert_failure;
  exception when raise_exception then
    assert sqlerrm like 'Legacy import conflict%';
  end;
  begin
    perform public.sipena_import_legacy('{"pn_auth":[]}',false);
    raise assert_failure;
  exception when raise_exception then
    assert sqlerrm = 'Invalid legacy import request';
  end;
end;
$test$;
rollback;
