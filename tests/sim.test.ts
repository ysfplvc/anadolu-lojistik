import { describe, it, expect } from 'vitest';
import { CITIES } from '../src/data/cities';
import { deserializeState, serializeState } from '../src/save/storage';
import {
  acceptContract,
  assignDriver,
  attachTrailer,
  buildBranchWorkshop,
  buyTrailer,
  buyTruck,
  buyLifeAsset,
  canDriverTakeTripHours,
  computeRepairCost,
  dispatchCargoJob,
  dispatchContractTrip,
  dispatchDeadhead,
  dispatchTenderTrip,
  dispatchTractorOnlyJob,
  enableLifeMode,
  enterTender,
  fireBranchManager,
  foundCompany,
  getDriverStatusInfo,
  hireBranchManager,
  hireBranchMechanic,
  hireDriver,
  marryPartner,
  meetPartner,
  openBranch,
  takeManualWeeklyLeave,
  transferDriver,
  getBranchCapacity,
  payOverdueLoanInstallment,
  repayLoanEarly,
  sellBranch,
  sellTrailer,
  sellTruck,
  setBranchManagePlayerDriver,
  takeLoan,
  trainDriver,
  upgradeBranchGarage,
} from '../src/sim/actions';
import { computeLiveAlerts, computeMarketShare } from '../src/sim/analytics';
import { evaluateAchievements } from '../src/sim/achievements';
import { createInitialState, runBranchManagers, stepSimulation } from '../src/sim/engine';
import { computeOpportunityMultiplier, generateSpotJob, refreshMarket } from '../src/sim/market';
import { findRoute } from '../src/sim/routing';

