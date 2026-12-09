import type { DriverCert, GarageLevel, InsuranceTier, LoanPackageId, Season, TrailerType } from '../sim/types';

export interface InsuranceTierDef {
  id: InsuranceTier;
  name: string;
  monthlyCostPerTruck: number;
  accidentCoveragePct: number;
  breakdownCoveragePct: number;
  description: string;
}

export const INSURANCE_TIERS: readonly InsuranceTierDef[] = [
  {
    id: 'basic',
    name: 'Zorunlu Trafik + MTV',
    monthlyCostPerTruck: 18000,
    accidentCoveragePct: 0,
    breakdownCoveragePct: 0,
    description: 'En düşük aylık prim; kaza ve arıza hasarlarını karşılamaz.',
  },
  {
    id: 'standard',
    name: 'Standart Kasko',
    monthlyCostPerTruck: 32000,
    accidentCoveragePct: 0.70,
    breakdownCoveragePct: 0.50,
    description: 'Kazaların %70’ini, yolda arıza kurtarma/tamirinin %50’sini karşılar.',
  },
  {
    id: 'premium',
    name: 'Tam Kasko + Yol Yardım',
    monthlyCostPerTruck: 48000,
    accidentCoveragePct: 0.90,
    breakdownCoveragePct: 0.85,
    description: 'Kazaların %90’ını ve arızaların %85’ini karşılayarak nakit krizini önler.',
  },
] as const;

export const INSURANCE_TIER_MAP: Record<InsuranceTier, InsuranceTierDef> = Object.fromEntries(
  INSURANCE_TIERS.map((t) => [t.id, t])
) as Record<InsuranceTier, InsuranceTierDef>;

export interface GarageLevelDef {
  level: GarageLevel;
  name: string;
  capacity: number;
  discountRate: number;
  upgradeCost: number;
  monthlyUpkeep: number;
}

export const GARAGE_LEVELS: Record<GarageLevel, GarageLevelDef> = {
  1: { level: 1, name: 'Küçük Garaj', capacity: 3, discountRate: 0, upgradeCost: 0, monthlyUpkeep: 18000 },
  2: { level: 2, name: 'Bölge Terminali', capacity: 6, discountRate: 0.10, upgradeCost: 650000, monthlyUpkeep: 38000 },
  3: { level: 3, name: 'Lojistik Üssü', capacity: 12, discountRate: 0.20, upgradeCost: 1400000, monthlyUpkeep: 75000 },
};

export interface LoanPackageDef {
  id: LoanPackageId;
  name: string;
  principal: number;
  termMonths: number;
  annualInterestRate: number;
  minCreditScore: number;
  minReputation: number;
  requiresCompany: boolean;
}

export const LOAN_PACKAGES: readonly LoanPackageDef[] = [
  {
    id: 'small_business',
    name: '1. Seviye — Esnaf / İlk Çekici Kredisi',
    principal: 1500000,
    termMonths: 30,
    annualInterestRate: 0.26,
    minCreditScore: 0,
    minReputation: 30,
    requiresCompany: false,
  },
  {
    id: 'fleet_expansion',
    name: '2. Seviye — Filo Genişletme Kredisi',
    principal: 3500000,
    termMonths: 36,
    annualInterestRate: 0.23,
    minCreditScore: 75,
    minReputation: 50,
    requiresCompany: true,
  },
  {
    id: 'logistics_investment',
    name: '3. Seviye — Lojistik Yatırım Kredisi',
    principal: 6500000,
    termMonths: 48,
    annualInterestRate: 0.20,
    minCreditScore: 85,
    minReputation: 70,
    requiresCompany: true,
  },
] as const;

export const LOAN_PACKAGE_MAP: Record<LoanPackageId, LoanPackageDef> = Object.fromEntries(
  LOAN_PACKAGES.map((p) => [p.id, p])
) as Record<LoanPackageId, LoanPackageDef>;

export interface DriverCertDef {
  id: DriverCert;
  name: string;
  shortLabel: string;
  trainingCost: number;
  description: string;
}

