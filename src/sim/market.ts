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

function pickWeightedCity(state: GameState, excludeId?: string) {
  let totalWeight = 0;
  for (const c of CITIES) {
    if (c.id !== excludeId && !c.isJunction) totalWeight += c.economyWeight;
  }
  let roll = nextRandom(state) * totalWeight;
  for (const c of CITIES) {
    if (c.id === excludeId || c.isJunction) continue;
    roll -= c.economyWeight;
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

  // v1.4.0: 81 il için dengelenmiş ilan havuzu (büyük metropollerde daha fazla iş)
  const targetByWeight: Record<number, number> = { 5: 10, 4: 7, 3: 5, 2: 3, 1: 2 };
  const countsByCity: Record<string, number> = {};
  for (const j of Object.values(state.marketJobs)) {
    countsByCity[j.originCityId] = (countsByCity[j.originCityId] ?? 0) + 1;
  }

  for (const city of CITIES) {
    if (city.isJunction) continue;
    const target = targetByWeight[city.economyWeight] ?? 4;
    const current = countsByCity[city.id] ?? 0;
    for (let i = current; i < target; i++) {
      if (generateSpotJob(state, city.id)) {
        countsByCity[city.id] = (countsByCity[city.id] ?? 0) + 1;
      }
    }
  }

  let currentCount = Object.keys(state.marketJobs).length;
  let guard = 0;
  while (currentCount < ECONOMY.maxMarketJobs && guard < 200) {
    guard += 1;
    if (generateSpotJob(state)) currentCount += 1;
  }

  let offerCount = Object.keys(state.contractOffers).length;
  let cGuard = 0;
  while (offerCount < ECONOMY.maxContractOffers && cGuard < 20) {
    cGuard += 1;
    if (generateContractOffer(state)) offerCount += 1;
  }
}
