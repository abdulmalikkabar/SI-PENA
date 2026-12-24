# PROJECT_SPEC — Aplikasi Penilaian & Administrasi SDN 15 Bunga Pasang

## 1. Identitas & Stack
- **Sekolah:** SDN 15 BUNGA PASANG (tanpa awalan `UPT`) | **Alamat:** JL. BUNGA PASANG I | **NPSN:** 10302160
- **Tahun Pelajaran default:** `2026/2027` | **Semester aktif:** `I`
- **Skema hari belajar:** **6 hari sekolah (Senin–Sabtu)**, Minggu libur rutin.
- **Arsitektur:** Frontend **Vercel** (memakai `ExcelJS` di browser) + Backend **Google Apps Script (`clasp`)** + Database **Google Sheets** `SISFO SDN 15 BUNGA PASANG` (ID wajib di Script Property `SS_ID`, jangan hardcode/commit ke git).
- **Komunikasi API:** `POST` ke Web App `/exec` dengan header `Content-Type: text/plain;charset=utf-8` dan body `JSON.stringify(...)` agar bebas error preflight CORS.
- **Posisi Aplikasi:** Aplikasi pendamping/pengolah nilai harian, cetak **Rapor PTS (Mid)**, cetak **Daftar Hadir & Administrasi Kelas/Pembelajaran**, sekaligus **jembatan (*feeder*)** ekspor Excel ke aplikasi **e-Rapor Kemendikdasmen** resmi (cetak Rapor Semester I & II tetap di e-Rapor).

## 2. Aturan Ketat Spreadsheet (*Zero-Schema-Change* pada Tab Lama)
Tab *existing* bersifat **read-only** (dilarang mengubah struktur/isi, kecuali sinkronisasi tulis opsional ke `Nilai_Akademik` & penulisan header `rekap_siswa_keluar` hanya jika benar-benar kosong):

1. **`db_siswa`** (hanya siswa aktif, mulai baris 5):
   - `B` (idx 1) = Nama Siswa
   - `C` (idx 2) = NIPD / NIS
   - `D` (idx 3) = Jenis Kelamin (`L`/`P`)
   - `E` (idx 4) = NISN
   - `AQ` (kol 43, idx 42) = Kelas baku (`Kelas 1 A`, `Kelas 1 B`, `Kelas 2 A`, `Kelas 2 B`, `Kelas 3 A`, `Kelas 3 B`, dst.)
2. **`rekap_siswa_masuk` & `rekap_siswa_keluar`** (jangan pakai `Mutasi_Siswa`):
   - `B` = Tgl Surat (termasuk format Indonesia `"12 Juni 2026"`), `C` = No Surat, `D` = Nama Siswa, `E` = NISN
   - `F` = Asal/Tujuan Sekolah, `G` = Alamat, `H` = Kelas (wajib normalisasi Romawi `VI A` -> `Kelas 6 A`)
   - `I` = Link PDF, `L` = Status (`Selesai` = surat penerimaan terbit / siswa resmi diterima; diatur dinamis di `pn_config.status_masuk_diterima`)
   - `M` = Tempat, Tanggal Lahir, `N` = Jenis Kelamin, `O` = Nama Ibu, `P` = Tahun Pelajaran
3. **Logika Rekonsiliasi Roster (Gabung 3 Tab):**
   - Kunci utama: `NISN` ternormalisasi 10 digit (fallback: `Nama + Kelas` ternormalisasi).
   - Ada di `db_siswa` & tidak keluar => `AKTIF_DAPODIK`
   - Tidak di `db_siswa`, ada di `rekap_siswa_masuk` (status `Selesai`), tidak keluar lebih baru => `AKTIF_NON_DAPODIK` (badge **"Belum Dapodik"**; tetap ikut absen, nilai harian, dan Rapor PTS; muncul peringatan saat export e-Rapor)
   - Ada di `rekap_siswa_keluar` (`tglKeluar >= tglMasuk` terbaru) => `PINDAH_KELUAR` (di bulan berjalan tetap tampil dengan arsiran tanggal setelah keluar; hilang di bulan berikutnya; jika masih ada di `db_siswa` muncul peringatan **"Perlu Update Dapodik"**)
   - Saat siswa non-Dapodik akhirnya masuk ke `db_siswa`, seluruh nilai/absen otomatis tersambung karena berpatokan pada `NISN`.
