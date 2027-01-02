/**
 * Engine Modul Ajar Pembelajaran Mendalam Lengkap (33 Bidang Standar ATS SD).
 * Browser-safe & Node-safe (tanpa dependensi Node).
 *
 * Struktur 6 Bagian:
 * I.   IDENTIFIKASI (Karakteristik, CP, Kompetensi Awal, Dimensi Profil Lulusan)
 * II.  DESAIN PEMBELAJARAN (Materi, Submateri, TP, Peran Pertemuan, KKTP,
 *      Pemahaman Bermakna, Pertanyaan Pemantik, Model, Sarana, Digital)
 * III. PENGALAMAN BELAJAR (Memahami, Mengaplikasi + Diferensiasi 3 Jalur, Merefleksi)
 * IV.  ASESMEN PEMBELAJARAN (Awal, Formatif + Kunci/Acuan, Sumatif)
 * V.   RUBRIK PENILAIAN (3 Aspek x 4 Tingkat Kinerja)
 * VI.  LKPD SIAP CETAK & LAMPIRAN (Petunjuk, Aktivitas, Pertanyaan, Produk,
 *      Pengayaan, Penyederhanaan, Refleksi Guru, Refleksi Murid,
 *      Bahan Bacaan/Stimulus, Glosarium, Daftar Pustaka)
 */

import { resolveOfficialCpForAtp } from './cpCatalog046.js';

export const MODEL_PEMBELAJARAN_OPTIONS = [
  'Problem Based Learning (PBL)',
  'Project Based Learning (PjBL)',
  'Discovery Learning',
  'Inquiry Learning',
  'Pembelajaran Kontekstual (CTL)',
  'Cooperative Learning'
];

export const DEFAULT_DIMENSI_PROFIL = 'Penalaran Kritis, Kolaborasi, Kemandirian';

export function stripUptSchoolName(value) {
  return String(value === null || value === undefined ? '' : value)
    .replace(/\bUPT\.?\s+(?=SDN\b|SD\s+Negeri\b)/gi, '');
}

export function sanitizeModulSvg(rawSvg) {
  const s = String(rawSvg || '').trim();
  if (!s || s.length > 14000) return '';
  const match = s.match(/<svg\b[\s\S]*?<\/svg>/i);
  if (!match) return '';
  let svg = match[0]
    .replace(/<(script|style|foreignObject|iframe|object|embed|image|use|audio|video)\b[^>]*>[\s\S]*?<\/\1>/gi, '')
    .replace(/<(script|style|foreignObject|iframe|object|embed|image|use|audio|video)\b[^>]*\/?>/gi, '')
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/\s(?:xlink:)?href\s*=\s*(?:"[^"]*"|'[^']*')/gi, '');
  if (!/\bxmlns=/i.test(svg)) {
    svg = svg.replace(/<svg\b/i, '<svg xmlns="http://www.w3.org/2000/svg"');
  }
  return svg.trim();
}

export function sanitizeImageDataUrl(rawUrl) {
  const s = String(rawUrl || '').trim();
  if (!s || s.length > 380000) return '';
  if (!/^data:image\/(?:png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=\s]+$/i.test(s)) return '';
  return s.replace(/\s+/g, '');
}

export function stripAiMetaNotes(value) {
  return String(value === null || value === undefined ? '' : value)
    .replace(/\(\s*(?:catatan(?:\s+(?:verifikasi|guru|penting|tambahan|ai|editor|penyusun|kaki)){0,3}|note|verifikasi\s+guru|sesuaikan(?:\s+dengan)?|isi\s+sesuai|ganti\s+sesuai|opsional)\s*[:,-][^)]{1,360}\)/gi, '')
    .replace(/\(\s*simulasi\s+pembelajaran\s*\)/gi, '')
    .replace(/\[\s*(?:catatan(?:\s+(?:verifikasi|guru|penting|tambahan|ai|editor|penyusun|kaki)){0,3}|note|verifikasi\s+guru|sesuaikan(?:\s+dengan)?|isi\s+sesuai|ganti\s+sesuai)\s*[:,-]?[^\]]{1,360}\]/gi, '')
    .replace(/^\s*\*?\(?\s*(?:catatan(?:\s+(?:verifikasi|guru|penting|tambahan|ai|editor|penyusun|kaki)){0,3}|note)\s*:[^\n]*\)?\*?\s*$/gim, '')
    .replace(/[ \t]+\./g, '.')
    .replace(/[ \t]+,/g, ',')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function cleanStr(value, fallback = '') {
  const s = stripAiMetaNotes(stripUptSchoolName(value))
    .replace(/\u2014|\u2013/g, '-')
    .replace(/\r\n/g, '\n')
    .trim();
  return s || fallback;
}

export function formatModulAjarJudul({ mapel = '', kelas = '', noAtp = '', materi = '', pertemuanKe = 1 } = {}) {
  const mapelClean = cleanStr(mapel);
  const kelasRaw = cleanStr(kelas);
  const kelasClean = kelasRaw
    ? (/^kelas\s+/i.test(kelasRaw) ? kelasRaw : `Kelas ${kelasRaw}`)
    : '';
  const noClean = cleanStr(noAtp).replace(/^TP[\s.-]*/i, '').trim();
  const tpTag = noClean ? `TP.${noClean}` : '';
  const materiClean = cleanStr(materi);
  const ptn = Math.max(1, Number.parseInt(String(pertemuanKe || 1), 10) || 1);

  const prefix = ['Modul Ajar', mapelClean, kelasClean].filter(Boolean).join(' ');
  const detail = [tpTag, materiClean].filter(Boolean).join(' ');
  return detail ? `${prefix}: ${detail} (Pertemuan ${ptn})` : `${prefix} (Pertemuan ${ptn})`;
}

export function extractFaseFromKelas(kelas) {
  const match = String(kelas || '').match(/\b([1-6])\b/);
  const tingkat = match ? Number(match[1]) : 0;
  if (tingkat === 1 || tingkat === 2) return 'Fase A';
  if (tingkat === 3 || tingkat === 4) return 'Fase B';
  if (tingkat === 5 || tingkat === 6) return 'Fase C';
  return 'Fase SD';
}

/**
 * Aturan pedagogis khusus per mata pelajaran SD (diadopsi dari ATS Subject Intelligence).
 */
