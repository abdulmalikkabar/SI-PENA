import { escapeHtml } from '../lib/ui.js';
import { printHtmlDocument, resolveKopSuratUrl } from './absenPrint.js';

export const PANDUAN_PARTS = Object.freeze([
  {
    id: 'bagian-1',
    nomor: 'Bagian 1',
    judul: 'Login, Navigasi, Absensi & Jurnal Mengajar',
    ringkasan: 'Cara masuk menggunakan NIP & PIN, ganti semester/tahun arsip, isi kehadiran harian cepat, cetak Daftar Hadir A4, dan catat Jurnal Mengajar.'
  },
  {
    id: 'bagian-2',
    nomor: 'Bagian 2',
    judul: 'Pengisian Penilaian & Asesmen (5 Tahap)',
    ringkasan: 'Panduan lengkap 5 tab Penilaian: Daftar TP, Formatif, Sumatif Harian, Nilai PTS, Nilai SAS, atur bobot, remedial, dan cetak Blanko Kosong A4.'
  },
  {
    id: 'bagian-3',
    nomor: 'Bagian 3',
    judul: 'Rapor PTS & Feeder e-Rapor (4 Tab)',
    ringkasan: 'Cara cetak Cover & Rapor PTS, menyiapkan TP e-Rapor (maks. 100 karakter), injeksi nilai f_nilai_...xlsx (T/R otomatis), Rekap Ranking, dan Catatan Wali AI.'
  },
  {
    id: 'bagian-4',
    nomor: 'Bagian 4',
    judul: 'Administrasi Kelas: ATP, Prota/Promes, Jadwal & Inventaris',
    ringkasan: 'Cara impor ATP (Excel/Word/AI), sesuaikan JP dengan Jadwal 6 Hari, salin dari kelas paralel, Prota/Promes otomatis, dan Inventaris Kelas.'
  },
  {
    id: 'bagian-5',
    nomor: 'Bagian 5',
    judul: 'Penyusunan Modul Ajar (AI & Gratis) + Portofolio',
    ringkasan: 'Panduan wizard 6 langkah Modul Ajar Pembelajaran Mendalam, mode AI API Key & Prompt Web Gratis, salin kelas paralel, cetak bundel, dan Portofolio.'
  }
]);

function svgDiagramBagian1() {
  return `
  <svg viewBox="0 0 680 155" width="100%" style="max-width:680px;display:block;margin:6px auto;border:1px solid #cbd5e1;border-radius:6px;background:#f8fafc;">
    <rect x="0" y="0" width="680" height="28" fill="#1b4b91"/>
    <text x="14" y="18" fill="#ffffff" font-size="11" font-weight="700" font-family="Segoe UI, Arial">ALUR HARIAN GURU: LOGIN -&gt; ABSENSI CEPAT -&gt; JURNAL MENGAJAR</text>
    <rect x="18" y="44" width="145" height="92" rx="6" fill="#ffffff" stroke="#1b4b91" stroke-width="1.4"/>
    <text x="90" y="64" text-anchor="middle" fill="#1b4b91" font-size="10.5" font-weight="700" font-family="Segoe UI, Arial">1. LOGIN SI-PENA</text>
    <text x="90" y="82" text-anchor="middle" fill="#334155" font-size="9" font-family="Segoe UI, Arial">Masukkan NIP / ID</text>
    <text x="90" y="96" text-anchor="middle" fill="#334155" font-size="9" font-family="Segoe UI, Arial">&amp; PIN dari Operator</text>
    <rect x="40" y="106" width="100" height="20" rx="4" fill="#1b4b91"/>
    <text x="90" y="119" text-anchor="middle" fill="#ffffff" font-size="8.5" font-weight="700" font-family="Segoe UI, Arial">Masuk Aplikasi</text>
    <polygon points="170,90 185,84 185,96" fill="#64748b"/>
    <rect x="190" y="44" width="210" height="92" rx="6" fill="#ffffff" stroke="#0f766e" stroke-width="1.4"/>
    <text x="295" y="64" text-anchor="middle" fill="#0f766e" font-size="10.5" font-weight="700" font-family="Segoe UI, Arial">2. ABSENSI HARIAN (H DEFAULT)</text>
    <text x="295" y="81" text-anchor="middle" fill="#334155" font-size="9" font-family="Segoe UI, Arial">Semua siswa otomatis Hadir (H).</text>
    <text x="295" y="95" text-anchor="middle" fill="#334155" font-size="9" font-family="Segoe UI, Arial">Klik hanya siswa yang tidak hadir:</text>
    <rect x="212" y="106" width="38" height="20" rx="4" fill="#fef3c7" stroke="#d97706"/>
    <text x="231" y="119" text-anchor="middle" fill="#92400e" font-size="9" font-weight="700" font-family="Segoe UI, Arial">S</text>
    <rect x="258" y="106" width="38" height="20" rx="4" fill="#dbeafe" stroke="#2563eb"/>
    <text x="277" y="119" text-anchor="middle" fill="#1e40af" font-size="9" font-weight="700" font-family="Segoe UI, Arial">I</text>
    <rect x="304" y="106" width="38" height="20" rx="4" fill="#fee2e2" stroke="#dc2626"/>
    <text x="323" y="119" text-anchor="middle" fill="#991b1b" font-size="9" font-weight="700" font-family="Segoe UI, Arial">A</text>
    <rect x="350" y="106" width="38" height="20" rx="4" fill="#e2e8f0" stroke="#475569"/>
    <text x="369" y="119" text-anchor="middle" fill="#1e293b" font-size="9" font-weight="700" font-family="Segoe UI, Arial">T</text>
    <polygon points="407,90 422,84 422,96" fill="#64748b"/>
    <rect x="427" y="44" width="235" height="92" rx="6" fill="#ffffff" stroke="#b45309" stroke-width="1.4"/>
    <text x="544" y="64" text-anchor="middle" fill="#b45309" font-size="10.5" font-weight="700" font-family="Segoe UI, Arial">3. CETAK ABSEN &amp; JURNAL</text>
    <text x="544" y="81" text-anchor="middle" fill="#334155" font-size="9" font-family="Segoe UI, Arial">Cetak Cover + Daftar Hadir A4</text>
    <text x="544" y="95" text-anchor="middle" fill="#334155" font-size="9" font-family="Segoe UI, Arial">Warna: Merah=Minggu | Kuning=Libur</text>
    <text x="544" y="109" text-anchor="middle" fill="#334155" font-size="9" font-family="Segoe UI, Arial">Biru=Kegiatan Masuk (Non-Efektif)</text>
    <text x="544" y="124" text-anchor="middle" fill="#1b4b91" font-size="8.5" font-weight="700" font-family="Segoe UI, Arial">+ Catat Jurnal Mengajar Harian</text>
  </svg>`;
}