describe('M3–M5 Simülasyon, Takograf, Belge, Geçit ve Kontrat Testleri', () => {
  it('tüm 81 il ve kavşak noktaları birbiriyle bağlantılıdır', () => {
    expect(CITIES.filter((c) => !c.isJunction).length).toBeGreaterThanOrEqual(81);
    for (const city of CITIES) {
      expect(findRoute('ankara', city.id)).not.toBeNull();
    }
  });

  it('kapalı kış geçidi olduğunda Dijkstra alternatif rotadan dolaşır (M5)', () => {
    const normal = findRoute('duzce', 'bolu', undefined, { preference: 'economic' });
    const detour = findRoute('duzce', 'bolu', new Set(['duz-bol-d']), { preference: 'economic' });
    expect(normal).not.toBeNull();
    expect(detour).not.toBeNull();
    expect(normal!.pathCityIds).toEqual(['duzce', 'bolu']);
    expect(detour!.pathCityIds.length).toBeGreaterThan(2);
    expect(detour!.totalDistanceKm).toBeGreaterThan(normal!.totalDistanceKm);
  });

  it('otoyol (fastest) vs ekonomik rota tercihi ve geçit/rakım fiziği çalışır', () => {
    const fast = findRoute('duzce', 'bolu', undefined, { preference: 'fastest' });
    const econ = findRoute('duzce', 'bolu', undefined, { preference: 'economic' });
    expect(fast).not.toBeNull();
    expect(econ).not.toBeNull();
    expect(fast!.estimatedTollCost).toBeGreaterThan(0);
    expect(econ!.estimatedTollCost).toBe(0);
    expect(fast!.estimatedHours).toBeLessThan(econ!.estimatedHours);
  });

  it('ADR belgesi olmayan şoför tanker yükünü taşıyamaz, eğitim alınca taşıyabilir (M5)', () => {
    const state = createInitialState(55);
    state.money = 12000000;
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

  it('takograf Zor (Gerçekçi) modda 9 saat sürüşten sonra zorunlu dinlenmeye girer (M5)', () => {
    const state = createInitialState(66, 'realistic');
    state.money = 12000000;
    foundCompany(state, 'Anadolu A.Ş.', 'istanbul');
    state.drivers['player'].cityId = 'istanbul';
    const trk = buyTruck(state, 'anadolu_1840', 'istanbul');
    const trl = buyTrailer(state, 'curtainsider', 'istanbul');
    attachTrailer(state, trk.createdId!, trl.createdId!);
    assignDriver(state, trk.createdId!, 'player');

    // Uzun mesafe sefer (İstanbul -> Van)
    const longJob = {
      id: 'long_job',
      originCityId: 'istanbul',
      destCityId: 'van',
      cargoName: 'Test Yükü',
      trailerType: 'curtainsider' as const,
      distanceKm: 1600,
      grossReward: 40000,
      tractorOnlyReward: 31200,
      freelancerReward: 14000,
      expiresAtHour: 100,
    };
    state.marketJobs['long_job'] = { ...longJob };

    expect(dispatchCargoJob(state, trk.createdId!, 'long_job').ok).toBe(true);
    stepSimulation(state, 14);
    expect(state.drivers['player'].restHoursRemaining).toBeGreaterThan(0);

    // Kolay ve Normal modlarda şoförler dinlenmez; Kolay mod 250K ₺ ile başlar
    const easyState = createInitialState(67, 'easy');
    expect(easyState.money).toBe(250000);
    easyState.money = 12000000;
    foundCompany(easyState, 'Kolay A.Ş.', 'istanbul');
    easyState.drivers['player'].cityId = 'istanbul';
    const eTrk = buyTruck(easyState, 'anadolu_1840', 'istanbul');
    const eTrl = buyTrailer(easyState, 'curtainsider', 'istanbul');
    attachTrailer(easyState, eTrk.createdId!, eTrl.createdId!);
    assignDriver(easyState, eTrk.createdId!, 'player');
    easyState.marketJobs['long_job'] = { ...longJob };
    expect(dispatchCargoJob(easyState, eTrk.createdId!, 'long_job').ok).toBe(true);
    stepSimulation(easyState, 14);
    expect(easyState.drivers['player'].restHoursRemaining).toBe(0);
  });

  it('düzenli kontrat imzalanıp tamamlanınca prim ve itibar verir (M5)', () => {
    const state = createInitialState(77);
    state.money = 12000000;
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
    stepSimulation(state, 16);
    expect(state.activeContracts[cntId]).toBeUndefined();
    expect(state.stats.completedContracts).toBe(1);
    expect(state.reputation).toBeGreaterThanOrEqual(8);
  });

  it('garaj kapasitesi, banka kredisi, kritik uyarı ve v4 kayıt göçü çalışır', () => {
    const state = createInitialState(10);
    state.money = 25000000;
    state.reputation = 30;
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
    expect(restored.saveVersion).toBe(8);
  });

  it('dorsesiz (müşteri dorseli) çekici işi alınabilir ve tamamlanabilir (M5.5)', () => {
    const state = createInitialState(88);
    state.money = 12000000;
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
    stepSimulation(state, 16);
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
    state.money = 25000000;
    foundCompany(state, 'Oto Lojistik', 'amasya');

    // Sv.1'de müdür atanamaz
    expect(hireBranchManager(state, 'amasya').error).toBe('requires_garage_level_2');

    // Sv.2'ye yükselt ve müdür ata
    expect(upgradeBranchGarage(state, 'amasya').ok).toBe(true);
    expect(hireBranchManager(state, 'amasya').ok).toBe(true);
    setBranchManagePlayerDriver(state, 'amasya', true);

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
    state.money = 25000000;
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
    stepSimulation(state, 16);
    expect(state.activeTenders[tndId].completedTrips).toBe(1);

    const mkt = computeMarketShare(state);
    expect(mkt.entries.length).toBe(17);
    expect(mkt.playerRank).toBeGreaterThanOrEqual(1);
    expect(mkt.playerRank).toBeLessThanOrEqual(17);
  });

  it('kariyer başarımları otomatik kilidi açar (M7)', () => {
    const state = createInitialState(107);
    state.money = 15000000;
    foundCompany(state, 'Başarım A.Ş.', 'amasya');
    upgradeBranchGarage(state, 'amasya');
    hireBranchManager(state, 'amasya');
    setBranchManagePlayerDriver(state, 'amasya', true);

    const unlocked = evaluateAchievements(state);
    expect(unlocked).toContain('ach_company_founded');
    expect(unlocked).toContain('ach_first_manager');
    expect(unlocked).toContain('ach_millionaire');
  });

  it('şube müdürü atandığında runBranchManagers anında boş aracı sefere çıkarır (M7 fix)', () => {
    const state = createInitialState(108);
    state.money = 25000000;
    foundCompany(state, 'Anında Oto A.Ş.', 'amasya');
    upgradeBranchGarage(state, 'amasya');
    const trk = buyTruck(state, 'anadolu_1840', 'amasya');
    const trl = buyTrailer(state, 'curtainsider', 'amasya');
    attachTrailer(state, trk.createdId!, trl.createdId!);
    assignDriver(state, trk.createdId!, 'player');

    expect(hireBranchManager(state, 'amasya').ok).toBe(true);
    setBranchManagePlayerDriver(state, 'amasya', true);
    runBranchManagers(state);
    expect(state.trucks[trk.createdId!].activeTripId).not.toBeNull();
  });

  it('geciken kredi taksidi bakiye yeterli olunca manuel ödenebilir (v1.1.0)', () => {
    const state = createInitialState(110);
    state.reputation = 30;
    const res = takeLoan(state, 'small_business');
    expect(res.ok).toBe(true);
    const loanId = res.createdId!;

    // Parayı sıfırla ve 1 ay ilerlet -> taksit gecikmeli
    state.money = 0;
    stepSimulation(state, 24 * 31);
    expect(state.loans[loanId].missedPayments).toBeGreaterThanOrEqual(1);

    // Bakiye ekle ve geciken taksidi manuel öde
    state.money = 200000;
    const payRes = payOverdueLoanInstallment(state, loanId);
    expect(payRes.ok).toBe(true);
    expect(state.loans[loanId].missedPayments).toBe(0);
  });

  it('şube müdürü uygun dorseli tırı spot iş yerine aktif kontrat çıkış şehrine yönlendirir (v1.1.0)', () => {
    const state = createInitialState(111);
    state.money = 25000000;
    foundCompany(state, 'Kontrat Öncelik A.Ş.', 'amasya');
    upgradeBranchGarage(state, 'amasya');
    hireBranchManager(state, 'amasya');
    setBranchManagePlayerDriver(state, 'amasya', true);

    const trk = buyTruck(state, 'anadolu_1840', 'amasya');
    const trl = buyTrailer(state, 'curtainsider', 'amasya');
    attachTrailer(state, trk.createdId!, trl.createdId!);
    assignDriver(state, trk.createdId!, 'player');

    // Ankara çıkışlı aktif kontrat ekle (tır Amasya'da!)
    state.activeContracts['cnt_priority'] = {
      id: 'cnt_priority',
      clientName: 'Öncelikli Firma',
      originCityId: 'ankara',
      destCityId: 'istanbul',
      cargoName: 'Palet',
      trailerType: 'curtainsider',
      distanceKm: 450,
      requiredTrips: 3,
      completedTrips: 0,
      inTransitTrips: 0,
      rewardPerTrip: 12000,
      completionBonus: 15000,
      penaltyFee: 10000,
      deadlineTotalHours: 500,
    };

    runBranchManagers(state);
    const tripId = state.trucks[trk.createdId!].activeTripId;
    expect(tripId).not.toBeNull();
    // Tır Ankara'ya doğru yönlendirilmeli (boş nakil veya Ankara'ya giden yük)
    expect(state.activeTrips[tripId!].destCityId).toBe('ankara');
  });

  it('tamamlanmayan kontrat süresi dolduğunda itibar düşer (v1.1.0)', () => {
    const state = createInitialState(112);
    state.reputation = 20;
    state.activeContracts['cnt_fail'] = {
      id: 'cnt_fail',
      clientName: 'Ceza Test A.Ş.',
      originCityId: 'amasya',
      destCityId: 'samsun',
      cargoName: 'Test',
      trailerType: 'curtainsider',
      distanceKm: 130,
      requiredTrips: 2,
      completedTrips: 0,
      inTransitTrips: 0,
      rewardPerTrip: 5000,
      completionBonus: 3000,
      penaltyFee: 6000,
      deadlineTotalHours: 10,
    };

    stepSimulation(state, 30);
    expect(state.activeContracts['cnt_fail']).toBeUndefined();
    expect(state.reputation).toBeLessThan(20);
  });

  it('test modu 100.000.000 ₺ ile, normal kariyer 150.000 ₺ ile başlar (v1.2.0)', () => {
    const career = createInitialState(120, 'career');
    const testMode = createInitialState(120, 'test');
    expect(career.money).toBe(150000);
    expect(career.gameMode).toBe('career');
    expect(testMode.money).toBe(100000000);
    expect(testMode.gameMode).toBe('test');
  });

  it('işçi şoföre sefer tamamlanınca mesafeye oranlı 2.000-4.000 ₺ prim ödenir ve yükleme süresi işler (v1.2.0)', () => {
    const state = createInitialState(121, 'test');
    state.money = 15000000;
    foundCompany(state, 'Prim Test A.Ş.', 'amasya');
    const trk = buyTruck(state, 'anadolu_1840_used', 'amasya');
    const trl = buyTrailer(state, 'curtainsider', 'amasya', true);
    const drv = hireDriver(state, 'amasya');
    attachTrailer(state, trk.createdId!, trl.createdId!);
    assignDriver(state, trk.createdId!, drv.createdId!);

    state.marketJobs['bonus_job'] = {
      id: 'bonus_job',
      originCityId: 'amasya',
      destCityId: 'samsun',
      cargoName: 'Prim Test Yükü',
      trailerType: 'curtainsider',
      distanceKm: 130,
      grossReward: 8000,
      tractorOnlyReward: 6500,
      freelancerReward: 2000,
      expiresAtHour: 100,
    };

    const res = dispatchCargoJob(state, trk.createdId!, 'bonus_job');
    expect(res.ok).toBe(true);
    const trip = state.activeTrips[res.createdId!];
    expect(trip.loadingHoursRemaining).toBeGreaterThan(0);
    expect(trip.driverBonus).toBeGreaterThanOrEqual(2000);
    expect(trip.driverBonus).toBeLessThanOrEqual(4000);

    // 1 saat sonra hala yüklemede olduğu için traveledKm 0 olmalı
    stepSimulation(state, 1);
    expect(state.activeTrips[res.createdId!].traveledKm).toBe(0);

    // 16 saat sonra sefer tamamlanmış ve şoför primi maaş/prim giderine yazılmış olmalı
    stepSimulation(state, 16);
    expect(state.stats.completedJobs).toBe(1);
    expect(state.stats.totalSalaryCost).toBeGreaterThanOrEqual(2000);
  });

  it('TÜİK 2024 GSYH ve şoför/şirket itibarı iş ilanlarını ölçekler', () => {
    const nonJunction = CITIES.filter((c) => !c.isJunction);
    expect(nonJunction.every((c) => (c.gdpPerCapitaTL ?? 0) > 100000)).toBe(true);

    const state = createInitialState(77, 'career');
    const baseMul = computeOpportunityMultiplier(state);
    expect(baseMul).toBe(1);

    state.drivers['player'].level = 4;
    state.drivers['player'].completedJobs = 15;
    state.reputation = 25;
    const expMul = computeOpportunityMultiplier(state);
    expect(expMul).toBeGreaterThan(baseMul);

    state.money = 2000000;
    foundCompany(state, 'Anadolu Test A.Ş.', 'ankara');
    state.reputation = 75;
    const compMul = computeOpportunityMultiplier(state);
    expect(compMul).toBeGreaterThan(expMul);

    state.marketJobs = {};
    refreshMarket(state);
    const istCount = Object.values(state.marketJobs).filter((j) => j.originCityId === 'istanbul').length;
    const urfaCount = Object.values(state.marketJobs).filter((j) => j.originCityId === 'sanliurfa').length;
    expect(istCount).toBeGreaterThan(urfaCount);
  });

  it('şoför ve müdür pazarları çalışır, müdür kurucu şoförü yalnızca seçilirse yönetir', () => {
    const state = createInitialState(88, 'test');
    foundCompany(state, 'Anadolu Pazar A.Ş.', 'ankara');
    upgradeBranchGarage(state, 'ankara');

    expect((state.driverMarket ?? []).length).toBeGreaterThan(2);
    expect((state.managerMarket ?? []).length).toBeGreaterThan(2);

    const cand = state.driverMarket![state.driverMarket!.length - 1];
    const hDrv = hireDriver(state, 'ankara', cand.id);
    expect(hDrv.ok).toBe(true);
    expect(state.drivers[hDrv.createdId!].level).toBe(cand.level);
    expect(state.drivers[hDrv.createdId!].monthlySalary).toBe(cand.monthlySalary);

    const mCand = state.managerMarket![0];
    const hMgr = hireBranchManager(state, 'ankara', mCand.id);
    expect(hMgr.ok).toBe(true);
    expect(state.branches['ankara'].managerBonusType).toBe(mCand.bonusType);
    expect(state.branches['ankara'].managePlayerDriver).toBe(false);

    // Kurucu şoförün tırını kur ve varsayılan (false) iken müdürün sevk etmediğini doğrula
    state.drivers['player'].cityId = 'ankara';
    const trk = buyTruck(state, 'anadolu_1840', 'ankara');
    const trl = buyTrailer(state, 'curtainsider', 'ankara');
    attachTrailer(state, trk.createdId!, trl.createdId!);
    expect(assignDriver(state, trk.createdId!, 'player').ok).toBe(true);

    runBranchManagers(state);
    expect(state.trucks[trk.createdId!].activeTripId).toBeNull();

    // Seçenek açıldığında müdür kurucu şoförü de sevk eder
    setBranchManagePlayerDriver(state, 'ankara', true);
    runBranchManagers(state);
    expect(state.trucks[trk.createdId!].activeTripId).not.toBeNull();
  });

  it('v2.0: Gerçekçi mod, AETR 56s/90s sınırı, tamirhane 20/100 indirimi, tazminat ve şube satışı çalışır', () => {
    const state = createInitialState(202, 'realistic');
    expect(state.gameMode).toBe('realistic');
    state.money = 50000000;
    foundCompany(state, 'Gerçekçi A.Ş.', 'ankara');
    upgradeBranchGarage(state, 'ankara');
    upgradeBranchGarage(state, 'ankara');

    // Haftalık 56s ve iki haftalık 90s AETR aşım engeli
    const p = state.drivers['player'];
    p.weeklyDriveHours = 53;
    expect(canDriverTakeTripHours(state, p, 5).error).toBe('exceeds_weekly_hours');
    expect(canDriverTakeTripHours(state, p, 2).ok).toBe(true);
    p.prevWeekDriveHours = 56;
    p.weeklyDriveHours = 32;
    expect(canDriverTakeTripHours(state, p, 5).error).toBe('exceeds_biweekly_hours');
    expect(canDriverTakeTripHours(state, p, 2).ok).toBe(true);
    p.prevWeekDriveHours = 0;
    p.weeklyDriveHours = 0;

    // Boş nakil (deadhead) dahil 56s/90s sınırına uyar
    const dhTrk = buyTruck(state, 'anadolu_1840', 'ankara');
    p.cityId = 'ankara';
    assignDriver(state, dhTrk.createdId!, 'player');
    p.weeklyDriveHours = 55.8;
    expect(dispatchDeadhead(state, dhTrk.createdId!, 'istanbul').error).toBe('exceeds_weekly_hours');
    p.weeklyDriveHours = 0;

    // Tamirhane 12M + Makine Ustası: 100 birim dış servis vs 20 birim + usta indirimi
    const ext = computeRepairCost(state, 50, 'ankara');
    expect(ext.isOwnWorkshop).toBe(false);
    expect(buildBranchWorkshop(state, 'ankara').ok).toBe(true);
    const ownNoMech = computeRepairCost(state, 50, 'ankara');
    expect(ownNoMech.isOwnWorkshop).toBe(true);
    expect(ownNoMech.cost).toBe(Math.round(ext.cost * 0.2));
    expect(hireBranchMechanic(state, 'ankara').ok).toBe(true);
    const ownWithMech = computeRepairCost(state, 50, 'ankara');
    expect(ownWithMech.cost).toBeLessThan(ownNoMech.cost);

    // Müdür 1 yıllık maaş tazminatı
    expect(hireBranchManager(state, 'ankara').ok).toBe(true);
    const sal = state.branches['ankara'].managerSalary!;
    const beforeFire = state.money;
    expect(fireBranchManager(state, 'ankara').ok).toBe(true);
    expect(beforeFire - state.money).toBe(sal * 12);

    // Şube satışı + çekici/dorse satışı + Dengeli rota
    expect(openBranch(state, 'izmir').ok).toBe(true);
    const beforeSell = state.money;
    expect(sellBranch(state, 'izmir').ok).toBe(true);
    expect(state.branches['izmir']).toBeUndefined();
    expect(state.money).toBeGreaterThan(beforeSell);

    const sTrk = buyTruck(state, 'anadolu_1840', 'ankara');
    const sTrl = buyTrailer(state, 'curtainsider', 'ankara');
    const mBefore = state.money;
    expect(sellTruck(state, sTrk.createdId!).ok).toBe(true);
    expect(sellTrailer(state, sTrl.createdId!).ok).toBe(true);
    expect(state.money).toBeGreaterThan(mBefore);
    expect(findRoute('duzce', 'bolu', undefined, { preference: 'balanced' })).not.toBeNull();
  });

  it('v2.1: 24s bekleme=otomatik izin, manuel tatil senkronu, gecikme cezası, logo ve Hayat Modu çalışır', () => {
    const state = createInitialState(303, 'realistic');
    state.money = 20000000;
    foundCompany(state, 'Kartal Lojistik', 'ankara', '🦅');
    expect(state.companyLogo).toBe('🦅');

    const p = state.drivers['player'];
    p.weeklyDriveHours = 56;
    p.consecutiveDriveDays = 6;
    expect(canDriverTakeTripHours(state, p, 2).ok).toBe(false);
    expect(getDriverStatusInfo(state, p).canTakeJob).toBe(false);

    // 24 saat şehirde bekleme otomatik haftalık izin sayılır ve sürücüyü yeniden müsait yapar
    stepSimulation(state, 25);
    expect(p.weeklyDriveHours).toBe(0);
    expect(getDriverStatusInfo(state, p).canTakeJob).toBe(true);

    // Manuel 24s tatil modu
    expect(takeManualWeeklyLeave(state, 'player').ok).toBe(true);
    expect(getDriverStatusInfo(state, p).code).toBe('on_leave');
    expect(canDriverTakeTripHours(state, p, 2).error).toBe('driver_on_leave');
    stepSimulation(state, 24);
    expect(getDriverStatusInfo(state, p).code).toBe('available');

    // 6/6 ve 7/6 sürüş gününde iş kabul edilmez
    p.consecutiveDriveDays = 6;
    expect(canDriverTakeTripHours(state, p, 2).error).toBe('driver_needs_weekly_rest');
    p.consecutiveDriveDays = 7;
    expect(canDriverTakeTripHours(state, p, 2).error).toBe('driver_needs_weekly_rest');
    p.consecutiveDriveDays = 0;

    // Hayat Modu: profil, %90+ ilişkide evlilik ve 2. evden kira getirisi
    enableLifeMode(state, 'Mehmet Kaya', 'male', 30);
    expect(state.life?.housing).toBe('rent');
    expect(state.life?.monthlyRent).toBeGreaterThan(0);
    expect(meetPartner(state).ok).toBe(true);
    state.life!.relationshipLevel = 92;
    expect(marryPartner(state).ok).toBe(true);
    expect(state.life?.relationshipStatus).toBe('married');
    expect(buyLifeAsset(state, 'asset_house').ok).toBe(true);
    expect(state.life?.housing).toBe('owned');
    expect(state.life?.monthlyRent).toBe(0);
    expect(buyLifeAsset(state, 'asset_house').ok).toBe(true);
    expect(state.life?.assets[1].monthlyIncome).toBe(18000);
  });
});
