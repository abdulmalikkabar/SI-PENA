import { callApi, getSession } from './api.js';
import { escapeHtml, iconSvg, openModal } from './ui.js';

const SOURCE_LABELS = {
  PRIBADI: 'Kunci Pribadi Anda',
  SEKOLAH: 'Kunci Bersama Sekolah (Admin)',
  SERVER: 'Kunci Server Vercel',
  BELUM_DIATUR: 'Belum Diatur'
};

export function openAiSettingsModal({ user, onUpdated } = {}) {
  const isAdmin = user?.role === 'ADMIN';
  let dlg = document.getElementById('sipena-ai-key-dialog');
  if (!dlg) {
    dlg = document.createElement('dialog');
    dlg.id = 'sipena-ai-key-dialog';
    dlg.className = 'carbon-dialog';
    dlg.setAttribute('closedby', 'any');
    dlg.setAttribute('aria-labelledby', 'ai-key-dlg-title');
    document.body.appendChild(dlg);
  }

  let status = null;

  const render = (bannerHtml = '') => {
    const activeText = status ? (SOURCE_LABELS[status.activeSource] || status.activeSource) : 'Memuat...';
    const badgeCls = status?.activeSource && status.activeSource !== 'BELUM_DIATUR' ? 'tag-ok' : 'tag-warn';

    dlg.innerHTML = `
      <div class="carbon-dialog-head">
        <h1 id="ai-key-dlg-title">Pengaturan Gemini API Key</h1>
        <button type="button" id="ai-dlg-close" class="btn btn-ghost btn-sm" aria-label="Tutup">${iconSvg('close')}</button>
      </div>
      <div class="carbon-dialog-body">
        <div id="ai-dlg-banner" aria-live="polite">${bannerHtml}</div>

        <div class="panel" style="margin-bottom:16px;padding:12px 14px;">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
            <div>
              <div style="font-size:0.75rem;color:var(--ink-muted);">Status Layanan AI Saat Ini</div>
              <div style="font-weight:600;margin-top:2px;">
                <span class="tag ${badgeCls}">${escapeHtml(activeText)}</span>
              </div>
            </div>
            <button type="button" id="ai-btn-test" class="btn btn-tertiary btn-sm" ${!status || status.activeSource === 'BELUM_DIATUR' ? 'disabled' : ''}>
              Tes Koneksi Gemini
            </button>
          </div>
          <p style="font-size:0.75rem;color:var(--ink-muted);margin:8px 0 0;">
            Prioritas otomatis: Kunci Pribadi Guru &rarr; Kunci Bersama Sekolah &rarr; Server Vercel. Kunci disimpan terenkripsi AES-256 di database dan tidak pernah ditampilkan ulang.
            Dapatkan kunci gratis di <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener noreferrer">Google AI Studio</a>.
          </p>
        </div>

        <div class="field" style="margin-bottom:16px;">
          <label for="ai-input-personal">API Key Gemini Pribadi (Khusus Akun Anda)</label>
          <span class="field-hint">
            Status: ${status?.hasPersonalKey ? `<strong>Tersimpan (${escapeHtml(status.personalHint)})</strong>` : 'Belum diisi (menggunakan kunci sekolah bila tersedia)'}
          </span>
          <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:6px;">
            <input type="password" id="ai-input-personal" autocomplete="off" spellcheck="false" placeholder="Tempel AIza... atau AQ.... untuk kunci pribadi" style="flex:1;min-width:200px;">
            <button type="button" id="ai-save-personal" class="btn btn-primary btn-sm">Simpan</button>
            ${status?.hasPersonalKey ? `<button type="button" id="ai-del-personal" class="btn btn-danger btn-sm">Hapus</button>` : ''}
          </div>
        </div>

        ${isAdmin ? `
          <div class="field" style="padding-top:14px;border-top:1px solid var(--hairline);">
            <label for="ai-input-school">API Key Gemini Bersama Sekolah (Khusus Operator / Admin)</label>
            <span class="field-hint">
              Status: ${status?.hasSchoolKey ? `<strong>Tersimpan (${escapeHtml(status.schoolHint)})</strong>` : 'Belum diisi'}. Dipakai otomatis oleh semua guru yang belum mengisi kunci pribadi.
            </span>
            <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:6px;">
              <input type="password" id="ai-input-school" autocomplete="off" spellcheck="false" placeholder="Tempel AIza... atau AQ.... untuk kunci sekolah" style="flex:1;min-width:200px;">
              <button type="button" id="ai-save-school" class="btn btn-primary btn-sm">Simpan Kunci Sekolah</button>
              ${status?.hasSchoolKey ? `<button type="button" id="ai-del-school" class="btn btn-danger btn-sm">Hapus</button>` : ''}
            </div>
          </div>
        ` : ''}
      </div>
      <div class="carbon-dialog-foot">
        <button type="button" id="ai-dlg-done" class="btn btn-ghost">Tutup</button>
      </div>
    `;

    dlg.querySelector('#ai-dlg-close')?.addEventListener('click', () => dlg.close());
    dlg.querySelector('#ai-dlg-done')?.addEventListener('click', () => dlg.close());

    const bindSave = (btnId, inputId, scope) => {
      dlg.querySelector(btnId)?.addEventListener('click', async (e) => {
        const val = dlg.querySelector(inputId)?.value?.trim() || '';
        if (!val) {
          render(`<div class="notice-banner is-error">Masukkan Gemini API Key terlebih dahulu.</div>`);
          return;
        }
        const btn = e.currentTarget;
        btn.disabled = true;
        btn.textContent = 'Menyimpan...';
        try {
          status = await callApi('saveAiKey', { scope, apiKey: val });
          onUpdated?.(status);
          render(`<div class="notice-banner is-success">Gemini API Key (${scope === 'school' ? 'Sekolah' : 'Pribadi'}) berhasil disimpan terenkripsi.</div>`);
        } catch (err) {
          render(`<div class="notice-banner is-error">${escapeHtml(err.message)}</div>`);
        }
      });
    };

    const bindDelete = (btnId, scope) => {
      dlg.querySelector(btnId)?.addEventListener('click', async (e) => {
        const btn = e.currentTarget;
        btn.disabled = true;
        try {
          status = await callApi('saveAiKey', { scope, apiKey: '' });
          onUpdated?.(status);
          render(`<div class="notice-banner is-success">Gemini API Key (${scope === 'school' ? 'Sekolah' : 'Pribadi'}) telah dihapus.</div>`);
        } catch (err) {
          render(`<div class="notice-banner is-error">${escapeHtml(err.message)}</div>`);
        }
      });
    };

    bindSave('#ai-save-personal', '#ai-input-personal', 'personal');
    bindDelete('#ai-del-personal', 'personal');
    if (isAdmin) {
      bindSave('#ai-save-school', '#ai-input-school', 'school');
      bindDelete('#ai-del-school', 'school');
    }

    dlg.querySelector('#ai-btn-test')?.addEventListener('click', async (e) => {
      const btn = e.currentTarget;
      btn.disabled = true;
      btn.textContent = 'Menguji...';
      try {
        const sess = getSession();
        const res = await fetch('/api/ai', {
          method: 'POST',
          mode: 'same-origin',
          cache: 'no-store',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'testAiKey', token: sess?.token || '' }),
          signal: AbortSignal.timeout(25000)
        });
        const json = await res.json();
        if (!json || json.ok !== true) throw new Error(json?.error || 'Koneksi Gemini gagal.');
        render(`<div class="notice-banner is-success">${escapeHtml(json.message || 'Koneksi Gemini AI aktif.')}</div>`);
      } catch (err) {
        render(`<div class="notice-banner is-error">${escapeHtml(err.message)}</div>`);
      }
    });
  };

  render();
  openModal(dlg);

  callApi('getAiKeyStatus')
    .then(res => { status = res; render(); })
    .catch(err => render(`<div class="notice-banner is-error">${escapeHtml(err.message)}</div>`));
}
