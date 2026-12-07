import { CITIES, CITY_MAP } from '../data/cities';
import { findRoadBetween, ROADS, type RoadDef } from '../data/roads';
import {
  ANATOLIA_POLYGON,
  CYPRUS_POLYGON,
  ISLANDS,
  LAKES,
  MAP_BOUNDS,
  ROAD_WAYPOINTS,
  THRACE_POLYGON,
  type LonLat,
} from '../data/turkeyGeo';
import type { ActiveTrip, GameState } from '../sim/types';

export type MapTheme = 'light' | 'dark';

interface Vec2 {
  x: number;
  y: number;
}

interface Palette {
  seaTop: string;
  seaBottom: string;
  grid: string;
  coastGlow: string;
  landFill: string;
  landStroke: string;
  cyprusFill: string;
  lakeFill: string;
  lakeStroke: string;
  highwayCasing: string;
  highwayFill: string;
  dividedCasing: string;
  dividedFill: string;
  mountainFill: string;
  cityDot: string;
  cityDotMajor: string;
  cityStroke: string;
  citySelected: string;
  hqColor: string;
  branchColor: string;
  labelText: string;
  labelHalo: string;
  routeHighlight: string;
  truckBody: string;
  truckCab: string;
  truckFreelance: string;
}

const PALETTES: Record<MapTheme, Palette> = {
  light: {
    seaTop: '#cde4f5',
    seaBottom: '#b8d7ee',
    grid: 'rgba(30, 58, 95, 0.08)',
    coastGlow: 'rgba(14, 116, 144, 0.14)',
    landFill: '#f7f5ee',
    landStroke: '#8d99ae',
    cyprusFill: '#ebe7dc',
    lakeFill: '#a8d1ec',
    lakeStroke: '#7fb3d5',
    highwayCasing: '#9a3412',
    highwayFill: '#f97316',
    dividedCasing: '#991b1b',
    dividedFill: '#ef4444',
    mountainFill: '#a16207',
    cityDot: '#334155',
    cityDotMajor: '#0f172a',
    cityStroke: '#ffffff',
    citySelected: '#d97706',
    hqColor: '#16a34a',
    branchColor: '#2563eb',
    labelText: '#0f172a',
    labelHalo: 'rgba(255, 255, 255, 0.9)',
    routeHighlight: '#0284c7',
    truckBody: '#0f766e',
    truckCab: '#f59e0b',
    truckFreelance: '#2563eb',
  },
  dark: {
    seaTop: '#081426',
    seaBottom: '#0d1f36',
    grid: 'rgba(148, 163, 184, 0.08)',
    coastGlow: 'rgba(56, 189, 248, 0.15)',
    landFill: '#1b2638',
    landStroke: '#475569',
    cyprusFill: '#152030',
    lakeFill: '#0e2942',
    lakeStroke: '#38bdf8',
    highwayCasing: '#431407',
    highwayFill: '#fb923c',
    dividedCasing: '#450a0a',
    dividedFill: '#f87171',
    mountainFill: '#ca8a04',
    cityDot: '#cbd5e1',
    cityDotMajor: '#f8fafc',
    cityStroke: '#0f172a',
    citySelected: '#fbbf24',
    hqColor: '#22c55e',
    branchColor: '#38bdf8',
    labelText: '#f1f5f9',
    labelHalo: 'rgba(15, 23, 42, 0.88)',
    routeHighlight: '#38bdf8',
    truckBody: '#14b8a6',
    truckCab: '#fbbf24',
    truckFreelance: '#60a5fa',
  },
};

const COS_LAT = Math.cos(MAP_BOUNDS.centerLatRad);
const WORLD_W = 1600;
const LON_SPAN = MAP_BOUNDS.maxLon - MAP_BOUNDS.minLon;
const LAT_SPAN = MAP_BOUNDS.maxLat - MAP_BOUNDS.minLat;
const WORLD_H = Math.round(WORLD_W * (LAT_SPAN / (LON_SPAN * COS_LAT)));

function project(lon: number, lat: number): Vec2 {
  const x = ((lon - MAP_BOUNDS.minLon) / LON_SPAN) * WORLD_W;
  const y = ((MAP_BOUNDS.maxLat - lat) / LAT_SPAN) * WORLD_H;
  return { x, y };
}

