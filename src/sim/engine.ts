import { CITY_MAP } from '../data/cities';
import { INITIAL_RIVALS } from '../data/competition';
import { ECONOMY, GARAGE_LEVELS, INSURANCE_TIER_MAP, SEASON_MULTIPLIERS, TRAILER_REQUIRED_CERT } from '../data/economy';
import { TRUCK_MODEL_MAP } from '../data/fleet';
import { findRoadBetween, ROADS } from '../data/roads';
import {
  canDriverTakeTripHours,
  dispatchCargoJob,
  dispatchContractTrip,
  dispatchDeadhead,
  dispatchTenderTrip,
  dispatchTractorOnlyJob,
  getCalendarWeekKey,
  repairTrailer,
  repairTruck,
  syncDriverWeeklyReset,
} from './actions';
import { evaluateAchievements } from './achievements';
import { computeLiveAlerts, pushNotification } from './analytics';
import { computeSegmentPhysics, findRoute } from './routing';
import { refreshMarket, xpForNextDriverLevel, xpForNextManagerLevel } from './market';
import { nextRandom, pickOne } from './rng';
import type { ActiveTrip, GameMode, GameState, Season } from './types';

export function monthToSeason(month: number): Season {
  if (month >= 3 && month <= 5) return 'spring';
  if (month >= 6 && month <= 8) return 'summer';
  if (month >= 9 && month <= 11) return 'autumn';
  return 'winter';
}

export function daysInMonth(year: number, month: number): number {
  return new Date(year, month, 0).getDate();
}

export function createInitialState(seed = 2026, mode: GameMode = 'career'): GameState {
  const now = new Date();
  const startYear = now.getFullYear();
  const startMonth = now.getMonth() + 1;
  const startDay = now.getDate();

  const state: GameState = {
    saveVersion: 8,
    gameMode: mode,
    seed,
    rngState: seed,
    nextEntitySeq: 0,
    speed: 1,
    calendar: {
      year: startYear,
      month: startMonth,
      day: startDay,
      hour: 8,
      totalHours: 0,
      season: monthToSeason(startMonth),
    },
    careerStage: 'freelancer',
    companyName: null,
    hqCityId: null,
    money:
      mode === 'test'
        ? ECONOMY.testModeStartingMoney
        : mode === 'easy'
          ? ECONOMY.easyModeStartingMoney
          : ECONOMY.startingMoney,
    reputation: mode === 'test' ? ECONOMY.testModeStartingReputation : 0,
    creditScore: ECONOMY.startingCreditScore,
    fuelPricePerLiter: ECONOMY.baseFuelPricePerLiter,
    fuelTrend: 'stable',
    currentMonthRevenue: 0,
    currentMonthExpenses: 0,
    history: [],
    notifications: [],
    autoPauseOnCritical: true,
    autoSaveEnabled: true,
    autoSaveFrequency: 'weekly',
    maintenancePreference: 'auto_drop_city',
    insuranceTier: 'standard',
    nextTruckNumber: 1,
    nextTrailerNumber: 1,
    lastCriticalAlertIds: [],
    roadEvents: {},
    contractOffers: {},
    activeContracts: {},
    activeTenders: {},
    completedTenderTemplateIds: [],
    rivals: INITIAL_RIVALS.map((r) => ({ ...r })),
    playerMarketScore: 10,
    unlockedAchievements: [],
    onboardingDismissed: false,
    branches: {},
    trucks: {},
    trailers: {},
    drivers: {
      player: {
        id: 'player',
        name: 'Kurucu Şoför',
        cityId: ECONOMY.startingCityId,
        assignedTruckId: null,
        activeTripId: null,
        monthlySalary: 0,
        level: 1,
        completedJobs: 0,
        isPlayer: true,
        driveHoursSinceRest: 0,
        restHoursRemaining: 0,
        certifications: ['reefer'],
      },
    },
    loans: {},
    marketJobs: {},
    activeTrips: {},
    stats: {
      totalRevenue: 0,
      totalFuelCost: 0,
      totalSalaryCost: 0,
      totalUpkeepCost: 0,
      totalTollCost: 0,
      totalLoanInterestPaid: 0,
      totalDeadheadKm: 0,
      totalCargoKm: 0,
      completedJobs: 0,
      completedContracts: 0,
      completedTenders: 0,
    },
  };

  refreshMarket(state);
  pushNotification(
    state,
    'info',
    'Kariyer Başladı',
    'Amasya’da serbest şoför olarak yola çıktın. İlk çekicin için birikim yapmaya başla!'
  );
  return state;
}

/**
 * M5: Haftalık akaryakıt fiyat dalgalanması ve trend belirleme.
 */
function updateFuelMarket(state: GameState): void {
  const roll = nextRandom(state);
  if (roll < 0.25) state.fuelTrend = 'rising';
  else if (roll > 0.75) state.fuelTrend = 'falling';
  else state.fuelTrend = 'stable';

  let delta = (nextRandom(state) - 0.5) * 2.2;
  if (state.fuelTrend === 'rising') delta += 1.4;
  if (state.fuelTrend === 'falling') delta -= 1.4;

  // Ortalama etrafına hafif geri çekilme (mean reversion)
  delta += (ECONOMY.baseFuelPricePerLiter - state.fuelPricePerLiter) * 0.12;

  const nextPrice = Math.max(
    ECONOMY.minFuelPricePerLiter,
    Math.min(ECONOMY.maxFuelPricePerLiter, state.fuelPricePerLiter + delta)
  );
  state.fuelPricePerLiter = Number(nextPrice.toFixed(1));
}

/**
 * M5: Kış geçitleri (Bolu, Zigana, Pozantı, Sertavul) için ön uyarılı hava olayları.
 */
