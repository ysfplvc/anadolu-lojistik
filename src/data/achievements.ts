export interface AchievementDef {
  id: string;
  title: string;
  description: string;
  icon: string;
}

export const ACHIEVEMENTS: readonly AchievementDef[] = [
  {
    id: 'ach_first_job',
    title: 'İlk Direksiyon',
    description: 'İlk yük seferini başarıyla tamamla.',
    icon: '🚚',
  },
  {
    id: 'ach_company_founded',
    title: 'Patron Oldun',
    description: 'Kendi lojistik şirketini ve Ana Merkezini kur.',
    icon: '🏢',
  },
  {
    id: 'ach_first_truck',
    title: 'İlk Çekici',
    description: 'Filona ilk kendi çekicini satın al.',
    icon: '🔑',
  },
  {
    id: 'ach_multi_branch',
    title: 'Bölgesel Ağ',
    description: 'En az 2 farklı şehirde şube aç.',
    icon: '🗺️',
  },
  {
    id: 'ach_hub_level3',
    title: 'Lojistik Üssü',
    description: 'Bir şubenin garajını Seviye 3 (Hub) düzeyine yükselt.',
    icon: '⚡',
  },
  {
    id: 'ach_first_manager',
    title: 'Otomasyon Çağı',
    description: 'Seviye 2+ bir şubeye ilk Şube Müdürünü ata.',
    icon: '👔',
  },
  {
    id: 'ach_specialist_driver',
    title: 'Uzman Kadro',
    description: 'Bir şoföre ADR veya Ağır Nakliye belgesi kazandır.',
    icon: '🎓',
  },
  {
    id: 'ach_first_contract',
    title: 'Güvenilir Ortak',
    description: 'İlk düzenli firma kontratını zamanında tamamla.',
    icon: '📑',
  },
  {
    id: 'ach_first_tender',
    title: 'İhale Fatihi',
    description: 'İlk Büyük Devlet veya Sanayi İhalesini tamamla.',
    icon: '🏛️',
  },
  {
    id: 'ach_millionaire',
    title: 'Milyoner Lojistikçi',
    description: 'Kasanda aynı anda 1.000.000 ₺ nakit biriktir.',
    icon: '💰',
  },
  {
    id: 'ach_big_fleet',
    title: 'Dev Filo',
    description: 'Aynı anda en az 10 çekiciye ulaş.',
    icon: '🚛',
  },
  {
    id: 'ach_market_leader',
    title: 'Türkiye’nin #1 Lideri',
    description: 'Pazar payı sıralamasında 1. sıraya yüksel.',
    icon: '🏆',
  },
] as const;

export const ACHIEVEMENT_MAP: Record<string, AchievementDef> = Object.fromEntries(
  ACHIEVEMENTS.map((a) => [a.id, a])
);
