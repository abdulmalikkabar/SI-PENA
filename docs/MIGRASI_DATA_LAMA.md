# Migrasi data lama SI-PENA

Migrasi menyalin 20 tab `pn_*` ke tabel transaksi Supabase. Aplikasi tetap memakai Google Sheets sampai layanan transaksi dialihkan terpisah. Data `User`, `pn_auth`, sesi, PIN dan berkas Drive tidak ditransfer. Portofolio hanya membawa metadata dan referensi berkas. Sinkronisasi data induk tetap memakai menu 5.

## Persiapan operator

1. Pastikan cadangan spreadsheet dan database tersedia. Tentukan waktu tanpa input dari pengguna. Jangan ubah isi spreadsheet hingga pemeriksaan akhir selesai. Penguncian Apps Script hanya berlaku saat pembacaan dan tidak mencegah edit langsung di Sheets.
2. Pastikan skema awal sudah tersedia. Terapkan `supabase/sql/sipena_import_legacy.sql` **saja** pada proyek tujuan yang benar. Jangan jalankan ulang inisialisasi atau skrip uji di basis data sekolah. Fungsi memakai hak pemanggil, dengan akses eksekusi khusus `service_role`.
3. Bandingkan proyek GAS di editor dengan salinan lokal sebelum mengunggah. Sertakan perubahan `08_SisfoBridge.gs` dan modul `10_LegacyExport.gs`, lalu perbarui versi deployment Web App yang sama. Jangan menjalankan `initPenilaianSheets()` atau membuat kunci baru.
4. Di Vercel Production, gunakan kredensial server yang sama dengan sinkronisasi induk. Tambahkan `SISFO_MIGRATION_MODE=preview`, tanpa awalan `VITE_`, kemudian deploy kode terbaru. Nilai kosong atau tidak dikenali menonaktifkan migrasi. `SISFO_SYNC_MODE` tidak memberi izin migrasi.

## Pemeriksaan dan penyimpanan

- Buka Panel Operator, tab 6, lalu pilih **Pratinjau data**. Pratinjau mengirim data transaksi dari GAS melalui server Vercel ke fungsi pembanding Supabase tanpa menyimpan baris transaksi. Browser hanya menerima ringkasan, pesan validasi dan tiket konfirmasi bila diizinkan.
- Periksa setiap tabel: sumber = baru + pembaruan + identik + konflik. Pembaruan hanya berlaku untuk konfigurasi dan metadata mapel yang isinya masih sama persis dengan nilai awal database. Baris identik dilewati. Konflik memblokir seluruh migrasi. Maksimal 50 masalah sumber ditampilkan per pemeriksaan. Periksa nomor baris dan urutan header, jangan hapus data hanya untuk meloloskan validasi.
- Setelah sekolah menyetujui hasil pratinjau, ubah `SISFO_MIGRATION_MODE=write` di Production dan redeploy. Buat pratinjau baru. Dalam lima menit, periksa jumlahnya, pilih **Simpan ke Supabase** dan konfirmasi. Jika data berubah, ulangi pemeriksaan. Semua tabel disimpan dalam satu transaksi PostgreSQL.
- Jika koneksi putus atau status tidak jelas, buat pratinjau baru sebelum mengambil tindakan. Pada sumber yang tidak berubah, migrasi sukses akan menghasilkan nol baris baru, pembaruan dan konflik. Cocokkan juga sampel nilai 0 vs kosong, bobot SAS dan absensi sebelum beralih layanan. Nonaktifkan migrasi setelah verifikasi dengan menghapus variabel mode dan melakukan redeploy. Ini tidak membatalkan transaksi yang sudah disimpan.

## Batas

Proses satu paket menolak lebih dari 400.000 sel atau 6 juta karakter JSON sumber. Batas waktu server atau database bisa tercapai lebih awal. Jangan membagi data manual atau menghapus tab. Jika batas tercapai, rencanakan migrasi bertahap dengan pemeriksaan relasi dan persetujuan baru.
