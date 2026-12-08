import { CITIES, CITY_MAP } from '../data/cities';
import { BORDER_CARGO_NAMES, CARGO_NAMES, CONTRACT_CLIENTS, ECONOMY, SEASON_MULTIPLIERS } from '../data/economy';
import { TRAILER_MODEL_MAP } from '../data/fleet';
import { nextRandom, pickOne, randomInt } from './rng';
import { findRoute } from './routing';
import type { ContractOffer, GameState, SpotJob } from './types';

function nextId(state: GameState, prefix: string): string {
  state.nextEntitySeq += 1;
  return `${prefix}_${state.nextEntitySeq}`;
}

const TURKEY_AVG_GDP_TL = 503076;

function cityMarketWeight(c: { gdpPerCapitaTL?: number; economyWeight: number; isPort?: boolean; isBorder?: boolean }): number {
  const base = c.gdpPerCapitaTL ? c.gdpPerCapitaTL / TURKEY_AVG_GDP_TL : c.economyWeight / 3;
  const hubBoost = c.isPort || c.isBorder ? 1.1 : 1.0;
  return Math.max(0.25, base * hubBoost);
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

function pickWeightedCity(state: GameState, excludeId?: string) {
  let totalWeight = 0;
  for (const c of CITIES) {
    if (c.id !== excludeId && !c.isJunction) totalWeight += cityMarketWeight(c);
  }
  let roll = nextRandom(state) * totalWeight;
  for (const c of CITIES) {
    if (c.id === excludeId || c.isJunction) continue;
    roll -= cityMarketWeight(c);
    if (roll <= 0) return c;
  }
  return CITIES.find((c) => !c.isJunction) ?? CITIES[0];
}

export function generateSpotJob(state: GameState, forcedOriginCityId?: string): SpotJob | null {
  const origin = forcedOriginCityId ? CITY_MAP[forcedOriginCityId] : pickWeightedCity(state);
  if (!origin) return null;

  const dest = pickWeightedCity(state, origin.id);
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

  for (const city of CITIES) {
    if (city.isJunction) continue;
    const gdpRatio = city.gdpPerCapitaTL ? city.gdpPerCapitaTL / TURKEY_AVG_GDP_TL : city.economyWeight / 3;
    const hubAdd = city.isPort || city.isBorder ? 0.5 : 0;
    const baseTarget = Math.max(1, Math.round(gdpRatio * 4.5 + hubAdd));
    const target = Math.max(1, Math.round(baseTarget * oppMul));
    const current = countsByCity[city.id] ?? 0;
    for (let i = current; i < target; i++) {
      if (generateSpotJob(state, city.id)) {
        countsByCity[city.id] = (countsByCity[city.id] ?? 0) + 1;
      }
    }
  }

  const effectiveMaxJobs = Math.round(ECONOMY.maxMarketJobs * Math.min(1.6, oppMul));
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
}
