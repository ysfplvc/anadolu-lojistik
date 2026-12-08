import { ACHIEVEMENTS, ACHIEVEMENT_MAP } from '../data/achievements';
import { CITIES, CITY_MAP } from '../data/cities';
import { TENDER_TEMPLATES } from '../data/competition';
import { DRIVER_CERTS, DRIVER_CERT_MAP, ECONOMY, GARAGE_LEVELS, LOAN_PACKAGES, LOAN_PACKAGE_MAP, TRAILER_REQUIRED_CERT } from '../data/economy';
import { TRAILER_MODELS, TRAILER_MODEL_MAP, TRUCK_MODELS, TRUCK_MODEL_MAP } from '../data/fleet';
import { t } from '../i18n';
import { TurkeyMapRenderer, type MapTheme } from '../render/mapRenderer';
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
  buyTrailer,
  buyTruck,
  detachTrailer,
  dispatchCargoJob,
  dispatchContractTrip,
  dispatchDeadhead,
  dispatchTenderTrip,
  dispatchTractorOnlyJob,
  enterTender,
  fireBranchManager,
  foundCompany,
  getBranchCapacity,
  getBranchTruckCount,
  hireBranchManager,
  hireDriver,
  openBranch,
  payOverdueLoanInstallment,
  repayLoanEarly,
  setBranchManagerMode,
  startFreelanceJob,
  takeLoan,
  trainDriver,
  transferDriver,
  unassignDriver,
  upgradeBranchGarage,
} from '../sim/actions';
import { computeForecast, computeLiveAlerts, computeMarketShare } from '../sim/analytics';
import { evaluateAchievements } from '../sim/achievements';
import { createInitialState, runBranchManagers, stepSimulation } from '../sim/engine';
import { findRoute } from '../sim/routing';
import type { ActiveTrip, DriverCert, GameState, GarageLevel, LoanPackageId, ManagerMode, SpeedMultiplier, TrailerType } from '../sim/types';
import { renderBalanceChart, renderRevenueExpenseChart } from './charts';
import { sound } from './sound';

type TabId = 'jobs' | 'trips' | 'fleet' | 'branches' | 'finance' | 'alerts' | 'saves' | 'achievements' | 'profile';
type FinanceSubTab = 'overview' | 'bank' | 'market';
type JobsSubTab = 'spot' | 'contracts' | 'tenders';
type JobFilterMode = 'all' | 'freelance' | 'tractor_only' | 'full_fleet';
type JobSortKey = 'reward' | 'distance' | 'rate';
type SortDir = 'desc' | 'asc';
type SheetMode = 'collapsed' | 'half' | 'full';

