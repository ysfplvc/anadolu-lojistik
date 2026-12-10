export type SpeedMultiplier = 0 | 1 | 2 | 4 | 8 | 16 | 32 | 64;
export type Season = 'spring' | 'summer' | 'autumn' | 'winter';
export type TrailerType = 'curtainsider' | 'reefer' | 'tipper' | 'tanker' | 'lowbed';
export type CareerStage = 'freelancer' | 'owner_operator' | 'regional' | 'national';
export type GarageLevel = 1 | 2 | 3;
export type LoanPackageId = 'small_business' | 'fleet_expansion' | 'logistics_investment';
export type AlertSeverity = 'critical' | 'warning' | 'info';
export type DriverCert = 'reefer' | 'adr' | 'heavy' | 'eco';
export type FuelTrend = 'rising' | 'stable' | 'falling';
export type RoadEventStatus = 'warning' | 'slow' | 'closed';
export type ManagerMode = 'contracts_first' | 'autonomous' | 'paused';
export type RoutePreference = 'fastest' | 'economic' | 'balanced';
export type GameMode = 'easy' | 'career' | 'realistic' | 'test';
export type AutoSaveFrequency = 'daily' | 'weekly' | 'monthly';
export type MaintenancePreference = 'auto_drop_city' | 'own_workshop';
export type InsuranceTier = 'basic' | 'standard' | 'premium';
export type LifeGender = 'male' | 'female' | 'other';
export type LifeAssetKind = 'house' | 'car' | 'land' | 'stock';

export interface LifeAsset {
  id: string;
  kind: LifeAssetKind;
  name: string;
  purchasePrice: number;
  currentValue: number;
  monthlyIncome?: number;
}

export interface LifeState {
  fullName: string;
  gender: LifeGender;
  age: number;
  happiness: number; // 0 - 100
  relationshipStatus: 'single' | 'dating' | 'married';
  partnerName: string | null;
  relationshipLevel: number; // 0 - 100
  highRelationshipMonths: number; // >= 12 olunca evlilik seçeneği açılır
  marriagePromptReady?: boolean;
  familyScore: number; // 0 - 100
  friendsScore: number; // 0 - 100
  childrenCount: number;
  housing: 'rent' | 'owned';
  monthlyRent: number;
  monthlyFood: number;
  monthlyClothing: number;
  monthlyBills: number;
  assets: LifeAsset[];
}

export interface CalendarState {
  year: number;
  month: number;
  day: number;
  hour: number;
  totalHours: number;
  season: Season;
}

export interface SpotJob {
  id: string;
  originCityId: string;
  destCityId: string;
  cargoName: string;
  trailerType: TrailerType;
  distanceKm: number;
  grossReward: number;
  tractorOnlyReward: number;
  freelancerReward: number;
  expiresAtHour: number;
  maxDeliveryHours?: number;
  isBorderCargo?: boolean;
}

export interface ContractOffer {
  id: string;
  clientName: string;
  originCityId: string;
  destCityId: string;
  cargoName: string;
  trailerType: TrailerType;
  distanceKm: number;
  requiredTrips: number;
  rewardPerTrip: number;
  completionBonus: number;
  penaltyFee: number;
  durationDays: number;
  minReputation: number;
  expiresAtHour: number;
}

export interface ActiveContract {
  id: string;
  clientName: string;
  originCityId: string;
  destCityId: string;
  cargoName: string;
  trailerType: TrailerType;
  distanceKm: number;
  requiredTrips: number;
  completedTrips: number;
  inTransitTrips: number;
  rewardPerTrip: number;
  completionBonus: number;
  penaltyFee: number;
  deadlineTotalHours: number;
}

export interface RoadEvent {
  id: string;
  roadId: string;
  passName: string;
  status: RoadEventStatus;
  speedFactor: number; // warning: 1.0, slow: 0.5, closed: 0
  startsAtHour: number;
  expiresAtHour: number;
}

export interface ActiveTrip {
  id: string;
  kind: 'freelance' | 'tractor_only' | 'company_cargo' | 'deadhead' | 'driver_transfer';
  originCityId: string;
  destCityId: string;
  pathCityIds: string[];
  totalDistanceKm: number;
  traveledKm: number;
  avgSpeedKmh: number;
  truckId: string | null;
  trailerId: string | null;
  trailerType: TrailerType | null;
  driverId: string;
  contractId: string | null;
  tenderId: string | null;
  reward: number;
  fuelCostPerKm: number;
  maintenanceCostPerKm: number;
  tollCostPerKm: number;
  driverBonus: number;
  loadingHoursRemaining: number;
  deadlineTotalHours?: number;
  cargoName: string;
  routePreference?: RoutePreference;
}

