import { CITIES } from '../src/data/cities';
import { ECONOMY, TRAILER_REQUIRED_CERT } from '../src/data/economy';
import { TRAILER_MODEL_MAP, TRUCK_MODEL_MAP } from '../src/data/fleet';
import {
  assignDriver,
  attachTrailer,
  buyTrailer,
  buyTruck,
  dispatchCargoJob,
  dispatchDeadhead,
  foundCompany,
  getBranchCapacity,
  getBranchTruckCount,
  hireDriver,
  openBranch,
  startFreelanceJob,
  takeLoan,
  trainDriver,
  upgradeBranchGarage,
} from '../src/sim/actions';
import { createInitialState, stepSimulation } from '../src/sim/engine';
import { findRoute } from '../src/sim/routing';
import type { GameState, TrailerType } from '../src/sim/types';

type BotStrategy = 'reasonable' | 'loan_aggressive' | 'bad_deadhead';

function findNearestCityWithMatchingJob(
  state: GameState,
  fromCityId: string,
  trailerType: TrailerType
): string | null {
  let bestCityId: string | null = null;
  let bestDist = Infinity;

  for (const job of Object.values(state.marketJobs)) {
    if (job.trailerType !== trailerType || job.originCityId === fromCityId) continue;
    const route = findRoute(fromCityId, job.originCityId);
    if (route && route.totalDistanceKm < bestDist) {
      bestDist = route.totalDistanceKm;
      bestCityId = job.originCityId;
    }
  }
  return bestCityId;
}

function findFarthestMajorCity(fromCityId: string): string | null {
  let bestCityId: string | null = null;
  let bestDist = -1;
  for (const c of CITIES) {
    if (c.id === fromCityId || c.economyWeight < 4) continue;
    const route = findRoute(fromCityId, c.id);
    if (route && route.totalDistanceKm > bestDist) {
      bestDist = route.totalDistanceKm;
      bestCityId = c.id;
    }
  }
  return bestCityId;
}

function runBot(strategy: BotStrategy, years: number, seed: number): GameState {
  const state = createInitialState(seed);
  state.autoPauseOnCritical = false;
  const totalHours = years * 12 * 30 * 24;
  const stepHours = 4;
  const firstTruckCost = TRUCK_MODEL_MAP['anadolu_1840'].price + TRAILER_MODEL_MAP['curtainsider'].price;

  for (let h = 0; h < totalHours; h += stepHours) {
    const player = state.drivers['player'];

    if (strategy === 'loan_aggressive' && !state.companyName && Object.keys(state.loans).length === 0) {
      takeLoan(state, 'small_business');
    }

    if (!state.companyName && !player.activeTripId && state.money >= firstTruckCost + 15000) {
      foundCompany(state, 'Bot Lojistik', player.cityId);
      const trk = buyTruck(state, 'anadolu_1840', player.cityId);
      const trl = buyTrailer(state, 'curtainsider', player.cityId);
      if (trk.createdId && trl.createdId) {
        attachTrailer(state, trk.createdId, trl.createdId);
        assignDriver(state, trk.createdId, 'player');
      }
    }

    if (!state.companyName && !player.activeTripId) {
      const jobsHere = Object.values(state.marketJobs)
        .filter((j) => j.originCityId === player.cityId)
        .sort((a, b) => b.freelancerReward / b.distanceKm - a.freelancerReward / a.distanceKm);
      if (jobsHere.length > 0) startFreelanceJob(state, jobsHere[0].id);
    }

    if ((strategy === 'reasonable' || strategy === 'loan_aggressive') && state.companyName && state.hqCityId) {
      const hq = state.hqCityId;
      if (strategy === 'loan_aggressive' && Object.keys(state.loans).length < 2 && state.creditScore >= 60) {
        takeLoan(state, 'fleet_expansion');
      }

      if (getBranchTruckCount(state, hq) >= getBranchCapacity(state, hq) && state.branches[hq].garageLevel < 3) {
        upgradeBranchGarage(state, hq);
      }

      const truckCount = Object.keys(state.trucks).length;
      const trailerType: TrailerType = truckCount % 2 === 0 ? 'curtainsider' : 'reefer';
      const expandCost =
        TRUCK_MODEL_MAP['toros_1848'].price +
        TRAILER_MODEL_MAP[trailerType].price +
        ECONOMY.hiredDriverSignOnFee +
        75000;

      if (truckCount < 6 && state.money >= expandCost && getBranchTruckCount(state, hq) < getBranchCapacity(state, hq)) {
        const trk = buyTruck(state, 'toros_1848', hq);
        const trl = buyTrailer(state, trailerType, hq);
        const drv = hireDriver(state, hq);
        if (trk.createdId && trl.createdId && drv.createdId) {
          const reqCert = TRAILER_REQUIRED_CERT[trailerType];
          if (reqCert) trainDriver(state, drv.createdId, reqCert);
          attachTrailer(state, trk.createdId, trl.createdId);
          assignDriver(state, trk.createdId, drv.createdId);
        }
      }

      if (Object.keys(state.branches).length < 2 && state.money >= ECONOMY.branchOpenCost + 180000) {
        const candidate = CITIES.find((c) => !state.branches[c.id] && c.economyWeight >= 4);
        if (candidate) openBranch(state, candidate.id);
      }
    }

    if (strategy === 'bad_deadhead' && state.companyName && state.hqCityId) {
      if (Object.keys(state.loans).length === 0) {
        takeLoan(state, 'small_business');
      }
      if (Object.keys(state.trucks).length < 2 && state.money >= 160000) {
        const trk = buyTruck(state, 'anadolu_1840', state.hqCityId);
        const trl = buyTrailer(state, 'curtainsider', state.hqCityId);
        const drv = hireDriver(state, state.hqCityId);
        if (trk.createdId && trl.createdId && drv.createdId) {
          attachTrailer(state, trk.createdId, trl.createdId);
          assignDriver(state, trk.createdId, drv.createdId);
        }
      }
    }

    for (const truck of Object.values(state.trucks)) {
      if (truck.activeTripId || !truck.driverId || !truck.trailerId) continue;
      const trailer = state.trailers[truck.trailerId];
      if (!trailer) continue;

      if (strategy === 'bad_deadhead') {
        const farCity = findFarthestMajorCity(truck.cityId);
        if (farCity && h % 20 === 0) {
          dispatchDeadhead(state, truck.id, farCity);
          continue;
        }
      }

      const matchingJobs = Object.values(state.marketJobs)
        .filter((j) => j.originCityId === truck.cityId && j.trailerType === trailer.type)
        .sort((a, b) => b.grossReward / b.distanceKm - a.grossReward / a.distanceKm);

      if (matchingJobs.length > 0) {
        dispatchCargoJob(state, truck.id, matchingJobs[0].id);
      } else {
        const nearestCity = findNearestCityWithMatchingJob(state, truck.cityId, trailer.type);
        if (nearestCity) {
          dispatchDeadhead(state, truck.id, nearestCity);
        }
      }
    }

    stepSimulation(state, stepHours);
  }

  return state;
}

