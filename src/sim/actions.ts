import { CITY_MAP } from '../data/cities';
import { MANAGER_NAMES, TENDER_TEMPLATE_MAP } from '../data/competition';
import {
  calculateDriverTripBonus,
  DRIVER_CERT_MAP,
  DRIVER_LAST_NAMES,
  ECONOMY,
  GARAGE_LEVELS,
  LOAN_PACKAGE_MAP,
  SEASON_MULTIPLIERS,
  TRAILER_LOADING_HOURS,
  TRAILER_REQUIRED_CERT,
} from '../data/economy';
import { TRAILER_MODEL_MAP, TRUCK_MODEL_MAP } from '../data/fleet';
import { pushNotification } from './analytics';
import { nextRandom, pickOne } from './rng';
import { findRoute } from './routing';
import { pickFullPersonName, refreshDriverMarket, refreshManagerMarket, refreshMechanicMarket } from './market';
import type {
  ActionResult,
  ActiveTrip,
  Driver,
  DriverCert,
  GameState,
  GarageLevel,
  InsuranceTier,
  LifeAsset,
  LifeAssetKind,
  LifeGender,
  LoanPackageId,
  MaintenancePreference,
  ManagerMode,
  RoutePreference,
  TrailerType,
} from './types';

const WEEKDAY_NAMES_TR = [
  'Pazartesi',
  'Salı',
  'Çarşamba',
  'Perşembe',
  'Cuma',
  'Cumartesi',
  'Pazar',
] as const;

export function getWeekdayName(cal: { year: number; month: number; day: number }): string {
  const utcDay = Math.floor(Date.UTC(cal.year, cal.month - 1, cal.day) / 86400000);
  const idx = ((utcDay + 3) % 7 + 7) % 7; // Pazartesi=0 .. Pazar=6
  return WEEKDAY_NAMES_TR[idx];
}

export function getCalendarWeekKey(cal: { year: number; month: number; day: number }): number {
  const utcDay = Math.floor(Date.UTC(cal.year, cal.month - 1, cal.day) / 86400000);
  return Math.floor((utcDay + 3) / 7);
}

/**
 * Takvim haftası Pazartesi 00:00'da yenilendiğinde haftalık sürüş sayacını sıfırlar
 * ve önceki hafta sürüşünü iki haftalık (90 saat) denetimi için saklar.
 */
export function syncDriverWeeklyReset(state: GameState, driver: Driver): void {
  const curWeek = getCalendarWeekKey(state.calendar);
  if (driver.calendarWeekKey == null) {
    driver.calendarWeekKey = curWeek;
    driver.prevWeekDriveHours = driver.prevWeekDriveHours ?? 0;
    driver.weeklyDriveHours = driver.weeklyDriveHours ?? 0;
    return;
  }
  if (curWeek > driver.calendarWeekKey) {
    const diff = curWeek - driver.calendarWeekKey;
    driver.prevWeekDriveHours = diff === 1 ? (driver.weeklyDriveHours ?? 0) : 0;
    driver.weeklyDriveHours = 0;
    driver.calendarWeekKey = curWeek;
  }
}

export function estimateMaxDeliveryHours(
  distanceKm: number,
  trailerType: TrailerType,
  isBorder = false
): number {
  const driveHours = distanceKm / 62;
  const loadHours = TRAILER_LOADING_HOURS[trailerType] + (isBorder ? ECONOMY.borderCustomsExtraHours : 0);
  const restBreaks =
    Math.floor(driveHours / ECONOMY.tachographMaxDriveHours) * ECONOMY.tachographRestHours +
    Math.floor(driveHours / ECONOMY.tachographContinuousMaxHours) * ECONOMY.tachographShortBreakHours;
  return Math.ceil((driveHours + loadHours + restBreaks) * 1.3 + 8);
}

export interface DriverStatusInfo {
  code: 'on_trip' | 'loading' | 'resting' | 'on_leave' | 'needs_weekly_rest' | 'available';
  label: string;
  canTakeJob: boolean;
}

/**
 * Sürücü kartı, harita ve iş kabul kontrolü için tek durum kaynağı.
 */
export function getDriverStatusInfo(state: GameState, driver: Driver): DriverStatusInfo {
  syncDriverWeeklyReset(state, driver);
  if ((driver.leaveHoursRemaining ?? 0) > 0) {
    return {
      code: 'on_leave',
      label: `🏖️ Tatilde (${Math.ceil(driver.leaveHoursRemaining ?? 0)} saat)`,
      canTakeJob: false,
    };
  }
  if (state.gameMode !== 'easy' && driver.restHoursRemaining > 0) {
    const restLabel =
      driver.restType === 'short_break'
        ? `☕ Kısa Mola (${Math.round(driver.restHoursRemaining * 60)} dk)`
        : `😴 Dinleniyor (${driver.restHoursRemaining.toFixed(1)} saat)`;
    return { code: 'resting', label: restLabel, canTakeJob: false };
  }
  if (driver.activeTripId) {
    const trip = state.activeTrips[driver.activeTripId];
    if (trip && trip.loadingHoursRemaining > 0) {
      return {
        code: 'loading',
        label: `📦 Yükleme Yapılıyor (${Math.ceil(trip.loadingHoursRemaining)} saat)`,
        canTakeJob: false,
      };
    }
    return { code: 'on_trip', label: '🟢 Çalışıyor', canTakeJob: false };
  }
  if (
    state.gameMode === 'realistic' &&
    (driver.consecutiveDriveDays ?? 0) >= ECONOMY.maxConsecutiveDriveDays
  ) {
    return {
      code: 'needs_weekly_rest',
      label: '🏖️ 24 saat Tatil Gerekli',
      canTakeJob: false,
    };
  }
  return { code: 'available', label: '✅ Müsait', canTakeJob: true };
}

export function takeManualWeeklyLeave(state: GameState, driverId: string): ActionResult {
  const driver = state.drivers[driverId];
  if (!driver) return { ok: false, error: 'driver_not_found' };
  if (driver.activeTripId) return { ok: false, error: 'driver_on_trip' };
  if ((driver.leaveHoursRemaining ?? 0) > 0) return { ok: false, error: 'already_on_leave' };
  const curWeek = getCalendarWeekKey(state.calendar);
  driver.leaveHoursRemaining = ECONOMY.weeklyRestHours;
  driver.weeklyRestTakenWeekKey = curWeek;
  driver.consecutiveDriveDays = 0;
  driver.overtimeRestHours = 0;
  driver.idleHoursInCity = 0;
  return { ok: true };
}

export function getJobAcceptWarnings(
  state: GameState,
  driverId: string,
  _distanceKm: number,
  estimatedDriveHours: number,
  maxDeliveryHours?: number
): string[] {
  const driver = state.drivers[driverId];
  if (!driver || state.gameMode === 'easy') return [];
  syncDriverWeeklyReset(state, driver);
  const warnings: string[] = [];
  const dailyRem = Math.max(0, ECONOMY.tachographMaxDriveHours - driver.driveHoursSinceRest);
  if (estimatedDriveHours > dailyRem) {
    warnings.push(`⏱️ Yolda takograf molası gerekecek (günlük kalan: ${dailyRem.toFixed(1)}s).`);
  }
  if (state.gameMode === 'realistic') {
    const weeklyRem = Math.max(0, ECONOMY.tachographWeeklyMaxHours - (driver.weeklyDriveHours ?? 0));
    const biweeklyRem = Math.max(
      0,
      ECONOMY.tachographBiweeklyMaxHours - ((driver.prevWeekDriveHours ?? 0) + (driver.weeklyDriveHours ?? 0))
    );
    if (estimatedDriveHours > Math.min(weeklyRem, biweeklyRem) * 0.85) {
      warnings.push(`📋 Haftalık/2 haftalık sınırına yakın (kalan: ${Math.min(weeklyRem, biweeklyRem).toFixed(1)}s).`);
    }
    if ((driver.consecutiveDriveDays ?? 0) >= ECONOMY.maxConsecutiveDriveDays - 1) {
      warnings.push('🏖️ 6. sürüş günü — iş 7. güne sarkarsa fazla mesai + telafi tatili uygulanır.');
    }
  }
  if (maxDeliveryHours) {
    const estTotal =
      estimatedDriveHours +
      4 +
      Math.floor(estimatedDriveHours / 9) * 9 +
      Math.floor(estimatedDriveHours / 4.5) * 0.75;
    if (estTotal > maxDeliveryHours * 0.9) {
      warnings.push(`⚠️ Teslim süresi sıkı (~${Math.ceil(estTotal)}s / maks ${maxDeliveryHours}s); gecikmede saatlik %1 ceza uygulanır.`);
    }
  }
  return warnings;
}

/**
 * Şoförün belirtilen tahmini sürüş süresine sahip işi alıp alamayacağını (hafta tatili + 56s haftalık + 90s iki haftalık sınır) kontrol eder.
 */
export function canDriverTakeTripHours(
  state: GameState,
  driver: Driver,
  estimatedDriveHours: number
): ActionResult {
  syncDriverWeeklyReset(state, driver);
  if (state.gameMode === 'easy') {
    return { ok: true };
  }
  if (driver.restHoursRemaining > 0) {
    return { ok: false, error: 'driver_resting' };
  }
  if ((driver.leaveHoursRemaining ?? 0) > 0) {
    return { ok: false, error: 'driver_on_leave' };
  }
  if (state.gameMode !== 'realistic') {
    return { ok: true };
  }
  if ((driver.consecutiveDriveDays ?? 0) >= ECONOMY.maxConsecutiveDriveDays) {
    return { ok: false, error: 'driver_needs_weekly_rest' };
  }
  const usedWeekly = driver.weeklyDriveHours ?? 0;
  if (usedWeekly + estimatedDriveHours > ECONOMY.tachographWeeklyMaxHours + 0.01) {
    return { ok: false, error: 'exceeds_weekly_hours' };
  }
  const usedBiweekly = (driver.prevWeekDriveHours ?? 0) + usedWeekly;
  if (usedBiweekly + estimatedDriveHours > ECONOMY.tachographBiweeklyMaxHours + 0.01) {
    return { ok: false, error: 'exceeds_biweekly_hours' };
  }
  return { ok: true };
}