export function getAturanKhususMapel(mapel) {
  const nama = String(mapel || '').toLowerCase();

  if (/bahasa indonesia|b\.?\s*indonesia/.test(nama)) {
    return {
      nama: 'Bahasa Indonesia',
      aturan: [
        '- Fokuskan keterampilan berbahasa sesuai TP: menyimak, membaca/memirsa, berbicara/mempresentasikan, atau menulis.',
        '- Sediakan teks bacaan/stimulus utuh ramah anak di bahanBacaan agar seluruh pertanyaan LKPD dan formatif dapat dijawab langsung dari teks.',
        '- Rubrik menilai pemahaman isi teks, ketepatan bukti dari bacaan, struktur/bahasa, dan komunikasi.'
      ].join('\n')
    };
  }
  if (/matematika|\bmtk\b/.test(nama)) {
    return {
      nama: 'Matematika',
      aturan: [
        '- Gunakan alur konkret -> visual/representasi -> simbolik -> pemecahan masalah kontekstual sesuai fase SD.',
        '- Sertakan contoh data, bilangan, atau skenario hitungan konkret di bahanBacaan dan kunci jawaban langkah demi langkah di asesmenFormatif.',
        '- Rubrik menilai ketepatan konsep/prosedur, penalaran strategi, dan kemampuan menjelaskan langkah penyelesaian.'
      ].join('\n')
    };
  }
  if (/\bipas\b|ilmu pengetahuan alam|ipa|ips/.test(nama)) {
    return {
      nama: 'IPAS',
      aturan: [
        '- Gunakan alur mengamati/menanya -> menyelidiki atau mengumpulkan informasi -> mencatat data -> menafsirkan -> menyimpulkan.',
        '- Praktik/pengamatan harus aman untuk SD, memakai alat realistis, memiliki langkah keselamatan, dan alternatif tanpa alat khusus.',
        '- Untuk topik sosial-budaya, gunakan pengamatan sosial, wawancara terarah, dan dokumentasi; untuk sains, gunakan tabel pengamatan/data contoh simulasi.'
      ].join('\n')
    };
  }
  if (/pancasila|ppkn|\bpkn\b/.test(nama)) {
    return {
      nama: 'Pendidikan Pancasila',
      aturan: [
        '- Gunakan studi kasus/dilema kehidupan sehari-hari anak SD (di rumah, sekolah, masyarakat) yang konkret dan tidak menggurui.',
        '- Arahkan siswa pada pengambilan keputusan beralasan dan pembiasaan sikap nyata, bukan sekadar hafalan bunyi sila/pasal.',
        '- Rubrik menilai pemahaman nilai, kualitas alasan/argumen, dan rencana penerapan sikap nyata.'
      ].join('\n')
    };
  }
  if (/agama|pai|al-?qur'?an|pq/.test(nama)) {
    return {
      nama: 'Pendidikan Agama & Budi Pekerti',
      aturan: [
        '- Tekankan pemahaman makna, keteladanan akhlak, dan pembiasaan ibadah/sikap dalam kehidupan sehari-hari.',
        '- Jangan mengarang dalil, terjemahan ayat, atau urutan ibadah sendiri; gunakan pemahaman umum yang baku dan beri catatan verifikasi guru bila diperlukan.',
        '- Rubrik menilai pemahaman konsep, ketepatan praktik/sikap teladan, dan refleksi pembiasaan.'
      ].join('\n')
    };
  }
  if (/pjok|jasmani|olahraga/.test(nama)) {
    return {
      nama: 'PJOK',
      aturan: [
        '- Kegiatan wajib memuat pemanasan, latihan gerak inti bertahap, pendinginan, aturan keselamatan, serta modifikasi gerak sesuai kesiapan fisik.',
        '- Sediakan alternatif alat sederhana dan opsi bila cuaca/lapangan terbatas.',
        '- Asesmen menilai proses teknik gerak, sportivitas/partisipasi, dan pemahaman keselamatan.'
      ].join('\n')
    };
  }
  if (/seni/.test(nama)) {
    return {
      nama: 'Seni Budaya',
      aturan: [
        '- Gunakan alur mengamati karya/objek -> mengeksplorasi unsur seni -> merancang/mencoba -> berkarya/menampilkan -> mengapresiasi dan merefleksi.',
        '- Bahan dan alat harus aman, terjangkau, dengan alternatif dari lingkungan sekitar.',
        '- Rubrik menilai gagasan, proses eksplorasi, penerapan unsur seni, dan kemampuan menjelaskan karya.'
      ].join('\n')
    };
  }
  if (/inggris|english/.test(nama)) {
    return {
      nama: 'Bahasa Inggris',
      aturan: [
        '- Tentukan fungsi komunikatif dan kosakata/pola kalimat inti sesuai fase SD.',
        '- Aktivitas bersifat komunikatif (dialog berpasangan, mendengar-merespons, membaca teks pendek) dengan contoh keluaran Bahasa Inggris yang jelas.',
        '- Rubrik menilai ketepatan makna, kosakata/pola target, dan keberanian berkomunikasi.'
      ].join('\n')
    };
  }
  if (/koding|coding|kecerdasan artifisial|\bkka\b|informatika/.test(nama)) {
    return {
      nama: 'Koding dan Kecerdasan Artifisial',
      aturan: [
        '- Utamakan berpikir komputasional: dekomposisi, pengenalan pola, abstraksi, algoritma, pengujian, dan debugging sesuai fase C.',
        '- Setiap aktivitas digital wajib memiliki alternatif unplugged (tanpa komputer/internet) yang siap dijalankan di kelas.',
        '- Untuk topik AI, sertakan etika penggunaan bertanggung jawab, privasi data, dan verifikasi hasil dengan bahasa ramah anak.'
      ].join('\n')
    };
  }
  if (/minangkabau|\bbam\b|mulok|muatan lokal/.test(nama)) {
    return {
      nama: 'Budaya Alam Minangkabau (BAM)',
      aturan: [
        '- Gunakan konteks Kenagarian Bunga Pasang Salido, Kecamatan IV Jurai, Kabupaten Pesisir Selatan, dan budaya Minangkabau bila relevan dengan TP.',
        '- Sertakan arti Bahasa Indonesia untuk setiap istilah Minangkabau; jangan mengarang pepatah-petitih, sejarah, atau tata cara adat.',
        '- Rubrik menilai pemahaman nilai budaya, ketepatan informasi, dan sikap pelestarian.'
      ].join('\n')
    };
  }
  return {
    nama: cleanStr(mapel, 'Mata Pelajaran SD'),
    aturan: [
      '- Pastikan aktivitas, stimulus, LKPD, asesmen, dan rubrik selaras langsung dengan kata kerja kognitif pada TP dan KKTP.',
      '- Gunakan sarana realistis untuk SD dan bahasa Indonesia baku yang ramah anak.'
    ].join('\n')
  };
}

/**
 * Memecah alokasi JP dalam 1 minggu mengikuti polaPertemuan Jadwal Pelajaran (maks 4 JP/pertemuan).
 */
function splitWeeklyJpByPola(jpMinggu, polaNums = []) {
  let rem = Math.max(0, Number.parseInt(String(jpMinggu || '0'), 10) || 0);
  if (rem <= 0) return [];
  const validPola = (Array.isArray(polaNums) ? polaNums : [])
    .map(n => Number.parseInt(String(n), 10))
    .filter(n => Number.isFinite(n) && n >= 1 && n <= 4);

  const chunks = [];
  let idx = 0;
  while (rem > 0) {
    const step = validPola.length > 0 ? validPola[idx % validPola.length] : (rem <= 4 ? rem : 2);
    const take = Math.min(rem, Math.min(4, step));
    chunks.push(take);
    rem -= take;
    idx += 1;
  }
  return chunks;
}

/**
 * Menyusun daftar pertemuan aktual dari ViewModel Promes (Jadwal Pelajaran x Kalender Akademik).
 * Setiap pertemuan memuat nomor pertemuan, JP aktual, menit (x35), dan Bulan/Minggu Efektif Promes.
 * Otomatis mundur halus (fallback) ke perhitungan JP ATP jika Promes belum tersedia.
 */