function svgDiagramBagian2() {
  return `
  <svg viewBox="0 0 680 165" width="100%" style="max-width:680px;display:block;margin:6px auto;border:1px solid #cbd5e1;border-radius:6px;background:#f8fafc;">
    <rect x="0" y="0" width="680" height="28" fill="#1b4b91"/>
    <text x="14" y="18" fill="#ffffff" font-size="11" font-weight="700" font-family="Segoe UI, Arial">TAMPILAN 5 TAHAP PENILAIAN &amp; ASESMEN KURIKULUM MERDEKA</text>
    <rect x="14" y="38" width="122" height="44" rx="5" fill="#e0ecff" stroke="#1b4b91" stroke-width="1.2"/>
    <text x="75" y="56" text-anchor="middle" fill="#1b4b91" font-size="9.5" font-weight="700" font-family="Segoe UI, Arial">1. Daftar TP</text>
    <text x="75" y="71" text-anchor="middle" fill="#334155" font-size="8" font-family="Segoe UI, Arial">Tujuan Pembelajaran</text>
    <rect x="146" y="38" width="122" height="44" rx="5" fill="#ffffff" stroke="#94a3b8"/>
    <text x="207" y="56" text-anchor="middle" fill="#0f766e" font-size="9.5" font-weight="700" font-family="Segoe UI, Arial">2. Formatif</text>
    <text x="207" y="71" text-anchor="middle" fill="#334155" font-size="8" font-family="Segoe UI, Arial">Catatan (Tdk ke Rapor)</text>
    <rect x="278" y="38" width="124" height="44" rx="5" fill="#ffffff" stroke="#94a3b8"/>
    <text x="340" y="56" text-anchor="middle" fill="#1b4b91" font-size="9.5" font-weight="700" font-family="Segoe UI, Arial">3. Sumatif Harian</text>
    <text x="340" y="71" text-anchor="middle" fill="#334155" font-size="8" font-family="Segoe UI, Arial">Nilai TP + Remedial</text>
    <rect x="412" y="38" width="122" height="44" rx="5" fill="#ffffff" stroke="#94a3b8"/>
    <text x="473" y="56" text-anchor="middle" fill="#b45309" font-size="9.5" font-weight="700" font-family="Segoe UI, Arial">4. Nilai PTS</text>
    <text x="473" y="71" text-anchor="middle" fill="#334155" font-size="8" font-family="Segoe UI, Arial">Harian PTS + Ujian</text>
    <rect x="544" y="38" width="122" height="44" rx="5" fill="#dcfce7" stroke="#15803d" stroke-width="1.2"/>
    <text x="605" y="56" text-anchor="middle" fill="#15803d" font-size="9.5" font-weight="700" font-family="Segoe UI, Arial">5. Nilai SAS</text>
    <text x="605" y="71" text-anchor="middle" fill="#166534" font-size="8" font-family="Segoe UI, Arial">Nilai Akhir Rapor</text>
    <rect x="14" y="94" width="652" height="58" rx="6" fill="#ffffff" stroke="#cbd5e1"/>
    <text x="26" y="112" fill="#1b4b91" font-size="9.5" font-weight="700" font-family="Segoe UI, Arial">Rumus Pengolahan Otomatis (Pembulatan Half-Up):</text>
    <text x="26" y="128" fill="#334155" font-size="9" font-family="Segoe UI, Arial">- Nilai Rapor PTS = Bobot Harian PTS (%) + Bobot Ujian PTS (%) [bisa dipilih/kustom per mapel]</text>
    <text x="26" y="143" fill="#334155" font-size="9" font-family="Segoe UI, Arial">- Nilai Akhir Semester (SAS) = Bobot Rerata Harian + Ujian PTS (opsional) + Ujian SAS -&gt; Masuk Kolom G e-Rapor</text>
  </svg>`;
}