function markDriverWeekStarted(state: GameState, driver: Driver): void {
  syncDriverWeeklyReset(state, driver);
}

const DRIVER_COLORS = [
  '#f97316',
  '#0ea5e9',
  '#10b981',
  '#a855f7',
  '#ef4444',
  '#eab308',
  '#ec4899',
  '#14b8a6',
  '#6366f1',
  '#84cc16',
];

function nextId(state: GameState, prefix: string): string {
  state.nextEntitySeq += 1;
  return `${prefix}_${state.nextEntitySeq}`;
}

export function getClosedRoadIds(state: GameState): Set<string> {
  const closed = new Set<string>();
  for (const ev of Object.values(state.roadEvents)) {
    if (ev.status === 'closed') closed.add(ev.roadId);
  }
  return closed;
}

export function getBranchTruckCount(state: GameState, branchCityId: string): number {
  return Object.values(state.trucks).filter((t) => t.homeBranchCityId === branchCityId).length;
}

export function getBranchCapacity(state: GameState, branchCityId: string): number {
  const branch = state.branches[branchCityId];
  if (!branch) return 0;
  return GARAGE_LEVELS[branch.garageLevel].capacity;
}

export function getBranchDiscountRate(state: GameState, branchCityId: string): number {
  const branch = state.branches[branchCityId];
  if (!branch) return 0;
  return GARAGE_LEVELS[branch.garageLevel].discountRate;
}

export function getHubBonusMultiplier(state: GameState, originCityId: string, destCityId: string): number {
  const originHub = state.branches[originCityId]?.garageLevel === 3;
  const destHub = state.branches[destCityId]?.garageLevel === 3;
  return originHub || destHub ? 1 + ECONOMY.hubBonusRate : 1;
}

export function updateCareerStage(state: GameState): void {
  const truckCount = Object.keys(state.trucks).length;
  const branchCount = Object.keys(state.branches).length;
  if (truckCount >= 10 && branchCount >= 3) {
    state.careerStage = 'national';
  } else if (truckCount >= 3 && branchCount >= 2) {
    state.careerStage = 'regional';
  } else if (truckCount >= 1 && state.companyName) {
    state.careerStage = 'owner_operator';
  } else {
    state.careerStage = 'freelancer';
  }
}

export function startFreelanceJob(
  state: GameState,
  jobId: string,
  routePreference: RoutePreference = 'fastest'
): ActionResult {
  const player = state.drivers['player'];
  if (!player) return { ok: false, error: 'player_not_found' };
  if (player.activeTripId) return { ok: false, error: 'driver_busy' };
  if (player.assignedTruckId) return { ok: false, error: 'driver_assigned_to_truck' };

  const job = state.marketJobs[jobId];
  if (!job) return { ok: false, error: 'job_not_found' };
  if (job.originCityId !== player.cityId) return { ok: false, error: 'not_in_origin_city' };

  const route = findRoute(job.originCityId, job.destCityId, getClosedRoadIds(state), {
    preference: routePreference,
    isRealistic: state.gameMode === 'realistic',
    roadEvents: state.roadEvents,
  });
  if (!route) return { ok: false, error: 'route_not_found' };

  const hoursCheck = canDriverTakeTripHours(state, player, route.estimatedHours);
  if (!hoursCheck.ok) return hoursCheck;
  markDriverWeekStarted(state, player);

  const seasonSpeed = SEASON_MULTIPLIERS[state.calendar.season].speed;
  const tripId = nextId(state, 'trip');
  const trip: ActiveTrip = {
    id: tripId,
    kind: 'freelance',
    originCityId: job.originCityId,
    destCityId: job.destCityId,
    pathCityIds: route.pathCityIds,
    totalDistanceKm: route.totalDistanceKm,
    traveledKm: 0,
    avgSpeedKmh: route.avgSpeedKmh * seasonSpeed,
    truckId: null,
    trailerId: null,
    trailerType: job.trailerType,
    driverId: player.id,
    contractId: null,
    tenderId: null,
    reward: job.freelancerReward,
    fuelCostPerKm: 0,
    maintenanceCostPerKm: 0,
    tollCostPerKm: 0,
    driverBonus: 0,
    loadingHoursRemaining: TRAILER_LOADING_HOURS[job.trailerType] + (job.isBorderCargo ? ECONOMY.borderCustomsExtraHours : 0),
    deadlineTotalHours:
      state.calendar.totalHours +
      (job.maxDeliveryHours ?? estimateMaxDeliveryHours(route.totalDistanceKm, job.trailerType, job.isBorderCargo)),
    cargoName: job.cargoName,
  };

  state.activeTrips[tripId] = trip;
  player.activeTripId = tripId;
  delete state.marketJobs[jobId];
  return { ok: true, createdId: tripId };
}

export function foundCompany(
  state: GameState,
  companyName: string,
  hqCityId: string,
  companyLogo = '🚛'
): ActionResult {
  if (state.companyName) return { ok: false, error: 'company_already_exists' };
  if (!CITY_MAP[hqCityId]) return { ok: false, error: 'invalid_city' };

  state.companyName = companyName.trim() || 'Anadolu Lojistik A.Ş.';
  state.companyLogo = companyLogo || '🚛';
  state.hqCityId = hqCityId;
  state.branches[hqCityId] = {
    cityId: hqCityId,
    isHq: true,
    garageLevel: 1,
    managerId: null,
    managerName: null,
    managerMode: 'contracts_first',
  };
  updateCareerStage(state);
  pushNotification(
    state,
    'info',
    'Şirket Kuruldu',
    `${state.companyName} ana merkezi ${CITY_MAP[hqCityId].name} şehrinde açıldı.`
  );
  return { ok: true };
}

export function openBranch(state: GameState, cityId: string): ActionResult {
  if (!state.companyName) return { ok: false, error: 'no_company' };
  if (!CITY_MAP[cityId]) return { ok: false, error: 'invalid_city' };
  if (state.branches[cityId]) return { ok: false, error: 'branch_exists' };
  if (state.money < ECONOMY.branchOpenCost) return { ok: false, error: 'insufficient_funds' };

  state.money -= ECONOMY.branchOpenCost;
  state.branches[cityId] = {
    cityId,
    isHq: false,
    garageLevel: 1,
    managerId: null,
    managerName: null,
    managerMode: 'contracts_first',
  };
  updateCareerStage(state);
  return { ok: true };
}

export function upgradeBranchGarage(state: GameState, cityId: string): ActionResult {
  const branch = state.branches[cityId];
  if (!branch) return { ok: false, error: 'no_branch_in_city' };
  if (branch.garageLevel >= 3) return { ok: false, error: 'max_garage_level' };

  const nextLevel = (branch.garageLevel + 1) as GarageLevel;
  const cost = GARAGE_LEVELS[nextLevel].upgradeCost;
  if (state.money < cost) return { ok: false, error: 'insufficient_funds' };

  state.money -= cost;
  state.currentMonthExpenses += cost;
  state.stats.totalUpkeepCost += cost;
  state.stats.expenseLivingCost = (state.stats.expenseLivingCost ?? 0) + cost;
  branch.garageLevel = nextLevel;
  return { ok: true };
}

export function buyTruck(state: GameState, modelId: string, deliveryCityId: string): ActionResult {
  const model = TRUCK_MODEL_MAP[modelId];
  if (!model) return { ok: false, error: 'invalid_truck_model' };
  if (!state.branches[deliveryCityId]) return { ok: false, error: 'no_branch_in_city' };

  const used = getBranchTruckCount(state, deliveryCityId);
  const cap = getBranchCapacity(state, deliveryCityId);
  if (used >= cap) return { ok: false, error: 'garage_capacity_full' };
  if (state.money < model.price) return { ok: false, error: 'insufficient_funds' };

  state.money -= model.price;
  const id = nextId(state, 'trk');
  const fleetNumber = state.nextTruckNumber ?? Object.keys(state.trucks).length + 1;
  state.nextTruckNumber = fleetNumber + 1;
  state.trucks[id] = {
    id,
    fleetNumber,
    modelId,
    cityId: deliveryCityId,
    homeBranchCityId: deliveryCityId,
    trailerId: null,
    driverId: null,
    activeTripId: null,
    km: 0,
    condition: model.isUsed ? 78 : 100,
  };
  updateCareerStage(state);
  return { ok: true, createdId: id };
}

export function buyTrailer(
  state: GameState,
  type: TrailerType,
  deliveryCityId: string,
  used = false
): ActionResult {
  const model = TRAILER_MODEL_MAP[type];
  if (!model) return { ok: false, error: 'invalid_trailer_type' };
  if (!state.branches[deliveryCityId]) return { ok: false, error: 'no_branch_in_city' };
  const cost = used && model.usedPrice ? model.usedPrice : model.price;
  if (state.money < cost) return { ok: false, error: 'insufficient_funds' };

  state.money -= cost;
  state.currentMonthExpenses += cost;
  state.stats.totalUpkeepCost += cost;
  state.stats.expenseLivingCost = (state.stats.expenseLivingCost ?? 0) + cost;
  const id = nextId(state, 'trl');
  const fleetNumber = state.nextTrailerNumber ?? Object.keys(state.trailers).length + 1;
  state.nextTrailerNumber = fleetNumber + 1;
  state.trailers[id] = {
    id,
    fleetNumber,
    type,
    cityId: deliveryCityId,
    attachedTruckId: null,
    condition: used ? 80 : 100,
  };
  return { ok: true, createdId: id };
}

