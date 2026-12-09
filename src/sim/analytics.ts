import { ECONOMY, GARAGE_LEVELS, INSURANCE_TIER_MAP } from '../data/economy';
import type { AlertSeverity, FinancialForecast, GameState, LiveAlert, MarketShareEntry } from './types';

function formatShortDate(state: GameState): string {
  const c = state.calendar;
  return `${String(c.day).padStart(2, '0')}.${String(c.month).padStart(2, '0')}.${c.year}`;
}

export function pushNotification(
  state: GameState,
  severity: AlertSeverity,
  title: string,
  message: string
): void {
  state.nextEntitySeq += 1;
  state.notifications.unshift({
    id: `ntf_${state.nextEntitySeq}`,
    severity,
    title,
    message,
    gameDate: formatShortDate(state),
    totalHours: state.calendar.totalHours,
  });
  if (state.notifications.length > 60) {
    state.notifications.length = 60;
  }
}

export function computeForecast(state: GameState): FinancialForecast {
  let nextMonthSalaries = 0;
  for (const d of Object.values(state.drivers)) {
    if (!d.isPlayer && d.monthlySalary > 0) {
      nextMonthSalaries += d.monthlySalary;
    }
  }

  let nextMonthBranchUpkeep = 0;
  for (const b of Object.values(state.branches)) {
    nextMonthBranchUpkeep += GARAGE_LEVELS[b.garageLevel].monthlyUpkeep;
    if (b.managerId) {
      nextMonthSalaries += ECONOMY.branchManagerMonthlySalary;
    }
  }

  let nextMonthLoanPayments = 0;
  for (const loan of Object.values(state.loans)) {
    nextMonthLoanPayments += Math.min(loan.monthlyPayment, loan.remainingBalance);
  }

  const insDef = INSURANCE_TIER_MAP[state.insuranceTier ?? 'standard'];
  const nextMonthTruckFixed = Object.keys(state.trucks).length * insDef.monthlyCostPerTruck;
  const nextMonthTotalFixed = nextMonthSalaries + nextMonthBranchUpkeep + nextMonthTruckFixed + nextMonthLoanPayments;

  const recent = state.history.slice(-3);
  let avgMonthlyRevenue = state.currentMonthRevenue;
  let avgMonthlyExpenses = state.currentMonthExpenses;
  if (recent.length > 0) {
    avgMonthlyRevenue = Math.round(
      recent.reduce((sum, s) => sum + s.revenue, 0) / recent.length
    );
    avgMonthlyExpenses = Math.round(
      recent.reduce((sum, s) => sum + s.expenses, 0) / recent.length
    );
  }
  const avgMonthlyNet = avgMonthlyRevenue - avgMonthlyExpenses;

  let cashRunwayMonths: number | null = null;
  if (avgMonthlyNet < 0) {
    cashRunwayMonths = state.money <= 0 ? 0 : Number((state.money / Math.abs(avgMonthlyNet)).toFixed(1));
  } else if (nextMonthTotalFixed > 0 && state.money < nextMonthTotalFixed) {
    cashRunwayMonths = Number(Math.max(0, state.money / nextMonthTotalFixed).toFixed(1));
  }

  const trucks = Object.values(state.trucks);
  const busyTrucks = trucks.filter((t) => Boolean(t.activeTripId)).length;
  const fleetUtilizationPct =
    trucks.length > 0 ? Math.round((busyTrucks / trucks.length) * 100) : 0;

  const totalKm = state.stats.totalCargoKm + state.stats.totalDeadheadKm;
  const deadheadRatioPct =
    totalKm > 0 ? Number(((state.stats.totalDeadheadKm / totalKm) * 100).toFixed(1)) : 0;

  const idleTrucksOutsideGarage = trucks.filter(
    (t) => !t.activeTripId && !state.branches[t.cityId]
  ).length;

  return {
    nextMonthSalaries,
    nextMonthBranchUpkeep,
    nextMonthTruckFixed,
    nextMonthLoanPayments,
    nextMonthTotalFixed,
    avgMonthlyRevenue,
    avgMonthlyExpenses,
    avgMonthlyNet,
    cashRunwayMonths,
    fleetUtilizationPct,
    deadheadRatioPct,
    idleTrucksOutsideGarage,
  };
}