export const DRIVER_CERTS: readonly DriverCertDef[] = [
  { id: 'reefer', name: 'Soğuk Zincir (Frigo)', shortLabel: 'Frigo', trainingCost: 18000, description: 'Frigorifik dorse ile gıda/ilaç taşımacılığı' },
  { id: 'adr', name: 'ADR Tehlikeli Madde', shortLabel: 'ADR', trainingCost: 26000, description: 'Tanker/ADR yükleri için zorunlu belge' },
  { id: 'heavy', name: 'Ağır Nakliye Belgesi', shortLabel: 'Ağır', trainingCost: 32000, description: 'Lowbed ile iş makinesi ve ağır yük' },
  { id: 'eco', name: 'Ekonomik Sürüş', shortLabel: 'Eko', trainingCost: 22000, description: 'Yakıt tüketimini %8 azaltır' },
] as const;

export const DRIVER_CERT_MAP: Record<DriverCert, DriverCertDef> = Object.fromEntries(
  DRIVER_CERTS.map((c) => [c.id, c])
) as Record<DriverCert, DriverCertDef>;

export const TRAILER_REQUIRED_CERT: Partial<Record<TrailerType, DriverCert>> = {
  reefer: 'reefer',
  tanker: 'adr',
  lowbed: 'heavy',
};

export const TRAILER_LOADING_HOURS: Record<TrailerType, number> = {
  curtainsider: 3.5,
  tipper: 3.0,
  reefer: 4.0,
  tanker: 4.5,
  lowbed: 5.5,
};

export const CONTRACT_CLIENTS: readonly string[] = [
  'Bursa Otomotiv Sanayi A.Ş.',
  'Mersin Akdeniz Narenciye',
  'Kocaeli Petrokimya Lojistik',
  'Konya Anadolu Tahıl Birliği',
  'Gaziantep İhracat Gıda A.Ş.',
  'İzmir Ege Tekstil Grubu',
  'Ankara Savunma & Makine',
  'Samsun Karadeniz Liman İşl.',
];

export const ECONOMY = {
  startingMoney: 150000,
  easyModeStartingMoney: 250000,
  testModeStartingMoney: 100000000,
  testModeStartingReputation: 25,
  startingCityId: 'amasya',
  startingCreditScore: 65,
  maxActiveLoans: 3,
  freelancerCommissionRate: 0.24,
  tractorOnlyCommissionRate: 0.86,
  baseFuelPricePerLiter: 56,
  minFuelPricePerLiter: 48,
  maxFuelPricePerLiter: 66,
  baseRatePerKm: 41,
  deadheadFuelFactor: 0.82,
  ecoFuelSavingsRate: 0.08,
  tachographContinuousMaxHours: 4.5,
  tachographShortBreakHours: 0.75,
  tachographMaxDriveHours: 9,
  tachographRestHours: 9,
  tachographWeeklyMaxHours: 56,
  tachographBiweeklyMaxHours: 90,
  weeklyRestHours: 24,
  maxConsecutiveDriveDays: 6,
  workshopBuildCost: 12000000,
  externalRepairCostPerPct: 1100,
  workshopRepairBaseFactor: 0.2,
  branchSellRefundRate: 0.65,
  driverTransferCostBase: 1400,
  driverTransferCostPerKm: 2.2,
  driverTransferSpeedKmh: 75,
  hiredDriverBaseSalary: 28000,
  hiredDriverSignOnFee: 15000,
  driverTripBonusMin: 2000,
  driverTripBonusMax: 4000,
  truckMonthlyFixedCost: 32000,
  highwayTollPerKm: 3.0,
  borderCargoMultiplier: 1.18,
  borderCustomsExtraHours: 1.5,
  branchOpenCost: 350000,
  parkingDailyFee: 750,
  maintenanceCostPerKm: 3.2,
  maxMarketJobs: 95,
  jobExpiryHours: 48,
  maxContractOffers: 6,
  maxActiveContracts: 4,
  maxActiveTenders: 2,
  branchManagerSignOnFee: 75000,
  branchManagerMonthlySalary: 95000,
  hubBonusRate: 0.12,
} as const;

/**
 * Şoför sefer primi (2.000 ₺ - 4.000 ₺ arası, mesafeye oranlı).
 */
export function calculateDriverTripBonus(distanceKm: number): number {
  const ratio = Math.max(0, Math.min(1, (distanceKm - 200) / 1000));
  const raw = ECONOMY.driverTripBonusMin + ratio * (ECONOMY.driverTripBonusMax - ECONOMY.driverTripBonusMin);
  return Math.round(raw / 50) * 50;
}