export function buildPertemuanScheduleFromPromes({
  atpItem = {},
  promesVm = null,
  acuanJadwal = null
} = {}) {
  const totalJpAtp = Math.max(1, Number.parseInt(String(atpItem.alokasiJp || '2'), 10) || 2);
  const polaRaw = Array.isArray(promesVm?.polaPertemuan) && promesVm.polaPertemuan.length > 0
    ? promesVm.polaPertemuan
    : String(acuanJadwal?.polaPertemuan || '')
      .split('+')
      .map(x => Number.parseInt(x.trim(), 10))
      .filter(n => Number.isFinite(n) && n >= 1 && n <= 4);

  const noAtpNorm = cleanStr(atpItem.noAtp).toLowerCase();
  const promesRow = Array.isArray(promesVm?.rows)
    ? promesVm.rows.find((r) => cleanStr(r.noAtp).toLowerCase() === noAtpNorm)
    : null;

  const weekColumns = Array.isArray(promesVm?.weekColumns) ? promesVm.weekColumns : [];
  const meetings = [];

  if (promesRow && promesRow.alokasiMingguan && weekColumns.length > 0) {
    for (const col of weekColumns) {
      const jpWeek = Number(promesRow.alokasiMingguan[col.key] || 0);
      if (jpWeek <= 0) continue;
      const chunks = splitWeeklyJpByPola(jpWeek, polaRaw);
      for (const jpPtn of chunks) {
        meetings.push({
          pertemuanKe: meetings.length + 1,
          jpPertemuan: jpPtn,
          totalMenit: jpPtn * 35,
          bulan: col.bulan || '',
          minggu: col.minggu || 0,
          jadwalLabel: col.bulan && col.minggu ? `${col.bulan} M${col.minggu}` : '',
          rentangTanggal: col.mulai && col.selesai ? `${col.mulai} s.d. ${col.selesai}` : '',
          sumberJadwal: 'PROMES'
        });
      }
    }
    // Jika masih ada sisa JP belum terjadwal di Promes, tambahkan di akhir agar total JP tetap utuh
    const belum = Math.max(0, Number(promesRow.belumTerjadwalJp || 0));
    if (belum > 0) {
      for (const jpPtn of splitWeeklyJpByPola(belum, polaRaw)) {
        meetings.push({
          pertemuanKe: meetings.length + 1,
          jpPertemuan: jpPtn,
          totalMenit: jpPtn * 35,
          bulan: '',
          minggu: 0,
          jadwalLabel: '',
          rentangTanggal: '',
          sumberJadwal: 'PROMES'
        });
      }
    }
  }

  if (meetings.length === 0) {
    const chunks = splitWeeklyJpByPola(totalJpAtp, polaRaw);
    for (const jpPtn of chunks) {
      meetings.push({
        pertemuanKe: meetings.length + 1,
        jpPertemuan: jpPtn,
        totalMenit: jpPtn * 35,
        bulan: '',
        minggu: 0,
        jadwalLabel: '',
        rentangTanggal: '',
        sumberJadwal: 'ATP_JADWAL'
      });
    }
  }

  return {
    totalJpAtp,
    jumlahPertemuan: meetings.length,
    sumberJadwal: meetings[0]?.sumberJadwal || 'ATP_JADWAL',
    rentangPromes: promesRow && promesRow.mulai && promesRow.mulai !== '-'
      ? (promesRow.mulai === promesRow.selesai ? promesRow.mulai : `${promesRow.mulai} s.d. ${promesRow.selesai}`)
      : '',
    meetings
  };
}

/**
 * Menghitung pembagian pertemuan (maksimal 4 JP per pertemuan, 1 JP = 35 menit)
 * dan durasi terkunci Memahami (22%), Mengaplikasi (64%), Merefleksi (14%).
 */
export function hitungRencanaPertemuan(
  alokasiJp,
  jpPerMinggu = 0,
  polaPertemuan = '',
  pertemuanKe = 1,
  jpPertemuanOverride = 0,
  promesSchedule = null
) {
  const totalJpAtp = Math.max(1, Number.parseInt(String(alokasiJp || '2'), 10) || 2);
  let jumlahPertemuan = 1;
  let ptnKe = 1;
  let jpPertemuan = 2;
  let jadwalPromes = '';

  if (promesSchedule && Array.isArray(promesSchedule.meetings) && promesSchedule.meetings.length > 0) {
    jumlahPertemuan = promesSchedule.meetings.length;
    ptnKe = Math.max(1, Math.min(jumlahPertemuan, Number.parseInt(String(pertemuanKe || '1'), 10) || 1));
    const slot = promesSchedule.meetings[ptnKe - 1];
    jpPertemuan = Number.parseInt(String(jpPertemuanOverride || '0'), 10) || 0;
    if (jpPertemuan < 1 || jpPertemuan > 4) jpPertemuan = slot.jpPertemuan;
    jadwalPromes = slot.jadwalLabel || '';
  } else {
    const polaNums = String(polaPertemuan || '')
      .split('+')
      .map(x => Number.parseInt(x.trim(), 10))
      .filter(n => Number.isFinite(n) && n > 0 && n <= 4);

    let defaultJpPerPertemuan = 2;
    if (polaNums.length > 0) {
      const avg = polaNums.reduce((a, b) => a + b, 0) / polaNums.length;
      defaultJpPerPertemuan = Math.max(1, Math.min(4, Math.round(avg)));
    } else if (Number(jpPerMinggu) > 0) {
      defaultJpPerPertemuan = Number(jpPerMinggu) <= 3 ? Number(jpPerMinggu) : 2;
    }

    jumlahPertemuan = Math.max(1, Math.ceil(totalJpAtp / defaultJpPerPertemuan));
    ptnKe = Math.max(1, Math.min(jumlahPertemuan, Number.parseInt(String(pertemuanKe || '1'), 10) || 1));

    jpPertemuan = Number.parseInt(String(jpPertemuanOverride || '0'), 10) || 0;
    if (jpPertemuan < 1 || jpPertemuan > 4) {
      if (jumlahPertemuan === 1) {
        jpPertemuan = Math.min(4, totalJpAtp);
      } else if (ptnKe === jumlahPertemuan) {
        const sisa = totalJpAtp - defaultJpPerPertemuan * (jumlahPertemuan - 1);
        jpPertemuan = Math.max(1, Math.min(4, sisa > 0 ? sisa : defaultJpPerPertemuan));
      } else {
        jpPertemuan = defaultJpPerPertemuan;
      }
    }
  }

  const totalMenit = jpPertemuan * 35;
  const menitMemahami = Math.max(10, Math.round(totalMenit * 0.22));
  const menitMengaplikasi = Math.max(20, Math.round(totalMenit * 0.64));
  const menitMerefleksi = Math.max(5, totalMenit - menitMemahami - menitMengaplikasi);
  const cleanJadwal = jadwalPromes && !/cadangan\s+semester/i.test(jadwalPromes) ? jadwalPromes : '';
  const jadwalSuffix = cleanJadwal ? `, ${cleanJadwal}` : '';

  return {
    totalJpAtp,
    jumlahPertemuan,
    pertemuanKe: ptnKe,
    jpPertemuan,
    totalMenit,
    menitMemahami,
    menitMengaplikasi,
    menitMerefleksi,
    jadwalPromes: cleanJadwal,
    label: `Pertemuan ${ptnKe} dari ${jumlahPertemuan} (${jpPertemuan} JP = ${totalMenit} menit${jadwalSuffix})`
  };
}

/**
 * Alias kompatibel untuk estimasi pertemuan (tetap dipakai unit test).
 */
export function hitungEstimasiPertemuan(alokasiJp, jpPerMinggu = 0, polaPertemuan = '') {
  const r = hitungRencanaPertemuan(alokasiJp, jpPerMinggu, polaPertemuan, 1);
  return {
    alokasiJp: r.totalJpAtp,
    totalMenit: r.totalJpAtp * 35,
    jpPerPertemuan: r.jpPertemuan,
    jumlahPertemuan: r.jumlahPertemuan,
    label: `${r.totalJpAtp} JP (${r.jumlahPertemuan} Pertemuan, ${r.totalJpAtp * 35} menit)`
  };
}

/**
 * Menyusun draf Modul Ajar 33 bidang lengkap langsung dari 1 baris Data ATP (tanpa AI, instan).
 */
function pickSubMateriForPertemuan(subMateriRaw, pertemuanKe, jumlahPertemuan) {
  const clean = cleanStr(subMateriRaw);
  if (!clean || jumlahPertemuan <= 1) return clean;
  const parts = clean
    .split(/(?:^|\n|\s+)(?:\d+[.)]\s+|[-*]\s+)/)
    .map(s => s.trim())
    .filter(Boolean);
  if (parts.length >= 2) {
    return parts[(Math.max(1, pertemuanKe) - 1) % parts.length];
  }
  return clean;
}

