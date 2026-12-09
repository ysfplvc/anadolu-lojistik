import { CITY_MAP } from '../data/cities';
import { ECONOMY } from '../data/economy';
import { ROADS, type RoadDef } from '../data/roads';
import type { RoadEvent, RoutePreference } from './types';

export interface RouteResult {
  pathCityIds: string[];
  totalDistanceKm: number;
  highwayDistanceKm: number;
  estimatedHours: number;
  avgSpeedKmh: number;
  estimatedTollCost: number;
  avgFuelMultiplier: number;
}

export interface RouteOptions {
  preference?: RoutePreference;
  fuelCostPerKm?: number;
  truckMaxSpeedKmh?: number;
  truckHp?: number;
  isRealistic?: boolean;
  roadEvents?: Record<string, RoadEvent>;
}

export interface SegmentPhysics {
  speedKmh: number;
  fuelMultiplier: number;
  tollPerKm: number;
  slopePct: number;
}

/**
 * Yol sınıfı (yeşil ~80-90, kırmızı ~70-80, siyah ~60-70 km/s),
 * motor gücü (HP), yönlü rakım eğimi ve dağ geçidi (%50 hız düşüşü) fiziğini hesaplar.
 */
export function computeSegmentPhysics(
  road: RoadDef,
  fromCityId: string,
  toCityId: string,
  truckMaxSpeedKmh = 90,
  truckHp = 440,
  isRealistic = false
): SegmentPhysics {
  // 400 HP -> 0.12, 440 HP -> 0.35, 480 HP -> 0.60, 540 HP -> 0.94
  const hpRatio = Math.max(0, Math.min(1, (truckHp - 380) / 170));
  const baseCruise =
    road.roadClass === 'highway'
      ? 80 + hpRatio * 10
      : road.roadClass === 'divided'
        ? 70 + hpRatio * 10
        : 60 + hpRatio * 10;

  const cappedBase = Math.min(baseCruise, road.speedLimitKmh, truckMaxSpeedKmh + 6);

  const elevA = CITY_MAP[fromCityId]?.elevationM ?? 500;
  const elevB = CITY_MAP[toCityId]?.elevationM ?? 500;
  const diffM = elevB - elevA;
  const distM = Math.max(1000, road.distanceKm * 1000);
  const slopePct = (diffM / distM) * 100;

  // Güçlü motor (540 HP) eğimde daha az hız kaybeder; Gerçekçi modda eğim etkisi +%25 daha belirgin
  const powerPenaltyFactor = (1.18 - hpRatio * 0.38) * (isRealistic ? 1.25 : 1.0);
  let speedSlopeFactor = 1.0;
  let fuelSlopeFactor = 1.0;
  if (diffM > 0) {
    const rawClimb = Math.min(0.32, (diffM / 2500) * powerPenaltyFactor);
    speedSlopeFactor = Math.max(0.66, 1 - rawClimb);
    fuelSlopeFactor = Math.min(1.48, 1 + (diffM / 2000) * powerPenaltyFactor);
  } else if (diffM < 0) {
    const drop = -diffM;
    speedSlopeFactor = Math.min(1.06, 1 + Math.min(0.06, drop / 4000));
    fuelSlopeFactor = Math.max(0.75, 1 - Math.min(0.25, drop / 2400));
  }

  // Dağ geçitlerinde seyahat hızı yarı yarıya düşer (%50)
  const isPass = Boolean(road.isPass || road.passName);
  const passSpeedFactor = isPass ? 0.5 : 1.0;
  const passFuelFactor = isPass ? 1.15 : 1.0;

  const speedKmh = Math.max(24, cappedBase * speedSlopeFactor * passSpeedFactor);
  const fuelMultiplier = fuelSlopeFactor * passFuelFactor;
  const tollPerKm = road.roadClass === 'highway' ? ECONOMY.highwayTollPerKm : 0;

  return { speedKmh, fuelMultiplier, tollPerKm, slopePct };
}

interface AdjEdge {
  to: string;
  road: RoadDef;
}

const ADJACENCY: Record<string, AdjEdge[]> = {};
for (const road of ROADS) {
  if (!ADJACENCY[road.from]) ADJACENCY[road.from] = [];
  if (!ADJACENCY[road.to]) ADJACENCY[road.to] = [];
  ADJACENCY[road.from].push({ to: road.to, road });
  ADJACENCY[road.to].push({ to: road.from, road });
}

const routeCache = new Map<string, RouteResult | null>();

/**
 * Çok faktörlü Dijkstra rota bulucu:
 * Yol süresi, yönlü rakım yakıt tüketimi, 3 TL/km otoyol ücreti,
 * dağ geçidi kullanımı ve aktif yol/kış olaylarını dikkate alır.
 */