export function computeLiveAlerts(state: GameState): LiveAlert[] {
  const alerts: LiveAlert[] = [];
  const fc = computeForecast(state);

  // --- KRİTİK UYARILAR ---
  if (state.money < 0) {
    alerts.push({
      id: 'crit_negative_cash',
      severity: 'critical',
      title: 'Nakit Bakiye Eksiye Düştü!',
      message: `Hesabın ${Math.round(state.money).toLocaleString('tr-TR')} ₺ seviyesinde. Acil sefer tamamla veya kredi değerlendir.`,
      targetTab: 'finance',
    });
  } else if (fc.nextMonthTotalFixed > 0 && state.money < fc.nextMonthTotalFixed && state.calendar.day >= 22) {
    alerts.push({
      id: 'crit_upcoming_bills',
      severity: 'critical',
      title: 'Ay Başı Sabit Gider Riski',
      message: `Ayın 1'inde ${fc.nextMonthTotalFixed.toLocaleString('tr-TR')} ₺ gider kesilecek; mevcut nakit yetersiz.`,
      targetTab: 'finance',
    });
  }

  const overdueLoans = Object.values(state.loans).filter((l) => l.missedPayments > 0);
  if (overdueLoans.length > 0) {
    alerts.push({
      id: 'crit_overdue_loan',
      severity: 'critical',
      title: 'Geciken Kredi Taksiti',
      message: `${overdueLoans.length} kredide aksayan taksit var. Kredi notun düşüyor (${state.creditScore}/100).`,
      targetTab: 'finance',
    });
  }

  for (const cnt of Object.values(state.activeContracts)) {
    const hoursLeft = cnt.deadlineTotalHours - state.calendar.totalHours;
    if (hoursLeft <= 72 && cnt.completedTrips < cnt.requiredTrips) {
      alerts.push({
        id: `crit_contract_${cnt.id}`,
        severity: 'critical',
        title: 'Kontrat Süresi Doluyor!',
        message: `${cnt.clientName} kontratı için ${Math.max(1, Math.ceil(hoursLeft / 24))} gün kaldı (${cnt.completedTrips}/${cnt.requiredTrips}).`,
        targetTab: 'jobs',
      });
    }
  }

  for (const tnd of Object.values(state.activeTenders)) {
    const hoursLeft = tnd.deadlineTotalHours - state.calendar.totalHours;
    if (hoursLeft <= 96 && tnd.completedTrips < tnd.requiredTrips) {
      alerts.push({
        id: `crit_tender_${tnd.id}`,
        severity: 'critical',
        title: 'İhale Süresi Doluyor!',
        message: `${tnd.title} için ${Math.max(1, Math.ceil(hoursLeft / 24))} gün kaldı (${tnd.completedTrips}/${tnd.requiredTrips}).`,
        targetTab: 'jobs',
      });
    }
  }

  // --- UYARILAR ---
  for (const ev of Object.values(state.roadEvents)) {
    const label =
      ev.status === 'closed'
        ? 'Kapandı (Alternatif rota aktif)'
        : ev.status === 'slow'
          ? 'Yoğun kar/tipi (%50 yavaşlama)'
          : 'Kar fırtınası yaklaşıyor (Ön uyarı)';
    alerts.push({
      id: `warn_road_${ev.id}`,
      severity: 'warning',
      title: `Geçit Durumu: ${ev.passName}`,
      message: label,
      targetTab: 'jobs',
    });
  }

  if (state.fuelPricePerLiter >= 50) {
    alerts.push({
      id: 'warn_high_fuel',
      severity: 'warning',
      title: 'Yüksek Akaryakıt Fiyatı',
      message: `Mazot ${state.fuelPricePerLiter.toFixed(1)} ₺/L seviyesinde. Boş dönüşleri azalt ve Eko sürüş eğitimi düşün.`,
      targetTab: 'finance',
    });
  }

  if (fc.idleTrucksOutsideGarage > 0) {
    alerts.push({
      id: 'warn_parking_fee',
      severity: 'warning',
      title: 'Garaj Dışında Bekleyen Araç',
      message: `${fc.idleTrucksOutsideGarage} çekici garaj olmayan şehirde günlük park ücreti ödüyor.`,
      targetTab: 'fleet',
    });
  }

  const idleReadyTrucks = Object.values(state.trucks).filter(
    (t) => !t.activeTripId && t.driverId && t.trailerId
  ).length;
  if (idleReadyTrucks > 0) {
    alerts.push({
      id: 'warn_idle_ready_trucks',
      severity: 'warning',
      title: 'Sefere Hazır Boş Tır',
      message: `${idleReadyTrucks} tır yük bekliyor.`,
      targetTab: 'jobs',
    });
  }

  return alerts;
}


/**
 * M6: Oyuncu + 7 simüle rakip firma için canlı Türkiye Pazar Payı Sıralaması.
 */
export function computeMarketShare(state: GameState): {
  entries: MarketShareEntry[];
  playerRank: number;
  playerSharePct: number;
} {
  const playerScore = Math.max(
    1,
    Math.round(state.playerMarketScore + Object.keys(state.trucks).length * 14 + state.reputation * 0.8)
  );

  const raw: Omit<MarketShareEntry, 'sharePct'>[] = [
    ...state.rivals.map((r) => ({
      id: r.id,
      name: r.name,
      region: r.region,
      isPlayer: false,
      score: Math.max(1, Math.round(r.score)),
      truckCount: r.truckCount,
    })),
    {
      id: 'player_company',
      name: state.companyName ?? 'Serbest Şoför (Sen)',
      region: 'Türkiye Geneli',
      isPlayer: true,
      score: playerScore,
      truckCount: Object.keys(state.trucks).length,
    },
  ];

  const totalScore = raw.reduce((s, e) => s + e.score, 0) || 1;
  const entries: MarketShareEntry[] = raw
    .map((e) => ({
      ...e,
      sharePct: Number(((e.score / totalScore) * 100).toFixed(1)),
    }))
    .sort((a, b) => b.score - a.score);

  const idx = entries.findIndex((e) => e.isPlayer);
  return {
    entries,
    playerRank: idx >= 0 ? idx + 1 : entries.length,
    playerSharePct: idx >= 0 ? entries[idx].sharePct : 0,
  };
}