export function buildSiblingSubmateriContext(atpItem, allAtpList = []) {
  if (!atpItem || !Array.isArray(allAtpList) || allAtpList.length < 2) return null;
  const noKey = cleanStr(atpItem.noAtp).toLowerCase();
  if (!noKey) return null;
  const siblings = allAtpList.filter((x) => cleanStr(x?.noAtp).toLowerCase() === noKey);
  if (siblings.length < 2) return null;

  let idx = siblings.findIndex((x) => atpItem.id && x.id === atpItem.id);
  if (idx < 0) {
    const subKey = cleanStr(atpItem.subMateri).toLowerCase();
    idx = siblings.findIndex((x) => cleanStr(x.subMateri).toLowerCase() === subKey);
  }
  if (idx < 0) idx = 0;

  return {
    urutanKe: idx + 1,
    totalBagian: siblings.length,
    sudahDibahas: siblings.slice(0, idx).map((s, i) => `${i + 1}. ${cleanStr(s.subMateri || s.materi || s.tp)}`),
    fokusSekarang: cleanStr(atpItem.subMateri || atpItem.materi || ''),
    belumDibahas: siblings.slice(idx + 1).map((s, i) => `${idx + i + 2}. ${cleanStr(s.subMateri || s.materi || s.tp)}`)
  };
}

