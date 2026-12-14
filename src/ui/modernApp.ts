import { ACHIEVEMENTS, ACHIEVEMENT_MAP } from '../data/achievements';
import { CITIES, CITY_MAP } from '../data/cities';
import { TENDER_TEMPLATES } from '../data/competition';
import {
  DRIVER_CERTS,
  DRIVER_CERT_MAP,
  ECONOMY,
  GARAGE_LEVELS,
  INSURANCE_TIERS,
  LOAN_PACKAGES,
  LOAN_PACKAGE_MAP,
  TRAILER_REQUIRED_CERT,
} from '../data/economy';
import { TRAILER_MODELS, TRAILER_MODEL_MAP, TRUCK_MODELS, TRUCK_MODEL_MAP } from '../data/fleet';
import { t } from '../i18n';
import {
  getDriverColor,
  TurkeyMapRenderer,
  type EditorMode,
  type MapTheme,
  type NodeAddDelSub,
  type RoadAddDelSub,
} from '../render/mapRenderer';
import type { RoadClass } from '../data/roads';
import {
  deserializeState,
  listSaveSlots,
  loadFromSlot,
  saveToSlot,
  serializeState,
  type SaveSlotMeta,
} from '../save/storage';
import {
  acceptContract,
  assignDriver,
  attachTrailer,
  buildBranchWorkshop,
  buyLifeAsset,
  buyTrailer,
  buyTruck,
  canDriverTakeTripHours,
  computeRepairCost,
  computeTrailerResaleValue,
  computeTruckResaleValue,
  detachTrailer,
  dispatchCargoJob,
  dispatchContractTrip,
  dispatchDeadhead,
  dispatchTenderTrip,
  dispatchTractorOnlyJob,
  enableLifeMode,
  enterTender,
  estimateMaxDeliveryHours,
  fireBranchManager,
  fireBranchMechanic,
  fireDriver,
  foundCompany,
  getBranchCapacity,
  getBranchTruckCount,
  getDriverStatusInfo,
  getJobAcceptWarnings,
  getWeekdayName,
  hireBranchManager,
  hireBranchMechanic,
  hireDriver,
  LIFE_ASSET_CATALOG,
  marryPartner,
  meetPartner,
  openBranch,
  payOverdueLoanInstallment,
  repairTrailer,
  repairTruck,
  repayLoanEarly,
  sellBranch,
  sellLifeAsset,
  sellTrailer,
  sellTruck,
  setBranchMaintenancePreference,
  setBranchManagerMode,
  setBranchManagePlayerDriver,
  setBranchRoutePreference,
  setGlobalMaintenancePreference,
  setInsuranceTier,
  spendQualityTime,
  startFreelanceJob,
  takeLoan,
  takeManualWeeklyLeave,
  trainDriver,
  transferDriver,
  unassignDriver,
  upgradeBranchGarage,
} from '../sim/actions';
import { computeForecast, computeLiveAlerts, computeMarketShare } from '../sim/analytics';
import { createInitialState, getTripSegmentState, runBranchManagers, stepSimulation } from '../sim/engine';
import {
  MANAGER_BONUS_LABELS,
  refreshDriverMarket,
  refreshManagerMarket,
  refreshMechanicMarket,
  xpForNextDriverLevel,
  xpForNextManagerLevel,
} from '../sim/market';
import { findRoute } from '../sim/routing';
import type {
  ActiveTrip,
  AutoSaveFrequency,
  DriverCert,
  GameMode,
  GameState,
  GarageLevel,
  InsuranceTier,
  LifeGender,
  LoanPackageId,
  MaintenancePreference,
  ManagerMode,
  RoutePreference,
  SpeedMultiplier,
  TrailerType,
} from '../sim/types';
import { renderBalanceChart, renderRevenueExpenseChart } from './charts';
import { sound } from './sound';

type NavSection = 'map' | 'ben' | 'jobs' | 'fleet' | 'company' | 'menu';
type JobsSubTab = 'spot' | 'contracts' | 'tenders';
type FleetSubTab = 'trips' | 'drivers' | 'trucks' | 'trailers' | 'service' | 'shop';
type CompanySubTab = 'branches' | 'overview' | 'bank' | 'market';
type MenuSubTab = 'profile' | 'alerts' | 'achievements' | 'saves' | 'settings' | 'guide';
type JobFilterMode = 'all' | 'freelance' | 'tractor_only' | 'full_fleet';
type JobSortKey = 'reward' | 'distance' | 'rate';
type SortDir = 'desc' | 'asc';

