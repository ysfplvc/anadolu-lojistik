import { CITIES, CITY_MAP } from '../data/cities';
import { MANAGER_NAMES } from '../data/competition';
import {
  BORDER_CARGO_NAMES,
  CARGO_NAMES,
  CONTRACT_CLIENTS,
  DRIVER_FIRST_NAMES,
  DRIVER_LAST_NAMES,
  ECONOMY,
  SEASON_MULTIPLIERS,
} from '../data/economy';
import { TRAILER_MODEL_MAP } from '../data/fleet';
import { nextRandom, pickOne, randomInt } from './rng';
import { findRoute } from './routing';
import { estimateMaxDeliveryHours } from './actions';
import type {
  ContractOffer,
  DriverCandidate,
  DriverCert,
  GameState,
  ManagerBonusType,
  ManagerCandidate,
  MechanicCandidate,
  SpotJob,
} from './types';

export const MANAGER_BONUS_LABELS: Record<ManagerBonusType, string> = {
  fuel_saver: 'Yakıt Tasarrufu',
  freight_boost: 'Navlun Primi',
  maint_saver: 'Bakım İndirimi',
  fast_loading: 'Hızlı Yükleme',
};

export const CERT_REQUIRED_LEVEL: Record<DriverCert, number> = {
  eco: 1,
  reefer: 2,
  adr: 3,
  heavy: 4,
};

export function xpForNextDriverLevel(level: number): number {
  return Math.max(100, level * 150);
}

export function xpForNextManagerLevel(level: number): number {
  return Math.max(150, level * 200);
}

function nextId(state: GameState, prefix: string): string {
  state.nextEntitySeq += 1;
  return `${prefix}_${state.nextEntitySeq}`;
}

const TURKEY_AVG_GDP_TL = 503076;

function cityMarketWeight(c: { gdpPerCapitaTL?: number; economyWeight: number; isPort?: boolean; isBorder?: boolean }): number {
  const base = c.gdpPerCapitaTL ? c.gdpPerCapitaTL / TURKEY_AVG_GDP_TL : c.economyWeight / 3;
  const nonlinear = Math.pow(Math.max(0.2, base), 2.35);
  const hubBoost = c.isPort || c.isBorder ? 1.45 : 1.0;
  return Math.max(0.05, nonlinear * hubBoost);
}

function cityDestinationWeight(c: { gdpPerCapitaTL?: number; economyWeight: number; isPort?: boolean; isBorder?: boolean }): number {
  const base = c.gdpPerCapitaTL ? c.gdpPerCapitaTL / TURKEY_AVG_GDP_TL : c.economyWeight / 3;
  const hubBoost = c.isPort || c.isBorder ? 1.15 : 1.0;
  return Math.max(0.3, base * hubBoost);
}

/**
 * Şoför deneyimi (seviye + tamamlanan iş) ve şirket/kişisel itibara göre
 * şehirlerde üretilen iş ilanı kapasitesi çarpanını döndürür.
 */
export function computeOpportunityMultiplier(state: GameState): number {
  const drivers = Object.values(state.drivers);
  const player = state.drivers['player'];
  if (!state.companyName) {
    const expPoints = ((player?.level ?? 1) - 1) * 0.08 + Math.min(0.32, (player?.completedJobs ?? 0) * 0.015);
    const repBonus = Math.min(0.28, state.reputation * 0.007);
    return 1 + Math.min(0.6, expPoints + repBonus);
  }
  const avgLevel = drivers.reduce((sum, d) => sum + d.level, 0) / Math.max(1, drivers.length);
  const repBonus = Math.min(0.85, state.reputation * 0.0085);
  const teamExpBonus = Math.min(0.35, Math.max(0, avgLevel - 1) * 0.07);
  return 1 + Math.min(1.2, repBonus + teamExpBonus);
}

