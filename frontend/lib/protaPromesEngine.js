import { naturalCompareNoAtp } from './atpEngine.js';

export const BULAN_PER_SEMESTER = Object.freeze({
  I: ['Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'],
  II: ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni']
});

function normMonth(str) {
  return String(str || '').trim().toLowerCase().replace(/[^a-z]+/g, '');
}

/**
 * Hitung nomor minggu dalam bulan (1..5) dari tanggal mulai minggu (YYYY-MM-DD).
 */
function weekOfMonthFromIso(iso) {
  const m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return 1;
  const day = parseInt(m[3], 10) || 1;
  return Math.min(5, Math.floor((day - 1) / 7) + 1);
}

/**
 * Bangun ViewModel Program Tahunan (Prota) 1 Tahun (Semester I & Semester II)
 * dengan acuan JJM dari Jadwal Pelajaran x Kalender Pendidikan.
 */
export function buildProtaViewModel({
  atpSem1 = [],
  atpSem2 = [],
  jadwalMapelAcuan = null,
  kalenderSem1 = null,
  kalenderSem2 = null
} = {}) {
  const sortAtp = (list) => list.slice().sort((a, b) => naturalCompareNoAtp(a.noAtp, b.noAtp));
  const s1 = sortAtp(atpSem1).map((it, idx) => ({
    no: idx + 1,
    semester: 'I',
    noAtp: String(it.noAtp || `${idx + 1}`),
    tp: String(it.tp || ''),
    kktp: String(it.kktp || ''),
    materi: String(it.materi || ''),
    subMateri: String(it.subMateri || ''),
    alokasiJp: Math.max(0, Number(it.alokasiJp || 0)),
    dimensiProfil: String(it.dimensiProfil || ''),
    sumberBelajar: String(it.sumberBelajar || '')
  }));
  const s2 = sortAtp(atpSem2).map((it, idx) => ({
    no: s1.length + idx + 1,
    semester: 'II',
    noAtp: String(it.noAtp || `${idx + 1}`),
    tp: String(it.tp || ''),
    kktp: String(it.kktp || ''),
    materi: String(it.materi || ''),
    subMateri: String(it.subMateri || ''),
    alokasiJp: Math.max(0, Number(it.alokasiJp || 0)),
    dimensiProfil: String(it.dimensiProfil || ''),
    sumberBelajar: String(it.sumberBelajar || '')
  }));

  const totalJpS1 = s1.reduce((acc, r) => acc + r.alokasiJp, 0);
  const totalJpS2 = s2.reduce((acc, r) => acc + r.alokasiJp, 0);
  const totalJpTahun = totalJpS1 + totalJpS2;

  const jpPerMinggu = Number(jadwalMapelAcuan?.jpPerMinggu || 0);
  const polaPertemuan = Array.isArray(jadwalMapelAcuan?.polaPertemuan) ? jadwalMapelAcuan.polaPertemuan : [];
  const hasSchedule = jpPerMinggu > 0;

  const targetS1 = hasSchedule ? Number(jadwalMapelAcuan.totalJpEfektifS1 || 0) : 0;
  const targetS2 = hasSchedule ? Number(jadwalMapelAcuan.totalJpEfektifS2 || 0) : 0;
  const targetTahun = targetS1 + targetS2;

  return {
    rowsSem1: s1,
    rowsSem2: s2,
    allRows: [...s1, ...s2],
    totalJpS1,
    totalJpS2,
    totalJpTahun,
    hasSchedule,
    jpPerMinggu,
    polaPertemuan,
    targetS1,
    targetS2,
    targetTahun,
    selisihS1: hasSchedule ? totalJpS1 - targetS1 : 0,
    selisihS2: hasSchedule ? totalJpS2 - targetS2 : 0,
    selisihTahun: hasSchedule ? totalJpTahun - targetTahun : 0,
    pekanEfektifS1: Number(kalenderSem1?.pekanEfektifBulat || 0),
    pekanEfektifS2: Number(kalenderSem2?.pekanEfektifBulat || 0)
  };
}

/**
 * Bangun ViewModel Program Semester (Promes) dengan distribusi mingguan otomatis
 * (6 bulan x M1..M5) mengikuti kapasitas JP mingguan dari Jadwal Pelajaran x Kalender Pendidikan.
 */