4. **`db_gtk`** (`DataMapel` dilepas):
   - **WAJIB whitelist kolom:** `B` = Nama, `C` = NIP, `K` = Jabatan, `M` = Mata Pelajaran (pemisah ` / ` atau `;` / `|`, **jangan pecah di koma** karena `"Pendidikan Jasmani, Olahraga, dan Kesehatan"` memuat koma!), `N` = Tugas Tambahan, `AD` = Status Aktif Mengajar, `AM` = Kelas (bisa dipisah koma/garis miring, dinormalisasi ke `Kelas X Y`).
   - **DILARANG** mengirim kolom sensitif (`NIK`, nomor rekening, `NOP`/`PPB2`) ke frontend.
5. **`User`**: login Admin/Operator (*read-only*).
6. **`Nilai_Akademik`** (tulis opsional akhir semester): kolom kode mapel `AGAMA`, `PKN`, `B_INDO`, `MM`, `IPAS`, `SBDP`, `PJOK`, `B_INGG`, `PQ`, `BAM`, `KKA`, `TKA`.

### Tab Baru (Prefix `pn_`, 21 Tab Idempoten via `initPenilaianSheets()`)
`pn_config`, `pn_auth`, `pn_mapel_meta`, `pn_periode_setting`, `pn_kalender`, `pn_siswa_non_dapodik`, `pn_absen_log` *(sparse: hanya S/I/A/T)*, `pn_absen_rekap`, `pn_siswa_erapor_map`, `pn_master_tp`, `pn_formatif`, `pn_nilai_harian_header`, `pn_nilai_harian_detail`, `pn_ujian_periode`, `pn_kokurikuler`, `pn_ekskul_wali`, `pn_portofolio`, `pn_jurnal_guru`, `pn_rpp_prota_promes`, `pn_jadwal_piket`, `pn_inventaris_kelas`.

## 3. Aturan RBAC (Validasi Wajib di Backend GAS)
- **`ADMIN` (= Operator):** akses penuh semua kelas/mapel, `pn_config`, Kalender Pendidikan, PIN guru (`pn_auth`), mapping `pn_mapel_meta`, kunci/buka periode PTS/SAS, rekonsiliasi mutasi & override non-Dapodik, sinkronisasi `Nilai_Akademik`.
- **`KEPSEK` (Plt. Kepala Sekolah dari `db_gtk`):** pantau/lihat seluruh kelas, progres setor nilai, dan supervisi administrasi.
- **`WALI`:** kelola absensi, administrasi kelas, kokurikuler, ekskul, catatan wali kelas, dan cetak Rapor PTS untuk kelas binaannya; edit nilai hanya mapel yang diampu di `db_gtk` (bisa melihat nilai mapel lain di kelasnya).
- **`GURU_MAPEL`:** kelola TP, formatif, sumatif harian, PTS/SAS, export Excel e-Rapor, jurnal mengajar, dan Prota/Promes/Modul Ajar sesuai kombinasi kelas+mapel di `db_gtk`.

## 4. Aturan Penilaian (Panduan Pembelajaran & Asesmen Edisi Revisi 2025)
- **Fase SD:** Fase A (Kelas I–II), Fase B (Kelas III–IV), Fase C (Kelas V–VI).
- **Pemisahan Asesmen:** **Formatif** (tidak boleh masuk atau menjadi pembagi nilai rapor; Fase A mencakup Asesmen Awal 6 Kemampuan Fondasi) terpisah dari **Sumatif** (masuk nilai rapor).
- **KKTP (4 Opsi):** Deskripsi Kriteria, Rubrik, Interval Nilai, Persentase.
- **Dual-Mode Rumus Nilai Rapor PTS** (bisa dipilih guru per kelas/mapel di `pn_periode_setting`, pembulatan integer *half-up*):
  - `MODE_1_MURNI_PTS`: 100% Nilai Ujian PTS.
  - `MODE_2_GABUNGAN`: `(bobot_harian × rerata Sumatif Harian bertanda masuk_pts=YA) + (bobot_pts × Nilai Ujian PTS)` (mis. `60:40`, `50:50`, atau `100:0` jika tanpa ujian PTS terpisah).
  - Operator dapat mengunci periode (`dikunci_admin = YA`).