export function buildModulAjarDraftFromAtp({
  atpItem = {},
  kelas = '',
  mapel = '',
  semester = 'I',
  acuanJadwal = null,
  promesSchedule = null,
  modelPembelajaran = MODEL_PEMBELAJARAN_OPTIONS[0],
  pertemuanKe = 1,
  jpPertemuan = 0,
  fokusPertemuan = '',
  rangkaianSubmateri = null
} = {}) {
  const noAtp = cleanStr(atpItem.noAtp);
  const materi = cleanStr(atpItem.materi);
  const tp = cleanStr(atpItem.tp || atpItem.tujuanPembelajaran);
  const kktp = cleanStr(atpItem.kktp);
  const fase = extractFaseFromKelas(kelas);
  const r = hitungRencanaPertemuan(
    atpItem.alokasiJp,
    acuanJadwal?.jpPerMinggu || 0,
    acuanJadwal?.polaPertemuan || '',
    pertemuanKe,
    jpPertemuan,
    promesSchedule
  );
  const subMateriRaw = cleanStr(fokusPertemuan || atpItem.subMateri || materi);
  const subMateri = fokusPertemuan ? subMateriRaw : pickSubMateriForPertemuan(subMateriRaw, r.pertemuanKe, r.jumlahPertemuan);
  const cp = cleanStr(
    atpItem.capaianPembelajaran,
    resolveOfficialCpForAtp({ mapel, kelas, fase, tp, materi, subMateri })
  );
  const dimensi = cleanStr(atpItem.dimensiProfil, DEFAULT_DIMENSI_PROFIL);
  const sumber = cleanStr(atpItem.sumberBelajar, 'Buku Siswa dan Buku Guru Kurikulum Merdeka Kemendikdasmen, papan tulis, kartu aktivitas, dan benda konkret di lingkungan sekolah.');

  const materiUntukJudul = (rangkaianSubmateri && rangkaianSubmateri.totalBagian > 1 && subMateri && subMateri.toLowerCase() !== materi.toLowerCase())
    ? [materi, subMateri].filter(Boolean).join(' - ').slice(0, 88)
    : materi;

  const judulTopik = formatModulAjarJudul({
    mapel,
    kelas,
    noAtp,
    materi: materiUntukJudul,
    pertemuanKe: r.pertemuanKe
  });

  const peranPertemuan = r.jumlahPertemuan === 1
    ? `Mencapai tujuan pembelajaran secara utuh melalui eksplorasi konsep, penerapan kontekstual, dan refleksi pada topik ${subMateri || 'utama'}.`
    : (r.pertemuanKe === 1
      ? `Membangun pemahaman konsep awal dan bukti dasar pada fokus ${subMateri || materi} sebagai fondasi pertemuan berikutnya.`
      : (r.pertemuanKe === r.jumlahPertemuan
        ? `Mengintegrasikan pemahaman, menghasilkan produk/unjuk kerja akhir, dan menyimpulkan capaian TP pada topik ${subMateri || materi}.`
        : `Memperdalam penerapan dan analisis pada fokus ${subMateri || materi} menuju ketercapaian TP induk.`));

  const tahapMemahami = cleanStr(atpItem.memahami)
    ? `(${r.menitMemahami} menit)\n1. Guru membuka pelajaran dengan salam, doa, cek kehadiran, dan apersepsi kontekstual.\n2. ${cleanStr(atpItem.memahami)}`
    : `(${r.menitMemahami} menit)\n1. Guru membuka pelajaran dengan salam, doa bersama, dan mengecek kesiapan belajar siswa (5 menit).\n2. Siswa mengamati bahan bacaan/stimulus tentang ${subMateri || 'topik pembelajaran'} dan menjawab pertanyaan pemantik secara lisan (${Math.max(5, r.menitMemahami - 5)} menit).`;

  const tahapMengaplikasi = cleanStr(atpItem.mengaplikasi)
    ? `(${r.menitMengaplikasi} menit)\n${cleanStr(atpItem.mengaplikasi)}\n\nGuru menerapkan diferensiasi proses sebagai berikut:\n- Murid yang memerlukan dukungan: dibantu kartu petunjuk, contoh bertahap, dan bimbingan langsung guru.\n- Murid dengan kesiapan sesuai target: menyelesaikan tugas inti pada LKPD secara mandiri/berkelompok sesuai KKTP.\n- Murid yang memerlukan pengayaan: mengerjakan tantangan analisis lanjutan dan membandingkan alternatif jawaban.`
    : `(${r.menitMengaplikasi} menit)\n1. Siswa dibagi menjadi kelompok kecil (3-4 orang) untuk mengerjakan LKPD terkait ${subMateri || 'topik inti'}.\n2. Siswa mendiskusikan bukti/langkah penyelesaian berdasarkan bahan bacaan yang tersedia.\n3. Guru menerapkan diferensiasi proses sebagai berikut:\n- Murid yang memerlukan dukungan: dibantu contoh bertahap, kartu kata kunci, dan pertanyaan penuntun.\n- Murid dengan kesiapan sesuai target: menyelesaikan seluruh tugas LKPD secara runtut sesuai KKTP.\n- Murid yang memerlukan pengayaan: menyusun contoh kasus tambahan atau memberikan argumen lanjutan.\n4. Perwakilan kelompok mempresentasikan hasil karya di depan kelas untuk mendapat tanggapan teman dan umpan balik guru.`;

  const tahapMerefleksi = cleanStr(atpItem.merefleksi)
    ? `(${r.menitMerefleksi} menit)\n${cleanStr(atpItem.merefleksi)}`
    : `(${r.menitMerefleksi} menit)\n1. Siswa bersama guru menyimpulkan poin penting pembelajaran hari ini dengan bahasa sendiri.\n2. Siswa menjawab pertanyaan refleksi diri tentang hal yang sudah dikuasai dan hal yang masih perlu dilatih.\n3. Guru menyampaikan tindak lanjut, apresiasi, dan menutup pembelajaran dengan doa.`;

  const asesmenAwal = cleanStr(
    atpItem.asesmenAwal,
    `Diagnostik singkat (lisan/tunjuk jari): menanyakan 2 pertanyaan prasyarat terkait ${subMateri || 'materi hari ini'} untuk memetakan kesiapan belajar siswa.`
  );
  const asesmenFormatif = cleanStr(
    atpItem.asesmenFormatif,
    `1. Soal/Tugas 1: Identifikasi 2 informasi penting dari bahan bacaan ${subMateri || 'hari ini'} beserta alasannya.\n   Acuan Jawaban: Siswa menyebutkan minimal 2 poin utama yang sesuai dengan bahan bacaan.\n2. Soal/Tugas 2: Terapkan konsep ${subMateri || 'hari ini'} pada contoh situasi sehari-hari di sekolah.\n   Acuan Jawaban: Siswa memberikan contoh konkret yang logis dan sesuai konsep.`
  );
  const asesmenSumatif = cleanStr(
    atpItem.asesmenSumatif,
    `Produk/Unjuk Kerja LKPD: Lembar hasil analisis dan presentasi kelompok mengenai ${subMateri || 'materi utama'} yang dinilai menggunakan Rubrik Penilaian 4 skala selaras KKTP.`
  );

  const rubrikDefault = [
    'Pemahaman Konsep | Menjelaskan seluruh konsep utama secara tepat, lengkap, dan mandiri dengan bukti konkret | Menjelaskan konsep utama dengan tepat namun bukti masih terbatas | Menjelaskan sebagian konsep utama dengan bimbingan guru | Belum mampu menjelaskan konsep utama meski dibantu',
    'Ketepatan Proses & Produk LKPD | Menyelesaikan seluruh langkah LKPD secara akurat, runtut, dan menghasilkan produk lengkap sesuai KKTP | Menyelesaikan sebagian besar langkah LKPD dengan cukup akurat | Menyelesaikan sebagian langkah LKPD dengan beberapa kekeliruan | Belum menyelesaikan langkah LKPD sesuai petunjuk',
    'Komunikasi, Kolaborasi & Refleksi | Aktif berdiskusi, menyampaikan hasil dengan jelas dan percaya diri, serta merefleksikan proses belajar secara jujur | Berpartisipasi baik dalam kelompok dan menyampaikan hasil cukup jelas | Berpartisipasi terbatas dan memerlukan dorongan saat menyampaikan pendapat | Belum terlibat aktif dalam kelompok maupun kegiatan refleksi'
  ].join('\n');

  const karakteristikDefault = fase === 'Fase A'
    ? 'Peserta didik kelas rendah (usia 6-8 tahun) belajar paling efektif melalui benda konkret, permainan edukatif, visual sederhana, dan instruksi singkat bertahap.'
    : (fase === 'Fase B'
      ? 'Peserta didik kelas menengah (usia 8-10 tahun) mulai mampu bekerja berpasangan/kelompok kecil, mengamati contoh nyata, dan menyusun penjelasan runtut dengan bimbingan bertahap.'
      : 'Peserta didik kelas tinggi (usia 10-12 tahun) mampu melakukan penalaran, analisis sebab-akibat, diskusi argumentatif, dan pemecahan masalah kontekstual secara lebih mandiri.');

  return {
    judul: judulTopik,
    payload: {
      // Metadata ATP & Pertemuan
      atpId: cleanStr(atpItem.id),
      noAtp,
      semester: cleanStr(semester, 'I'),
      fase,
      pertemuanKe: r.pertemuanKe,
      jumlahPertemuan: r.jumlahPertemuan,
      alokasiJp: r.jpPertemuan,
      totalJpAtp: r.totalJpAtp,
      totalMenit: r.totalMenit,
      jadwalPromes: r.jadwalPromes,
      alokasiWaktu: r.label,

      // Bagian I: Identifikasi
      karakteristik: karakteristikDefault,
      capaianPembelajaran: cp,
      kompetensiAwal: `Peserta didik telah mengenal pengalaman sehari-hari dan konsep dasar yang berkaitan dengan ${materi || 'topik pembelajaran'}.`,
      dimensiProfil: dimensi,

      // Bagian II: Desain Pembelajaran
      materi,
      subMateri,
      tujuanPembelajaran: tp,
      peranPertemuan,
      kktp,
      pemahamanBermakna: `Memahami ${materi || 'materi ini'} membantu peserta didik menerapkannya secara bijak dan nyata dalam kehidupan sehari-hari di sekolah maupun di rumah.`,
      pertanyaanPemantik: `1. Pernahkah kalian menjumpai situasi yang berkaitan dengan ${subMateri || 'topik ini'} di sekitar rumah atau sekolah?\n2. Mengapa kita perlu memahami ${subMateri || 'materi ini'} dengan benar?`,
      modelPembelajaran: cleanStr(modelPembelajaran, MODEL_PEMBELAJARAN_OPTIONS[0]),
      kemitraanPembelajaran: 'Kolaborasi antarpeserta didik dalam kelompok kecil, bimbingan guru kelas, dan dukungan orang tua untuk penguatan pembiasaan di rumah.',
      saranaPrasarana: 'Ruang kelas, papan tulis, spidol, buku teks siswa, lembar LKPD cetak, alat tulis, dan benda konkret di sekitar sekolah.',
      pemanfaatanDigital: 'Menampilkan gambar/slide materi bila proyektor tersedia; alternatif non-digital menggunakan kartu bergambar cetak dan papan tulis.',

      // Bagian III: Pengalaman Belajar
      tahapMemahami,
      tahapMengaplikasi,
      tahapMerefleksi,

      // Bagian IV: Asesmen Pembelajaran
      asesmenAwal,
      asesmenFormatif,
      asesmenSumatif,

      // Bagian V: Rubrik Penilaian
      rubrikPenilaian: rubrikDefault,

      // Bagian VI: LKPD Siap Cetak & Lampiran
      lkpdPetunjuk: '1. Tuliskan nama anggota kelompok dan tanggal pada kolom yang tersedia.\n2. Bacalah Bahan Bacaan dengan saksama sebelum menjawab pertanyaan.\n3. Diskusikan setiap langkah bersama kelompok dan tuliskan alasan jawaban dengan rapi.',
      lkpdAktivitas: `1. Amati dan baca stimulus pada Lampiran Bahan Bacaan tentang ${subMateri || 'topik pembelajaran'}.\n2. Catat informasi penting yang ditemukan bersama anggota kelompok.\n3. Susun hasil diskusi dalam bentuk produk kerja sesuai petunjuk guru.`,
      lkpdPertanyaan: `1. Apa informasi atau konsep utama yang kalian temukan pada bacaan tentang ${subMateri || 'materi ini'}?\n2. Berikan 2 contoh penerapan nyata dari konsep tersebut dalam kehidupan sehari-hari!\n3. Kesimpulan apa yang dapat kelompok kalian rumuskan?`,
      lkpdProduk: `Lembar hasil kerja kelompok dan ringkasan simpulan tentang ${subMateri || 'topik pembelajaran'}.`,
      pengayaan: `Siswa yang telah melampaui KKTP diminta menyusun 1 studi kasus atau contoh persoalan baru terkait ${subMateri || 'materi ini'} beserta penyelesaiannya.`,
      penyederhanaan: 'Siswa yang memerlukan dukungan diberikan kartu kata kunci, contoh pengerjaan nomor 1 secara terbimbing, dan pendampingan langkah demi langkah.',
      refleksiGuru: '1. Apakah seluruh langkah pembelajaran dan alokasi waktu berjalan sesuai rencana?\n2. Bagian materi mana yang paling mudah dan paling sulit dipahami peserta didik, serta perbaikan apa yang perlu dilakukan pada pertemuan berikutnya?',
      refleksiMurid: '1. Hal baru apa yang paling menarik yang kamu pelajari hari ini?\n2. Bagian mana yang masih membuatmu bingung dan ingin kamu tanyakan lagi?',
      bahanBacaan: `Mengenal ${subMateri || materi || 'Materi Pembelajaran'}\n\nDalam kehidupan sehari-hari di lingkungan sekolah maupun rumah, kita sering menjumpai berbagai peristiwa yang berkaitan dengan ${subMateri || materi || 'topik ini'}. Memahami konsep dasarnya secara runtut membantu kita berpikir lebih teliti, mengambil keputusan yang tepat, serta bekerja sama dengan baik bersama teman.\n\nMelalui kegiatan pengamatan dan diskusi pada pertemuan ini, peserta didik diajak mencermati contoh nyata, menghubungkan sebab dan akibat, lalu merumuskan simpulan berdasarkan bukti yang ditemukan.`,
      glosarium: `1. ${materi || 'Konsep Utama'}: Gagasan pokok yang dipelajari pada pertemuan ini.\n2. KKTP: Kriteria Ketercapaian Tujuan Pembelajaran sebagai acuan ketuntasan belajar.\n3. Refleksi: Kegiatan meninjau kembali proses dan hasil belajar untuk perbaikan diri.`,
      daftarPustaka: sumber
    }
  };
}

