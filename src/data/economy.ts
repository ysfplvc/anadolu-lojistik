import type { DriverCert, GarageLevel, LoanPackageId, Season, TrailerType } from '../sim/types';

export interface GarageLevelDef {
  level: GarageLevel;
  name: string;
  capacity: number;
  discountRate: number;
  upgradeCost: number;
  monthlyUpkeep: number;
}

export const GARAGE_LEVELS: Record<GarageLevel, GarageLevelDef> = {
  1: { level: 1, name: 'Küçük Garaj', capacity: 3, discountRate: 0, upgradeCost: 0, monthlyUpkeep: 14000 },
  2: { level: 2, name: 'Bölge Terminali', capacity: 6, discountRate: 0.10, upgradeCost: 140000, monthlyUpkeep: 24000 },
  3: { level: 3, name: 'Lojistik Üssü', capacity: 12, discountRate: 0.20, upgradeCost: 260000, monthlyUpkeep: 42000 },
};

export interface LoanPackageDef {
  id: LoanPackageId;
  name: string;
  principal: number;
  termMonths: number;
  annualInterestRate: number;
  minCreditScore: number;
  requiresCompany: boolean;
}

export const LOAN_PACKAGES: readonly LoanPackageDef[] = [
  {
    id: 'small_business',
    name: 'Küçük İşletme Kredisi',
    principal: 150000,
    termMonths: 12,
    annualInterestRate: 0.24,
    minCreditScore: 45,
    requiresCompany: false,
  },
  {
    id: 'fleet_expansion',
    name: 'Filo Genişletme Kredisi',
    principal: 350000,
    termMonths: 18,
    annualInterestRate: 0.22,
    minCreditScore: 60,
    requiresCompany: true,
  },
  {
    id: 'logistics_investment',
    name: 'Lojistik Yatırım Kredisi',
    principal: 750000,
    termMonths: 24,
    annualInterestRate: 0.20,
    minCreditScore: 72,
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
  { id: 'reefer', name: 'Soğuk Zincir (Frigo)', shortLabel: 'Frigo', trainingCost: 12000, description: 'Frigorifik dorse ile gıda/ilaç taşımacılığı' },
  { id: 'adr', name: 'ADR Tehlikeli Madde', shortLabel: 'ADR', trainingCost: 18000, description: 'Tanker/ADR yükleri için zorunlu belge' },
  { id: 'heavy', name: 'Ağır Nakliye Belgesi', shortLabel: 'Ağır', trainingCost: 22000, description: 'Lowbed ile iş makinesi ve ağır yük' },
  { id: 'eco', name: 'Ekonomik Sürüş', shortLabel: 'Eko', trainingCost: 15000, description: 'Yakıt tüketimini %8 azaltır' },
] as const;

export const DRIVER_CERT_MAP: Record<DriverCert, DriverCertDef> = Object.fromEntries(
  DRIVER_CERTS.map((c) => [c.id, c])
) as Record<DriverCert, DriverCertDef>;

export const TRAILER_REQUIRED_CERT: Partial<Record<TrailerType, DriverCert>> = {
  reefer: 'reefer',
  tanker: 'adr',
  lowbed: 'heavy',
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
  startingMoney: 200000,
  startingCityId: 'amasya',
  startingCreditScore: 65,
  maxActiveLoans: 3,
  freelancerCommissionRate: 0.36,
  tractorOnlyCommissionRate: 0.78,
  baseFuelPricePerLiter: 44,
  minFuelPricePerLiter: 38,
  maxFuelPricePerLiter: 56,
  baseRatePerKm: 23,
  deadheadFuelFactor: 0.82,
  ecoFuelSavingsRate: 0.08,
  tachographMaxDriveHours: 9,
  tachographRestHours: 7,
  driverTransferCostBase: 1200,
  driverTransferCostPerKm: 1.8,
  driverTransferSpeedKmh: 75,
  hiredDriverBaseSalary: 28000,
  hiredDriverSignOnFee: 10000,
  branchOpenCost: 90000,
  parkingDailyFee: 450,
  maintenanceCostPerKm: 2.6,
  maxMarketJobs: 340,
  jobExpiryHours: 48,
  maxContractOffers: 6,
  maxActiveContracts: 4,
  maxActiveTenders: 2,
  branchManagerSignOnFee: 25000,
  branchManagerMonthlySalary: 45000,
  hubBonusRate: 0.12,
} as const;

export const SEASON_MULTIPLIERS: Record<Season, { speed: number; reeferDemand: number; tipperDemand: number }> = {
  spring: { speed: 1.0, reeferDemand: 1.0, tipperDemand: 1.1 },
  summer: { speed: 1.0, reeferDemand: 1.35, tipperDemand: 1.0 },
  autumn: { speed: 0.96, reeferDemand: 1.05, tipperDemand: 1.25 },
  winter: { speed: 0.86, reeferDemand: 0.95, tipperDemand: 0.9 },
};

export const CARGO_NAMES: Record<TrailerType, readonly string[]> = {
  curtainsider: ['Otomotiv Yedek Parça', 'Tekstil Kumaş', 'Beyaz Eşya', 'Paletli Gıda', 'Mobilya'],
  reefer: ['Yaş Sebze-Meyve', 'Narenciye', 'Dondurulmuş Gıda', 'Süt Ürünleri', 'Medikal Ürün'],
  tipper: ['Buğday / Tahıl', 'İnşaat Çimentosu', 'Mermer Blok', 'Maden Cevheri', 'Çelik Profil'],
  tanker: ['Motorin Sevkiyatı', 'Endüstriyel Kimyasal', 'Sıvı Yağ', 'LPG Tankeri'],
  lowbed: ['İş Makinesi (Ekskavatör)', 'Trafo Ünitesi', 'Fabrika Presi', 'Rüzgar Türbini Parçası'],
};

export const DRIVER_NAMES: readonly string[] = [
  'Mehmet Yılmaz',
  'Ahmet Kaya',
  'Mustafa Demir',
  'Hasan Çelik',
  'Hüseyin Şahin',
  'İbrahim Yıldız',
  'Osman Arslan',
  'Murat Aydın',
  'Ramazan Öztürk',
  'Kemal Doğan',
  'Serkan Kılıç',
  'Emre Aslan',
  'Burak Çetin',
  'Gökhan Koç',
  'Volkan Kurt',
  'Selim Özdemir',
];
