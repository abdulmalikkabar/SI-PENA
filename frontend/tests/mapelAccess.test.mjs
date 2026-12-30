import assert from 'node:assert/strict';
import test from 'node:test';
import {
  canEditMapelForUser,
  expandKelasList,
  isSameMapelAccess,
  matchesUserKelas
} from '../lib/mapelAccess.js';

const MAPEL_META = [
  {
    id_mapel: 'AGAMA',
    mapel_db_gtk: 'Pendidikan Agama dan Budi Pekerti',
    nama_cetak_pts: 'Pendidikan Agama dan Budi Pekerti',
    kode_nilai_akademik: 'AGAMA'
  },
  {
    id_mapel: 'PQ',
    mapel_db_gtk: "Pendidikan Al-Qur'an",
    nama_cetak_pts: "Pendidikan Al-Qur'an",
    kode_nilai_akademik: 'PQ'
  },
  {
    id_mapel: 'PJOK',
    mapel_db_gtk: 'Pendidikan Jasmani, Olahraga, dan Kesehatan',
    nama_cetak_pts: 'Pendidikan Jasmani, Olahraga, dan Kesehatan',
    kode_nilai_akademik: 'PJOK'
  },
  {
    id_mapel: 'MM',
    mapel_db_gtk: 'Matematika',
    nama_cetak_pts: 'Matematika',
    kode_nilai_akademik: 'MM'
  }
];

test('Guru Mapel PJOK cocok meski nama mapel disingkat, beda koma, atau dari jabatan', () => {
  const variants = [
    { role: 'GURU_MAPEL', kelasList: ['Kelas 1 A', 'Kelas 6 A'], mapelList: ['PJOK'] },
    { role: 'GURU_MAPEL', kelasList: ['Kelas 1 A', 'Kelas 6 A'], mapelList: ['Penjasorkes'] },
    { role: 'GURU_MAPEL', kelasList: ['Kelas 1 A', 'Kelas 6 A'], mapelList: ['Pendidikan Jasmani Olahraga dan Kesehatan'] },
    { role: 'GURU_MAPEL', kelasList: ['Kelas 1 A', 'Kelas 6 A'], mapelList: [], jabatan: 'Guru PJOK' }
  ];

  for (const user of variants) {
    assert.equal(
      canEditMapelForUser(user, 'Kelas 6 A', 'Pendidikan Jasmani, Olahraga, dan Kesehatan', MAPEL_META),
      true
    );
    assert.equal(
      canEditMapelForUser(user, 'Kelas 6 A', 'Matematika', MAPEL_META),
      false
    );
    assert.equal(
      canEditMapelForUser(user, 'Kelas 6 A', 'Pendidikan Agama dan Budi Pekerti', MAPEL_META),
      false
    );
  }
});

test('Pencocokan kelas mendukung rentang dan tingkat tanpa huruf rombel', () => {
  assert.deepEqual(expandKelasList('1-6'), [
    'Kelas 1', 'Kelas 2', 'Kelas 3', 'Kelas 4', 'Kelas 5', 'Kelas 6'
  ]);
  assert.deepEqual(expandKelasList('1A - 3A'), ['Kelas 1 A', 'Kelas 2 A', 'Kelas 3 A']);
  assert.deepEqual(expandKelasList('Semua Kelas'), ['SEMUA']);

  const guruRentang = { role: 'GURU_MAPEL', kelasList: ['Kelas 1', 'Kelas 6'], mapelList: ['PJOK'] };
  assert.equal(matchesUserKelas(guruRentang, 'Kelas 6 A'), true);
  assert.equal(matchesUserKelas(guruRentang, 'Kelas 3 A'), false);
  assert.equal(canEditMapelForUser(guruRentang, 'Kelas 6 A', 'PJOK', MAPEL_META), true);
});

test('PAI tidak tertukar dengan Pendidikan Al-Quran dan peran lain tetap sesuai', () => {
  assert.equal(isSameMapelAccess('PAI', "Pendidikan Al-Qur'an", MAPEL_META), false);
  assert.equal(isSameMapelAccess('PAI', 'Pendidikan Agama dan Budi Pekerti', MAPEL_META), true);
  assert.equal(isSameMapelAccess('PQ', "Pendidikan Al-Qur'an", MAPEL_META), true);

  const kepsek = { role: 'KEPSEK', kelasList: [], mapelList: [] };
  assert.equal(canEditMapelForUser(kepsek, 'Kelas 6 A', 'PJOK', MAPEL_META), false);

  const admin = { role: 'ADMIN', kelasList: [], mapelList: [] };
  assert.equal(canEditMapelForUser(admin, 'Kelas 6 A', 'PJOK', MAPEL_META), true);
});

test('Wali Kelas tidak bisa mengedit mapel yang diampu Guru Mapel spesialis', () => {
  const walas = {
    idGtk: 'GTK_WALAS_6A',
    role: 'WALI',
    kelasList: ['Kelas 6 A'],
    waliKelasOf: 'Kelas 6 A',
    mapelList: ['Guru Kelas']
  };
  const guruMapelByKelas = {
    'Kelas 6 A': [{ idGtk: 'GTK_PAI', mapel: 'PAI' }],
    'Kelas 6': [{ idGtk: 'GTK_PJOK', mapel: 'PJOK' }]
  };

  assert.equal(
    canEditMapelForUser(walas, 'Kelas 6 A', 'Pendidikan Agama dan Budi Pekerti', MAPEL_META, guruMapelByKelas),
    false
  );
  assert.equal(
    canEditMapelForUser(walas, 'Kelas 6 A', 'Pendidikan Jasmani, Olahraga, dan Kesehatan', MAPEL_META, guruMapelByKelas),
    false
  );
  assert.equal(
    canEditMapelForUser(walas, 'Kelas 6 A', 'Matematika', MAPEL_META, guruMapelByKelas),
    true
  );
});