/**
 * Menormalisasi hasil JSON dari AI atau data form menjadi payload MODUL_AJAR 33 bidang yang konsisten.
 * Tetap kompatibel dengan dokumen Modul Ajar versi lama.
 */
export function normalizeModulAjarPayload(raw = {}, fallback = {}) {
  const pick = (key, alt = '') => cleanStr(raw[key], cleanStr(fallback[key], alt));

  let rubrik = '';
  if (Array.isArray(raw.rubrikPenilaian)) {
    rubrik = raw.rubrikPenilaian
      .map((row) => {
        if (typeof row === 'string') return cleanStr(row);
        if (row && typeof row === 'object') {
          return [row.aspek, row.skor4, row.skor3, row.skor2, row.skor1]
            .map(x => cleanStr(x, '-'))
            .join(' | ');
        }
        return '';
      })
      .filter(Boolean)
      .join('\n');
  } else {
    rubrik = pick('rubrikPenilaian');
  }

  // Backward compatibility dengan payload lama (rencanaAsesmen, sumberBelajar, lkpdRingkas)
  const asesmenAwal = pick('asesmenAwal');
  const asesmenFormatif = pick('asesmenFormatif');
  const asesmenSumatif = pick('asesmenSumatif');
  const rencanaAsesmenLama = pick('rencanaAsesmen');
  const daftarPustaka = pick('daftarPustaka', pick('sumberBelajar'));

  return {
    atpId: pick('atpId'),
    noAtp: pick('noAtp'),
    semester: pick('semester', 'I'),
    fase: pick('fase'),
    pertemuanKe: Number(raw.pertemuanKe || fallback.pertemuanKe || 1) || 1,
    jumlahPertemuan: Number(raw.jumlahPertemuan || fallback.jumlahPertemuan || 1) || 1,
    alokasiJp: Number(raw.alokasiJp || fallback.alokasiJp || 2) || 2,
    totalJpAtp: Number(raw.totalJpAtp || fallback.totalJpAtp || raw.alokasiJp || 2) || 2,
    totalMenit: Number(raw.totalMenit || fallback.totalMenit || 70) || 70,
    jadwalPromes: pick('jadwalPromes'),
    alokasiWaktu: pick('alokasiWaktu', 'Pertemuan 1 dari 1 (2 JP = 70 menit)'),

    // I. Identifikasi
    karakteristik: cleanStr(raw.karakteristik).length >= 25
      ? cleanStr(raw.karakteristik)
      : cleanStr(fallback.karakteristik, cleanStr(raw.karakteristik)),
    capaianPembelajaran: pick('capaianPembelajaran'),
    kompetensiAwal: pick('kompetensiAwal'),
    dimensiProfil: pick('dimensiProfil', DEFAULT_DIMENSI_PROFIL),

    // II. Desain Pembelajaran
    materi: pick('materi'),
    subMateri: pick('subMateri'),
    tujuanPembelajaran: pick('tujuanPembelajaran'),
    peranPertemuan: pick('peranPertemuan'),
    kktp: pick('kktp'),
    pemahamanBermakna: pick('pemahamanBermakna'),
    pertanyaanPemantik: pick('pertanyaanPemantik'),
    modelPembelajaran: pick('modelPembelajaran', MODEL_PEMBELAJARAN_OPTIONS[0]),
    kemitraanPembelajaran: pick('kemitraanPembelajaran'),
    saranaPrasarana: pick('saranaPrasarana', pick('lingkunganBelajar')),
    pemanfaatanDigital: pick('pemanfaatanDigital'),

    // III. Pengalaman Belajar
    tahapMemahami: pick('tahapMemahami'),
    tahapMengaplikasi: pick('tahapMengaplikasi'),
    tahapMerefleksi: pick('tahapMerefleksi'),

    // IV. Asesmen Pembelajaran
    asesmenAwal,
    asesmenFormatif,
    asesmenSumatif,
    rencanaAsesmen: rencanaAsesmenLama,

    // V. Rubrik Penilaian
    rubrikPenilaian: rubrik,

    // VI. LKPD Siap Cetak & Lampiran
    lkpdPetunjuk: pick('lkpdPetunjuk'),
    lkpdAktivitas: pick('lkpdAktivitas'),
    lkpdPertanyaan: pick('lkpdPertanyaan'),
    lkpdProduk: pick('lkpdProduk'),
    lkpdRingkas: pick('lkpdRingkas'),
    pengayaan: pick('pengayaan'),
    penyederhanaan: pick('penyederhanaan'),
    refleksiGuru: pick('refleksiGuru'),
    refleksiMurid: pick('refleksiMurid'),
    bahanBacaan: pick('bahanBacaan'),
    ilustrasiCaption: pick('ilustrasiCaption'),
    ilustrasiSvg: sanitizeModulSvg(raw.ilustrasiSvg ?? fallback.ilustrasiSvg ?? ''),
    ilustrasiImageDataUrl: sanitizeImageDataUrl(raw.ilustrasiImageDataUrl ?? fallback.ilustrasiImageDataUrl ?? ''),
    glosarium: pick('glosarium'),
    daftarPustaka
  };
}

/**
 * Mem-parse teks rubrik format "Aspek | Skor 4 | Skor 3 | Skor 2 | Skor 1" menjadi array baris tabel.
 */
function cleanRubrikCell(val) {
  return cleanStr(val)
    .replace(/^(?:skor\s*[1-4]\s*(?:\([^)]*\))?\s*[:\-]?\s*)/i, '')
    .replace(/^(?:sangat\s+baik|baik|cukup|perlu\s+bimbingan)\s*(?:\(skor\s*[1-4]\))?\s*[:\-]\s*/i, '')
    .trim() || '-';
}

export function parseRubrikRows(rubrikText) {
  const lines = String(rubrikText || '')
    .split(/\r?\n/)
    .map(l => l.trim())
    .filter(Boolean);

  const rows = [];
  for (const line of lines) {
    const trimmedPipe = line.replace(/^\|+/, '').replace(/\|+$/, '').trim();
    if (!trimmedPipe) continue;
    const cols = trimmedPipe.split('|').map(c => c.trim());
    if (cols.length < 5) continue;
    if (cols.every(c => /^[:\-=\s]+$/.test(c))) continue;
    if (/^aspek$/i.test(cols[0]) && /skor\s*4|sangat\s+baik/i.test(cols[1])) continue;
    rows.push({
      aspek: cleanStr(cols[0], '-'),
      skor4: cleanRubrikCell(cols[1]),
      skor3: cleanRubrikCell(cols[2]),
      skor2: cleanRubrikCell(cols[3]),
      skor1: cleanRubrikCell(cols[4])
    });
  }
  return rows;
}

