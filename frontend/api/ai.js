import { requireAuth } from '../lib/hybrid/authKalender.js';
import { ApiError } from '../lib/hybrid/db.js';
import { resolveActiveGeminiKey } from '../lib/hybrid/aiKeyStore.js';
import { applySafeTypoFix, normalizeNoAtp, normalizeSemesterRoman, validateAtpRecord } from '../lib/atpEngine.js';
import { defaultIsHariEfektif, normalizeIsoDate, normalizeKategoriKalender } from '../lib/kalenderEngine.js';
import {
  buildModulAjarDraftFromAtp,
  extractFaseFromKelas,
  getAturanKhususMapel,
  hitungRencanaPertemuan,
  normalizeModulAjarPayload
} from '../lib/modulAjarEngine.js';

const GEMINI_MODELS = [
  'gemini-3.5-flash-lite',
  'gemini-3.8-flash',
  'gemini-3.6-flash',
  'gemini-2.5-flash'
];

export function buildGeminiEndpoint(model) {
  return {
    provider: 'Google AI Studio',
    url: `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`
  };
}

function labelSumberKey(source) {
  if (source === 'USER') return 'Kunci Pribadi Anda';
  if (source === 'SCHOOL') return 'Kunci Bersama Sekolah';
  return 'Kunci Server';
}

async function callGeminiJson(parts, apiKey, maxOutputTokens = 6144, perModelTimeoutMs = 26000, keySource = '') {
  let lastErr = 'Gagal menghubungi layanan Gemini AI.';
  let sawQuota = false;
  let sawAuth = false;
  const srcLabel = labelSumberKey(keySource);

  for (const model of GEMINI_MODELS) {
    const { url, provider } = buildGeminiEndpoint(model);
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey
        },
        body: JSON.stringify({
          contents: [{ role: 'user', parts }],
          generationConfig: {
            maxOutputTokens,
            responseMimeType: 'application/json'
          }
        }),
        signal: AbortSignal.timeout(perModelTimeoutMs)
      });
      if (!res.ok) {
        let detail = '';
        try {
          const errJson = await res.json();
          detail = String(errJson?.error?.message || '').trim().slice(0, 160);
        } catch {
          // Abaikan bila body error bukan JSON
        }
        lastErr = `${model} HTTP ${res.status}${detail ? `: ${detail}` : ''}`;
        if (res.status === 429 || /quota|resource.?exhausted|rate.?limit/i.test(detail)) {
          sawQuota = true;
          continue;
        }
        if (res.status === 401 || res.status === 403) {
          sawAuth = true;
          break;
        }
        continue;
      }
      const json = await res.json();
      const text = json?.candidates?.[0]?.content?.parts?.map(p => p.text || '').join('') || '';
      const clean = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
      if (clean) return { model, provider, data: JSON.parse(clean) };
    } catch (err) {
      lastErr = String(err?.message || lastErr);
    }
  }

  if (sawAuth) {
    throw new ApiError(
      `API Key AI (${srcLabel}) tidak valid atau sudah dinonaktifkan. Silakan periksa atau ganti di menu "Pengaturan API Key AI".`,
      'AI_KEY_INVALID',
      401
    );
  }
  if (sawQuota) {
    throw new ApiError(
      `Kuota API Key AI (${srcLabel}) saat ini sudah habis atau mencapai batas permintaan harian/menit. Silakan tunggu beberapa menit, masukkan API Key pribadi lain di menu "Pengaturan API Key AI", atau gunakan tombol "Isi dari Data ATP" tanpa AI.`,
      'AI_QUOTA_EXCEEDED',
      429
    );
  }
  throw new ApiError(`Layanan AI belum berhasil memproses permintaan (${lastErr}).`, 'AI_ERROR', 502);
}

