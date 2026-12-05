import type { TrailerType } from '../sim/types';

export type RegionId =
  | 'marmara'
  | 'ege'
  | 'akdeniz'
  | 'ic_anadolu'
  | 'karadeniz'
  | 'dogu'
  | 'guneydogu';

export interface CityDef {
  id: string;
  name: string;
  region: RegionId;
  lat: number;
  lon: number;
  economyWeight: number;
  specialties: TrailerType[];
  isPort?: boolean;
  isBorder?: boolean;
  borderTargetRegion?: string; // Uluslararası genişleme hazırlığı (Balkanlar/Kafkasya/Orta Doğu)
}

export const CITIES: readonly CityDef[] = [
  { id: 'istanbul', name: 'İstanbul', region: 'marmara', lat: 41.01, lon: 28.97, economyWeight: 5, specialties: ['curtainsider', 'reefer', 'tanker'], isPort: true },
  { id: 'kocaeli', name: 'Kocaeli', region: 'marmara', lat: 40.76, lon: 29.92, economyWeight: 5, specialties: ['curtainsider', 'tanker', 'lowbed'], isPort: true },
  { id: 'bursa', name: 'Bursa', region: 'marmara', lat: 40.19, lon: 29.06, economyWeight: 4, specialties: ['curtainsider', 'reefer'] },
  { id: 'tekirdag', name: 'Tekirdağ', region: 'marmara', lat: 40.98, lon: 27.51, economyWeight: 3, specialties: ['curtainsider', 'tipper'], isPort: true },
  { id: 'edirne', name: 'Edirne (Kapıkule)', region: 'marmara', lat: 41.68, lon: 26.56, economyWeight: 3, specialties: ['curtainsider', 'reefer'], isBorder: true, borderTargetRegion: 'Uluslararası Koridor' },
  { id: 'sakarya', name: 'Sakarya', region: 'marmara', lat: 40.77, lon: 30.40, economyWeight: 3, specialties: ['curtainsider', 'lowbed'] },
  { id: 'balikesir', name: 'Balıkesir', region: 'marmara', lat: 39.65, lon: 27.88, economyWeight: 3, specialties: ['reefer', 'tipper'] },
  { id: 'canakkale', name: 'Çanakkale', region: 'marmara', lat: 40.15, lon: 26.41, economyWeight: 2, specialties: ['curtainsider', 'reefer'] },
  { id: 'bolu', name: 'Bolu', region: 'karadeniz', lat: 40.73, lon: 31.61, economyWeight: 2, specialties: ['curtainsider', 'reefer'] },

  { id: 'izmir', name: 'İzmir', region: 'ege', lat: 38.42, lon: 27.14, economyWeight: 5, specialties: ['curtainsider', 'reefer', 'tanker'], isPort: true },
  { id: 'manisa', name: 'Manisa', region: 'ege', lat: 38.61, lon: 27.43, economyWeight: 4, specialties: ['curtainsider', 'reefer'] },
  { id: 'denizli', name: 'Denizli', region: 'ege', lat: 37.77, lon: 29.09, economyWeight: 4, specialties: ['curtainsider', 'tipper'] },
  { id: 'aydin', name: 'Aydın', region: 'ege', lat: 37.84, lon: 27.84, economyWeight: 3, specialties: ['reefer', 'curtainsider'] },
  { id: 'afyon', name: 'Afyonkarahisar', region: 'ege', lat: 38.75, lon: 30.54, economyWeight: 3, specialties: ['tipper', 'reefer'] },
  { id: 'mugla', name: 'Muğla', region: 'ege', lat: 37.21, lon: 28.36, economyWeight: 2, specialties: ['reefer', 'tipper'] },

  { id: 'antalya', name: 'Antalya', region: 'akdeniz', lat: 36.89, lon: 30.71, economyWeight: 4, specialties: ['reefer', 'curtainsider'], isPort: true },
  { id: 'mersin', name: 'Mersin', region: 'akdeniz', lat: 36.81, lon: 34.64, economyWeight: 5, specialties: ['reefer', 'curtainsider', 'tanker'], isPort: true },
  { id: 'adana', name: 'Adana', region: 'akdeniz', lat: 37.00, lon: 35.32, economyWeight: 4, specialties: ['curtainsider', 'reefer', 'tipper'] },
  { id: 'hatay', name: 'Hatay (İskenderun)', region: 'akdeniz', lat: 36.59, lon: 36.17, economyWeight: 4, specialties: ['tipper', 'curtainsider', 'lowbed'], isPort: true },
  { id: 'kahramanmaras', name: 'Kahramanmaraş', region: 'akdeniz', lat: 37.58, lon: 36.93, economyWeight: 3, specialties: ['curtainsider', 'tipper'] },
  { id: 'isparta', name: 'Isparta', region: 'akdeniz', lat: 37.76, lon: 30.55, economyWeight: 2, specialties: ['reefer', 'curtainsider'] },

  { id: 'ankara', name: 'Ankara', region: 'ic_anadolu', lat: 39.93, lon: 32.85, economyWeight: 5, specialties: ['curtainsider', 'lowbed', 'reefer'] },
  { id: 'konya', name: 'Konya', region: 'ic_anadolu', lat: 37.87, lon: 32.48, economyWeight: 4, specialties: ['tipper', 'curtainsider', 'lowbed'] },
  { id: 'kayseri', name: 'Kayseri', region: 'ic_anadolu', lat: 38.73, lon: 35.48, economyWeight: 4, specialties: ['curtainsider', 'lowbed'] },
  { id: 'eskisehir', name: 'Eskişehir', region: 'ic_anadolu', lat: 39.77, lon: 30.52, economyWeight: 3, specialties: ['curtainsider', 'lowbed'] },
  { id: 'sivas', name: 'Sivas', region: 'ic_anadolu', lat: 39.75, lon: 37.01, economyWeight: 3, specialties: ['tipper', 'curtainsider'] },
  { id: 'aksaray', name: 'Aksaray', region: 'ic_anadolu', lat: 38.37, lon: 34.03, economyWeight: 2, specialties: ['curtainsider', 'tipper'] },
  { id: 'corum', name: 'Çorum', region: 'karadeniz', lat: 40.55, lon: 34.95, economyWeight: 3, specialties: ['tipper', 'curtainsider'] },

  { id: 'samsun', name: 'Samsun', region: 'karadeniz', lat: 41.29, lon: 36.33, economyWeight: 4, specialties: ['curtainsider', 'reefer', 'tipper'], isPort: true },
  { id: 'amasya', name: 'Amasya', region: 'karadeniz', lat: 40.65, lon: 35.83, economyWeight: 2, specialties: ['reefer', 'curtainsider'] },
  { id: 'trabzon', name: 'Trabzon', region: 'karadeniz', lat: 41.00, lon: 39.72, economyWeight: 4, specialties: ['curtainsider', 'reefer'], isPort: true },
  { id: 'ordu', name: 'Ordu', region: 'karadeniz', lat: 40.98, lon: 37.88, economyWeight: 2, specialties: ['reefer', 'curtainsider'] },
  { id: 'artvin', name: 'Artvin (Sarp)', region: 'karadeniz', lat: 41.40, lon: 41.42, economyWeight: 2, specialties: ['curtainsider'], isBorder: true, borderTargetRegion: 'Uluslararası Koridor' },

  { id: 'erzurum', name: 'Erzurum', region: 'dogu', lat: 39.90, lon: 41.27, economyWeight: 3, specialties: ['tipper', 'curtainsider'] },
  { id: 'malatya', name: 'Malatya', region: 'dogu', lat: 38.35, lon: 38.31, economyWeight: 3, specialties: ['reefer', 'curtainsider'] },
  { id: 'van', name: 'Van', region: 'dogu', lat: 38.50, lon: 43.38, economyWeight: 3, specialties: ['curtainsider', 'tipper'] },
  { id: 'agri', name: 'Ağrı (Gürbulak)', region: 'dogu', lat: 39.72, lon: 43.05, economyWeight: 2, specialties: ['curtainsider', 'tanker'], isBorder: true, borderTargetRegion: 'Uluslararası Koridor' },

  { id: 'gaziantep', name: 'Gaziantep', region: 'guneydogu', lat: 37.06, lon: 37.38, economyWeight: 5, specialties: ['curtainsider', 'reefer', 'tipper'] },
  { id: 'sanliurfa', name: 'Şanlıurfa', region: 'guneydogu', lat: 37.16, lon: 38.79, economyWeight: 3, specialties: ['tipper', 'reefer'] },
  { id: 'diyarbakir', name: 'Diyarbakır', region: 'guneydogu', lat: 37.91, lon: 40.23, economyWeight: 4, specialties: ['curtainsider', 'tipper'] },
  { id: 'sirnak', name: 'Şırnak (Habur)', region: 'guneydogu', lat: 37.16, lon: 42.56, economyWeight: 3, specialties: ['curtainsider', 'tanker'], isBorder: true, borderTargetRegion: 'Uluslararası Koridor' },
] as const;

export const CITY_MAP: Record<string, CityDef> = Object.fromEntries(
  CITIES.map((c) => [c.id, c])
);