/**
 * Menyusun prompt Modul Ajar 6 bagian (33 bidang standar ATS + Juknis Kemendikdasmen)
 * yang dipakai bersama oleh API Gemini otomatis maupun Mode Prompt Web (Gemini / ChatGPT Web).
 */
export function buildModulAjarPrompt({
  kelas = '',
  mapel = '',
  tahunPelajaran = '2026/2027',
  semester = 'I',
  atpItem = {},
  acuanJadwal = null,
  promesSchedule = null,
  modelPembelajaran = MODEL_PEMBELAJARAN_OPTIONS[0],
  pertemuanKe = 1,
  jpPertemuan = 0,
  fokusPertemuan = '',
  ringkasanSebelumnya = '',
  rangkaianSubmateri = null,
  catatanGuru = '',
  wrapInCodeBlock = false
} = {}) {
  const baseDraft = buildModulAjarDraftFromAtp({
    atpItem,
    kelas,
    mapel,
    semester,
    acuanJadwal,
    promesSchedule,
    modelPembelajaran,
    pertemuanKe,
    jpPertemuan,
    fokusPertemuan,
    rangkaianSubmateri
  });
  const p = baseDraft.payload;
  const rencana = hitungRencanaPertemuan(
    atpItem.alokasiJp,
    acuanJadwal?.jpPerMinggu || 0,
    acuanJadwal?.polaPertemuan || '',
    pertemuanKe,
    jpPertemuan,
    promesSchedule
  );
  const fase = extractFaseFromKelas(kelas);
  const aturanMapel = getAturanKhususMapel(mapel);
  const jumlahSoal = rencana.jpPertemuan <= 2 ? '2 sampai 3' : '3 sampai 4';
  const targetKataBacaan = fase === 'Fase A' ? '120 sampai 180 kata' : '180 sampai 280 kata';

  const prompt = [
    'Anda adalah perancang Modul Ajar Pembelajaran Mendalam jenjang SD (SDN 15 Bunga Pasang, Kec. IV Jurai, Kab. Pesisir Selatan).',
    'Susun Modul Ajar LENGKAP 6 BAGIAN (33 bidang standar ATS + Juknis Kemendikdasmen) yang siap dicetak dan langsung dipakai guru mengajar di kelas.',
    '',
    'DATA ACUAN WAJIB:',
    JSON.stringify({
      tahunPelajaran,
      semester,
      kelas,
      fase,
      mapel,
      karakterMapel: aturanMapel.nama,
      noAtp: p.noAtp,
      pertemuanKe: rencana.pertemuanKe,
      jumlahPertemuan: rencana.jumlahPertemuan,
      jpPertemuan: rencana.jpPertemuan,
      totalMenit: rencana.totalMenit,
      jadwalPromes: rencana.jadwalPromes,
      rincianWaktuTerkunci: `MEMAHAMI ${rencana.menitMemahami} menit, MENGAPLIKASI ${rencana.menitMengaplikasi} menit, MEREFLEKSI ${rencana.menitMerefleksi} menit`,
      materi: p.materi,
      subMateriFokus: p.subMateri,
      modelPembelajaran,
      capaianPembelajaran: p.capaianPembelajaran,
      tujuanPembelajaran: p.tujuanPembelajaran,
      kktp: p.kktp,
      dimensiProfil: p.dimensiProfil,
      sumberBelajarAtp: p.daftarPustaka,
      ringkasanPertemuanSebelumnya: ringkasanSebelumnya || 'Belum ada (awal rangkaian)',
      ...(rangkaianSubmateri && rangkaianSubmateri.totalBagian > 1 ? { rangkaianSubmateri } : {}),
      catatanGuru
    }),
    '',
    'ATURAN KHUSUS MATA PELAJARAN:',
    aturanMapel.aturan,
    '',
    'KONTRAK MUTU WAJIB (SEMUA 33 BIDANG HARUS TERISI SUBSTANTIF):',
    '1. TP & KKTP: Pertahankan rumusan tujuanPembelajaran dan kktp sesuai Data Acuan (jika kktp kosong, susun 2-3 indikator operasional selaras TP tanpa angka KKM). Pertahankan capaianPembelajaran sesuai Data Acuan jika sudah terisi.',
    `2. WAKTU TERKUNCI: tahapMemahami (${rencana.menitMemahami} menit), tahapMengaplikasi (${rencana.menitMengaplikasi} menit), tahapMerefleksi (${rencana.menitMerefleksi} menit). Total tepat ${rencana.totalMenit} menit (${rencana.jpPertemuan} JP x 35 menit). Cantumkan menit eksplisit di awal setiap tahap dan rincian langkah bernomor.`,
    '3. PEMBELAJARAN MENDALAM: Langkah kegiatan ditulis sebagai tindakan nyata siswa (berkesadaran, bermakna, menggembirakan) dan memperlihatkan sintaks model pembelajaran yang dipilih.',
    '4. DIFERENSIASI 3 JALUR: tahapMengaplikasi wajib memuat 3 jalur eksplisit: "murid yang memerlukan dukungan", "murid dengan kesiapan sesuai target", dan "murid yang memerlukan pengayaan".',
    `5. ASESMEN SIAP PAKAI: asesmenAwal (diagnostik singkat), asesmenFormatif (${jumlahSoal} soal/tugas nyata beserta kunci jawaban atau acuan respons lengkap), asesmenSumatif (tugas/produk/unjuk kerja konkret yang dinilai rubrik).`,
    '6. RUBRIK 3 ASPEK: rubrikPenilaian berisi array tepat 3 string format 5 kolom dipisah tanda "|": "Nama Aspek | Skor 4 (Sangat Baik) | Skor 3 (Baik) | Skor 2 (Cukup) | Skor 1 (Perlu Bimbingan)". Deskriptor operasional dan dapat diamati.',
    '7. LKPD SIAP CETAK: lkpdPetunjuk (2-3 petunjuk jelas), lkpdAktivitas (langkah kerja konkret siswa), lkpdPertanyaan (3-4 pertanyaan spesifik yang bisa dijawab langsung dari bahanBacaan), lkpdProduk (1 produk utama selaras KKTP). Jika LKPD memuat tabel isian/ceklis untuk murid, WAJIB biarkan kolom jawaban murid kosong ("..." atau kotak "☐") agar siap dicetak dan diisi langsung oleh murid (kunci jawaban cukup diletakkan pada asesmenFormatif).',
    `8. BAHAN BACAAN / STIMULUS UTUH: bahanBacaan wajib berisi judul tematik + 2-3 paragraf mengalir ramah anak (${targetKataBacaan}) atau data/skenario konkret untuk Matematika/Koding yang cukup untuk menjawab seluruh soal LKPD dan Formatif. Tulis judul cerita secara alami tanpa label "(simulasi pembelajaran)".`,
    '9. LAMPIRAN LENGKAP: pengayaan (1 tantangan lanjutan), penyederhanaan (1 dukungan bertahap), refleksiGuru (2-3 pertanyaan), refleksiMurid (2-3 pertanyaan ramah anak), glosarium (3-5 istilah + arti), daftarPustaka (sumber belajar realistis tanpa mengarang URL/halaman palsu).',
    `10. BAHASA, NAMA SEKOLAH & JUDUL: Bahasa Indonesia baku, padat, ramah anak SD, tanpa tanda markdown (** atau #) di dalam isi teks JSON, tanpa em-dash, dan tidak mengosongkan bidang. Nama sekolah WAJIB ditulis "SDN 15 Bunga Pasang" (DILARANG memakai awalan "UPT"). Bidang "judul" WAJIB persis memakai format baku: "${baseDraft.judul}". Jika pertemuan > 1, bedakan fokus/aktivitas/produk secara substantif dari pertemuan sebelumnya.`,
    '11. TANPA CATATAN KAKI ATAU KOMENTAR META: DILARANG menulis catatan verifikasi guru, catatan kaki, komentar dalam kurung, atau instruksi seperti "(catatan verifikasi guru: ...)", "(sesuaikan tahun cetak/edisi ...)", "(catatan guru: ...)", atau "[isi sesuai ...]". Seluruh teks termasuk Daftar Pustaka dan Lampiran wajib bersih siap cetak final.',
    ...(rangkaianSubmateri && rangkaianSubmateri.totalBagian > 1
      ? [
          `11b. KESINAMBUNGAN RANGKAIAN SUBMATERI (BAGIAN ${rangkaianSubmateri.urutanKe} DARI ${rangkaianSubmateri.totalBagian} PADA TP ${p.noAtp || ''}): Fokuskan seluruh isi kegiatan, bahan bacaan, LKPD, dan asesmen HANYA pada submateri "${rangkaianSubmateri.fokusSekarang}". ${rangkaianSubmateri.sudahDibahas.length ? `Gunakan submateri sebelumnya (${rangkaianSubmateri.sudahDibahas.join('; ')}) cukup sebagai apersepsi singkat.` : 'Ini adalah bagian pembuka rangkaian.'} ${rangkaianSubmateri.belumDibahas.length ? `DILARANG mendahului atau membahas mendalam submateri berikutnya (${rangkaianSubmateri.belumDibahas.join('; ')}) agar tidak tumpang-tindih antar-pertemuan.` : 'Ini adalah bagian penutup rangkaian sehingga boleh merangkum capaian utuh TP.'}`
        ]
      : []),
    '12. TABEL & ILUSTRASI VISUAL OTOMATIS: Jika materi/LKPD/asesmen membutuhkan tabel (misal tabel pengamatan IPAS, data Matematika, perbandingan konsep, atau lembar isian LKPD), tulis memakai format tabel Markdown rapi ("| Kolom 1 | Kolom 2 |" diikuti "| --- | --- |"). Jika materi sangat terbantu oleh diagram/gambar visual edukasi (misal bangun datar, pecahan, garis bilangan, jam analog, siklus air, rantai makanan, bagian tumbuhan, bagan alur ibadah/musyawarah, atau peta konsep), isi bidang opsional "ilustrasiCaption" (judul gambar) dan "ilustrasiSvg" berupa 1 elemen <svg viewBox="0 0 520 220" xmlns="http://www.w3.org/2000/svg">...</svg> sederhana, rapi, latar putih, palet warna navy (#16294d), biru (#1b4b91), emas (#a97c26), teks terbaca jelas, tanpa script/URL eksternal. WAJIB pastikan koordinat setiap <text> memiliki jarak aman minimal 16px dan TIDAK pernah menumpuk atau bertabrakan dengan garis, tiang, panah, atau bentuk SVG lain (gunakan tata letak kiri-kanan atau area bawah terpisah yang bersih). Jika tidak perlu diagram, kosongkan "".',
    '',
    wrapInCodeBlock
      ? 'WAJIB bungkus seluruh hasil JSON di dalam 1 blok kode markdown ```json ... ``` (agar muncul tombol Copy/Salin di chat), tanpa teks pembuka atau penutup di luar blok kode, dengan semua kunci berikut:'
      : 'Kembalikan HANYA 1 objek JSON murni (tanpa teks penjelasan lain di luar JSON) dengan semua kunci berikut:',
    '{"judul":"...","karakteristik":"...","capaianPembelajaran":"...","kompetensiAwal":"...","dimensiProfil":"...","materi":"...","subMateri":"...","tujuanPembelajaran":"...","peranPertemuan":"...","kktp":"...","pemahamanBermakna":"...","pertanyaanPemantik":"...","modelPembelajaran":"...","kemitraanPembelajaran":"...","saranaPrasarana":"...","pemanfaatanDigital":"...","tahapMemahami":"...","tahapMengaplikasi":"...","tahapMerefleksi":"...","asesmenAwal":"...","asesmenFormatif":"...","asesmenSumatif":"...","rubrikPenilaian":["Aspek 1 | ... | ... | ... | ...","Aspek 2 | ... | ... | ... | ...","Aspek 3 | ... | ... | ... | ..."],"lkpdPetunjuk":"...","lkpdAktivitas":"...","lkpdPertanyaan":"...","lkpdProduk":"...","pengayaan":"...","penyederhanaan":"...","refleksiGuru":"...","refleksiMurid":"...","bahanBacaan":"...","ilustrasiCaption":"...","ilustrasiSvg":"...","glosarium":"...","daftarPustaka":"..."}'
  ].join('\n');

  return { prompt, baseDraft, rencana, fase };
}