export function findRoute(
  fromCityId: string,
  toCityId: string,
  closedRoadIds?: ReadonlySet<string>,
  options?: RouteOptions
): RouteResult | null {
  if (fromCityId === toCityId) {
    return {
      pathCityIds: [fromCityId],
      totalDistanceKm: 0,
      highwayDistanceKm: 0,
      estimatedHours: 0,
      avgSpeedKmh: 80,
      estimatedTollCost: 0,
      avgFuelMultiplier: 1,
    };
  }

  const preference: RoutePreference = options?.preference ?? 'fastest';
  const baseFuelPerKm = options?.fuelCostPerKm ?? 19;
  const truckMaxSpeedKmh = options?.truckMaxSpeedKmh ?? 90;
  const roadEvents = options?.roadEvents;
  const hasClosures = Boolean(closedRoadIds && closedRoadIds.size > 0);
  const hasDynamic = hasClosures || Boolean(roadEvents && Object.keys(roadEvents).length > 0) || Boolean(options?.fuelCostPerKm);

  const cacheKey = `${fromCityId}->${toCityId}:${preference}:${truckMaxSpeedKmh}`;
  if (!hasDynamic) {
    const cached = routeCache.get(cacheKey);
    if (cached !== undefined) return cached;
  }

  const distCost: Record<string, number> = { [fromCityId]: 0 };
  const distHours: Record<string, number> = { [fromCityId]: 0 };
  const distKm: Record<string, number> = { [fromCityId]: 0 };
  const distHwyKm: Record<string, number> = { [fromCityId]: 0 };
  const distToll: Record<string, number> = { [fromCityId]: 0 };
  const distFuelWeighted: Record<string, number> = { [fromCityId]: 0 };
  const prev: Record<string, string | null> = { [fromCityId]: null };
  const visited = new Set<string>();
  const queue: string[] = [fromCityId];

  while (queue.length > 0) {
    let bestIdx = 0;
    for (let i = 1; i < queue.length; i++) {
      if (distCost[queue[i]] < distCost[queue[bestIdx]]) {
        bestIdx = i;
      }
    }
    const current = queue.splice(bestIdx, 1)[0];
    if (visited.has(current)) continue;
    visited.add(current);

    if (current === toCityId) break;

    const edges = ADJACENCY[current] ?? [];
    for (const edge of edges) {
      if (visited.has(edge.to)) continue;
      if (hasClosures && closedRoadIds!.has(edge.road.id)) continue;

      const phys = computeSegmentPhysics(
        edge.road,
        current,
        edge.to,
        truckMaxSpeedKmh,
        options?.truckHp ?? 440,
        Boolean(options?.isRealistic)
      );
      let eventSpeedFactor = 1.0;
      if (roadEvents) {
        const ev = Object.values(roadEvents).find((e) => e.roadId === edge.road.id);
        if (ev) {
          if (ev.status === 'closed') continue;
          if (ev.status === 'slow') eventSpeedFactor = ev.speedFactor;
        }
      }

      const segHours = edge.road.distanceKm / Math.max(12, phys.speedKmh * eventSpeedFactor);
      const segFuelCost = edge.road.distanceKm * baseFuelPerKm * phys.fuelMultiplier;
      const segTollCost = edge.road.distanceKm * phys.tollPerKm;

      // Otoyol Tercih Et (Hızlı): süreyi önceler, aşırı uzun/masraflı sapmalardan kaçınır
      // Ekonomik / Ücretsiz: yol ücreti + yakıt tüketimini önceler, ücretli otoyoldan kaçınır
      // Dengeli: süre, yakıt ve otoyol ücretini dengeler
      const edgeWeight =
        preference === 'economic'
          ? segFuelCost + segTollCost * 3.5 + segHours * 45
          : preference === 'balanced'
            ? segHours * 110 + segFuelCost * 0.65 + segTollCost * 1.15
            : segHours * 180 + (segFuelCost + segTollCost) * 0.04;

      const altCost = distCost[current] + edgeWeight;
      if (distCost[edge.to] === undefined || altCost < distCost[edge.to]) {
        distCost[edge.to] = altCost;
        distHours[edge.to] = distHours[current] + segHours;
        distKm[edge.to] = distKm[current] + edge.road.distanceKm;
        distHwyKm[edge.to] = distHwyKm[current] + (edge.road.roadClass === 'highway' ? edge.road.distanceKm : 0);
        distToll[edge.to] = distToll[current] + segTollCost;
        distFuelWeighted[edge.to] = distFuelWeighted[current] + edge.road.distanceKm * phys.fuelMultiplier;
        prev[edge.to] = current;
        queue.push(edge.to);
      }
    }
  }

  if (distCost[toCityId] === undefined) {
    if (hasClosures) return findRoute(fromCityId, toCityId, undefined, options);
    if (!hasDynamic) routeCache.set(cacheKey, null);
    return null;
  }

  const pathCityIds: string[] = [];
  let cursor: string | null = toCityId;
  while (cursor !== null) {
    pathCityIds.unshift(cursor);
    cursor = prev[cursor] ?? null;
  }

  const totalDistanceKm = distKm[toCityId];
  const highwayDistanceKm = distHwyKm[toCityId] ?? 0;
  const estimatedHours = distHours[toCityId];
  const result: RouteResult = {
    pathCityIds,
    totalDistanceKm,
    highwayDistanceKm,
    estimatedHours,
    avgSpeedKmh: totalDistanceKm / Math.max(estimatedHours, 0.01),
    estimatedTollCost: Math.round(distToll[toCityId] ?? 0),
    avgFuelMultiplier: totalDistanceKm > 0 ? (distFuelWeighted[toCityId] ?? totalDistanceKm) / totalDistanceKm : 1,
  };

  if (!hasDynamic) {
    routeCache.set(cacheKey, result);
  }
  return result;
}