function pickWeightedCity(state: GameState, excludeId?: string, forDestination = false) {
  const weightFn = forDestination ? cityDestinationWeight : cityMarketWeight;
  let totalWeight = 0;
  for (const c of CITIES) {
    if (c.id !== excludeId && !c.isJunction) totalWeight += weightFn(c);
  }
  let roll = nextRandom(state) * totalWeight;
  for (const c of CITIES) {
    if (c.id === excludeId || c.isJunction) continue;
    roll -= weightFn(c);
    if (roll <= 0) return c;
  }
  return CITIES.find((c) => !c.isJunction) ?? CITIES[0];
}

export function generateSpotJob(state: GameState, forcedOriginCityId?: string): SpotJob | null {
  const origin = forcedOriginCityId ? CITY_MAP[forcedOriginCityId] : pickWeightedCity(state);
  if (!origin) return null;

  const dest = pickWeightedCity(state, origin.id, true);
  const route = findRoute(origin.id, dest.id);
  if (!route || route.totalDistanceKm < 80) return null;

  const trailerType = pickOne(state, origin.specialties);
  const trailerDef = TRAILER_MODEL_MAP[trailerType];
  const seasonMul = SEASON_MULTIPLIERS[state.calendar.season];

  const isBorderGate = Boolean(origin.isBorder || dest.isBorder);
  const isBorderCargo = isBorderGate && nextRandom(state) < 0.55;

  let demandFactor = 0.92 + nextRandom(state) * 0.2;
  if (trailerType === 'reefer') demandFactor *= seasonMul.reeferDemand;
  if (trailerType === 'tipper') demandFactor *= seasonMul.tipperDemand;
  if (isBorderCargo) demandFactor *= ECONOMY.borderCargoMultiplier;

  const grossReward = Math.round(
    route.totalDistanceKm * ECONOMY.baseRatePerKm * trailerDef.rateMultiplier * demandFactor
  );
  const tractorOnlyReward = Math.round(grossReward * ECONOMY.tractorOnlyCommissionRate);
  const freelancerReward = Math.round(grossReward * ECONOMY.freelancerCommissionRate);

  const cargoPool = isBorderCargo ? BORDER_CARGO_NAMES[trailerType] : CARGO_NAMES[trailerType];

  const job: SpotJob = {
    id: nextId(state, 'job'),
    originCityId: origin.id,
    destCityId: dest.id,
    cargoName: pickOne(state, cargoPool),
    trailerType,
    distanceKm: route.totalDistanceKm,
    grossReward,
    tractorOnlyReward,
    freelancerReward,
    expiresAtHour: state.calendar.totalHours + ECONOMY.jobExpiryHours,
    maxDeliveryHours: estimateMaxDeliveryHours(route.totalDistanceKm, trailerType, isBorderCargo),
    isBorderCargo: isBorderCargo || undefined,
  };

  state.marketJobs[job.id] = job;
  return job;
}

export function generateContractOffer(state: GameState): ContractOffer | null {
  const majorCities = CITIES.filter((c) => c.economyWeight >= 3);
  const origin = pickOne(state, majorCities);
  const dest = pickWeightedCity(state, origin.id);
  const route = findRoute(origin.id, dest.id);
  if (!route || route.totalDistanceKm < 140) return null;

  const trailerType = pickOne(state, origin.specialties);
  const trailerDef = TRAILER_MODEL_MAP[trailerType];
  const requiredTrips = randomInt(state, 3, 6);
  // Kontratlar spot işten ~%16 daha kârlı + tamamlanma bonusu
  const rewardPerTrip = Math.round(
    route.totalDistanceKm * ECONOMY.baseRatePerKm * trailerDef.rateMultiplier * 1.16
  );
  const completionBonus = Math.round(rewardPerTrip * requiredTrips * 0.18);
  const penaltyFee = Math.round(rewardPerTrip * 1.2);
  const durationDays = Math.max(18, requiredTrips * 6 + 6);

  const offer: ContractOffer = {
    id: nextId(state, 'cfr'),
    clientName: pickOne(state, CONTRACT_CLIENTS),
    originCityId: origin.id,
    destCityId: dest.id,
    cargoName: pickOne(state, CARGO_NAMES[trailerType]),
    trailerType,
    distanceKm: route.totalDistanceKm,
    requiredTrips,
    rewardPerTrip,
    completionBonus,
    penaltyFee,
    durationDays,
    minReputation: trailerType === 'tanker' || trailerType === 'lowbed' ? 12 : 0,
    expiresAtHour: state.calendar.totalHours + 24 * 7,
  };

  state.contractOffers[offer.id] = offer;
  return offer;
}

