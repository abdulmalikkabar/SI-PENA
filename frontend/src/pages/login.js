import {
  callApi,
  setSession,
  getGasUrl,
  getOverrideGasUrl,
  setOverrideGasUrl,
  testGasConnection
} from '../lib/api.js';
import {
  escapeHtml,
  toggleColorScheme,
  getRenderedScheme,
  openModal,
  iconSvg,
  announcePolite
} from '../lib/ui.js';

export function renderLoginPage(rootEl, { onLoginSuccess, flashError = '' }) {
  const currentScheme = getRenderedScheme();

  rootEl.innerHTML = `
    <div class="login-shell">
      <section class="login-brand-panel" aria-label="Identitas Sekolah">
        <div>
          <div class="school-mark">
            <div class="school-monogram" aria-hidden="true">SD15</div>
            <div>
              <div style="font-weight:600;color:#ffffff;font-size:0.9375rem;">SDN 15 BUNGA PASANG</div>
              <div style="font-size:0.75rem;color:#c6c6c6;">JL. BUNGA PASANG I</div>
            </div>
          </div>

          <h1 class="login-brand-title">Sistem Penilaian &amp; Administrasi Kelas</h1>
          <p class="login-brand-desc">
            Aplikasi pengolahan nilai harian, cetak Rapor PTS, daftar hadir 6 hari sekolah,
            serta persiapan berkas impor nilai e-Rapor Kemendikdasmen.
          </p>

          <ul class="login-spec-list">
            <li><span>NPSN</span><strong class="mono">10302160</strong></li>
            <li><span>Skema Hari Belajar</span><strong>6 Hari (Senin s.d. Sabtu)</strong></li>
            <li><span>Basis Data</span><strong>SISFO SDN 15 Bunga Pasang</strong></li>
          </ul>
        </div>

        <div style="padding-top:24px;font-size:0.75rem;color:#a8a8a8;">
          Akses dibatasi sesuai peran pada data kepegawaian sekolah (Operator, Kepala Sekolah, Wali Kelas, dan Guru Mata Pelajaran).
        </div>
      </section>

      <main id="main-content" class="login-form-stage">
        <div style="display:flex;justify-content:flex-end;gap:8px;flex-wrap:wrap;margin-bottom:20px;">
          <button type="button" id="login-server-btn" class="btn btn-ghost btn-sm">
            ${iconSvg('settings')}
            <span>Pengaturan Server</span>
          </button>
          <button type="button" id="login-theme-btn" class="btn btn-ghost btn-sm">
            ${iconSvg('theme')}
            <span id="login-theme-label">${currentScheme === 'dark' ? 'Mode Terang' : 'Mode Gelap'}</span>
          </button>
        </div>

        <div class="login-form-header">
          <h2>Masuk ke Aplikasi</h2>
          <p>Gunakan akun Operator atau NIP/ID GTK beserta PIN yang telah diaktifkan.</p>
        </div>

        <div id="login-alert-slot" aria-live="polite">
          ${flashError ? `
            <div class="notice-banner is-error" role="alert">
              <div><strong>Sesi berakhir:</strong> ${escapeHtml(flashError)}</div>
            </div>
          ` : ''}
        </div>

        <form id="login-form" class="login-form" novalidate>
          <div class="field">
            <label for="login-username">Username Operator atau NIP / ID GTK</label>
            <span id="login-username-hint" class="field-hint">Guru dapat mengetik NIP dengan atau tanpa spasi.</span>
            <input
              type="text"
              id="login-username"
              name="username"
              autocomplete="username"
              spellcheck="false"
              autocapitalize="off"
              autocorrect="off"
              enterkeyhint="next"
              required
              aria-describedby="login-username-hint"
              data-error="login-username-err"
              placeholder="Contoh: 198601012010011001"
            >
            <div id="login-username-err" class="error-msg">Masukkan Username Operator atau NIP/ID GTK Anda.</div>
          </div>

          <div class="field">
            <label for="login-password">Kata Sandi atau PIN</label>
            <div class="input-group-pass">
              <input
                type="password"
                id="login-password"
                name="password"
                autocomplete="current-password"
                enterkeyhint="done"
                required
                minlength="3"
                data-error="login-password-err"
                placeholder="Masukkan kata sandi atau PIN"
              >
              <button
                type="button"
                id="toggle-pass-btn"
                class="btn-toggle-pass"
                aria-pressed="false"
                aria-controls="login-password"
              >
                Tampilkan
              </button>
            </div>
            <div id="login-password-err" class="error-msg">Masukkan kata sandi atau PIN (minimal 3 karakter).</div>
          </div>

          <button type="submit" id="login-submit-btn" class="btn btn-primary btn-lg" style="width:100%;justify-content:space-between;">
            <span id="login-submit-text">Masuk ke Ruang Kerja</span>
            <span aria-hidden="true" class="mono">-&gt;</span>
          </button>
        </form>

        <div class="login-help-box">
          <strong>Panduan Akses:</strong>
          <ul style="margin:8px 0 0;padding-left:18px;display:flex;flex-direction:column;gap:4px;">
            <li><strong>Operator / Admin:</strong> masuk memakai akun pada tab <code>User</code> spreadsheet SISFO.</li>
            <li><strong>Guru, Wali Kelas, &amp; Kepala Sekolah:</strong> masuk memakai NIP (atau ID GTK bagi guru non-NIP) dan PIN yang diatur Operator pada menu Panel Operator.</li>
          </ul>
        </div>
      </main>
    </div>

    <dialog id="server-url-dialog" class="carbon-dialog" closedby="any" aria-labelledby="srv-dialog-title">
      <div class="carbon-dialog-head">
        <h1 id="srv-dialog-title">Pengaturan URL Web App Google Apps Script</h1>
        <button type="button" id="srv-close-x" class="btn btn-ghost btn-sm" aria-label="Tutup dialog">${iconSvg('close')}</button>
      </div>
      <form id="server-url-form" novalidate>
        <div class="carbon-dialog-body">
          <div id="srv-test-status" aria-live="polite"></div>
          <div class="field">
            <label for="srv-url-input">URL Web App (/exec)</label>
            <span class="field-hint">
              Salin dari Editor Google Apps Script melalui menu Deploy &gt; New deployment &gt; Web app (Execute as: Me, Who has access: Anyone).
            </span>
            <input
              type="text"
              id="srv-url-input"
              spellcheck="false"
              value="${escapeHtml(getGasUrl())}"
              placeholder="https://script.google.com/macros/s/.../exec"
            >
          </div>
        </div>
        <div class="carbon-dialog-foot">
          <button type="button" id="srv-reset-btn" class="btn btn-ghost" style="margin-right:auto;">Gunakan Bawaan .env</button>
          <button type="button" id="srv-test-btn" class="btn btn-tertiary">Tes Koneksi</button>
          <button type="submit" class="btn btn-primary">Simpan URL</button>
        </div>
      </form>
    </dialog>
  `;

  const themeBtn = rootEl.querySelector('#login-theme-btn');
  const themeLabel = rootEl.querySelector('#login-theme-label');
  themeBtn.addEventListener('click', () => {
    const next = toggleColorScheme();
    themeLabel.textContent = next === 'dark' ? 'Mode Terang' : 'Mode Gelap';
  });

  const srvDialog = rootEl.querySelector('#server-url-dialog');
  const srvInput = rootEl.querySelector('#srv-url-input');
  const srvStatus = rootEl.querySelector('#srv-test-status');

  rootEl.querySelector('#login-server-btn').addEventListener('click', () => {
    srvInput.value = getGasUrl();
    const hasOverride = Boolean(getOverrideGasUrl());
    srvStatus.innerHTML = hasOverride
      ? `<div class="notice-banner">Menggunakan URL kustom yang disimpan pada peramban ini.</div>`
      : '';
    openModal(srvDialog);
  });

  rootEl.querySelector('#srv-close-x').addEventListener('click', () => srvDialog.close());

  rootEl.querySelector('#srv-reset-btn').addEventListener('click', () => {
    const envUrl = setOverrideGasUrl('');
    srvInput.value = envUrl;
    srvStatus.innerHTML = `<div class="notice-banner is-success">Kembali memakai URL dari berkas .env.</div>`;
  });

  rootEl.querySelector('#srv-test-btn').addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    btn.textContent = 'Menguji...';
    srvStatus.innerHTML = '';
    try {
      const info = await testGasConnection(srvInput.value.trim());
      srvStatus.innerHTML = `
        <div class="notice-banner is-success">
          <div><strong>Terhubung:</strong> ${escapeHtml(info.service)} (Waktu server: ${escapeHtml(info.serverTimeWib || '-')})</div>
        </div>
      `;
    } catch (err) {
      srvStatus.innerHTML = `<div class="notice-banner is-error">${escapeHtml(err.message)}</div>`;
    } finally {
      btn.disabled = false;
      btn.textContent = 'Tes Koneksi';
    }
  });

  rootEl.querySelector('#server-url-form').addEventListener('submit', (e) => {
    e.preventDefault();
    setOverrideGasUrl(srvInput.value.trim());
    srvDialog.close();
    announcePolite('URL Web App berhasil disimpan.');
  });

  const passInput = rootEl.querySelector('#login-password');
  const togglePassBtn = rootEl.querySelector('#toggle-pass-btn');
  togglePassBtn.addEventListener('click', () => {
    const showing = passInput.type === 'text';
    passInput.type = showing ? 'password' : 'text';
    togglePassBtn.setAttribute('aria-pressed', showing ? 'false' : 'true');
    togglePassBtn.textContent = showing ? 'Tampilkan' : 'Sembunyikan';
  });

  const form = rootEl.querySelector('#login-form');
  const userInput = rootEl.querySelector('#login-username');
  const submitBtn = rootEl.querySelector('#login-submit-btn');
  const submitText = rootEl.querySelector('#login-submit-text');
  const alertSlot = rootEl.querySelector('#login-alert-slot');

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    alertSlot.innerHTML = '';

    if (!form.checkValidity()) {
      [userInput, passInput].forEach((el) => {
        if (!el.validity.valid) {
          el.classList.add('user-invalid-fallback');
          el.setAttribute('aria-invalid', 'true');
        }
      });
      const firstInvalid = form.querySelector(':invalid');
      if (firstInvalid) firstInvalid.focus();
      return;
    }

    submitBtn.disabled = true;
    submitText.textContent = 'Memverifikasi akun...';

    try {
      const data = await callApi('login', {
        username: userInput.value.trim(),
        password: passInput.value
      }, { token: '' });

      setSession(data.token, data.user, data.gasUrl);
      announcePolite('Login berhasil sebagai ' + (data.user?.nama || 'pengguna'));
      onLoginSuccess(data);
    } catch (err) {
      alertSlot.innerHTML = `
        <div class="notice-banner is-error" role="alert">
          <div><strong>Gagal masuk:</strong> ${escapeHtml(err.message)}</div>
        </div>
      `;
      submitBtn.disabled = false;
      submitText.textContent = 'Masuk ke Ruang Kerja';
      passInput.focus();
    }
  });
}
