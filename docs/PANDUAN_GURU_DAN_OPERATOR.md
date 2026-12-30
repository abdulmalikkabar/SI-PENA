# Panduan Pengguna SI-PENA (Guru & Operator)
**UPT SDN 15 Bunga Pasang — Sistem Penilaian & Administrasi Kelas**  
Alamat Aplikasi: `https://si-pena-theta.vercel.app/`

Panduan ini merangkum alur kerja harian dan semesteran bagi **Operator Sekolah (Admin)**, **Wali Kelas**, **Guru Mata Pelajaran**, dan **Kepala Sekolah** dalam menggunakan aplikasi **SI-PENA**.

---

## 1. Alur Kerja Ringkas (Urutan dari Awal Tahun Pelajaran)

1. **Operator (1× di awal tahun pelajaran):**
   - Sinkronisasi data siswa & GTK dari SISFO (`Panel Operator → 5. Sinkron SISFO`).
   - Unggah **KOP Surat Sekolah** (`Panel Operator → 1. Sekolah`) dan atur **API Key Gemini Sekolah** (`API Key AI`).
   - Aktifkan **Kalender Pendidikan** (`Kalender Pendidikan → Preset Pessel 2026/2027 → Simpan ke Kalender`).
   - Pastikan **KKA (Pilihan)** aktif (`Panel Operator → 3. Mapel & Kunci`) untuk Kelas 5 & 6.
2. **Wali Kelas & Guru Mapel (awal semester):**
   - Isi/muat **Jadwal 6 Hari** (`Administrasi Kelas → 4. Jadwal 6 Hari`).
   - Impor **Data ATP** dari Word/Excel/PDF (`Administrasi Kelas → 2. Data ATP`), klik **Sesuaikan JP**, lalu klik **Sinkron ke TP**.
   - **Prota & Promes** langsung jadi otomatis (`Administrasi Kelas → 3. Prota & Promes`) dan siap cetak A4 Landscape.
   - Susun **Modul Ajar Pembelajaran Mendalam** dari Data ATP (`Administrasi Kelas → 1. Perangkat Ajar`).
3. **Kegiatan Harian & Penilaian (sepanjang semester):**
   - Catat **Absensi** (cukup siswa S/I/A/T saja; Hadir otomatis) dan **Jurnal Mengajar**.
   - Kelola **Daftar TP**, **Formatif** (opsional), **Sumatif Harian**, **Nilai PTS**, dan **Nilai SAS**.
4. **Tengah & Akhir Semester:**
   - Cetak **Leger & Rapor PTS** (`Rapor PTS`).
   - Unggah template asli e-Rapor di **Feeder e-Rapor** untuk mengunduh file Excel siap impor Kemendikdasmen.

---

## 2. Masuk Aplikasi & Pengaturan API Key AI

### A. Login
- **Operator (Admin):** Masukkan Username dan Kata Sandi Operator.
- **Guru / Wali Kelas / Kepala Sekolah:** Masukkan **NIP** (dengan atau tanpa spasi) atau **ID GTK** serta **PIN** yang telah diaktifkan Operator.

### B. Pengaturan API Key Gemini (untuk Fitur AI)
- **Prioritas otomatis:** Kunci Pribadi Guru → Kunci Bersama Sekolah (Admin) → Server.
- **Admin:** Klik **`API Key AI`** di **Panel Operator** atau di bawah profil sidebar → isi **API Key Gemini Bersama Sekolah** → klik **Simpan Kunci Sekolah** → klik **Tes Koneksi Gemini**.
- **Guru (Opsional):** Jika ingin memakai kuota mandiri, klik **`API Key AI`** di bawah nama profil pada sidebar → tempel kunci dari Google AI Studio (`AQ....` atau `AIza...`) → klik **Simpan**.

---

## 3. Panduan Khusus Operator Sekolah (Admin)

### A. Panel Operator (`Panel Operator`)
- **Tab `1. Sekolah`:**
  - **KOP Surat Sekolah:** Klik **Upload Gambar KOP** (PNG/JPG). KOP otomatis tampil di bagian atas semua hasil cetak A4 (kecuali Cover).
  - **Identitas & Periode:** Atur `Tahun Pelajaran Aktif` (`2026/2027`) dan `Semester Aktif` (`I` / `II`).
  - *Catatan pergantian semester:* Pergantian `I` → `II` dilakukan manual oleh Operator setelah seluruh guru selesai mencetak Rapor/e-Rapor Semester I. **Seluruh data Semester I tetap tersimpan utuh di database.**
- **Tab `2. Akun & PIN`:** Aktifkan akun guru, atur peran (`WALI`, `GURU_MAPEL`, `KEPSEK`, `ADMIN`), dan reset PIN minimal 4 karakter.
- **Tab `3. Mapel & Kunci`:**
  - Mengelola kelompok mapel **`WAJIB`**, **`Mapel Pilihan`** (seperti **KKA**, otomatis hanya tampil di **Kelas 5 & 6**), dan **`MULOK`**.
  - Mengunci atau membuka kunci periode penilaian (PTS & SAS) per kelas atau seluruh sekolah.