function printReport(
  label: string,
  state: GameState,
  targetMargin: [number, number],
  maxDeadhead: number | null
): void {
  const totalCost =
    state.stats.totalFuelCost +
    state.stats.totalSalaryCost +
    state.stats.totalUpkeepCost +
    state.stats.totalLoanInterestPaid;
  const margin =
    state.stats.totalRevenue > 0
      ? ((state.stats.totalRevenue - totalCost) / state.stats.totalRevenue) * 100
      : 0;
  const deadheadRatio =
    state.stats.totalCargoKm + state.stats.totalDeadheadKm > 0
      ? (state.stats.totalDeadheadKm / (state.stats.totalCargoKm + state.stats.totalDeadheadKm)) * 100
      : 0;

  const marginOk = margin >= targetMargin[0] && margin <= targetMargin[1];
  const deadheadOk = maxDeadhead === null ? deadheadRatio >= 45 : deadheadRatio <= maxDeadhead;

  console.log(`\n=== ${label} ===`);
  console.log(
    `Kariyer       : ${state.careerStage} | Filo: ${Object.keys(state.trucks).length} tır | Şube: ${Object.keys(state.branches).length} | Kredi Notu: ${state.creditScore} | Mazot: ${state.fuelPricePerLiter}₺`
  );
  console.log(
    `Nakit         : ${Math.round(state.money).toLocaleString('tr-TR')} ₺ | Aktif Kredi: ${Object.keys(state.loans).length}`
  );
  console.log(
    `Tamamlanan İş : ${state.stats.completedJobs} | Net Marj: %${margin.toFixed(1)} ${marginOk ? '✅' : '⚠️'} | Boş Dönüş: %${deadheadRatio.toFixed(1)} ${deadheadOk ? '✅' : '⚠️'}`
  );
}

printReport('Makul Oyuncu (5 Yıl - M5)', runBot('reasonable', 5, 2026), [18, 38], 30);
printReport('Krediyle Hızlı Büyüyen (5 Yıl - M5)', runBot('loan_aggressive', 5, 2026), [15, 38], 32);
printReport('Kötü Planlayıcı / Aşırı Boş Dönüş (5 Yıl - M5)', runBot('bad_deadhead', 5, 2026), [-1000, 12], null);
