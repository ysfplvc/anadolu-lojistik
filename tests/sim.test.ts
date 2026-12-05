import { describe, it, expect } from 'vitest';
import { CITIES } from '../src/data/cities';
import { deserializeState, serializeState } from '../src/save/storage';
import {
  acceptContract,
  assignDriver,
  attachTrailer,
  buyTrailer,
  buyTruck,
  dispatchCargoJob,
  dispatchContractTrip,
  dispatchTenderTrip,
  dispatchTractorOnlyJob,
  enterTender,
  foundCompany,
  hireBranchManager,
  transferDriver,
  getBranchCapacity,
  repayLoanEarly,
  takeLoan,
  trainDriver,
  upgradeBranchGarage,
} from '../src/sim/actions';
import { computeLiveAlerts, computeMarketShare } from '../src/sim/analytics';
import { evaluateAchievements } from '../src/sim/achievements';
import { createInitialState, runBranchManagers, stepSimulation } from '../src/sim/engine';
import { generateSpotJob } from '../src/sim/market';
import { findRoute } from '../src/sim/routing';

describe('M3–M5 Simülasyon, Takograf, Belge, Geçit ve Kontrat Testleri', () => {
  it('tüm 41 şehir birbiriyle bağlantılıdır', () => {
    for (const city of CITIES) {
      expect(findRoute('ankara', city.id)).not.toBeNull();
    }
  });

  it('kapalı kış geçidi olduğunda Dijkstra alternatif rotadan dolaşır (M5)', () => {
    const normal = findRoute('sakarya', 'ankara');
    const detour = findRoute('sakarya', 'ankara', new Set(['sak-bol']));
    expect(normal).not.toBeNull();
    expect(detour).not.toBeNull();
    expect(normal!.pathCityIds).toContain('bolu');
    expect(detour!.pathCityIds).not.toContain('bolu');
    expect(detour!.totalDistanceKm).toBeGreaterThan(normal!.totalDistanceKm);
  });

  it('ADR belgesi olmayan şoför tanker yükünü taşıyamaz, eğitim alınca taşıyabilir (M5)', () => {
    const state = createInitialState(55);
    state.money = 500000;
    foundCompany(state, 'Anadolu A.Ş.', 'kocaeli');
    state.drivers['player'].cityId = 'kocaeli';

    const trk = buyTruck(state, 'anadolu_1840', 'kocaeli');
    const trl = buyTrailer(state, 'tanker', 'kocaeli');
    attachTrailer(state, trk.createdId!, trl.createdId!);
    assignDriver(state, trk.createdId!, 'player');

    let tankerJobId: string | null = null;
    for (let i = 0; i < 40; i++) {
      const j = generateSpotJob(state, 'kocaeli');
      if (j && j.trailerType === 'tanker') {
        tankerJobId = j.id;
        break;
      }
    }
    expect(tankerJobId).not.toBeNull();

    const failRes = dispatchCargoJob(state, trk.createdId!, tankerJobId!);
    expect(failRes.ok).toBe(false);
    expect(failRes.error).toBe('missing_cert_adr');

    expect(trainDriver(state, 'player', 'adr').ok).toBe(true);
    expect(dispatchCargoJob(state, trk.createdId!, tankerJobId!).ok).toBe(true);
  });

  it('takograf 9 saat sürüşten sonra zorunlu dinlenmeye girer (M5)', () => {
    const state = createInitialState(66);
    state.money = 500000;
    foundCompany(state, 'Anadolu A.Ş.', 'istanbul');
    state.drivers['player'].cityId = 'istanbul';
    const trk = buyTruck(state, 'anadolu_1840', 'istanbul');
    const trl = buyTrailer(state, 'curtainsider', 'istanbul');
    attachTrailer(state, trk.createdId!, trl.createdId!);
    assignDriver(state, trk.createdId!, 'player');

    // Uzun mesafe sefer (İstanbul -> Van)
    state.marketJobs['long_job'] = {
      id: 'long_job',
      originCityId: 'istanbul',
      destCityId: 'van',
      cargoName: 'Test Yükü',
      trailerType: 'curtainsider',
      distanceKm: 1600,
      grossReward: 40000,
      tractorOnlyReward: 31200,
      freelancerReward: 14000,
      expiresAtHour: 100,
    };

    expect(dispatchCargoJob(state, trk.createdId!, 'long_job').ok).toBe(true);
    stepSimulation(state, 9.5);
    expect(state.drivers['player'].restHoursRemaining).toBeGreaterThan(0);
  });

  it('düzenli kontrat imzalanıp tamamlanınca prim ve itibar verir (M5)', () => {
    const state = createInitialState(77);
    state.money = 500000;
    foundCompany(state, 'Anadolu A.Ş.', 'amasya');
    const trk = buyTruck(state, 'anadolu_1840', 'amasya');
    const trl = buyTrailer(state, 'curtainsider', 'amasya');
    attachTrailer(state, trk.createdId!, trl.createdId!);
    assignDriver(state, trk.createdId!, 'player');

    state.contractOffers['test_offer'] = {
      id: 'test_offer',
      clientName: 'Test Sanayi',
      originCityId: 'amasya',
      destCityId: 'samsun',
      cargoName: 'Palet',
      trailerType: 'curtainsider',
      distanceKm: 130,
      requiredTrips: 1,
      rewardPerTrip: 5000,
      completionBonus: 2000,
      penaltyFee: 3000,
      durationDays: 10,
      minReputation: 0,
      expiresAtHour: 100,
    };

    const acc = acceptContract(state, 'test_offer');
    expect(acc.ok).toBe(true);
    const cntId = acc.createdId!;

    expect(dispatchContractTrip(state, trk.createdId!, cntId).ok).toBe(true);
    stepSimulation(state, 10);
    expect(state.activeContracts[cntId]).toBeUndefined();
    expect(state.stats.completedContracts).toBe(1);
    expect(state.reputation).toBeGreaterThanOrEqual(8);
  });

  it('garaj kapasitesi, banka kredisi, kritik uyarı ve v4 kayıt göçü çalışır', () => {
    const state = createInitialState(10);
    state.money = 1000000;
    foundCompany(state, 'Test A.Ş.', 'amasya');
    expect(getBranchCapacity(state, 'amasya')).toBe(3);
    expect(upgradeBranchGarage(state, 'amasya').ok).toBe(true);
    expect(getBranchCapacity(state, 'amasya')).toBe(6);

    const loanRes = takeLoan(state, 'small_business');
    expect(loanRes.ok).toBe(true);
    expect(repayLoanEarly(state, loanRes.createdId!).ok).toBe(true);

    state.money = -1000;
    expect(computeLiveAlerts(state).some((a) => a.id === 'crit_negative_cash')).toBe(true);

    const restored = deserializeState(serializeState(state));
    expect(restored.saveVersion).toBe(7);
  });

  it('dorsesiz (müşteri dorseli) çekici işi alınabilir ve tamamlanabilir (M5.5)', () => {
    const state = createInitialState(88);
    state.money = 500000;
    foundCompany(state, 'Anadolu A.Ş.', 'amasya');
    const trk = buyTruck(state, 'anadolu_1840', 'amasya');
    assignDriver(state, trk.createdId!, 'player');

    state.marketJobs['tractor_job'] = {
      id: 'tractor_job',
      originCityId: 'amasya',
      destCityId: 'samsun',
      cargoName: 'Müşteri Dorseli Yük',
      trailerType: 'curtainsider',
      distanceKm: 130,
      grossReward: 4000,
      tractorOnlyReward: 3120,
      freelancerReward: 1440,
      expiresAtHour: 100,
    };

    const res = dispatchTractorOnlyJob(state, trk.createdId!, 'tractor_job');
    expect(res.ok).toBe(true);
    stepSimulation(state, 10);
    expect(state.trucks[trk.createdId!].cityId).toBe('samsun');
    expect(state.stats.completedJobs).toBe(1);
  });

  it('ana şoför ücret karşılığı başka şehre otobüsle transfer olabilir (M5.5)', () => {
    const state = createInitialState(89);
    const startMoney = state.money;
    const res = transferDriver(state, 'player', 'ankara');
    expect(res.ok).toBe(true);
    expect(state.money).toBeLessThan(startMoney);
    stepSimulation(state, 12);
    expect(state.drivers['player'].cityId).toBe('ankara');
  });

  it('şube müdürü Sv.2+ garaja atanabilir ve bağlı boş aracı otomatik sefere çıkarır (M6)', () => {
    const state = createInitialState(101);
    state.money = 1000000;
    foundCompany(state, 'Oto Lojistik', 'amasya');

    // Sv.1'de müdür atanamaz
    expect(hireBranchManager(state, 'amasya').error).toBe('requires_garage_level_2');

    // Sv.2'ye yükselt ve müdür ata
    expect(upgradeBranchGarage(state, 'amasya').ok).toBe(true);
    expect(hireBranchManager(state, 'amasya').ok).toBe(true);

    const trk = buyTruck(state, 'anadolu_1840', 'amasya');
    const trl = buyTrailer(state, 'curtainsider', 'amasya');
    attachTrailer(state, trk.createdId!, trl.createdId!);
    assignDriver(state, trk.createdId!, 'player');

    // 2.5 saat ilerlet -> müdür otomatik iş bulup aracı çıkarmalı
    stepSimulation(state, 2.5);
    expect(state.trucks[trk.createdId!].activeTripId).not.toBeNull();
  });

  it('büyük ihale kazanılıp sefer yapılabilir ve pazar payı sıralaması hesaplanır (M6)', () => {
    const state = createInitialState(102);
    state.money = 1500000;
    state.reputation = 30;
    foundCompany(state, 'Lider Lojistik', 'bursa');
    state.drivers['player'].cityId = 'bursa';

    const trk1 = buyTruck(state, 'anadolu_1840', 'bursa');
    const trk2 = buyTruck(state, 'anadolu_1840', 'bursa');
    const trl1 = buyTrailer(state, 'curtainsider', 'bursa');
    attachTrailer(state, trk1.createdId!, trl1.createdId!);
    assignDriver(state, trk1.createdId!, 'player');
    expect(trk2.ok).toBe(true);

    const enter = enterTender(state, 'tnd_marmara_auto');
    expect(enter.ok).toBe(true);
    const tndId = enter.createdId!;

    expect(dispatchTenderTrip(state, trk1.createdId!, tndId).ok).toBe(true);
    stepSimulation(state, 10);
    expect(state.activeTenders[tndId].completedTrips).toBe(1);

    const mkt = computeMarketShare(state);
    expect(mkt.entries.length).toBe(8);
    expect(mkt.playerRank).toBeGreaterThanOrEqual(1);
    expect(mkt.playerRank).toBeLessThanOrEqual(8);
  });

  it('kariyer başarımları otomatik kilidi açar (M7)', () => {
    const state = createInitialState(107);
    state.money = 1200000;
    foundCompany(state, 'Başarım A.Ş.', 'amasya');
    upgradeBranchGarage(state, 'amasya');
    hireBranchManager(state, 'amasya');

    const unlocked = evaluateAchievements(state);
    expect(unlocked).toContain('ach_company_founded');
    expect(unlocked).toContain('ach_first_manager');
    expect(unlocked).toContain('ach_millionaire');
  });

  it('şube müdürü atandığında runBranchManagers anında boş aracı sefere çıkarır (M7 fix)', () => {
    const state = createInitialState(108);
    state.money = 1000000;
    foundCompany(state, 'Anında Oto A.Ş.', 'amasya');
    upgradeBranchGarage(state, 'amasya');
    const trk = buyTruck(state, 'anadolu_1840', 'amasya');
    const trl = buyTrailer(state, 'curtainsider', 'amasya');
    attachTrailer(state, trk.createdId!, trl.createdId!);
    assignDriver(state, trk.createdId!, 'player');

    expect(hireBranchManager(state, 'amasya').ok).toBe(true);
    runBranchManagers(state);
    expect(state.trucks[trk.createdId!].activeTripId).not.toBeNull();
  });
});