- **Tab `4. Mutasi`:** Kelola siswa masuk non-Dapodik (*override* kelas/NISN/NIS sementara) dan pantau siswa keluar.
- **Tab `5. Sinkron SISFO`:** Tarik salinan terbaru data siswa, GTK, dan mutasi dari Google Sheets SISFO (hanya baca; Google Sheets SISFO tidak pernah diubah).

### B. Kalender Pendidikan (`Kalender Pendidikan` — Khusus Admin)
1. Klik **`Preset Pessel 2026/2027`** (memuat 27 agenda resmi SK Kadisdik Pesisir Selatan), atau gunakan **`Impor Excel`**, atau **`Scan AI`** dari surat PDF/Word/gambar.
2. Periksa daftar di **Pratinjau Staging** (hapus baris yang tidak perlu), lalu klik **`Terapkan & Simpan ke Kalender Sekolah`**.
3. Klik **`Cetak Matriks 1 Tahun`** untuk mencetak kalender 12 bulan (Sem I & II) A4 Landscape, atau **`Cetak Pekan Efektif`**.
4. Seluruh guru tetap dapat mencetak **Kalender 1 Tahun** langsung dari tombol di **Dashboard** dan **Administrasi Kelas**.

---

## 4. Panduan Administrasi Kelas & Perangkat Ajar (Guru)

Buka menu **`Administrasi Kelas`**, lalu pilih Rombel/Kelas:

### A. Jadwal 6 Hari (Tab `4. Jadwal 6 Hari`)
- Klik **`Muat Preset SDN 15`** (sesuai kelas 1A–6A) atau unggah dari Excel, sesuaikan mapel per jam pelajaran (Senin–Sabtu), lalu klik **`Simpan Jadwal`**.
- Sistem otomatis menghitung **JJM per minggu** dan **Target JP Efektif (Jadwal × Kalender)** untuk setiap mata pelajaran.
- Tersedia sub-tab **Jadwal Piket Siswa** dan tombol **`Cetak Jadwal (A4 Landscape)`**.

### B. Data ATP (Tab `2. Data ATP`)
- **Impor Instan tanpa AI:** Klik **`Impor Excel / Word`** untuk mengunggah file `.xlsx`, `.csv`, atau **Word `.docx`** (termasuk dokumen 2 semester sekaligus seperti format Dinas Pendidikan Pesisir Selatan).
- **Impor dengan AI:** Klik **`Upload AI`** untuk file PDF, gambar, Word, atau Excel non-standar.
- Di **Pratinjau Staging**, periksa kolom **`Sem I / Sem II`** (bisa diubah per baris), klik **`Buat Draf KKTP Kosong (AI)`** bila KKTP kosong, lalu klik **`Setujui & Simpan ke Master ATP`** (langsung menyimpan Sem I dan Sem II sekaligus).
- Jika muncul kotak kuning selisih JP, klik **`Sesuaikan JP`** agar alokasi JP ATP tepat sama dengan **Target JP Jadwal × Kalender**.
- Klik **`Sinkron ke TP`** agar seluruh TP di ATP otomatis masuk ke menu **Penilaian** (aman: tidak merusak UUID e-Rapor maupun bobot TP yang sudah ada).
- Klik **`Cetak ATP`** atau **`Cetak KKTP`** (A4 Landscape).

### C. Prota & Promes Otomatis (Tab `3. Prota & Promes`)
- **Tanpa input ulang!** Program Tahunan (1 tahun Sem I & II) dan Program Semester (matriks mingguan 6 bulan × M1–M5) otomatis tersusun dari **Data ATP + Jadwal Pelajaran × Kalender**.
- Minggu libur & pekan asesmen (PTS/SAS) otomatis dilewati dan diarsir.
- Klik **`Cetak Prota`** atau **`Cetak Promes`** (A4 Landscape).

### D. Perangkat Ajar & Modul Ajar Pembelajaran Mendalam (Tab `1. Perangkat Ajar`)
- Klik **`Buat Dokumen`**, pilih **`Modul Ajar Pembelajaran Mendalam`** dan **Mata Pelajaran**.
- Di kotak **Sumber Data ATP & Susun Otomatis (AI)**, pilih **TP dari Data ATP**, pilih **Model Pembelajaran** (PBL, PjBL, Discovery, Inquiry, CTL, atau Cooperative), lalu pilih:
  - **`Isi dari Data ATP`** untuk mengisi draf Modul Ajar secara instan tanpa AI (alokasi waktu otomatis mengikuti JP ATP & pola Jadwal Pelajaran).
  - **`Susun Lengkap dengan AI`** agar Gemini AI menyusun rincian lengkap (Desain Pembelajaran, Kegiatan Awal, Memahami, Mengaplikasi + Diferensiasi 3 jalur, Merefleksi, Asesmen Awal/Formatif/Sumatif, Rubrik 4 skala, dan LKPD ringkas siap cetak).
