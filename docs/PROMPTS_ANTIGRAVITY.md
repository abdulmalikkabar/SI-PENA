# Daftar Prompt Eksekusi Antigravity (1 Modul = 1 Sesi Baru)

Gunakan satu sesi chat baru untuk tiap sesi di bawah agar konsumsi token tetap rendah dan hasil fokus.

## Sesi 1 — Review & Uji Backend GAS (`backend-gas/` sudah tersedia)
> Baca `docs/PROJECT_SPEC.md` dan periksa file di `backend-gas/` (`01`–`04` & `99`). Pastikan tidak ada bug sintaks, kebocoran kolom sensitif `db_gtk`, atau penulisan ke tab *existing* selain header `rekap_siswa_keluar` saat kosong. Bantu siapkan langkah `clasp push` dan uji coba `initPenilaianSheets()` serta `testTahap1Smoke()` pada salinan spreadsheet.

## Sesi 2 — Kerangka Frontend Vercel, Login RBAC, Dashboard & Kalender
> Baca `docs/PROJECT_SPEC.md`. Inisialisasi `frontend/` (Vite/React atau HTML/CSS/JS modular siap deploy Vercel, responsif desktop & mobile, sidebar collapsible/drawer, modal native `<dialog>` dengan `::backdrop`, input HP min 16px anti-zoom). Buat `src/lib/api.js` (POST `text/plain;charset=utf-8` + token session), halaman Login, Dashboard (progres setor nilai Kelas × Mapel, peringatan dini alpa, kartu rekonsiliasi mutasi Belum Dapodik & Perlu Update Dapodik), Panel Operator (`pn_config`, `pn_auth`, `pn_mapel_meta`, override non-Dapodik), dan Kalender Pendidikan 6 hari (Senin–Sabtu) lengkap kalkulator Pekan & JP Efektif otomatis.

## Sesi 3 — Absensi Digital, Cetak Absen & Jurnal Mengajar
> Baca `docs/PROJECT_SPEC.md`. Tambahkan `backend-gas/05_Absen_Jurnal.gs` dan daftarkan rutenya di `99_Router.gs`. Bangun halaman Absensi Digital (mode harian cepat dengan `H` default + mode rekap total bulanan), cetak Cover Portrait (bingkai navy `#16294d` & emas `#a97c26`, `Libre Baskerville` + `Source Sans 3`, `/public/logo-tutwuri.png`) + Daftar Hadir **A4 Landscape** (`table-layout: fixed`, arsir Minggu & libur, Sabtu aktif, toggle `S|I|A|Jml`, arsir tanggal mutasi tengah bulan, `window.onafterprint`, bundel 1 semester), ekspor `.xlsx` via `ExcelJS`, dan Jurnal Harian Mengajar (tarik jumlah hadir & siswa tidak hadir otomatis).

## Sesi 4 — Mesin Penilaian, Dual-Mode PTS & Cetak Rapor PTS
> Baca `docs/PROJECT_SPEC.md` dan lihat referensi visual di `docs/ref/`. Tambahkan `backend-gas/06_Penilaian_Sync.gs` dan daftarkan rutenya di `99_Router.gs`. Bangun tab Asesmen Formatif (termasuk 6 Kemampuan Fondasi Fase A), Sumatif Harian (*sticky-grid*, navigasi keyboard panah/`Tab`/`Enter`, *copy-paste* dari Excel, kolom nilai awal vs remedial, toggle `masuk_pts`), halaman PTS/SAS (Dual-Mode: murni 100% PTS vs gabungan bobot fleksibel + kunci Operator), Leger Nilai, dan cetak massal Cover + Rapor PTS A4 Portrait (8 Wajib + 2 Mulok + `Total Nilai` + TTD dinamis dari `db_gtk`).

## Sesi 5 — Feeder Excel e-Rapor, Pelengkap & Administrasi Kelas
> Baca `docs/PROJECT_SPEC.md` dan analisis `docs/ref/template-erapor-sample.xlsx`. Buat `frontend/src/lib/eraporExcel.js` memakai `ExcelJS` untuk *parse* UUID/TP dari template e-Rapor dan *inject* `G7:G[n]` + `H7:[KolTP][n]` sesuai rumus validasi kolom `L` (termasuk peringatan siswa `AKTIF_NON_DAPODIK`). Tambahkan modul Kokurikuler (8 Dimensi Profil Lulusan), Ekskul (skor 1–4 + generator deskripsi otomatis), Portofolio Karya (upload Drive), Rak Administrasi (Prota/Promes, Modul Ajar Pembelajaran Mendalam, Remedial/Pengayaan, Refleksi, Jadwal/Piket, Inventaris), dan tombol Operator sinkronisasi akhir ke `Nilai_Akademik`.
