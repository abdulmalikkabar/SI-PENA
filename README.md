# Aplikasi Penilaian & Administrasi — SDN 15 Bunga Pasang

Paket awal (*starter kit*) siap buka di **Antigravity** / **VS Code** untuk membangun aplikasi penilaian pendamping & *feeder* e-Rapor Kemendikdasmen dengan arsitektur:
- **Frontend:** Vercel (HTML/CSS/JS atau Vite/React + `ExcelJS` di browser)
- **Backend:** Google Apps Script (`backend-gas/`, deploy via `clasp`)
- **Database:** Google Sheets `SISFO SDN 15 BUNGA PASANG` (*zero-schema-change* pada tab lama)

## Struktur Folder
- `docs/PROJECT_SPEC.md` — Spesifikasi utama ringkas (dibaca agen Antigravity tiap sesi).
- `docs/PROMPTS_ANTIGRAVITY.md` — Daftar prompt eksekusi per sesi (Sesi 1–5) agar hemat token.
- `docs/ref/` — Simpan salinan contoh `template-erapor-sample.xlsx`, `sample-cover-pts.png`, dan `sample-rapor-pts.png`.
- `backend-gas/` — Modul backend GAS Tahap 1 yang sudah dipecah rapi (`01`–`04` & `99`).
- `frontend/` — Kerangka folder untuk aplikasi Vercel (`.env.example` tersedia).

## Langkah Setup Backend GAS (Tahap 1)
1. **Uji dulu di salinan (*copy*) spreadsheet** sebelum menghubungkan ke file produksi `SISFO SDN 15 BUNGA PASANG`.
2. Salin atau push seluruh file di `backend-gas/` ke proyek Google Apps Script (bisa lewat `clasp push` atau salin manual ke editor Apps Script).
3. Di editor Apps Script, buka **Project Settings > Script Properties**, lalu tambahkan:
   - Property: `SS_ID`
   - Value: `<ID_SPREADSHEET_SISFO>`
4. Pilih fungsi **`initPenilaianSheets`** pada dropdown editor, klik **Run**, dan izinkan akses.
   - Fungsi ini idempoten: aman dijalankan ulang, hanya membuat tab `pn_*` yang belum ada, mengisi seed awal `pn_config` & `pn_mapel_meta` (8 Wajib + 2 Mulok), dan menulis header `rekap_siswa_keluar` hanya jika tab tersebut masih kosong.
5. Opsional: jalankan **`testTahap1Smoke()`** untuk mengecek pembacaan `db_gtk`, `db_siswa`, `rekap_siswa_masuk`, `rekap_siswa_keluar`, dan daftar kelas di Execution Log (tanpa menampilkan data sensitif).
6. Klik **Deploy > New deployment > Web app**:
   - Execute as: **Me**
   - Who has access: **Anyone**
7. Salin URL `/exec` ke `frontend/.env` (`VITE_GAS_URL`) dan Environment Variables Vercel.

## Keamanan Penting
- Jangan hardcode `SS_ID` atau URL produksi rahasia ke dalam repository Git publik.
- Jangan commit file `.clasp.json`, `.clasprc.json`, `.env`, atau spreadsheet data siswa asli (sudah ditangani `.gitignore`).
- Tab `db_gtk` hanya dibaca menggunakan *whitelist* kolom `B, C, K, M, N, AD, AM` sehingga NIK, nomor rekening, dan NOP tidak pernah dikirim ke browser.
