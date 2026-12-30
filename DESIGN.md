---
version: "2.0"
name: SDN15BP-SISFO-Corporate-Design-System
baseSystem: SISFO Desktop (FMS Design System v2.1.0 Tema Corporate + Antislop)
description: "Sistem desain aplikasi Penilaian & Administrasi SDN 15 Bunga Pasang berbasis FMS Design System v2.1.0 Tema Corporate + Antislop, 100% offline tanpa CDN eksternal, seragam dengan SISFO Desktop SDN 15. Kanvas abu lembut (#f5f6f8), permukaan kartu putih (#ffffff), aksen Biru Navy Korporat (#1b4b91), tipografi sistem lokal (Segoe UI Variable & Cascadia Mono), geometri rapi 6px-10px, serta dukungan Mode Gelap WCAG AA."

colors:
  primary: "#1b4b91"
  primary-hover: "#143a73"
  primary-active: "#0e2c59"
  link: "#1d5fb8"
  on-primary: "#ffffff"
  school-navy: "#16294d"
  school-gold: "#a97c26"
  ink: "#191c21"
  ink-muted: "#5d6165"
  ink-label: "#343840"
  canvas: "#f5f6f8"
  surface-card: "#ffffff"
  surface-1: "#f5f6f8"
  surface-2: "#e9ecf1"
  hairline: "#dcdee1"
  hairline-strong: "#c2c6cc"
  focus-ring: "#1b4b91"
  semantic-success: "#16794a"
  semantic-success-bg: "#eaf5ef"
  semantic-warning: "#9a5700"
  semantic-warning-bg: "#fbf4e6"
  semantic-error: "#c8232c"
  semantic-error-bg: "#fdeeee"
  semantic-info: "#1b4b91"
  semantic-info-bg: "#e5efff"

darkColors:
  primary: "#2d68be"
  primary-hover: "#3c7ad4"
  primary-active: "#22549e"
  link: "#8bb8f5"
  on-primary: "#ffffff"
  ink: "#f2f3f5"
  ink-muted: "#aeb1b6"
  ink-label: "#d4d7dc"
  canvas: "#111417"
  surface-card: "#171a1d"
  surface-1: "#23252a"
  surface-2: "#2c3037"
  hairline: "#3c4045"
  hairline-strong: "#4f545b"
  focus-ring: "#8bb8f5"
  semantic-success: "#5fd697"
  semantic-success-bg: "#152e23"
  semantic-warning: "#ffc65c"
  semantic-warning-bg: "#312915"
  semantic-error: "#ff8f87"
  semantic-error-bg: "#3a1719"
  semantic-info: "#8bb8f5"
  semantic-info-bg: "#27374f"

rounded:
  sm: "6px"
  md: "8px"
  lg: "10px"
---

# Sistem Desain: Penilaian & Administrasi SDN 15 Bunga Pasang (SISFO Corporate)

## 1. Filosofi & Keseragaman Ekosistem
Mengadopsi **SISFO Desktop (FMS Design System v2.1.0 Tema Corporate + Antislop)** agar tampilan SI-PENA seragam dengan aplikasi SISFO Desktop SDN 15 Bunga Pasang:
- **100% Offline Tanpa CDN Font:** Memakai `'Segoe UI Variable', 'Segoe UI', system-ui` untuk UI dan `'Cascadia Mono', 'Consolas', ui-monospace` (`tabular-nums`) untuk angka/NIP/NISN/nilai.
- **Geometri Rapi (`6px-10px`) & Bayangan Halus:** Tombol & badge `6px`, input & item menu `8px`, panel/kartu/tabel/dialog `10px` dengan bayangan sangat halus (`0 1px 2px rgba(25,28,33,0.05)`).
- **Identitas Resmi SDN 15:** Biru Navy Korporat (`#1b4b91` di aplikasi, `#16294d` + emas `#a97c26` pada panel login & dokumen cetak A4 resmi).

## 2. Tata Letak & Navigasi
- **Topbar Sticky (`56px`):** Permukaan putih bersih (gelap `#171a1d` pada dark mode), nama sekolah navy bold, pill periode TP/Semester, tombol tema, dan keluar.
- **Sidebar Collapsible (`242px`, `218px` di `<=1366px`, drawer di `<=820px`):** Grup menu bertitik warna domain (`.sf-air-dot`), item aktif penuh biru navy dengan teks putih, dan kartu profil guru + tombol Pengaturan API Key AI di bawah.
- **Tab Sub-menu (`.carbon-tabs`):** Membungkus rapi (`flex-wrap: wrap`) tanpa scrollbar horizontal, garis bawah aktif `3px solid var(--primary)`.
- **Input Mobile Anti-Zoom:** Seluruh `<input>`, `<select>`, dan `<textarea>` berukuran `16px` (`1rem`) dengan tinggi sentuh aksesibel.

## 3. Pantangan Antislop
- Tanpa animasi bounce, tanpa glassmorphism, tanpa gradien mencolok, tanpa karakter *em dash* pada teks UI, dan wajib `:focus-visible` yang jelas di tema terang maupun gelap.
