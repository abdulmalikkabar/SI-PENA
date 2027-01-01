/**
 * Utilitas antarmuka, sanitasi HTML, tema terang/gelap, dialog native, dan aksesibilitas formulir.
 */

const SCHEME_KEY = 'sd15_color_scheme';

export function escapeHtml(val) {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function getRenderedScheme() {
  const meta = document.querySelector('meta[name="color-scheme"]');
  const current = meta ? meta.content : 'light dark';
  if (current === 'dark' || current === 'light') return current;
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

export function toggleColorScheme() {
  const meta = document.querySelector('meta[name="color-scheme"]');
  if (!meta) return 'light';

  const rendered = getRenderedScheme();
  const target = rendered === 'dark' ? 'light' : 'dark';
  const osPref = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';

  try {
    if (target === osPref) {
      localStorage.removeItem(SCHEME_KEY);
      meta.content = 'light dark';
    } else {
      localStorage.setItem(SCHEME_KEY, target);
      meta.content = target;
    }
  } catch (_) {
    meta.content = target;
  }
  return target;
}

/**
 * Fallback light-dismiss pada <dialog closedby="any"> untuk browser yang belum mendukung closedBy.
 */
export function wireDialogLightDismiss(dialog) {
  if (!dialog || ('closedBy' in HTMLDialogElement.prototype)) return;
  if (dialog.dataset.lightDismissBound === '1') return;
  dialog.dataset.lightDismissBound = '1';

  let pressedOutside = false;
  const isOutside = (e) => {
    const r = dialog.getBoundingClientRect();
    return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
  };

  dialog.addEventListener('pointerdown', (e) => {
    pressedOutside = e.target === dialog && isOutside(e);
  });
  dialog.addEventListener('pointerup', (e) => {
    if (pressedOutside && e.target === dialog && isOutside(e)) {
      dialog.close();
    }
    pressedOutside = false;
  });
}

export function openModal(dialog) {
  if (!dialog) return;
  if (dialog.getAttribute('closedby') === 'any') {
    wireDialogLightDismiss(dialog);
  }
  if (!dialog.open) {
    dialog.showModal();
  }
}

export function announcePolite(message) {
  const region = document.getElementById('a11y-announcer');
  if (!region) return;
  region.textContent = '';
  window.setTimeout(() => {
    region.textContent = String(message || '');
  }, 120);
}

/**
 * Sinkronisasi ARIA untuk :user-invalid serta fallback WeakMap bila browser belum mendukung :user-invalid.
 */
export function initFormValidationSync() {
  if (document.body.dataset.validationSyncBound === '1') return;
  document.body.dataset.validationSyncBound = '1';

  const supportsUserInvalid = typeof CSS !== 'undefined' && CSS.supports && CSS.supports('selector(:user-invalid)');
  const dirtyMap = new WeakMap();

  const linkError = (el, shown) => {
    const errId = el.dataset ? el.dataset.error : '';
    if (!errId) return;
    const current = (el.getAttribute('aria-describedby') || '')
      .split(/\s+/)
      .filter(id => id && id !== errId);
    if (shown) current.push(errId);
    if (current.length > 0) el.setAttribute('aria-describedby', current.join(' '));
    else el.removeAttribute('aria-describedby');
  };

  const syncField = (el, forceFallbackCheck = false) => {
    if (!el || !el.matches || !el.matches('input, select, textarea')) return;
    let isInvalid = false;

    if (supportsUserInvalid) {
      isInvalid = el.matches(':user-invalid');
    } else if (forceFallbackCheck && el.validity) {
      isInvalid = !el.validity.valid;
      el.classList.toggle('user-invalid-fallback', isInvalid);
    }

    el.setAttribute('aria-invalid', isInvalid ? 'true' : 'false');
    linkError(el, isInvalid);
  };

  document.addEventListener('blur', (e) => {
    const el = e.target;
    if (!el || !el.matches || !el.matches('input, select, textarea')) return;
    const st = dirtyMap.get(el) || { touched: false };
    if (!supportsUserInvalid && st.touched) {
      syncField(el, true);
    } else {
      syncField(el);
    }
  }, true);

  document.addEventListener('input', (e) => {
    const el = e.target;
    if (!el || !el.matches || !el.matches('input, select, textarea')) return;
    dirtyMap.set(el, { touched: true });
    syncField(el, !supportsUserInvalid);
  });

  document.addEventListener('invalid', (e) => {
    const el = e.target;
    dirtyMap.set(el, { touched: true });
    syncField(el, true);
  }, true);
}

/**
 * Ikon SVG geometris 16x16 bergaya IBM Carbon (aria-hidden="true").
 */
export function iconSvg(name) {
  const paths = {
    menu: '<path d="M2 3.5h12v1.5H2zm0 4h12V9H2zm0 4h12v1.5H2z"/>',
    close: '<path d="M12.7 4.3 11.7 3.3 8 7 4.3 3.3 3.3 4.3 7 8l-3.7 3.7 1 1L8 9l3.7 3.7 1-1L9 8z"/>',
    dashboard: '<path d="M2 2h5v5H2zm7 0h5v5H9zM2 9h5v5H2zm7 0h5v5H9z"/>',
    roster: '<path d="M8 2a3 3 0 1 1 0 6 3 3 0 0 1 0-6zm-5 11c0-2.5 2.2-4 5-4s5 1.5 5 4v1H3z"/>',
    calendar: '<path d="M12 2h1v2h2v10H1V4h2V2h1v2h8V2zM2.5 7v5.5h11V7h-11z"/>',
    settings: '<path d="M7 1.5h2l.4 1.9 1.6.9 1.8-.6 1 1.7-1.4 1.3v1.6l1.4 1.3-1 1.7-1.8-.6-1.6.9L9 14.5H7l-.4-1.9-1.6-.9-1.8.6-1-1.7 1.4-1.3V7.7L2.2 6.4l1-1.7 1.8.6 1.6-.9zM8 6a2 2 0 1 0 0 4 2 2 0 0 0 0-4z"/>',
    refresh: '<path d="M8 2a6 6 0 0 1 5.2 3H11v1.5h4.5V2H14v1.9A7.4 7.4 0 0 0 8 1.5 6.5 6.5 0 1 0 14.5 8H13a5 5 0 1 1-5-6z"/>',
    theme: '<path d="M8 1.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zm0 11.5V3a5 5 0 0 1 0 10z"/>',
    logout: '<path d="M6 2H2v12h4v-1.5H3.5v-9H6V2zm4.8 2.8-1 1L11.9 8H6v1.5h5.9l-2.1 2.2 1 1L14.7 8z"/>',
    lock: '<path d="M11 6V4.5a3 3 0 0 0-6 0V6H3.5v8h9V6H11zm-4.5-1.5a1.5 1.5 0 0 1 3 0V6h-3V4.5z"/>',
    plus: '<path d="M8.75 3h-1.5v4.25H3v1.5h4.25V13h1.5V8.75H13v-1.5H8.75z"/>',
    collapse: '<path d="M10.3 3.3 5.6 8l4.7 4.7 1-1L7.7 8l3.6-3.7z"/>',
    expand: '<path d="M5.7 3.3 10.4 8l-4.7 4.7-1-1L8.3 8 4.7 4.3z"/>',
    absen: '<path d="M6.5 11.2 3.3 8l-1.1 1.1 4.3 4.3 7.3-7.3-1.1-1.1z"/>',
    jurnal: '<path d="M3 2h10v12H3V2zm1.5 1.5v9h7v-9h-7zM6 5h4v1.2H6V5zm0 2.5h4v1.2H6V7.5zm0 2.5h2.8v1.2H6V10z"/>',
    print: '<path d="M4 2h8v3h2.5v6.5H12V14H4v-2.5H1.5V5H4V2zm1.5 1.5V5h5V3.5h-5zm5 9v-3h-5v3h5z"/>',
    download: '<path d="M7.25 2h1.5v6.7l2.4-2.4 1.05 1.05L8 11.55 3.8 7.35 4.85 6.3l2.4 2.4V2zM2.5 12.5h11V14h-11v-1.5z"/>',
    grade: '<path d="M2 2h12v12H2V2zm1.5 1.5v9h9v-9h-9zM5 10.5h1.5v-3H5v3zm2.25 0h1.5v-5h-1.5v5zm2.25 0H11v-2H9.5v2z"/>',
    report: '<path d="M3 1.5h7.2L13.5 4.8V14.5H3V1.5zm1.5 1.5v10h7.5V5.5H9.5V3H4.5zm1.5 4h4v1.2H6V7zm0 2.3h5v1.2H6V9.3zm0 2.3h3.5v1.2H6v-1.2z"/>',
    erapor: '<path d="M2 2.5h12v11H2v-11zm1.5 1.5v8h9V4h-9zm2.2 2h4.6v1.3H5.7V6zm0 2.4h4.6v1.3H5.7V8.4z"/>',
    pelengkap: '<path d="M8 1.8 9.9 5.6l4.1.6-3 2.9.7 4.1L8 11.3l-3.7 1.9.7-4.1-3-2.9 4.1-.6L8 1.8z"/>',
    folder: '<path d="M1.5 3h5l1.5 1.5h6.5v8.5h-13V3zm1.5 1.5v7h10V6H7.4L5.9 4.5H3z"/>',
    copy: '<path d="M5 2h8v9H5V2zm1.5 1.5v6h5v-6h-5zM3 5h1v7.5h6.5V14H3V5z"/>',
    info: '<path d="M8 1.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zm0 11.5a5 5 0 1 1 0-10 5 5 0 0 1 0 10zm-.75-7.5h1.5V7h-1.5V5.5zm0 2.5h1.5v3.5h-1.5V8z"/>'
  };
  const inner = paths[name] || paths.dashboard;
  return `<svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true" focusable="false">${inner}</svg>`;
}

export function formatRoleLabel(role) {
  const map = {
    ADMIN: 'Operator / Admin',
    KEPSEK: 'Kepala Sekolah',
    WALI: 'Wali Kelas',
    GURU_MAPEL: 'Guru Mata Pelajaran'
  };
  return map[role] || role || '-';
}

/**
 * Dialog konfirmasi modern bergaya SISFO Corporate (<dialog class="carbon-dialog">).
 * Menggantikan window.confirm / window.prompt bawaan browser.
 */
export function showConfirmDialog({
  title = 'Konfirmasi',
  message = '',
  note = '',
  selectOptions = null,
  confirmText = 'Lanjutkan',
  secondaryText = '',
  cancelText = 'Batal',
  tone = 'primary'
} = {}) {
  return new Promise((resolve) => {
    const existing = document.getElementById('sipena-confirm-dialog');
    if (existing) {
      try { existing.close(); } catch {}
      existing.remove();
    }

    const dlg = document.createElement('dialog');
    dlg.id = 'sipena-confirm-dialog';
    dlg.className = 'carbon-dialog';
    dlg.setAttribute('closedby', 'any');
    dlg.setAttribute('aria-labelledby', 'sipena-cd-title');
    dlg.style.maxWidth = '480px';

    const confirmBtnClass = tone === 'danger' ? 'btn-danger' : 'btn-primary';
    const noteClass = tone === 'danger' ? 'is-error' : (tone === 'warning' ? 'is-warning' : 'is-info');

    const selectHtml = selectOptions && Array.isArray(selectOptions.options) && selectOptions.options.length > 0
      ? `
        <div class="field" style="margin-top:12px;">
          <label for="sipena-cd-select">${escapeHtml(selectOptions.label || 'Pilih')}</label>
          <select id="sipena-cd-select">
            ${selectOptions.options.map((opt) => {
              const val = typeof opt === 'string' ? opt : opt.value;
              const lbl = typeof opt === 'string' ? opt : opt.label;
              const sel = selectOptions.defaultValue !== undefined && String(val) === String(selectOptions.defaultValue);
              return `<option value="${escapeHtml(val)}" ${sel ? 'selected' : ''}>${escapeHtml(lbl)}</option>`;
            }).join('')}
          </select>
        </div>
      `
      : '';

    dlg.innerHTML = `
      <div class="carbon-dialog-head">
        <h1 id="sipena-cd-title">${escapeHtml(title)}</h1>
        <button type="button" class="btn btn-ghost btn-sm" id="sipena-cd-x" aria-label="Tutup dialog">${iconSvg('close')}</button>
      </div>
      <div class="carbon-dialog-body">
        <p style="margin:0;line-height:1.55;color:var(--ink-primary);font-size:0.9375rem;">${escapeHtml(message).replace(/\n/g, '<br>')}</p>
        ${selectHtml}
        ${note ? `<div class="notice-banner ${noteClass}" style="margin-top:12px;margin-bottom:0;"><div>${escapeHtml(note)}</div></div>` : ''}
      </div>
      <div class="carbon-dialog-foot" style="display:flex;flex-wrap:wrap;justify-content:flex-end;gap:8px;">
        <button type="button" class="btn btn-ghost" id="sipena-cd-cancel">${escapeHtml(cancelText)}</button>
        ${secondaryText ? `<button type="button" class="btn btn-secondary" id="sipena-cd-secondary">${escapeHtml(secondaryText)}</button>` : ''}
        <button type="button" class="btn ${confirmBtnClass}" id="sipena-cd-confirm">${escapeHtml(confirmText)}</button>
      </div>
    `;

    document.body.appendChild(dlg);

    let settled = false;
    const finish = (confirmed, action) => {
      if (settled) return;
      settled = true;
      const selEl = dlg.querySelector('#sipena-cd-select');
      const selectedValue = selEl ? selEl.value : '';
      if (dlg.open) dlg.close();
      dlg.remove();
      resolve({ confirmed, action, selectedValue });
    };

    dlg.querySelector('#sipena-cd-x')?.addEventListener('click', () => finish(false, 'cancel'));
    dlg.querySelector('#sipena-cd-cancel')?.addEventListener('click', () => finish(false, 'cancel'));
    dlg.querySelector('#sipena-cd-secondary')?.addEventListener('click', () => finish(true, 'secondary'));
    dlg.querySelector('#sipena-cd-confirm')?.addEventListener('click', () => finish(true, 'confirm'));
    dlg.addEventListener('close', () => finish(false, 'cancel'));

    openModal(dlg);
    dlg.querySelector('#sipena-cd-confirm')?.focus();
  });
}