export default async function aiHandler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  const ok = (data, message = 'OK') => res.status(200).json({ ok: true, message, data });
  const fail = (status, code, error) => res.status(status).json({ ok: false, code, error });

  if (req.method !== 'POST') return fail(405, 'METHOD', 'Gunakan POST.');
  const body = (req.body && typeof req.body === 'object') ? req.body : {};
  const action = String(body.action || '').trim();
  const token = String(body.token || '').trim();

  try {
    const user = await requireAuth(token);
    if (user.role === 'KEPSEK') {
      throw new ApiError('FORBIDDEN: Akun Kepala Sekolah bersifat baca saja.', 'FORBIDDEN', 403);
    }

    const resolved = await resolveActiveGeminiKey(user);
    const apiKey = resolved.apiKey;
    if (!apiKey) {
      return fail(
        503,
        'AI_DISABLED',
        'Gemini API Key belum diatur. Guru dapat mengisi API Key pribadi lewat tombol "Pengaturan AI", atau Operator dapat mengisi API Key sekolah di Panel Operator. Impor Excel Langsung tetap dapat digunakan tanpa AI.'
      );
    }

    if (action === 'testAiKey') {
      const { model, provider } = await callGeminiJson([{ text: 'Kembalikan JSON {"ok":true}' }], apiKey, 512, 26000, resolved.source);
      return ok(
        { model, provider, source: resolved.source },
        `Koneksi Gemini AI aktif (${provider} / ${model}, sumber kunci: ${resolved.source}).`
      );
    }

    if (action === 'extractAtp') {
      const textContent = String(body.textContent || '').trim().slice(0, 60000);
      const base64Data = String(body.base64Data || '').replace(/^data:[^;]+;base64,/, '').trim();
      const mimeType = String(body.mimeType || '').trim();
      const hints = body.hints || {};

      if (!textContent && !base64Data) {
        return fail(400, 'INVALID_INPUT', 'Teks atau berkas dokumen ATP wajib dikirim.');
      }
      if (base64Data && base64Data.length > 5_500_000) {
        return fail(413, 'TOO_LARGE', 'Ukuran berkas melebihi batas 4 MB untuk ekstraksi AI.');
      }

      const prompt = [
        'Anda adalah asisten ekstraksi Alur Tujuan Pembelajaran (ATP) Kurikulum Merdeka SD Indonesia.',
        'Ekstrak seluruh baris ATP dari dokumen berikut menjadi array JSON murni.',
        'Dokumen ATP dapat berisi 1 semester atau langsung 2 semester (Semester I dan Semester II dalam 1 berkas).',
        'Deteksi semester setiap baris secara akurat dari kolom Semester atau dari baris pemisah seperti "Asesmen Sumatif Semester 1" / "Sumatif Akhir Semester 1" / "Total JP Semester 1" (baris TP setelah pemisah tersebut adalah Semester "II").',
        'Abaikan judul dokumen, baris jumlah/total JP, baris PTS/STS/SAS/Asesmen Sumatif Tengah atau Akhir Semester, tanda tangan, dan catatan kaki.',
        'Jangan mengarang tujuan pembelajaran yang tidak ada pada dokumen.',
        'Petunjuk konteks: ' + JSON.stringify({
          tahunPelajaran: hints.tahunPelajaran || '2026/2027',
          kelas: hints.kelas || '',
          semesterDefault: hints.semester || 'I',
          mapel: hints.mapel || ''
        }),
        'Kembalikan HANYA array JSON objek dengan field:',
        '[{"noAtp":"1.1","semester":"I","tp":"...","kktp":"...","materi":"...","subMateri":"...","alokasiJp":4,"dimensiProfil":"...","memahami":"...","mengaplikasi":"...","merefleksi":"...","asesmenAwal":"...","asesmenFormatif":"...","asesmenSumatif":"...","sumberBelajar":"...","capaianPembelajaran":"..."}]'
      ].join('\n');

      const parts = [{ text: prompt }];
      if (textContent) {
        parts.push({ text: `ISI DOKUMEN:\n${textContent}` });
      } else {
        parts.push({ inlineData: { mimeType: mimeType || 'application/pdf', data: base64Data } });
      }

      const { model, data } = await callGeminiJson(parts, apiKey, 8192, 26000, resolved.source);
      const list = Array.isArray(data) ? data : (Array.isArray(data?.records) ? data.records : []);
      const records = list.map((r, idx) => {
        const rec = {
          tahunPelajaran: String(hints.tahunPelajaran || '2026/2027').trim(),
          kelas: String(hints.kelas || '').trim(),
          mapel: String(hints.mapel || '').trim(),
          semester: normalizeSemesterRoman(r?.semester || hints.semester || 'I'),
          noAtp: normalizeNoAtp(r?.noAtp) || `TP-${idx + 1}`,
          tp: applySafeTypoFix(r?.tp || r?.tujuanPembelajaran || ''),
          kktp: applySafeTypoFix(r?.kktp || ''),
          materi: applySafeTypoFix(r?.materi || ''),
          subMateri: applySafeTypoFix(r?.subMateri || ''),
          alokasiJp: Math.max(1, parseInt(String(r?.alokasiJp || '2').replace(/[^\d]/g, '') || '2', 10) || 2),
          dimensiProfil: applySafeTypoFix(r?.dimensiProfil || ''),
          memahami: applySafeTypoFix(r?.memahami || ''),
          mengaplikasi: applySafeTypoFix(r?.mengaplikasi || ''),
          merefleksi: applySafeTypoFix(r?.merefleksi || ''),
          asesmenAwal: applySafeTypoFix(r?.asesmenAwal || ''),
          asesmenFormatif: applySafeTypoFix(r?.asesmenFormatif || ''),
          asesmenSumatif: applySafeTypoFix(r?.asesmenSumatif || ''),
          sumberBelajar: applySafeTypoFix(r?.sumberBelajar || ''),
          capaianPembelajaran: applySafeTypoFix(r?.capaianPembelajaran || ''),
          statusValidasi: 'SIAP'
        };
        rec.errors = validateAtpRecord(rec);
        return rec;
      }).filter(r => r.tp || r.materi);

      return ok({ model, records }, `AI mendeteksi ${records.length} baris ATP. Silakan tinjau sebelum disimpan.`);
    }

    if (action === 'draftKktp') {
      const items = Array.isArray(body.items) ? body.items.slice(0, 15) : [];
      if (items.length === 0) return fail(400, 'INVALID_INPUT', 'Daftar TP kosong.');

      const input = items.map((r, i) => ({
        id: i + 1,
        kelas: String(r.kelas || '').slice(0, 30),
        fase: String(r.fase || '').slice(0, 10),
        mapel: String(r.mapel || '').slice(0, 100),
        tp: String(r.tp || '').slice(0, 1000),
        materi: String(r.materi || '').slice(0, 300),
        subMateri: String(r.subMateri || '').slice(0, 300)
      }));

      const prompt = [
        'Susun draf KKTP (Kriteria Ketercapaian Tujuan Pembelajaran) untuk setiap TP berikut.',
        'Buat 2 sampai 4 indikator ketercapaian singkat, konkret, dapat diamati dan dinilai sesuai kelas dan fase.',
        'Jangan mengubah TP dan jangan menulis batas nilai angka KKM.',
        'Kembalikan HANYA array JSON: [{"id":1,"indikator":["indikator 1","indikator 2"]}]',
        JSON.stringify(input)
      ].join('\n');

      const { model, data } = await callGeminiJson([{ text: prompt }], apiKey, 4096, 26000, resolved.source);
      const out = Array.isArray(data) ? data : [];
      const mapped = {};
      for (const entry of out) {
        if (!entry || !Number.isInteger(entry.id) || !Array.isArray(entry.indikator)) continue;
        const clean = entry.indikator
          .filter(s => typeof s === 'string' && s.trim().length >= 10)
          .slice(0, 4)
          .map((s, idx) => `${idx + 1}. ${s.replace(/^\d+[.)]\s*/, '').trim()}`);
        if (clean.length >= 2) mapped[entry.id] = clean.join('\n');
      }
      return ok({ model, kktpById: mapped }, `Draf KKTP AI berhasil dibuat untuk ${Object.keys(mapped).length} TP.`);
    }

    if (action === 'extractKalender') {
      if (user.role !== 'ADMIN') {
        throw new ApiError('FORBIDDEN: Hanya Operator (ADMIN) yang dapat memindai Kalender Pendidikan.', 'FORBIDDEN', 403);
      }
      const textContent = String(body.textContent || '').trim().slice(0, 60000);
      const base64Data = String(body.base64Data || '').replace(/^data:[^;]+;base64,/, '').trim();
      const mimeType = String(body.mimeType || '').trim();
      const tahunPelajaran = String(body.tahunPelajaran || '2026/2027').trim();

      if (!textContent && !base64Data) {
        return fail(400, 'INVALID_INPUT', 'Teks atau berkas surat Kalender Pendidikan wajib dikirim.');
      }
      if (base64Data && base64Data.length > 5_500_000) {
        return fail(413, 'TOO_LARGE', 'Ukuran berkas melebihi batas 4 MB untuk pemindaian AI.');
      }

      const prompt = [
        'Anda adalah asisten ekstraksi Kalender Pendidikan SD Indonesia.',
        `Ekstrak seluruh tanggal penting, hari libur nasional/keagamaan, libur semester, MPLS, PTS/STS, SAS/PAS, class meeting, pengolahan nilai, pembagian rapor, dan kegiatan sekolah untuk Tahun Pelajaran ${tahunPelajaran}.`,
        'Abaikan hari pembelajaran rutin biasa.',
        'Gunakan format tanggal YYYY-MM-DD.',
        'Pilih kategori HANYA dari: LIBUR_NASIONAL, LIBUR_KEAGAMAAN, LIBUR_SEMESTER, MPLS, PTS, SAS, ASESMEN, PENGOLAHAN_NILAI, RAPOR, RAMADAN, KEGIATAN_SEKOLAH, INFORMASI.',
        'Set isHariEfektif = true HANYA untuk PTS, SAS, ASESMEN, KEGIATAN_SEKOLAH, INFORMASI; set isHariEfektif = false untuk semua LIBUR_*, MPLS, PENGOLAHAN_NILAI, RAPOR, RAMADAN.',
        'Kembalikan HANYA array JSON murni: [{"mulai":"2026-08-17","selesai":"2026-08-17","namaKegiatan":"HUT Kemerdekaan RI","kategori":"LIBUR_NASIONAL","isHariEfektif":false}]'
      ].join('\n');

      const parts = [{ text: prompt }];
      if (textContent) {
        parts.push({ text: `ISI DOKUMEN KALENDER:\n${textContent}` });
      } else {
        parts.push({ inlineData: { mimeType: mimeType || 'application/pdf', data: base64Data } });
      }

      const { model, data } = await callGeminiJson(parts, apiKey, 8192, 26000, resolved.source);
      const list = Array.isArray(data) ? data : (Array.isArray(data?.events) ? data.events : []);
      const events = list.map(ev => {
        const mulai = normalizeIsoDate(ev?.mulai);
        const selesaiRaw = normalizeIsoDate(ev?.selesai);
        const selesai = selesaiRaw && selesaiRaw >= mulai ? selesaiRaw : mulai;
        const namaKegiatan = String(ev?.namaKegiatan || ev?.keterangan || '').trim();
        const kategori = normalizeKategoriKalender(ev?.kategori, namaKegiatan);
        const isHariEfektif = typeof ev?.isHariEfektif === 'boolean'
          ? ev.isHariEfektif
          : defaultIsHariEfektif(kategori, '');
        return { mulai, selesai, namaKegiatan, kategori, isHariEfektif, berlakuUntuk: 'SEMUA' };
      }).filter(ev => ev.mulai && ev.namaKegiatan);

      events.sort((a, b) => a.mulai.localeCompare(b.mulai));
      return ok({ model, events }, `AI mendeteksi ${events.length} agenda Kalender Pendidikan. Silakan periksa sebelum diterapkan.`);
    }

    if (action === 'generateModulAjar') {
      const kelas = String(body.kelas || '').trim();
      const mapel = String(body.mapel || '').trim();
      const tahunPelajaran = String(body.tahunPelajaran || '2026/2027').trim();
      const semester = normalizeSemesterRoman(body.semester || 'I');
      const atpItem = (body.atpItem && typeof body.atpItem === 'object') ? body.atpItem : {};
      const acuanJadwal = (body.acuanJadwal && typeof body.acuanJadwal === 'object') ? body.acuanJadwal : null;
      const modelPembelajaran = String(body.modelPembelajaran || 'Problem Based Learning (PBL)').trim();
      const pertemuanKe = Math.max(1, Number.parseInt(String(body.pertemuanKe || '1'), 10) || 1);
      const jpPertemuan = Number.parseInt(String(body.jpPertemuan || '0'), 10) || 0;
      const promesSchedule = (body.promesSchedule && typeof body.promesSchedule === 'object') ? body.promesSchedule : null;
      const fokusPertemuan = String(body.fokusPertemuan || '').trim();
      const ringkasanSebelumnya = String(body.ringkasanSebelumnya || '').trim().slice(0, 400);
      const catatanGuru = String(body.catatanGuru || '').trim().slice(0, 600);

      if (!kelas || !mapel) {
        return fail(400, 'INVALID_INPUT', 'Kelas dan mata pelajaran wajib diisi.');
      }
      if (!String(atpItem.tp || atpItem.tujuanPembelajaran || '').trim() && !String(atpItem.materi || '').trim()) {
        return fail(400, 'INVALID_INPUT', 'Pilih minimal satu Tujuan Pembelajaran (ATP) atau isi topik materi.');
      }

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
        fokusPertemuan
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
        'Anda adalah perancang Modul Ajar Pembelajaran Mendalam jenjang SD (UPT SDN 15 Bunga Pasang, Kec. IV Jurai, Kab. Pesisir Selatan).',
        'Susun Modul Ajar LENGKAP 6 BAGIAN (33 bidang standar ATS) yang siap dicetak dan langsung dipakai guru mengajar di kelas.',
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
          catatanGuru
        }),
        '',
        'ATURAN KHUSUS MATA PELAJARAN:',
        aturanMapel.aturan,
        '',
        'KONTRAK MUTU WAJIB (SEMUA 33 BIDANG HARUS TERISI SUBSTANTIF):',
        '1. TP & KKTP: Pertahankan rumusan tujuanPembelajaran dan kktp sesuai Data Acuan (jika kktp kosong, susun 2-3 indikator operasional selaras TP tanpa angka KKM). Jika capaianPembelajaran kosong, tulis CP yang sesuai fase SD secara ringkas dan akurat.',
        `2. WAKTU TERKUNCI: tahapMemahami (${rencana.menitMemahami} menit), tahapMengaplikasi (${rencana.menitMengaplikasi} menit), tahapMerefleksi (${rencana.menitMerefleksi} menit). Total tepat ${rencana.totalMenit} menit (${rencana.jpPertemuan} JP x 35 menit). Cantumkan menit eksplisit di awal setiap tahap dan rincian langkah bernomor.`,
        '3. PEMBELAJARAN MENDALAM: Langkah kegiatan ditulis sebagai tindakan nyata siswa (berkesadaran, bermakna, menggembirakan) dan memperlihatkan sintaks model pembelajaran yang dipilih.',
        '4. DIFERENSIASI 3 JALUR: tahapMengaplikasi wajib memuat 3 jalur eksplisit: "murid yang memerlukan dukungan", "murid dengan kesiapan sesuai target", dan "murid yang memerlukan pengayaan".',
        `5. ASESMEN SIAP PAKAI: asesmenAwal (diagnostik singkat), asesmenFormatif (${jumlahSoal} soal/tugas nyata beserta kunci jawaban atau acuan respons lengkap), asesmenSumatif (tugas/produk/unjuk kerja konkret yang dinilai rubrik).`,
        '6. RUBRIK 3 ASPEK: rubrikPenilaian berisi array tepat 3 string format 5 kolom dipisah tanda "|": "Nama Aspek | Skor 4 (Sangat Baik) | Skor 3 (Baik) | Skor 2 (Cukup) | Skor 1 (Perlu Bimbingan)". Deskriptor operasional dan dapat diamati.',
        '7. LKPD SIAP CETAK: lkpdPetunjuk (2-3 petunjuk jelas), lkpdAktivitas (langkah kerja konkret siswa), lkpdPertanyaan (3-4 pertanyaan spesifik yang bisa dijawab langsung dari bahanBacaan), lkpdProduk (1 produk utama selaras KKTP).',
        `8. BAHAN BACAAN / STIMULUS UTUH: bahanBacaan wajib berisi judul tematik + 2-3 paragraf mengalir ramah anak (${targetKataBacaan}) atau data/skenario konkret untuk Matematika/Koding yang cukup untuk menjawab seluruh soal LKPD dan Formatif. Jika memakai cerita/kasus rekaan, beri keterangan singkat "simulasi pembelajaran".`,
        '9. LAMPIRAN LENGKAP: pengayaan (1 tantangan lanjutan), penyederhanaan (1 dukungan bertahap), refleksiGuru (2-3 pertanyaan), refleksiMurid (2-3 pertanyaan ramah anak), glosarium (3-5 istilah + arti), daftarPustaka (sumber belajar realistis tanpa mengarang URL/halaman palsu).',
        '10. BAHASA & FORMAT: Bahasa Indonesia baku, padat, ramah anak SD, tanpa markdown (** atau #), tanpa em-dash, dan tidak mengosongkan bidang. Jika pertemuan > 1, bedakan fokus/aktivitas/produk secara substantif dari pertemuan sebelumnya.',
        '',
        'Kembalikan HANYA 1 objek JSON murni dengan semua kunci berikut:',
        '{"judul":"...","karakteristik":"...","capaianPembelajaran":"...","kompetensiAwal":"...","dimensiProfil":"...","materi":"...","subMateri":"...","tujuanPembelajaran":"...","peranPertemuan":"...","kktp":"...","pemahamanBermakna":"...","pertanyaanPemantik":"...","modelPembelajaran":"...","kemitraanPembelajaran":"...","saranaPrasarana":"...","pemanfaatanDigital":"...","tahapMemahami":"...","tahapMengaplikasi":"...","tahapMerefleksi":"...","asesmenAwal":"...","asesmenFormatif":"...","asesmenSumatif":"...","rubrikPenilaian":["Aspek 1 | ... | ... | ... | ...","Aspek 2 | ... | ... | ... | ...","Aspek 3 | ... | ... | ... | ..."],"lkpdPetunjuk":"...","lkpdAktivitas":"...","lkpdPertanyaan":"...","lkpdProduk":"...","pengayaan":"...","penyederhanaan":"...","refleksiGuru":"...","refleksiMurid":"...","bahanBacaan":"...","glosarium":"...","daftarPustaka":"..."}'
      ].join('\n');

      const { model, data } = await callGeminiJson([{ text: prompt }], apiKey, 6144, 26000, resolved.source);
      const judul = String(data?.judul || baseDraft.judul).replace(/\u2014|\u2013/g, '-').trim();
      const payload = normalizeModulAjarPayload(
        {
          ...(data && typeof data === 'object' ? data : {}),
          atpId: p.atpId,
          noAtp: p.noAtp,
          semester,
          fase,
          pertemuanKe: rencana.pertemuanKe,
          jumlahPertemuan: rencana.jumlahPertemuan,
          alokasiJp: rencana.jpPertemuan,
          totalJpAtp: rencana.totalJpAtp,
          totalMenit: rencana.totalMenit,
          jadwalPromes: rencana.jadwalPromes,
          alokasiWaktu: rencana.label
        },
        p
      );

      return ok(
        { model, judul, payload },
        `Modul Ajar lengkap 6 bagian (Pertemuan ${rencana.pertemuanKe}/${rencana.jumlahPertemuan}, ${rencana.jpPertemuan} JP) selesai disusun oleh AI (${model}).`
      );
    }

    return fail(400, 'UNKNOWN_ACTION', `Action AI tidak dikenal: "${action}".`);
  } catch (err) {
    if (err instanceof ApiError) return fail(err.status, err.code, err.message);
    return fail(500, 'SERVER_ERROR', String(err?.message || 'Gagal memproses permintaan AI.'));
  }
}
