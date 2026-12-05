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
  dispatchTractorOnlyJob,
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
  trailerType: TrailerType | null,
  driverCerts: readonly string[]
): string | null {
  let bestCityId: string | null = null;
  let bestDist = Infinity;

  for (const job of Object.values(state.marketJobs)) {
    if (job.originCityId === fromCityId) continue;
    if (trailerType && job.trailerType !== trailerType) continue;
    const reqCert = TRAILER_REQUIRED_CERT[job.trailerType];
    if (reqCert && !driverCerts.includes(reqCert)) continue;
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
  const state = createInitialState(seed, 'career');
  state.autoPauseOnCritical = false;
  const totalHours = years * 12 * 30 * 24;
  const stepHours = 4;
  const usedTruckPrice = TRUCK_MODEL_MAP['anadolu_1840_used'].price;
  const usedTrailerPrice = TRAILER_MODEL_MAP['curtainsider'].usedPrice ?? 750000;

  for (let h = 0; h < totalHours; h += stepHours) {
    const player = state.drivers['player'];

    // İlk 2. el çekici için kredi kullan (yeterli itibar + peşinat birikince)
    if (!state.companyName && Object.keys(state.loans).length === 0 && state.reputation >= 6) {
      const targetDownPayment = strategy === 'loan_aggressive' ? 280000 : 420000;
      if (state.money >= targetDownPayment) {
        takeLoan(state, 'small_business');
      }
    }

    // Şirketi kur ve ilk 2. el çekiciyi al (önce dorsesiz çalış!)
    if (!state.companyName && !player.activeTripId && state.money >= usedTruckPrice + 80000) {
      foundCompany(state, 'Bot Lojistik', player.cityId);
      const trk = buyTruck(state, 'anadolu_1840_used', player.cityId);
      if (trk.createdId) {
        assignDriver(state, trk.createdId, 'player');
      }
    }

    // Serbest şoför dönemi
    if (!state.companyName && !player.activeTripId) {
      const jobsHere = Object.values(state.marketJobs)
        .filter((j) => j.originCityId === player.cityId)
        .sort((a, b) => b.freelancerReward / b.distanceKm - a.freelancerReward / a.distanceKm);
      if (jobsHere.length > 0) startFreelanceJob(state, jobsHere[0].id);
    }

    // Şirket dönemi büyüme kararları
    if ((strategy === 'reasonable' || strategy === 'loan_aggressive') && state.companyName && state.hqCityId) {
      const hq = state.hqCityId;

      // Dorsesiz tır varsa ve para biriktiyse 2. el tenteli dorse al
      const nakedTruck = Object.values(state.trucks).find((t) => !t.trailerId && !t.activeTripId && t.cityId === hq);
      if (nakedTruck && state.money >= usedTrailerPrice + 180000) {
        const trl = buyTrailer(state, 'curtainsider', hq, true);
        if (trl.createdId) attachTrailer(state, nakedTruck.id, trl.createdId);
      }

      if (strategy === 'loan_aggressive' && Object.keys(state.loans).length < 2 && state.creditScore >= 65 && state.reputation >= 20) {
        takeLoan(state, 'fleet_expansion');
      }

      if (getBranchTruckCount(state, hq) >= getBranchCapacity(state, hq) && state.branches[hq].garageLevel < 3) {
        upgradeBranchGarage(state, hq);
      }

      const truckCount = Object.keys(state.trucks).length;
      const buyNew = truckCount >= 3;
      const modelId = buyNew ? 'toros_1848' : 'anadolu_1840_used';
      const trailerType: TrailerType = buyNew ? 'reefer' : 'curtainsider';
      const trlCost = buyNew ? TRAILER_MODEL_MAP[trailerType].price : usedTrailerPrice;
      const expandCost = TRUCK_MODEL_MAP[modelId].price + trlCost + ECONOMY.hiredDriverSignOnFee + 300000;

      if (truckCount < 6 && state.money >= expandCost && getBranchTruckCount(state, hq) < getBranchCapacity(state, hq)) {
        const trk = buyTruck(state, modelId, hq);
        const trl = buyTrailer(state, trailerType, hq, !buyNew);
        const drv = hireDriver(state, hq);
        if (trk.createdId && trl.createdId && drv.createdId) {
          const reqCert = TRAILER_REQUIRED_CERT[trailerType];
          if (reqCert) trainDriver(state, drv.createdId, reqCert);
          attachTrailer(state, trk.createdId, trl.createdId);
          assignDriver(state, trk.createdId, drv.createdId);
        }
      }

      if (Object.keys(state.branches).length < 2 && state.money >= ECONOMY.branchOpenCost + 500000) {
        const candidate = CITIES.find((c) => !state.branches[c.id] && c.economyWeight >= 4);
        if (candidate) openBranch(state, candidate.id);
      }
    }

    if (strategy === 'bad_deadhead' && state.companyName && state.hqCityId) {
      if (Object.keys(state.trucks).length < 2 && state.money >= usedTruckPrice + 100000) {
        const trk = buyTruck(state, 'anadolu_1840_used', state.hqCityId);
        const drv = hireDriver(state, state.hqCityId);
        if (trk.createdId && drv.createdId) assignDriver(state, trk.createdId, drv.createdId);
      }
    }

    // Araçları sefere gönder
    for (const truck of Object.values(state.trucks)) {
      if (truck.activeTripId || !truck.driverId) continue;
      const trailer = truck.trailerId ? state.trailers[truck.trailerId] : null;

      if (strategy === 'bad_deadhead') {
        const farCity = findFarthestMajorCity(truck.cityId);
        if (farCity && h % 20 === 0) {
          dispatchDeadhead(state, truck.id, farCity);
          continue;
        }
      }

      const driver = state.drivers[truck.driverId];
      const matchingJobs = Object.values(state.marketJobs)
        .filter((j) => {
          if (j.originCityId !== truck.cityId) return false;
          if (trailer && j.trailerType !== trailer.type) return false;
          const reqCert = TRAILER_REQUIRED_CERT[j.trailerType];
          return !reqCert || Boolean(driver?.certifications.includes(reqCert));
        })
        .sort((a, b) => b.grossReward / b.distanceKm - a.grossReward / a.distanceKm);

      if (matchingJobs.length > 0) {
        if (trailer) dispatchCargoJob(state, truck.id, matchingJobs[0].id);
        else dispatchTractorOnlyJob(state, truck.id, matchingJobs[0].id);
      } else {
        const nearestCity = findNearestCityWithMatchingJob(state, truck.cityId, trailer?.type ?? null, driver?.certifications ?? []);
        if (nearestCity) dispatchDeadhead(state, truck.id, nearestCity);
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
    state.stats.totalTollCost +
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
  const deadheadOk = maxDeadhead === null ? deadheadRatio >= 40 : deadheadRatio <= maxDeadhead;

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

printReport('Makul Oyuncu — 2. Yıl Sonu (Hedef: Küçük Firma)', runBot('reasonable', 2, 2026), [14, 34], 28);
printReport('Makul Oyuncu — 5. Yıl Sonu (v1.2.0)', runBot('reasonable', 5, 2026), [15, 34], 28);
printReport('Krediyle Hızlı Büyüyen — 5 Yıl (v1.2.0)', runBot('loan_aggressive', 5, 2026), [14, 34], 30);
printReport('Kötü Planlayıcı — 5 Yıl (v1.2.0)', runBot('bad_deadhead', 5, 2026), [-1000, 10], null);