function updateRoadEvents(state: GameState): void {
  if (state.gameMode === 'easy') return;
  const now = state.calendar.totalHours;

  // Mevcut olayların aşamasını ilerlet veya süresi dolanı kaldır
  for (const [id, ev] of Object.entries(state.roadEvents)) {
    if (now >= ev.expiresAtHour) {
      delete state.roadEvents[id];
      continue;
    }
    if (ev.status === 'warning' && now >= ev.startsAtHour) {
      const severe = nextRandom(state) < 0.42;
      ev.status = severe ? 'closed' : 'slow';
      ev.speedFactor = severe ? 0 : 0.5;
      pushNotification(
        state,
        'warning',
        severe ? `${ev.passName} Kapandı!` : `${ev.passName} Kar/Tipi`,
        severe
          ? `${ev.passName} yoğun tipi nedeniyle trafiğe kapandı. Yeni seferler alternatif rotaya yönlendirilecek.`
          : `${ev.passName} geçişinde kar yağışı nedeniyle hız %50 düştü.`
      );
    }
  }

  // Kışın yüksek, sonbahar/ilkbahar geçişinde düşük olasılıkla yeni geçit uyarısı üret
  const passRoads = ROADS.filter((r) => Boolean(r.isPass || r.passName));
  const chance =
    state.calendar.season === 'winter'
      ? 0.28
      : state.calendar.season === 'autumn'
        ? 0.06
        : 0.02;

  if (passRoads.length > 0 && Object.keys(state.roadEvents).length < 2 && nextRandom(state) < chance) {
    const road = pickOne(state, passRoads);
    const passLabel = road.passName ?? `${CITY_MAP[road.from]?.name ?? road.from}–${CITY_MAP[road.to]?.name ?? road.to} Geçidi`;
    const alreadyActive = Object.values(state.roadEvents).some((e) => e.roadId === road.id);
    if (!alreadyActive) {
      state.nextEntitySeq += 1;
      const id = `rev_${state.nextEntitySeq}`;
      state.roadEvents[id] = {
        id,
        roadId: road.id,
        passName: passLabel,
        status: 'warning',
        speedFactor: 1.0,
        startsAtHour: now + 24,
        expiresAtHour: now + 24 + 48,
      };
      pushNotification(
        state,
        'info',
        `Hava Uyarısı: ${passLabel}`,
        `Meteoroloji 24 saat içinde ${passLabel} geçidinde yoğun kar bekliyor.`
      );
    }
  }
}

export function getTripSegmentState(
  state: GameState,
  trip: ActiveTrip
): { speedKmh: number; fuelMultiplier: number; tollPerKm: number } {
  const seasonSpeed = SEASON_MULTIPLIERS[state.calendar.season].speed;
  if (trip.kind === 'driver_transfer') {
    return { speedKmh: ECONOMY.driverTransferSpeedKmh, fuelMultiplier: 1, tollPerKm: 0 };
  }
  const truck = trip.truckId ? state.trucks[trip.truckId] : null;
  const truckModel = truck ? TRUCK_MODEL_MAP[truck.modelId] : null;
  const truckMaxSpeed = truckModel ? 84 * truckModel.speedBonus : 82;
  const truckHp = truckModel?.hp ?? 440;

  const path = trip.pathCityIds;
  let rem = trip.traveledKm;
  for (let i = 0; i < path.length - 1; i++) {
    const fromId = path[i];
    const toId = path[i + 1];
    const road = findRoadBetween(fromId, toId);
    const segKm = road?.distanceKm ?? 150;
    if (rem <= segKm || i === path.length - 2) {
      if (!road) {
        return { speedKmh: Math.round(70 * seasonSpeed), fuelMultiplier: 1, tollPerKm: 0 };
      }
      const phys = computeSegmentPhysics(road, fromId, toId, truckMaxSpeed, truckHp, state.gameMode === 'realistic');
      const ev = Object.values(state.roadEvents).find((e) => e.roadId === road.id);
      let eventFactor = 1.0;
      if (ev && ev.status !== 'warning') {
        eventFactor = ev.status === 'closed' ? 0.18 : ev.speedFactor;
      }
      return {
        speedKmh: Math.max(12, phys.speedKmh * seasonSpeed * eventFactor),
        fuelMultiplier: phys.fuelMultiplier,
        tollPerKm: phys.tollPerKm,
      };
    }
    rem -= segKm;
  }
  return { speedKmh: Math.round(trip.avgSpeedKmh), fuelMultiplier: 1, tollPerKm: trip.tollCostPerKm };
}

function checkContracts(state: GameState): void {
  const now = state.calendar.totalHours;
  for (const [id, cnt] of Object.entries(state.activeContracts)) {
    if (cnt.completedTrips >= cnt.requiredTrips) {
      state.money += cnt.completionBonus;
      state.stats.totalRevenue += cnt.completionBonus;
      state.currentMonthRevenue += cnt.completionBonus;
      state.stats.completedContracts += 1;
      state.reputation += 8;
      delete state.activeContracts[id];
      pushNotification(
        state,
        'info',
        'Kontrat Tamamlandı!',
        `${cnt.clientName} kontratı bitti. +${cnt.completionBonus.toLocaleString('tr-TR')} ₺ prim ve +8 itibar kazandın.`
      );
    } else if (now >= cnt.deadlineTotalHours) {
      state.money -= cnt.penaltyFee;
      state.stats.totalUpkeepCost += cnt.penaltyFee;
      state.currentMonthExpenses += cnt.penaltyFee;
      state.reputation = Math.max(0, state.reputation - 6);
      delete state.activeContracts[id];
      pushNotification(
        state,
        'critical',
        'Kontrat İhlali Cezası!',
        `${cnt.clientName} kontratı zamanında tamamlanamadı (${cnt.completedTrips}/${cnt.requiredTrips}). ${cnt.penaltyFee.toLocaleString('tr-TR')} ₺ ceza kesildi ve itibarın düştü.`
      );
    }
  }
}


function checkTenders(state: GameState): void {
  const now = state.calendar.totalHours;
  for (const [id, tnd] of Object.entries(state.activeTenders)) {
    if (tnd.completedTrips >= tnd.requiredTrips) {
      state.money += tnd.completionBonus;
      state.stats.totalRevenue += tnd.completionBonus;
      state.currentMonthRevenue += tnd.completionBonus;
      state.stats.completedTenders += 1;
      state.reputation += 15;
      state.playerMarketScore += tnd.marketShareBoost;
      if (!state.completedTenderTemplateIds.includes(tnd.templateId)) {
        state.completedTenderTemplateIds.push(tnd.templateId);
      }
      delete state.activeTenders[id];
      pushNotification(
        state,
        'info',
        'Büyük İhale Tamamlandı!',
        `${tnd.title} başarıyla bitti! +${tnd.completionBonus.toLocaleString('tr-TR')} ₺ prim, +15 itibar ve büyük pazar payı artışı kazandın.`
      );
    } else if (now >= tnd.deadlineTotalHours) {
      state.money -= tnd.penaltyFee;
      state.stats.totalUpkeepCost += tnd.penaltyFee;
      state.currentMonthExpenses += tnd.penaltyFee;
      state.reputation = Math.max(0, state.reputation - 12);
      state.playerMarketScore = Math.max(5, state.playerMarketScore - 25);
      delete state.activeTenders[id];
      pushNotification(
        state,
        'critical',
        'Büyük İhale İhlali!',
        `${tnd.title} süresinde bitmedi (${tnd.completedTrips}/${tnd.requiredTrips}). ${tnd.penaltyFee.toLocaleString('tr-TR')} ₺ ceza kesildi ve itibarın düştü.`
      );
    }
  }
}

function updateRivalsMonthly(state: GameState): void {
  // Oyuncu pazar skoru hafif doğal erime yaşar; aktif kalmak gerekir
  state.playerMarketScore = Math.max(5, state.playerMarketScore * 0.97);

  for (const rival of state.rivals) {
    const growth = 0.992 + nextRandom(state) * 0.024; // Aylık -%0.8 ile +%1.6 arası
    rival.score = Math.max(80, Math.round(rival.score * growth));
    rival.monthlyRevenue = Math.round(rival.score * 2900);
    if (nextRandom(state) < 0.08 && rival.truckCount < 35) {
      rival.truckCount += 1;
    }
  }
}