export function mountApp(root: HTMLElement): void {
  let theme: MapTheme = (localStorage.getItem('al_theme') as MapTheme) ?? 'dark';
  document.documentElement.dataset.theme = theme;

  let state: GameState = createInitialState(2026);
  let activeTab: TabId = 'jobs';
  let financeSubTab: FinanceSubTab = 'overview';
  let jobsSubTab: JobsSubTab = 'spot';
  let jobFilter: JobFilterMode = 'all';
  let jobSortKey: JobSortKey = 'reward';
  let jobSortDir: SortDir = 'desc';
  let selectedCityId: string = state.drivers['player'].cityId;
  let deliveryBranchId = '';
  let sheetMode: SheetMode = 'half';
  let lastNonZeroSpeed: SpeedMultiplier = 1;
  let saveSlots: SaveSlotMeta[] = [];
  let lastAutoSaveWeek = 0;
  let autoSaveIndex = 0;
  let isPointerDownInPanel = false;
  let playerFocusedOnce = false;
  let busDestCityId = 'ankara';
  const fleetOpen = { trucks: true, trailers: false, drivers: true, shop: false };
  let deferredInstallPrompt: { prompt: () => Promise<void> } | null = null;

  const speeds: SpeedMultiplier[] = [0, 1, 2, 4, 8, 16, 32];

  root.innerHTML = `
    <div class="layout">
      <aside id="sidebar" class="sidebar">
        <div id="sheet-handle" class="sheet-handle" title="Panel Boyutunu Değiştir">
          <div class="sheet-pill"></div>
        </div>
        <div class="sidebar-header">
          <div class="row">
            <strong style="font-size: 15px;">${t('appTitle')}</strong>
            <div class="row" style="gap: 4px;">
              <button id="pwa-install" class="btn primary" style="display:none;" title="Uygulamayı Kur">📲</button>
              <button id="ach-shortcut" class="btn" title="Başarımlar">🏆</button>
              <button id="sound-toggle" class="btn" title="Ses Aç/Kapat">${sound.isEnabled() ? '🔊' : '🔇'}</button>
              <button id="saves-shortcut" class="btn" title="Kayıtlar (S)">💾</button>
              <button id="theme-toggle" class="btn" title="Tema Değiştir">${theme === 'dark' ? t('themeLight') : t('themeDark')}</button>
            </div>
          </div>
          <div id="status-bar"></div>
          <div id="speed-controls" class="row" style="gap: 4px;"></div>
        </div>
        <div class="tabs" id="tab-bar">
          <button class="tab-btn active" data-tab="jobs">${t('tabJobs')}</button>
          <button class="tab-btn" data-tab="trips" id="trips-tab-btn">${t('tabTrips')}</button>
          <button class="tab-btn" data-tab="fleet">${t('tabFleet')}</button>
          <button class="tab-btn" data-tab="branches">${t('tabBranches')}</button>
          <button class="tab-btn" data-tab="finance">${t('tabFinance')}</button>
          <button class="tab-btn" data-tab="alerts" id="alerts-tab-btn">${t('tabAlerts')}</button>
        </div>
        <div id="panel-body" class="panel-body"></div>
      </aside>
      <main class="map-wrapper">
        <div id="critical-banner" class="critical-banner hidden"></div>
        <div id="map-root" style="width: 100%; height: 100%;"></div>
        <div class="map-controls">
          <button id="zoom-in" class="btn" title="Yakınlaştır">+</button>
          <button id="zoom-out" class="btn" title="Uzaklaştır">−</button>
          <button id="zoom-fit" class="btn" title="Türkiye'yi Ortala">⌖</button>
          <button id="focus-player" class="btn" title="Ana Şoförün Konumuna Git">👤</button>
        </div>
        <div id="map-legend" class="map-legend collapsed">
          <div id="legend-toggle" class="row" style="cursor:pointer; gap:10px;">
            <strong style="color:var(--text-main);">🗺️ Harita Göstergesi</strong>
            <span id="season-badge" class="badge">İlkbahar</span>
          </div>
          <div class="legend-body" style="margin-top:6px;">
            <div>★ Ana Merkez • S1-S3 Şube • ⚡ Oto Müdür</div>
            <div>👤 Ana Şoför • 👷 Boştaki İşçi</div>
            <div><span style="color:#fb923c;">━</span> Otoyol • <span style="color:#f87171;">━</span> Bölünmüş • <span style="color:#ca8a04;">┄</span> Geçit</div>
            <div>! Ön Uyarı • ❄ Kar/Tipi • ✕ Kapalı Geçit</div>
          </div>
        </div>
        <div id="toast" class="toast"></div>
      </main>
    </div>
    <input id="import-file" type="file" accept=".json" style="display: none;" />
  `;

  const sidebarEl = document.getElementById('sidebar')!;
  const statusBar = document.getElementById('status-bar')!;
  const speedControls = document.getElementById('speed-controls')!;
  const tabBar = document.getElementById('tab-bar')!;
  const tripsTabBtn = document.getElementById('trips-tab-btn')!;
  const alertsTabBtn = document.getElementById('alerts-tab-btn')!;
  const panelBody = document.getElementById('panel-body')!;
  const criticalBanner = document.getElementById('critical-banner')!;
  const toastEl = document.getElementById('toast')!;
  const importInput = document.getElementById('import-file') as HTMLInputElement;

  let toastTimer: number | undefined;
  function showToast(msg: string, durationMs = 2500): void {
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => toastEl.classList.remove('show'), durationMs);
  }

  function applySheetMode(mode: SheetMode): void {
    sheetMode = mode;
    sidebarEl.classList.toggle('sheet-collapsed', mode === 'collapsed');
    sidebarEl.classList.toggle('sheet-full', mode === 'full');
  }

  function switchTab(tab: TabId): void {
    activeTab = tab;
    if (sheetMode === 'collapsed') applySheetMode('half');
    tabBar.querySelectorAll<HTMLButtonElement>('.tab-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.tab === activeTab);
    });
    renderPanel();
  }

  const mapRenderer = new TurkeyMapRenderer(document.getElementById('map-root')!, (cityId) => {
    selectedCityId = cityId;
    playerFocusedOnce = false;
    if (activeTab === 'jobs' || activeTab === 'branches' || activeTab === 'fleet') renderPanel();
    showToast(`${CITY_MAP[cityId]?.name ?? cityId} seçildi`);
  });
  mapRenderer.setTheme(theme);
  mapRenderer.setSelectedCity(selectedCityId);

  async function refreshSaveList(): Promise<void> {
    try {
      saveSlots = await listSaveSlots();
    } catch {
      saveSlots = [];
    }
    if (activeTab === 'saves') renderPanel();
  }

  async function triggerAutoSave(): Promise<void> {
    autoSaveIndex = (autoSaveIndex % 3) + 1;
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

  function renderHeader(): void {
    const c = state.calendar;
    const dateStr = `${String(c.day).padStart(2, '0')}.${String(c.month).padStart(2, '0')}.${c.year} ${String(Math.floor(c.hour)).padStart(2, '0')}:00`;
    const alerts = computeLiveAlerts(state);
    const critAlerts = alerts.filter((a) => a.severity === 'critical');
    const warnCount = alerts.filter((a) => a.severity === 'warning').length;

    const moneyClass = state.money < 0 ? 'danger' : '';
    const alertChipClass = critAlerts.length > 0 ? 'danger' : warnCount > 0 ? 'warning' : '';

    statusBar.innerHTML = `
      <div class="row" style="font-size: 12px; color: var(--text-muted); margin-bottom: 5px;">
        <span><strong>${dateStr}</strong></span>
        <span>${state.gameMode === 'test' ? '🧪 Test • ' : ''}${state.companyName ?? 'Serbest Şoför'}</span>
      </div>
      <div class="chip-bar">
        <button class="chip ${moneyClass}" data-jump-tab="finance">💰 ${Math.round(state.money).toLocaleString('tr-TR')} ₺</button>
        <button class="chip" data-jump-tab="finance">⛽ ${state.fuelPricePerLiter.toFixed(1)}₺ ${state.fuelTrend === 'rising' ? '↗' : state.fuelTrend === 'falling' ? '↘' : '→'}</button>
        <button class="chip" data-jump-tab="fleet">🚛 ${Object.keys(state.trucks).length}</button>
        <button class="chip ${alertChipClass}" data-jump-tab="alerts">🔔 ${alerts.length}</button>
      </div>
    `;

    const activeTripCount = Object.keys(state.activeTrips).length;
    tripsTabBtn.textContent = activeTripCount > 0 ? `${t('tabTrips')}(${activeTripCount})` : t('tabTrips');
    alertsTabBtn.innerHTML = `${t('tabAlerts')}${critAlerts.length > 0 ? '<span class="tab-dot"></span>' : ''}`;

    if (critAlerts.length > 0) {
      criticalBanner.classList.remove('hidden');
      criticalBanner.innerHTML = `
        <span>⚠️ ${critAlerts[0].title}: ${critAlerts[0].message}</span>
        <span style="text-decoration: underline; white-space: nowrap;">İncele</span>
      `;
    } else {
      criticalBanner.classList.add('hidden');
    }

    const seasonEl = document.getElementById('season-badge');
    if (seasonEl) {
      const seasonNames: Record<string, string> = {
        spring: '🌱 İlkbahar',
        summer: '☀️ Yaz',
        autumn: '🍂 Sonbahar',
        winter: '❄️ Kış',
      };
      seasonEl.textContent = seasonNames[state.calendar.season] ?? state.calendar.season;
    }

    speedControls.innerHTML = speeds
      .map(
        (s) =>
          `<button class="btn ${state.speed === s ? 'active' : ''}" style="flex:1; min-height:30px; padding:4px;" data-speed="${s}">${s === 0 ? '⏸' : `${s}x`}</button>`
      )
      .join('');
  }

  function renderOnboardingCard(): string {
    if (state.onboardingDismissed) return '';
    const steps = [
      { done: state.stats.completedJobs >= 1, text: '1. İlk serbest seferini tamamla (İşler sekmesinden iş al).' },
      { done: Boolean(state.companyName), text: '2. Filo sekmesinden kendi lojistik şirketini kur.' },
      { done: Object.keys(state.trucks).length >= 1, text: '3. İlk çekicini satın al (gerekirse Bankadan kredi çek).' },
      {
        done: Object.values(state.trucks).some((tr) => Boolean(tr.driverId)),
        text: '4. Çekicine şoför ata (dorsesiz veya dorse bağlayıp sefere çık).',
      },
      {
        done: Object.values(state.branches).some((b) => Boolean(b.managerId)),
        text: '5. Garajını Sv.2 yapıp Şube Müdürü ata (otomatik sevkiyat).',
      },
    ];
    if (steps.every((s) => s.done)) return '';

    return `
      <div class="onboarding-card">
        <div class="row" style="margin-bottom:6px;">
          <strong style="font-size:12.5px; color:var(--accent);">🧭 Kariyer Başlangıç Rehberi</strong>
          <button class="btn" style="padding:2px 7px; min-height:24px; font-size:11px;" data-dismiss-onboarding="1">Gizle</button>
        </div>
        ${steps
          .map(
            (s) =>
              `<div class="onboarding-step ${s.done ? 'done' : ''}"><span>${s.done ? '✅' : '⬜'}</span><span>${s.text}</span></div>`
          )
          .join('')}
      </div>
    `;
  }

  function getTripKindLabel(tr: ActiveTrip): string {
    if (tr.tenderId) return '🏛️ Büyük İhale';
    if (tr.contractId) return '📑 Düzenli Kontrat';
    if (tr.kind === 'company_cargo') return '📦 Tek Seferlik (Tam Filo)';
    if (tr.kind === 'tractor_only') return '📦 Tek Seferlik (Çekici / Dorsesiz)';
    if (tr.kind === 'freelance') return '📦 Tek Seferlik (Serbest İş)';
    if (tr.kind === 'deadhead') return '🔄 Boş Nakil';
    return '🚌 Otobüs Transferi';
  }

  function renderTripsTab(): string {
    const activeTrips = Object.values(state.activeTrips);
    if (activeTrips.length === 0) {
      return `
        <div class="card">
          <strong style="font-size:13px;">Yoldaki Seferler</strong>
          <p style="font-size:12.5px; color:var(--text-muted); margin-top:6px;">
            Şu an yolda aktif sefer yok. <strong>İşler</strong> sekmesinden yeni bir sefer başlatabilirsin.
          </p>
        </div>
      `;
    }

    const cards = activeTrips
      .map((tr) => {
        const pct = Math.min(100, Math.round((tr.traveledKm / tr.totalDistanceKm) * 100));
        const remKm = Math.max(0, Math.round(tr.totalDistanceKm - tr.traveledKm));
        const etaHours = Math.max(1, Math.ceil(remKm / Math.max(tr.avgSpeedKmh, 20)));
        const drv = state.drivers[tr.driverId];
        const trk = tr.truckId ? state.trucks[tr.truckId] : null;
        const trkLabel = trk
          ? `Şirket Çekicisi: ${TRUCK_MODEL_MAP[trk.modelId]?.name ?? trk.modelId}`
          : tr.kind === 'freelance'
            ? 'Araç: Firma Tırı'
            : 'Ulaşım: Şehirlerarası Otobüs';
        const trlLabel = tr.trailerId
          ? `Şirket Dorsesi: ${TRAILER_MODEL_MAP[state.trailers[tr.trailerId]?.type]?.name ?? ''}`
          : tr.kind === 'tractor_only' && tr.trailerType
            ? `Müşteri Dorsesi: ${TRAILER_MODEL_MAP[tr.trailerType].name}`
            : tr.kind === 'freelance' && tr.trailerType
              ? `Firma Dorsesi: ${TRAILER_MODEL_MAP[tr.trailerType].name}`
              : '';
        const loadTag =
          tr.loadingHoursRemaining > 0
            ? ` • 📦 Yükleniyor (${tr.loadingHoursRemaining.toFixed(1)}s)`
            : '';
        const restTag =
          drv && drv.restHoursRemaining > 0 && tr.kind !== 'driver_transfer'
            ? ` • 😴 Mola (${Math.ceil(drv.restHoursRemaining)}s)`
            : '';

        return `
          <div class="card">
            <div class="row">
              <span class="trip-badge">${getTripKindLabel(tr)}</span>
              <span style="font-weight:700; font-size:12px;">%${pct} (${remKm} km • ~${etaHours}s)</span>
            </div>
            <div style="margin-top:5px; font-weight:600; font-size:13px;">
              ${CITY_MAP[tr.originCityId]?.name} → ${CITY_MAP[tr.destCityId]?.name}
            </div>
            <div style="font-size:12px; color:var(--text-muted); margin-top:2px;">
              Yük: ${tr.cargoName}${tr.reward > 0 ? ` • Gelir: ${tr.reward.toLocaleString('tr-TR')} ₺` : ''}<br/>
              Şoför: ${drv?.name ?? '-'}${loadTag}${restTag}${tr.driverBonus > 0 ? ` • Prim: ${tr.driverBonus.toLocaleString('tr-TR')} ₺` : ''}<br/>
              ${trkLabel}${trlLabel ? ` • ${trlLabel}` : ''}
            </div>
            <div style="height: 5px; background: var(--border-color); border-radius: 3px; margin-top: 6px; overflow:hidden;">
              <div style="width: ${pct}%; height: 100%; background: var(--accent);"></div>
            </div>
          </div>
        `;
      })
      .join('');

    return `
      <div class="row">
        <strong style="font-size:13px;">Yoldaki Seferler (${activeTrips.length})</strong>
      </div>
      ${cards}
    `;
  }

  function renderProfileTab(): string {
    const p = state.drivers['player'];
    const pCity = CITY_MAP[p.cityId]?.name ?? p.cityId;
    const assignedTruck = p.assignedTruckId ? state.trucks[p.assignedTruckId] : null;
    const assignedModel = assignedTruck ? TRUCK_MODEL_MAP[assignedTruck.modelId]?.name : null;
    const tachoText =
      p.restHoursRemaining > 0
        ? `😴 Zorunlu Mola (${Math.ceil(p.restHoursRemaining)} saat kaldı)`
        : `⏱️ ${p.driveHoursSinceRest.toFixed(1)} / ${ECONOMY.tachographMaxDriveHours} saat sürüş`;

    const stageLabels: Record<string, string> = {
      freelancer: 'Serbest Şoför',
      owner_operator: 'Tek Tırlı İşletme',
      regional: 'Bölgesel Lojistik Filosu',
      national: 'Ulusal Lojistik Ağı',
    };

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
    const busHours = busRoute
      ? Math.max(1, Math.ceil(busRoute.totalDistanceKm / ECONOMY.driverTransferSpeedKmh))
      : 0;
    const canTakeBus = !p.activeTripId && !p.assignedTruckId && Boolean(busRoute) && state.money >= busCost;

    const certBadges =
      p.certifications.length > 0
        ? p.certifications.map((c) => `<span class="badge">${DRIVER_CERT_MAP[c].name}</span>`).join(' ')
        : '<span style="font-size:12px; color:var(--text-muted);">Henüz uzmanlık belgesi yok</span>';

    const missingCerts = DRIVER_CERTS.filter((c) => !p.certifications.includes(c.id));

    return `
      <div class="card">
        <div class="row">
          <strong style="font-size:15px;">👤 ${p.name} (Ben)</strong>
          <span class="badge">${stageLabels[state.careerStage] ?? state.careerStage}</span>
        </div>
        <div class="kpi-grid" style="margin-top:8px;">
          <div class="kpi-box">
            <div class="kpi-label">Konum</div>
            <div class="kpi-val">${p.activeTripId ? 'Yolda 🚛' : pCity}</div>
          </div>
          <div class="kpi-box">
            <div class="kpi-label">İtibar / Kredi Notu</div>
            <div class="kpi-val">${state.reputation} ⭐ • ${state.creditScore}/100</div>
          </div>
          <div class="kpi-box">
            <div class="kpi-label">Tamamlanan Sefer</div>
            <div class="kpi-val">${p.completedJobs} (Toplam: ${state.stats.completedJobs})</div>
          </div>
          <div class="kpi-box">
            <div class="kpi-label">Takograf</div>
            <div class="kpi-val" style="font-size:12px;">${tachoText}</div>
          </div>
        </div>
        <div style="font-size:12px; color:var(--text-muted); margin-top:8px;">
          Atanmış Araç: <strong>${assignedModel ?? 'Yok (Serbest)'}</strong>
          ${assignedTruck && !assignedTruck.activeTripId ? ` <button class="btn" style="padding:3px 7px; min-height:24px; font-size:11px; margin-left:6px;" data-unassign-truck="${assignedTruck.id}">Çekiciden İn</button>` : ''}
        </div>
      </div>

      <div class="card">
        <strong style="font-size:13px;">🚌 Şehirlerarası Otobüsle Başka Şehre Git</strong>
        <p style="font-size:11.5px; color:var(--text-muted); margin:4px 0 8px;">
          İstediğin şehri seçip ücret karşılığı otobüsle transfer olabilirsin.
        </p>
        <div class="row" style="gap:6px; margin-bottom:8px;">
          <select id="profile-bus-city" class="select" style="flex:1;">${cityOpts}</select>
        </div>
        ${
          busRoute
            ? `<div style="font-size:12px; color:var(--text-muted); margin-bottom:8px;">
                ${pCity} → ${CITY_MAP[busDestCityId]?.name} • <strong>${busRoute.totalDistanceKm} km</strong> • ~${busHours} saat • Ücret: <strong>${busCost.toLocaleString('tr-TR')} ₺</strong>
              </div>`
            : ''
        }
        ${
          p.activeTripId
            ? '<div style="font-size:11.5px; color:var(--warning);">Şu an yoldasın, seferin bitince otobüse binebilirsin.</div>'
            : p.assignedTruckId
              ? '<div style="font-size:11.5px; color:var(--warning);">Otobüse binmek için önce yukarıdan çekiciden inmelisin.</div>'
              : `<button class="btn primary" style="width:100%;" data-transfer-driver="player" data-dest="${busDestCityId}" ${canTakeBus ? '' : 'disabled'}>
                  🚌 Otobüs Bileti Al (${busCost.toLocaleString('tr-TR')} ₺)
                </button>`
        }
      </div>

      <div class="card">
        <strong style="font-size:13px;">🎓 Uzmanlık Belgelerin</strong>
        <div style="margin-top:6px; display:flex; gap:5px; flex-wrap:wrap;">${certBadges}</div>
        ${
          missingCerts.length > 0
            ? `<div class="row" style="margin-top:8px; justify-content:flex-start; flex-wrap:wrap; gap:5px;">
                ${missingCerts
                  .map(
                    (c) =>
                      `<button class="btn" style="padding:4px 8px; min-height:28px; font-size:11.5px;" data-train-driver="player" data-cert="${c.id}" ${state.money < c.trainingCost ? 'disabled' : ''}>+${c.shortLabel} (${(c.trainingCost / 1000).toFixed(0)}K ₺)</button>`
                  )
                  .join('')}
              </div>`
            : '<div style="font-size:11.5px; color:var(--success); margin-top:6px;">Tüm uzmanlık belgelerine sahipsin!</div>'
        }
      </div>
    `;
  }

  function renderJobsTab(): string {
    const subNav = `
      <div class="subtabs-3">
        <button class="btn ${jobsSubTab === 'spot' ? 'active' : ''}" data-jobs-sub="spot">📦 Spot</button>
        <button class="btn ${jobsSubTab === 'contracts' ? 'active' : ''}" data-jobs-sub="contracts">📑 Kontrat (${Object.keys(state.activeContracts).length})</button>
        <button class="btn ${jobsSubTab === 'tenders' ? 'active' : ''}" data-jobs-sub="tenders">🏛️ İhale (${Object.keys(state.activeTenders).length})</button>
      </div>
    `;

    if (jobsSubTab === 'tenders') {
      if (!state.companyName) {
        return `${subNav}<div class="card"><p style="font-size:12.5px; color:var(--text-muted);">Büyük devlet ve sanayi ihalelerine katılmak için önce <strong>Filo</strong> sekmesinden şirketini kurmalısın.</p></div>`;
      }

      const activeTendersHtml =
        Object.values(state.activeTenders)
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
                  <strong>🏛️ ${tnd.title}</strong>
                  <span class="badge">${tnd.completedTrips}/${tnd.requiredTrips} • ${daysLeft}g</span>
                </div>
                <div style="font-size:12px; color:var(--text-muted); margin:4px 0;">
                  ${tnd.clientName} • ${CITY_MAP[tnd.originCityId]?.name} → ${CITY_MAP[tnd.destCityId]?.name} (${TRAILER_MODEL_MAP[tnd.trailerType].name})
                  <br/>Sefer: ${tnd.rewardPerTrip.toLocaleString('tr-TR')} ₺ • Prim: +${tnd.completionBonus.toLocaleString('tr-TR')} ₺ • Pazar Payı +
                </div>
                <div class="row" style="justify-content:flex-end;">
                  <button class="btn primary" data-dispatch-tender="${tnd.id}" data-tender-truck="${readyTruck?.id ?? ''}" ${canSend ? '' : 'disabled'}>
                    ${canSend ? 'İhale Seferi Gönder' : `${CITY_MAP[tnd.originCityId]?.name}'da Uygun Tır/Belge Yok`}
                  </button>
                </div>
              </div>
            `;
          })
          .join('') || '<p style="font-size:12.5px; color:var(--text-muted);">Aktif büyük ihalen yok.</p>';

      const truckCount = Object.keys(state.trucks).length;
      const templatesHtml = TENDER_TEMPLATES.map((tpl) => {
        const done = state.completedTenderTemplateIds.includes(tpl.id);
        const active = Object.values(state.activeTenders).some((t) => t.templateId === tpl.id);
        const reqCert = TRAILER_REQUIRED_CERT[tpl.trailerType];
        const meetsRep = state.reputation >= tpl.minReputation;
        const meetsFleet = truckCount >= tpl.minTrucks;
        const canEnter =
          !done &&
          !active &&
          meetsRep &&
          meetsFleet &&
          Object.keys(state.activeTenders).length < ECONOMY.maxActiveTenders;

        return `
          <div class="card">
            <div class="row">
              <strong>${tpl.title}</strong>
              <span class="badge">${done ? '✅ Tamamlandı' : active ? 'Aktif' : `${tpl.requiredTrips} Sefer / ${tpl.durationDays}g`}</span>
            </div>
            <div style="font-size:12px; color:var(--text-muted); margin:4px 0;">
              ${tpl.clientName} • ${CITY_MAP[tpl.originCityId]?.name} → ${CITY_MAP[tpl.destCityId]?.name}
              <br/>Dorse: ${TRAILER_MODEL_MAP[tpl.trailerType].name}${reqCert ? ` (${DRIVER_CERT_MAP[reqCert].shortLabel})` : ''} • Prim: +${tpl.completionBonus.toLocaleString('tr-TR')} ₺
            </div>
            <div class="row" style="font-size:11.5px; color:var(--text-muted);">
              <span>Şart: ${tpl.minReputation} İtibar (${meetsRep ? '✓' : '✕'}) • ${tpl.minTrucks} Tır (${meetsFleet ? '✓' : '✕'})</span>
              <button class="btn primary" data-enter-tender="${tpl.id}" ${canEnter ? '' : 'disabled'}>
                ${done ? 'Tamamlandı' : active ? 'Devam Ediyor' : 'İhaleye Gir'}
              </button>
            </div>
          </div>
        `;
      }).join('');

      return `
        ${subNav}
        <strong style="font-size:13px;">Aktif İhaleler (${Object.keys(state.activeTenders).length}/${ECONOMY.maxActiveTenders})</strong>
        ${activeTendersHtml}
        <strong style="font-size:13px; margin-top:4px;">Büyük Devlet & Sanayi İhaleleri</strong>
        ${templatesHtml}
      `;
    }

    if (jobsSubTab === 'contracts') {
      if (!state.companyName) {
        return `${subNav}<div class="card"><p style="font-size:12.5px; color:var(--text-muted);">Düzenli firma kontratları için önce <strong>Filo</strong> sekmesinden şirketini kurmalısın.</p></div>`;
      }

      const activeList = Object.values(state.activeContracts)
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
                <strong>${cnt.clientName}</strong>
                <span class="badge">${cnt.completedTrips}/${cnt.requiredTrips} • ${daysLeft}g</span>
              </div>
              <div style="font-size:12px; color:var(--text-muted); margin:4px 0;">
                ${CITY_MAP[cnt.originCityId]?.name} → ${CITY_MAP[cnt.destCityId]?.name} • ${TRAILER_MODEL_MAP[cnt.trailerType].name}
                <br/>Sefer: ${cnt.rewardPerTrip.toLocaleString('tr-TR')} ₺ • Prim: +${cnt.completionBonus.toLocaleString('tr-TR')} ₺ • Ceza: -${cnt.penaltyFee.toLocaleString('tr-TR')} ₺
              </div>
              <div class="row" style="justify-content:flex-end;">
                <button class="btn primary" data-dispatch-contract="${cnt.id}" data-contract-truck="${readyTruck?.id ?? ''}" ${canSend ? '' : 'disabled'}>
                  ${canSend ? 'Kontrat Seferi Gönder' : `${CITY_MAP[cnt.originCityId]?.name}'da Uygun Tır/Belge Yok`}
                </button>
              </div>
            </div>
          `;
        })
        .join('') || '<p style="font-size:12.5px; color:var(--text-muted);">Aktif kontratın yok.</p>';

      const offersList = Object.values(state.contractOffers)
        .map((off) => {
          const reqCert = TRAILER_REQUIRED_CERT[off.trailerType];
          const locked = state.reputation < off.minReputation || Object.keys(state.activeContracts).length >= ECONOMY.maxActiveContracts;
          return `
            <div class="card">
              <div class="row">
                <strong>${off.clientName}</strong>
                <span class="badge">${off.requiredTrips} Sefer / ${off.durationDays}g</span>
              </div>
              <div style="font-size:12px; color:var(--text-muted); margin:4px 0;">
                ${CITY_MAP[off.originCityId]?.name} → ${CITY_MAP[off.destCityId]?.name} (${off.distanceKm} km) • ${TRAILER_MODEL_MAP[off.trailerType].name}
                ${reqCert ? `• Belge: ${DRIVER_CERT_MAP[reqCert].shortLabel}` : ''}
                <br/>Sefer başı: ${off.rewardPerTrip.toLocaleString('tr-TR')} ₺ • Prim: +${off.completionBonus.toLocaleString('tr-TR')} ₺
              </div>
              <div class="row" style="justify-content:space-between; font-size:11.5px; color:var(--text-muted);">
                <span>Min. İtibar: ${off.minReputation} (Sen: ${state.reputation})</span>
                <button class="btn primary" data-accept-contract="${off.id}" ${locked ? 'disabled' : ''}>İmzala</button>
              </div>
            </div>
          `;
        })
        .join('');

      return `
        ${subNav}
        <strong style="font-size:13px;">Aktif Kontratlar (${Object.keys(state.activeContracts).length}/${ECONOMY.maxActiveContracts})</strong>
        ${activeList}
        <strong style="font-size:13px; margin-top:4px;">Yeni Kontrat Teklifleri</strong>
        ${offersList}
      `;
    }

    const player = state.drivers['player'];
    const cityName = CITY_MAP[selectedCityId]?.name ?? selectedCityId;

    const fullFleetTrucks = Object.values(state.trucks).filter(
      (trk) => trk.cityId === selectedCityId && !trk.activeTripId && trk.driverId && trk.trailerId
    );
    const tractorOnlyTrucks = Object.values(state.trucks).filter(
      (trk) => trk.cityId === selectedCityId && !trk.activeTripId && trk.driverId && !trk.trailerId
    );

    const tripsHtml = '';

    let playerBusCard = '';
    if (!player.activeTripId && !player.assignedTruckId && player.cityId !== selectedCityId) {
      const busRoute = findRoute(player.cityId, selectedCityId);
      if (busRoute) {
        const busCost = Math.round(
          ECONOMY.driverTransferCostBase + busRoute.totalDistanceKm * ECONOMY.driverTransferCostPerKm
        );
        const busHours = Math.max(1, Math.ceil(busRoute.totalDistanceKm / ECONOMY.driverTransferSpeedKmh));
        playerBusCard = `
          <div class="card">
            <div class="row" style="font-size:12.5px;">
              <strong>🚌 ${cityName} Şehrine Otobüsle Git</strong>
              <span>${busCost.toLocaleString('tr-TR')} ₺</span>
            </div>
            <div class="row" style="font-size:11.5px; color:var(--text-muted); margin-top:4px;">
              <span>${CITY_MAP[player.cityId]?.name} → ${cityName} (${busRoute.totalDistanceKm} km • ~${busHours}s)</span>
              <button class="btn primary" data-transfer-driver="player" data-dest="${selectedCityId}" ${state.money < busCost ? 'disabled' : ''}>Bilet Al</button>
            </div>
          </div>
        `;
      }
    }

    const getEffectiveReward = (j: typeof state.marketJobs[string]): number => {
      if (jobFilter === 'freelance') return j.freelancerReward;
      if (jobFilter === 'tractor_only') return j.tractorOnlyReward;
      if (jobFilter === 'full_fleet') return j.grossReward;
      const hasFull = fullFleetTrucks.some((t) => state.trailers[t.trailerId!]?.type === j.trailerType);
      if (hasFull) return j.grossReward;
      if (tractorOnlyTrucks.length > 0) return j.tractorOnlyReward;
      return j.freelancerReward;
    };

    const jobsHere = Object.values(state.marketJobs)
      .filter((j) => j.originCityId === selectedCityId)
      .sort((a, b) => {
        const mul = jobSortDir === 'desc' ? -1 : 1;
        if (jobSortKey === 'distance') return (a.distanceKm - b.distanceKm) * mul;
        if (jobSortKey === 'rate') {
          return (getEffectiveReward(a) / a.distanceKm - getEffectiveReward(b) / b.distanceKm) * mul;
        }
        return (getEffectiveReward(a) - getEffectiveReward(b)) * mul;
      })
      .slice(0, 14);

    const sortArrow = (k: JobSortKey) =>
      jobSortKey === k ? (jobSortDir === 'desc' ? ' ↓' : ' ↑') : '';

    const controlsHtml = `
      <div class="card" style="padding:8px 10px; display:flex; flex-direction:column; gap:6px;">
        <div class="filter-row">
          <button class="filter-btn ${jobFilter === 'all' ? 'active' : ''}" data-job-filter="all">Tümü</button>
          <button class="filter-btn ${jobFilter === 'freelance' ? 'active' : ''}" data-job-filter="freelance">Serbest</button>
          <button class="filter-btn ${jobFilter === 'tractor_only' ? 'active' : ''}" data-job-filter="tractor_only">Çekici (Dorsesiz)</button>
          <button class="filter-btn ${jobFilter === 'full_fleet' ? 'active' : ''}" data-job-filter="full_fleet">Tam Filo</button>
        </div>
        <div class="filter-row" style="align-items:center;">
          <span style="font-size:11px; color:var(--text-muted); margin-right:2px;">Sırala:</span>
          <button class="filter-btn ${jobSortKey === 'reward' ? 'active' : ''}" data-job-sort="reward">Ücret${sortArrow('reward')}</button>
          <button class="filter-btn ${jobSortKey === 'distance' ? 'active' : ''}" data-job-sort="distance">Mesafe${sortArrow('distance')}</button>
          <button class="filter-btn ${jobSortKey === 'rate' ? 'active' : ''}" data-job-sort="rate">₺/km${sortArrow('rate')}</button>
        </div>
      </div>
    `;

    const jobsHtml =
      jobsHere.length === 0
        ? `<p style="color: var(--text-muted); font-size: 13px;">${t('noLocalJobs')}</p>`
        : jobsHere
            .map((j) => {
              const destName = CITY_MAP[j.destCityId]?.name ?? j.destCityId;
              const trlName = TRAILER_MODEL_MAP[j.trailerType].name;
              const reqCert = TRAILER_REQUIRED_CERT[j.trailerType];
              const shownReward = getEffectiveReward(j);
              const ratePerKm = (shownReward / Math.max(1, j.distanceKm)).toFixed(1);

              const canFreelance =
                !player.activeTripId && !player.assignedTruckId && player.cityId === j.originCityId;

              const matchingFullTruck = fullFleetTrucks.find((trk) => {
                const trl = state.trailers[trk.trailerId!];
                const drv = state.drivers[trk.driverId!];
                if (!trl || !drv || trl.type !== j.trailerType) return false;
                return !reqCert || drv.certifications.includes(reqCert);
              });

              const matchingTractorTruck = tractorOnlyTrucks.find((trk) => {
                const drv = state.drivers[trk.driverId!];
                if (!drv) return false;
                return !reqCert || drv.certifications.includes(reqCert);
              });

              let actionBtn = '';
              if (jobFilter === 'full_fleet') {
                actionBtn = `<button class="btn ${matchingFullTruck ? 'primary' : ''}" data-dispatch-truck="${matchingFullTruck?.id ?? ''}" data-job="${j.id}" ${matchingFullTruck ? '' : 'disabled'}>Tam Filo Gönder</button>`;
              } else if (jobFilter === 'tractor_only') {
                actionBtn = `<button class="btn ${matchingTractorTruck ? 'primary' : ''}" data-dispatch-tractor="${matchingTractorTruck?.id ?? ''}" data-job="${j.id}" ${matchingTractorTruck ? '' : 'disabled'}>Çekiciyle Al (Dorsesiz)</button>`;
              } else if (jobFilter === 'freelance') {
                actionBtn = `<button class="btn ${canFreelance ? 'primary' : ''}" data-freelance-job="${j.id}" ${canFreelance ? '' : 'disabled'}>Serbest Al</button>`;
              } else {
                if (matchingFullTruck) {
                  actionBtn = `<button class="btn primary" data-dispatch-truck="${matchingFullTruck.id}" data-job="${j.id}">Tam Filo (${j.grossReward.toLocaleString('tr-TR')}₺)</button>`;
                } else if (matchingTractorTruck) {
                  actionBtn = `<button class="btn primary" data-dispatch-tractor="${matchingTractorTruck.id}" data-job="${j.id}">Çekiciyle Al (${j.tractorOnlyReward.toLocaleString('tr-TR')}₺)</button>`;
                } else {
                  actionBtn = `<button class="btn ${canFreelance ? 'primary' : ''}" data-freelance-job="${j.id}" ${canFreelance ? '' : 'disabled'}>Serbest Al (${j.freelancerReward.toLocaleString('tr-TR')}₺)</button>`;
                }
              }

              return `
                <div class="card">
                  <div class="row">
                    <strong>${cityName} → ${destName}</strong>
                    <strong>${shownReward.toLocaleString('tr-TR')} ₺</strong>
                  </div>
                  <div class="row" style="margin-top: 4px; font-size: 12px; color: var(--text-muted);">
                    <span>${j.cargoName} • ${j.distanceKm} km (${ratePerKm} ₺/km)</span>
                    <span class="badge">${trlName}${reqCert ? ` (${DRIVER_CERT_MAP[reqCert].shortLabel})` : ''}</span>
                  </div>
                  <div class="row" style="margin-top: 8px; justify-content: flex-end;">
                    ${actionBtn}
                  </div>
                </div>
              `;
            })
            .join('');

    return `
      ${subNav}
      ${renderOnboardingCard()}
      ${tripsHtml}
      <div class="row">
        <strong style="font-size: 13px;">${cityName} İlanları (${jobsHere.length})</strong>
        <button class="btn" data-focus-player="1">👤 Ben</button>
      </div>
      ${playerBusCard}
      ${controlsHtml}
      ${jobsHtml}
    `;
  }

  function renderFleetTab(): string {
    const player = state.drivers['player'];
    if (!state.companyName) {
      const hqName = CITY_MAP[player.cityId]?.name ?? player.cityId;
      return `
        <div class="card">
          <strong style="font-size: 14px;">${t('foundCompanyTitle')}</strong>
          <p style="font-size: 12.5px; color: var(--text-muted); margin: 6px 0 10px;">
            Şirketini bulunduğun <strong>${hqName}</strong> şehrinde Ana Merkez olarak kurabilir, ardından çekici, dorse ve şoför yönetimine geçebilirsin.
          </p>
          <button class="btn primary" data-found-company="${player.cityId}">${t('foundCompanyBtn')}: ${hqName}</button>
        </div>
      `;
    }

    const activeDeliveryId = ensureDeliveryBranch();
    const branchOptions = Object.keys(state.branches)
      .map(
        (cid) =>
          `<option value="${cid}" ${cid === activeDeliveryId ? 'selected' : ''}>${CITY_MAP[cid]?.name} (${getBranchTruckCount(state, cid)}/${getBranchCapacity(state, cid)})</option>`
      )
      .join('');

    const trucksList = Object.values(state.trucks);
    const trailersList = Object.values(state.trailers);
    const driversList = Object.values(state.drivers);

    const trucksHtml =
      trucksList
        .map((trk) => {
          const model = TRUCK_MODEL_MAP[trk.modelId];
          const city = CITY_MAP[trk.cityId]?.name ?? trk.cityId;
          const homeCity = CITY_MAP[trk.homeBranchCityId]?.name ?? trk.homeBranchCityId;
          const freeTrailersHere = trailersList.filter(
            (tr) => !tr.attachedTruckId && tr.cityId === trk.cityId
          );
          const freeDriversHere = driversList.filter(
            (d) => !d.assignedTruckId && !d.activeTripId && d.cityId === trk.cityId
          );
          const busy = Boolean(trk.activeTripId);
          const outsideGarage = !busy && !state.branches[trk.cityId];

          const trailerSelectorHtml =
            !busy && !trk.trailerId && freeTrailersHere.length > 0
              ? `<div class="row" style="width:100%; margin-top:4px;">
                  <select class="select" style="flex:1;" id="sel-trailer-${trk.id}">
                    ${freeTrailersHere
                      .map((tr) => {
                        const tm = TRAILER_MODEL_MAP[tr.type];
                        return `<option value="${tr.id}">${tm.name} (x${tm.rateMultiplier})</option>`;
                      })
                      .join('')}
                  </select>
                  <button class="btn" data-attach-select-truck="${trk.id}">Dorse Bağla</button>
                </div>`
              : '';

          const driverSelectorHtml =
            !busy && !trk.driverId && freeDriversHere.length > 0
              ? `<div class="row" style="width:100%; margin-top:4px;">
                  <select class="select" style="flex:1;" id="sel-driver-${trk.id}">
                    ${freeDriversHere
                      .map((d) => {
                        const certs = d.certifications.length
                          ? ` [${d.certifications.map((c) => DRIVER_CERT_MAP[c].shortLabel).join(',')}]`
                          : '';
                        return `<option value="${d.id}">${d.name}${d.isPlayer ? ' (Sen)' : ''}${certs}</option>`;
                      })
                      .join('')}
                  </select>
                  <button class="btn" data-assign-select-truck="${trk.id}">Şoför Ata</button>
                </div>`
              : '';

          return `
            <div class="card">
              <div class="row">
                <strong>${model.name}</strong>
                <span class="badge">${busy ? 'Yolda' : city}${outsideGarage ? ' • Park Ücreti' : ''}</span>
              </div>
              <div style="font-size: 12px; color: var(--text-muted); margin: 4px 0;">
                Dorse: ${trk.trailerId ? TRAILER_MODEL_MAP[state.trailers[trk.trailerId].type].name : 'Yok (Dorsesiz çalışabilir)'} •
                Şoför: ${trk.driverId ? state.drivers[trk.driverId].name : 'Yok'}<br/>
                Merkez Garaj: ${homeCity} • ${Math.round(trk.km).toLocaleString('tr-TR')} km
              </div>
              ${trailerSelectorHtml}
              ${driverSelectorHtml}
              <div class="row" style="margin-top: 6px; justify-content: flex-start; flex-wrap: wrap; gap: 5px;">
                ${!busy && trk.trailerId ? `<button class="btn" data-detach-truck="${trk.id}">Dorse Ayır</button>` : ''}
                ${!busy && trk.driverId ? `<button class="btn" data-unassign-truck="${trk.id}">Şoför İndir</button>` : ''}
                ${!busy && trk.driverId && selectedCityId !== trk.cityId ? `<button class="btn" data-deadhead-truck="${trk.id}" data-dest="${selectedCityId}">Boş Gönder → ${CITY_MAP[selectedCityId]?.name}</button>` : ''}
              </div>
            </div>
          `;
        })
        .join('') || '<p style="font-size: 12.5px; color: var(--text-muted);">Henüz çekici almadın.</p>';

    const trailersHtml =
      trailersList
        .map((tr) => {
          const tm = TRAILER_MODEL_MAP[tr.type];
          const tCity = CITY_MAP[tr.cityId]?.name ?? tr.cityId;
          const attachedTruck = tr.attachedTruckId ? state.trucks[tr.attachedTruckId] : null;
          const status = attachedTruck
            ? `Bağlı: ${TRUCK_MODEL_MAP[attachedTruck.modelId]?.name ?? attachedTruck.modelId}`
            : 'Boşta';
          return `
            <div class="card">
              <div class="row" style="font-size:12.5px;">
                <strong>${tm.name}</strong>
                <span class="badge">${tCity}</span>
              </div>
              <div style="font-size:11.5px; color:var(--text-muted); margin-top:4px;">
                Durum: ${status} • Kazanç Çarpanı: x${tm.rateMultiplier}
              </div>
            </div>
          `;
        })
        .join('') || '<p style="font-size: 12.5px; color: var(--text-muted);">Henüz dorse almadın.</p>';

    const driversHtml = driversList
      .map((d) => {
        const dCity = CITY_MAP[d.cityId]?.name ?? d.cityId;
        const canTransfer = !d.assignedTruckId && !d.activeTripId && selectedCityId !== d.cityId;
        const tachoText =
          d.restHoursRemaining > 0
            ? `😴 Zorunlu Mola (${Math.ceil(d.restHoursRemaining)}s kaldı)`
            : `⏱️ Takograf: ${d.driveHoursSinceRest.toFixed(1)} / ${ECONOMY.tachographMaxDriveHours}s`;
        const certBadges =
          d.certifications.length > 0
            ? d.certifications.map((c) => `<span class="badge">${DRIVER_CERT_MAP[c].shortLabel}</span>`).join(' ')
            : '<span style="font-size:11px; color:var(--text-muted);">Belge yok</span>';
        const missingCerts = DRIVER_CERTS.filter((c) => !d.certifications.includes(c.id));

        return `
          <div class="card">
            <div class="row" style="font-size:12.5px;">
              <strong>${d.name}${d.isPlayer ? ' (Sen)' : ''}</strong>
              <span class="badge">${d.activeTripId ? 'Yolda' : dCity}</span>
            </div>
            <div style="font-size:11.5px; color:var(--text-muted); margin-top:4px;">
              ${tachoText} • Maaş: ${d.monthlySalary.toLocaleString('tr-TR')} ₺ • ${d.completedJobs} sefer
            </div>
            <div style="margin-top:5px; display:flex; gap:4px; flex-wrap:wrap; align-items:center;">
              ${certBadges}
            </div>
            <div class="row" style="margin-top:6px; justify-content:flex-start; flex-wrap:wrap; gap:4px;">
              ${missingCerts
                .map(
                  (c) =>
                    `<button class="btn" style="padding:4px 7px; min-height:28px; font-size:11px;" data-train-driver="${d.id}" data-cert="${c.id}" ${state.money < c.trainingCost ? 'disabled' : ''}>+${c.shortLabel} (${(c.trainingCost / 1000).toFixed(0)}K)</button>`
                )
                .join('')}
              ${canTransfer ? `<button class="btn" style="padding:4px 7px; min-height:28px; font-size:11px;" data-transfer-driver="${d.id}" data-dest="${selectedCityId}">Transfer → ${CITY_MAP[selectedCityId]?.name}</button>` : ''}
            </div>
          </div>
        `;
      })
      .join('');

    const shopHtml = `
      <div class="card">
        <div class="row" style="margin-bottom:8px;">
          <strong style="font-size: 12.5px;">Teslimat Şubesi</strong>
          <select id="delivery-branch-select" class="select">${branchOptions}</select>
        </div>
        <div style="display:flex; flex-direction:column; gap:6px;">
          ${TRUCK_MODELS.map(
            (m) => `
              <div class="row" style="font-size:12px;">
                <span>${m.name} (${m.hp} HP)</span>
                <button class="btn" data-buy-truck="${m.id}" ${state.money < m.price ? 'disabled' : ''}>
                  ${m.price.toLocaleString('tr-TR')} ₺
                </button>
              </div>
            `
          ).join('')}
          <hr style="border:none; border-top:1px solid var(--border-color); margin:4px 0;" />
          <div class="row" style="font-size:12px;">
            <span>Tenteli Dorse (2. El • x1.0)</span>
            <button class="btn" data-buy-trailer-used="curtainsider" ${state.money < (TRAILER_MODEL_MAP['curtainsider'].usedPrice ?? 750000) ? 'disabled' : ''}>
              ${(TRAILER_MODEL_MAP['curtainsider'].usedPrice ?? 750000).toLocaleString('tr-TR')} ₺
            </button>
          </div>
          ${TRAILER_MODELS.map(
            (m) => `
              <div class="row" style="font-size:12px;">
                <span>${m.name} (Sıfır • x${m.rateMultiplier})</span>
                <button class="btn" data-buy-trailer="${m.type}" ${state.money < m.price ? 'disabled' : ''}>
                  ${m.price.toLocaleString('tr-TR')} ₺
                </button>
              </div>
            `
          ).join('')}
          <hr style="border:none; border-top:1px solid var(--border-color); margin:4px 0;" />
          <div class="row" style="font-size:12px;">
            <span>Yeni Şoför (${ECONOMY.hiredDriverBaseSalary.toLocaleString('tr-TR')} ₺/ay + 2-4K prim)</span>
            <button class="btn primary" data-hire-driver="1" ${state.money < ECONOMY.hiredDriverSignOnFee ? 'disabled' : ''}>
              ${ECONOMY.hiredDriverSignOnFee.toLocaleString('tr-TR')} ₺
            </button>
          </div>
        </div>
      </div>
    `;

    return `
      <div>
        <button type="button" class="accordion-header" data-toggle-fleet="trucks">
          <span>🚛 Çekiciler (${trucksList.length})</span>
          <span>${fleetOpen.trucks ? '▾' : '▸'}</span>
        </button>
        ${fleetOpen.trucks ? `<div class="accordion-body">${trucksHtml}</div>` : ''}
      </div>
      <div>
        <button type="button" class="accordion-header" data-toggle-fleet="trailers">
          <span>📦 Dorseler (${trailersList.length})</span>
          <span>${fleetOpen.trailers ? '▾' : '▸'}</span>
        </button>
        ${fleetOpen.trailers ? `<div class="accordion-body">${trailersHtml}</div>` : ''}
      </div>
      <div>
        <button type="button" class="accordion-header" data-toggle-fleet="drivers">
          <span>👷 İşçiler / Şoförler (${driversList.length})</span>
          <span>${fleetOpen.drivers ? '▾' : '▸'}</span>
        </button>
        ${fleetOpen.drivers ? `<div class="accordion-body">${driversHtml}</div>` : ''}
      </div>
      <div>
        <button type="button" class="accordion-header" data-toggle-fleet="shop">
          <span>🏪 Galeri & İşe Alım</span>
          <span>${fleetOpen.shop ? '▾' : '▸'}</span>
        </button>
        ${fleetOpen.shop ? `<div class="accordion-body">${shopHtml}</div>` : ''}
      </div>
    `;
  }

  function renderBranchesTab(): string {
    if (!state.companyName) {
      return `<div class="card"><p style="font-size:13px; color:var(--text-muted);">Şube ve garaj yönetimi için önce <strong>Filo</strong> sekmesinden şirketini kurmalısın.</p></div>`;
    }

    const branchesHtml = Object.values(state.branches)
      .map((b) => {
        const cityName = CITY_MAP[b.cityId]?.name ?? b.cityId;
        const lvlDef = GARAGE_LEVELS[b.garageLevel];
        const used = getBranchTruckCount(state, b.cityId);
        const nextLvl = b.garageLevel < 3 ? GARAGE_LEVELS[(b.garageLevel + 1) as GarageLevel] : null;
        return `
          <div class="card">
            <div class="row">
              <strong>${cityName} ${b.isHq ? '(Ana Merkez)' : '(Şube)'}</strong>
              <span class="badge">Sv.${b.garageLevel} • ${lvlDef.name}</span>
            </div>
            <div style="font-size:12px; color:var(--text-muted); margin:5px 0;">
              Kapasite: ${used}/${lvlDef.capacity} Tır • İndirim: %${Math.round(lvlDef.discountRate * 100)} • Gider: ${lvlDef.monthlyUpkeep.toLocaleString('tr-TR')} ₺/ay
              ${b.garageLevel === 3 ? '<br/><strong style="color:var(--success);">⚡ Lojistik Üssü Hub Bonusu: +%12 Sefer Geliri</strong>' : ''}
            </div>
            <div style="margin:6px 0; padding-top:6px; border-top:1px solid var(--border-color); font-size:12px;">
              ${
                b.managerId
                  ? `<div class="row" style="margin-bottom:5px;">
                      <span>👔 Müdür: <strong>${b.managerName}</strong> (${ECONOMY.branchManagerMonthlySalary.toLocaleString('tr-TR')} ₺/ay)</span>
                      <button class="btn" style="padding:3px 7px; min-height:26px; font-size:11px;" data-fire-manager="${b.cityId}">Görevden Al</button>
                    </div>
                    <div class="row" style="gap:4px; flex-wrap:wrap;">
                      <button class="filter-btn ${b.managerMode === 'contracts_first' ? 'active' : ''}" data-mgr-mode-branch="${b.cityId}" data-mgr-mode="contracts_first">İhale/Kontrat Oto</button>
                      <button class="filter-btn ${b.managerMode === 'autonomous' ? 'active' : ''}" data-mgr-mode-branch="${b.cityId}" data-mgr-mode="autonomous">Serbest Oto</button>
                      <button class="filter-btn ${b.managerMode === 'paused' ? 'active' : ''}" data-mgr-mode-branch="${b.cityId}" data-mgr-mode="paused">Duraklat</button>
                      <button class="btn" style="padding:3px 7px; min-height:24px; font-size:11px;" data-run-managers-now="1">⚡ Şimdi Sevk Et</button>
                    </div>`
                  : b.garageLevel >= 2
                    ? `<div class="row">
                        <span style="color:var(--text-muted);">Şube Müdürü (Otomatik Sevkiyat)${state.money < ECONOMY.branchManagerSignOnFee ? '<br/><small style="color:var(--danger);">Yetersiz bakiye</small>' : ''}</span>
                        <button type="button" class="btn primary" data-hire-manager="${b.cityId}">
                          Ata (${ECONOMY.branchManagerSignOnFee.toLocaleString('tr-TR')} ₺)
                        </button>
                      </div>`
                    : `<span style="color:var(--text-muted); font-size:11.5px;">👔 Şube Müdürü atamak için Garajı Sv.2'ye yükselt.</span>`
              }
            </div>
            ${
              nextLvl
                ? `<div class="row" style="justify-content:flex-end; margin-top:6px;">
                    <button class="btn primary" data-upgrade-branch="${b.cityId}" ${state.money < nextLvl.upgradeCost ? 'disabled' : ''}>
                      Yükselt (Sv.${nextLvl.level}: ${nextLvl.capacity} Tır) • ${nextLvl.upgradeCost.toLocaleString('tr-TR')} ₺
                    </button>
                  </div>`
                : `<span class="badge">Maksimum Seviye (Hub Aktif)</span>`
            }
          </div>
        `;
      })
      .join('');

    const selCityName = CITY_MAP[selectedCityId]?.name ?? selectedCityId;
    const alreadyBranch = Boolean(state.branches[selectedCityId]);

    return `
      <div class="card">
        <strong style="font-size:13px;">Yeni Şube Aç</strong>
        <p style="font-size:12px; color:var(--text-muted); margin:4px 0 8px;">
          Haritadan seçili şehir: <strong>${selCityName}</strong>
        </p>
        <button class="btn primary" data-open-branch="${selectedCityId}" ${alreadyBranch || state.money < ECONOMY.branchOpenCost ? 'disabled' : ''}>
          ${alreadyBranch ? 'Bu Şehirde Şuben Var' : `${selCityName} Şubesini Aç (${ECONOMY.branchOpenCost.toLocaleString('tr-TR')} ₺)`}
        </button>
      </div>
      <strong style="font-size:13px;">Mevcut Şubeler (${Object.keys(state.branches).length})</strong>
      ${branchesHtml}
    `;
  }

  function renderFinanceTab(): string {
    const subNav = `
      <div class="subtabs-3">
        <button class="btn ${financeSubTab === 'overview' ? 'active' : ''}" data-finance-sub="overview">📊 Grafik</button>
        <button class="btn ${financeSubTab === 'bank' ? 'active' : ''}" data-finance-sub="bank">🏦 Banka</button>
        <button class="btn ${financeSubTab === 'market' ? 'active' : ''}" data-finance-sub="market">🏆 Pazar</button>
      </div>
    `;

    if (financeSubTab === 'market') {
      const mkt = computeMarketShare(state);
      const rowsHtml = mkt.entries
        .map(
          (entry, idx) => `
          <div class="rank-row ${entry.isPlayer ? 'is-player' : ''}">
            <div class="row" style="font-size:12.5px;">
              <strong>#${idx + 1} ${entry.name}</strong>
              <strong>%${entry.sharePct.toFixed(1)}</strong>
            </div>
            <div class="row" style="font-size:11px; color:var(--text-muted); margin-top:2px;">
              <span>${entry.region}</span>
              <span>${entry.truckCount} Tır</span>
            </div>
            <div style="height:5px; background:var(--border-color); border-radius:3px; margin-top:5px; overflow:hidden;">
              <div style="width:${Math.min(100, entry.sharePct * 2.5)}%; height:100%; background:${entry.isPlayer ? 'var(--accent)' : '#2f6fb0'};"></div>
            </div>
          </div>
        `
        )
        .join('');

      return `
        ${subNav}
        <div class="card">
          <div class="row">
            <strong>Türkiye Lojistik Sıralaman</strong>
            <strong style="font-size:16px; color:var(--accent);">#${mkt.playerRank} (%${mkt.playerSharePct.toFixed(1)})</strong>
          </div>
          <div style="font-size:11.5px; color:var(--text-muted); margin-top:4px;">
            Tamamlanan İhale: ${state.stats.completedTenders}/${TENDER_TEMPLATES.length} • Kontrat: ${state.stats.completedContracts} • İtibar: ${state.reputation}
          </div>
        </div>
        ${rowsHtml}
      `;
    }

    if (financeSubTab === 'bank') {
      const activeLoans = Object.values(state.loans);
      const loansHtml =
        activeLoans.length === 0
          ? '<p style="font-size:12.5px; color:var(--text-muted);">Aktif kredi borcun yok.</p>'
          : activeLoans
              .map((loan) => {
                const pkg = LOAN_PACKAGE_MAP[loan.packageId];
                const earlyCost = Math.round(loan.remainingBalance * 0.95);
                return `
                  <div class="card ${loan.missedPayments > 0 ? 'alert-critical' : ''}">
                    <div class="row">
                      <strong>${pkg.name}</strong>
                      <span class="badge">${loan.missedPayments > 0 ? `⚠️ ${loan.missedPayments} Gecikmiş` : `${loan.remainingMonths} ay kaldı`}</span>
                    </div>
                    <div style="font-size:12px; color:var(--text-muted); margin:4px 0;">
                      Kalan Borç: ${loan.remainingBalance.toLocaleString('tr-TR')} ₺ • Taksit: ${loan.monthlyPayment.toLocaleString('tr-TR')} ₺/ay
                    </div>
                    <div class="row" style="justify-content:flex-end; flex-wrap:wrap; gap:5px;">
                      ${
                        loan.missedPayments > 0
                          ? `<button class="btn primary" data-pay-overdue-loan="${loan.id}" ${state.money < Math.min(loan.monthlyPayment, loan.remainingBalance) ? 'disabled' : ''}>
                              Geciken Taksiti Öde (${Math.min(loan.monthlyPayment, loan.remainingBalance).toLocaleString('tr-TR')} ₺)
                            </button>`
                          : ''
                      }
                      <button class="btn" data-repay-loan="${loan.id}" ${state.money < earlyCost ? 'disabled' : ''}>
                        Erken Kapat (%5 İndirim: ${earlyCost.toLocaleString('tr-TR')} ₺)
                      </button>
                    </div>
                  </div>
                `;
              })
              .join('');

      const offersHtml = LOAN_PACKAGES.map((pkg) => {
        const lockedByCompany = pkg.requiresCompany && !state.companyName;
        const lockedByScore = state.creditScore < pkg.minCreditScore;
        const lockedByRep = state.reputation < pkg.minReputation;
        const lockedByMax = activeLoans.length >= ECONOMY.maxActiveLoans;
        const disabled = lockedByCompany || lockedByScore || lockedByRep || lockedByMax;
        const totalRepay = Math.round(pkg.principal * (1 + pkg.annualInterestRate * (pkg.termMonths / 12)));
        const monthly = Math.ceil(totalRepay / pkg.termMonths);

        return `
          <div class="card">
            <div class="row">
              <strong>${pkg.name}</strong>
              <strong style="color:var(--success);">${pkg.principal.toLocaleString('tr-TR')} ₺</strong>
            </div>
            <div style="font-size:12px; color:var(--text-muted); margin:4px 0;">
              Vade: ${pkg.termMonths} ay • Faiz: %${Math.round(pkg.annualInterestRate * 100)} • Taksit: ${monthly.toLocaleString('tr-TR')} ₺/ay
            </div>
            <div class="row" style="font-size:11.5px; color:var(--text-muted);">
              <span>Not: ${pkg.minCreditScore} • İtibar: ${pkg.minReputation}${pkg.requiresCompany ? ' • Şirket' : ''}</span>
              <button class="btn primary" data-take-loan="${pkg.id}" ${disabled ? 'disabled' : ''}>Kredi Çek</button>
            </div>
          </div>
        `;
      }).join('');

      return `
        ${subNav}
        <div class="card">
          <div class="row">
            <span>Kredi Notun</span>
            <strong style="font-size:16px; color:var(--accent);">${state.creditScore} / 100</strong>
          </div>
        </div>
        <strong style="font-size:13px;">Aktif Krediler (${activeLoans.length}/${ECONOMY.maxActiveLoans})</strong>
        ${loansHtml}
        <strong style="font-size:13px;">Kredi Paketleri</strong>
        ${offersHtml}
      `;
    }

    const fc = computeForecast(state);
    const netColor = fc.avgMonthlyNet >= 0 ? 'var(--success)' : 'var(--danger)';
    const runwayText =
      fc.cashRunwayMonths === null
        ? 'Nakit akışı dengeli / pozitif'
        : `Mevcut tempoda nakit tamponu: ~${fc.cashRunwayMonths} ay`;

    return `
      ${subNav}
      <div class="card">
        <strong style="font-size:13px;">${t('forecastTitle')}</strong>
        <div class="kpi-grid" style="margin-top:8px;">
          <div class="kpi-box">
            <div class="kpi-label">Ay Başı Sabit Gider</div>
            <div class="kpi-val">${fc.nextMonthTotalFixed.toLocaleString('tr-TR')} ₺</div>
          </div>
          <div class="kpi-box">
            <div class="kpi-label">Ort. Aylık Net Akış</div>
            <div class="kpi-val" style="color:${netColor};">${fc.avgMonthlyNet >= 0 ? '+' : ''}${fc.avgMonthlyNet.toLocaleString('tr-TR')} ₺</div>
          </div>
          <div class="kpi-box">
            <div class="kpi-label">Filo Doluluk</div>
            <div class="kpi-val">%${fc.fleetUtilizationPct}</div>
          </div>
          <div class="kpi-box">
            <div class="kpi-label">Boş Dönüş Oranı</div>
            <div class="kpi-val">%${fc.deadheadRatioPct}</div>
          </div>
        </div>
        <div style="font-size:12px; color:var(--text-muted); margin-top:8px; line-height:1.45;">
          • ${runwayText}<br/>
          • Sabit gider dağılımı: Maaş ${fc.nextMonthSalaries.toLocaleString('tr-TR')} ₺, Şube ${fc.nextMonthBranchUpkeep.toLocaleString('tr-TR')} ₺, Sigorta/MTV ${fc.nextMonthTruckFixed.toLocaleString('tr-TR')} ₺, Kredi ${fc.nextMonthLoanPayments.toLocaleString('tr-TR')} ₺
        </div>
      </div>
      ${renderRevenueExpenseChart(state.history, state.currentMonthRevenue, state.currentMonthExpenses)}
      ${renderBalanceChart(state.history, state.money)}
    `;
  }

  function renderAlertsTab(): string {
    const liveAlerts = computeLiveAlerts(state);
    const liveHtml =
      liveAlerts.length === 0
        ? `<div class="card"><p style="font-size:12.5px; color:var(--text-muted);">${t('noAlerts')}</p></div>`
        : liveAlerts
            .map(
              (a) => `
              <div class="card alert-${a.severity}">
                <div class="row">
                  <strong style="font-size:13px;">${a.severity === 'critical' ? '🚨' : '⚠️'} ${a.title}</strong>
                  <button class="btn" data-jump-tab="${a.targetTab}">Git</button>
                </div>
                <p style="font-size:12px; margin-top:4px;">${a.message}</p>
              </div>
            `
            )
            .join('');

    const logHtml =
      state.notifications.length === 0
        ? '<p style="font-size:12px; color:var(--text-muted);">Henüz olay kaydı yok.</p>'
        : state.notifications
            .slice(0, 20)
            .map(
              (n) => `
              <div class="card" style="padding:8px 10px;">
                <div class="row" style="font-size:12px;">
                  <strong>${n.title}</strong>
                  <span style="color:var(--text-muted); font-size:11px;">${n.gameDate}</span>
                </div>
                <div style="font-size:11.5px; color:var(--text-muted); margin-top:2px;">${n.message}</div>
              </div>
            `
            )
            .join('');

    return `
      <div class="card">
        <label class="row" style="font-size:12.5px; cursor:pointer;">
          <span>${t('autoPauseLabel')}</span>
          <input type="checkbox" id="auto-pause-toggle" ${state.autoPauseOnCritical ? 'checked' : ''} />
        </label>
      </div>
      <strong style="font-size:13px;">Aktif Uyarılar (${liveAlerts.length})</strong>
      ${liveHtml}
      <strong style="font-size:13px; margin-top:4px;">Şirket Günlüğü</strong>
      ${logHtml}
    `;
  }

  function renderSavesTab(): string {
    const slotMap = new Map(saveSlots.map((s) => [s.slotId, s]));

    const manualRows = [1, 2, 3, 4, 5]
      .map((i) => {
        const id = `manual_${i}`;
        const meta = slotMap.get(id);
        return `
          <div class="card">
            <div class="row">
              <strong style="font-size:13px;">Yuva ${i}${meta ? ` • ${meta.gameDate}` : ' (Boş)'}</strong>
              <div class="row" style="gap:4px;">
                <button class="btn primary" data-save-slot="${id}">${t('saveBtn')}</button>
                <button class="btn" data-load-slot="${id}" ${meta ? '' : 'disabled'}>${t('loadBtn')}</button>
              </div>
            </div>
            ${
              meta
                ? `<div style="font-size:11.5px; color:var(--text-muted); margin-top:4px;">
                    ${meta.money.toLocaleString('tr-TR')} ₺ • ${meta.truckCount} Tır • ${new Date(meta.savedAt).toLocaleString('tr-TR')}
                  </div>`
                : ''
            }
          </div>
        `;
      })
      .join('');

    const autoRows = [1, 2, 3]
      .map((i) => {
        const id = `auto_${i}`;
        const meta = slotMap.get(id);
        return `
          <div class="card">
            <div class="row">
              <span style="font-size:12.5px;">Oto #${i}${meta ? ` • ${meta.gameDate} (${meta.money.toLocaleString('tr-TR')} ₺)` : ' (Boş)'}</span>
              <button class="btn" data-load-slot="${id}" ${meta ? '' : 'disabled'}>${t('loadBtn')}</button>
            </div>
          </div>
        `;
      })
      .join('');

    return `
      <div class="row" style="gap: 6px; flex-wrap: wrap;">
        <button class="btn" data-export-json="1">${t('exportBtn')}</button>
        <button class="btn" data-import-json="1">${t('importBtn')}</button>
        <button class="btn primary" data-new-game="career">Yeni Kariyer (150K ₺)</button>
        <button class="btn" data-new-game="test">🧪 Test Modu (100M ₺)</button>
      </div>
      <strong style="font-size: 13px; margin-top: 4px;">${t('saveSlotsManual')}</strong>
      ${manualRows}
      <strong style="font-size: 13px; margin-top: 4px;">${t('saveSlotsAuto')}</strong>
      ${autoRows}
      <div style="font-size:11px; color:var(--text-muted); margin-top:6px;">
        Masaüstü kısayolları: Space (duraklat), 1-5 (hız), J/F/B/G/N/S (sekmeler).
      </div>
    `;
  }

  function renderAchievementsTab(): string {
    const unlockedCount = state.unlockedAchievements.length;
    const pct = Math.round((unlockedCount / ACHIEVEMENTS.length) * 100);
    const cards = ACHIEVEMENTS.map((a) => {
      const unlocked = state.unlockedAchievements.includes(a.id);
      return `
        <div class="ach-card ${unlocked ? 'unlocked' : ''}">
          <div class="ach-icon">${a.icon}</div>
          <div style="flex:1;">
            <div class="row">
              <strong style="font-size:12.5px;">${a.title}</strong>
              <span class="badge">${unlocked ? '✅ Açıldı' : '🔒 Kilitli'}</span>
            </div>
            <div style="font-size:11.5px; color:var(--text-muted); margin-top:2px;">${a.description}</div>
          </div>
        </div>
      `;
    }).join('');

    return `
      <div class="card">
        <div class="row">
          <strong>🏆 Kariyer Başarımları</strong>
          <strong style="color:var(--accent);">${unlockedCount} / ${ACHIEVEMENTS.length} (%${pct})</strong>
        </div>
        <div style="height:6px; background:var(--border-color); border-radius:4px; margin-top:6px; overflow:hidden;">
          <div style="width:${pct}%; height:100%; background:var(--accent);"></div>
        </div>
      </div>
      ${cards}
    `;
  }

  function renderPanel(): void {
    if (activeTab === 'jobs') panelBody.innerHTML = renderJobsTab();
    else if (activeTab === 'trips') panelBody.innerHTML = renderTripsTab();
    else if (activeTab === 'profile') panelBody.innerHTML = renderProfileTab();
    else if (activeTab === 'fleet') panelBody.innerHTML = renderFleetTab();
    else if (activeTab === 'branches') panelBody.innerHTML = renderBranchesTab();
    else if (activeTab === 'finance') panelBody.innerHTML = renderFinanceTab();
    else if (activeTab === 'alerts') panelBody.innerHTML = renderAlertsTab();
    else if (activeTab === 'achievements') panelBody.innerHTML = renderAchievementsTab();
    else panelBody.innerHTML = renderSavesTab();
  }

  // ---- Olay Dinleyicileri ----
  document.getElementById('theme-toggle')!.addEventListener('click', (e) => {
    theme = theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = theme;
    localStorage.setItem('al_theme', theme);
    mapRenderer.setTheme(theme);
    (e.currentTarget as HTMLButtonElement).textContent =
      theme === 'dark' ? t('themeLight') : t('themeDark');
  });

  document.getElementById('saves-shortcut')!.addEventListener('click', () => {
    sound.playClick();
    switchTab('saves');
  });
  document.getElementById('ach-shortcut')!.addEventListener('click', () => {
    sound.playClick();
    switchTab('achievements');
  });
  document.getElementById('sound-toggle')!.addEventListener('click', (e) => {
    const enabled = sound.toggle();
    (e.currentTarget as HTMLButtonElement).textContent = enabled ? '🔊' : '🔇';
    showToast(enabled ? 'Sesler açıldı.' : 'Sesler kapatıldı.');
  });
  document.getElementById('legend-toggle')!.addEventListener('click', () => {
    document.getElementById('map-legend')!.classList.toggle('collapsed');
  });

  document.getElementById('sheet-handle')!.addEventListener('click', () => {
    const next: SheetMode = sheetMode === 'half' ? 'full' : sheetMode === 'full' ? 'collapsed' : 'half';
    applySheetMode(next);
  });

  criticalBanner.addEventListener('click', () => switchTab('alerts'));

  document.getElementById('zoom-in')!.addEventListener('click', () => mapRenderer.zoomBy(1.25));
  document.getElementById('zoom-out')!.addEventListener('click', () => mapRenderer.zoomBy(0.8));
  document.getElementById('zoom-fit')!.addEventListener('click', () => mapRenderer.fitTurkey());
  function handleFocusPlayerAction(): void {
    const p = state.drivers['player'];
    if (playerFocusedOnce) {
      playerFocusedOnce = false;
      sound.playClick();
      switchTab('profile');
      return;
    }
    selectedCityId = p.cityId;
    mapRenderer.focusOnPlayer(state);
    playerFocusedOnce = true;
    sound.playClick();
    if (activeTab === 'jobs') renderPanel();
    showToast(`Konumuna odaklandı (${CITY_MAP[p.cityId]?.name ?? p.cityId}) • 'Ben' ekranı için tekrar tıkla`);
  }

  document.getElementById('focus-player')!.addEventListener('click', handleFocusPlayerAction);

  statusBar.addEventListener('click', (e) => {
    const chip = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-jump-tab]');
    if (chip?.dataset.jumpTab) switchTab(chip.dataset.jumpTab as TabId);
  });

  speedControls.addEventListener('click', (e) => {
    const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-speed]');
    if (!btn) return;
    const s = Number(btn.dataset.speed) as SpeedMultiplier;
    state.speed = s;
    if (s > 0) lastNonZeroSpeed = s;
    renderHeader();
  });

  tabBar.addEventListener('click', (e) => {
    const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-tab]');
    if (!btn || !btn.dataset.tab) return;
    switchTab(btn.dataset.tab as TabId);
  });

  // Tıklama esnasında panelin yeniden çizilip click olayını yutmasını önler
  panelBody.addEventListener('pointerdown', () => {
    isPointerDownInPanel = true;
  });
  window.addEventListener('pointerup', () => {
    isPointerDownInPanel = false;
  });
  window.addEventListener('pointercancel', () => {
    isPointerDownInPanel = false;
  });

  const pwaInstallBtn = document.getElementById('pwa-install') as HTMLButtonElement;
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredInstallPrompt = e as unknown as { prompt: () => Promise<void> };
    pwaInstallBtn.style.display = 'inline-block';
  });
  // iPhone/iPad Safari kurulum istemi sunmaz: düğme "Ana Ekrana Ekle" yönergesini gösterir
  const isStandalone =
    window.matchMedia('(display-mode: standalone)').matches ||
    (navigator as unknown as { standalone?: boolean }).standalone === true;
  const isIOS =
    /iphone|ipad|ipod/i.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (isIOS && !isStandalone) pwaInstallBtn.style.display = 'inline-block';
  window.addEventListener('appinstalled', () => {
    deferredInstallPrompt = null;
    pwaInstallBtn.style.display = 'none';
    showToast(t('installDone'));
  });
  pwaInstallBtn.addEventListener('click', async () => {
    if (!deferredInstallPrompt) {
      if (isIOS) showToast(t('installIosHint'), 7000);
      return;
    }
    await deferredInstallPrompt.prompt();
    deferredInstallPrompt = null;
    pwaInstallBtn.style.display = 'none';
  });

  panelBody.addEventListener('change', (e) => {
    const target = e.target as HTMLElement;
    if (target.id === 'delivery-branch-select') {
      deliveryBranchId = (target as HTMLSelectElement).value;
    } else if (target.id === 'profile-bus-city') {
      busDestCityId = (target as HTMLSelectElement).value;
      renderPanel();
    } else if (target.id === 'auto-pause-toggle') {
      state.autoPauseOnCritical = (target as HTMLInputElement).checked;
      showToast(state.autoPauseOnCritical ? 'Kritik uyarıda duraklatma açıldı.' : 'Otomatik duraklatma kapatıldı.');
    }
  });

  panelBody.addEventListener('click', async (e) => {
    const el = (e.target as HTMLElement).closest<HTMLButtonElement>('button');
    if (!el) return;

    if (el.dataset.jumpTab) {
      switchTab(el.dataset.jumpTab as TabId);
      return;
    }

    if (el.dataset.financeSub) {
      financeSubTab = el.dataset.financeSub as FinanceSubTab;
      renderPanel();
      return;
    }

    if (el.dataset.jobsSub) {
      jobsSubTab = el.dataset.jobsSub as JobsSubTab;
      renderPanel();
      return;
    }

    if (el.dataset.dismissOnboarding) {
      state.onboardingDismissed = true;
      renderPanel();
      return;
    }

    if (el.dataset.runManagersNow) {
      const beforeTrips = Object.keys(state.activeTrips).length;
      runBranchManagers(state);
      const added = Object.keys(state.activeTrips).length - beforeTrips;
      if (added > 0) sound.playDispatch();
      showToast(added > 0 ? `Şube müdürleri ${added} aracı sefere çıkardı!` : 'Sevk edilecek uygun boş araç bulunamadı.');
      renderHeader();
      renderPanel();
      return;
    }

    if (el.dataset.hireManager) {
      const res = hireBranchManager(state, el.dataset.hireManager);
      if (res.ok) {
        runBranchManagers(state);
        const newAch = evaluateAchievements(state);
        if (newAch.length > 0) sound.playAchievement();
        else sound.playCoin();
        showToast('Şube müdürü atandı! Otomatik sevkiyat başladı.');
      } else {
        sound.playAlert();
        const errMsg =
          res.error === 'insufficient_funds'
            ? `Yetersiz bakiye (${ECONOMY.branchManagerSignOnFee.toLocaleString('tr-TR')} ₺ gerekli).`
            : res.error === 'requires_garage_level_2'
              ? 'Önce garajı Seviye 2 yapmalısın.'
              : `Hata: ${res.error}`;
        showToast(errMsg);
      }
      renderHeader();
      renderPanel();
      return;
    }

    if (el.dataset.fireManager) {
      const res = fireBranchManager(state, el.dataset.fireManager);
      if (res.ok) {
        sound.playClick();
        showToast('Şube müdürü görevden alındı.');
      }
      renderPanel();
      return;
    }

    if (el.dataset.mgrModeBranch && el.dataset.mgrMode) {
      const res = setBranchManagerMode(
        state,
        el.dataset.mgrModeBranch,
        el.dataset.mgrMode as ManagerMode
      );
      if (res.ok) {
        sound.playClick();
        if (el.dataset.mgrMode !== 'paused') runBranchManagers(state);
        showToast('Müdür çalışma modu güncellendi.');
      }
      renderHeader();
      renderPanel();
      return;
    }

    if (el.dataset.enterTender) {
      const res = enterTender(state, el.dataset.enterTender);
      showToast(res.ok ? 'Büyük ihaleye girildi!' : `Hata: ${res.error}`);
      renderHeader();
      renderPanel();
      return;
    }

    if (el.dataset.dispatchTender && el.dataset.tenderTruck) {
      const res = dispatchTenderTrip(state, el.dataset.tenderTruck, el.dataset.dispatchTender);
      showToast(res.ok ? 'İhale seferi başladı!' : `Hata: ${res.error}`);
      renderHeader();
      renderPanel();
      return;
    }

    if (el.dataset.acceptContract) {
      const res = acceptContract(state, el.dataset.acceptContract);
      showToast(res.ok ? 'Kontrat imzalandı!' : `Hata: ${res.error}`);
      renderHeader();
      renderPanel();
      return;
    }

    if (el.dataset.dispatchContract && el.dataset.contractTruck) {
      const res = dispatchContractTrip(state, el.dataset.contractTruck, el.dataset.dispatchContract);
      showToast(res.ok ? 'Kontrat seferi başladı!' : `Hata: ${res.error}`);
      renderHeader();
      renderPanel();
      return;
    }

    if (el.dataset.trainDriver && el.dataset.cert) {
      const res = trainDriver(state, el.dataset.trainDriver, el.dataset.cert as DriverCert);
      showToast(res.ok ? 'Şoför belgesi alındı!' : `Hata: ${res.error}`);
      renderHeader();
      renderPanel();
      return;
    }

    if (el.dataset.focusPlayer || el.dataset.selectPlayerCity) {
      handleFocusPlayerAction();
      return;
    }

    if (el.dataset.toggleFleet) {
      const key = el.dataset.toggleFleet as keyof typeof fleetOpen;
      fleetOpen[key] = !fleetOpen[key];
      sound.playClick();
      renderPanel();
      return;
    }

    if (el.dataset.payOverdueLoan) {
      const res = payOverdueLoanInstallment(state, el.dataset.payOverdueLoan);
      if (res.ok) {
        sound.playCoin();
        showToast('Geciken kredi taksidi ödendi! Kredi notun +3 arttı.');
      } else {
        sound.playAlert();
        showToast(`Hata: ${res.error}`);
      }
      renderHeader();
      renderPanel();
      return;
    }

    if (el.dataset.jobFilter) {
      jobFilter = el.dataset.jobFilter as JobFilterMode;
      renderPanel();
      return;
    }

    if (el.dataset.jobSort) {
      const nextKey = el.dataset.jobSort as JobSortKey;
      if (jobSortKey === nextKey) {
        jobSortDir = jobSortDir === 'desc' ? 'asc' : 'desc';
      } else {
        jobSortKey = nextKey;
        jobSortDir = 'desc';
      }
      renderPanel();
      return;
    }

    if (el.dataset.dispatchTractor && el.dataset.job) {
      const res = dispatchTractorOnlyJob(state, el.dataset.dispatchTractor, el.dataset.job);
      if (res.ok) sound.playDispatch(); showToast(res.ok ? 'Çekici (dorsesiz) sefere çıktı!' : `Hata: ${res.error}`);
      renderHeader();
      renderPanel();
      return;
    }

    if (el.dataset.attachSelectTruck) {
      const trkId = el.dataset.attachSelectTruck;
      const sel = document.getElementById(`sel-trailer-${trkId}`) as HTMLSelectElement | null;
      if (sel?.value) {
        const res = attachTrailer(state, trkId, sel.value);
        showToast(res.ok ? 'Seçilen dorse bağlandı.' : `Hata: ${res.error}`);
        renderPanel();
      }
      return;
    }

    if (el.dataset.assignSelectTruck) {
      const trkId = el.dataset.assignSelectTruck;
      const sel = document.getElementById(`sel-driver-${trkId}`) as HTMLSelectElement | null;
      if (sel?.value) {
        const res = assignDriver(state, trkId, sel.value);
        showToast(res.ok ? 'Seçilen şoför atandı.' : `Hata: ${res.error}`);
        renderPanel();
      }
      return;
    }

    if (el.dataset.freelanceJob) {
      const res = startFreelanceJob(state, el.dataset.freelanceJob);
      if (res.ok) { sound.playDispatch(); showToast('Serbest sefer başladı!'); }
      renderHeader();
      renderPanel();
      return;
    }

    if (el.dataset.dispatchTruck && el.dataset.job) {
      const res = dispatchCargoJob(state, el.dataset.dispatchTruck, el.dataset.job);
      if (res.ok) { sound.playDispatch(); showToast('Şirket tırı sefere çıktı!'); }
      renderHeader();
      renderPanel();
      return;
    }

    if (el.dataset.foundCompany) {
      const res = foundCompany(state, 'Anadolu Lojistik A.Ş.', el.dataset.foundCompany);
      if (res.ok) showToast('Şirket kuruldu! Ana Merkez açıldı.');
      renderHeader();
      renderPanel();
      return;
    }

    if (el.dataset.openBranch) {
      const res = openBranch(state, el.dataset.openBranch);
      showToast(res.ok ? 'Yeni şube açıldı!' : `Hata: ${res.error}`);
      renderHeader();
      renderPanel();
      return;
    }

    if (el.dataset.upgradeBranch) {
      const res = upgradeBranchGarage(state, el.dataset.upgradeBranch);
      showToast(res.ok ? 'Garaj seviyesi yükseltildi!' : `Hata: ${res.error}`);
      renderHeader();
      renderPanel();
      return;
    }

    if (el.dataset.buyTruck) {
      const targetBranch = ensureDeliveryBranch();
      const res = buyTruck(state, el.dataset.buyTruck, targetBranch);
      showToast(res.ok ? 'Yeni çekici garaja teslim edildi.' : `Hata: ${res.error}`);
      renderHeader();
      renderPanel();
      return;
    }

    if (el.dataset.buyTrailerUsed) {
      const targetBranch = ensureDeliveryBranch();
      const res = buyTrailer(state, el.dataset.buyTrailerUsed as TrailerType, targetBranch, true);
      showToast(res.ok ? '2. El dorse garaja teslim edildi.' : `Hata: ${res.error}`);
      renderHeader();
      renderPanel();
      return;
    }

    if (el.dataset.buyTrailer) {
      const targetBranch = ensureDeliveryBranch();
      const res = buyTrailer(state, el.dataset.buyTrailer as TrailerType, targetBranch, false);
      showToast(res.ok ? 'Yeni dorse garaja teslim edildi.' : `Hata: ${res.error}`);
      renderHeader();
      renderPanel();
      return;
    }

    if (el.dataset.hireDriver) {
      const targetBranch = ensureDeliveryBranch();
      const res = hireDriver(state, targetBranch);
      showToast(res.ok ? 'Yeni şoför işe alındı.' : `Hata: ${res.error}`);
      renderHeader();
      renderPanel();
      return;
    }

    if (el.dataset.attachTruck && el.dataset.attachTrailer) {
      const res = attachTrailer(state, el.dataset.attachTruck, el.dataset.attachTrailer);
      if (res.ok) showToast('Dorse çekiciye bağlandı.');
      renderPanel();
      return;
    }

    if (el.dataset.detachTruck) {
      const res = detachTrailer(state, el.dataset.detachTruck);
      if (res.ok) showToast('Dorse çekiciden ayrıldı.');
      renderPanel();
      return;
    }

    if (el.dataset.assignTruck && el.dataset.assignDriver) {
      const res = assignDriver(state, el.dataset.assignTruck, el.dataset.assignDriver);
      if (res.ok) showToast('Şoför çekiciye atandı.');
      renderPanel();
      return;
    }

    if (el.dataset.unassignTruck) {
      const res = unassignDriver(state, el.dataset.unassignTruck);
      if (res.ok) showToast('Şoför çekiciden indirildi.');
      renderPanel();
      return;
    }

    if (el.dataset.deadheadTruck && el.dataset.dest) {
      const res = dispatchDeadhead(state, el.dataset.deadheadTruck, el.dataset.dest);
      showToast(res.ok ? 'Boş nakil başladı.' : `Hata: ${res.error}`);
      renderHeader();
      renderPanel();
      return;
    }

    if (el.dataset.transferDriver && el.dataset.dest) {
      const res = transferDriver(state, el.dataset.transferDriver, el.dataset.dest);
      showToast(res.ok ? 'Şoför transferi başladı.' : `Hata: ${res.error}`);
      renderHeader();
      renderPanel();
      return;
    }

    if (el.dataset.takeLoan) {
      const res = takeLoan(state, el.dataset.takeLoan as LoanPackageId);
      showToast(res.ok ? 'Kredi hesabına yatırıldı!' : `Hata: ${res.error}`);
      renderHeader();
      renderPanel();
      return;
    }

    if (el.dataset.repayLoan) {
      const res = repayLoanEarly(state, el.dataset.repayLoan);
      showToast(res.ok ? 'Kredi erken kapatıldı! Kredi notun arttı.' : `Hata: ${res.error}`);
      renderHeader();
      renderPanel();
      return;
    }

    if (el.dataset.saveSlot) {
      const slotId = el.dataset.saveSlot;
      await saveToSlot(slotId, 'manual', `Kayıt ${slotId}`, state);
      await refreshSaveList();
      showToast('Oyun IndexedDB üzerine kaydedildi.');
      return;
    }

    if (el.dataset.loadSlot) {
      const loaded = await loadFromSlot(el.dataset.loadSlot);
      if (loaded) {
        state = loaded;
        selectedCityId = state.drivers['player'].cityId;
        mapRenderer.setSelectedCity(selectedCityId);
        renderHeader();
        renderPanel();
        showToast('Kayıt başarıyla yüklendi.');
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

    if (el.dataset.newGame) {
      const mode = el.dataset.newGame === 'test' ? 'test' : 'career';
      state = createInitialState(Date.now() % 100000, mode);
      selectedCityId = state.drivers['player'].cityId;
      mapRenderer.setSelectedCity(selectedCityId);
      renderHeader();
      renderPanel();
      showToast(mode === 'test' ? '🧪 Hızlı Test Modu başlatıldı (100.000.000 ₺).' : 'Yeni Kariyer başlatıldı (150.000 ₺).');
    }
  });

  importInput.addEventListener('change', async () => {
    const file = importInput.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      state = deserializeState(text);
      selectedCityId = state.drivers['player'].cityId;
      mapRenderer.setSelectedCity(selectedCityId);
      renderHeader();
      renderPanel();
      showToast('JSON kaydı içe aktarıldı.');
    } catch {
      showToast('Kayıt dosyası okunamadı.');
    } finally {
      importInput.value = '';
    }
  });

  // Masaüstü klavye kısayolları
  window.addEventListener('keydown', (e) => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
    const key = e.key.toLowerCase();
    if (e.code === 'Space') {
      e.preventDefault();
      state.speed = state.speed === 0 ? lastNonZeroSpeed : 0;
      renderHeader();
    } else if (key === '1') { state.speed = 1; lastNonZeroSpeed = 1; renderHeader(); }
    else if (key === '2') { state.speed = 2; lastNonZeroSpeed = 2; renderHeader(); }
    else if (key === '3') { state.speed = 4; lastNonZeroSpeed = 4; renderHeader(); }
    else if (key === '4') { state.speed = 8; lastNonZeroSpeed = 8; renderHeader(); }
    else if (key === '5') { state.speed = 16; lastNonZeroSpeed = 16; renderHeader(); }
    else if (key === '6') { state.speed = 32; lastNonZeroSpeed = 32; renderHeader(); }
    else if (key === 'j') switchTab('jobs');
    else if (key === 'f') switchTab('fleet');
    else if (key === 'b') switchTab('branches');
    else if (key === 'g') switchTab('finance');
    else if (key === 'n') switchTab('alerts');
    else if (key === 's') switchTab('saves');
  });

  let lastTime = performance.now();
  let uiAccum = 0;
  let lastRenderedMoney = Math.round(state.money);

  function loop(now: number): void {
    const dtSec = Math.min((now - lastTime) / 1000, 0.25);
    lastTime = now;

    if (state.speed > 0) {
      const prevJobs = state.stats.completedJobs;
      const prevAchCount = state.unlockedAchievements.length;
      const prevCritCount = state.lastCriticalAlertIds.length;

      stepSimulation(state, (dtSec / 12) * state.speed);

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

      const currentWeek = Math.floor(state.calendar.totalHours / (24 * 7));
      if (currentWeek > lastAutoSaveWeek) {
        lastAutoSaveWeek = currentWeek;
        void triggerAutoSave();
      }
    }

    mapRenderer.render(state);

    uiAccum += dtSec;
    if (uiAccum >= 0.4) {
      uiAccum = 0;
      renderHeader();
      const roundedMoney = Math.round(state.money);
      const prevTier =
        (lastRenderedMoney >= ECONOMY.branchManagerSignOnFee ? 1 : 0) +
        (lastRenderedMoney >= ECONOMY.branchOpenCost ? 2 : 0) +
        (lastRenderedMoney >= GARAGE_LEVELS[2].upgradeCost ? 4 : 0) +
        (lastRenderedMoney >= GARAGE_LEVELS[3].upgradeCost ? 8 : 0);
      const currTier =
        (roundedMoney >= ECONOMY.branchManagerSignOnFee ? 1 : 0) +
        (roundedMoney >= ECONOMY.branchOpenCost ? 2 : 0) +
        (roundedMoney >= GARAGE_LEVELS[2].upgradeCost ? 4 : 0) +
        (roundedMoney >= GARAGE_LEVELS[3].upgradeCost ? 8 : 0);
      const branchAffordabilityChanged = prevTier !== currTier;
      lastRenderedMoney = roundedMoney;

      if (
        !isPointerDownInPanel &&
        (activeTab === 'jobs' ||
          activeTab === 'trips' ||
          activeTab === 'alerts' ||
          (activeTab === 'branches' && branchAffordabilityChanged) ||
          activeTab === 'achievements')
      ) {
        renderPanel();
      }
    }

    requestAnimationFrame(loop);
  }

  void refreshSaveList();
  renderHeader();
  renderPanel();
  requestAnimationFrame(loop);
}
