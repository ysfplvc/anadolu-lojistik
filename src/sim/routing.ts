import { ROADS, type RoadDef } from '../data/roads';

export interface RouteResult {
  pathCityIds: string[];
  totalDistanceKm: number;
  highwayDistanceKm: number;
  estimatedHours: number;
  avgSpeedKmh: number;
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
 * İki şehir arasında Dijkstra ile en kısa süreli rotayı bulur.
 * closedRoadIds verilmişse kapanan kış geçitlerini otomatik dolaşır.
 */
export function findRoute(
  fromCityId: string,
  toCityId: string,
  closedRoadIds?: ReadonlySet<string>
): RouteResult | null {
  if (fromCityId === toCityId) {
    return { pathCityIds: [fromCityId], totalDistanceKm: 0, highwayDistanceKm: 0, estimatedHours: 0, avgSpeedKmh: 80 };
  }

  const hasClosures = closedRoadIds && closedRoadIds.size > 0;
  const cacheKey = `${fromCityId}->${toCityId}`;
  if (!hasClosures) {
    const cached = routeCache.get(cacheKey);
    if (cached !== undefined) return cached;
  }

  const distHours: Record<string, number> = { [fromCityId]: 0 };
  const distKm: Record<string, number> = { [fromCityId]: 0 };
  const distHwyKm: Record<string, number> = { [fromCityId]: 0 };
  const prev: Record<string, string | null> = { [fromCityId]: null };
  const visited = new Set<string>();
  const queue: string[] = [fromCityId];

  while (queue.length > 0) {
    let bestIdx = 0;
    for (let i = 1; i < queue.length; i++) {
      if (distHours[queue[i]] < distHours[queue[bestIdx]]) {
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
      if (hasClosures && closedRoadIds.has(edge.road.id)) continue;

      const edgeHours = edge.road.distanceKm / edge.road.speedLimitKmh;
      const altHours = distHours[current] + edgeHours;
      if (distHours[edge.to] === undefined || altHours < distHours[edge.to]) {
        distHours[edge.to] = altHours;
        distKm[edge.to] = distKm[current] + edge.road.distanceKm;
        distHwyKm[edge.to] = distHwyKm[current] + (edge.road.roadClass === 'highway' ? edge.road.distanceKm : 0);
        prev[edge.to] = current;
        queue.push(edge.to);
      }
    }
  }

  if (distHours[toCityId] === undefined) {
    // Tüm yollar kapalıysa kapalı yolları yoksayarak yedek rota dön
    if (hasClosures) return findRoute(fromCityId, toCityId);
    routeCache.set(cacheKey, null);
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
  };

  if (!hasClosures) {
    routeCache.set(cacheKey, result);
  }
  return result;
}
