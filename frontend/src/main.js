import { callApi, getSession, prepareSession, clearSession, setOnUnauthorized } from './lib/api.js';
import {
  escapeHtml,
  initFormValidationSync,
  toggleColorScheme,
  getRenderedScheme,
  openModal,
  iconSvg,
  formatRoleLabel
} from './lib/ui.js';
import { openAiSettingsModal } from './lib/aiSettingsModal.js';
import { renderLoginPage } from './pages/login.js';
import { renderDashboardPage } from './pages/dashboard.js';
import { renderRosterPage } from './pages/roster.js';
import { renderKalenderPage } from './pages/kalender.js';
import { renderOperatorPage } from './pages/operator.js';
import { renderAbsenPage } from './pages/absen.js';
import { renderJurnalPage } from './pages/jurnal.js';
import { renderPenilaianPage } from './pages/penilaian.js';
import { renderRaporPtsPage } from './pages/raporPts.js';
import { renderEraporPage } from './pages/erapor.js';
import { renderPortofolioPage } from './pages/portofolio.js';
import { renderAdministrasiPage } from './pages/administrasi.js';

const SIDEBAR_COLLAPSED_KEY = 'sd15bp_sidebar_collapsed';

const appRoot = document.getElementById('app');
initFormValidationSync();

const appState = {
  bootstrap: null,
  selectedKelas: '',
  sidebarCollapsed: localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === '1',
  navigate(hash) {
    if (window.location.hash === hash) {
      routeCurrentPage();
    } else {
      window.location.hash = hash;
    }
  },
  async refreshBootstrap() {
    await bootAuthenticatedApp();
  }
};

function getNavGroups(role) {
  const groups = [
    {
      title: 'Ringkasan & Data',
      dot: 'tone-blue',
      items: [
        { hash: '#dashboard', label: 'Dashboard Progres', icon: 'dashboard' },
        { hash: '#roster', label: 'Roster Rekonsiliasi Kelas', icon: 'roster' }
      ]
    },
    {
      title: 'Penilaian & e-Rapor',
      dot: 'tone-mint',
      items: [
        { hash: '#penilaian', label: 'Nilai Harian, TP & Formatif', icon: 'grade' },
        { hash: '#penilaian-pts', label: 'Input Nilai PTS (Mid)', icon: 'grade' },
        { hash: '#penilaian-sas', label: 'Input Nilai SAS (Semester)', icon: 'grade' },
        { hash: '#rapor-pts', label: 'Leger & Cetak Rapor PTS', icon: 'report' },
        { hash: '#erapor', label: 'Feeder Excel e-Rapor', icon: 'erapor' },
        { hash: '#portofolio', label: 'Portofolio Karya Siswa', icon: 'pelengkap' }
      ]
    },
    {
      title: 'Kehadiran & Administrasi',
      dot: 'tone-amber',
      items: [
        { hash: '#absen', label: 'Absensi & Cetak Daftar Hadir', icon: 'absen' },
        { hash: '#jurnal', label: 'Jurnal Harian Mengajar', icon: 'jurnal' },
        { hash: '#administrasi', label: 'Rak Administrasi & Kelas', icon: 'folder' }
      ]
    }
  ];

  if (role === 'ADMIN') {
    groups.push({
      title: 'Administrasi Sistem',
      dot: 'tone-neutral',
      items: [
        { hash: '#kalender', label: 'Kalender Pendidikan (6 Hari)', icon: 'calendar' },
        { hash: '#operator', label: 'Panel Operator Sekolah', icon: 'settings' }
      ]
    });
  }
  return groups;
}

function renderNavListHtml(items, currentHash) {
  return `
    <ul class="nav-list">
      ${items.map(item => `
        <li>
          <a
            href="${item.hash}"
            class="nav-link"
            ${currentHash === item.hash ? 'aria-current="page"' : ''}
            title="${escapeHtml(item.label)}"
          >
            ${iconSvg(item.icon)}
            <span class="nav-item-text">${escapeHtml(item.label)}</span>
          </a>
        </li>
      `).join('')}
    </ul>
  `;
}