function svgDiagramBagian3() {
  return `
  <svg viewBox="0 0 680 165" width="100%" style="max-width:680px;display:block;margin:6px auto;border:1px solid #cbd5e1;border-radius:6px;background:#f8fafc;">
    <rect x="0" y="0" width="680" height="28" fill="#1b4b91"/>
    <text x="14" y="18" fill="#ffffff" font-size="11" font-weight="700" font-family="Segoe UI, Arial">ALUR FEEDER e-RAPOR KEMENDIKDASMEN (4 TAB TERPADU)</text>
    <rect x="14" y="42" width="152" height="108" rx="6" fill="#ffffff" stroke="#1b4b91" stroke-width="1.3"/>
    <text x="90" y="60" text-anchor="middle" fill="#1b4b91" font-size="9.5" font-weight="700" font-family="Segoe UI, Arial">Tab 1: Siapkan TP</text>
    <text x="90" y="77" text-anchor="middle" fill="#334155" font-size="8.5" font-family="Segoe UI, Arial">- Pilih TP Esensial (AI)</text>
    <text x="90" y="92" text-anchor="middle" fill="#334155" font-size="8.5" font-family="Segoe UI, Arial">- Ringkas &lt;= 100 huruf</text>
    <text x="90" y="107" text-anchor="middle" fill="#334155" font-size="8.5" font-family="Segoe UI, Arial">- Unggah f_tp kosong</text>
    <text x="90" y="122" text-anchor="middle" fill="#15803d" font-size="8.5" font-weight="700" font-family="Segoe UI, Arial">- Unduh Siap Impor</text>
    <rect x="180" y="42" width="156" height="108" rx="6" fill="#ffffff" stroke="#15803d" stroke-width="1.3"/>
    <text x="258" y="60" text-anchor="middle" fill="#15803d" font-size="9.5" font-weight="700" font-family="Segoe UI, Arial">Tab 2: Isi Nilai e-Rapor</text>
    <text x="258" y="77" text-anchor="middle" fill="#334155" font-size="8.5" font-family="Segoe UI, Arial">- Unggah f_nilai asli</text>
    <text x="258" y="92" text-anchor="middle" fill="#334155" font-size="8.5" font-family="Segoe UI, Arial">- T/R Otomatis Opsi 1:</text>
    <text x="258" y="106" text-anchor="middle" fill="#0f766e" font-size="8" font-weight="700" font-family="Segoe UI, Arial">100: T,T | 76-99: T,R | &lt;=75: R,R</text>
    <text x="258" y="122" text-anchor="middle" fill="#15803d" font-size="8.5" font-weight="700" font-family="Segoe UI, Arial">- Kolom L langsung Valid</text>
    <rect x="350" y="42" width="152" height="108" rx="6" fill="#ffffff" stroke="#b45309" stroke-width="1.3"/>
    <text x="426" y="60" text-anchor="middle" fill="#b45309" font-size="9.5" font-weight="700" font-family="Segoe UI, Arial">Tab 3: Rekap Semester</text>
    <text x="426" y="77" text-anchor="middle" fill="#334155" font-size="8.5" font-family="Segoe UI, Arial">- Leger semua mapel</text>
    <text x="426" y="92" text-anchor="middle" fill="#334155" font-size="8.5" font-family="Segoe UI, Arial">- Total &amp; Rata-rata</text>
    <text x="426" y="107" text-anchor="middle" fill="#334155" font-size="8.5" font-family="Segoe UI, Arial">- Peringkat &amp; Juara 1-3</text>
    <text x="426" y="122" text-anchor="middle" fill="#b45309" font-size="8.5" font-weight="700" font-family="Segoe UI, Arial">- Cetak A4 / Excel / TSV</text>
    <rect x="516" y="42" width="150" height="108" rx="6" fill="#ffffff" stroke="#7c3aed" stroke-width="1.3"/>
    <text x="591" y="60" text-anchor="middle" fill="#7c3aed" font-size="9.5" font-weight="700" font-family="Segoe UI, Arial">Tab 4: Catatan Wali</text>
    <text x="591" y="77" text-anchor="middle" fill="#334155" font-size="8.5" font-family="Segoe UI, Arial">- Analisis nilai otomatis</text>
    <text x="591" y="92" text-anchor="middle" fill="#334155" font-size="8.5" font-family="Segoe UI, Arial">- Susun AI / Draf Lokal</text>
    <text x="591" y="107" text-anchor="middle" fill="#334155" font-size="8.5" font-family="Segoe UI, Arial">- Aman (tanpa nama ke AI)</text>
    <text x="591" y="122" text-anchor="middle" fill="#7c3aed" font-size="8.5" font-weight="700" font-family="Segoe UI, Arial">- Salin 1-Klik ke e-Rapor</text>
  </svg>`;
}

function svgDiagramBagian4() {
  return `
  <svg viewBox="0 0 680 155" width="100%" style="max-width:680px;display:block;margin:6px auto;border:1px solid #cbd5e1;border-radius:6px;background:#f8fafc;">
    <rect x="0" y="0" width="680" height="28" fill="#1b4b91"/>
    <text x="14" y="18" fill="#ffffff" font-size="11" font-weight="700" font-family="Segoe UI, Arial">SINKRONISASI OTOMATIS: JADWAL x KALENDER -&gt; ATP -&gt; PROTA &amp; PROMES</text>
    <rect x="16" y="44" width="145" height="92" rx="6" fill="#ffffff" stroke="#1b4b91" stroke-width="1.3"/>
    <text x="88" y="64" text-anchor="middle" fill="#1b4b91" font-size="9.5" font-weight="700" font-family="Segoe UI, Arial">1. Jadwal 6 Hari</text>
    <text x="88" y="81" text-anchor="middle" fill="#334155" font-size="8.5" font-family="Segoe UI, Arial">Isi jadwal Senin-Sabtu</text>
    <text x="88" y="96" text-anchor="middle" fill="#334155" font-size="8.5" font-family="Segoe UI, Arial">atau Muat Preset SDN 15.</text>
    <text x="88" y="114" text-anchor="middle" fill="#15803d" font-size="8" font-weight="700" font-family="Segoe UI, Arial">Validasi Struktur Kurikulum</text>
    <polygon points="168,90 182,84 182,96" fill="#64748b"/>
    <rect x="188" y="44" width="150" height="92" rx="6" fill="#ffffff" stroke="#0f766e" stroke-width="1.3"/>
    <text x="263" y="64" text-anchor="middle" fill="#0f766e" font-size="9.5" font-weight="700" font-family="Segoe UI, Arial">2. Data ATP</text>
    <text x="263" y="81" text-anchor="middle" fill="#334155" font-size="8.5" font-family="Segoe UI, Arial">Impor Excel / Word / AI</text>
    <text x="263" y="96" text-anchor="middle" fill="#334155" font-size="8.5" font-family="Segoe UI, Arial">atau Salin Kelas Paralel.</text>
    <text x="263" y="114" text-anchor="middle" fill="#0f766e" font-size="8" font-weight="700" font-family="Segoe UI, Arial">Klik "Sesuaikan JP" &amp; Sinkron TP</text>
    <polygon points="345,90 359,84 359,96" fill="#64748b"/>
    <rect x="365" y="44" width="145" height="92" rx="6" fill="#ffffff" stroke="#b45309" stroke-width="1.3"/>
    <text x="437" y="64" text-anchor="middle" fill="#b45309" font-size="9.5" font-weight="700" font-family="Segoe UI, Arial">3. Prota &amp; Promes</text>
    <text x="437" y="81" text-anchor="middle" fill="#334155" font-size="8.5" font-family="Segoe UI, Arial">Terhitung otomatis dari</text>
    <text x="437" y="96" text-anchor="middle" fill="#334155" font-size="8.5" font-family="Segoe UI, Arial">ATP + Jadwal x Kalender.</text>
    <text x="437" y="114" text-anchor="middle" fill="#b45309" font-size="8" font-weight="700" font-family="Segoe UI, Arial">Langsung Cetak A4 Landscape</text>
    <polygon points="517,90 531,84 531,96" fill="#64748b"/>
    <rect x="537" y="44" width="128" height="92" rx="6" fill="#ffffff" stroke="#475569" stroke-width="1.3"/>
    <text x="601" y="64" text-anchor="middle" fill="#334155" font-size="9.5" font-weight="700" font-family="Segoe UI, Arial">4. Inventaris</text>
    <text x="601" y="81" text-anchor="middle" fill="#334155" font-size="8.5" font-family="Segoe UI, Arial">Catat barang ruang</text>
    <text x="601" y="96" text-anchor="middle" fill="#334155" font-size="8.5" font-family="Segoe UI, Arial">kelas &amp; kondisinya.</text>
    <text x="601" y="114" text-anchor="middle" fill="#1b4b91" font-size="8" font-weight="700" font-family="Segoe UI, Arial">Cetak Daftar A4</text>
  </svg>`;
}