export function hireDriver(state: GameState, cityId: string, candidateId?: string): ActionResult {
  if (!state.branches[cityId]) return { ok: false, error: 'no_branch_in_city' };

  const cand = candidateId
    ? (state.driverMarket ?? []).find((c) => c.id === candidateId)
    : undefined;
  const hireFee = cand ? cand.hireFee : ECONOMY.hiredDriverSignOnFee;
  if (state.money < hireFee) return { ok: false, error: 'insufficient_funds' };

  state.money -= hireFee;
  if (hireFee > 0) {
    state.stats.totalUpkeepCost += hireFee;
    state.stats.expenseTrainingAndFees = (state.stats.expenseTrainingAndFees ?? 0) + hireFee;
    state.currentMonthExpenses += hireFee;
  }

  const id = nextId(state, 'drv');
  const starterCerts: DriverCert[] = cand
    ? [...cand.certifications]
    : nextRandom(state) < 0.35
      ? ['reefer']
      : [];
  const driverIdx = Object.keys(state.drivers).length;
  state.drivers[id] = {
    id,
    name: cand ? cand.name : pickFullPersonName(state),
    cityId,
    assignedTruckId: null,
    activeTripId: null,
    monthlySalary: cand ? cand.monthlySalary : ECONOMY.hiredDriverBaseSalary,
    level: cand ? cand.level : 1,
    xp: cand ? cand.xp : 0,
    color: DRIVER_COLORS[driverIdx % DRIVER_COLORS.length],
    completedJobs: 0,
    totalDistanceKm: 0,
    totalRevenue: 0,
    totalFuelCost: 0,
    totalTollCost: 0,
    recentTrips: [],
    isPlayer: false,
    driveHoursSinceRest: 0,
    restHoursRemaining: 0,
    certifications: starterCerts,
  };

  if (cand && state.driverMarket) {
    state.driverMarket = state.driverMarket.filter((c) => c.id !== cand.id);
    if (state.driverMarket.length === 0) refreshDriverMarket(state);
  }
  return { ok: true, createdId: id };
}

/**
 * Şoföre uzmanlık belgesi eğitimi verir (ADR, Frigo, Ağır Nakliye, Ekonomik Sürüş).
 * Tüm şoför belgeleri istisnasız ücretlidir.
 */
export function trainDriver(state: GameState, driverId: string, cert: DriverCert): ActionResult {
  const driver = state.drivers[driverId];
  const certDef = DRIVER_CERT_MAP[cert];
  if (!driver || !certDef) return { ok: false, error: 'entity_not_found' };
  if (driver.certifications.includes(cert)) return { ok: false, error: 'already_certified' };

  const cost = certDef.trainingCost;
  if (state.money < cost) return { ok: false, error: 'insufficient_funds' };

  state.money -= cost;
  state.currentMonthExpenses += cost;
  state.stats.totalUpkeepCost += cost;
  state.stats.expenseLivingCost = (state.stats.expenseLivingCost ?? 0) + cost;
  state.stats.totalUpkeepCost += cost;
  state.stats.expenseTrainingAndFees = (state.stats.expenseTrainingAndFees ?? 0) + cost;
  state.currentMonthExpenses += cost;
  driver.certifications.push(cert);
  pushNotification(
    state,
    'info',
    'Şoför Belgesi Alındı',
    `${driver.name} ${certDef.name} belgesini aldı (${cost.toLocaleString('tr-TR')} ₺).`
  );
  return { ok: true };
}

/**
 * İşçi şoförü işten çıkarır (1 yıllık maaş tazminatı kesilir).
 */
export function fireDriver(state: GameState, driverId: string): ActionResult {
  const driver = state.drivers[driverId];
  if (!driver) return { ok: false, error: 'entity_not_found' };
  if (driver.isPlayer) return { ok: false, error: 'cannot_fire_player' };
  if (driver.activeTripId) return { ok: false, error: 'driver_busy' };

  const severance = driver.monthlySalary * 12;
  if (state.money < severance) return { ok: false, error: 'insufficient_funds' };

  if (driver.assignedTruckId && state.trucks[driver.assignedTruckId]) {
    state.trucks[driver.assignedTruckId].driverId = null;
  }
  state.money -= severance;
  state.stats.totalSalaryCost += severance;
  state.stats.expenseDriverSalary = (state.stats.expenseDriverSalary ?? 0) + severance;
  state.currentMonthExpenses += severance;
  delete state.drivers[driverId];
  pushNotification(
    state,
    'warning',
    'Şoför İşten Çıkarıldı',
    `${driver.name} işten çıkarıldı. 1 yıllık tazminat ödendi: ${severance.toLocaleString('tr-TR')} ₺.`
  );
  return { ok: true };
}

export function attachTrailer(state: GameState, truckId: string, trailerId: string): ActionResult {
  const truck = state.trucks[truckId];
  const trailer = state.trailers[trailerId];
  if (!truck || !trailer) return { ok: false, error: 'entity_not_found' };
  if (truck.activeTripId) return { ok: false, error: 'truck_busy' };
  if (truck.trailerId) return { ok: false, error: 'truck_already_has_trailer' };
  if (trailer.attachedTruckId) return { ok: false, error: 'trailer_already_attached' };
  if (truck.cityId !== trailer.cityId) return { ok: false, error: 'different_cities' };

  truck.trailerId = trailer.id;
  trailer.attachedTruckId = truck.id;
  return { ok: true };
}

export function detachTrailer(state: GameState, truckId: string): ActionResult {
  const truck = state.trucks[truckId];
  if (!truck) return { ok: false, error: 'truck_not_found' };
  if (truck.activeTripId) return { ok: false, error: 'truck_busy' };
  if (!truck.trailerId) return { ok: false, error: 'no_trailer_attached' };

  const trailer = state.trailers[truck.trailerId];
  if (trailer) trailer.attachedTruckId = null;
  truck.trailerId = null;
  return { ok: true };
}

export function assignDriver(state: GameState, truckId: string, driverId: string): ActionResult {
  const truck = state.trucks[truckId];
  const driver = state.drivers[driverId];
  if (!truck || !driver) return { ok: false, error: 'entity_not_found' };
  if (truck.activeTripId || driver.activeTripId) return { ok: false, error: 'entity_busy' };
  if (truck.driverId) return { ok: false, error: 'truck_already_has_driver' };
  if (driver.assignedTruckId) return { ok: false, error: 'driver_already_assigned' };
  if (truck.cityId !== driver.cityId) return { ok: false, error: 'different_cities' };

  truck.driverId = driver.id;
  driver.assignedTruckId = truck.id;
  return { ok: true };
}

export function unassignDriver(state: GameState, truckId: string): ActionResult {
  const truck = state.trucks[truckId];
  if (!truck) return { ok: false, error: 'truck_not_found' };
  if (truck.activeTripId) return { ok: false, error: 'truck_busy' };
  if (!truck.driverId) return { ok: false, error: 'no_driver_assigned' };

  const driver = state.drivers[truck.driverId];
  if (driver) driver.assignedTruckId = null;
  truck.driverId = null;
  return { ok: true };
}

export function dispatchCargoJob(
  state: GameState,
  truckId: string,
  jobId: string,
  routePreference: RoutePreference = 'fastest'
): ActionResult {
  const truck = state.trucks[truckId];
  const job = state.marketJobs[jobId];
  if (!truck || !job) return { ok: false, error: 'entity_not_found' };
  if (truck.activeTripId) return { ok: false, error: 'truck_busy' };
  if (!truck.driverId) return { ok: false, error: 'no_driver_assigned' };
  if (!truck.trailerId) return { ok: false, error: 'no_trailer_attached' };

  const driver = state.drivers[truck.driverId];
  const trailer = state.trailers[truck.trailerId];
  if (!driver || !trailer) return { ok: false, error: 'linked_entity_missing' };
  if (driver.activeTripId) return { ok: false, error: 'driver_busy' };

  if (
    truck.cityId !== job.originCityId ||
    trailer.cityId !== job.originCityId ||
    driver.cityId !== job.originCityId
  ) {
    return { ok: false, error: 'not_all_in_origin_city' };
  }

  if (trailer.type !== job.trailerType) {
    return { ok: false, error: 'incompatible_trailer_type' };
  }

  // M5: Uzmanlık belgesi kontrolü (Frigo, ADR, Ağır Nakliye)
  const reqCert = TRAILER_REQUIRED_CERT[job.trailerType];
  if (reqCert && !driver.certifications.includes(reqCert)) {
    return { ok: false, error: `missing_cert_${reqCert}` };
  }

  const model = TRUCK_MODEL_MAP[truck.modelId];
  const seasonSpeed = SEASON_MULTIPLIERS[state.calendar.season].speed;
  const discount = 1 - getBranchDiscountRate(state, truck.homeBranchCityId);
  const ecoMul = driver.certifications.includes('eco') ? 1 - ECONOMY.ecoFuelSavingsRate : 1;
  const fuelCostPerKm = (model.fuelPer100Km / 100) * state.fuelPricePerLiter * discount * ecoMul;
  const maintenanceCostPerKm = ECONOMY.maintenanceCostPerKm * discount;

  const route = findRoute(job.originCityId, job.destCityId, getClosedRoadIds(state), {
    preference: routePreference,
    fuelCostPerKm,
    truckMaxSpeedKmh: 84 * model.speedBonus,
    truckHp: model.hp,
    isRealistic: state.gameMode === 'realistic',
    roadEvents: state.roadEvents,
  });
  if (!route) return { ok: false, error: 'route_not_found' };

  const hoursCheck = canDriverTakeTripHours(state, driver, route.estimatedHours);
  if (!hoursCheck.ok) return hoursCheck;
  markDriverWeekStarted(state, driver);

  const tripId = nextId(state, 'trip');
  const trip: ActiveTrip = {
    id: tripId,
    kind: 'company_cargo',
    originCityId: job.originCityId,
    destCityId: job.destCityId,
    pathCityIds: route.pathCityIds,
    totalDistanceKm: route.totalDistanceKm,
    traveledKm: 0,
    avgSpeedKmh: route.avgSpeedKmh * model.speedBonus * seasonSpeed,
    truckId: truck.id,
    trailerId: trailer.id,
    trailerType: trailer.type,
    driverId: driver.id,
    contractId: null,
    tenderId: null,
    reward: Math.round(job.grossReward * getHubBonusMultiplier(state, job.originCityId, job.destCityId)),
    fuelCostPerKm,
    maintenanceCostPerKm,
    tollCostPerKm: (route.highwayDistanceKm * ECONOMY.highwayTollPerKm) / Math.max(1, route.totalDistanceKm),
    driverBonus: driver.isPlayer ? 0 : calculateDriverTripBonus(route.totalDistanceKm),
    loadingHoursRemaining: TRAILER_LOADING_HOURS[job.trailerType] + (job.isBorderCargo ? ECONOMY.borderCustomsExtraHours : 0),
    deadlineTotalHours:
      state.calendar.totalHours +
      (job.maxDeliveryHours ?? estimateMaxDeliveryHours(route.totalDistanceKm, job.trailerType, job.isBorderCargo)),
    cargoName: job.cargoName,
  };

  state.activeTrips[tripId] = trip;
  truck.activeTripId = tripId;
  driver.activeTripId = tripId;
  delete state.marketJobs[jobId];
  return { ok: true, createdId: tripId };
}