function enforceDriverWeeklyRest(state: GameState, drv: GameState['drivers'][string]): void {
  syncDriverWeeklyReset(state, drv);
  if (state.gameMode !== 'realistic' || drv.activeTripId || (drv.leaveHoursRemaining ?? 0) > 0) return;
  const curWeek = getCalendarWeekKey(state.calendar);

  const weeklyUsed = drv.weeklyDriveHours ?? 0;
  const biweeklyUsed = (drv.prevWeekDriveHours ?? 0) + weeklyUsed;
  const needsRest =
    (drv.consecutiveDriveDays ?? 0) >= ECONOMY.maxConsecutiveDriveDays ||
    weeklyUsed >= ECONOMY.tachographWeeklyMaxHours - 0.5 ||
    biweeklyUsed >= ECONOMY.tachographBiweeklyMaxHours - 0.5;
  if (needsRest) {
    const extraOt = drv.overtimeRestHours ?? 0;
    drv.leaveHoursRemaining = ECONOMY.weeklyRestHours + extraOt;
    drv.weeklyRestTakenWeekKey = curWeek;
    drv.consecutiveDriveDays = 0;
    drv.overtimeRestHours = 0;
    drv.idleHoursInCity = 0;
    pushNotification(
      state,
      'info',
      'Haftalık Tatil Başladı',
      `${drv.name} ${Math.round(drv.leaveHoursRemaining)} saatlik haftalık dinlenme tatiline çıktı.`
    );
  }
}

/**
 * M6: Şube Müdürleri — bağlı şubedeki boş araçları otomatik sefere çıkarır.
 */
export function runBranchManagers(state: GameState): void {
  for (const branch of Object.values(state.branches)) {
    if (!branch.managerId || branch.managerMode === 'paused') continue;

    for (const truck of Object.values(state.trucks)) {
      if (truck.homeBranchCityId !== branch.cityId) continue;
      if (truck.activeTripId || !truck.driverId) continue;

      const driver = state.drivers[truck.driverId];
      if (!driver || driver.activeTripId || driver.restHoursRemaining > 0) continue;
      enforceDriverWeeklyRest(state, driver);
      if ((driver.leaveHoursRemaining ?? 0) > 0) continue;
      if (driver.isPlayer && !branch.managePlayerDriver) continue;

      const trailer = truck.trailerId ? state.trailers[truck.trailerId] : null;
      const maintPref = branch.maintenancePreference ?? state.maintenancePreference ?? 'auto_drop_city';
      const needsRepair = truck.condition < 62 || (trailer && (trailer.condition ?? 100) < 62);
      if (needsRepair) {
        if (maintPref === 'own_workshop') {
          const workshopBranch = Object.values(state.branches).find((b) => b.hasWorkshop);
          if (workshopBranch && truck.cityId !== workshopBranch.cityId) {
            if (dispatchDeadhead(state, truck.id, workshopBranch.cityId, branch.routePreference ?? 'fastest').ok) {
              continue;
            }
          } else {
            if (truck.condition < 62) repairTruck(state, truck.id);
            if (trailer && (trailer.condition ?? 100) < 62) repairTrailer(state, trailer.id);
          }
        } else {
          if (truck.condition < 62) repairTruck(state, truck.id);
          if (trailer && (trailer.condition ?? 100) < 62) repairTrailer(state, trailer.id);
        }
      }
      let dispatched = false;

      // 1. ÖNCELİK: İhale & Kontrat (Önce bulunduğu şehirde, yoksa çıkış şehrine yönlendir!)
      if (branch.managerMode === 'contracts_first' && trailer) {
        // 1a. Bulunduğu şehirdeki aktif Büyük İhale
        for (const tnd of Object.values(state.activeTenders)) {
          if (
            tnd.originCityId === truck.cityId &&
            tnd.trailerType === trailer.type &&
            tnd.completedTrips + tnd.inTransitTrips < tnd.requiredTrips
          ) {
            const reqCert = TRAILER_REQUIRED_CERT[tnd.trailerType];
            if (!reqCert || driver.certifications.includes(reqCert)) {
              if (dispatchTenderTrip(state, truck.id, tnd.id, branch.routePreference ?? 'fastest').ok) {
                dispatched = true;
                break;
              }
            }
          }
        }
        if (dispatched) continue;

        // 1b. Bulunduğu şehirdeki aktif Düzenli Kontrat
        for (const cnt of Object.values(state.activeContracts)) {
          if (
            cnt.originCityId === truck.cityId &&
            cnt.trailerType === trailer.type &&
            cnt.completedTrips + cnt.inTransitTrips < cnt.requiredTrips
          ) {
            const reqCert = TRAILER_REQUIRED_CERT[cnt.trailerType];
            if (!reqCert || driver.certifications.includes(reqCert)) {
              if (dispatchContractTrip(state, truck.id, cnt.id, branch.routePreference ?? 'fastest').ok) {
                dispatched = true;
                break;
              }
            }
          }
        }
        if (dispatched) continue;

        // 1c. Başka şehirde bekleyen uygun İhale veya Kontrat varsa tırı doğrudan oraya yönlendir!
        let targetOriginCityId: string | null = null;
        let bestTargetDist = Infinity;

        for (const tnd of Object.values(state.activeTenders)) {
          if (
            tnd.trailerType === trailer.type &&
            tnd.completedTrips + tnd.inTransitTrips < tnd.requiredTrips &&
            tnd.originCityId !== truck.cityId
          ) {
            const reqCert = TRAILER_REQUIRED_CERT[tnd.trailerType];
            if (reqCert && !driver.certifications.includes(reqCert)) continue;
            const r = findRoute(truck.cityId, tnd.originCityId);
            if (r && r.totalDistanceKm < bestTargetDist) {
              bestTargetDist = r.totalDistanceKm;
              targetOriginCityId = tnd.originCityId;
            }
          }
        }

        if (!targetOriginCityId) {
          for (const cnt of Object.values(state.activeContracts)) {
            if (
              cnt.trailerType === trailer.type &&
              cnt.completedTrips + cnt.inTransitTrips < cnt.requiredTrips &&
              cnt.originCityId !== truck.cityId
            ) {
              const reqCert = TRAILER_REQUIRED_CERT[cnt.trailerType];
              if (reqCert && !driver.certifications.includes(reqCert)) continue;
              const r = findRoute(truck.cityId, cnt.originCityId);
              if (r && r.totalDistanceKm < bestTargetDist) {
                bestTargetDist = r.totalDistanceKm;
                targetOriginCityId = cnt.originCityId;
              }
            }
          }
        }

        if (targetOriginCityId) {
          // Önce tam o hedef şehre giden uygun bir spot yük varsa onu alarak kazançla git
          const backhaul = Object.values(state.marketJobs).find((j) => {
            if (j.originCityId !== truck.cityId || j.destCityId !== targetOriginCityId) return false;
            if (j.trailerType !== trailer.type) return false;
            const reqCert = TRAILER_REQUIRED_CERT[j.trailerType];
            return !reqCert || driver.certifications.includes(reqCert);
          });
          if (backhaul && dispatchCargoJob(state, truck.id, backhaul.id, branch.routePreference ?? 'fastest').ok) {
            continue;
          }
          // Yoksa vakit kaybetmeden ihale/kontrat çıkış şehrine boş nakil yap
          if (dispatchDeadhead(state, truck.id, targetOriginCityId, branch.routePreference ?? 'fastest').ok) {
            continue;
          }
        }
      }

      // 2. ÖNCELİK: Bulunduğu şehirdeki en kârlı uygun spot iş
      const jobsHere = Object.values(state.marketJobs)
        .filter((j) => {
          if (j.originCityId !== truck.cityId) return false;
          if (trailer && j.trailerType !== trailer.type) return false;
          const reqCert = TRAILER_REQUIRED_CERT[j.trailerType];
          return !reqCert || driver.certifications.includes(reqCert);
        })
        .sort((a, b) => b.grossReward / b.distanceKm - a.grossReward / a.distanceKm);

      if (jobsHere.length > 0) {
        let sentHere = false;
        for (const candJob of jobsHere) {
          const res = trailer
            ? dispatchCargoJob(state, truck.id, candJob.id, branch.routePreference ?? 'fastest')
            : dispatchTractorOnlyJob(state, truck.id, candJob.id, branch.routePreference ?? 'fastest');
          if (res.ok) {
            sentHere = true;
            break;
          }
        }
        if (sentHere) continue;
      }

      // 3. ÖNCELİK: Şehirde uygun iş yoksa çevre illerdeki uygun iş bulunan en yakın şehre yönlendir (boş dönüş azaltma)
      let nearestCityId: string | null = null;
      let nearestDist = Infinity;
      const checkedCities = new Set<string>([truck.cityId]);

      for (const j of Object.values(state.marketJobs)) {
        if (checkedCities.has(j.originCityId)) continue;
        if (trailer && j.trailerType !== trailer.type) continue;
        const reqCert = TRAILER_REQUIRED_CERT[j.trailerType];
        if (reqCert && !driver.certifications.includes(reqCert)) continue;
        const estJobHours = j.distanceKm / 72;
        if (!canDriverTakeTripHours(state, driver, estJobHours).ok) continue;
        if (j.maxDeliveryHours && estJobHours + 6 > j.maxDeliveryHours) continue;
        checkedCities.add(j.originCityId);
        const r = findRoute(truck.cityId, j.originCityId);
        if (r && r.totalDistanceKm < nearestDist) {
          nearestDist = r.totalDistanceKm;
          nearestCityId = j.originCityId;
        }
      }

      if (nearestCityId) {
        dispatchDeadhead(state, truck.id, nearestCityId, branch.routePreference ?? 'fastest');
      }
    }
  }
}
function processDailyCosts(state: GameState): void {
  for (const truck of Object.values(state.trucks)) {
    if (!truck.activeTripId && !state.branches[truck.cityId]) {
      state.money -= ECONOMY.parkingDailyFee;
      state.stats.totalUpkeepCost += ECONOMY.parkingDailyFee;
      state.currentMonthExpenses += ECONOMY.parkingDailyFee;
    }
  }
  for (const drv of Object.values(state.drivers)) {
    enforceDriverWeeklyRest(state, drv);
  }
  updateRoadEvents(state);
  processDailyIncidents(state);
  checkContracts(state);
  checkTenders(state);
}

