import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatNamaPanggilan,
  ringkasProfilNilaiSiswa,
  buildCatatanWaliLokal,
  buildPromptCatatanWali,
  terapkanHasilCatatanAi
} from '../lib/catatanWaliEngine.js';

const MAPEL_SAMPLE = [
  { kode: 'PAIBP', nama: 'Pendidikan Agama Islam' },
  { kode: 'PP', nama: 'Pendidikan Pancasila' },
  { kode: 'BIN', nama: 'Bahasa Indonesia' },
  { kode: 'MTK', nama: 'Matematika' },
  { kode: 'IPAS', nama: 'IPAS' }
];

test('formatNamaPanggilan merapikan huruf kapital penuh menjadi Title Case', () => {
  assert.equal(formatNamaPanggilan('AFKAR YUANDRA'), 'Afkar Yuandra');
  assert.equal(formatNamaPanggilan('  MUHAMMAD   GHANI ZAFIRO '), 'Muhammad Ghani Zafiro');
  assert.equal(formatNamaPanggilan(''), 'Peserta Didik');
});

test('ringkasProfilNilaiSiswa mengelompokkan mapel unggul, bimbingan, rata-rata, dan ekskul', () => {
  const profil = ringkasProfilNilaiSiswa(
    MAPEL_SAMPLE,
    { PAIBP: 92, PP: 88, BIN: 80, MTK: 65, IPAS: 68 },
    [{ nama: 'Pramuka', predikat: 'Sangat Baik' }]
  );

  assert.equal(profil.jumlahMapelTerisi, 5);
  assert.equal(profil.rataRata, 78.6);
  assert.equal(profil.kategori, 'BAIK');
  assert.deepEqual(profil.mapelUnggul.map(m => m.kode), ['PAIBP', 'PP']);
  assert.deepEqual(profil.mapelPerluBimbingan.map(m => m.kode), ['MTK', 'IPAS']);
  assert.deepEqual(profil.ekskul, ['Pramuka (Sangat Baik)']);
});

test('buildCatatanWaliLokal menghasilkan catatan kontekstual tanpa em-dash', () => {
  const profil = ringkasProfilNilaiSiswa(
    MAPEL_SAMPLE,
    { PAIBP: 94, PP: 91, BIN: 90, MTK: 89, IPAS: 92 },
    [{ nama: 'Pramuka', predikat: 'Sangat Baik' }]
  );
  const teks = buildCatatanWaliLokal(profil, 'ALETA QUENBY', { gaya: 'apresiatif', semester: 'I' });

  assert.ok(teks.includes('Ananda Aleta Quenby'));
  assert.ok(teks.includes('Pendidikan Agama Islam'));
  assert.ok(teks.includes('Pramuka'));
  assert.equal(teks.includes('\u2014'), false);
});

test('buildPromptCatatanWali hanya mengirim ringkasan anonim tanpa nama/NISN siswa', () => {
  const prompt = buildPromptCatatanWali({
    kelas: 'Kelas 6 A',
    semester: 'I',
    tahunPelajaran: '2026/2027',
    gaya: 'standar',
    items: [
      {
        id: 'S1',
        rataRata: 84.2,
        kategori: 'BAIK',
        jumlahMapelTerisi: 5,
        mapelUnggul: [{ mapel: 'Matematika', nilai: 92 }],
        mapelPerluBimbingan: [{ mapel: 'IPAS', nilai: 72 }],
        ekskul: ['Pramuka (Baik)']
      }
    ]
  });

  assert.ok(prompt.includes('Kelas 6 A'));
  assert.ok(prompt.includes('{NAMA}'));
  assert.ok(prompt.includes('"id":"S1"'));
  assert.equal(prompt.includes('AFKAR'), false);
});

test('terapkanHasilCatatanAi mengganti placeholder {NAMA} dan membersihkan em-dash', () => {
  const mapped = terapkanHasilCatatanAi(
    [
      { id: 'S1', catatan: 'Ananda {NAMA} sangat aktif — terus tingkatkan latihan Matematika' },
      { id: 'S99', catatan: 'Harus diabaikan' }
    ],
    {
      S1: { sKey: '3148860228', nama: 'AFKAR YUANDRA' }
    }
  );

  assert.equal(Object.keys(mapped).length, 1);
  assert.equal(
    mapped['3148860228'],
    'Ananda Afkar Yuandra sangat aktif, terus tingkatkan latihan Matematika.'
  );
  assert.equal(mapped['3148860228'].includes('\u2014'), false);
});