/**
 * M5.5: Dorsesiz (Müşteri Dorseli) çekici işi başlatma.
 * Çekiciye dorse bağlı olmamalı; şoför ve çekici aynı şehirde olmalı ve belge şartı sağlanmalıdır.
 */
export function dispatchTractorOnlyJob(
  state: GameState,
  truckId: string,
  jobId: string,
  routePreference: RoutePreference = 'fastest'
): ActionResult {
  const truck = state.trucks[truckId];
  const job = state.marketJobs[jobId];
  if (!truck || !job) return { ok: false, error: 'entity_not_found' };
  if (truck.activeTripId) return { ok: false, error: 'truck_busy' };
  if (!truck.driverId) return { ok: false, error: 'no_driver_assigned' };
  if (truck.trailerId) return { ok: false, error: 'detach_trailer_first' };

  const driver = state.drivers[truck.driverId];
  if (!driver) return { ok: false, error: 'linked_entity_missing' };
  if (driver.activeTripId) return { ok: false, error: 'driver_busy' };

  if (truck.cityId !== job.originCityId || driver.cityId !== job.originCityId) {
    return { ok: false, error: 'not_all_in_origin_city' };
  }

  const reqCert = TRAILER_REQUIRED_CERT[job.trailerType];
  if (reqCert && !driver.certifications.includes(reqCert)) {
    return { ok: false, error: `missing_cert_${reqCert}` };
  }

  const model = TRUCK_MODEL_MAP[truck.modelId];
  const seasonSpeed = SEASON_MULTIPLIERS[state.calendar.season].speed;
  const discount = 1 - getBranchDiscountRate(state, truck.homeBranchCityId);
  const ecoMul = driver.certifications.includes('eco') ? 1 - ECONOMY.ecoFuelSavingsRate : 1;
  const fuelCostPerKm = (model.fuelPer100Km / 100) * state.fuelPricePerLiter * discount * ecoMul;
  const maintenanceCostPerKm = ECONOMY.maintenanceCostPerKm * discount;

  const route = findRoute(job.originCityId, job.destCityId, getClosedRoadIds(state), {
    preference: routePreference,
    fuelCostPerKm,
    truckMaxSpeedKmh: 84 * model.speedBonus,
    truckHp: model.hp,
    isRealistic: state.gameMode === 'realistic',
    roadEvents: state.roadEvents,
  });
  if (!route) return { ok: false, error: 'route_not_found' };

  const hoursCheck = canDriverTakeTripHours(state, driver, route.estimatedHours);
  if (!hoursCheck.ok) return hoursCheck;
  markDriverWeekStarted(state, driver);

  const tripId = nextId(state, 'trip');
  const trip: ActiveTrip = {
    id: tripId,
    kind: 'tractor_only',
    originCityId: job.originCityId,
    destCityId: job.destCityId,
    pathCityIds: route.pathCityIds,
    totalDistanceKm: route.totalDistanceKm,
    traveledKm: 0,
    avgSpeedKmh: route.avgSpeedKmh * model.speedBonus * seasonSpeed,
    truckId: truck.id,
    trailerId: null,
    trailerType: job.trailerType,
    driverId: driver.id,
    contractId: null,
    tenderId: null,
    reward: Math.round(job.tractorOnlyReward * getHubBonusMultiplier(state, job.originCityId, job.destCityId)),
    fuelCostPerKm,
    maintenanceCostPerKm,
    tollCostPerKm: (route.highwayDistanceKm * ECONOMY.highwayTollPerKm) / Math.max(1, route.totalDistanceKm),
    driverBonus: driver.isPlayer ? 0 : calculateDriverTripBonus(route.totalDistanceKm),
    loadingHoursRemaining: TRAILER_LOADING_HOURS[job.trailerType] + (job.isBorderCargo ? ECONOMY.borderCustomsExtraHours : 0),
    deadlineTotalHours:
      state.calendar.totalHours +
      (job.maxDeliveryHours ?? estimateMaxDeliveryHours(route.totalDistanceKm, job.trailerType, job.isBorderCargo)),
    cargoName: job.cargoName,
  };

  state.activeTrips[tripId] = trip;
  truck.activeTripId = tripId;
  driver.activeTripId = tripId;
  delete state.marketJobs[jobId];
  return { ok: true, createdId: tripId };
}

/**
 * M5: Düzenli firma kontratını imzalama.
 */
export function acceptContract(state: GameState, offerId: string): ActionResult {
  if (!state.companyName) return { ok: false, error: 'requires_company' };
  if (Object.keys(state.activeContracts).length >= ECONOMY.maxActiveContracts) {
    return { ok: false, error: 'max_contracts_reached' };
  }
  const offer = state.contractOffers[offerId];
  if (!offer) return { ok: false, error: 'offer_not_found' };
  if (state.reputation < offer.minReputation) return { ok: false, error: 'low_reputation' };

  const id = nextId(state, 'cnt');
  state.activeContracts[id] = {
    id,
    clientName: offer.clientName,
    originCityId: offer.originCityId,
    destCityId: offer.destCityId,
    cargoName: offer.cargoName,
    trailerType: offer.trailerType,
    distanceKm: offer.distanceKm,
    requiredTrips: offer.requiredTrips,
    completedTrips: 0,
    inTransitTrips: 0,
    rewardPerTrip: offer.rewardPerTrip,
    completionBonus: offer.completionBonus,
    penaltyFee: offer.penaltyFee,
    deadlineTotalHours: state.calendar.totalHours + offer.durationDays * 24,
  };
  delete state.contractOffers[offerId];
  pushNotification(
    state,
    'info',
    'Kontrat İmzalandı',
    `${offer.clientName}: ${CITY_MAP[offer.originCityId].name} → ${CITY_MAP[offer.destCityId].name} (${offer.requiredTrips} sefer).`
  );
  return { ok: true, createdId: id };
}

/**
 * M5: Aktif bir kontrat için tır seferi başlatma.
 */
export function dispatchContractTrip(
  state: GameState,
  truckId: string,
  contractId: string,
  routePreference: RoutePreference = 'fastest'
): ActionResult {
  const truck = state.trucks[truckId];
  const contract = state.activeContracts[contractId];
  if (!truck || !contract) return { ok: false, error: 'entity_not_found' };
  if (contract.completedTrips + contract.inTransitTrips >= contract.requiredTrips) {
    return { ok: false, error: 'contract_quota_dispatched' };
  }
  if (truck.activeTripId) return { ok: false, error: 'truck_busy' };
  if (!truck.driverId) return { ok: false, error: 'no_driver_assigned' };
  if (!truck.trailerId) return { ok: false, error: 'no_trailer_attached' };

  const driver = state.drivers[truck.driverId];
  const trailer = state.trailers[truck.trailerId];
  if (!driver || !trailer) return { ok: false, error: 'linked_entity_missing' };
  if (driver.activeTripId) return { ok: false, error: 'driver_busy' };

  if (
    truck.cityId !== contract.originCityId ||
    trailer.cityId !== contract.originCityId ||
    driver.cityId !== contract.originCityId
  ) {
    return { ok: false, error: 'not_all_in_origin_city' };
  }

  if (trailer.type !== contract.trailerType) {
    return { ok: false, error: 'incompatible_trailer_type' };
  }

  const reqCert = TRAILER_REQUIRED_CERT[contract.trailerType];
  if (reqCert && !driver.certifications.includes(reqCert)) {
    return { ok: false, error: `missing_cert_${reqCert}` };
  }

  const model = TRUCK_MODEL_MAP[truck.modelId];
  const seasonSpeed = SEASON_MULTIPLIERS[state.calendar.season].speed;
  const discount = 1 - getBranchDiscountRate(state, truck.homeBranchCityId);
  const ecoMul = driver.certifications.includes('eco') ? 1 - ECONOMY.ecoFuelSavingsRate : 1;
  const fuelCostPerKm = (model.fuelPer100Km / 100) * state.fuelPricePerLiter * discount * ecoMul;
  const maintenanceCostPerKm = ECONOMY.maintenanceCostPerKm * discount;

  const route = findRoute(contract.originCityId, contract.destCityId, getClosedRoadIds(state), {
    preference: routePreference,
    fuelCostPerKm,
    truckMaxSpeedKmh: 84 * model.speedBonus,
    truckHp: model.hp,
    isRealistic: state.gameMode === 'realistic',
    roadEvents: state.roadEvents,
  });
  if (!route) return { ok: false, error: 'route_not_found' };

  const hoursCheck = canDriverTakeTripHours(state, driver, route.estimatedHours);
  if (!hoursCheck.ok) return hoursCheck;
  markDriverWeekStarted(state, driver);

  const tripId = nextId(state, 'trip');
  const trip: ActiveTrip = {
    id: tripId,
    kind: 'company_cargo',
    originCityId: contract.originCityId,
    destCityId: contract.destCityId,
    pathCityIds: route.pathCityIds,
    totalDistanceKm: route.totalDistanceKm,
    traveledKm: 0,
    avgSpeedKmh: route.avgSpeedKmh * model.speedBonus * seasonSpeed,
    truckId: truck.id,
    trailerId: trailer.id,
    trailerType: trailer.type,
    driverId: driver.id,
    contractId: contract.id,
    tenderId: null,
    reward: Math.round(contract.rewardPerTrip * getHubBonusMultiplier(state, contract.originCityId, contract.destCityId)),
    fuelCostPerKm,
    maintenanceCostPerKm,
    tollCostPerKm: (route.highwayDistanceKm * ECONOMY.highwayTollPerKm) / Math.max(1, route.totalDistanceKm),
    driverBonus: driver.isPlayer ? 0 : calculateDriverTripBonus(route.totalDistanceKm),
    loadingHoursRemaining: TRAILER_LOADING_HOURS[contract.trailerType],
    deadlineTotalHours:
      state.calendar.totalHours + estimateMaxDeliveryHours(route.totalDistanceKm, contract.trailerType),
    cargoName: `[Kontrat] ${contract.cargoName}`,
  };

  state.activeTrips[tripId] = trip;
  truck.activeTripId = tripId;
  driver.activeTripId = tripId;
  contract.inTransitTrips += 1;
  return { ok: true, createdId: tripId };
}