function svgDiagramBagian5() {
  return `
  <svg viewBox="0 0 680 160" width="100%" style="max-width:680px;display:block;margin:6px auto;border:1px solid #cbd5e1;border-radius:6px;background:#f8fafc;">
    <rect x="0" y="0" width="680" height="28" fill="#1b4b91"/>
    <text x="14" y="18" fill="#ffffff" font-size="11" font-weight="700" font-family="Segoe UI, Arial">DUA JALUR PENYUSUNAN MODUL AJAR PEMBELAJARAN MENDALAM (6 BAGIAN)</text>
    <rect x="16" y="42" width="312" height="104" rx="6" fill="#ffffff" stroke="#1b4b91" stroke-width="1.4"/>
    <text x="172" y="60" text-anchor="middle" fill="#1b4b91" font-size="10" font-weight="700" font-family="Segoe UI, Arial">JALUR A: AI LANGSUNG (DENGAN API KEY GEMINI)</text>
    <text x="28" y="78" fill="#334155" font-size="8.5" font-family="Segoe UI, Arial">1. Klik "+ Buat Dokumen" -&gt; pilih Mapel, TP, dan Pertemuan.</text>
    <text x="28" y="93" fill="#334155" font-size="8.5" font-family="Segoe UI, Arial">2. Klik "Susun 1 Pertemuan (AI)" atau "Susun Semua Pertemuan".</text>
    <text x="28" y="108" fill="#334155" font-size="8.5" font-family="Segoe UI, Arial">3. Tinjau 6 langkah (Identifikasi, Desain, Pengalaman, Asesmen,</text>
    <text x="28" y="121" fill="#334155" font-size="8.5" font-family="Segoe UI, Arial">   Rubrik, LKPD &amp; Bahan Bacaan) lalu klik "Simpan".</text>
    <text x="28" y="136" fill="#15803d" font-size="8.5" font-weight="700" font-family="Segoe UI, Arial">Tips: Gunakan "Cetak Semua Modul" untuk bundel 1 TP!</text>
    <rect x="352" y="42" width="312" height="104" rx="6" fill="#ffffff" stroke="#0f766e" stroke-width="1.4"/>
    <text x="508" y="60" text-anchor="middle" fill="#0f766e" font-size="10" font-weight="700" font-family="Segoe UI, Arial">JALUR B: PROMPT WEB GRATIS (TANPA API KEY)</text>
    <text x="364" y="78" fill="#334155" font-size="8.5" font-family="Segoe UI, Arial">1. Buka panel "Prompt Web (Tanpa API Key)" di form Modul Ajar.</text>
    <text x="364" y="93" fill="#334155" font-size="8.5" font-family="Segoe UI, Arial">2. Klik "Salin Prompt" -&gt; tempel ke Gemini / ChatGPT Web.</text>
    <text x="364" y="108" fill="#334155" font-size="8.5" font-family="Segoe UI, Arial">3. Salin hasil JSON dari AI Web -&gt; tempel ke kotak respons.</text>
    <text x="364" y="121" fill="#334155" font-size="8.5" font-family="Segoe UI, Arial">4. Klik "Terapkan ke Form" -&gt; "Simpan &amp; Lanjut Pertemuan".</text>
    <text x="364" y="136" fill="#0f766e" font-size="8.5" font-weight="700" font-family="Segoe UI, Arial">Bonus: Kelas paralel cukup klik "Salin dari Kelas 6 A"!</text>
  </svg>`;
}