function samplePolyline(points: Vec2[], subdivisions = 8): Vec2[] {
  if (points.length <= 2) return points;
  const result: Vec2[] = [];
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[Math.max(0, i - 1)];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[Math.min(points.length - 1, i + 2)];
    for (let s = 0; s < subdivisions; s++) {
      const t = s / subdivisions;
      const t2 = t * t;
      const t3 = t2 * t;
      const x =
        0.5 *
        (2 * p1.x +
          (-p0.x + p2.x) * t +
          (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 +
          (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3);
      const y =
        0.5 *
        (2 * p1.y +
          (-p0.y + p2.y) * t +
          (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 +
          (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3);
      result.push({ x, y });
    }
  }
  result.push(points[points.length - 1]);
  return result;
}

function buildRoadCurve(road: RoadDef): Vec2[] {
  const fromCity = CITY_MAP[road.from];
  const toCity = CITY_MAP[road.to];
  const pts: Vec2[] = [project(fromCity.lon, fromCity.lat)];
  const wps = ROAD_WAYPOINTS[road.id];
  if (wps) {
    for (const [lon, lat] of wps) {
      pts.push(project(lon, lat));
    }
  }
  pts.push(project(toCity.lon, toCity.lat));
  return samplePolyline(pts, 10);
}

const CITY_POS: Record<string, Vec2> = Object.fromEntries(
  CITIES.map((c) => [c.id, project(c.lon, c.lat)])
);
const ROAD_CURVES: Record<string, Vec2[]> = Object.fromEntries(
  ROADS.map((r) => [r.id, buildRoadCurve(r)])
);

function tracePolygon(ctx: CanvasRenderingContext2D, coords: readonly LonLat[]): void {
  ctx.beginPath();
  coords.forEach(([lon, lat], idx) => {
    const p = project(lon, lat);
    if (idx === 0) ctx.moveTo(p.x, p.y);
    else ctx.lineTo(p.x, p.y);
  });
  ctx.closePath();
}

function traceVecPath(ctx: CanvasRenderingContext2D, pts: Vec2[]): void {
  if (pts.length < 2) return;
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) {
    ctx.lineTo(pts[i].x, pts[i].y);
  }
}

export class TurkeyMapRenderer {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private offscreen: HTMLCanvasElement;
  private offCtx: CanvasRenderingContext2D;

  private width = 800;
  private height = 500;
  private dpr = 1;

  private camX = WORLD_W * 0.5;
  private camY = WORLD_H * 0.5;
  private zoom = 1;
  private minZoom = 0.45;
  private maxZoom = 4.2;

  private theme: MapTheme = 'dark';
  private staticDirty = true;
  private selectedCityId: string | null = null;
  private onCitySelect: (cityId: string) => void;
  private onTripSelect?: (tripId: string) => void;
  private latestState: GameState | null = null;
  private followTripId: string | null = null;

  private activePointers = new Map<number, Vec2>();
  private isDragging = false;
  private dragMoved = false;
  private lastPanPos: Vec2 = { x: 0, y: 0 };
  private lastPinchDist = 0;

  constructor(container: HTMLElement, onCitySelect: (cityId: string) => void) {
    this.onCitySelect = onCitySelect;

    this.canvas = document.createElement('canvas');
    this.canvas.className = 'map-canvas';
    container.innerHTML = '';
    container.appendChild(this.canvas);

    this.ctx = this.canvas.getContext('2d')!;
    this.offscreen = document.createElement('canvas');
    this.offscreen.width = WORLD_W * 2;
    this.offscreen.height = WORLD_H * 2;
    this.offCtx = this.offscreen.getContext('2d')!;

    this.bindEvents();
    this.resize(container);
    this.fitTurkey();

    const ro = new ResizeObserver(() => this.resize(container));
    ro.observe(container);
  }

  public setTheme(theme: MapTheme): void {
    if (this.theme !== theme) {
      this.theme = theme;
      this.staticDirty = true;
    }
  }

  public setSelectedCity(cityId: string | null): void {
    this.selectedCityId = cityId;
  }

  public setOnTripSelect(cb: (tripId: string) => void): void {
    this.onTripSelect = cb;
  }

  public setFollowTrip(tripId: string | null): void {
    this.followTripId = tripId;
  }

  public focusOnTrip(state: GameState, tripId: string): void {
    const trip = state.activeTrips[tripId];
    if (!trip) return;
    const pose = this.getTripPose(trip);
    if (!pose) return;
    this.camX = pose.pos.x;
    this.camY = pose.pos.y;
    this.zoom = Math.max(this.zoom, 1.75);
  }

  public fitTurkey(): void {
    const padX = this.width / WORLD_W;
    const padY = this.height / WORLD_H;
    this.zoom = Math.max(this.minZoom, Math.min(padX, padY) * 0.95);
    this.camX = WORLD_W * 0.5;
    this.camY = WORLD_H * 0.5;
  }

  public zoomBy(factor: number): void {
    this.zoom = Math.max(this.minZoom, Math.min(this.maxZoom, this.zoom * factor));
  }

  public focusCity(cityId: string, minZoomLevel = 1.65): void {
    const pos = CITY_POS[cityId];
    if (!pos) return;
    this.camX = pos.x;
    this.camY = pos.y;
    this.zoom = Math.max(this.zoom, minZoomLevel);
    this.selectedCityId = cityId;
  }

  public focusOnPlayer(state: GameState): void {
    const player = state.drivers['player'];
    if (!player) return;
    if (player.activeTripId && state.activeTrips[player.activeTripId]) {
      const pose = this.getTripPose(state.activeTrips[player.activeTripId]);
      if (pose) {
        this.camX = pose.pos.x;
        this.camY = pose.pos.y;
        this.zoom = Math.max(this.zoom, 1.65);
        return;
      }
    }
    this.focusCity(player.cityId, 1.75);
  }

  private resize(container: HTMLElement): void {
    const rect = container.getBoundingClientRect();
    this.width = Math.max(200, Math.floor(rect.width));
    this.height = Math.max(200, Math.floor(rect.height));
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);

    this.canvas.width = Math.floor(this.width * this.dpr);
    this.canvas.height = Math.floor(this.height * this.dpr);
    this.canvas.style.width = `${this.width}px`;
    this.canvas.style.height = `${this.height}px`;
  }

  private screenToWorld(sx: number, sy: number): Vec2 {
    return {
      x: (sx - this.width / 2) / this.zoom + this.camX,
      y: (sy - this.height / 2) / this.zoom + this.camY,
    };
  }

  private worldToScreen(wx: number, wy: number): Vec2 {
    return {
      x: (wx - this.camX) * this.zoom + this.width / 2,
      y: (wy - this.camY) * this.zoom + this.height / 2,
    };
  }

  private bindEvents(): void {
    this.canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      const rect = this.canvas.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;
      const before = this.screenToWorld(sx, sy);

      const factor = e.deltaY < 0 ? 1.15 : 0.87;
      this.zoom = Math.max(this.minZoom, Math.min(this.maxZoom, this.zoom * factor));

      const after = this.screenToWorld(sx, sy);
      this.camX += before.x - after.x;
      this.camY += before.y - after.y;
    }, { passive: false });

    this.canvas.addEventListener('pointerdown', (e) => {
      this.canvas.setPointerCapture(e.pointerId);
      const rect = this.canvas.getBoundingClientRect();
      const pos = { x: e.clientX - rect.left, y: e.clientY - rect.top };
      this.activePointers.set(e.pointerId, pos);

      if (this.activePointers.size === 1) {
        this.isDragging = true;
        this.dragMoved = false;
        this.lastPanPos = pos;
      } else if (this.activePointers.size === 2) {
        const pts = Array.from(this.activePointers.values());
        this.lastPinchDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      }
    });

    this.canvas.addEventListener('pointermove', (e) => {
      if (!this.activePointers.has(e.pointerId)) return;
      const rect = this.canvas.getBoundingClientRect();
      const pos = { x: e.clientX - rect.left, y: e.clientY - rect.top };
      this.activePointers.set(e.pointerId, pos);

      if (this.activePointers.size === 1 && this.isDragging) {
        const dx = pos.x - this.lastPanPos.x;
        const dy = pos.y - this.lastPanPos.y;
        if (Math.hypot(dx, dy) > 3) {
          this.dragMoved = true;
          this.followTripId = null;
        }
        this.camX -= dx / this.zoom;
        this.camY -= dy / this.zoom;
        this.lastPanPos = pos;
      } else if (this.activePointers.size === 2) {
        const pts = Array.from(this.activePointers.values());
        const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        const midX = (pts[0].x + pts[1].x) / 2;
        const midY = (pts[0].y + pts[1].y) / 2;
        if (this.lastPinchDist > 0) {
          const before = this.screenToWorld(midX, midY);
          const factor = dist / this.lastPinchDist;
          this.zoom = Math.max(this.minZoom, Math.min(this.maxZoom, this.zoom * factor));
          const after = this.screenToWorld(midX, midY);
          this.camX += before.x - after.x;
          this.camY += before.y - after.y;
        }
        this.lastPinchDist = dist;
        this.dragMoved = true;
      }
    });

    const handlePointerEnd = (e: PointerEvent) => {
      const rect = this.canvas.getBoundingClientRect();
      const pos = { x: e.clientX - rect.left, y: e.clientY - rect.top };
      const wasSingleTap = this.activePointers.size === 1 && !this.dragMoved;

      this.activePointers.delete(e.pointerId);
      if (this.activePointers.size < 2) this.lastPinchDist = 0;
      if (this.activePointers.size === 0) this.isDragging = false;

      if (wasSingleTap) {
        this.pickCityAt(pos.x, pos.y);
      }
    };

    this.canvas.addEventListener('pointerup', handlePointerEnd);
    this.canvas.addEventListener('pointercancel', handlePointerEnd);
  }

  private pickCityAt(sx: number, sy: number): void {
    if (this.onTripSelect && this.latestState) {
      let bestTripId: string | null = null;
      let bestTripDist = 26;
      for (const trip of Object.values(this.latestState.activeTrips)) {
        const pose = this.getTripPose(trip);
        if (!pose) continue;
        const sp = this.worldToScreen(pose.pos.x, pose.pos.y);
        const d = Math.hypot(sp.x - sx, sp.y - sy);
        if (d < bestTripDist) {
          bestTripDist = d;
          bestTripId = trip.id;
        }
      }
      if (bestTripId) {
        this.onTripSelect(bestTripId);
        return;
      }
    }

    let bestId: string | null = null;
    let bestDist = 28;
    for (const city of CITIES) {
      const sp = this.worldToScreen(CITY_POS[city.id].x, CITY_POS[city.id].y);
      const d = Math.hypot(sp.x - sx, sp.y - sy);
      if (d < bestDist) {
        bestDist = d;
        bestId = city.id;
      }
    }
    if (bestId) {
      this.selectedCityId = bestId;
      this.onCitySelect(bestId);
    }
  }

  private rebuildStaticCache(): void {
    const pal = PALETTES[this.theme];
    const ctx = this.offCtx;
    ctx.save();
    ctx.setTransform(2, 0, 0, 2, 0, 0);
    ctx.clearRect(0, 0, WORLD_W, WORLD_H);

    ctx.strokeStyle = pal.grid;
    ctx.lineWidth = 1;
    for (let lon = 26; lon <= 45; lon += 2) {
      const a = project(lon, MAP_BOUNDS.minLat);
      const b = project(lon, MAP_BOUNDS.maxLat);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
    for (let lat = 36; lat <= 42; lat += 2) {
      const a = project(MAP_BOUNDS.minLon, lat);
      const b = project(MAP_BOUNDS.maxLon, lat);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }

    tracePolygon(ctx, CYPRUS_POLYGON);
    ctx.fillStyle = pal.cyprusFill;
    ctx.fill();
    ctx.strokeStyle = pal.landStroke;
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.save();
    ctx.lineJoin = 'round';
    for (const poly of [ANATOLIA_POLYGON, THRACE_POLYGON]) {
      tracePolygon(ctx, poly);
      ctx.strokeStyle = pal.coastGlow;
      ctx.lineWidth = 14;
      ctx.stroke();
    }
    ctx.restore();

    ctx.lineJoin = 'round';
    for (const poly of [ANATOLIA_POLYGON, THRACE_POLYGON, ...ISLANDS]) {
      tracePolygon(ctx, poly);
      ctx.fillStyle = pal.landFill;
      ctx.fill();
      ctx.strokeStyle = pal.landStroke;
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }

    for (const lake of LAKES) {
      tracePolygon(ctx, lake.points);
      ctx.fillStyle = pal.lakeFill;
      ctx.fill();
      ctx.strokeStyle = pal.lakeStroke;
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const road of ROADS) {
      const curve = ROAD_CURVES[road.id];
      traceVecPath(ctx, curve);
      if (road.roadClass === 'highway') {
        ctx.strokeStyle = pal.highwayCasing;
        ctx.lineWidth = 5.4;
        ctx.stroke();
      } else if (road.roadClass === 'divided') {
        ctx.strokeStyle = pal.dividedCasing;
        ctx.lineWidth = 3.4;
        ctx.stroke();
      }
    }

    for (const road of ROADS) {
      const curve = ROAD_CURVES[road.id];
      traceVecPath(ctx, curve);
      if (road.roadClass === 'highway') {
        ctx.strokeStyle = pal.highwayFill;
        ctx.lineWidth = 3.0;
        ctx.stroke();
      } else if (road.roadClass === 'divided') {
        ctx.strokeStyle = pal.dividedFill;
        ctx.lineWidth = 1.8;
        ctx.stroke();
      } else {
        ctx.save();
        ctx.setLineDash([5, 4]);
        ctx.strokeStyle = pal.mountainFill;
        ctx.lineWidth = 1.8;
        ctx.stroke();
        ctx.restore();
      }
    }

    ctx.restore();
    this.staticDirty = false;
  }

  private getTripPose(trip: ActiveTrip): { pos: Vec2; angle: number } | null {
    const path = trip.pathCityIds;
    if (path.length < 2) {
      const p = CITY_POS[trip.originCityId];
      return p ? { pos: p, angle: 0 } : null;
    }

    let remainingKm = trip.traveledKm;
    for (let i = 0; i < path.length - 1; i++) {
      const a = path[i];
      const b = path[i + 1];
      const road = findRoadBetween(a, b);
      const segKm = road?.distanceKm ?? 150;

      if (remainingKm <= segKm || i === path.length - 2) {
        const frac = Math.max(0, Math.min(1, remainingKm / Math.max(segKm, 1)));
        let pts = road ? ROAD_CURVES[road.id] : [CITY_POS[a], CITY_POS[b]];
        if (road && road.from !== a) {
          pts = [...pts].reverse();
        }
        return this.sampleAlongPoints(pts, frac);
      }
      remainingKm -= segKm;
    }
    return null;
  }

  private sampleAlongPoints(pts: Vec2[], frac: number): { pos: Vec2; angle: number } {
    if (pts.length === 1) return { pos: pts[0], angle: 0 };
    const segLengths: number[] = [];
    let total = 0;
    for (let i = 0; i < pts.length - 1; i++) {
      const len = Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].y - pts[i].y);
      segLengths.push(len);
      total += len;
    }
    let target = frac * total;
    for (let i = 0; i < segLengths.length; i++) {
      if (target <= segLengths[i] || i === segLengths.length - 1) {
        const localT = segLengths[i] > 0 ? target / segLengths[i] : 0;
        const p1 = pts[i];
        const p2 = pts[i + 1];
        return {
          pos: {
            x: p1.x + (p2.x - p1.x) * localT,
            y: p1.y + (p2.y - p1.y) * localT,
          },
          angle: Math.atan2(p2.y - p1.y, p2.x - p1.x),
        };
      }
      target -= segLengths[i];
    }
    return { pos: pts[pts.length - 1], angle: 0 };
  }

  public render(state: GameState): void {
    this.latestState = state;
    if (this.followTripId) {
      const followed = state.activeTrips[this.followTripId];
      if (followed) {
        const pose = this.getTripPose(followed);
        if (pose) {
          this.camX += (pose.pos.x - this.camX) * 0.18;
          this.camY += (pose.pos.y - this.camY) * 0.18;
        }
      } else {
        this.followTripId = null;
      }
    }

    if (this.staticDirty) {
      this.rebuildStaticCache();
    }

    const pal = PALETTES[this.theme];
    const ctx = this.ctx;

    ctx.save();
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    const grad = ctx.createLinearGradient(0, 0, 0, this.height);
    grad.addColorStop(0, pal.seaTop);
    grad.addColorStop(1, pal.seaBottom);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, this.width, this.height);

    ctx.save();
    ctx.translate(this.width / 2, this.height / 2);
    ctx.scale(this.zoom, this.zoom);
    ctx.translate(-this.camX, -this.camY);

    ctx.drawImage(this.offscreen, 0, 0, WORLD_W, WORLD_H);

    for (const trip of Object.values(state.activeTrips)) {
      ctx.save();
      ctx.strokeStyle = pal.routeHighlight;
      ctx.lineWidth = Math.max(2.2, 3.2 / this.zoom);
      ctx.setLineDash([8 / this.zoom, 6 / this.zoom]);
      for (let i = 0; i < trip.pathCityIds.length - 1; i++) {
        const a = trip.pathCityIds[i];
        const b = trip.pathCityIds[i + 1];
        const road = findRoadBetween(a, b);
        if (road) {
          traceVecPath(ctx, ROAD_CURVES[road.id]);
          ctx.stroke();
        }
      }
      ctx.restore();
    }

    ctx.restore();

    const playerDriver = state.drivers['player'];
    const playerIdleCityId = playerDriver && !playerDriver.activeTripId ? playerDriver.cityId : null;

    // Şehirlerde işi bitmiş / boşta bekleyen işçi şoför sayıları
    const idleWorkersByCity: Record<string, number> = {};
    for (const d of Object.values(state.drivers)) {
      if (!d.isPlayer && !d.activeTripId) {
        idleWorkersByCity[d.cityId] = (idleWorkersByCity[d.cityId] ?? 0) + 1;
      }
    }

    for (const city of CITIES) {
      const sp = this.worldToScreen(CITY_POS[city.id].x, CITY_POS[city.id].y);
      if (sp.x < -70 || sp.x > this.width + 70 || sp.y < -50 || sp.y > this.height + 50) continue;

      const branch = state.branches[city.id];
      const isSelected = this.selectedCityId === city.id;
      const isPlayerHere = playerIdleCityId === city.id;
      const idleWorkers = idleWorkersByCity[city.id] ?? 0;
      const isMajor = city.economyWeight >= 4;

      if (isSelected) {
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, 14, 0, Math.PI * 2);
        ctx.strokeStyle = pal.citySelected;
        ctx.lineWidth = 2.5;
        ctx.stroke();
      }

      // M5.5: Ana Merkez (HQ) -> Yıldızlı yeşil/altın üs ikonu, Şube -> Mavi garaj kare ikonu
      let labelOffsetY = 9;
      if (branch?.isHq) {
        labelOffsetY = 14;
        ctx.save();
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, 9.5, 0, Math.PI * 2);
        ctx.fillStyle = pal.hqColor;
        ctx.fill();
        ctx.strokeStyle = '#fbbf24';
        ctx.lineWidth = 2.2;
        ctx.stroke();
        ctx.fillStyle = '#ffffff';
        ctx.font = '700 10.5px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('★', sp.x, sp.y + 0.5);
        ctx.restore();
      } else if (branch) {
        labelOffsetY = 13;
        ctx.save();
        ctx.fillStyle = pal.branchColor;
        ctx.strokeStyle = pal.cityStroke;
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.roundRect(sp.x - 8, sp.y - 8, 16, 16, 4);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#ffffff';
        ctx.font = '700 9px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(`S${branch.garageLevel}`, sp.x, sp.y + 0.5);
        ctx.restore();
      } else {
        const radius = isMajor ? 5.2 : 3.8;
        labelOffsetY = radius + 4;
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, radius, 0, Math.PI * 2);
        ctx.fillStyle = isSelected ? pal.citySelected : isMajor ? pal.cityDotMajor : pal.cityDot;
        ctx.fill();
        ctx.strokeStyle = pal.cityStroke;
        ctx.lineWidth = 1.6;
        ctx.stroke();
      }


      // M7: Aktif Şube Müdürü otomasyon göstergesi
      if (branch?.managerId && branch.managerMode !== 'paused') {
        ctx.save();
        ctx.beginPath();
        ctx.arc(sp.x + 8, sp.y + 8, 5.5, 0, Math.PI * 2);
        ctx.fillStyle = '#16a34a';
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.2;
        ctx.stroke();
        ctx.fillStyle = '#ffffff';
        ctx.font = '700 7.5px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('⚡', sp.x + 8, sp.y + 8.5);
        ctx.restore();
      }

            // M5.5: İşi biten Ana Şoför ikonu
      if (isPlayerHere) {
        ctx.save();
        const px = sp.x - 14;
        const py = sp.y - 2;
        ctx.beginPath();
        ctx.arc(px, py, 8.5, 0, Math.PI * 2);
        ctx.fillStyle = '#f59e0b';
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.6;
        ctx.stroke();
        ctx.fillStyle = '#0f172a';
        ctx.font = '700 10px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('👤', px, py + 0.5);
        ctx.restore();
      }

      // M5.5: İşi biten diğer işçilerin/şoförlerin ikonu
      if (idleWorkers > 0) {
        ctx.save();
        const wx = sp.x + 15;
        const wy = sp.y - 2;
        const badgeText = idleWorkers > 1 ? `👷${idleWorkers}` : '👷';
        const bw = idleWorkers > 1 ? 26 : 18;
        ctx.fillStyle = '#0284c7';
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.roundRect(wx - bw / 2, wy - 8, bw, 16, 8);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#ffffff';
        ctx.font = '700 9.5px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(badgeText, wx, wy + 0.5);
        ctx.restore();
      }


      // M8: Uluslararası sınır kapısı göstergesi (gelecek genişleme hazırlığı)
      if (city.isBorder && this.zoom >= 0.85) {
        ctx.save();
        ctx.font = '600 9px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        ctx.fillStyle = pal.citySelected;
        ctx.fillText('🛂 Sınır', sp.x, sp.y + 9);
        ctx.restore();
      }

      const showLabel =
        isMajor || isSelected || Boolean(branch) || isPlayerHere || idleWorkers > 0 || this.zoom >= 1.15;
      if (showLabel) {
        ctx.font = `${isMajor || branch ? '600 11.5px' : '500 10.5px'} system-ui, -apple-system, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        ctx.lineWidth = 3.2;
        ctx.strokeStyle = pal.labelHalo;
        ctx.strokeText(city.name, sp.x, sp.y - labelOffsetY);
        ctx.fillStyle = pal.labelText;
        ctx.fillText(city.name, sp.x, sp.y - labelOffsetY);
      }
    }

    // M5: Kış geçidi olay ikonları (harita üzerinde canlı)
    for (const ev of Object.values(state.roadEvents)) {
      const curve = ROAD_CURVES[ev.roadId];
      if (!curve || curve.length === 0) continue;
      const mid = curve[Math.floor(curve.length / 2)];
      const sp = this.worldToScreen(mid.x, mid.y);
      ctx.save();
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, 11, 0, Math.PI * 2);
      ctx.fillStyle = ev.status === 'closed' ? '#dc2626' : ev.status === 'slow' ? '#0284c7' : '#d97706';
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.font = '700 11px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(ev.status === 'closed' ? '✕' : ev.status === 'slow' ? '❄' : '!', sp.x, sp.y + 0.5);
      ctx.restore();
    }

    // v1.1.0: Hareket halindeki tırları modeline, dorse tipine ve yakınlaştırmaya göre çiz
    for (const trip of Object.values(state.activeTrips)) {
      const pose = this.getTripPose(trip);
      if (!pose) continue;
      const sp = this.worldToScreen(pose.pos.x, pose.pos.y);
      const drv = state.drivers[trip.driverId];
      const trk = trip.truckId ? state.trucks[trip.truckId] : null;
      const isResting = Boolean(drv && drv.restHoursRemaining > 0 && trip.kind !== 'driver_transfer');

      ctx.save();
      ctx.translate(sp.x, sp.y);
      ctx.rotate(pose.angle);

      if (trip.kind === 'driver_transfer') {
        // Otobüs transferi
        ctx.fillStyle = '#38bdf8';
        ctx.strokeStyle = pal.cityStroke;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.roundRect(-8, -4, 16, 8, 3);
        ctx.fill();
        ctx.stroke();
      } else {
        // 1) Dorse çizimi (dorse tipine göre özgün renk ve şekil)
        const trlType = trip.trailerType;
        if (trlType) {
          ctx.strokeStyle = pal.cityStroke;
          ctx.lineWidth = 1.1;

          if (trlType === 'reefer') {
            // Frigorifik: buz beyazı gövde + ön soğutucu ünitesi + mavi şerit
            ctx.fillStyle = '#e0f2fe';
            ctx.beginPath();
            ctx.roundRect(-15, -4.6, 15, 9.2, 1.5);
            ctx.fill();
            ctx.stroke();
            ctx.fillStyle = '#0284c7';
            ctx.fillRect(-13, -1.5, 11, 3);
            ctx.fillStyle = '#334155';
            ctx.fillRect(-0.5, -3.5, 2, 7);
          } else if (trlType === 'tanker') {
            // Tanker / ADR: metalik gümüş yuvarlak kapsül + turuncu ADR bandı
            ctx.fillStyle = '#cbd5e1';
            ctx.beginPath();
            ctx.roundRect(-15, -4.2, 15, 8.4, 4.2);
            ctx.fill();
            ctx.stroke();
            ctx.fillStyle = '#ea580c';
            ctx.fillRect(-9, -4.1, 3.5, 8.2);
          } else if (trlType === 'tipper') {
            // Damperli: endüstriyel sarı-hardal konik/kasa şekli
            ctx.fillStyle = '#eab308';
            ctx.beginPath();
            ctx.moveTo(-15, -3.8);
            ctx.lineTo(-1, -4.8);
            ctx.lineTo(-1, 4.8);
            ctx.lineTo(-15, 3.8);
            ctx.closePath();
            ctx.fill();
            ctx.stroke();
            ctx.strokeStyle = '#713f12';
            ctx.beginPath();
            ctx.moveTo(-10, -4);
            ctx.lineTo(-10, 4);
            ctx.moveTo(-5, -4.4);
            ctx.lineTo(-5, 4.4);
            ctx.stroke();
          } else if (trlType === 'lowbed') {
            // Lowbed Ağır Nakliye: koyu gri uzun platform + üstte makine yükü
            ctx.fillStyle = '#475569';
            ctx.beginPath();
            ctx.roundRect(-17, -4.8, 17, 9.6, 1);
            ctx.fill();
            ctx.stroke();
            ctx.fillStyle = '#f59e0b';
            ctx.fillRect(-13, -2.8, 8, 5.6);
          } else {
            // Tenteli (curtainsider): turkuaz-petrol branda + dikey nervürler
            ctx.fillStyle = trip.kind === 'freelance' ? pal.truckFreelance : '#0d9488';
            ctx.beginPath();
            ctx.roundRect(-14.5, -4.5, 14.5, 9, 2);
            ctx.fill();
            ctx.stroke();
            ctx.strokeStyle = 'rgba(255,255,255,0.35)';
            ctx.lineWidth = 0.8;
            ctx.beginPath();
            ctx.moveTo(-10, -4.2);
            ctx.lineTo(-10, 4.2);
            ctx.moveTo(-5.5, -4.2);
            ctx.lineTo(-5.5, 4.2);
            ctx.stroke();
          }
        }

        // 2) Çekici Kabini (çekici modeline göre özgün renk ve şekil)
        const modelId = trk?.modelId ?? 'freelance';
        ctx.strokeStyle = pal.cityStroke;
        ctx.lineWidth = 1.2;

        if (modelId === 'toros_1848') {
          // Toros 1848 Eco: zümrüt yeşili aerodinamik burunlu kabin
          ctx.fillStyle = '#10b981';
          ctx.beginPath();
          ctx.moveTo(1.5, -4.2);
          ctx.lineTo(7.5, -4.2);
          ctx.lineTo(10, -2.4);
          ctx.lineTo(10, 2.4);
          ctx.lineTo(7.5, 4.2);
          ctx.lineTo(1.5, 4.2);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        } else if (modelId === 'kuzey_540') {
          // Kuzey 540 Heavy: ağır hizmet kırmızı uzun kabin + altın tavan çizgisi
          ctx.fillStyle = '#dc2626';
          ctx.beginPath();
          ctx.roundRect(1, -4.7, 9.5, 9.4, 2);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#fbbf24';
          ctx.fillRect(2.5, -3.5, 2, 7);
        } else if (modelId === 'anadolu_1840_used') {
          // Anadolu 1840 (2. El): mat kiremit/kahverengi eski kasa kabin
          ctx.fillStyle = '#b45309';
          ctx.beginPath();
          ctx.roundRect(1.5, -3.9, 7, 7.8, 1.5);
          ctx.fill();
          ctx.stroke();
        } else if (modelId === 'anadolu_1840') {
          // Anadolu 1840: klasik kehribar/turuncu kompakt kabin
          ctx.fillStyle = '#f59e0b';
          ctx.beginPath();
          ctx.roundRect(1.5, -4, 7.2, 8, 2);
          ctx.fill();
          ctx.stroke();
        } else {
          // Serbest şoför (firma tırı): mavi kabin
          ctx.fillStyle = '#3b82f6';
          ctx.beginPath();
          ctx.roundRect(1.5, -4, 7.2, 8, 2);
          ctx.fill();
          ctx.stroke();
        }
      }
      ctx.restore();

      // Yakınlaştırıldığında tırın üstünde şoför ismi (+ mola durumu)
      const showDriverName = this.zoom >= 1.35 && Boolean(drv);
      if (showDriverName || isResting) {
        ctx.save();
        ctx.font = '700 10px system-ui, -apple-system, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        const label = showDriverName
          ? `${drv!.name}${isResting ? ' (Zzz)' : ''}`
          : 'Zzz';
        ctx.lineWidth = 3;
        ctx.strokeStyle = pal.labelHalo;
        ctx.strokeText(label, sp.x, sp.y - 11);
        ctx.fillStyle = isResting ? pal.citySelected : pal.labelText;
        ctx.fillText(label, sp.x, sp.y - 11);
        ctx.restore();
      }
    }

    ctx.restore();
  }
}