/**
 * Mem-parse hasil salinan JSON dari Gemini Web atau ChatGPT Web (tahan terhadap teks pembuka,
 * code fence ```json, maupun spasi ekstra) menjadi judul & payload Modul Ajar 33 bidang siap pakai.
 */
export function parseExternalAiModulResponse(rawText, baseDraft = null) {
  const text = String(rawText || '')
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .trim();

  if (!text) {
    return { ok: false, error: 'Tempelkan terlebih dahulu hasil JSON dari Gemini Web atau ChatGPT Web.' };
  }

  let candidate = text;
  const fenceMatch = text.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
  if (fenceMatch && fenceMatch[1]) {
    candidate = fenceMatch[1].trim();
  }

  const firstBrace = candidate.indexOf('{');
  const lastBrace = candidate.lastIndexOf('}');
  if (firstBrace === -1 || lastBrace === -1 || lastBrace <= firstBrace) {
    return {
      ok: false,
      error: 'Format JSON tidak ditemukan. Pastikan Anda menyalin seluruh jawaban JSON (mulai dari { sampai }) dari Gemini/ChatGPT.'
    };
  }

  const jsonSlice = candidate.slice(firstBrace, lastBrace + 1);
  let parsed = null;
  try {
    parsed = JSON.parse(jsonSlice);
  } catch (_) {
    // Coba bersihkan trailing comma ringan sebelum } atau ]
    try {
      const cleaned = jsonSlice.replace(/,\s*([}\]])/g, '$1');
      parsed = JSON.parse(cleaned);
    } catch (err) {
      return {
        ok: false,
        error: `JSON dari Gemini/ChatGPT belum lengkap atau terpotong (${err.message}). Salin ulang seluruh blok JSON dari awal { sampai akhir }.`
      };
    }
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, error: 'Respons harus berupa 1 objek JSON Modul Ajar.' };
  }

  const fallbackPayload = baseDraft?.payload || {};
  const judul = cleanStr(baseDraft?.judul, cleanStr(parsed.judul, 'Modul Ajar Pembelajaran Mendalam'));
  const payload = normalizeModulAjarPayload(
    {
      ...parsed,
      atpId: fallbackPayload.atpId || parsed.atpId || '',
      noAtp: fallbackPayload.noAtp || parsed.noAtp || '',
      semester: fallbackPayload.semester || parsed.semester || 'I',
      fase: fallbackPayload.fase || parsed.fase || '',
      pertemuanKe: fallbackPayload.pertemuanKe || parsed.pertemuanKe || 1,
      jumlahPertemuan: fallbackPayload.jumlahPertemuan || parsed.jumlahPertemuan || 1,
      alokasiJp: fallbackPayload.alokasiJp || parsed.alokasiJp || 2,
      totalJpAtp: fallbackPayload.totalJpAtp || parsed.totalJpAtp || 2,
      totalMenit: fallbackPayload.totalMenit || parsed.totalMenit || 70,
      jadwalPromes: fallbackPayload.jadwalPromes || parsed.jadwalPromes || '',
      alokasiWaktu: fallbackPayload.alokasiWaktu || parsed.alokasiWaktu || ''
    },
    fallbackPayload
  );

  return { ok: true, judul, payload };
}