function renderPartBodyHtml(partId) {
  if (partId === 'bagian-1') {
    return `
      <div class="guide-section">
        <div class="guide-badge">BAGIAN 1</div>
        <h2>Login, Navigasi Periode, Absensi Digital &amp; Jurnal Mengajar</h2>
        ${svgDiagramBagian1()}
        <h3>A. Langkah Login &amp; Memilih Periode Arsip</h3>
        <ol>
          <li>Buka alamat aplikasi <strong>SI-PENA SDN 15 Bunga Pasang</strong> melalui browser laptop atau HP.</li>
          <li>Masukkan <strong>NIP / ID Login</strong> dan <strong>PIN</strong> yang diberikan Operator Sekolah, lalu klik <strong>Masuk</strong>.</li>
          <li>Pada bilah atas (topbar), tersedia pemilih <strong>Tahun Pelajaran</strong> dan <strong>Semester</strong>. Untuk melihat data semester/tahun sebelumnya (mode baca/arsip), cukup pilih periode lama; untuk mengisi data aktif, pastikan berstatus <strong>(Aktif)</strong>.</li>
          <li>Klik tombol <strong>API Key AI</strong> di bagian bawah menu samping (atau pojok atas) apabila Bapak/Ibu ingin memasang kunci Gemini API pribadi.</li>
        </ol>
        <h3>B. Cara Mengisi Absensi &amp; Mencetak Daftar Hadir</h3>
        <ol>
          <li>Buka menu <strong>Absensi</strong>, pilih <strong>Kelas</strong> dan <strong>Bulan</strong>.</li>
          <li>Pada tab <strong>1. Input Harian Cepat</strong>, semua siswa otomatis berstatus <strong>Hadir (H)</strong>. Guru cukup menandai siswa yang <strong>S (Sakit)</strong>, <strong>I (Izin)</strong>, <strong>A (Alpa)</strong>, atau <strong>T (Terlambat)</strong>, lalu klik <strong>Simpan</strong>.</li>
          <li>Untuk melihat/mengisi satu bulan penuh sekaligus, buka tab <strong>2. Matriks Bulanan (1 s.d. 31)</strong>.</li>
          <li>Klik <strong>Cetak &amp; Excel</strong> untuk mencetak <strong>Cover Daftar Hadir (A4 Portrait)</strong> atau <strong>Daftar Absensi Bulanan / 1 Semester (A4 Landscape)</strong>. Warna kolom otomatis mengikuti Kalender Pendidikan: merah muda (Minggu), kuning (Libur Nasional/Semester), biru muda (Non-Efektif/Kegiatan Masuk).</li>
        </ol>
        <h3>C. Keterangan Fungsi Menu &amp; Tombol</h3>
        <table class="g-tbl">
          <thead><tr><th style="width:28%;">Menu / Tombol</th><th>Fungsi Utama</th></tr></thead>
          <tbody>
            <tr><td><strong>Dashboard</strong></td><td>Ringkasan jumlah siswa, peringatan dini Alpa, tombol cepat cetak Kalender 1 Tahun, dan lipatan Progres Setor Nilai.</td></tr>
            <tr><td><strong>Roster Kelas</strong></td><td>Daftar peserta didik aktif kelas, pencarian nama/NISN, serta status siswa mutasi masuk/keluar.</td></tr>
            <tr><td><strong>Jurnal Mengajar</strong></td><td>Mencatat tanggal mengajar, mata pelajaran, kode TP, ringkasan materi, dan catatan harian, lengkap dengan cetak A4.</td></tr>
            <tr><td><strong>Tombol Terang / Gelap</strong></td><td>Mengubah tema tampilan layar sesuai kenyamanan mata (Mode Terang &amp; Mode Gelap).</td></tr>
          </tbody>
        </table>
      </div>
    `;
  }

  if (partId === 'bagian-2') {
    return `
      <div class="guide-section">
        <div class="guide-badge">BAGIAN 2</div>
        <h2>Pengisian Penilaian &amp; Asesmen (5 Tahap + Blanko Kosong A4)</h2>
        ${svgDiagramBagian2()}
        <h3>A. Urutan Kerja Pengisian Nilai</h3>
        <ol>
          <li>Buka menu <strong>Nilai Harian &amp; TP</strong>, lalu pilih <strong>Kelas</strong> dan <strong>Mata Pelajaran</strong> pada bilah atas. <em>(Catatan: Wali Kelas memiliki akses penuh pada mapel kelasnya, dan mode baca pada mapel spesialis seperti PAI/PJOK yang diampu Guru Mapel).</em></li>
          <li><strong>Tab 1. Daftar TP:</strong> Pastikan daftar Tujuan Pembelajaran semester aktif sudah terisi (dapat diisi manual atau klik <strong>Sinkron ke TP</strong> dari menu Data ATP).</li>
          <li><strong>Tab 2. Formatif:</strong> Catat perkembangan asesmen formatif per TP (bersifat umpan balik proses belajar, <strong>tidak memengaruhi angka nilai rapor</strong>).</li>
          <li><strong>Tab 3. Sumatif Harian:</strong> Klik <strong>Atur Kolom</strong> untuk menambah kolom nilai sumatif harian (nama kolom otomatis mengambil kode TP, dapat diberi tanggal &amp; teknik asesmen). Centang <strong>Masuk PTS</strong> untuk TP sebelum PTS. Nilai remedial dapat diisikan pada tombol remedial.</li>
          <li><strong>Tab 4. Nilai PTS:</strong> Masukkan nilai <strong>Ujian PTS</strong>. Rerata harian PTS dan Nilai Rapor PTS terhitung otomatis sesuai bobot (dapat diatur pada panel lipat <em>Metode Hitung</em>).</li>
          <li><strong>Tab 5. Nilai SAS:</strong> Masukkan nilai <strong>Ujian SAS</strong>. Nilai Akhir Semester otomatis terhitung untuk dikirim ke Feeder e-Rapor.</li>
        </ol>
        <h3>B. Keterangan Fungsi Tombol Penting</h3>
        <table class="g-tbl">
          <thead><tr><th style="width:28%;">Tombol / Fitur</th><th>Fungsi Utama</th></tr></thead>
          <tbody>
            <tr><td><strong>Bundel 5 Blanko</strong></td><td>Mencetak sekaligus 5 lembar blanko penilaian kosong A4 (Daftar TP, Formatif, Sumatif Harian + Teknik Asesmen, PTS, dan SAS) untuk diisi manual di kelas sebelum input.</td></tr>
            <tr><td><strong>Cetak Blanko (per Tab)</strong></td><td>Mencetak blanko kosong hanya untuk tab yang sedang dibuka.</td></tr>
            <tr><td><strong>Tempel dari Excel</strong></td><td>Pada kolom angka nilai, guru dapat langsung menyalin (Copy-Paste) daftar nilai dari Excel ke dalam tabel SI-PENA.</td></tr>
            <tr><td><strong>Simpan Nilai</strong></td><td>Menyimpan perubahan angka nilai ke database Supabase secara aman (membedakan sel kosong dengan angka 0).</td></tr>
          </tbody>
        </table>
      </div>
    `;
  }

  if (partId === 'bagian-3') {
    return `
      <div class="guide-section">
        <div class="guide-badge">BAGIAN 3</div>
        <h2>Leger, Rapor PTS &amp; Feeder e-Rapor Kemendikdasmen (4 Tab)</h2>
        ${svgDiagramBagian3()}
        <h3>A. Mencetak Leger &amp; Rapor PTS</h3>
        <ol>
          <li>Buka menu <strong>Rapor PTS</strong>, pilih <strong>Kelas</strong>, lalu pilih format cetak <strong>Ringkas</strong> (1 halaman rapi) atau <strong>Lengkap</strong> (memuat deskripsi capaian, ketidakhadiran, dan catatan wali).</li>
          <li>Gunakan tombol <strong>Cover</strong> untuk mencetak sampul A4 simetris dan <strong>Cetak Rapor PTS</strong> untuk mencetak rapor perorangan atau sekelas sekaligus.</li>
          <li>Buka tab <strong>2. Catatan Wali Kelas &amp; Ketidakhadiran</strong> untuk melengkapi ketidakhadiran manual atau catatan PTS bila diperlukan.</li>
        </ol>
        <h3>B. Menggunakan Feeder e-Rapor (4 Tab)</h3>
        <ol>
          <li><strong>Tab 1. Siapkan TP:</strong> Pilih kelas, mapel, dan semester. Gunakan <strong>TP Esensial (AI)</strong> atau pilih manual TP utama. Jika TP melebihi 100 karakter, klik <strong>Ringkas dengan AI</strong>. Unggah formulir kosong <code>f_tp_...xlsx</code> asli dari e-Rapor lalu klik <strong>Unduh TP terpilih</strong>.</li>
          <li><strong>Tab 2. Isi Nilai e-Rapor:</strong> Unggah template kosong <code>f_nilai_...xlsx</code> asli dari e-Rapor. Sistem otomatis mengisi Nilai Akhir (Kolom G) dan tanda <strong>T/R</strong> mengikuti <strong>Opsi 1</strong> (<code>100</code>: T,T | <code>76-99</code>: T,R | <code>&lt;= 75</code>: R,R) sehingga Kolom L langsung berstatus <strong>Valid</strong>. Klik <strong>Unduh File Siap Import e-Rapor (.xlsx)</strong> (format asli &amp; proteksi sheet tetap 100% utuh).</li>
          <li><strong>Tab 3. Rekap Akhir Semester:</strong> Menampilkan leger seluruh mapel, Total, Rata-rata, dan Peringkat (dengan penanda warna Juara 1–3). Dapat dicetak A4 Landscape, disalin (TSV), atau diunduh ke Excel.</li>
          <li><strong>Tab 4. Catatan Wali Kelas:</strong> Klik <strong>Buat Semua dengan AI</strong> (atau <strong>Isi Draf Tanpa AI</strong>) untuk menyusun catatan wali kelas otomatis berdasarkan nilai akhir semester tiap siswa (privasi terjaga: nama &amp; NISN tidak dikirim ke AI). Klik <strong>Simpan Catatan</strong>, lalu gunakan tombol <strong>Salin</strong> 1-klik per siswa untuk ditempel ke e-Rapor.</li>
        </ol>
        <h3>C. Keterangan Fungsi &amp; Aturan Validasi e-Rapor</h3>
        <table class="g-tbl">
          <thead><tr><th style="width:28%;">Fitur / Aturan</th><th>Keterangan</th></tr></thead>
          <tbody>
            <tr><td><strong>Otomatiskan T/R dari Nilai</strong></td><td>Menghitung ulang tanda T (Tertinggi) dan R (Perlu Bimbingan) seluruh siswa sesuai nilai agar 100% valid di Kolom L e-Rapor.</td></tr>
            <tr><td><strong>Aturan Nilai 100</strong></td><td>Wajib memiliki minimal 1 tanda <strong>T</strong> dan <strong>tidak boleh</strong> memiliki tanda <strong>R</strong>.</td></tr>
            <tr><td><strong>Aturan Nilai &lt; 100</strong></td><td>Wajib memiliki minimal 1 tanda <strong>R</strong> (untuk 76–99 otomatis 1 T + 1 R; untuk &lt;= 75 otomatis 2 R).</td></tr>
            <tr><td><strong>Cetak Catatan Wali A4</strong></td><td>Mencetak rekap catatan wali kelas semester beserta rata-rata nilai dan kolom tanda tangan Kepala Sekolah &amp; Wali Kelas.</td></tr>
          </tbody>
        </table>
      </div>
    `;
  }

  if (partId === 'bagian-4') {
    return `
      <div class="guide-section">
        <div class="guide-badge">BAGIAN 4</div>
        <h2>Administrasi Kelas: Jadwal 6 Hari, Data ATP, Prota/Promes &amp; Inventaris</h2>
        ${svgDiagramBagian4()}
        <h3>A. Langkah Kerja Administrasi Terpadu</h3>
        <ol>
          <li><strong>Tab 4. Jadwal 6 Hari (Mulai dari sini):</strong> Isi jadwal pelajaran Senin–Sabtu (atau klik <strong>Muat Preset SDN 15</strong>). Periksa panel <strong>Validasi Struktur Kurikulum</strong> untuk memastikan jumlah JP per mapel dan total JP sudah sesuai acuan sekolah, lalu klik <strong>Simpan Jadwal</strong>.</li>
          <li><strong>Tab 2. Data ATP:</strong> Pilih mata pelajaran dan semester. Guru dapat mengisi ATP lewat 3 cara cepat:
            <ul>
              <li><strong>Impor Excel / Word:</strong> Unggah langsung file ATP 2 semester (<code>.xlsx</code> atau <code>.docx</code>).</li>
              <li><strong>Upload AI:</strong> Unggah PDF/foto/Word ATP agar dibaca otomatis oleh Gemini AI.</li>
              <li><strong>Salin dari Kelas Paralel:</strong> Jika guru kelas paralel (mis. Kelas 6 A) sudah mengisi ATP, guru Kelas 6 B cukup 1 klik <strong>Salin dari Kelas 6 A</strong>!</li>
            </ul>
          </li>
          <li>Jika total JP ATP berbeda dari target Jadwal x Kalender, klik tombol <strong>Sesuaikan JP</strong> agar total JP otomatis klop. Lalu klik <strong>Sinkron ke TP</strong> untuk mengirim TP ke menu Penilaian.</li>
          <li><strong>Tab 3. Prota &amp; Promes:</strong> Otomatis tersusun dari Data ATP + Jadwal 6 Hari x Kalender Pendidikan (melewati hari libur/asesmen). Guru tinggal klik <strong>Cetak Prota</strong> atau <strong>Cetak Promes (A4 Landscape)</strong>.</li>
          <li><strong>Tab 5. Inventaris Kelas:</strong> Catat daftar barang ruang kelas (meja, kursi, papan tulis, alat peraga) beserta jumlah dan kondisinya, lalu cetak A4.</li>
        </ol>
        <h3>B. Keterangan Fungsi Tombol Administrasi</h3>
        <table class="g-tbl">
          <thead><tr><th style="width:28%;">Tombol / Fitur</th><th>Fungsi Utama</th></tr></thead>
          <tbody>
            <tr><td><strong>Validasi Struktur Kurikulum</strong></td><td>Mengecek otomatis kesesuaian JP/minggu tiap mapel di Jadwal 6 Hari terhadap Juknis/Permendikdasmen aktif yang diatur Operator.</td></tr>
            <tr><td><strong>Sesuaikan JP</strong></td><td>Menyeimbangkan alokasi JP seluruh TP pada semester aktif secara proporsional agar sama persis dengan Target JP Efektif.</td></tr>
            <tr><td><strong>Cetak Kalender 1 Tahun</strong></td><td>Mencetak matriks Kalender Pendidikan 1 Tahun (2 halaman A4 Landscape) lengkap dengan hari libur &amp; pekan efektif.</td></tr>
            <tr><td><strong>Cetak ATP &amp; Cetak KKTP</strong></td><td>Mencetak dokumen resmi ATP dan KKTP berformat A4 Landscape siap arsip/supervisi.</td></tr>
          </tbody>
        </table>
      </div>
    `;
  }

  return `
    <div class="guide-section">
      <div class="guide-badge">BAGIAN 5</div>
      <h2>Penyusunan Modul Ajar Pembelajaran Mendalam (AI &amp; Gratis) + Portofolio</h2>
      ${svgDiagramBagian5()}
      <h3>A. Cara Menyusun Modul Ajar (6 Bagian Lengkap)</h3>
      <ol>
        <li>Buka menu <strong>Administrasi Kelas -&gt; 1. Perangkat Ajar</strong>, lalu klik <strong>+ Buat Dokumen</strong>.</li>
        <li>Pilih <strong>Jenis: Modul Ajar Pembelajaran Mendalam</strong>, pilih <strong>Mata Pelajaran</strong>, <strong>TP dari Data ATP</strong>, dan <strong>Pertemuan ke-N</strong> (alokasi JP &amp; menit otomatis terkunci sesuai jadwal Promes).</li>
        <li>Pilih salah satu dari 3 cara penyusunan:
          <ul>
            <li><strong>Susun 1 Pertemuan (AI) / Susun Semua Pertemuan (AI):</strong> Menyusun otomatis 6 bagian lengkap (Identifikasi, Desain, Pengalaman Belajar Memahami-Mengaplikasi-Merefleksi, Asesmen, Rubrik 4 Skala, LKPD, Bahan Bacaan, Glosarium &amp; Daftar Pustaka) memakai Gemini API Key.</li>
            <li><strong>Prompt Web (Tanpa API Key / Gratis):</strong> Klik <strong>Salin Prompt</strong>, tempel di web Gemini atau ChatGPT gratis, salin JSON balasannya, tempel kembali ke SI-PENA, lalu klik <strong>Terapkan ke Form</strong>.</li>
            <li><strong>Isi dari Data ATP (Manual):</strong> Mengisi kerangka otomatis dari Data ATP tanpa AI untuk disunting manual.</li>
          </ul>
        </li>
        <li>Klik <strong>Simpan &amp; Lanjut</strong> untuk langsung berpindah ke pertemuan berikutnya, atau klik <strong>Simpan</strong> untuk selesai.</li>
        <li>Untuk guru kelas paralel (mis. Kelas 6 B menyalin dari Kelas 6 A), cukup klik tombol <strong>Salin dari Kelas 6 A</strong> — judul kelas dan nama/NIP penyusun otomatis berubah menjadi milik Kelas 6 B!</li>
      </ol>
      <h3>B. Cetak Modul Ajar &amp; Portofolio Siswa</h3>
      <table class="g-tbl">
        <thead><tr><th style="width:28%;">Tombol / Fitur</th><th>Fungsi Utama</th></tr></thead>
        <tbody>
          <tr><td><strong>Cetak (per Baris)</strong></td><td>Mencetak 1 Modul Ajar lengkap (6 bagian + Lampiran LKPD &amp; Bahan Bacaan) berformat A4 Portrait dengan KOP Surat sekolah.</td></tr>
          <tr><td><strong>Cetak Semua Modul</strong></td><td>Menggabungkan seluruh pertemuan dalam 1 TP/Mapel menjadi satu file PDF bundel lengkap dengan Daftar Isi otomatis.</td></tr>
          <tr><td><strong>Filter Semester, Mapel &amp; TP</strong></td><td>Menyaring daftar dokumen dengan cepat; bilah filter menempel di atas saat halaman digulir.</td></tr>
          <tr><td><strong>Menu Portofolio</strong></td><td>Mencatat karya terbaik siswa per kelas/mapel, melampirkan tautan/unggah berkas ke Google Drive sekolah, dan mencetak rekap portofolio A4.</td></tr>
        </tbody>
      </table>
    </div>
  `;
}

