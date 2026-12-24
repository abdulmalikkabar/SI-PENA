---
version: "1.0"
name: SDN15BP-Carbon-Design-System
baseSystem: IBM Carbon Design System (ibm)
dial: "ENERGY 1 / RHYTHM 2 / MOTION 1"
description: "Sistem desain aplikasi Penilaian & Administrasi SDN 15 Bunga Pasang berbasis IBM Carbon Design System: kanvas putih tegas (Gray-10/White) dengan dukungan penuh mode gelap Carbon Gray-100, tipografi IBM Plex Sans (bobot 300 untuk judul besar, 400/600 untuk isi dan tabel), aksen tunggal Carbon Blue (#0f62fe), serta geometri sudut 0px dengan garis batas 1px tanpa bayangan mengambang."

colors:
  primary: "#0f62fe"
  primary-hover: "#0050e6"
  primary-active: "#002d9c"
  link: "#0043ce"
  on-primary: "#ffffff"
  school-navy: "#16294d"
  school-gold: "#a97c26"
  ink: "#161616"
  ink-muted: "#525252"
  ink-subtle: "#6f6f6f"
  canvas: "#ffffff"
  surface-1: "#f4f4f4"
  surface-2: "#e0e0e0"
  hairline: "#e0e0e0"
  hairline-strong: "#8d8d8d"
  focus-ring: "#0f62fe"
  semantic-success: "#198038"
  semantic-success-bg: "#defbe6"
  semantic-warning: "#b28600"
  semantic-warning-bg: "#fcf4d6"
  semantic-error: "#da1e28"
  semantic-error-bg: "#fff1f1"
  semantic-info: "#0043ce"
  semantic-info-bg: "#edf5ff"

darkColors:
  primary: "#0f62fe"
  primary-hover: "#0353e9"
  primary-active: "#002d9c"
  link: "#78a9ff"
  on-primary: "#ffffff"
  ink: "#f4f4f4"
  ink-muted: "#c6c6c6"
  ink-subtle: "#a8a8a8"
  canvas: "#161616"
  surface-1: "#262626"
  surface-2: "#393939"
  hairline: "#393939"
  hairline-strong: "#6f6f6f"
  focus-ring: "#78a9ff"
  semantic-success: "#42be65"
  semantic-success-bg: "#071908"
  semantic-warning: "#f1c21b"
  semantic-warning-bg: "#1c1500"
  semantic-error: "#fa4d56"
  semantic-error-bg: "#2d0709"
  semantic-info: "#78a9ff"
  semantic-info-bg: "#001141"

typography:
  display-md:
    fontFamily: "'IBM Plex Sans', 'Segoe UI', system-ui, -apple-system, sans-serif"
    fontSize: "clamp(1.75rem, 2.5vw, 2.25rem)"
    fontWeight: 300
    lineHeight: 1.2
    letterSpacing: "0px"
  headline:
    fontFamily: "'IBM Plex Sans', 'Segoe UI', system-ui, -apple-system, sans-serif"
    fontSize: "clamp(1.25rem, 1.8vw, 1.5rem)"
    fontWeight: 400
    lineHeight: 1.3
    letterSpacing: "0px"
  section-title:
    fontFamily: "'IBM Plex Sans', 'Segoe UI', system-ui, -apple-system, sans-serif"
    fontSize: "1.125rem"
    fontWeight: 600
    lineHeight: 1.35
    letterSpacing: "0px"
  body:
    fontFamily: "'IBM Plex Sans', 'Segoe UI', system-ui, -apple-system, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.5
    letterSpacing: "0.16px"
  body-sm:
    fontFamily: "'IBM Plex Sans', 'Segoe UI', system-ui, -apple-system, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.4
    letterSpacing: "0.16px"
  caption:
    fontFamily: "'IBM Plex Sans', 'Segoe UI', system-ui, -apple-system, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 400
    lineHeight: 1.35
    letterSpacing: "0.32px"
  mono:
    fontFamily: "'IBM Plex Mono', Consolas, monospace"
    fontSize: "0.875rem"
    fontWeight: 400

rounded:
  none: "0px"
  xs: "2px"

spacing:
  xxs: "4px"
  xs: "8px"
  sm: "12px"
  md: "16px"
  lg: "24px"
  xl: "32px"
  xxl: "48px"
---

# Sistem Desain: Penilaian & Administrasi SDN 15 Bunga Pasang