- Periksa/edit hasilnya, klik **`Simpan Dokumen`**, lalu klik **`Cetak A4`** untuk mencetak Modul Ajar A4 Portrait lengkap dengan KOP Surat sekolah.
- Tersedia juga form **Program Remedial & Pengayaan** serta **Refleksi Pembelajaran Semester**.

### E. Inventaris Kelas (Tab `5. Inventaris Kelas`)
- Catat daftar barang ruang kelas (baik/rusak ringan/rusak berat) dan cetak A4.

---

## 5. Panduan Penilaian, Rapor PTS, & Feeder e-Rapor

### A. Alur 5 Tab Penilaian (`Nilai Harian & TP`, `Nilai PTS`, `Nilai SAS`)
1. **`1. Daftar TP`:**
   - Otomatis terisi dari tombol **`Sinkron ke TP`** di Data ATP (atau tambah manual).
   - **Bobot (%):** Boleh dibiarkan kosong jika memakai perhitungan rata-rata biasa.
   - **Masuk PTS:** Centang hanya TP yang diajarkan **sebelum PTS**; hilangkan centang pada TP setelah PTS, lalu klik **`Simpan Daftar TP`**.
2. **`2. Formatif` (Opsional — Tidak Memengaruhi Nilai Rapor):**
   - Catatan perkembangan harian (Rubrik / Interval / Deskripsi) untuk deteksi dini siswa yang perlu bimbingan/remedial, serta catatan **6 Kemampuan Fondasi Fase A** (Kelas 1 & 2).
3. **`3. Sumatif Harian`:**
   - Klik **`+ Tambah Kolom`** → isi Nama Kolom (`SLM 1`, `UH 1`, dll.), pilih **TP Terkait** (penting untuk e-Rapor), Teknik Asesmen, Tanggal, Bobot (`1`), dan centang `Masuk PTS` bila ulangan sebelum PTS.
   - Ketik nilai (atau *copy-paste* langsung dari Excel) menggunakan navigasi panah/Enter, lalu klik **`Simpan Nilai`**.
4. **`4. Nilai PTS`:**
   - Pilih mode perhitungan (Murni PTS atau Gabungan Harian + PTS sesuai bobot) → ketik nilai ujian PTS → **`Simpan Nilai PTS`**.
5. **`5. Nilai SAS`:**
   - Pilih metode sumatif harian (Rata-rata / Bobot TP / % Tuntas TP) dan bobot akhir (misal `50% Harian + 50% SAS`, atau menyertakan bobot PTS jika disepakati sekolah) → ketik nilai ujian SAS → **`Simpan Nilai SAS`**.
   - Pembulatan otomatis memakai aturan **half-up** (≥ 0,5 dibulatkan ke atas).

### B. Leger & Cetak Rapor PTS (`Rapor PTS`)
- Pilih kelas, atur **Opsi Fase A** (Dengan Angka / Tanpa Angka untuk Kelas 1–2), isi **Tempat & Tanggal TTD**, serta lengkapi **Catatan Wali Kelas / Ekskul / Kokurikuler**.
- Klik **`Cetak Leger`**, **`Excel`**, **`Cover`**, atau **`Cetak Rapor PTS`** (A4 Portrait, lengkap kelompok Wajib, Pilihan [Kelas 5–6], dan Mulok).

### C. Feeder Excel e-Rapor (`Feeder e-Rapor`)
1. Unduh template asli `f_nilai_...xlsx` dari aplikasi e-Rapor Kemendikdasmen.
2. Unggah file tersebut di menu **`Feeder e-Rapor`** → periksa pratinjau nilai akhir dan kolom **T/R** (aturan otomatis: nilai `100` tanpa R minimal satu T; nilai `< 100` minimal satu R).
3. Klik **`Unduh File Siap Impor e-Rapor`** — aplikasi hanya menyuntikkan angka & kode T/R tanpa merusak sheet terproteksi maupun UUID asli e-Rapor.

---

## 6. Absensi & Jurnal Mengajar

- **Absensi (`Absensi`):**
  - Cukup tandai siswa yang **S (Sakit)**, **I (Izin)**, **A (Alpa)**, atau **T (Terlambat)**; siswa lain otomatis tercatat **Hadir (H)**.
  - Klik **`Cetak & Excel`** untuk mencetak **Cover Daftar Hadir (A4 Portrait)**, **Daftar Hadir Bulan Ini / Bundel 6 Bulan (A4 Landscape)**, atau mengunduh Excel.
- **Jurnal Mengajar (`Jurnal Mengajar`):**
  - Catat kegiatan mengajar harian per mapel; jumlah siswa hadir dan daftar siswa tidak hadir otomatis ditarik dari data Absensi hari tersebut.

---

## 7. Tips Cepat & Pemecahan Masalah
- **Data terbaru belum tampil di perangkat lain?** Klik tombol **`Segarkan`** (aplikasi memakai cache cepat 90 detik agar perpindahan menu instan).
- **Tampilan lama setelah pembaruan sistem?** Tekan **`Ctrl + Shift + R`** di browser.
- **Cetak dokumen:** Semua dokumen sudah otomatis diatur ke ukuran **A4** (Portrait/Landscape) tanpa teks URL/tanggal browser di pinggir kertas.