export function buildPromesViewModel({
  semester = 'I',
  atpItems = [],
  jadwalMapelAcuan = null,
  kalenderSemester = null
} = {}) {
  const sem = String(semester || 'I').toUpperCase() === 'II' ? 'II' : 'I';
  const months = BULAN_PER_SEMESTER[sem];
  const jpPerMinggu = Math.max(0, Number(jadwalMapelAcuan?.jpPerMinggu || 0));
  const polaPertemuan = Array.isArray(jadwalMapelAcuan?.polaPertemuan) ? jadwalMapelAcuan.polaPertemuan : [];
  const hasSchedule = jpPerMinggu > 0;
  const fallbackWeeklyJp = hasSchedule ? jpPerMinggu : 4;

  // Petakan rincianMingguan dari Kalender Pendidikan ke slot (bulan | minggu 1..5)
  const rincianMingguan = Array.isArray(kalenderSemester?.rincianMingguan) ? kalenderSemester.rincianMingguan : [];
  const slotMetaByKey = new Map();
  const usedWeekByMonth = new Map();

  for (const w of rincianMingguan) {
    const mNorm = normMonth(w.namaBulan);
    if (!mNorm) continue;
    let wk = weekOfMonthFromIso(w.mulai);
    const seenSet = usedWeekByMonth.get(mNorm) || new Set();
    while (seenSet.has(wk) && wk < 5) wk += 1;
    seenSet.add(wk);
    usedWeekByMonth.set(mNorm, seenSet);

    const key = `${mNorm}|${wk}`;
    const status = String(w.statusMinggu || 'EFEKTIF').toUpperCase();
    const regDays = Number(w.hariEfektifReguler || 0);
    const asmDays = Number(w.hariAsesmen || 0);

    let kapasitasJp = 0;
    if (status === 'EFEKTIF' || status === 'CAMPURAN_ASESMEN') {
      // Skala proporsional bila ada hari libur di pekan tsb, atau penuh bila >= 5 hari reguler
      kapasitasJp = regDays >= 5
        ? fallbackWeeklyJp
        : Math.max(0, Math.round((fallbackWeeklyJp * regDays) / 6));
    }

    slotMetaByKey.set(key, {
      key,
      bulan: w.namaBulan,
      minggu: wk,
      mingguKe: Number(w.mingguKe || 0),
      mulai: w.mulai || '',
      selesai: w.selesai || '',
      hariEfektifReguler: regDays,
      hariAsesmen: asmDays,
      hariLibur: Number(w.hariLibur || 0),
      statusMinggu: status,
      kegiatanPenting: String(w.kegiatanPenting || ''),
      kapasitasJp
    });
  }

  // Bangun daftar 30 kolom minggu (6 bulan x 5 minggu)
  const weekColumns = [];
  for (const bulan of months) {
    const mNorm = normMonth(bulan);
    for (let wk = 1; wk <= 5; wk++) {
      const key = `${mNorm}|${wk}`;
      const meta = slotMetaByKey.get(key);
      if (meta) {
        weekColumns.push({ ...meta, exists: true });
      } else {
        weekColumns.push({
          key,
          bulan,
          minggu: wk,
          mingguKe: 0,
          mulai: '',
          selesai: '',
          hariEfektifReguler: 0,
          hariAsesmen: 0,
          hariLibur: 0,
          statusMinggu: 'KOSONG',
          kegiatanPenting: '',
          kapasitasJp: 0,
          exists: false
        });
      }
    }
  }

  // Greedy sequential fill: alokasikan JP tiap TP ke slot minggu efektif secara berurutan
  const activeSlots = weekColumns.filter(c => c.kapasitasJp > 0);
  let slotIdx = 0;
  let remCap = activeSlots.length > 0 ? activeSlots[0].kapasitasJp : 0;

  const sortedAtp = atpItems.slice().sort((a, b) => naturalCompareNoAtp(a.noAtp, b.noAtp));
  let totalScheduled = 0;
  let totalUnscheduled = 0;

  const rows = sortedAtp.map((it, idx) => {
    const total = Math.max(0, Number(it.alokasiJp || 0));
    let remain = total;
    let startSlot = null;
    let endSlot = null;
    const alokasiMingguan = {};

    while (remain > 0 && slotIdx < activeSlots.length) {
      if (remCap <= 0) {
        slotIdx += 1;
        remCap = slotIdx < activeSlots.length ? activeSlots[slotIdx].kapasitasJp : 0;
        continue;
      }
      const slot = activeSlots[slotIdx];
      if (!startSlot) startSlot = slot;
      endSlot = slot;

      const used = Math.min(remain, remCap);
      alokasiMingguan[slot.key] = (alokasiMingguan[slot.key] || 0) + used;
      remain -= used;
      totalScheduled += used;
      remCap -= used;

      if (remCap <= 0) {
        slotIdx += 1;
        remCap = slotIdx < activeSlots.length ? activeSlots[slotIdx].kapasitasJp : 0;
      }
    }

    if (remain > 0) totalUnscheduled += remain;

    return {
      no: idx + 1,
      noAtp: String(it.noAtp || `${idx + 1}`),
      tp: String(it.tp || ''),
      materi: String(it.materi || ''),
      subMateri: String(it.subMateri || ''),
      alokasiJp: total,
      alokasiMingguan,
      mulai: startSlot ? `${startSlot.bulan} M${startSlot.minggu}` : '-',
      selesai: endSlot ? `${endSlot.bulan} M${endSlot.minggu}` : '-',
      belumTerjadwalJp: remain
    };
  });

  const kapasitasJp = activeSlots.reduce((s, c) => s + c.kapasitasJp, 0);
  const totalJpAtp = rows.reduce((s, r) => s + r.alokasiJp, 0);
  const targetJpJadwal = hasSchedule
    ? Number(sem === 'II' ? jadwalMapelAcuan.totalJpEfektifS2 : jadwalMapelAcuan.totalJpEfektifS1) || 0
    : 0;

  return {
    semester: sem,
    months,
    weekColumns,
    rows,
    hasSchedule,
    jpPerMinggu: fallbackWeeklyJp,
    polaPertemuan,
    totalMingguEfektif: activeSlots.length,
    kapasitasJp,
    targetJpJadwal,
    totalJpAtp,
    terjadwalJp: totalScheduled,
    belumTerjadwalJp: totalUnscheduled,
    sisaKapasitasJp: Math.max(0, kapasitasJp - totalScheduled)
  };
}
