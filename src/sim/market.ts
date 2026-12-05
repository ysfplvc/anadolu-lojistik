import { CITIES, CITY_MAP } from '../data/cities';
import { CARGO_NAMES, CONTRACT_CLIENTS, ECONOMY, SEASON_MULTIPLIERS } from '../data/economy';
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
    if (c.id !== excludeId) totalWeight += c.economyWeight;
  }
  let roll = nextRandom(state) * totalWeight;
  for (const c of CITIES) {
    if (c.id === excludeId) continue;
    roll -= c.economyWeight;
    if (roll <= 0) return c;
  }
  return CITIES[0];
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

  let demandFactor = 0.92 + nextRandom(state) * 0.2;
  if (trailerType === 'reefer') demandFactor *= seasonMul.reeferDemand;
  if (trailerType === 'tipper') demandFactor *= seasonMul.tipperDemand;

  const grossReward = Math.round(
    route.totalDistanceKm * ECONOMY.baseRatePerKm * trailerDef.rateMultiplier * demandFactor
  );
  const tractorOnlyReward = Math.round(grossReward * ECONOMY.tractorOnlyCommissionRate);
  const freelancerReward = Math.round(grossReward * ECONOMY.freelancerCommissionRate);

  const job: SpotJob = {
    id: nextId(state, 'job'),
    originCityId: origin.id,
    destCityId: dest.id,
    cargoName: pickOne(state, CARGO_NAMES[trailerType]),
    trailerType,
    distanceKm: route.totalDistanceKm,
    grossReward,
    tractorOnlyReward,
    freelancerReward,
    expiresAtHour: state.calendar.totalHours + ECONOMY.jobExpiryHours,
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

  const activeCities = new Set<string>();
  for (const d of Object.values(state.drivers)) {
    if (!d.activeTripId) activeCities.add(d.cityId);
  }
  for (const t of Object.values(state.trucks)) {
    if (!t.activeTripId) activeCities.add(t.cityId);
  }

  for (const cityId of activeCities) {
    const countHere = Object.values(state.marketJobs).filter((j) => j.originCityId === cityId).length;
    for (let i = countHere; i < 7; i++) {
      generateSpotJob(state, cityId);
    }
  }

  let currentCount = Object.keys(state.marketJobs).length;
  let guard = 0;
  while (currentCount < ECONOMY.maxMarketJobs && guard < 300) {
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
