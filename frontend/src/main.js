import { callApi, getSession, prepareSession, clearSession, setOnUnauthorized, invalidateReadCache } from './lib/api.js';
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
import { setGlobalKopSurat } from './print/absenPrint.js';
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
import { renderTentangPage } from './pages/tentang.js';

const SIDEBAR_COLLAPSED_KEY = 'sd15bp_sidebar_collapsed';

const appRoot = document.getElementById('app');
initFormValidationSync();

const appState = {
  bootstrap: null,
  selectedKelas: '',
  activeSchoolTp: '2026/2027',
  viewTp: '',
  activeSchoolSemester: 'I',
  viewSemester: '',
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
      title: 'Ringkasan',
      dot: 'tone-blue',
      items: [
        { hash: '#dashboard', label: 'Dashboard', icon: 'dashboard' },
        { hash: '#roster', label: 'Roster Kelas', icon: 'roster' }
      ]
    },
    {
      title: 'Penilaian',
      dot: 'tone-mint',
      items: [
        { hash: '#penilaian', label: 'Nilai Harian & TP', icon: 'grade' },
        { hash: '#penilaian-pts', label: 'Nilai PTS', icon: 'grade' },
        { hash: '#penilaian-sas', label: 'Nilai SAS', icon: 'grade' },
        { hash: '#rapor-pts', label: 'Rapor PTS', icon: 'report' },
        { hash: '#erapor', label: 'Feeder e-Rapor', icon: 'erapor' },
        { hash: '#portofolio', label: 'Portofolio', icon: 'pelengkap' }
      ]
    },
    {
      title: 'Administrasi',
      dot: 'tone-amber',
      items: [
        { hash: '#absen', label: 'Absensi', icon: 'absen' },
        { hash: '#jurnal', label: 'Jurnal Mengajar', icon: 'jurnal' },
        { hash: '#administrasi', label: 'Administrasi Kelas', icon: 'folder' }
      ]
    }
  ];

  if (role === 'ADMIN') {
    groups.push({
      title: 'Sistem',
      dot: 'tone-neutral',
      items: [
        { hash: '#kalender', label: 'Kalender Pendidikan', icon: 'calendar' },
        { hash: '#operator', label: 'Panel Operator', icon: 'settings' },
        { hash: '#tentang', label: 'Tentang Aplikasi', icon: 'info' }
      ]
    });
  } else {
    groups.push({
      title: 'Bantuan',
      dot: 'tone-neutral',
      items: [
        { hash: '#tentang', label: 'Tentang Aplikasi', icon: 'info' }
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
  const schoolTp = String(cfg.tahun_pelajaran_sekolah || cfg.tahun_pelajaran || '2026/2027').trim();
  const schoolSem = String(cfg.semester_aktif_sekolah || cfg.semester_aktif || 'I').toUpperCase() === 'II' ? 'II' : 'I';
  appState.activeSchoolTp = schoolTp;
  appState.activeSchoolSemester = schoolSem;
  cfg.tahun_pelajaran_sekolah = schoolTp;
  cfg.semester_aktif_sekolah = schoolSem;
  if (!appState.viewTp) appState.viewTp = schoolTp;
  if (!appState.viewSemester) appState.viewSemester = schoolSem;
  const viewTp = appState.viewTp;
  const viewSem = appState.viewSemester;
  cfg.tahun_pelajaran = viewTp;
  cfg.semester_aktif = viewSem;
  const tpOptions = Array.from(new Set([
    schoolTp,
    ...(Array.isArray(bootstrap.tahunPelajaranList) ? bootstrap.tahunPelajaranList : [])
  ].filter(Boolean)));
  const isArchiveMode = viewTp !== schoolTp || viewSem !== schoolSem;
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
            <span class="topbar-brand-prefix">SI-PENA</span>
            <span class="topbar-brand-name">${escapeHtml(cfg.nama_sekolah || 'SDN 15 BUNGA PASANG')}</span>
          </a>
        </div>

        <div class="topbar-right">
          <div id="topbar-period-box" class="topbar-period-box ${isArchiveMode ? 'is-archive' : ''}">
            ${tpOptions.length > 1
              ? `<select id="topbar-tp-sel" class="topbar-sem-sel" aria-label="Pilih tahun pelajaran tampilan">
                  ${tpOptions.map(tpOpt => `<option value="${escapeHtml(tpOpt)}" ${viewTp === tpOpt ? 'selected' : ''}>TP ${escapeHtml(tpOpt)}${tpOpt === schoolTp ? ' (Aktif)' : ' (Arsip)'}</option>`).join('')}
                </select>`
              : `<span class="topbar-tp-text">TP ${escapeHtml(viewTp)}</span>`}
            <select id="topbar-sem-sel" class="topbar-sem-sel" aria-label="Pilih semester tampilan">
              <option value="I" ${viewSem === 'I' ? 'selected' : ''}>Sem. I${viewTp === schoolTp && schoolSem === 'I' ? ' (Aktif)' : ' (Arsip)'}</option>
              <option value="II" ${viewSem === 'II' ? 'selected' : ''}>Sem. II${viewTp === schoolTp && schoolSem === 'II' ? ' (Aktif)' : ' (Arsip)'}</option>
            </select>
          </div>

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
              <span>API Key AI</span>
            </button>
          </div>
        </nav>

        <div class="main-stage-wrap">
          <div id="archive-period-slot" aria-live="polite"></div>
          <main id="main-content" class="main-stage" tabindex="-1"></main>
        </div>
      </div>

      <footer class="app-footer">
        <div>${escapeHtml(cfg.nama_sekolah || 'SDN 15 BUNGA PASANG')} · NPSN <span class="mono">${escapeHtml(cfg.npsn || '10302160')}</span></div>
        <div>SI-PENA · Pendamping e-Rapor</div>
      </footer>

      <nav class="mobile-bottom-nav" aria-label="Navigasi Cepat Ponsel">
        <a href="#dashboard" class="mobile-bottom-item ${currentHash === '#dashboard' ? 'is-active' : ''}" ${currentHash === '#dashboard' ? 'aria-current="page"' : ''}>
          ${iconSvg('dashboard')}
          <span>Beranda</span>
        </a>
        <a href="#absen" class="mobile-bottom-item ${currentHash === '#absen' ? 'is-active' : ''}" ${currentHash === '#absen' ? 'aria-current="page"' : ''}>
          ${iconSvg('absen')}
          <span>Absensi</span>
        </a>
        <a href="#penilaian" class="mobile-bottom-item ${['#penilaian', '#penilaian-pts', '#penilaian-sas'].includes(currentHash) ? 'is-active' : ''}" ${['#penilaian', '#penilaian-pts', '#penilaian-sas'].includes(currentHash) ? 'aria-current="page"' : ''}>
          ${iconSvg('grade')}
          <span>Penilaian</span>
        </a>
        <a href="#administrasi" class="mobile-bottom-item ${currentHash === '#administrasi' ? 'is-active' : ''}" ${currentHash === '#administrasi' ? 'aria-current="page"' : ''}>
          ${iconSvg('folder')}
          <span>Perangkat</span>
        </a>
        <button type="button" id="btn-bottom-menu" class="mobile-bottom-item" aria-controls="mobile-nav-drawer" aria-expanded="false">
          ${iconSvg('menu')}
          <span>Menu</span>
        </button>
      </nav>
    </div>

    <dialog id="mobile-nav-drawer" class="mobile-drawer" closedby="any" aria-label="Menu Navigasi Aplikasi">
      <div class="mobile-drawer-head">
        <div>
          <strong style="font-size:0.875rem;display:block;">Menu Navigasi</strong>
          <span style="font-size:0.75rem;color:var(--ink-muted);">TP ${escapeHtml(cfg.tahun_pelajaran || '2026/2027')}</span>
        </div>
        <button type="button" id="btn-close-drawer" class="topbar-action-btn" aria-label="Tutup menu navigasi" autofocus>
          ${iconSvg('close')}
          <span>Tutup</span>
        </button>
      </div>
      <div class="drawer-period-bar">
        ${tpOptions.length > 1 ? `
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;width:100%;margin-bottom:6px;">
            <label for="drawer-tp-sel">Tahun Pelajaran</label>
            <select id="drawer-tp-sel">
              ${tpOptions.map(tpOpt => `<option value="${escapeHtml(tpOpt)}" ${viewTp === tpOpt ? 'selected' : ''}>${escapeHtml(tpOpt)}${tpOpt === schoolTp ? ' (Aktif)' : ' (Arsip)'}</option>`).join('')}
            </select>
          </div>
        ` : ''}
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;width:100%;">
          <label for="drawer-sem-sel">Tampilkan Semester</label>
          <select id="drawer-sem-sel">
            <option value="I" ${viewSem === 'I' ? 'selected' : ''}>Semester I${viewTp === schoolTp && schoolSem === 'I' ? ' (Aktif)' : ' (Arsip)'}</option>
            <option value="II" ${viewSem === 'II' ? 'selected' : ''}>Semester II${viewTp === schoolTp && schoolSem === 'II' ? ' (Aktif)' : ' (Arsip)'}</option>
          </select>
        </div>
      </div>
      <nav aria-label="Navigasi Ponsel" style="padding:12px 0;">
        ${navGroupsHtml}
        <div class="sidebar-user-card">
          <div class="sidebar-user-name">${escapeHtml(user.nama || '-')}</div>
          <div class="sidebar-user-role">${escapeHtml(formatRoleLabel(user.role))}</div>
          ${user.nip && user.nip !== '-' ? `<div class="sidebar-user-role mono">NIP: ${escapeHtml(user.nip)}</div>` : ''}
          <button type="button" class="btn btn-tertiary btn-sm btn-sidebar-ai-key" style="margin-top:10px;width:100%;justify-content:flex-start;">
            ${iconSvg('settings')}
            <span>API Key AI</span>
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
  const bottomMenuBtn = appRoot.querySelector('#btn-bottom-menu');
  const mobileDrawer = appRoot.querySelector('#mobile-nav-drawer');
  const closeDrawerBtn = appRoot.querySelector('#btn-close-drawer');
  let lastDrawerTrigger = mobileMenuBtn;

  const openMobileDrawer = (triggerBtn) => {
    lastDrawerTrigger = triggerBtn || mobileMenuBtn;
    mobileMenuBtn.setAttribute('aria-expanded', 'true');
    if (bottomMenuBtn) bottomMenuBtn.setAttribute('aria-expanded', 'true');
    openModal(mobileDrawer);
  };

  mobileMenuBtn.addEventListener('click', () => openMobileDrawer(mobileMenuBtn));
  if (bottomMenuBtn) {
    bottomMenuBtn.addEventListener('click', () => openMobileDrawer(bottomMenuBtn));
  }

  closeDrawerBtn.addEventListener('click', () => mobileDrawer.close());
  mobileDrawer.addEventListener('close', () => {
    mobileMenuBtn.setAttribute('aria-expanded', 'false');
    if (bottomMenuBtn) bottomMenuBtn.setAttribute('aria-expanded', 'false');
    if (lastDrawerTrigger && lastDrawerTrigger.isConnected) {
      lastDrawerTrigger.focus();
    }
  });
  mobileDrawer.querySelectorAll('a.nav-link').forEach((link) => {
    link.addEventListener('click', () => mobileDrawer.close());
  });

  const topbarTpSel = appRoot.querySelector('#topbar-tp-sel');
  const drawerTpSel = appRoot.querySelector('#drawer-tp-sel');
  const topbarSemSel = appRoot.querySelector('#topbar-sem-sel');
  const drawerSemSel = appRoot.querySelector('#drawer-sem-sel');
  const topbarPeriodBox = appRoot.querySelector('#topbar-period-box');
  const archiveSlot = appRoot.querySelector('#archive-period-slot');

  const renderArchiveBanner = () => {
    const activeTp = appState.activeSchoolTp || '2026/2027';
    const activeSem = appState.activeSchoolSemester || 'I';
    const currentTp = appState.viewTp || activeTp;
    const currentSem = appState.viewSemester || activeSem;
    const isArch = currentTp !== activeTp || currentSem !== activeSem;
    if (topbarPeriodBox) topbarPeriodBox.classList.toggle('is-archive', isArch);
    if (topbarTpSel) topbarTpSel.value = currentTp;
    if (drawerTpSel) drawerTpSel.value = currentTp;
    if (topbarSemSel) topbarSemSel.value = currentSem;
    if (drawerSemSel) drawerSemSel.value = currentSem;
    if (!archiveSlot) return;
    if (!isArch) {
      archiveSlot.innerHTML = '';
      return;
    }
    archiveSlot.innerHTML = `
      <div class="archive-period-banner">
        <div>
          <strong>Mode Arsip TP ${escapeHtml(currentTp)} Semester ${escapeHtml(currentSem)}</strong>
          <span>Periode aktif sekolah saat ini: TP ${escapeHtml(activeTp)} Semester ${escapeHtml(activeSem)}.</span>
        </div>
        <button type="button" id="btn-return-active-sem" class="btn btn-secondary btn-sm">
          Kembali ke Periode Aktif
        </button>
      </div>
    `;
    archiveSlot.querySelector('#btn-return-active-sem')?.addEventListener('click', () => {
      switchViewPeriod(activeTp, activeSem);
    });
  };

  const switchViewPeriod = (nextTpRaw, nextSemRaw) => {
    const nextTp = String(nextTpRaw || appState.activeSchoolTp || '2026/2027').trim();
    const nextSem = String(nextSemRaw || appState.activeSchoolSemester || 'I').toUpperCase() === 'II' ? 'II' : 'I';
    if (nextTp === appState.viewTp && nextSem === appState.viewSemester) return;
    appState.viewTp = nextTp;
    appState.viewSemester = nextSem;
    if (appState.bootstrap?.config) {
      appState.bootstrap.config.tahun_pelajaran = nextTp;
      appState.bootstrap.config.semester_aktif = nextSem;
    }
    invalidateReadCache();
    renderArchiveBanner();
    const activeHash = resolveValidHash(window.location.hash, user.role);
    mountPageContent(activeHash);
  };

  topbarTpSel?.addEventListener('change', (e) => switchViewPeriod(e.target.value, appState.viewSemester));
  drawerTpSel?.addEventListener('change', (e) => {
    switchViewPeriod(e.target.value, appState.viewSemester);
    mobileDrawer.close();
  });
  topbarSemSel?.addEventListener('change', (e) => switchViewPeriod(appState.viewTp, e.target.value));
  drawerSemSel?.addEventListener('change', (e) => {
    switchViewPeriod(appState.viewTp, e.target.value);
    mobileDrawer.close();
  });
  renderArchiveBanner();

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
    appState.viewTp = '';
    appState.viewSemester = '';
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
  if (h === '#tentang') return '#tentang';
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

  appRoot.querySelectorAll('.mobile-bottom-item[href]').forEach((a) => {
    const href = a.getAttribute('href');
    const active = href === activeHash ||
      (href === '#penilaian' && ['#penilaian', '#penilaian-pts', '#penilaian-sas'].includes(activeHash));
    a.classList.toggle('is-active', active);
    if (active) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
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
  } else if (targetHash === '#tentang') {
    document.title = 'Tentang Aplikasi & Panduan Guru | SDN 15 Bunga Pasang';
    renderTentangPage(mainEl, appState);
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
    <main id="main-content" class="boot-splash-stage">
      <div class="boot-splash-card" role="status" aria-busy="true" aria-live="polite">
        <div class="boot-splash-head">
          <div class="school-monogram" aria-hidden="true">SD15</div>
          <div>
            <div class="boot-splash-title">SI-PENA</div>
            <div class="boot-splash-sub">SDN 15 Bunga Pasang</div>
          </div>
        </div>
        <div class="boot-progress-track" aria-hidden="true">
          <div class="boot-progress-bar"></div>
        </div>
        <div class="boot-splash-hint">Menyiapkan ruang kerja...</div>
        <div class="boot-splash-credit">
          Aplikasi ini dikembangkan oleh:<br>
          <strong>Abdul Malik Akbar, S.Kom</strong>
        </div>
      </div>
    </main>
  `;

  try {
    const data = await callApi('getBootstrap');
    appState.bootstrap = data;
    setGlobalKopSurat(data?.config?.kop_surat_data_url || '');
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
