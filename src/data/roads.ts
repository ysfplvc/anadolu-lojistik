export type RoadClass = 'highway' | 'divided' | 'mountain';

export interface RoadDef {
  id: string;
  from: string;
  to: string;
  distanceKm: number;
  roadClass: RoadClass;
  speedLimitKmh: number;
  passName?: string;
}

export const ROADS: readonly RoadDef[] = [
  { id: 'edi-tek', from: 'edirne', to: 'tekirdag', distanceKm: 145, roadClass: 'highway', speedLimitKmh: 88 },
  { id: 'edi-ist', from: 'edirne', to: 'istanbul', distanceKm: 235, roadClass: 'highway', speedLimitKmh: 90 },
  { id: 'tek-ist', from: 'tekirdag', to: 'istanbul', distanceKm: 135, roadClass: 'divided', speedLimitKmh: 78 },
  { id: 'tek-can', from: 'tekirdag', to: 'canakkale', distanceKm: 185, roadClass: 'divided', speedLimitKmh: 75 },
  { id: 'ist-koc', from: 'istanbul', to: 'kocaeli', distanceKm: 105, roadClass: 'highway', speedLimitKmh: 88 },
  { id: 'koc-sak', from: 'kocaeli', to: 'sakarya', distanceKm: 45, roadClass: 'highway', speedLimitKmh: 90 },
  { id: 'koc-bur', from: 'kocaeli', to: 'bursa', distanceKm: 135, roadClass: 'highway', speedLimitKmh: 88 },
  { id: 'bur-bal', from: 'bursa', to: 'balikesir', distanceKm: 150, roadClass: 'highway', speedLimitKmh: 88 },
  { id: 'can-bal', from: 'canakkale', to: 'balikesir', distanceKm: 200, roadClass: 'divided', speedLimitKmh: 75 },
  { id: 'bur-esk', from: 'bursa', to: 'eskisehir', distanceKm: 155, roadClass: 'divided', speedLimitKmh: 76 },

  { id: 'sak-bol', from: 'sakarya', to: 'bolu', distanceKm: 115, roadClass: 'highway', speedLimitKmh: 84, passName: 'Bolu Dağı' },
  { id: 'bol-ank', from: 'bolu', to: 'ankara', distanceKm: 190, roadClass: 'highway', speedLimitKmh: 88 },
  { id: 'bol-cor', from: 'bolu', to: 'corum', distanceKm: 330, roadClass: 'divided', speedLimitKmh: 74 },
  { id: 'ank-cor', from: 'ankara', to: 'corum', distanceKm: 245, roadClass: 'divided', speedLimitKmh: 78 },
  { id: 'cor-ama', from: 'corum', to: 'amasya', distanceKm: 92, roadClass: 'divided', speedLimitKmh: 76 },
  { id: 'cor-sam', from: 'corum', to: 'samsun', distanceKm: 170, roadClass: 'divided', speedLimitKmh: 78 },
  { id: 'ama-sam', from: 'amasya', to: 'samsun', distanceKm: 130, roadClass: 'divided', speedLimitKmh: 76 },
  { id: 'ama-siv', from: 'amasya', to: 'sivas', distanceKm: 220, roadClass: 'divided', speedLimitKmh: 72 },
  { id: 'sam-ord', from: 'samsun', to: 'ordu', distanceKm: 150, roadClass: 'divided', speedLimitKmh: 78 },
  { id: 'ord-tra', from: 'ordu', to: 'trabzon', distanceKm: 175, roadClass: 'divided', speedLimitKmh: 78 },
  { id: 'tra-art', from: 'trabzon', to: 'artvin', distanceKm: 215, roadClass: 'divided', speedLimitKmh: 74 },
  { id: 'tra-erz', from: 'trabzon', to: 'erzurum', distanceKm: 295, roadClass: 'mountain', speedLimitKmh: 62, passName: 'Zigana & Kop' },

  { id: 'bal-man', from: 'balikesir', to: 'manisa', distanceKm: 140, roadClass: 'highway', speedLimitKmh: 88 },
  { id: 'man-izm', from: 'manisa', to: 'izmir', distanceKm: 40, roadClass: 'highway', speedLimitKmh: 85 },
  { id: 'izm-ayd', from: 'izmir', to: 'aydin', distanceKm: 115, roadClass: 'highway', speedLimitKmh: 88 },
  { id: 'ayd-mug', from: 'aydin', to: 'mugla', distanceKm: 100, roadClass: 'divided', speedLimitKmh: 72 },
  { id: 'ayd-den', from: 'aydin', to: 'denizli', distanceKm: 125, roadClass: 'highway', speedLimitKmh: 85 },
  { id: 'mug-den', from: 'mugla', to: 'denizli', distanceKm: 145, roadClass: 'divided', speedLimitKmh: 70 },
  { id: 'man-afy', from: 'manisa', to: 'afyon', distanceKm: 295, roadClass: 'divided', speedLimitKmh: 76 },
  { id: 'den-afy', from: 'denizli', to: 'afyon', distanceKm: 220, roadClass: 'divided', speedLimitKmh: 75 },
  { id: 'den-ant', from: 'denizli', to: 'antalya', distanceKm: 220, roadClass: 'divided', speedLimitKmh: 72 },
  { id: 'mug-ant', from: 'mugla', to: 'antalya', distanceKm: 310, roadClass: 'divided', speedLimitKmh: 68 },

  { id: 'esk-ank', from: 'eskisehir', to: 'ankara', distanceKm: 235, roadClass: 'divided', speedLimitKmh: 80 },
  { id: 'esk-afy', from: 'eskisehir', to: 'afyon', distanceKm: 140, roadClass: 'divided', speedLimitKmh: 76 },
  { id: 'afy-isp', from: 'afyon', to: 'isparta', distanceKm: 165, roadClass: 'divided', speedLimitKmh: 74 },
  { id: 'afy-kon', from: 'afyon', to: 'konya', distanceKm: 225, roadClass: 'divided', speedLimitKmh: 78 },
  { id: 'isp-ant', from: 'isparta', to: 'antalya', distanceKm: 130, roadClass: 'divided', speedLimitKmh: 72 },
  { id: 'isp-kon', from: 'isparta', to: 'konya', distanceKm: 245, roadClass: 'divided', speedLimitKmh: 72 },
  { id: 'ant-mer', from: 'antalya', to: 'mersin', distanceKm: 485, roadClass: 'mountain', speedLimitKmh: 62 },
  { id: 'kon-ant', from: 'konya', to: 'antalya', distanceKm: 300, roadClass: 'divided', speedLimitKmh: 70 },
  { id: 'kon-mer', from: 'konya', to: 'mersin', distanceKm: 345, roadClass: 'mountain', speedLimitKmh: 66, passName: 'Sertavul' },
  { id: 'ank-kon', from: 'ankara', to: 'konya', distanceKm: 260, roadClass: 'divided', speedLimitKmh: 82 },
  { id: 'ank-aks', from: 'ankara', to: 'aksaray', distanceKm: 225, roadClass: 'highway', speedLimitKmh: 90 },
  { id: 'kon-aks', from: 'konya', to: 'aksaray', distanceKm: 145, roadClass: 'divided', speedLimitKmh: 80 },
  { id: 'aks-kay', from: 'aksaray', to: 'kayseri', distanceKm: 155, roadClass: 'divided', speedLimitKmh: 78 },
  { id: 'aks-ada', from: 'aksaray', to: 'adana', distanceKm: 265, roadClass: 'highway', speedLimitKmh: 86, passName: 'Pozantı' },
  { id: 'ank-kay', from: 'ankara', to: 'kayseri', distanceKm: 320, roadClass: 'divided', speedLimitKmh: 80 },
  { id: 'ank-siv', from: 'ankara', to: 'sivas', distanceKm: 440, roadClass: 'divided', speedLimitKmh: 78 },
  { id: 'kay-siv', from: 'kayseri', to: 'sivas', distanceKm: 195, roadClass: 'divided', speedLimitKmh: 76 },
  { id: 'kay-kah', from: 'kayseri', to: 'kahramanmaras', distanceKm: 270, roadClass: 'mountain', speedLimitKmh: 66 },
  { id: 'kay-mal', from: 'kayseri', to: 'malatya', distanceKm: 340, roadClass: 'divided', speedLimitKmh: 74 },

  { id: 'mer-ada', from: 'mersin', to: 'adana', distanceKm: 70, roadClass: 'highway', speedLimitKmh: 88 },
  { id: 'ada-hat', from: 'adana', to: 'hatay', distanceKm: 140, roadClass: 'highway', speedLimitKmh: 86 },
  { id: 'ada-gaz', from: 'adana', to: 'gaziantep', distanceKm: 215, roadClass: 'highway', speedLimitKmh: 86 },
  { id: 'ada-kah', from: 'adana', to: 'kahramanmaras', distanceKm: 195, roadClass: 'divided', speedLimitKmh: 76 },
  { id: 'hat-gaz', from: 'hatay', to: 'gaziantep', distanceKm: 170, roadClass: 'divided', speedLimitKmh: 76 },
  { id: 'kah-gaz', from: 'kahramanmaras', to: 'gaziantep', distanceKm: 80, roadClass: 'divided', speedLimitKmh: 78 },
  { id: 'kah-mal', from: 'kahramanmaras', to: 'malatya', distanceKm: 225, roadClass: 'divided', speedLimitKmh: 72 },
  { id: 'gaz-san', from: 'gaziantep', to: 'sanliurfa', distanceKm: 145, roadClass: 'highway', speedLimitKmh: 88 },
  { id: 'san-diy', from: 'sanliurfa', to: 'diyarbakir', distanceKm: 180, roadClass: 'divided', speedLimitKmh: 78 },
  { id: 'san-sir', from: 'sanliurfa', to: 'sirnak', distanceKm: 385, roadClass: 'divided', speedLimitKmh: 76 },
  { id: 'diy-sir', from: 'diyarbakir', to: 'sirnak', distanceKm: 280, roadClass: 'divided', speedLimitKmh: 72 },

  { id: 'siv-mal', from: 'sivas', to: 'malatya', distanceKm: 245, roadClass: 'divided', speedLimitKmh: 74 },
  { id: 'siv-erz', from: 'sivas', to: 'erzurum', distanceKm: 440, roadClass: 'divided', speedLimitKmh: 72 },
  { id: 'mal-diy', from: 'malatya', to: 'diyarbakir', distanceKm: 250, roadClass: 'divided', speedLimitKmh: 74 },
  { id: 'diy-van', from: 'diyarbakir', to: 'van', distanceKm: 380, roadClass: 'divided', speedLimitKmh: 70 },
  { id: 'erz-agr', from: 'erzurum', to: 'agri', distanceKm: 185, roadClass: 'divided', speedLimitKmh: 72 },
  { id: 'erz-art', from: 'erzurum', to: 'artvin', distanceKm: 225, roadClass: 'mountain', speedLimitKmh: 60 },
  { id: 'agr-van', from: 'agri', to: 'van', distanceKm: 230, roadClass: 'divided', speedLimitKmh: 70 },

  // v1.1.0: Gerçekçi eksik Türkiye karayolu koridorları
  { id: 'sak-esk', from: 'sakarya', to: 'eskisehir', distanceKm: 195, roadClass: 'divided', speedLimitKmh: 78 },
  { id: 'can-izm', from: 'canakkale', to: 'izmir', distanceKm: 325, roadClass: 'divided', speedLimitKmh: 78 },
  { id: 'ank-afy', from: 'ankara', to: 'afyon', distanceKm: 255, roadClass: 'divided', speedLimitKmh: 82 },
  { id: 'cor-kay', from: 'corum', to: 'kayseri', distanceKm: 290, roadClass: 'divided', speedLimitKmh: 76 },
  { id: 'siv-ord', from: 'sivas', to: 'ordu', distanceKm: 310, roadClass: 'mountain', speedLimitKmh: 64 },
  { id: 'kon-ada', from: 'konya', to: 'adana', distanceKm: 350, roadClass: 'highway', speedLimitKmh: 84, passName: 'Pozantı' },
  { id: 'kay-ada', from: 'kayseri', to: 'adana', distanceKm: 330, roadClass: 'highway', speedLimitKmh: 84 },
  { id: 'mal-san', from: 'malatya', to: 'sanliurfa', distanceKm: 275, roadClass: 'divided', speedLimitKmh: 74 },
  { id: 'mal-erz', from: 'malatya', to: 'erzurum', distanceKm: 430, roadClass: 'divided', speedLimitKmh: 72 },
  { id: 'erz-diy', from: 'erzurum', to: 'diyarbakir', distanceKm: 395, roadClass: 'mountain', speedLimitKmh: 66 },
  { id: 'van-sir', from: 'van', to: 'sirnak', distanceKm: 335, roadClass: 'mountain', speedLimitKmh: 60 },
] as const;

export function findRoadBetween(a: string, b: string): RoadDef | undefined {
  return ROADS.find((r) => (r.from === a && r.to === b) || (r.from === b && r.to === a));
}