export function pickFullPersonName(state: GameState): string {
  return `${pickOne(state, DRIVER_FIRST_NAMES)} ${pickOne(state, DRIVER_LAST_NAMES)}`;
}

export function refreshDriverMarket(state: GameState): void {
  const cities = CITIES.filter((c) => !c.isJunction);
  const tiers: Array<{ minLvl: number; maxLvl: number; salaryBase: number; hireBase: number; certs: DriverCert[][] }> = [
    { minLvl: 1, maxLvl: 1, salaryBase: 34000, hireBase: 0, certs: [[], ['eco']] },
    { minLvl: 1, maxLvl: 2, salaryBase: 38000, hireBase: 10000, certs: [['eco'], ['reefer']] },
    { minLvl: 2, maxLvl: 3, salaryBase: 45000, hireBase: 28000, certs: [['eco', 'reefer'], ['reefer', 'adr']] },
    { minLvl: 3, maxLvl: 4, salaryBase: 52000, hireBase: 45000, certs: [['eco', 'adr'], ['reefer', 'adr']] },
    { minLvl: 4, maxLvl: 5, salaryBase: 61000, hireBase: 72000, certs: [['eco', 'reefer', 'adr'], ['eco', 'heavy']] },
    { minLvl: 5, maxLvl: 6, salaryBase: 70000, hireBase: 98000, certs: [['eco', 'reefer', 'adr', 'heavy'], ['adr', 'heavy']] },
  ];

  const list: DriverCandidate[] = [];
  for (const t of tiers) {
    const level = randomInt(state, t.minLvl, t.maxLvl);
    const certs = [...pickOne(state, t.certs)];
    const city = pickOne(state, cities);
    const salaryJitter = randomInt(state, -1500, 2500);
    list.push({
      id: nextId(state, 'dcnd'),
      name: pickFullPersonName(state),
      cityId: city.id,
      level,
      xp: level > 1 ? randomInt(state, 20, 90) : 0,
      certifications: certs,
      monthlySalary: Math.max(30000, t.salaryBase + (level - t.minLvl) * 2500 + salaryJitter),
      hireFee: t.hireBase,
    });
  }
  state.driverMarket = list;
}

export function refreshMechanicMarket(state: GameState): void {
  const list: MechanicCandidate[] = [];
  for (let i = 0; i < 4; i++) {
    const level = i === 0 ? 1 : i === 1 ? randomInt(state, 1, 2) : i === 2 ? randomInt(state, 2, 3) : randomInt(state, 3, 4);
    list.push({
      id: nextId(state, 'mech'),
      name: `${pickFullPersonName(state)} Usta`,
      level,
      skillDiscountPct: 8 + level * 7 + randomInt(state, 0, 3), // %15 - %39 ek indirim
      speedBonusPct: 12 + level * 12 + randomInt(state, 0, 5), // %24 - %65 daha hızlı bakım
      monthlySalary: 34000 + level * 9000 + randomInt(state, 0, 2500),
      hireFee: 25000 + (level - 1) * 22000,
    });
  }
  state.mechanicMarket = list;
}