export function dispatchDeadhead(
  state: GameState,
  truckId: string,
  destCityId: string,
  routePreference: RoutePreference = 'fastest'
): ActionResult {
  const truck = state.trucks[truckId];
  if (!truck) return { ok: false, error: 'truck_not_found' };
  if (!CITY_MAP[destCityId]) return { ok: false, error: 'invalid_city' };
  if (truck.cityId === destCityId) return { ok: false, error: 'already_in_city' };
  if (truck.activeTripId) return { ok: false, error: 'truck_busy' };
  if (!truck.driverId) return { ok: false, error: 'no_driver_assigned' };

  const driver = state.drivers[truck.driverId];
  if (!driver || driver.cityId !== truck.cityId) return { ok: false, error: 'driver_not_with_truck' };

  const model = TRUCK_MODEL_MAP[truck.modelId];
  const seasonSpeed = SEASON_MULTIPLIERS[state.calendar.season].speed;
  const discount = 1 - getBranchDiscountRate(state, truck.homeBranchCityId);
  const ecoMul = driver.certifications.includes('eco') ? 1 - ECONOMY.ecoFuelSavingsRate : 1;
  const fuelCostPerKm =
    (model.fuelPer100Km / 100) * state.fuelPricePerLiter * ECONOMY.deadheadFuelFactor * discount * ecoMul;

  const route = findRoute(truck.cityId, destCityId, getClosedRoadIds(state), {
    preference: routePreference,
    fuelCostPerKm,
    truckMaxSpeedKmh: 84 * model.speedBonus,
    truckHp: model.hp,
    isRealistic: state.gameMode === 'realistic',
    roadEvents: state.roadEvents,
  });
  if (!route) return { ok: false, error: 'route_not_found' };

  const hoursCheck = canDriverTakeTripHours(state, driver, route.estimatedHours);
  if (!hoursCheck.ok) return hoursCheck;
  markDriverWeekStarted(state, driver);

  const tripId = nextId(state, 'trip');
  const trip: ActiveTrip = {
    id: tripId,
    kind: 'deadhead',
    originCityId: truck.cityId,
    destCityId,
    pathCityIds: route.pathCityIds,
    totalDistanceKm: route.totalDistanceKm,
    traveledKm: 0,
    avgSpeedKmh: route.avgSpeedKmh * model.speedBonus * seasonSpeed * 1.05,
    truckId: truck.id,
    trailerId: truck.trailerId,
    trailerType: truck.trailerId ? (state.trailers[truck.trailerId]?.type ?? null) : null,
    driverId: driver.id,
    contractId: null,
    tenderId: null,
    reward: 0,
    fuelCostPerKm,
    maintenanceCostPerKm: ECONOMY.maintenanceCostPerKm * 0.7 * discount,
    tollCostPerKm: (route.highwayDistanceKm * ECONOMY.highwayTollPerKm) / Math.max(1, route.totalDistanceKm),
    driverBonus: 0,
    loadingHoursRemaining: 0,
    cargoName: 'Boş Nakil',
  };

  state.activeTrips[tripId] = trip;
  truck.activeTripId = tripId;
  driver.activeTripId = tripId;
  return { ok: true, createdId: tripId };
}

export function transferDriver(state: GameState, driverId: string, destCityId: string): ActionResult {
  const driver = state.drivers[driverId];
  if (!driver) return { ok: false, error: 'driver_not_found' };
  if (!CITY_MAP[destCityId]) return { ok: false, error: 'invalid_city' };
  if (driver.cityId === destCityId) return { ok: false, error: 'already_in_city' };
  if (driver.activeTripId) return { ok: false, error: 'driver_busy' };
  if (driver.assignedTruckId) return { ok: false, error: 'unassign_truck_first' };

  const route = findRoute(driver.cityId, destCityId);
  if (!route) return { ok: false, error: 'route_not_found' };

  const ticketCost = Math.round(
    ECONOMY.driverTransferCostBase + route.totalDistanceKm * ECONOMY.driverTransferCostPerKm
  );
  if (state.money < ticketCost) return { ok: false, error: 'insufficient_funds' };

  state.money -= ticketCost;
  state.stats.totalUpkeepCost += ticketCost;
  state.currentMonthExpenses += ticketCost;

  const tripId = nextId(state, 'trip');
  const trip: ActiveTrip = {
    id: tripId,
    kind: 'driver_transfer',
    originCityId: driver.cityId,
    destCityId,
    pathCityIds: route.pathCityIds,
    totalDistanceKm: route.totalDistanceKm,
    traveledKm: 0,
    avgSpeedKmh: ECONOMY.driverTransferSpeedKmh,
    truckId: null,
    trailerId: null,
    trailerType: null,
    driverId: driver.id,
    contractId: null,
    tenderId: null,
    reward: 0,
    fuelCostPerKm: 0,
    maintenanceCostPerKm: 0,
    tollCostPerKm: 0,
    driverBonus: 0,
    loadingHoursRemaining: 0,
    cargoName: 'Otobüs Transferi',
  };

  state.activeTrips[tripId] = trip;
  driver.activeTripId = tripId;
  return { ok: true, createdId: tripId };
}

export function takeLoan(state: GameState, packageId: LoanPackageId): ActionResult {
  const pkg = LOAN_PACKAGE_MAP[packageId];
  if (!pkg) return { ok: false, error: 'invalid_loan_package' };
  if (pkg.requiresCompany && !state.companyName) return { ok: false, error: 'requires_company' };
  if (Object.keys(state.loans).length >= ECONOMY.maxActiveLoans) {
    return { ok: false, error: 'max_loans_reached' };
  }
  if (state.creditScore < pkg.minCreditScore) return { ok: false, error: 'low_credit_score' };
  if (state.reputation < pkg.minReputation) return { ok: false, error: 'low_reputation' };

  const totalInterest = Math.round(pkg.principal * pkg.annualInterestRate * (pkg.termMonths / 12));
  const totalRepayment = pkg.principal + totalInterest;
  const monthlyPayment = Math.ceil(totalRepayment / pkg.termMonths);

  const loanId = nextId(state, 'loan');
  state.loans[loanId] = {
    id: loanId,
    packageId,
    principal: pkg.principal,
    remainingBalance: totalRepayment,
    monthlyPayment,
    remainingMonths: pkg.termMonths,
    missedPayments: 0,
  };
  state.money += pkg.principal;
  return { ok: true, createdId: loanId };
}


/**
 * v1.1.0: Geciken kredi taksidini bakiye yeterli olunca anında manuel ödeyebilme.
 */
export function payOverdueLoanInstallment(state: GameState, loanId: string): ActionResult {
  const loan = state.loans[loanId];
  if (!loan) return { ok: false, error: 'loan_not_found' };
  if (loan.missedPayments <= 0) return { ok: false, error: 'no_overdue_payment' };

  const payment = Math.min(loan.monthlyPayment, loan.remainingBalance);
  if (state.money < payment) return { ok: false, error: 'insufficient_funds' };

  state.money -= payment;
  loan.remainingBalance -= payment;
  loan.missedPayments = Math.max(0, loan.missedPayments - 1);
  loan.remainingMonths = Math.max(0, loan.remainingMonths - 1);
  state.stats.totalLoanInterestPaid += Math.round(payment * 0.18);
  state.currentMonthExpenses += payment;
  state.creditScore = Math.min(100, state.creditScore + 3);

  if (loan.remainingBalance <= 0) {
    delete state.loans[loanId];
    state.creditScore = Math.min(100, state.creditScore + 3);
    pushNotification(state, 'info', 'Kredi Tamamlandı', 'Geciken taksit ödenerek kredi tamamen kapandı.');
  } else {
    pushNotification(
      state,
      'info',
      'Geciken Taksit Ödendi',
      `${payment.toLocaleString('tr-TR')} ₺ tutarındaki gecikmiş taksit ödendi (+3 kredi notu).`
    );
  }
  return { ok: true };
}

export function repayLoanEarly(state: GameState, loanId: string): ActionResult {
  const loan = state.loans[loanId];
  if (!loan) return { ok: false, error: 'loan_not_found' };
  const payoffAmount = Math.round(loan.remainingBalance * 0.95);
  if (state.money < payoffAmount) return { ok: false, error: 'insufficient_funds' };

  state.money -= payoffAmount;
  delete state.loans[loanId];
  state.creditScore = Math.min(100, state.creditScore + 4);
  return { ok: true };
}


/**
 * M6: Seviye 2+ şubeye Şube Müdürü atama (otomatik filo yönetimi).
 */
