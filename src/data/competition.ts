import type { RivalCompany, TrailerType } from '../sim/types';

export interface TenderTemplateDef {
  id: string;
  title: string;
  clientName: string;
  originCityId: string;
  destCityId: string;
  cargoName: string;
  trailerType: TrailerType;
  requiredTrips: number;
  durationDays: number;
  minReputation: number;
  minTrucks: number;
  rewardMultiplier: number;
  completionBonus: number;
  penaltyFee: number;
  marketShareBoost: number;
}

export const INITIAL_RIVALS: readonly RivalCompany[] = [
  { id: 'riv_marmara', name: 'Marmara Trans A.Ş.', region: 'Marmara', score: 620, monthlyRevenue: 1850000, truckCount: 16 },
  { id: 'riv_bogazici', name: 'Boğaziçi Ağır Nakliyat', region: 'Marmara', score: 540, monthlyRevenue: 1620000, truckCount: 14 },
  { id: 'riv_ege', name: 'Ege Ekspres Lojistik', region: 'Ege', score: 480, monthlyRevenue: 1420000, truckCount: 12 },
  { id: 'riv_trakya', name: 'Trakya Uluslararası TIR', region: 'Marmara', score: 445, monthlyRevenue: 1290000, truckCount: 11 },
  { id: 'riv_cukurova', name: 'Çukurova Nakliyat', region: 'Akdeniz', score: 410, monthlyRevenue: 1180000, truckCount: 10 },
  { id: 'riv_toros', name: 'Toros Soğuk Zincir', region: 'Akdeniz', score: 375, monthlyRevenue: 1090000, truckCount: 9 },
  { id: 'riv_anadolu', name: 'İç Anadolu Filo', region: 'İç Anadolu', score: 340, monthlyRevenue: 980000, truckCount: 9 },
  { id: 'riv_baskent', name: 'Başkent Kargo & Lojistik', region: 'İç Anadolu', score: 310, monthlyRevenue: 890000, truckCount: 8 },
  { id: 'riv_menderes', name: 'Menderes Freight', region: 'Ege', score: 285, monthlyRevenue: 820000, truckCount: 8 },
  { id: 'riv_karadeniz', name: 'Karadeniz Kargo', region: 'Karadeniz', score: 260, monthlyRevenue: 760000, truckCount: 7 },
  { id: 'riv_pontus', name: 'Kuzey Koridor Taşıma', region: 'Karadeniz', score: 235, monthlyRevenue: 690000, truckCount: 6 },
  { id: 'riv_guneydogu', name: 'Fırat Lojistik', region: 'Güneydoğu', score: 210, monthlyRevenue: 640000, truckCount: 6 },
  { id: 'riv_mezopotamya', name: 'Mezopotamya Transit', region: 'Güneydoğu', score: 185, monthlyRevenue: 560000, truckCount: 5 },
  { id: 'riv_kapadokya', name: 'Kapadokya Nakliye', region: 'İç Anadolu', score: 165, monthlyRevenue: 500000, truckCount: 5 },
  { id: 'riv_dogu', name: 'Doğu Kervan Taşımacılık', region: 'Doğu Anadolu', score: 150, monthlyRevenue: 450000, truckCount: 4 },
  { id: 'riv_ararat', name: 'Ağrı Dağı Sınır Ekspres', region: 'Doğu Anadolu', score: 125, monthlyRevenue: 380000, truckCount: 4 },
] as const;

export const TENDER_TEMPLATES: readonly TenderTemplateDef[] = [
  {
    id: 'tnd_marmara_auto',
    title: 'Marmara Otomotiv Ana Tedarik',
    clientName: 'Bursa Otomotiv Birliği',
    originCityId: 'bursa',
    destCityId: 'istanbul',
    cargoName: 'Seri Üretim Şasi & Parça',
    trailerType: 'curtainsider',
    requiredTrips: 8,
    durationDays: 45,
    minReputation: 15,
    minTrucks: 2,
    rewardMultiplier: 1.32,
    completionBonus: 220000,
    penaltyFee: 110000,
    marketShareBoost: 95,
  },
  {
    id: 'tnd_akdeniz_frigo',
    title: 'Akdeniz Soğuk Zincir İhracat',
    clientName: 'Mersin İhracatçılar Birliği',
    originCityId: 'mersin',
    destCityId: 'ankara',
    cargoName: 'İhracat Narenciye & Gıda',
    trailerType: 'reefer',
    requiredTrips: 10,
    durationDays: 50,
    minReputation: 28,
    minTrucks: 3,
    rewardMultiplier: 1.36,
    completionBonus: 340000,
    penaltyFee: 160000,
    marketShareBoost: 130,
  },
  {
    id: 'tnd_baraj_insaat',
    title: 'Anadolu Baraj İnşaatı İhalesi',
    clientName: 'Devlet Su İşleri Müteahhitliği',
    originCityId: 'konya',
    destCityId: 'kayseri',
    cargoName: 'Baraj Çimento & Agrega',
    trailerType: 'tipper',
    requiredTrips: 12,
    durationDays: 55,
    minReputation: 40,
    minTrucks: 4,
    rewardMultiplier: 1.38,
    completionBonus: 460000,
    penaltyFee: 210000,
    marketShareBoost: 160,
  },
  {
    id: 'tnd_petrokimya',
    title: 'Stratejik Akaryakıt & Kimya Hattı',
    clientName: 'Kocaeli Petrokimya A.Ş.',
    originCityId: 'kocaeli',
    destCityId: 'izmir',
    cargoName: 'Endüstriyel Yakıt Tankeri',
    trailerType: 'tanker',
    requiredTrips: 10,
    durationDays: 55,
    minReputation: 55,
    minTrucks: 4,
    rewardMultiplier: 1.42,
    completionBonus: 620000,
    penaltyFee: 280000,
    marketShareBoost: 200,
  },
  {
    id: 'tnd_enerji_turbin',
    title: 'Doğu Enerji & Türbin Projesi',
    clientName: 'Anadolu Yenilenebilir Enerji',
    originCityId: 'samsun',
    destCityId: 'erzurum',
    cargoName: 'Rüzgar Türbini & Trafo',
    trailerType: 'lowbed',
    requiredTrips: 7,
    durationDays: 60,
    minReputation: 70,
    minTrucks: 5,
    rewardMultiplier: 1.48,
    completionBonus: 800000,
    penaltyFee: 350000,
    marketShareBoost: 240,
  },
  {
    id: 'tnd_ulusal_omurga',
    title: 'Ulusal Perakende Ana Omurga İhalesi',
    clientName: 'Türkiye Perakende Konsorsiyumu',
    originCityId: 'gaziantep',
    destCityId: 'istanbul',
    cargoName: 'Ulusal Dağıtım Paletleri',
    trailerType: 'curtainsider',
    requiredTrips: 15,
    durationDays: 75,
    minReputation: 90,
    minTrucks: 6,
    rewardMultiplier: 1.45,
    completionBonus: 1150000,
    penaltyFee: 450000,
    marketShareBoost: 320,
  },
] as const;

export const TENDER_TEMPLATE_MAP: Record<string, TenderTemplateDef> = Object.fromEntries(
  TENDER_TEMPLATES.map((t) => [t.id, t])
);

export const MANAGER_NAMES: readonly string[] = [
  'Kaan Demirtaş',
  'Selin Aksoy',
  'Tolga Yılmazer',
  'Deniz Karahan',
  'Onur Başaran',
  'Ebru Çakır',
  'Mert Özkan',
  'Zeynep Arıkan',
];
