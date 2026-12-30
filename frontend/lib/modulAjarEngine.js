/**
 * Engine Modul Ajar Pembelajaran Mendalam (browser-safe & Node-safe).
 * Menggabungkan Data ATP + Jadwal Pelajaran (JJM/pola pertemuan) + kontrak mutu
 * Pembelajaran Mendalam (Identifikasi, Desain, Memahami, Mengaplikasi, Merefleksi,
 * Asesmen, Rubrik, dan LKPD ringkas).
 */

export const MODEL_PEMBELAJARAN_OPTIONS = [
  'Problem Based Learning (PBL)',
  'Project Based Learning (PjBL)',
  'Discovery Learning',
  'Inquiry Learning',
  'Pembelajaran Kontekstual (CTL)',
  'Cooperative Learning'
];

export const DEFAULT_DIMENSI_PROFIL = 'Penalaran Kritis, Kolaborasi, Kemandirian';

function cleanStr(value, fallback = '') {
  const s = String(value === null || value === undefined ? '' : value)
    .replace(/\u2014|\u2013/g, '-')
    .replace(/\r\n/g, '\n')
    .trim();
  return s || fallback;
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
 * Menghitung estimasi pertemuan dan total menit (1 JP SD = 35 menit)
 * berdasarkan JP ATP dan pola pertemuan dari Jadwal Pelajaran.
 */
export function hitungEstimasiPertemuan(alokasiJp, jpPerMinggu = 0, polaPertemuan = '') {
  const jp = Math.max(1, Number.parseInt(String(alokasiJp || '2'), 10) || 2);
  const totalMenit = jp * 35;

  const polaNums = String(polaPertemuan || '')
    .split('+')
    .map(x => Number.parseInt(x.trim(), 10))
    .filter(n => Number.isFinite(n) && n > 0);

  let jpPerPertemuan = 2;
  if (polaNums.length > 0) {
    const avg = polaNums.reduce((a, b) => a + b, 0) / polaNums.length;
    jpPerPertemuan = Math.max(1, Math.round(avg));
  } else if (Number(jpPerMinggu) > 0) {
    jpPerPertemuan = Number(jpPerMinggu) <= 3 ? Number(jpPerMinggu) : 2;
  }

  const jumlahPertemuan = Math.max(1, Math.round(jp / jpPerPertemuan));
  const label = `${jp} JP (${jumlahPertemuan} Pertemuan, ${totalMenit} menit)`;

  return {
    alokasiJp: jp,
    totalMenit,
    jpPerPertemuan,
    jumlahPertemuan,
    label
  };
}

/**
 * Menyusun draf Modul Ajar langsung dari 1 baris Data ATP (tanpa AI, instan).
 * Guru dapat langsung menyimpan, mengedit manual, atau memperkaya dengan AI.
 */
export function buildModulAjarDraftFromAtp({
  atpItem = {},
  kelas = '',
  mapel = '',
  semester = 'I',
  acuanJadwal = null,
  modelPembelajaran = MODEL_PEMBELAJARAN_OPTIONS[0]
} = {}) {
  const noAtp = cleanStr(atpItem.noAtp);
  const materi = cleanStr(atpItem.materi);
  const subMateri = cleanStr(atpItem.subMateri);
  const tp = cleanStr(atpItem.tp || atpItem.tujuanPembelajaran);
  const kktp = cleanStr(atpItem.kktp);
  const cp = cleanStr(atpItem.capaianPembelajaran);
  const dimensi = cleanStr(atpItem.dimensiProfil, DEFAULT_DIMENSI_PROFIL);
  const sumber = cleanStr(atpItem.sumberBelajar, 'Buku teks siswa, papan tulis, kartu aktivitas, dan benda konkret di lingkungan sekolah.');

  const est = hitungEstimasiPertemuan(
    atpItem.alokasiJp,
    acuanJadwal?.jpPerMinggu || 0,
    acuanJadwal?.polaPertemuan || ''
  );

  const menitAwal = Math.max(5, Math.round(est.totalMenit * 0.12));
  const menitMemahami = Math.max(10, Math.round(est.totalMenit * 0.28));
  const menitMengaplikasi = Math.max(15, Math.round(est.totalMenit * 0.42));
  const menitMerefleksi = Math.max(5, est.totalMenit - menitAwal - menitMemahami - menitMengaplikasi);

  const judulTopik = materi
    ? (noAtp ? `Modul Ajar ${noAtp}: ${materi}` : `Modul Ajar: ${materi}`)
    : (noAtp ? `Modul Ajar ${noAtp} (${mapel || kelas})` : `Modul Ajar ${mapel || kelas}`);

  const asesmenParts = [];
  if (atpItem.asesmenAwal) asesmenParts.push(`Asesmen Awal:\n${cleanStr(atpItem.asesmenAwal)}`);
  if (atpItem.asesmenFormatif) asesmenParts.push(`Asesmen Formatif:\n${cleanStr(atpItem.asesmenFormatif)}`);
  if (atpItem.asesmenSumatif) asesmenParts.push(`Asesmen Sumatif:\n${cleanStr(atpItem.asesmenSumatif)}`);

  const rencanaAsesmen = asesmenParts.length > 0
    ? asesmenParts.join('\n\n')
    : [
        'Asesmen Awal: Pertanyaan lisan singkat untuk memetakan kesiapan belajar siswa terkait materi prasyarat.',
        'Asesmen Formatif: Observasi keaktifan diskusi, latihan terbimbing, dan umpan balik langsung saat pengerjaan LKPD.',
        'Asesmen Sumatif: Penilaian unjuk kerja atau tes tertulis singkat yang selaras dengan KKTP.'
      ].join('\n\n');

  const tahapMemahami = cleanStr(atpItem.memahami)
    ? `(${menitMemahami} menit)\n${cleanStr(atpItem.memahami)}`
    : `(${menitMemahami} menit)\n1. Siswa mengamati contoh konkret atau bacaan singkat terkait ${materi || 'topik pembelajaran'}.\n2. Siswa berdiskusi menjawab pertanyaan pemantik untuk membangun pemahaman konsep utama.`;

  const tahapMengaplikasi = cleanStr(atpItem.mengaplikasi)
    ? `(${menitMengaplikasi} menit)\n${cleanStr(atpItem.mengaplikasi)}`
    : `(${menitMengaplikasi} menit)\n1. Siswa menyelesaikan tugas kontekstual pada LKPD secara berkelompok.\n2. Guru menerapkan diferensiasi proses:\n- Murid yang memerlukan dukungan: dibantu kartu petunjuk dan contoh bertahap.\n- Murid dengan kesiapan sesuai target: menyelesaikan tugas inti sesuai KKTP.\n- Murid yang memerlukan pengayaan: mengerjakan tantangan analisis lanjutan.\n3. Perwakilan kelompok mempresentasikan hasil karya untuk ditanggapi teman.`;

  const tahapMerefleksi = cleanStr(atpItem.merefleksi)
    ? `(${menitMerefleksi} menit)\n${cleanStr(atpItem.merefleksi)}`
    : `(${menitMerefleksi} menit)\n1. Siswa menyimpulkan inti pembelajaran hari ini dengan bahasa sendiri.\n2. Siswa menuliskan satu hal baru yang dipahami dan satu hal yang masih ingin diperdalam.\n3. Guru memberikan umpan balik, penguatan, dan doa penutup.`;

  const rubrikDefault = [
    'Pemahaman Konsep | Menjelaskan konsep utama secara lengkap, tepat, dan mandiri dengan contoh nyata | Menjelaskan konsep utama dengan tepat namun contoh masih terbatas | Menjelaskan sebagian konsep utama dengan bantuan guru | Belum mampu menjelaskan konsep utama meski dibantu',
    'Penerapan pada Tugas/LKPD | Menyelesaikan seluruh langkah kerja dengan akurat, runtut, dan bukti jelas | Menyelesaikan sebagian besar langkah kerja dengan cukup akurat | Menyelesaikan sebagian langkah kerja dengan beberapa kekeliruan | Belum menyelesaikan langkah kerja sesuai petunjuk',
    'Kolaborasi & Refleksi | Aktif berkontribusi, menghargai pendapat teman, dan merefleksikan proses belajar dengan jujur | Berkontribusi dengan baik saat diminta dan mampu menyampaikan refleksi singkat | Berkontribusi terbatas dan refleksi masih sangat umum | Belum terlibat aktif dalam kelompok maupun refleksi'
  ].join('\n');

  return {
    judul: judulTopik,
    payload: {
      atpId: cleanStr(atpItem.id),
      noAtp,
      semester: cleanStr(semester, 'I'),
      fase: extractFaseFromKelas(kelas),
      materi,
      subMateri,
      alokasiJp: est.alokasiJp,
      jumlahPertemuan: est.jumlahPertemuan,
      totalMenit: est.totalMenit,
      alokasiWaktu: est.label,
      dimensiProfil: dimensi,
      modelPembelajaran: cleanStr(modelPembelajaran, MODEL_PEMBELAJARAN_OPTIONS[0]),
      capaianPembelajaran: cp,
      tujuanPembelajaran: tp,
      kktp,
      praktikPedagogis: `${cleanStr(modelPembelajaran, MODEL_PEMBELAJARAN_OPTIONS[0])} dengan pendekatan Pembelajaran Mendalam (Berkesadaran, Bermakna, Menggembirakan).`,
      kemitraanPembelajaran: 'Kolaborasi antarpeserta didik dalam kelompok kecil, bimbingan guru kelas, dan dukungan orang tua untuk penguatan di rumah.',
      lingkunganBelajar: 'Ruang kelas yang aman, inklusif, tertata untuk kerja kelompok, serta memanfaatkan lingkungan sekitar sekolah.',
      pemanfaatanDigital: 'Presentasi visual atau media pembelajaran interaktif bila perangkat tersedia, dengan alternatif media cetak dan benda konkret.',
      kegiatanAwal: `(${menitAwal} menit)\n1. Guru membuka pelajaran dengan salam, doa bersama, dan pengecekan kehadiran.\n2. Guru melakukan apersepsi yang mengaitkan pengalaman sehari-hari siswa dengan topik ${materi || 'hari ini'}.\n3. Guru menyampaikan tujuan pembelajaran dan melakukan asesmen awal singkat.`,
      tahapMemahami,
      tahapMengaplikasi,
      tahapMerefleksi,
      rencanaAsesmen,
      rubrikPenilaian: rubrikDefault,
      sumberBelajar: sumber,
      lkpdRingkas: `Judul LKPD: Eksplorasi ${materi || 'Materi Inti'}\nPetunjuk: Kerjakan secara berkelompok, diskusikan setiap langkah, dan tuliskan alasan atas jawaban kalian.\nTugas Utama: Selesaikan latihan penerapan konsep sesuai tujuan pembelajaran dan siapkan presentasi singkat di depan kelas.`
    }
  };
}

/**
 * Menormalisasi hasil JSON dari AI atau data form menjadi payload MODUL_AJAR yang konsisten.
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

  return {
    atpId: pick('atpId'),
    noAtp: pick('noAtp'),
    semester: pick('semester', 'I'),
    fase: pick('fase'),
    materi: pick('materi'),
    subMateri: pick('subMateri'),
    alokasiJp: Number(raw.alokasiJp || fallback.alokasiJp || 0) || 2,
    jumlahPertemuan: Number(raw.jumlahPertemuan || fallback.jumlahPertemuan || 0) || 1,
    totalMenit: Number(raw.totalMenit || fallback.totalMenit || 0) || 70,
    alokasiWaktu: pick('alokasiWaktu', '2 JP (1 Pertemuan, 70 menit)'),
    dimensiProfil: pick('dimensiProfil', DEFAULT_DIMENSI_PROFIL),
    modelPembelajaran: pick('modelPembelajaran', MODEL_PEMBELAJARAN_OPTIONS[0]),
    capaianPembelajaran: pick('capaianPembelajaran'),
    tujuanPembelajaran: pick('tujuanPembelajaran'),
    kktp: pick('kktp'),
    praktikPedagogis: pick('praktikPedagogis'),
    kemitraanPembelajaran: pick('kemitraanPembelajaran'),
    lingkunganBelajar: pick('lingkunganBelajar'),
    pemanfaatanDigital: pick('pemanfaatanDigital'),
    kegiatanAwal: pick('kegiatanAwal'),
    tahapMemahami: pick('tahapMemahami'),
    tahapMengaplikasi: pick('tahapMengaplikasi'),
    tahapMerefleksi: pick('tahapMerefleksi'),
    rencanaAsesmen: pick('rencanaAsesmen'),
    rubrikPenilaian: rubrik,
    sumberBelajar: pick('sumberBelajar'),
    lkpdRingkas: pick('lkpdRingkas')
  };
}

/**
 * Mem-parse teks rubrik format "Aspek | Skor 4 | Skor 3 | Skor 2 | Skor 1" menjadi array baris tabel.
 */
export function parseRubrikRows(rubrikText) {
  const lines = String(rubrikText || '')
    .split(/\r?\n/)
    .map(l => l.trim())
    .filter(Boolean);

  const rows = [];
  for (const line of lines) {
    const cols = line.split('|').map(c => c.trim());
    if (cols.length >= 5) {
      rows.push({
        aspek: cols[0],
        skor4: cols[1],
        skor3: cols[2],
        skor2: cols[3],
        skor1: cols[4]
      });
    }
  }
  return rows;
}
