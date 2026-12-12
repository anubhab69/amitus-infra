// Real Estate & Construction Multi-Site Inventory Management System
// Minimalist Executive Dashboard, Dedicated Site Command Center Tab, Workforce Tracking & Shortcuts

const state = {
  settings: {
    businessName: "Amitus Construction",
    tagline: "Building Home Of Your Dream — Since 2001",
    ownerName: "Managing Director",
    phone: "098631 77877",
    email: "amitusinfra2014@gmail.com",
    address: "Water Supply Road, Shibnagar, Agartala, Tripura - 799001",
    directionsUrl: "https://www.google.com/maps/dir/Amitus+Infra,+Water+Supply+Rd,+Shibnagar,+Dhaleswar,+Agartala,+Tripura+799004/23.8298247,91.2917605/@23.8307982,91.2925526,455m/data=!3m2!1e3!4b1!4m8!4m7!1m5!1m1!1s0x3753f3d8c074ef9b:0x80169c98304c1552!2m2!1d91.2958744!2d23.8313774!1m0?entry=ttu&g_ep=EgoyMDI2MTExNy4wIKXMDSoASAFQAw%3D%3D",
    currencySymbol: "₹",
    currencyCode: "INR",
    darkMode: true
  },
  projects: [],
  inventory: [],
  transactions: [],
  employees: [],
  salaryPayments: [],
  auth: {
    isAuthenticated: false,
    role: null,
    user: null,
    employeeId: null,
    mode: 'hybrid'
  },
  lang: localStorage.getItem('amitus_lang') || 'en',
  flats: [],
  suppliers: [],
  vendorBills: [],
  attendance: [],
  sitePhotos: [],
  siteExpenses: [],
  cashFlowEntries: [],
  cashFlowSummary: {},
  cashFlowData: null,
  stockLedgerData: null,
  stockRegisterFrom: '',
  stockRegisterTo: '',
  stockRegisterDivision: 'all',
  cashFlowFilterType: 'all',
  expenseFilterType: 'all',
  cashFlowFrom: '',
  cashFlowTo: '',
  flatBookingProjectFilter: null,
  selectedHaziraDate: new Date().toISOString().slice(0, 10),
  haziraWageFilter: 'all',
  haziraGeoFilter: 'all',
  haziraSearchQuery: '',
  geoLocation: null,
  geoCapturing: false,
  geoError: null,
  activeEstimatorTab: "concrete",
  presets: [],
  stats: {},
  activeTab: 'home',
  selectedProjectId: 'all',
  filterDivision: 'all',
  filterCategory: 'all',
  filterStatus: 'all',
  searchQuery: '',
  siteSearchQuery: '',
  siteFilterCategory: 'all',
  theme: 'dark',
  presetFilterCategory: 'all',
  presetSearchQuery: '',
  workforceSiteFilter: 'all',
  workforceRoleFilter: 'all',
  workforceWageTypeFilter: 'all',
  workforceSearchQuery: '',
  payrollTypeFilter: 'all',
  payrollSearchQuery: ''
};

// Initialize app
document.addEventListener('DOMContentLoaded', () => {
  initTheme();
  setupKeyboardShortcuts();
  setupEventListeners();
  applyTranslations();
  loadData();
});

// Format currency
function formatCurrency(amount, withSymbol = true) {
  const sym = withSymbol ? (state.settings.currencySymbol || '₹') + ' ' : '';
  const num = Number(amount) || 0;
  return sym + num.toLocaleString('en-IN', { maximumFractionDigits: 2 });
}

// Compact currency (e.g. ₹14.5 L or ₹1.2 Cr)
function formatCompactCurrency(amount) {
  const num = Number(amount) || 0;
  const sym = state.settings.currencySymbol || '₹';
  if (num >= 10000000) {
    return `${sym} ${(num / 10000000).toFixed(2)} Cr`;
  }
  if (num >= 100000) {
    return `${sym} ${(num / 100000).toFixed(2)} L`;
  }
  return `${sym} ${num.toLocaleString('en-IN')}`;
}

// Format numbers
function formatQty(num) {
  return (Number(num) || 0).toLocaleString('en-IN');
}

// Format date
function formatDate(dateStr) {
  if (!dateStr) return 'N/A';
  try {
    const d = new Date(dateStr);
    return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
  } catch (e) {
    return dateStr;
  }
}

// Theme handling
function initTheme() {
  const saved = localStorage.getItem('theme_preference');
  if (saved) {
    state.theme = saved;
  } else {
    // Default to dark mode to match Amitus Construction's signature logo aesthetic
    state.theme = 'dark';
  }
  applyTheme();
}

function toggleTheme() {
  state.theme = state.theme === 'dark' ? 'light' : 'dark';
  localStorage.setItem('theme_preference', state.theme);
  applyTheme();
  showToast(`Switched to ${state.theme} mode`, 'info');
}

function applyTheme() {
  document.documentElement.setAttribute('data-theme', state.theme);
  const themeBtn = document.getElementById('theme-toggle-btn');
  if (themeBtn) {
    themeBtn.innerHTML = state.theme === 'dark' ? '☀️ Light' : '🌙 Dark';
  }
}

// Toast Notifications
function showToast(message, type = 'success') {
  const container = document.getElementById('toast-container');
  if (!container) return;

  const toast = document.createElement('div');
  toast.className = `toast toast-${type}`;
  toast.innerHTML = `
    <span>${message}</span>
    <button style="background:none;border:none;cursor:pointer;font-weight:bold;color:inherit;" onclick="this.parentElement.remove()">✕</button>
  `;
  container.appendChild(toast);

  setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transform = 'translateY(15px)';
    toast.style.transition = 'all 0.2s ease';
    setTimeout(() => toast.remove(), 200);
  }, 3500);
}

// Purge legacy client-stored bearer tokens if present (sessions use HttpOnly cookies)
try {
  localStorage.removeItem('amitus_auth_token');
  localStorage.removeItem('amitus_auth_user');
  localStorage.removeItem('amitus_auth_role');
  localStorage.removeItem('amitus_auth_emp_id');
  sessionStorage.removeItem('amitus_auth_token');
  sessionStorage.removeItem('amitus_auth_role');
  sessionStorage.removeItem('amitus_auth_emp_id');
} catch (_) {}

// Unified Authenticated Fetch Helper (HttpOnly cookie sent automatically on same-origin)
async function apiFetch(url, options = {}) {
  const headers = { ...(options.headers || {}) };
  const res = await fetch(url, { credentials: 'same-origin', ...options, headers });
  if (res.status === 401 && !url.includes('/api/auth/') && url !== '/api/data') {
    state.auth.isAuthenticated = false;
    state.auth.role = null;
    state.auth.user = null;
    state.auth.employeeId = null;
    updateAuthHeaderUi();
    openDirectorLoginModal();
  }
  return res;
}

const MATERIAL_DIVISIONS = ['Civil Items', 'Plumbing', 'Electrical', 'Colours', 'Hardware', 'CP & Sanitary'];

function getItemDivision(itemOrCategory, nameOpt = '') {
  if (itemOrCategory && typeof itemOrCategory === 'object') {
    if (itemOrCategory.division && MATERIAL_DIVISIONS.includes(itemOrCategory.division)) {
      return itemOrCategory.division;
    }
    return getItemDivision(itemOrCategory.category, itemOrCategory.name);
  }
  const c = String(itemOrCategory || '').toLowerCase();
  const n = String(nameOpt || '').toLowerCase();
  if (c.includes('cp') || (c.includes('sanitary') && !n.includes('pipe')) || n.includes('mixer') || n.includes('basin') || n.includes('wc')) {
    return n.includes('pipe') ? 'Plumbing' : 'CP & Sanitary';
  }
  if (c.includes('plumb') || n.includes('cpvc') || n.includes('upvc') || n.includes('pipe')) return 'Plumbing';
  if (c.includes('elect') || n.includes('wire') || n.includes('mcb')) return 'Electrical';
  if (c.includes('colour') || (c.includes('paint') && !n.includes('dr. fixit') && !n.includes('waterproof'))) return 'Colours';
  if (c.includes('hardware') || n.includes('binding wire') || n.includes('safety') || n.includes('lock') || n.includes('hinge')) return 'Hardware';
  return 'Civil Items';
}

function isGodownProject(proj) {
  if (!proj) return false;
  return Boolean(proj.isGodown || proj.id === 'proj_yard' || String(proj.type || '').toLowerCase().includes('godown') || String(proj.type || '').toLowerCase().includes('yard'));
}

function setDivisionFilter(div) {
  state.filterDivision = div;
  renderActiveTab();
}

function syncItemDivisionFromCategory(cat) {
  const divSel = document.getElementById('item-division');
  if (!divSel) return;
  divSel.value = getItemDivision(cat, document.getElementById('item-name')?.value || '');
}

function getItemRate(item) {
  return Number(item?.unitRate ?? item?.subsidizedPrice ?? item?.standardPrice) || 0;
}

function getPresetRate(preset) {
  return Number(preset?.defaultRate ?? preset?.defaultSubsidizedPrice ?? preset?.defaultStandardPrice) || 0;
}

// API Loader
async function loadData() {
  try {
    const res = await apiFetch('/api/data');
    if (!res.ok) {
      if (res.status === 401) {
        state.auth.isAuthenticated = false;
        updateAuthHeaderUi();
        openDirectorLoginModal();
        return;
      }
      throw new Error('Failed to load data');
    }
    const data = await res.json();
    state.auth.isAuthenticated = !!data.authenticated;
    if (data.role) state.auth.role = data.role;
    if (data.user) state.auth.user = data.user;
    state.auth.employeeId = data.employeeId || (data.role === 'staff' ? state.auth.employeeId : null);

    if (!state.auth.isAuthenticated) {
      state.activeTab = 'home';
    } else if (state.auth.role === 'staff' && !['home', 'daily-hazira', 'site-photos'].includes(state.activeTab)) {
      state.activeTab = 'daily-hazira';
    }

    state.settings = data.settings || state.settings;
    state.projects = data.projects || [];
    state.inventory = data.inventory || [];
    state.transactions = data.transactions || [];
    state.employees = data.employees || [];
    state.salaryPayments = data.salaryPayments || [];
    state.flats = data.flats || [];
    state.suppliers = data.suppliers || [];
    state.vendorBills = data.vendorBills || [];
    state.siteExpenses = data.siteExpenses || [];
    state.cashFlowEntries = data.cashFlowEntries || [];
    state.cashFlowSummary = data.cashFlowSummary || {};
    state.attendance = data.attendance || [];
    state.sitePhotos = data.sitePhotos || [];
    state.presets = data.presets || [];
    state.stats = data.stats || {};
    state.stockLedgerData = null;
    state.cashFlowData = null;

    updateAuthHeaderUi();
    if (document.getElementById('modal-director-login')?.classList.contains('active') && typeof initGoogleSignInButton === 'function') {
      initGoogleSignInButton();
    }
    updateHeaderSelectors();
    updatePayrollEmployeeDropdown();
    renderActiveTab();
    if (state.auth.isAuthenticated && typeof resetIdleLockTimer === 'function') {
      resetIdleLockTimer();
    }
  } catch (err) {
    console.error('Error fetching data:', err);
    showToast('Could not load inventory data from server', 'error');
  }
}

// Header Project Switcher
function updateHeaderSelectors() {
  const headerSelect = document.getElementById('header-project-select');
  if (!headerSelect) return;

  const currentVal = state.selectedProjectId;
  headerSelect.innerHTML = `
    <option value="all">All Sites (${state.projects.length})</option>
    ${state.projects.map(p => `
      <option value="${p.id}" ${p.id === currentVal ? 'selected' : ''}>
        ${p.name} [${p.code}]
      </option>
    `).join('')}
  `;

  const supSelect = document.getElementById('bill-supplier-id');
  if (supSelect) {
    supSelect.innerHTML = state.suppliers.map(s => `<option value="${s.id}">${s.name} (${s.category})</option>`).join('');
  }
  // Update modal project dropdowns
  const projectDropdowns = document.querySelectorAll('.project-selector-dropdown');
  projectDropdowns.forEach(select => {
    const selVal = select.value;
    select.innerHTML = `
      <option value="" disabled ${!selVal ? 'selected' : ''}>Select Site / Godown...</option>
      ${state.projects.map(p => `
        <option value="${p.id}" ${p.id === selVal ? 'selected' : ''}>${isGodownProject(p) ? '🏭 GODOWN: ' : ''}${p.name} (${p.code})</option>
      `).join('')}
    `;
  });

  const cfProjSelect = document.getElementById('cf-project-id');
  if (cfProjSelect) {
    const selVal = cfProjSelect.value || 'all';
    cfProjSelect.innerHTML = `
      <option value="all" ${selVal === 'all' ? 'selected' : ''}>🏢 All Sites / Head Office</option>
      ${state.projects.map(p => `
        <option value="${p.id}" ${p.id === selVal ? 'selected' : ''}>${isGodownProject(p) ? '🏭 ' : '📍 '}${p.name} (${p.code})</option>
      `).join('')}
    `;
  }
}

// Open Dedicated Site Command Center Tab for a Specific Project
function openSiteDetail(projectId) {
  state.selectedProjectId = projectId;
  const project = state.projects.find(p => p.id === projectId);
  if (!project) return;

  // Sync header selector
  const headerSelect = document.getElementById('header-project-select');
  if (headerSelect) headerSelect.value = projectId;

  switchTab('site-detail');
  showToast(`Opened Site Command Center: ${project.name}`, 'info');
}

function closeSiteDetailTab(e) {
  if (e) {
    e.preventDefault();
    e.stopPropagation();
  }
  state.selectedProjectId = 'all';
  const headerSelect = document.getElementById('header-project-select');
  if (headerSelect) headerSelect.value = 'all';
  if (state.activeTab === 'site-detail') {
    switchTab('dashboard');
  } else {
    renderDynamicNavBar();
    renderActiveTab();
  }
}

let globalUiListenersBound = false;

// Event Listeners Setup
function setupEventListeners() {
  if (!globalUiListenersBound) {
    globalUiListenersBound = true;

    window.addEventListener('scroll', () => {
      const hdr = document.querySelector('header.app-header');
      if (hdr) hdr.classList.toggle('scrolled', window.scrollY > 8);
    }, { passive: true });

    window.addEventListener('resize', () => {
      if (typeof updateNavScrollButtons === 'function') updateNavScrollButtons();
    });

    document.addEventListener('click', (e) => {
      const wrap = document.getElementById('nav-quick-menu-wrap');
      const dd = document.getElementById('nav-quick-dropdown');
      if (wrap && dd && !wrap.contains(e.target)) {
        dd.classList.remove('open');
      }
    });

    const navBar = document.getElementById('main-nav-tabs');
    if (navBar) {
      navBar.addEventListener('scroll', () => {
        if (typeof updateNavScrollButtons === 'function') updateNavScrollButtons();
      }, { passive: true });
    }

    const headerSelect = document.getElementById('header-project-select');
    if (headerSelect) {
      headerSelect.addEventListener('change', (e) => {
        const val = e.target.value;
        state.flatBookingProjectFilter = val;
        if (val === 'all') {
          closeSiteDetailTab();
        } else {
          openSiteDetail(val);
        }
      });
    }

    const themeBtn = document.getElementById('theme-toggle-btn');
    if (themeBtn) themeBtn.addEventListener('click', toggleTheme);
  }

  const searchInput = document.getElementById('global-search-input');
  if (searchInput && !searchInput.dataset.bound) {
    searchInput.dataset.bound = '1';
    searchInput.addEventListener('input', (e) => {
      state.searchQuery = e.target.value.toLowerCase().trim();
      renderActiveTab();
    });
  }

  const categoryFilter = document.getElementById('filter-category-select');
  if (categoryFilter && !categoryFilter.dataset.bound) {
    categoryFilter.dataset.bound = '1';
    categoryFilter.addEventListener('change', (e) => {
      state.filterCategory = e.target.value;
      renderActiveTab();
    });
  }

  const statusFilter = document.getElementById('filter-status-select');
  if (statusFilter && !statusFilter.dataset.bound) {
    statusFilter.dataset.bound = '1';
    statusFilter.addEventListener('change', (e) => {
      state.filterStatus = e.target.value;
      renderActiveTab();
    });
  }

  setupPriceCalcListeners();
}

// Keyboard modal escape handler
function setupKeyboardShortcuts() {
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeAllModals();
    }
  });
}

// Switch Active Tab
function switchTab(tab) {
  if (tab !== 'home' && (!state.auth || !state.auth.isAuthenticated)) {
    state.pendingTargetTab = tab;
    openDirectorLoginModal();
    showToast('🔒 Please enter credentials to unlock portal', 'warning');
    return;
  }
  if (state.auth?.role === 'staff' && !['home', 'daily-hazira', 'site-photos'].includes(tab)) {
    showToast('🔒 Staff accounts can only mark own attendance and upload site progress photos', 'warning');
    return;
  }
  if (state.auth?.role === 'supervisor' && ['flat-booking', 'supplier-khata', 'workforce-payroll', 'cash-flow'].includes(tab)) {
    showToast('🔒 This tab requires Owner / Director access', 'warning');
    return;
  }
  state.activeTab = tab;
  const dd = document.getElementById('nav-quick-dropdown');
  if (dd) dd.classList.remove('open');
  renderDynamicNavBar();
  renderActiveTab();
}

// Render active tab view
function renderActiveTab() {
  const container = document.getElementById('tab-content-area');
  if (!container) return;

  let filteredItems = state.inventory;
  if (state.selectedProjectId !== 'all') {
    filteredItems = filteredItems.filter(i => i.projectId === state.selectedProjectId);
  }
  if (state.filterDivision && state.filterDivision !== 'all') {
    filteredItems = filteredItems.filter(i => getItemDivision(i) === state.filterDivision);
  }
  if (state.filterCategory !== 'all') {
    filteredItems = filteredItems.filter(i => i.category === state.filterCategory);
  }
  if (state.filterStatus === 'low') {
    filteredItems = filteredItems.filter(i => i.quantity > 0 && i.quantity <= i.minStockAlert);
  } else if (state.filterStatus === 'out') {
    filteredItems = filteredItems.filter(i => i.quantity <= 0);
  } else if (state.filterStatus === 'ok') {
    filteredItems = filteredItems.filter(i => i.quantity > i.minStockAlert);
  }
  if (state.searchQuery) {
    filteredItems = filteredItems.filter(i =>
      i.name.toLowerCase().includes(state.searchQuery) ||
      i.category.toLowerCase().includes(state.searchQuery) ||
      (i.sku && i.sku.toLowerCase().includes(state.searchQuery)) ||
      (i.supplier && i.supplier.toLowerCase().includes(state.searchQuery))
    );
  }

  renderDynamicNavBar();

  switch (state.activeTab) {
    case 'home':
      renderHomePage(container);
      break;
    case 'dashboard':
      renderDashboard(container, filteredItems);
      break;
    case 'projects':
      renderProjects(container);
      break;
    case 'site-detail':
      renderSiteDetail(container);
      break;
    case 'inventory':
      renderInventoryTable(container, filteredItems);
      break;
    case 'stock-register':
      renderStockRegister(container);
      break;
    case 'transactions':
      renderTransactions(container);
      break;
    case 'cash-flow':
      renderCashFlowAndExpenses(container);
      break;
    case 'workforce-payroll':
      renderWorkforcePayroll(container);
      break;
    case 'civil-estimator':
      renderCivilEstimator(container);
      break;
    case 'daily-hazira':
      renderDailyHazira(container);
      break;
    case 'flat-booking':
      renderFlatBooking(container);
      break;
    case 'supplier-khata':
      renderSupplierKhata(container);
      break;
    case 'site-photos':
      renderSitePhotos(container);
      break;
  }
}

// 1. Dashboard View (Minimalist & Staffing Integrated)
function renderDashboard(container, filteredItems) {
  let totalStockValue = 0;
  let lowCount = 0;
  let outCount = 0;

  filteredItems.forEach(i => {
    totalStockValue += ((Number(i.quantity) || 0) * getItemRate(i));
    if (i.quantity <= 0) {
      outCount++;
      lowCount++;
    } else if (i.quantity <= i.minStockAlert) {
      lowCount++;
    }
  });

  let activeStaffNeeded = 0;
  let activeStaffDeployed = 0;
  let activeLabourCost = 0;

  const relevantProjects = state.selectedProjectId === 'all'
    ? state.projects
    : state.projects.filter(p => p.id === state.selectedProjectId);

  let totalProgress = 0;
  relevantProjects.forEach(p => {
    activeStaffNeeded += Number(p.staffNeeded) || 0;
    activeStaffDeployed += Number(p.staffDeployed) || 0;
    activeLabourCost += (Number(p.staffDeployed) || 0) * (Number(p.dailyWageRate) || 650);
    totalProgress += Number(p.progressPct) || 0;
  });

  const avgProgress = relevantProjects.length > 0 ? Math.round(totalProgress / relevantProjects.length) : 0;

  const staffRatio = activeStaffNeeded > 0
    ? Math.round((activeStaffDeployed / activeStaffNeeded) * 100)
    : 100;

  const currentProjName = state.selectedProjectId === 'all'
    ? 'All Construction Sites'
    : (state.projects.find(p => p.id === state.selectedProjectId)?.name || 'Selected Site');

  container.innerHTML = `
    <!-- Minimalist Shortcuts Bar -->
    <div class="shortcuts-bar">
      <div class="shortcuts-bar-info">
        <span class="shortcuts-bar-title">${currentProjName}</span>
        <span class="shortcuts-bar-sub">• ${filteredItems.length} materials tracked</span>
      </div>
      <div style="display:flex;gap:0.4rem;align-items:center;">
        <button class="btn btn-sm" onclick="openPresetsModal()">
          ⭐ Common Catalog
        </button>
        <button class="btn btn-sm" onclick="openInwardModal()">
          📥 Receive Goods
        </button>
        <button class="btn btn-sm" onclick="openTransferModal()">
          🔄 Site Transfer
        </button>
        <button class="btn btn-primary btn-sm" onclick="openModal('modal-add-item')">
          ➕ New Material
        </button>
      </div>
    </div>

    <!-- 9:00 PM Automated WhatsApp Daily Briefing Banner -->
    <div style="background:var(--bg-card);border:1px solid var(--border-focus);border-left:4px solid var(--primary);padding:0.75rem 1.15rem;border-radius:var(--radius-sm);margin-bottom:1.15rem;display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:0.75rem;box-shadow:0 2px 8px rgba(0,0,0,0.2);">
      <div style="display:flex;align-items:center;gap:0.75rem;">
        <div style="width:36px;height:36px;border-radius:var(--radius-sm);background:rgba(245,158,11,0.15);color:var(--primary);display:flex;align-items:center;justify-content:center;font-size:1.15rem;flex-shrink:0;">
          📲
        </div>
        <div>
          <div style="display:flex;align-items:center;gap:0.45rem;">
            <strong style="font-size:0.875rem;color:var(--text-main);">Daily Operations Briefing (9:00 PM Automation)</strong>
            <span class="badge badge-success" style="font-size:0.65rem;">🟢 Active Daily 9:00 PM IST</span>
          </div>
          <div style="font-size:0.75rem;color:var(--text-muted);margin-top:2px;">
            Compiles daily labor attendance, wage payouts, material inwards, and critical low stock warnings for Director (098631 77877).
          </div>
        </div>
      </div>

      <div style="display:flex;gap:0.4rem;align-items:center;">
        <button class="btn btn-sm btn-primary" onclick="openWhatsAppReportModal()">
          📲 View & Send Today's 9 PM Brief ↗
        </button>
      </div>
    </div>

    <!-- Minimalist KPI Grid (Stock Valuation + Workforce + Alerts) -->
    <div class="kpi-grid">
      <!-- 1. Total Stock Valuation -->
      <div class="kpi-card">
        <div class="kpi-header">
          <span class="kpi-label">Total Stock Valuation</span>
          <span class="kpi-indicator" style="background:var(--accent-blue);"></span>
        </div>
        <div class="kpi-value">${formatCompactCurrency(totalStockValue)}</div>
        <div class="kpi-sub">
          <span>Exact Total:</span>
          <strong>${formatCurrency(totalStockValue)}</strong>
        </div>
      </div>

      <!-- 2. Active Construction Sites -->
      <div class="kpi-card">
        <div class="kpi-header">
          <span class="kpi-label">Active Construction Sites</span>
          <span class="badge badge-info" style="font-size:0.675rem;">Avg ${avgProgress}% Done</span>
        </div>
        <div class="kpi-value" style="color:var(--primary);">${relevantProjects.length} <span style="font-size:0.95rem;font-weight:600;color:var(--text-muted);">Sites</span></div>
        <div class="kpi-sub">
          <span>Tracked across Agartala & Tripura</span>
        </div>
      </div>

      <!-- 3. Workforce / Staffing -->
      <div class="kpi-card">
        <div class="kpi-header">
          <span class="kpi-label">On-Site Workforce</span>
          <span class="badge ${staffRatio >= 85 ? 'badge-success' : 'badge-warning'}">
            ${staffRatio}% Staffed
          </span>
        </div>
        <div class="kpi-value">${activeStaffDeployed} <span style="font-size:0.95rem;font-weight:600;color:var(--text-muted);">/ ${activeStaffNeeded} Needed</span></div>
        <div class="kpi-sub">
          <span>Daily Wage Burn: <strong>${formatCompactCurrency(activeLabourCost)}/day</strong></span>
        </div>
      </div>

      <!-- 4. Health & Alerts -->
      <div class="kpi-card">
        <div class="kpi-header">
          <span class="kpi-label">Stock Status</span>
          <span class="badge ${lowCount > 0 ? 'badge-danger' : 'badge-success'}">
            ${lowCount > 0 ? `${lowCount} Low Stock` : 'Healthy'}
          </span>
        </div>
        <div class="kpi-value">${filteredItems.length} <span style="font-size:0.95rem;font-weight:600;color:var(--text-muted);">Materials</span></div>
        <div class="kpi-sub">
          <span>${outCount > 0 ? `${outCount} out of stock` : 'All critical materials monitored'}</span>
        </div>
      </div>
    </div>

    <!-- Active Construction Sites Cards (Clicking opens dedicated Site Tab) -->
    <div class="content-card">
      <div class="card-header">
        <span class="card-title">🏢 Active Construction Sites (Click any project to open its dedicated command center)</span>
        <button class="btn btn-sm" onclick="switchTab('projects')">All Site Details →</button>
      </div>
      <div class="card-body">
        <div class="projects-grid">
          ${relevantProjects.map(p => {
            const pItems = state.inventory.filter(i => i.projectId === p.id);
            const pVal = pItems.reduce((acc, i) => acc + ((Number(i.quantity) || 0) * getItemRate(i)), 0);
            const pLow = pItems.filter(i => i.quantity <= i.minStockAlert).length;
            const staffPct = p.staffNeeded > 0 ? Math.min(100, Math.round(((p.staffDeployed || 0) / p.staffNeeded) * 100)) : 100;
            const cleanPhone = (p.supervisorPhone || '').replace(/[^0-9]/g, '');

            return `
              <div class="project-card">
                <div>
                  <div class="project-card-top">
                    <div>
                      <span class="project-code-tag">${p.code}</span>
                      <span class="badge ${p.status === 'Active' ? 'badge-success' : 'badge-neutral'}" style="margin-left:0.3rem;">
                        ${p.status}
                      </span>
                      <h3 style="font-size:1rem;font-weight:700;margin-top:0.35rem;cursor:pointer;" onclick="openSiteDetail('${p.id}')">
                        ${p.name}
                      </h3>
                      <p style="font-size:0.75rem;color:var(--text-muted);">📍 ${p.location || 'Location'}</p>
                    </div>
                  </div>

                  <!-- Construction Phase & Completion % -->
                  <div class="progress-bar-wrap">
                    <div class="progress-bar-header">
                      <span style="font-weight:600;color:var(--text-main);">${p.constructionPhase || 'Civil Works'}</span>
                      <span style="font-weight:700;">${p.progressPct || 0}% Complete</span>
                    </div>
                    <div class="progress-track">
                      <div class="progress-fill" style="width:${p.progressPct || 0}%;"></div>
                    </div>
                  </div>

                  <!-- Workforce / Staffing Gauge -->
                  <div class="staff-gauge-box">
                    <div class="staff-gauge-header">
                      <span>👷 Staff: <strong>${p.staffDeployed || 0}</strong> / ${p.staffNeeded || 0} Workers</span>
                      <span class="badge ${staffPct >= 85 ? 'badge-success' : 'badge-warning'}" style="font-size:0.675rem;">
                        ${staffPct}%
                      </span>
                    </div>
                    <div class="staff-progress-track">
                      <div class="staff-progress-fill" style="width:${staffPct}%;background:${staffPct >= 85 ? 'var(--success)' : 'var(--warning)'};"></div>
                    </div>
                    
                    ${p.staffRoles ? `
                      <div style="font-size:0.7rem;color:var(--text-muted);margin-bottom:0.35rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;" title="${p.staffRoles}">
                        ${p.staffRoles}
                      </div>
                    ` : ''}

                    <div class="staff-controls-strip">
                      <span style="font-size:0.685rem;color:var(--text-muted);font-weight:600;">Attendance:</span>
                      <div style="display:flex;gap:0.25rem;">
                        <button class="staff-delta-btn" onclick="quickAdjustStaff('${p.id}', -5)">-5</button>
                        <button class="staff-delta-btn" onclick="quickAdjustStaff('${p.id}', -1)">-1</button>
                        <button class="staff-delta-btn" onclick="quickAdjustStaff('${p.id}', 1)">+1</button>
                        <button class="staff-delta-btn" onclick="quickAdjustStaff('${p.id}', 5)">+5</button>
                      </div>
                    </div>
                  </div>

                  <!-- Metrics -->
                  <div class="project-stats-grid">
                    <div class="stat-box">
                      <span class="stat-label">Stock Value</span>
                      <span class="stat-val">${formatCompactCurrency(pVal)}</span>
                    </div>
                    <div class="stat-box">
                      <span class="stat-label">Materials</span>
                      <span class="stat-val" style="${pLow > 0 ? 'color:var(--warning);' : ''}">${pItems.length} (${pLow} low)</span>
                    </div>
                  </div>

                  <!-- Supervisor + WhatsApp Quick Contact -->
                  <div style="display:flex;align-items:center;justify-content:space-between;margin:0.5rem 0;font-size:0.75rem;">
                    <div>
                      <span style="color:var(--text-muted);">In-Charge:</span>
                      <strong>${p.supervisorName || 'Supervisor'}</strong>
                    </div>
                    <div style="display:flex;gap:0.3rem;">
                      ${cleanPhone ? `
                        <a href="https://wa.me/${cleanPhone}?text=Hi%20${encodeURIComponent(p.supervisorName || '')},%20please%20send%20today%27s%20stock%20and%20staff%20report%20for%20${encodeURIComponent(p.name)}" target="_blank" class="contact-btn wa" title="WhatsApp Supervisor">
                          💬 WhatsApp
                        </a>
                        <a href="tel:${p.supervisorPhone}" class="contact-btn" title="Call">
                          📞 Call
                        </a>
                      ` : ''}
                    </div>
                  </div>
                </div>

                <div style="display:flex;gap:0.35rem;margin-top:0.5rem;">
                  <button class="btn btn-primary btn-sm" style="flex:1;" onclick="openSiteDetail('${p.id}')">
                    📍 Open Site Command Center →
                  </button>
                  <button class="btn btn-secondary btn-sm" onclick="openInwardModalForProject('${p.id}')">
                    + Receive
                  </button>
                </div>
              </div>
            `;
          }).join('')}
        </div>
      </div>
    </div>

    <!-- Quick Stock Adjustments Table -->
    <div class="content-card">
      <div class="card-header">
        <span class="card-title">⚡ Rapid Material Updates (1-Click +/-)</span>
        <button class="btn btn-sm" onclick="switchTab('inventory')">View Full Inventory →</button>
      </div>
      <div class="table-responsive">
        <table class="data-table">
          <thead>
            <tr>
              <th>Material</th>
              <th>Site</th>
              <th>Current Stock</th>
              <th>Unit Rate</th>
              <th>Total Value</th>
              <th>Delivery Status</th>
              <th>Quick Increment</th>
            </tr>
          </thead>
          <tbody>
            ${filteredItems.slice(0, 8).map(item => {
              const proj = state.projects.find(p => p.id === item.projectId);
              const isLow = item.quantity <= item.minStockAlert;
              const rate = getItemRate(item);
              const totalVal = (Number(item.quantity) || 0) * rate;

              return `
                <tr>
                  <td>
                    <div class="cell-bold">${item.name}</div>
                    <div class="cell-sub">${item.category} • SKU: ${item.sku}</div>
                  </td>
                  <td>
                    <span class="project-code-tag" style="cursor:pointer;" onclick="openSiteDetail('${item.projectId}')">${proj?.code || 'SITE'}</span>
                  </td>
                  <td>
                    <span class="badge ${isLow ? 'badge-warning' : 'badge-neutral'}">
                      ${formatQty(item.quantity)} ${item.unit}
                    </span>
                    ${isLow ? `<span class="cell-sub" style="color:var(--danger);margin-left:0.25rem;">(Min: ${item.minStockAlert})</span>` : ''}
                  </td>
                  <td>
                    <div class="cell-bold">${formatCurrency(rate)}</div>
                    <div class="cell-sub">per ${item.unit}</div>
                  </td>
                  <td>
                    <div class="cell-bold">${formatCurrency(totalVal)}</div>
                  </td>
                  <td>
                    <span class="badge badge-neutral">${item.deliveryETA || 'In Stock'}</span>
                  </td>
                  <td>
                    <div style="display:flex;gap:0.25rem;">
                      <button class="quick-delta-btn sub" onclick="quickAdjustStock('${item.id}', -10)">-10</button>
                      <button class="quick-delta-btn add" onclick="quickAdjustStock('${item.id}', 10)">+10</button>
                      <button class="quick-delta-btn add" onclick="quickAdjustStock('${item.id}', 50)">+50</button>
                      <button class="quick-delta-btn add" onclick="quickAdjustStock('${item.id}', 100)">+100</button>
                    </div>
                  </td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>
      </div>
    </div>

  `;
}


// 2. Sites & Projects Tab (All Sites Overview)
function renderProjects(container) {
  container.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:1rem;flex-wrap:wrap;gap:0.5rem;">
      <div>
        <h2 style="font-size:1.15rem;font-weight:700;">Site Projects & Workforce Directory</h2>
        <p style="font-size:0.775rem;color:var(--text-muted);">
          Click on any site to launch its dedicated single-project command center tab.
        </p>
      </div>
      <button class="btn btn-primary btn-sm" onclick="openModal('modal-add-project')">
        ➕ New Site Project
      </button>
    </div>

    <div class="projects-grid">
      ${state.projects.map(p => {
        const pItems = state.inventory.filter(i => i.projectId === p.id);
        const stockVal = pItems.reduce((acc, i) => acc + ((Number(i.quantity) || 0) * getItemRate(i)), 0);
        const lowStock = pItems.filter(i => i.quantity <= i.minStockAlert).length;
        const staffPct = p.staffNeeded > 0 ? Math.min(100, Math.round(((p.staffDeployed || 0) / p.staffNeeded) * 100)) : 100;
        const cleanPhone = (p.supervisorPhone || '').replace(/[^0-9]/g, '');

        return `
          <div class="project-card">
            <div>
              <div class="project-card-top">
                <div>
                  <span class="project-code-tag">${p.code}</span>
                  <span class="badge ${p.status === 'Active' ? 'badge-success' : 'badge-neutral'}" style="margin-left:0.3rem;">
                    ${p.status}
                  </span>
                  <h3 style="font-size:1.05rem;font-weight:700;margin-top:0.35rem;cursor:pointer;" onclick="openSiteDetail('${p.id}')">
                    ${p.name}
                  </h3>
                  <p style="font-size:0.75rem;color:var(--text-muted);">📍 ${p.location || 'Location'}</p>
                </div>
                <button class="btn btn-sm" onclick="editProjectModal('${p.id}')">✏️ Edit</button>
              </div>

              <!-- Phase & Progress -->
              <div class="progress-bar-wrap">
                <div class="progress-bar-header">
                  <span style="font-weight:600;">Phase: ${p.constructionPhase || 'Civil Framing'}</span>
                  <span style="font-weight:700;">${p.progressPct || 0}% Complete</span>
                </div>
                <div class="progress-track">
                  <div class="progress-fill" style="width:${p.progressPct || 0}%;"></div>
                </div>
              </div>

              <!-- Workforce Details -->
              <div class="staff-gauge-box">
                <div class="staff-gauge-header">
                  <span>👷 Manpower: <strong>${p.staffDeployed || 0}</strong> / ${p.staffNeeded || 0} Deployed</span>
                  <span class="badge ${staffPct >= 85 ? 'badge-success' : 'badge-warning'}">
                    ${staffPct}% Staffed
                  </span>
                </div>
                <div class="staff-progress-track">
                  <div class="staff-progress-fill" style="width:${staffPct}%;background:${staffPct >= 85 ? 'var(--success)' : 'var(--warning)'};"></div>
                </div>
                
                ${p.staffRoles ? `
                  <div style="font-size:0.7rem;color:var(--text-muted);margin-bottom:0.4rem;">
                    Trades: <strong>${p.staffRoles}</strong>
                  </div>
                ` : ''}

                <div class="staff-controls-strip">
                  <span style="font-size:0.7rem;color:var(--text-muted);font-weight:600;">
                    Daily Wage: ₹ ${(Number(p.staffDeployed || 0) * Number(p.dailyWageRate || 650)).toLocaleString('en-IN')}/day
                  </span>
                  <div style="display:flex;gap:0.25rem;">
                    <button class="staff-delta-btn" onclick="quickAdjustStaff('${p.id}', -5)">-5</button>
                    <button class="staff-delta-btn" onclick="quickAdjustStaff('${p.id}', -1)">-1</button>
                    <button class="staff-delta-btn" onclick="quickAdjustStaff('${p.id}', 1)">+1</button>
                    <button class="staff-delta-btn" onclick="quickAdjustStaff('${p.id}', 5)">+5</button>
                  </div>
                </div>
              </div>

              <!-- Financials -->
              <div class="project-stats-grid">
                <div class="stat-box">
                  <span class="stat-label">Stock Value</span>
                  <span class="stat-val">${formatCompactCurrency(stockVal)}</span>
                </div>
                <div class="stat-box">
                  <span class="stat-label">Completion</span>
                  <span class="stat-val" style="color:var(--primary);">${p.progressPct || 0}%</span>
                </div>
                <div class="stat-box">
                  <span class="stat-label">Budget</span>
                  <span class="stat-val">${formatCompactCurrency(p.budget)}</span>
                </div>
                <div class="stat-box">
                  <span class="stat-label">Stock Items</span>
                  <span class="stat-val" style="${lowStock > 0 ? 'color:var(--warning);' : ''}">${pItems.length} (${lowStock} low)</span>
                </div>
              </div>

              <!-- Supervisor Quick Connect -->
              <div style="display:flex;align-items:center;justify-content:space-between;margin:0.5rem 0;font-size:0.75rem;">
                <div>
                  <span style="color:var(--text-muted);">Supervisor:</span>
                  <strong>${p.supervisorName || 'Not assigned'}</strong>
                </div>
                <div style="display:flex;gap:0.3rem;">
                  ${cleanPhone ? `
                    <a href="https://wa.me/${cleanPhone}?text=Hi%20${encodeURIComponent(p.supervisorName || '')},%20please%20send%20today%27s%20stock%20and%20staff%20report%20for%20${encodeURIComponent(p.name)}" target="_blank" class="contact-btn wa">
                      💬 WhatsApp
                    </a>
                    <a href="tel:${p.supervisorPhone}" class="contact-btn">
                      📞 Call
                    </a>
                  ` : ''}
                </div>
              </div>
            </div>

            <div style="display:flex;gap:0.35rem;margin-top:0.6rem;">
              <button class="btn btn-primary btn-sm" style="flex:1;" onclick="openSiteDetail('${p.id}')">
                📍 Open Site Command Center →
              </button>
              <button class="btn btn-secondary btn-sm" onclick="openInwardModalForProject('${p.id}')">
                + Inward Delivery
              </button>
            </div>
          </div>
        `;
      }).join('')}
    </div>
  `;
}


// --------------------------------------------------------------------
// 3. DEDICATED SITE DETAIL COMMAND CENTER TAB (Complete Specific Project View)
// --------------------------------------------------------------------
function renderSiteDetail(container) {
  // If selectedProjectId is 'all', pick the first project
  const projectId = state.selectedProjectId !== 'all' ? state.selectedProjectId : (state.projects[0]?.id || null);
  const project = state.projects.find(p => p.id === projectId);

  if (!project) {
    container.innerHTML = `
      <div class="content-card" style="padding:2rem;text-align:center;">
        <h3>No project selected</h3>
        <p style="color:var(--text-muted);font-size:0.85rem;margin:0.5rem 0 1rem 0;">Please select a project to view its command center.</p>
        <button class="btn btn-primary btn-sm" onclick="switchTab('projects')">View All Projects</button>
      </div>
    `;
    return;
  }

  // Filter items and transactions for this project only
  let siteItems = state.inventory.filter(i => i.projectId === project.id);
  if (state.siteSearchQuery) {
    siteItems = siteItems.filter(i =>
      i.name.toLowerCase().includes(state.siteSearchQuery) ||
      i.category.toLowerCase().includes(state.siteSearchQuery) ||
      (i.sku && i.sku.toLowerCase().includes(state.siteSearchQuery))
    );
  }
  if (state.siteFilterCategory && state.siteFilterCategory !== 'all') {
    siteItems = siteItems.filter(i => i.category === state.siteFilterCategory);
  }

  const siteTx = state.transactions.filter(t => t.projectId === project.id || t.toProjectId === project.id);
  const siteEmployees = state.employees.filter(e => e.assignedProjectId === project.id);
  const sitePayments = state.salaryPayments.filter(p => p.projectId === project.id);
  const siteDailyWageBurn = siteEmployees.filter(e => e.status === 'Active' && e.wageType === 'Daily Wage').reduce((acc, e) => acc + (Number(e.wageRate) || 0), 0);
  const siteMonthlySalary = siteEmployees.filter(e => e.status === 'Active' && e.wageType === 'Monthly Salary').reduce((acc, e) => acc + (Number(e.wageRate) || 0), 0);
  const siteTotalPaid = sitePayments.reduce((acc, p) => acc + (Number(p.amount) || 0), 0);
  const siteTotalAdvances = sitePayments.filter(p => p.type === 'Advance Payout').reduce((acc, p) => acc + (Number(p.amount) || 0), 0);

  const siteStockValue = siteItems.reduce((acc, i) => acc + ((Number(i.quantity) || 0) * getItemRate(i)), 0);
  const lowStockCount = siteItems.filter(i => i.quantity <= i.minStockAlert).length;
  const budgetUsedPct = project.budget > 0 ? Math.min(100, Math.round((siteStockValue / project.budget) * 100)) : 0;
  const staffPct = project.staffNeeded > 0 ? Math.min(100, Math.round(((project.staffDeployed || 0) / project.staffNeeded) * 100)) : 100;
  const cleanPhone = (project.supervisorPhone || '').replace(/[^0-9]/g, '');
  const dailyWage = (Number(project.staffDeployed || 0) * Number(project.dailyWageRate || 650));

  const siteExtraLabour = (state.siteExpenses || []).filter(e => e.projectId === project.id && e.expenseType === 'Extra Labour').reduce((s, e) => s + (Number(e.amount) || 0), 0);
  const siteExtraMisc = (state.siteExpenses || []).filter(e => e.projectId === project.id && e.expenseType !== 'Extra Labour').reduce((s, e) => s + (Number(e.amount) || 0), 0);
  const siteVendorPaid = (state.vendorBills || []).filter(b => b.projectId === project.id).reduce((s, b) => s + (Number(b.paidAmount) || 0), 0);
  const siteTotalExpense = siteTotalPaid + siteVendorPaid + siteExtraLabour + siteExtraMisc;

  container.innerHTML = `
    <!-- Top Context & Action Bar for this Specific Site -->
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:1rem;flex-wrap:wrap;gap:0.65rem;">
      <div style="display:flex;align-items:center;gap:0.5rem;flex-wrap:wrap;">
        <button class="btn btn-sm" onclick="switchTab('projects')">← All Sites</button>
        <span class="project-code-tag">${project.code}</span>
        <h2 style="font-size:1.25rem;font-weight:800;letter-spacing:-0.02em;">${project.name}</h2>
        <span class="badge ${project.status === 'Active' ? 'badge-success' : 'badge-neutral'}">${project.status}</span>
        <span style="font-size:0.775rem;color:var(--text-muted);">• ${project.type}</span>
      </div>

      <div style="display:flex;gap:0.35rem;align-items:center;flex-wrap:wrap;">
        <button class="btn btn-secondary btn-sm" onclick="openInwardModalForProject('${project.id}')">
          📥 Receive Material
        </button>
        <button class="btn btn-sm" onclick="openPresetsModalForProject('${project.id}')">
          ⭐ 1-Click Catalog
        </button>
        <button class="btn btn-sm" onclick="openTransferModalForProject('${project.id}')">
          🔄 Transfer Stock
        </button>
        <button class="btn btn-sm" onclick="openOutwardModalForProject('${project.id}')">
          📤 Issue Material
        </button>
        ${state.auth?.role === 'director' ? `
          <button class="btn btn-sm btn-secondary" onclick="openSiteExpenseModal('${project.id}')">
            🧾 + Extra Labour / Misc
          </button>
          <button class="btn btn-sm" onclick="switchTab('stock-register')">
            📒 Site Opening/Closing
          </button>
          <button class="btn btn-sm" onclick="editProjectModal('${project.id}')">
            ✏️ Edit Site
          </button>
        ` : ''}
      </div>
    </div>

    <!-- 4 KPI Cards Specific to this Project -->
    <div class="kpi-grid">
      <!-- 1. Site Material Stock Value -->
      <div class="kpi-card">
        <div class="kpi-header">
          <span class="kpi-label">Site Stock Valuation</span>
          <span class="kpi-indicator" style="background:var(--accent-blue);"></span>
        </div>
        <div class="kpi-value">${formatCompactCurrency(siteStockValue)}</div>
        <div class="kpi-sub">
          <span>Exact value:</span>
          <strong>${formatCurrency(siteStockValue)}</strong>
        </div>
      </div>

      <!-- 2. Site Budget & Progress -->
      <div class="kpi-card">
        <div class="kpi-header">
          <span class="kpi-label">Site Budget Allocation</span>
          <span class="badge badge-info" style="font-size:0.675rem;">${budgetUsedPct}% In Stock</span>
        </div>
        <div class="kpi-value" style="color:var(--primary);">${formatCompactCurrency(project.budget)}</div>
        <div class="kpi-sub">
          <span>Civil Progress: <strong>${project.progressPct || 0}% Complete</strong></span>
        </div>
      </div>

      <!-- 3. Site Workforce & Attendance -->
      <div class="kpi-card">
        <div class="kpi-header">
          <span class="kpi-label">Site Manpower</span>
          <span class="badge ${staffPct >= 85 ? 'badge-success' : 'badge-warning'}">
            ${staffPct}% Staffed
          </span>
        </div>
        <div class="kpi-value">
          ${project.staffDeployed || 0} <span style="font-size:0.95rem;font-weight:600;color:var(--text-muted);">/ ${project.staffNeeded || 0} Needed</span>
        </div>
        <div class="kpi-sub">
          <span>Wage Burn: <strong>₹ ${dailyWage.toLocaleString('en-IN')}/day</strong></span>
        </div>
      </div>

      <!-- 4. Site Stock & Health -->
      <div class="kpi-card">
        <div class="kpi-header">
          <span class="kpi-label">Site Materials Health</span>
          <span class="badge ${lowStockCount > 0 ? 'badge-danger' : 'badge-success'}">
            ${lowStockCount > 0 ? `${lowStockCount} Low Stock` : 'Healthy'}
          </span>
        </div>
        <div class="kpi-value">${siteItems.length} <span style="font-size:0.95rem;font-weight:600;color:var(--text-muted);">Items</span></div>
        <div class="kpi-sub">
          <span>Target Completion: <strong>${formatDate(project.targetCompletion)}</strong></span>
        </div>
      </div>
    </div>

    ${state.auth?.role === 'director' ? `
      <div class="content-card" style="margin-bottom:1.1rem;padding:0.85rem 1rem;background:var(--bg-subtle);">
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:0.75rem;">
          <div style="display:flex;gap:1.5rem;flex-wrap:wrap;font-size:0.82rem;">
            <div>
              <span style="color:var(--text-muted);">Regular Payroll Paid:</span>
              <strong style="margin-left:0.3rem;">${formatCurrency(siteTotalPaid)}</strong>
            </div>
            <div>
              <span style="color:var(--text-muted);">Supplier Bills Paid:</span>
              <strong style="margin-left:0.3rem;">${formatCurrency(siteVendorPaid)}</strong>
            </div>
            <div>
              <span style="color:var(--text-muted);">Extra Labour:</span>
              <strong style="color:var(--warning);margin-left:0.3rem;">${formatCurrency(siteExtraLabour)}</strong>
            </div>
            <div>
              <span style="color:var(--text-muted);">Extra Misc:</span>
              <strong style="color:var(--info);margin-left:0.3rem;">${formatCurrency(siteExtraMisc)}</strong>
            </div>
            <div>
              <span style="color:var(--text-muted);">Total Site Expense:</span>
              <strong style="color:var(--danger);margin-left:0.3rem;">${formatCurrency(siteTotalExpense)}</strong>
            </div>
          </div>
          <div style="display:flex;gap:0.4rem;flex-wrap:wrap;">
            <button class="btn btn-xs btn-outline" onclick="openSiteExpenseModal('${project.id}', 'Extra Labour')">+ Extra Labour</button>
            <button class="btn btn-xs btn-outline" onclick="openSiteExpenseModal('${project.id}', 'Extra Misc')">+ Extra Misc</button>
            <button class="btn btn-xs btn-outline" onclick="state.flatBookingProjectFilter='${project.id}'; switchTab('flat-booking');">🏢 Project Flats (${(state.flats || []).filter(f => f.projectId === project.id).length})</button>
            <button class="btn btn-xs btn-primary" onclick="switchTab('cash-flow')">💸 Full Site Cash Flow</button>
          </div>
        </div>
      </div>
    ` : ''}

    <!-- Project Civil Progress, Workforce & Supervisor Hub -->
    <div style="display:grid;grid-template-columns:1.5fr 1fr;gap:0.85rem;margin-bottom:1.25rem;">
      <!-- Civil Phase & Manpower Breakdown -->
      <div class="content-card" style="margin-bottom:0;">
        <div class="card-header">
          <span class="card-title">🏗️ Civil Milestone & Daily Workforce</span>
          <span style="font-size:0.75rem;font-weight:600;">Phase: <strong>${project.constructionPhase || 'Civil Framing'}</strong></span>
        </div>
        <div class="card-body">
          <!-- Civil progress bar -->
          <div style="margin-bottom:1rem;">
            <div style="display:flex;justify-content:space-between;font-size:0.75rem;margin-bottom:0.25rem;">
              <span>Site Completion Progress</span>
              <span style="font-weight:700;">${project.progressPct || 0}% Complete</span>
            </div>
            <div class="progress-track" style="height:8px;">
              <div class="progress-fill" style="width:${project.progressPct || 0}%;"></div>
            </div>
          </div>

          <!-- Material Budget bar -->
          <div style="margin-bottom:1rem;">
            <div style="display:flex;justify-content:space-between;font-size:0.75rem;margin-bottom:0.25rem;">
              <span>Material Spend vs Budget (${budgetUsedPct}%)</span>
              <span>Budget: <strong>${formatCurrency(project.budget)}</strong></span>
            </div>
            <div class="progress-track" style="height:8px;">
              <div class="progress-fill" style="width:${budgetUsedPct}%;background:${budgetUsedPct > 85 ? 'var(--danger)' : 'var(--primary)'};"></div>
            </div>
          </div>

          <!-- Staffing Gauge & 1-Click Attendance Buttons -->
          <div class="staff-gauge-box" style="margin:0;">
            <div class="staff-gauge-header">
              <span>👷 Today's Attendance: <strong>${project.staffDeployed || 0}</strong> / ${project.staffNeeded || 0} Workers</span>
              <span class="badge ${staffPct >= 85 ? 'badge-success' : 'badge-warning'}">${staffPct}% Staffed</span>
            </div>
            <div class="staff-progress-track" style="height:7px;">
              <div class="staff-progress-fill" style="width:${staffPct}%;background:${staffPct >= 85 ? 'var(--success)' : 'var(--warning)'};"></div>
            </div>

            <div style="font-size:0.75rem;color:var(--text-muted);margin-bottom:0.4rem;">
              Active Trades: <strong>${project.staffRoles || 'General Masons, Barbenders, Helpers'}</strong>
            </div>

            <div class="staff-controls-strip">
              <span style="font-size:0.725rem;font-weight:600;">Fast Attendance Adjustment:</span>
              <div style="display:flex;gap:0.25rem;">
                <button class="staff-delta-btn" onclick="quickAdjustStaff('${project.id}', -5)">-5</button>
                <button class="staff-delta-btn" onclick="quickAdjustStaff('${project.id}', -1)">-1</button>
                <button class="staff-delta-btn" onclick="quickAdjustStaff('${project.id}', 1)">+1</button>
                <button class="staff-delta-btn" onclick="quickAdjustStaff('${project.id}', 5)">+5</button>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- Supervisor & Site Logistics Card -->
      <div class="content-card" style="margin-bottom:0;">
        <div class="card-header">
          <span class="card-title">👷 Site Supervisor & Logistics</span>
        </div>
        <div class="card-body">
          <div style="margin-bottom:0.85rem;">
            <div style="font-size:0.7rem;color:var(--text-muted);text-transform:uppercase;font-weight:700;">Supervisor In-Charge:</div>
            <div style="font-size:1.05rem;font-weight:700;margin-top:0.15rem;">${project.supervisorName || 'Unassigned'}</div>
            <div style="font-size:0.785rem;color:var(--text-muted);margin-top:0.15rem;">📞 ${project.supervisorPhone || 'No phone'}</div>
          </div>

          <!-- WhatsApp & Phone Direct Buttons -->
          <div style="display:flex;gap:0.4rem;margin-bottom:0.85rem;">
            ${cleanPhone ? `
              <a href="https://wa.me/${cleanPhone}?text=Hi%20${encodeURIComponent(project.supervisorName || '')},%20please%20send%20today%27s%20stock%20and%20staff%20report%20for%20${encodeURIComponent(project.name)}" target="_blank" class="contact-btn wa" style="flex:1;justify-content:center;padding:0.45rem;">
                💬 WhatsApp Supervisor
              </a>
              <a href="tel:${project.supervisorPhone}" class="contact-btn" style="flex:1;justify-content:center;padding:0.45rem;">
                📞 Call
              </a>
            ` : '<div style="font-size:0.75rem;color:var(--text-muted);">Add phone in edit to enable WhatsApp</div>'}
          </div>

          <div style="padding-top:0.65rem;border-top:1px solid var(--border);">
            <div style="font-size:0.7rem;color:var(--text-muted);text-transform:uppercase;font-weight:700;">Location & Storage:</div>
            <div style="font-size:0.8rem;margin-top:0.15rem;">📍 ${project.location || 'Site Location'}</div>
            ${project.notes ? `<div style="font-size:0.75rem;color:var(--text-muted);margin-top:0.35rem;">${project.notes}</div>` : ''}
          </div>
        </div>
      </div>
    </div>

    <!-- Materials Inventory Allocated to this Specific Site -->
    <div class="content-card">
      <div class="card-header">
        <span class="card-title">📦 Materials Inventory on this Site (${siteItems.length})</span>
        <div style="display:flex;gap:0.4rem;align-items:center;">
          <input type="text" placeholder="Search site materials..." value="${state.siteSearchQuery || ''}" oninput="onSiteSearchInput(this.value)" style="padding:0.35rem 0.6rem;font-size:0.775rem;border:1px solid var(--border);border-radius:var(--radius-sm);background:var(--bg-card);color:var(--text-main);min-width:180px;">
          <button class="btn btn-sm" onclick="openPresetsModalForProject('${project.id}')">⭐ 1-Click Catalog</button>
          <button class="btn btn-primary btn-sm" onclick="openAddItemModalForProject('${project.id}')">➕ New Material</button>
        </div>
      </div>

      <div class="table-responsive">
        <table class="data-table">
          <thead>
            <tr>
              <th>Material Description & SKU</th>
              <th>Category</th>
              <th>Available Stock</th>
              <th>Unit Rate</th>
              <th>Total Value</th>
              <th>Delivery Status</th>
              <th>1-Click Shortcuts</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            ${siteItems.length === 0 ? `
              <tr>
                <td colspan="8" style="text-align:center;padding:2rem;color:var(--text-muted);">
                  No materials recorded on this site yet.
                  <div style="margin-top:0.5rem;">
                    <button class="btn btn-sm" onclick="openPresetsModalForProject('${project.id}')">Add Materials from Common Catalog</button>
                  </div>
                </td>
              </tr>
            ` : siteItems.map(item => {
              const isLow = item.quantity <= item.minStockAlert;
              const isOut = item.quantity <= 0;
              const rate = getItemRate(item);
              const itemVal = (Number(item.quantity) || 0) * rate;

              return `
                <tr>
                  <td>
                    <div class="cell-bold">${item.name}</div>
                    <div class="cell-sub">
                      <span class="project-code-tag">${item.sku || 'MAT'}</span>
                      ${item.locationInSite ? `• ${item.locationInSite}` : ''}
                    </div>
                  </td>
                  <td>
                    <span class="badge badge-neutral">${item.category}</span>
                  </td>
                  <td>
                    <span class="badge ${isOut ? 'badge-danger' : (isLow ? 'badge-warning' : 'badge-neutral')}" style="font-weight:700;">
                      ${formatQty(item.quantity)} ${item.unit}
                    </span>
                    ${isLow ? `<div class="cell-sub" style="color:var(--danger);">Min: ${item.minStockAlert}</div>` : ''}
                  </td>
                  <td>
                    <div class="cell-bold">${formatCurrency(rate)}</div>
                    <div class="cell-sub">per ${item.unit}</div>
                  </td>
                  <td>
                    <div class="cell-bold">${formatCurrency(itemVal)}</div>
                  </td>
                  <td>
                    <span class="badge badge-neutral">${item.deliveryETA || 'In Stock'}</span>
                  </td>
                  <td>
                    <div style="display:flex;gap:0.25rem;">
                      <button class="quick-delta-btn sub" onclick="quickAdjustStock('${item.id}', -10)">-10</button>
                      <button class="quick-delta-btn add" onclick="quickAdjustStock('${item.id}', 10)">+10</button>
                      <button class="quick-delta-btn add" onclick="quickAdjustStock('${item.id}', 50)">+50</button>
                      <button class="quick-delta-btn add" onclick="quickAdjustStock('${item.id}', 100)">+100</button>
                    </div>
                  </td>
                  <td>
                    <div style="display:flex;gap:0.25rem;">
                      <button class="btn btn-sm" title="Edit" onclick="editItemModal('${item.id}')">✏️</button>
                      <button class="btn btn-sm" title="Transfer" onclick="openTransferModalForItem('${item.id}')">🔄</button>
                      ${state.auth?.role === 'director' ? `<button class="btn btn-danger btn-sm" title="Delete" onclick="deleteItem('${item.id}')">🗑️</button>` : ''}
                    </div>
                  </td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>
      </div>
    </div>

    <!-- Movement & Delivery Slips for this Site -->
    <div class="content-card">
      <div class="card-header">
        <span class="card-title">📋 Recent Deliveries & Movements for ${project.name} (${siteTx.length})</span>
        <button class="btn btn-secondary btn-sm" onclick="openInwardModalForProject('${project.id}')">+ Log Inward Slip</button>
      </div>
      <div class="table-responsive">
        <table class="data-table">
          <thead>
            <tr>
              <th>Date</th>
              <th>Operation</th>
              <th>Challan / Slip #</th>
              <th>Material</th>
              <th>Quantity</th>
              <th>Total Value</th>
              <th>Vehicle / Notes</th>
              <th>Received By</th>
            </tr>
          </thead>
          <tbody>
            ${siteTx.length === 0 ? `
              <tr>
                <td colspan="8" style="text-align:center;padding:1.5rem;color:var(--text-muted);">
                  No delivery slips or movements recorded for this site yet.
                </td>
              </tr>
            ` : siteTx.map(tx => {
              const typeBadge = tx.type === 'INWARD' ? 'badge-success' : (tx.type === 'TRANSFER' ? 'badge-info' : 'badge-neutral');
              return `
                <tr>
                  <td>
                    <div style="font-weight:600;">${formatDate(tx.date)}</div>
                    <div class="cell-sub">${new Date(tx.date).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</div>
                  </td>
                  <td><span class="badge ${typeBadge}">${tx.type}</span></td>
                  <td><span class="cell-bold">${tx.challanNo || '—'}</span></td>
                  <td>
                    <div class="cell-bold">${tx.itemName}</div>
                    <div class="cell-sub">${tx.notes || ''}</div>
                  </td>
                  <td>
                    <span class="badge badge-neutral">${formatQty(tx.quantity)} ${tx.unit}</span>
                  </td>
                  <td><span class="cell-bold">${formatCurrency(tx.totalValue)}</span></td>
                  <td><div>${tx.vehicleNo || 'Direct'}</div></td>
                  <td><div>${tx.receivedBy || 'Staff'}</div></td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>
      </div>
    </div>

    <!-- Assigned Site Workforce & Salary History -->
    <div class="content-card">
      <div class="card-header">
        <span class="card-title">👥 Site Workforce & Salaries (${siteEmployees.length} Workers Assigned)</span>
        <div style="display:flex;gap:0.4rem;align-items:center;">
          <button class="btn btn-sm" onclick="openSalaryModal(null, '${project.id}')">💰 Pay Site Worker</button>
          <button class="btn btn-primary btn-sm" onclick="openAddEmployeeModal(null, '${project.id}')">➕ Assign Worker</button>
        </div>
      </div>
      <div class="card-body">
        <!-- Site workforce summary strip -->
        <div style="display:grid;grid-template-columns:repeat(auto-fit, minmax(170px, 1fr));gap:0.75rem;margin-bottom:1rem;background:var(--bg-subtle);padding:0.75rem;border-radius:var(--radius-sm);border:1px solid var(--border);">
          <div>
            <div style="font-size:0.7rem;color:var(--text-muted);font-weight:600;text-transform:uppercase;">Daily Wage Burn</div>
            <div style="font-size:1rem;font-weight:700;color:var(--text-main);">₹ ${siteDailyWageBurn.toLocaleString('en-IN')}/day</div>
            <div style="font-size:0.7rem;color:var(--text-muted);">${siteEmployees.filter(e => e.status === 'Active' && e.wageType === 'Daily Wage').length} Daily Wage Workers</div>
          </div>
          <div>
            <div style="font-size:0.7rem;color:var(--text-muted);font-weight:600;text-transform:uppercase;">Monthly Salary Liability</div>
            <div style="font-size:1rem;font-weight:700;color:var(--text-main);">₹ ${siteMonthlySalary.toLocaleString('en-IN')}/mo</div>
            <div style="font-size:0.7rem;color:var(--text-muted);">${siteEmployees.filter(e => e.status === 'Active' && e.wageType === 'Monthly Salary').length} Monthly Staff</div>
          </div>
          <div>
            <div style="font-size:0.7rem;color:var(--text-muted);font-weight:600;text-transform:uppercase;">Total Site Payouts</div>
            <div style="font-size:1rem;font-weight:700;color:var(--accent-blue);">₹ ${siteTotalPaid.toLocaleString('en-IN')}</div>
            <div style="font-size:0.7rem;color:var(--text-muted);">${sitePayments.length} Disbursements logged</div>
          </div>
          <div>
            <div style="font-size:0.7rem;color:var(--text-muted);font-weight:600;text-transform:uppercase;">Site Advances Given</div>
            <div style="font-size:1rem;font-weight:700;color:var(--warning);">₹ ${siteTotalAdvances.toLocaleString('en-IN')}</div>
            <div style="font-size:0.7rem;color:var(--text-muted);">To be recovered</div>
          </div>
        </div>

        <!-- Site Workers Table -->
        <div class="table-responsive">
          <table class="data-table">
            <thead>
              <tr>
                <th>Worker / Staff Member</th>
                <th>Trade / Role</th>
                <th>Wage Structure</th>
                <th>Direct Contact</th>
                <th>Total Paid Here</th>
                <th>Advance Balance</th>
                <th>Status</th>
                <th style="text-align:right;">Actions</th>
              </tr>
            </thead>
            <tbody>
              ${siteEmployees.length === 0 ? `
                <tr>
                  <td colspan="8" style="text-align:center;padding:1.5rem;color:var(--text-muted);">
                    No individual workers assigned to this site yet. Click "Assign Worker" to register masons, supervisors or laborers.
                  </td>
                </tr>
              ` : siteEmployees.map(emp => {
                const empPaid = sitePayments.filter(p => p.employeeId === emp.id).reduce((acc, p) => acc + (Number(p.amount) || 0), 0);
                const empAdvance = sitePayments.filter(p => p.employeeId === emp.id && p.type === 'Advance Payout').reduce((acc, p) => acc + (Number(p.amount) || 0), 0);
                const cleanEmpPhone = (emp.phone || '').replace(/[^0-9]/g, '');

                return `
                  <tr>
                    <td>
                      <div class="cell-bold">${emp.name}</div>
                      <div class="cell-sub">${emp.idProof || 'Joined ' + formatDate(emp.joiningDate)}</div>
                    </td>
                    <td>
                      <span class="badge badge-neutral">${emp.role}</span>
                    </td>
                    <td>
                      <div style="font-weight:600;">₹ ${(Number(emp.wageRate) || 0).toLocaleString('en-IN')} <span style="font-size:0.725rem;font-weight:normal;color:var(--text-muted);">${emp.wageType === 'Daily Wage' ? '/ day' : '/ month'}</span></div>
                    </td>
                    <td>
                      <div style="display:flex;align-items:center;gap:0.35rem;">
                        <a href="tel:${emp.phone}" style="color:var(--text-main);font-size:0.775rem;text-decoration:none;">${emp.phone || '—'}</a>
                        ${cleanEmpPhone ? `
                          <a href="https://wa.me/${cleanEmpPhone}?text=Hi%20${encodeURIComponent(emp.name)},%20regarding%20work%20at%20${encodeURIComponent(project.name)}" target="_blank" class="contact-btn wa" style="padding:0.2rem 0.4rem;font-size:0.65rem;" title="WhatsApp">
                            💬
                          </a>
                        ` : ''}
                      </div>
                    </td>
                    <td>
                      <span class="cell-bold">₹ ${empPaid.toLocaleString('en-IN')}</span>
                    </td>
                    <td>
                      ${empAdvance > 0 ? `<span class="badge badge-warning">₹ ${empAdvance.toLocaleString('en-IN')}</span>` : '<span style="color:var(--text-muted);font-size:0.75rem;">₹ 0</span>'}
                    </td>
                    <td>
                      <span class="badge ${emp.status === 'Active' ? 'badge-success' : (emp.status === 'On Leave' ? 'badge-warning' : 'badge-neutral')}">${emp.status}</span>
                    </td>
                    <td style="text-align:right;">
                      <div style="display:inline-flex;gap:0.3rem;">
                        <button class="btn btn-xs btn-primary" onclick="openSalaryModal('${emp.id}', '${project.id}')" title="Pay Salary / Wage">
                          💰 Pay
                        </button>
                        <button class="btn btn-xs btn-outline" onclick="openShareStaffCredentials('${emp.id}')" title="Share Staff Login via WhatsApp / Copy">
                          🔑
                        </button>
                        <button class="btn btn-xs" onclick="openAddEmployeeModal('${emp.id}')" title="Edit Worker">
                          ✏️
                        </button>
                      </div>
                    </td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  `;
}


function onSiteSearchInput(val) {
  state.siteSearchQuery = val.toLowerCase().trim();
  renderActiveTab();
}

function openAddItemModalForProject(projectId) {
  openModal('modal-add-item');
  const projSelect = document.getElementById('item-project');
  if (projSelect) projSelect.value = projectId;
}

function openPresetsModalForProject(projectId) {
  openPresetsModal();
  const projSelect = document.getElementById('preset-target-project');
  if (projSelect) projSelect.value = projectId;
}

function openTransferModalForProject(projectId) {
  openTransferModal();
}

function openOutwardModalForProject(projectId) {
  openOutwardModal();
}

// ----------------------------------------------------
// 4. FULL INVENTORY MANAGEMENT VIEW
// ----------------------------------------------------
function renderInventoryTable(container, filteredItems) {
  const totalSum = filteredItems.reduce((acc, i) => acc + ((Number(i.quantity) || 0) * getItemRate(i)), 0);
  const lowCount = filteredItems.filter(i => i.quantity <= i.minStockAlert).length;

  container.innerHTML = `
    <div class="content-card">
      <!-- 6 Canonical Material Divisions Quick Filter Bar -->
      <div style="padding:0.75rem 1.15rem;border-bottom:1px solid var(--border);display:flex;align-items:center;gap:0.4rem;flex-wrap:wrap;background:var(--bg-subtle);">
        <span style="font-size:0.75rem;font-weight:700;color:var(--text-muted);margin-right:0.25rem;">Material Divisions:</span>
        <button class="btn btn-xs ${(!state.filterDivision || state.filterDivision === 'all') ? 'btn-primary' : 'btn-outline'}" onclick="setDivisionFilter('all')">All Divisions</button>
        ${MATERIAL_DIVISIONS.map(div => `
          <button class="btn btn-xs ${state.filterDivision === div ? 'btn-primary' : 'btn-outline'}" onclick="setDivisionFilter('${div}')">${div}</button>
        `).join('')}
        <button class="btn btn-xs btn-secondary" style="margin-left:auto;" onclick="switchTab('stock-register')">📒 Opening / Closing Stock Register →</button>
      </div>

      <div class="filter-toolbar">
        <div class="search-input-wrap">
          <span class="search-icon-pos">🔍</span>
          <input type="text" id="global-search-input" placeholder="Search material name, SKU, vendor... (/)" value="${state.searchQuery}">
        </div>

        <div class="filter-selects-group">
          <select id="filter-category-select">
            <option value="all" ${state.filterCategory === 'all' ? 'selected' : ''}>All Sub-Categories</option>
            <option value="Cement & Binding" ${state.filterCategory === 'Cement & Binding' ? 'selected' : ''}>Cement & Binding</option>
            <option value="Steel & Structural" ${state.filterCategory === 'Steel & Structural' ? 'selected' : ''}>Steel & Structural</option>
            <option value="Masonry & Bricks" ${state.filterCategory === 'Masonry & Bricks' ? 'selected' : ''}>Masonry & Bricks</option>
            <option value="Aggregates & Sand" ${state.filterCategory === 'Aggregates & Sand' ? 'selected' : ''}>Aggregates & Sand</option>
            <option value="Plumbing" ${state.filterCategory === 'Plumbing' ? 'selected' : ''}>Plumbing</option>
            <option value="Plumbing & Sanitary" ${state.filterCategory === 'Plumbing & Sanitary' ? 'selected' : ''}>Plumbing & Sanitary</option>
            <option value="CP & Sanitary" ${state.filterCategory === 'CP & Sanitary' ? 'selected' : ''}>CP & Sanitary</option>
            <option value="Electrical & Wiring" ${state.filterCategory === 'Electrical & Wiring' ? 'selected' : ''}>Electrical & Wiring</option>
            <option value="Tiles & Flooring" ${state.filterCategory === 'Tiles & Flooring' ? 'selected' : ''}>Tiles & Flooring</option>
            <option value="Paints & Waterproofing" ${state.filterCategory === 'Paints & Waterproofing' ? 'selected' : ''}>Paints & Waterproofing</option>
            <option value="Lumber & Formwork" ${state.filterCategory === 'Lumber & Formwork' ? 'selected' : ''}>Lumber & Formwork</option>
            <option value="Tools & Hardware" ${state.filterCategory === 'Tools & Hardware' ? 'selected' : ''}>Tools & Hardware</option>
          </select>

          <select id="filter-status-select">
            <option value="all" ${state.filterStatus === 'all' ? 'selected' : ''}>All Stock Status</option>
            <option value="low" ${state.filterStatus === 'low' ? 'selected' : ''}>Low Stock Alert</option>
            <option value="out" ${state.filterStatus === 'out' ? 'selected' : ''}>Out of Stock</option>
            <option value="ok" ${state.filterStatus === 'ok' ? 'selected' : ''}>In Stock</option>
          </select>

          <button class="btn btn-sm" onclick="openPresetsModal()">
            ⭐ Common Catalog
          </button>
          <button class="btn btn-primary btn-sm" onclick="openModal('modal-add-item')">
            ➕ Add Material
          </button>
          <button class="btn btn-sm" onclick="exportCSV('inventory')">
            Export CSV
          </button>
        </div>
      </div>

      <!-- Minimalist Valuation Bar -->
      <div style="background:var(--bg-subtle);padding:0.6rem 1.15rem;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:0.5rem;border-bottom:1px solid var(--border);font-size:0.775rem;">
        <div>
          Showing <strong>${filteredItems.length}</strong> items
          ${state.selectedProjectId !== 'all' ? ` for <strong>${state.projects.find(p => p.id === state.selectedProjectId)?.name}</strong>` : ' across all sites & godown'}
        </div>
        <div style="display:flex;gap:1.25rem;">
          <div>Closing Stock Valuation: <strong style="color:var(--primary);">${formatCurrency(totalSum)}</strong></div>
          <div style="color:${lowCount > 0 ? 'var(--warning)' : 'var(--success)'};">Low Stock Alerts: <strong>${lowCount}</strong></div>
        </div>
      </div>

      <!-- Main Data Table -->
      <div class="table-responsive">
        <table class="data-table">
          <thead>
            <tr>
              <th>Material &amp; Code</th>
              <th>Site / Godown</th>
              <th>Division &amp; Category</th>
              <th>Closing Stock (Open)</th>
              <th>Unit Rate</th>
              <th>Closing Value</th>
              <th>Status</th>
              <th>1-Click Shortcuts</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            ${filteredItems.length === 0 ? `
              <tr>
                <td colspan="9" style="text-align:center;padding:2.5rem;color:var(--text-muted);">
                  <div style="font-weight:600;margin-bottom:0.25rem;">No construction materials found</div>
                  <div style="font-size:0.775rem;">Try adjusting filters or use the 1-Click Catalog to add materials instantly.</div>
                  <button class="btn btn-sm" style="margin-top:0.75rem;" onclick="openPresetsModal()">
                    Browse Common Catalog
                  </button>
                </td>
              </tr>
            ` : filteredItems.map(item => {
              const proj = state.projects.find(p => p.id === item.projectId);
              const isLow = item.quantity <= item.minStockAlert;
              const isOut = item.quantity <= 0;
              const rate = getItemRate(item);
              const itemVal = (Number(item.quantity) || 0) * rate;
              const div = getItemDivision(item);
              const opening = item.openingStock !== undefined ? item.openingStock : item.quantity;

              return `
                <tr>
                  <td>
                    <div class="cell-bold">${item.name}</div>
                    <div class="cell-sub">
                      <span class="project-code-tag">${item.sku || 'N/A'}</span>
                      ${item.locationInSite ? `• ${item.locationInSite}` : ''}
                    </div>
                  </td>

                  <td>
                    <span class="project-code-tag" style="cursor:pointer;" onclick="openSiteDetail('${item.projectId}')" title="Click to open site command center">
                      ${isGodownProject(proj) ? '🏭 GODOWN' : '📍'} ${proj?.code || 'SITE'}
                    </span>
                    <div class="cell-sub" style="max-width:130px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">
                      ${proj?.name || item.projectId}
                    </div>
                  </td>

                  <td>
                    <span class="badge badge-info" style="font-size:0.7rem;">${div}</span>
                    <div class="cell-sub">${item.category}</div>
                  </td>

                  <td>
                    <span class="badge ${isOut ? 'badge-danger' : (isLow ? 'badge-warning' : 'badge-neutral')}" style="font-weight:700;">
                      ${formatQty(item.quantity)} ${item.unit}
                    </span>
                    <div class="cell-sub">Open: ${formatQty(opening)} ${isLow ? `• <span style="color:var(--danger);">Min: ${item.minStockAlert}</span>` : ''}</div>
                  </td>

                  <td>
                    <div class="cell-bold">${formatCurrency(rate)}</div>
                    <div class="cell-sub">per ${item.unit}</div>
                  </td>

                  <td>
                    <div class="cell-bold">${formatCurrency(itemVal)}</div>
                  </td>

                  <td>
                    <span class="badge badge-neutral">${item.deliveryETA || 'In Stock'}</span>
                  </td>

                  <td>
                    <div style="display:flex;gap:0.25rem;">
                      <button class="quick-delta-btn sub" title="Deduct 10" onclick="quickAdjustStock('${item.id}', -10)">-10</button>
                      <button class="quick-delta-btn add" title="Add 10" onclick="quickAdjustStock('${item.id}', 10)">+10</button>
                      <button class="quick-delta-btn add" title="Add 50" onclick="quickAdjustStock('${item.id}', 50)">+50</button>
                      <button class="quick-delta-btn add" title="Add 100" onclick="quickAdjustStock('${item.id}', 100)">+100</button>
                    </div>
                  </td>

                  <td>
                    <div style="display:flex;gap:0.25rem;">
                      <button class="btn btn-sm" title="Deal / Issue Stock" onclick="openDealStockForItem('${item.id}')">📤</button>
                      <button class="btn btn-sm" title="Transfer Site / Godown" onclick="openTransferModalForItem('${item.id}')">🔄</button>
                      <button class="btn btn-sm" title="Edit" onclick="editItemModal('${item.id}')">✏️</button>
                      ${state.auth?.role === 'director' ? `<button class="btn btn-danger btn-sm" title="Delete" onclick="deleteItem('${item.id}')">🗑️</button>` : ''}
                    </div>
                  </td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>
      </div>
    </div>
  `;

  setupEventListeners();
}

// 6. Transactions & Delivery Slips Tab
function renderTransactions(container) {
  container.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:1rem;flex-wrap:wrap;gap:0.5rem;">
      <div>
        <h2 style="font-size:1.15rem;font-weight:700;">Material Inward, Issue & Transfer Log</h2>
        <p style="font-size:0.775rem;color:var(--text-muted);">
          Complete audit trail of delivery challans, site issues, and inter-site vehicle transfers.
        </p>
      </div>
      <div style="display:flex;gap:0.4rem;">
        <button class="btn btn-secondary btn-sm" onclick="openInwardModal()">
          📥 Log Delivery
        </button>
        <button class="btn btn-sm" onclick="exportCSV('transactions')">
          Export Log CSV
        </button>
      </div>
    </div>

    <div class="content-card">
      <div class="table-responsive">
        <table class="data-table">
          <thead>
            <tr>
              <th>Date</th>
              <th>Type</th>
              <th>Challan / Slip #</th>
              <th>Material</th>
              <th>Source Site</th>
              <th>Destination</th>
              <th>Quantity</th>
              <th>Total Value</th>
              <th>Vehicle / Note</th>
              <th>Received By</th>
            </tr>
          </thead>
          <tbody>
            ${state.transactions.length === 0 ? `
              <tr>
                <td colspan="10" style="text-align:center;padding:2rem;color:var(--text-muted);">
                  No stock transactions logged yet.
                </td>
              </tr>
            ` : state.transactions.map(tx => {
              const p = state.projects.find(proj => proj.id === tx.projectId);
              const toP = tx.toProjectId ? state.projects.find(proj => proj.id === tx.toProjectId) : null;
              const typeBadge = tx.type === 'INWARD' ? 'badge-success' : (tx.type === 'TRANSFER' ? 'badge-info' : 'badge-neutral');
              const rate = Number(tx.unitRate ?? tx.subsidizedRate) || 0;

              return `
                <tr>
                  <td>
                    <div style="font-weight:600;">${formatDate(tx.date)}</div>
                    <div class="cell-sub">${new Date(tx.date).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</div>
                  </td>
                  <td>
                    <span class="badge ${typeBadge}">${tx.type}</span>
                  </td>
                  <td>
                    <div class="cell-bold">${tx.challanNo || '—'}</div>
                  </td>
                  <td>
                    <div class="cell-bold">${tx.itemName}</div>
                    <div class="cell-sub">${tx.notes || ''}</div>
                  </td>
                  <td>
                    <span class="project-code-tag" style="cursor:pointer;" onclick="openSiteDetail('${tx.projectId}')">${p?.code || tx.projectId}</span>
                  </td>
                  <td>
                    ${toP ? `<span class="project-code-tag" style="cursor:pointer;" onclick="openSiteDetail('${tx.toProjectId}')">➜ ${toP.code}</span>` : '<span style="color:var(--text-muted);">—</span>'}
                  </td>
                  <td>
                    <span class="badge badge-neutral">
                      ${formatQty(tx.quantity)} ${tx.unit}
                    </span>
                  </td>
                  <td>
                    <div class="cell-bold">${formatCurrency(tx.totalValue)}</div>
                    <div class="cell-sub">@ ${formatCurrency(rate)}</div>
                  </td>
                  <td>
                    <div>${tx.vehicleNo || 'Direct'}</div>
                  </td>
                  <td>
                    <div>${tx.receivedBy || 'Staff'}</div>
                  </td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>
      </div>
    </div>

  `;
}

// ====================================================
// 6b. STOCK REGISTER (OPENING, DEALING, GODOWN/SITE TRANSFER & CLOSING STOCK)
// ====================================================
function computeLocalStockRegisterRows() {
  const projFilter = state.selectedProjectId || 'all';
  const divFilter = state.stockRegisterDivision || 'all';
  const fromKey = state.stockRegisterFrom || '';
  const toKey = state.stockRegisterTo || '';
  const allTx = state.transactions || [];

  return (state.inventory || [])
    .filter(i => projFilter === 'all' || i.projectId === projFilter)
    .map(item => {
      const div = getItemDivision(item);
      const rate = getItemRate(item);
      const currentQty = Number(item.quantity) || 0;
      const proj = state.projects.find(p => p.id === item.projectId);

      const matchingTx = allTx.filter(tx => {
        if (tx.itemId === item.id) return true;
        if (tx.type === 'TRANSFER' && tx.toItemId === item.id) return true;
        if (tx.type === 'TRANSFER' && !tx.toItemId && tx.toProjectId === item.projectId &&
            String(tx.itemName || '').toLowerCase() === String(item.name || '').toLowerCase()) {
          return true;
        }
        return false;
      });

      let afterToDelta = 0;
      let inwardQty = 0;
      let dealingQty = 0;
      let transferInQty = 0;
      let transferOutQty = 0;

      matchingTx.forEach(tx => {
        const txDay = String(tx.date || '').slice(0, 10);
        const q = Number(tx.quantity) || 0;
        let delta = 0;
        let kind = 'none';

        if (tx.type === 'INWARD' || tx.type === 'RETURN') { delta = q; kind = 'inward'; }
        else if (tx.type === 'OUTWARD' || tx.type === 'DEALING') { delta = -q; kind = 'dealing'; }
        else if (tx.type === 'TRANSFER') {
          if (tx.toItemId === item.id || (!tx.toItemId && tx.toProjectId === item.projectId && tx.projectId !== item.projectId)) {
            delta = q; kind = 'transferIn';
          } else if (tx.itemId === item.id && tx.projectId === item.projectId && tx.toProjectId !== item.projectId) {
            delta = -q; kind = 'transferOut';
          }
        }
        if (!delta) return;

        if (toKey && txDay > toKey) { afterToDelta += delta; return; }
        if (fromKey && txDay < fromKey) return;

        if (kind === 'inward') inwardQty += Math.abs(delta);
        if (kind === 'dealing') dealingQty += Math.abs(delta);
        if (kind === 'transferIn') transferInQty += Math.abs(delta);
        if (kind === 'transferOut') transferOutQty += Math.abs(delta);
      });

      const periodNetDelta = inwardQty + transferInQty - dealingQty - transferOutQty;
      const closingStock = Math.max(0, Number((currentQty - afterToDelta).toFixed(2)));
      const openingStock = !fromKey && !toKey && item.openingStock !== undefined && periodNetDelta === 0
        ? Number(item.openingStock)
        : Math.max(0, Number((closingStock - periodNetDelta).toFixed(2)));

      return {
        itemId: item.id,
        projectId: item.projectId,
        projectCode: proj ? proj.code : item.projectId,
        projectName: proj ? proj.name : item.projectId,
        isGodown: isGodownProject(proj),
        name: item.name,
        sku: item.sku || '',
        category: item.category || div,
        division: div,
        unit: item.unit || 'Units',
        unitRate: rate,
        openingStock,
        inwardQty: Number(inwardQty.toFixed(2)),
        transferInQty: Number(transferInQty.toFixed(2)),
        dealingQty: Number(dealingQty.toFixed(2)),
        transferOutQty: Number(transferOutQty.toFixed(2)),
        closingStock,
        openingValue: Math.round(openingStock * rate),
        dealingValue: Math.round(dealingQty * rate),
        closingValue: Math.round(closingStock * rate)
      };
    })
    .filter(r => divFilter === 'all' || r.division === divFilter);
}

async function fetchStockLedgerFromServer() {
  try {
    const params = new URLSearchParams({
      projectId: state.selectedProjectId || 'all',
      division: state.stockRegisterDivision || 'all',
      from: state.stockRegisterFrom || '',
      to: state.stockRegisterTo || ''
    });
    const res = await apiFetch(`/api/stock-ledger?${params.toString()}`);
    if (!res.ok) return;
    const data = await res.json();
    state.stockLedgerData = data;
    if (state.activeTab === 'stock-register') {
      renderStockRegister(document.getElementById('tab-content-area'), true);
    }
  } catch (err) {
    console.warn('Stock ledger fetch failed, using local mirror:', err);
  }
}

function renderStockRegister(container, skipFetch = false) {
  if (!skipFetch && !state.stockLedgerData) {
    fetchStockLedgerFromServer();
  }

  const rows = (state.stockLedgerData && state.stockLedgerData.rows)
    ? state.stockLedgerData.rows
    : computeLocalStockRegisterRows();

  const openingValueTotal = rows.reduce((s, r) => s + (r.openingValue || 0), 0);
  const dealingValueTotal = rows.reduce((s, r) => s + (r.dealingValue || 0), 0);
  const closingValueTotal = rows.reduce((s, r) => s + (r.closingValue || 0), 0);
  const godownValueTotal = rows.filter(r => r.isGodown).reduce((s, r) => s + (r.closingValue || 0), 0);
  const siteValueTotal = rows.filter(r => !r.isGodown).reduce((s, r) => s + (r.closingValue || 0), 0);
  const isDirector = state.auth?.role === 'director';

  // Division valuation summary across current site selection (unfiltered by division pill)
  const allSiteRows = computeLocalStockRegisterRows();
  const divisionBreakdown = MATERIAL_DIVISIONS.map(div => {
    const divItems = (state.inventory || [])
      .filter(i => (state.selectedProjectId === 'all' || i.projectId === state.selectedProjectId) && getItemDivision(i) === div);
    const val = divItems.reduce((s, i) => s + ((Number(i.quantity) || 0) * getItemRate(i)), 0);
    return { division: div, count: divItems.length, value: Math.round(val) };
  });

  container.innerHTML = `
    <div class="content-header-row" style="margin-bottom:1rem;">
      <div>
        <h2 style="font-size:1.35rem;font-weight:800;display:flex;align-items:center;gap:0.5rem;">
          📒 Stock Register — Opening Stock, Dealing, Transfers &amp; Closing Stock
        </h2>
        <p style="font-size:0.8rem;color:var(--text-muted);margin-top:2px;">
          Reconcile Opening Stock + Inward + Godown/Site Transfers − Stock Dealing/Consumption = Closing Stock across all 6 Material Divisions.
        </p>
      </div>
      <div style="display:flex;gap:0.4rem;flex-wrap:wrap;align-items:center;">
        <button class="btn btn-sm btn-secondary" onclick="openInwardModal()">📥 Receive Stock</button>
        <button class="btn btn-sm btn-outline" onclick="openOutwardModal()">📤 Deal / Issue Stock</button>
        <button class="btn btn-sm btn-outline" onclick="openTransferModal()">🔄 Site / Godown Transfer</button>
        <button class="btn btn-sm" onclick="exportCSV('stock-ledger')">📥 Stock Register CSV</button>
      </div>
    </div>

    <!-- Period & Division Filters -->
    <div class="content-card" style="padding:0.85rem 1rem;margin-bottom:1rem;">
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:0.75rem;">
        <div style="display:flex;gap:0.35rem;flex-wrap:wrap;align-items:center;">
          <span style="font-size:0.75rem;font-weight:700;color:var(--text-muted);margin-right:0.2rem;">Division:</span>
          <button class="btn btn-xs ${state.stockRegisterDivision === 'all' ? 'btn-primary' : 'btn-outline'}" onclick="setStockRegisterDivision('all')">All Divisions</button>
          ${MATERIAL_DIVISIONS.map(div => `
            <button class="btn btn-xs ${state.stockRegisterDivision === div ? 'btn-primary' : 'btn-outline'}" onclick="setStockRegisterDivision('${div}')">${div}</button>
          `).join('')}
        </div>
        <div style="display:flex;gap:0.45rem;align-items:center;flex-wrap:wrap;">
          <label style="font-size:0.74rem;color:var(--text-muted);">From:</label>
          <input type="date" id="sr-from-date" class="form-control form-control-sm" style="width:140px;" value="${state.stockRegisterFrom || ''}" onchange="setStockRegisterDateRange()">
          <label style="font-size:0.74rem;color:var(--text-muted);">To:</label>
          <input type="date" id="sr-to-date" class="form-control form-control-sm" style="width:140px;" value="${state.stockRegisterTo || ''}" onchange="setStockRegisterDateRange()">
          ${(state.stockRegisterFrom || state.stockRegisterTo) ? `<button class="btn btn-xs btn-outline" onclick="clearStockRegisterDates()">Clear Dates</button>` : ''}
        </div>
      </div>
    </div>

    <!-- Opening / Dealing / Godown / Closing KPI Strip -->
    <div style="display:grid;grid-template-columns:repeat(auto-fit, minmax(185px, 1fr));gap:0.75rem;margin-bottom:1rem;">
      <div class="stat-card">
        <div class="stat-title">Opening Stock Value</div>
        <div class="stat-value">${formatCompactCurrency(openingValueTotal)}</div>
        <div class="stat-sub">${formatCurrency(openingValueTotal)}</div>
      </div>
      <div class="stat-card">
        <div class="stat-title">Stock Dealt / Consumed (-)</div>
        <div class="stat-value" style="color:var(--warning);">${formatCompactCurrency(dealingValueTotal)}</div>
        <div class="stat-sub">${formatCurrency(dealingValueTotal)}</div>
      </div>
      <div class="stat-card">
        <div class="stat-title">Closing Stock Value (=)</div>
        <div class="stat-value" style="color:var(--primary);">${formatCompactCurrency(closingValueTotal)}</div>
        <div class="stat-sub">${formatCurrency(closingValueTotal)}</div>
      </div>
      <div class="stat-card">
        <div class="stat-title">🏭 Godown vs Active Sites</div>
        <div class="stat-value" style="font-size:1.05rem;">${formatCompactCurrency(godownValueTotal)} <span style="color:var(--text-muted);font-size:0.8rem;">Godown</span></div>
        <div class="stat-sub">Sites Stock: <strong>${formatCurrency(siteValueTotal)}</strong></div>
      </div>
    </div>

    <!-- Material Division Breakdown Cards -->
    <div style="display:grid;grid-template-columns:repeat(auto-fit, minmax(155px, 1fr));gap:0.65rem;margin-bottom:1.1rem;">
      ${divisionBreakdown.map(db => `
        <div class="content-card" style="margin-bottom:0;padding:0.7rem 0.85rem;cursor:pointer;border-color:${state.stockRegisterDivision === db.division ? 'var(--primary)' : 'var(--border)'};" onclick="setStockRegisterDivision('${db.division}')">
          <div style="font-size:0.72rem;font-weight:700;color:var(--text-muted);">${db.division}</div>
          <div style="font-size:1.05rem;font-weight:800;color:var(--text-main);margin:0.15rem 0;">${formatCompactCurrency(db.value)}</div>
          <div style="font-size:0.7rem;color:var(--primary);">${db.count} Material SKUs</div>
        </div>
      `).join('')}
    </div>

    <!-- Opening -> Dealing -> Closing Reconciliation Table -->
    <div class="content-card">
      <div class="card-header" style="display:flex;justify-content:space-between;align-items:center;">
        <span class="card-title">Opening Stock &amp; Closing Stock Reconciliation Ledger (${rows.length} Materials)</span>
        <span style="font-size:0.75rem;color:var(--text-muted);">Formula: Opening + Inward + Transfer In − Dealing/Issued − Transfer Out = Closing</span>
      </div>
      <div class="table-responsive">
        <table class="data-table">
          <thead>
            <tr>
              <th>Material &amp; Division</th>
              <th>Site / Godown</th>
              <th style="text-align:right;">Opening Stock</th>
              <th style="text-align:right;">Inward (+)</th>
              <th style="text-align:right;">Transfer In (+)</th>
              <th style="text-align:right;">Dealing / Issued (-)</th>
              <th style="text-align:right;">Transfer Out (-)</th>
              <th style="text-align:right;">Closing Stock (=)</th>
              <th style="text-align:right;">Closing Value</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            ${rows.length === 0 ? `
              <tr>
                <td colspan="10" style="text-align:center;padding:2rem;color:var(--text-muted);">No stock items match these filters.</td>
              </tr>
            ` : rows.map(r => `
              <tr>
                <td>
                  <div class="cell-bold">${r.name}</div>
                  <div class="cell-sub"><span class="badge badge-info" style="font-size:0.68rem;">${r.division}</span> • ${r.unit}</div>
                </td>
                <td>
                  <span class="project-code-tag">${r.isGodown ? '🏭 GODOWN' : '📍'} ${r.projectCode}</span>
                  <div class="cell-sub" style="max-width:130px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${r.projectName}</div>
                </td>
                <td style="text-align:right;font-weight:700;">
                  ${formatQty(r.openingStock)}
                  ${isDirector ? `<button class="btn btn-xs" style="padding:1px 4px;margin-left:3px;" title="Set Opening Stock" onclick="promptSetOpeningStock('${r.itemId}', ${r.openingStock})">✏️</button>` : ''}
                </td>
                <td style="text-align:right;color:var(--success);font-weight:600;">+${formatQty(r.inwardQty)}</td>
                <td style="text-align:right;color:var(--info);font-weight:600;">+${formatQty(r.transferInQty)}</td>
                <td style="text-align:right;color:var(--warning);font-weight:700;">-${formatQty(r.dealingQty)}</td>
                <td style="text-align:right;color:var(--danger);font-weight:600;">-${formatQty(r.transferOutQty)}</td>
                <td style="text-align:right;">
                  <span class="badge ${r.closingStock <= 0 ? 'badge-danger' : 'badge-success'}" style="font-weight:800;">
                    ${formatQty(r.closingStock)} ${r.unit}
                  </span>
                </td>
                <td style="text-align:right;font-weight:700;color:var(--primary);">${formatCurrency(r.closingValue)}</td>
                <td>
                  <div style="display:flex;gap:0.25rem;">
                    <button class="btn btn-xs btn-outline" title="Deal / Issue Stock" onclick="openDealStockForItem('${r.itemId}')">📤 Deal</button>
                    <button class="btn btn-xs btn-outline" title="Transfer Site / Godown" onclick="openTransferModalForItem('${r.itemId}')">🔄</button>
                  </div>
                </td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    </div>
  `;
}

function setStockRegisterDivision(div) {
  state.stockRegisterDivision = div;
  state.stockLedgerData = null;
  renderActiveTab();
}

function setStockRegisterDateRange() {
  state.stockRegisterFrom = document.getElementById('sr-from-date')?.value || '';
  state.stockRegisterTo = document.getElementById('sr-to-date')?.value || '';
  state.stockLedgerData = null;
  renderActiveTab();
}

function clearStockRegisterDates() {
  state.stockRegisterFrom = '';
  state.stockRegisterTo = '';
  state.stockLedgerData = null;
  renderActiveTab();
}

async function promptSetOpeningStock(itemId, currentVal) {
  const input = prompt('Enter exact Opening Stock baseline quantity:', String(currentVal));
  if (input === null) return;
  const val = Number(input);
  if (!Number.isFinite(val) || val < 0) {
    showToast('Please enter a valid non-negative number', 'error');
    return;
  }
  try {
    const res = await apiFetch('/api/stock/set-opening', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ itemId, openingStock: val })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to update opening stock');
    showToast(data.message || 'Opening stock updated', 'success');
    state.stockLedgerData = null;
    await loadData();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

// ====================================================
// 6c. CASH FLOW, SITE-WISE EXPENSES, EXTRA LABOUR & EXTRA MISC CALCULATOR
// ====================================================
async function fetchCashFlowStatement() {
  try {
    const params = new URLSearchParams({
      projectId: state.selectedProjectId || 'all',
      from: state.cashFlowFrom || '',
      to: state.cashFlowTo || ''
    });
    const res = await apiFetch(`/api/cash-flow?${params.toString()}`);
    if (!res.ok) return;
    const data = await res.json();
    state.cashFlowData = data;
    if (state.activeTab === 'cash-flow') {
      renderCashFlowAndExpenses(document.getElementById('tab-content-area'), true);
    }
  } catch (err) {
    console.warn('Cash flow fetch failed:', err);
  }
}

function computeLocalCashFlowFallback() {
  const siteExps = state.siteExpenses || [];
  const cfManual = state.cashFlowEntries || [];
  const siteBreakdown = (state.projects || []).map(p => {
    const siteItems = (state.inventory || []).filter(i => i.projectId === p.id);
    const closingStockValue = siteItems.reduce((s, i) => s + ((Number(i.quantity) || 0) * getItemRate(i)), 0);
    const exps = siteExps.filter(e => e.projectId === p.id);
    const extraLabourTotal = exps.filter(e => e.expenseType === 'Extra Labour').reduce((s, e) => s + (Number(e.amount) || 0), 0);
    const extraMiscTotal = exps.filter(e => e.expenseType !== 'Extra Labour').reduce((s, e) => s + (Number(e.amount) || 0), 0);
    const payrollPaid = (state.salaryPayments || []).filter(sp => sp.projectId === p.id).reduce((s, sp) => s + (Number(sp.amount) || 0), 0);
    const supplierPaid = (state.vendorBills || []).filter(b => b.projectId === p.id).reduce((s, b) => s + (Number(b.paidAmount) || 0), 0);
    const directOutflow = cfManual.filter(c => c.projectId === p.id && c.flowType === 'OUTFLOW').reduce((s, c) => s + (Number(c.amount) || 0), 0);
    const flatInflow = (state.flats || []).filter(f => f.projectId === p.id && f.buyer).reduce((s, f) => s + (f.milestones || []).filter(m => m.status === 'paid').reduce((ms, m) => ms + (Number(m.amount) || 0), 0), 0);
    const directInflow = cfManual.filter(c => c.projectId === p.id && c.flowType === 'INFLOW').reduce((s, c) => s + (Number(c.amount) || 0), 0);
    const totalSiteExpense = payrollPaid + supplierPaid + extraLabourTotal + extraMiscTotal + directOutflow;
    const siteInflow = flatInflow + directInflow;
    return {
      projectId: p.id,
      code: p.code,
      name: p.name,
      isGodown: isGodownProject(p),
      stockItemCount: siteItems.length,
      closingStockValue: Math.round(closingStockValue),
      payrollPaid: Math.round(payrollPaid),
      supplierPaid: Math.round(supplierPaid),
      extraLabourTotal: Math.round(extraLabourTotal),
      extraMiscTotal: Math.round(extraMiscTotal),
      directOutflow: Math.round(directOutflow),
      totalSiteExpense: Math.round(totalSiteExpense),
      siteInflow: Math.round(siteInflow),
      netCashPosition: Math.round(siteInflow - totalSiteExpense)
    };
  });

  const extraLabourTotal = siteBreakdown.reduce((s, x) => s + x.extraLabourTotal, 0);
  const extraMiscTotal = siteBreakdown.reduce((s, x) => s + x.extraMiscTotal, 0);
  const allInflow = cfManual.filter(c => c.flowType === 'INFLOW').reduce((s, c) => s + (Number(c.amount) || 0), 0)
    + (state.flats || []).filter(f => f.buyer).reduce((s, f) => s + (f.milestones || []).filter(m => m.status === 'paid').reduce((ms, m) => ms + (Number(m.amount) || 0), 0), 0);
  const allOutflow = siteBreakdown.reduce((s, x) => s + x.totalSiteExpense, 0)
    + cfManual.filter(c => c.projectId === 'all' && c.flowType === 'OUTFLOW').reduce((s, c) => s + (Number(c.amount) || 0), 0);

  return {
    summary: {
      totalInflow: Math.round(allInflow),
      totalOutflow: Math.round(allOutflow),
      netCashFlow: Math.round(allInflow - allOutflow),
      extraLabourTotal: Math.round(extraLabourTotal),
      extraMiscTotal: Math.round(extraMiscTotal),
      totalExtraSiteExpenses: Math.round(extraLabourTotal + extraMiscTotal)
    },
    siteBreakdown,
    events: []
  };
}

function renderCashFlowAndExpenses(container, skipFetch = false) {
  if (!skipFetch && !state.cashFlowData) {
    fetchCashFlowStatement();
  }

  const cf = state.cashFlowData || computeLocalCashFlowFallback();
  const sum = cf.summary || {};
  const siteBreakdown = cf.siteBreakdown || [];
  const totalClosingStockVal = siteBreakdown.reduce((s, x) => s + (x.closingStockValue || 0), 0);

  let expList = [...(state.siteExpenses || [])];
  if (state.selectedProjectId !== 'all') {
    expList = expList.filter(e => e.projectId === state.selectedProjectId);
  }
  if (state.expenseFilterType !== 'all') {
    expList = expList.filter(e => e.expenseType === state.expenseFilterType);
  }
  expList.sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));

  let events = [...(cf.events || [])];
  if (state.cashFlowFilterType !== 'all') {
    events = events.filter(e => e.flowType === state.cashFlowFilterType);
  }

  container.innerHTML = `
    <div class="content-header-row" style="margin-bottom:1rem;">
      <div>
        <h2 style="font-size:1.35rem;font-weight:800;display:flex;align-items:center;gap:0.5rem;">
          💸 Cash Flow, Site-Wise Expense &amp; Extra Labour / Misc Calculator
        </h2>
        <p style="font-size:0.8rem;color:var(--text-muted);margin-top:2px;">
          Real-time cash inflows vs outflows, site-wise Closing Stock vs Total Expenses, and automated Extra Labour &amp; Extra Misc calculations.
        </p>
      </div>
      <div style="display:flex;gap:0.4rem;flex-wrap:wrap;">
        <button class="btn btn-primary btn-sm" onclick="openSiteExpenseModal('', 'Extra Labour')">👷 + Extra Labour / Misc</button>
        <button class="btn btn-secondary btn-sm" onclick="openCashFlowModal()">💸 + Cash Inflow / Outflow</button>
        <button class="btn btn-sm" onclick="exportCSV('site-expenses')">📥 Extra Expense CSV</button>
        <button class="btn btn-sm" onclick="exportCSV('cash-flow')">📥 Cash Flow CSV</button>
      </div>
    </div>

    <!-- Date Range Bar -->
    <div class="content-card" style="padding:0.75rem 1rem;margin-bottom:1rem;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:0.65rem;">
      <div style="font-size:0.8rem;font-weight:700;">
        Scope: <span style="color:var(--primary);">${state.selectedProjectId === 'all' ? 'All Construction Sites & Central Godown' : (state.projects.find(p => p.id === state.selectedProjectId)?.name || state.selectedProjectId)}</span>
      </div>
      <div style="display:flex;gap:0.45rem;align-items:center;flex-wrap:wrap;">
        <label style="font-size:0.74rem;color:var(--text-muted);">From:</label>
        <input type="date" id="cf-from-date" class="form-control form-control-sm" style="width:140px;" value="${state.cashFlowFrom || ''}" onchange="setCashFlowDateRange()">
        <label style="font-size:0.74rem;color:var(--text-muted);">To:</label>
        <input type="date" id="cf-to-date" class="form-control form-control-sm" style="width:140px;" value="${state.cashFlowTo || ''}" onchange="setCashFlowDateRange()">
        ${(state.cashFlowFrom || state.cashFlowTo) ? `<button class="btn btn-xs btn-outline" onclick="clearCashFlowDates()">Clear Dates</button>` : ''}
      </div>
    </div>

    <!-- 6 Financial Cash Flow & Extra Expense KPIs -->
    <div style="display:grid;grid-template-columns:repeat(auto-fit, minmax(175px, 1fr));gap:0.75rem;margin-bottom:1.15rem;">
      <div class="stat-card">
        <div class="stat-title">Total Cash Inflow (+)</div>
        <div class="stat-value" style="color:var(--success);">${formatCompactCurrency(sum.totalInflow || 0)}</div>
        <div class="stat-sub">${formatCurrency(sum.totalInflow || 0)}</div>
      </div>
      <div class="stat-card">
        <div class="stat-title">Total Cash Outflow (-)</div>
        <div class="stat-value" style="color:var(--danger);">${formatCompactCurrency(sum.totalOutflow || 0)}</div>
        <div class="stat-sub">${formatCurrency(sum.totalOutflow || 0)}</div>
      </div>
      <div class="stat-card">
        <div class="stat-title">Net Cash Flow Balance</div>
        <div class="stat-value" style="color:${(sum.netCashFlow || 0) >= 0 ? 'var(--success)' : 'var(--danger)'};">${formatCompactCurrency(sum.netCashFlow || 0)}</div>
        <div class="stat-sub">${formatCurrency(sum.netCashFlow || 0)}</div>
      </div>
      <div class="stat-card">
        <div class="stat-title">Site Extra Labour Calculated</div>
        <div class="stat-value" style="color:var(--warning);">${formatCompactCurrency(sum.extraLabourTotal || 0)}</div>
        <div class="stat-sub">${formatCurrency(sum.extraLabourTotal || 0)}</div>
      </div>
      <div class="stat-card">
        <div class="stat-title">Site Extra Misc Calculated</div>
        <div class="stat-value" style="color:var(--info);">${formatCompactCurrency(sum.extraMiscTotal || 0)}</div>
        <div class="stat-sub">${formatCurrency(sum.extraMiscTotal || 0)}</div>
      </div>
      <div class="stat-card">
        <div class="stat-title">Combined Extra Expense</div>
        <div class="stat-value" style="color:var(--primary);">${formatCompactCurrency(sum.totalExtraSiteExpenses || 0)}</div>
        <div class="stat-sub">Stock Held: <strong>${formatCompactCurrency(totalClosingStockVal)}</strong></div>
      </div>
    </div>

    <!-- Site-Wise Expense, Extra Labour, Extra Misc & Stock Value Table -->
    <div class="content-card" style="margin-bottom:1.15rem;">
      <div class="card-header" style="display:flex;justify-content:space-between;align-items:center;">
        <span class="card-title">🏗️ Site-Wise Expense, Extra Labour / Misc &amp; Closing Stock Summary</span>
        <span class="badge badge-info">${siteBreakdown.length} Locations</span>
      </div>
      <div class="table-responsive">
        <table class="data-table">
          <thead>
            <tr>
              <th>Site / Godown</th>
              <th style="text-align:right;">Closing Stock</th>
              <th style="text-align:right;">Regular Payroll</th>
              <th style="text-align:right;">Supplier Bills Paid</th>
              <th style="text-align:right;">Extra Labour</th>
              <th style="text-align:right;">Extra Misc</th>
              <th style="text-align:right;">Total Site Expense</th>
              <th style="text-align:right;">Cash Inflow</th>
              <th>Quick Log</th>
            </tr>
          </thead>
          <tbody>
            ${siteBreakdown.map(sb => `
              <tr>
                <td>
                  <div class="cell-bold" style="cursor:pointer;" onclick="openSiteDetail('${sb.projectId}')">
                    ${sb.isGodown ? '🏭 GODOWN' : '📍'} ${sb.code} — ${sb.name}
                  </div>
                  <div class="cell-sub">${sb.stockItemCount} Stock SKUs held</div>
                </td>
                <td style="text-align:right;font-weight:700;color:var(--primary);">${formatCurrency(sb.closingStockValue)}</td>
                <td style="text-align:right;">${formatCurrency(sb.payrollPaid)}</td>
                <td style="text-align:right;">${formatCurrency(sb.supplierPaid)}</td>
                <td style="text-align:right;font-weight:700;color:var(--warning);">${formatCurrency(sb.extraLabourTotal)}</td>
                <td style="text-align:right;font-weight:700;color:var(--info);">${formatCurrency(sb.extraMiscTotal)}</td>
                <td style="text-align:right;font-weight:800;color:var(--danger);">${formatCurrency(sb.totalSiteExpense)}</td>
                <td style="text-align:right;font-weight:700;color:var(--success);">${formatCurrency(sb.siteInflow)}</td>
                <td>
                  <button class="btn btn-xs btn-outline" onclick="openSiteExpenseModal('${sb.projectId}', 'Extra Labour')">+ Expense</button>
                </td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    </div>

    <!-- Site-Wise Extra Labour & Extra Misc Ledger -->
    <div class="content-card" style="margin-bottom:1.15rem;">
      <div class="card-header" style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:0.5rem;">
        <span class="card-title">👷 Site-Wise Extra Labour &amp; Extra Misc Expense Register (${expList.length})</span>
        <div style="display:flex;gap:0.35rem;flex-wrap:wrap;">
          <button class="btn btn-xs ${state.expenseFilterType === 'all' ? 'btn-primary' : 'btn-outline'}" onclick="setExpenseTypeFilter('all')">All Types</button>
          <button class="btn btn-xs ${state.expenseFilterType === 'Extra Labour' ? 'btn-primary' : 'btn-outline'}" onclick="setExpenseTypeFilter('Extra Labour')">👷 Extra Labour</button>
          <button class="btn btn-xs ${state.expenseFilterType === 'Extra Misc' ? 'btn-primary' : 'btn-outline'}" onclick="setExpenseTypeFilter('Extra Misc')">🧾 Extra Misc</button>
          <button class="btn btn-xs ${state.expenseFilterType === 'Transport / Unloading' ? 'btn-primary' : 'btn-outline'}" onclick="setExpenseTypeFilter('Transport / Unloading')">🚚 Cartage</button>
          <button class="btn btn-xs ${state.expenseFilterType === 'Machinery / Rent' ? 'btn-primary' : 'btn-outline'}" onclick="setExpenseTypeFilter('Machinery / Rent')">⚙️ Machinery</button>
        </div>
      </div>
      <div class="table-responsive">
        <table class="data-table">
          <thead>
            <tr>
              <th>Date</th>
              <th>Site / Godown</th>
              <th>Expense Type</th>
              <th>Description &amp; Notes</th>
              <th>Workers × Rate</th>
              <th>Paid To / Mode</th>
              <th style="text-align:right;">Amount</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            ${expList.length === 0 ? `
              <tr><td colspan="8" style="text-align:center;padding:1.5rem;color:var(--text-muted);">No extra labour or misc expenses recorded for this selection.</td></tr>
            ` : expList.map(exp => {
              const p = state.projects.find(pr => pr.id === exp.projectId);
              return `
                <tr>
                  <td><strong>${formatDate(exp.date)}</strong><div class="cell-sub">${exp.receiptNo || ''}</div></td>
                  <td><span class="project-code-tag">${p?.code || exp.projectId}</span></td>
                  <td><span class="badge ${exp.expenseType === 'Extra Labour' ? 'badge-warning' : 'badge-info'}">${exp.expenseType}</span></td>
                  <td><div class="cell-bold">${exp.title}</div><div class="cell-sub">${exp.remarks || ''}</div></td>
                  <td>${exp.workerCount > 0 ? `${exp.workerCount} × ${formatCurrency(exp.ratePerWorker || 0)}` : '—'}</td>
                  <td><div>${exp.paidTo || 'Site Petty Cash'}</div><div class="cell-sub">${exp.paymentMode || 'Cash'}</div></td>
                  <td style="text-align:right;font-weight:800;color:var(--danger);">${formatCurrency(exp.amount)}</td>
                  <td><button class="btn btn-danger btn-xs" onclick="deleteSiteExpense('${exp.id}')">🗑️</button></td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>
      </div>
    </div>

    <!-- Unified Cash Flow Transaction Log -->
    <div class="content-card">
      <div class="card-header" style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:0.5rem;">
        <span class="card-title">📊 Consolidated Cash Flow Statement (${events.length} Movements)</span>
        <div style="display:flex;gap:0.35rem;">
          <button class="btn btn-xs ${state.cashFlowFilterType === 'all' ? 'btn-primary' : 'btn-outline'}" onclick="setCashFlowTypeFilter('all')">All</button>
          <button class="btn btn-xs ${state.cashFlowFilterType === 'INFLOW' ? 'btn-primary' : 'btn-outline'}" onclick="setCashFlowTypeFilter('INFLOW')">🟢 Inflows (+)</button>
          <button class="btn btn-xs ${state.cashFlowFilterType === 'OUTFLOW' ? 'btn-primary' : 'btn-outline'}" onclick="setCashFlowTypeFilter('OUTFLOW')">🔴 Outflows (-)</button>
        </div>
      </div>
      <div class="table-responsive">
        <table class="data-table">
          <thead>
            <tr>
              <th>Date</th>
              <th>Flow</th>
              <th>Site / Scope</th>
              <th>Source &amp; Category</th>
              <th>Description &amp; Party</th>
              <th>Mode / Ref</th>
              <th style="text-align:right;">Amount</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            ${events.length === 0 ? `
              <tr><td colspan="8" style="text-align:center;padding:1.5rem;color:var(--text-muted);">No cash flow events match this filter.</td></tr>
            ` : events.map(ev => {
              const p = state.projects.find(pr => pr.id === ev.projectId);
              const isIn = ev.flowType === 'INFLOW';
              return `
                <tr>
                  <td><strong>${formatDate(ev.date)}</strong></td>
                  <td><span class="badge ${isIn ? 'badge-success' : 'badge-danger'}">${isIn ? '🟢 INFLOW' : '🔴 OUTFLOW'}</span></td>
                  <td><span class="project-code-tag">${ev.projectId === 'all' ? 'ALL SITES' : (p?.code || ev.projectId)}</span></td>
                  <td><div class="cell-bold">${ev.source}</div><div class="cell-sub">${ev.category}</div></td>
                  <td><div class="cell-bold">${ev.description}</div><div class="cell-sub">${ev.partyName || ''}</div></td>
                  <td><div>${ev.paymentMode || 'Cash'}</div><div class="cell-sub">${ev.refNo || ''}</div></td>
                  <td style="text-align:right;font-weight:800;color:${isIn ? 'var(--success)' : 'var(--danger)'};">${isIn ? '+' : '-'}${formatCurrency(ev.amount)}</td>
                  <td>
                    ${ev.editable && ev.collection === 'cashFlowEntries'
                      ? `<button class="btn btn-danger btn-xs" onclick="deleteCashFlowEntry('${ev.id}')">🗑️</button>`
                      : (ev.editable && ev.collection === 'siteExpenses'
                        ? `<button class="btn btn-danger btn-xs" onclick="deleteSiteExpense('${ev.id}')">🗑️</button>`
                        : '<span style="font-size:0.7rem;color:var(--text-muted);">Auto</span>')}
                  </td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>
      </div>
    </div>
  `;
}

function setCashFlowDateRange() {
  state.cashFlowFrom = document.getElementById('cf-from-date')?.value || '';
  state.cashFlowTo = document.getElementById('cf-to-date')?.value || '';
  state.cashFlowData = null;
  renderActiveTab();
}

function clearCashFlowDates() {
  state.cashFlowFrom = '';
  state.cashFlowTo = '';
  state.cashFlowData = null;
  renderActiveTab();
}

function setExpenseTypeFilter(t) {
  state.expenseFilterType = t;
  renderActiveTab();
}

function setCashFlowTypeFilter(t) {
  state.cashFlowFilterType = t;
  renderActiveTab();
}

function openSiteExpenseModal(projectId = '', defaultType = 'Extra Labour') {
  updateHeaderSelectors();
  const projSel = document.getElementById('exp-project-id');
  const typeSel = document.getElementById('exp-type');
  const dateInput = document.getElementById('exp-date');
  if (projSel && projectId) projSel.value = projectId;
  else if (projSel && state.selectedProjectId && state.selectedProjectId !== 'all') projSel.value = state.selectedProjectId;
  if (typeSel) {
    typeSel.value = defaultType;
    toggleExtraLabourCalculator(defaultType);
  }
  if (dateInput) dateInput.value = new Date().toISOString().slice(0, 10);
  openModal('modal-add-site-expense');
}

function toggleExtraLabourCalculator(expType) {
  const workersEl = document.getElementById('exp-worker-count');
  const rateEl = document.getElementById('exp-worker-rate');
  const isLabour = expType === 'Extra Labour';
  if (workersEl) workersEl.disabled = !isLabour;
  if (rateEl) rateEl.disabled = !isLabour;
  if (!isLabour && workersEl) workersEl.value = 0;
}

function recalcExtraLabourAmount() {
  const workers = Number(document.getElementById('exp-worker-count')?.value) || 0;
  const rate = Number(document.getElementById('exp-worker-rate')?.value) || 0;
  const amtEl = document.getElementById('exp-amount');
  if (workers > 0 && rate > 0 && amtEl) {
    amtEl.value = Math.round(workers * rate);
  }
}

async function submitSiteExpenseForm(e) {
  e.preventDefault();
  const payload = {
    projectId: document.getElementById('exp-project-id').value,
    expenseType: document.getElementById('exp-type').value,
    title: document.getElementById('exp-title').value.trim(),
    workerCount: Number(document.getElementById('exp-worker-count')?.value) || 0,
    ratePerWorker: Number(document.getElementById('exp-worker-rate')?.value) || 0,
    date: document.getElementById('exp-date').value,
    amount: Number(document.getElementById('exp-amount').value),
    paymentMode: document.getElementById('exp-mode').value,
    receiptNo: document.getElementById('exp-receipt').value.trim(),
    paidTo: document.getElementById('exp-paid-to').value.trim(),
    remarks: document.getElementById('exp-remarks').value.trim()
  };
  try {
    const res = await apiFetch('/api/site-expenses', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to save site expense');
    showToast(data.message || 'Site expense recorded!', 'success');
    document.getElementById('form-add-site-expense')?.reset();
    closeModal('modal-add-site-expense');
    await loadData();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function deleteSiteExpense(expId) {
  if (!confirm('Delete this site extra expense record?')) return;
  try {
    const res = await apiFetch(`/api/site-expenses/${expId}`, { method: 'DELETE' });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Failed to delete expense');
    showToast('Expense removed', 'info');
    await loadData();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

function openCashFlowModal() {
  updateHeaderSelectors();
  const dateInput = document.getElementById('cf-date');
  if (dateInput) dateInput.value = new Date().toISOString().slice(0, 10);
  const projSel = document.getElementById('cf-project-id');
  if (projSel && state.selectedProjectId && state.selectedProjectId !== 'all') {
    projSel.value = state.selectedProjectId;
  }
  openModal('modal-add-cashflow');
}

async function submitCashFlowForm(e) {
  e.preventDefault();
  const payload = {
    flowType: document.getElementById('cf-flow-type').value,
    projectId: document.getElementById('cf-project-id').value,
    date: document.getElementById('cf-date').value,
    category: document.getElementById('cf-category').value,
    amount: Number(document.getElementById('cf-amount').value),
    description: document.getElementById('cf-description').value.trim(),
    partyName: document.getElementById('cf-party').value.trim(),
    paymentMode: document.getElementById('cf-mode').value,
    refNo: document.getElementById('cf-ref').value.trim()
  };
  try {
    const res = await apiFetch('/api/cash-flow', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to log cash flow');
    showToast(data.message || 'Cash flow entry logged!', 'success');
    document.getElementById('form-add-cashflow')?.reset();
    closeModal('modal-add-cashflow');
    await loadData();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function deleteCashFlowEntry(cfId) {
  if (!confirm('Remove this cash flow ledger entry?')) return;
  try {
    const res = await apiFetch(`/api/cash-flow/${cfId}`, { method: 'DELETE' });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Failed to remove entry');
    showToast('Cash flow entry removed', 'info');
    await loadData();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

// ----------------------------------------------------
// SHORTCUT API ACTIONS
// ----------------------------------------------------

async function quickAdjustStock(itemId, delta) {
  try {
    const res = await apiFetch(`/api/inventory/${itemId}/quick-adjust`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        delta,
        reason: `Quick shortcut adjustment (${delta > 0 ? '+' : ''}${delta})`
      })
    });

    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.error || 'Failed to adjust stock');
    }

    const data = await res.json();
    showToast(`${data.item.name}: ${delta > 0 ? '+' : ''}${delta} ${data.item.unit} ➜ Now: ${data.newQty} ${data.item.unit}`, 'success');
    await loadData();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function quickAdjustStaff(projectId, delta) {
  try {
    const res = await apiFetch(`/api/projects/${projectId}/quick-staff`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ delta })
    });

    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.error || 'Failed to update staff count');
    }

    const data = await res.json();
    showToast(`Staff updated: ${data.project.name} ➜ ${data.project.staffDeployed} / ${data.project.staffNeeded} workers`, 'info');
    await loadData();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

// 1-Click Catalog Modal Handler
function openPresetsModal() {
  updateHeaderSelectors();
  renderPresetCatalog();
  openModal('modal-presets-catalog');
}

function renderPresetCatalog() {
  const container = document.getElementById('presets-catalog-container');
  if (!container) return;

  let presets = state.presets;
  if (state.presetFilterCategory && state.presetFilterCategory !== 'all') {
    presets = presets.filter(p => p.category === state.presetFilterCategory);
  }
  if (state.presetSearchQuery) {
    presets = presets.filter(p =>
      p.name.toLowerCase().includes(state.presetSearchQuery.toLowerCase()) ||
      p.category.toLowerCase().includes(state.presetSearchQuery.toLowerCase())
    );
  }

  container.innerHTML = presets.map(p => {
    const rate = getPresetRate(p);

    return `
      <div class="preset-item-card">
        <div>
          <div style="display:flex;justify-content:space-between;align-items:flex-start;">
            <span class="badge badge-neutral">${p.category}</span>
            ${p.popular ? `<span class="badge badge-warning" style="font-size:0.65rem;">★ Common</span>` : ''}
          </div>
          <h4 style="font-size:0.875rem;font-weight:700;margin:0.35rem 0 0.15rem 0;">${p.name}</h4>
          <p style="font-size:0.725rem;color:var(--text-muted);">${p.description || ''}</p>
        </div>

        <div style="margin:0.5rem 0;padding:0.45rem 0.6rem;background:var(--bg-subtle);border-radius:var(--radius-sm);display:flex;justify-content:space-between;align-items:center;">
          <div style="font-size:0.7rem;color:var(--text-muted);font-weight:600;">Est. Unit Rate:</div>
          <div style="font-size:0.9rem;font-weight:800;color:var(--primary);">${formatCurrency(rate)} / ${p.unit}</div>
        </div>

        <div style="display:flex;gap:0.35rem;align-items:center;">
          <input type="number" id="preset-qty-${p.id}" value="10" min="1" style="width:65px;padding:0.3rem 0.45rem;font-size:0.775rem;border:1px solid var(--border);border-radius:4px;">
          <button class="btn btn-primary btn-sm" style="flex:1;" onclick="addPresetToProject('${p.id}')">
            ⚡ 1-Click Add
          </button>
        </div>
      </div>
    `;
  }).join('');
}

async function addPresetToProject(presetId) {
  const projSelect = document.getElementById('preset-target-project');
  const targetProjId = projSelect ? projSelect.value : (state.selectedProjectId !== 'all' ? state.selectedProjectId : state.projects[0]?.id);

  if (!targetProjId) {
    showToast('Please select a target site project first', 'error');
    return;
  }

  const qtyInput = document.getElementById(`preset-qty-${presetId}`);
  const qty = qtyInput ? Number(qtyInput.value) : 10;

  try {
    const res = await apiFetch('/api/inventory/quick-add-preset', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        presetId,
        projectId: targetProjId,
        quantity: qty
      })
    });

    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.error || 'Failed to add preset material');
    }

    const data = await res.json();
    showToast(data.message || 'Added material to site project', 'success');
    closeAllModals();
    await loadData();
    switchTab('inventory');
  } catch (err) {
    showToast(err.message, 'error');
  }
}

function onPresetSearchChange(val) {
  state.presetSearchQuery = val;
  renderPresetCatalog();
}

function onPresetCategoryChange(val) {
  state.presetFilterCategory = val;
  renderPresetCatalog();
}

// Inter-site Stock Transfer
function openTransferModal() {
  updateHeaderSelectors();
  populateTransferSourceItems();
  openModal('modal-transfer-stock');
}

function openTransferModalForItem(itemId) {
  openTransferModal();
  const select = document.getElementById('transfer-source-item');
  if (select) {
    select.value = itemId;
    onTransferSourceItemChange();
  }
}

function populateTransferSourceItems(sourceFilterMode = 'all') {
  const itemSelect = document.getElementById('transfer-source-item');
  if (!itemSelect) return;

  let items = state.inventory.filter(i => i.quantity > 0);
  if (sourceFilterMode === 'godown') {
    const godownItems = items.filter(i => isGodownProject(state.projects.find(p => p.id === i.projectId)));
    if (godownItems.length > 0) items = godownItems;
  } else if (sourceFilterMode === 'site') {
    const siteItems = items.filter(i => !isGodownProject(state.projects.find(p => p.id === i.projectId)));
    if (siteItems.length > 0) items = siteItems;
  }

  itemSelect.innerHTML = `
    <option value="" disabled selected>Select source material (${sourceFilterMode === 'godown' ? 'Godown' : sourceFilterMode === 'site' ? 'Site' : 'Any Location'})...</option>
    ${items.map(item => {
      const p = state.projects.find(proj => proj.id === item.projectId);
      const tag = isGodownProject(p) ? '🏭 GODOWN' : '📍 SITE';
      return `
        <option value="${item.id}">
          ${tag}: ${item.name} (${formatQty(item.quantity)} ${item.unit} at ${p?.code || item.projectId})
        </option>
      `;
    }).join('')}
  `;
}


function presetTransferDirection(mode) {
  if (mode === 'godown-to-site') {
    populateTransferSourceItems('godown');
    const godownItem = state.inventory.find(i => i.quantity > 0 && isGodownProject(state.projects.find(p => p.id === i.projectId)));
    if (godownItem) {
      document.getElementById('transfer-source-item').value = godownItem.id;
      onTransferSourceItemChange('site');
    }
    showToast('Transfer Mode: Central Godown ➜ Active Site', 'info');
  } else if (mode === 'site-to-godown') {
    populateTransferSourceItems('site');
    const siteItem = state.inventory.find(i => i.quantity > 0 && !isGodownProject(state.projects.find(p => p.id === i.projectId)));
    if (siteItem) {
      document.getElementById('transfer-source-item').value = siteItem.id;
      onTransferSourceItemChange('godown');
    }
    showToast('Return Mode: Site Surplus ➜ Central Godown', 'info');
  } else {
    populateTransferSourceItems('site');
    const siteItem = state.inventory.find(i => i.quantity > 0 && !isGodownProject(state.projects.find(p => p.id === i.projectId)));
    if (siteItem) {
      document.getElementById('transfer-source-item').value = siteItem.id;
      onTransferSourceItemChange('site');
    }
    showToast('Transfer Mode: Active Site ➜ Active Site', 'info');
  }
}

function onTransferSourceItemChange(preferTarget = 'all') {
  const itemSelect = document.getElementById('transfer-source-item');
  const sourceProjBox = document.getElementById('transfer-source-project-name');
  const targetProjSelect = document.getElementById('transfer-target-project');
  const qtyInput = document.getElementById('transfer-quantity');
  const unitLabel = document.getElementById('transfer-unit-label');

  if (!itemSelect || !itemSelect.value) return;

  const item = state.inventory.find(i => i.id === itemSelect.value);
  if (!item) return;

  const p = state.projects.find(proj => proj.id === item.projectId);
  if (sourceProjBox) {
    sourceProjBox.textContent = `${isGodownProject(p) ? '🏭 GODOWN: ' : '📍 SITE: '}${p?.name} (Available: ${item.quantity} ${item.unit})`;
  }
  if (unitLabel) unitLabel.textContent = item.unit;
  if (qtyInput) {
    qtyInput.max = item.quantity;
    qtyInput.placeholder = `Max ${item.quantity}`;
  }

  if (targetProjSelect) {
    const candidates = state.projects.filter(proj => proj.id !== item.projectId);
    let defaultTargetId = '';
    if (preferTarget === 'godown') {
      defaultTargetId = candidates.find(c => isGodownProject(c))?.id || '';
    } else if (preferTarget === 'site') {
      defaultTargetId = candidates.find(c => !isGodownProject(c))?.id || '';
    }
    targetProjSelect.innerHTML = `
      <option value="" disabled ${!defaultTargetId ? 'selected' : ''}>Choose destination Site or Godown...</option>
      ${candidates.map(proj => `
        <option value="${proj.id}" ${proj.id === defaultTargetId ? 'selected' : ''}>${isGodownProject(proj) ? '🏭 GODOWN: ' : '📍 SITE: '}${proj.name} (${proj.code})</option>
      `).join('')}
    `;
  }
}

async function submitTransferForm(e) {
  e.preventDefault();
  const itemId = document.getElementById('transfer-source-item').value;
  const targetProjectId = document.getElementById('transfer-target-project').value;
  const transferQty = Number(document.getElementById('transfer-quantity').value);
  const challanNo = document.getElementById('transfer-challan-no').value;
  const vehicleNo = document.getElementById('transfer-vehicle-no').value;
  const receivedBy = document.getElementById('transfer-received-by').value;
  const notes = document.getElementById('transfer-notes').value;

  if (!itemId || !targetProjectId || transferQty <= 0) {
    showToast('Please fill all required transfer fields', 'error');
    return;
  }

  try {
    const res = await apiFetch('/api/transactions/transfer', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sourceItemId: itemId,
        targetProjectId,
        transferQty,
        challanNo,
        vehicleNo,
        receivedBy,
        notes
      })
    });

    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.error || 'Failed to complete transfer');
    }

    const data = await res.json();
    showToast(data.message || 'Transfer completed successfully', 'success');
    closeAllModals();
    await loadData();
    switchTab('transactions');
  } catch (err) {
    showToast(err.message, 'error');
  }
}

// Quick Inward / Delivery Challan
function openInwardModal() {
  updateHeaderSelectors();
  populateInwardItems();
  openModal('modal-quick-inward');
}

function openInwardModalForProject(projectId) {
  openInwardModal();
  const projSelect = document.getElementById('inward-project-select');
  if (projSelect) {
    projSelect.value = projectId;
    populateInwardItems();
  }
}

function populateInwardItems() {
  const projSelect = document.getElementById('inward-project-select');
  const itemSelect = document.getElementById('inward-item-select');
  if (!itemSelect) return;

  const projId = projSelect ? projSelect.value : state.selectedProjectId;
  let items = state.inventory;
  if (projId && projId !== 'all') {
    items = items.filter(i => i.projectId === projId);
  }

  itemSelect.innerHTML = `
    <option value="" disabled selected>Select material to restock...</option>
    ${items.map(i => `
      <option value="${i.id}">${i.name} (Current: ${formatQty(i.quantity)} ${i.unit})</option>
    `).join('')}
  `;
}


async function submitInwardForm(e) {
  e.preventDefault();
  const itemId = document.getElementById('inward-item-select').value;
  const quantity = Number(document.getElementById('inward-quantity').value);
  const challanNo = document.getElementById('inward-challan-no').value;
  const vehicleNo = document.getElementById('inward-vehicle-no').value;
  const receivedBy = document.getElementById('inward-received-by').value;
  const notes = document.getElementById('inward-notes').value;

  if (!itemId || quantity <= 0) {
    showToast('Valid item and quantity are required', 'error');
    return;
  }

  try {
    const res = await apiFetch('/api/transactions/inward', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        itemId,
        quantity,
        challanNo,
        vehicleNo,
        receivedBy,
        notes
      })
    });

    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.error || 'Failed to log inward delivery');
    }

    showToast(`Logged inward delivery: +${quantity} units`, 'success');
    closeAllModals();
    await loadData();
    switchTab('inventory');
  } catch (err) {
    showToast(err.message, 'error');
  }
}

// Quick Outward / Stock Dealing
function openOutwardModal() {
  updateHeaderSelectors();
  populateOutwardItems();
  openModal('modal-quick-outward');
}

function openDealStockForItem(itemId) {
  openOutwardModal();
  const sel = document.getElementById('outward-item-select');
  if (sel) sel.value = itemId;
}

function populateOutwardItems() {
  const itemSelect = document.getElementById('outward-item-select');
  if (!itemSelect) return;

  itemSelect.innerHTML = `
    <option value="" disabled selected>Select material to deal / issue...</option>
    ${state.inventory.filter(i => i.quantity > 0).map(i => {
      const p = state.projects.find(proj => proj.id === i.projectId);
      return `<option value="${i.id}">${i.name} (${formatQty(i.quantity)} ${i.unit} at ${isGodownProject(p) ? '🏭 ' : ''}${p?.code || p?.name})</option>`;
    }).join('')}
  `;
}


async function submitOutwardForm(e) {
  e.preventDefault();
  const itemId = document.getElementById('outward-item-select').value;
  const dealType = document.getElementById('outward-deal-type')?.value || 'Site Consumption';
  const quantity = Number(document.getElementById('outward-quantity').value);
  const challanNo = document.getElementById('outward-challan-no').value;
  const receivedBy = document.getElementById('outward-received-by').value;
  const notes = document.getElementById('outward-notes').value;

  if (!itemId || quantity <= 0) {
    showToast('Valid item and quantity required', 'error');
    return;
  }

  const endpoint = dealType === 'Site Consumption' ? '/api/transactions/outward' : '/api/transactions/dealing';

  try {
    const res = await apiFetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        itemId,
        dealType,
        partyName: receivedBy,
        quantity,
        challanNo,
        receivedBy,
        notes
      })
    });

    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.error || 'Failed to deal/issue material');
    }

    showToast(`Logged ${dealType}: -${quantity} units`, 'success');
    closeAllModals();
    await loadData();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

// Price Calculation Listeners
function setupPriceCalcListeners() {
  const rateInput = document.getElementById('item-unit-rate');
  const qtyInput = document.getElementById('item-quantity');

  function recalculate() {
    const rate = Number(rateInput?.value) || 0;
    const qty = Number(qtyInput?.value) || 0;
    const previewTotal = document.getElementById('calc-preview-total');
    if (previewTotal) previewTotal.textContent = formatCurrency(rate * qty);
  }

  if (rateInput && !rateInput.dataset.bound) {
    rateInput.dataset.bound = '1';
    rateInput.addEventListener('input', recalculate);
  }
  if (qtyInput && !qtyInput.dataset.bound) {
    qtyInput.dataset.bound = '1';
    qtyInput.addEventListener('input', recalculate);
  }
}

async function submitItemForm(e) {
  e.preventDefault();
  const form = document.getElementById('form-add-item');
  const editId = form.dataset.editId;

  const openRaw = document.getElementById('item-opening-stock')?.value;
  const itemData = {
    projectId: document.getElementById('item-project').value,
    name: document.getElementById('item-name').value.trim(),
    sku: document.getElementById('item-sku').value.trim(),
    division: document.getElementById('item-division')?.value || getItemDivision(document.getElementById('item-category').value, document.getElementById('item-name').value),
    category: document.getElementById('item-category').value,
    unit: document.getElementById('item-unit').value,
    openingStock: openRaw !== '' && openRaw !== undefined ? Number(openRaw) : undefined,
    quantity: Number(document.getElementById('item-quantity').value) || 0,
    minStockAlert: Number(document.getElementById('item-min-alert').value) || 10,
    unitRate: Number(document.getElementById('item-unit-rate').value) || 0,
    deliveryETA: document.getElementById('item-delivery-eta').value.trim() || 'In Stock',
    supplier: document.getElementById('item-supplier').value.trim(),
    supplierContact: document.getElementById('item-supplier-contact').value.trim(),
    locationInSite: document.getElementById('item-location').value.trim(),
    notes: document.getElementById('item-notes').value.trim()
  };

  try {
    const url = editId ? `/api/inventory/${editId}` : '/api/inventory';
    const method = editId ? 'PUT' : 'POST';

    const res = await apiFetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(itemData)
    });

    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.error || 'Failed to save item');
    }

    showToast(editId ? 'Item updated successfully' : 'New material added to site', 'success');
    closeAllModals();
    form.reset();
    delete form.dataset.editId;
    await loadData();
    switchTab('inventory');
  } catch (err) {
    showToast(err.message, 'error');
  }
}

function editItemModal(itemId) {
  const item = state.inventory.find(i => i.id === itemId);
  if (!item) return;

  updateHeaderSelectors();
  const form = document.getElementById('form-add-item');
  form.dataset.editId = item.id;

  const rate = getItemRate(item);
  document.getElementById('modal-item-title').innerHTML = `✏️ Edit Material: ${item.name}`;
  document.getElementById('item-project').value = item.projectId;
  document.getElementById('item-name').value = item.name;
  document.getElementById('item-sku').value = item.sku || '';
  if (document.getElementById('item-division')) {
    document.getElementById('item-division').value = getItemDivision(item);
  }
  document.getElementById('item-category').value = item.category;
  document.getElementById('item-unit').value = item.unit;
  if (document.getElementById('item-opening-stock')) {
    document.getElementById('item-opening-stock').value = item.openingStock !== undefined ? item.openingStock : item.quantity;
  }
  document.getElementById('item-quantity').value = item.quantity;
  document.getElementById('item-min-alert').value = item.minStockAlert;
  document.getElementById('item-unit-rate').value = rate;
  document.getElementById('item-delivery-eta').value = item.deliveryETA || 'In Stock';
  document.getElementById('item-supplier').value = item.supplier || '';
  document.getElementById('item-supplier-contact').value = item.supplierContact || '';
  document.getElementById('item-location').value = item.locationInSite || '';
  document.getElementById('item-notes').value = item.notes || '';

  const previewTotal = document.getElementById('calc-preview-total');
  if (previewTotal) previewTotal.textContent = formatCurrency((Number(item.quantity) || 0) * rate);

  openModal('modal-add-item');
}

async function deleteItem(itemId) {
  const item = state.inventory.find(i => i.id === itemId);
  if (!confirm(`Are you sure you want to delete ${item ? item.name : 'this item'}?`)) return;

  try {
    const res = await apiFetch(`/api/inventory/${itemId}`, { method: 'DELETE' });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Failed to delete item');
    }

    showToast('Material deleted from inventory', 'info');
    await loadData();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

// Project Management & Staff Integration
async function submitProjectForm(e) {
  e.preventDefault();
  const form = document.getElementById('form-add-project');
  const editId = form.dataset.editId;

  const projectData = {
    name: document.getElementById('project-name').value.trim(),
    code: document.getElementById('project-code').value.trim(),
    type: document.getElementById('project-type').value,
    location: document.getElementById('project-location').value.trim(),
    status: document.getElementById('project-status').value,
    constructionPhase: document.getElementById('project-phase').value.trim(),
    progressPct: Number(document.getElementById('project-progress').value) || 0,
    supervisorName: document.getElementById('project-supervisor').value.trim(),
    supervisorPhone: document.getElementById('project-phone').value.trim(),
    staffNeeded: Number(document.getElementById('project-staff-needed').value) || 0,
    staffDeployed: Number(document.getElementById('project-staff-deployed').value) || 0,
    staffRoles: document.getElementById('project-staff-roles').value.trim(),
    dailyWageRate: Number(document.getElementById('project-daily-wage').value) || 650,
    budget: Number(document.getElementById('project-budget').value) || 0,
    targetCompletion: document.getElementById('project-target-date').value,
    color: document.getElementById('project-color').value,
    geoLat: document.getElementById('project-geo-lat')?.value.trim() || null,
    geoLng: document.getElementById('project-geo-lng')?.value.trim() || null,
    geoRadiusMeters: Number(document.getElementById('project-geo-radius')?.value) || 200,
    notes: document.getElementById('project-notes').value.trim()
  };

  try {
    const url = editId ? `/api/projects/${editId}` : '/api/projects';
    const method = editId ? 'PUT' : 'POST';

    const res = await apiFetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(projectData)
    });

    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.error || 'Failed to save project');
    }

    showToast(editId ? 'Project site updated' : 'New site registered successfully!', 'success');
    closeAllModals();
    form.reset();
    delete form.dataset.editId;
    await loadData();
    switchTab('projects');
  } catch (err) {
    showToast(err.message, 'error');
  }
}

function editProjectModal(projectId) {
  const p = state.projects.find(proj => proj.id === projectId);
  if (!p) return;

  const form = document.getElementById('form-add-project');
  form.dataset.editId = p.id;

  document.getElementById('modal-project-title').innerHTML = `✏️ Edit Site Project: ${p.name}`;
  document.getElementById('project-name').value = p.name;
  document.getElementById('project-code').value = p.code;
  document.getElementById('project-type').value = p.type || 'Residential High-Rise';
  document.getElementById('project-location').value = p.location || '';
  document.getElementById('project-status').value = p.status || 'Active';
  document.getElementById('project-phase').value = p.constructionPhase || '';
  document.getElementById('project-progress').value = p.progressPct || 0;
  document.getElementById('project-supervisor').value = p.supervisorName || '';
  document.getElementById('project-phone').value = p.supervisorPhone || '';
  document.getElementById('project-staff-needed').value = p.staffNeeded || 0;
  document.getElementById('project-staff-deployed').value = p.staffDeployed || 0;
  document.getElementById('project-staff-roles').value = p.staffRoles || '';
  document.getElementById('project-daily-wage').value = p.dailyWageRate || 650;
  document.getElementById('project-budget').value = p.budget || 0;
  document.getElementById('project-target-date').value = p.targetCompletion || '';
  document.getElementById('project-color').value = p.color || '#2563eb';
  const geoLatEl = document.getElementById('project-geo-lat');
  const geoLngEl = document.getElementById('project-geo-lng');
  const geoRadEl = document.getElementById('project-geo-radius');
  if (geoLatEl) geoLatEl.value = (p.geoLat !== null && p.geoLat !== undefined) ? p.geoLat : '';
  if (geoLngEl) geoLngEl.value = (p.geoLng !== null && p.geoLng !== undefined) ? p.geoLng : '';
  if (geoRadEl) geoRadEl.value = p.geoRadiusMeters || 200;
  document.getElementById('project-notes').value = p.notes || '';

  openModal('modal-add-project');
}

async function captureProjectFormGPS() {
  showToast('Capturing current GPS coordinates...', 'info');
  try {
    const loc = await requestLiveDeviceGPS();
    const latEl = document.getElementById('project-geo-lat');
    const lngEl = document.getElementById('project-geo-lng');
    if (latEl) latEl.value = loc.lat;
    if (lngEl) lngEl.value = loc.lng;
    showToast(`Captured site GPS (±${loc.accuracy}m accuracy)`, 'success');
  } catch (err) {
    showToast(`GPS capture failed: ${err.message}`, 'error');
  }
}

// Export & Backup (Authenticated Blob Download)
async function exportCSV(type = 'inventory') {
  try {
    const res = await apiFetch(`/api/export/csv?type=${encodeURIComponent(type)}`);
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Failed to export CSV');
    }
    const blob = await res.blob();
    const downloadUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = downloadUrl;
    a.download = `amitus_${type}_${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(downloadUrl);
    showToast(`Exported ${type} CSV`, 'success');
  } catch (err) {
    showToast(err.message, 'error');
  }
}

// Modal Helpers
function openModal(modalId) {
  const modal = document.getElementById(modalId);
  if (modal) modal.classList.add('active');
}

function closeModal(modalId) {
  const modal = document.getElementById(modalId);
  if (modal) modal.classList.remove('active');
}

function closeAllModals() {
  document.querySelectorAll('.modal-overlay').forEach(m => m.classList.remove('active'));
}

window.addEventListener('click', (e) => {
  if (e.target.classList.contains('modal-overlay')) {
    e.target.classList.remove('active');
  }
});


// ====================================================
// 8. WORKFORCE & SALARY MANAGEMENT VIEW
// ====================================================
function renderWorkforcePayroll(container) {
  // Aggregate Stats
  let totalActive = 0;
  let dailyCount = 0;
  let monthlyCount = 0;
  let totalDailyWageCommitment = 0;
  let totalMonthlySalaryLiability = 0;

  state.employees.forEach(emp => {
    if (emp.status === 'Active') {
      totalActive++;
      const rate = Number(emp.wageRate) || 0;
      if (emp.wageType === 'Daily Wage') {
        dailyCount++;
        totalDailyWageCommitment += rate;
      } else if (emp.wageType === 'Monthly Salary') {
        monthlyCount++;
        totalMonthlySalaryLiability += rate;
      }
    }
  });

  let totalDisbursed = 0;
  let totalAdvances = 0;
  state.salaryPayments.forEach(p => {
    const amt = Number(p.amount) || 0;
    totalDisbursed += amt;
    if (p.type === 'Advance Payout') {
      totalAdvances += amt;
    }
  });

  // Filter Employees
  let filteredEmployees = state.employees;
  if (state.workforceSiteFilter !== 'all') {
    filteredEmployees = filteredEmployees.filter(e => e.assignedProjectId === state.workforceSiteFilter);
  }
  if (state.workforceRoleFilter !== 'all') {
    filteredEmployees = filteredEmployees.filter(e => e.role === state.workforceRoleFilter);
  }
  if (state.workforceWageTypeFilter !== 'all') {
    filteredEmployees = filteredEmployees.filter(e => e.wageType === state.workforceWageTypeFilter);
  }
  if (state.workforceSearchQuery) {
    const q = state.workforceSearchQuery.toLowerCase();
    filteredEmployees = filteredEmployees.filter(e =>
      e.name.toLowerCase().includes(q) ||
      (e.phone && e.phone.toLowerCase().includes(q)) ||
      e.role.toLowerCase().includes(q) ||
      (e.notes && e.notes.toLowerCase().includes(q)) ||
      (e.idProof && e.idProof.toLowerCase().includes(q))
    );
  }

  // Filter Payments
  let filteredPayments = state.salaryPayments;
  if (state.workforceSiteFilter !== 'all') {
    filteredPayments = filteredPayments.filter(p => p.projectId === state.workforceSiteFilter);
  }
  if (state.payrollTypeFilter !== 'all') {
    filteredPayments = filteredPayments.filter(p => p.type === state.payrollTypeFilter);
  }
  if (state.payrollSearchQuery) {
    const q = state.payrollSearchQuery.toLowerCase();
    filteredPayments = filteredPayments.filter(p =>
      p.employeeName.toLowerCase().includes(q) ||
      (p.transactionRef && p.transactionRef.toLowerCase().includes(q)) ||
      (p.notes && p.notes.toLowerCase().includes(q)) ||
      (p.paymentMode && p.paymentMode.toLowerCase().includes(q))
    );
  }

  // Available unique roles for filter dropdown
  const uniqueRoles = [...new Set(state.employees.map(e => e.role).filter(Boolean))];

  container.innerHTML = `
    <!-- Context & Action Bar -->
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:1rem;flex-wrap:wrap;gap:0.65rem;">
      <div>
        <h2 style="font-size:1.25rem;font-weight:800;letter-spacing:-0.02em;">Workforce & Salary Management</h2>
        <p style="font-size:0.775rem;color:var(--text-muted);">
          Track construction site workers, masons, site supervisors, daily wage burn, monthly salaries, advances, and disbursement vouchers.
        </p>
      </div>

      <div style="display:flex;gap:0.4rem;align-items:center;flex-wrap:wrap;">
        <button class="btn btn-primary btn-sm" onclick="openAddEmployeeModal()">
          ➕ Add Worker
        </button>
        <button class="btn btn-secondary btn-sm" onclick="openSalaryModal()">
          💰 Log Payout / Advance
        </button>
        <button class="btn btn-sm" onclick="exportCSV('employees')">
          📥 Export Staff CSV
        </button>
        <button class="btn btn-sm" onclick="exportCSV('payroll')">
          📑 Export Payroll CSV
        </button>
      </div>
    </div>

    <!-- 5 KPI Cards for Workforce & Salary -->
    <div class="kpi-grid">
      <!-- 1. Active Workforce -->
      <div class="kpi-card">
        <div class="kpi-header">
          <span class="kpi-label">Active Workforce</span>
          <span class="badge badge-success" style="font-size:0.675rem;">${totalActive} Deployed</span>
        </div>
        <div class="kpi-value">${totalActive} <span style="font-size:0.85rem;font-weight:600;color:var(--text-muted);">Staff</span></div>
        <div class="kpi-sub">
          <span>${dailyCount} Daily Wage • ${monthlyCount} Salaried</span>
        </div>
      </div>

      <!-- 2. Daily Wage Rate Commitment -->
      <div class="kpi-card">
        <div class="kpi-header">
          <span class="kpi-label">Daily Wage Commitment</span>
          <span class="kpi-indicator" style="background:var(--warning);"></span>
        </div>
        <div class="kpi-value" style="color:var(--text-main);">₹ ${totalDailyWageCommitment.toLocaleString('en-IN')}<span style="font-size:0.85rem;font-weight:normal;color:var(--text-muted);">/day</span></div>
        <div class="kpi-sub">
          <span>Est. 30-Day: <strong>₹ ${(totalDailyWageCommitment * 26).toLocaleString('en-IN')}</strong></span>
        </div>
      </div>

      <!-- 3. Monthly Salary Liability -->
      <div class="kpi-card">
        <div class="kpi-header">
          <span class="kpi-label">Monthly Salary Liability</span>
          <span class="kpi-indicator" style="background:var(--accent-blue);"></span>
        </div>
        <div class="kpi-value">₹ ${totalMonthlySalaryLiability.toLocaleString('en-IN')}<span style="font-size:0.85rem;font-weight:normal;color:var(--text-muted);">/mo</span></div>
        <div class="kpi-sub">
          <span>Supervisors, Engineers, Yard Staff</span>
        </div>
      </div>

      <!-- 4. Total Payouts Disbursed -->
      <div class="kpi-card">
        <div class="kpi-header">
          <span class="kpi-label">Total Disbursed to Date</span>
          <span class="badge badge-neutral" style="font-size:0.675rem;">${state.salaryPayments.length} Payments</span>
        </div>
        <div class="kpi-value" style="color:var(--success);">${formatCompactCurrency(totalDisbursed)}</div>
        <div class="kpi-sub">
          <span>Net Total: <strong>${formatCurrency(totalDisbursed)}</strong></span>
        </div>
      </div>

      <!-- 5. Advances & Loans Given -->
      <div class="kpi-card">
        <div class="kpi-header">
          <span class="kpi-label">Worker Advances / Loans</span>
          <span class="badge badge-warning" style="font-size:0.675rem;">To Recover</span>
        </div>
        <div class="kpi-value" style="color:var(--warning);">${formatCompactCurrency(totalAdvances)}</div>
        <div class="kpi-sub">
          <span>Outstanding: <strong>${formatCurrency(totalAdvances)}</strong></span>
        </div>
      </div>
    </div>

    <!-- ==================================================== -->
    <!-- SECTION 1: WORKERS & STAFF DIRECTORY -->
    <!-- ==================================================== -->
    <div class="content-card">
      <div class="card-header">
        <span class="card-title">👷 Workers & Staff Directory (${filteredEmployees.length})</span>
        <div style="display:flex;gap:0.4rem;align-items:center;">
          <button class="btn btn-primary btn-sm" onclick="openAddEmployeeModal()">➕ Add Worker</button>
        </div>
      </div>

      <!-- Filter Toolbar -->
      <div class="filter-toolbar">
        <div class="filter-group">
          <label class="filter-label">Site Project:</label>
          <select class="filter-select" onchange="onWorkforceSiteFilterChange(this.value)">
            <option value="all">All Sites (${state.projects.length})</option>
            ${state.projects.map(p => `
              <option value="${p.id}" ${p.id === state.workforceSiteFilter ? 'selected' : ''}>${p.name} [${p.code}]</option>
            `).join('')}
          </select>
        </div>

        <div class="filter-group">
          <label class="filter-label">Role / Trade:</label>
          <select class="filter-select" onchange="onWorkforceRoleFilterChange(this.value)">
            <option value="all">All Roles</option>
            ${uniqueRoles.map(r => `
              <option value="${r}" ${r === state.workforceRoleFilter ? 'selected' : ''}>${r}</option>
            `).join('')}
          </select>
        </div>

        <div class="filter-group">
          <label class="filter-label">Wage Structure:</label>
          <select class="filter-select" onchange="onWorkforceWageTypeFilterChange(this.value)">
            <option value="all" ${state.workforceWageTypeFilter === 'all' ? 'selected' : ''}>All Types</option>
            <option value="Daily Wage" ${state.workforceWageTypeFilter === 'Daily Wage' ? 'selected' : ''}>Daily Wage</option>
            <option value="Monthly Salary" ${state.workforceWageTypeFilter === 'Monthly Salary' ? 'selected' : ''}>Monthly Salary</option>
          </select>
        </div>

        <div class="filter-group" style="flex:1;min-width:200px;">
          <label class="filter-label">Search:</label>
          <input type="text" class="filter-input" placeholder="Search by name, role, phone..." value="${state.workforceSearchQuery || ''}" oninput="onWorkforceSearchInput(this.value)">
        </div>
      </div>

      <!-- Workers Table -->
      <div class="table-responsive">
        <table class="data-table">
          <thead>
            <tr>
              <th>Worker / Staff Member</th>
              <th>Trade / Role</th>
              <th>Assigned Site</th>
              <th>Wage Structure</th>
              <th>Direct Contact</th>
              <th>Total Paid</th>
              <th>Advance Balance</th>
              <th>Status</th>
              <th style="text-align:right;">Actions</th>
            </tr>
          </thead>
          <tbody>
            ${filteredEmployees.length === 0 ? `
              <tr>
                <td colspan="9" style="text-align:center;padding:2rem;color:var(--text-muted);">
                  No workers matching the current filters. Click "Add Worker" to register a new employee or laborer.
                </td>
              </tr>
            ` : filteredEmployees.map(emp => {
              const proj = state.projects.find(p => p.id === emp.assignedProjectId);
              const totalPaidToEmp = state.salaryPayments
                .filter(p => p.employeeId === emp.id)
                .reduce((acc, p) => acc + (Number(p.amount) || 0), 0);
              const advancesToEmp = state.salaryPayments
                .filter(p => p.employeeId === emp.id && p.type === 'Advance Payout')
                .reduce((acc, p) => acc + (Number(p.amount) || 0), 0);
              const cleanPhone = (emp.phone || '').replace(/[^0-9]/g, '');

              // Role badge styling
              let roleBadgeClass = 'badge-neutral';
              if (emp.role.includes('Supervisor') || emp.role.includes('Engineer')) roleBadgeClass = 'badge-info';
              else if (emp.role.includes('Mason')) roleBadgeClass = 'badge-success';
              else if (emp.role.includes('Bender') || emp.role.includes('Steel')) roleBadgeClass = 'badge-warning';

              return `
                <tr>
                  <td>
                    <div class="cell-bold">${emp.name}</div>
                    <div class="cell-sub">${emp.idProof || 'Joined ' + formatDate(emp.joiningDate)}</div>
                    ${emp.emergencyContact ? `<div class="cell-sub" style="font-size:0.675rem;color:var(--text-muted);">Emg: ${emp.emergencyContact}</div>` : ''}
                  </td>
                  <td>
                    <span class="badge ${roleBadgeClass}">${emp.role}</span>
                  </td>
                  <td>
                    ${proj ? `
                      <span class="project-code-tag" style="cursor:pointer;" onclick="openSiteDetail('${proj.id}')" title="Open ${proj.name} Command Center">
                        ${proj.code}
                      </span>
                    ` : '<span style="color:var(--text-muted);">Unassigned</span>'}
                  </td>
                  <td>
                    <div style="font-weight:700;">
                      ₹ ${(Number(emp.wageRate) || 0).toLocaleString('en-IN')}
                      <span style="font-size:0.7rem;font-weight:normal;color:var(--text-muted);">
                        ${emp.wageType === 'Daily Wage' ? '/ day' : '/ month'}
                      </span>
                    </div>
                    <div class="cell-sub" style="font-size:0.685rem;">${emp.wageType}</div>
                  </td>
                  <td>
                    <div style="display:flex;align-items:center;gap:0.35rem;">
                      <a href="tel:${emp.phone}" style="color:var(--text-main);font-size:0.775rem;text-decoration:none;">${emp.phone || '—'}</a>
                      ${cleanPhone ? `
                        <a href="https://wa.me/${cleanPhone}?text=Hi%20${encodeURIComponent(emp.name)},%20this%20is%20regarding%20your%20site%20work%20and%20payments." target="_blank" class="contact-btn wa" style="padding:0.2rem 0.4rem;font-size:0.65rem;" title="WhatsApp Worker">
                          💬
                        </a>
                      ` : ''}
                    </div>
                    ${emp.email ? `<div class="cell-sub" style="font-size:0.675rem;color:var(--primary);">📧 ${emp.email}</div>` : ''}
                  </td>
                  <td>
                    <span class="cell-bold">₹ ${totalPaidToEmp.toLocaleString('en-IN')}</span>
                  </td>
                  <td>
                    ${advancesToEmp > 0 ? `
                      <span class="badge badge-warning">₹ ${advancesToEmp.toLocaleString('en-IN')}</span>
                    ` : '<span style="color:var(--text-muted);font-size:0.75rem;">₹ 0</span>'}
                  </td>
                  <td>
                    <span class="badge ${emp.status === 'Active' ? 'badge-success' : (emp.status === 'On Leave' ? 'badge-warning' : 'badge-neutral')}">
                      ${emp.status}
                    </span>
                  </td>
                  <td style="text-align:right;">
                    <div style="display:inline-flex;gap:0.3rem;">
                      <button class="btn btn-xs btn-primary" onclick="openSalaryModal('${emp.id}', '${emp.assignedProjectId}')" title="Disburse Salary / Daily Wage / Advance">
                        💰 Pay
                      </button>
                      <button class="btn btn-xs btn-outline" onclick="openShareStaffCredentials('${emp.id}')" title="Share Staff Login via WhatsApp / Copy">
                        🔑
                      </button>
                      <button class="btn btn-xs" onclick="openAddEmployeeModal('${emp.id}')" title="Edit Worker">
                        ✏️
                      </button>
                      <button class="btn btn-xs btn-danger" onclick="deleteEmployee('${emp.id}')" title="Delete Worker">
                        🗑️
                      </button>
                    </div>
                  </td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>
      </div>
    </div>

    <!-- ==================================================== -->
    <!-- SECTION 2: SALARY, WAGE & ADVANCE PAYMENT REGISTER -->
    <!-- ==================================================== -->
    <div class="content-card">
      <div class="card-header">
        <span class="card-title">💸 Salary, Daily Wage & Advance Payment Register (${filteredPayments.length})</span>
        <div style="display:flex;gap:0.4rem;align-items:center;">
          <button class="btn btn-secondary btn-sm" onclick="openSalaryModal()">💰 Log New Payment</button>
          <button class="btn btn-sm" onclick="exportCSV('payroll')">📑 Export CSV</button>
        </div>
      </div>

      <!-- Payroll Filter Toolbar -->
      <div class="filter-toolbar">
        <div class="filter-group">
          <label class="filter-label">Payment Classification:</label>
          <select class="filter-select" onchange="onPayrollTypeFilterChange(this.value)">
            <option value="all" ${state.payrollTypeFilter === 'all' ? 'selected' : ''}>All Payments</option>
            <option value="Daily Wage Payment" ${state.payrollTypeFilter === 'Daily Wage Payment' ? 'selected' : ''}>Daily Wage Payment</option>
            <option value="Salary Payout" ${state.payrollTypeFilter === 'Salary Payout' ? 'selected' : ''}>Monthly Salary Payout</option>
            <option value="Advance Payout" ${state.payrollTypeFilter === 'Advance Payout' ? 'selected' : ''}>Advance / Loan</option>
            <option value="Bonus / Incentive" ${state.payrollTypeFilter === 'Bonus / Incentive' ? 'selected' : ''}>Bonus / Incentive</option>
          </select>
        </div>

        <div class="filter-group" style="flex:1;min-width:200px;">
          <label class="filter-label">Search Register:</label>
          <input type="text" class="filter-input" placeholder="Search by worker, voucher no, mode..." value="${state.payrollSearchQuery || ''}" oninput="onPayrollSearchInput(this.value)">
        </div>
      </div>

      <!-- Payroll Table -->
      <div class="table-responsive">
        <table class="data-table">
          <thead>
            <tr>
              <th>Date</th>
              <th>Worker / Staff</th>
              <th>Site Project</th>
              <th>Type</th>
              <th>Amount Paid</th>
              <th>For Period / Days</th>
              <th>Payment Mode</th>
              <th>Voucher / Ref #</th>
              <th>Remarks</th>
              <th style="text-align:right;">Actions</th>
            </tr>
          </thead>
          <tbody>
            ${filteredPayments.length === 0 ? `
              <tr>
                <td colspan="10" style="text-align:center;padding:2rem;color:var(--text-muted);">
                  No salary or wage disbursements matching the filter.
                </td>
              </tr>
            ` : filteredPayments.map(p => {
              const proj = state.projects.find(pr => pr.id === p.projectId);
              const emp = state.employees.find(e => e.id === p.employeeId);

              let typeBadgeClass = 'badge-neutral';
              if (p.type === 'Daily Wage Payment') typeBadgeClass = 'badge-success';
              else if (p.type === 'Salary Payout') typeBadgeClass = 'badge-info';
              else if (p.type === 'Advance Payout') typeBadgeClass = 'badge-warning';
              else if (p.type === 'Bonus / Incentive') typeBadgeClass = 'badge-primary';

              return `
                <tr>
                  <td>
                    <div style="font-weight:600;">${formatDate(p.date)}</div>
                  </td>
                  <td>
                    <div class="cell-bold">${p.employeeName}</div>
                    <div class="cell-sub">${emp ? emp.role : 'Worker'}</div>
                  </td>
                  <td>
                    ${proj ? `
                      <span class="project-code-tag" style="cursor:pointer;" onclick="openSiteDetail('${proj.id}')" title="View Site Command Center">
                        ${proj.code}
                      </span>
                    ` : '<span style="color:var(--text-muted);">General</span>'}
                  </td>
                  <td>
                    <span class="badge ${typeBadgeClass}">${p.type}</span>
                  </td>
                  <td>
                    <span class="cell-bold" style="font-size:0.95rem;color:var(--text-main);">
                      ₹ ${(Number(p.amount) || 0).toLocaleString('en-IN')}
                    </span>
                  </td>
                  <td>
                    <span class="badge badge-neutral">${p.period || 'Current'}</span>
                  </td>
                  <td>
                    <div style="font-size:0.775rem;font-weight:600;">${p.paymentMode || 'Cash'}</div>
                  </td>
                  <td>
                    <span class="cell-sub" style="font-family:monospace;font-weight:600;">${p.transactionRef || '—'}</span>
                  </td>
                  <td>
                    <span class="cell-sub">${p.notes || '—'}</span>
                  </td>
                  <td style="text-align:right;">
                    <div style="display:inline-flex;gap:0.3rem;">
                      <button class="btn btn-xs" onclick="printPaymentReceipt('${p.id}')" title="Print Payment Voucher">
                        🖨️ Receipt
                      </button>
                      <button class="btn btn-xs btn-danger" onclick="deleteSalaryPayment('${p.id}')" title="Delete Record">
                        🗑️
                      </button>
                    </div>
                  </td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>
      </div>
    </div>
  `;
}


// Workforce Filter Handlers
function onWorkforceSiteFilterChange(val) {
  state.workforceSiteFilter = val;
  renderActiveTab();
}

function onWorkforceRoleFilterChange(val) {
  state.workforceRoleFilter = val;
  renderActiveTab();
}

function onWorkforceWageTypeFilterChange(val) {
  state.workforceWageTypeFilter = val;
  renderActiveTab();
}

function onWorkforceSearchInput(val) {
  state.workforceSearchQuery = val;
  renderActiveTab();
}

// Payroll Filter Handlers
function onPayrollTypeFilterChange(val) {
  state.payrollTypeFilter = val;
  renderActiveTab();
}

function onPayrollSearchInput(val) {
  state.payrollSearchQuery = val;
  renderActiveTab();
}

// ----------------------------------------------------
// WORKER MODALS & CRUD
// ----------------------------------------------------
function openAddEmployeeModal(empId = null, defaultProjectId = null) {
  const title = document.getElementById('modal-employee-title');
  const idInput = document.getElementById('emp-id');
  const nameInput = document.getElementById('emp-name');
  const phoneInput = document.getElementById('emp-phone');
  const roleSelect = document.getElementById('emp-role');
  const wageTypeSelect = document.getElementById('emp-wage-type');
  const wageRateInput = document.getElementById('emp-wage-rate');
  const projSelect = document.getElementById('emp-assigned-project');
  const statusSelect = document.getElementById('emp-status');
  const joinDateInput = document.getElementById('emp-joining-date');
  const idProofInput = document.getElementById('emp-id-proof');
  const emgContactInput = document.getElementById('emp-emergency-contact');
  const staffPinInput = document.getElementById('emp-staff-pin');
  const emailInput = document.getElementById('emp-google-email');
  const notesInput = document.getElementById('emp-notes');

  if (empId) {
    const emp = state.employees.find(e => e.id === empId);
    if (!emp) return;
    if (title) title.textContent = '✏️ Edit Worker: ' + emp.name;
    if (idInput) idInput.value = emp.id;
    if (nameInput) nameInput.value = emp.name;
    if (phoneInput) phoneInput.value = emp.phone || '';
    if (roleSelect) roleSelect.value = emp.role || 'General Laborer';
    if (wageTypeSelect) wageTypeSelect.value = emp.wageType || 'Daily Wage';
    if (wageRateInput) wageRateInput.value = emp.wageRate || '';
    if (projSelect) projSelect.value = emp.assignedProjectId || '';
    if (statusSelect) statusSelect.value = emp.status || 'Active';
    if (joinDateInput) joinDateInput.value = emp.joiningDate || '';
    if (idProofInput) idProofInput.value = emp.idProof || '';
    if (emgContactInput) emgContactInput.value = emp.emergencyContact || '';
    if (staffPinInput) {
      staffPinInput.value = '';
      staffPinInput.placeholder = emp.hasCustomPin ? 'Custom PIN active (leave blank to keep)' : 'Leave blank to use default Staff PIN';
    }
    if (emailInput) emailInput.value = emp.email || '';
    if (notesInput) notesInput.value = emp.notes || '';
  } else {
    if (title) title.textContent = '👷 Add Worker / Staff Member';
    if (idInput) idInput.value = '';
    if (nameInput) nameInput.value = '';
    if (phoneInput) phoneInput.value = '';
    if (roleSelect) roleSelect.value = 'General Laborer';
    if (wageTypeSelect) wageTypeSelect.value = 'Daily Wage';
    if (wageRateInput) wageRateInput.value = '700';
    if (projSelect) projSelect.value = defaultProjectId || (state.projects[0]?.id || '');
    if (statusSelect) statusSelect.value = 'Active';
    if (joinDateInput) joinDateInput.value = new Date().toISOString().split('T')[0];
    if (idProofInput) idProofInput.value = '';
    if (emgContactInput) emgContactInput.value = '';
    if (staffPinInput) {
      staffPinInput.value = '';
      staffPinInput.placeholder = 'Leave blank to use default Staff PIN';
    }
    if (emailInput) emailInput.value = '';
    if (notesInput) notesInput.value = '';
  }

  if (staffPinInput) {
    staffPinInput.type = 'password';
  }
  const staffPinToggle = document.getElementById('emp-staff-pin-toggle');
  if (staffPinToggle) staffPinToggle.textContent = '👁️';

  updateWageRatePlaceholder();
  openModal('modal-add-employee');
}

function toggleEmpPinVisibility() {
  const input = document.getElementById('emp-staff-pin');
  const btn = document.getElementById('emp-staff-pin-toggle');
  if (!input) return;
  const reveal = input.type === 'password';
  input.type = reveal ? 'text' : 'password';
  if (btn) btn.textContent = reveal ? '🙈' : '👁️';
}

function generateStrongStaffPin() {
  const isWeak = (s) => /^(.)\1+$/.test(s) || '0123456789'.includes(s) || '9876543210'.includes(s);
  let pin = '';
  for (let i = 0; i < 40; i++) {
    let rand = 0;
    if (window.crypto && window.crypto.getRandomValues) {
      const arr = new Uint32Array(1);
      window.crypto.getRandomValues(arr);
      rand = 100000 + (arr[0] % 900000);
    } else {
      rand = Math.floor(100000 + Math.random() * 900000);
    }
    const candidate = String(rand);
    if (!isWeak(candidate)) {
      pin = candidate;
      break;
    }
  }
  if (!pin) pin = '482917';
  const input = document.getElementById('emp-staff-pin');
  const btn = document.getElementById('emp-staff-pin-toggle');
  if (input) {
    input.value = pin;
    input.type = 'text';
  }
  if (btn) btn.textContent = '🙈';
  showToast(`Generated 6-digit PIN: ${pin}`, 'info');
}

function updateWageRatePlaceholder() {
  const wageType = document.getElementById('emp-wage-type')?.value;
  const label = document.getElementById('lbl-emp-wage-rate');
  const input = document.getElementById('emp-wage-rate');
  if (wageType === 'Monthly Salary') {
    if (label) label.innerHTML = 'Monthly Salary (₹/month) <span class="req">*</span>';
    if (input) input.placeholder = 'e.g. 40000';
  } else {
    if (label) label.innerHTML = 'Daily Wage Rate (₹/day) <span class="req">*</span>';
    if (input) input.placeholder = 'e.g. 850';
  }
}

async function submitEmployeeForm(e) {
  e.preventDefault();
  const id = document.getElementById('emp-id')?.value;
  const name = document.getElementById('emp-name')?.value.trim();
  const phone = document.getElementById('emp-phone')?.value.trim();
  const role = document.getElementById('emp-role')?.value;
  const wageType = document.getElementById('emp-wage-type')?.value;
  const wageRate = Number(document.getElementById('emp-wage-rate')?.value);
  const assignedProjectId = document.getElementById('emp-assigned-project')?.value;
  const status = document.getElementById('emp-status')?.value;
  const joiningDate = document.getElementById('emp-joining-date')?.value;
  const idProof = document.getElementById('emp-id-proof')?.value.trim();
  const emergencyContact = document.getElementById('emp-emergency-contact')?.value.trim();
  const staffPin = document.getElementById('emp-staff-pin')?.value.trim();
  const email = document.getElementById('emp-google-email')?.value.trim().toLowerCase() || '';
  const notes = document.getElementById('emp-notes')?.value.trim();

  if (!name) {
    showToast('Worker name is required', 'error');
    return;
  }

  const payload = {
    name,
    phone,
    email,
    role,
    wageType,
    wageRate,
    assignedProjectId,
    status,
    joiningDate,
    idProof,
    emergencyContact,
    notes
  };
  if (staffPin) payload.staffPin = staffPin;

  const isNewWorker = !id;

  try {
    const url = id ? `/api/employees/${id}` : '/api/employees';
    const method = id ? 'PUT' : 'POST';
    const res = await apiFetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const result = await res.json();
    if (result.success) {
      showToast(id ? 'Worker updated successfully!' : 'Worker registered successfully!', 'success');
      closeModal('modal-add-employee');
      await loadData();
      const savedEmp = result.employee || state.employees.find(emp => emp.id === id);
      if ((isNewWorker || staffPin) && savedEmp?.id) {
        openShareStaffCredentials(savedEmp.id, staffPin || '', savedEmp);
      }
    } else {
      showToast(result.error || 'Failed to save worker', 'error');
    }
  } catch (err) {
    console.error('Error saving worker:', err);
    showToast('Network error saving worker', 'error');
  }
}

function buildShareStaffMessage(emp, proj, plainPin = '') {
  const origin = (window.location && window.location.origin && !window.location.origin.startsWith('file'))
    ? window.location.origin
    : 'https://amitus-infra.onrender.com';
  const loginId = (emp.phone || '').trim() || emp.id;
  const siteLabel = proj ? `${proj.name}${proj.location ? ` (${proj.location})` : ''}` : 'Assigned Construction Site';

  let pinLine = '';
  if (plainPin) {
    pinLine = `${plainPin}`;
  } else if (emp.hasCustomPin) {
    pinLine = '[Your Personal Attendance PIN — click Set/Reset Personal PIN above if forgotten]';
  } else {
    pinLine = '[Use Default Staff Attendance PIN from Owner/Supervisor]';
  }

  return [
    '🪪 *AMITUS CONSTRUCTION — STAFF PORTAL LOGIN*',
    `Hello *${emp.name}*, your staff attendance account is active for *${siteLabel}*.`,
    '',
    `🌐 *Portal Link:* ${origin}`,
    '👉 *How to Sign In:* Tap *Portal Login* → Select *🪪 Staff*',
    `📱 *Mobile / Login ID:* ${loginId}`,
    `🔐 *Attendance PIN:* ${pinLine}`,
    emp.email ? `📧 *Or 1-Tap Google Sign-In:* ${emp.email}` : '',
    emp.phone ? `🆔 *Backup Employee ID:* ${emp.id}` : '',
    '',
    '📍 Keep GPS/Location ON when marking daily geo-attendance or uploading site progress photos.'
  ].filter(Boolean).join('\n');
}

function openShareStaffCredentials(empId, plainPin = '', fallbackEmp = null) {
  const emp = state.employees.find(e => e.id === empId) || fallbackEmp;
  if (!emp) {
    showToast('Worker record not found', 'error');
    return;
  }
  const proj = state.projects.find(p => p.id === (emp.assignedProjectId || emp.projectId));
  const esc = (s) => String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

  const idInput = document.getElementById('share-staff-emp-id');
  const summaryEl = document.getElementById('share-staff-summary-card');
  const phoneEl = document.getElementById('share-staff-phone');
  const msgEl = document.getElementById('share-staff-message');

  if (idInput) idInput.value = emp.id;
  if (phoneEl) phoneEl.value = emp.phone || '';
  if (msgEl) msgEl.value = buildShareStaffMessage(emp, proj, plainPin);

  if (summaryEl) {
    const statusBadge = emp.status === 'Active'
      ? '<span class="badge badge-success">Active</span>'
      : `<span class="badge badge-warning">${esc(emp.status || 'Inactive')}</span>`;
    const pinBadge = plainPin
      ? `<span class="badge badge-success">New PIN Ready: ${esc(plainPin)}</span>`
      : (emp.hasCustomPin
        ? '<span class="badge badge-info">Personal PIN Active</span>'
        : '<span class="badge badge-neutral">Using Default Staff PIN</span>');

    summaryEl.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:0.5rem;flex-wrap:wrap;">
        <div>
          <div style="font-weight:800;font-size:0.95rem;color:var(--text-main);">${esc(emp.name)}</div>
          <div style="font-size:0.75rem;color:var(--text-muted);margin-top:2px;">
            ${esc(emp.role || 'Staff')} • ${esc(proj ? proj.name : 'Unassigned Site')} • ID: <code>${esc(emp.id)}</code>
          </div>
        </div>
        <div style="display:flex;gap:0.35rem;flex-wrap:wrap;">
          ${statusBadge}
          ${pinBadge}
        </div>
      </div>
      ${emp.status && emp.status !== 'Active' ? `
        <div style="margin-top:0.5rem;font-size:0.73rem;color:var(--warning);font-weight:700;">
          ⚠️ This worker's status is "${esc(emp.status)}". Set status to "Active" before they try to log in.
        </div>
      ` : ''}
    `;
  }

  openModal('modal-share-staff-credentials');
}

function editPinFromShareModal() {
  const empId = document.getElementById('share-staff-emp-id')?.value;
  closeModal('modal-share-staff-credentials');
  if (empId) {
    openAddEmployeeModal(empId);
    setTimeout(() => {
      const pinEl = document.getElementById('emp-staff-pin');
      if (pinEl) pinEl.focus();
    }, 120);
  }
}

function copyShareStaffMessage() {
  const msgEl = document.getElementById('share-staff-message');
  const text = msgEl ? msgEl.value.trim() : '';
  if (!text) {
    showToast('Login message preview is empty', 'error');
    return;
  }
  navigator.clipboard.writeText(text).then(() => {
    showToast('Staff login details copied to clipboard!', 'success');
  }).catch(() => {
    showToast('Could not copy automatically — please select and copy the text box.', 'warning');
  });
}

function sendShareStaffWhatsApp() {
  const msgEl = document.getElementById('share-staff-message');
  const phoneEl = document.getElementById('share-staff-phone');
  const text = msgEl ? msgEl.value.trim() : '';
  if (!text) {
    showToast('Login message preview is empty', 'error');
    return;
  }
  let cleanPhone = String(phoneEl ? phoneEl.value : '').replace(/[^0-9]/g, '');
  if (cleanPhone.length === 10) cleanPhone = '91' + cleanPhone;
  else if (cleanPhone.startsWith('0')) cleanPhone = '91' + cleanPhone.replace(/^0+/, '');

  const waUrl = cleanPhone
    ? `https://wa.me/${cleanPhone}?text=${encodeURIComponent(text)}`
    : `https://wa.me/?text=${encodeURIComponent(text)}`;
  window.open(waUrl, '_blank');
  showToast('Opening WhatsApp with staff login credentials...', 'success');
}

async function deleteEmployee(empId) {
  const emp = state.employees.find(e => e.id === empId);
  const name = emp ? emp.name : 'this worker';
  if (!confirm(`Are you sure you want to remove ${name} from the staff roster?`)) return;

  try {
    const res = await apiFetch(`/api/employees/${empId}`, { method: 'DELETE' });
    const result = await res.json();
    if (result.success) {
      showToast(`${name} removed`, 'info');
      await loadData();
    } else {
      showToast(result.error || 'Failed to delete worker', 'error');
    }
  } catch (err) {
    console.error('Error deleting worker:', err);
    showToast('Network error deleting worker', 'error');
  }
}

// ----------------------------------------------------
// PAYROLL & SALARY PAYOUT MODALS
// ----------------------------------------------------
function updatePayrollEmployeeDropdown() {
  const payEmpSelect = document.getElementById('pay-employee-id');
  if (!payEmpSelect) return;
  const currentVal = payEmpSelect.value;
  payEmpSelect.innerHTML = `
    <option value="" disabled ${!currentVal ? 'selected' : ''}>Choose worker / staff member...</option>
    ${state.employees.map(e => {
      const proj = state.projects.find(p => p.id === e.assignedProjectId);
      const siteTag = proj ? ` [${proj.code}]` : '';
      const rateText = e.wageType === 'Daily Wage' ? `₹${e.wageRate}/day` : `₹${e.wageRate}/mo`;
      return `<option value="${e.id}" ${e.id === currentVal ? 'selected' : ''}>${e.name} — ${e.role} (${rateText})${siteTag}</option>`;
    }).join('')}
  `;
}


function openSalaryModal(empId = null, siteId = null) {
  updatePayrollEmployeeDropdown();

  const empSelect = document.getElementById('pay-employee-id');
  const projSelect = document.getElementById('pay-project-id');
  const dateInput = document.getElementById('pay-date');
  const amtInput = document.getElementById('pay-amount');
  const typeSelect = document.getElementById('pay-type');
  const periodInput = document.getElementById('pay-period');
  const refInput = document.getElementById('pay-ref');
  const notesInput = document.getElementById('pay-notes');

  if (dateInput) dateInput.value = new Date().toISOString().split('T')[0];
  if (refInput) refInput.value = 'VOUCHER-' + Math.floor(1000 + Math.random() * 9000);
  if (notesInput) notesInput.value = '';

  if (empId && empSelect) {
    empSelect.value = empId;
    onPayrollEmployeeSelect(empId);
  } else if (empSelect) {
    empSelect.value = '';
    if (amtInput) amtInput.value = '';
    if (periodInput) periodInput.value = '';
  }

  if (siteId && projSelect) {
    projSelect.value = siteId;
  }

  openModal('modal-log-salary');
}

function onPayrollEmployeeSelect(empId) {
  const emp = state.employees.find(e => e.id === empId);
  if (!emp) return;

  const projSelect = document.getElementById('pay-project-id');
  const typeSelect = document.getElementById('pay-type');
  const amtInput = document.getElementById('pay-amount');
  const periodInput = document.getElementById('pay-period');

  if (projSelect && emp.assignedProjectId) {
    projSelect.value = emp.assignedProjectId;
  }

  const now = new Date();
  const monthName = now.toLocaleString('en-IN', { month: 'short', year: 'numeric' });

  if (emp.wageType === 'Monthly Salary') {
    if (typeSelect) typeSelect.value = 'Salary Payout';
    if (amtInput) amtInput.value = emp.wageRate || 35000;
    if (periodInput) periodInput.value = `${monthName} Salary`;
  } else {
    if (typeSelect) typeSelect.value = 'Daily Wage Payment';
    // suggest 6 days weekly wage
    if (amtInput) amtInput.value = (emp.wageRate || 800) * 6;
    if (periodInput) periodInput.value = `Week 47 (6 Days)`;
  }
}

async function submitPayrollForm(e) {
  e.preventDefault();
  const empId = document.getElementById('pay-employee-id')?.value;
  const projectId = document.getElementById('pay-project-id')?.value;
  const date = document.getElementById('pay-date')?.value;
  const type = document.getElementById('pay-type')?.value;
  const amount = Number(document.getElementById('pay-amount')?.value);
  const paymentMode = document.getElementById('pay-mode')?.value;
  const period = document.getElementById('pay-period')?.value;
  const transactionRef = document.getElementById('pay-ref')?.value;
  const notes = document.getElementById('pay-notes')?.value;

  if (!empId) {
    showToast('Please select a worker / employee', 'error');
    return;
  }
  if (!amount || amount <= 0) {
    showToast('Please enter a valid amount', 'error');
    return;
  }

  const payload = {
    employeeId: empId,
    projectId,
    date,
    type,
    amount,
    paymentMode,
    period,
    transactionRef,
    notes
  };

  try {
    const res = await apiFetch('/api/payroll', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const result = await res.json();
    if (result.success) {
      showToast(`Disbursed ₹${amount.toLocaleString('en-IN')} successfully!`, 'success');
      closeModal('modal-log-salary');
      await loadData();
    } else {
      showToast(result.error || 'Failed to save payment', 'error');
    }
  } catch (err) {
    console.error('Error logging payment:', err);
    showToast('Network error while logging payment', 'error');
  }
}

async function deleteSalaryPayment(payId) {
  if (!confirm('Are you sure you want to delete this payment record? This will adjust financial balances.')) return;
  try {
    const res = await apiFetch(`/api/payroll/${payId}`, { method: 'DELETE' });
    const result = await res.json();
    if (result.success) {
      showToast('Payment record deleted', 'info');
      await loadData();
    } else {
      showToast(result.error || 'Failed to delete payment', 'error');
    }
  } catch (err) {
    console.error('Error deleting payment:', err);
    showToast('Network error deleting payment', 'error');
  }
}

function printPaymentReceipt(payId) {
  const pay = state.salaryPayments.find(p => p.id === payId);
  if (!pay) return;
  const emp = state.employees.find(e => e.id === pay.employeeId);
  const proj = state.projects.find(p => p.id === pay.projectId);

  const printWindow = window.open('', '_blank', 'width=680,height=600');
  if (!printWindow) {
    showToast('Please allow popups to print payment voucher', 'warning');
    return;
  }

  printWindow.document.write(`
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <title>Payment Voucher - ${pay.transactionRef || pay.id}</title>
      <style>
        body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; padding: 25px; color: #1e293b; background: #fff; }
        .voucher-box { border: 2px solid #0f172a; padding: 25px; border-radius: 8px; max-width: 640px; margin: 0 auto; }
        .header { text-align: center; border-bottom: 2px solid #e2e8f0; padding-bottom: 15px; margin-bottom: 18px; position: relative; }
        .header-logo { width: 55px; height: 55px; border-radius: 6px; background: #000; border: 1px solid #0f172a; margin: 0 auto 8px auto; display: block; object-fit: contain; }
        .header h2 { margin: 0; font-size: 1.4rem; text-transform: uppercase; letter-spacing: 0.06em; color: #0f172a; font-weight: 900; }
        .header .gold-span { color: #d97706; }
        .header .tagline { margin: 3px 0 0; font-size: 0.8rem; color: #64748b; font-weight: 700; letter-spacing: 0.05em; }
        .header .address-line { font-size: 0.75rem; color: #475569; margin-top: 4px; }
        .voucher-badge { display: inline-block; background: #fef3c7; color: #92400e; font-weight: 800; font-size: 0.75rem; padding: 3px 10px; border-radius: 4px; border: 1px solid #fcd34d; margin-top: 8px; }
        .meta-row { display: flex; justify-content: space-between; margin-bottom: 10px; font-size: 0.85rem; }
        .detail-table { width: 100%; border-collapse: collapse; margin: 15px 0; }
        .detail-table th, .detail-table td { border: 1px solid #cbd5e1; padding: 8px 12px; font-size: 0.85rem; text-align: left; }
        .detail-table th { background: #f8fafc; font-weight: 600; width: 35%; color: #334155; }
        .amt-highlight { font-size: 1.35rem; font-weight: 800; color: #0f172a; }
        .sign-area { display: flex; justify-content: space-between; margin-top: 45px; padding-top: 15px; }
        .sign-box { text-align: center; width: 42%; border-top: 1px dashed #64748b; padding-top: 6px; font-size: 0.775rem; color: #475569; }
        @media print { button { display: none; } }
      </style>
    </head>
    <body>
      <div class="voucher-box">
        <div class="header">
          <img src="logo.jpg" alt="Amitus Construction" class="header-logo">
          <h2>AMITUS <span class="gold-span">CONSTRUCTION</span></h2>
          <div class="tagline">BUILDING HOME OF YOUR DREAM • SINCE 2001</div>
          <div class="address-line">Water Supply Road, Shibnagar, Agartala, Tripura - 799001 • 📞 098631 77877</div>
          <div class="voucher-badge">PAYMENT DISBURSEMENT VOUCHER</div>
        </div>
        <div class="meta-row">
          <div><strong>Voucher Ref:</strong> ${pay.transactionRef || pay.id}</div>
          <div><strong>Date:</strong> ${formatDate(pay.date)}</div>
        </div>
        <div class="meta-row">
          <div><strong>Site Project:</strong> ${proj ? proj.name + ' [' + proj.code + ']' : 'General Site'}</div>
          <div><strong>Mode:</strong> ${pay.paymentMode || 'Cash'}</div>
        </div>
        <table class="detail-table">
          <tr>
            <th>Paid To (Worker/Staff)</th>
            <td><strong>${pay.employeeName}</strong> ${emp ? '— ' + emp.role : ''}</td>
          </tr>
          <tr>
            <th>Payment Classification</th>
            <td>${pay.type}</td>
          </tr>
          <tr>
            <th>Work Period / Details</th>
            <td>${pay.period || 'Current Payout'}</td>
          </tr>
          <tr>
            <th>Amount Paid</th>
            <td class="amt-highlight">₹ ${(Number(pay.amount) || 0).toLocaleString('en-IN')}</td>
          </tr>
          <tr>
            <th>Remarks / Notes</th>
            <td>${pay.notes || 'Disbursement verified and cleared on-site.'}</td>
          </tr>
        </table>
        <div class="sign-area">
          <div class="sign-box">Received By (Worker Signature/Thumb)</div>
          <div class="sign-box">Authorized By (Site In-Charge)</div>
        </div>
      </div>
      <div style="text-align:center;margin-top:20px;">
        <button onclick="window.print()" style="padding:8px 18px;font-size:0.9rem;cursor:pointer;font-weight:600;background:#0f172a;color:#fff;border:none;border-radius:4px;">Print Voucher</button>
      </div>
      <script>
        setTimeout(() => window.print(), 300);
      </script>
    </body>
    </html>
  `);
  printWindow.document.close();
}

// ====================================================
// 9. WHATSAPP DAILY OPERATIONS BRIEF (9:00 PM AUTOMATION)
// ====================================================
let currentWhatsAppReport = null;

async function openWhatsAppReportModal(targetDate = null) {
  openModal('modal-whatsapp-report');
  const previewBox = document.getElementById('wa-message-preview');
  if (previewBox) {
    previewBox.textContent = '🔄 Loading and compiling today\'s 9:00 PM operational report...';
  }

  try {
    const url = targetDate ? `/api/daily-report?date=${targetDate}` : '/api/daily-report';
    const res = await apiFetch(url);
    const data = await res.json();
    if (data.success && data.report) {
      currentWhatsAppReport = data.report;
      if (previewBox) {
        previewBox.textContent = data.report.messageText;
      }
      const phoneInput = document.getElementById('wa-recipient-phone');
      if (phoneInput && state.settings.phone) {
        phoneInput.value = state.settings.phone;
      }
    } else {
      if (previewBox) previewBox.textContent = 'Failed to generate report from server.';
    }
  } catch (err) {
    console.error('Error fetching daily report:', err);
    if (previewBox) previewBox.textContent = 'Network error fetching daily report.';
  }
}

function copyWhatsAppMessage() {
  const previewBox = document.getElementById('wa-message-preview');
  if (!previewBox || !previewBox.textContent) return;
  navigator.clipboard.writeText(previewBox.textContent).then(() => {
    showToast('WhatsApp Daily Brief copied to clipboard!', 'success');
  }).catch(() => {
    showToast('Could not copy to clipboard', 'error');
  });
}

function sendWhatsAppMessage() {
  const previewBox = document.getElementById('wa-message-preview');
  if (!previewBox || !previewBox.textContent) {
    showToast('No report text available', 'error');
    return;
  }
  const phoneInput = document.getElementById('wa-recipient-phone');
  let rawPhone = phoneInput ? phoneInput.value : '098631 77877';
  let cleanPhone = rawPhone.replace(/[^0-9]/g, '');
  if (cleanPhone.length === 10) cleanPhone = '91' + cleanPhone;
  else if (cleanPhone.startsWith('0')) cleanPhone = '91' + cleanPhone.replace(/^0+/, '');

  const text = previewBox.textContent;
  const waUrl = `https://wa.me/${cleanPhone}?text=${encodeURIComponent(text)}`;
  window.open(waUrl, '_blank');
  showToast('Opening WhatsApp with compiled daily brief...', 'info');
}


// ====================================================
// 10. AMITUS CONSTRUCTION OFFICIAL HOME SHOWCASE (FROM FB & 23-YEAR HERITAGE)
// ====================================================
function renderHomePage(container) {
  const g4Proj = state.projects.find(p => p.id === 'proj_horizon') || state.projects[0] || { code: 'AG4-SHIB', name: 'Amitus G+4 Residency (12 Flats)', location: 'Shibnagar / Dhaleswar, Agartala', constructionPhase: 'RCC Framing', progressPct: 0 };
  const daminiProj = state.projects.find(p => p.id === 'proj_plaza') || state.projects[1] || { code: 'ADR-ABHOY', name: 'Amitus Damini Residency', location: 'Abhoynagar, Agartala', constructionPhase: 'Finishing', progressPct: 0 };
  const senoritaProj = state.projects.find(p => p.id === 'proj_villas') || state.projects[2] || { code: 'ASR-DHAL', name: 'Amitus Senorita Rise & Custom Homes', location: 'Dhaleswar, Agartala', constructionPhase: 'Brickwork & Finishing', progressPct: 0 };

  const progressBarHtml = (pctVal, defaultBarPct) => {
    const num = Number(pctVal) || 0;
    const widthPct = num > 0 ? Math.min(100, num) : defaultBarPct;
    return `
      <div class="project-progress-track">
        <div class="project-progress-fill" style="width:${widthPct}%;"></div>
      </div>
    `;
  };

  container.innerHTML = `
    <!-- 1. Animated Architectural & Real Estate Hero Showcase -->
    <div class="home-hero">
      <div class="home-hero-blueprint-bg"></div>
      <div class="home-hero-grid">
        <div>
          <div class="home-hero-badge">
            <span class="infra-pulse-dot"></span>
            <span>🏗️ AMITUS CONSTRUCTION • REAL ESTATE &amp; CIVIL INFRA SINCE 2001</span>
          </div>

          <h1 class="home-hero-title">
            We Build Iconic <span class="gold-text">Urban Homes</span> &amp; Modern Infrastructure
          </h1>

          <p class="home-hero-sub">
            Over <strong>23+ years</strong> of civil engineering and architectural excellence across Agartala, Tripura. From RERA-registered G+4 residential towers to bespoke turnkey villas, we deliver seismic-safe RCC structures with transparent direct-developer pricing.
          </p>

          <div class="home-hero-actions">
            <a href="tel:09863177877" class="btn btn-primary" style="padding:0.65rem 1.25rem;font-size:0.9rem;font-weight:700;display:inline-flex;align-items:center;gap:0.45rem;text-decoration:none;">
              📞 Call Director (098631 77877)
            </a>
            <a href="https://wa.me/919863177877?text=Hi%20Amitus%20Construction,%20I%20am%20interested%20in%20your%20construction%20and%20apartment%20projects" target="_blank" class="btn btn-secondary" style="padding:0.65rem 1.25rem;font-size:0.9rem;font-weight:700;display:inline-flex;align-items:center;gap:0.45rem;text-decoration:none;">
              💬 WhatsApp Inquiry ↗
            </a>
            <button type="button" class="btn btn-outline" onclick="document.getElementById('home-featured-developments')?.scrollIntoView({behavior:'smooth'})" style="padding:0.65rem 1.1rem;font-size:0.88rem;font-weight:700;">
              🏢 Explore Projects ↓
            </button>
          </div>

          <div class="home-hero-meta" style="margin-top:1.5rem;padding-top:1.1rem;border-top:1px solid var(--border);display:flex;align-items:center;gap:0.9rem;flex-wrap:wrap;font-size:0.8rem;color:var(--text-muted);">
            <div style="display:flex;align-items:center;gap:0.4rem;">
              <span style="color:var(--primary);font-weight:800;">👤 Founder &amp; Director:</span>
              <strong style="color:var(--text-main);">Santanu Bhaumik</strong>
            </div>
            <div class="meta-dot">•</div>
            <div style="display:flex;align-items:center;gap:0.4rem;">
              <span style="color:var(--primary);font-weight:800;">📍 Registered Office:</span>
              <span>Shibnagar / Dhaleswar, Agartala</span>
            </div>
            <div class="meta-dot">•</div>
            <div>
              <a href="https://www.facebook.com/p/AMITUS-INFRA-100054490118222/" target="_blank" style="color:var(--primary);text-decoration:none;font-weight:700;">
                Facebook ↗
              </a>
            </div>
          </div>
        </div>

        <!-- Animated Architectural Skyline & Tower Crane Scene -->
        <div class="hero-skyline-stage" aria-hidden="true">
          <div class="skyline-hud-top">
            <span>📐 STRUCTURAL BLUEPRINT • AGARTALA</span>
            <span>● RERA VERIFIED</span>
          </div>
          <svg class="skyline-svg" viewBox="0 0 420 235" fill="none" xmlns="http://www.w3.org/2000/svg">
            <defs>
              <linearGradient id="towerGradGold" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stop-color="#f59e0b" stop-opacity="0.34"/>
                <stop offset="100%" stop-color="#1e293b" stop-opacity="0.95"/>
              </linearGradient>
              <linearGradient id="towerGradSlate" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stop-color="#38bdf8" stop-opacity="0.22"/>
                <stop offset="100%" stop-color="#0f172a" stop-opacity="0.98"/>
              </linearGradient>
            </defs>

            <!-- Horizon & Ground Slab -->
            <line x1="12" y1="212" x2="408" y2="212" stroke="#f59e0b" stroke-opacity="0.45" stroke-width="1.5"/>
            <line x1="28" y1="218" x2="392" y2="218" stroke="#64748b" stroke-opacity="0.35" stroke-width="1"/>

            <!-- Floating Blueprint Sparks -->
            <circle class="skyline-particle" cx="62" cy="58" r="2.2" fill="#fbbf24"/>
            <circle class="skyline-particle" cx="355" cy="48" r="2.5" fill="#fbbf24" style="animation-delay:1.5s;"/>
            <circle class="skyline-particle" cx="290" cy="34" r="1.8" fill="#38bdf8" style="animation-delay:2.6s;"/>

            <!-- Left Wing Apartment Block -->
            <g class="tower-rise tower-rise-d1">
              <rect x="34" y="108" width="76" height="104" rx="3" fill="url(#towerGradSlate)" stroke="#475569" stroke-width="1.2"/>
              <rect x="44" y="98" width="56" height="10" rx="2" fill="#1e293b" stroke="#64748b" stroke-width="1"/>
              <rect class="win-glow" x="45" y="122" width="16" height="12" rx="1.5" fill="#fbbf24"/>
              <rect class="win-glow-alt" x="77" y="122" width="16" height="12" rx="1.5" fill="#fbbf24"/>
              <rect class="win-glow-alt" x="45" y="146" width="16" height="12" rx="1.5" fill="#fbbf24"/>
              <rect class="win-glow" x="77" y="146" width="16" height="12" rx="1.5" fill="#fbbf24"/>
              <rect class="win-glow" x="45" y="170" width="16" height="12" rx="1.5" fill="#fbbf24"/>
              <rect class="win-glow-alt" x="77" y="170" width="16" height="12" rx="1.5" fill="#fbbf24"/>
            </g>

            <!-- Flagship Center G+4 Residency Tower -->
            <g class="tower-rise tower-rise-d2">
              <rect x="132" y="64" width="108" height="148" rx="4" fill="url(#towerGradGold)" stroke="#f59e0b" stroke-width="1.6"/>
              <rect x="148" y="52" width="76" height="12" rx="2" fill="#1e293b" stroke="#f59e0b" stroke-width="1.2"/>
              <line x1="186" y1="36" x2="186" y2="52" stroke="#fbbf24" stroke-width="1.8"/>
              <circle cx="186" cy="35" r="3" fill="#fbbf24"/>
              <!-- Floor Balcony Glass Slabs -->
              <rect class="win-glow" x="146" y="78" width="22" height="14" rx="2" fill="#fde68a"/>
              <rect class="win-glow-alt" x="175" y="78" width="22" height="14" rx="2" fill="#fbbf24"/>
              <rect class="win-glow" x="204" y="78" width="22" height="14" rx="2" fill="#fde68a"/>
              <rect class="win-glow-alt" x="146" y="106" width="22" height="14" rx="2" fill="#fbbf24"/>
              <rect class="win-glow" x="175" y="106" width="22" height="14" rx="2" fill="#fde68a"/>
              <rect class="win-glow-alt" x="204" y="106" width="22" height="14" rx="2" fill="#fbbf24"/>
              <rect class="win-glow" x="146" y="134" width="22" height="14" rx="2" fill="#fde68a"/>
              <rect class="win-glow-alt" x="175" y="134" width="22" height="14" rx="2" fill="#fbbf24"/>
              <rect class="win-glow" x="204" y="134" width="22" height="14" rx="2" fill="#fde68a"/>
              <rect class="win-glow-alt" x="146" y="162" width="22" height="14" rx="2" fill="#fbbf24"/>
              <rect class="win-glow" x="175" y="162" width="22" height="14" rx="2" fill="#fde68a"/>
              <rect class="win-glow-alt" x="204" y="162" width="22" height="14" rx="2" fill="#fbbf24"/>
              <!-- Grand Lobby Entrance -->
              <rect x="172" y="190" width="28" height="22" rx="2" fill="#fbbf24" fill-opacity="0.85"/>
            </g>

            <!-- Right Contemporary Villa / Duplex Block -->
            <g class="tower-rise tower-rise-d3">
              <rect x="262" y="120" width="84" height="92" rx="3" fill="url(#towerGradSlate)" stroke="#38bdf8" stroke-opacity="0.7" stroke-width="1.3"/>
              <rect x="272" y="108" width="52" height="12" rx="2" fill="#0f172a" stroke="#38bdf8" stroke-opacity="0.5"/>
              <rect class="win-glow-alt" x="274" y="134" width="24" height="16" rx="2" fill="#fbbf24"/>
              <rect class="win-glow" x="308" y="134" width="24" height="16" rx="2" fill="#38bdf8" fill-opacity="0.8"/>
              <rect class="win-glow" x="274" y="164" width="58" height="14" rx="2" fill="#fde68a" fill-opacity="0.85"/>
            </g>

            <!-- Live Animated Construction Tower Crane -->
            <g>
              <!-- Vertical Mast -->
              <line x1="366" y1="212" x2="366" y2="34" stroke="#f59e0b" stroke-width="3"/>
              <line x1="374" y1="212" x2="374" y2="42" stroke="#d97706" stroke-width="2"/>
              <!-- Horizontal Jib Boom -->
              <line x1="250" y1="42" x2="404" y2="42" stroke="#fbbf24" stroke-width="2.5"/>
              <line x1="370" y1="24" x2="262" y2="42" stroke="#f59e0b" stroke-opacity="0.7" stroke-width="1.2"/>
              <line x1="370" y1="24" x2="400" y2="42" stroke="#f59e0b" stroke-opacity="0.7" stroke-width="1.2"/>
              <!-- Moving Trolley + Swaying Steel Girder Load -->
              <g class="crane-trolley-group">
                <rect x="294" y="40" width="14" height="6" rx="1" fill="#f59e0b"/>
                <g class="crane-hook-sway">
                  <line x1="301" y1="46" x2="301" y2="82" stroke="#fde68a" stroke-width="1.4"/>
                  <rect x="288" y="82" width="26" height="7" rx="1.5" fill="#fbbf24"/>
                </g>
              </g>
            </g>
          </svg>
          <div class="skyline-caption-strip">
            <span>🏗️ G+4 Residency • Villas</span>
            <span>🧱 Seismic Zone-V RCC</span>
            <span>🏛️ RERA Certified</span>
          </div>
        </div>
      </div>
    </div>

    <!-- 1b. Animated Infrastructure & Real Estate Capabilities Strip -->
    <div class="infra-marquee-bar" aria-label="Engineering Capabilities">
      <div class="infra-marquee-track">
        ${[0, 1].map(() => `
          <div class="infra-marquee-item"><span class="dot">◆</span> 23+ Years Civil Engineering Heritage</div>
          <div class="infra-marquee-item"><span class="dot">◆</span> RERA Registered: PRTR08210186</div>
          <div class="infra-marquee-item"><span class="dot">◆</span> Earthquake-Resistant RCC Zone-V Design</div>
          <div class="infra-marquee-item"><span class="dot">◆</span> 2BHK &amp; 3BHK Modern Apartments</div>
          <div class="infra-marquee-item"><span class="dot">◆</span> Turnkey Villas in Shibnagar, Dhaleswar &amp; Abhoynagar</div>
          <div class="infra-marquee-item"><span class="dot">◆</span> Direct-Contractor Transparent Pricing</div>
        `).join('')}
      </div>
    </div>

    <!-- 2. Credibility & Milestones Statistics (Animated Count-Up) -->
    <div class="home-stats-grid">
      <div class="home-stat-card" style="animation-delay:0.05s;">
        <div class="home-stat-number"><span data-count-target="23" data-count-suffix="+">23+</span></div>
        <div class="home-stat-label">Years of Engineering Excellence</div>
        <div class="home-stat-sub">Building trust &amp; quality since 2001</div>
      </div>

      <div class="home-stat-card" style="animation-delay:0.12s;">
        <div class="home-stat-number"><span data-count-target="300" data-count-suffix="+">300+</span></div>
        <div class="home-stat-label">Dream Homes Delivered</div>
        <div class="home-stat-sub">Happy families across Agartala &amp; Tripura</div>
      </div>

      <div class="home-stat-card" style="animation-delay:0.19s;">
        <div class="home-stat-number"><span data-count-target="12" data-count-suffix="">12</span></div>
        <div class="home-stat-label">G+4 Luxury Modern Flats</div>
        <div class="home-stat-sub">2BHK &amp; 3BHK in Shibnagar / Dhaleswar</div>
      </div>

      <div class="home-stat-card" style="animation-delay:0.26s;">
        <div class="home-stat-number"><span data-count-target="100" data-count-suffix="%">100%</span></div>
        <div class="home-stat-label">RERA &amp; Structural Certified</div>
        <div class="home-stat-sub">Earthquake-resistant RCC design</div>
      </div>
    </div>

    <!-- 2b. Civil & Real Estate Execution Lifecycle -->
    <div class="home-section-header" style="margin-bottom:1.35rem;">
      <h2>Precision Engineering From Blueprint to Key Handover</h2>
      <p>Every Amitus Construction residence follows strict structural testing and real-time site supervision.</p>
    </div>
    <div class="infra-pillars-grid">
      <div class="infra-pillar-card" style="animation-delay:0.06s;">
        <div class="infra-pillar-step">01</div>
        <h4 style="margin:0 0 0.3rem 0;font-size:0.95rem;font-weight:800;">Soil Testing &amp; Vastu Planning</h4>
        <p style="margin:0;font-size:0.78rem;color:var(--text-muted);line-height:1.5;">Geotechnical soil bearing analysis paired with cross-ventilated 2BHK/3BHK floor plans.</p>
      </div>
      <div class="infra-pillar-card" style="animation-delay:0.12s;">
        <div class="infra-pillar-step">02</div>
        <h4 style="margin:0 0 0.3rem 0;font-size:0.95rem;font-weight:800;">Lab-Tested Steel &amp; RCC</h4>
        <p style="margin:0;font-size:0.78rem;color:var(--text-muted);line-height:1.5;">Seismic Zone-V compliant Fe-550D TMT framing and M25-grade precision concrete pours.</p>
      </div>
      <div class="infra-pillar-card" style="animation-delay:0.18s;">
        <div class="infra-pillar-step">03</div>
        <h4 style="margin:0 0 0.3rem 0;font-size:0.95rem;font-weight:800;">Branded MEP &amp; Finishing</h4>
        <p style="margin:0;font-size:0.78rem;color:var(--text-muted);line-height:1.5;">Concealed copper wiring, CPVC plumbing, vitrified flooring, and weather-shield exteriors.</p>
      </div>
      <div class="infra-pillar-card" style="animation-delay:0.24s;">
        <div class="infra-pillar-step">04</div>
        <h4 style="margin:0 0 0.3rem 0;font-size:0.95rem;font-weight:800;">RERA Compliance &amp; Handover</h4>
        <p style="margin:0;font-size:0.78rem;color:var(--text-muted);line-height:1.5;">Transparent construction-linked milestones with clear title &amp; on-time registry handover.</p>
      </div>
    </div>

    <!-- 3. Featured Real-World Developments (from FB & RERA records) -->
    <div class="home-section-header" id="home-featured-developments">
      <h2>Featured Architectural Developments</h2>
      <p>Discover our premier residential apartment complexes and turnkey dream homes in Agartala.</p>
    </div>

    <div class="home-projects-grid">
      <!-- Project 1: G+4 Residential Complex -->
      <div class="home-project-card" style="animation-delay:0.06s;">
        <div class="home-project-header">
          <div style="display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:0.5rem;">
            <span class="project-code-tag">${g4Proj.code}</span>
            <span class="badge badge-success">Active Slab Casting</span>
          </div>
          <h3 style="font-size:1.15rem;font-weight:800;color:var(--text-main);">
            ${g4Proj.name}
          </h3>
          <div style="font-size:0.775rem;color:var(--text-muted);margin-top:0.25rem;">
            📍 ${g4Proj.location}
          </div>
        </div>

        <div class="home-project-body">
          <div>
            <p style="font-size:0.825rem;color:var(--text-muted);line-height:1.5;margin-bottom:1rem;">
              Premier G+4 storey residential development featuring <strong>12 spacious 2BHK and 3BHK modern flats</strong>. Engineered with earthquake-resistant RCC structural framing, precision roof slab concrete pouring, contemporary elevation, elevator, and covered parking.
            </p>

            <div style="background:var(--bg-subtle);padding:0.65rem 0.85rem;border-radius:var(--radius-sm);border:1px solid var(--border);margin-bottom:1rem;font-size:0.75rem;">
              <div style="display:flex;justify-content:space-between;margin-bottom:0.25rem;">
                <span style="color:var(--text-muted);">Current Civil Phase:</span>
                <strong style="color:var(--text-main);">${g4Proj.constructionPhase}</strong>
              </div>
              <div style="display:flex;justify-content:space-between;">
                <span style="color:var(--text-muted);">Status:</span>
                <strong style="color:var(--primary);">${Number(g4Proj.progressPct) > 0 ? g4Proj.progressPct + '% Complete' : 'Active Construction'}</strong>
              </div>
              ${progressBarHtml(g4Proj.progressPct, 65)}
            </div>
          </div>

          <div style="display:flex;gap:0.4rem;align-items:center;">
            <a href="https://wa.me/919863177877?text=Hi%20Director%20Santanu%20Bhaumik,%20I%20am%20interested%20in%20Amitus%20G%2B4%20Residency%20Shibnagar%20flats" target="_blank" class="btn btn-sm btn-primary" style="flex:1;text-decoration:none;display:inline-flex;align-items:center;justify-content:center;gap:0.4rem;font-weight:700;">
              💬 Inquire for Flats ↗
            </a>
            <a href="tel:09863177877" class="btn btn-sm btn-outline" style="text-decoration:none;display:inline-flex;align-items:center;gap:0.3rem;">
              📞 Call
            </a>
          </div>
        </div>
      </div>

      <!-- Project 2: Amitus Damini Residency -->
      <div class="home-project-card" style="animation-delay:0.14s;">
        <div class="home-project-header">
          <div style="display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:0.5rem;">
            <span class="project-code-tag">${daminiProj.code}</span>
            <span class="badge badge-info">RERA: PRTR08210186</span>
          </div>
          <h3 style="font-size:1.15rem;font-weight:800;color:var(--text-main);">
            ${daminiProj.name}
          </h3>
          <div style="font-size:0.775rem;color:var(--text-muted);margin-top:0.25rem;">
            📍 ${daminiProj.location}
          </div>
        </div>

        <div class="home-project-body">
          <div>
            <p style="font-size:0.825rem;color:var(--text-muted);line-height:1.5;margin-bottom:1rem;">
              Officially <strong>RERA-registered (PRTR08210186)</strong> residential enclave in prestigious Abhoynagar. Designed with premium vitrified tile flooring, 24x7 water supply, power backup, and modern exterior aesthetics. Ready for handover.
            </p>

            <div style="background:var(--bg-subtle);padding:0.65rem 0.85rem;border-radius:var(--radius-sm);border:1px solid var(--border);margin-bottom:1rem;font-size:0.75rem;">
              <div style="display:flex;justify-content:space-between;margin-bottom:0.25rem;">
                <span style="color:var(--text-muted);">Current Phase:</span>
                <strong style="color:var(--text-main);">${daminiProj.constructionPhase}</strong>
              </div>
              <div style="display:flex;justify-content:space-between;">
                <span style="color:var(--text-muted);">Status:</span>
                <strong style="color:var(--success);">${Number(daminiProj.progressPct) > 0 ? daminiProj.progressPct + '% (Finishing Stage)' : 'Finishing & Handover'}</strong>
              </div>
              ${progressBarHtml(daminiProj.progressPct, 85)}
            </div>
          </div>

          <div style="display:flex;gap:0.4rem;align-items:center;">
            <a href="https://wa.me/919863177877?text=Hi%20Director%20Santanu%20Bhaumik,%20I%20am%20interested%20in%20Amitus%20Damini%20Residency%20Abhoynagar%20flats" target="_blank" class="btn btn-sm btn-primary" style="flex:1;text-decoration:none;display:inline-flex;align-items:center;justify-content:center;gap:0.4rem;font-weight:700;">
              💬 Inquire for Flats ↗
            </a>
            <a href="tel:09863177877" class="btn btn-sm btn-outline" style="text-decoration:none;display:inline-flex;align-items:center;gap:0.3rem;">
              📞 Call
            </a>
          </div>
        </div>
      </div>

      <!-- Project 3: Amitus Senorita Rise & Custom Homes -->
      <div class="home-project-card" style="animation-delay:0.22s;">
        <div class="home-project-header">
          <div style="display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:0.5rem;">
            <span class="project-code-tag">${senoritaProj.code}</span>
            <span class="badge badge-warning">Minimalist Facade</span>
          </div>
          <h3 style="font-size:1.15rem;font-weight:800;color:var(--text-main);">
            ${senoritaProj.name}
          </h3>
          <div style="font-size:0.775rem;color:var(--text-muted);margin-top:0.25rem;">
            📍 ${senoritaProj.location}
          </div>
        </div>

        <div class="home-project-body">
          <div>
            <p style="font-size:0.825rem;color:var(--text-muted);line-height:1.5;margin-bottom:1rem;">
              Contemporary architectural apartments and bespoke turnkey villas located in Dhaleswar. Features clean geometric lines, glass and stainless steel balcony railings, and thoughtfully designed cross-ventilated family spaces.
            </p>

            <div style="background:var(--bg-subtle);padding:0.65rem 0.85rem;border-radius:var(--radius-sm);border:1px solid var(--border);margin-bottom:1rem;font-size:0.75rem;">
              <div style="display:flex;justify-content:space-between;margin-bottom:0.25rem;">
                <span style="color:var(--text-muted);">Current Phase:</span>
                <strong style="color:var(--text-main);">${senoritaProj.constructionPhase}</strong>
              </div>
              <div style="display:flex;justify-content:space-between;">
                <span style="color:var(--text-muted);">Status:</span>
                <strong style="color:var(--primary);">${Number(senoritaProj.progressPct) > 0 ? senoritaProj.progressPct + '% Complete' : 'Ongoing Development'}</strong>
              </div>
              ${progressBarHtml(senoritaProj.progressPct, 48)}
            </div>
          </div>

          <div style="display:flex;gap:0.4rem;align-items:center;">
            <a href="https://wa.me/919863177877?text=Hi%20Director%20Santanu%20Bhaumik,%20I%20am%20interested%20in%20Amitus%20Senorita%20Rise%20Dhaleswar%20flats" target="_blank" class="btn btn-sm btn-primary" style="flex:1;text-decoration:none;display:inline-flex;align-items:center;justify-content:center;gap:0.4rem;font-weight:700;">
              💬 Inquire for Flats ↗
            </a>
            <a href="tel:09863177877" class="btn btn-sm btn-outline" style="text-decoration:none;display:inline-flex;align-items:center;gap:0.3rem;">
              📞 Call
            </a>
          </div>
        </div>
      </div>
    </div>

    <!-- 3b. Live Construction Site Progress Gallery Showcase -->
    ${(() => {
      const showcasePhotos = (state.sitePhotos || []).filter(p => p.showcaseOnHome !== false).slice(0, 3);
      return `
        <div class="home-section-header" style="margin-top:2.5rem;">
          <div style="display:flex;justify-content:space-between;align-items:flex-end;flex-wrap:wrap;gap:0.5rem;">
            <div>
              <h2>Live Construction Site Progress</h2>
              <p>Real-time photographic documentation of our active civil construction, slab casting, and finishing.</p>
            </div>
            ${state.auth && state.auth.isAuthenticated ? `
              <button class="btn btn-sm btn-outline" onclick="switchTab('site-photos')">
                📸 View Full Gallery →
              </button>
            ` : ''}
          </div>
        </div>

        ${showcasePhotos.length > 0 ? `
          <div class="photo-gallery-grid" style="margin-bottom:2.5rem;">
            ${showcasePhotos.map(p => `
              <div class="photo-card">
                <div class="photo-img-wrap">
                  <img src="${p.imageUrl || 'logo.jpg'}" alt="${p.title}">
                  <div class="photo-phase-tag">${p.phase}</div>
                </div>
                <div style="padding:1rem;">
                  <div style="display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:0.25rem;">
                    <span style="font-size:0.75rem;color:var(--primary);font-weight:700;">${p.projectName}</span>
                    <span style="font-size:0.7rem;color:var(--text-muted);">${p.date}</span>
                  </div>
                  <h4 style="font-size:0.95rem;font-weight:800;color:var(--text-main);line-height:1.4;margin-bottom:0.4rem;">
                    ${p.title}
                  </h4>
                  <p style="font-size:0.775rem;color:var(--text-muted);line-height:1.4;">
                    ${p.caption}
                  </p>
                </div>
              </div>
            `).join('')}
          </div>
        ` : `
          <div class="content-card" style="padding:2rem;text-align:center;margin-bottom:2.5rem;border:1px dashed var(--border);">
            <div style="font-size:1.75rem;margin-bottom:0.4rem;">📸</div>
            <h4 style="margin:0 0 0.25rem 0;">No Site Progress Photos Uploaded Yet</h4>
            <p style="font-size:0.82rem;color:var(--text-muted);margin:0;">Site supervisors and staff can upload real construction photos after signing in.</p>
          </div>
        `}
      `;
    })()}

    <!-- 4. Director's Heritage & Personal Quality Guarantee -->
    <div class="home-quote-card">
      <div style="width:68px;height:68px;border-radius:50%;background:#000;border:2px solid var(--primary);display:flex;align-items:center;justify-content:center;flex-shrink:0;overflow:hidden;box-shadow:0 4px 14px rgba(0,0,0,0.4);">
        <img src="logo.jpg" alt="Santanu Bhaumik" style="width:100%;height:100%;object-fit:contain;">
      </div>
      <div>
        <div style="font-size:1.05rem;font-style:italic;color:var(--text-main);line-height:1.6;font-weight:500;">
          "For more than 23 years, our philosophy at Amitus Construction has been simple: we do not merely construct concrete structures; we build homes where families thrive and dreams take root. Every slab we cast and every brick we lay carries our personal guarantee of safety, durability, and craftsmanship."
        </div>
        <div style="margin-top:0.75rem;display:flex;align-items:center;gap:0.5rem;flex-wrap:wrap;">
          <strong style="font-size:0.95rem;color:var(--primary);">Santanu Bhaumik</strong>
          <span style="color:var(--text-muted);font-size:0.8rem;">— Founder &amp; Managing Director, Amitus Construction (Since 2001)</span>
          <a href="tel:09863177877" style="color:var(--text-main);font-size:0.75rem;font-weight:700;margin-left:auto;text-decoration:none;">
            📞 098631 77877
          </a>
        </div>
      </div>
    </div>

    <!-- 5. Interactive Dream Home Consultation & Booking Form -->
    <div class="home-inquiry-box">
      <div style="text-align:center;max-width:600px;margin:0 auto 1.5rem auto;">
        <span class="badge" style="background:var(--primary-light);color:var(--primary);border:1px solid var(--border-focus);font-size:0.7rem;font-weight:800;text-transform:uppercase;">
          FREE SITE VISIT &amp; CONSULTATION
        </span>
        <h2 style="font-size:1.5rem;font-weight:800;color:var(--text-main);margin-top:0.4rem;">
          Plan Your Dream Home with Amitus Construction
        </h2>
        <p style="font-size:0.825rem;color:var(--text-muted);margin-top:0.25rem;">
          Interested in booking a 2BHK/3BHK flat or constructing a custom house in Agartala? Send your specifications directly to Director Santanu Bhaumik via WhatsApp.
        </p>
      </div>

      <form id="form-home-inquiry" onsubmit="submitHomeInquiry(event)" style="max-width:720px;margin:0 auto;">
        <div class="form-grid">
          <div class="form-group">
            <label class="form-label">Your Full Name <span class="req">*</span></label>
            <input type="text" id="inquiry-name" class="form-control" required placeholder="e.g. Subrata Debbarma / Anirban Roy">
          </div>
          <div class="form-group">
            <label class="form-label">Mobile Number (WhatsApp Preferred) <span class="req">*</span></label>
            <input type="tel" id="inquiry-phone" class="form-control" required placeholder="e.g. 098631 XXXXX">
          </div>
        </div>

        <div class="form-grid-3">
          <div class="form-group">
            <label class="form-label">Project Interest <span class="req">*</span></label>
            <select id="inquiry-type" class="form-control" required>
              <option value="2BHK Modern Flat (G+4 Shibnagar)">2BHK Flat — G+4 Shivnagar</option>
              <option value="3BHK Luxury Flat (G+4 Shibnagar)">3BHK Flat — G+4 Shivnagar</option>
              <option value="Damini Residency Flat (Abhoynagar)">Damini Residency (Abhoynagar)</option>
              <option value="Senorita Rise Apartment (Dhaleswar)">Senorita Rise (Dhaleswar)</option>
              <option value="Turnkey Custom Home / Duplex Construction">Custom Turnkey Home Construction</option>
              <option value="Commercial Complex / Shed Construction">Commercial Development</option>
            </select>
          </div>
          <div class="form-group">
            <label class="form-label">Preferred Location in Agartala</label>
            <input type="text" id="inquiry-location" class="form-control" placeholder="e.g. Shibnagar, Dhaleswar, Abhoynagar">
          </div>
          <div class="form-group">
            <label class="form-label">Estimated Budget</label>
            <select id="inquiry-budget" class="form-control">
              <option value="₹ 25 Lakhs - ₹ 40 Lakhs">₹ 25 Lakhs - ₹ 40 Lakhs</option>
              <option value="₹ 40 Lakhs - ₹ 60 Lakhs" selected>₹ 40 Lakhs - ₹ 60 Lakhs</option>
              <option value="₹ 60 Lakhs - ₹ 1 Crore">₹ 60 Lakhs - ₹ 1 Crore</option>
              <option value="Above ₹ 1 Crore">Above ₹ 1 Crore</option>
            </select>
          </div>
        </div>

        <div class="form-group">
          <label class="form-label">Specific Requirements / Message</label>
          <textarea id="inquiry-message" class="form-control" rows="2" placeholder="e.g. Looking for a 3rd-floor 3BHK with covered car parking and south-facing balcony..."></textarea>
        </div>

        <div style="text-align:center;margin-top:1.25rem;">
          <button type="submit" class="btn btn-primary home-inquiry-submit" style="padding:0.75rem 1.5rem;font-size:0.95rem;font-weight:800;border-radius:var(--radius-sm);box-shadow:0 4px 14px rgba(245,158,11,0.35);">
            📲 Submit Inquiry via WhatsApp to Director Santanu Bhaumik ↗
          </button>
        </div>
      </form>
    </div>

    <!-- 6. Office Location & Facebook Community Card -->
    <div style="background:var(--bg-subtle);border:1px solid var(--border);border-radius:var(--radius-lg);padding:1.5rem 1.75rem;display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:1.25rem;margin-bottom:2rem;">
      <div style="display:flex;align-items:center;gap:1rem;">
        <div style="width:48px;height:48px;border-radius:var(--radius-sm);background:#000;border:1px solid var(--border-focus);display:flex;align-items:center;justify-content:center;overflow:hidden;flex-shrink:0;">
          <img src="logo.jpg" alt="Amitus Construction" style="width:100%;height:100%;object-fit:contain;">
        </div>
        <div>
          <h4 style="font-size:1.05rem;font-weight:800;color:var(--text-main);">
            Amitus Construction Registered Office &amp; Site Engineering Bay
          </h4>
          <p style="font-size:0.8rem;color:var(--text-muted);margin-top:2px;">
            Water Supply Road, Shibnagar, Dhaleswar, Agartala, Tripura - 799001 • Hotline: <strong>098631 77877</strong>
          </p>
        </div>
      </div>

      <div style="display:flex;gap:0.5rem;align-items:center;flex-wrap:wrap;">
        <a href="https://www.google.com/maps/dir/Amitus+Infra,+Water+Supply+Rd,+Shibnagar,+Dhaleswar,+Agartala,+Tripura+799004/23.8298247,91.2917605/@23.8307982,91.2925526,455m/data=!3m2!1e3!4b1!4m8!4m7!1m5!1m1!1s0x3753f3d8c074ef9b:0x80169c98304c1552!2m2!1d91.2958744!2d23.8313774!1m0?entry=ttu&g_ep=EgoyMDI2MTExNy4wIKXMDSoASAFQAw%3D%3D" target="_blank" class="btn-directions" style="padding:0.5rem 1rem;font-size:0.8rem;">
          🗺️ Get Directions on Google Maps ↗
        </a>
        <a href="https://www.facebook.com/p/AMITUS-INFRA-100054490118222/" target="_blank" class="btn btn-sm" style="padding:0.5rem 1rem;font-size:0.8rem;display:inline-flex;align-items:center;gap:0.35rem;">
          🌐 Official Facebook Page (7K+ Views) ↗
        </a>
      </div>
    </div>
  `;

  animateHomeCounters(container);
}

function animateHomeCounters(rootEl) {
  if (!rootEl) return;
  const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const targets = rootEl.querySelectorAll('[data-count-target]');
  targets.forEach(el => {
    const endVal = Number(el.getAttribute('data-count-target')) || 0;
    const suffix = el.getAttribute('data-count-suffix') || '';
    if (reduced || endVal <= 0) {
      el.textContent = `${endVal}${suffix}`;
      return;
    }
    const duration = 700;
    const startTs = performance.now();
    const tick = (now) => {
      if (!document.body.contains(el)) return;
      const progress = Math.min(1, (now - startTs) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      const cur = Math.round(eased * endVal);
      el.textContent = `${cur}${suffix}`;
      if (progress < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
}


function submitHomeInquiry(e) {
  e.preventDefault();
  const name = document.getElementById('inquiry-name')?.value.trim();
  const phone = document.getElementById('inquiry-phone')?.value.trim();
  const type = document.getElementById('inquiry-type')?.value;
  const location = document.getElementById('inquiry-location')?.value.trim() || 'Agartala';
  const budget = document.getElementById('inquiry-budget')?.value;
  const msg = document.getElementById('inquiry-message')?.value.trim() || 'Interested in booking / consultation.';

  if (!name || !phone) {
    showToast('Please provide your name and phone number', 'error');
    return;
  }

  let text = `🏗️ *AMITUS CONSTRUCTION — CLIENT INQUIRY*\n`;
  text += `👤 *Name:* ${name}\n`;
  text += `📞 *Phone:* ${phone}\n`;
  text += `🏢 *Interested In:* ${type}\n`;
  text += `📍 *Preferred Area:* ${location}\n`;
  text += `💰 *Budget Range:* ${budget}\n`;
  text += `💬 *Requirements:* ${msg}\n\n`;
  text += `_Submitted via Amitus Construction Online Portal_`;

  const waUrl = `https://wa.me/919863177877?text=${encodeURIComponent(text)}`;
  window.open(waUrl, '_blank');
  showToast('Inquiry prepared! Opening WhatsApp to connect with Director Santanu Bhaumik...', 'success');
}


// ====================================================
// SERVICE WORKER SETUP
// ====================================================
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js')
      .catch(err => console.log('SW registration error:', err));
  });
}

// ====================================================
// 1. CIVIL ENGINEERING CONCRETE & MATERIAL ESTIMATOR
// ====================================================
function renderCivilEstimator(container) {
  const activeTab = state.activeEstimatorTab || 'concrete';
  const targetSiteId = state.selectedProjectId !== 'all' ? state.selectedProjectId : (state.projects[0]?.id || 'proj_horizon');
  const targetProject = state.projects.find(p => p.id === targetSiteId) || state.projects[0] || { id: 'proj_horizon', name: 'Amitus G+4 Residency', code: 'AG4-SHIB' };

  container.innerHTML = `
    <div class="content-header-row" style="margin-bottom:1.25rem;">
      <div>
        <h2 style="font-size:1.4rem;font-weight:800;color:var(--text-main);display:flex;align-items:center;gap:0.5rem;">
          📐 Civil Engineering Quantity & Concrete Estimator
        </h2>
        <p style="font-size:0.825rem;color:var(--text-muted);margin-top:2px;">
          Calculate precise civil material quantities (Cement Bags, Sand CFT, Stone Chips, Steel rebar & Bricks) based on IS 456 standards and compare directly against site stock.
        </p>
      </div>

      <div style="display:flex;align-items:center;gap:0.5rem;">
        <label style="font-size:0.775rem;font-weight:700;color:var(--text-muted);">Site Stock Check:</label>
        <select id="estimator-site-select" class="form-control form-control-sm" style="width:230px;" onchange="changeEstimatorSite(this.value)">
          ${state.projects.map(p => `
            <option value="${p.id}" ${p.id === targetSiteId ? 'selected' : ''}>${p.name} [${p.code}]</option>
          `).join('')}
        </select>
      </div>
    </div>

    <!-- Mode Selector Sub-Tabs -->
    <div style="display:flex;gap:0.4rem;border-bottom:1px solid var(--border);padding-bottom:0.75rem;margin-bottom:1.5rem;overflow-x:auto;">
      <button class="btn btn-sm ${activeTab === 'concrete' ? 'btn-primary' : ''}" onclick="switchEstimatorTab('concrete')">
        🏗️ RCC Roof Slab / Beam / Column
      </button>
      <button class="btn btn-sm ${activeTab === 'brick' ? 'btn-primary' : ''}" onclick="switchEstimatorTab('brick')">
        🧱 Brickwork Masonry (5" & 10" Walls)
      </button>
      <button class="btn btn-sm ${activeTab === 'plaster' ? 'btn-primary' : ''}" onclick="switchEstimatorTab('plaster')">
        🪵 Wall Plaster & Primer (12mm/15mm)
      </button>
    </div>

    <div id="estimator-tab-content">
      ${activeTab === 'concrete' ? getConcreteEstimatorHtml(targetProject) : (activeTab === 'brick' ? getBrickEstimatorHtml(targetProject) : getPlasterEstimatorHtml(targetProject))}
    </div>
  `;

  // Attach live calculation triggers
  if (activeTab === 'concrete') calculateConcreteEstimates();
  else if (activeTab === 'brick') calculateBrickEstimates();
  else if (activeTab === 'plaster') calculatePlasterEstimates();
}

function switchEstimatorTab(tab) {
  state.activeEstimatorTab = tab;
  renderActiveTab();
}

function changeEstimatorSite(siteId) {
  state.selectedProjectId = siteId;
  renderActiveTab();
}

function getConcreteEstimatorHtml(project) {
  return `
    <div class="estimator-calc-card">
      <div class="estimator-header-row">
        <div>
          <h3 style="font-size:1.15rem;font-weight:800;color:var(--text-main);">
            RCC Concrete & Steel Requisition for Roof Slab / Frame
          </h3>
          <p style="font-size:0.775rem;color:var(--text-muted);margin-top:2px;">
            Standard Dry Shrinkage Multiplier: 1.54 • IS 456 Structural Concrete Proportions
          </p>
        </div>
        <span class="badge badge-info" style="font-size:0.75rem;">Selected Site: ${project.name}</span>
      </div>

      <div class="form-grid-3">
        <div class="form-group">
          <label class="form-label">Slab Length (Feet) <span class="req">*</span></label>
          <input type="number" id="calc-length" class="form-control" value="45" min="1" step="0.5" oninput="calculateConcreteEstimates()">
        </div>
        <div class="form-group">
          <label class="form-label">Slab Width (Feet) <span class="req">*</span></label>
          <input type="number" id="calc-width" class="form-control" value="30" min="1" step="0.5" oninput="calculateConcreteEstimates()">
        </div>
        <div class="form-group">
          <label class="form-label">Slab Thickness / Depth (Inches) <span class="req">*</span></label>
          <input type="number" id="calc-depth" class="form-control" value="5" min="3" step="0.5" oninput="calculateConcreteEstimates()">
        </div>
      </div>

      <div class="form-grid">
        <div class="form-group">
          <label class="form-label">Concrete Mix Grade / Proportion <span class="req">*</span></label>
          <select id="calc-mix" class="form-control" onchange="calculateConcreteEstimates()">
            <option value="M20" selected>M20 Grade (1 : 1.5 : 3) — Standard for RCC Slabs & Beams</option>
            <option value="M15">M15 Grade (1 : 2 : 4) — Flooring PCC & Foundation</option>
            <option value="M25">M25 Grade (1 : 1 : 2) — Heavy Load Columns & Water Tanks</option>
            <option value="M10">M10 Grade (1 : 3 : 6) — Lean Concrete Sub-base</option>
          </select>
        </div>
        <div class="form-group">
          <label class="form-label">Estimated TMT Steel Reinforcement Ratio</label>
          <select id="calc-steel-pct" class="form-control" onchange="calculateConcreteEstimates()">
            <option value="1.0" selected>1.0% of Concrete Volume (Standard Residential Slab)</option>
            <option value="1.25">1.25% (Heavy Slab with Cantilever / Deep Beams)</option>
            <option value="1.5">1.5% (High Stress Columns & Footings)</option>
          </select>
        </div>
      </div>

      <!-- Live Calculation Breakdown Display -->
      <div class="estimator-results-box" id="concrete-calc-results">
        <!-- Rendered by calculateConcreteEstimates -->
      </div>
    </div>
  `;
}


function calculateConcreteEstimates() {
  const L = parseFloat(document.getElementById('calc-length')?.value) || 0;
  const W = parseFloat(document.getElementById('calc-width')?.value) || 0;
  const D_in = parseFloat(document.getElementById('calc-depth')?.value) || 0;
  const mix = document.getElementById('calc-mix')?.value || 'M20';
  const steelPct = parseFloat(document.getElementById('calc-steel-pct')?.value) || 1.0;

  // Wet Volume in Cu.Ft
  const wetVolCFT = L * W * (D_in / 12);
  const wetVolM3 = wetVolCFT / 35.3147;
  // Dry volume shrinkage factor 1.54
  const dryVolCFT = wetVolCFT * 1.54;
  const dryVolM3 = wetVolM3 * 1.54;

  let cementRatio = 1, sandRatio = 1.5, stoneRatio = 3;
  if (mix === 'M15') { cementRatio = 1; sandRatio = 2; stoneRatio = 4; }
  else if (mix === 'M25') { cementRatio = 1; sandRatio = 1; stoneRatio = 2; }
  else if (mix === 'M10') { cementRatio = 1; sandRatio = 3; stoneRatio = 6; }

  const totalParts = cementRatio + sandRatio + stoneRatio;

  // Cement in bags (1 bag = 50kg = 0.0347 m3, density = 1440 kg/m3)
  const cementVolM3 = dryVolM3 * (cementRatio / totalParts);
  const cementKg = cementVolM3 * 1440;
  const cementBags = Math.ceil(cementKg / 50);

  // Sand in CFT and Brass (1 Brass = 100 CFT)
  const sandCFT = Math.round(dryVolCFT * (sandRatio / totalParts));
  const sandBrass = (sandCFT / 100).toFixed(2);

  // Stone Chips Aggregate in CFT and Brass
  const stoneCFT = Math.round(dryVolCFT * (stoneRatio / totalParts));
  const stoneBrass = (stoneCFT / 100).toFixed(2);

  // Steel in kg: 7850 kg/m3 * steelPct / 100 * wetVolM3
  const steelKg = Math.round(7850 * (steelPct / 100) * wetVolM3);
  const steelTons = (steelKg / 1000).toFixed(2);

  // Approximate Water required at 0.45 W/C ratio
  const waterLiters = Math.round(cementBags * 50 * 0.45);

  // Current Site Stock Comparison
  const targetSiteId = document.getElementById('estimator-site-select')?.value || state.selectedProjectId;
  const siteInventory = state.inventory.filter(i => targetSiteId === 'all' || i.projectId === targetSiteId);

  // Find matching items in stock
  const cementItem = siteInventory.find(i => i.category.toLowerCase().includes('cement') || i.name.toLowerCase().includes('cement')) || { quantity: 0, unit: 'Bags' };
  const steelItem = siteInventory.find(i => i.category.toLowerCase().includes('steel') || i.name.toLowerCase().includes('tmt') || i.name.toLowerCase().includes('tiscon')) || { quantity: 0, unit: 'Tons' };
  const sandItem = siteInventory.find(i => i.name.toLowerCase().includes('sand') || i.category.toLowerCase().includes('sand')) || { quantity: 0, unit: 'Brass' };
  const stoneItem = siteInventory.find(i => i.name.toLowerCase().includes('stone') || i.name.toLowerCase().includes('aggregate')) || { quantity: 0, unit: 'Brass' };

  const cementDiff = cementItem.quantity - cementBags;
  const steelInTons = parseFloat(steelTons);
  const steelDiff = (steelItem.quantity - steelInTons).toFixed(2);
  const sandInBrass = parseFloat(sandBrass);
  const sandDiff = (sandItem.quantity - sandInBrass).toFixed(2);
  const stoneInBrass = parseFloat(stoneBrass);
  const stoneDiff = (stoneItem.quantity - stoneInBrass).toFixed(2);

  const container = document.getElementById('concrete-calc-results');
  if (!container) return;

  container.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:1rem;flex-wrap:wrap;gap:0.5rem;">
      <h4 style="font-size:1.05rem;font-weight:800;color:var(--text-main);">
        Material Requirement Breakdown
      </h4>
      <div style="font-size:0.8rem;color:var(--text-muted);">
        Wet Volume: <strong style="color:var(--text-main);">${wetVolCFT.toFixed(1)} CFT</strong> (${wetVolM3.toFixed(2)} m³) • Dry Shrinkage Vol: <strong>${dryVolCFT.toFixed(1)} CFT</strong>
      </div>
    </div>

    <div style="display:grid;grid-template-columns:repeat(auto-fit, minmax(170px, 1fr));gap:0.75rem;margin-bottom:1.25rem;">
      <div class="calc-stat-pill">
        <span class="val">${cementBags} Bags</span>
        <span class="lbl">UltraTech Cement (50kg)</span>
      </div>
      <div class="calc-stat-pill">
        <span class="val">${sandCFT} CFT</span>
        <span class="lbl">River Sand (${sandBrass} Brass)</span>
      </div>
      <div class="calc-stat-pill">
        <span class="val">${stoneCFT} CFT</span>
        <span class="lbl">Stone Aggregates (${stoneBrass} Brass)</span>
      </div>
      <div class="calc-stat-pill">
        <span class="val">${steelKg} kg</span>
        <span class="lbl">TMT Rebars (${steelTons} Tons)</span>
      </div>
      <div class="calc-stat-pill">
        <span class="val">${waterLiters} Liters</span>
        <span class="lbl">Water (W/C: 0.45)</span>
      </div>
    </div>

    <!-- Live Site Stock Comparison -->
    <div style="background:var(--bg-card);border:1px solid var(--border);border-radius:var(--radius-sm);padding:1rem;margin-bottom:1.25rem;">
      <div style="font-size:0.8rem;font-weight:800;color:var(--text-main);text-transform:uppercase;margin-bottom:0.75rem;display:flex;justify-content:space-between;align-items:center;">
        <span>📊 Stock Availability at Selected Construction Site:</span>
        <span style="color:var(--primary);font-size:0.75rem;">Real-time Inventory Link</span>
      </div>

      <div class="stock-comparison-row">
        <div>
          <strong>Cement:</strong> Needed: <strong>${cementBags} Bags</strong> vs In Stock: <strong>${cementItem.quantity} Bags</strong>
        </div>
        <span class="badge ${cementDiff >= 0 ? 'badge-success' : 'badge-danger'}">
          ${cementDiff >= 0 ? '✅ Stock Sufficient (+' + cementDiff + ' surplus)' : '🔴 Shortage (' + Math.abs(cementDiff) + ' bags needed)'}
        </span>
      </div>

      <div class="stock-comparison-row">
        <div>
          <strong>TMT Steel:</strong> Needed: <strong>${steelTons} Tons</strong> vs In Stock: <strong>${steelItem.quantity} Tons</strong>
        </div>
        <span class="badge ${steelDiff >= 0 ? 'badge-success' : 'badge-danger'}">
          ${steelDiff >= 0 ? '✅ Sufficient' : '🔴 Shortage (' + Math.abs(steelDiff) + ' Tons needed)'}
        </span>
      </div>

      <div class="stock-comparison-row">
        <div>
          <strong>River Sand:</strong> Needed: <strong>${sandBrass} Brass</strong> vs In Stock: <strong>${sandItem.quantity} Brass</strong>
        </div>
        <span class="badge ${sandDiff >= 0 ? 'badge-success' : 'badge-danger'}">
          ${sandDiff >= 0 ? '✅ Sufficient' : '🔴 Shortage (' + Math.abs(sandDiff) + ' Brass needed)'}
        </span>
      </div>

      <div class="stock-comparison-row">
        <div>
          <strong>Stone Chips:</strong> Needed: <strong>${stoneBrass} Brass</strong> vs In Stock: <strong>${stoneItem.quantity} Brass</strong>
        </div>
        <span class="badge ${stoneDiff >= 0 ? 'badge-success' : 'badge-danger'}">
          ${stoneDiff >= 0 ? '✅ Sufficient' : '🔴 Shortage (' + Math.abs(stoneDiff) + ' Brass needed)'}
        </span>
      </div>
    </div>

    <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:0.75rem;">
      <span style="font-size:0.75rem;color:var(--text-muted);">
        ⚡ Formula: Dry Vol = Wet Vol × 1.54 • IS 456 M20 (1:1.5:3) • Steel @ ${steelPct}% volume
      </span>
      <button class="btn btn-primary btn-sm" onclick="sendEstimatorWhatsApp('concrete', ${cementBags}, '${sandBrass}', '${stoneBrass}', '${steelTons}', ${wetVolCFT.toFixed(0)})">
        📲 Share Requisition / Indent via WhatsApp ↗
      </button>
    </div>
  `;
}


function getBrickEstimatorHtml(project) {
  return `
    <div class="estimator-calc-card">
      <div class="estimator-header-row">
        <div>
          <h3 style="font-size:1.15rem;font-weight:800;color:var(--text-main);">
            Brickwork & Mortar Estimator (First-Class Burnt Clay Bricks)
          </h3>
          <p style="font-size:0.775rem;color:var(--text-muted);margin-top:2px;">
            Standard 10-inch External Load-bearing or 5-inch Internal Partition Walls with Deductions
          </p>
        </div>
        <span class="badge badge-info" style="font-size:0.75rem;">${project.name}</span>
      </div>

      <div class="form-grid-3">
        <div class="form-group">
          <label class="form-label">Wall Total Length (Feet) <span class="req">*</span></label>
          <input type="number" id="brick-wall-length" class="form-control" value="60" min="1" step="0.5" oninput="calculateBrickEstimates()">
        </div>
        <div class="form-group">
          <label class="form-label">Wall Height (Feet) <span class="req">*</span></label>
          <input type="number" id="brick-wall-height" class="form-control" value="10" min="1" step="0.5" oninput="calculateBrickEstimates()">
        </div>
        <div class="form-group">
          <label class="form-label">Wall Thickness <span class="req">*</span></label>
          <select id="brick-wall-thick" class="form-control" onchange="calculateBrickEstimates()">
            <option value="5">5 Inches (Single Brick Partition Wall)</option>
            <option value="10" selected>10 Inches (Double Brick External Wall)</option>
          </select>
        </div>
      </div>

      <div class="form-grid-3">
        <div class="form-group">
          <label class="form-label">Number of Doors (7ft × 3.5ft deduction)</label>
          <input type="number" id="brick-doors" class="form-control" value="2" min="0" oninput="calculateBrickEstimates()">
        </div>
        <div class="form-group">
          <label class="form-label">Number of Windows (4ft × 4ft deduction)</label>
          <input type="number" id="brick-windows" class="form-control" value="3" min="0" oninput="calculateBrickEstimates()">
        </div>
        <div class="form-group">
          <label class="form-label">Mortar Cement-Sand Proportion</label>
          <select id="brick-mortar-mix" class="form-control" onchange="calculateBrickEstimates()">
            <option value="1:5">1 : 5 Mortar (Rich Brickwork)</option>
            <option value="1:6" selected>1 : 6 Mortar (Standard PWD Mix)</option>
          </select>
        </div>
      </div>

      <div class="estimator-results-box" id="brick-calc-results"></div>
    </div>
  `;
}


function calculateBrickEstimates() {
  const L = parseFloat(document.getElementById('brick-wall-length')?.value) || 0;
  const H = parseFloat(document.getElementById('brick-wall-height')?.value) || 0;
  const thick = parseInt(document.getElementById('brick-wall-thick')?.value) || 10;
  const doors = parseInt(document.getElementById('brick-doors')?.value) || 0;
  const windows = parseInt(document.getElementById('brick-windows')?.value) || 0;
  const mortarMix = document.getElementById('brick-mortar-mix')?.value || '1:6';

  const grossArea = L * H;
  const deductionArea = (doors * 7 * 3.5) + (windows * 4 * 4);
  const netArea = Math.max(0, grossArea - deductionArea);

  // Standard Indian modular bricks:
  // For 5" wall: ~4.5 bricks per sq.ft + 5% breakage allowance = ~4.7 bricks/sq.ft
  // For 10" wall: ~9.0 bricks per sq.ft + 5% breakage allowance = ~9.45 bricks/sq.ft
  const bricksPerSqFt = thick === 5 ? 4.75 : 9.5;
  const totalBricks = Math.ceil(netArea * bricksPerSqFt);

  // Mortar requirements:
  // For 1000 bricks in 1:6 mix: ~1.25 bags cement, ~18 CFT sand
  const cementBags = Math.ceil((totalBricks / 1000) * (mortarMix === '1:5' ? 1.45 : 1.25));
  const sandCFT = Math.round((totalBricks / 1000) * 18);
  const sandBrass = (sandCFT / 100).toFixed(2);

  const container = document.getElementById('brick-calc-results');
  if (!container) return;

  container.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:1rem;flex-wrap:wrap;gap:0.5rem;">
      <h4 style="font-size:1.05rem;font-weight:800;color:var(--text-main);">
        Brickwork & Mortar Estimation
      </h4>
      <div style="font-size:0.8rem;color:var(--text-muted);">
        Gross Area: <strong>${grossArea} sq.ft</strong> • Net Masonry: <strong style="color:var(--primary);">${netArea.toFixed(0)} sq.ft</strong>
      </div>
    </div>

    <div style="display:grid;grid-template-columns:repeat(auto-fit, minmax(170px, 1fr));gap:0.75rem;margin-bottom:1.25rem;">
      <div class="calc-stat-pill">
        <span class="val">${totalBricks.toLocaleString('en-IN')} Pcs</span>
        <span class="lbl">First-Class Red Bricks</span>
      </div>
      <div class="calc-stat-pill">
        <span class="val">${cementBags} Bags</span>
        <span class="lbl">Mortar Cement (${mortarMix})</span>
      </div>
      <div class="calc-stat-pill">
        <span class="val">${sandCFT} CFT</span>
        <span class="lbl">Screened Sand (${sandBrass} Brass)</span>
      </div>
      <div class="calc-stat-pill">
        <span class="val">₹ ${(totalBricks * 9.5 + cementBags * 390 + sandCFT * 85).toLocaleString('en-IN', {maximumFractionDigits:0})}</span>
        <span class="lbl">Estimated Material Cost</span>
      </div>
    </div>

    <div style="text-align:right;">
      <button class="btn btn-primary btn-sm" onclick="sendEstimatorWhatsApp('brick', ${totalBricks}, ${cementBags}, '${sandBrass}', 0, ${netArea.toFixed(0)})">
        📲 Send Brickwork Indent via WhatsApp ↗
      </button>
    </div>
  `;
}


function getPlasterEstimatorHtml(project) {
  return `
    <div class="estimator-calc-card">
      <div class="estimator-header-row">
        <div>
          <h3 style="font-size:1.15rem;font-weight:800;color:var(--text-main);">
            Wall & Ceiling Plastering / Primer Estimator
          </h3>
          <p style="font-size:0.775rem;color:var(--text-muted);margin-top:2px;">
            12mm Internal Plaster, 18mm External Weather Plaster, and Acrylic Primer Coverage
          </p>
        </div>
        <span class="badge badge-info" style="font-size:0.75rem;">${project.name}</span>
      </div>

      <div class="form-grid-3">
        <div class="form-group">
          <label class="form-label">Total Plaster Surface Area (Sq.Ft) <span class="req">*</span></label>
          <input type="number" id="plaster-area" class="form-control" value="2500" min="10" step="50" oninput="calculatePlasterEstimates()">
        </div>
        <div class="form-group">
          <label class="form-label">Plaster Thickness <span class="req">*</span></label>
          <select id="plaster-thick" class="form-control" onchange="calculatePlasterEstimates()">
            <option value="12" selected>12 mm (Internal Brick Walls)</option>
            <option value="15">15 mm (Ceiling / Rough Surfaces)</option>
            <option value="18">18 mm (External Weather Facade)</option>
          </select>
        </div>
        <div class="form-group">
          <label class="form-label">Mix Proportion</label>
          <select id="plaster-mix" class="form-control" onchange="calculatePlasterEstimates()">
            <option value="1:4">1 : 4 (Ceiling & Rich Mix)</option>
            <option value="1:6" selected>1 : 6 (Standard Internal / External)</option>
          </select>
        </div>
      </div>

      <div class="estimator-results-box" id="plaster-calc-results"></div>
    </div>
  `;
}


function calculatePlasterEstimates() {
  const areaSqFt = parseFloat(document.getElementById('plaster-area')?.value) || 0;
  const thickMm = parseInt(document.getElementById('plaster-thick')?.value) || 12;
  const mix = document.getElementById('plaster-mix')?.value || '1:6';

  // Volume in m3: Area (m2) * thick (m)
  const areaM2 = areaSqFt / 10.764;
  const wetVolM3 = areaM2 * (thickMm / 1000);
  const dryVolM3 = wetVolM3 * 1.35; // 35% shrinkage & filling voids

  const parts = mix === '1:4' ? 5 : 7;
  const cementM3 = dryVolM3 * (1 / parts);
  const cementBags = Math.ceil((cementM3 * 1440) / 50);

  const sandM3 = dryVolM3 * ((parts - 1) / parts);
  const sandCFT = Math.round(sandM3 * 35.3147);
  const sandBrass = (sandCFT / 100).toFixed(2);

  // Primer coverage ~120 sq.ft per Liter
  const primerLiters = Math.ceil(areaSqFt / 120);

  const container = document.getElementById('plaster-calc-results');
  if (!container) return;

  container.innerHTML = `
    <div style="display:grid;grid-template-columns:repeat(auto-fit, minmax(170px, 1fr));gap:0.75rem;margin-bottom:1.25rem;">
      <div class="calc-stat-pill">
        <span class="val">${cementBags} Bags</span>
        <span class="lbl">Plastering Cement</span>
      </div>
      <div class="calc-stat-pill">
        <span class="val">${sandCFT} CFT</span>
        <span class="lbl">Fine Plaster Sand (${sandBrass} Brass)</span>
      </div>
      <div class="calc-stat-pill">
        <span class="val">${primerLiters} Liters</span>
        <span class="lbl">Wall Primer (1 Coat)</span>
      </div>
      <div class="calc-stat-pill">
        <span class="val">₹ ${(cementBags * 390 + sandCFT * 85 + primerLiters * 160).toLocaleString('en-IN', {maximumFractionDigits:0})}</span>
        <span class="lbl">Estimated Plaster Cost</span>
      </div>
    </div>

    <div style="text-align:right;">
      <button class="btn btn-primary btn-sm" onclick="sendEstimatorWhatsApp('plaster', ${cementBags}, '${sandBrass}', 0, 0, ${areaSqFt})">
        📲 Send Plaster Indent via WhatsApp ↗
      </button>
    </div>
  `;
}


function sendEstimatorWhatsApp(type, cement, sand, stone, steel, area) {
  const targetSiteId = document.getElementById('estimator-site-select')?.value || state.selectedProjectId;
  const proj = state.projects.find(p => p.id === targetSiteId) || state.projects[0];

  let text = `🏗️ *AMITUS CONSTRUCTION — CIVIL MATERIAL INDENT*
`;
  text += `📍 *Site Project:* ${proj.name} [${proj.code}]
`;
  text += `📅 *Date:* ${new Date().toLocaleDateString('en-IN')}
`;

  if (type === 'concrete') {
    text += `🧱 *Civil Work:* RCC Roof Slab / Frame Casting (${area} CFT Wet Volume)
`;
    text += `📦 *Material Needed:*
`;
    text += `• UltraTech Cement: *${cement} Bags*
`;
    text += `• River Sand: *${sand} Brass*
`;
    text += `• Stone Chips (20mm): *${stone} Brass*
`;
    text += `• TMT Rebars: *${steel} Tons*
`;
  } else if (type === 'brick') {
    text += `🧱 *Civil Work:* Brickwork Masonry (${area} Sq.Ft Net Area)
`;
    text += `📦 *Material Needed:*
`;
    text += `• First-Class Red Bricks: *${cement.toLocaleString('en-IN')} Pcs*
`;
    text += `• Mortar Cement: *${sand} Bags*
`;
    text += `• Sand: *${stone} Brass*
`;
  } else {
    text += `🧱 *Civil Work:* Wall Plastering (${area} Sq.Ft Surface Area)
`;
    text += `📦 *Material Needed:*
`;
    text += `• Cement: *${cement} Bags*
`;
    text += `• Fine Sand: *${sand} Brass*
`;
  }

  text += `
_Generated via Amitus Construction Civil Estimator_`;

  const waUrl = `https://wa.me/919863177877?text=${encodeURIComponent(text)}`;
  window.open(waUrl, '_blank');
}

// ====================================================
// 2. GEO-TRACKED EMPLOYEE ATTENDANCE & MUSTER ROLL (HAZIRA)
// ====================================================
function haversineMeters(lat1, lng1, lat2, lng2) {
  const la1 = Number(lat1);
  const lo1 = Number(lng1);
  const la2 = Number(lat2);
  const lo2 = Number(lng2);
  if (![la1, lo1, la2, lo2].every(Number.isFinite)) return null;
  const toRad = (d) => (d * Math.PI) / 180;
  const R = 6371000;
  const dLat = toRad(la2 - la1);
  const dLng = toRad(lo2 - lo1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(la1)) * Math.cos(toRad(la2)) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

function getEmployeeDailyRate(emp) {
  if (!emp) return 650;
  if (emp.wageType === 'Monthly Salary') {
    const monthly = Number(emp.wageRate) || 0;
    return monthly > 0 ? Math.round(monthly / 30) : 650;
  }
  return Number(emp.dailyWage || emp.wageRate) || 650;
}

function getSiteProjectForEmployee(emp) {
  const pid = emp.assignedProjectId || emp.siteId || emp.projectId;
  return state.projects.find(p => p.id === pid) || null;
}

function requestLiveDeviceGPS() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error('GPS geolocation is not supported on this browser'));
      return;
    }

    const onSuccess = (pos) => {
      const loc = {
        lat: Number(pos.coords.latitude.toFixed(6)),
        lng: Number(pos.coords.longitude.toFixed(6)),
        accuracy: Math.round(pos.coords.accuracy || 0),
        capturedAt: new Date().toISOString()
      };
      state.geoLocation = loc;
      state.geoError = null;
      resolve(loc);
    };

    const onFail = (err) => {
      state.geoError = err.message || 'Location permission denied';
      reject(new Error(state.geoError));
    };

    navigator.geolocation.getCurrentPosition(
      onSuccess,
      (err) => {
        // Fallback to network/Wi-Fi geolocation when high-accuracy GPS times out on desktop/indoors
        if (err && err.code !== 1) {
          navigator.geolocation.getCurrentPosition(
            onSuccess,
            onFail,
            { enableHighAccuracy: false, timeout: 6000, maximumAge: 60000 }
          );
          return;
        }
        onFail(err);
      },
      { enableHighAccuracy: true, timeout: 6000, maximumAge: 20000 }
    );
  });
}

async function captureHaziraGPS(silent = false) {
  state.geoCapturing = true;
  if (!silent) renderActiveTab();
  try {
    const loc = await requestLiveDeviceGPS();
    state.geoCapturing = false;
    if (!silent) {
      showToast(`GPS locked: ${loc.lat}, ${loc.lng} (±${loc.accuracy}m)`, 'success');
    }
    renderActiveTab();
    return loc;
  } catch (err) {
    state.geoCapturing = false;
    if (!silent) showToast(`GPS Error: ${err.message}`, 'error');
    renderActiveTab();
    return null;
  }
}

function formatGeoBadgeHtml(attRecord) {
  if (!attRecord || (!attRecord.checkInGeo && !attRecord.checkOutGeo)) {
    return `<span class="geo-status-pill" style="opacity:0.75;">⚪ Not Geo-Tagged</span>`;
  }
  const distText = attRecord.distanceMeters !== null && attRecord.distanceMeters !== undefined
    ? `${attRecord.distanceMeters}m`
    : 'GPS';
  if (attRecord.geoStatus === 'verified') {
    return `<span class="geo-status-pill verified">🟢 Verified (${distText})</span>`;
  }
  if (attRecord.geoStatus === 'outside') {
    return `<span class="geo-status-pill outside">🟠 Outside (${distText})</span>`;
  }
  return `<span class="geo-status-pill">📍 GPS Logged</span>`;
}

function renderStaffSelfAttendance(container) {
  const emp = state.employees.find(e => e.id === state.auth.employeeId) || state.employees[0];
  if (!emp) {
    container.innerHTML = `<div class="content-card" style="padding:2rem;text-align:center;"><h3>Employee profile not found</h3></div>`;
    return;
  }

  const currentDate = state.selectedHaziraDate || new Date().toISOString().slice(0, 10);
  const isBn = state.lang === 'bn';
  const site = getSiteProjectForEmployee(emp);
  const att = (state.attendance || []).find(a => a.date === currentDate && a.employeeId === emp.id);
  const status = att ? att.status : 'present';
  const liveLoc = state.geoLocation;
  const distToSite = (liveLoc && site && Number.isFinite(Number(site.geoLat)) && Number.isFinite(Number(site.geoLng)))
    ? haversineMeters(liveLoc.lat, liveLoc.lng, site.geoLat, site.geoLng)
    : null;
  const radius = Number(site?.geoRadiusMeters) || 200;
  const isInsideFence = distToSite !== null ? distToSite <= radius : false;

  const ownHistory = [...(state.attendance || [])]
    .filter(a => a.employeeId === emp.id)
    .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));

  container.innerHTML = `
    <div class="content-header-row" style="margin-bottom:1rem;">
      <div>
        <h2 style="font-size:1.35rem;font-weight:800;display:flex;align-items:center;gap:0.5rem;">
          ${isBn ? `🪪 আমার হাজিরা ও জিও চেক-ইন — ${emp.name}` : `🪪 My Self-Attendance & GPS Check-In — ${emp.name}`}
        </h2>
        <p style="font-size:0.8rem;color:var(--text-muted);margin-top:2px;">
          ${isBn
            ? 'আপনি শুধুমাত্র আপনার নিজের উপস্থিতি, জিপিএস চেক-ইন এবং চেক-আউট জমা দিতে পারবেন।'
            : 'Self-attendance portal — you can view and mark attendance strictly for your own employee account only.'}
        </p>
      </div>
      <div style="display:flex;gap:0.45rem;align-items:center;flex-wrap:wrap;">
        <input type="date" id="hazira-date-input" value="${currentDate}" class="form-control form-control-sm" style="width:148px;" onchange="changeHaziraDate(this.value)">
        <button class="btn btn-sm" onclick="setHaziraToday()">📅 Today</button>
        <button class="btn btn-sm btn-primary" onclick="openAddSitePhotoModal()">📸 Upload Site Progress Photo</button>
      </div>
    </div>

    <div class="geo-toolbar-banner" style="margin-bottom:1.1rem;">
      <div style="display:flex;align-items:center;gap:0.65rem;flex-wrap:wrap;">
        <button class="btn btn-sm btn-secondary" id="btn-capture-hazira-gps" onclick="captureHaziraGPS()">
          ${liveLoc ? '🔄 Refresh My GPS' : '📍 Capture My GPS'}
        </button>
        ${state.geoCapturing
          ? `<span class="geo-status-pill outside">📡 Acquiring GPS Location...</span>`
          : liveLoc
            ? `<span class="geo-status-pill ${isInsideFence ? 'verified' : 'outside'}">${isInsideFence ? `🟢 Inside ${site?.code || 'Site'} Fence (${distToSite}m / ${radius}m)` : distToSite !== null ? `🟠 ${distToSite}m from ${site?.code || 'Site'} (Fence: ${radius}m)` : '📍 GPS Locked'}</span>
               <span style="font-size:0.75rem;color:var(--text-muted);font-family:monospace;">${liveLoc.lat}, ${liveLoc.lng} (±${liveLoc.accuracy}m)</span>`
            : state.geoError
              ? `<span class="geo-status-pill error">⚠️ GPS Error: ${state.geoError}</span>`
              : `<span class="geo-status-pill">🛰️ Tap "Capture My GPS" or tap Geo Check-In directly</span>`}
      </div>
      <div style="font-size:0.76rem;color:var(--text-muted);">
        Assigned Site: <strong>${site ? `${site.code} — ${site.name}` : 'Central Depot'}</strong>
      </div>
    </div>

    <div class="content-card" style="margin-bottom:1.25rem;padding:1.2rem;">
      <div id="hazira-row-${emp.id}" style="display:flex;flex-direction:column;gap:1rem;">
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:0.75rem;">
          <div>
            <div style="font-size:1.1rem;font-weight:800;color:var(--text-main);">${emp.name}</div>
            <div style="font-size:0.8rem;color:var(--text-muted);">${emp.role || emp.trade || 'Staff'} • ID: <code>${emp.id}</code></div>
          </div>
          <div style="display:flex;gap:0.5rem;align-items:center;flex-wrap:wrap;">
            ${formatGeoBadgeHtml(att)}
            ${(att?.checkInGeo || att?.checkOutGeo) ? `<button type="button" class="btn btn-xs btn-outline" onclick="openGeoAttendanceModal('${emp.id}')">🔍 View GPS Pin</button>` : ''}
          </div>
        </div>

        <div style="display:grid;grid-template-columns:repeat(auto-fit, minmax(220px, 1fr));gap:0.85rem;background:var(--bg-subtle);padding:0.9rem;border-radius:var(--radius-sm);border:1px solid var(--border);">
          <div>
            <div style="font-size:0.72rem;font-weight:700;color:var(--text-muted);margin-bottom:0.4rem;">1. Attendance Status (${currentDate})</div>
            <div class="hazira-status-btn-group">
              <button type="button" class="hazira-btn ${status === 'present' ? 'active-present' : ''}" onclick="setWorkerHazira('${emp.id}', 'present')">🟢 Present</button>
              <button type="button" class="hazira-btn ${status === 'half' ? 'active-half' : ''}" onclick="setWorkerHazira('${emp.id}', 'half')">🟡 Half</button>
              <button type="button" class="hazira-btn ${status === 'absent' ? 'active-absent' : ''}" onclick="setWorkerHazira('${emp.id}', 'absent')">🔴 Absent</button>
            </div>
          </div>

          <div>
            <div style="font-size:0.72rem;font-weight:700;color:var(--text-muted);margin-bottom:0.4rem;">2. Live GPS Punch</div>
            <div style="display:flex;gap:0.45rem;flex-wrap:wrap;">
              <button type="button" class="btn btn-sm btn-secondary" onclick="geoCheckInEmployee('${emp.id}', 'checkin')">📍 Geo Check-In Now</button>
              <button type="button" class="btn btn-sm btn-outline" onclick="geoCheckInEmployee('${emp.id}', 'checkout')">🏁 Geo Check-Out Now</button>
            </div>
            ${(att?.checkInTime || att?.checkOutTime) ? `
              <div style="font-size:0.75rem;color:var(--text-muted);margin-top:0.35rem;">
                ${att.checkInTime ? `In: <strong>${att.checkInTime}</strong>` : ''}
                ${att.checkOutTime ? ` • Out: <strong>${att.checkOutTime}</strong>` : ''}
              </div>
            ` : ''}
          </div>

          <div>
            <div style="font-size:0.72rem;font-weight:700;color:var(--text-muted);margin-bottom:0.4rem;">3. Work Remarks &amp; Save</div>
            <div style="display:flex;gap:0.4rem;">
              <input type="text" id="hazira-rem-${emp.id}" class="form-control form-control-sm" placeholder="Today's site task..." value="${att?.remarks || ''}">
              <button type="button" class="btn btn-primary btn-sm" onclick="saveHaziraMusterRoll()">💾 Save</button>
            </div>
          </div>
        </div>
      </div>
    </div>

    <div class="content-card">
      <div class="card-header">
        <span class="card-title">📅 My Recent Attendance History (${ownHistory.length} Records)</span>
      </div>
      <div class="table-responsive">
        <table class="data-table">
          <thead>
            <tr>
              <th>Date</th>
              <th>Site</th>
              <th>Status</th>
              <th>GPS Verification</th>
              <th>Check-In Time</th>
              <th>Check-Out Time</th>
              <th>Remarks</th>
            </tr>
          </thead>
          <tbody>
            ${ownHistory.length === 0 ? `
              <tr><td colspan="7" style="text-align:center;padding:1.5rem;color:var(--text-muted);">No self-attendance records logged yet.</td></tr>
            ` : ownHistory.map(a => {
              const p = state.projects.find(pr => pr.id === a.projectId);
              return `
                <tr>
                  <td><strong>${formatDate(a.date)}</strong></td>
                  <td><span class="project-code-tag">${p?.code || a.projectId}</span></td>
                  <td><span class="badge ${a.status === 'present' ? 'badge-success' : (a.status === 'half' ? 'badge-warning' : 'badge-danger')}">${a.status.toUpperCase()}</span></td>
                  <td>${formatGeoBadgeHtml(a)}</td>
                  <td>${a.checkInTime || '—'}</td>
                  <td>${a.checkOutTime || '—'}</td>
                  <td>${a.remarks || '—'}</td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>
      </div>
    </div>
  `;
}

function renderDailyHazira(container) {
  if (state.auth?.role === 'staff') {
    return renderStaffSelfAttendance(container);
  }
  const currentDate = state.selectedHaziraDate || new Date().toISOString().slice(0, 10);
  const targetSiteId = state.selectedProjectId;
  const isDirector = state.auth.role === 'director';
  const isBn = state.lang === 'bn';

  // Filter attendance for selected date (and optional site filter)
  let dayAttendance = (state.attendance || []).filter(a => a.date === currentDate);
  if (targetSiteId !== 'all') {
    dayAttendance = dayAttendance.filter(a => a.projectId === targetSiteId);
  }

  // Include ALL active employees (Daily Wage + Monthly Salaried Engineers/Supervisors)
  let activeWorkers = (state.employees || []).filter(e => !e.status || e.status === 'Active');
  if (targetSiteId !== 'all') {
    activeWorkers = activeWorkers.filter(e => (e.assignedProjectId || e.siteId || e.projectId) === targetSiteId);
  }

  // Merge attendance status & geo telemetry for every employee
  let workerRows = activeWorkers.map(w => {
    const att = dayAttendance.find(a => a.employeeId === w.id);
    const site = getSiteProjectForEmployee(w);
    const rate = getEmployeeDailyRate(w);
    return {
      worker: w,
      site,
      att,
      status: att ? att.status : 'present',
      factor: att ? att.factor : 1.0,
      overtime: att ? (att.overtimeHours || 0) : 0,
      rate,
      earned: att ? (att.earned ?? Math.round(rate * (att.factor ?? 1))) : Math.round(rate),
      remarks: att ? (att.remarks || '') : '',
      geoStatus: att ? (att.geoStatus || 'untracked') : 'untracked'
    };
  });

  // Compute full cohort KPIs before table sub-filters
  const totalEmployees = workerRows.length;
  const presentCount = workerRows.filter(r => r.status === 'present').length;
  const halfCount = workerRows.filter(r => r.status === 'half').length;
  const absentCount = workerRows.filter(r => r.status === 'absent').length;
  const geoVerifiedCount = workerRows.filter(r => r.geoStatus === 'verified').length;
  const geoOutsideCount = workerRows.filter(r => r.geoStatus === 'outside').length;
  const totalWageToday = workerRows.reduce((acc, r) => acc + (r.earned || 0), 0);

  // Apply table UI filters (wageType, geoStatus, search)
  let displayedRows = [...workerRows];
  if (state.haziraWageFilter !== 'all') {
    displayedRows = displayedRows.filter(r => (r.worker.wageType || 'Daily Wage') === state.haziraWageFilter);
  }
  if (state.haziraGeoFilter !== 'all') {
    displayedRows = displayedRows.filter(r => r.geoStatus === state.haziraGeoFilter);
  }
  if (state.haziraSearchQuery) {
    const q = state.haziraSearchQuery.toLowerCase();
    displayedRows = displayedRows.filter(r =>
      r.worker.name.toLowerCase().includes(q) ||
      (r.worker.role || r.worker.trade || '').toLowerCase().includes(q) ||
      (r.site?.name || '').toLowerCase().includes(q) ||
      (r.site?.code || '').toLowerCase().includes(q)
    );
  }

  // Evaluate live GPS against target/nearest construction site
  const liveLoc = state.geoLocation;
  const fenceChecks = (state.projects || [])
    .filter(p => Number.isFinite(Number(p.geoLat)) && Number.isFinite(Number(p.geoLng)))
    .map(p => {
      const dist = liveLoc ? haversineMeters(liveLoc.lat, liveLoc.lng, p.geoLat, p.geoLng) : null;
      const radius = Number(p.geoRadiusMeters) || 200;
      const inside = dist !== null ? dist <= radius : false;
      return { project: p, dist, radius, inside };
    });
  const activeSiteFence = targetSiteId !== 'all'
    ? fenceChecks.find(f => f.project.id === targetSiteId)
    : fenceChecks.find(f => f.inside) || [...fenceChecks].sort((a, b) => (a.dist ?? 999999) - (b.dist ?? 999999))[0];

  let gpsStatusHtml = `<span class="geo-status-pill">🛰️ GPS Standby — Tap "Capture Site GPS" to lock coordinates</span>`;
  if (state.geoCapturing) {
    gpsStatusHtml = `<span class="geo-status-pill outside">📡 Acquiring High-Accuracy GPS Fix...</span>`;
  } else if (state.geoError && !liveLoc) {
    gpsStatusHtml = `<span class="geo-status-pill error">⚠️ GPS Unavailable: ${state.geoError}</span>`;
  } else if (liveLoc) {
    const fenceNote = activeSiteFence && activeSiteFence.dist !== null
      ? (activeSiteFence.inside
        ? `🟢 Inside ${activeSiteFence.project.code} Fence (${activeSiteFence.dist}m / ${activeSiteFence.radius}m)`
        : `🟠 ${activeSiteFence.dist}m from ${activeSiteFence.project.code} (Fence: ${activeSiteFence.radius}m)`)
      : '📍 Coordinates Locked';
    const pillClass = activeSiteFence?.inside ? 'verified' : 'outside';
    gpsStatusHtml = `
      <span class="geo-status-pill ${pillClass}">${fenceNote}</span>
      <span style="font-size:0.76rem;color:var(--text-muted);font-family:monospace;">
        ${liveLoc.lat}, ${liveLoc.lng} (±${liveLoc.accuracy}m)
      </span>
      <a href="https://maps.google.com/?q=${liveLoc.lat},${liveLoc.lng}" target="_blank" class="btn btn-xs btn-outline">🗺️ Map ↗</a>
    `;
  }

  container.innerHTML = `
    <div class="content-header-row" style="margin-bottom:1rem;">
      <div>
        <h2 style="font-size:1.4rem;font-weight:800;color:var(--text-main);display:flex;align-items:center;gap:0.5rem;">
          ${isBn ? '📍 সকল কর্মচারীর জিও-ট্র্যাকিং হাজিরা খাতা (Hazira)' : '📍 Employee Geotracking Attendance & Muster Roll (হাজিরা)'}
        </h2>
        <p style="font-size:0.825rem;color:var(--text-muted);margin-top:2px;">
          ${isBn
            ? 'দৈনিক শ্রমিক ও বেতনভুক্ত ইঞ্জিনিয়ার/সুপারভাইজার সকলের GPS লোকেশন সহ উপস্থিতি, চেক-ইন ও চেক-আউট পরিচালনা করুন।'
            : 'Verify GPS geofence Check-In & Check-Out for all employees (Salaried Engineers, Supervisors & Daily Wage Workers).'}
        </p>
      </div>

      <div style="display:flex;align-items:center;gap:0.45rem;flex-wrap:wrap;">
        <input type="date" id="hazira-date-input" value="${currentDate}" class="form-control form-control-sm" style="width:148px;" onchange="changeHaziraDate(this.value)">
        <button class="btn btn-sm" onclick="setHaziraToday()">📅 Today</button>
        <button class="btn btn-sm btn-outline" onclick="exportCSV('attendance')">📥 Geo Attendance CSV</button>
        <button class="btn btn-sm btn-outline" onclick="markAllHaziraPresent()">⚡ Mark All Present</button>
        <button class="btn btn-primary btn-sm" onclick="saveHaziraMusterRoll()">💾 Save Muster Roll</button>
      </div>
    </div>

    <!-- Live GPS Telemetry & Geofence Bar -->
    <div class="geo-toolbar-banner">
      <div style="display:flex;align-items:center;gap:0.6rem;flex-wrap:wrap;">
        <button class="btn btn-sm btn-secondary" id="btn-capture-hazira-gps" onclick="captureHaziraGPS()">
          ${liveLoc ? '🔄 Refresh Site GPS' : '📍 Capture Site GPS'}
        </button>
        ${gpsStatusHtml}
      </div>
      <div style="font-size:0.75rem;color:var(--text-muted);">
        One-tap <strong>Geo In</strong> / <strong>Geo Out</strong> logs IST timestamp, WGS84 coordinates &amp; site distance automatically.
      </div>
    </div>

    <!-- Site Geofence Radar Chips -->
    ${fenceChecks.length > 0 ? `
      <div class="geo-radar-grid">
        ${fenceChecks.map(fc => `
          <div class="geo-radar-chip ${fc.inside ? 'inside' : ''}">
            <span>${fc.inside ? '🟢' : '📍'}</span>
            <strong>${fc.project.code}</strong>
            <span>Fence: ${fc.radius}m</span>
            ${fc.dist !== null ? `<span style="font-weight:700;color:${fc.inside ? 'var(--success)' : 'var(--warning)'};">(${fc.dist}m away)</span>` : `<span style="opacity:0.7;">(${Number(fc.project.geoLat).toFixed(4)}, ${Number(fc.project.geoLng).toFixed(4)})</span>`}
          </div>
        `).join('')}
      </div>
    ` : ''}

    <!-- Attendance & Geo KPI Stats Row -->
    <div style="display:grid;grid-template-columns:repeat(auto-fit, minmax(170px, 1fr));gap:0.75rem;margin-bottom:1.15rem;">
      <div class="stat-card">
        <div class="stat-title">All Employees On Roll</div>
        <div class="stat-value">${totalEmployees}</div>
        <div class="stat-sub">Salaried + Daily Workforce</div>
      </div>
      <div class="stat-card">
        <div class="stat-title">Present (P) / Half (HD)</div>
        <div class="stat-value" style="color:var(--success);">${presentCount} <span style="font-size:0.9rem;color:var(--primary);">/ ${halfCount}</span></div>
        <div class="stat-sub">${absentCount} Absent Today</div>
      </div>
      <div class="stat-card">
        <div class="stat-title">GPS Verified In Fence</div>
        <div class="stat-value" style="color:var(--success);">${geoVerifiedCount}</div>
        <div class="stat-sub">${geoOutsideCount} Outside Geofence</div>
      </div>
      <div class="stat-card">
        <div class="stat-title">${isDirector ? "Today's Wage Liability" : 'Payroll Privacy'}</div>
        <div class="stat-value" style="color:var(--primary);">${isDirector ? `₹ ${totalWageToday.toLocaleString('en-IN')}` : '🔒 Protected'}</div>
        <div class="stat-sub">${new Date(currentDate).toLocaleDateString('en-IN', { weekday: 'short', month: 'short', day: 'numeric' })}</div>
      </div>
    </div>

    <!-- Filter & Search Controls -->
    <div class="geo-filter-bar">
      <div class="geo-filter-pills">
        <button class="btn btn-xs ${state.haziraWageFilter === 'all' ? 'btn-primary' : 'btn-outline'}" onclick="setHaziraFilter('wage', 'all')">All Staff (${totalEmployees})</button>
        <button class="btn btn-xs ${state.haziraWageFilter === 'Daily Wage' ? 'btn-primary' : 'btn-outline'}" onclick="setHaziraFilter('wage', 'Daily Wage')">👷 Daily Wage</button>
        <button class="btn btn-xs ${state.haziraWageFilter === 'Monthly Salary' ? 'btn-primary' : 'btn-outline'}" onclick="setHaziraFilter('wage', 'Monthly Salary')">👔 Salaried Staff</button>
        <span style="width:1px;background:var(--border);margin:0 0.2rem;"></span>
        <button class="btn btn-xs ${state.haziraGeoFilter === 'all' ? 'btn-secondary' : 'btn-outline'}" onclick="setHaziraFilter('geo', 'all')">All GPS</button>
        <button class="btn btn-xs ${state.haziraGeoFilter === 'verified' ? 'btn-secondary' : 'btn-outline'}" onclick="setHaziraFilter('geo', 'verified')">🟢 Verified</button>
        <button class="btn btn-xs ${state.haziraGeoFilter === 'outside' ? 'btn-secondary' : 'btn-outline'}" onclick="setHaziraFilter('geo', 'outside')">🟠 Outside</button>
        <button class="btn btn-xs ${state.haziraGeoFilter === 'untracked' ? 'btn-secondary' : 'btn-outline'}" onclick="setHaziraFilter('geo', 'untracked')">⚪ Pending GPS</button>
      </div>
      <input type="text" class="form-control form-control-sm" style="max-width:240px;" placeholder="🔍 Search employee, role, site..." value="${state.haziraSearchQuery || ''}" oninput="setHaziraSearch(this.value)">
    </div>

    <!-- Interactive Geo-Hazira Table -->
    <div class="content-card">
      <div class="card-header" style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:0.5rem;">
        <h3 class="card-title">Daily Geo-Attendance Sheet — ${new Date(currentDate).toLocaleDateString('en-IN', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}</h3>
        <span class="badge badge-info">${displayedRows.length} Shown</span>
      </div>

      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>Employee</th>
              <th>Role &amp; Type</th>
              <th>Assigned Site</th>
              <th>${isDirector ? 'Per-Day Rate' : 'Wage'}</th>
              <th style="text-align:center;">Attendance Status</th>
              <th>Geotracking Check-In / Out</th>
              <th>OT (Hrs)</th>
              <th style="text-align:right;">${isDirector ? 'Earned' : 'Payroll'}</th>
              <th>Remarks</th>
            </tr>
          </thead>
          <tbody>
            ${displayedRows.length === 0 ? `
              <tr>
                <td colspan="9" style="text-align:center;padding:2rem;color:var(--text-muted);">
                  No employees match the selected site or GPS filters.
                </td>
              </tr>
            ` : displayedRows.map(r => {
              const roleLabel = r.worker.role || r.worker.trade || 'Worker';
              const isSalaried = r.worker.wageType === 'Monthly Salary';
              const siteText = r.site ? `${r.site.code} • ${r.site.name}` : 'Central Depot';
              const att = r.att;
              return `
                <tr id="hazira-row-${r.worker.id}">
                  <td>
                    <div style="display:flex;align-items:center;gap:0.5rem;">
                      <div style="width:32px;height:32px;border-radius:50%;background:var(--bg-subtle);border:1px solid var(--border);display:flex;align-items:center;justify-content:center;font-weight:700;font-size:0.75rem;color:var(--primary);flex-shrink:0;">
                        ${r.worker.name.slice(0, 2).toUpperCase()}
                      </div>
                      <div>
                        <strong style="color:var(--text-main);font-size:0.875rem;">${r.worker.name}</strong>
                        <div style="font-size:0.7rem;color:var(--text-muted);">${r.worker.phone || 'No Phone'}</div>
                      </div>
                    </div>
                  </td>
                  <td>
                    <div style="display:flex;flex-direction:column;gap:0.2rem;align-items:flex-start;">
                      <span class="badge" style="background:var(--bg-subtle);color:var(--text-main);border:1px solid var(--border);font-size:0.72rem;">
                        ${roleLabel}
                      </span>
                      <span style="font-size:0.68rem;color:${isSalaried ? 'var(--info)' : 'var(--text-muted)'};font-weight:600;">
                        ${isSalaried ? '👔 Monthly Staff' : '👷 Daily Wage'}
                      </span>
                    </div>
                  </td>
                  <td style="font-size:0.78rem;color:var(--text-muted);max-width:170px;">
                    ${siteText}
                  </td>
                  <td style="font-size:0.85rem;font-weight:700;color:var(--text-main);">
                    ${isDirector ? `₹ ${r.rate.toLocaleString('en-IN')}<span style="font-size:0.68rem;color:var(--text-muted);">/d</span>` : '🔒'}
                  </td>
                  <td style="text-align:center;">
                    <div class="hazira-status-btn-group">
                      <button type="button" class="hazira-btn ${r.status === 'present' ? 'active-present' : ''}" onclick="setWorkerHazira('${r.worker.id}', 'present')">
                        🟢 Present
                      </button>
                      <button type="button" class="hazira-btn ${r.status === 'half' ? 'active-half' : ''}" onclick="setWorkerHazira('${r.worker.id}', 'half')">
                        🟡 Half
                      </button>
                      <button type="button" class="hazira-btn ${r.status === 'absent' ? 'active-absent' : ''}" onclick="setWorkerHazira('${r.worker.id}', 'absent')">
                        🔴 Absent
                      </button>
                    </div>
                  </td>
                  <td>
                    <div class="geo-cell-box">
                      <div class="geo-action-row">
                        ${formatGeoBadgeHtml(att)}
                        ${(att?.checkInGeo || att?.checkOutGeo) ? `
                          <button type="button" class="btn btn-xs btn-outline" onclick="openGeoAttendanceModal('${r.worker.id}')" title="View GPS Trail & Map">🔍</button>
                        ` : ''}
                      </div>
                      ${(att?.checkInTime || att?.checkOutTime) ? `
                        <div class="geo-time-meta">
                          ${att.checkInTime ? `<span>In: <strong>${att.checkInTime}</strong></span>` : ''}
                          ${att.checkOutTime ? `<span>• Out: <strong>${att.checkOutTime}</strong></span>` : ''}
                        </div>
                      ` : ''}
                      <div class="geo-action-row">
                        <button type="button" class="btn btn-xs btn-secondary" onclick="geoCheckInEmployee('${r.worker.id}', 'checkin')">
                          📍 Geo In
                        </button>
                        <button type="button" class="btn btn-xs btn-outline" onclick="geoCheckInEmployee('${r.worker.id}', 'checkout')">
                          🏁 Geo Out
                        </button>
                      </div>
                    </div>
                  </td>
                  <td>
                    <input type="number" id="hazira-ot-${r.worker.id}" class="form-control form-control-sm" style="width:65px;" value="${r.overtime}" min="0" max="8" oninput="recomputeWorkerWage('${r.worker.id}')">
                  </td>
                  <td style="text-align:right;">
                    <strong id="hazira-earned-${r.worker.id}" style="font-size:0.9rem;color:var(--primary);">
                      ${isDirector ? `₹ ${r.earned.toLocaleString('en-IN')}` : '🔒'}
                    </strong>
                  </td>
                  <td>
                    <input type="text" id="hazira-rem-${r.worker.id}" class="form-control form-control-sm" style="min-width:120px;" placeholder="Work done..." value="${r.remarks || ''}">
                  </td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>
      </div>
    </div>
  `;
}


function setHaziraFilter(kind, value) {
  if (kind === 'wage') state.haziraWageFilter = value;
  if (kind === 'geo') state.haziraGeoFilter = value;
  renderActiveTab();
}

function setHaziraSearch(query) {
  state.haziraSearchQuery = query;
  renderActiveTab();
}

function changeHaziraDate(date) {
  state.selectedHaziraDate = date;
  renderActiveTab();
}

function setHaziraToday() {
  state.selectedHaziraDate = new Date().toISOString().slice(0, 10);
  renderActiveTab();
}

function setWorkerHazira(empId, status) {
  const row = document.getElementById(`hazira-row-${empId}`);
  if (!row) return;

  const btns = row.querySelectorAll('.hazira-btn');
  btns[0].classList.toggle('active-present', status === 'present');
  btns[1].classList.toggle('active-half', status === 'half');
  btns[2].classList.toggle('active-absent', status === 'absent');

  recomputeWorkerWage(empId);
}

function recomputeWorkerWage(empId) {
  const row = document.getElementById(`hazira-row-${empId}`);
  if (!row || state.auth.role !== 'director') return;

  const emp = state.employees.find(e => e.id === empId);
  if (!emp) return;

  const isPresent = row.querySelector('.hazira-btn:nth-child(1)').classList.contains('active-present');
  const isHalf = row.querySelector('.hazira-btn:nth-child(2)').classList.contains('active-half');

  const factor = isPresent ? 1.0 : (isHalf ? 0.5 : 0.0);
  const otInput = document.getElementById(`hazira-ot-${empId}`);
  const ot = parseFloat(otInput?.value) || 0;
  const rate = getEmployeeDailyRate(emp);
  const otRate = (rate / 8) * 1.5;

  const earned = Math.round((rate * factor) + (ot * otRate));
  const earnedElem = document.getElementById(`hazira-earned-${empId}`);
  if (earnedElem) earnedElem.textContent = `₹ ${earned.toLocaleString('en-IN')}`;
}

function markAllHaziraPresent() {
  state.employees.forEach(e => setWorkerHazira(e.id, 'present'));
  showToast('Marked all visible employees as Present for today', 'info');
}

async function geoCheckInEmployee(empId, action = 'checkin') {
  const emp = state.employees.find(e => e.id === empId);
  if (!emp) return;

  let loc = state.geoLocation;
  // Refresh if no GPS captured yet or older than 2 minutes
  const stale = !loc || !loc.capturedAt || (Date.now() - new Date(loc.capturedAt).getTime() > 120000);
  if (stale) {
    try {
      loc = await requestLiveDeviceGPS();
    } catch (err) {
      showToast(`Cannot Geo ${action === 'checkout' ? 'Check-Out' : 'Check-In'}: ${err.message}`, 'error');
      return;
    }
  }

  const row = document.getElementById(`hazira-row-${empId}`);
  let status = 'present';
  if (row) {
    const isPresent = row.querySelector('.hazira-btn:nth-child(1)')?.classList.contains('active-present');
    const isHalf = row.querySelector('.hazira-btn:nth-child(2)')?.classList.contains('active-half');
    status = isPresent ? 'present' : (isHalf ? 'half' : 'present');
  }
  const ot = parseFloat(document.getElementById(`hazira-ot-${empId}`)?.value) || 0;
  const remarks = document.getElementById(`hazira-rem-${empId}`)?.value.trim() || '';
  const date = state.selectedHaziraDate || new Date().toISOString().slice(0, 10);

  try {
    const res = await apiFetch('/api/attendance/geo-checkin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        employeeId: empId,
        projectId: emp.assignedProjectId || emp.siteId || emp.projectId,
        date,
        action,
        lat: loc.lat,
        lng: loc.lng,
        accuracy: loc.accuracy,
        status,
        overtimeHours: ot,
        remarks
      })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed geo check-in');

    // Sync local attendance array immediately
    state.attendance = (state.attendance || []).filter(a => !(a.date === date && a.employeeId === empId));
    state.attendance.push(data.record);
    renderDynamicNavBar();
    renderActiveTab();
    showToast(data.message, data.geo?.geoStatus === 'outside' ? 'info' : 'success');
  } catch (err) {
    showToast(err.message, 'error');
  }
}

function openGeoAttendanceModal(empId) {
  const date = state.selectedHaziraDate || new Date().toISOString().slice(0, 10);
  const att = (state.attendance || []).find(a => a.date === date && a.employeeId === empId);
  const emp = state.employees.find(e => e.id === empId);
  const bodyEl = document.getElementById('geo-attendance-modal-body');
  if (!att || !emp || !bodyEl) return;

  const site = state.projects.find(p => p.id === (att.projectId || emp.assignedProjectId));
  const inGeo = att.checkInGeo;
  const outGeo = att.checkOutGeo;

  bodyEl.innerHTML = `
    <div style="margin-bottom:1rem;">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:0.5rem;flex-wrap:wrap;">
        <div>
          <h3 style="font-size:1.1rem;font-weight:800;color:var(--text-main);">${emp.name}</h3>
          <div style="font-size:0.8rem;color:var(--text-muted);">${emp.role || emp.trade || 'Worker'} • ${site ? `${site.name} (${site.code})` : 'Central Depot'}</div>
        </div>
        ${formatGeoBadgeHtml(att)}
      </div>
    </div>

    ${site && Number.isFinite(Number(site.geoLat)) ? `
      <div style="background:var(--bg-subtle);padding:0.75rem;border-radius:var(--radius-sm);border:1px solid var(--border);margin-bottom:0.85rem;font-size:0.8rem;">
        <div style="font-weight:700;color:var(--text-main);margin-bottom:0.25rem;">🎯 Configured Site Geofence Center</div>
        <div style="color:var(--text-muted);">
          Center: <strong style="font-family:monospace;">${site.geoLat}, ${site.geoLng}</strong> • Allowed Radius: <strong>${site.geoRadiusMeters || 200}m</strong>
        </div>
      </div>
    ` : ''}

    <div style="display:grid;gap:0.75rem;">
      <div style="background:var(--bg-subtle);padding:0.85rem;border-radius:var(--radius-sm);border:1px solid var(--border);">
        <div style="font-weight:700;color:var(--success);font-size:0.82rem;margin-bottom:0.35rem;">📍 Check-In GPS Telemetry</div>
        ${inGeo ? `
          <div style="font-size:0.8rem;color:var(--text-main);line-height:1.55;">
            <div>Time (IST): <strong>${att.checkInTime || '-'}</strong></div>
            <div>Coordinates: <strong style="font-family:monospace;">${inGeo.lat}, ${inGeo.lng}</strong> ${inGeo.accuracy ? `(±${inGeo.accuracy}m)` : ''}</div>
            <div>Distance from Site: <strong>${inGeo.distanceMeters !== null ? `${inGeo.distanceMeters} meters` : 'No site geofence set'}</strong></div>
            <div style="margin-top:0.4rem;">
              <a href="https://maps.google.com/?q=${inGeo.lat},${inGeo.lng}" target="_blank" class="btn btn-xs btn-primary">🗺️ Open Check-In Pin on Google Maps ↗</a>
            </div>
          </div>
        ` : `<div style="font-size:0.8rem;color:var(--text-muted);">No GPS Check-In recorded for ${date}.</div>`}
      </div>

      <div style="background:var(--bg-subtle);padding:0.85rem;border-radius:var(--radius-sm);border:1px solid var(--border);">
        <div style="font-weight:700;color:var(--primary);font-size:0.82rem;margin-bottom:0.35rem;">🏁 Check-Out GPS Telemetry</div>
        ${outGeo ? `
          <div style="font-size:0.8rem;color:var(--text-main);line-height:1.55;">
            <div>Time (IST): <strong>${att.checkOutTime || '-'}</strong></div>
            <div>Coordinates: <strong style="font-family:monospace;">${outGeo.lat}, ${outGeo.lng}</strong> ${outGeo.accuracy ? `(±${outGeo.accuracy}m)` : ''}</div>
            <div>Distance from Site: <strong>${outGeo.distanceMeters !== null ? `${outGeo.distanceMeters} meters` : 'No site geofence set'}</strong></div>
            <div style="margin-top:0.4rem;">
              <a href="https://maps.google.com/?q=${outGeo.lat},${outGeo.lng}" target="_blank" class="btn btn-xs btn-outline">🗺️ Open Check-Out Pin on Google Maps ↗</a>
            </div>
          </div>
        ` : `<div style="font-size:0.8rem;color:var(--text-muted);">Not checked out yet.</div>`}
      </div>
    </div>
  `;
  openModal('modal-geo-attendance');
}

async function saveHaziraMusterRoll() {
  const date = state.selectedHaziraDate || new Date().toISOString().slice(0, 10);
  const records = [];

  state.employees.forEach(emp => {
    const row = document.getElementById(`hazira-row-${emp.id}`);
    if (!row) return;

    const isPresent = row.querySelector('.hazira-btn:nth-child(1)').classList.contains('active-present');
    const isHalf = row.querySelector('.hazira-btn:nth-child(2)').classList.contains('active-half');
    const status = isPresent ? 'present' : (isHalf ? 'half' : 'absent');

    const ot = parseFloat(document.getElementById(`hazira-ot-${emp.id}`)?.value) || 0;
    const rem = document.getElementById(`hazira-rem-${emp.id}`)?.value.trim() || '';

    records.push({
      employeeId: emp.id,
      projectId: emp.assignedProjectId || emp.siteId || emp.projectId,
      status,
      overtimeHours: ot,
      remarks: rem
    });
  });

  if (records.length === 0) {
    showToast('No visible employee rows to save', 'info');
    return;
  }

  try {
    const res = await apiFetch('/api/attendance', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        date,
        records,
        deviceLocation: state.geoLocation || null
      })
    });
    if (!res.ok) throw new Error('Failed to save muster roll');
    const data = await res.json();
    showToast(data.message || 'Muster roll saved successfully!', 'success');
    await loadData();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

// ====================================================
// 3. PROJECT-WISE FLAT BOOKING & SALES MILESTONE TRACKER
// ====================================================
function setFlatBookingProjectFilter(projectId) {
  state.flatBookingProjectFilter = projectId;
  renderActiveTab();
}

function renderFlatBooking(container) {
  const activeFilter = state.flatBookingProjectFilter !== null
    ? state.flatBookingProjectFilter
    : (state.selectedProjectId || 'all');

  const residentialProjects = (state.projects || []).filter(p => !isGodownProject(p));
  const allFlats = state.flats || [];
  let flats = allFlats;
  if (activeFilter !== 'all') {
    flats = allFlats.filter(f => f.projectId === activeFilter);
  }

  const computeFlatFinancials = (flatList) => {
    const total = flatList.length;
    const booked = flatList.filter(f => f.status === 'booked' || f.status === 'handed_over').length;
    const avail = flatList.filter(f => f.status === 'available').length;
    let sales = 0;
    let collected = 0;
    flatList.forEach(f => {
      if (f.buyer) {
        sales += (Number(f.buyer.agreedPrice) || Number(f.basePrice) || 0);
        (f.milestones || []).forEach(m => {
          if (m.status === 'paid') collected += (Number(m.amount) || 0);
        });
      }
    });
    return {
      totalFlats: total,
      bookedFlats: booked,
      availableFlats: avail,
      totalSalesValue: sales,
      totalCollected: collected,
      totalOutstanding: Math.max(0, sales - collected)
    };
  };

  const metrics = computeFlatFinancials(flats);

  // Project-wise cards metrics
  const projectSummaries = residentialProjects.map(proj => {
    const pFlats = allFlats.filter(f => f.projectId === proj.id);
    return { project: proj, flats: pFlats, ...computeFlatFinancials(pFlats) };
  });

  // Determine which projects to render unit grids for
  const displayProjectSections = activeFilter === 'all'
    ? projectSummaries.filter(ps => ps.totalFlats > 0)
    : projectSummaries.filter(ps => ps.project.id === activeFilter);

  const renderFlatCard = (f, proj) => {
    const isBooked = f.status === 'booked' || f.status === 'handed_over';
    let collectedPct = 0;
    if (isBooked && f.buyer) {
      const paidSum = (f.milestones || []).filter(m => m.status === 'paid').reduce((a, m) => a + (Number(m.amount) || 0), 0);
      const agreed = Number(f.buyer.agreedPrice) || Number(f.basePrice) || 1;
      collectedPct = Math.round((paidSum / agreed) * 100);
    }

    return `
      <div class="flat-card status-${f.status}">
        <div>
          <div style="display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:0.5rem;gap:0.4rem;">
            <div>
              <span class="project-code-tag" style="font-size:0.65rem;margin-bottom:0.2rem;display:inline-block;">${proj?.code || f.projectId}</span>
              <div>
                <strong style="font-size:1.15rem;color:var(--text-main);">Flat ${f.flatNumber}</strong>
                <span style="font-size:0.775rem;color:var(--text-muted);margin-left:0.35rem;">(${f.bhk})</span>
              </div>
            </div>
            <span class="badge ${f.status === 'available' ? 'badge-success' : (f.status === 'booked' ? 'badge-warning' : 'badge-info')}">
              ${f.status === 'available' ? '🟢 Available' : (f.status === 'booked' ? '🟡 Booked' : '🔵 Handed Over')}
            </span>
          </div>

          <div style="font-size:0.8rem;color:var(--text-muted);margin-bottom:0.75rem;">
            📐 <strong>${f.areaSqFt} sq.ft</strong> • Facing: <strong>${f.facing || 'East'}</strong>
          </div>

          ${isBooked && f.buyer ? `
            <div style="background:var(--bg-card);padding:0.6rem 0.75rem;border-radius:var(--radius-sm);border:1px solid var(--border);margin-bottom:0.75rem;font-size:0.775rem;">
              <div style="display:flex;justify-content:space-between;margin-bottom:0.25rem;">
                <span style="color:var(--text-muted);">Buyer:</span>
                <strong style="color:var(--text-main);">${f.buyer.name}</strong>
              </div>
              <div style="display:flex;justify-content:space-between;margin-bottom:0.35rem;">
                <span style="color:var(--text-muted);">Agreed:</span>
                <strong style="color:var(--primary);">₹ ${(f.buyer.agreedPrice/100000).toFixed(2)} Lakhs</strong>
              </div>
              <div style="width:100%;height:6px;background:var(--border);border-radius:3px;overflow:hidden;">
                <div style="width:${collectedPct}%;height:100%;background:var(--success);"></div>
              </div>
              <div style="text-align:right;font-size:0.7rem;color:var(--text-muted);margin-top:2px;">
                ${collectedPct}% Paid
              </div>
            </div>
          ` : `
            <div style="font-size:1.1rem;font-weight:800;color:var(--primary);margin-bottom:0.75rem;">
              ₹ ${(f.basePrice/100000).toFixed(2)} Lakhs
            </div>
          `}
        </div>

        <div style="display:flex;gap:0.4rem;">
          ${!isBooked ? `
            <button class="btn btn-primary btn-sm" style="flex:1;" onclick="openBookFlatModal('${f.id}')">
              ➕ Book Flat Unit
            </button>
            <button class="btn btn-xs btn-outline" style="color:var(--danger);" title="Remove Unit" onclick="deleteFlatUnit('${f.id}')">🗑️</button>
          ` : `
            <button class="btn btn-secondary btn-sm" style="flex:1;" onclick="showFlatDetailsModal('${f.id}')">
              📋 Milestone Ledger &amp; Receipt
            </button>
          `}
        </div>
      </div>
    `;
  };

  container.innerHTML = `
    <div class="content-header-row" style="margin-bottom:1rem;">
      <div>
        <h2 style="font-size:1.4rem;font-weight:800;color:var(--text-main);display:flex;align-items:center;gap:0.5rem;">
          🏢 Project-Wise Flat Booking &amp; Milestone Tracker
        </h2>
        <p style="font-size:0.825rem;color:var(--text-muted);margin-top:2px;">
          Browse inventory by construction project, add residential/villa units, book buyers, and track construction-linked receipts.
        </p>
      </div>
      <div style="display:flex;gap:0.45rem;flex-wrap:wrap;">
        <button class="btn btn-primary btn-sm" onclick="openAddFlatModal('${activeFilter !== 'all' ? activeFilter : ''}')">
          ➕ Add Flat / Unit
        </button>
      </div>
    </div>

    <!-- Project Filter Pills Bar -->
    <div class="content-card" style="padding:0.75rem 1rem;margin-bottom:1rem;display:flex;align-items:center;gap:0.45rem;flex-wrap:wrap;">
      <span style="font-size:0.76rem;font-weight:700;color:var(--text-muted);margin-right:0.25rem;">Filter by Project:</span>
      <button class="btn btn-xs ${activeFilter === 'all' ? 'btn-primary' : 'btn-outline'}" onclick="setFlatBookingProjectFilter('all')">
        All Projects (${allFlats.length})
      </button>
      ${projectSummaries.map(ps => `
        <button class="btn btn-xs ${activeFilter === ps.project.id ? 'btn-primary' : 'btn-outline'}" onclick="setFlatBookingProjectFilter('${ps.project.id}')">
          🏢 ${ps.project.code} — ${ps.project.name} (${ps.totalFlats})
        </button>
      `).join('')}
    </div>

    <!-- Flat Sales Metrics (Scoped to Selected Project or All) -->
    <div style="display:grid;grid-template-columns:repeat(auto-fit, minmax(170px, 1fr));gap:0.75rem;margin-bottom:1.15rem;">
      <div class="stat-card">
        <div class="stat-title">Total Units</div>
        <div class="stat-value">${metrics.totalFlats}</div>
        <div class="stat-sub">${activeFilter === 'all' ? 'Across Residential Projects' : (residentialProjects.find(p => p.id === activeFilter)?.code || 'Selected Project')}</div>
      </div>
      <div class="stat-card">
        <div class="stat-title">Booked / Sold</div>
        <div class="stat-value" style="color:var(--primary);">${metrics.bookedFlats}</div>
        <div class="stat-sub">${metrics.totalFlats > 0 ? ((metrics.bookedFlats / metrics.totalFlats) * 100).toFixed(0) : 0}% Occupancy</div>
      </div>
      <div class="stat-card">
        <div class="stat-title">Available for Sale</div>
        <div class="stat-value" style="color:var(--success);">${metrics.availableFlats}</div>
        <div class="stat-sub">Ready for Booking</div>
      </div>
      <div class="stat-card">
        <div class="stat-title">Total Sales Booked</div>
        <div class="stat-value">₹ ${(metrics.totalSalesValue/100000).toFixed(1)} L</div>
        <div class="stat-sub">Agreed Contract Value</div>
      </div>
      <div class="stat-card">
        <div class="stat-title">Collections Received</div>
        <div class="stat-value" style="color:var(--success);">₹ ${(metrics.totalCollected/100000).toFixed(1)} L</div>
        <div class="stat-sub">Milestones Cleared</div>
      </div>
      <div class="stat-card">
        <div class="stat-title">Outstanding Receivables</div>
        <div class="stat-value" style="color:var(--danger);">₹ ${(metrics.totalOutstanding/100000).toFixed(1)} L</div>
        <div class="stat-sub">Remaining Balance</div>
      </div>
    </div>

    <!-- Project-Wise Summary Overview Cards (Visible in All Projects mode) -->
    ${activeFilter === 'all' ? `
      <div style="display:grid;grid-template-columns:repeat(auto-fit, minmax(290px, 1fr));gap:0.85rem;margin-bottom:1.35rem;">
        ${projectSummaries.map(ps => `
          <div class="content-card" style="margin-bottom:0;padding:1rem;border-top:3px solid ${ps.project.color || 'var(--primary)'};">
            <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:0.5rem;margin-bottom:0.6rem;">
              <div>
                <span class="project-code-tag">${ps.project.code}</span>
                <h4 style="font-size:0.98rem;font-weight:800;margin-top:0.25rem;color:var(--text-main);">${ps.project.name}</h4>
                <div style="font-size:0.74rem;color:var(--text-muted);">${ps.project.location || ''}</div>
              </div>
              <span class="badge badge-info">${ps.bookedFlats}/${ps.totalFlats} Sold</span>
            </div>
            <div style="display:grid;grid-template-columns:repeat(3, 1fr);gap:0.5rem;background:var(--bg-subtle);padding:0.6rem;border-radius:var(--radius-sm);font-size:0.74rem;margin-bottom:0.75rem;">
              <div><div style="color:var(--text-muted);">Available</div><strong style="color:var(--success);">${ps.availableFlats} Units</strong></div>
              <div><div style="color:var(--text-muted);">Collected</div><strong style="color:var(--primary);">₹ ${(ps.totalCollected/100000).toFixed(1)} L</strong></div>
              <div><div style="color:var(--text-muted);">Due</div><strong style="color:var(--danger);">₹ ${(ps.totalOutstanding/100000).toFixed(1)} L</strong></div>
            </div>
            <div style="display:flex;gap:0.4rem;">
              <button class="btn btn-xs btn-primary" style="flex:1;" onclick="setFlatBookingProjectFilter('${ps.project.id}')">Open Project Units →</button>
              <button class="btn btn-xs btn-outline" onclick="openAddFlatModal('${ps.project.id}')">+ Add Unit</button>
            </div>
          </div>
        `).join('')}
      </div>
    ` : ''}

    <!-- Project-Grouped Floor-by-Floor Flat Matrix -->
    ${allFlats.length === 0 && activeFilter === 'all' ? `
      <div class="content-card" style="padding:2.25rem;text-align:center;">
        <div style="font-size:2rem;margin-bottom:0.4rem;">🏢</div>
        <h3 style="margin:0 0 0.3rem 0;">No Flats / Units Registered Yet</h3>
        <p style="font-size:0.84rem;color:var(--text-muted);margin-bottom:1rem;">Click "+ Add Unit" on any project card above or "+ Add Flat / Unit" to register your residential flats and start tracking bookings.</p>
        <button class="btn btn-primary btn-sm" onclick="openAddFlatModal('')">➕ Add First Flat / Unit</button>
      </div>
    ` : displayProjectSections.map(ps => {
      if (ps.flats.length === 0) {
        return `
          <div class="content-card" style="padding:2rem;text-align:center;">
            <span class="project-code-tag">${ps.project.code}</span>
            <h3 style="margin:0.5rem 0 0.25rem 0;">No Flats / Units Registered for ${ps.project.name} Yet</h3>
            <p style="font-size:0.82rem;color:var(--text-muted);margin-bottom:1rem;">Add flat numbers or villas to start booking clients and tracking construction milestones for this project.</p>
            <button class="btn btn-primary btn-sm" onclick="openAddFlatModal('${ps.project.id}')">➕ Add First Unit to ${ps.project.code}</button>
          </div>
        `;
      }

      const floorGroups = {};
      ps.flats.forEach(f => {
        const flr = f.floor || '1st Floor';
        if (!floorGroups[flr]) floorGroups[flr] = [];
        floorGroups[flr].push(f);
      });

      return `
        <div class="content-card" style="padding:1.1rem;margin-bottom:1.25rem;border-left:4px solid ${ps.project.color || 'var(--primary)'};">
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:0.5rem;margin-bottom:1rem;padding-bottom:0.65rem;border-bottom:1px solid var(--border);">
            <div>
              <span class="project-code-tag">${ps.project.code}</span>
              <strong style="font-size:1.12rem;margin-left:0.4rem;color:var(--text-main);">${ps.project.name}</strong>
              <span style="font-size:0.78rem;color:var(--text-muted);margin-left:0.4rem;">• ${ps.bookedFlats} Booked / ${ps.availableFlats} Available</span>
            </div>
            <button class="btn btn-xs btn-outline" onclick="openAddFlatModal('${ps.project.id}')">➕ Add Unit to ${ps.project.code}</button>
          </div>

          ${Object.keys(floorGroups).map(floorName => `
            <div class="flat-floor-section">
              <div class="flat-floor-header">
                <span>🏢 ${floorName}</span>
                <span style="font-size:0.775rem;color:var(--text-muted);">${floorGroups[floorName].length} Units</span>
              </div>

              <div class="flat-matrix-grid">
                ${floorGroups[floorName].map(f => renderFlatCard(f, ps.project)).join('')}
              </div>
            </div>
          `).join('')}
        </div>
      `;
    }).join('')}
  `;
}

function openAddFlatModal(defaultProjId = '') {
  updateHeaderSelectors();
  const projSel = document.getElementById('add-flat-project-id');
  const form = document.getElementById('form-add-flat');
  if (form) form.reset();

  if (projSel) {
    const residential = (state.projects || []).filter(p => !isGodownProject(p));
    projSel.innerHTML = residential.map(p => `
      <option value="${p.id}">${p.code} — ${p.name}</option>
    `).join('');
    if (defaultProjId && residential.some(p => p.id === defaultProjId)) {
      projSel.value = defaultProjId;
    } else if (state.selectedProjectId && state.selectedProjectId !== 'all' && residential.some(p => p.id === state.selectedProjectId)) {
      projSel.value = state.selectedProjectId;
    }
  }
  openModal('modal-add-flat');
}

async function submitAddFlatForm(e) {
  e.preventDefault();
  const payload = {
    projectId: document.getElementById('add-flat-project-id').value,
    flatNumber: document.getElementById('add-flat-number').value.trim(),
    floor: document.getElementById('add-flat-floor').value,
    bhk: document.getElementById('add-flat-bhk').value,
    facing: document.getElementById('add-flat-facing').value,
    areaSqFt: Number(document.getElementById('add-flat-area').value) || 1000,
    basePrice: Number(document.getElementById('add-flat-price').value) || 4000000
  };
  try {
    const res = await apiFetch('/api/flats', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to add flat unit');
    closeModal('modal-add-flat');
    showToast(`Added Flat ${payload.flatNumber} cleanly!`, 'success');
    state.flatBookingProjectFilter = payload.projectId;
    await loadData();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function deleteFlatUnit(flatId) {
  const flat = (state.flats || []).find(f => f.id === flatId);
  if (!confirm(`Remove Flat ${flat ? flat.flatNumber : ''} unit from listing?`)) return;
  try {
    const res = await apiFetch(`/api/flats/${flatId}`, { method: 'DELETE' });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Failed to delete flat');
    showToast('Flat unit removed', 'info');
    await loadData();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

function openBookFlatModal(flatId) {
  const flat = (state.flats || []).find(f => f.id === flatId);
  if (!flat) return;
  const proj = (state.projects || []).find(p => p.id === flat.projectId);

  const projEl = document.getElementById('book-flat-project-display');
  if (projEl) projEl.textContent = proj ? `🏗️ ${proj.code} — ${proj.name}` : `🏗️ ${flat.projectId}`;
  document.getElementById('book-flat-id').value = flat.id;
  document.getElementById('book-flat-number-display').textContent = `Flat ${flat.flatNumber}`;
  document.getElementById('book-flat-type-display').textContent = `(${flat.bhk} • ${flat.areaSqFt} sq.ft)`;
  document.getElementById('book-flat-price-display').textContent = `₹ ${(flat.basePrice).toLocaleString('en-IN')}`;
  document.getElementById('book-agreed-price').value = flat.basePrice;
  document.getElementById('book-date').value = new Date().toISOString().slice(0, 10);

  openModal('modal-book-flat');
}

async function submitBookFlat(e) {
  e.preventDefault();
  const flatId = document.getElementById('book-flat-id').value;
  const buyerName = document.getElementById('book-buyer-name').value.trim();
  const buyerPhone = document.getElementById('book-buyer-phone').value.trim();
  const buyerEmail = document.getElementById('book-buyer-email').value.trim();
  const agreedPrice = parseFloat(document.getElementById('book-agreed-price').value) || 0;
  const advancePaid = parseFloat(document.getElementById('book-advance-paid').value) || 0;
  const bookingDate = document.getElementById('book-date').value || new Date().toISOString().slice(0, 10);

  try {
    const res = await apiFetch(`/api/flats/${flatId}/book`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ buyerName, buyerPhone, buyerEmail, agreedPrice, advancePaid, bookingDate })
    });
    if (!res.ok) throw new Error('Failed to book flat');
    const data = await res.json();
    closeModal('modal-book-flat');
    showToast(data.message || 'Flat booked successfully!', 'success');
    loadData();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

function showFlatDetailsModal(flatId) {
  const flat = (state.flats || []).find(f => f.id === flatId);
  if (!flat || !flat.buyer) return;

  const content = document.getElementById('flat-details-content');
  if (!content) return;

  let paidTotal = 0;
  (flat.milestones || []).forEach(m => {
    if (m.status === 'paid') paidTotal += m.amount;
  });
  const balanceTotal = Math.max(0, flat.buyer.agreedPrice - paidTotal);
  const paidPct = Math.round((paidTotal / flat.buyer.agreedPrice) * 100);
  const proj = (state.projects || []).find(p => p.id === flat.projectId);

  content.innerHTML = `
    <div style="background:var(--bg-subtle);padding:1rem 1.25rem;border-radius:var(--radius-sm);border:1px solid var(--border);margin-bottom:1.25rem;">
      <div style="display:flex;justify-content:space-between;align-items:flex-start;flex-wrap:wrap;gap:0.75rem;">
        <div>
          <div style="font-size:0.74rem;font-weight:700;color:var(--primary);margin-bottom:0.2rem;">
            ${proj ? `🏗️ ${proj.code} — ${proj.name}` : flat.projectId}
          </div>
          <div style="display:flex;align-items:center;gap:0.5rem;">
            <h3 style="font-size:1.35rem;font-weight:800;color:var(--text-main);">Flat ${flat.flatNumber}</h3>
            <span class="badge badge-warning">${flat.bhk} • ${flat.areaSqFt} sq.ft</span>
          </div>
          <div style="font-size:0.825rem;color:var(--text-muted);margin-top:2px;">
            Buyer: <strong style="color:var(--text-main);">${flat.buyer.name}</strong> • 📞 ${flat.buyer.phone}
          </div>
        </div>

        <div style="display:flex;gap:0.4rem;">
          <a href="tel:${flat.buyer.phone}" class="btn btn-sm btn-outline">📞 Call Buyer</a>
          <a href="https://wa.me/91${flat.buyer.phone.replace(/\D/g, '')}?text=Hi%20${encodeURIComponent(flat.buyer.name)},%20update%20regarding%20your%20Amitus%20Construction%20Flat%20${flat.flatNumber}" target="_blank" class="btn btn-sm btn-secondary">
            💬 WhatsApp
          </a>
        </div>
      </div>

      <div style="display:grid;grid-template-columns:repeat(auto-fit, minmax(140px, 1fr));gap:0.75rem;margin-top:1rem;padding-top:1rem;border-top:1px solid var(--border);">
        <div>
          <div style="font-size:0.7rem;color:var(--text-muted);text-transform:uppercase;">Agreed Total Price</div>
          <div style="font-size:1.1rem;font-weight:800;color:var(--text-main);">₹ ${flat.buyer.agreedPrice.toLocaleString('en-IN')}</div>
        </div>
        <div>
          <div style="font-size:0.7rem;color:var(--text-muted);text-transform:uppercase;">Paid to Date</div>
          <div style="font-size:1.1rem;font-weight:800;color:var(--success);">₹ ${paidTotal.toLocaleString('en-IN')}</div>
        </div>
        <div>
          <div style="font-size:0.7rem;color:var(--text-muted);text-transform:uppercase;">Remaining Balance</div>
          <div style="font-size:1.1rem;font-weight:800;color:var(--danger);">₹ ${balanceTotal.toLocaleString('en-IN')}</div>
        </div>
      </div>
    </div>

    <!-- Construction-Linked Milestone Stages Checklist -->
    <h4 style="font-size:0.95rem;font-weight:800;color:var(--text-main);margin-bottom:0.75rem;">
      Construction-Linked Payment Schedule
    </h4>

    <div class="milestones-list">
      ${(flat.milestones || []).map(m => `
        <div class="milestone-item ${m.status}">
          <div>
            <div style="font-weight:700;color:var(--text-main);font-size:0.875rem;">${m.stage}</div>
            <div style="font-size:0.75rem;color:var(--text-muted);margin-top:2px;">
              ${m.status === 'paid' ? 'Paid on ' + m.paidDate + ' • Ref: ' + (m.ref || 'Bank') : (m.status === 'invoiced' ? '⚠️ Invoiced — Due Date: ' + (m.dueDate || 'Immediate') : 'Scheduled')}
            </div>
          </div>

          <div style="display:flex;align-items:center;gap:0.75rem;">
            <strong style="font-size:0.95rem;color:var(--text-main);">₹ ${m.amount.toLocaleString('en-IN')}</strong>
            ${m.status !== 'paid' ? `
              <button class="btn btn-xs btn-primary" onclick="markMilestonePaid('${flat.id}', '${m.id}')">
                ✅ Mark Paid
              </button>
            ` : `
              <span class="badge badge-success">✓ Cleared</span>
            `}
          </div>
        </div>
      `).join('')}
    </div>

    <div style="margin-top:1.25rem;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:0.5rem;">
      <button class="btn btn-sm btn-outline" onclick="window.print()">
        🖨️ Print Flat Allotment & Payment Voucher
      </button>
      <button class="btn btn-sm btn-primary" onclick="sendMilestoneDemandWhatsApp('${flat.id}')">
        📲 Send Milestone Demand Notice on WhatsApp ↗
      </button>
    </div>
  `;

  openModal('modal-flat-details');
}

async function markMilestonePaid(flatId, milestoneId) {
  const ref = prompt('Enter Bank / Cheque / IMPS Reference for this payment:', 'Bank Transfer / IMPS');
  if (ref === null) return;

  try {
    const res = await apiFetch(`/api/flats/${flatId}/milestone`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ milestoneId, status: 'paid', paidDate: new Date().toISOString().slice(0, 10), ref })
    });
    if (!res.ok) throw new Error('Failed to update milestone');
    showToast('Payment milestone updated!', 'success');
    closeModal('modal-flat-details');
    loadData();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

function sendMilestoneDemandWhatsApp(flatId) {
  const flat = (state.flats || []).find(f => f.id === flatId);
  if (!flat || !flat.buyer) return;

  const pendingMilestone = (flat.milestones || []).find(m => m.status !== 'paid') || flat.milestones[0];

  let text = `🏢 *AMITUS CONSTRUCTION — PAYMENT DEMAND NOTICE*
`;
  text += `👤 *Dear ${flat.buyer.name},*
`;
  text += `This is regarding your booking for *Flat ${flat.flatNumber} (${flat.bhk})* at Amitus G+4 Shibnagar, Agartala.

`;
  text += `📋 *Current Milestone Due:* ${pendingMilestone.stage}
`;
  text += `💰 *Amount Payable:* ₹ ${pendingMilestone.amount.toLocaleString('en-IN')}
`;
  text += `🏦 *Bank Account Details:* Amitus Construction, Agartala

`;
  text += `Kindly transfer via NEFT/Cheque and share the receipt reference.
`;
  text += `📞 *Managing Director Santanu Bhaumik:* 098631 77877`;

  const waUrl = `https://wa.me/91${flat.buyer.phone.replace(/\D/g, '')}?text=${encodeURIComponent(text)}`;
  window.open(waUrl, '_blank');
}

// ====================================================
// 4. SUPPLIER / VENDOR KHATA & BILL TRACKER
// ====================================================
function renderSupplierKhata(container) {
  const suppliers = state.suppliers || [];
  const bills = state.vendorBills || [];

  const totalPurchases = bills.reduce((acc, b) => acc + (b.totalAmount || 0), 0);
  const totalPaid = bills.reduce((acc, b) => acc + (b.paidAmount || 0), 0);
  const totalBalance = Math.max(0, totalPurchases - totalPaid);

  container.innerHTML = `
    <div class="content-header-row" style="margin-bottom:1.25rem;">
      <div>
        <h2 style="font-size:1.4rem;font-weight:800;color:var(--text-main);display:flex;align-items:center;gap:0.5rem;">
          🚚 Supplier Khata & Outstanding Material Bills (দোকান বকেয়া খাতা)
        </h2>
        <p style="font-size:0.825rem;color:var(--text-muted);margin-top:2px;">
          Track credit purchases with local Agartala hardware suppliers, brick kilns, steel depots & stone quarries.
        </p>
      </div>

      <div style="display:flex;align-items:center;gap:0.5rem;">
        <button class="btn btn-sm btn-outline" onclick="openModal('modal-add-supplier')">
          ➕ New Supplier
        </button>
        <button class="btn btn-primary btn-sm" onclick="openModal('modal-add-vendor-bill')">
          📑 Log Material Bill
        </button>
      </div>
    </div>

    <!-- Khata Metrics -->
    <div style="display:grid;grid-template-columns:repeat(auto-fit, minmax(180px, 1fr));gap:0.75rem;margin-bottom:1.5rem;">
      <div class="stat-card">
        <div class="stat-title">Total Material Bills</div>
        <div class="stat-value">₹ ${(totalPurchases/100000).toFixed(2)} L</div>
        <div class="stat-sub">${bills.length} Invoices Recorded</div>
      </div>
      <div class="stat-card">
        <div class="stat-title">Total Payments Settled</div>
        <div class="stat-value" style="color:var(--success);">₹ ${(totalPaid/100000).toFixed(2)} L</div>
        <div class="stat-sub">Cheque / NEFT Cleared</div>
      </div>
      <div class="stat-card">
        <div class="stat-title">Total Outstanding Dues</div>
        <div class="stat-value" style="color:var(--danger);">₹ ${(totalBalance/100000).toFixed(2)} L</div>
        <div class="stat-sub">Dues Payable to Vendors</div>
      </div>
      <div class="stat-card">
        <div class="stat-title">Active Suppliers</div>
        <div class="stat-value">${suppliers.length}</div>
        <div class="stat-sub">Steel, Cement, Bricks & Sand</div>
      </div>
    </div>

    <!-- Suppliers Grid -->
    <h3 style="font-size:1.05rem;font-weight:800;color:var(--text-main);margin-bottom:0.75rem;">
      Material Suppliers & Vendor Accounts
    </h3>

    <div class="khata-grid">
      ${suppliers.map(s => {
        const sBills = bills.filter(b => b.supplierId === s.id);
        const sBilled = sBills.reduce((acc, b) => acc + (b.totalAmount || 0), 0);
        const sPaid = sBills.reduce((acc, b) => acc + (b.paidAmount || 0), 0);
        const sBal = Math.max(0, sBilled - sPaid);

        return `
          <div class="khata-vendor-card">
            <div>
              <div style="display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:0.4rem;">
                <span class="badge" style="background:var(--bg-subtle);color:var(--primary);border:1px solid var(--border-focus);font-size:0.7rem;">
                  ${s.category}
                </span>
                <span class="khata-balance-pill ${sBal > 0 ? 'due' : 'clear'}">
                  ${sBal > 0 ? '⚠️ Due: ₹ ' + sBal.toLocaleString('en-IN') : '✓ All Clear'}
                </span>
              </div>

              <h4 style="font-size:1.05rem;font-weight:800;color:var(--text-main);margin-bottom:0.25rem;">
                ${s.name}
              </h4>
              <div style="font-size:0.775rem;color:var(--text-muted);margin-bottom:0.75rem;">
                👤 ${s.contactPerson || 'Proprietor'} • 📞 ${s.phone}<br>
                📍 ${s.address}
              </div>
            </div>

            <div style="display:flex;gap:0.4rem;padding-top:0.75rem;border-top:1px solid var(--border);">
              <a href="tel:${s.phone}" class="btn btn-xs btn-outline" style="flex:1;text-align:center;">📞 Call</a>
              <a href="https://wa.me/91${s.phone.replace(/\D/g, '')}?text=Hi%20${encodeURIComponent(s.name)},%20Amitus%20Construction%20account%20statement" target="_blank" class="btn btn-xs btn-secondary" style="flex:1;text-align:center;">
                💬 WhatsApp
              </a>
              <button class="btn btn-xs btn-primary" onclick="openPayVendorBillModalForSupplier('${s.id}')">
                💵 Pay Bill
              </button>
            </div>
          </div>
        `;
      }).join('')}
    </div>

    <!-- Recent Bills Table -->
    <div class="content-card" style="margin-top:1.5rem;">
      <div class="card-header" style="display:flex;justify-content:space-between;align-items:center;">
        <h3 class="card-title">Recent Inward Material Invoices & Challans</h3>
        <span class="badge badge-info">${bills.length} Invoices</span>
      </div>

      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>Invoice #</th>
              <th>Supplier / Agency</th>
              <th>Project Site</th>
              <th>Bill Date</th>
              <th>Materials Supplied</th>
              <th style="text-align:right;">Total Bill</th>
              <th style="text-align:right;">Paid</th>
              <th style="text-align:right;">Balance</th>
              <th style="text-align:center;">Status</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            ${bills.map(b => `
              <tr>
                <td><strong>${b.invoiceNumber}</strong></td>
                <td>${b.supplierName}</td>
                <td>${(state.projects.find(p => p.id === b.projectId)?.name || 'Central Depot').slice(0, 18)}...</td>
                <td style="font-size:0.8rem;">${b.billDate}</td>
                <td style="font-size:0.8rem;color:var(--text-muted);">${b.itemsDescription}</td>
                <td style="text-align:right;font-weight:700;">₹ ${b.totalAmount.toLocaleString('en-IN')}</td>
                <td style="text-align:right;color:var(--success);">₹ ${b.paidAmount.toLocaleString('en-IN')}</td>
                <td style="text-align:right;font-weight:800;color:${b.balanceAmount > 0 ? 'var(--danger)' : 'var(--text-muted)'};">
                  ₹ ${b.balanceAmount.toLocaleString('en-IN')}
                </td>
                <td style="text-align:center;">
                  <span class="badge ${b.status === 'paid' ? 'badge-success' : (b.status === 'partial' ? 'badge-warning' : 'badge-danger')}">
                    ${b.status === 'paid' ? 'Paid' : (b.status === 'partial' ? 'Partial' : 'Unpaid')}
                  </span>
                </td>
                <td>
                  ${b.balanceAmount > 0 ? `
                    <button class="btn btn-xs btn-primary" onclick="openPayVendorBillModal('${b.id}')">
                      Pay Bill
                    </button>
                  ` : `
                    <span style="font-size:0.75rem;color:var(--success);">✓ Cleared</span>
                  `}
                </td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    </div>
  `;
}


async function submitAddSupplier(e) {
  e.preventDefault();
  const name = document.getElementById('sup-name').value.trim();
  const category = document.getElementById('sup-category').value;
  const contactPerson = document.getElementById('sup-contact').value.trim();
  const phone = document.getElementById('sup-phone').value.trim();
  const gstin = document.getElementById('sup-gstin').value.trim();
  const address = document.getElementById('sup-address').value.trim();

  try {
    const res = await apiFetch('/api/suppliers', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, category, contactPerson, phone, gstin, address })
    });
    if (!res.ok) throw new Error('Failed to add supplier');
    closeModal('modal-add-supplier');
    showToast('New supplier registered!', 'success');
    loadData();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function submitAddVendorBill(e) {
  e.preventDefault();
  const supplierId = document.getElementById('bill-supplier-id').value;
  const projectId = document.getElementById('bill-project-id').value;
  const invoiceNumber = document.getElementById('bill-inv-num').value.trim();
  const billDate = document.getElementById('bill-date').value || new Date().toISOString().slice(0, 10);
  const dueDate = document.getElementById('bill-due-date').value;
  const itemsDescription = document.getElementById('bill-desc').value.trim();
  const totalAmount = parseFloat(document.getElementById('bill-total-amt').value) || 0;
  const paidAmount = parseFloat(document.getElementById('bill-paid-amt').value) || 0;
  const paymentMode = document.getElementById('bill-pay-mode').value;
  const paymentRef = document.getElementById('bill-pay-ref').value.trim();

  try {
    const res = await apiFetch('/api/vendor-bills', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ supplierId, projectId, invoiceNumber, billDate, dueDate, itemsDescription, totalAmount, paidAmount, paymentMode, paymentRef })
    });
    if (!res.ok) throw new Error('Failed to record bill');
    closeModal('modal-add-vendor-bill');
    showToast('Material bill saved to Khata!', 'success');
    loadData();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

function openPayVendorBillModal(billId) {
  const bill = (state.vendorBills || []).find(b => b.id === billId);
  if (!bill) return;

  document.getElementById('pay-bill-id').value = bill.id;
  document.getElementById('pay-supplier-name').textContent = bill.supplierName;
  document.getElementById('pay-bill-inv').textContent = `Invoice: ${bill.invoiceNumber} • Total: ₹ ${bill.totalAmount.toLocaleString('en-IN')}`;
  document.getElementById('pay-bill-balance').textContent = `₹ ${bill.balanceAmount.toLocaleString('en-IN')}`;
  document.getElementById('pay-bill-amount').value = bill.balanceAmount;
  document.getElementById('pay-bill-date').value = new Date().toISOString().slice(0, 10);

  openModal('modal-pay-vendor-bill');
}

function openPayVendorBillModalForSupplier(supplierId) {
  const sBill = (state.vendorBills || []).find(b => b.supplierId === supplierId && b.balanceAmount > 0);
  if (sBill) {
    openPayVendorBillModal(sBill.id);
  } else {
    showToast('No outstanding unpaid bills found for this supplier.', 'info');
  }
}

async function submitPayVendorBill(e) {
  e.preventDefault();
  const billId = document.getElementById('pay-bill-id').value;
  const amount = parseFloat(document.getElementById('pay-bill-amount').value) || 0;
  const date = document.getElementById('pay-bill-date').value || new Date().toISOString().slice(0, 10);
  const mode = document.getElementById('pay-bill-mode').value;
  const ref = document.getElementById('pay-bill-ref').value.trim();

  try {
    const res = await apiFetch(`/api/vendor-bills/${billId}/pay`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ amount, date, mode, ref })
    });
    if (!res.ok) throw new Error('Failed to record payment');
    const data = await res.json();
    closeModal('modal-pay-vendor-bill');
    showToast(data.message || 'Payment recorded successfully!', 'success');
    loadData();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

// ====================================================
// 5. LIVE SITE PHOTO PROGRESS GALLERY
// ====================================================
function renderSitePhotos(container) {
  const isStaff = state.auth?.role === 'staff';
  const targetSiteId = state.photoFilterSite || state.selectedProjectId || 'all';
  let photos = state.sitePhotos || [];
  if (targetSiteId !== 'all') {
    photos = photos.filter(p => p.projectId === targetSiteId);
  }

  container.innerHTML = `
    <div class="content-header-row" style="margin-bottom:1.25rem;">
      <div>
        <h2 style="font-size:1.4rem;font-weight:800;color:var(--text-main);display:flex;align-items:center;gap:0.5rem;">
          📸 Live Construction Site Progress Gallery
        </h2>
        <p style="font-size:0.825rem;color:var(--text-muted);margin-top:2px;">
          Upload live camera or gallery progress photos tagged by construction site and civil phase.
        </p>
      </div>

      <div style="display:flex;gap:0.45rem;align-items:center;flex-wrap:wrap;">
        <select class="form-control form-control-sm" style="width:200px;" onchange="state.photoFilterSite = this.value; renderActiveTab();">
          <option value="all" ${targetSiteId === 'all' ? 'selected' : ''}>All Sites (${(state.sitePhotos || []).length})</option>
          ${(state.projects || []).map(p => `
            <option value="${p.id}" ${targetSiteId === p.id ? 'selected' : ''}>${p.code} — ${p.name}</option>
          `).join('')}
        </select>
        <button class="btn btn-primary btn-sm" onclick="openAddSitePhotoModal()">
          📸 Upload Site Photo
        </button>
      </div>
    </div>

    <div class="photo-gallery-grid">
      ${photos.length === 0 ? `
        <div class="content-card" style="grid-column:1/-1;padding:2rem;text-align:center;color:var(--text-muted);">
          No site progress photos uploaded yet for this filter.
        </div>
      ` : photos.map(p => `
        <div class="photo-card">
          <div class="photo-img-wrap">
            <img src="${p.imageUrl || 'logo.jpg'}" alt="${p.title}">
            <div class="photo-phase-tag">${p.phase}</div>
          </div>
          <div style="padding:1rem;display:flex;flex-direction:column;justify-content:space-between;flex:1;">
            <div>
              <div style="display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:0.25rem;">
                <span style="font-size:0.75rem;color:var(--primary);font-weight:700;">${p.projectName}</span>
                <span style="font-size:0.7rem;color:var(--text-muted);">${p.date}</span>
              </div>
              <h4 style="font-size:0.95rem;font-weight:800;color:var(--text-main);line-height:1.4;margin-bottom:0.4rem;">
                ${p.title}
              </h4>
              <p style="font-size:0.775rem;color:var(--text-muted);line-height:1.4;">
                ${p.caption || 'Site construction progress update.'}
              </p>
            </div>

            <div style="margin-top:0.85rem;padding-top:0.6rem;border-top:1px solid var(--border);display:flex;justify-content:space-between;align-items:center;gap:0.4rem;flex-wrap:wrap;">
              <div style="display:flex;gap:0.35rem;align-items:center;flex-wrap:wrap;">
                <span class="badge" style="background:var(--bg-subtle);font-size:0.65rem;color:var(--text-muted);">
                  ${p.showcaseOnHome ? '🌟 Showcase on Home' : 'Site Internal'}
                </span>
                ${p.uploadedBy ? `<span style="font-size:0.68rem;color:var(--text-muted);">👤 ${p.uploadedBy}</span>` : ''}
              </div>
              ${!isStaff ? `
                <button class="btn btn-xs" style="color:var(--danger);" onclick="deleteSitePhoto('${p.id}')" title="Delete Photo">
                  🗑️
                </button>
              ` : ''}
            </div>
          </div>
        </div>
      `).join('')}
    </div>
  `;
}

function openAddSitePhotoModal() {
  updateHeaderSelectors();
  const isStaff = state.auth?.role === 'staff';
  const form = document.getElementById('form-add-site-photo');
  if (form) form.reset();

  const dateEl = document.getElementById('photo-date');
  if (dateEl) dateEl.value = new Date().toISOString().slice(0, 10);

  const previewWrap = document.getElementById('photo-upload-preview-wrap');
  const previewImg = document.getElementById('photo-upload-preview');
  const urlInput = document.getElementById('photo-image-url');
  if (previewWrap) previewWrap.style.display = 'none';
  if (previewImg) previewImg.src = '';
  if (urlInput) urlInput.value = '';

  const projSel = document.getElementById('photo-project-id');
  if (projSel) {
    if (isStaff && state.employees?.[0]?.assignedProjectId) {
      projSel.value = state.employees[0].assignedProjectId;
    } else if (state.selectedProjectId && state.selectedProjectId !== 'all') {
      projSel.value = state.selectedProjectId;
    }
  }

  const showcaseGroup = document.getElementById('photo-showcase-home-group');
  const showcaseChk = document.getElementById('photo-showcase-home');
  if (showcaseGroup) showcaseGroup.style.display = isStaff ? 'none' : 'flex';
  if (showcaseChk) showcaseChk.checked = !isStaff;

  openModal('modal-add-site-photo');
}

function compressSitePhotoFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (ev) => {
      const img = new Image();
      img.onload = () => {
        const maxDim = 1200;
        let w = img.width;
        let h = img.height;
        if (w > maxDim || h > maxDim) {
          if (w >= h) { h = Math.round((h * maxDim) / w); w = maxDim; }
          else { w = Math.round((w * maxDim) / h); h = maxDim; }
        }
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', 0.78));
      };
      img.onerror = () => reject(new Error('Could not decode selected image file'));
      img.src = ev.target.result;
    };
    reader.onerror = () => reject(new Error('Could not read file'));
    reader.readAsDataURL(file);
  });
}

async function handleSitePhotoFileSelect(input) {
  const file = input?.files?.[0];
  if (!file) return;
  try {
    const dataUrl = await compressSitePhotoFile(file);
    const urlInput = document.getElementById('photo-image-url');
    const previewWrap = document.getElementById('photo-upload-preview-wrap');
    const previewImg = document.getElementById('photo-upload-preview');
    if (urlInput) urlInput.value = dataUrl;
    if (previewImg) previewImg.src = dataUrl;
    if (previewWrap) previewWrap.style.display = 'block';
    showToast('Photo compressed & ready to upload!', 'success');
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function submitAddSitePhoto(e) {
  e.preventDefault();
  const projectId = document.getElementById('photo-project-id').value;
  const phase = document.getElementById('photo-phase').value;
  const title = document.getElementById('photo-title').value.trim();
  const date = document.getElementById('photo-date').value || new Date().toISOString().slice(0, 10);
  const imageUrl = document.getElementById('photo-image-url').value.trim() || 'logo.jpg';
  const caption = document.getElementById('photo-caption').value.trim();
  const showcaseOnHome = state.auth?.role === 'staff'
    ? false
    : Boolean(document.getElementById('photo-showcase-home')?.checked);

  try {
    const res = await apiFetch('/api/site-photos', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ projectId, phase, title, date, imageUrl, caption, showcaseOnHome })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Failed to save photo');
    closeModal('modal-add-site-photo');
    showToast('Site progress photo uploaded!', 'success');
    await loadData();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function deleteSitePhoto(photoId) {
  if (!confirm('Are you sure you want to remove this photo?')) return;
  try {
    const res = await apiFetch(`/api/site-photos/${photoId}`, { method: 'DELETE' });
    if (!res.ok) throw new Error('Failed to delete photo');
    showToast('Photo removed', 'info');
    loadData();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

// ====================================================
// BENGALI & ENGLISH I18N LOCALIZATION SYSTEM
// ====================================================
const i18n = {
  en: {
    homeShowcase: '🏠 Home Showcase',
    invWorkforce: '📊 Inventory & Workforce',
    sitesStaffing: '🏢 Sites & Staffing',
    invMaster: '📦 Inventory Master',
    stockRegister: '📒 Stock Register',
    opsMultiPad: '⚡ Operations & Multi-Pad',
    deliveryLog: '📋 Delivery Log',
    cashFlow: '💸 Cash Flow & Expenses',
    workersPayroll: '👥 Workers & Payroll',
    civilEstimator: '📐 Civil Estimator',
    dailyHazira: '📍 Geo-Attendance',
    flatBooking: '🏢 Flat Booking & Sales',
    supplierKhata: '🚚 Supplier Khata',
    siteProgress: '📸 Site Progress',
    siteLabel: 'Site:',
    dailyBrief: '📲 Daily Brief',
    catalog: '⭐ Catalog',
    addMaterial: '➕ Material',
    login: '🔐 Portal Login',
    logout: '🚪 Logout',
    changePassword: '🔑 Change PIN / Pass',
    directorBadge: '👑 Owner',
    supervisorBadge: '👷 Supervisor',
    staffBadge: '🪪 Staff (Self)',
    myAttendance: '📍 My Attendance',
    langToggle: '🌐 বাংলা',
    present: 'Present',
    halfDay: 'Half Day',
    absent: 'Absent'
  },
  bn: {
    homeShowcase: '🏠 প্রধান পৃষ্ঠা',
    invWorkforce: '📊 সামগ্রী ও কর্মীসংখ্যা',
    sitesStaffing: '🏢 নির্মাণ সাইট সমূহ',
    invMaster: '📦 সামগ্রী স্টক খাতা',
    stockRegister: '📒 ওপেনিং-ক্লোজিং স্টক',
    opsMultiPad: '⚡ মাল চালান ও হিসাব প্যাড',
    deliveryLog: '📋 ডেলিভারি খাতা',
    cashFlow: '💸 ক্যাশ ফ্লো ও সাইট খরচ',
    workersPayroll: '👥 শ্রমিক ও মজুরি খাতা',
    civilEstimator: '📐 কংক্রিট ও নির্মাণ হিসাব',
    dailyHazira: '📍 দৈনিক হাজিরা ও জিও',
    flatBooking: '🏢 ফ্ল্যাট বুকিং ও কিস্তি',
    supplierKhata: '🚚 মহাজন বকেয়া খাতা',
    siteProgress: '📸 সাইটের কাজের ছবি',
    siteLabel: 'সাইট:',
    dailyBrief: '📲 দৈনিক রিপোর্ট',
    catalog: '⭐ ক্যাটালগ',
    addMaterial: '➕ নতুন সামগ্রী',
    login: '🔐 পোর্টাল লগইন',
    logout: '🚪 প্রস্থান (Logout)',
    changePassword: '🔑 পাসওয়ার্ড / পিন বদলান',
    directorBadge: '👑 মালিক / ডিরেক্টর',
    supervisorBadge: '👷 সাইট সুপারভাইজার',
    staffBadge: '🪪 কর্মচারী (নিজের হাজিরা)',
    myAttendance: '📍 আমার হাজিরা ও জিও',
    langToggle: '🌐 English',
    present: 'উপস্থিত (P)',
    halfDay: 'অর্ধদিবস (HD)',
    absent: 'অনুপস্থিত (A)'
  }
};

function toggleLanguage() {
  state.lang = state.lang === 'bn' ? 'en' : 'bn';
  localStorage.setItem('amitus_lang', state.lang);
  applyTranslations();
  renderDynamicNavBar();
  renderActiveTab();
  showToast(state.lang === 'bn' ? 'বাংলা ভাষা চালু করা হয়েছে' : 'Switched to English', 'info');
}

function getDynamicNavItems() {
  const dict = i18n[state.lang] || i18n.en;
  const role = state.auth ? state.auth.role : null;
  const todayDate = state.selectedHaziraDate || new Date().toISOString().slice(0, 10);

  if (role === 'staff') {
    return [
      { id: 'home', label: dict.homeShowcase, group: 'Self Service' },
      { id: 'daily-hazira', label: dict.myAttendance, group: 'Self Service' },
      { id: 'site-photos', label: dict.siteProgress, counter: (state.sitePhotos || []).length, group: 'Self Service' }
    ];
  }

  const presentToday = (state.attendance || []).filter(a => a.date === todayDate && a.status === 'present').length;
  const lowStockCount = (state.inventory || []).filter(i => Number(i.quantity) <= Number(i.minStockAlert)).length;

  const items = [
    { id: 'home', label: dict.homeShowcase, group: 'Core' },
    { id: 'dashboard', label: dict.invWorkforce, group: 'Core' },
    { id: 'projects', label: dict.sitesStaffing, counter: (state.projects || []).length, group: 'Core' }
  ];

  if (state.selectedProjectId && state.selectedProjectId !== 'all') {
    const activeProj = (state.projects || []).find(p => p.id === state.selectedProjectId);
    if (activeProj) {
      items.push({
        id: 'site-detail',
        label: `📍 ${activeProj.code} ${state.lang === 'bn' ? 'কমান্ড সেন্টার' : 'Site Hub'}`,
        isSiteContext: true,
        group: 'Core'
      });
    }
  }

  items.push(
    { id: 'inventory', label: dict.invMaster, counter: (state.inventory || []).length, alertCount: lowStockCount, group: 'Materials' },
    { id: 'stock-register', label: dict.stockRegister, group: 'Materials' },
    { id: 'transactions', label: dict.deliveryLog, group: 'Materials' },
    { id: 'civil-estimator', label: dict.civilEstimator, group: 'Engineering' },
    { id: 'site-photos', label: dict.siteProgress, counter: (state.sitePhotos || []).length, group: 'Engineering' },
    { id: 'daily-hazira', label: dict.dailyHazira, counter: presentToday, group: 'Workforce' },
    { id: 'cash-flow', label: dict.cashFlow, directorOnly: true, group: 'Commercial' },
    { id: 'workforce-payroll', label: dict.workersPayroll, counter: (state.employees || []).length, directorOnly: true, group: 'Workforce' },
    { id: 'flat-booking', label: dict.flatBooking, counter: (state.flats || []).length, directorOnly: true, group: 'Commercial' },
    { id: 'supplier-khata', label: dict.supplierKhata, counter: (state.suppliers || []).length, directorOnly: true, group: 'Commercial' }
  );

  return items.filter(item => !(role === 'supervisor' && item.directorOnly));
}

function renderDynamicNavBar() {
  const navTabs = document.getElementById('main-nav-tabs');
  const navWrapper = document.getElementById('main-nav-wrapper');
  const quickDropdown = document.getElementById('nav-quick-dropdown');
  if (!navTabs || !navWrapper) return;

  const isAuth = !!(state.auth && state.auth.isAuthenticated);
  if (!isAuth) {
    navWrapper.style.display = 'none';
    navTabs.innerHTML = '';
    return;
  }

  navWrapper.style.display = 'flex';
  const items = getDynamicNavItems();

  navTabs.innerHTML = items.map(item => {
    const isActive = state.activeTab === item.id;
    const counterHtml = item.counter !== undefined ? `<span class="tab-counter">${item.counter}</span>` : '';
    const alertHtml = item.alertCount > 0 ? `<span class="tab-alert-pill" title="${item.alertCount} Low Stock">${item.alertCount}!</span>` : '';
    const closeHtml = item.isSiteContext ? `<span class="nav-site-close" onmousedown="event.stopPropagation()" onclick="closeSiteDetailTab(event)" title="${state.lang === 'bn' ? 'সব সাইটে ফিরুন' : 'Back to All Sites'}">✕</span>` : '';
    const classes = `nav-tab-btn${isActive ? ' active' : ''}${item.isSiteContext ? ' site-context-tab' : ''}`;
    return `<button type="button" class="${classes}" data-tab="${item.id}" onclick="switchTab('${item.id}')">${item.label} ${counterHtml} ${alertHtml} ${closeHtml}</button>`;
  }).join('');

  const quickMenuBtn = document.getElementById('nav-quick-menu-btn');
  if (quickMenuBtn) {
    quickMenuBtn.textContent = state.lang === 'bn' ? '☰ সব ট্যাব' : '☰ All Tabs';
  }

  if (quickDropdown) {
    const groups = {};
    items.forEach(item => {
      if (!groups[item.group]) groups[item.group] = [];
      groups[item.group].push(item);
    });
    quickDropdown.innerHTML = Object.entries(groups).map(([groupName, groupItems]) => `
      <div class="nav-quick-group-title">${groupName}</div>
      ${groupItems.map(item => `
        <button type="button" class="nav-quick-item${state.activeTab === item.id ? ' active' : ''}" onclick="switchTab('${item.id}')">
          <span>${item.label}</span>
          ${item.counter !== undefined ? `<span class="tab-counter">${item.counter}</span>` : ''}
        </button>
      `).join('')}
    `).join('');
  }

  // Only scroll active tab into view when clipped outside container bounds
  setTimeout(() => {
    const activeBtn = navTabs.querySelector('.nav-tab-btn.active');
    if (activeBtn) {
      const viewLeft = navTabs.scrollLeft;
      const viewRight = viewLeft + navTabs.clientWidth;
      const btnLeft = activeBtn.offsetLeft;
      const btnRight = btnLeft + activeBtn.offsetWidth;
      if (btnLeft < viewLeft + 8 || btnRight > viewRight - 8) {
        activeBtn.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
      }
    }
    updateNavScrollButtons();
  }, 20);
}

function scrollNavTabs(delta) {
  const navTabs = document.getElementById('main-nav-tabs');
  if (navTabs) {
    navTabs.scrollBy({ left: delta, behavior: 'smooth' });
  }
}

function updateNavScrollButtons() {
  const navTabs = document.getElementById('main-nav-tabs');
  const leftBtn = document.getElementById('nav-scroll-left');
  const rightBtn = document.getElementById('nav-scroll-right');
  if (!navTabs || !leftBtn || !rightBtn) return;

  const hasOverflow = navTabs.scrollWidth > navTabs.clientWidth + 6;
  leftBtn.style.display = hasOverflow && navTabs.scrollLeft > 8 ? 'inline-flex' : 'none';
  rightBtn.style.display = hasOverflow && (navTabs.scrollLeft + navTabs.clientWidth < navTabs.scrollWidth - 8) ? 'inline-flex' : 'none';
}

function toggleQuickNavMenu(e) {
  if (e) e.stopPropagation();
  const dd = document.getElementById('nav-quick-dropdown');
  if (dd) dd.classList.toggle('open');
}

function applyTranslations() {
  const dict = i18n[state.lang] || i18n.en;
  const langBtn = document.getElementById('lang-toggle-btn');
  if (langBtn) langBtn.textContent = dict.langToggle;

  const loginBtn = document.getElementById('header-login-btn');
  if (loginBtn) loginBtn.textContent = dict.login;

  const changeCredBtn = document.getElementById('header-change-cred-btn');
  if (changeCredBtn) changeCredBtn.textContent = dict.changePassword;

  const roleLabel = document.getElementById('header-user-role-label');
  if (roleLabel && state.auth) {
    if (state.auth.role === 'staff') {
      roleLabel.innerHTML = `🪪 ${state.auth.user || dict.staffBadge}`;
    } else if (state.auth.role === 'supervisor') {
      roleLabel.innerHTML = `${dict.supervisorBadge}`;
    } else {
      roleLabel.innerHTML = `${dict.directorBadge}`;
    }
  }
}

// ====================================================
// OWNER, SUPERVISOR & STAFF AUTHENTICATION SYSTEM
// ====================================================
function updateAuthHeaderUi() {
  const loginBtn = document.getElementById('header-login-btn');
  const userBadge = document.getElementById('header-user-badge');
  const opsActions = document.getElementById('header-ops-actions');
  const siteSelector = document.getElementById('header-site-selector');

  const isAuth = !!(state.auth && state.auth.isAuthenticated);
  const role = state.auth ? state.auth.role : null;

  if (isAuth) {
    if (loginBtn) loginBtn.style.display = 'none';
    if (userBadge) {
      userBadge.style.display = 'inline-flex';
      const roleLabel = document.getElementById('header-user-role-label');
      if (roleLabel) {
        const dict = i18n[state.lang] || i18n.en;
        roleLabel.innerHTML = role === 'staff'
          ? `🪪 ${state.auth.user || dict.staffBadge}`
          : (role === 'supervisor' ? dict.supervisorBadge : dict.directorBadge);
      }
      const changeCredBtn = document.getElementById('header-change-cred-btn');
      if (changeCredBtn) {
        changeCredBtn.style.display = (role === 'director') ? 'inline-flex' : 'none';
      }
      const sysCloudBtn = document.getElementById('header-system-cloud-btn');
      if (sysCloudBtn) {
        sysCloudBtn.style.display = (role === 'director') ? 'inline-flex' : 'none';
      }
    }
    if (opsActions) opsActions.style.display = (role === 'staff') ? 'none' : 'inline-flex';
    if (siteSelector) siteSelector.style.display = (role === 'staff') ? 'none' : 'flex';
  } else {
    if (loginBtn) loginBtn.style.display = 'inline-flex';
    if (userBadge) userBadge.style.display = 'none';
    if (opsActions) opsActions.style.display = 'none';
    if (siteSelector) siteSelector.style.display = 'none';
  }

  applyTranslations();
  renderDynamicNavBar();
}

function initGoogleSignInButton() {
  const clientId = state.settings?.auth?.googleClientId;
  const gsiContainer = document.getElementById('google-gsi-btn-container');
  const fallbackBtn = document.getElementById('google-fallback-btn');
  if (!gsiContainer || !fallbackBtn) return;

  if (!clientId) {
    gsiContainer.style.display = 'none';
    fallbackBtn.style.display = 'inline-flex';
    return;
  }

  const renderGsi = () => {
    if (window.google && window.google.accounts && window.google.accounts.id) {
      window.google.accounts.id.initialize({
        client_id: clientId,
        callback: handleGoogleCredentialResponse
      });
      gsiContainer.innerHTML = '';
      window.google.accounts.id.renderButton(gsiContainer, {
        theme: state.theme === 'dark' ? 'filled_black' : 'outline',
        size: 'large',
        width: 340
      });
      gsiContainer.style.display = 'flex';
      fallbackBtn.style.display = 'none';
    }
  };

  if (window.google && window.google.accounts && window.google.accounts.id) {
    renderGsi();
  } else if (!document.getElementById('google-gsi-script')) {
    const script = document.createElement('script');
    script.id = 'google-gsi-script';
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.onload = renderGsi;
    document.head.appendChild(script);
  }
}

async function handleGoogleCredentialResponse(response) {
  if (!response || !response.credential) {
    showToast('Google Sign-In did not return a credential', 'error');
    return;
  }
  const requestedRole = document.getElementById('login-role-hint')?.value || '';
  try {
    const res = await fetch('/api/auth/google', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ credential: response.credential, role: requestedRole })
    });
    const data = await res.json();
    if (!res.ok || !data.success) throw new Error(data.error || 'Google login failed');

    state.auth.isAuthenticated = true;
    state.auth.role = data.role || 'director';
    state.auth.user = data.user || 'Santanu Bhaumik (Director)';
    state.auth.employeeId = data.employeeId || null;
    state.auth.idleTimeoutMinutes = data.idleTimeoutMinutes ?? 30;
    resetIdleLockTimer();

    closeModal('modal-director-login');
    updateAuthHeaderUi();
    showToast(
      state.auth.role === 'staff'
        ? `Signed in with Google as ${state.auth.user} (Staff Attendance)!`
        : state.auth.role === 'supervisor'
          ? `Signed in with Google as Site Supervisor!`
          : `Signed in with Google as ${state.auth.user}!`,
      'success'
    );

    if (state.auth.role === 'staff') {
      state.activeTab = 'daily-hazira';
      state.pendingTargetTab = null;
    }

    await loadData();

    if (state.pendingTargetTab) {
      const target = state.pendingTargetTab;
      state.pendingTargetTab = null;
      switchTab(target);
    }
  } catch (err) {
    showToast(err.message, 'error');
  }
}

let idleLockTimerHandle = null;
function resetIdleLockTimer() {
  if (idleLockTimerHandle) {
    clearTimeout(idleLockTimerHandle);
    idleLockTimerHandle = null;
  }
  if (!state.auth || !state.auth.isAuthenticated) return;
  const mins = Number(state.settings?.auth?.idleTimeoutMinutes ?? state.auth.idleTimeoutMinutes ?? 30);
  if (!Number.isFinite(mins) || mins <= 0) return;

  idleLockTimerHandle = setTimeout(() => {
    if (state.auth && state.auth.isAuthenticated) {
      directorLogout(true);
    }
  }, mins * 60 * 1000);
}

['click', 'keydown', 'touchstart'].forEach(evtName => {
  window.addEventListener(evtName, () => {
    if (state.auth && state.auth.isAuthenticated) resetIdleLockTimer();
  }, { passive: true });
});

function openDirectorLoginModal() {
  const passInput = document.getElementById('login-password');
  const userInput = document.getElementById('login-username');
  const currentRole = document.getElementById('login-role-hint')?.value || 'director';
  if (passInput) passInput.value = '';
  selectLoginRole(currentRole);
  initGoogleSignInButton();
  openModal('modal-director-login');
  setTimeout(() => {
    if (userInput && !userInput.value) userInput.focus();
    else if (passInput) passInput.focus();
  }, 200);
}

function selectLoginRole(role) {
  const userInput = document.getElementById('login-username');
  const passInput = document.getElementById('login-password');
  const roleHintInput = document.getElementById('login-role-hint');
  const userLabel = document.getElementById('login-username-label');
  const passLabel = document.getElementById('login-password-label');
  const dirPill = document.getElementById('role-pill-director');
  const supPill = document.getElementById('role-pill-supervisor');
  const staffPill = document.getElementById('role-pill-staff');
  const pwdOnly = Boolean(state.settings?.auth?.ownerPasswordOnly);

  if (roleHintInput) roleHintInput.value = role;

  [dirPill, supPill, staffPill].forEach(p => {
    if (p) {
      p.classList.remove('btn-primary');
      p.classList.add('btn-outline');
    }
  });

  if (role === 'director') {
    if (dirPill) { dirPill.classList.add('btn-primary'); dirPill.classList.remove('btn-outline'); }
    if (userLabel) userLabel.innerHTML = 'Owner Username / Mobile <span class="req">*</span>';
    if (userInput) { userInput.placeholder = 'Enter Owner username'; }
    if (passLabel) passLabel.innerHTML = pwdOnly ? 'Strong Owner Password <span class="req">*</span>' : 'PIN or Password <span class="req">*</span>';
    if (passInput) passInput.placeholder = pwdOnly ? 'Enter strong Owner password (PIN disabled)' : 'Enter your private PIN or password';
  } else if (role === 'supervisor') {
    if (supPill) { supPill.classList.add('btn-primary'); supPill.classList.remove('btn-outline'); }
    if (userLabel) userLabel.innerHTML = 'Supervisor Username <span class="req">*</span>';
    if (userInput) { userInput.placeholder = 'Enter supervisor username'; }
    if (passLabel) passLabel.innerHTML = 'Supervisor PIN <span class="req">*</span>';
    if (passInput) passInput.placeholder = 'Enter Supervisor PIN';
  } else if (role === 'staff') {
    if (staffPill) { staffPill.classList.add('btn-primary'); staffPill.classList.remove('btn-outline'); }
    if (userLabel) userLabel.innerHTML = 'Registered Mobile # or Employee ID <span class="req">*</span>';
    if (userInput) { userInput.value = ''; userInput.placeholder = 'e.g. 9811234567 or emp_1'; userInput.focus(); }
    if (passLabel) passLabel.innerHTML = 'Staff Attendance PIN <span class="req">*</span>';
    if (passInput) passInput.placeholder = 'Enter Staff Attendance PIN';
  }

  if (passInput) {
    passInput.value = '';
  }
}

function toggleLoginPasswordVisibility() {
  const passInput = document.getElementById('login-password');
  if (!passInput) return;
  passInput.type = passInput.type === 'password' ? 'text' : 'password';
}

function triggerGoogleSignInPrompt() {
  const clientId = state.settings?.auth?.googleClientId;
  if (!clientId) {
    showToast('To enable Google Sign-In for Owner, Supervisors & Staff, log in as Owner, open Change PIN / Pass, and save your Google OAuth Client ID.', 'info');
    return;
  }
  initGoogleSignInButton();
  if (window.google && window.google.accounts && window.google.accounts.id) {
    window.google.accounts.id.prompt();
  }
}

function openForgotPasswordModal() {
  const activeRole = document.getElementById('login-role-hint')?.value || 'director';
  const codeEl = document.getElementById('recover-code');
  const passEl = document.getElementById('recover-new-password');
  const pinEl = document.getElementById('recover-new-pin');
  const staffIdEl = document.getElementById('recover-staff-identifier');
  if (codeEl) codeEl.value = '';
  if (passEl) passEl.value = '';
  if (pinEl) pinEl.value = '';
  if (staffIdEl) staffIdEl.value = '';
  selectRecoveryRole(activeRole);
  closeModal('modal-director-login');
  openModal('modal-forgot-password');
}

function selectRecoveryRole(role) {
  ['director', 'supervisor', 'staff'].forEach(r => {
    const pill = document.getElementById(`recover-pill-${r}`);
    const panel = document.getElementById(`recover-panel-${r}`);
    if (pill) {
      pill.classList.toggle('btn-primary', r === role);
      pill.classList.toggle('btn-outline', r !== role);
    }
    if (panel) {
      panel.style.display = r === role ? 'block' : 'none';
    }
  });
}

function startGoogleRecoveryFromModal() {
  closeModal('modal-forgot-password');
  openDirectorLoginModal();
  setTimeout(() => {
    triggerGoogleSignInPrompt();
  }, 150);
}

async function submitOwnerRecoveryForm(e) {
  e.preventDefault();
  const recoveryCode = document.getElementById('recover-code')?.value.trim();
  const newPassword = document.getElementById('recover-new-password')?.value.trim();
  const newPin = document.getElementById('recover-new-pin')?.value.trim();

  if (!recoveryCode) {
    showToast('Please enter your Owner Security Recovery Code.', 'warning');
    return;
  }
  if (!newPassword || newPassword.length < 8) {
    showToast('New Owner Password must be at least 8 characters long.', 'warning');
    return;
  }
  if (newPin && newPin.length < 6) {
    showToast('New Quick PIN must be at least 6 digits/characters.', 'warning');
    return;
  }

  try {
    const res = await fetch('/api/auth/recover', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        recoveryCode,
        newPassword,
        ...(newPin ? { newPin } : {})
      })
    });
    const data = await res.json();
    if (!res.ok || !data.success) throw new Error(data.error || 'Password recovery failed');

    closeModal('modal-forgot-password');
    showToast(data.message || 'Owner password reset cleanly! Please sign in now.', 'success');
    openDirectorLoginModal();
    selectLoginRole('director');
    const loginUserEl = document.getElementById('login-username');
    if (loginUserEl && data.username) loginUserEl.value = data.username;
  } catch (err) {
    showToast(err.message, 'error');
  }
}

function requestPinResetViaWhatsApp(role) {
  const staffInfo = document.getElementById('recover-staff-identifier')?.value.trim();
  const rawPhone = (state.settings && state.settings.phone ? state.settings.phone : '919863177877').replace(/[^0-9]/g, '');
  const cleanPhone = rawPhone.startsWith('91') ? rawPhone : ('91' + rawPhone.replace(/^0+/, ''));
  const msg = role === 'supervisor'
    ? 'Hello Santanu Sir, I forgot my Site Supervisor PIN for Amitus Construction Portal. Please reset and share a new Supervisor PIN from Change Passwords, PINs & Google Login.'
    : `Hello Santanu Sir, I forgot my Staff Attendance PIN for Amitus Construction Portal.${staffInfo ? ` Worker Details: ${staffInfo}.` : ''} Please reset & share a new PIN via Workers & Payroll.`;
  window.open(`https://wa.me/${cleanPhone}?text=${encodeURIComponent(msg)}`, '_blank');
  showToast('Opening WhatsApp PIN reset request to Owner...', 'info');
}

async function generateOwnerRecoveryCode() {
  const auth = state.settings?.auth || {};
  const curPass = document.getElementById('cred-current-password')?.value.trim() || '';
  if (!auth.signedInViaGoogle && !curPass) {
    showToast('Enter your Current Owner Password or PIN at the top first to generate a Recovery Code.', 'warning');
    const curEl = document.getElementById('cred-current-password');
    if (curEl) {
      curEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
      curEl.focus();
    }
    return;
  }
  try {
    const res = await apiFetch('/api/auth/update-credentials', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        currentPassword: curPass,
        generateRecoveryCode: true
      })
    });
    const data = await res.json();
    if (!res.ok || !data.generatedRecoveryCode) throw new Error(data.error || 'Could not generate recovery code');

    const code = data.generatedRecoveryCode;
    const outEl = document.getElementById('cred-recovery-output');
    const statusEl = document.getElementById('cred-recovery-status');
    if (statusEl) {
      statusEl.innerHTML = '<span style="color:var(--success);font-weight:700;">✅ Active — new Recovery Code generated (save below cleanly!)</span>';
    }
    if (outEl) {
      outEl.style.display = 'block';
      outEl.innerHTML = `
        <div style="font-size:0.72rem;color:var(--warning);font-weight:700;margin-bottom:0.3rem;">
          ⚠️ Shown once only — save this code safely offline:
        </div>
        <div style="display:flex;justify-content:space-between;align-items:center;gap:0.5rem;flex-wrap:wrap;">
          <code style="font-size:0.95rem;font-weight:800;color:var(--primary);letter-spacing:0.06em;">${code}</code>
          <button type="button" class="btn btn-xs btn-primary" onclick="navigator.clipboard.writeText('${code}').then(() => showToast('Recovery Code copied!', 'success'))">
            📋 Copy Code
          </button>
        </div>
      `;
    }
    showToast('Owner Recovery Code generated! Copy and store it safely.', 'success');
    await loadData();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

function openChangeCredentialsModal() {
  const auth = state.settings?.auth || {};
  const modeEl = document.getElementById('cred-mode');
  const idleEl = document.getElementById('cred-idle-timeout');
  const pwdOnlyEl = document.getElementById('cred-owner-password-only');
  const userEl = document.getElementById('cred-username');
  const passEl = document.getElementById('cred-password');
  const pinEl = document.getElementById('cred-pin');
  const supUserEl = document.getElementById('cred-supervisor-username');
  const supPinEl = document.getElementById('cred-supervisor-pin');
  const supGoogleEl = document.getElementById('cred-supervisor-google-email');
  const staffPinEl = document.getElementById('cred-staff-pin');
  const curPassEl = document.getElementById('cred-current-password');
  const emailEl = document.getElementById('cred-google-email');
  const clientIdEl = document.getElementById('cred-google-client-id');

  if (modeEl && auth.mode) modeEl.value = auth.mode;
  if (idleEl) idleEl.value = String(auth.idleTimeoutMinutes ?? 30);
  if (pwdOnlyEl) pwdOnlyEl.value = auth.ownerPasswordOnly ? 'true' : 'false';
  if (userEl) userEl.value = auth.username || 'amitus';
  if (passEl) passEl.value = '';
  if (pinEl) pinEl.value = '';
  if (supUserEl) supUserEl.value = auth.supervisorUsername || 'supervisor';
  if (supPinEl) supPinEl.value = '';
  if (supGoogleEl) supGoogleEl.value = auth.supervisorGoogleEmail || '';
  if (staffPinEl) staffPinEl.value = '';
  if (curPassEl) curPassEl.value = '';
  if (emailEl) emailEl.value = auth.googleEmail || 'amitusinfra2014@gmail.com';
  if (clientIdEl) clientIdEl.value = auth.googleClientId || '';

  const curLabelEl = document.getElementById('cred-current-password-label');
  if (curLabelEl) {
    curLabelEl.innerHTML = auth.signedInViaGoogle
      ? '🔓 Verified via Google Sign-In (Current Password Optional)'
      : '🔒 Current Owner Password or PIN (Required to Save Changes) <span class="req">*</span>';
  }
  if (curPassEl) {
    curPassEl.placeholder = auth.signedInViaGoogle
      ? 'Optional (already verified via Google Sign-In)'
      : 'Enter your current Owner password or Owner PIN';
  }
  const recStatusEl = document.getElementById('cred-recovery-status');
  const recOutEl = document.getElementById('cred-recovery-output');
  if (recOutEl) {
    recOutEl.style.display = 'none';
    recOutEl.innerHTML = '';
  }
  if (recStatusEl) {
    recStatusEl.innerHTML = auth.hasRecoveryCode
      ? '<span style="color:var(--success);font-weight:700;">✅ Recovery Code active</span> — generate again anytime to replace it.'
      : 'Not generated yet — generate an offline backup code to reset Owner password if ever locked out.';
  }

  openModal('modal-change-credentials');
  loadActiveSessionsForModal();
}

async function loadActiveSessionsForModal() {
  const container = document.getElementById('active-sessions-list');
  if (!container) return;
  container.innerHTML = 'Loading active sessions...';
  try {
    const res = await apiFetch('/api/auth/sessions');
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to load sessions');
    const list = data.sessions || [];
    if (list.length === 0) {
      container.innerHTML = '<div style="padding:0.5rem;">No active sessions found.</div>';
      return;
    }
    container.innerHTML = list.map(s => `
      <div style="display:flex;justify-content:space-between;align-items:center;gap:0.5rem;padding:0.45rem 0.55rem;margin-bottom:0.35rem;border:1px solid var(--border);border-radius:6px;background:var(--bg-subtle);">
        <div>
          <div style="font-weight:700;color:var(--text-main);">
            ${s.user} <span class="badge" style="font-size:0.65rem;">${s.role}</span>
            ${s.isCurrent ? '<span class="badge badge-success" style="font-size:0.65rem;">This Device</span>' : ''}
          </div>
          <div style="font-size:0.68rem;color:var(--text-muted);">
            IP: ${s.ip} • Active: ${new Date(s.lastSeen || s.loginTime).toLocaleString('en-IN')}
          </div>
        </div>
        ${s.isCurrent ? '' : `<button type="button" class="btn btn-xs btn-outline" style="color:var(--danger);" onclick="revokeSingleSession('${s.sessionId}')">Revoke</button>`}
      </div>
    `).join('');
  } catch (err) {
    container.innerHTML = `<div style="color:var(--danger);">${err.message}</div>`;
  }
}

async function revokeSingleSession(sessionId) {
  try {
    const res = await apiFetch(`/api/auth/sessions/${encodeURIComponent(sessionId)}`, { method: 'DELETE' });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to revoke session');
    showToast('Device session revoked!', 'success');
    await loadActiveSessionsForModal();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function logoutAllOtherDevices() {
  if (!confirm('Log out all other Owner, Supervisor, and Staff devices immediately? This device will stay signed in.')) return;
  try {
    const res = await apiFetch('/api/auth/logout-all', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ includeSelf: false })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to revoke sessions');
    showToast(data.message || 'All other sessions logged out!', 'success');
    await loadActiveSessionsForModal();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function submitDirectorLogin(e) {
  e.preventDefault();
  const username = document.getElementById('login-username')?.value.trim() || '';
  const password = document.getElementById('login-password')?.value.trim() || '';
  const roleHint = document.getElementById('login-role-hint')?.value || '';
  const remember = Boolean(document.getElementById('login-remember-me')?.checked);

  try {
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password, role: roleHint, remember })
    });

    const data = await res.json();
    if (!res.ok || !data.success) {
      throw new Error(data.error || 'Invalid credentials');
    }

    state.auth.isAuthenticated = true;
    state.auth.role = data.role || 'director';
    state.auth.user = data.user || (data.role === 'supervisor' ? 'Site Supervisor' : 'Santanu Bhaumik');
    state.auth.employeeId = data.employeeId || null;
    state.auth.mode = data.mode || 'hybrid';
    state.auth.idleTimeoutMinutes = data.idleTimeoutMinutes ?? 30;
    resetIdleLockTimer();

    closeModal('modal-director-login');
    updateAuthHeaderUi();
    const welcomeMsg = state.auth.role === 'staff'
      ? `Welcome, ${state.auth.user}! Self-attendance portal unlocked.`
      : state.auth.role === 'supervisor'
        ? `Welcome, Site Supervisor! Field portal unlocked.`
        : `Welcome, Owner ${state.auth.user}! Enterprise portal unlocked.`;
    showToast(welcomeMsg, 'success');

    if (state.auth.role === 'staff') {
      state.activeTab = 'daily-hazira';
      state.pendingTargetTab = null;
    }

    // Reload full data with HttpOnly session cookie
    await loadData();

    // If user clicked an operational tab prior to login, switch to it!
    if (state.pendingTargetTab) {
      const target = state.pendingTargetTab;
      state.pendingTargetTab = null;
      switchTab(target);
    }
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function directorLogout(fromIdleTimeout = false) {
  if (idleLockTimerHandle) {
    clearTimeout(idleLockTimerHandle);
    idleLockTimerHandle = null;
  }
  try {
    await fetch('/api/auth/logout', {
      method: 'POST',
      credentials: 'same-origin'
    }).catch(() => {});
  } catch(e) {}

  state.auth.isAuthenticated = false;
  state.auth.role = null;
  state.auth.user = null;
  state.auth.employeeId = null;
  state.selectedProjectId = 'all';

  updateAuthHeaderUi();
  switchTab('home');
  showToast(
    fromIdleTimeout ? '🔒 Portal auto-locked due to inactivity.' : 'Logged out. Portal locked.',
    fromIdleTimeout ? 'warning' : 'info'
  );
  loadData();
}

async function submitChangeCredentials(e) {
  e.preventDefault();
  const username = document.getElementById('cred-username')?.value.trim();
  const password = document.getElementById('cred-password')?.value.trim();
  const pin = document.getElementById('cred-pin')?.value.trim();
  const supervisorUsername = document.getElementById('cred-supervisor-username')?.value.trim();
  const supervisorPin = document.getElementById('cred-supervisor-pin')?.value.trim();
  const supervisorGoogleEmail = document.getElementById('cred-supervisor-google-email')?.value.trim();
  const staffPin = document.getElementById('cred-staff-pin')?.value.trim();
  const currentPassword = document.getElementById('cred-current-password')?.value.trim();
  const ownerPasswordOnly = document.getElementById('cred-owner-password-only')?.value === 'true';
  const idleTimeoutMinutes = Number(document.getElementById('cred-idle-timeout')?.value ?? 30);
  const googleEmail = document.getElementById('cred-google-email')?.value.trim();
  const googleClientId = document.getElementById('cred-google-client-id')?.value.trim();
  const mode = document.getElementById('cred-mode')?.value;

  if (!username) {
    showToast('Director username cannot be empty.', 'warning');
    document.getElementById('cred-username')?.focus();
    return;
  }

  if (!supervisorUsername || supervisorUsername.length < 3) {
    showToast('Supervisor username must be at least 3 characters long.', 'warning');
    document.getElementById('cred-supervisor-username')?.focus();
    return;
  }

  if (!currentPassword && !state.settings?.auth?.signedInViaGoogle) {
    showToast('Please enter your Current Owner Password or PIN at the top of this form to authorize changes.', 'warning');
    const curEl = document.getElementById('cred-current-password');
    if (curEl) {
      curEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
      curEl.focus();
    }
    return;
  }

  if (password && password.length < 8) {
    showToast('New Director Password must be at least 8 characters long.', 'warning');
    document.getElementById('cred-password')?.focus();
    return;
  }
  for (const [val, label, elId] of [
    [pin, 'New Director Quick PIN', 'cred-pin'],
    [supervisorPin, 'New Supervisor PIN', 'cred-supervisor-pin'],
    [staffPin, 'Default Staff PIN', 'cred-staff-pin']
  ]) {
    if (val && val.length < 6) {
      showToast(`${label} must be at least 6 digits/characters.`, 'warning');
      document.getElementById(elId)?.focus();
      return;
    }
  }

  const payload = {
    username,
    supervisorUsername,
    supervisorGoogleEmail,
    currentPassword,
    ownerPasswordOnly,
    idleTimeoutMinutes,
    googleEmail,
    googleClientId,
    mode
  };
  if (password) payload.password = password;
  if (pin) payload.pin = pin;
  if (supervisorPin) payload.supervisorPin = supervisorPin;
  if (staffPin) payload.staffPin = staffPin;

  try {
    const res = await apiFetch('/api/auth/update-credentials', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(payload)
    });

    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to update credentials');

    closeModal('modal-change-credentials');
    showToast(data.message || 'Credentials and PINs updated successfully!', 'success');
    await loadData();
    resetIdleLockTimer();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

// ====================================================
// SYSTEM: CLOUD DB, AUTOMATED BACKUPS & CUSTOM DOMAIN
// ====================================================
let activeSystemTab = 'backups';
let cachedSystemStatus = null;

async function openSystemCloudModal(tab = activeSystemTab || 'backups') {
  activeSystemTab = tab;
  openModal('modal-system-cloud');
  await refreshSystemCloudModal();
}

function switchSystemCloudTab(tab) {
  activeSystemTab = tab;
  renderSystemCloudModalBody();
}

async function refreshSystemCloudModal() {
  const body = document.getElementById('system-cloud-modal-body');
  if (body && !cachedSystemStatus) {
    body.innerHTML = `<div style="text-align:center;padding:2rem;color:var(--text-muted);">Loading storage &amp; backup status...</div>`;
  }
  try {
    const res = await apiFetch('/api/system/status');
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to load system status');
    cachedSystemStatus = data;
    renderSystemCloudModalBody();
  } catch (err) {
    if (body) {
      body.innerHTML = `<div style="padding:1.25rem;color:var(--danger);font-weight:700;">Error: ${err.message}</div>`;
    }
  }
}

function formatFileSize(bytes) {
  const n = Number(bytes) || 0;
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

let cachedHealthPingResult = null;

function renderSystemCloudModalBody() {
  const body = document.getElementById('system-cloud-modal-body');
  if (!body || !cachedSystemStatus) return;

  const st = cachedSystemStatus.storage || {};
  const backups = cachedSystemStatus.backups || [];
  const dom = cachedSystemStatus.domain || {};
  const modeColor = st.mode === 'supabase' ? 'var(--success)' : (st.mode === 'persistent_disk' ? 'var(--primary)' : 'var(--warning)');

  const tabsHtml = `
    <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:0.5rem;margin-bottom:1rem;padding-bottom:0.75rem;border-bottom:1px solid var(--border);">
      <div style="display:flex;gap:0.4rem;flex-wrap:wrap;">
        <button class="btn btn-xs ${activeSystemTab === 'backups' ? 'btn-primary' : 'btn-outline'}" onclick="switchSystemCloudTab('backups')">
          💾 Backups (${backups.length})
        </button>
        <button class="btn btn-xs ${activeSystemTab === 'cloud' ? 'btn-primary' : 'btn-outline'}" onclick="switchSystemCloudTab('cloud')">
          ☁️ Cloud Database
        </button>
        <button class="btn btn-xs ${activeSystemTab === 'uptime' ? 'btn-primary' : 'btn-outline'}" onclick="switchSystemCloudTab('uptime')">
          📡 Uptime Ping
        </button>
        <button class="btn btn-xs ${activeSystemTab === 'domain' ? 'btn-primary' : 'btn-outline'}" onclick="switchSystemCloudTab('domain')">
          🌐 Custom Domain &amp; HTTPS
        </button>
      </div>
      <span style="font-size:0.75rem;font-weight:700;padding:0.25rem 0.6rem;border-radius:999px;border:1px solid ${modeColor};color:${modeColor};">
        ${st.mode === 'supabase' ? '☁️ Supabase PostgreSQL' : (st.mode === 'persistent_disk' ? '💽 Persistent Disk' : '📁 Local JSON Mirror')}
      </span>
    </div>
  `;

  if (activeSystemTab === 'backups') {
    body.innerHTML = `
      ${tabsHtml}
      <div class="content-card" style="padding:0.9rem;margin-bottom:1rem;background:var(--bg-subtle);border:1px solid var(--border);">
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:0.6rem;">
          <div>
            <div style="font-weight:800;font-size:0.9rem;">Automated Backup Schedule Active</div>
            <div style="font-size:0.76rem;color:var(--text-muted);margin-top:2px;">
              Runs automatically on startup, daily at <strong>02:00 AM &amp; 09:05 PM IST</strong>, and creates pre-edit hourly safety points (keeps last 30 local + 7 cloud daily snapshots).
            </div>
          </div>
          <div style="display:flex;gap:0.4rem;flex-wrap:wrap;">
            <button class="btn btn-sm btn-primary" onclick="createManualBackupSnapshot()">📸 Snapshot Now</button>
            <button class="btn btn-sm btn-outline" onclick="downloadLiveBackupJson()">⬇ Download JSON</button>
            <label class="btn btn-sm btn-outline" style="cursor:pointer;margin:0;">
              📤 Restore JSON
              <input type="file" accept=".json,application/json" style="display:none;" onchange="handleRestoreFileUpload(this)">
            </label>
          </div>
        </div>
      </div>

      <div style="max-height:330px;overflow:auto;border:1px solid var(--border);border-radius:var(--radius-sm);">
        <table class="data-table" style="font-size:0.78rem;">
          <thead>
            <tr>
              <th>Snapshot Timestamp</th>
              <th>Trigger</th>
              <th>Summary Counts</th>
              <th>Size</th>
              <th style="text-align:right;">Actions</th>
            </tr>
          </thead>
          <tbody>
            ${backups.length === 0 ? `
              <tr><td colspan="5" style="text-align:center;padding:1.5rem;color:var(--text-muted);">No backup snapshots recorded yet. Click "Snapshot Now" above.</td></tr>
            ` : backups.map(b => {
              const c = b.counts || {};
              return `
                <tr>
                  <td>
                    <div style="font-weight:700;">${new Date(b.createdAt).toLocaleString('en-IN')}</div>
                    <div style="font-size:0.68rem;color:var(--text-muted);font-family:monospace;">${b.filename}</div>
                  </td>
                  <td><span class="badge" style="font-size:0.68rem;">${b.reason || 'auto'}</span></td>
                  <td style="font-size:0.72rem;color:var(--text-muted);">
                    Sites: <strong>${c.projects ?? 0}</strong> • Stock: <strong>${c.inventory ?? 0}</strong> • Staff: <strong>${c.employees ?? 0}</strong> • Flats: <strong>${c.flats ?? 0}</strong>
                  </td>
                  <td>${formatFileSize(b.sizeBytes)}</td>
                  <td style="text-align:right;white-space:nowrap;">
                    <button class="btn btn-xs btn-outline" onclick="downloadSnapshotFile('${b.filename}')">⬇</button>
                    <button class="btn btn-xs btn-primary" onclick="restoreFromSnapshot('${b.filename}')">↩ Restore</button>
                    <button class="btn btn-xs btn-outline" style="color:var(--danger);" onclick="deleteSnapshotFile('${b.filename}')">🗑</button>
                  </td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>
      </div>
    `;
    return;
  }

  if (activeSystemTab === 'cloud') {
    body.innerHTML = `
      ${tabsHtml}
      <div class="content-card" style="padding:1rem;margin-bottom:1rem;">
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:0.75rem;">
          <div>
            <div style="font-size:0.75rem;color:var(--text-muted);text-transform:uppercase;font-weight:700;">Active Storage Backend</div>
            <div style="font-size:1.15rem;font-weight:800;margin-top:0.15rem;color:${modeColor};">${st.label || 'Local JSON'}</div>
            <div style="font-size:0.78rem;color:var(--text-muted);margin-top:0.25rem;">
              ${st.supabaseConfigured
                ? `Connected Host: <code>${st.supabaseUrlHost}</code> • Last Cloud Sync: ${st.lastCloudSyncAt ? new Date(st.lastCloudSyncAt).toLocaleString('en-IN') : 'Pending'}`
                : 'Currently storing data locally on disk. Add <code>SUPABASE_URL</code> &amp; <code>SUPABASE_SERVICE_ROLE_KEY</code> on Render for 100% permanent Cloud PostgreSQL persistence.'}
            </div>
            ${st.lastCloudError ? `<div style="font-size:0.75rem;color:var(--danger);margin-top:0.35rem;">Last Sync Warning: ${st.lastCloudError}</div>` : ''}
          </div>
          <button class="btn btn-sm btn-primary" onclick="triggerCloudSyncNow()">🔄 Sync to Cloud Now</button>
        </div>
      </div>

      <div class="content-card" style="padding:1rem;background:var(--bg-subtle);">
        <h4 style="margin:0 0 0.5rem 0;font-size:0.9rem;">Supabase Zero-Cost Cloud DB Setup (3 Steps)</h4>
        <ol style="margin:0;padding-left:1.25rem;font-size:0.8rem;line-height:1.65;color:var(--text-main);">
          <li>Create a free project on <strong>supabase.com</strong> and run <code>scripts/supabase_schema.sql</code> inside <strong>SQL Editor</strong>.</li>
          <li>Copy your Project URL &amp; Service Role Key from <strong>Project Settings → API</strong>.</li>
          <li>In Render Dashboard → <strong>Environment</strong>, set:
            <div style="margin:0.35rem 0;padding:0.5rem;background:var(--bg-card);border:1px solid var(--border);border-radius:6px;font-family:monospace;font-size:0.74rem;">
              SUPABASE_URL=https://your-project-id.supabase.co<br>
              SUPABASE_SERVICE_ROLE_KEY=eyJ...
            </div>
            On next deploy, the server automatically seeds &amp; syncs every change to Cloud PostgreSQL.
          </li>
        </ol>
      </div>
    `;
    return;
  }

  if (activeSystemTab === 'uptime') {
    const baseOrigin = dom.portalOriginEnv || window.location.origin;
    const healthUrl = `${baseOrigin.replace(/\/+$/, '')}/api/health`;
    const ping = cachedHealthPingResult;
    const pingBadgeColor = ping ? (ping.ok ? 'var(--success)' : 'var(--danger)') : 'var(--text-muted)';

    body.innerHTML = `
      ${tabsHtml}
      <div class="content-card" style="padding:1rem;margin-bottom:1rem;">
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:0.65rem;">
          <div>
            <div style="font-size:0.72rem;color:var(--text-muted);text-transform:uppercase;font-weight:700;">Public Healthcheck &amp; Keep-Alive Endpoint</div>
            <div style="margin-top:0.25rem;font-family:monospace;font-size:0.85rem;font-weight:700;color:var(--primary);word-break:break-all;">${healthUrl}</div>
            <div style="font-size:0.75rem;color:var(--text-muted);margin-top:0.25rem;">
              Every ping verifies server status and automatically runs a lightweight Supabase DB heartbeat every 6 hours so neither Render nor Supabase Free pauses during holidays.
            </div>
          </div>
          <div style="display:flex;gap:0.4rem;flex-wrap:wrap;">
            <button class="btn btn-sm btn-outline" onclick="copyHealthPingUrl('${healthUrl}')">📋 Copy URL</button>
            <button class="btn btn-sm btn-primary" onclick="testHealthPingNow()">🧪 Ping Server &amp; DB Now</button>
          </div>
        </div>
        ${ping ? `
          <div style="margin-top:0.85rem;padding:0.65rem 0.85rem;border-radius:var(--radius-sm);background:var(--bg-subtle);border:1px solid ${pingBadgeColor};font-size:0.78rem;">
            <strong style="color:${pingBadgeColor};">${ping.ok ? '✅ Live Healthcheck OK' : '❌ Healthcheck Failed'}</strong>
            • Latency: <strong>${ping.latencyMs} ms</strong>
            • Uptime: <strong>${ping.uptimeSeconds ?? 0}s</strong>
            • Supabase Keep-Alive: <strong>${ping.supabaseKeepAlive?.configured ? (ping.supabaseKeepAlive.ok ? 'Active' : ('Warning: ' + (ping.supabaseKeepAlive.error || 'Offline'))) : 'Local Mode'}</strong>
          </div>
        ` : ''}
      </div>

      <div class="content-card" style="padding:1rem;background:var(--bg-subtle);">
        <h4 style="margin:0 0 0.5rem 0;font-size:0.9rem;">Free 24/7 External Monitor Setup (UptimeRobot — 2 Minutes)</h4>
        <ol style="margin:0;padding-left:1.25rem;font-size:0.79rem;line-height:1.65;color:var(--text-main);">
          <li>Sign up free at <strong>uptimerobot.com</strong> and click <strong>+ Add New Monitor</strong>.</li>
          <li>Choose <strong>Monitor Type: HTTP(s)</strong>, paste <code>${healthUrl}</code>, and set <strong>Monitoring Interval: 5 minutes</strong>.</li>
          <li>Add your email for instant downtime alerts. UptimeRobot pings your portal every 5 minutes — keeping Render responsive and keeping Supabase PostgreSQL active year-round.</li>
        </ol>
      </div>
    `;
    return;
  }

  // Custom Domain Tab
  const previewDomain = dom.canonicalHost || 'portal.amitusinfra.com';
  body.innerHTML = `
    ${tabsHtml}
    <div class="content-card" style="padding:1rem;margin-bottom:1rem;">
      <div style="display:grid;grid-template-columns:repeat(auto-fit, minmax(220px, 1fr));gap:0.75rem;">
        <div>
          <div style="font-size:0.72rem;color:var(--text-muted);text-transform:uppercase;font-weight:700;">Current Active URL</div>
          <div style="font-weight:800;font-size:0.92rem;margin-top:0.2rem;color:var(--primary);">${window.location.origin}</div>
        </div>
        <div>
          <div style="font-size:0.72rem;color:var(--text-muted);text-transform:uppercase;font-weight:700;">Configured Canonical Domain</div>
          <div style="font-weight:800;font-size:0.92rem;margin-top:0.2rem;">${dom.canonicalHost ? `https://${dom.canonicalHost}` : 'Not Locked Yet (Any Host)'}</div>
        </div>
        <div>
          <div style="font-size:0.72rem;color:var(--text-muted);text-transform:uppercase;font-weight:700;">Healthcheck Endpoint</div>
          <div style="font-weight:700;font-size:0.85rem;margin-top:0.2rem;"><code>/api/health</code> (HTTPS SSL Ready)</div>
        </div>
      </div>
    </div>

    <div class="content-card" style="padding:1rem;background:var(--bg-subtle);">
      <h4 style="margin:0 0 0.5rem 0;font-size:0.9rem;">DNS &amp; HTTPS Setup for Custom Domain (e.g. ${previewDomain})</h4>
      <table class="data-table" style="font-size:0.76rem;margin-bottom:0.85rem;">
        <thead>
          <tr><th>Record Type</th><th>Host / Name</th><th>Target / Value</th><th>Use Case</th></tr>
        </thead>
        <tbody>
          <tr>
            <td><strong>CNAME</strong></td>
            <td><code>portal</code> (or <code>www</code>)</td>
            <td><code>amitus-infra.onrender.com</code></td>
            <td>Recommended subdomain (e.g. <code>portal.amitusinfra.com</code>)</td>
          </tr>
          <tr>
            <td><strong>A</strong></td>
            <td><code>@</code> (Root)</td>
            <td><code>216.24.57.1</code></td>
            <td>Root domain (<code>amitusinfra.com</code>)</td>
          </tr>
        </tbody>
      </table>
      <div style="font-size:0.78rem;line-height:1.55;color:var(--text-muted);">
        <strong>Steps:</strong> 1) Add domain in Render Dashboard → <strong>Settings → Custom Domains</strong>. 2) Add the DNS record above in GoDaddy / Namecheap / Cloudflare (turn Cloudflare proxy off or use SSL Full Strict). 3) Once Render issues free Let's Encrypt HTTPS, optionally set <code>PORTAL_ORIGIN=https://${previewDomain}</code> and <code>CANONICAL_HOST=${previewDomain}</code> in Render Env. Also add the custom domain to Google Cloud Console Authorized Origins if using Google Sign-In.
      </div>
    </div>
  `;
}

async function createManualBackupSnapshot() {
  try {
    const res = await apiFetch('/api/backups/create', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ label: 'manual' })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Backup creation failed');
    showToast(data.message || 'Backup snapshot created!', 'success');
    await refreshSystemCloudModal();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function downloadLiveBackupJson() {
  try {
    const res = await apiFetch('/api/backup');
    if (!res.ok) throw new Error('Failed to export backup');
    const blob = await res.blob();
    const downloadUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = downloadUrl;
    a.download = `amitus_construction_backup_${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(downloadUrl);
    showToast('Downloaded full database JSON backup!', 'success');
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function downloadSnapshotFile(filename) {
  try {
    const res = await apiFetch(`/api/backups/download/${encodeURIComponent(filename)}`);
    if (!res.ok) throw new Error('Failed to download snapshot');
    const blob = await res.blob();
    const downloadUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = downloadUrl;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(downloadUrl);
    showToast(`Downloaded ${filename}`, 'success');
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function restoreFromSnapshot(filename) {
  if (!confirm(`Restore database to snapshot "${filename}"? A pre-restore safety snapshot of current data will be saved automatically first.`)) return;
  try {
    const res = await apiFetch('/api/backups/restore', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ snapshotFilename: filename })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Restore failed');
    showToast(data.message || 'Database restored!', 'success');
    await loadData();
    await refreshSystemCloudModal();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function handleRestoreFileUpload(inputEl) {
  const file = inputEl?.files?.[0];
  if (!file) return;
  try {
    const text = await file.text();
    const parsed = JSON.parse(text);
    if (!confirm(`Restore database from uploaded file "${file.name}"? A pre-restore safety backup will be kept automatically.`)) {
      inputEl.value = '';
      return;
    }
    const res = await apiFetch('/api/backups/restore', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ data: parsed })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Restore failed');
    showToast(data.message || 'Database restored from file!', 'success');
    inputEl.value = '';
    await loadData();
    await refreshSystemCloudModal();
  } catch (err) {
    inputEl.value = '';
    showToast(err.message || 'Invalid JSON backup file', 'error');
  }
}

async function deleteSnapshotFile(filename) {
  if (!confirm(`Delete backup snapshot "${filename}"?`)) return;
  try {
    const res = await apiFetch(`/api/backups/${encodeURIComponent(filename)}`, { method: 'DELETE' });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Delete failed');
    showToast('Snapshot deleted', 'info');
    await refreshSystemCloudModal();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function triggerCloudSyncNow() {
  try {
    const res = await apiFetch('/api/system/cloud-sync', { method: 'POST' });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Cloud sync not configured');
    showToast('Synced live database & sessions to Supabase Cloud PostgreSQL!', 'success');
    await refreshSystemCloudModal();
  } catch (err) {
    showToast(err.message, 'warning');
  }
}

function copyHealthPingUrl(healthUrl) {
  navigator.clipboard.writeText(healthUrl).then(() => {
    showToast('Healthcheck URL copied for UptimeRobot!', 'success');
  }).catch(() => {
    showToast('Could not copy automatically — please copy the URL shown above.', 'warning');
  });
}

async function testHealthPingNow() {
  const started = performance.now();
  try {
    const res = await fetch('/api/health?deep=1', { cache: 'no-store' });
    const data = await res.json();
    const latencyMs = Math.max(1, Math.round(performance.now() - started));
    cachedHealthPingResult = {
      ok: res.ok && data.status === 'ok',
      latencyMs,
      uptimeSeconds: data.uptimeSeconds,
      supabaseKeepAlive: data.supabaseKeepAlive || null
    };
    renderSystemCloudModalBody();
    showToast(`Healthcheck OK (${latencyMs} ms)`, 'success');
  } catch (err) {
    cachedHealthPingResult = {
      ok: false,
      latencyMs: Math.round(performance.now() - started),
      uptimeSeconds: 0,
      supabaseKeepAlive: { configured: false, error: err.message }
    };
    renderSystemCloudModalBody();
    showToast('Healthcheck failed: ' + err.message, 'error');
  }
}