export function hireBranchManager(state: GameState, cityId: string, candidateId?: string): ActionResult {
  const branch = state.branches[cityId];
  if (!branch) return { ok: false, error: 'no_branch_in_city' };
  if (branch.garageLevel < 2) return { ok: false, error: 'requires_garage_level_2' };
  if (branch.managerId) return { ok: false, error: 'manager_already_hired' };

  const cand = candidateId
    ? (state.managerMarket ?? []).find((c) => c.id === candidateId)
    : undefined;
  const hireFee = cand ? cand.hireFee : ECONOMY.branchManagerSignOnFee;
  if (state.money < hireFee) return { ok: false, error: 'insufficient_funds' };

  state.money -= hireFee;
  state.stats.totalUpkeepCost += hireFee;
  state.stats.expenseTrainingAndFees = (state.stats.expenseTrainingAndFees ?? 0) + hireFee;
  state.currentMonthExpenses += hireFee;

  const id = nextId(state, 'mgr');
  const name = cand ? cand.name : pickOne(state, MANAGER_NAMES);
  branch.managerId = id;
  branch.managerName = name;
  branch.managerMode = 'contracts_first';
  branch.managerLevel = cand ? cand.level : 1;
  branch.managerXp = 0;
  branch.managerBonusType = cand ? cand.bonusType : 'freight_boost';
  branch.managerBonusPct = cand ? cand.bonusPct : 5;
  branch.managerSalary = cand ? cand.monthlySalary : ECONOMY.branchManagerMonthlySalary;
  branch.managePlayerDriver = false;

  if (cand && state.managerMarket) {
    state.managerMarket = state.managerMarket.filter((c) => c.id !== cand.id);
    if (state.managerMarket.length === 0) refreshManagerMarket(state);
  }

  pushNotification(
    state,
    'info',
    'Şube Müdürü Atandı',
    `${CITY_MAP[cityId]?.name ?? cityId} şubesine ${name} (Sv.${branch.managerLevel}) atandı.`
  );
  return { ok: true, createdId: id };
}

export function setBranchManagePlayerDriver(
  state: GameState,
  cityId: string,
  enabled: boolean
): ActionResult {
  const branch = state.branches[cityId];
  if (!branch || !branch.managerId) return { ok: false, error: 'no_manager' };
  branch.managePlayerDriver = enabled;
  return { ok: true };
}

export function setBranchManagerMode(
  state: GameState,
  cityId: string,
  mode: ManagerMode
): ActionResult {
  const branch = state.branches[cityId];
  if (!branch || !branch.managerId) return { ok: false, error: 'no_manager' };
  branch.managerMode = mode;
  return { ok: true };
}

export function setBranchRoutePreference(
  state: GameState,
  cityId: string,
  preference: RoutePreference
): ActionResult {
  const branch = state.branches[cityId];
  if (!branch || !branch.managerId) return { ok: false, error: 'no_manager' };
  branch.routePreference = preference;
  return { ok: true };
}

export function fireBranchManager(state: GameState, cityId: string): ActionResult {
  const branch = state.branches[cityId];
  if (!branch || !branch.managerId) return { ok: false, error: 'no_manager' };
  const severance = (branch.managerSalary ?? ECONOMY.branchManagerMonthlySalary) * 12;
  if (state.money < severance) return { ok: false, error: 'insufficient_funds' };

  const oldName = branch.managerName ?? 'Müdür';
  state.money -= severance;
  state.stats.totalSalaryCost += severance;
  state.stats.expenseManagerSalary = (state.stats.expenseManagerSalary ?? 0) + severance;
  state.currentMonthExpenses += severance;

  branch.managerId = null;
  branch.managerName = null;
  branch.managerMode = 'paused';
  branch.managePlayerDriver = false;
  pushNotification(
    state,
    'warning',
    'Şube Müdürü Görevden Alındı',
    `${oldName} görevden alındı. 1 yıllık tazminat ödendi: ${severance.toLocaleString('tr-TR')} ₺.`
  );
  return { ok: true };
}

export function setBranchMaintenancePreference(
  state: GameState,
  cityId: string,
  pref: MaintenancePreference
): ActionResult {
  const branch = state.branches[cityId];
  if (!branch) return { ok: false, error: 'no_branch_in_city' };
  branch.maintenancePreference = pref;
  return { ok: true };
}

export function setGlobalMaintenancePreference(
  state: GameState,
  pref: MaintenancePreference
): ActionResult {
  state.maintenancePreference = pref;
  return { ok: true };
}

export function buildBranchWorkshop(state: GameState, cityId: string): ActionResult {
  const branch = state.branches[cityId];
  if (!branch) return { ok: false, error: 'no_branch_in_city' };
  if (branch.garageLevel < 3) return { ok: false, error: 'requires_garage_level_3' };
  if (branch.hasWorkshop) return { ok: false, error: 'workshop_already_built' };
  if (state.money < ECONOMY.workshopBuildCost) return { ok: false, error: 'insufficient_funds' };

  state.money -= ECONOMY.workshopBuildCost;
  branch.hasWorkshop = true;
  pushNotification(
    state,
    'info',
    'Tamirhane Kuruldu',
    `${CITY_MAP[cityId]?.name ?? cityId} şubesine özel tamirhane kuruldu (bakım maliyeti %80 düştü).`
  );
  return { ok: true };
}

export function hireBranchMechanic(
  state: GameState,
  cityId: string,
  candidateId?: string
): ActionResult {
  const branch = state.branches[cityId];
  if (!branch) return { ok: false, error: 'no_branch_in_city' };
  if (!branch.hasWorkshop) return { ok: false, error: 'requires_workshop' };
  if (branch.mechanicId) return { ok: false, error: 'mechanic_already_hired' };

  const cand = candidateId
    ? (state.mechanicMarket ?? []).find((c) => c.id === candidateId)
    : (state.mechanicMarket ?? [])[0];
  const hireFee = cand ? cand.hireFee : 30000;
  if (state.money < hireFee) return { ok: false, error: 'insufficient_funds' };

  state.money -= hireFee;
  state.stats.totalUpkeepCost += hireFee;
  state.stats.expenseTrainingAndFees = (state.stats.expenseTrainingAndFees ?? 0) + hireFee;
  state.currentMonthExpenses += hireFee;

  branch.mechanicId = nextId(state, 'mech');
  branch.mechanicName = cand ? cand.name : `${pickFullPersonName(state)} Usta`;
  branch.mechanicLevel = cand ? cand.level : 1;
  branch.mechanicSkillDiscountPct = cand ? cand.skillDiscountPct : 15;
  branch.mechanicSpeedBonusPct = cand ? cand.speedBonusPct : 20;
  branch.mechanicSalary = cand ? cand.monthlySalary : 38000;

  if (cand && state.mechanicMarket) {
    state.mechanicMarket = state.mechanicMarket.filter((c) => c.id !== cand.id);
    if (state.mechanicMarket.length === 0) refreshMechanicMarket(state);
  }
  pushNotification(
    state,
    'info',
    'Makine Ustası İşe Alındı',
    `${CITY_MAP[cityId]?.name ?? cityId} tamirhanesine ${branch.mechanicName} (Sv.${branch.mechanicLevel}) atandı.`
  );
  return { ok: true };
}

export function fireBranchMechanic(state: GameState, cityId: string): ActionResult {
  const branch = state.branches[cityId];
  if (!branch || !branch.mechanicId) return { ok: false, error: 'no_mechanic' };
  const severance = (branch.mechanicSalary ?? 38000) * 12;
  if (state.money < severance) return { ok: false, error: 'insufficient_funds' };

  state.money -= severance;
  state.stats.totalSalaryCost += severance;
  state.stats.expenseManagerSalary = (state.stats.expenseManagerSalary ?? 0) + severance;
  state.currentMonthExpenses += severance;

  const oldName = branch.mechanicName ?? 'Makine Ustası';
  branch.mechanicId = null;
  branch.mechanicName = null;
  branch.mechanicLevel = undefined;
  branch.mechanicSkillDiscountPct = undefined;
  branch.mechanicSpeedBonusPct = undefined;
  branch.mechanicSalary = undefined;
  pushNotification(
    state,
    'warning',
    'Makine Ustası İşten Çıkarıldı',
    `${oldName} işten çıkarıldı. 1 yıllık tazminat ödendi: ${severance.toLocaleString('tr-TR')} ₺.`
  );
  return { ok: true };
}

export function computeRepairCost(
  state: GameState,
  currentCondition: number,
  cityId: string
): { cost: number; isOwnWorkshop: boolean; discountPct: number } {
  const missing = Math.max(0, 100 - currentCondition);
  if (missing <= 0) return { cost: 0, isOwnWorkshop: false, discountPct: 0 };
  const externalCost = missing * ECONOMY.externalRepairCostPerPct;
  const branch = state.branches[cityId];
  if (branch?.hasWorkshop) {
    const mechDisc = branch.mechanicId ? (branch.mechanicSkillDiscountPct ?? 0) : 0;
    const cost = Math.round(externalCost * ECONOMY.workshopRepairBaseFactor * (1 - mechDisc / 100));
    const totalDiscPct = Math.round((1 - cost / Math.max(1, externalCost)) * 100);
    return { cost, isOwnWorkshop: true, discountPct: totalDiscPct };
  }
  return { cost: Math.round(externalCost), isOwnWorkshop: false, discountPct: 0 };
}

export function repairTruck(state: GameState, truckId: string): ActionResult {
  const truck = state.trucks[truckId];
  if (!truck) return { ok: false, error: 'entity_not_found' };
  if (truck.activeTripId) return { ok: false, error: 'truck_busy' };
  if (truck.condition >= 99.5) return { ok: false, error: 'already_full_condition' };

  const { cost } = computeRepairCost(state, truck.condition, truck.cityId);
  if (state.money < cost) return { ok: false, error: 'insufficient_funds' };
  state.money -= cost;
  state.currentMonthExpenses += cost;
  state.stats.totalUpkeepCost += cost;
  state.stats.expenseLivingCost = (state.stats.expenseLivingCost ?? 0) + cost;
  state.stats.totalUpkeepCost += cost;
  state.stats.expenseMaintenance = (state.stats.expenseMaintenance ?? 0) + cost;
  state.currentMonthExpenses += cost;
  truck.condition = 100;
  return { ok: true };
}

export function repairTrailer(state: GameState, trailerId: string): ActionResult {
  const trl = state.trailers[trailerId];
  if (!trl) return { ok: false, error: 'entity_not_found' };
  if (trl.attachedTruckId && state.trucks[trl.attachedTruckId]?.activeTripId) {
    return { ok: false, error: 'truck_busy' };
  }
  const curCond = trl.condition ?? 100;
  if (curCond >= 99.5) return { ok: false, error: 'already_full_condition' };

  const { cost } = computeRepairCost(state, curCond, trl.cityId);
  const trailerCost = Math.round(cost * 0.65);
  if (state.money < trailerCost) return { ok: false, error: 'insufficient_funds' };
  state.money -= trailerCost;
  state.stats.totalUpkeepCost += trailerCost;
  state.stats.expenseMaintenance = (state.stats.expenseMaintenance ?? 0) + trailerCost;
  state.currentMonthExpenses += trailerCost;
  trl.condition = 100;
  return { ok: true };
}