function renderShellAndMount() {
  const { bootstrap } = appState;
  const user = bootstrap.user || {};
  const cfg = bootstrap.config || {};
  const currentHash = resolveValidHash(window.location.hash, user.role);
  const navGroups = getNavGroups(user.role);
  const navGroupsHtml = navGroups.map(g => `
    <div class="nav-group">
      <div class="nav-group-label"><span class="sf-air-dot ${g.dot || 'tone-neutral'}" aria-hidden="true"></span>${escapeHtml(g.title)}</div>
      ${renderNavListHtml(g.items, currentHash)}
    </div>
  `).join('');
  const scheme = getRenderedScheme();

  appRoot.innerHTML = `
    <div class="app-frame">
      <header class="topbar">
        <div class="topbar-left">
          <button
            type="button"
            id="btn-mobile-menu"
            class="topbar-trigger topbar-mobile-btn"
            aria-expanded="false"
            aria-controls="mobile-nav-drawer"
          >
            ${iconSvg('menu')}
            <span>Menu</span>
          </button>

          <button
            type="button"
            id="btn-collapse-rail"
            class="topbar-trigger topbar-desktop-collapse"
            aria-expanded="${appState.sidebarCollapsed ? 'false' : 'true'}"
            aria-label="${appState.sidebarCollapsed ? 'Bentangkan bilah navigasi' : 'Lipat bilah navigasi'}"
            title="${appState.sidebarCollapsed ? 'Bentangkan navigasi' : 'Lipat navigasi'}"
          >
            ${iconSvg(appState.sidebarCollapsed ? 'expand' : 'collapse')}
          </button>

          <a href="#dashboard" class="topbar-brand">
            <span class="topbar-brand-prefix">Penilaian &amp; Administrasi</span>
            <span class="topbar-brand-name">${escapeHtml(cfg.nama_sekolah || 'SDN 15 BUNGA PASANG')}</span>
          </a>
        </div>

        <div class="topbar-right">
          <span class="topbar-meta-pill">
            TP ${escapeHtml(cfg.tahun_pelajaran || '2026/2027')} | Sem. ${escapeHtml(cfg.semester_aktif || 'I')} | 6 Hari
          </span>

          <button
            type="button"
            id="btn-theme-toggle"
            class="topbar-action-btn"
            aria-label="Ganti tema warna"
          >
            ${iconSvg('theme')}
            <span id="topbar-theme-text">${scheme === 'dark' ? 'Terang' : 'Gelap'}</span>
          </button>

          <button
            type="button"
            id="btn-logout"
            class="topbar-action-btn"
            aria-label="Keluar dari akun"
            title="Keluar"
          >
            ${iconSvg('logout')}
            <span>Keluar</span>
          </button>
        </div>
      </header>

      <div id="workspace-grid" class="workspace-grid ${appState.sidebarCollapsed ? 'is-collapsed' : ''}">
        <nav class="sidebar-rail" aria-label="Navigasi Utama">
          <div>${navGroupsHtml}</div>

          <div class="sidebar-user-card">
            <div class="sidebar-user-name">${escapeHtml(user.nama || '-')}</div>
            <div class="sidebar-user-role">${escapeHtml(formatRoleLabel(user.role))}</div>
            ${user.nip && user.nip !== '-' ? `<div class="sidebar-user-role mono">NIP: ${escapeHtml(user.nip)}</div>` : ''}
            <button type="button" class="btn btn-tertiary btn-sm btn-sidebar-ai-key" style="margin-top:10px;width:100%;justify-content:flex-start;">
              ${iconSvg('settings')}
              <span>Pengaturan API Key AI</span>
            </button>
          </div>
        </nav>

        <main id="main-content" class="main-stage" tabindex="-1"></main>
      </div>

      <footer class="app-footer">
        <div>${escapeHtml(cfg.nama_sekolah || 'SDN 15 BUNGA PASANG')} | ${escapeHtml(cfg.alamat_sekolah || 'JL. BUNGA PASANG I')} | NPSN <span class="mono">${escapeHtml(cfg.npsn || '10302160')}</span></div>
        <div>Pendamping Nilai Harian, Rapor PTS, &amp; Feeder e-Rapor Kemendikdasmen</div>
      </footer>
    </div>

    <dialog id="mobile-nav-drawer" class="mobile-drawer" closedby="any" aria-label="Menu Navigasi Aplikasi">
      <div class="mobile-drawer-head">
        <strong style="font-size:0.875rem;">Menu Navigasi</strong>
        <button type="button" id="btn-close-drawer" class="topbar-action-btn" aria-label="Tutup menu navigasi" autofocus>
          ${iconSvg('close')}
          <span>Tutup</span>
        </button>
      </div>
      <nav aria-label="Navigasi Ponsel" style="padding:12px 0;">
        ${navGroupsHtml}
        <div class="sidebar-user-card">
          <div class="sidebar-user-name">${escapeHtml(user.nama || '-')}</div>
          <div class="sidebar-user-role">${escapeHtml(formatRoleLabel(user.role))}</div>
          ${user.nip && user.nip !== '-' ? `<div class="sidebar-user-role mono">NIP: ${escapeHtml(user.nip)}</div>` : ''}
          <button type="button" class="btn btn-tertiary btn-sm btn-sidebar-ai-key" style="margin-top:10px;width:100%;justify-content:flex-start;">
            ${iconSvg('settings')}
            <span>Pengaturan API Key AI</span>
          </button>
        </div>
      </nav>
    </dialog>
  `;

  const collapseBtn = appRoot.querySelector('#btn-collapse-rail');
  const workspaceGrid = appRoot.querySelector('#workspace-grid');
  collapseBtn.addEventListener('click', () => {
    appState.sidebarCollapsed = !appState.sidebarCollapsed;
    localStorage.setItem(SIDEBAR_COLLAPSED_KEY, appState.sidebarCollapsed ? '1' : '0');
    workspaceGrid.classList.toggle('is-collapsed', appState.sidebarCollapsed);
    collapseBtn.setAttribute('aria-expanded', appState.sidebarCollapsed ? 'false' : 'true');
    collapseBtn.setAttribute(
      'aria-label',
      appState.sidebarCollapsed ? 'Bentangkan bilah navigasi' : 'Lipat bilah navigasi'
    );
    collapseBtn.innerHTML = iconSvg(appState.sidebarCollapsed ? 'expand' : 'collapse');
  });

  const mobileMenuBtn = appRoot.querySelector('#btn-mobile-menu');
  const mobileDrawer = appRoot.querySelector('#mobile-nav-drawer');
  const closeDrawerBtn = appRoot.querySelector('#btn-close-drawer');

  mobileMenuBtn.addEventListener('click', () => {
    mobileMenuBtn.setAttribute('aria-expanded', 'true');
    openModal(mobileDrawer);
  });

  closeDrawerBtn.addEventListener('click', () => mobileDrawer.close());
  mobileDrawer.addEventListener('close', () => {
    mobileMenuBtn.setAttribute('aria-expanded', 'false');
  });
  mobileDrawer.querySelectorAll('a.nav-link').forEach((link) => {
    link.addEventListener('click', () => mobileDrawer.close());
  });

  appRoot.querySelectorAll('.btn-sidebar-ai-key').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (mobileDrawer.open) mobileDrawer.close();
      openAiSettingsModal({ user });
    });
  });

  const themeBtn = appRoot.querySelector('#btn-theme-toggle');
  const themeText = appRoot.querySelector('#topbar-theme-text');
  themeBtn.addEventListener('click', () => {
    const next = toggleColorScheme();
    themeText.textContent = next === 'dark' ? 'Terang' : 'Gelap';
  });

  appRoot.querySelector('#btn-logout').addEventListener('click', async () => {
    try {
      await callApi('logout');
    } catch (_) {
      // Sesi lokal tetap dihapus meskipun jaringan terputus
    }
    clearSession();
    appState.bootstrap = null;
    mountLogin('');
  });

  mountPageContent(currentHash);
}

