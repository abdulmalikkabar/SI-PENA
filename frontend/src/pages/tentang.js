import { escapeHtml, iconSvg } from '../lib/ui.js';
import {
  PANDUAN_PARTS,
  printPanduanGuru,
  downloadPanduanGuruWord
} from '../print/panduanGuruPrint.js';

export function renderTentangPage(container, appState) {
  const cfg = appState.bootstrap?.config || {};
  const namaSekolah = cfg.nama_sekolah || 'SDN 15 Bunga Pasang';
  const tp = cfg.tahun_pelajaran || '2026/2027';

  container.innerHTML = `
    <div class="page-sticky-header">
      <div class="page-header">
        <div>
          <h1 class="page-title">Tentang Aplikasi</h1>
          <p class="page-subtitle">Informasi pengembang SI-PENA dan pusat unduhan panduan penggunaan untuk guru.</p>
        </div>
      </div>
    </div>

    <div class="panel" style="margin-bottom:18px;">
      <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:flex-start;gap:16px;">
        <div style="flex:1 1 min(100%, 280px);min-width:0;">
          <div style="display:inline-block;padding:2px 10px;border-radius:99px;background:var(--surface-2);color:var(--primary);font-size:0.75rem;font-weight:700;letter-spacing:0.4px;margin-bottom:8px;">
            SI-PENA · ${escapeHtml(namaSekolah)}
          </div>
          <h2 class="section-title" style="font-size:1.15rem;margin-bottom:6px;">
            Sistem Penilaian &amp; Administrasi Guru
          </h2>
          <p class="section-desc" style="max-width:640px;line-height:1.55;">
            Aplikasi terpadu untuk pengelolaan daftar hadir, jurnal mengajar, penilaian Kurikulum Merdeka (TP, Formatif, Sumatif Harian, PTS, SAS), Rapor PTS, Feeder e-Rapor Kemendikdasmen, Struktur Kurikulum, Jadwal 6 Hari, Data ATP, Prota/Promes, hingga penyusunan Modul Ajar Pembelajaran Mendalam.
          </p>
          <div style="margin-top:10px;font-size:0.8125rem;color:var(--ink-muted);">
            Periode Aktif: <strong>TP ${escapeHtml(tp)}</strong>
          </div>
        </div>

        <div style="flex:1 1 min(100%, 260px);max-width:420px;min-width:0;background:var(--surface-1);border:1px solid var(--hairline);border-radius:10px;padding:16px;">
          <div style="font-size:0.75rem;font-weight:700;text-transform:uppercase;letter-spacing:0.5px;color:var(--ink-muted);margin-bottom:6px;">
            Pengembang Aplikasi
          </div>
          <div style="font-size:1.125rem;font-weight:700;color:var(--ink-primary);margin-bottom:10px;">
            Abdul Malik Akbar, S.Kom
          </div>
          <div style="display:flex;flex-direction:column;gap:8px;font-size:0.875rem;">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding-bottom:6px;border-bottom:1px solid var(--hairline);">
              <span style="color:var(--ink-muted);">WhatsApp</span>
              <a href="https://wa.me/628891003373" target="_blank" rel="noopener noreferrer" style="font-weight:600;color:var(--link);text-decoration:none;">
                0889-1003-373
              </a>
            </div>
            <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding-bottom:6px;border-bottom:1px solid var(--hairline);">
              <span style="color:var(--ink-muted);">TikTok</span>
              <a href="https://www.tiktok.com/@kerjaringkas.app" target="_blank" rel="noopener noreferrer" style="font-weight:600;color:var(--link);text-decoration:none;">
                @kerjaringkas.app
              </a>
            </div>
            <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
              <span style="color:var(--ink-muted);">Instagram</span>
              <a href="https://www.instagram.com/portgas_dmalik" target="_blank" rel="noopener noreferrer" style="font-weight:600;color:var(--link);text-decoration:none;">
                @portgas_dmalik
              </a>
            </div>
          </div>
        </div>
      </div>
    </div>

    <div class="panel">
      <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:12px;margin-bottom:14px;">
        <div>
          <h2 class="section-title">Panduan Cara Pakai Aplikasi untuk Guru (Per Bagian)</h2>
          <p class="section-desc">
            Dilengkapi gambar alur visual, langkah pengisian Penilaian &amp; Administrasi, serta tabel keterangan fungsi setiap tombol.
          </p>
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:8px;">
          <button type="button" id="btn-guide-print-all" class="btn btn-primary btn-sm">
            ${iconSvg('print')}
            <span>Cetak / PDF Lengkap (Bagian 1-5)</span>
          </button>
          <button type="button" id="btn-guide-doc-all" class="btn btn-secondary btn-sm">
            ${iconSvg('download')}
            <span>Unduh Word Lengkap (.doc)</span>
          </button>
        </div>
      </div>

      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%, 260px),1fr));gap:12px;">
        ${PANDUAN_PARTS.map((part) => `
          <article style="border:1px solid var(--hairline);border-radius:10px;padding:14px;background:var(--surface-card);display:flex;flex-direction:column;justify-content:space-between;gap:12px;">
            <div>
              <span class="tag tag-info" style="margin-bottom:6px;display:inline-block;">${escapeHtml(part.nomor)}</span>
              <h3 style="margin:4px 0 6px;font-size:0.95rem;color:var(--ink-primary);">${escapeHtml(part.judul)}</h3>
              <p style="margin:0;font-size:0.8125rem;color:var(--ink-muted);line-height:1.5;">${escapeHtml(part.ringkasan)}</p>
            </div>
            <div style="display:flex;gap:8px;flex-wrap:wrap;padding-top:8px;border-top:1px solid var(--hairline);">
              <button type="button" class="btn btn-secondary btn-sm btn-guide-print-part" data-part="${escapeHtml(part.id)}">
                ${iconSvg('print')}
                <span>Pratinjau / PDF</span>
              </button>
              <button type="button" class="btn btn-ghost btn-sm btn-guide-doc-part" data-part="${escapeHtml(part.id)}">
                ${iconSvg('download')}
                <span>Unduh Word (.doc)</span>
              </button>
            </div>
          </article>
        `).join('')}
      </div>
    </div>
  `;

  container.querySelector('#btn-guide-print-all')?.addEventListener('click', () => {
    printPanduanGuru('all', cfg);
  });

  container.querySelector('#btn-guide-doc-all')?.addEventListener('click', () => {
    downloadPanduanGuruWord('all', cfg);
  });

  container.querySelectorAll('.btn-guide-print-part').forEach((btn) => {
    btn.addEventListener('click', () => {
      printPanduanGuru(btn.dataset.part, cfg);
    });
  });

  container.querySelectorAll('.btn-guide-doc-part').forEach((btn) => {
    btn.addEventListener('click', () => {
      downloadPanduanGuruWord(btn.dataset.part, cfg);
    });
  });
}