export function computeTruckResaleValue(truck: { modelId: string; condition: number; km: number }): number {
  const model = TRUCK_MODEL_MAP[truck.modelId];
  const basePrice = model?.price ?? 2000000;
  const condFactor = 0.4 + 0.6 * (Math.max(0, Math.min(100, truck.condition)) / 100);
  const kmFactor = Math.max(0.55, 1 - truck.km / 900000);
  return Math.round(basePrice * 0.68 * condFactor * kmFactor);
}

export function sellTruck(state: GameState, truckId: string): ActionResult {
  const truck = state.trucks[truckId];
  if (!truck) return { ok: false, error: 'entity_not_found' };
  if (truck.activeTripId) return { ok: false, error: 'truck_busy' };

  if (truck.trailerId && state.trailers[truck.trailerId]) {
    state.trailers[truck.trailerId].attachedTruckId = null;
  }
  if (truck.driverId && state.drivers[truck.driverId]) {
    state.drivers[truck.driverId].assignedTruckId = null;
  }

  const saleValue = computeTruckResaleValue(truck);
  const modelName = TRUCK_MODEL_MAP[truck.modelId]?.name ?? truck.modelId;
  state.money += saleValue;
  delete state.trucks[truckId];
  updateCareerStage(state);
  pushNotification(
    state,
    'info',
    'Çekici Satıldı',
    `#${truck.fleetNumber ?? 1} ${modelName} ikinci el piyasasında satıldı (+${saleValue.toLocaleString('tr-TR')} ₺).`
  );
  return { ok: true };
}

export function computeTrailerResaleValue(trailer: { type: TrailerType; condition?: number }): number {
  const model = TRAILER_MODEL_MAP[trailer.type];
  const basePrice = model?.price ?? 1500000;
  const condFactor = 0.45 + 0.55 * (Math.max(0, Math.min(100, trailer.condition ?? 100)) / 100);
  return Math.round(basePrice * 0.68 * condFactor);
}

export function sellTrailer(state: GameState, trailerId: string): ActionResult {
  const trl = state.trailers[trailerId];
  if (!trl) return { ok: false, error: 'entity_not_found' };
  if (trl.attachedTruckId && state.trucks[trl.attachedTruckId]?.activeTripId) {
    return { ok: false, error: 'truck_busy' };
  }
  if (trl.attachedTruckId && state.trucks[trl.attachedTruckId]) {
    state.trucks[trl.attachedTruckId].trailerId = null;
  }

  const saleValue = computeTrailerResaleValue(trl);
  const name = TRAILER_MODEL_MAP[trl.type]?.name ?? trl.type;
  state.money += saleValue;
  delete state.trailers[trailerId];
  pushNotification(
    state,
    'info',
    'Dorse Satıldı',
    `#${trl.fleetNumber ?? 1} ${name} ikinci el piyasasında satıldı (+${saleValue.toLocaleString('tr-TR')} ₺).`
  );
  return { ok: true };
}

export function sellBranch(state: GameState, cityId: string): ActionResult {
  const branch = state.branches[cityId];
  if (!branch) return { ok: false, error: 'no_branch_in_city' };
  if (branch.isHq) return { ok: false, error: 'cannot_sell_hq' };

  const assignedTrucks = Object.values(state.trucks).filter((t) => t.homeBranchCityId === cityId);
  if (assignedTrucks.length > 0) return { ok: false, error: 'branch_has_trucks' };
  if (branch.managerId || branch.mechanicId) return { ok: false, error: 'branch_has_staff' };

  let invested = ECONOMY.branchOpenCost;
  if (branch.garageLevel >= 2) invested += GARAGE_LEVELS[2].upgradeCost;
  if (branch.garageLevel >= 3) invested += GARAGE_LEVELS[3].upgradeCost;
  if (branch.hasWorkshop) invested += ECONOMY.workshopBuildCost;

  const refund = Math.round(invested * ECONOMY.branchSellRefundRate);
  state.money += refund;
  delete state.branches[cityId];
  pushNotification(
    state,
    'info',
    'Şube Satıldı',
    `${CITY_MAP[cityId]?.name ?? cityId} şubesi satıldı (+${refund.toLocaleString('tr-TR')} ₺).`
  );
  return { ok: true };
}

/**
 * M6: Büyük Devlet / Sanayi İhalesine girme.
 */
export function enterTender(state: GameState, templateId: string): ActionResult {
  if (!state.companyName) return { ok: false, error: 'requires_company' };
  const tpl = TENDER_TEMPLATE_MAP[templateId];
  if (!tpl) return { ok: false, error: 'invalid_tender' };
  if (state.completedTenderTemplateIds.includes(templateId)) {
    return { ok: false, error: 'tender_already_completed' };
  }
  if (Object.values(state.activeTenders).some((t) => t.templateId === templateId)) {
    return { ok: false, error: 'tender_already_active' };
  }
  if (Object.keys(state.activeTenders).length >= ECONOMY.maxActiveTenders) {
    return { ok: false, error: 'max_tenders_reached' };
  }
  if (state.reputation < tpl.minReputation) return { ok: false, error: 'low_reputation' };
  if (Object.keys(state.trucks).length < tpl.minTrucks) return { ok: false, error: 'insufficient_fleet' };

  const route = findRoute(tpl.originCityId, tpl.destCityId);
  if (!route) return { ok: false, error: 'route_not_found' };

  const trailerDef = TRAILER_MODEL_MAP[tpl.trailerType];
  const rewardPerTrip = Math.round(
    route.totalDistanceKm * ECONOMY.baseRatePerKm * trailerDef.rateMultiplier * tpl.rewardMultiplier
  );

  const id = nextId(state, 'tnd');
  state.activeTenders[id] = {
    id,
    templateId: tpl.id,
    title: tpl.title,
    clientName: tpl.clientName,
    originCityId: tpl.originCityId,
    destCityId: tpl.destCityId,
    cargoName: tpl.cargoName,
    trailerType: tpl.trailerType,
    distanceKm: route.totalDistanceKm,
    requiredTrips: tpl.requiredTrips,
    completedTrips: 0,
    inTransitTrips: 0,
    rewardPerTrip,
    completionBonus: tpl.completionBonus,
    penaltyFee: tpl.penaltyFee,
    marketShareBoost: tpl.marketShareBoost,
    deadlineTotalHours: state.calendar.totalHours + tpl.durationDays * 24,
  };

  pushNotification(
    state,
    'info',
    'Büyük İhale Kazanıldı!',
    `${tpl.title} başladı: ${CITY_MAP[tpl.originCityId]?.name} → ${CITY_MAP[tpl.destCityId]?.name} (${tpl.requiredTrips} sefer / ${tpl.durationDays} gün).`
  );
  return { ok: true, createdId: id };
}

/**
 * M6: Aktif bir Büyük İhale için tır seferi başlatma.
 */
export function dispatchTenderTrip(
  state: GameState,
  truckId: string,
  tenderId: string,
  routePreference: RoutePreference = 'fastest'
): ActionResult {
  const truck = state.trucks[truckId];
  const tender = state.activeTenders[tenderId];
  if (!truck || !tender) return { ok: false, error: 'entity_not_found' };
  if (tender.completedTrips + tender.inTransitTrips >= tender.requiredTrips) {
    return { ok: false, error: 'tender_quota_dispatched' };
  }
  if (truck.activeTripId) return { ok: false, error: 'truck_busy' };
  if (!truck.driverId) return { ok: false, error: 'no_driver_assigned' };
  if (!truck.trailerId) return { ok: false, error: 'no_trailer_attached' };

  const driver = state.drivers[truck.driverId];
  const trailer = state.trailers[truck.trailerId];
  if (!driver || !trailer) return { ok: false, error: 'linked_entity_missing' };
  if (driver.activeTripId) return { ok: false, error: 'driver_busy' };

  if (
    truck.cityId !== tender.originCityId ||
    trailer.cityId !== tender.originCityId ||
    driver.cityId !== tender.originCityId
  ) {
    return { ok: false, error: 'not_all_in_origin_city' };
  }

  if (trailer.type !== tender.trailerType) {
    return { ok: false, error: 'incompatible_trailer_type' };
  }

  const reqCert = TRAILER_REQUIRED_CERT[tender.trailerType];
  if (reqCert && !driver.certifications.includes(reqCert)) {
    return { ok: false, error: `missing_cert_${reqCert}` };
  }

  const model = TRUCK_MODEL_MAP[truck.modelId];
  const seasonSpeed = SEASON_MULTIPLIERS[state.calendar.season].speed;
  const discount = 1 - getBranchDiscountRate(state, truck.homeBranchCityId);
  const ecoMul = driver.certifications.includes('eco') ? 1 - ECONOMY.ecoFuelSavingsRate : 1;
  const fuelCostPerKm = (model.fuelPer100Km / 100) * state.fuelPricePerLiter * discount * ecoMul;
  const maintenanceCostPerKm = ECONOMY.maintenanceCostPerKm * discount;
  const hubMul = getHubBonusMultiplier(state, tender.originCityId, tender.destCityId);

  const route = findRoute(tender.originCityId, tender.destCityId, getClosedRoadIds(state), {
    preference: routePreference,
    fuelCostPerKm,
    truckMaxSpeedKmh: 84 * model.speedBonus,
    truckHp: model.hp,
    isRealistic: state.gameMode === 'realistic',
    roadEvents: state.roadEvents,
  });
  if (!route) return { ok: false, error: 'route_not_found' };

  const hoursCheck = canDriverTakeTripHours(state, driver, route.estimatedHours);
  if (!hoursCheck.ok) return hoursCheck;
  markDriverWeekStarted(state, driver);

  const tripId = nextId(state, 'trip');
  const trip: ActiveTrip = {
    id: tripId,
    kind: 'company_cargo',
    originCityId: tender.originCityId,
    destCityId: tender.destCityId,
    pathCityIds: route.pathCityIds,
    totalDistanceKm: route.totalDistanceKm,
    traveledKm: 0,
    avgSpeedKmh: route.avgSpeedKmh * model.speedBonus * seasonSpeed,
    truckId: truck.id,
    trailerId: trailer.id,
    trailerType: trailer.type,
    driverId: driver.id,
    contractId: null,
    tenderId: tender.id,
    reward: Math.round(tender.rewardPerTrip * hubMul),
    fuelCostPerKm,
    maintenanceCostPerKm,
    tollCostPerKm: (route.highwayDistanceKm * ECONOMY.highwayTollPerKm) / Math.max(1, route.totalDistanceKm),
    driverBonus: driver.isPlayer ? 0 : calculateDriverTripBonus(route.totalDistanceKm),
    loadingHoursRemaining: TRAILER_LOADING_HOURS[tender.trailerType],
    deadlineTotalHours:
      state.calendar.totalHours + estimateMaxDeliveryHours(route.totalDistanceKm, tender.trailerType),
    cargoName: `[İhale] ${tender.cargoName}`,
  };

  state.activeTrips[tripId] = trip;
  truck.activeTripId = tripId;
  driver.activeTripId = tripId;
  tender.inTransitTrips += 1;
  return { ok: true, createdId: tripId };
}