export interface Truck {
  id: string;
  fleetNumber?: number;
  modelId: string;
  cityId: string;
  homeBranchCityId: string;
  trailerId: string | null;
  driverId: string | null;
  activeTripId: string | null;
  km: number;
  condition: number;
  repairHoursRemaining?: number;
}

export interface Trailer {
  id: string;
  fleetNumber?: number;
  type: TrailerType;
  cityId: string;
  attachedTruckId: string | null;
  condition?: number;
}

export type ManagerBonusType = 'fuel_saver' | 'freight_boost' | 'maint_saver' | 'fast_loading';

export interface DriverRecentTrip {
  originCityId: string;
  destCityId: string;
  cargoName: string;
  distanceKm: number;
  revenue: number;
  day: number;
  month: number;
  year: number;
}

export interface DriverCandidate {
  id: string;
  name: string;
  cityId: string;
  level: number;
  xp: number;
  certifications: DriverCert[];
  monthlySalary: number;
  hireFee: number;
}

export interface ManagerCandidate {
  id: string;
  name: string;
  level: number;
  bonusType: ManagerBonusType;
  bonusPct: number;
  monthlySalary: number;
  hireFee: number;
}

export interface MechanicCandidate {
  id: string;
  name: string;
  level: number;
  skillDiscountPct: number;
  speedBonusPct: number;
  monthlySalary: number;
  hireFee: number;
}

export interface Driver {
  id: string;
  name: string;
  cityId: string;
  assignedTruckId: string | null;
  activeTripId: string | null;
  monthlySalary: number;
  level: number;
  xp?: number;
  color?: string;
  completedJobs: number;
  totalDistanceKm?: number;
  totalRevenue?: number;
  totalFuelCost?: number;
  totalTollCost?: number;
  recentTrips?: DriverRecentTrip[];
  isPlayer: boolean;
  driveHoursSinceRest: number; // 0 - 9 saat (günlük)
  continuousDriveHours?: number; // 0 - 4.5 saat (kesintisiz)
  restHoursRemaining: number;  // >0 ise mola/dinlenmede
  restType?: 'short_break' | 'daily_rest';
  weeklyDriveHours?: number;   // 0 - 56 saat (takvim haftası: Pzt-Paz)
  prevWeekDriveHours?: number; // Önceki takvim haftası sürüşü (2 haftalık 90s kontrolü)
  calendarWeekKey?: number;    // Pazartesi 00:00 bazlı hafta numarası
  consecutiveDriveDays?: number; // 0 - 6 gün (6 gün sonrası 24s hafta tatili)
  lastDriveDayKey?: number;    // Son sürüş yapılan takvim günü (year*10000+month*100+day)
  leaveHoursRemaining?: number; // >0 ise 24 saatlik hafta tatilinde
  weeklyRestTakenWeekKey?: number; // Bu takvim haftasında tatil kullanıldı mı
  overtimeRestHours?: number;      // 6.->7. gün fazla mesai telafi saati
  idleHoursInCity?: number;        // Şehirde boşta bekleme süresi (24s -> otomatik izin)
  certifications: DriverCert[];
}

export interface Branch {
  cityId: string;
  isHq: boolean;
  garageLevel: GarageLevel;
  managerId: string | null;
  managerName: string | null;
  managerMode: ManagerMode;
  routePreference?: RoutePreference;
  maintenancePreference?: MaintenancePreference;
  managerLevel?: number;
  managerXp?: number;
  managerBonusType?: ManagerBonusType;
  managerBonusPct?: number;
  managerSalary?: number;
  managePlayerDriver?: boolean;
  hasWorkshop?: boolean;
  mechanicId?: string | null;
  mechanicName?: string | null;
  mechanicLevel?: number;
  mechanicSkillDiscountPct?: number;
  mechanicSpeedBonusPct?: number;
  mechanicSalary?: number;
}

export interface RivalCompany {
  id: string;
  name: string;
  region: string;
  score: number;
  monthlyRevenue: number;
  truckCount: number;
}

export interface MarketShareEntry {
  id: string;
  name: string;
  region: string;
  isPlayer: boolean;
  score: number;
  sharePct: number;
  truckCount: number;
}