/**
 * Günlük mekanik arıza ve trafik kazası kontrolü; aktif sigorta poliçesi hasarı otomatik karşılar.
 */
function processDailyIncidents(state: GameState): void {
  if (state.gameMode === 'easy') return;
  const insDef = INSURANCE_TIER_MAP[state.insuranceTier ?? 'standard'];
  const realisticMul = state.gameMode === 'realistic' ? 1.3 : 1.0;
  const seasonRisk =
    state.calendar.season === 'winter' ? 1.55 : state.calendar.season === 'autumn' ? 1.15 : 1.0;

  for (const trip of Object.values(state.activeTrips)) {
    if (!trip.truckId || trip.kind === 'driver_transfer' || trip.loadingHoursRemaining > 0) continue;
    const truck = state.trucks[trip.truckId];
    const driver = state.drivers[trip.driverId];
    if (!truck || !driver) continue;

    const truckLabel = `#${truck.fleetNumber ?? truck.id.replace('trk_', '')}`;
    const destName = CITY_MAP[trip.destCityId]?.name ?? trip.destCityId;

    // 1. Trafik Kazası Kontrolü
    const driverSafetyFactor = Math.max(0.62, 1 - (driver.level - 1) * 0.045);
    const accidentChance = 0.0011 * seasonRisk * realisticMul * driverSafetyFactor;
    if (nextRandom(state) < accidentChance) {
      const severe = nextRandom(state) < 0.25;
      const grossCost = severe
        ? Math.round(350000 + nextRandom(state) * 380000)
        : Math.round(130000 + nextRandom(state) * 180000);
      const covered = Math.round(grossCost * insDef.accidentCoveragePct);
      const netCost = grossCost - covered;

      const truckDmg = severe ? Math.round(22 + nextRandom(state) * 14) : Math.round(12 + nextRandom(state) * 10);
      truck.condition = Math.max(5, truck.condition - truckDmg);
      if (trip.trailerId && state.trailers[trip.trailerId]) {
        const trl = state.trailers[trip.trailerId];
        trl.condition = Math.max(5, (trl.condition ?? 100) - Math.round(truckDmg * 0.65));
      }
      trip.loadingHoursRemaining += severe ? 18 : 10;

      state.money -= netCost;
      state.stats.totalUpkeepCost += netCost;
      state.stats.expenseIncidents = (state.stats.expenseIncidents ?? 0) + netCost;
      state.stats.insuranceSavedTotal = (state.stats.insuranceSavedTotal ?? 0) + covered;
      state.stats.incidentAccidentCount = (state.stats.incidentAccidentCount ?? 0) + 1;
      state.currentMonthExpenses += netCost;

      if (severe && covered === 0) {
        state.reputation = Math.max(0, state.reputation - 2);
      }

      pushNotification(
        state,
        netCost >= 120000 || severe ? 'critical' : 'warning',
        severe ? `Ağır Kaza: Çekici ${truckLabel}` : `Trafik Kazası: Çekici ${truckLabel}`,
        `${destName} seferinde ${severe ? 'ağır' : 'maddi hasarlı'} kaza! Toplam ${grossCost.toLocaleString('tr-TR')} ₺ hasarın ${covered.toLocaleString('tr-TR')} ₺'si (${insDef.name}) tarafından karşılandı; kasadan ${netCost.toLocaleString('tr-TR')} ₺ çıktı.`
      );
      continue;
    }

    // 2. Mekanik Arıza Kontrolü (Kondisyon düştükçe risk katlanır)
    let breakdownChance = 0.0008;
    if (truck.condition < 40) breakdownChance = 0.016;
    else if (truck.condition < 60) breakdownChance = 0.0065;
    else if (truck.condition < 80) breakdownChance = 0.0022;
    breakdownChance *= realisticMul;

    if (nextRandom(state) < breakdownChance) {
      const grossCost = Math.round(45000 + nextRandom(state) * 90000 + (100 - truck.condition) * 750);
      const covered = Math.round(grossCost * insDef.breakdownCoveragePct);
      const netCost = grossCost - covered;

      const wear = Math.round(8 + nextRandom(state) * 9);
      truck.condition = Math.max(5, truck.condition - wear);
      trip.loadingHoursRemaining += Math.round(6 + nextRandom(state) * 8);

      state.money -= netCost;
      state.stats.totalUpkeepCost += netCost;
      state.stats.expenseIncidents = (state.stats.expenseIncidents ?? 0) + netCost;
      state.stats.insuranceSavedTotal = (state.stats.insuranceSavedTotal ?? 0) + covered;
      state.stats.incidentBreakdownCount = (state.stats.incidentBreakdownCount ?? 0) + 1;
      state.currentMonthExpenses += netCost;

      pushNotification(
        state,
        netCost >= 110000 ? 'critical' : 'warning',
        `Yolda Arıza: Çekici ${truckLabel}`,
        `${destName} rotasında mekanik arıza! ${grossCost.toLocaleString('tr-TR')} ₺ yol yardım/parça tutarının ${covered.toLocaleString('tr-TR')} ₺'si sigortadan ödendi; net ${netCost.toLocaleString('tr-TR')} ₺ gider işlendi.`
      );
    }
  }
}