function resolveValidHash(rawHash, role) {
  const h = String(rawHash || '#dashboard').trim();
  if (h === '#operator' && role === 'ADMIN') return '#operator';
  if (h === '#penilaian') return '#penilaian';
  if (h === '#penilaian-pts') return '#penilaian-pts';
  if (h === '#penilaian-sas') return '#penilaian-sas';
  if (h === '#rapor-pts') return '#rapor-pts';
  if (h === '#erapor') return '#erapor';
  if (h === '#portofolio') return '#portofolio';
  if (h === '#administrasi') return '#administrasi';
  if (h === '#absen') return '#absen';
  if (h === '#jurnal') return '#jurnal';
  if (h === '#roster') return '#roster';
  if (h === '#kalender' && role === 'ADMIN') return '#kalender';
  return '#dashboard';
}

function updateActiveNavIndicators(activeHash) {
  appRoot.querySelectorAll('a.nav-link').forEach((a) => {
    if (a.getAttribute('href') === activeHash) {
      a.setAttribute('aria-current', 'page');
    } else {
      a.removeAttribute('aria-current');
    }
  });
}

function mountPageContent(targetHash) {
  const mainEl = document.getElementById('main-content');
  if (!mainEl || !appState.bootstrap) return;

  updateActiveNavIndicators(targetHash);

  const isPenilaianRoute =
    targetHash === '#penilaian' ||
    targetHash === '#penilaian-pts' ||
    targetHash === '#penilaian-sas';

  if (isPenilaianRoute) {
    const initialTab = targetHash === '#penilaian-pts'
      ? 'pts'
      : (targetHash === '#penilaian-sas' ? 'sas' : 'sumatif');

    document.title = targetHash === '#penilaian-pts'
      ? 'Input Nilai PTS | SDN 15 Bunga Pasang'
      : (targetHash === '#penilaian-sas'
        ? 'Input Nilai SAS | SDN 15 Bunga Pasang'
        : 'Nilai Harian, TP & Formatif | SDN 15 Bunga Pasang');

    if (mainEl.dataset.mountedView === 'penilaian' && typeof mainEl.__switchPenilaianTab === 'function') {
      mainEl.__switchPenilaianTab(initialTab);
      return;
    }

    mainEl.dataset.mountedView = 'penilaian';
    renderPenilaianPage(mainEl, appState, initialTab, (tabId) => {
      const syncedHash = tabId === 'pts'
        ? '#penilaian-pts'
        : (tabId === 'sas' ? '#penilaian-sas' : '#penilaian');
      if (window.location.hash !== syncedHash) {
        window.history.replaceState(null, '', syncedHash);
      }
      updateActiveNavIndicators(syncedHash);
      document.title = syncedHash === '#penilaian-pts'
        ? 'Input Nilai PTS | SDN 15 Bunga Pasang'
        : (syncedHash === '#penilaian-sas'
          ? 'Input Nilai SAS | SDN 15 Bunga Pasang'
          : 'Nilai Harian, TP & Formatif | SDN 15 Bunga Pasang');
    });
    return;
  }

  delete mainEl.__switchPenilaianTab;
  mainEl.dataset.mountedView = targetHash;

  if (targetHash === '#rapor-pts') {
    document.title = 'Leger & Rapor PTS | SDN 15 Bunga Pasang';
    renderRaporPtsPage(mainEl, appState);
  } else if (targetHash === '#erapor') {
    document.title = 'Feeder Excel e-Rapor | SDN 15 Bunga Pasang';
    renderEraporPage(mainEl, appState);
  } else if (targetHash === '#portofolio') {
    document.title = 'Portofolio Karya Siswa | SDN 15 Bunga Pasang';
    renderPortofolioPage(mainEl, appState);
  } else if (targetHash === '#administrasi') {
    document.title = 'Rak Administrasi | SDN 15 Bunga Pasang';
    renderAdministrasiPage(mainEl, appState);
  } else if (targetHash === '#absen') {
    document.title = 'Absensi Digital | SDN 15 Bunga Pasang';
    renderAbsenPage(mainEl, appState);
  } else if (targetHash === '#jurnal') {
    document.title = 'Jurnal Mengajar | SDN 15 Bunga Pasang';
    renderJurnalPage(mainEl, appState);
  } else if (targetHash === '#roster') {
    document.title = 'Roster Kelas | SDN 15 Bunga Pasang';
    renderRosterPage(mainEl, appState);
  } else if (targetHash === '#kalender') {
    document.title = 'Kalender 6 Hari | SDN 15 Bunga Pasang';
    renderKalenderPage(mainEl, appState);
  } else if (targetHash === '#operator') {
    document.title = 'Panel Operator | SDN 15 Bunga Pasang';
    renderOperatorPage(mainEl, appState);
  } else {
    document.title = 'Dashboard | SDN 15 Bunga Pasang';
    renderDashboardPage(mainEl, appState);
  }
}