export function setInsuranceTier(state: GameState, tier: InsuranceTier): ActionResult {
  state.insuranceTier = tier;
  return { ok: true };
}

export const LIFE_ASSET_CATALOG: ReadonlyArray<{
  id: string;
  kind: LifeAssetKind;
  name: string;
  price: number;
  monthlyIncome: number;
  happinessBoost: number;
}> = [
  { id: 'asset_car', kind: 'car', name: 'Binek Otomobil', price: 850000, monthlyIncome: 0, happinessBoost: 8 },
  { id: 'asset_stock', kind: 'stock', name: 'BIST Lojistik Hisse Paketi', price: 250000, monthlyIncome: 6500, happinessBoost: 2 },
  { id: 'asset_land', kind: 'land', name: 'Yatırımlık Arsa (500 m²)', price: 1400000, monthlyIncome: 0, happinessBoost: 5 },
  { id: 'asset_house', kind: 'house', name: '3+1 Daire (Kira Kurtarır)', price: 3200000, monthlyIncome: 0, happinessBoost: 15 },
];

export function enableLifeMode(
  state: GameState,
  fullName: string,
  gender: LifeGender,
  age: number
): ActionResult {
  const cleanName = fullName.trim() || 'Kurucu Şoför';
  state.lifeModeEnabled = true;
  if (state.drivers['player']) {
    state.drivers['player'].name = cleanName;
  }
  state.life = {
    fullName: cleanName,
    gender,
    age: Math.max(18, Math.min(70, Math.round(age || 28))),
    happiness: 72,
    relationshipStatus: 'single',
    partnerName: null,
    relationshipLevel: 0,
    highRelationshipMonths: 0,
    familyScore: 65,
    friendsScore: 60,
    childrenCount: 0,
    housing: 'rent',
    monthlyRent: 16000,
    monthlyFood: 9500,
    monthlyClothing: 3500,
    monthlyBills: 4200,
    assets: [],
  };
  return { ok: true };
}

const FEMALE_FIRST_NAMES = [
  'Ayşe', 'Fatma', 'Zeynep', 'Elif', 'Merve', 'Selin', 'Ece', 'Büşra', 'Derya', 'Gamze',
  'Gizem', 'Ceren', 'Esra', 'Seda', 'Deniz', 'Aslı', 'Melis', 'Tuğba', 'İrem', 'Yağmur',
];
const MALE_FIRST_NAMES = [
  'Mehmet', 'Mustafa', 'Ahmet', 'Ali', 'Hasan', 'Hüseyin', 'İbrahim', 'Murat', 'Ömer', 'Emre',
  'Burak', 'Can', 'Kerem', 'Serkan', 'Tolga', 'Uğur', 'Volkan', 'Yusuf', 'Kemal', 'Kaan',
];

function pickHeteroPartnerName(state: GameState, gender: LifeGender): string {
  const pool =
    gender === 'male'
      ? FEMALE_FIRST_NAMES
      : gender === 'female'
        ? MALE_FIRST_NAMES
        : nextRandom(state) < 0.5
          ? FEMALE_FIRST_NAMES
          : MALE_FIRST_NAMES;
  return `${pickOne(state, pool)} ${pickOne(state, DRIVER_LAST_NAMES)}`;
}

export function meetPartner(state: GameState): ActionResult {
  if (!state.lifeModeEnabled || !state.life) return { ok: false, error: 'life_mode_disabled' };
  if (state.life.relationshipStatus !== 'single') return { ok: false, error: 'already_in_relationship' };
  if (state.money < 2500) return { ok: false, error: 'insufficient_funds' };
  state.money -= 2500;
  state.currentMonthExpenses += 2500;
  state.stats.totalUpkeepCost += 2500;
  state.stats.expenseLivingCost = (state.stats.expenseLivingCost ?? 0) + 2500;
  const hasCar = state.life.assets.some((a) => a.kind === 'car');
  state.life.relationshipStatus = 'dating';
  state.life.partnerName = pickHeteroPartnerName(state, state.life.gender);
  state.life.relationshipLevel = hasCar ? 65 : 55;
  state.life.highRelationshipMonths = 0;
  state.life.marriagePromptReady = false;
  state.life.happiness = Math.min(100, state.life.happiness + (hasCar ? 14 : 10));
  return { ok: true };
}

export function spendQualityTime(
  state: GameState,
  target: 'partner' | 'family' | 'friends'
): ActionResult {
  if (!state.lifeModeEnabled || !state.life) return { ok: false, error: 'life_mode_disabled' };
  const cost = target === 'partner' ? 4000 : target === 'family' ? 3000 : 2500;
  if (state.money < cost) return { ok: false, error: 'insufficient_funds' };
  state.money -= cost;
  state.currentMonthExpenses += cost;
  state.stats.totalUpkeepCost += cost;
  state.stats.expenseLivingCost = (state.stats.expenseLivingCost ?? 0) + cost;
  const hasCar = state.life.assets.some((a) => a.kind === 'car');
  if (target === 'partner' && state.life.relationshipStatus !== 'single') {
    state.life.relationshipLevel = Math.min(100, state.life.relationshipLevel + (hasCar ? 17 : 12));
    state.life.happiness = Math.min(100, state.life.happiness + (hasCar ? 10 : 7));
    if (state.life.relationshipStatus === 'dating' && state.life.relationshipLevel >= 90 && !state.life.marriagePromptReady) {
      state.life.marriagePromptReady = true;
      pushNotification(
        state,
        'info',
        'Evlilik Bildirimi!',
        `${state.life.partnerName} ile ilişkin %90 üzerine çıktı. İstersen Hayat sekmesinden evlenebilirsin!`
      );
    }
  } else if (target === 'family') {
    state.life.familyScore = Math.min(100, state.life.familyScore + 12);
    state.life.happiness = Math.min(100, state.life.happiness + 6);
  } else if (target === 'friends') {
    state.life.friendsScore = Math.min(100, state.life.friendsScore + 12);
    state.life.happiness = Math.min(100, state.life.happiness + 6);
  }
  return { ok: true };
}

export function marryPartner(state: GameState): ActionResult {
  if (!state.lifeModeEnabled || !state.life) return { ok: false, error: 'life_mode_disabled' };
  if (state.life.relationshipStatus !== 'dating') return { ok: false, error: 'not_dating' };
  if (state.life.relationshipLevel < 90) {
    return { ok: false, error: 'relationship_not_ready' };
  }
  const weddingCost = 120000;
  if (state.money < weddingCost) return { ok: false, error: 'insufficient_funds' };
  state.money -= weddingCost;
  state.currentMonthExpenses += weddingCost;
  state.stats.totalUpkeepCost += weddingCost;
  state.stats.expenseLivingCost = (state.stats.expenseLivingCost ?? 0) + weddingCost;
  state.life.relationshipStatus = 'married';
  state.life.marriagePromptReady = false;
  state.life.familyScore = Math.min(100, state.life.familyScore + 20);
  state.life.happiness = Math.min(100, state.life.happiness + 18);
  pushNotification(state, 'info', 'Mutlu Evlilik!', `${state.life.partnerName} ile evlendin!`);
  return { ok: true };
}

export function buyLifeAsset(state: GameState, catalogId: string): ActionResult {
  if (!state.lifeModeEnabled || !state.life) return { ok: false, error: 'life_mode_disabled' };
  const def = LIFE_ASSET_CATALOG.find((a) => a.id === catalogId);
  if (!def) return { ok: false, error: 'asset_not_found' };
  if (state.money < def.price) return { ok: false, error: 'insufficient_funds' };
  state.money -= def.price;
  const alreadyOwnsHouse = state.life.assets.some((a) => a.kind === 'house');
  const monthlyIncome = def.kind === 'house' && alreadyOwnsHouse ? 18000 : def.monthlyIncome;
  const asset: LifeAsset = {
    id: nextId(state, 'ast'),
    kind: def.kind,
    name: def.kind === 'house' && alreadyOwnsHouse ? 'Kiralık Yatırım Dairesi' : def.name,
    purchasePrice: def.price,
    currentValue: def.price,
    monthlyIncome,
  };
  state.life.assets.push(asset);
  if (def.kind === 'house') {
    state.life.housing = 'owned';
    state.life.monthlyRent = 0;
  }
  state.life.happiness = Math.min(100, state.life.happiness + def.happinessBoost);
  return { ok: true, createdId: asset.id };
}

export function sellLifeAsset(state: GameState, assetId: string): ActionResult {
  if (!state.lifeModeEnabled || !state.life) return { ok: false, error: 'life_mode_disabled' };
  const idx = state.life.assets.findIndex((a) => a.id === assetId);
  if (idx < 0) return { ok: false, error: 'asset_not_found' };
  const [asset] = state.life.assets.splice(idx, 1);
  state.money += asset.currentValue;
  if (asset.kind === 'house' && !state.life.assets.some((a) => a.kind === 'house')) {
    state.life.housing = 'rent';
    state.life.monthlyRent = 16000;
  }
  return { ok: true };
}