function processMonthlyCostsAndSnapshot(state: GameState, closedYear: number, closedMonth: number): void {
  for (const driver of Object.values(state.drivers)) {
    if (!driver.isPlayer && driver.monthlySalary > 0) {
      state.money -= driver.monthlySalary;
      state.stats.totalSalaryCost += driver.monthlySalary;
      state.stats.expenseDriverSalary = (state.stats.expenseDriverSalary ?? 0) + driver.monthlySalary;
      state.currentMonthExpenses += driver.monthlySalary;
    }
  }

  for (const branch of Object.values(state.branches)) {
    const upkeep = GARAGE_LEVELS[branch.garageLevel].monthlyUpkeep;
    state.money -= upkeep;
    state.stats.totalUpkeepCost += upkeep;
    state.stats.expenseGarageRent = (state.stats.expenseGarageRent ?? 0) + upkeep;
    state.currentMonthExpenses += upkeep;
    if (branch.managerId) {
      const mSal = branch.managerSalary ?? ECONOMY.branchManagerMonthlySalary;
      state.money -= mSal;
      state.stats.totalSalaryCost += mSal;
      state.stats.expenseManagerSalary = (state.stats.expenseManagerSalary ?? 0) + mSal;
      state.currentMonthExpenses += mSal;
    }
    if (branch.mechanicId) {
      const mechSal = branch.mechanicSalary ?? 38000;
      state.money -= mechSal;
      state.stats.totalSalaryCost += mechSal;
      state.stats.expenseManagerSalary = (state.stats.expenseManagerSalary ?? 0) + mechSal;
      state.currentMonthExpenses += mechSal;
    }
  }
  const insDef = INSURANCE_TIER_MAP[state.insuranceTier ?? 'standard'];
  const truckFixedTotal = Object.keys(state.trucks).length * insDef.monthlyCostPerTruck;
  if (truckFixedTotal > 0) {
    state.money -= truckFixedTotal;
    state.stats.totalUpkeepCost += truckFixedTotal;
    state.stats.expenseGarageRent = (state.stats.expenseGarageRent ?? 0) + truckFixedTotal;
    state.currentMonthExpenses += truckFixedTotal;
  }

  updateRivalsMonthly(state);

  const finishedLoanIds: string[] = [];
  for (const loan of Object.values(state.loans)) {
    const payment = Math.min(loan.monthlyPayment, loan.remainingBalance);
    if (state.money >= payment) {
      state.money -= payment;
      loan.remainingBalance -= payment;
      loan.remainingMonths = Math.max(0, loan.remainingMonths - 1);
      const interestPart = Math.round(payment * 0.18);
      state.stats.totalLoanInterestPaid += interestPart;
      state.currentMonthExpenses += payment;
      state.creditScore = Math.min(100, state.creditScore + 1);
      if (loan.remainingBalance <= 0) {
        finishedLoanIds.push(loan.id);
      }
    } else {
      loan.missedPayments += 1;
      loan.remainingBalance += Math.round(payment * 0.08);
      state.creditScore = Math.max(10, state.creditScore - 8);
      pushNotification(
        state,
        'critical',
        'Kredi Taksiti Aksadı!',
        `${payment.toLocaleString('tr-TR')} ₺ tutarındaki taksit ödenemedi.`
      );
    }
  }

  for (const id of finishedLoanIds) {
    delete state.loans[id];
    state.creditScore = Math.min(100, state.creditScore + 3);
    pushNotification(state, 'info', 'Kredi Tamamlandı', 'Bir banka kredin kapandı (+3 kredi notu).');
  }

  // Hayat Modu: aylık kira, beslenme, giyim, faturalar, varlık geliri ve ilişki gelişimi
  if (state.lifeModeEnabled && state.life) {
    const life = state.life;
    const rent = life.housing === 'rent' ? life.monthlyRent : 0;
    const livingTotal = rent + life.monthlyFood + life.monthlyClothing + life.monthlyBills;
    state.money -= livingTotal;
    state.currentMonthExpenses += livingTotal;
    state.stats.totalUpkeepCost += livingTotal;
    state.stats.expenseLivingCost = (state.stats.expenseLivingCost ?? 0) + livingTotal;

    let passiveIncome = 0;
    const marketBull = nextRandom(state) < 0.58;
    for (const ast of life.assets) {
      if (ast.monthlyIncome) passiveIncome += ast.monthlyIncome;
      if (ast.kind === 'stock') {
        const delta = marketBull ? 1.01 + nextRandom(state) * 0.11 : 0.90 + nextRandom(state) * 0.07;
        ast.currentValue = Math.max(50000, Math.round(ast.currentValue * delta));
      } else if (ast.kind === 'land') {
        const delta = marketBull ? 1.005 + nextRandom(state) * 0.08 : 0.94 + nextRandom(state) * 0.05;
        ast.currentValue = Math.max(300000, Math.round(ast.currentValue * delta));
      } else if (ast.kind === 'house') {
        ast.currentValue = Math.round(ast.currentValue * 1.006);
      } else {
        // Binek otomobil eskir ve değer kaybeder
        ast.currentValue = Math.max(150000, Math.round(ast.currentValue * 0.988));
      }
    }
    if (passiveIncome > 0) {
      state.money += passiveIncome;
      state.currentMonthRevenue += passiveIncome;
      state.stats.totalRevenue += passiveIncome;
      state.stats.revenueLifeAssets = (state.stats.revenueLifeAssets ?? 0) + passiveIncome;
    }

    if (life.relationshipStatus === 'dating') {
      if (life.relationshipLevel >= 90 && !life.marriagePromptReady) {
        life.marriagePromptReady = true;
        pushNotification(
          state,
          'info',
          'Evlilik Bildirimi!',
          `${life.partnerName} ile ilişkin %90 üzerine çıktı! Hayat sekmesinden evlenebilirsin.`
        );
      }
    }
    if (closedMonth === 1) {
      life.age += 1;
    }
  }

  const rev = Math.round(state.currentMonthRevenue);
  const exp = Math.round(state.currentMonthExpenses);
  state.history.push({
    year: closedYear,
    month: closedMonth,
    money: Math.round(state.money),
    revenue: rev,
    expenses: exp,
    netCashFlow: rev - exp,
    completedJobs: state.stats.completedJobs,
    truckCount: Object.keys(state.trucks).length,
    creditScore: state.creditScore,
  });
  if (state.history.length > 120) {
    state.history.shift();
  }
  state.currentMonthRevenue = 0;
  state.currentMonthExpenses = 0;
}