- **Nilai Akhir Semester (3 Opsi):** Rata-rata, Pembobotan TP, atau Persentase Ketuntasan TP (ditambah opsi gabung SAS bila dipakai).
- **Pelengkap & Administrasi:** Kokurikuler (8 Dimensi Profil Lulusan), Ekstrakurikuler (skor 1–4 + generator deskripsi otomatis), Portofolio Karya (upload Google Drive), Ketidakhadiran & Catatan Wali Kelas, Refleksi Semester, Jurnal Harian Mengajar (tarik jumlah hadir otomatis), Prota/Promes (tarik pekan efektif dari Kalender 6 hari), Modul Ajar Pembelajaran Mendalam (*Memahami, Mengaplikasi, Merefleksi*), Program Remedial/Pengayaan, Jadwal Pelajaran/Piket, Inventaris Ruang Kelas.

## 5. Feeder Excel e-Rapor (`ExcelJS` di Browser — *Template-Based Injection*)
- **Dilarang** membuat file `.xlsx` import e-Rapor dari nol. Wajib unggah template `f_nilai_...xlsx` asli dari e-Rapor.
- Pertahankan sheet `Worksheet` terproteksi, sel meta `B1`, `B2`, `C2` (UUID rombel), `D2` (kode mapel), kolom tersembunyi `B`/`C`/`D` (UUID siswa & anggota rombel), dan baris `4`/`5`/`6` (UUID TP, deskripsi lengkap TP, kode TP).
- Inject **hanya** sel terbuka: `G7:G[n]` (bilangan bulat `1`–`100`) dan `H7:[KolTP][n]` (hanya `"T"` atau `"R"`).
- Patuhi rumus validasi kolom `L` asli e-Rapor:
  ```excel
  =IF(G7="","",IF(G7=100,IF(J7>0,"Tidak Valid",IF((J7+K7)>0,"Valid","Tidak Valid")),IF(J7=0,"Tidak Valid",IF((J7+K7)>0,"Valid","Tidak Valid"))))
  ```
  - Jika `G = 100`: jumlah `R = 0` dan minimal 1 TP diisi `T`.
  - Jika `G < 100`: minimal 1 TP diisi `R` dan minimal 1 TP diisi `T` (otomatis pilih TP nilai tertinggi = `T` dan terendah = `R`, bisa di-override guru sebelum export).

## 6. Standar Cetak PDF & UI/UX
- **Cover & Rapor PTS (`A4 Portrait`):** ikuti `docs/ref/sample-cover-pts.png` & `sample-rapor-pts.png` (8 Muatan Pelajaran Wajib + 2 Muatan Lokal: `Budaya Alam Minangkabau` [ejaan baku] dan `Pendidikan Al-Qur'an`, baris `Total Nilai`, TTD Orang Tua/Wali, Wali Kelas, dan Plt. Kepala Sekolah dari `db_gtk`). Opsi Fase A dengan/tanpa angka.
- **Cetak Daftar Hadir / Absen:**
  - Default **`A4 Landscape`** (margin `8 mm`, lebar efektif `281 mm`), `table-layout: fixed` agar nama siswa tidak terpotong.
  - Terhubung Kalender Pendidikan 6 hari: arsir kolom **Minggu** dan libur `pn_kalender`, **Sabtu** tetap aktif.
  - Sakelar centang tampilkan kolom rekap **`S | I | A | Jml`** (dengan rekap: kotak tanggal ~5,26 mm; tanpa rekap: ~6,10 mm).
  - Arsir tanggal sebelum masuk / sesudah keluar untuk mutasi tengah bulan; tampilkan catatan `Belum Dapodik` & jumlah `L / P / Belum diisi / Total`.
  - Mendukung mode blanko kosong vs terisi otomatis & cetak bundel 1 semester (6 bulan).
  - **Cover Daftar Hadir (`A4 Portrait`):** bingkai ganda *navy* `#16294d` & emas `#a97c26`, font `Libre Baskerville` + `Source Sans 3`, aset lokal `/public/logo-tutwuri.png`, label TTD otomatis (`Guru Kelas` / `Guru [Nama Mapel]`).
  - Ekspor Excel absen memakai **`ExcelJS`** (lengkap border, warna arsir, landscape, fit-to-1-page-wide, kotak rekap L/P/Total, dan TTD simetris).
- **Standar UI:** sidebar *collapsible* (drawer di mobile), header & kolom nama *sticky* pada grid input nilai dengan navigasi keyboard (`Tab`/`Enter`/panah) + *copy-paste* dari Excel, modal native `<dialog>` dengan `::backdrop`, autofill & `:user-invalid`, ukuran font input HP min `16px` (anti-zoom), logo lokal tanpa ketergantungan CDN, cetak memakai `window.onafterprint` (jangan `setTimeout(300)`).