## 1. Tema Visual & Atmosfer
Mengadopsi **IBM Carbon Design System** yang dirancang khusus untuk aplikasi data padat (grid nilai, matriks setor kelas x mapel, rekonsiliasi mutasi Dapodik, dan kalender efektif 6 hari).
- **Geometri datar presisi (0px radius):** Tombol, input formulir, panel, tabel, dan dialog memakai sudut tegas `0px` dengan garis pemisah `1px solid` tanpa bayangan lembut mengambang.
- **Dial Liveliness:** `ENERGY 1 / RHYTHM 2 / MOTION 1` (tenang dan otoritatif, komposisi bervariasi sesuai fungsi data tiap bagian, transisi hanya pada interaksi nyata hover/fokus/buka-tutup drawer).
- **Identitas Cetak Resmi:** Untuk layar aplikasi dipakai Carbon Blue (`#0f62fe`), sedangkan khusus dokumen cetak resmi (Cover Daftar Hadir & Rapor PTS) tetap memakai palet spesifikasi sekolah (`#16294d` navy & `#a97c26` emas, `Libre Baskerville` + `Source Sans 3`).

## 2. Palet Warna & Kontras (WCAG AA Terverifikasi)
- **Light Mode (Carbon White):**
  - Teks utama `#161616` di atas `#ffffff` (21:1) dan `#f4f4f4` (16.4:1).
  - Teks sekunder `#525252` di atas `#ffffff` (7.8:1) dan `#f4f4f4` (7.0:1).
  - Teks tersier `#6f6f6f` di atas `#ffffff` (5.0:1, lulus AA 4.5:1).
  - Tombol primer `#0f62fe` dengan teks `#ffffff` (5.17:1, lulus AA 4.5:1).
  - Batas input bawah `#8d8d8d` di atas `#f4f4f4` (3.08:1, lulus kontras non-teks 3:1).
- **Dark Mode (Carbon Gray-100):**
  - Teks utama `#f4f4f4` di atas `#161616` (16.4:1) dan `#262626` (13.3:1).
  - Teks sekunder `#c6c6c6` di atas `#161616` (10.3:1) dan `#262626` (8.3:1).
  - Tautan & cincin fokus `#78a9ff` di atas `#161616` (7.5:1) dan `#262626` (6.1:1).

## 3. Aturan Tipografi & Anti-Zoom Mobile
- **IBM Plex Sans** (bobot `300` untuk judul halaman utama, `400` untuk teks bacaan dengan `letter-spacing: 0.16px`, `600` untuk header tabel dan label aktif).
- **IBM Plex Mono** khusus untuk kode angka presisi: `NISN`, `NIP`, `NPSN`, dan skor numerik tabel (`font-variant-numeric: tabular-nums`).
- **Input Mobile Anti-Zoom:** Seluruh `<input>`, `<select>`, dan `<textarea>` wajib berukuran font minimal `16px` (`1rem`) pada layar sempit agar browser HP (iOS Safari / Chrome Android) tidak melakukan auto-zoom saat kolom diketuk.

## 4. Gaya Komponen
- **Tombol:** Sudut `0px`, tinggi sentuh minimal `44px` (`48px` untuk aksi utama), indikator fokus `2px solid var(--focus-ring)` dengan `outline-offset: -2px` atau `2px`.
- **Input Formulir (Gaya Carbon):** Latar `var(--surface-1)`, sudut `0px`, garis bawah tegas `1px solid var(--hairline-strong)` yang berubah menjadi `2px solid var(--focus-ring)` saat fokus dan `2px solid var(--semantic-error)` saat `:user-invalid`.
- **Sidebar Shell & Mobile Drawer:** Bilah atas `48px` kompak + sidebar kiri yang dapat dilipat (*collapsible* ke mode ikon di desktop dengan penanda aktif garis vertikal kiri `4px solid var(--primary)`) serta berubah menjadi *sheet/drawer* di layar sempit dengan tombol pemicu berlabel jelas, dukungan tombol `Escape`, dan pengembalian fokus.
- **Modal Native `<dialog>`:** Memakai elemen HTML `<dialog>` asli (`showModal()` / `close()`) dengan `::backdrop` gelap transparan dan penutupan via `Escape`.
- **Tabel Data & Matriks:** Garis batas `1px`, *zebra/hover* halus `var(--surface-1)`, header dan kolom pertama *sticky* pada tabel lebar di dalam kontainer gulir bertanda jelas tanpa membocorkan *horizontal scroll* pada `<body>`.

## 5. Pantangan (Do's & Don'ts)
- **Wajib:** Pertahankan sudut `0px`, gunakan kalimat natural tanpa karakter *em dash*, sediakan *loading state*, *empty state* yang menjelaskan langkah berikutnya, serta *error state* dengan tombol coba lagi.
- **Dilarang:** Gradien ungu-biru dekoratif, *glassmorphism* berlapis, tombol berbentuk kapsul (*pill*), bayangan lembut besar pada setiap kartu, angka statistik rekaan, atau navigasi menuju halaman yang belum ada tanpa penanda jelas.