function advanceIdleDriverRest(state: GameState, deltaHours: number): void {
  for (const driver of Object.values(state.drivers)) {
    if (driver.activeTripId) continue;
    if (driver.restHoursRemaining > 0) {
      driver.restHoursRemaining = Math.max(0, driver.restHoursRemaining - deltaHours);
      if (driver.restHoursRemaining === 0) {
        if (driver.restType !== 'short_break') {
          driver.driveHoursSinceRest = 0;
        }
        driver.continuousDriveHours = 0;
        driver.restType = undefined;
      }
    } else if (driver.driveHoursSinceRest > 0) {
      driver.driveHoursSinceRest = Math.max(0, driver.driveHoursSinceRest - deltaHours * 1.5);
      driver.continuousDriveHours = Math.max(0, (driver.continuousDriveHours ?? 0) - deltaHours * 1.5);
    }
  }
}

function advanceTrips(state: GameState, deltaHours: number): void {
  const completedIds: string[] = [];

  for (const trip of Object.values(state.activeTrips)) {
    const driver = state.drivers[trip.driverId];

    const truckObj = trip.truckId ? state.trucks[trip.truckId] : undefined;
    const homeBranch = truckObj ? state.branches[truckObj.homeBranchCityId] : undefined;
    const mgrBonusType = homeBranch?.managerId ? homeBranch.managerBonusType : undefined;
    const mgrBonusPct = homeBranch?.managerId ? (homeBranch.managerBonusPct ?? 0) : 0;

    // v1.2.0: Yükleme / boşaltma süresi beklemesi (Müdür 'fast_loading' bonusu dahil)
    let remainingDelta = deltaHours;
    if (trip.loadingHoursRemaining > 0) {
      const loadRate = mgrBonusType === 'fast_loading' ? 1 + mgrBonusPct / 100 : 1;
      const used = Math.min(trip.loadingHoursRemaining, remainingDelta * loadRate);
      trip.loadingHoursRemaining = Math.max(0, trip.loadingHoursRemaining - used);
      remainingDelta -= used / loadRate;
      if (remainingDelta <= 0.0001) continue;
    }

    // Takograf: Kolay modda mola yok; Normal modda 4,5s/45dk ve 9s/9s günlük mola; Zor modda tüm mevzuat aktif
    let activeDriveHours = remainingDelta;
    if (driver && trip.kind !== 'driver_transfer') {
      syncDriverWeeklyReset(state, driver);
      if (state.gameMode === 'easy') {
        driver.restHoursRemaining = 0;
        driver.driveHoursSinceRest = 0;
        driver.continuousDriveHours = 0;
        driver.restType = undefined;
      } else {
        if (driver.restHoursRemaining > 0) {
          const restUsed = Math.min(driver.restHoursRemaining, activeDriveHours);
          driver.restHoursRemaining -= restUsed;
          activeDriveHours -= restUsed;
          if (driver.restHoursRemaining <= 0.001) {
            const endedType = driver.restType;
            driver.restHoursRemaining = 0;
            if (endedType === 'short_break') {
              driver.continuousDriveHours = 0;
            } else {
              driver.driveHoursSinceRest = 0;
              driver.continuousDriveHours = 0;
            }
            driver.restType = undefined;
            pushNotification(
              state,
              'info',
              endedType === 'short_break' ? 'Kısa Mola Bitti' : 'Günlük Dinlenme Bitti',
              `${driver.name} molasını tamamladı ve sürüşe devam ediyor.`
            );
          }
        }

        if (activeDriveHours > 0) {
          const contUsed = driver.continuousDriveHours ?? 0;
          const canCont = Math.max(0, ECONOMY.tachographContinuousMaxHours - contUsed);
          const canDaily = Math.max(0, ECONOMY.tachographMaxDriveHours - driver.driveHoursSinceRest);
          const canDrive = Math.min(canCont, canDaily);

          // 6. gün başlayan iş 7. güne veya sınıra sarkarsa sefer kesilmez; fazla mesai telafisi işlenir
          if (state.gameMode === 'realistic') {
            const weeklyUsed = driver.weeklyDriveHours ?? 0;
            const biweeklyUsed = (driver.prevWeekDriveHours ?? 0) + weeklyUsed;
            if (weeklyUsed >= ECONOMY.tachographWeeklyMaxHours || biweeklyUsed >= ECONOMY.tachographBiweeklyMaxHours) {
              driver.overtimeRestHours = Math.min(12, (driver.overtimeRestHours ?? 0) + activeDriveHours * 0.5);
            }
          }

          if (activeDriveHours >= canDrive) {
            activeDriveHours = canDrive;
            driver.driveHoursSinceRest += canDrive;
            driver.continuousDriveHours = contUsed + canDrive;
            if (driver.driveHoursSinceRest >= ECONOMY.tachographMaxDriveHours - 0.001) {
              driver.driveHoursSinceRest = ECONOMY.tachographMaxDriveHours;
              driver.restHoursRemaining = ECONOMY.tachographRestHours;
              driver.restType = 'daily_rest';
              pushNotification(
                state,
                'info',
                'Günlük Dinlenme Başladı',
                `${driver.name} 9 saatlik günlük sürüşünü doldurdu; 9 saat dinlenmeye geçti.`
              );
            } else {
              driver.restHoursRemaining = ECONOMY.tachographShortBreakHours;
              driver.restType = 'short_break';
              pushNotification(
                state,
                'info',
                '45 Dk Kısa Mola',
                `${driver.name} 4,5 saat kesintisiz sürüş sonrası 45 dakikalık molaya geçti.`
              );
            }
          } else {
            driver.driveHoursSinceRest += activeDriveHours;
            driver.continuousDriveHours = contUsed + activeDriveHours;
          }

          if (activeDriveHours > 0) {
            driver.weeklyDriveHours = (driver.weeklyDriveHours ?? 0) + activeDriveHours;
            const curDayKey = state.calendar.year * 10000 + state.calendar.month * 100 + state.calendar.day;
            if (driver.lastDriveDayKey !== curDayKey) {
              driver.lastDriveDayKey = curDayKey;
              driver.consecutiveDriveDays = Math.min(7, (driver.consecutiveDriveDays ?? 0) + 1);
            }
          }
        }
      }
    }

    if (activeDriveHours <= 0) continue;

    const seg = getTripSegmentState(state, trip);
    const stepKm = Math.min(
      seg.speedKmh * activeDriveHours,
      trip.totalDistanceKm - trip.traveledKm
    );
    trip.traveledKm += stepKm;

    if (trip.truckId) {
      const truck = state.trucks[trip.truckId];
      if (truck) {
        truck.km += stepKm;
        const wearRate = state.gameMode === 'realistic' ? 0.011 : 0.006;
        truck.condition = Math.max(5, truck.condition - stepKm * wearRate);
        if (trip.trailerId && state.trailers[trip.trailerId]) {
          const trl = state.trailers[trip.trailerId];
          trl.condition = Math.max(5, (trl.condition ?? 100) - stepKm * (wearRate * 0.7));
        }
        const fuelSaveFactor = mgrBonusType === 'fuel_saver' ? Math.max(0.75, 1 - mgrBonusPct / 100) : 1;
        const maintSaveFactor = mgrBonusType === 'maint_saver' ? Math.max(0.7, 1 - mgrBonusPct / 100) : 1;
        const fuelCost = stepKm * trip.fuelCostPerKm * seg.fuelMultiplier * fuelSaveFactor;
        const maintCost = stepKm * trip.maintenanceCostPerKm * maintSaveFactor;
        const tollCost = stepKm * seg.tollPerKm;
        state.money -= fuelCost + maintCost + tollCost;
        state.stats.totalFuelCost += fuelCost;
        state.stats.totalUpkeepCost += maintCost;
        state.stats.expenseMaintenance = (state.stats.expenseMaintenance ?? 0) + maintCost;
        state.stats.totalTollCost += tollCost;
        state.currentMonthExpenses += fuelCost + maintCost + tollCost;
        if (driver) {
          driver.totalFuelCost = (driver.totalFuelCost ?? 0) + fuelCost;
          driver.totalTollCost = (driver.totalTollCost ?? 0) + tollCost;
          driver.totalDistanceKm = (driver.totalDistanceKm ?? 0) + stepKm;
        }
      }
    }

    if (trip.kind === 'company_cargo' || trip.kind === 'tractor_only') {
      state.stats.totalCargoKm += stepKm;
    } else if (trip.kind === 'deadhead') {
      state.stats.totalDeadheadKm += stepKm;
    }

    if (trip.traveledKm >= trip.totalDistanceKm - 0.001) {
      completedIds.push(trip.id);
    }
  }

  for (const id of completedIds) {
    const trip = state.activeTrips[id];
    const driver = state.drivers[trip.driverId];
    if (driver) {
      driver.cityId = trip.destCityId;
      driver.activeTripId = null;
      if (trip.kind === 'freelance' || trip.kind === 'tractor_only' || trip.kind === 'company_cargo') {
        driver.completedJobs += 1;
      }
    }

    if (trip.truckId) {
      const truck = state.trucks[trip.truckId];
      if (truck) {
        truck.cityId = trip.destCityId;
        truck.activeTripId = null;
      }
    }

    if (trip.trailerId) {
      const trailer = state.trailers[trip.trailerId];
      if (trailer) {
        trailer.cityId = trip.destCityId;
      }
    }

    if (trip.contractId && state.activeContracts[trip.contractId]) {
      const cnt = state.activeContracts[trip.contractId];
      cnt.inTransitTrips = Math.max(0, cnt.inTransitTrips - 1);
      cnt.completedTrips += 1;
    }

    if (trip.tenderId && state.activeTenders[trip.tenderId]) {
      const tnd = state.activeTenders[trip.tenderId];
      tnd.inTransitTrips = Math.max(0, tnd.inTransitTrips - 1);
      tnd.completedTrips += 1;
    }

    if (trip.reward > 0) {
      const truckObj = trip.truckId ? state.trucks[trip.truckId] : undefined;
      const homeBranch = truckObj ? state.branches[truckObj.homeBranchCityId] : undefined;
      const freightBoost =
        homeBranch?.managerId && homeBranch.managerBonusType === 'freight_boost'
          ? 1 + (homeBranch.managerBonusPct ?? 0) / 100
          : 1;
      const rawReward = Math.round(trip.reward * freightBoost);
      let delayPenalty = 0;
      if (trip.deadlineTotalHours && state.calendar.totalHours > trip.deadlineTotalHours) {
        const delayHours = Math.ceil(state.calendar.totalHours - trip.deadlineTotalHours);
        const penaltyRate = Math.min(0.65, delayHours * 0.01); // Saatlik %1 gecikme cezası
        delayPenalty = Math.round(rawReward * penaltyRate);
        pushNotification(
          state,
          'warning',
          'Teslimat Gecikme Cezası',
          `${trip.cargoName} teslimatı ${delayHours} saat gecikti (%${delayHours} ceza: -${delayPenalty.toLocaleString('tr-TR')} ₺).`
        );
      }
      const finalReward = Math.max(0, rawReward - delayPenalty);

      state.money += finalReward;
      state.stats.totalRevenue += finalReward;
      state.currentMonthRevenue += finalReward;
      state.stats.completedJobs += 1;
      state.reputation += trip.kind === 'company_cargo' || trip.kind === 'tractor_only' ? 2 : 1;
      state.playerMarketScore += trip.kind === 'company_cargo' ? 2.5 : trip.kind === 'tractor_only' ? 1.8 : 0.8;

      if (trip.contractId) {
        state.stats.revenueContract = (state.stats.revenueContract ?? 0) + finalReward;
      } else if (trip.tenderId) {
        state.stats.revenueTender = (state.stats.revenueTender ?? 0) + finalReward;
      } else if (trip.kind === 'company_cargo') {
        state.stats.revenueSpot = (state.stats.revenueSpot ?? 0) + finalReward;
      } else if (trip.kind === 'tractor_only') {
        state.stats.revenueTractorOnly = (state.stats.revenueTractorOnly ?? 0) + finalReward;
      } else if (trip.kind === 'freelance') {
        state.stats.revenueFreelance = (state.stats.revenueFreelance ?? 0) + finalReward;
      }

      if (driver) {
        driver.totalRevenue = (driver.totalRevenue ?? 0) + finalReward;
        const earnedXp = Math.max(15, Math.round(trip.totalDistanceKm / 12));
        driver.xp = (driver.xp ?? 0) + earnedXp;
        while (driver.xp >= xpForNextDriverLevel(driver.level)) {
          driver.xp -= xpForNextDriverLevel(driver.level);
          driver.level += 1;
        }
        const recent = driver.recentTrips ?? [];
        recent.unshift({
          originCityId: trip.originCityId,
          destCityId: trip.destCityId,
          cargoName: trip.cargoName,
          distanceKm: Math.round(trip.totalDistanceKm),
          revenue: finalReward,
          day: state.calendar.day,
          month: state.calendar.month,
          year: state.calendar.year,
        });
        if (recent.length > 8) recent.length = 8;
        driver.recentTrips = recent;
      }

      if (homeBranch?.managerId) {
        homeBranch.managerLevel = homeBranch.managerLevel ?? 1;
        homeBranch.managerXp = (homeBranch.managerXp ?? 0) + Math.max(12, Math.round(trip.totalDistanceKm / 18));
        while (homeBranch.managerXp >= xpForNextManagerLevel(homeBranch.managerLevel)) {
          homeBranch.managerXp -= xpForNextManagerLevel(homeBranch.managerLevel);
          homeBranch.managerLevel += 1;
          homeBranch.managerBonusPct = (homeBranch.managerBonusPct ?? 4) + 1;
        }
      }

      // v1.2.0: İşçi şoföre mesafeye oranlı sefer primi (2.000 - 4.000 ₺)
      if (trip.driverBonus > 0 && driver && !driver.isPlayer) {
        state.money -= trip.driverBonus;
        state.stats.totalSalaryCost += trip.driverBonus;
        state.stats.expenseDriverSalary = (state.stats.expenseDriverSalary ?? 0) + trip.driverBonus;
        state.currentMonthExpenses += trip.driverBonus;
      }
    }

    delete state.activeTrips[id];

    if (driver) {
      driver.idleHoursInCity = 0;
      const destName = CITY_MAP[trip.destCityId]?.name ?? trip.destCityId;
      if (trip.kind !== 'driver_transfer') {
        pushNotification(
          state,
          'info',
          'Sefer Tamamlandı',
          `${driver.name}, ${destName} teslimatını tamamladı.`
        );
      }
      enforceDriverWeeklyRest(state, driver);
      if ((driver.leaveHoursRemaining ?? 0) <= 0 && driver.restHoursRemaining <= 0) {
        pushNotification(
          state,
          'info',
          'Sürücü Müsait',
          `${driver.name} (${destName}) yeni bir teslimat için hazır.`
        );
      }
    }
  }

  if (completedIds.length > 0) {
    checkContracts(state);
    checkTenders(state);
  }
}