export function refreshManagerMarket(state: GameState): void {
  const bonusTypes: ManagerBonusType[] = ['fuel_saver', 'freight_boost', 'maint_saver', 'fast_loading'];
  const list: ManagerCandidate[] = [];
  for (let i = 0; i < 4; i++) {
    const level = i === 0 ? 1 : i === 1 ? randomInt(state, 1, 2) : i === 2 ? randomInt(state, 2, 3) : randomInt(state, 3, 4);
    const bonusType = bonusTypes[(i + randomInt(state, 0, 3)) % bonusTypes.length];
    const bonusPct = 3 + level * 2 + randomInt(state, 0, 2);
    list.push({
      id: nextId(state, 'mcnd'),
      name: pickOne(state, MANAGER_NAMES),
      level,
      bonusType,
      bonusPct,
      monthlySalary: 32000 + level * 7500 + randomInt(state, 0, 3000),
      hireFee: level === 1 ? 35000 : 35000 + (level - 1) * 24000,
    });
  }
  state.managerMarket = list;
}

export function refreshMarket(state: GameState): void {
  const now = state.calendar.totalHours;
  for (const [id, job] of Object.entries(state.marketJobs)) {
    if (job.expiresAtHour <= now) {
      delete state.marketJobs[id];
    }
  }

  for (const [id, offer] of Object.entries(state.contractOffers)) {
    if (offer.expiresAtHour <= now) {
      delete state.contractOffers[id];
    }
  }

  // v1.5.0: TÜİK 2024 GSYH + şoför deneyimi + şirket itibarına göre dinamik iş ilanı havuzu
  const oppMul = computeOpportunityMultiplier(state);
  const countsByCity: Record<string, number> = {};
  for (const j of Object.values(state.marketJobs)) {
    countsByCity[j.originCityId] = (countsByCity[j.originCityId] ?? 0) + 1;
  }

  const playerCityId = state.drivers['player']?.cityId;
  for (const city of CITIES) {
    if (city.isJunction) continue;
    const gdpRatio = city.gdpPerCapitaTL ? city.gdpPerCapitaTL / TURKEY_AVG_GDP_TL : city.economyWeight / 3;
    const isMajorHub = gdpRatio >= 0.92 || Boolean(city.isPort) || Boolean(city.isBorder);
    let target = 0;
    if (city.id === playerCityId && !state.companyName) {
      target = 2;
    } else if (isMajorHub) {
      const hubAdd = city.isPort || city.isBorder ? 0.4 : 0;
      target = Math.max(1, Math.round((gdpRatio * 1.8 + hubAdd) * Math.min(1.35, oppMul)));
    } else if (gdpRatio >= 0.72 && nextRandom(state) < 0.22) {
      target = 1;
    } else if (nextRandom(state) < 0.05) {
      target = 1;
    }
    const current = countsByCity[city.id] ?? 0;
    for (let i = current; i < target; i++) {
      if (generateSpotJob(state, city.id)) {
        countsByCity[city.id] = (countsByCity[city.id] ?? 0) + 1;
      }
    }
  }

  const effectiveMaxJobs = Math.round(ECONOMY.maxMarketJobs * Math.min(1.35, oppMul));
  let currentCount = Object.keys(state.marketJobs).length;
  let guard = 0;
  while (currentCount < effectiveMaxJobs && guard < 200) {
    guard += 1;
    if (generateSpotJob(state)) currentCount += 1;
  }

  const effectiveMaxContracts = state.companyName
    ? Math.round(ECONOMY.maxContractOffers * (1 + Math.min(0.6, state.reputation * 0.005)))
    : ECONOMY.maxContractOffers;
  let offerCount = Object.keys(state.contractOffers).length;
  let cGuard = 0;
  while (offerCount < effectiveMaxContracts && cGuard < 20) {
    cGuard += 1;
    if (generateContractOffer(state)) offerCount += 1;
  }

  if (!state.driverMarket || state.driverMarket.length === 0) {
    refreshDriverMarket(state);
  }
  if (!state.managerMarket || state.managerMarket.length === 0) {
    refreshManagerMarket(state);
  }
  if (!state.mechanicMarket || state.mechanicMarket.length === 0) {
    refreshMechanicMarket(state);
  }
}