export interface ActiveTender {
  id: string;
  templateId: string;
  title: string;
  clientName: string;
  originCityId: string;
  destCityId: string;
  cargoName: string;
  trailerType: TrailerType;
  distanceKm: number;
  requiredTrips: number;
  completedTrips: number;
  inTransitTrips: number;
  rewardPerTrip: number;
  completionBonus: number;
  penaltyFee: number;
  marketShareBoost: number;
  deadlineTotalHours: number;
}

export interface Loan {
  id: string;
  packageId: LoanPackageId;
  principal: number;
  remainingBalance: number;
  monthlyPayment: number;
  remainingMonths: number;
  missedPayments: number;
}

export interface MonthlySnapshot {
  year: number;
  month: number;
  money: number;
  revenue: number;
  expenses: number;
  netCashFlow: number;
  completedJobs: number;
  truckCount: number;
  creditScore: number;
}

export interface GameNotification {
  id: string;
  severity: AlertSeverity;
  title: string;
  message: string;
  gameDate: string;
  totalHours: number;
}

export interface LiveAlert {
  id: string;
  severity: 'critical' | 'warning';
  title: string;
  message: string;
  targetTab: 'jobs' | 'fleet' | 'branches' | 'finance' | 'alerts';
}

export interface FinancialForecast {
  nextMonthSalaries: number;
  nextMonthBranchUpkeep: number;
  nextMonthTruckFixed: number;
  nextMonthLoanPayments: number;
  nextMonthTotalFixed: number;
  avgMonthlyRevenue: number;
  avgMonthlyExpenses: number;
  avgMonthlyNet: number;
  cashRunwayMonths: number | null;
  fleetUtilizationPct: number;
  deadheadRatioPct: number;
  idleTrucksOutsideGarage: number;
}

export interface EconomyStats {
  totalRevenue: number;
  totalFuelCost: number;
  totalSalaryCost: number;
  totalUpkeepCost: number;
  totalTollCost: number;
  totalLoanInterestPaid: number;
  totalDeadheadKm: number;
  totalCargoKm: number;
  completedJobs: number;
  completedContracts: number;
  completedTenders: number;
  revenueSpot?: number;
  revenueTractorOnly?: number;
  revenueContract?: number;
  revenueTender?: number;
  revenueFreelance?: number;
  revenueLifeAssets?: number;
  expenseDriverSalary?: number;
  expenseManagerSalary?: number;
  expenseGarageRent?: number;
  expenseMaintenance?: number;
  expenseTrainingAndFees?: number;
  expenseIncidents?: number;
  expenseLivingCost?: number;
  insuranceSavedTotal?: number;
  incidentBreakdownCount?: number;
  incidentAccidentCount?: number;
}

export interface GameState {
  saveVersion: number;
  gameMode: GameMode;
  seed: number;
  rngState: number;
  nextEntitySeq: number;
  speed: SpeedMultiplier;
  calendar: CalendarState;
  careerStage: CareerStage;
  companyName: string | null;
  companyLogo?: string;
  hqCityId: string | null;
  lifeModeEnabled?: boolean;
  life?: LifeState;
  money: number;
  reputation: number;
  creditScore: number;
  fuelPricePerLiter: number;
  fuelTrend: FuelTrend;
  currentMonthRevenue: number;
  currentMonthExpenses: number;
  history: MonthlySnapshot[];
  notifications: GameNotification[];
  autoPauseOnCritical: boolean;
  lastCriticalAlertIds: string[];
  roadEvents: Record<string, RoadEvent>;
  contractOffers: Record<string, ContractOffer>;
  activeContracts: Record<string, ActiveContract>;
  activeTenders: Record<string, ActiveTender>;
  completedTenderTemplateIds: string[];
  rivals: RivalCompany[];
  playerMarketScore: number;
  unlockedAchievements: string[];
  onboardingDismissed: boolean;
  branches: Record<string, Branch>;
  trucks: Record<string, Truck>;
  trailers: Record<string, Trailer>;
  drivers: Record<string, Driver>;
  loans: Record<string, Loan>;
  marketJobs: Record<string, SpotJob>;
  activeTrips: Record<string, ActiveTrip>;
  driverMarket?: DriverCandidate[];
  managerMarket?: ManagerCandidate[];
  mechanicMarket?: MechanicCandidate[];
  autoSaveEnabled?: boolean;
  autoSaveFrequency?: AutoSaveFrequency;
  maintenancePreference?: MaintenancePreference;
  insuranceTier?: InsuranceTier;
  nextTruckNumber?: number;
  nextTrailerNumber?: number;
  stats: EconomyStats;
}

export interface ActionResult {
  ok: boolean;
  error?: string;
  createdId?: string;
}