function checkCriticalAutoPause(state: GameState): void {
  const criticalIds = computeLiveAlerts(state)
    .filter((a) => a.severity === 'critical')
    .map((a) => a.id);

  const hasNewCritical = criticalIds.some((id) => !state.lastCriticalAlertIds.includes(id));
  if (hasNewCritical && state.autoPauseOnCritical && state.speed > 0) {
    state.speed = 0;
  }
  state.lastCriticalAlertIds = criticalIds;
}

export function stepSimulation(state: GameState, deltaHours: number): void {
  if (deltaHours <= 0) return;

  for (const drv of Object.values(state.drivers)) {
    syncDriverWeeklyReset(state, drv);
    const curWeek = getCalendarWeekKey(state.calendar);
    if ((drv.leaveHoursRemaining ?? 0) > 0) {
      drv.leaveHoursRemaining = Math.max(0, (drv.leaveHoursRemaining ?? 0) - deltaHours);
      if (drv.leaveHoursRemaining === 0) {
        pushNotification(
          state,
          'info',
          'Haftalık Tatil Bitti',
          `${drv.name} haftalık tatilini tamamladı ve yeni teslimatlar için müsait.`
        );
      }
    } else if (!drv.activeTripId && state.gameMode !== 'easy') {
      drv.idleHoursInCity = (drv.idleHoursInCity ?? 0) + deltaHours;
      if (drv.idleHoursInCity >= 24) {
        const hadLimitOrDays =
          (drv.consecutiveDriveDays ?? 0) > 0 ||
          (drv.weeklyDriveHours ?? 0) > 0 ||
          (drv.prevWeekDriveHours ?? 0) > 0;
        drv.weeklyRestTakenWeekKey = curWeek;
        drv.consecutiveDriveDays = 0;
        drv.weeklyDriveHours = 0;
        drv.prevWeekDriveHours = 0;
        drv.overtimeRestHours = 0;
        drv.idleHoursInCity = 0;
        if (hadLimitOrDays) {
          pushNotification(
            state,
            'info',
            '24 Saat Dinlenme = İzin',
            `${drv.name} şehirde 24 saat dinlendiği için sürüş günü ve haftalık izni sıfırlandı.`
          );
        }
      }
    } else {
      drv.idleHoursInCity = 0;
    }
  }

  const prevDay = state.calendar.day;
  const prevTwoHour = Math.floor(state.calendar.totalHours / 2);
  const prevWeek = Math.floor(state.calendar.totalHours / (24 * 7));
  const prevMonth = state.calendar.month;
  const prevYear = state.calendar.year;

  state.calendar.hour += deltaHours;
  state.calendar.totalHours += deltaHours;

  while (state.calendar.hour >= 24) {
    state.calendar.hour -= 24;
    state.calendar.day += 1;
    const maxDays = daysInMonth(state.calendar.year, state.calendar.month);
    if (state.calendar.day > maxDays) {
      state.calendar.day = 1;
      state.calendar.month += 1;
      if (state.calendar.month > 12) {
        state.calendar.month = 1;
        state.calendar.year += 1;
      }
      state.calendar.season = monthToSeason(state.calendar.month);
    }
  }

  advanceIdleDriverRest(state, deltaHours);
  advanceTrips(state, deltaHours);
  if (Math.floor(state.calendar.totalHours / 2) !== prevTwoHour) {
    runBranchManagers(state);
  }

  if (state.calendar.day !== prevDay) {
    processDailyCosts(state);
    refreshMarket(state);
  }

  const currWeek = Math.floor(state.calendar.totalHours / (24 * 7));
  if (currWeek !== prevWeek) {
    updateFuelMarket(state);
  }

  if (state.calendar.month !== prevMonth) {
    processMonthlyCostsAndSnapshot(state, prevYear, prevMonth);
  }

  evaluateAchievements(state);
  checkCriticalAutoPause(state);
}