function routeCurrentPage() {
  if (!appState.bootstrap) return;
  const validHash = resolveValidHash(window.location.hash, appState.bootstrap.user?.role);
  if (window.location.hash !== validHash) {
    window.history.replaceState(null, '', validHash);
  }
  mountPageContent(validHash);
}

function mountLogin(flashError = '') {
  document.title = 'Masuk | SDN 15 Bunga Pasang';
  renderLoginPage(appRoot, {
    flashError,
    onLoginSuccess: () => {
      bootAuthenticatedApp();
    }
  });
}

async function bootAuthenticatedApp() {
  const sess = getSession();
  if (!sess) {
    mountLogin('');
    return;
  }

  appRoot.innerHTML = `
    <main id="main-content" style="min-height:100svh;display:grid;place-items:center;padding:24px;">
      <div class="state-box" style="max-width:480px;width:100%;" aria-busy="true">
        <div class="state-box-title">Menyiapkan ruang kerja SDN 15 Bunga Pasang...</div>
        <p class="state-box-desc">Memuat konfigurasi sekolah, daftar kelas, metadata mata pelajaran, dan kalender 6 hari.</p>
      </div>
    </main>
  `;

  try {
    const data = await callApi('getBootstrap');
    appState.bootstrap = data;
    renderShellAndMount();
  } catch (err) {
    if (err.code === 'UNAUTHORIZED') {
      clearSession();
      mountLogin('Sesi Anda telah berakhir. Silakan masuk kembali.');
      return;
    }
    appRoot.innerHTML = `
      <main id="main-content" style="min-height:100svh;display:grid;place-items:center;padding:24px;">
        <div class="state-box" style="max-width:520px;width:100%;">
          <div class="state-box-title" style="color:var(--status-err-fg);">Gagal memuat data awal dari server</div>
          <p class="state-box-desc">${escapeHtml(err.message)}</p>
          <div style="display:flex;gap:8px;margin-top:8px;">
            <button type="button" id="boot-retry-btn" class="btn btn-primary">Coba Lagi</button>
            <button type="button" id="boot-logout-btn" class="btn btn-ghost">Kembali ke Login</button>
          </div>
        </div>
      </main>
    `;
    document.getElementById('boot-retry-btn')?.addEventListener('click', bootAuthenticatedApp);
    document.getElementById('boot-logout-btn')?.addEventListener('click', () => {
      clearSession();
      mountLogin('');
    });
  }
}

setOnUnauthorized((msg) => {
  appState.bootstrap = null;
  mountLogin(msg || 'Sesi telah berakhir.');
});

window.addEventListener('hashchange', routeCurrentPage);

const sessionNotice = prepareSession();
if (sessionNotice) mountLogin(sessionNotice);
else bootAuthenticatedApp();