export function mountModernApp(root: HTMLElement): void {
  type AppTheme = 'night_highway' | 'emerald_copper' | 'crimson_slate' | 'dark' | 'light';
  const APP_THEMES: ReadonlyArray<{ id: AppTheme; label: string; icon: string; metaColor: string; mapTheme: MapTheme }> = [
    { id: 'night_highway', label: 'Gece Otoyolu', icon: '🌙', metaColor: '#090f1d', mapTheme: 'dark' },
    { id: 'emerald_copper', label: 'Zümrüt & Bakır', icon: '🌿', metaColor: '#0b3d2e', mapTheme: 'light' },
    { id: 'crimson_slate', label: 'Kızıl Kargo', icon: '🔴', metaColor: '#18181b', mapTheme: 'light' },
    { id: 'light', label: 'Klasik Açık', icon: '☀️', metaColor: '#e2e8f0', mapTheme: 'light' },
    { id: 'dark', label: 'Klasik Koyu', icon: '🌑', metaColor: '#0f172a', mapTheme: 'dark' },
  ];
  function getThemeDef(id: string) {
    return APP_THEMES.find((t) => t.id === id) ?? APP_THEMES[0];
  }

  const savedTheme = localStorage.getItem('al_theme') ?? 'night_highway';
  let theme: AppTheme = getThemeDef(savedTheme).id;
  document.documentElement.dataset.theme = theme;

  let state: GameState = createInitialState(2026);
  let activeNav: NavSection = 'map';
  let jobsSubTab: JobsSubTab = 'spot';
  let fleetSubTab: FleetSubTab = 'trips';
  let companySubTab: CompanySubTab = 'branches';
  let menuSubTab: MenuSubTab = 'profile';
  let profileSubTab: 'info' | 'life' = 'info';
  let selectedCompanyLogo = '🚛';
  let expandedDriverId: string | null = null;
  const expandedHistoryDriverIds = new Set<string>();
  let selectedWelcomeMode: GameMode = 'realistic';
  let guideTabIndex = 0;

  const HOW_TO_PLAY_TABS: Array<{ title: string; body: string }> = [
    {
      title: '1. Başlangıç & Kariyer',
      body: `<p><strong>Serbest Şoförlük:</strong> Oyuna araçsız serbest şoför olarak başlarsın. Başka firmaların araçlarıyla yük taşıyarak sermaye ve itibar kazan.</p>
             <p><strong>Şirket Kuruluşu:</strong> Yeterli nakde ulaşınca <strong>Şirket</strong> sekmesinden şirket adını ve logosunu seçerek Ana Merkezini (HQ) kur, ilk 2. el veya sıfır çekicini ve dorseni alarak filonu büyüt.</p>
             <p><strong>Oyun Modları:</strong> <em>Kolay Mod</em> (250K ₺, kaza/arıza/geçit kapanması ve mola yok), <em>Normal Mod</em> (150K ₺, kaza/arıza ve 4.5/9 saat günlük mola var), <em>Zor / Gerçekçi Mod</em> (56 saat haftalık / 90 saat iki haftalık AETR ve 24 saat hafta tatili) veya <em>Test Modu</em> (100M ₺) seçebilirsin.</p>`,
    },
    {
      title: '2. İşler, Kontrat & İhale',
      body: `<p><strong>Spot İşler:</strong> Her ilanda ürün, tonaj, mesafe, süre, maksimum teslim süresi (gecikmede saatlik %1 ceza), çekici/tam filo yakıt masrafı ve ₺/km oranı yer alır. Dorse filtresiyle istediğin yüke hemen ulaşabilirsin.</p>
             <p><strong>Kontratlar & İhaleler:</strong> Düzenli firma kontratları ve büyük devlet/sanayi ihaleleri çok seferli olup yüksek tamamlama primi ve itibar kazandırır; süresi dolarsa ceza ve itibar kaybı olur.</p>`,
    },
    {
      title: '3. Filo, Bakım & Tamirhane',
      body: `<p><strong>Kondisyon & Satış:</strong> Her çekici ve dorse <code>#1, #2...</code> şeklinde numaralanır ve %0–100 kondisyona sahiptir. Boştaki araçları kondisyonlarına göre 2. el piyasasında satabilirsin.</p>
             <p><strong>Tamirhane & Makine Ustası:</strong> Sv.3 şubeye <strong>12.000.000 ₺</strong>'ye özel tamirhane kurabilirsin. Dış serviste 100 birim olan bakım kendi tamirhanemizde <strong>20 birim (%80 ucuz)</strong> taban maliyet + Makine Ustası yetenek indirimiyle yapılır.</p>`,
    },
    {
      title: '4. Şubeler & Müdür Otomasyonu',
      body: `<p><strong>Garaj Seviyeleri:</strong> Sv.2 şubelerde <strong>%10 Bakım & Yakıt İndirimi</strong> ve Şube Müdürü açılır; Sv.3 (Lojistik Üssü) şubelerde <strong>%20 İndirim</strong> ve <strong>+%12 Hub Gelir Bonusu</strong> aktif olur.</p>
             <p><strong>Müdür Yapay Zekâsı:</strong> Müdür aday ilanından farklı bonuslu müdürler işe alabilir, Çalışma Modu, Rota Önceliği (Otoyol / Dengeli / Ekonomik) ve Bakım Tercihini belirleyebilirsin.</p>`,
    },
    {
      title: '5. Finans, Kredi, Hayat & Mevzuat',
      body: `<p><strong>Sürüş Mevzuatı (AETR / Madde 98):</strong> 4,5 saat kesintisiz sürüşte <strong>45 dk</strong> mola, günlük maks <strong>9 saat</strong> sürüşte <strong>9 saat</strong> dinlenme gerekir (Normal modda sadece günlük mola işler). Zor modda takvim haftası (Pzt–Paz) maks <strong>56 saat</strong>, iki haftalık toplam maks <strong>90 saat</strong> ve 6 sürüş günü sonrası <strong>24 saat</strong> hafta tatili uygulanır (şehirde 24 saat beklemek de izin sayılır).</p>
             <p><strong>Hayat Modu & Krediler:</strong> <strong>Ben → ❤️ Hayat</strong> sekmesinden kişisel giderlerini, %90+ ilişkide evliliği ve ev/araba/arsa/hisse yatırımlarını yönetebilirsin. İşten çıkarmalarda <strong>1 yıllık maaş</strong> tazminat ödenir.</p>`,
    },
  ];
  let jobFilter: JobFilterMode = 'all';
  let trailerFilter: TrailerType | 'all' = 'all';
  let jobSortKey: JobSortKey = 'reward';
  let jobSortDir: SortDir = 'desc';
  let selectedCityId: string = state.drivers['player'].cityId;
  let deliveryBranchId = '';
  let lastNonZeroSpeed: SpeedMultiplier = 1;
  let saveSlots: SaveSlotMeta[] = [];
  let lastAutoSaveMarker = 0;
  let autoSaveIndex = 0;
  let isPointerDownInSheet = false;
  let busDestCityId = 'ankara';
  let deferredInstallPrompt: { prompt: () => Promise<void> } | null = null;
  let contextTarget: { type: 'city'; cityId: string } | { type: 'trip'; tripId: string } | null = null;
  let followTripId: string | null = null;

  root.innerHTML = `
    <div class="modern-shell">
      <div id="map-stage" class="map-stage">
        <div id="map-root" style="width:100%; height:100%;"></div>
      </div>

      <header class="hud-top">
        <div class="hud-bar">
          <div class="hud-row">
            <div class="hud-identity">
              <span class="hud-live-dot"></span>
              <span id="hud-company" class="hud-title">Serbest Şoför</span>
            </div>
            <span id="hud-date" class="hud-date"></span>
          </div>
          <div class="hud-speed-strip">
            <div id="hud-money-wrap"></div>
            <div id="speed-pills" class="speed-pills"></div>
          </div>
        </div>
        <div style="display:flex;justify-content:flex-end;align-items:center;gap:6px;pointer-events:auto;">
          <button id="hud-trips-pill" class="hud-trip-pill" style="display:none;"></button>
          <div id="hud-chips" class="hud-chips"></div>
        </div>
        <div id="critical-pill" class="critical-pill hidden"></div>
      </header>

      <div class="map-controls">
        <button id="zoom-in" class="map-ctrl-btn" title="Yakınlaştır">+</button>
        <button id="zoom-out" class="map-ctrl-btn" title="Uzaklaştır">−</button>
        <button id="zoom-fit" class="map-ctrl-btn" title="Türkiye'yi Ortala">🗺️</button>
        <button id="center-player" class="map-ctrl-btn" title="Şoförü Ortala">🎯</button>
        <button id="focus-player" class="map-ctrl-btn" title="Ben Kartını Aç">👤</button>
      </div>

      <div id="map-legend" class="map-legend collapsed">
        <div id="legend-toggle" class="row" style="cursor:pointer; gap:10px;">
          <strong style="color:var(--text-main);">🗺️ Gösterge</strong>
        </div>
        <div class="legend-body" style="margin-top:6px; line-height:1.5;">
          <div>★ Merkez • S1-S3 Şube • Oto Müdür</div>
          <div>👤 Ana Şoför • 👷 İşçi</div>
          <div><span style="color:#22c55e;">━</span> Otoyol (Ücretli) • <span style="color:#ef4444;">━</span> 2 Şeritli • <span style="color:#64748b;">━</span> Tek Şeritli</div>
          <div>! Ön Uyarı • ❄ Kar/Tipi • ✕ Kapalı</div>
        </div>
      </div>

      <div id="context-card" class="context-card" aria-hidden="true"></div>
      <div id="editor-dock" class="editor-dock" aria-hidden="true"></div>
      <div id="confirm-overlay" class="confirm-overlay" aria-hidden="true"></div>

      <div id="sheet-backdrop" class="sheet-backdrop"></div>
      <section id="sheet-drawer" class="sheet-drawer" aria-hidden="true">
        <div class="sheet-header">
          <span id="sheet-title" class="sheet-title">İşler</span>
          <button id="sheet-close" class="sheet-close-btn">✕</button>
        </div>
        <div id="sheet-body" class="sheet-body"></div>
      </section>

      <nav id="bottom-nav" class="bottom-nav">
        <button class="nav-item" data-nav="ben">
          <span class="nav-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg></span>
          <span>Ben</span>
        </button>
        <button class="nav-item" data-nav="jobs">
          <span class="nav-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><polyline points="3.27 6.96 12 12.01 20.73 6.96"/><line x1="12" y1="22.08" x2="12" y2="12"/></svg></span>
          <span>İşler</span>
        </button>
        <button class="nav-item" data-nav="fleet" id="nav-fleet-btn">
          <span class="nav-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="1" y="3" width="15" height="13" rx="1"/><polygon points="16 8 20 8 23 11 23 16 16 16 16 8"/><circle cx="5.5" cy="18.5" r="2.5"/><circle cx="18.5" cy="18.5" r="2.5"/></svg></span>
          <span>Filo</span>
        </button>
        <button class="nav-item" data-nav="company">
          <span class="nav-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="2" width="16" height="20" rx="2"/><line x1="9" y1="6" x2="9" y2="6.01"/><line x1="15" y1="6" x2="15" y2="6.01"/><line x1="9" y1="10" x2="9" y2="10.01"/><line x1="15" y1="10" x2="15" y2="10.01"/><line x1="9" y1="14" x2="9" y2="14.01"/><line x1="15" y1="14" x2="15" y2="14.01"/><path d="M9 22v-4h6v4"/></svg></span>
          <span>Şirket</span>
        </button>
        <button class="nav-item" data-nav="menu" id="nav-menu-btn">
          <span class="nav-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="4" y1="6" x2="20" y2="6"/><line x1="4" y1="12" x2="20" y2="12"/><line x1="4" y1="18" x2="20" y2="18"/></svg></span>
          <span>Menü</span>
        </button>
      </nav>

      <div id="toast" class="toast"></div>
      <input id="import-file" type="file" accept=".json" style="display:none;" />
      <input id="editor-import-file" type="file" accept=".json" style="display:none;" />
    </div>
  `;

  const hudCompany = document.getElementById('hud-company')!;
  const hudDate = document.getElementById('hud-date')!;
  const hudMoneyWrap = document.getElementById('hud-money-wrap')!;
  const hudChips = document.getElementById('hud-chips')!;
  const speedPills = document.getElementById('speed-pills')!;
  const hudTripsPill = document.getElementById('hud-trips-pill') as HTMLButtonElement;
  const criticalPill = document.getElementById('critical-pill')!;
  const sheetBackdrop = document.getElementById('sheet-backdrop')!;
  const sheetDrawer = document.getElementById('sheet-drawer')!;
  const sheetTitle = document.getElementById('sheet-title')!;
  const sheetBody = document.getElementById('sheet-body')!;
  const contextCard = document.getElementById('context-card')!;
  const editorDock = document.getElementById('editor-dock')!;
  const confirmOverlay = document.getElementById('confirm-overlay')!;
  const modernShell = root.querySelector('.modern-shell')!;
  let pendingConfirmAction: ((pref: RoutePreference) => void) | null = null;
  let pendingConfirmOpts: {
    title: string;
    route: string;
    details: string;
    rewardText: string;
    originCityId: string;
    destCityId: string;
    truckMaxSpeedKmh?: number;
    fuelCostPerKm?: number;
  } | null = null;
  let selectedDispatchPref: RoutePreference = 'fastest';
  let editorOpen = false;
  let editorMode: EditorMode = 'edit_road';
  let editorRoadSub: RoadAddDelSub = 'add';
  let editorNodeSub: NodeAddDelSub = 'add_city';
  let editorAddClass: RoadClass = 'divided';

  function estimateCargoWeightTons(
    trailerType: TrailerType | null,
    cargoName: string,
    distanceKm: number
  ): number {
    if (!trailerType) return 0;
    const ranges: Record<TrailerType, [number, number]> = {
      curtainsider: [16, 24],
      reefer: [15, 22],
      tipper: [23, 28],
      tanker: [21, 26],
      lowbed: [28, 42],
    };
    const [min, max] = ranges[trailerType] ?? [16, 24];
    let hash = Math.round(distanceKm);
    for (let i = 0; i < cargoName.length; i += 1) {
      hash = (hash * 31 + cargoName.charCodeAt(i)) % 997;
    }
    return min + (hash % (max - min + 1));
  }

  function closeConfirmModal(): void {
    pendingConfirmAction = null;
    pendingConfirmOpts = null;
    confirmOverlay.classList.remove('open');
    confirmOverlay.setAttribute('aria-hidden', 'true');
  }

  function renderConfirmModal(): void {
    if (!pendingConfirmOpts) return;
    const opts = pendingConfirmOpts;
    const previewRoute = findRoute(opts.originCityId, opts.destCityId, undefined, {
      preference: selectedDispatchPref,
      truckMaxSpeedKmh: opts.truckMaxSpeedKmh,
      fuelCostPerKm: opts.fuelCostPerKm,
      roadEvents: state.roadEvents,
    });
    const routeStatsHtml = previewRoute
      ? `<div class="muted" style="margin-top:4px;">
          📏 ${previewRoute.totalDistanceKm} km • 🕒 ~${Math.max(1, Math.ceil(previewRoute.estimatedHours))} oyun saati • 💳 HGS: ${previewRoute.estimatedTollCost > 0 ? `${previewRoute.estimatedTollCost.toLocaleString('tr-TR')} ₺` : 'Ücretsiz'}
        </div>`
      : '';

    confirmOverlay.innerHTML = `
      <div class="confirm-modal" role="dialog" aria-modal="true">
        <div class="row">
          <strong style="font-size:15px;">${opts.title}</strong>
          <button class="sheet-close-btn" style="min-height:30px; padding:3px 9px;" data-confirm-cancel="1">✕</button>
        </div>
        <div class="card">
          <strong class="card-title">${opts.route}</strong>
          <div class="muted">${opts.details}</div>
          ${routeStatsHtml}
          <strong style="color:var(--accent); font-size:14px;">${opts.rewardText}</strong>
        </div>
        <div class="filter-row">
          <button class="filter-btn ${selectedDispatchPref === 'fastest' ? 'active' : ''}" style="flex:1;" data-confirm-pref="fastest">🟢 Otoyol Tercih Et (Hızlı)</button>
          <button class="filter-btn ${selectedDispatchPref === 'economic' ? 'active' : ''}" style="flex:1;" data-confirm-pref="economic">🔴 Ekonomik / Ücretsiz</button>
        </div>
        <div class="confirm-actions">
          <button class="btn" data-confirm-cancel="1">İptal</button>
          <button class="btn primary" data-confirm-ok="1">✅ Seferi Başlat</button>
        </div>
      </div>
    `;
  }

  function askDispatchConfirm(opts: {
    title: string;
    route: string;
    details: string;
    rewardText: string;
    originCityId: string;
    destCityId: string;
    truckMaxSpeedKmh?: number;
    fuelCostPerKm?: number;
    onConfirm: (pref: RoutePreference) => void;
  }): void {
    pendingConfirmAction = opts.onConfirm;
    pendingConfirmOpts = opts;
    selectedDispatchPref = 'fastest';
    renderConfirmModal();
    confirmOverlay.classList.add('open');
    confirmOverlay.setAttribute('aria-hidden', 'false');
  }
  const bottomNav = document.getElementById('bottom-nav')!;
  const navFleetBtn = document.getElementById('nav-fleet-btn')!;
  const navMenuBtn = document.getElementById('nav-menu-btn')!;
  const toastEl = document.getElementById('toast')!;
  const importInput = document.getElementById('import-file') as HTMLInputElement;
  const editorImportInput = document.getElementById('editor-import-file') as HTMLInputElement;

  let toastTimer: number | undefined;
  function showToast(msg: string, durationMs = 2400): void {
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => toastEl.classList.remove('show'), durationMs);
  }

  function applyTheme(next: AppTheme, announce = true): void {
    theme = next;
    const def = getThemeDef(theme);
    document.documentElement.dataset.theme = theme;
    localStorage.setItem('al_theme', theme);
    mapRenderer.setTheme(def.mapTheme);
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) metaTheme.setAttribute('content', def.metaColor);
    sound.playClick();
    renderHud();
    if (activeNav !== 'map') renderSheet();
    if (announce) showToast(`${def.icon} Tema: ${def.label}`);
  }

  function toggleTheme(): void {
    const cycle: AppTheme[] = ['night_highway', 'emerald_copper', 'crimson_slate'];
    const idx = cycle.indexOf(theme);
    const next = cycle[(idx + 1) % cycle.length];
    applyTheme(next, true);
  }

  function closeContextCard(): void {
    contextTarget = null;
    followTripId = null;
    mapRenderer.setFollowTrip(null);
    contextCard.classList.remove('open');
    contextCard.setAttribute('aria-hidden', 'true');
    modernShell.classList.remove('has-context');
  }

  function renderContextCard(): void {
    if (!contextTarget || activeNav !== 'map') {
      contextCard.classList.remove('open');
      contextCard.setAttribute('aria-hidden', 'true');
      modernShell.classList.remove('has-context');
      return;
    }

    if (contextTarget.type === 'trip') {
      const tr = state.activeTrips[contextTarget.tripId];
      if (!tr) {
        closeContextCard();
        return;
      }
      const pct = Math.min(100, Math.round((tr.traveledKm / tr.totalDistanceKm) * 100));
      const remKm = Math.max(0, Math.round(tr.totalDistanceKm - tr.traveledKm));
      const etaHours = Math.max(1, Math.ceil(remKm / Math.max(tr.avgSpeedKmh, 20)));
      const totalEtaHours = Math.max(1, Math.ceil(tr.totalDistanceKm / Math.max(tr.avgSpeedKmh, 20)));
      const drv = state.drivers[tr.driverId];
      const trk = tr.truckId ? state.trucks[tr.truckId] : null;
      const isFollowing = followTripId === tr.id;
      const isLoading = tr.loadingHoursRemaining > 0;
      const isResting = Boolean(drv && drv.restHoursRemaining > 0 && tr.kind !== 'driver_transfer');
      const hoursToBreak = Math.max(0, ECONOMY.tachographMaxDriveHours - (drv?.driveHoursSinceRest ?? 0));
      const liveSeg = getTripSegmentState(state, tr);
      const currentSpeedKmh = isLoading || isResting ? 0 : Math.round(liveSeg.speedKmh);
      const driverStatusText = isLoading
        ? `📦 Yükleniyor (${tr.loadingHoursRemaining.toFixed(1)}s)`
        : isResting
          ? `😴 Mola (${Math.ceil(drv!.restHoursRemaining)}s)`
          : tr.kind === 'driver_transfer'
            ? '🚌 Yolculukta'
            : `🟢 Sürüşte (Molaya ${hoursToBreak.toFixed(1)}s)`;
      const weightTons =
        tr.kind === 'deadhead' || tr.kind === 'driver_transfer'
          ? 0
          : estimateCargoWeightTons(tr.trailerType, tr.cargoName, tr.totalDistanceKm);

      contextCard.innerHTML = `
        <div class="row">
          <span class="trip-badge">${getTripKindLabel(tr)}</span>
          <div class="row" style="gap:6px;">
            <strong style="font-size:12.5px;">%${pct} • ${remKm} km</strong>
            <button class="sheet-close-btn" style="min-height:30px; padding:3px 9px;" data-ctx-close="1">✕</button>
          </div>
        </div>
        <div class="row">
          <strong class="card-title">${CITY_MAP[tr.originCityId]?.name} → ${CITY_MAP[tr.destCityId]?.name}</strong>
          ${tr.reward > 0 ? `<strong style="color:var(--accent); font-size:13.5px;">${tr.reward.toLocaleString('tr-TR')} ₺</strong>` : ''}
        </div>
        <div class="muted">
          ${tr.cargoName} • 👤 ${drv?.name ?? '-'}${trk ? ` • ${TRUCK_MODEL_MAP[trk.modelId]?.name ?? trk.modelId}` : ''}
        </div>
        <div class="trip-meta-grid">
          <div class="trip-meta-item">
            <span class="trip-meta-label">Yük Ağırlığı</span>
            <span class="trip-meta-val">${weightTons > 0 ? `${weightTons} ton` : 'Boş / Yolcu'}</span>
          </div>
          <div class="trip-meta-item">
            <span class="trip-meta-label">Seyahat Süresi (Oyun)</span>
            <span class="trip-meta-val">🕒 Kalan ~${etaHours}s / ${totalEtaHours}s</span>
          </div>
          <div class="trip-meta-item">
            <span class="trip-meta-label">Tır Hızı</span>
            <span class="trip-meta-val">${currentSpeedKmh} km/s</span>
          </div>
          <div class="trip-meta-item">
            <span class="trip-meta-label">Şoför Durumu</span>
            <span class="trip-meta-val">${driverStatusText}</span>
          </div>
        </div>
        <div class="progress-track"><div class="progress-fill" style="width:${pct}%"></div></div>
        <div class="context-actions">
          <button class="btn ${isFollowing ? 'primary' : ''}" data-ctx-follow="${tr.id}">${isFollowing ? '🎯 Takip Ediliyor' : '🎯 Takip Et'}</button>
          <button class="btn" data-ctx-trips="1">🛣️ Tüm Seferler</button>
        </div>
      `;
    } else {
      const cityId = contextTarget.cityId;
      const city = CITY_MAP[cityId];
      if (!city) {
        closeContextCard();
        return;
      }
      const branch = state.branches[cityId];
      const jobsCount = Object.values(state.marketJobs).filter((j) => j.originCityId === cityId).length;
      const idleTrucks = Object.values(state.trucks).filter((t) => t.cityId === cityId && !t.activeTripId).length;
      const freeBusDrivers = Object.values(state.drivers).filter(
        (d) => !d.activeTripId && !d.assignedTruckId && d.cityId !== cityId
      );
      const readyAwayTrucks = Object.values(state.trucks).filter(
        (t) => !t.activeTripId && Boolean(t.driverId) && t.cityId !== cityId
      );
      const branchText = branch
        ? `${branch.isHq ? '★ Ana Merkez' : '🏢 Şube'} Sv.${branch.garageLevel}${branch.managerId ? ' (Oto Müdür)' : ''}`
        : 'Şube Yok';

      contextCard.innerHTML = `
        <div class="row">
          <div>
            <strong class="card-title">📍 ${city.name}</strong>
            <div class="muted">${branchText}</div>
          </div>
          <button class="sheet-close-btn" style="min-height:30px; padding:3px 9px;" data-ctx-close="1">✕</button>
        </div>
        <div class="row" style="font-size:12.5px;">
          <span>📦 <strong>${jobsCount}</strong> Uygun İlan</span>
          <span>🚛 <strong>${idleTrucks}</strong> Boş Çekici</span>
          ${city.isBorder ? '<span class="badge warn">Sınır Kapısı</span>' : ''}
        </div>
        <div class="context-actions">
          <button class="btn primary" data-ctx-jobs="${cityId}">📦 Yükleri Gör (${jobsCount})</button>
          ${
            freeBusDrivers.length > 0
              ? `<button class="btn" data-ctx-bus-pick="${cityId}">🚌 Otobüs ile Git</button>`
              : ''
          }
          ${
            readyAwayTrucks.length > 0
              ? `<button class="btn" data-ctx-send-driver="${cityId}">🚛 Şoför Gönder</button>`
              : ''
          }
          ${
            state.companyName && !branch
              ? `<button class="btn" data-ctx-branch="${cityId}" ${state.money < ECONOMY.branchOpenCost ? 'disabled' : ''}>🏢 Şube Aç</button>`
              : ''
          }
        </div>
      `;
    }

    contextCard.classList.add('open');
    contextCard.setAttribute('aria-hidden', 'false');
    modernShell.classList.add('has-context');
  }

  function openSection(section: NavSection, allowToggle = false): void {
    if (allowToggle && section !== 'map' && activeNav === section) {
      activeNav = 'map';
    } else {
      activeNav = section;
    }
    bottomNav.querySelectorAll<HTMLButtonElement>('.nav-item').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.nav === activeNav);
    });

    const isSheetOpen = activeNav !== 'map';
    sheetDrawer.classList.toggle('open', isSheetOpen);
    sheetBackdrop.classList.toggle('open', isSheetOpen);
    sheetDrawer.setAttribute('aria-hidden', isSheetOpen ? 'false' : 'true');

    if (isSheetOpen) {
      contextCard.classList.remove('open');
      modernShell.classList.remove('has-context');
      renderSheet();
    } else if (contextTarget) {
      renderContextCard();
    }
  }

  const mapRenderer = new TurkeyMapRenderer(document.getElementById('map-root')!, (cityId) => {
    selectedCityId = cityId;
    followTripId = null;
    mapRenderer.setFollowTrip(null);
    if (activeNav !== 'map') {
      renderSheet();
      showToast(`${CITY_MAP[cityId]?.name ?? cityId} seçildi`);
    } else {
      contextTarget = { type: 'city', cityId };
      sound.playClick();
      renderContextCard();
    }
  });
  mapRenderer.setOnTripSelect((tripId) => {
    contextTarget = { type: 'trip', tripId };
    sound.playClick();
    if (activeNav !== 'map') openSection('map');
    else renderContextCard();
  });
  mapRenderer.setOnEditorChange((msg) => {
    if (msg) showToast(msg);
    if (editorOpen) renderEditorDock();
  });
  mapRenderer.setTheme(getThemeDef(theme).mapTheme);
  mapRenderer.setSelectedCity(selectedCityId);

  function toggleMapEditor(open: boolean): void {
    editorOpen = open;
    modernShell.classList.toggle('editor-active', open);
    editorDock.classList.toggle('open', open);
    editorDock.setAttribute('aria-hidden', open ? 'false' : 'true');
    if (open) {
      closeContextCard();
      openSection('map');
      mapRenderer.setEditorMode(editorMode);
      mapRenderer.setEditorRoadSub(editorRoadSub);
      mapRenderer.setEditorNodeSub(editorNodeSub);
      mapRenderer.setEditorRoadClass(editorAddClass);
      renderEditorDock();
      showToast('🛠️ Harita Editörü açıldı');
    } else {
      mapRenderer.setEditorMode(null);
      showToast('Harita Editörü kapatıldı');
    }
  }

  function renderEditorDock(): void {
    if (!editorOpen) return;
    const stats = mapRenderer.getEditorStats();
    const selRoad = mapRenderer.getSelectedEditorRoad();
    const selCity = mapRenderer.getSelectedEditorCity();

    let subHtml = '';
    if (editorMode === 'edit_node') {
      if (selCity) {
        subHtml = `
          <div class="editor-subrow">
            <input id="ed-city-name" class="editor-input" style="flex:1; min-width:110px;" value="${selCity.name.replace(/"/g, '&quot;')}" placeholder="Ad" />
            <input id="ed-city-elev" class="editor-input" type="number" min="0" max="4000" style="width:74px;" value="${selCity.elevationM ?? 0}" title="Rakım (m)" placeholder="m" />
            <button class="btn primary" data-ed-save-city="1">💾 Kaydet</button>
          </div>
          <div class="editor-subrow">
            <div class="filter-row">
              <button class="filter-btn ${selCity.isJunction ? 'active' : ''}" data-ed-toggle-junction="1">🔀 Kavşak ${selCity.isJunction ? '✓' : ''}</button>
              <button class="filter-btn ${selCity.isBorder ? 'active' : ''}" data-ed-toggle-border="1">🛂 Sınır ${selCity.isBorder ? '✓' : ''}</button>
              <button class="filter-btn ${selCity.isPort ? 'active' : ''}" data-ed-toggle-port="1">⚓ Liman ${selCity.isPort ? '✓' : ''}</button>
            </div>
            ${
              selCity.isJunction
                ? ''
                : `<div class="filter-row">
                    <span class="muted" style="font-size:11px;">Önem:</span>
                    ${[1, 2, 3, 4, 5]
                      .map(
                        (w) =>
                          `<button class="filter-btn ${selCity.economyWeight === w ? 'active' : ''}" style="min-height:28px; padding:2px 8px;" data-ed-city-weight="${w}">${w}</button>`
                      )
                      .join('')}
                  </div>`
            }
          </div>
        `;
      } else {
        subHtml = `<div class="muted">Düzenlemek veya taşımak istediğiniz şehir/kavşak (◆) noktasına dokunun veya sürükleyin.</div>`;
      }
    } else if (editorMode === 'node_add_delete') {
      const nodeHint =
        editorNodeSub === 'add_city'
          ? 'Haritada boş bir yere tıklayın → yeni şehir eklenir.'
          : editorNodeSub === 'add_junction'
            ? 'Bir yolun üzerine tıklayın → yol ikiye bölünüp kavşak (◆) eklenir.'
            : 'Silmek istediğiniz şehir veya kavşağa tıklayın.';
      subHtml = `
        <div class="editor-subrow">
          <div class="filter-row">
            <button class="filter-btn ${editorNodeSub === 'add_city' ? 'active' : ''}" data-ed-node-sub="add_city">➕ Şehir Ekle</button>
            <button class="filter-btn ${editorNodeSub === 'add_junction' ? 'active' : ''}" data-ed-node-sub="add_junction">🔀 Kavşak Ekle</button>
            <button class="filter-btn ${editorNodeSub === 'delete' ? 'active' : ''}" data-ed-node-sub="delete">🗑️ Sil</button>
          </div>
        </div>
        <div class="muted">${nodeHint}</div>
      `;
    } else if (editorMode === 'road_add_delete') {
      subHtml = `
        <div class="editor-subrow">
          <div class="filter-row">
            <button class="filter-btn ${editorRoadSub === 'add' ? 'active' : ''}" data-ed-road-sub="add">➕ Ekle</button>
            <button class="filter-btn ${editorRoadSub === 'delete' ? 'active' : ''}" data-ed-road-sub="delete">🗑️ Sil</button>
          </div>
          ${
            editorRoadSub === 'add'
              ? `<div class="filter-row">
                  <button class="filter-btn ${editorAddClass === 'highway' ? 'active' : ''}" data-ed-add-cls="highway">🟢 Otoyol</button>
                  <button class="filter-btn ${editorAddClass === 'divided' ? 'active' : ''}" data-ed-add-cls="divided">🔴 2 Şerit</button>
                  <button class="filter-btn ${editorAddClass === 'mountain' ? 'active' : ''}" data-ed-add-cls="mountain">⚫ Tek Şerit</button>
                </div>`
              : `<span class="muted">Silmek istediğiniz yolun üzerine dokunun.</span>`
          }
        </div>
        ${editorRoadSub === 'add' ? '<div class="muted">1. şehre dokun → 2. şehre dokun</div>' : ''}
      `;
    } else if (editorMode === 'edit_road') {
      if (selRoad) {
        const fromName = mapRenderer.getEditorCityName(selRoad.from);
        const toName = mapRenderer.getEditorCityName(selRoad.to);
        subHtml = `
          <div class="editor-subrow">
            <strong style="font-size:12.5px;">${fromName} – ${toName}</strong>
            <div class="filter-row">
              <button class="filter-btn ${selRoad.roadClass === 'highway' ? 'active' : ''}" data-ed-sel-cls="highway">🟢 Otoyol</button>
              <button class="filter-btn ${selRoad.roadClass === 'divided' ? 'active' : ''}" data-ed-sel-cls="divided">🔴 2 Şerit</button>
              <button class="filter-btn ${selRoad.roadClass === 'mountain' ? 'active' : ''}" data-ed-sel-cls="mountain">⚫ Tek Şerit</button>
            </div>
          </div>
          <div class="editor-subrow">
            <input id="ed-road-km" class="editor-input" type="number" min="10" max="1500" style="width:70px;" value="${selRoad.distanceKm}" title="Mesafe (km)" />
            <button class="filter-btn ${selRoad.isPass || selRoad.passName ? 'active' : ''}" data-ed-toggle-pass="1">⛰️ Geçit ${(selRoad.isPass || selRoad.passName) ? '✓' : ''}</button>
            <input id="ed-road-pass" class="editor-input" style="flex:1; min-width:90px;" value="${(selRoad.passName ?? '').replace(/"/g, '&quot;')}" placeholder="Geçit adı" />
            <button class="btn primary" data-ed-save-road="1">💾</button>
          </div>
          <div class="editor-subrow">
            <button class="btn" data-ed-add-wp="1">➕ Kıvrım Noktası</button>
            <button class="btn" data-ed-rem-wp="1">➖ Son Nokta</button>
          </div>
        `;
      } else {
        subHtml = `<div class="muted">Düzeltmek istediğiniz yola tıklayın; çıkan sarı noktaları sürükleyip yolu bükün.</div>`;
      }
    }

    editorDock.innerHTML = `
      <div class="row" style="flex-wrap:wrap; gap:6px;">
        <strong style="font-size:12.5px; color:var(--accent);">🛠️ Editör (${stats.cities} İl • ${stats.junctions} Kavşak • ${stats.roads} Yol)</strong>
        <div class="row" style="gap:4px;">
          <button class="btn" style="min-height:30px; padding:3px 7px; font-size:11px;" data-ed-undo="1" ${mapRenderer.canUndoEditor() ? '' : 'disabled'} title="Geri Al (Ctrl+Z)">↩️ Geri</button>
          <button class="btn" style="min-height:30px; padding:3px 7px; font-size:11px;" data-ed-import="1" title="JSON Yükle">📤 Yükle</button>
          <button class="btn primary" style="min-height:30px; padding:3px 8px; font-size:11px;" data-ed-export="1">📥 İndir</button>
          <button class="btn" style="min-height:30px; padding:3px 7px; font-size:11px;" data-ed-reset="1" title="Varsayılana Sıfırla">🔄</button>
          <button class="sheet-close-btn" style="min-height:30px; padding:3px 8px; font-size:11px;" data-ed-close="1">✕</button>
        </div>
      </div>
      <div class="editor-modes">
        <button class="btn ${editorMode === 'edit_road' ? 'primary' : ''}" data-ed-mode="edit_road">〰️ Yol Düzenle</button>
        <button class="btn ${editorMode === 'road_add_delete' ? 'primary' : ''}" data-ed-mode="road_add_delete">➕➖ Yol Ekle/Sil</button>
        <button class="btn ${editorMode === 'edit_node' ? 'primary' : ''}" data-ed-mode="edit_node">📍 Şehir/Kavşak Düzenle</button>
        <button class="btn ${editorMode === 'node_add_delete' ? 'primary' : ''}" data-ed-mode="node_add_delete">➕➖ Şehir/Kavşak Ekle/Sil</button>
      </div>
      ${subHtml}
    `;
  }

  editorDock.addEventListener('click', (e) => {
    const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('button');
    if (!btn) return;
    if (btn.dataset.edClose) {
      toggleMapEditor(false);
      return;
    }
    if (btn.dataset.edUndo) {
      mapRenderer.undoEditor();
      return;
    }
    if (btn.dataset.edImport) {
      editorImportInput.click();
      return;
    }
    if (btn.dataset.edMode) {
      editorMode = btn.dataset.edMode as EditorMode;
      mapRenderer.setEditorMode(editorMode);
      sound.playClick();
      renderEditorDock();
      return;
    }
    if (btn.dataset.edRoadSub) {
      editorRoadSub = btn.dataset.edRoadSub as RoadAddDelSub;
      mapRenderer.setEditorRoadSub(editorRoadSub);
      sound.playClick();
      renderEditorDock();
      return;
    }
    if (btn.dataset.edNodeSub) {
      editorNodeSub = btn.dataset.edNodeSub as NodeAddDelSub;
      mapRenderer.setEditorNodeSub(editorNodeSub);
      sound.playClick();
      renderEditorDock();
      return;
    }
    if (btn.dataset.edSaveCity) {
      const inp = document.getElementById('ed-city-name') as HTMLInputElement | null;
      const elevInp = document.getElementById('ed-city-elev') as HTMLInputElement | null;
      mapRenderer.updateSelectedCity({
        name: inp ? inp.value.trim() : undefined,
        elevationM: elevInp ? Number(elevInp.value) : undefined,
      });
      return;
    }
    if (btn.dataset.edDelCity) {
      mapRenderer.deleteSelectedCity();
      renderEditorDock();
      return;
    }
    if (btn.dataset.edToggleJunction) {
      const c = mapRenderer.getSelectedEditorCity();
      if (c) mapRenderer.updateSelectedCity({ isJunction: !c.isJunction });
      return;
    }
    if (btn.dataset.edToggleBorder) {
      const c = mapRenderer.getSelectedEditorCity();
      if (c) mapRenderer.updateSelectedCity({ isBorder: !c.isBorder });
      return;
    }
    if (btn.dataset.edTogglePort) {
      const c = mapRenderer.getSelectedEditorCity();
      if (c) mapRenderer.updateSelectedCity({ isPort: !c.isPort });
      return;
    }
    if (btn.dataset.edCityWeight) {
      mapRenderer.updateSelectedCity({ economyWeight: Number(btn.dataset.edCityWeight) });
      return;
    }
    if (btn.dataset.edAddCls) {
      editorAddClass = btn.dataset.edAddCls as RoadClass;
      mapRenderer.setEditorRoadClass(editorAddClass);
      renderEditorDock();
      return;
    }
    if (btn.dataset.edSelCls) {
      mapRenderer.updateSelectedRoad({ roadClass: btn.dataset.edSelCls as RoadClass });
      renderEditorDock();
      return;
    }
    if (btn.dataset.edTogglePass) {
      const r = mapRenderer.getSelectedEditorRoad();
      if (r) mapRenderer.updateSelectedRoad({ isPass: !(r.isPass || r.passName) });
      return;
    }
    if (btn.dataset.edSaveRoad) {
      const kmInp = document.getElementById('ed-road-km') as HTMLInputElement | null;
      const passInp = document.getElementById('ed-road-pass') as HTMLInputElement | null;
      mapRenderer.updateSelectedRoad({
        distanceKm: kmInp ? Number(kmInp.value) : undefined,
        passName: passInp ? passInp.value : undefined,
      });
      return;
    }
    if (btn.dataset.edAddWp) {
      mapRenderer.addWaypointToSelectedRoad();
      return;
    }
    if (btn.dataset.edRemWp) {
      mapRenderer.removeLastWaypointFromSelectedRoad();
      return;
    }
    if (btn.dataset.edDelSel) {
      mapRenderer.deleteSelectedRoad();
      renderEditorDock();
      return;
    }
    if (btn.dataset.edReset) {
      mapRenderer.resetEditorMap();
      renderEditorDock();
      return;
    }
    if (btn.dataset.edExport) {
      const json = mapRenderer.exportEditorJson();
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'anadolu-harita-duzenleme.json';
      a.click();
      URL.revokeObjectURL(url);
      showToast('📥 anadolu-harita-duzenleme.json indirildi!');
    }
  });

  editorImportInput.addEventListener('change', async () => {
    const file = editorImportInput.files?.[0];
    if (!file) return;
    const text = await file.text();
    const ok = mapRenderer.importEditorJson(text);
    if (!ok) showToast('JSON dosyası geçersiz.');
    editorImportInput.value = '';
  });

  async function refreshSaveList(): Promise<void> {
    try {
      saveSlots = await listSaveSlots();
    } catch {
      saveSlots = [];
    }
    if (activeNav === 'menu' && menuSubTab === 'saves') renderSheet();
  }

  async function triggerAutoSave(): Promise<void> {
    autoSaveIndex = (autoSaveIndex % 2) + 1;
    try {
      await saveToSlot(`auto_${autoSaveIndex}`, 'auto', `Otomatik Kayıt #${autoSaveIndex}`, state);
      await refreshSaveList();
    } catch {
      // IndexedDB erişilemezse sessiz geç
    }
  }

  function ensureDeliveryBranch(): string {
    const branchIds = Object.keys(state.branches);
    if (branchIds.length === 0) return '';
    if (!deliveryBranchId || !state.branches[deliveryBranchId]) {
      deliveryBranchId = state.hqCityId ?? branchIds[0];
    }
    return deliveryBranchId;
  }

  function renderHud(): void {
    const c = state.calendar;
    const dayName = getWeekdayName(c);
    const dateStr = `${String(c.day).padStart(2, '0')}.${String(c.month).padStart(2, '0')}.${c.year} ${dayName} • ${String(Math.floor(c.hour)).padStart(2, '0')}:00`;
    const modeBadge =
      state.gameMode === 'test'
        ? '🧪 '
        : state.gameMode === 'realistic'
          ? '🧭 '
          : state.gameMode === 'easy'
            ? '🌱 '
            : '';
    hudCompany.textContent = `${modeBadge}${state.companyLogo ? `${state.companyLogo} ` : ''}${state.companyName ?? 'Serbest Şoför'}`;
    hudDate.textContent = dateStr;

    const alerts = computeLiveAlerts(state);
    const critAlerts = alerts.filter((a) => a.severity === 'critical');
    const warnCount = alerts.filter((a) => a.severity === 'warning').length;
    const moneyClass = state.money < 0 ? 'danger' : '';
    const alertClass = critAlerts.length > 0 ? 'danger' : warnCount > 0 ? 'warning' : '';
    const notifCount = state.notifications.length;

    hudMoneyWrap.innerHTML = `<button class="hud-chip ${moneyClass}" data-hud-jump="company:overview">${Math.round(state.money).toLocaleString('tr-TR')} ₺</button>`;
    hudChips.innerHTML = `
      <button class="hud-chip ${alertClass}" data-hud-jump="menu:alerts" title="Uyarılar ve Bildirimler">🔔 ${alerts.length}${notifCount > 0 ? ` • ${notifCount}` : ''}</button>
      <button class="hud-theme-btn" data-hud-theme="1" title="Tasarım Temasını Değiştir (Gece Otoyolu / Zümrüt / Kızıl)">${getThemeDef(theme).icon}</button>
    `;

    const baseSpeeds: SpeedMultiplier[] = [0, 1, 2, 4];
    const turboLabel = state.speed >= 8 ? `${state.speed}x` : '8x';
    speedPills.innerHTML =
      baseSpeeds
        .map(
          (s) =>
            `<button class="speed-pill ${state.speed === s ? 'active' : ''}" data-speed="${s}">${s === 0 ? '⏸' : `${s}x`}</button>`
        )
        .join('') +
      `<button class="speed-pill ${state.speed >= 8 ? 'active' : ''}" data-speed="turbo" title="8x / 16x / 32x / 64x geçişi">${turboLabel}</button>`;

    const activeTripsCount = Object.keys(state.activeTrips).length;
    if (activeTripsCount > 0) {
      hudTripsPill.style.display = 'inline-flex';
      hudTripsPill.textContent = `🚛 ${activeTripsCount} Sefer`;
    } else {
      hudTripsPill.style.display = 'none';
    }

    const fleetBadge = navFleetBtn.querySelector('.nav-badge');
    if (activeTripsCount > 0) {
      if (fleetBadge) {
        fleetBadge.textContent = String(activeTripsCount);
      } else {
        navFleetBtn.insertAdjacentHTML('beforeend', `<span class="nav-badge">${activeTripsCount}</span>`);
      }
    } else if (fleetBadge) {
      fleetBadge.remove();
    }

    const menuBadge = navMenuBtn.querySelector('.nav-badge');
    if (critAlerts.length > 0) {
      if (menuBadge) {
        menuBadge.textContent = String(critAlerts.length);
      } else {
        navMenuBtn.insertAdjacentHTML('beforeend', `<span class="nav-badge danger">${critAlerts.length}</span>`);
      }
    } else if (menuBadge) {
      menuBadge.remove();
    }

    if (critAlerts.length > 0) {
      criticalPill.classList.remove('hidden');
      criticalPill.innerHTML = `
        <span>⚠️ ${critAlerts[0].title}: ${critAlerts[0].message}</span>
        <span style="text-decoration:underline; white-space:nowrap;">İncele</span>
      `;
    } else {
      criticalPill.classList.add('hidden');
    }
  }

  function renderOnboardingCard(): string {
    if (state.onboardingDismissed) return '';
    const steps = [
      { done: state.stats.completedJobs >= 1, text: '1. İlk serbest seferini tamamla (İşler).' },
      { done: Boolean(state.companyName), text: '2. Şirket sekmesinden şirketini kur.' },
      { done: Object.keys(state.trucks).length >= 1, text: '3. İlk çekicini satın al (gerekirse Banka kredisi).' },
      { done: Object.values(state.trucks).some((tr) => Boolean(tr.driverId)), text: '4. Çekicine şoför ata ve sefere çık.' },
      { done: Object.values(state.branches).some((b) => Boolean(b.managerId)), text: '5. Garajını Sv.2 yapıp Şube Müdürü ata.' },
    ];
    if (steps.every((s) => s.done)) return '';

    return `
      <div class="card onboarding-card">
        <div class="row">
          <strong style="font-size:13px; color:var(--accent);">🧭 Kariyer Rehberi</strong>
          <button class="btn" style="min-height:30px; padding:4px 10px; font-size:11.5px;" data-dismiss-onboarding="1">Gizle</button>
        </div>
        ${steps
          .map(
            (s) =>
              `<div style="font-size:12.5px; color:${s.done ? 'var(--text-muted)' : 'var(--text-main)'}; text-decoration:${s.done ? 'line-through' : 'none'};">${s.done ? '✅' : '⬜'} ${s.text}</div>`
          )
          .join('')}
      </div>
    `;
  }

  function getTripKindLabel(tr: ActiveTrip): string {
    if (tr.tenderId) return '🏛️ Büyük İhale';
    if (tr.contractId) return '📑 Düzenli Kontrat';
    if (tr.kind === 'company_cargo') return '📦 Tam Filo';
    if (tr.kind === 'tractor_only') return '🚛 Çekici (Dorsesiz)';
    if (tr.kind === 'freelance') return '📦 Serbest İş';
    if (tr.kind === 'deadhead') return '🔄 Boş Nakil';
    return '🚌 Otobüs Transferi';
  }

  function renderJobsSection(): string {
    const subNav = `
      <div class="subtabs-3">
        <button class="btn ${jobsSubTab === 'spot' ? 'primary' : ''}" data-jobs-sub="spot">📦 Spot</button>
        <button class="btn ${jobsSubTab === 'contracts' ? 'primary' : ''}" data-jobs-sub="contracts">📑 Kontrat (${Object.keys(state.activeContracts).length})</button>
        <button class="btn ${jobsSubTab === 'tenders' ? 'primary' : ''}" data-jobs-sub="tenders">🏛️ İhale (${Object.keys(state.activeTenders).length})</button>
      </div>
    `;
    const trailerFilterBar = `
      <div class="card" style="padding:8px 10px;">
        <div class="filter-row">
          <span class="muted" style="font-size:11.5px;align-self:center;">Dorse:</span>
          <button class="filter-btn ${trailerFilter === 'all' ? 'active' : ''}" data-trailer-filter="all">Tümü</button>
          ${TRAILER_MODELS.map(
            (m) =>
              `<button class="filter-btn ${trailerFilter === m.type ? 'active' : ''}" data-trailer-filter="${m.type}">${m.name.split(' ')[0]}</button>`
          ).join('')}
        </div>
      </div>
    `;

    if (jobsSubTab === 'tenders') {
      if (!state.companyName) {
        return `${subNav}<div class="card"><p class="muted">Büyük ihalelere katılmak için önce <strong>Şirket</strong> bölümünden şirketini kurmalısın.</p></div>`;
      }

      const activeTendersHtml =
        Object.values(state.activeTenders)
          .filter((tnd) => trailerFilter === 'all' || tnd.trailerType === trailerFilter)
          .map((tnd) => {
            const daysLeft = Math.max(0, Math.ceil((tnd.deadlineTotalHours - state.calendar.totalHours) / 24));
            const reqCert = TRAILER_REQUIRED_CERT[tnd.trailerType];
            const readyTruck = Object.values(state.trucks).find((trk) => {
              if (trk.cityId !== tnd.originCityId || trk.activeTripId || !trk.driverId || !trk.trailerId) return false;
              const trl = state.trailers[trk.trailerId];
              const drv = state.drivers[trk.driverId];
              if (!trl || !drv || trl.type !== tnd.trailerType) return false;
              return !reqCert || drv.certifications.includes(reqCert);
            });
            const canSend = Boolean(readyTruck) && tnd.completedTrips + tnd.inTransitTrips < tnd.requiredTrips;
            return `
              <div class="card">
                <div class="row">
                  <strong class="card-title">🏛️ ${tnd.title}</strong>
                  <span class="badge">${tnd.completedTrips}/${tnd.requiredTrips} • ${daysLeft}g</span>
                </div>
                <div class="muted">
                  ${tnd.clientName} • ${CITY_MAP[tnd.originCityId]?.name} → ${CITY_MAP[tnd.destCityId]?.name} (${TRAILER_MODEL_MAP[tnd.trailerType].name})<br/>
                  Sefer: ${tnd.rewardPerTrip.toLocaleString('tr-TR')} ₺ • Prim: +${tnd.completionBonus.toLocaleString('tr-TR')} ₺
                </div>
                <button class="btn primary" data-dispatch-tender="${tnd.id}" data-tender-truck="${readyTruck?.id ?? ''}" ${canSend ? '' : 'disabled'}>
                  ${canSend ? 'İhale Seferi Gönder' : `${CITY_MAP[tnd.originCityId]?.name}'da Uygun Tır Yok`}
                </button>
              </div>
            `;
          })
          .join('') || '<p class="muted">Aktif büyük ihalen yok.</p>';

      const truckCount = Object.keys(state.trucks).length;
      const templatesHtml = TENDER_TEMPLATES.filter((tpl) => trailerFilter === 'all' || tpl.trailerType === trailerFilter).map((tpl) => {
        const done = state.completedTenderTemplateIds.includes(tpl.id);
        const active = Object.values(state.activeTenders).some((x) => x.templateId === tpl.id);
        const reqCert = TRAILER_REQUIRED_CERT[tpl.trailerType];
        const meetsRep = state.reputation >= tpl.minReputation;
        const meetsFleet = truckCount >= tpl.minTrucks;
        const canEnter =
          !done && !active && meetsRep && meetsFleet && Object.keys(state.activeTenders).length < ECONOMY.maxActiveTenders;

        return `
          <div class="card">
            <div class="row">
              <strong class="card-title">${tpl.title}</strong>
              <span class="badge">${done ? '✅ Tamamlandı' : active ? 'Aktif' : `${tpl.requiredTrips} Sefer / ${tpl.durationDays}g`}</span>
            </div>
            <div class="muted">
              ${tpl.clientName} • ${CITY_MAP[tpl.originCityId]?.name} → ${CITY_MAP[tpl.destCityId]?.name}<br/>
              Dorse: ${TRAILER_MODEL_MAP[tpl.trailerType].name}${reqCert ? ` (${DRIVER_CERT_MAP[reqCert].shortLabel})` : ''} • Prim: +${tpl.completionBonus.toLocaleString('tr-TR')} ₺
            </div>
            <div class="row">
              <span class="muted">${tpl.minReputation} İtibar (${meetsRep ? '✓' : '✕'}) • ${tpl.minTrucks} Tır (${meetsFleet ? '✓' : '✕'})</span>
              <button class="btn primary" data-enter-tender="${tpl.id}" ${canEnter ? '' : 'disabled'}>
                ${done ? 'Tamamlandı' : active ? 'Aktif' : 'İhaleye Gir'}
              </button>
            </div>
          </div>
        `;
      }).join('');

      return `${subNav}${trailerFilterBar}<strong class="card-title">Aktif İhaleler (${Object.keys(state.activeTenders).length}/${ECONOMY.maxActiveTenders})</strong>${activeTendersHtml}<strong class="card-title">Büyük Devlet & Sanayi İhaleleri</strong>${templatesHtml}`;
    }

    if (jobsSubTab === 'contracts') {
      if (!state.companyName) {
        return `${subNav}<div class="card"><p class="muted">Düzenli kontratlar için önce <strong>Şirket</strong> bölümünden şirketini kurmalısın.</p></div>`;
      }

      const activeList =
        Object.values(state.activeContracts)
          .filter((cnt) => trailerFilter === 'all' || cnt.trailerType === trailerFilter)
          .map((cnt) => {
            const daysLeft = Math.max(0, Math.ceil((cnt.deadlineTotalHours - state.calendar.totalHours) / 24));
            const reqCert = TRAILER_REQUIRED_CERT[cnt.trailerType];
            const readyTruck = Object.values(state.trucks).find((trk) => {
              if (trk.cityId !== cnt.originCityId || trk.activeTripId || !trk.driverId || !trk.trailerId) return false;
              const trl = state.trailers[trk.trailerId];
              const drv = state.drivers[trk.driverId];
              if (!trl || !drv || trl.type !== cnt.trailerType) return false;
              return !reqCert || drv.certifications.includes(reqCert);
            });
            const canSend = Boolean(readyTruck) && cnt.completedTrips + cnt.inTransitTrips < cnt.requiredTrips;

            return `
              <div class="card">
                <div class="row">
                  <strong class="card-title">${cnt.clientName}</strong>
                  <span class="badge">${cnt.completedTrips}/${cnt.requiredTrips} • ${daysLeft}g</span>
                </div>
                <div class="muted">
                  ${CITY_MAP[cnt.originCityId]?.name} → ${CITY_MAP[cnt.destCityId]?.name} • ${TRAILER_MODEL_MAP[cnt.trailerType].name}<br/>
                  Sefer Başı Ücret: <strong>${cnt.rewardPerTrip.toLocaleString('tr-TR')} ₺</strong> • Toplam Nakliye Ücreti (${cnt.requiredTrips} Sefer): <strong>${(cnt.rewardPerTrip * cnt.requiredTrips).toLocaleString('tr-TR')} ₺</strong><br/>
                  Tamamlama Primi: +${cnt.completionBonus.toLocaleString('tr-TR')} ₺
                </div>
                <button class="btn primary" data-dispatch-contract="${cnt.id}" data-contract-truck="${readyTruck?.id ?? ''}" ${canSend ? '' : 'disabled'}>
                  ${canSend ? 'Kontrat Seferi Gönder' : `${CITY_MAP[cnt.originCityId]?.name}'da Uygun Tır Yok`}
                </button>
              </div>
            `;
          })
          .join('') || '<p class="muted">Aktif kontratın yok.</p>';

      const offersList = Object.values(state.contractOffers)
        .filter((off) => trailerFilter === 'all' || off.trailerType === trailerFilter)
        .map((off) => {
          const reqCert = TRAILER_REQUIRED_CERT[off.trailerType];
          const locked = state.reputation < off.minReputation || Object.keys(state.activeContracts).length >= ECONOMY.maxActiveContracts;
          return `
            <div class="card">
              <div class="row">
                <strong class="card-title">${off.clientName}</strong>
                <span class="badge">${off.requiredTrips} Sefer / ${off.durationDays}g</span>
              </div>
              <div class="muted">
                ${CITY_MAP[off.originCityId]?.name} → ${CITY_MAP[off.destCityId]?.name} (${off.distanceKm} km) • ${TRAILER_MODEL_MAP[off.trailerType].name}${reqCert ? ` (${DRIVER_CERT_MAP[reqCert].shortLabel})` : ''}<br/>
                Sefer Başı Ücret: <strong>${off.rewardPerTrip.toLocaleString('tr-TR')} ₺</strong> • Toplam Nakliye Ücreti (${off.requiredTrips} Sefer): <strong>${(off.rewardPerTrip * off.requiredTrips).toLocaleString('tr-TR')} ₺</strong><br/>
                Tamamlama Primi: +${off.completionBonus.toLocaleString('tr-TR')} ₺ • Genel Toplam: <strong>${(off.rewardPerTrip * off.requiredTrips + off.completionBonus).toLocaleString('tr-TR')} ₺</strong><br/>
                İhlal Cezası: ${off.penaltyFee.toLocaleString('tr-TR')} ₺
              </div>
              <div class="row">
                <span class="muted">Min. İtibar: ${off.minReputation} (${state.reputation})</span>
                <button class="btn primary" data-accept-contract="${off.id}" ${locked ? 'disabled' : ''}>İmzala</button>
              </div>
            </div>
          `;
        })
        .join('');

      return `${subNav}${trailerFilterBar}<strong class="card-title">Aktif Kontratlar (${Object.keys(state.activeContracts).length}/${ECONOMY.maxActiveContracts})</strong>${activeList}<strong class="card-title">Yeni Teklifler</strong>${offersList}`;
    }

    const player = state.drivers['player'];
    const cityName = CITY_MAP[selectedCityId]?.name ?? selectedCityId;
    const fullFleetTrucks = Object.values(state.trucks).filter(
      (trk) => trk.cityId === selectedCityId && !trk.activeTripId && trk.driverId && trk.trailerId
    );
    const tractorOnlyTrucks = Object.values(state.trucks).filter(
      (trk) => trk.cityId === selectedCityId && !trk.activeTripId && trk.driverId && !trk.trailerId
    );

    let playerBusCard = '';
    if (!player.activeTripId && !player.assignedTruckId && player.cityId !== selectedCityId) {
      const busRoute = findRoute(player.cityId, selectedCityId);
      if (busRoute) {
        const busCost = Math.round(ECONOMY.driverTransferCostBase + busRoute.totalDistanceKm * ECONOMY.driverTransferCostPerKm);
        const busHours = Math.max(1, Math.ceil(busRoute.totalDistanceKm / ECONOMY.driverTransferSpeedKmh));
        playerBusCard = `
          <div class="card">
            <div class="row">
              <strong class="card-title">🚌 ${cityName} Şehrine Otobüsle Git</strong>
              <strong>${busCost.toLocaleString('tr-TR')} ₺</strong>
            </div>
            <div class="row">
              <span class="muted">${CITY_MAP[player.cityId]?.name} → ${cityName} (${busRoute.totalDistanceKm} km • ~${busHours}s)</span>
              <button class="btn primary" data-transfer-driver="player" data-dest="${selectedCityId}" ${state.money < busCost ? 'disabled' : ''}>Bilet Al</button>
            </div>
          </div>
        `;
      }
    }

    const getEffectiveReward = (j: (typeof state.marketJobs)[string]): number => {
      if (jobFilter === 'freelance') return j.freelancerReward;
      if (jobFilter === 'tractor_only') return j.tractorOnlyReward;
      if (jobFilter === 'full_fleet') return j.grossReward;
      const hasFull = fullFleetTrucks.some((t) => state.trailers[t.trailerId!]?.type === j.trailerType);
      if (hasFull) return j.grossReward;
      if (tractorOnlyTrucks.length > 0) return j.tractorOnlyReward;
      return j.freelancerReward;
    };

    const jobsHere = Object.values(state.marketJobs)
      .filter((j) => j.originCityId === selectedCityId && (trailerFilter === 'all' || j.trailerType === trailerFilter))
      .sort((a, b) => {
        const mul = jobSortDir === 'desc' ? -1 : 1;
        if (jobSortKey === 'distance') return (a.distanceKm - b.distanceKm) * mul;
        if (jobSortKey === 'rate') return (getEffectiveReward(a) / a.distanceKm - getEffectiveReward(b) / b.distanceKm) * mul;
        return (getEffectiveReward(a) - getEffectiveReward(b)) * mul;
      })
      .slice(0, 14);

    const sortArrow = (k: JobSortKey) => (jobSortKey === k ? (jobSortDir === 'desc' ? ' ↓' : ' ↑') : '');

    const controlsHtml = `
      <div class="card" style="padding:10px;">
        <div class="filter-row">
          <button class="filter-btn ${jobFilter === 'all' ? 'active' : ''}" data-job-filter="all">Tümü</button>
          <button class="filter-btn ${jobFilter === 'freelance' ? 'active' : ''}" data-job-filter="freelance">Serbest</button>
          <button class="filter-btn ${jobFilter === 'tractor_only' ? 'active' : ''}" data-job-filter="tractor_only">Çekici</button>
          <button class="filter-btn ${jobFilter === 'full_fleet' ? 'active' : ''}" data-job-filter="full_fleet">Tam Filo</button>
        </div>
        <div class="filter-row">
          <button class="filter-btn ${jobSortKey === 'reward' ? 'active' : ''}" data-job-sort="reward">Ücret${sortArrow('reward')}</button>
          <button class="filter-btn ${jobSortKey === 'distance' ? 'active' : ''}" data-job-sort="distance">Mesafe${sortArrow('distance')}</button>
          <button class="filter-btn ${jobSortKey === 'rate' ? 'active' : ''}" data-job-sort="rate">₺/km${sortArrow('rate')}</button>
        </div>
      </div>
    `;

    const jobsHtml =
      jobsHere.length === 0
        ? `<div class="card"><p class="muted">${t('noLocalJobs')}</p></div>`
        : jobsHere
            .map((j) => {
              const destName = CITY_MAP[j.destCityId]?.name ?? j.destCityId;
              const trlName = TRAILER_MODEL_MAP[j.trailerType].name;
              const reqCert = TRAILER_REQUIRED_CERT[j.trailerType];
              const shownReward = getEffectiveReward(j);
              const ratePerKm = (shownReward / Math.max(1, j.distanceKm)).toFixed(1);
              const estGameHours = Math.max(1, Math.ceil(j.distanceKm / 76));
              const maxDeliveryH =
                j.maxDeliveryHours ?? estimateMaxDeliveryHours(j.distanceKm, j.trailerType, j.isBorderCargo);

              const matchingFullTruck = fullFleetTrucks.find((trk) => {
                const trl = state.trailers[trk.trailerId!];
                const drv = state.drivers[trk.driverId!];
                if (!trl || !drv || trl.type !== j.trailerType) return false;
                if (!canDriverTakeTripHours(state, drv, estGameHours).ok) return false;
                return !reqCert || drv.certifications.includes(reqCert);
              });

              const matchingTractorTruck = tractorOnlyTrucks.find((trk) => {
                const drv = state.drivers[trk.driverId!];
                if (!drv) return false;
                if (!canDriverTakeTripHours(state, drv, estGameHours).ok) return false;
                return !reqCert || drv.certifications.includes(reqCert);
              });

              const playerHoursOk = canDriverTakeTripHours(state, player, estGameHours).ok;
              const canFreelance =
                !player.activeTripId && !player.assignedTruckId && player.cityId === j.originCityId && playerHoursOk;
              const freelanceLockReason = !playerHoursOk ? getDriverStatusInfo(state, player).label : '';

              let actionBtn = '';
              if (jobFilter === 'full_fleet') {
                actionBtn = `<button class="btn ${matchingFullTruck ? 'primary' : ''}" data-dispatch-truck="${matchingFullTruck?.id ?? ''}" data-job="${j.id}" ${matchingFullTruck ? '' : 'disabled'}>${matchingFullTruck ? 'Tam Filo Gönder' : 'Uygun Tır/Sürücü Yok'}</button>`;
              } else if (jobFilter === 'tractor_only') {
                actionBtn = `<button class="btn ${matchingTractorTruck ? 'primary' : ''}" data-dispatch-tractor="${matchingTractorTruck?.id ?? ''}" data-job="${j.id}" ${matchingTractorTruck ? '' : 'disabled'}>${matchingTractorTruck ? 'Çekiciyle Al' : 'Uygun Çekici/Sürücü Yok'}</button>`;
              } else if (jobFilter === 'freelance') {
                actionBtn = `<button class="btn ${canFreelance ? 'primary' : ''}" data-freelance-job="${j.id}" ${canFreelance ? '' : 'disabled'}>${freelanceLockReason || 'Serbest Al'}</button>`;
              } else if (matchingFullTruck) {
                actionBtn = `<button class="btn primary" data-dispatch-truck="${matchingFullTruck.id}" data-job="${j.id}">Tam Filo • ${j.grossReward.toLocaleString('tr-TR')} ₺</button>`;
              } else if (matchingTractorTruck) {
                actionBtn = `<button class="btn primary" data-dispatch-tractor="${matchingTractorTruck.id}" data-job="${j.id}">Çekiciyle Al • ${j.tractorOnlyReward.toLocaleString('tr-TR')} ₺</button>`;
              } else {
                actionBtn = `<button class="btn ${canFreelance ? 'primary' : ''}" data-freelance-job="${j.id}" ${canFreelance ? '' : 'disabled'}>${freelanceLockReason ? `${freelanceLockReason} (Alınamaz)` : `Serbest Al • ${j.freelancerReward.toLocaleString('tr-TR')} ₺`}</button>`;
              }

              const weightTons = estimateCargoWeightTons(j.trailerType, j.cargoName, j.distanceKm);
              const refTruck = matchingFullTruck ?? matchingTractorTruck ?? Object.values(state.trucks)[0];
              const refModel = refTruck ? TRUCK_MODEL_MAP[refTruck.modelId] : TRUCK_MODELS[1];
              const fuelPer100 = refModel?.fuelPer100Km ?? 32;
              const estFuelFullFleet = Math.round((j.distanceKm * (fuelPer100 / 100)) * state.fuelPricePerLiter);
              const estFuelTractorOnly = Math.round(estFuelFullFleet * 0.94);
              const refDriverId = matchingFullTruck?.driverId ?? matchingTractorTruck?.driverId ?? 'player';
              const jobWarnings = getJobAcceptWarnings(state, refDriverId, j.distanceKm, estGameHours, maxDeliveryH);
              const warningsHtml =
                jobWarnings.length > 0
                  ? `<div class="v2-warn-banner">${jobWarnings.join('<br/>')}</div>`
                  : '';

              return `
                <div class="card">
                  <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:10px;">
                    <div style="min-width:0;">
                      <div class="card-title">${cityName} → ${destName}</div>
                      <div class="muted" style="font-size:12px;margin-top:2px;">
                        ${j.cargoName} • ${weightTons} ton • ${j.isBorderCargo ? 'Sınır • ' : ''}${trlName}${reqCert ? ` (${DRIVER_CERT_MAP[reqCert].shortLabel})` : ''}
                      </div>
                    </div>
                    <div style="text-align:right;flex-shrink:0;">
                      <div style="font-weight:800;font-size:15.5px;color:var(--accent);font-variant-numeric:tabular-nums;">${shownReward.toLocaleString('tr-TR')} ₺</div>
                      <div class="muted" style="font-size:11px;font-variant-numeric:tabular-nums;">${ratePerKm} ₺/km</div>
                    </div>
                  </div>
                  <div class="v2-job-metrics">
                    <div><span class="lbl">Mesafe</span><strong>${j.distanceKm} km</strong></div>
                    <div><span class="lbl">Süre / Maks</span><strong>~${estGameHours} / ${maxDeliveryH} saat</strong></div>
                    <div><span class="lbl">Yakıt (Tam)</span><strong style="color:var(--danger);">~${estFuelFullFleet.toLocaleString('tr-TR')} ₺</strong></div>
                  </div>
                  <div class="muted" style="font-size:11px;margin-top:-2px;">
                    Yakıt Masrafı: Çekici ile <strong>~${estFuelTractorOnly.toLocaleString('tr-TR')} ₺</strong> • Tam Filo ile <strong>~${estFuelFullFleet.toLocaleString('tr-TR')} ₺</strong>
                  </div>
                  ${warningsHtml}
                  ${actionBtn}
                </div>
              `;
            })
            .join('');

    return `
      ${subNav}
      ${renderOnboardingCard()}
      <div class="row">
        <strong class="card-title">📍 ${cityName} İlanları (${jobsHere.length})</strong>
        <button class="btn" style="min-height:36px; padding:4px 10px;" data-focus-player="1">👤 Konumuma Git</button>
      </div>
      ${playerBusCard}
      ${trailerFilterBar}
      ${controlsHtml}
      ${jobsHtml}
    `;
  }

  function renderFleetSection(): string {
    const activeTripsCount = Object.keys(state.activeTrips).length;
    const subNav = `
      <div class="subtabs-scroll">
        <button class="btn ${fleetSubTab === 'trips' ? 'primary' : ''}" data-fleet-sub="trips">🛣️ Seferler (${activeTripsCount})</button>
        <button class="btn ${fleetSubTab === 'drivers' ? 'primary' : ''}" data-fleet-sub="drivers">👷 Şoförler (${Object.keys(state.drivers).length})</button>
        <button class="btn ${fleetSubTab === 'trucks' ? 'primary' : ''}" data-fleet-sub="trucks">🚛 Çekiciler (${Object.keys(state.trucks).length})</button>
        <button class="btn ${fleetSubTab === 'trailers' ? 'primary' : ''}" data-fleet-sub="trailers">📦 Dorseler (${Object.keys(state.trailers).length})</button>
        <button class="btn ${fleetSubTab === 'service' ? 'primary' : ''}" data-fleet-sub="service">🔧 Servis & Bakım</button>
        <button class="btn ${fleetSubTab === 'shop' ? 'primary' : ''}" data-fleet-sub="shop">🏪 Galeri</button>
      </div>
    `;

    if (fleetSubTab === 'trips') {
      const activeTrips = Object.values(state.activeTrips);
      const playerRecent3 = (state.drivers['player']?.recentTrips ?? []).slice(0, 3);
      const totalRoadKm = Math.round(
        (state.stats.totalCargoKm ?? 0) +
          (state.stats.totalDeadheadKm ?? 0) +
          (state.drivers['player']?.totalDistanceKm ?? 0)
      );
      const truckList = Object.values(state.trucks);
      const avgCond =
        truckList.length > 0
          ? Math.round(truckList.reduce((acc, trk) => acc + trk.condition, 0) / truckList.length)
          : 100;
      const summaryCard = `
        <div class="card">
          <div class="row">
            <strong class="card-title">Filo Özeti</strong>
            <strong style="color:var(--accent);font-size:13px;font-variant-numeric:tabular-nums;">${totalRoadKm.toLocaleString('tr-TR')} km</strong>
          </div>
          <div class="v2-job-metrics" style="border-bottom:none;padding-bottom:0;text-align:center;">
            <div><span class="lbl">Aktif Sefer</span><strong style="font-size:14px;">${activeTrips.length}</strong></div>
            <div><span class="lbl">Çekici</span><strong style="font-size:14px;">${truckList.length}</strong></div>
            <div><span class="lbl">Kondisyon</span><strong style="font-size:14px;color:var(--success);">%${avgCond}</strong></div>
          </div>
          ${
            playerRecent3.length > 0
              ? `<div style="border-top:1px solid var(--divider);padding-top:8px;display:flex;flex-direction:column;gap:4px;">
                   <div class="v2-fin-section" style="margin-top:0;">Son 3 Seferim</div>
                   ${playerRecent3
                     .map(
                       (rt) =>
                         `<div class="v2-fin-row" style="font-size:12px;"><span class="muted">${CITY_MAP[rt.originCityId]?.name ?? rt.originCityId} → ${CITY_MAP[rt.destCityId]?.name ?? rt.destCityId} (${rt.distanceKm} km)</span><strong style="color:var(--success);">+${rt.revenue.toLocaleString('tr-TR')} ₺</strong></div>`
                     )
                     .join('')}
                 </div>`
              : ''
          }
        </div>
      `;
      if (activeTrips.length === 0) {
        return `${subNav}${summaryCard}<div class="card"><strong class="card-title">Yoldaki Seferler</strong><p class="muted">Şu an yolda aktif sefer yok. <strong>İşler</strong> bölümünden yeni sefer başlatabilirsin.</p></div>`;
      }
      const cards = activeTrips
        .map((tr) => {
          const pct = Math.min(100, Math.round((tr.traveledKm / tr.totalDistanceKm) * 100));
          const remKm = Math.max(0, Math.round(tr.totalDistanceKm - tr.traveledKm));
          const etaHours = Math.max(1, Math.ceil(remKm / Math.max(tr.avgSpeedKmh, 20)));
          const drv = state.drivers[tr.driverId];
          const trk = tr.truckId ? state.trucks[tr.truckId] : null;
          const isLoading = tr.loadingHoursRemaining > 0;
          const isResting = Boolean(drv && drv.restHoursRemaining > 0 && tr.kind !== 'driver_transfer');
          const hoursToBreak = Math.max(0, ECONOMY.tachographMaxDriveHours - (drv?.driveHoursSinceRest ?? 0));
          const liveSeg = getTripSegmentState(state, tr);
          const currentSpeedKmh = isLoading || isResting ? 0 : Math.round(liveSeg.speedKmh);
          const statusBadge = isLoading
            ? `📦 Yükleniyor (${tr.loadingHoursRemaining.toFixed(1)} saat)`
            : isResting
              ? `😴 Mola (${Math.ceil(drv!.restHoursRemaining)} saat)`
              : tr.kind === 'driver_transfer'
                ? '🚌 Yolculukta'
                : `🟢 Sürüşte (Molaya ${hoursToBreak.toFixed(1)} saat)`;
          const weightTons =
            tr.kind === 'deadhead' || tr.kind === 'driver_transfer'
              ? 0
              : estimateCargoWeightTons(tr.trailerType, tr.cargoName, tr.totalDistanceKm);
          const trl = trk?.trailerId ? state.trailers[trk.trailerId] : null;
          return `
            <div class="card">
              <div class="row">
                <span class="trip-badge">${getTripKindLabel(tr)}</span>
                <strong style="font-size:12.5px;">%${pct} (${remKm} km • ~${etaHours}s)</strong>
              </div>
              <strong class="card-title">${CITY_MAP[tr.originCityId]?.name} → ${CITY_MAP[tr.destCityId]?.name}</strong>
              <div class="muted">
                ${tr.cargoName}${weightTons > 0 ? ` • ${weightTons}t` : ''}${tr.reward > 0 ? ` • ${tr.reward.toLocaleString('tr-TR')} ₺` : ''}<br/>
                👤 ${drv?.name ?? '-'} • ${currentSpeedKmh} km/s • ${statusBadge}<br/>
                ${trk ? `Çekici: ${TRUCK_MODEL_MAP[trk.modelId]?.name ?? trk.modelId} • Dorse: ${trl ? TRAILER_MODEL_MAP[trl.type]?.name : 'Yok'}` : tr.kind === 'freelance' ? 'Firma Tırı' : 'Otobüs'}
              </div>
              <div class="progress-track"><div class="progress-fill" style="width:${pct}%"></div></div>
            </div>
          `;
        })
        .join('');
      return `${subNav}${summaryCard}${cards}`;
    }

    if (!state.companyName) {
      return `
        ${subNav}
        <div class="card">
          <p class="muted">Çekici, dorse ve şoför yönetimi için önce <strong>Şirket</strong> sekmesinden şirketini kurmalısın.</p>
          <button class="btn primary" data-jump-section="branches">🏢 Şirket Sekmesine Git</button>
        </div>
      `;
    }

    if (fleetSubTab === 'trucks') {
      const trailersList = Object.values(state.trailers);
      const driversList = Object.values(state.drivers);
      const trucksHtml =
        Object.values(state.trucks)
          .map((trk) => {
            const model = TRUCK_MODEL_MAP[trk.modelId];
            const city = CITY_MAP[trk.cityId]?.name ?? trk.cityId;
            const homeCity = CITY_MAP[trk.homeBranchCityId]?.name ?? trk.homeBranchCityId;
            const freeTrailers = trailersList.filter((tr) => !tr.attachedTruckId && tr.cityId === trk.cityId);
            const freeDrivers = driversList.filter((d) => !d.assignedTruckId && !d.activeTripId && d.cityId === trk.cityId);
            const busy = Boolean(trk.activeTripId);

            const cond = Math.round(trk.condition);
            const condColor = cond < 50 ? 'var(--danger)' : cond < 75 ? '#f59e0b' : 'var(--success)';
            const attachedTrl = trk.trailerId ? state.trailers[trk.trailerId] : null;
            return `
              <div class="card">
                <div class="row">
                  <strong class="card-title">#${trk.fleetNumber ?? 1} ${model.name}</strong>
                  <span class="badge ${busy ? 'ok' : ''}">${busy ? 'Yolda' : city}</span>
                </div>
                <div class="row" style="font-size:12px;">
                  <span>Kondisyon: <strong style="color:${condColor};">%${cond}</strong></span>
                  <span class="muted">${model.hp} HP • ${Math.round(trk.km).toLocaleString('tr-TR')} km</span>
                </div>
                <div class="progress-track" style="height:5px;"><div class="progress-fill" style="width:${cond}%;background:${condColor};"></div></div>
                <div class="muted">
                  Dorse: ${attachedTrl ? `#${attachedTrl.fleetNumber ?? 1} ${TRAILER_MODEL_MAP[attachedTrl.type].name}` : 'Yok (Dorsesiz)'} •
                  Şoför: ${trk.driverId ? state.drivers[trk.driverId].name : 'Yok'}<br/>
                  Merkez: ${homeCity}
                </div>
                ${
                  !busy && !trk.trailerId && freeTrailers.length > 0
                    ? `<div class="row"><select class="select" id="sel-trailer-${trk.id}">${freeTrailers
                        .map((tr) => `<option value="${tr.id}">#${tr.fleetNumber ?? 1} ${TRAILER_MODEL_MAP[tr.type].name}</option>`)
                        .join('')}</select><button class="btn" data-attach-select-truck="${trk.id}">Bağla</button></div>`
                    : ''
                }
                ${
                  !busy && !trk.driverId && freeDrivers.length > 0
                    ? `<div class="row"><select class="select" id="sel-driver-${trk.id}">${freeDrivers
                        .map((d) => `<option value="${d.id}">${d.name}${d.isPlayer ? ' (Sen)' : ''}</option>`)
                        .join('')}</select><button class="btn" data-assign-select-truck="${trk.id}">Ata</button></div>`
                    : ''
                }
                <div class="filter-row">
                  ${!busy && trk.trailerId ? `<button class="btn" data-detach-truck="${trk.id}">Dorse Ayır</button>` : ''}
                  ${!busy && trk.driverId ? `<button class="btn" data-unassign-truck="${trk.id}">Şoför İndir</button>` : ''}
                  ${!busy && trk.driverId && selectedCityId !== trk.cityId ? `<button class="btn primary" data-deadhead-truck="${trk.id}" data-dest="${selectedCityId}">Boş Gönder → ${CITY_MAP[selectedCityId]?.name}</button>` : ''}
                  ${!busy ? `<button class="btn danger" style="min-height:34px;padding:4px 10px;font-size:12px;" data-sell-truck-ask="${trk.id}">Sat (${computeTruckResaleValue(trk).toLocaleString('tr-TR')} ₺)</button>` : ''}
                </div>
              </div>
            `;
          })
          .join('') || '<div class="card"><p class="muted">Henüz çekici almadın. Galeri sekmesinden alabilirsin.</p></div>';

      return `${subNav}${trucksHtml}`;
    }

    if (fleetSubTab === 'trailers') {
      const trailersHtml =
        Object.values(state.trailers)
          .map((tr) => {
            const tm = TRAILER_MODEL_MAP[tr.type];
            const tCity = CITY_MAP[tr.cityId]?.name ?? tr.cityId;
            const attached = tr.attachedTruckId ? state.trucks[tr.attachedTruckId] : null;
            const cond = Math.round(tr.condition ?? 100);
            const condColor = cond < 50 ? 'var(--danger)' : cond < 75 ? '#f59e0b' : 'var(--success)';
            return `
              <div class="card">
                <div class="row">
                  <strong class="card-title">#${tr.fleetNumber ?? 1} ${tm.name}</strong>
                  <span class="badge">${tCity}</span>
                </div>
                <div class="row" style="font-size:12px;">
                  <span>Kondisyon: <strong style="color:${condColor};">%${cond}</strong></span>
                  <span class="muted">Çarpan: x${tm.rateMultiplier}</span>
                </div>
                <div class="progress-track" style="height:5px;"><div class="progress-fill" style="width:${cond}%;background:${condColor};"></div></div>
                <div class="muted">
                  ${attached ? `Bağlı: #${attached.fleetNumber ?? 1} ${TRUCK_MODEL_MAP[attached.modelId]?.name ?? attached.modelId}` : 'Boşta'}
                </div>
                ${!(attached && attached.activeTripId) ? `<div class="filter-row"><button class="btn danger" style="min-height:34px;padding:4px 10px;font-size:12px;" data-sell-trailer-ask="${tr.id}">Sat (${computeTrailerResaleValue(tr).toLocaleString('tr-TR')} ₺)</button></div>` : ''}
              </div>
            `;
          })
          .join('') || '<div class="card"><p class="muted">Henüz dorse almadın.</p></div>';
      return `${subNav}${trailersHtml}`;
    }

    if (fleetSubTab === 'service') {
      const gPref = state.maintenancePreference ?? 'auto_drop_city';
      const prefCard = `
        <div class="card">
          <strong class="card-title">🔧 Genel Servis & Bakım Tercihi</strong>
          <div class="muted" style="font-size:12px;">Dış serviste 100 birim olan bakım, kendi tamirhanemizde <strong>20 birim (%80 indirim)</strong> + Makine Ustası yetenek indirimiyle yapılır.</div>
          <div class="filter-row">
            <button class="filter-btn ${gPref === 'auto_drop_city' ? 'active' : ''}" data-global-maint-pref="auto_drop_city">🏙️ Yük Bırakılan Şehirde Oto Tamir</button>
            <button class="filter-btn ${gPref === 'own_workshop' ? 'active' : ''}" data-global-maint-pref="own_workshop">🏗️ Tamirhaneli Şubede Bakım</button>
          </div>
        </div>
      `;

      const workshopBranchesHtml = Object.values(state.branches)
        .filter((b) => b.garageLevel >= 3)
        .map((b) => {
          const bName = CITY_MAP[b.cityId]?.name ?? b.cityId;
          if (!b.hasWorkshop) {
            return `
              <div class="card">
                <div class="row">
                  <strong class="card-title">🏗️ ${bName} Tamirhanesi</strong>
                  <span class="badge">Sv.3 Hazır</span>
                </div>
                <div class="muted">Özel tamirhane kurarak bakım maliyetlerini 100 birimden 20 birime düşürebilir ve Makine Ustası çalıştırabilirsin.</div>
                <button class="btn primary" data-build-workshop="${b.cityId}" ${state.money < ECONOMY.workshopBuildCost ? 'disabled' : ''}>🏗️ Tamirhane Kur (${ECONOMY.workshopBuildCost.toLocaleString('tr-TR')} ₺)</button>
              </div>
            `;
          }
          return `
            <div class="card">
              <div class="row">
                <strong class="card-title">🏗️ ${bName} Özel Tamirhanesi</strong>
                <span class="badge ok">Aktif (%80 Taban İndirim)</span>
              </div>
              ${
                b.mechanicId
                  ? `<div class="row">
                       <div>
                         <strong>🔧 ${b.mechanicName}</strong> <span class="badge">Sv.${b.mechanicLevel ?? 1}</span>
                         <div class="muted" style="font-size:12px;">Ek Maliyet İndirimi: -%${b.mechanicSkillDiscountPct ?? 15} • Bakım Hızı: +%${b.mechanicSpeedBonusPct ?? 20} • ${(b.mechanicSalary ?? 38000).toLocaleString('tr-TR')} ₺/ay</div>
                       </div>
                       <button class="btn danger" style="min-height:34px;padding:4px 10px;" data-fire-mechanic-ask="${b.cityId}">İşten Çıkar</button>
                     </div>`
                  : `<div style="border-top:1px solid var(--border-color);padding-top:6px;">
                       <div class="row" style="margin-bottom:4px;">
                         <strong style="font-size:12.5px;">🔧 Makine Ustası Aday İlanı</strong>
                         <button class="btn" style="min-height:30px;padding:3px 9px;font-size:11.5px;" data-refresh-mechanic-market="1">🔄 Yenile</button>
                       </div>
                       ${(state.mechanicMarket ?? [])
                         .map(
                           (mc) => `
                             <div class="row" style="padding:5px 0;border-top:1px solid var(--border-color);">
                               <div>
                                 <strong>${mc.name}</strong> <span class="badge">Sv.${mc.level}</span>
                                 <div class="muted" style="font-size:11.5px;">Ek İndirim: -%${mc.skillDiscountPct} • Hız: +%${mc.speedBonusPct} • ${mc.monthlySalary.toLocaleString('tr-TR')} ₺/ay</div>
                               </div>
                               <button class="btn primary" style="min-height:34px;padding:4px 10px;font-size:12px;" data-hire-mechanic="${b.cityId}" data-mechanic-cand="${mc.id}" ${state.money < mc.hireFee ? 'disabled' : ''}>İşe Al (${mc.hireFee.toLocaleString('tr-TR')} ₺)</button>
                             </div>
                           `
                         )
                         .join('')}
                     </div>`
              }
            </div>
          `;
        })
        .join('') || '<div class="card"><p class="muted">Tamirhane kurabilmek için en az bir şubeni <strong>3. Seviye (Lojistik Üssü)</strong> yapmalısın.</p></div>';

      const truckSvcHtml = Object.values(state.trucks)
        .map((trk) => {
          const m = TRUCK_MODEL_MAP[trk.modelId];
          const cond = Math.round(trk.condition);
          const rep = computeRepairCost(state, trk.condition, trk.cityId);
          const canRep = !trk.activeTripId && cond < 100 && state.money >= rep.cost;
          return `
            <div class="row" style="padding:6px 0;border-top:1px solid var(--border-color);">
              <div>
                <strong>#${trk.fleetNumber ?? 1} ${m?.name ?? trk.modelId}</strong> <span class="badge">%${cond}</span>
                <div class="muted" style="font-size:11.5px;">${CITY_MAP[trk.cityId]?.name ?? trk.cityId} • ${rep.isOwnWorkshop ? `Kendi Tamirhanemiz (-%${rep.discountPct})` : 'Dış Servis'}</div>
              </div>
              <button class="btn primary" style="min-height:34px;padding:4px 10px;font-size:12px;" data-repair-truck="${trk.id}" ${canRep ? '' : 'disabled'}>${cond >= 100 ? 'Tam' : `Tamir (${rep.cost.toLocaleString('tr-TR')} ₺)`}</button>
            </div>
          `;
        })
        .join('') || '<p class="muted">Çekici yok.</p>';

      const trailerSvcHtml = Object.values(state.trailers)
        .map((tr) => {
          const tm = TRAILER_MODEL_MAP[tr.type];
          const cond = Math.round(tr.condition ?? 100);
          const rep = computeRepairCost(state, tr.condition ?? 100, tr.cityId);
          const tCost = Math.round(rep.cost * 0.65);
          const busy = Boolean(tr.attachedTruckId && state.trucks[tr.attachedTruckId]?.activeTripId);
          const canRep = !busy && cond < 100 && state.money >= tCost;
          return `
            <div class="row" style="padding:6px 0;border-top:1px solid var(--border-color);">
              <div>
                <strong>#${tr.fleetNumber ?? 1} ${tm.name}</strong> <span class="badge">%${cond}</span>
                <div class="muted" style="font-size:11.5px;">${CITY_MAP[tr.cityId]?.name ?? tr.cityId} • ${rep.isOwnWorkshop ? `Kendi Tamirhanemiz (-%${rep.discountPct})` : 'Dış Servis'}</div>
              </div>
              <button class="btn primary" style="min-height:34px;padding:4px 10px;font-size:12px;" data-repair-trailer="${tr.id}" ${canRep ? '' : 'disabled'}>${cond >= 100 ? 'Tam' : `Tamir (${tCost.toLocaleString('tr-TR')} ₺)`}</button>
            </div>
          `;
        })
        .join('') || '<p class="muted">Dorse yok.</p>';

      return `
        ${subNav}
        ${prefCard}
        ${workshopBranchesHtml}
        <div class="card">
          <strong class="card-title">🚛 Çekici Kondisyon & Bakım</strong>
          ${truckSvcHtml}
        </div>
        <div class="card">
          <strong class="card-title">📦 Dorse Kondisyon & Bakım</strong>
          ${trailerSvcHtml}
        </div>
      `;
    }

    if (fleetSubTab === 'drivers') {
      const driversHtml = Object.values(state.drivers)
        .map((d) => {
          const dCity = CITY_MAP[d.cityId]?.name ?? d.cityId;
          const canTransfer = !d.assignedTruckId && !d.activeTripId && selectedCityId !== d.cityId;
          const weeklyH = d.weeklyDriveHours ?? 0;
          const biweeklyH = (d.prevWeekDriveHours ?? 0) + weeklyH;
          const contH = d.continuousDriveHours ?? 0;
          const statusInfo = getDriverStatusInfo(state, d);
          const tachoStatus =
            state.gameMode === 'easy' ? '✅ Sınırsız (Kolay Mod)' : statusInfo.label;
          const tachoBg =
            statusInfo.code === 'on_leave' || statusInfo.code === 'resting' || statusInfo.code === 'needs_weekly_rest'
              ? 'rgba(245, 158, 11, 0.12)'
              : 'var(--bg-app)';
          const tachoBorder =
            statusInfo.code === 'on_leave' || statusInfo.code === 'resting' || statusInfo.code === 'needs_weekly_rest'
              ? 'var(--warning)'
              : 'var(--border-color)';
          const missingCerts = DRIVER_CERTS.filter((c) => !d.certifications.includes(c.id));
          const drvColor = getDriverColor(state, d.id);
          const nextXp = xpForNextDriverLevel(d.level);
          const curXp = d.xp ?? 0;
          const xpPct = Math.min(100, Math.round((curXp / nextXp) * 100));
          const allRecent = d.recentTrips ?? [];
          const latestTrip = allRecent[0];
          const olderTripsHtml = allRecent
            .slice(1, 8)
            .map(
              (rt) =>
                `<div class="row" style="font-size:11.5px;"><span>${CITY_MAP[rt.originCityId]?.name ?? rt.originCityId} → ${CITY_MAP[rt.destCityId]?.name ?? rt.destCityId} (${rt.distanceKm} km)</span><strong>+${rt.revenue.toLocaleString('tr-TR')} ₺</strong></div>`
            )
            .join('');
          const isExpanded = expandedDriverId === d.id;
          const canManualLeave = !d.activeTripId && (d.leaveHoursRemaining ?? 0) <= 0;
          return `
            <div class="card">
              <div class="row" style="cursor:pointer;" data-toggle-driver-card="${d.id}">
                <strong class="card-title"><span style="display:inline-block;width:10px;height:10px;border-radius:50%;background:${drvColor};margin-right:6px;"></span>${d.name}${d.isPlayer ? ' (Sen)' : ''}</strong>
                <div style="display:flex;gap:6px;align-items:center;">
                  ${d.activeTripId ? `<button type="button" class="badge" style="cursor:pointer;" data-focus-active-trip="${d.activeTripId}" title="Yoldaki konumu göster">🚛 Yolda</button>` : `<span class="badge">${dCity}</span>`}
                  <button class="btn" style="min-height:26px;padding:2px 8px;font-size:11px;" data-focus-driver-city="${d.cityId}" title="Haritada Ortala">📍</button>
                </div>
              </div>
              <div class="row" style="font-size:12px;">
                <span>Deneyim: <strong>Sv.${d.level}</strong> (${curXp}/${nextXp} XP)</span>
                <span style="font-size:11.5px;font-weight:700;">${tachoStatus}</span>
              </div>
              <div class="progress-track" style="height:5px;"><div class="progress-fill" style="width:${xpPct}%; background:${drvColor};"></div></div>
              <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:4px;padding:6px 8px;border-radius:8px;border:1px solid ${tachoBorder};background:${tachoBg};font-size:11px;">
                <div><span class="muted">Kesintisiz</span><br><strong>${contH.toFixed(1)} / 4.5 saat</strong></div>
                <div><span class="muted">Günlük</span><br><strong>${d.driveHoursSinceRest.toFixed(1)} / 9 saat</strong></div>
                <div><span class="muted">Haftalık</span><br><strong>${weeklyH.toFixed(1)} / ${ECONOMY.tachographWeeklyMaxHours} saat</strong></div>
                <div><span class="muted">2 Haftalık</span><br><strong>${biweeklyH.toFixed(1)} / ${ECONOMY.tachographBiweeklyMaxHours} saat</strong></div>
                <div><span class="muted">Sürüş Günü</span><br><strong>${d.consecutiveDriveDays ?? 0} / ${ECONOMY.maxConsecutiveDriveDays} gün</strong></div>
                <div><span class="muted">Hafta Tatili</span><br><strong>${(d.leaveHoursRemaining ?? 0) > 0 ? `${Math.ceil(d.leaveHoursRemaining ?? 0)} saat` : `${Math.round(d.idleHoursInCity ?? 0)}/24 saat`}</strong></div>
              </div>
              <div class="stat-grid" style="margin-top:4px;${isExpanded ? '' : 'display:none;'}">
                <div class="stat-box"><div class="label">Sefer / Mesafe</div><div class="value" style="font-size:12.5px;">${d.completedJobs} • ${Math.round(d.totalDistanceKm ?? 0).toLocaleString('tr-TR')} km</div></div>
                <div class="stat-box"><div class="label">Kazandırdığı Gelir</div><div class="value" style="font-size:12.5px;color:var(--success);">${Math.round(d.totalRevenue ?? 0).toLocaleString('tr-TR')} ₺</div></div>
                <div class="stat-box"><div class="label">Yakıt / HGS</div><div class="value" style="font-size:12.5px;">${Math.round(d.totalFuelCost ?? 0).toLocaleString('tr-TR')} / ${Math.round(d.totalTollCost ?? 0).toLocaleString('tr-TR')} ₺</div></div>
                <div class="stat-box"><div class="label">Aylık Maaş</div><div class="value" style="font-size:12.5px;">${d.isPlayer ? 'Kurucu' : `${d.monthlySalary.toLocaleString('tr-TR')} ₺`}</div></div>
              </div>
              <div class="filter-row">
                ${d.certifications.map((c) => `<span class="badge ok">${DRIVER_CERT_MAP[c].shortLabel}</span>`).join('') || '<span class="muted" style="font-size:11.5px;">Henüz belge yok</span>'}
                ${canManualLeave ? `<button class="btn" style="min-height:26px;padding:2px 8px;font-size:11px;" data-manual-leave="${d.id}">🏖️ 24s Tatil Ver</button>` : ''}
              </div>
              <div class="filter-row">
                ${missingCerts
                  .map((c) => {
                    const cost = c.trainingCost;
                    return `<button class="btn" style="min-height:34px; padding:4px 10px; font-size:12px;" data-train-driver="${d.id}" data-cert="${c.id}" ${state.money < cost ? 'disabled' : ''}>+${c.shortLabel} (${(cost / 1000).toFixed(0)}K ₺)</button>`;
                  })
                  .join('')}
                ${canTransfer ? `<button class="btn primary" style="min-height:34px; padding:4px 10px; font-size:12px;" data-transfer-driver="${d.id}" data-dest="${selectedCityId}">Transfer → ${CITY_MAP[selectedCityId]?.name}</button>` : ''}
                ${!d.isPlayer && !d.activeTripId ? `<button class="btn danger" style="min-height:34px; padding:4px 10px; font-size:12px;" data-fire-driver-ask="${d.id}">İşten Çıkar</button>` : ''}
              </div>
              ${
                latestTrip
                  ? `<div style="margin-top:4px;padding-top:6px;border-top:1px solid var(--border-color);">
                       <div class="row" style="font-size:11.5px;">
                         <span><strong>Son Sürüş:</strong> ${CITY_MAP[latestTrip.originCityId]?.name ?? latestTrip.originCityId} → ${CITY_MAP[latestTrip.destCityId]?.name ?? latestTrip.destCityId} (${latestTrip.distanceKm} km)</span>
                         <strong>+${latestTrip.revenue.toLocaleString('tr-TR')} ₺</strong>
                       </div>
                       ${
                         olderTripsHtml
                           ? `<div style="margin-top:4px;">
                                <button class="btn" style="min-height:26px;padding:2px 8px;font-size:11px;" data-toggle-history="${d.id}">${expandedHistoryDriverIds.has(d.id) ? '▲ Sürüş Geçmişini Gizle' : `📜 Sürüş Geçmişi (${allRecent.length - 1} önceki sefer)`}</button>
                                ${expandedHistoryDriverIds.has(d.id) ? `<div style="margin-top:4px;display:flex;flex-direction:column;gap:2px;">${olderTripsHtml}</div>` : ''}
                              </div>`
                           : ''
                       }
                     </div>`
                  : ''
              }
            </div>
          `;
        })
        .join('');
      return `${subNav}${driversHtml}`;
    }

    const activeDeliveryId = ensureDeliveryBranch();
    const branchOptions = Object.keys(state.branches)
      .map(
        (cid) =>
          `<option value="${cid}" ${cid === activeDeliveryId ? 'selected' : ''}>${CITY_MAP[cid]?.name} (${getBranchTruckCount(state, cid)}/${getBranchCapacity(state, cid)})</option>`
      )
      .join('');

    return `
      ${subNav}
      <div class="card">
        <strong class="card-title">Teslimat Şubesi</strong>
        <select id="delivery-branch-select" class="select">${branchOptions}</select>
      </div>
      <div class="card">
        <strong class="card-title">🚛 Çekiciler</strong>
        ${TRUCK_MODELS.map(
          (m) => `
            <div class="row">
              <div><strong>${m.name}</strong><div class="muted">${m.hp} HP • ${m.fuelPer100Km} L/100km</div></div>
              <button class="btn primary" data-buy-truck="${m.id}" ${state.money < m.price ? 'disabled' : ''}>${m.price.toLocaleString('tr-TR')} ₺</button>
            </div>
          `
        ).join('')}
      </div>
      <div class="card">
        <strong class="card-title">📦 Dorseler</strong>
        <div class="row">
          <div><strong>Tenteli Dorse (2. El)</strong><div class="muted">Çarpan x1.0</div></div>
          <button class="btn primary" data-buy-trailer-used="curtainsider" ${state.money < (TRAILER_MODEL_MAP['curtainsider'].usedPrice ?? 750000) ? 'disabled' : ''}>${(TRAILER_MODEL_MAP['curtainsider'].usedPrice ?? 750000).toLocaleString('tr-TR')} ₺</button>
        </div>
        ${TRAILER_MODELS.map(
          (m) => `
            <div class="row">
              <div><strong>${m.name}</strong><div class="muted">Sıfır • Çarpan x${m.rateMultiplier}</div></div>
              <button class="btn primary" data-buy-trailer="${m.type}" ${state.money < m.price ? 'disabled' : ''}>${m.price.toLocaleString('tr-TR')} ₺</button>
            </div>
          `
        ).join('')}
      </div>
      <div class="card">
        <div class="row">
          <strong class="card-title">👷 Şoför İşe Alım Pazarı</strong>
          <button class="btn" style="min-height:32px;padding:4px 10px;font-size:12px;" data-refresh-driver-market="1">🔄 Yenile</button>
        </div>
        ${(state.driverMarket ?? [])
          .map(
            (cand) => `
              <div class="row" style="padding:6px 0; border-top:1px solid var(--border-color);">
                <div>
                  <strong>${cand.name}</strong> <span class="badge">Sv.${cand.level}</span>
                  <div class="muted">${cand.monthlySalary.toLocaleString('tr-TR')} ₺/ay • ${cand.certifications.length > 0 ? cand.certifications.map((c) => DRIVER_CERT_MAP[c].shortLabel).join(', ') : 'Belgesiz (Yeni)'}</div>
                </div>
                <button class="btn primary" data-hire-driver-cand="${cand.id}" ${state.money < cand.hireFee ? 'disabled' : ''}>${cand.hireFee === 0 ? 'Ücretsiz Al' : `${cand.hireFee.toLocaleString('tr-TR')} ₺`}</button>
              </div>
            `
          )
          .join('') || '<p class="muted">Pazarda aday kalmadı.</p>'}
      </div>
    `;
  }

  function renderCompanySection(): string {
    const subNav = `
      <div class="subtabs-scroll">
        <button class="btn ${companySubTab === 'branches' ? 'primary' : ''}" data-company-sub="branches">🏢 Şubeler</button>
        <button class="btn ${companySubTab === 'overview' ? 'primary' : ''}" data-company-sub="overview">📊 Finans</button>
        <button class="btn ${companySubTab === 'bank' ? 'primary' : ''}" data-company-sub="bank">🏦 Banka</button>
        <button class="btn ${companySubTab === 'market' ? 'primary' : ''}" data-company-sub="market">📈 Pazar</button>
      </div>
    `;

    if (companySubTab === 'branches') {
      if (!state.companyName) {
        const player = state.drivers['player'];
        const hqName = CITY_MAP[player.cityId]?.name ?? player.cityId;
        const logos = ['🚛', '🦅', '🦁', '⚓', '⚡', '🏔️'];
        return `
          ${subNav}
          <div class="card">
            <strong class="card-title">${t('foundCompanyTitle')}</strong>
            <p class="muted">Şirketini bulunduğun <strong>${hqName}</strong> şehrinde Ana Merkez olarak kurup şube, çekici, dorse ve şoför yönetimine başlayabilirsin.</p>
            <label class="muted" style="font-size:11.5px;">Şirket İsmi</label>
            <input id="found-company-name" class="select" type="text" value="Anadolu Lojistik A.Ş." placeholder="Şirket adını girin..." />
            <label class="muted" style="font-size:11.5px;">Şirket Logosu Seç</label>
            <div class="filter-row">
              ${logos
                .map(
                  (lg) =>
                    `<button type="button" class="filter-btn ${selectedCompanyLogo === lg ? 'active' : ''}" data-select-logo="${lg}" style="font-size:16px;padding:4px 12px;">${lg}</button>`
                )
                .join('')}
            </div>
            <button class="btn primary" data-found-company="${player.cityId}">${selectedCompanyLogo} ${t('foundCompanyBtn')}: ${hqName}</button>
          </div>
        `;
      }
      const selCityName = CITY_MAP[selectedCityId]?.name ?? selectedCityId;
      const alreadyBranch = Boolean(state.branches[selectedCityId]);
      const branchesHtml = Object.values(state.branches)
        .map((b) => {
          const cityName = CITY_MAP[b.cityId]?.name ?? b.cityId;
          const lvlDef = GARAGE_LEVELS[b.garageLevel];
          const used = getBranchTruckCount(state, b.cityId);
          const nextLvl = b.garageLevel < 3 ? GARAGE_LEVELS[(b.garageLevel + 1) as GarageLevel] : null;
          return `
            <div class="card">
              <div class="row">
                <strong class="card-title">${cityName} ${b.isHq ? '(Merkez)' : '(Şube)'}</strong>
                <span class="badge">Sv.${b.garageLevel} • ${lvlDef.name}</span>
              </div>
              <div class="muted">
                Kapasite: ${used}/${lvlDef.capacity} Tır • Gider: ${lvlDef.monthlyUpkeep.toLocaleString('tr-TR')} ₺/ay<br/>
                <strong style="color:var(--success);">Bakım & Yakıt İndirimi: %${Math.round(lvlDef.discountRate * 100)}${b.garageLevel === 3 ? ' • Hub Bonusu: +%12 Gelir' : ''}</strong>
              </div>
              ${
                b.managerId
                  ? `<div class="row">
                       <div>
                         <strong>👔 ${b.managerName}</strong> <span class="badge">Sv.${b.managerLevel ?? 1}</span>
                         <div class="muted" style="font-size:12px;color:var(--success);">${MANAGER_BONUS_LABELS[b.managerBonusType ?? 'freight_boost']} +%${b.managerBonusPct ?? 5}</div>
                       </div>
                       <button class="btn danger" style="min-height:34px; padding:4px 10px;" data-fire-manager-ask="${b.cityId}">Görevden Al</button>
                     </div>
                     <div class="muted" style="font-size:11.5px;">Müdür XP: ${b.managerXp ?? 0}/${xpForNextManagerLevel(b.managerLevel ?? 1)} • Maaş: ${(b.managerSalary ?? ECONOMY.branchManagerMonthlySalary).toLocaleString('tr-TR')} ₺/ay</div>
                     <div class="filter-row">
                       <span class="muted" style="font-size:11px;align-self:center;">Çalışma Modu:</span>
                       <button class="filter-btn ${b.managerMode === 'contracts_first' ? 'active' : ''}" data-mgr-mode-branch="${b.cityId}" data-mgr-mode="contracts_first">İhale/Kontrat Öncelikli</button>
                       <button class="filter-btn ${b.managerMode === 'autonomous' ? 'active' : ''}" data-mgr-mode-branch="${b.cityId}" data-mgr-mode="autonomous">Normal Mod</button>
                       <button class="filter-btn ${b.managerMode === 'paused' ? 'active' : ''}" data-mgr-mode-branch="${b.cityId}" data-mgr-mode="paused">Duraklat</button>
                     </div>
                     <div class="filter-row">
                       <span class="muted" style="font-size:11px;align-self:center;">Rota Önceliği:</span>
                       <button class="filter-btn ${(b.routePreference ?? 'fastest') === 'fastest' ? 'active' : ''}" data-mgr-route-branch="${b.cityId}" data-mgr-route="fastest">🟢 En Kısa Süre (Otoyol)</button>
                       <button class="filter-btn ${b.routePreference === 'balanced' ? 'active' : ''}" data-mgr-route-branch="${b.cityId}" data-mgr-route="balanced">🟡 Dengeli</button>
                       <button class="filter-btn ${b.routePreference === 'economic' ? 'active' : ''}" data-mgr-route-branch="${b.cityId}" data-mgr-route="economic">🔴 Ekonomik Rota</button>
                     </div>
                     <div class="filter-row">
                       <span class="muted" style="font-size:11px;align-self:center;">Servis & Bakım Tercihi:</span>
                       <button class="filter-btn ${(b.maintenancePreference ?? 'auto_drop_city') === 'auto_drop_city' ? 'active' : ''}" data-mgr-maint-branch="${b.cityId}" data-mgr-maint="auto_drop_city">🏙️ Şehirde Oto</button>
                       <button class="filter-btn ${b.maintenancePreference === 'own_workshop' ? 'active' : ''}" data-mgr-maint-branch="${b.cityId}" data-mgr-maint="own_workshop">🏗️ Tamirhane</button>
                     </div>
                     <div class="filter-row">
                       <button class="filter-btn ${b.managePlayerDriver ? 'active' : ''}" data-mgr-player-branch="${b.cityId}" data-mgr-player="${b.managePlayerDriver ? '0' : '1'}">${b.managePlayerDriver ? '✅ Kurucu Şoförü de Yönetiyor' : '☐ Kurucu Şoförü de Yönet'}</button>
                     </div>`
                  : b.garageLevel >= 2
                    ? `<div style="border-top:1px solid var(--border-color);padding-top:8px;">
                         <div class="row" style="margin-bottom:6px;">
                           <strong style="font-size:13px;">👔 Müdür Aday İlanı</strong>
                           <button class="btn" style="min-height:30px;padding:3px 9px;font-size:11.5px;" data-refresh-manager-market="1">🔄 Yenile</button>
                         </div>
                         ${(state.managerMarket ?? [])
                           .map(
                             (mc) => `
                               <div class="row" style="padding:5px 0; border-top:1px solid var(--border-color);">
                                 <div>
                                   <strong>${mc.name}</strong> <span class="badge">Sv.${mc.level}</span>
                                   <div class="muted" style="font-size:11.5px;color:var(--success);">${MANAGER_BONUS_LABELS[mc.bonusType]} +%${mc.bonusPct}</div>
                                   <div class="muted" style="font-size:11px;">${mc.monthlySalary.toLocaleString('tr-TR')} ₺/ay</div>
                                 </div>
                                 <button class="btn primary" style="min-height:34px;padding:4px 10px;font-size:12px;" data-hire-manager="${b.cityId}" data-manager-cand="${mc.id}" ${state.money < mc.hireFee ? 'disabled' : ''}>İşe Al (${mc.hireFee.toLocaleString('tr-TR')} ₺)</button>
                               </div>
                             `
                           )
                           .join('')}
                       </div>`
                    : `<span class="muted">👔 Müdür atamak için Garajı Sv.2 yap.</span>`
              }
              ${
                nextLvl
                  ? `<div class="muted" style="font-size:11.5px;margin-top:4px;color:var(--success);">
                       Sonraki Seviye (Sv.${nextLvl.level}) Kazanımı: Bakım & Yakıt İndirimi %${Math.round(nextLvl.discountRate * 100)}${nextLvl.level === 3 ? ' • Hub Bonusu +%12 Gelir • Tamirhane Kurulumu' : ' • Şube Müdürü Atama'}
                     </div>
                     <button class="btn primary" data-upgrade-branch="${b.cityId}" ${state.money < nextLvl.upgradeCost ? 'disabled' : ''}>Yükselt Sv.${nextLvl.level} (${nextLvl.capacity} Tır) • ${nextLvl.upgradeCost.toLocaleString('tr-TR')} ₺</button>`
                  : `<span class="badge ok">Maksimum Seviye (Hub Aktif${b.hasWorkshop ? ' • Tamirhane Kurulu' : ''})</span>`
              }
              ${
                !b.isHq
                  ? `<button class="btn danger" style="min-height:34px;padding:4px 10px;font-size:12px;" data-sell-branch-ask="${b.cityId}">🏢 Şubeyi Sat</button>`
                  : ''
              }
            </div>
          `;
        })
        .join('');

      return `
        ${subNav}
        <div class="card">
          <strong class="card-title">Yeni Şube Aç</strong>
          <div class="muted">Haritadan seçili şehir: <strong>${selCityName}</strong></div>
          <button class="btn primary" data-open-branch="${selectedCityId}" ${alreadyBranch || state.money < ECONOMY.branchOpenCost ? 'disabled' : ''}>
            ${alreadyBranch ? 'Bu Şehirde Şuben Var' : `${selCityName} Şubesini Aç (${ECONOMY.branchOpenCost.toLocaleString('tr-TR')} ₺)`}
          </button>
        </div>
        ${branchesHtml}
      `;
    }

    if (companySubTab === 'market') {
      const mkt = computeMarketShare(state);
      return `
        ${subNav}
        <div class="card">
          <div class="row">
            <strong class="card-title">Türkiye Sıralaman</strong>
            <strong style="font-size:18px; color:var(--accent);">#${mkt.playerRank} (%${mkt.playerSharePct.toFixed(1)})</strong>
          </div>
          <div class="muted">İhale: ${state.stats.completedTenders}/${TENDER_TEMPLATES.length} • Kontrat: ${state.stats.completedContracts} • İtibar: ${state.reputation}</div>
        </div>
        ${mkt.entries
          .map(
            (entry, idx) => `
              <div class="card" style="${entry.isPlayer ? 'border-color:var(--accent);' : ''}">
                <div class="row">
                  <strong>#${idx + 1} ${entry.name}</strong>
                  <strong>%${entry.sharePct.toFixed(1)}</strong>
                </div>
                <div class="muted">${entry.region} • ${entry.truckCount} Tır</div>
                <div class="progress-track"><div class="progress-fill" style="width:${Math.min(100, entry.sharePct * 2.5)}%; background:${entry.isPlayer ? 'var(--accent)' : '#3b82f6'};"></div></div>
              </div>
            `
          )
          .join('')}
      `;
    }

    if (companySubTab === 'bank') {
      const activeLoans = Object.values(state.loans);
      const loansHtml =
        activeLoans.length === 0
          ? '<p class="muted">Aktif kredi borcun yok.</p>'
          : activeLoans
              .map((loan) => {
                const pkg = LOAN_PACKAGE_MAP[loan.packageId];
                const earlyCost = Math.round(loan.remainingBalance * 0.95);
                return `
                  <div class="card">
                    <div class="row">
                      <strong class="card-title">${pkg.name}</strong>
                      <span class="badge ${loan.missedPayments > 0 ? 'danger' : ''}">${loan.missedPayments > 0 ? `⚠️ ${loan.missedPayments} Gecikmiş` : `${loan.remainingMonths} ay`}</span>
                    </div>
                    <div class="muted">Kalan: ${loan.remainingBalance.toLocaleString('tr-TR')} ₺ • Taksit: ${loan.monthlyPayment.toLocaleString('tr-TR')} ₺/ay</div>
                    <div class="filter-row">
                      ${
                        loan.missedPayments > 0
                          ? `<button class="btn primary" data-pay-overdue-loan="${loan.id}" ${state.money < Math.min(loan.monthlyPayment, loan.remainingBalance) ? 'disabled' : ''}>Geciken Taksiti Öde</button>`
                          : ''
                      }
                      <button class="btn" data-repay-loan="${loan.id}" ${state.money < earlyCost ? 'disabled' : ''}>Erken Kapat (${earlyCost.toLocaleString('tr-TR')} ₺)</button>
                    </div>
                  </div>
                `;
              })
              .join('');

      const offersHtml = LOAN_PACKAGES.map((pkg) => {
        const disabled =
          (pkg.requiresCompany && !state.companyName) ||
          state.creditScore < pkg.minCreditScore ||
          state.reputation < pkg.minReputation ||
          activeLoans.length >= ECONOMY.maxActiveLoans;
        const totalRepay = Math.round(pkg.principal * (1 + pkg.annualInterestRate * (pkg.termMonths / 12)));
        const monthly = Math.ceil(totalRepay / pkg.termMonths);
        return `
          <div class="card">
            <div class="row">
              <strong class="card-title">${pkg.name}</strong>
              <strong style="color:var(--success);">${pkg.principal.toLocaleString('tr-TR')} ₺</strong>
            </div>
            <div class="muted">${pkg.termMonths} ay • <strong>Yıllık %${Math.round(pkg.annualInterestRate * 100)} faiz</strong> • Taksit: ${monthly.toLocaleString('tr-TR')} ₺/ay</div>
            <div class="row">
              <span class="muted">Not: ${pkg.minCreditScore === 0 ? 'Mevcut Not' : pkg.minCreditScore} • İtibar: ${pkg.minReputation}</span>
              <button class="btn primary" data-take-loan="${pkg.id}" ${disabled ? 'disabled' : ''}>Kredi Çek</button>
            </div>
          </div>
        `;
      }).join('');

      const activeIns = state.insuranceTier ?? 'standard';
      const insuranceHtml = INSURANCE_TIERS.map((tier) => {
        const isCurrent = tier.id === activeIns;
        return `
          <div class="card" style="${isCurrent ? 'border:1px solid var(--accent);' : ''}">
            <div class="row">
              <strong class="card-title">${tier.name}</strong>
              <span class="tag">${tier.monthlyCostPerTruck.toLocaleString('tr-TR')} ₺/çekici/ay</span>
            </div>
            <div class="muted">${tier.description}</div>
            <div class="row" style="margin-top:4px;">
              <span class="muted">Kaza: %${Math.round(tier.accidentCoveragePct * 100)} • Arıza: %${Math.round(tier.breakdownCoveragePct * 100)}</span>
              <button class="btn ${isCurrent ? 'primary' : ''}" data-set-insurance="${tier.id}" ${isCurrent ? 'disabled' : ''}>${isCurrent ? 'Aktif Poliçe' : 'Seç'}</button>
            </div>
          </div>
        `;
      }).join('');

      return `
        ${subNav}
        <div class="card">
          <div class="stat-grid">
            <div class="stat-box"><div class="label">💳 Kredi Notun</div><div class="value" style="color:var(--accent);">${state.creditScore} / 100</div></div>
            <div class="stat-box"><div class="label">⭐ Şirket / Sürücü İtibarı</div><div class="value" style="color:var(--warning);">${state.reputation}</div></div>
          </div>
        </div>
        <strong class="card-title">🛡️ Filo Sigorta Poliçesi</strong>
        ${insuranceHtml}
        <strong class="card-title">Aktif Krediler (${activeLoans.length}/${ECONOMY.maxActiveLoans})</strong>
        ${loansHtml}
        <strong class="card-title">Kredi Paketleri</strong>
        ${offersHtml}
      `;
    }

    const fc = computeForecast(state);
    const netColor = fc.avgMonthlyNet >= 0 ? 'var(--success)' : 'var(--danger)';
    const st = state.stats;
    const revSpot = Math.round(st.revenueSpot ?? 0);
    const revTractor = Math.round(st.revenueTractorOnly ?? 0);
    const revContract = Math.round(st.revenueContract ?? 0);
    const revTender = Math.round(st.revenueTender ?? 0);
    const revFreelance = Math.round(st.revenueFreelance ?? 0);
    const revLife = Math.round(st.revenueLifeAssets ?? 0);
    const totRev = Math.round(st.totalRevenue);

    const expFuel = Math.round(st.totalFuelCost);
    const expToll = Math.round(st.totalTollCost);
    const expDrvSal = Math.round(st.expenseDriverSalary ?? st.totalSalaryCost);
    const expMgrSal = Math.round(st.expenseManagerSalary ?? 0);
    const expMaint = Math.round(st.expenseMaintenance ?? 0);
    const expRent = Math.round(st.expenseGarageRent ?? st.totalUpkeepCost);
    const expFees = Math.round(st.expenseTrainingAndFees ?? 0);
    const expIncidents = Math.round(st.expenseIncidents ?? 0);
    const expLiving = Math.round(st.expenseLivingCost ?? 0);
    const insSaved = Math.round(st.insuranceSavedTotal ?? 0);
    const expLoanInt = Math.round(st.totalLoanInterestPaid);
    const totExp = Math.round(st.totalFuelCost + st.totalTollCost + st.totalSalaryCost + st.totalUpkeepCost + st.totalLoanInterestPaid);
    const netTotal = totRev - totExp;

    return `
      ${subNav}
      <div class="card">
        <strong class="card-title">${t('forecastTitle')}</strong>
        <div class="stat-grid">
          <div class="stat-box"><div class="label">Sabit Gider</div><div class="value">${fc.nextMonthTotalFixed.toLocaleString('tr-TR')} ₺</div></div>
          <div class="stat-box"><div class="label">Ort. Aylık Net</div><div class="value" style="color:${netColor};">${fc.avgMonthlyNet >= 0 ? '+' : ''}${fc.avgMonthlyNet.toLocaleString('tr-TR')} ₺</div></div>
          <div class="stat-box"><div class="label">Filo Doluluk</div><div class="value">%${fc.fleetUtilizationPct}</div></div>
          <div class="stat-box"><div class="label">Boş Dönüş</div><div class="value">%${fc.deadheadRatioPct}</div></div>
        </div>
      </div>
      <div class="card">
        <strong class="card-title">Ayrıntılı Gelir / Gider Özeti</strong>
        <div class="v2-fin-section">Gelirler</div>
        <div class="v2-fin-row"><span class="muted">Spot Yükler (Tam Filo)</span><strong style="color:var(--success);">+${revSpot.toLocaleString('tr-TR')} ₺</strong></div>
        <div class="v2-fin-row"><span class="muted">Çekici Kiralama</span><strong style="color:var(--success);">+${revTractor.toLocaleString('tr-TR')} ₺</strong></div>
        <div class="v2-fin-row"><span class="muted">Kontratlar</span><strong style="color:var(--success);">+${revContract.toLocaleString('tr-TR')} ₺</strong></div>
        <div class="v2-fin-row"><span class="muted">Büyük İhaleler</span><strong style="color:var(--success);">+${revTender.toLocaleString('tr-TR')} ₺</strong></div>
        <div class="v2-fin-row"><span class="muted">Serbest Şoför</span><strong style="color:var(--success);">+${revFreelance.toLocaleString('tr-TR')} ₺</strong></div>
        ${revLife > 0 ? `<div class="v2-fin-row"><span class="muted">Kişisel Varlık Kira/Temettü</span><strong style="color:var(--success);">+${revLife.toLocaleString('tr-TR')} ₺</strong></div>` : ''}
        <div class="v2-divider-row"><strong>Toplam Gelir</strong><strong style="color:var(--success);">+${totRev.toLocaleString('tr-TR')} ₺</strong></div>

        <div class="v2-fin-section" style="margin-top:6px;">Giderler</div>
        <div class="v2-fin-row"><span class="muted">Yakıt / Mazot</span><strong style="color:var(--danger);">-${expFuel.toLocaleString('tr-TR')} ₺</strong></div>
        <div class="v2-fin-row"><span class="muted">Otoyol HGS Ücretleri</span><strong style="color:var(--danger);">-${expToll.toLocaleString('tr-TR')} ₺</strong></div>
        <div class="v2-fin-row"><span class="muted">Şoför Maaş &amp; Prim</span><strong style="color:var(--danger);">-${expDrvSal.toLocaleString('tr-TR')} ₺</strong></div>
        <div class="v2-fin-row"><span class="muted">Şube Müdürü Maaşları</span><strong style="color:var(--danger);">-${expMgrSal.toLocaleString('tr-TR')} ₺</strong></div>
        <div class="v2-fin-row"><span class="muted">Km Bakım &amp; Lastik</span><strong style="color:var(--danger);">-${expMaint.toLocaleString('tr-TR')} ₺</strong></div>
        <div class="v2-fin-row"><span class="muted">Garaj Kirası &amp; Sabit Gider</span><strong style="color:var(--danger);">-${expRent.toLocaleString('tr-TR')} ₺</strong></div>
        <div class="v2-fin-row"><span class="muted">Eğitim, İşe Alım &amp; Ceza</span><strong style="color:var(--danger);">-${expFees.toLocaleString('tr-TR')} ₺</strong></div>
        ${expLiving > 0 ? `<div class="v2-fin-row"><span class="muted">Kişisel Yaşam &amp; Kira</span><strong style="color:var(--danger);">-${expLiving.toLocaleString('tr-TR')} ₺</strong></div>` : ''}
        <div class="v2-fin-row"><span class="muted">Kaza &amp; Arıza (${st.incidentAccidentCount ?? 0} kaza, ${st.incidentBreakdownCount ?? 0} arıza)</span><strong style="color:var(--danger);">-${expIncidents.toLocaleString('tr-TR')} ₺</strong></div>
        <div class="v2-fin-row"><span class="muted">Kredi Faizi</span><strong style="color:var(--danger);">-${expLoanInt.toLocaleString('tr-TR')} ₺</strong></div>
        ${insSaved > 0 ? `<div class="v2-fin-row" style="color:var(--success);"><span>Sigortanın Karşıladığı Hasar</span><strong>+${insSaved.toLocaleString('tr-TR')} ₺</strong></div>` : ''}
        <div class="v2-divider-row"><strong>Toplam Gider</strong><strong style="color:var(--danger);">-${totExp.toLocaleString('tr-TR')} ₺</strong></div>

        <div class="v2-divider-row" style="font-size:14.5px;padding-top:10px;">
          <strong>Net Kâr / Zarar</strong>
          <strong style="color:${netTotal >= 0 ? 'var(--success)' : 'var(--danger)'};">${netTotal >= 0 ? '+' : ''}${netTotal.toLocaleString('tr-TR')} ₺</strong>
        </div>
      </div>
      ${renderRevenueExpenseChart(state.history, state.currentMonthRevenue, state.currentMonthExpenses)}
      ${renderBalanceChart(state.history, state.money)}
    `;
  }

  function renderMenuSection(showSubNav = true): string {
    const subNav = showSubNav
      ? `
      <div class="subtabs-scroll">
        <button class="btn ${menuSubTab === 'profile' ? 'primary' : ''}" data-menu-sub="profile">👤 Ben</button>
        <button class="btn ${menuSubTab === 'alerts' ? 'primary' : ''}" data-menu-sub="alerts">🔔 Uyarılar</button>
        <button class="btn ${menuSubTab === 'achievements' ? 'primary' : ''}" data-menu-sub="achievements">🏆 Başarımlar</button>
        <button class="btn ${menuSubTab === 'saves' ? 'primary' : ''}" data-menu-sub="saves">💾 Kayıtlar</button>
        <button class="btn ${menuSubTab === 'settings' ? 'primary' : ''}" data-menu-sub="settings">⚙️ Ayarlar</button>
        <button class="btn ${menuSubTab === 'guide' ? 'primary' : ''}" data-menu-sub="guide">📖 Rehber</button>
        <button class="btn" data-return-welcome="1">🏠 Ana Menü</button>
      </div>
    `
      : '';

    if (menuSubTab === 'alerts') {
      const liveAlerts = computeLiveAlerts(state);
      const liveHtml =
        liveAlerts.length === 0
          ? '<div class="card"><p class="muted">Aktif uyarı yok.</p></div>'
          : liveAlerts
              .map(
                (a) => `
                  <div class="card" style="border-color:${a.severity === 'critical' ? 'var(--danger)' : 'var(--warning)'};">
                    <div class="row">
                      <strong class="card-title">${a.severity === 'critical' ? '🚨' : '⚠️'} ${a.title}</strong>
                      <button class="btn" style="min-height:32px; padding:4px 10px;" data-jump-section="${a.targetTab}">Git</button>
                    </div>
                    <div class="muted">${a.message}</div>
                  </div>
                `
              )
              .join('');

      const logHtml = state.notifications
        .slice(0, 15)
        .map(
          (ev) => `
            <div class="card">
              <div class="row"><strong class="card-title">${ev.title}</strong><span class="muted">${ev.gameDate}</span></div>
              <div class="muted">${ev.message}</div>
            </div>
          `
        )
        .join('');

      return `${subNav}<strong class="card-title">Canlı Uyarılar (${liveAlerts.length})</strong>${liveHtml}<strong class="card-title">Şirket Günlüğü</strong>${logHtml}`;
    }

    if (menuSubTab === 'saves') {
      const slotMap = new Map(saveSlots.map((s) => [s.slotId, s]));
      const autoOn = state.autoSaveEnabled !== false;
      const autoFreq = state.autoSaveFrequency ?? 'weekly';
      const compactRowStyle =
        'display:flex;align-items:center;justify-content:space-between;gap:8px;padding:7px 10px;border:1px solid var(--border-color);border-radius:10px;background:var(--bg-card);';
      const compactBtnStyle = 'min-height:28px;padding:4px 10px;font-size:11.5px;';

      const autoRows = ['auto_1', 'auto_2']
        .map((id, i) => {
          const meta = slotMap.get(id);
          return `
            <div style="${compactRowStyle}">
              <div style="min-width:0;">
                <div style="font-size:12.5px;font-weight:700;">🔄 Oto #${i + 1}</div>
                <div class="muted" style="font-size:11px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${meta ? `${meta.gameDate} • ${Math.round(meta.money).toLocaleString('tr-TR')} ₺` : 'Boş'}</div>
              </div>
              <button class="btn" style="${compactBtnStyle}" data-load-slot="${id}" ${meta ? '' : 'disabled'}>Yükle</button>
            </div>
          `;
        })
        .join('');

      const manualRows = ['manual_1', 'manual_2', 'manual_3']
        .map((id, i) => {
          const meta = slotMap.get(id);
          return `
            <div style="${compactRowStyle}">
              <div style="min-width:0;">
                <div style="font-size:12.5px;font-weight:700;">💾 Slot #${i + 1}</div>
                <div class="muted" style="font-size:11px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${meta ? `${meta.gameDate} • ${Math.round(meta.money).toLocaleString('tr-TR')} ₺` : 'Boş'}</div>
              </div>
              <div style="display:flex;gap:6px;flex-shrink:0;">
                <button class="btn primary" style="${compactBtnStyle}" data-save-slot="${id}">Kaydet</button>
                <button class="btn" style="${compactBtnStyle}" data-load-slot="${id}" ${meta ? '' : 'disabled'}>Yükle</button>
              </div>
            </div>
          `;
        })
        .join('');

      return `
        ${subNav}
        <div class="card" style="padding:8px 10px;gap:6px;">
          <div class="row">
            <strong style="font-size:12.5px;">🔄 Otomatik Kayıt</strong>
            <input type="checkbox" id="autosave-enabled-toggle" style="cursor:pointer;" ${autoOn ? 'checked' : ''} />
          </div>
          <div class="filter-row" style="gap:4px;">
            <button class="filter-btn ${autoFreq === 'daily' ? 'active' : ''}" data-autosave-freq="daily">Her Gün</button>
            <button class="filter-btn ${autoFreq === 'weekly' ? 'active' : ''}" data-autosave-freq="weekly">Haftada Bir</button>
            <button class="filter-btn ${autoFreq === 'monthly' ? 'active' : ''}" data-autosave-freq="monthly">Ayda Bir</button>
          </div>
        </div>
        <div style="display:flex;flex-direction:column;gap:5px;">
          <strong class="muted" style="font-size:11.5px;">Otomatik Kayıtlar</strong>
          ${autoRows}
          <strong class="muted" style="font-size:11.5px;margin-top:4px;">Manuel Kayıtlar</strong>
          ${manualRows}
        </div>
        <div class="card" style="padding:8px 10px;gap:6px;">
          <div class="subtabs">
            <button class="btn" style="${compactBtnStyle}" data-export-json="1">JSON İndir</button>
            <button class="btn" style="${compactBtnStyle}" data-import-json="1">JSON Yükle</button>
          </div>
        </div>
      `;
    }

    if (menuSubTab === 'achievements') {
      const unlocked = new Set(state.unlockedAchievements);
      return `
        ${subNav}
        <div class="card"><div class="row"><strong>Başarımlar</strong><strong>${unlocked.size} / ${ACHIEVEMENTS.length}</strong></div></div>
        <div class="ach-grid">
          ${ACHIEVEMENTS.map(
            (a) => `
              <div class="ach-card ${unlocked.has(a.id) ? 'unlocked' : ''}">
                <div style="font-size:20px;">${a.icon}</div>
                <strong style="font-size:12.5px;">${a.title}</strong>
                <div class="muted">${a.description}</div>
              </div>
            `
          ).join('')}
        </div>
      `;
    }

    if (menuSubTab === 'guide') {
      const navHtml = `<div class="filter-row" style="margin-bottom:6px;">${HOW_TO_PLAY_TABS.map(
        (tb, idx) =>
          `<button class="filter-btn ${idx === guideTabIndex ? 'active' : ''}" data-guide-inline-tab="${idx}">${tb.title}</button>`
      ).join('')}</div>`;
      return `
        ${subNav}
        <div class="card">
          <strong class="card-title">📖 Anadolu Lojistik — Nasıl Oynanır?</strong>
          ${navHtml}
          <div class="muted" style="font-size:12.5px;line-height:1.55;display:flex;flex-direction:column;gap:8px;">
            ${HOW_TO_PLAY_TABS[guideTabIndex].body}
          </div>
        </div>
      `;
    }

    if (menuSubTab === 'settings') {
      const themeSwatches: Record<AppTheme, [string, string, string]> = {
        night_highway: ['#090f1d', '#16233d', '#f59e0b'],
        emerald_copper: ['#0b3d2e', '#ffffff', '#d97706'],
        crimson_slate: ['#18181b', '#ffffff', '#e11d48'],
        light: ['#e2e8f0', '#ffffff', '#d97706'],
        dark: ['#081426', '#1e293b', '#f59e0b'],
      };
      const themeBtns = APP_THEMES.map((td) => {
        const sw = themeSwatches[td.id];
        return `
          <button class="v2-theme-card ${theme === td.id ? 'active' : ''}" data-set-theme="${td.id}">
            <div class="v2-swatches">
              <span class="v2-swatch" style="background:${sw[0]};"></span>
              <span class="v2-swatch" style="background:${sw[1]};"></span>
              <span class="v2-swatch" style="background:${sw[2]};"></span>
            </div>
            <span>${td.label}</span>
          </button>
        `;
      }).join('');
      return `
        ${subNav}
        <div class="card">
          <strong class="card-title">Tasarım Teması</strong>
          <div class="v2-theme-grid">
            ${themeBtns}
          </div>
          <strong class="card-title" style="margin-top:4px;">Genel Ayarlar</strong>
          <div style="display:flex;flex-direction:column;gap:8px;">
            <button id="modern-sound-btn" class="btn" style="width:100%;justify-content:space-between;"><span>Ses Efektleri</span><strong>${sound.isEnabled() ? 'Açık' : 'Kapalı'}</strong></button>
            <label class="row" style="padding:9px 11px;border:1px solid var(--border-color);border-radius:11px;background:var(--bg-soft);cursor:pointer;font-size:13px;">
              <span>Kritik uyarıda oyunu duraklat</span>
              <input type="checkbox" id="auto-pause-toggle" ${state.autoPauseOnCritical ? 'checked' : ''} />
            </label>
          </div>
          <button id="open-map-editor" class="btn primary">Harita Editörünü Aç (Yol/Şehir Düzenle)</button>
          <button id="pwa-install" class="btn primary" style="display:${deferredInstallPrompt ? 'inline-flex' : 'none'};">Uygulamayı Cihaza Kur</button>
        </div>
      `;
    }

    const p = state.drivers['player'];
    const pCity = CITY_MAP[p.cityId]?.name ?? p.cityId;
    if (busDestCityId === p.cityId) {
      const alt = CITIES.find((c) => c.id !== p.cityId);
      if (alt) busDestCityId = alt.id;
    }
    const cityOpts = CITIES.filter((c) => c.id !== p.cityId)
      .map((c) => `<option value="${c.id}" ${c.id === busDestCityId ? 'selected' : ''}>${c.name}</option>`)
      .join('');
    const busRoute = findRoute(p.cityId, busDestCityId);
    const busCost = busRoute
      ? Math.round(ECONOMY.driverTransferCostBase + busRoute.totalDistanceKm * ECONOMY.driverTransferCostPerKm)
      : 0;
    const busHours = busRoute ? Math.max(1, Math.ceil(busRoute.totalDistanceKm / ECONOMY.driverTransferSpeedKmh)) : 0;
    const canTakeBus = !p.activeTripId && !p.assignedTruckId && Boolean(busRoute) && state.money >= busCost;
    const pWeekly = p.weeklyDriveHours ?? 0;
    const pBiweekly = (p.prevWeekDriveHours ?? 0) + pWeekly;
    const pCont = p.continuousDriveHours ?? 0;
    const pStatusInfo = getDriverStatusInfo(state, p);
    const isResting = pStatusInfo.code === 'resting' || pStatusInfo.code === 'on_leave' || pStatusInfo.code === 'needs_weekly_rest';
    const isLoading = pStatusInfo.code === 'loading';
    const isWorking = pStatusInfo.code === 'on_trip';

    const isOnLeave = pStatusInfo.code === 'on_leave' || pStatusInfo.code === 'needs_weekly_rest';
    const cleanStatusText = (state.gameMode === 'easy' && pStatusInfo.canTakeJob ? 'Müsait' : pStatusInfo.label).replace(/^[^\p{L}\p{N}]+/u, '').trim();
    const statusToneClass = isWorking || pStatusInfo.canTakeJob ? 'ok' : isResting || isOnLeave || isLoading ? 'warn' : '';

    const profileNav = `
      <div class="v2-top-strip">
        <div class="v2-seg">
          <button class="v2-seg-btn ${profileSubTab === 'info' ? 'active' : ''}" data-profile-sub="info">Sürücü Profili</button>
          <button class="v2-seg-btn ${profileSubTab === 'life' ? 'active' : ''}" data-profile-sub="life">Hayat</button>
        </div>
        <span class="v2-status-pill ${statusToneClass}">
          <span class="v2-status-dot"></span>
          <span>${cleanStatusText}</span>
        </span>
      </div>
    `;

    if (profileSubTab === 'life') {
      const life = state.life;
      if (!state.lifeModeEnabled || !life) {
        return `
          ${subNav}
          ${profileNav}
          <div class="card">
            <strong class="card-title">Hayat Modunu Aktifleştir</strong>
            <p class="muted">Sürücünün kişisel hayatını, kira/yaşam giderlerini, ilişki/evlilik sürecini ve ev/araba/arsa/hisse yatırımlarını yönet.</p>
            <label class="muted" style="font-size:11.5px;">Ad Soyad</label>
            <input id="life-fullname" class="select" type="text" value="${p.name === 'Kurucu Şoför' ? 'Ahmet Yılmaz' : p.name}" />
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
              <div>
                <label class="muted" style="font-size:11.5px;">Cinsiyet</label>
                <select id="life-gender" class="select">
                  <option value="male">Erkek</option>
                  <option value="female">Kadın</option>
                </select>
              </div>
              <div>
                <label class="muted" style="font-size:11.5px;">Yaş</label>
                <input id="life-age" class="select" type="number" min="18" max="70" value="28" />
              </div>
            </div>
            <button class="btn primary" data-enable-life="1">Hayat Modunu Başlat</button>
          </div>
        `;
      }

      const genderLabel = life.gender === 'male' ? 'Erkek' : 'Kadın';
      const housingShort = life.housing === 'owned' ? 'Ev Sahibi' : 'Kiracı';
      const canMarry = life.relationshipStatus === 'dating' && life.relationshipLevel >= 90;
      const totalLiving = (life.housing === 'rent' ? life.monthlyRent : 0) + life.monthlyFood + life.monthlyClothing + life.monthlyBills;
      const totalPassiveIncome = life.assets.reduce((acc, a) => acc + (a.monthlyIncome ?? 0), 0);
      const assetsHtml =
        life.assets.length === 0
          ? '<div class="muted" style="font-size:12px;">Henüz kişisel varlığın yok.</div>'
          : life.assets
              .map((ast) => {
                const diffPct = ast.purchasePrice > 0 ? ((ast.currentValue - ast.purchasePrice) / ast.purchasePrice) * 100 : 0;
                const diffColor = diffPct >= 0 ? 'var(--success)' : 'var(--danger)';
                const diffStr = `${diffPct >= 0 ? '+' : ''}%${Math.abs(diffPct).toFixed(1)}`;
                return `
                  <div class="v2-soft" style="flex-direction:row;align-items:center;justify-content:space-between;padding:9px 11px;">
                    <div style="min-width:0;">
                      <strong style="font-size:12.5px;display:block;">${ast.name}</strong>
                      <span class="muted" style="font-size:11.5px;font-variant-numeric:tabular-nums;">${ast.currentValue.toLocaleString('tr-TR')} ₺${ast.monthlyIncome ? ` • +${ast.monthlyIncome.toLocaleString('tr-TR')} ₺/ay` : ''}${ast.kind === 'car' ? ' • İlişki bonusu' : ''}</span>
                    </div>
                    <div style="display:flex;align-items:center;gap:8px;flex-shrink:0;">
                      <span style="font-size:11.5px;font-weight:700;color:${diffColor};font-variant-numeric:tabular-nums;">${diffStr}</span>
                      <button class="btn" style="min-height:28px;padding:3px 9px;font-size:11px;" data-sell-life-asset="${ast.id}">Sat</button>
                    </div>
                  </div>
                `;
              })
              .join('');

      const relBlock =
        life.relationshipStatus === 'single'
          ? `<div class="v2-divider-row"><span class="muted">İlişki Durumu</span><strong>Bekâr</strong></div>`
          : `
            <div style="padding-top:9px;border-top:1px solid var(--divider);display:flex;flex-direction:column;gap:6px;">
              <div class="row" style="font-size:12px;">
                <span class="muted">${life.relationshipStatus === 'married' ? 'Eş' : 'İlişki'}: ${life.partnerName}</span>
                <strong style="color:var(--accent);font-variant-numeric:tabular-nums;">%${life.relationshipLevel}${canMarry ? ' • Evliliğe Hazır' : life.relationshipStatus === 'married' ? ' • Evli' : ''}</strong>
              </div>
              <div class="progress-track" style="height:6px;"><div class="progress-fill" style="width:${Math.min(100, life.relationshipLevel)}%;"></div></div>
            </div>
          `;

      return `
        ${subNav}
        ${profileNav}
        <div class="card">
          <div class="row">
            <div>
              <div class="card-title" style="font-size:15.5px;">${life.fullName}</div>
              <div class="muted" style="font-size:12px;">${life.age} yaş • ${genderLabel} • ${housingShort}</div>
            </div>
            <span class="v2-status-pill ok">Mutluluk %${life.happiness}</span>
          </div>
          ${relBlock}
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
            <div class="v2-soft" style="gap:2px;padding:9px 11px;">
              <span class="muted" style="font-size:11px;">Aile / Arkadaş</span>
              <strong style="font-size:13px;font-variant-numeric:tabular-nums;">%${life.familyScore} • %${life.friendsScore}</strong>
            </div>
            <div class="v2-soft" style="gap:2px;padding:9px 11px;">
              <span class="muted" style="font-size:11px;">Aylık Yaşam</span>
              <strong style="font-size:13px;color:var(--danger);font-variant-numeric:tabular-nums;">-${totalLiving.toLocaleString('tr-TR')} ₺/ay</strong>
            </div>
          </div>
          <div class="muted" style="font-size:11.5px;">
            ${life.housing === 'rent' ? `Kira: ${life.monthlyRent.toLocaleString('tr-TR')} ₺ • ` : ''}Beslenme: ${life.monthlyFood.toLocaleString('tr-TR')} ₺ • Giyim: ${life.monthlyClothing.toLocaleString('tr-TR')} ₺ • Fatura: ${life.monthlyBills.toLocaleString('tr-TR')} ₺
          </div>
          ${canMarry ? `<button class="btn primary" style="width:100%;" data-marry-partner="1">Evlilik Teklifi Et (120.000 ₺)</button>` : ''}
          ${life.relationshipStatus === 'single' ? `<button class="btn primary" style="width:100%;" data-meet-partner="1">Yeni Biriyle Tanış (2.500 ₺)</button>` : ''}
          <div class="filter-row">
            ${life.relationshipStatus !== 'single' ? `<button class="btn" style="flex:1;min-height:36px;font-size:12px;" data-spend-time="partner">İlişki (4K ₺)</button>` : ''}
            <button class="btn" style="flex:1;min-height:36px;font-size:12px;" data-spend-time="family">Aile (3K ₺)</button>
            <button class="btn" style="flex:1;min-height:36px;font-size:12px;" data-spend-time="friends">Arkadaş (2.5K ₺)</button>
          </div>
        </div>
        <div class="card">
          <div class="row">
            <strong class="card-title">Varlıklarım &amp; Yatırım</strong>
            ${totalPassiveIncome > 0 ? `<strong style="font-size:12.5px;color:var(--success);font-variant-numeric:tabular-nums;">+${totalPassiveIncome.toLocaleString('tr-TR')} ₺/ay</strong>` : ''}
          </div>
          <div style="display:flex;flex-direction:column;gap:6px;">${assetsHtml}</div>
          <div class="v2-fin-section" style="margin-top:4px;">Yatırım Satın Al</div>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;">
            ${LIFE_ASSET_CATALOG.map(
              (a) =>
                `<button class="btn" style="min-height:38px;padding:6px 8px;font-size:11.5px;flex-direction:column;gap:1px;" data-buy-life-asset="${a.id}" ${state.money < a.price ? 'disabled' : ''}><span>${a.name}</span><span class="muted" style="font-size:10.5px;">${(a.price / 1000).toLocaleString('tr-TR')}K ₺</span></button>`
            ).join('')}
          </div>
        </div>
      `;
    }

    const pActiveTrip = p.activeTripId ? state.activeTrips[p.activeTripId] : undefined;
    const pLiveSeg = pActiveTrip ? getTripSegmentState(state, pActiveTrip) : null;
    const pRemKm = pActiveTrip ? Math.max(0, Math.round(pActiveTrip.totalDistanceKm - pActiveTrip.traveledKm)) : 0;
    const pEtaHours = pActiveTrip ? Math.max(1, Math.ceil(pRemKm / Math.max(pActiveTrip.avgSpeedKmh, 20))) : 0;
    const pLiveSpeed = pActiveTrip && !isLoading && !isResting && !isOnLeave ? Math.round(pLiveSeg?.speedKmh ?? 0) : 0;
    const pProgressPct = pActiveTrip
      ? Math.min(100, Math.max(0, Math.round((pActiveTrip.traveledKm / Math.max(1, pActiveTrip.totalDistanceKm)) * 100)))
      : 0;
    const pLevel = Math.max(1, Math.floor(p.completedJobs / 5) + 1);

    const activeTripBox = pActiveTrip
      ? `
        <div class="v2-soft">
          <div class="row" style="font-size:12.5px;font-weight:700;">
            <span>${CITY_MAP[pActiveTrip.originCityId]?.name ?? pActiveTrip.originCityId} → ${CITY_MAP[pActiveTrip.destCityId]?.name ?? pActiveTrip.destCityId}</span>
            <span style="color:var(--accent);font-variant-numeric:tabular-nums;">${pLiveSpeed} km/s</span>
          </div>
          <div class="progress-track" style="height:7px;"><div class="progress-fill" style="width:${pProgressPct}%;"></div></div>
          <div class="row muted" style="font-size:11.5px;font-variant-numeric:tabular-nums;">
            <span>Kalan: ${pRemKm} km • ${pActiveTrip.cargoName}</span>
            <span>Tahmini: ~${pEtaHours} saat</span>
          </div>
        </div>
      `
      : '';

    const tachoSection =
      state.gameMode === 'easy'
        ? `<div class="v2-divider-row"><span class="muted">Takograf &amp; Mevzuat</span><strong style="color:var(--success);">Kolay Mod (Sınırsız)</strong></div>`
        : `
          <div class="v2-tacho-grid">
            <div class="v2-tacho-row"><span class="muted">Kesintisiz</span><strong>${pCont.toFixed(1)} / 4.5 saat</strong></div>
            <div class="v2-tacho-row"><span class="muted">Günlük</span><strong>${p.driveHoursSinceRest.toFixed(1)} / 9 saat</strong></div>
            <div class="v2-tacho-row"><span class="muted">Haftalık</span><strong style="color:var(--accent-secondary);">${pWeekly.toFixed(1)} / ${ECONOMY.tachographWeeklyMaxHours} saat</strong></div>
            <div class="v2-tacho-row"><span class="muted">2 Haftalık</span><strong style="color:var(--accent-secondary);">${pBiweekly.toFixed(1)} / ${ECONOMY.tachographBiweeklyMaxHours} saat</strong></div>
          </div>
          <div class="v2-divider-row">
            <span class="muted">Kesintisiz Sürüş Günü</span>
            <strong style="color:${(p.consecutiveDriveDays ?? 0) >= ECONOMY.maxConsecutiveDriveDays ? 'var(--danger)' : 'var(--accent)'};">${p.consecutiveDriveDays ?? 0} / ${ECONOMY.maxConsecutiveDriveDays} gün</strong>
          </div>
        `;

    return `
      ${subNav}
      ${profileNav}
      <div class="card">
        <div class="row" style="align-items:flex-start;">
          <div style="min-width:0;">
            <div class="card-title" style="font-size:16px;">${p.name}</div>
            <div class="muted" style="font-size:12px;">${state.companyName ? 'Kurucu Sürücü' : 'Serbest Sürücü'} • Seviye ${pLevel}</div>
          </div>
          ${
            pActiveTrip
              ? `<button type="button" class="v2-loc-btn" data-focus-active-trip="${pActiveTrip.id}" title="Yoldaki konumu haritada göster">Yolda (Harita)</button>`
              : `<button type="button" class="v2-loc-btn" data-open-city-jobs="${p.cityId}" title="Bu şehirdeki iş ilanlarını aç">📍 ${pCity}</button>`
          }
        </div>
        ${activeTripBox}
        ${tachoSection}
      </div>

      <div class="v2-kpi-3">
        <div class="v2-kpi-card">
          <div class="v2-kpi-label">İtibar</div>
          <div class="v2-kpi-val" style="color:var(--accent);">${state.reputation}</div>
        </div>
        <div class="v2-kpi-card">
          <div class="v2-kpi-label">Kredi Notu</div>
          <div class="v2-kpi-val" style="color:var(--success);">${state.creditScore} / 100</div>
        </div>
        <div class="v2-kpi-card">
          <div class="v2-kpi-label">Seferler</div>
          <div class="v2-kpi-val">${p.completedJobs} / ${state.stats.completedJobs}</div>
        </div>
      </div>

      <div class="card">
        <strong class="card-title">Şehirlerarası Otobüs Transferi</strong>
        <select id="profile-bus-city" class="select">${cityOpts}</select>
        <div class="row">
          <span class="muted" style="font-variant-numeric:tabular-nums;">${busRoute ? `${busRoute.totalDistanceKm} km • ~${busHours} saat • ${busCost.toLocaleString('tr-TR')} ₺` : 'Rota yok'}</span>
          <button class="btn primary" data-transfer-driver="player" data-dest="${busDestCityId}" ${canTakeBus ? '' : 'disabled'}>Bilet Al</button>
        </div>
      </div>
    `;
  }

  function renderSheet(): void {
    if (activeNav === 'ben') {
      sheetTitle.textContent = '👤 Ben';
      menuSubTab = 'profile';
      sheetBody.innerHTML = renderMenuSection(false);
    } else if (activeNav === 'jobs') {
      sheetTitle.textContent = '📦 İşler ve İhaleler';
      sheetBody.innerHTML = renderJobsSection();
    } else if (activeNav === 'fleet') {
      sheetTitle.textContent = '🚛 Filo ve Seferler';
      sheetBody.innerHTML = renderFleetSection();
    } else if (activeNav === 'company') {
      sheetTitle.textContent = '🏢 Şirket ve Finans';
      sheetBody.innerHTML = renderCompanySection();
    } else if (activeNav === 'menu') {
      sheetTitle.textContent = '☰ Menü';
      sheetBody.innerHTML = renderMenuSection(true);
    }
  }

  function handleFocusPlayerAction(): void {
    sound.playClick();
    menuSubTab = 'profile';
    openSection('ben');
  }

  // ---- Olay Dinleyicileri ----
  bottomNav.addEventListener('click', (e) => {
    const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-nav]');
    if (!btn?.dataset.nav) return;
    sound.playClick();
    openSection(btn.dataset.nav as NavSection, true);
  });

  document.getElementById('sheet-close')!.addEventListener('click', () => {
    sound.playClick();
    openSection('map');
  });
  sheetBackdrop.addEventListener('click', () => openSection('map'));

  document.getElementById('legend-toggle')!.addEventListener('click', () => {
    document.getElementById('map-legend')!.classList.toggle('collapsed');
  });
  document.getElementById('zoom-in')!.addEventListener('click', () => mapRenderer.zoomBy(1.25));
  document.getElementById('zoom-out')!.addEventListener('click', () => mapRenderer.zoomBy(0.8));
  document.getElementById('zoom-fit')!.addEventListener('click', () => mapRenderer.fitTurkey());
  document.getElementById('center-player')!.addEventListener('click', () => {
    sound.playClick();
    mapRenderer.focusOnPlayer(state);
  });
  document.getElementById('focus-player')!.addEventListener('click', handleFocusPlayerAction);

  hudTripsPill.addEventListener('click', () => {
    fleetSubTab = 'trips';
    openSection('fleet');
  });

  criticalPill.addEventListener('click', () => {
    menuSubTab = 'alerts';
    openSection('menu');
  });

  hudChips.addEventListener('click', (e) => {
    const themeBtn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-hud-theme]');
    if (themeBtn) {
      toggleTheme();
      return;
    }
    const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-hud-jump]');
    if (!btn?.dataset.hudJump) return;
    const [sec, sub] = btn.dataset.hudJump.split(':');
    if (sec === 'company') {
      companySubTab = (sub as CompanySubTab) ?? 'overview';
      openSection('company');
    } else if (sec === 'menu') {
      menuSubTab = (sub as MenuSubTab) ?? 'alerts';
      openSection('menu');
    }
  });

  function formatErr(err?: string): string {
    if (err === 'exceeds_weekly_hours') return 'Çalışma süresini aşıyor! (Haftalık 56s AETR sınırı)';
    if (err === 'exceeds_biweekly_hours') return 'İki haftalık toplam 90 saat sınırını aşıyor!';
    if (err === 'driver_needs_weekly_rest') return '6 gün sürüş doldu; 24s hafta tatili gerekli!';
    if (err === 'driver_on_leave') return 'Şoför 24 saatlik hafta tatilinde!';
    if (err === 'insufficient_funds') return 'Bakiye yetersiz!';
    if (err === 'branch_has_trucks') return 'Şubeyi satmak için önce bağlı çekicileri taşı/sat.';
    if (err === 'branch_has_staff') return 'Şubeyi satmak için önce müdür ve ustayı görevden al.';
    if (err === 'cannot_sell_hq') return 'Ana Merkez satılamaz.';
    if (err === 'requires_garage_level_3') return 'Tamirhane için şube Sv.3 olmalı.';
    return err ? `Hata: ${err}` : 'İşlem yapılamadı.';
  }

  function openCustomModal(
    title: string,
    bodyHtml: string,
    onAction?: (btn: HTMLButtonElement, close: () => void) => void
  ): void {
    const existing = document.getElementById('al-custom-modal');
    existing?.remove();
    const wrap = document.createElement('div');
    wrap.id = 'al-custom-modal';
    wrap.className = 'confirm-overlay open';
    wrap.style.zIndex = '10010';
    wrap.innerHTML = `
      <div class="confirm-dialog" style="max-width:460px;max-height:84vh;overflow-y:auto;">
        <div class="row" style="margin-bottom:8px;">
          <strong class="card-title" style="font-size:15px;">${title}</strong>
          <button class="sheet-close-btn" style="min-height:30px;padding:3px 9px;" data-modal-close="1">✕</button>
        </div>
        <div style="display:flex;flex-direction:column;gap:8px;">${bodyHtml}</div>
      </div>
    `;
    const close = () => wrap.remove();
    wrap.addEventListener('click', (ev) => {
      if (ev.target === wrap) {
        close();
        return;
      }
      const btn = (ev.target as HTMLElement).closest<HTMLButtonElement>('button');
      if (!btn) return;
      if (btn.dataset.modalClose) {
        close();
        return;
      }
      onAction?.(btn, close);
    });
    document.body.appendChild(wrap);
  }

  function openHowToPlayGuide(activeTab = 0): void {
    const navHtml = `<div class="filter-row" style="margin-bottom:6px;">${HOW_TO_PLAY_TABS.map(
      (tb, idx) =>
        `<button class="filter-btn ${idx === activeTab ? 'active' : ''}" data-guide-tab="${idx}">${tb.title}</button>`
    ).join('')}</div>`;
    openCustomModal(
      '📖 Anadolu Lojistik — Nasıl Oynanır?',
      `${navHtml}
       <div class="muted" style="font-size:12.5px;line-height:1.55;min-height:140px;">${HOW_TO_PLAY_TABS[activeTab].body}</div>
       <button class="btn primary" data-modal-close="1">Anladım, Kapat</button>`,
      (mBtn) => {
        if (mBtn.dataset.guideTab !== undefined) {
          openHowToPlayGuide(Number(mBtn.dataset.guideTab));
        }
      }
    );
    localStorage.setItem('al_guide_seen_v2', '1');
  }

  contextCard.addEventListener('click', (e) => {
    const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('button');
    if (!btn) return;
    if (btn.dataset.ctxClose) {
      sound.playClick();
      closeContextCard();
      return;
    }
    if (btn.dataset.ctxJobs) {
      selectedCityId = btn.dataset.ctxJobs;
      mapRenderer.setSelectedCity(selectedCityId);
      jobsSubTab = 'spot';
      openSection('jobs');
      return;
    }
    if (btn.dataset.ctxBus) {
      const res = transferDriver(state, 'player', btn.dataset.ctxBus);
      showToast(res.ok ? 'Otobüs transferi başladı!' : formatErr(res.error));
      renderHud();
      renderContextCard();
      return;
    }
    if (btn.dataset.ctxBranch) {
      const res = openBranch(state, btn.dataset.ctxBranch);
      showToast(res.ok ? 'Yeni şube açıldı!' : formatErr(res.error));
      renderHud();
      renderContextCard();
      return;
    }
    if (btn.dataset.ctxFollow) {
      const tid = btn.dataset.ctxFollow;
      if (followTripId === tid) {
        followTripId = null;
        mapRenderer.setFollowTrip(null);
      } else {
        followTripId = tid;
        mapRenderer.setFollowTrip(tid);
        mapRenderer.focusOnTrip(state, tid);
      }
      sound.playClick();
      renderContextCard();
      return;
    }
    if (btn.dataset.ctxTrips) {
      fleetSubTab = 'trips';
      openSection('fleet');
      return;
    }
    if (btn.dataset.ctxBusPick) {
      const targetCityId = btn.dataset.ctxBusPick;
      const targetName = CITY_MAP[targetCityId]?.name ?? targetCityId;
      const freeDrivers = Object.values(state.drivers).filter(
        (d) => !d.activeTripId && !d.assignedTruckId && d.cityId !== targetCityId
      );
      if (freeDrivers.length === 0) {
        showToast('Otobüsle gönderilebilecek boşta şoför yok.');
        return;
      }
      const rows = freeDrivers
        .map((d) => {
          const r = findRoute(d.cityId, targetCityId);
          const cost = r
            ? Math.round(ECONOMY.driverTransferCostBase + r.totalDistanceKm * ECONOMY.driverTransferCostPerKm)
            : 0;
          const hrs = r ? Math.max(1, Math.ceil(r.totalDistanceKm / ECONOMY.driverTransferSpeedKmh)) : 0;
          return `
            <div class="row" style="padding:6px 0;border-top:1px solid var(--border-color);">
              <div>
                <strong>${d.name}${d.isPlayer ? ' (Sen)' : ''}</strong>
                <div class="muted" style="font-size:11.5px;">${CITY_MAP[d.cityId]?.name ?? d.cityId} → ${targetName} (${r?.totalDistanceKm ?? 0} km • ~${hrs}s)</div>
              </div>
              <button class="btn primary" style="min-height:34px;padding:4px 10px;font-size:12px;" data-pick-bus-drv="${d.id}" ${!r || state.money < cost ? 'disabled' : ''}>Gönder (${cost.toLocaleString('tr-TR')} ₺)</button>
            </div>
          `;
        })
        .join('');
      openCustomModal(`🚌 ${targetName} — Otobüs ile Şoför Gönder`, rows, (mBtn, close) => {
        if (mBtn.dataset.pickBusDrv) {
          const res = transferDriver(state, mBtn.dataset.pickBusDrv, targetCityId);
          showToast(res.ok ? 'Otobüs transferi başladı!' : formatErr(res.error));
          close();
          renderHud();
          renderContextCard();
        }
      });
      return;
    }
    if (btn.dataset.ctxSendDriver) {
      const targetCityId = btn.dataset.ctxSendDriver;
      const targetName = CITY_MAP[targetCityId]?.name ?? targetCityId;
      const readyTrucks = Object.values(state.trucks).filter(
        (t) => !t.activeTripId && Boolean(t.driverId) && t.cityId !== targetCityId
      );
      if (readyTrucks.length === 0) {
        showToast('Gönderilebilecek boşta şoförlü çekici yok.');
        return;
      }
      const rows = readyTrucks
        .map((t) => {
          const drv = t.driverId ? state.drivers[t.driverId] : null;
          const mdl = TRUCK_MODEL_MAP[t.modelId];
          const r = findRoute(t.cityId, targetCityId);
          return `
            <div class="row" style="padding:6px 0;border-top:1px solid var(--border-color);">
              <div>
                <strong>${drv?.name ?? 'Şoför'}</strong> <span class="badge">#${t.fleetNumber ?? 1} ${mdl?.name ?? t.modelId}</span>
                <div class="muted" style="font-size:11.5px;">${CITY_MAP[t.cityId]?.name ?? t.cityId} → ${targetName} (${r?.totalDistanceKm ?? 0} km)</div>
              </div>
              <button class="btn primary" style="min-height:34px;padding:4px 10px;font-size:12px;" data-pick-send-truck="${t.id}">Seç</button>
            </div>
          `;
        })
        .join('');
      openCustomModal(`🚛 ${targetName} — Şoför Gönder`, rows, (mBtn, close) => {
        const tid = mBtn.dataset.pickSendTruck;
        if (!tid) return;
        const chosen = state.trucks[tid];
        if (!chosen) return;
        close();
        const drv = chosen.driverId ? state.drivers[chosen.driverId] : null;
        const model = TRUCK_MODEL_MAP[chosen.modelId];
        askDispatchConfirm({
          title: '🚛 Boş Sefer / Şoför Gönder',
          route: `${CITY_MAP[chosen.cityId]?.name ?? chosen.cityId} → ${targetName}`,
          details: `${drv?.name ?? 'Şoför'} • #${chosen.fleetNumber ?? 1} ${model?.name ?? chosen.modelId}`,
          rewardText: 'Boş Sefer (Gelir: 0 ₺)',
          originCityId: chosen.cityId,
          destCityId: targetCityId,
          truckMaxSpeedKmh: model ? 84 * model.speedBonus : 84,
          fuelCostPerKm: model ? (model.fuelPer100Km / 100) * state.fuelPricePerLiter : 18,
          onConfirm: (pref) => {
            const res = dispatchDeadhead(state, chosen.id, targetCityId, pref);
            if (!res.ok) showToast(formatErr(res.error));
            else {
              sound.playDispatch();
              renderHud();
              renderSheet();
              renderContextCard();
              showToast(`${drv?.name ?? 'Tır'} ${targetName} yönüne sevk edildi.`);
            }
          },
        });
      });
    }
  });

  speedPills.addEventListener('click', (e) => {
    const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-speed]');
    if (!btn) return;
    let next: SpeedMultiplier;
    if (btn.dataset.speed === 'turbo') {
      if (state.speed < 8) next = 8;
      else if (state.speed === 8) next = 16;
      else if (state.speed === 16) next = 32;
      else if (state.speed === 32) next = 64;
      else next = 8;
    } else {
      next = Number(btn.dataset.speed) as SpeedMultiplier;
    }
    state.speed = next;
    if (next > 0) lastNonZeroSpeed = next;
    sound.playClick();
    renderHud();
  });

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredInstallPrompt = e as unknown as { prompt: () => Promise<void> };
  });

  confirmOverlay.addEventListener('click', (e) => {
    if (e.target === confirmOverlay) {
      closeConfirmModal();
      return;
    }
    const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('button');
    if (!btn) return;
    if (btn.dataset.confirmCancel) {
      sound.playClick();
      closeConfirmModal();
      return;
    }
    if (btn.dataset.confirmPref) {
      selectedDispatchPref = btn.dataset.confirmPref as RoutePreference;
      sound.playClick();
      renderConfirmModal();
      return;
    }
    if (btn.dataset.confirmOk) {
      const fn = pendingConfirmAction;
      const pref = selectedDispatchPref;
      closeConfirmModal();
      if (fn) fn(pref);
    }
  });

  sheetBody.addEventListener('pointerdown', () => {
    isPointerDownInSheet = true;
  });
  window.addEventListener('pointerup', () => {
    isPointerDownInSheet = false;
  });

  sheetBody.addEventListener('change', (e) => {
    const target = e.target as HTMLElement;
    if (target.id === 'delivery-branch-select') {
      deliveryBranchId = (target as HTMLSelectElement).value;
    } else if (target.id === 'profile-bus-city') {
      busDestCityId = (target as HTMLSelectElement).value;
      renderSheet();
    } else if (target.id === 'auto-pause-toggle') {
      state.autoPauseOnCritical = (target as HTMLInputElement).checked;
      showToast(state.autoPauseOnCritical ? 'Kritik uyarıda duraklatma açıldı.' : 'Otomatik duraklatma kapatıldı.');
    } else if (target.id === 'autosave-enabled-toggle') {
      state.autoSaveEnabled = (target as HTMLInputElement).checked;
      showToast(state.autoSaveEnabled ? 'Otomatik kayıt açıldı.' : 'Otomatik kayıt kapatıldı.');
    }
  });

  sheetBody.addEventListener('click', async (e) => {
    const el = (e.target as HTMLElement).closest<HTMLButtonElement>('button');
    if (!el) return;

    if (el.id === 'open-how-to-play') {
      openHowToPlayGuide();
      return;
    }
    if (el.dataset.trailerFilter) {
      trailerFilter = el.dataset.trailerFilter as TrailerType | 'all';
      renderSheet();
      return;
    }
    if (el.dataset.autosaveFreq) {
      state.autoSaveFrequency = el.dataset.autosaveFreq as AutoSaveFrequency;
      showToast(
        state.autoSaveFrequency === 'daily'
          ? 'Otomatik kayıt: Her gün'
          : state.autoSaveFrequency === 'monthly'
            ? 'Otomatik kayıt: Ayda bir'
            : 'Otomatik kayıt: Haftada bir'
      );
      renderSheet();
      return;
    }
    if (el.dataset.globalMaintPref) {
      setGlobalMaintenancePreference(state, el.dataset.globalMaintPref as MaintenancePreference);
      renderSheet();
      return;
    }
    if (el.dataset.mgrMaintBranch && el.dataset.mgrMaint) {
      setBranchMaintenancePreference(state, el.dataset.mgrMaintBranch, el.dataset.mgrMaint as MaintenancePreference);
      renderSheet();
      return;
    }
    if (el.dataset.buildWorkshop) {
      const res = buildBranchWorkshop(state, el.dataset.buildWorkshop);
      showToast(res.ok ? 'Özel tamirhane kuruldu!' : formatErr(res.error));
      renderHud();
      renderSheet();
      return;
    }
    if (el.dataset.refreshMechanicMarket) {
      refreshMechanicMarket(state);
      renderSheet();
      return;
    }
    if (el.dataset.hireMechanic) {
      const res = hireBranchMechanic(state, el.dataset.hireMechanic, el.dataset.mechanicCand);
      showToast(res.ok ? 'Makine ustası işe alındı!' : formatErr(res.error));
      renderHud();
      renderSheet();
      return;
    }
    if (el.dataset.repairTruck) {
      const res = repairTruck(state, el.dataset.repairTruck);
      showToast(res.ok ? 'Çekici tamir edildi (%100).' : formatErr(res.error));
      renderHud();
      renderSheet();
      return;
    }
    if (el.dataset.repairTrailer) {
      const res = repairTrailer(state, el.dataset.repairTrailer);
      showToast(res.ok ? 'Dorse tamir edildi (%100).' : formatErr(res.error));
      renderHud();
      renderSheet();
      return;
    }
    if (el.dataset.fireManagerAsk) {
      const cid = el.dataset.fireManagerAsk;
      const br = state.branches[cid];
      if (!br || !br.managerId) return;
      const sev = (br.managerSalary ?? ECONOMY.branchManagerMonthlySalary) * 12;
      openCustomModal(
        '⚠️ Tazminat Uyarısı — Müdür İşten Çıkarma',
        `<p class="muted"><strong>${br.managerName}</strong> görevden alındığında <strong>1 yıllık maaş (${sev.toLocaleString('tr-TR')} ₺)</strong> tazminat kesilecektir. Onaylıyor musun?</p>
         <div class="subtabs">
           <button class="btn" data-modal-close="1">Vazgeç</button>
           <button class="btn danger" data-confirm-fire-mgr="1" ${state.money < sev ? 'disabled' : ''}>Tazminatı Öde & Çıkar</button>
         </div>`,
        (mBtn, close) => {
          if (mBtn.dataset.confirmFireMgr) {
            const res = fireBranchManager(state, cid);
            showToast(res.ok ? 'Müdür görevden alındı (tazminat ödendi).' : formatErr(res.error));
            close();
            renderHud();
            renderSheet();
          }
        }
      );
      return;
    }
    if (el.dataset.fireDriverAsk) {
      const did = el.dataset.fireDriverAsk;
      const drv = state.drivers[did];
      if (!drv) return;
      const sev = drv.monthlySalary * 12;
      openCustomModal(
        '⚠️ Tazminat Uyarısı — Şoför İşten Çıkarma',
        `<p class="muted"><strong>${drv.name}</strong> işten çıkarıldığında <strong>1 yıllık maaş (${sev.toLocaleString('tr-TR')} ₺)</strong> tazminat kesilecektir. Onaylıyor musun?</p>
         <div class="subtabs">
           <button class="btn" data-modal-close="1">Vazgeç</button>
           <button class="btn danger" data-confirm-fire-drv="1" ${state.money < sev ? 'disabled' : ''}>Tazminatı Öde & Çıkar</button>
         </div>`,
        (mBtn, close) => {
          if (mBtn.dataset.confirmFireDrv) {
            const res = fireDriver(state, did);
            showToast(res.ok ? 'Şoför işten çıkarıldı (tazminat ödendi).' : formatErr(res.error));
            close();
            renderHud();
            renderSheet();
          }
        }
      );
      return;
    }
    if (el.dataset.fireMechanicAsk) {
      const cid = el.dataset.fireMechanicAsk;
      const br = state.branches[cid];
      if (!br || !br.mechanicId) return;
      const sev = (br.mechanicSalary ?? 38000) * 12;
      openCustomModal(
        '⚠️ Tazminat Uyarısı — Makine Ustası Çıkarma',
        `<p class="muted"><strong>${br.mechanicName}</strong> işten çıkarıldığında <strong>1 yıllık maaş (${sev.toLocaleString('tr-TR')} ₺)</strong> tazminat kesilecektir. Onaylıyor musun?</p>
         <div class="subtabs">
           <button class="btn" data-modal-close="1">Vazgeç</button>
           <button class="btn danger" data-confirm-fire-mech="1" ${state.money < sev ? 'disabled' : ''}>Tazminatı Öde & Çıkar</button>
         </div>`,
        (mBtn, close) => {
          if (mBtn.dataset.confirmFireMech) {
            const res = fireBranchMechanic(state, cid);
            showToast(res.ok ? 'Makine ustası çıkarıldı (tazminat ödendi).' : formatErr(res.error));
            close();
            renderHud();
            renderSheet();
          }
        }
      );
      return;
    }
    if (el.dataset.sellTruckAsk) {
      const tid = el.dataset.sellTruckAsk;
      const trk = state.trucks[tid];
      if (!trk) return;
      const val = computeTruckResaleValue(trk);
      const mName = TRUCK_MODEL_MAP[trk.modelId]?.name ?? trk.modelId;
      openCustomModal(
        '🚛 Çekici Satış Onayı',
        `<p class="muted"><strong>#${trk.fleetNumber ?? 1} ${mName}</strong> (Kondisyon %${Math.round(trk.condition)}, ${Math.round(trk.km).toLocaleString('tr-TR')} km) ikinci el değeri olan <strong>+${val.toLocaleString('tr-TR')} ₺</strong> karşılığında satılsın mı?</p>
         <div class="subtabs">
           <button class="btn" data-modal-close="1">Vazgeç</button>
           <button class="btn danger" data-confirm-sell-trk="1">Çekiciyi Sat</button>
         </div>`,
        (mBtn, close) => {
          if (mBtn.dataset.confirmSellTrk) {
            const res = sellTruck(state, tid);
            showToast(res.ok ? 'Çekici satıldı!' : formatErr(res.error));
            close();
            renderHud();
            renderSheet();
          }
        }
      );
      return;
    }
    if (el.dataset.sellTrailerAsk) {
      const trlId = el.dataset.sellTrailerAsk;
      const trl = state.trailers[trlId];
      if (!trl) return;
      const val = computeTrailerResaleValue(trl);
      const tName = TRAILER_MODEL_MAP[trl.type]?.name ?? trl.type;
      openCustomModal(
        '📦 Dorse Satış Onayı',
        `<p class="muted"><strong>#${trl.fleetNumber ?? 1} ${tName}</strong> (Kondisyon %${Math.round(trl.condition ?? 100)}) ikinci el değeri olan <strong>+${val.toLocaleString('tr-TR')} ₺</strong> karşılığında satılsın mı?</p>
         <div class="subtabs">
           <button class="btn" data-modal-close="1">Vazgeç</button>
           <button class="btn danger" data-confirm-sell-trl="1">Dorseyi Sat</button>
         </div>`,
        (mBtn, close) => {
          if (mBtn.dataset.confirmSellTrl) {
            const res = sellTrailer(state, trlId);
            showToast(res.ok ? 'Dorse satıldı!' : formatErr(res.error));
            close();
            renderHud();
            renderSheet();
          }
        }
      );
      return;
    }
    if (el.dataset.sellBranchAsk) {
      const cid = el.dataset.sellBranchAsk;
      const br = state.branches[cid];
      if (!br) return;
      let inv = ECONOMY.branchOpenCost;
      if (br.garageLevel >= 2) inv += GARAGE_LEVELS[2].upgradeCost;
      if (br.garageLevel >= 3) inv += GARAGE_LEVELS[3].upgradeCost;
      if (br.hasWorkshop) inv += ECONOMY.workshopBuildCost;
      const refund = Math.round(inv * ECONOMY.branchSellRefundRate);
      openCustomModal(
        '🏢 Şube Satış Onayı',
        `<p class="muted"><strong>${CITY_MAP[cid]?.name ?? cid}</strong> şubesini <strong>+${refund.toLocaleString('tr-TR')} ₺</strong> karşılığında satmak istiyor musun? (Şubede bağlı çekici, müdür veya usta bulunmamalıdır.)</p>
         <div class="subtabs">
           <button class="btn" data-modal-close="1">Vazgeç</button>
           <button class="btn danger" data-confirm-sell-branch="1">Şubeyi Sat</button>
         </div>`,
        (mBtn, close) => {
          if (mBtn.dataset.confirmSellBranch) {
            const res = sellBranch(state, cid);
            showToast(res.ok ? 'Şube satıldı!' : formatErr(res.error));
            close();
            renderHud();
            renderSheet();
          }
        }
      );
      return;
    }
    if (el.dataset.setTheme) {
      applyTheme(el.dataset.setTheme as AppTheme, true);
      return;
    }
    if (el.id === 'modern-theme-btn') {
      toggleTheme();
      return;
    }
    if (el.id === 'modern-sound-btn') {
      const enabled = sound.toggle();
      showToast(enabled ? 'Sesler açıldı.' : 'Sesler kapatıldı.');
      renderSheet();
      return;
    }
    if (el.id === 'open-map-editor') {
      toggleMapEditor(true);
      return;
    }
    if (el.id === 'pwa-install' && deferredInstallPrompt) {
      await deferredInstallPrompt.prompt();
      deferredInstallPrompt = null;
      renderSheet();
      return;
    }

    if (el.dataset.jobsSub) {
      jobsSubTab = el.dataset.jobsSub as JobsSubTab;
      renderSheet();
      return;
    }
    if (el.dataset.fleetSub) {
      fleetSubTab = el.dataset.fleetSub as FleetSubTab;
      renderSheet();
      return;
    }
    if (el.dataset.companySub) {
      companySubTab = el.dataset.companySub as CompanySubTab;
      renderSheet();
      return;
    }
    if (el.dataset.menuSub) {
      menuSubTab = el.dataset.menuSub as MenuSubTab;
      renderSheet();
      return;
    }

    if (el.dataset.jumpSection) {
      const target = el.dataset.jumpSection;
      if (target === 'finance' || target === 'branches') {
        companySubTab = target === 'branches' ? 'branches' : 'bank';
        openSection('company');
      } else if (target === 'fleet') {
        fleetSubTab = 'trucks';
        openSection('fleet');
      } else {
        openSection('jobs');
      }
      return;
    }

    if (el.dataset.dismissOnboarding) {
      state.onboardingDismissed = true;
      renderSheet();
      return;
    }
    if (el.dataset.focusPlayer) {
      handleFocusPlayerAction();
      return;
    }
    if (el.dataset.jobFilter) {
      jobFilter = el.dataset.jobFilter as JobFilterMode;
      renderSheet();
      return;
    }
    if (el.dataset.jobSort) {
      const nextKey = el.dataset.jobSort as JobSortKey;
      if (jobSortKey === nextKey) jobSortDir = jobSortDir === 'desc' ? 'asc' : 'desc';
      else {
        jobSortKey = nextKey;
        jobSortDir = 'desc';
      }
      renderSheet();
      return;
    }

    if (el.dataset.freelanceJob) {
      const job = state.marketJobs[el.dataset.freelanceJob];
      if (!job) return;
      const w = estimateCargoWeightTons(job.trailerType, job.cargoName, job.distanceKm);
      askDispatchConfirm({
        title: '📦 Serbest Sefer Onayı',
        route: `${CITY_MAP[job.originCityId]?.name} → ${CITY_MAP[job.destCityId]?.name}`,
        details: `${job.cargoName} • ${w} ton`,
        rewardText: `Kazanç: ${job.freelancerReward.toLocaleString('tr-TR')} ₺`,
        originCityId: job.originCityId,
        destCityId: job.destCityId,
        onConfirm: (pref) => {
          const res = startFreelanceJob(state, job.id, pref);
          if (res.ok) {
            sound.playDispatch();
            showToast('Serbest sefer başladı!');
            profileSubTab = 'info';
            openSection('ben');
          } else {
            showToast(formatErr(res.error));
            renderSheet();
          }
          renderHud();
        },
      });
      return;
    }
    if (el.dataset.dispatchTruck && el.dataset.job) {
      const truckId = el.dataset.dispatchTruck;
      const job = state.marketJobs[el.dataset.job];
      const truck = state.trucks[truckId];
      if (!job || !truck) return;
      const model = TRUCK_MODEL_MAP[truck.modelId];
      const w = estimateCargoWeightTons(job.trailerType, job.cargoName, job.distanceKm);
      askDispatchConfirm({
        title: '🚛 Tam Filo Sefer Onayı',
        route: `${CITY_MAP[job.originCityId]?.name} → ${CITY_MAP[job.destCityId]?.name}`,
        details: `${job.cargoName} • ${w} ton`,
        rewardText: `Brüt Navlun: ${job.grossReward.toLocaleString('tr-TR')} ₺`,
        originCityId: job.originCityId,
        destCityId: job.destCityId,
        truckMaxSpeedKmh: model ? 84 * model.speedBonus : 84,
        fuelCostPerKm: model ? (model.fuelPer100Km / 100) * state.fuelPricePerLiter : 18,
        onConfirm: (pref) => {
          const res = dispatchCargoJob(state, truckId, job.id, pref);
          if (res.ok) {
            sound.playDispatch();
            showToast('Şirket tırı sefere çıktı!');
            if (!truck.driverId || truck.driverId === 'player') {
              profileSubTab = 'info';
              openSection('ben');
            } else {
              fleetSubTab = 'drivers';
              expandedDriverId = truck.driverId;
              openSection('fleet');
            }
          } else {
            showToast(formatErr(res.error));
            renderSheet();
          }
          renderHud();
        },
      });
      return;
    }
    if (el.dataset.dispatchTractor && el.dataset.job) {
      const truckId = el.dataset.dispatchTractor;
      const job = state.marketJobs[el.dataset.job];
      const truck = state.trucks[truckId];
      if (!job || !truck) return;
      const model = TRUCK_MODEL_MAP[truck.modelId];
      const w = estimateCargoWeightTons(job.trailerType, job.cargoName, job.distanceKm);
      askDispatchConfirm({
        title: '🚛 Çekici (Dorsesiz) Sefer Onayı',
        route: `${CITY_MAP[job.originCityId]?.name} → ${CITY_MAP[job.destCityId]?.name}`,
        details: `${job.cargoName} • ${w} ton`,
        rewardText: `Kazanç: ${job.tractorOnlyReward.toLocaleString('tr-TR')} ₺`,
        originCityId: job.originCityId,
        destCityId: job.destCityId,
        truckMaxSpeedKmh: model ? 84 * model.speedBonus : 84,
        fuelCostPerKm: model ? (model.fuelPer100Km / 100) * state.fuelPricePerLiter : 18,
        onConfirm: (pref) => {
          const res = dispatchTractorOnlyJob(state, truckId, job.id, pref);
          if (res.ok) {
            sound.playDispatch();
            showToast('Çekici sefere çıktı!');
            if (!truck.driverId || truck.driverId === 'player') {
              profileSubTab = 'info';
              openSection('ben');
            } else {
              fleetSubTab = 'drivers';
              expandedDriverId = truck.driverId;
              openSection('fleet');
            }
          } else {
            showToast(formatErr(res.error));
            renderSheet();
          }
          renderHud();
        },
      });
      return;
    }

    if (el.dataset.acceptContract) {
      const res = acceptContract(state, el.dataset.acceptContract);
      showToast(res.ok ? 'Kontrat imzalandı!' : formatErr(res.error));
      renderHud();
      renderSheet();
      return;
    }
    if (el.dataset.dispatchContract && el.dataset.contractTruck) {
      const cnt = state.activeContracts[el.dataset.dispatchContract];
      const truckId = el.dataset.contractTruck;
      const truck = state.trucks[truckId];
      if (!cnt || !truck) return;
      const model = TRUCK_MODEL_MAP[truck.modelId];
      const w = estimateCargoWeightTons(cnt.trailerType, cnt.cargoName, cnt.distanceKm);
      askDispatchConfirm({
        title: '📑 Kontrat Seferi Onayı',
        route: `${CITY_MAP[cnt.originCityId]?.name} → ${CITY_MAP[cnt.destCityId]?.name}`,
        details: `${cnt.clientName} • ${cnt.cargoName} • ${w} ton`,
        rewardText: `Sefer Geliri: ${cnt.rewardPerTrip.toLocaleString('tr-TR')} ₺`,
        originCityId: cnt.originCityId,
        destCityId: cnt.destCityId,
        truckMaxSpeedKmh: model ? 84 * model.speedBonus : 84,
        fuelCostPerKm: model ? (model.fuelPer100Km / 100) * state.fuelPricePerLiter : 18,
        onConfirm: (pref) => {
          const res = dispatchContractTrip(state, truckId, cnt.id, pref);
          if (res.ok) {
            sound.playDispatch();
            showToast('Kontrat seferi başladı!');
            if (!truck.driverId || truck.driverId === 'player') {
              profileSubTab = 'info';
              openSection('ben');
            } else {
              fleetSubTab = 'drivers';
              expandedDriverId = truck.driverId;
              openSection('fleet');
            }
          } else {
            showToast(formatErr(res.error));
            renderSheet();
          }
          renderHud();
        },
      });
      return;
    }
    if (el.dataset.enterTender) {
      const res = enterTender(state, el.dataset.enterTender);
      showToast(res.ok ? 'Büyük ihaleye girildi!' : formatErr(res.error));
      renderHud();
      renderSheet();
      return;
    }
    if (el.dataset.dispatchTender && el.dataset.tenderTruck) {
      const tnd = state.activeTenders[el.dataset.dispatchTender];
      const truckId = el.dataset.tenderTruck;
      const truck = state.trucks[truckId];
      if (!tnd || !truck) return;
      const model = TRUCK_MODEL_MAP[truck.modelId];
      const w = estimateCargoWeightTons(tnd.trailerType, tnd.title, 400);
      askDispatchConfirm({
        title: '🏛️ İhale Seferi Onayı',
        route: `${CITY_MAP[tnd.originCityId]?.name} → ${CITY_MAP[tnd.destCityId]?.name}`,
        details: `${tnd.title} • ${w} ton`,
        rewardText: `Sefer Geliri: ${tnd.rewardPerTrip.toLocaleString('tr-TR')} ₺`,
        originCityId: tnd.originCityId,
        destCityId: tnd.destCityId,
        truckMaxSpeedKmh: model ? 84 * model.speedBonus : 84,
        fuelCostPerKm: model ? (model.fuelPer100Km / 100) * state.fuelPricePerLiter : 18,
        onConfirm: (pref) => {
          const res = dispatchTenderTrip(state, truckId, tnd.id, pref);
          if (res.ok) {
            sound.playDispatch();
            showToast('İhale seferi başladı!');
            if (!truck.driverId || truck.driverId === 'player') {
              profileSubTab = 'info';
              openSection('ben');
            } else {
              fleetSubTab = 'drivers';
              expandedDriverId = truck.driverId;
              openSection('fleet');
            }
          } else {
            showToast(formatErr(res.error));
            renderSheet();
          }
          renderHud();
        },
      });
      return;
    }

    if (el.dataset.selectLogo) {
      selectedCompanyLogo = el.dataset.selectLogo;
      renderSheet();
      return;
    }
    if (el.dataset.foundCompany) {
      const nameInput = document.getElementById('found-company-name') as HTMLInputElement | null;
      const compName = nameInput?.value?.trim() || 'Anadolu Lojistik A.Ş.';
      const res = foundCompany(state, compName, el.dataset.foundCompany, selectedCompanyLogo);
      if (res.ok) showToast(`${selectedCompanyLogo} ${compName} kuruldu! Ana Merkez açıldı.`);
      renderHud();
      renderSheet();
      return;
    }
    if (el.dataset.guideInlineTab !== undefined) {
      guideTabIndex = Number(el.dataset.guideInlineTab);
      renderSheet();
      return;
    }
    if (el.dataset.focusActiveTrip) {
      const tid = el.dataset.focusActiveTrip;
      if (state.activeTrips[tid]) {
        followTripId = tid;
        mapRenderer.setFollowTrip(tid);
        mapRenderer.focusOnTrip(state, tid);
        contextTarget = { type: 'trip', tripId: tid };
        openSection('map');
        renderContextCard();
      }
      return;
    }
    if (el.dataset.openCityJobs) {
      selectedCityId = el.dataset.openCityJobs;
      mapRenderer.setSelectedCity(selectedCityId);
      jobsSubTab = 'spot';
      openSection('jobs');
      return;
    }
    if (el.dataset.toggleDriverCard) {
      expandedDriverId = expandedDriverId === el.dataset.toggleDriverCard ? null : el.dataset.toggleDriverCard;
      renderSheet();
      return;
    }
    if (el.dataset.toggleHistory) {
      const hId = el.dataset.toggleHistory;
      if (expandedHistoryDriverIds.has(hId)) expandedHistoryDriverIds.delete(hId);
      else expandedHistoryDriverIds.add(hId);
      renderSheet();
      return;
    }
    if (el.dataset.focusDriverCity) {
      selectedCityId = el.dataset.focusDriverCity;
      mapRenderer.setSelectedCity(selectedCityId);
      mapRenderer.focusCity(selectedCityId, 1.8);
      openSection('map');
      return;
    }
    if (el.dataset.manualLeave) {
      const res = takeManualWeeklyLeave(state, el.dataset.manualLeave);
      showToast(res.ok ? '🏖️ 24 saatlik tatil modu başlatıldı.' : formatErr(res.error));
      renderHud();
      renderSheet();
      return;
    }
    if (el.dataset.profileSub) {
      profileSubTab = el.dataset.profileSub as 'info' | 'life';
      renderSheet();
      return;
    }
    if (el.dataset.enableLife) {
      const fullName = (document.getElementById('life-fullname') as HTMLInputElement | null)?.value ?? 'Ahmet Yılmaz';
      const gender = ((document.getElementById('life-gender') as HTMLSelectElement | null)?.value ?? 'male') as LifeGender;
      const age = Number((document.getElementById('life-age') as HTMLInputElement | null)?.value ?? 28);
      enableLifeMode(state, fullName, gender, age);
      showToast('❤️ Hayat Modu aktifleştirildi!');
      renderHud();
      renderSheet();
      return;
    }
    if (el.dataset.meetPartner) {
      const res = meetPartner(state);
      showToast(res.ok ? `💕 ${state.life?.partnerName} ile tanıştın!` : formatErr(res.error));
      renderHud();
      renderSheet();
      return;
    }
    if (el.dataset.spendTime) {
      const res = spendQualityTime(state, el.dataset.spendTime as 'partner' | 'family' | 'friends');
      showToast(res.ok ? '😊 Keyifli vakit geçirildi!' : formatErr(res.error));
      renderHud();
      renderSheet();
      return;
    }
    if (el.dataset.marryPartner) {
      const res = marryPartner(state);
      showToast(res.ok ? '💍 Tebrikler, evlendin!' : formatErr(res.error));
      renderHud();
      renderSheet();
      return;
    }
    if (el.dataset.buyLifeAsset) {
      const res = buyLifeAsset(state, el.dataset.buyLifeAsset);
      showToast(res.ok ? '🏡 Varlık satın alındı!' : formatErr(res.error));
      renderHud();
      renderSheet();
      return;
    }
    if (el.dataset.sellLifeAsset) {
      const res = sellLifeAsset(state, el.dataset.sellLifeAsset);
      showToast(res.ok ? '💰 Varlık satıldı!' : formatErr(res.error));
      renderHud();
      renderSheet();
      return;
    }
    if (el.dataset.openBranch) {
      const res = openBranch(state, el.dataset.openBranch);
      showToast(res.ok ? 'Yeni şube açıldı!' : formatErr(res.error));
      renderHud();
      renderSheet();
      return;
    }
    if (el.dataset.upgradeBranch) {
      const res = upgradeBranchGarage(state, el.dataset.upgradeBranch);
      showToast(res.ok ? 'Garaj yükseltildi!' : formatErr(res.error));
      renderHud();
      renderSheet();
      return;
    }
    if (el.dataset.hireManager) {
      const res = hireBranchManager(state, el.dataset.hireManager, el.dataset.managerCand);
      if (res.ok) {
        runBranchManagers(state);
        sound.playCoin();
        showToast('Şube müdürü atandı!');
      } else {
        sound.playAlert();
        showToast(formatErr(res.error));
      }
      renderHud();
      renderSheet();
      return;
    }
    if (el.dataset.refreshManagerMarket) {
      refreshManagerMarket(state);
      sound.playClick();
      renderSheet();
      return;
    }
    if (el.dataset.mgrPlayerBranch) {
      const enabled = el.dataset.mgrPlayer === '1';
      if (setBranchManagePlayerDriver(state, el.dataset.mgrPlayerBranch, enabled).ok) {
        sound.playClick();
        showToast(enabled ? 'Müdür artık kurucu şoförü de yönetecek.' : 'Müdür yalnızca işçi şoförleri yönetecek.');
        renderSheet();
      }
      return;
    }
    if (el.dataset.fireManager) {
      const res = fireBranchManager(state, el.dataset.fireManager);
      if (res.ok) showToast('Şube müdürü görevden alındı.');
      renderSheet();
      return;
    }
    if (el.dataset.mgrModeBranch && el.dataset.mgrMode) {
      const res = setBranchManagerMode(state, el.dataset.mgrModeBranch, el.dataset.mgrMode as ManagerMode);
      if (res.ok) {
        if (el.dataset.mgrMode !== 'paused') runBranchManagers(state);
        showToast('Müdür modu güncellendi.');
      }
      renderHud();
      renderSheet();
      return;
    }
    if (el.dataset.mgrRouteBranch && el.dataset.mgrRoute) {
      const res = setBranchRoutePreference(
        state,
        el.dataset.mgrRouteBranch,
        el.dataset.mgrRoute as RoutePreference
      );
      if (res.ok) {
        sound.playClick();
        showToast(
          el.dataset.mgrRoute === 'economic'
            ? 'Müdür rotası: Ekonomik / Ücretsiz'
            : 'Müdür rotası: Otoyol Tercih Et (Hızlı)'
        );
      }
      renderSheet();
      return;
    }
    if (el.dataset.runManagersNow) {
      const before = Object.keys(state.activeTrips).length;
      runBranchManagers(state);
      const added = Object.keys(state.activeTrips).length - before;
      if (added > 0) sound.playDispatch();
      showToast(added > 0 ? `${added} araç sefere çıkarıldı!` : 'Uygun boş araç yok.');
      renderHud();
      renderSheet();
      return;
    }

    if (el.dataset.buyTruck) {
      const res = buyTruck(state, el.dataset.buyTruck, ensureDeliveryBranch());
      showToast(res.ok ? 'Yeni çekici garaja teslim edildi.' : formatErr(res.error));
      renderHud();
      renderSheet();
      return;
    }
    if (el.dataset.buyTrailerUsed) {
      const res = buyTrailer(state, el.dataset.buyTrailerUsed as TrailerType, ensureDeliveryBranch(), true);
      showToast(res.ok ? '2. El dorse garaja teslim edildi.' : formatErr(res.error));
      renderHud();
      renderSheet();
      return;
    }
    if (el.dataset.buyTrailer) {
      const res = buyTrailer(state, el.dataset.buyTrailer as TrailerType, ensureDeliveryBranch(), false);
      showToast(res.ok ? 'Yeni dorse garaja teslim edildi.' : formatErr(res.error));
      renderHud();
      renderSheet();
      return;
    }
    if (el.dataset.refreshDriverMarket) {
      refreshDriverMarket(state);
      sound.playClick();
      renderSheet();
      return;
    }
    if (el.dataset.hireDriverCand) {
      const res = hireDriver(state, ensureDeliveryBranch(), el.dataset.hireDriverCand);
      showToast(res.ok ? 'Yeni şoför işe alındı.' : formatErr(res.error));
      renderHud();
      renderSheet();
      return;
    }
    if (el.dataset.hireDriver) {
      const res = hireDriver(state, ensureDeliveryBranch());
      showToast(res.ok ? 'Yeni şoför işe alındı.' : formatErr(res.error));
      renderHud();
      renderSheet();
      return;
    }

    if (el.dataset.attachSelectTruck) {
      const sel = document.getElementById(`sel-trailer-${el.dataset.attachSelectTruck}`) as HTMLSelectElement | null;
      if (sel?.value) {
        const res = attachTrailer(state, el.dataset.attachSelectTruck, sel.value);
        showToast(res.ok ? 'Dorse bağlandı.' : formatErr(res.error));
        renderSheet();
      }
      return;
    }
    if (el.dataset.assignSelectTruck) {
      const sel = document.getElementById(`sel-driver-${el.dataset.assignSelectTruck}`) as HTMLSelectElement | null;
      if (sel?.value) {
        const res = assignDriver(state, el.dataset.assignSelectTruck, sel.value);
        showToast(res.ok ? 'Şoför atandı.' : formatErr(res.error));
        renderSheet();
      }
      return;
    }
    if (el.dataset.detachTruck) {
      if (detachTrailer(state, el.dataset.detachTruck).ok) showToast('Dorse ayrıldı.');
      renderSheet();
      return;
    }
    if (el.dataset.unassignTruck) {
      if (unassignDriver(state, el.dataset.unassignTruck).ok) showToast('Şoför indirildi.');
      renderSheet();
      return;
    }
    if (el.dataset.deadheadTruck && el.dataset.dest) {
      const res = dispatchDeadhead(state, el.dataset.deadheadTruck, el.dataset.dest);
      showToast(res.ok ? 'Boş nakil başladı.' : formatErr(res.error));
      renderHud();
      renderSheet();
      return;
    }
    if (el.dataset.transferDriver && el.dataset.dest) {
      const res = transferDriver(state, el.dataset.transferDriver, el.dataset.dest);
      showToast(res.ok ? 'Şoför transferi başladı.' : formatErr(res.error));
      renderHud();
      renderSheet();
      return;
    }
    if (el.dataset.trainDriver && el.dataset.cert) {
      const res = trainDriver(state, el.dataset.trainDriver, el.dataset.cert as DriverCert);
      showToast(res.ok ? 'Belge alındı!' : formatErr(res.error));
      renderHud();
      renderSheet();
      return;
    }

    if (el.dataset.setInsurance) {
      setInsuranceTier(state, el.dataset.setInsurance as InsuranceTier);
      showToast('Sigorta poliçesi güncellendi!');
      renderHud();
      renderSheet();
      return;
    }

    if (el.dataset.takeLoan) {
      const res = takeLoan(state, el.dataset.takeLoan as LoanPackageId);
      showToast(res.ok ? 'Kredi hesabına yatırıldı!' : formatErr(res.error));
      renderHud();
      renderSheet();
      return;
    }
    if (el.dataset.repayLoan) {
      const res = repayLoanEarly(state, el.dataset.repayLoan);
      showToast(res.ok ? 'Kredi erken kapatıldı!' : formatErr(res.error));
      renderHud();
      renderSheet();
      return;
    }
    if (el.dataset.payOverdueLoan) {
      const res = payOverdueLoanInstallment(state, el.dataset.payOverdueLoan);
      showToast(res.ok ? 'Geciken taksit ödendi!' : formatErr(res.error));
      renderHud();
      renderSheet();
      return;
    }

    if (el.dataset.saveSlot) {
      await saveToSlot(el.dataset.saveSlot, 'manual', `Kayıt ${el.dataset.saveSlot}`, state);
      await refreshSaveList();
      showToast('Oyun kaydedildi.');
      return;
    }
    if (el.dataset.loadSlot) {
      const loaded = await loadFromSlot(el.dataset.loadSlot);
      if (loaded) {
        state = loaded;
        selectedCityId = state.drivers['player'].cityId;
        mapRenderer.setSelectedCity(selectedCityId);
        renderHud();
        renderSheet();
        showToast('Kayıt yüklendi.');
      }
      return;
    }
    if (el.dataset.exportJson) {
      const blob = new Blob([serializeState(state)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `anadolu-lojistik-${state.calendar.year}-${state.calendar.month}-${state.calendar.day}.json`;
      a.click();
      URL.revokeObjectURL(url);
      showToast('Kayıt dosyası indirildi.');
      return;
    }
    if (el.dataset.importJson) {
      importInput.click();
      return;
    }
    if (el.dataset.returnWelcome) {
      void openWelcomeScreen();
      return;
    }
    if (el.dataset.newGame) {
      const mode: GameMode =
        el.dataset.newGame === 'test'
          ? 'test'
          : el.dataset.newGame === 'realistic'
            ? 'realistic'
            : el.dataset.newGame === 'easy'
              ? 'easy'
              : 'career';
      state = createInitialState(Date.now() % 100000, mode);
      selectedCityId = state.drivers['player'].cityId;
      mapRenderer.setSelectedCity(selectedCityId);
      renderHud();
      renderSheet();
      showToast(
        mode === 'test'
          ? '🧪 Test Modu başlatıldı (100M ₺).'
          : mode === 'realistic'
            ? '🧭 Zor (Gerçekçi) Mod başlatıldı!'
            : mode === 'easy'
              ? '🌱 Kolay Mod başlatıldı (250K ₺).'
              : '🚛 Normal Mod başlatıldı.'
      );
    }
  });

  importInput.addEventListener('change', async () => {
    const file = importInput.files?.[0];
    if (!file) return;
    try {
      state = deserializeState(await file.text());
      selectedCityId = state.drivers['player'].cityId;
      mapRenderer.setSelectedCity(selectedCityId);
      renderHud();
      renderSheet();
      showToast('JSON kaydı içe aktarıldı.');
    } catch {
      showToast('Kayıt dosyası okunamadı.');
    } finally {
      importInput.value = '';
    }
  });

  window.addEventListener('keydown', (e) => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
    const key = e.key.toLowerCase();
    if (editorOpen && (e.ctrlKey || e.metaKey) && key === 'z') {
      e.preventDefault();
      mapRenderer.undoEditor();
      return;
    }
    if (e.code === 'Space') {
      e.preventDefault();
      state.speed = state.speed === 0 ? lastNonZeroSpeed : 0;
      renderHud();
    } else if (key === '1') { state.speed = 1; lastNonZeroSpeed = 1; renderHud(); }
    else if (key === '2') { state.speed = 2; lastNonZeroSpeed = 2; renderHud(); }
    else if (key === '3') { state.speed = 4; lastNonZeroSpeed = 4; renderHud(); }
    else if (key === '4') { state.speed = 8; lastNonZeroSpeed = 8; renderHud(); }
    else if (key === '5') { state.speed = 16; lastNonZeroSpeed = 16; renderHud(); }
    else if (key === '6') { state.speed = 32; lastNonZeroSpeed = 32; renderHud(); }
    else if (key === '7') { state.speed = 64; lastNonZeroSpeed = 64; renderHud(); }
    else if (key === 'escape') openSection('map');
    else if (key === 'j') openSection('jobs');
    else if (key === 'f') openSection('fleet');
    else if (key === 'b') openSection('company');
  });

  let lastTime = performance.now();
  let uiAccum = 0;

  function loop(now: number): void {
    const dtSec = Math.min((now - lastTime) / 1000, 0.25);
    lastTime = now;

    if (state.speed > 0) {
      const prevJobs = state.stats.completedJobs;
      const prevAchCount = state.unlockedAchievements.length;
      const prevCritCount = state.lastCriticalAlertIds.length;
      const prevTopNotifId = state.notifications[0]?.id;

      stepSimulation(state, (dtSec / 12) * state.speed);

      const newestNotif = state.notifications[0];
      if (newestNotif && newestNotif.id !== prevTopNotifId) {
        showToast(`${newestNotif.title}: ${newestNotif.message}`);
      }

      if (state.unlockedAchievements.length > prevAchCount) {
        const newestId = state.unlockedAchievements[state.unlockedAchievements.length - 1];
        const def = ACHIEVEMENT_MAP[newestId];
        sound.playAchievement();
        if (def) showToast(`🏆 Başarım Açıldı: ${def.title}`);
      } else if (state.stats.completedJobs > prevJobs) {
        sound.playCoin();
      }

      if (state.lastCriticalAlertIds.length > prevCritCount) {
        sound.playAlert();
      }

      if (state.autoSaveEnabled !== false) {
        const freq = state.autoSaveFrequency ?? 'weekly';
        const marker =
          freq === 'daily'
            ? Math.floor(state.calendar.totalHours / 24)
            : freq === 'monthly'
              ? state.calendar.year * 12 + state.calendar.month
              : Math.floor(state.calendar.totalHours / (24 * 7));
        if (marker > lastAutoSaveMarker) {
          lastAutoSaveMarker = marker;
          void triggerAutoSave();
        }
      }
    }

    mapRenderer.render(state);

    uiAccum += dtSec;
    if (uiAccum >= 0.4) {
      uiAccum = 0;
      renderHud();
      if (activeNav === 'map' && contextTarget?.type === 'trip') {
        renderContextCard();
      } else if (!isPointerDownInSheet && activeNav !== 'map') {
        if (
          (activeNav === 'ben' && profileSubTab === 'info') ||
          activeNav === 'jobs' ||
          (activeNav === 'fleet' && (fleetSubTab === 'trips' || fleetSubTab === 'drivers')) ||
          (activeNav === 'menu' && ((menuSubTab === 'profile' && profileSubTab === 'info') || menuSubTab === 'alerts'))
        ) {
          renderSheet();
        }
      }
    }

    requestAnimationFrame(loop);
  }

  async function openWelcomeScreen(): Promise<void> {
    await refreshSaveList();
    state.speed = 0;
    renderHud();

    const existing = document.getElementById('al-welcome-screen');
    existing?.remove();

    const visibleSlots = saveSlots.filter((s) => s.slotId !== 'auto_3');
    const latestSave = visibleSlots
      .filter((s) => Boolean(s.savedAt))
      .sort((a, b) => b.savedAt.localeCompare(a.savedAt))[0];

    const slotRows = visibleSlots
      .map(
        (s) => `
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:7px 10px;border:1px solid var(--border-color);border-radius:10px;background:var(--bg-card);">
            <div style="min-width:0;">
              <div style="font-size:12px;font-weight:700;color:var(--text-main);">${s.name}</div>
              <div class="muted" style="font-size:10.5px;">${s.gameDate} • ${Math.round(s.money).toLocaleString('tr-TR')} ₺</div>
            </div>
            <button class="btn primary" style="min-height:28px;padding:3px 10px;font-size:11.5px;" data-welcome-load="${s.slotId}">Aç</button>
          </div>
        `
      )
      .join('');

    const overlay = document.createElement('div');
    overlay.id = 'al-welcome-screen';
    overlay.className = 'welcome-overlay';
    overlay.innerHTML = `
      <div class="welcome-shell">
        <div class="welcome-hero">
          <img src="${import.meta.env.BASE_URL}welcome-hero.jpg" alt="Anadolu Lojistik" />
          <div class="welcome-hero-text">
            <div style="font-size:21px;font-weight:900;letter-spacing:1px;text-shadow:0 2px 10px rgba(0,0,0,0.8);">ANADOLU LOJİSTİK</div>
            <div style="font-size:11.5px;opacity:0.9;">Türkiye Nakliye &amp; Filo Yönetimi</div>
          </div>
        </div>
        <div class="welcome-body">
          ${
            latestSave
              ? `<button class="btn primary" style="width:100%;" data-welcome-load="${latestSave.slotId}">▶ Devam Et (${latestSave.name} • ${Math.round(latestSave.money).toLocaleString('tr-TR')} ₺)</button>`
              : ''
          }
          <button class="btn ${latestSave ? '' : 'primary'}" style="width:100%;" data-welcome-start="1">🆕 Yeni Oyun Başlat</button>

          <div style="display:flex;flex-direction:column;gap:6px;">
            <strong class="muted" style="font-size:11.5px;">Oyun Modu Seç</strong>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;">
              <button class="welcome-mode-btn ${selectedWelcomeMode === 'easy' ? 'featured' : ''}" data-welcome-select="easy">
                <strong style="font-size:12.5px;">🌱 Kolay Mod</strong>
                <span class="muted" style="font-size:10.5px;">250K ₺ • Kaza/arıza ve mola yok</span>
              </button>
              <button class="welcome-mode-btn ${selectedWelcomeMode === 'career' ? 'featured' : ''}" data-welcome-select="career">
                <strong style="font-size:12.5px;">🚛 Normal Mod</strong>
                <span class="muted" style="font-size:10.5px;">150K ₺ • Kaza/arıza + 4.5/9 saat mola</span>
              </button>
              <button class="welcome-mode-btn ${selectedWelcomeMode === 'realistic' ? 'featured' : ''}" data-welcome-select="realistic">
                <strong style="font-size:12.5px;color:var(--accent);">🧭 Zor (Gerçekçi)</strong>
                <span class="muted" style="font-size:10.5px;">150K ₺ • 56/90 saat AETR &amp; tatil</span>
              </button>
              <button class="welcome-mode-btn ${selectedWelcomeMode === 'test' ? 'featured' : ''}" data-welcome-select="test">
                <strong style="font-size:12.5px;">🧪 Test Modu</strong>
                <span class="muted" style="font-size:10.5px;">100M ₺ • Serbest deneme</span>
              </button>
            </div>
          </div>

          <div style="padding:7px 9px;border:1px solid var(--border-color);border-radius:10px;background:var(--bg-card);display:flex;flex-direction:column;gap:6px;">
            <label style="display:flex;align-items:center;justify-content:space-between;cursor:pointer;font-size:12px;font-weight:700;">
              <span>❤️ Hayat Modunu Ekle (Kişisel Yaşam &amp; Yatırım)</span>
              <input type="checkbox" id="welcome-life-toggle" />
            </label>
            <div id="welcome-life-fields" style="display:none;grid-template-columns:1fr 90px 64px;gap:5px;">
              <input id="welcome-life-name" class="select" type="text" placeholder="Ad Soyad" value="Ahmet Yılmaz" style="padding:5px 8px;font-size:11.5px;" />
              <select id="welcome-life-gender" class="select" style="padding:5px;font-size:11.5px;">
                <option value="male">Erkek</option>
                <option value="female">Kadın</option>
                <option value="other">Diğer</option>
              </select>
              <input id="welcome-life-age" class="select" type="number" min="18" max="70" value="28" style="padding:5px;font-size:11.5px;" />
            </div>
          </div>

          ${
            visibleSlots.length > 0
              ? `<div style="display:flex;flex-direction:column;gap:5px;">
                   <strong class="muted" style="font-size:11.5px;">Kayıtlı Oyunlar</strong>
                   <div style="display:flex;flex-direction:column;gap:5px;max-height:145px;overflow-y:auto;">${slotRows}</div>
                 </div>`
              : ''
          }

          <div class="subtabs">
            <button class="btn" data-welcome-guide="1">📖 Nasıl Oynanır?</button>
            <button class="btn" data-welcome-settings="1">⚙️ Ayarlar</button>
          </div>
        </div>
      </div>
    `;

    overlay.addEventListener('click', async (ev) => {
      const btn = (ev.target as HTMLElement).closest<HTMLButtonElement>('button');
      if (!btn) return;
      if (btn.dataset.welcomeGuide) {
        openHowToPlayGuide();
        return;
      }
      if (btn.dataset.welcomeSettings) {
        overlay.remove();
        menuSubTab = 'settings';
        openSection('menu');
        return;
      }
      if (btn.dataset.welcomeSelect) {
        selectedWelcomeMode = btn.dataset.welcomeSelect as GameMode;
        overlay.querySelectorAll<HTMLButtonElement>('[data-welcome-select]').forEach((b) => {
          b.classList.toggle('featured', b.dataset.welcomeSelect === selectedWelcomeMode);
        });
        return;
      }
      if (btn.dataset.welcomeStart) {
        const mode = selectedWelcomeMode;
        const lifeOn = (document.getElementById('welcome-life-toggle') as HTMLInputElement | null)?.checked;
        const lifeName = (document.getElementById('welcome-life-name') as HTMLInputElement | null)?.value ?? 'Ahmet Yılmaz';
        const lifeGender = ((document.getElementById('welcome-life-gender') as HTMLSelectElement | null)?.value ?? 'male') as LifeGender;
        const lifeAge = Number((document.getElementById('welcome-life-age') as HTMLInputElement | null)?.value ?? 28);
        state = createInitialState(Date.now() % 100000, mode);
        if (lifeOn) {
          enableLifeMode(state, lifeName, lifeGender, lifeAge);
        }
        state.speed = 1;
        selectedCityId = state.drivers['player'].cityId;
        mapRenderer.setSelectedCity(selectedCityId);
        overlay.remove();
        renderHud();
        renderSheet();
        showToast(
          mode === 'test'
            ? '🧪 Test Modu başlatıldı.'
            : mode === 'realistic'
              ? '🧭 Zor (Gerçekçi) Mod başlatıldı!'
              : mode === 'easy'
                ? '🌱 Kolay Mod başlatıldı!'
                : '🚛 Normal Mod başlatıldı!'
        );
        return;
      }
      if (btn.dataset.welcomeLoad) {
        const loaded = await loadFromSlot(btn.dataset.welcomeLoad);
        if (loaded) {
          state = loaded;
          state.speed = 1;
          selectedCityId = state.drivers['player'].cityId;
          mapRenderer.setSelectedCity(selectedCityId);
          overlay.remove();
          renderHud();
          renderSheet();
          showToast('Kayıtlı oyun yüklendi!');
        }
      }
    });

    document.body.appendChild(overlay);
    const lifeToggle = document.getElementById('welcome-life-toggle') as HTMLInputElement | null;
    const lifeFields = document.getElementById('welcome-life-fields');
    lifeToggle?.addEventListener('change', () => {
      if (lifeFields) lifeFields.style.display = lifeToggle.checked ? 'grid' : 'none';
    });
    if (localStorage.getItem('al_guide_seen_v3') !== '1') {
      openHowToPlayGuide();
      localStorage.setItem('al_guide_seen_v3', '1');
    }
  }

  void refreshSaveList();
  renderHud();
  if (new URLSearchParams(window.location.search).get('editor') === '1') {
    toggleMapEditor(true);
  } else {
    void openWelcomeScreen();
  }
  requestAnimationFrame(loop);
}
