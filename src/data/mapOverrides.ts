import { CITIES, type CityDef, type RegionId } from './cities';
import { ROADS, type RoadClass, type RoadDef } from './roads';
import { ROAD_WAYPOINTS, type LonLat } from './turkeyGeo';

const STORAGE_KEY = 'al_custom_map_v4';

export interface CustomMapData {
  cities: CityDef[];
  roads: RoadDef[];
  waypoints: Record<string, LonLat[]>;
}

export function cloneMapData(data: CustomMapData): CustomMapData {
  const waypoints: Record<string, LonLat[]> = {};
  for (const [k, pts] of Object.entries(data.waypoints)) {
    waypoints[k] = pts.map(([lon, lat]) => [lon, lat]);
  }
  return {
    cities: data.cities.map((c) => ({ ...c, specialties: [...c.specialties] })),
    roads: data.roads.map((r) => ({ ...r })),
    waypoints,
  };
}

export function getDefaultMapData(): CustomMapData {
  const cities: CityDef[] = CITIES.map((c) => ({ ...c, specialties: [...c.specialties] }));
  const roads: RoadDef[] = ROADS.map((r) => ({ ...r }));
  const waypoints: Record<string, LonLat[]> = {};
  for (const [k, pts] of Object.entries(ROAD_WAYPOINTS)) {
    waypoints[k] = pts.map(([lon, lat]) => [lon, lat]);
  }
  return { cities, roads, waypoints };
}

export function loadCustomMapData(): CustomMapData {
  const base = getDefaultMapData();
  if (typeof window === 'undefined' || !window.localStorage) return base;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return base;
    return parseCustomMapJson(raw) ?? base;
  } catch {
    return base;
  }
}

export function parseCustomMapJson(raw: string): CustomMapData | null {
  try {
    const parsed = JSON.parse(raw) as Partial<CustomMapData>;
    if (!Array.isArray(parsed.cities) || parsed.cities.length === 0) return null;
    if (!Array.isArray(parsed.roads)) return null;

    const cities: CityDef[] = parsed.cities
      .filter((c) => c && typeof c.id === 'string' && typeof c.name === 'string')
      .map((c) => ({
        id: c.id,
        name: c.name,
        region: (c.region as RegionId) ?? 'ic_anadolu',
        lat: Number(c.lat),
        lon: Number(c.lon),
        elevationM: typeof c.elevationM === 'number' ? Math.round(c.elevationM) : undefined,
        economyWeight: Math.max(1, Math.min(5, Number(c.economyWeight) || 2)),
        specialties: Array.isArray(c.specialties) && c.specialties.length > 0 ? [...c.specialties] : ['curtainsider'],
        isPort: Boolean(c.isPort),
        isBorder: Boolean(c.isBorder),
        isJunction: Boolean(c.isJunction),
        borderTargetRegion: c.isBorder ? c.borderTargetRegion ?? 'Uluslararası Koridor' : undefined,
      }));

    const roads: RoadDef[] = parsed.roads
      .filter((r) => r && typeof r.id === 'string' && typeof r.from === 'string' && typeof r.to === 'string')
      .map((r) => ({
        id: r.id,
        from: r.from,
        to: r.to,
        distanceKm: Math.max(10, Math.round(Number(r.distanceKm) || 100)),
        roadClass: (r.roadClass === 'highway' || r.roadClass === 'divided' || r.roadClass === 'mountain'
          ? r.roadClass
          : 'divided') as RoadClass,
        speedLimitKmh: Number(r.speedLimitKmh) || 76,
        isPass: Boolean(r.isPass || r.passName),
        passName: r.passName || undefined,
      }));

    const waypoints: Record<string, LonLat[]> = {};
    if (parsed.waypoints && typeof parsed.waypoints === 'object') {
      for (const [k, pts] of Object.entries(parsed.waypoints)) {
        if (Array.isArray(pts) && pts.length > 0) {
          waypoints[k] = pts.map(([lon, lat]) => [Number(lon), Number(lat)]);
        }
      }
    }

    return { cities, roads, waypoints };
  } catch {
    return null;
  }
}

export function saveCustomMapData(data: CustomMapData): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    // depolama doluysa sessiz geç
  }
}

export function resetCustomMapData(): CustomMapData {
  if (typeof window !== 'undefined' && window.localStorage) {
    localStorage.removeItem(STORAGE_KEY);
  }
  return getDefaultMapData();
}

export function createCityId(name: string, existing: CityDef[]): string {
  const trMap: Record<string, string> = {
    ç: 'c', ğ: 'g', ı: 'i', İ: 'i', ö: 'o', ş: 's', ü: 'u',
    Ç: 'c', Ğ: 'g', Ö: 'o', Ş: 's', Ü: 'u',
  };
  const slug = name
    .split('')
    .map((ch) => trMap[ch] ?? ch)
    .join('')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '') || 'sehir';
  const ids = new Set(existing.map((c) => c.id));
  let id = slug;
  let i = 2;
  while (ids.has(id)) {
    id = `${slug}_${i}`;
    i += 1;
  }
  return id;
}

export function createRoadId(from: string, to: string, roadClass: RoadClass, existing: RoadDef[]): string {
  const base = `${from.slice(0, 3)}-${to.slice(0, 3)}${roadClass === 'divided' ? '-d' : roadClass === 'mountain' ? '-m' : ''}`;
  let id = base;
  let i = 2;
  const ids = new Set(existing.map((r) => r.id));
  while (ids.has(id)) {
    id = `${base}-${i}`;
    i += 1;
  }
  return id;
}

export function estimateKmBetween(a: { lon: number; lat: number }, b: { lon: number; lat: number }): number {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLon = (b.lon - a.lon) * rad;
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
  const straightKm = 6371 * 2 * Math.atan2(Math.sqrt(s), Math.sqrt(1 - s));
  return Math.max(20, Math.round((straightKm * 1.22) / 5) * 5);
}

export function buildExportPayload(data: CustomMapData): string {
  const citiesOut = data.cities.map((c) => ({
    ...c,
    lon: Number(c.lon.toFixed(3)),
    lat: Number(c.lat.toFixed(3)),
  }));
  const waypointsOut: Record<string, [number, number][]> = {};
  for (const [k, pts] of Object.entries(data.waypoints)) {
    if (pts.length > 0) {
      waypointsOut[k] = pts.map(([lon, lat]) => [Number(lon.toFixed(3)), Number(lat.toFixed(3))]);
    }
  }
  return JSON.stringify(
    {
      version: 'anadolu-map-editor-v2',
      cities: citiesOut,
      roads: data.roads,
      waypoints: waypointsOut,
    },
    null,
    2
  );
}