function buildPanduanDocumentHtml(partId = 'all', config = {}) {
  const namaSekolah = config.nama_sekolah || 'SDN 15 BUNGA PASANG';
  const tp = config.tahun_pelajaran || '2026/2027';
  const kopUrl = resolveKopSuratUrl(config);
  const isAll = partId === 'all';
  const targetParts = isAll ? PANDUAN_PARTS : PANDUAN_PARTS.filter(p => p.id === partId);
  const titleText = isAll
    ? `Panduan Lengkap Penggunaan SI-PENA untuk Guru - ${namaSekolah}`
    : `Panduan Guru SI-PENA (${targetParts[0]?.nomor || ''}) - ${targetParts[0]?.judul || ''}`;

  const kopHtml = kopUrl
    ? `<div class="sipena-kop-banner" style="margin-bottom:8px;"><img src="${kopUrl}" alt="Kop Surat Sekolah"></div>`
    : `<div class="g-header-text"><strong>${escapeHtml(namaSekolah)}</strong><br><span>PANDUAN PENGGUNAAN APLIKASI SI-PENA (PENILAIAN &amp; ADMINISTRASI)</span></div>`;

  const bodyHtml = targetParts.map((part, idx) => `
    <section class="page-sheet" ${idx > 0 ? 'style="page-break-before:always;break-before:page;"' : ''}>
      ${idx === 0 ? kopHtml : ''}
      ${idx === 0 ? `
        <div class="g-doc-banner">
          <div class="g-doc-title">${escapeHtml(isAll ? 'BUKU PANDUAN LENGKAP PENGGUNAAN SI-PENA UNTUK GURU' : `PANDUAN GURU SI-PENA: ${part.nomor.toUpperCase()}`)}</div>
          <div class="g-doc-meta">${escapeHtml(namaSekolah)} | Tahun Pelajaran ${escapeHtml(tp)} | Pengembang: Abdul Malik Akbar, S.Kom (WA: 0889-1003-373)</div>
        </div>
      ` : ''}
      ${renderPartBodyHtml(part.id)}
      <div class="g-foot">
        SI-PENA ${escapeHtml(namaSekolah)} | Pengembang: Abdul Malik Akbar, S.Kom | WA: 0889-1003-373 | TikTok: @kerjaringkas.app | IG: @portgas_dmalik
      </div>
    </section>
  `).join('');

  return `<!doctype html>
<html lang="id">
<head>
  <meta charset="UTF-8">
  <title>${escapeHtml(titleText)}</title>
  <style>
    @page { size: A4 portrait; margin: 0; }
    * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    html, body { margin: 0; padding: 0; font-family: 'Segoe UI', Arial, sans-serif; font-size: 9.2pt; color: #1e293b; line-height: 1.45; background: #ffffff; }
    .page-sheet { padding: 11mm 13mm; }
    .g-header-text { text-align: center; border-bottom: 2px solid #1b4b91; padding-bottom: 6px; margin-bottom: 10px; color: #1b4b91; font-size: 11pt; }
    .g-header-text span { font-size: 9pt; color: #475569; }
    .g-doc-banner { background: #eff6ff; border: 1px solid #bfdbfe; border-left: 4px solid #1b4b91; padding: 8px 12px; border-radius: 6px; margin-bottom: 12px; }
    .g-doc-title { font-size: 11.5pt; font-weight: 700; color: #1b4b91; }
    .g-doc-meta { font-size: 8.2pt; color: #475569; margin-top: 2px; }
    .guide-badge { display: inline-block; background: #1b4b91; color: #ffffff; font-size: 7.8pt; font-weight: 700; padding: 2px 8px; border-radius: 4px; letter-spacing: 0.4px; margin-bottom: 4px; }
    h2 { font-size: 12pt; color: #0f172a; margin: 2px 0 8px; border-bottom: 1px solid #cbd5e1; padding-bottom: 4px; }
    h3 { font-size: 9.8pt; color: #1b4b91; margin: 10px 0 5px; }
    ol, ul { margin: 4px 0 8px 18px; padding: 0; }
    li { margin-bottom: 4px; }
    code { background: #f1f5f9; padding: 1px 4px; border-radius: 3px; font-family: Consolas, monospace; font-size: 8.5pt; }
    .g-tbl { width: 100%; border-collapse: collapse; margin-top: 6px; font-size: 8.6pt; }
    .g-tbl th, .g-tbl td { border: 1px solid #cbd5e1; padding: 5px 8px; text-align: left; vertical-align: top; }
    .g-tbl thead th { background: #e8eef7; color: #1b4b91; font-weight: 700; }
    .g-tbl tr { page-break-inside: avoid; break-inside: avoid; }
    .g-foot { margin-top: 12px; padding-top: 6px; border-top: 1px dashed #cbd5e1; font-size: 7.8pt; color: #64748b; text-align: center; }
  </style>
</head>
<body>${bodyHtml}</body>
</html>`;
}

export function printPanduanGuru(partId = 'all', config = {}) {
  const html = buildPanduanDocumentHtml(partId, config);
  const part = PANDUAN_PARTS.find(p => p.id === partId);
  const title = part ? `Panduan Guru SI-PENA - ${part.nomor}` : 'Panduan Lengkap Guru SI-PENA (Bagian 1-5)';
  printHtmlDocument(html, { title, skipKop: true });
}

export function downloadPanduanGuruWord(partId = 'all', config = {}) {
  const html = buildPanduanDocumentHtml(partId, config);
  const part = PANDUAN_PARTS.find(p => p.id === partId);
  const safeName = part
    ? `Panduan_Guru_SIPENA_${part.nomor.replace(/\s+/g, '_')}.doc`
    : 'Panduan_Lengkap_Guru_SIPENA_Bagian_1_sd_5.doc';
  const blob = new Blob(['\ufeff', html], { type: 'application/msword;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = safeName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}
