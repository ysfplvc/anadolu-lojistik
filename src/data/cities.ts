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
  isJunction?: boolean;
  borderTargetRegion?: string; // Uluslararası genişleme hazırlığı (Balkanlar/Kafkasya/Orta Doğu)
}

export const CITIES: readonly CityDef[] = [
  // Marmara (11 il)
  { id: 'istanbul', name: 'İstanbul', region: 'marmara', lat: 41.01, lon: 28.97, economyWeight: 5, specialties: ['curtainsider', 'reefer', 'tanker'], isPort: true },
  { id: 'kocaeli', name: 'Kocaeli', region: 'marmara', lat: 40.76, lon: 29.92, economyWeight: 5, specialties: ['curtainsider', 'tanker', 'lowbed'], isPort: true },
  { id: 'bursa', name: 'Bursa', region: 'marmara', lat: 40.19, lon: 29.06, economyWeight: 4, specialties: ['curtainsider', 'reefer'] },
  { id: 'tekirdag', name: 'Tekirdağ', region: 'marmara', lat: 40.98, lon: 27.51, economyWeight: 3, specialties: ['curtainsider', 'tipper'], isPort: true },
  { id: 'edirne', name: 'Edirne (Kapıkule)', region: 'marmara', lat: 41.68, lon: 26.56, economyWeight: 3, specialties: ['curtainsider', 'reefer'], isBorder: true, borderTargetRegion: 'Uluslararası Koridor' },
  { id: 'kirklareli', name: 'Kırklareli', region: 'marmara', lat: 41.73, lon: 27.22, economyWeight: 2, specialties: ['curtainsider', 'reefer'] },
  { id: 'sakarya', name: 'Sakarya', region: 'marmara', lat: 40.77, lon: 30.40, economyWeight: 3, specialties: ['curtainsider', 'lowbed'] },
  { id: 'yalova', name: 'Yalova', region: 'marmara', lat: 40.65, lon: 29.27, economyWeight: 2, specialties: ['curtainsider', 'tanker'], isPort: true },
  { id: 'bilecik', name: 'Bilecik', region: 'marmara', lat: 40.14, lon: 29.98, economyWeight: 2, specialties: ['tipper', 'curtainsider'] },
  { id: 'balikesir', name: 'Balıkesir', region: 'marmara', lat: 39.65, lon: 27.88, economyWeight: 3, specialties: ['reefer', 'tipper'] },
  { id: 'canakkale', name: 'Çanakkale', region: 'marmara', lat: 40.15, lon: 26.41, economyWeight: 2, specialties: ['curtainsider', 'reefer'] },

  // Ege (8 il)
  { id: 'izmir', name: 'İzmir', region: 'ege', lat: 38.42, lon: 27.14, economyWeight: 5, specialties: ['curtainsider', 'reefer', 'tanker'], isPort: true },
  { id: 'manisa', name: 'Manisa', region: 'ege', lat: 38.61, lon: 27.43, economyWeight: 4, specialties: ['curtainsider', 'reefer'] },
  { id: 'denizli', name: 'Denizli', region: 'ege', lat: 37.77, lon: 29.09, economyWeight: 4, specialties: ['curtainsider', 'tipper'] },
  { id: 'aydin', name: 'Aydın', region: 'ege', lat: 37.84, lon: 27.84, economyWeight: 3, specialties: ['reefer', 'curtainsider'] },
  { id: 'mugla', name: 'Muğla', region: 'ege', lat: 37.21, lon: 28.36, economyWeight: 2, specialties: ['reefer', 'tipper'] },
  { id: 'usak', name: 'Uşak', region: 'ege', lat: 38.68, lon: 29.41, economyWeight: 2, specialties: ['curtainsider', 'tipper'] },
  { id: 'kutahya', name: 'Kütahya', region: 'ege', lat: 39.42, lon: 29.98, economyWeight: 2, specialties: ['tipper', 'curtainsider'] },
  { id: 'afyon', name: 'Afyonkarahisar', region: 'ege', lat: 38.75, lon: 30.54, economyWeight: 3, specialties: ['tipper', 'reefer'] },

  // Akdeniz (8 il)
  { id: 'antalya', name: 'Antalya', region: 'akdeniz', lat: 36.89, lon: 30.71, economyWeight: 4, specialties: ['reefer', 'curtainsider'], isPort: true },
  { id: 'isparta', name: 'Isparta', region: 'akdeniz', lat: 37.76, lon: 30.55, economyWeight: 2, specialties: ['reefer', 'curtainsider'] },
  { id: 'burdur', name: 'Burdur', region: 'akdeniz', lat: 37.72, lon: 30.29, economyWeight: 2, specialties: ['tipper', 'reefer'] },
  { id: 'mersin', name: 'Mersin', region: 'akdeniz', lat: 36.81, lon: 34.64, economyWeight: 5, specialties: ['reefer', 'curtainsider', 'tanker'], isPort: true },
  { id: 'adana', name: 'Adana', region: 'akdeniz', lat: 37.00, lon: 35.32, economyWeight: 4, specialties: ['curtainsider', 'reefer', 'tipper'] },
  { id: 'osmaniye', name: 'Osmaniye', region: 'akdeniz', lat: 37.07, lon: 36.25, economyWeight: 2, specialties: ['curtainsider', 'tipper'] },
  { id: 'hatay', name: 'Hatay (İskenderun)', region: 'akdeniz', lat: 36.59, lon: 36.17, economyWeight: 4, specialties: ['tipper', 'curtainsider', 'lowbed'], isPort: true },
  { id: 'kahramanmaras', name: 'Kahramanmaraş', region: 'akdeniz', lat: 37.58, lon: 36.93, economyWeight: 3, specialties: ['curtainsider', 'tipper'] },

  // İç Anadolu (13 il)
  { id: 'ankara', name: 'Ankara', region: 'ic_anadolu', lat: 39.93, lon: 32.85, economyWeight: 5, specialties: ['curtainsider', 'lowbed', 'reefer'] },
  { id: 'eskisehir', name: 'Eskişehir', region: 'ic_anadolu', lat: 39.77, lon: 30.52, economyWeight: 3, specialties: ['curtainsider', 'lowbed'] },
  { id: 'konya', name: 'Konya', region: 'ic_anadolu', lat: 37.87, lon: 32.48, economyWeight: 4, specialties: ['tipper', 'curtainsider', 'lowbed'] },
  { id: 'karaman', name: 'Karaman', region: 'ic_anadolu', lat: 37.18, lon: 33.22, economyWeight: 2, specialties: ['reefer', 'curtainsider'] },
  { id: 'aksaray', name: 'Aksaray', region: 'ic_anadolu', lat: 38.37, lon: 34.03, economyWeight: 2, specialties: ['curtainsider', 'tipper'] },
  { id: 'nigde', name: 'Niğde', region: 'ic_anadolu', lat: 37.97, lon: 34.68, economyWeight: 2, specialties: ['reefer', 'tipper'] },
  { id: 'nevsehir', name: 'Nevşehir', region: 'ic_anadolu', lat: 38.62, lon: 34.71, economyWeight: 2, specialties: ['curtainsider', 'reefer'] },
  { id: 'kirsehir', name: 'Kırşehir', region: 'ic_anadolu', lat: 39.15, lon: 34.16, economyWeight: 1, specialties: ['curtainsider', 'tipper'] },
  { id: 'kirikkale', name: 'Kırıkkale', region: 'ic_anadolu', lat: 39.85, lon: 33.51, economyWeight: 2, specialties: ['tanker', 'curtainsider'] },
  { id: 'cankiri', name: 'Çankırı', region: 'ic_anadolu', lat: 40.60, lon: 33.62, economyWeight: 1, specialties: ['tipper', 'curtainsider'] },
  { id: 'yozgat', name: 'Yozgat', region: 'ic_anadolu', lat: 39.82, lon: 34.80, economyWeight: 2, specialties: ['curtainsider', 'tipper'] },
  { id: 'kayseri', name: 'Kayseri', region: 'ic_anadolu', lat: 38.73, lon: 35.48, economyWeight: 4, specialties: ['curtainsider', 'lowbed'] },
  { id: 'sivas', name: 'Sivas', region: 'ic_anadolu', lat: 39.75, lon: 37.01, economyWeight: 3, specialties: ['tipper', 'curtainsider'] },

  // Karadeniz (18 il)
  { id: 'duzce', name: 'Düzce', region: 'karadeniz', lat: 40.84, lon: 31.16, economyWeight: 2, specialties: ['curtainsider', 'reefer'] },
  { id: 'bolu', name: 'Bolu', region: 'karadeniz', lat: 40.73, lon: 31.61, economyWeight: 2, specialties: ['curtainsider', 'reefer'] },
  { id: 'zonguldak', name: 'Zonguldak', region: 'karadeniz', lat: 41.45, lon: 31.79, economyWeight: 3, specialties: ['tipper', 'lowbed'], isPort: true },
  { id: 'karabuk', name: 'Karabük', region: 'karadeniz', lat: 41.20, lon: 32.62, economyWeight: 2, specialties: ['lowbed', 'tipper'] },
  { id: 'bartin', name: 'Bartın', region: 'karadeniz', lat: 41.64, lon: 32.34, economyWeight: 1, specialties: ['curtainsider', 'tipper'], isPort: true },
  { id: 'kastamonu', name: 'Kastamonu', region: 'karadeniz', lat: 41.38, lon: 33.78, economyWeight: 2, specialties: ['curtainsider', 'tipper'] },
  { id: 'sinop', name: 'Sinop', region: 'karadeniz', lat: 42.03, lon: 35.15, economyWeight: 1, specialties: ['reefer', 'curtainsider'], isPort: true },
  { id: 'corum', name: 'Çorum', region: 'karadeniz', lat: 40.55, lon: 34.95, economyWeight: 3, specialties: ['tipper', 'curtainsider'] },
  { id: 'amasya', name: 'Amasya', region: 'karadeniz', lat: 40.65, lon: 35.83, economyWeight: 2, specialties: ['reefer', 'curtainsider'] },
  { id: 'tokat', name: 'Tokat', region: 'karadeniz', lat: 40.31, lon: 36.55, economyWeight: 2, specialties: ['reefer', 'curtainsider'] },
  { id: 'samsun', name: 'Samsun', region: 'karadeniz', lat: 41.29, lon: 36.33, economyWeight: 4, specialties: ['curtainsider', 'reefer', 'tipper'], isPort: true },
  { id: 'ordu', name: 'Ordu', region: 'karadeniz', lat: 40.98, lon: 37.88, economyWeight: 2, specialties: ['reefer', 'curtainsider'] },
  { id: 'giresun', name: 'Giresun', region: 'karadeniz', lat: 40.91, lon: 38.39, economyWeight: 2, specialties: ['reefer', 'curtainsider'], isPort: true },
  { id: 'gumushane', name: 'Gümüşhane', region: 'karadeniz', lat: 40.46, lon: 39.48, economyWeight: 1, specialties: ['tipper', 'curtainsider'] },
  { id: 'bayburt', name: 'Bayburt', region: 'karadeniz', lat: 40.26, lon: 40.22, economyWeight: 1, specialties: ['tipper', 'curtainsider'] },
  { id: 'trabzon', name: 'Trabzon', region: 'karadeniz', lat: 41.00, lon: 39.72, economyWeight: 4, specialties: ['curtainsider', 'reefer'], isPort: true },
  { id: 'rize', name: 'Rize', region: 'karadeniz', lat: 41.02, lon: 40.52, economyWeight: 2, specialties: ['reefer', 'curtainsider'], isPort: true },
  { id: 'artvin', name: 'Artvin (Sarp)', region: 'karadeniz', lat: 41.40, lon: 41.42, economyWeight: 2, specialties: ['curtainsider'], isBorder: true, borderTargetRegion: 'Uluslararası Koridor' },

  // Doğu Anadolu (14 il)
  { id: 'erzincan', name: 'Erzincan', region: 'dogu', lat: 39.75, lon: 39.49, economyWeight: 2, specialties: ['curtainsider', 'tipper'] },
  { id: 'tunceli', name: 'Tunceli', region: 'dogu', lat: 39.11, lon: 39.55, economyWeight: 1, specialties: ['tipper', 'curtainsider'] },
  { id: 'elazig', name: 'Elazığ', region: 'dogu', lat: 38.67, lon: 39.22, economyWeight: 3, specialties: ['tipper', 'curtainsider'] },
  { id: 'malatya', name: 'Malatya', region: 'dogu', lat: 38.35, lon: 38.31, economyWeight: 3, specialties: ['reefer', 'curtainsider'] },
  { id: 'bingol', name: 'Bingöl', region: 'dogu', lat: 38.88, lon: 40.50, economyWeight: 1, specialties: ['tipper', 'curtainsider'] },
  { id: 'erzurum', name: 'Erzurum', region: 'dogu', lat: 39.90, lon: 41.27, economyWeight: 3, specialties: ['tipper', 'curtainsider'] },
  { id: 'ardahan', name: 'Ardahan', region: 'dogu', lat: 41.11, lon: 42.70, economyWeight: 1, specialties: ['curtainsider', 'tipper'] },
  { id: 'kars', name: 'Kars', region: 'dogu', lat: 40.60, lon: 43.09, economyWeight: 2, specialties: ['curtainsider', 'reefer'] },
  { id: 'igdir', name: 'Iğdır', region: 'dogu', lat: 39.92, lon: 44.04, economyWeight: 1, specialties: ['reefer', 'curtainsider'] },
  { id: 'agri', name: 'Ağrı (Gürbulak)', region: 'dogu', lat: 39.72, lon: 43.05, economyWeight: 2, specialties: ['curtainsider', 'tanker'], isBorder: true, borderTargetRegion: 'Uluslararası Koridor' },
  { id: 'mus', name: 'Muş', region: 'dogu', lat: 38.74, lon: 41.49, economyWeight: 1, specialties: ['tipper', 'curtainsider'] },
  { id: 'bitlis', name: 'Bitlis', region: 'dogu', lat: 38.40, lon: 42.11, economyWeight: 1, specialties: ['tipper', 'curtainsider'] },
  { id: 'van', name: 'Van', region: 'dogu', lat: 38.50, lon: 43.38, economyWeight: 3, specialties: ['curtainsider', 'tipper'] },
  { id: 'hakkari', name: 'Hakkâri', region: 'dogu', lat: 37.57, lon: 43.74, economyWeight: 1, specialties: ['tipper', 'curtainsider'] },

  // Güneydoğu Anadolu (9 il)
  { id: 'gaziantep', name: 'Gaziantep', region: 'guneydogu', lat: 37.06, lon: 37.38, economyWeight: 5, specialties: ['curtainsider', 'reefer', 'tipper'] },
  { id: 'kilis', name: 'Kilis', region: 'guneydogu', lat: 36.72, lon: 37.12, economyWeight: 1, specialties: ['curtainsider', 'reefer'] },
  { id: 'adiyaman', name: 'Adıyaman', region: 'guneydogu', lat: 37.76, lon: 38.28, economyWeight: 2, specialties: ['tipper', 'curtainsider'] },
  { id: 'sanliurfa', name: 'Şanlıurfa', region: 'guneydogu', lat: 37.16, lon: 38.79, economyWeight: 3, specialties: ['tipper', 'reefer'] },
  { id: 'diyarbakir', name: 'Diyarbakır', region: 'guneydogu', lat: 37.91, lon: 40.23, economyWeight: 4, specialties: ['curtainsider', 'tipper'] },
  { id: 'mardin', name: 'Mardin', region: 'guneydogu', lat: 37.31, lon: 40.74, economyWeight: 2, specialties: ['curtainsider', 'tipper'] },
  { id: 'batman', name: 'Batman', region: 'guneydogu', lat: 37.89, lon: 41.13, economyWeight: 2, specialties: ['tanker', 'tipper'] },
  { id: 'siirt', name: 'Siirt', region: 'guneydogu', lat: 37.93, lon: 41.94, economyWeight: 1, specialties: ['tipper', 'curtainsider'] },
  { id: 'sirnak', name: 'Şırnak (Habur)', region: 'guneydogu', lat: 37.16, lon: 42.56, economyWeight: 3, specialties: ['curtainsider', 'tanker'], isBorder: true, borderTargetRegion: 'Uluslararası Koridor' },
] as const;

export const CITY_MAP: Record<string, CityDef> = Object.fromEntries(
  CITIES.map((c) => [c.id, c])
);