export const SEASON_MULTIPLIERS: Record<Season, { speed: number; reeferDemand: number; tipperDemand: number }> = {
  spring: { speed: 1.0, reeferDemand: 1.0, tipperDemand: 1.1 },
  summer: { speed: 1.0, reeferDemand: 1.20, tipperDemand: 1.0 },
  autumn: { speed: 0.96, reeferDemand: 1.05, tipperDemand: 1.15 },
  winter: { speed: 0.86, reeferDemand: 0.95, tipperDemand: 0.9 },
};

export const CARGO_NAMES: Record<TrailerType, readonly string[]> = {
  curtainsider: ['Otomotiv Yedek Parça', 'Tekstil Kumaş', 'Beyaz Eşya', 'Paletli Gıda', 'Mobilya'],
  reefer: ['Yaş Sebze-Meyve', 'Narenciye', 'Dondurulmuş Gıda', 'Süt Ürünleri', 'Medikal Ürün'],
  tipper: ['Buğday / Tahıl', 'İnşaat Çimentosu', 'Mermer Blok', 'Maden Cevheri', 'Çelik Profil'],
  tanker: ['Motorin Sevkiyatı', 'Endüstriyel Kimyasal', 'Sıvı Yağ', 'LPG Tankeri'],
  lowbed: ['İş Makinesi (Ekskavatör)', 'Trafo Ünitesi', 'Fabrika Presi', 'Rüzgar Türbini Parçası'],
};

export const BORDER_CARGO_NAMES: Record<TrailerType, readonly string[]> = {
  curtainsider: ['Gümrüklü İhracat Yükü', 'T1 Transit Tekstil', 'Uluslararası Konsinye'],
  reefer: ['İhracat Soğuk Zincir', 'Gümrüklü Yaş Meyve-Sebze', 'Transit Donuk Gıda'],
  tipper: ['Sınır Maden İhracatı', 'Dökme Çimento Transit'],
  tanker: ['Uluslararası ADR Tank', 'Sınır Yakıt/Kimyasal Transit'],
  lowbed: ['Sınır Proje Ağır Ekipman', 'İhracat İş Makinesi'],
};

export const DRIVER_FIRST_NAMES: readonly string[] = [
  'Mehmet', 'Ahmet', 'Mustafa', 'Hasan', 'Hüseyin', 'İbrahim', 'Osman', 'Murat',
  'Ramazan', 'Kemal', 'Serkan', 'Emre', 'Burak', 'Gökhan', 'Volkan', 'Selim',
  'Yusuf', 'Ömer', 'Ali', 'İsmail', 'Süleyman', 'Kadir', 'Fatih', 'Hakan',
  'Erkan', 'Sinan', 'Onur', 'Uğur', 'Barış', 'Cem', 'Tolga', 'Okan',
  'Metin', 'Orhan', 'Cengiz', 'Recep', 'Turgut', 'Bülent', 'Yalçın', 'Adem',
  'Salih', 'Halil', 'Bekir', 'Tuncay', 'Alper', 'Kerem', 'Taner', 'Zafer',
];

export const DRIVER_LAST_NAMES: readonly string[] = [
  'Yılmaz', 'Kaya', 'Demir', 'Çelik', 'Şahin', 'Yıldız', 'Arslan', 'Aydın',
  'Öztürk', 'Doğan', 'Kılıç', 'Aslan', 'Çetin', 'Koç', 'Kurt', 'Özdemir',
  'Polat', 'Şimşek', 'Korkmaz', 'Çakır', 'Yalçın', 'Taş', 'Aksoy', 'Güneş',
  'Karaca', 'Erdoğan', 'Bulut', 'Keskin', 'Ünal', 'Turan', 'Güler', 'Avcı',
  'Kaplan', 'Sarı', 'Bozkurt', 'Tekin', 'Baysal', 'Karataş', 'Duman', 'Eren',
  'Uysal', 'Yüksel', 'Altun', 'Güven', 'Başaran', 'Özer', 'Sezer', 'Toprak',
];

export const DRIVER_NAMES: readonly string[] = DRIVER_FIRST_NAMES.flatMap((first, i) =>
  DRIVER_LAST_NAMES.slice(0, 8).map((_, j) => `${first} ${DRIVER_LAST_NAMES[(i * 7 + j * 5) % DRIVER_LAST_NAMES.length]}`)
);
