import { type CityDef } from '../data/cities';
import {
  buildExportPayload,
  cloneMapData,
  createCityId,
  createRoadId,
  estimateKmBetween,
  loadCustomMapData,
  parseCustomMapJson,
  resetCustomMapData,
  saveCustomMapData,
  type CustomMapData,
} from '../data/mapOverrides';
import { findRoadBetween, type RoadClass, type RoadDef } from '../data/roads';
import {
  ANATOLIA_POLYGON,
  CYPRUS_POLYGON,
  ISLANDS,
  LAKES,
  MAP_BOUNDS,
  THRACE_POLYGON,
  type LonLat,
} from '../data/turkeyGeo';
import type { ActiveTrip, GameState } from '../sim/types';

export type MapTheme = 'light' | 'dark';
export type EditorMode = 'edit_road' | 'road_add_delete' | 'edit_node' | 'node_add_delete';
export type RoadAddDelSub = 'add' | 'delete';
export type NodeAddDelSub = 'add_city' | 'add_junction' | 'delete';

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
    landFill: '#f7f4ec',
    landStroke: '#94a3b8',
    cyprusFill: '#ebe7dc',
    lakeFill: '#a8d1ec',
    lakeStroke: '#7fb3d5',
    highwayCasing: '#14532d',
    highwayFill: '#16a34a',
    dividedCasing: '#7f1d1d',
    dividedFill: '#dc2626',
    mountainFill: '#475569',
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
    seaTop: '#091322',
    seaBottom: '#0e1b2f',
    grid: 'rgba(148, 163, 184, 0.06)',
    coastGlow: 'rgba(56, 189, 248, 0.12)',
    landFill: '#162030',
    landStroke: '#334155',
    cyprusFill: '#121b29',
    lakeFill: '#0e2942',
    lakeStroke: '#38bdf8',
    highwayCasing: '#052e16',
    highwayFill: '#22c55e',
    dividedCasing: '#450a0a',
    dividedFill: '#ef4444',
    mountainFill: '#64748b',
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

function unproject(wx: number, wy: number): { lon: number; lat: number } {
  const lon = MAP_BOUNDS.minLon + (wx / WORLD_W) * LON_SPAN;
  const lat = MAP_BOUNDS.maxLat - (wy / WORLD_H) * LAT_SPAN;
  return {
    lon: Number(Math.max(25.0, Math.min(46.0, lon)).toFixed(3)),
    lat: Number(Math.max(35.0, Math.min(43.0, lat)).toFixed(3)),
  };
}

function distToSegment(px: number, py: number, x1: number, y1: number, x2: number, y2: number): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(px - x1, py - y1);
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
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

function hashRoadId(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

function buildRoadCurveFromData(
  road: RoadDef,
  cityMap: Record<string, CityDef>,
  waypoints: Record<string, LonLat[]>
): Vec2[] {
  const fromC = cityMap[road.from];
  const toC = cityMap[road.to];
  if (!fromC || !toC) return [];
  const start = project(fromC.lon, fromC.lat);
  const end = project(toC.lon, toC.lat);
  const pts: Vec2[] = [start];
  const wps = waypoints[road.id];
  if (wps && wps.length > 0) {
    for (const [lon, lat] of wps) {
      pts.push(project(lon, lat));
    }
  } else {
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    const len = Math.hypot(dx, dy);
    if (len > 18) {
      const nx = -dy / len;
      const ny = dx / len;
      const h = hashRoadId(road.id);
      const sign = h % 2 === 0 ? 1 : -1;
      const amp = Math.min(len * 0.12, 16) * (0.65 + (h % 35) / 100);
      const amp2 = -amp * (0.45 + ((h >> 4) % 30) / 100);
      pts.push({
        x: start.x + dx * 0.34 + nx * amp * sign,
        y: start.y + dy * 0.34 + ny * amp * sign,
      });
      pts.push({
        x: start.x + dx * 0.68 + nx * amp2 * sign,
        y: start.y + dy * 0.68 + ny * amp2 * sign,
      });
    }
  }
  pts.push(end);
  return samplePolyline(pts, 12);
}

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

const EXTREME_FAR_CITY_IDS = new Set(['ankara', 'istanbul']);
const FAR_HUB_CITY_IDS = new Set([
  'ankara',
  'istanbul',
  'izmir',
  'antalya',
  'samsun',
  'trabzon',
  'kayseri',
  'adana',
  'gaziantep',
  'erzurum',
  'malatya',
  'van',
]);
const DRIVER_ROUTE_COLORS = [
  '#f97316',
  '#0ea5e9',
  '#10b981',
  '#a855f7',
  '#ef4444',
  '#eab308',
  '#ec4899',
  '#14b8a6',
  '#6366f1',
  '#84cc16',
];

export function getDriverColor(state: GameState, driverId: string): string {
  const drv = state.drivers[driverId] as (GameState['drivers'][string] & { color?: string }) | undefined;
  if (drv?.color) return drv.color;
  if (driverId === 'player') return DRIVER_ROUTE_COLORS[0];
  const ids = Object.keys(state.drivers).sort();
  const idx = Math.max(0, ids.indexOf(driverId));
  return DRIVER_ROUTE_COLORS[idx % DRIVER_ROUTE_COLORS.length];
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
  private minZoom = 0.2;
  private maxZoom = 4.2;

  private theme: MapTheme = 'dark';
  private staticDirty = true;
  private selectedCityId: string | null = null;
  private onCitySelect: (cityId: string) => void;
  private onTripSelect?: (tripId: string) => void;
  private latestState: GameState | null = null;
  private followTripId: string | null = null;

  private customMap: CustomMapData = loadCustomMapData();
  private cityMap: Record<string, CityDef> = {};
  private cityPos: Record<string, Vec2> = {};
  private roadCurves: Record<string, Vec2[]> = {};
  private undoStack: CustomMapData[] = [];
  private dragUndoSaved = false;

  private editorMode: EditorMode | null = null;
  private editorRoadSub: RoadAddDelSub = 'add';
  private editorNodeSub: NodeAddDelSub = 'add_city';
  private editorRoadClass: RoadClass = 'divided';
  private editorSelectedRoadId: string | null = null;
  private editorSelectedCityId: string | null = null;
  private editorAddStartCityId: string | null = null;
  private draggingCityId: string | null = null;
  private draggingWaypointIdx: number | null = null;
  private onEditorChange?: (msg?: string) => void;

  private activePointers = new Map<number, Vec2>();
  private isDragging = false;
  private dragMoved = false;
  private lastPanPos: Vec2 = { x: 0, y: 0 };
  private lastPinchDist = 0;

  constructor(container: HTMLElement, onCitySelect: (cityId: string) => void) {
    this.onCitySelect = onCitySelect;
    this.rebuildGeometry();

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
    const fitZoom = Math.min(padX, padY) * 0.94;
    this.minZoom = Math.min(0.2, fitZoom * 0.85);
    this.zoom = Math.max(this.minZoom, fitZoom);
    this.camX = WORLD_W * 0.5;
    this.camY = WORLD_H * 0.5;
  }

  public zoomBy(factor: number): void {
    this.zoom = Math.max(this.minZoom, Math.min(this.maxZoom, this.zoom * factor));
  }

  public focusCity(cityId: string, minZoomLevel = 1.65): void {
    const pos = this.cityPos[cityId];
    if (!pos) return;
    this.camX = pos.x;
    this.camY = pos.y;
    this.zoom = Math.max(this.zoom, minZoomLevel);
    this.selectedCityId = cityId;
  }

  private pushUndo(): void {
    this.undoStack.push(cloneMapData(this.customMap));
    if (this.undoStack.length > 30) this.undoStack.shift();
  }

  public canUndoEditor(): boolean {
    return this.undoStack.length > 0;
  }

  public undoEditor(): void {
    const prev = this.undoStack.pop();
    if (!prev) return;
    this.customMap = prev;
    if (this.editorSelectedRoadId && !this.customMap.roads.some((r) => r.id === this.editorSelectedRoadId)) {
      this.editorSelectedRoadId = null;
    }
    if (this.editorSelectedCityId && !this.customMap.cities.some((c) => c.id === this.editorSelectedCityId)) {
      this.editorSelectedCityId = null;
    }
    saveCustomMapData(this.customMap);
    this.rebuildGeometry();
    this.onEditorChange?.('Son işlem geri alındı');
  }

  private rebuildGeometry(): void {
    this.cityMap = {};
    this.cityPos = {};
    for (const c of this.customMap.cities) {
      this.cityMap[c.id] = c;
      this.cityPos[c.id] = project(c.lon, c.lat);
    }
    this.roadCurves = {};
    for (const r of this.customMap.roads) {
      this.roadCurves[r.id] = buildRoadCurveFromData(r, this.cityMap, this.customMap.waypoints);
    }
    this.staticDirty = true;
  }

  public setEditorMode(mode: EditorMode | null): void {
    this.editorMode = mode;
    this.draggingCityId = null;
    this.draggingWaypointIdx = null;
    this.editorAddStartCityId = null;
    if (mode !== 'edit_road') this.editorSelectedRoadId = null;
    if (mode !== 'edit_node' && mode !== 'node_add_delete') {
      this.editorSelectedCityId = null;
    }
  }

  public setEditorRoadSub(sub: RoadAddDelSub): void {
    this.editorRoadSub = sub;
    this.editorAddStartCityId = null;
  }

  public setEditorNodeSub(sub: NodeAddDelSub): void {
    this.editorNodeSub = sub;
  }

  public setEditorRoadClass(cls: RoadClass): void {
    this.editorRoadClass = cls;
  }

  public setOnEditorChange(cb: (msg?: string) => void): void {
    this.onEditorChange = cb;
  }

  public getSelectedEditorRoad(): RoadDef | null {
    if (!this.editorSelectedRoadId) return null;
    return this.customMap.roads.find((r) => r.id === this.editorSelectedRoadId) ?? null;
  }

  public getSelectedEditorCity(): CityDef | null {
    if (!this.editorSelectedCityId) return null;
    return this.cityMap[this.editorSelectedCityId] ?? null;
  }

  public getEditorCityName(id: string): string {
    return this.cityMap[id]?.name ?? id;
  }

  public getEditorStats(): { cities: number; junctions: number; roads: number; borders: number } {
    return {
      cities: this.customMap.cities.filter((c) => !c.isJunction).length,
      junctions: this.customMap.cities.filter((c) => c.isJunction).length,
      roads: this.customMap.roads.length,
      borders: this.customMap.cities.filter((c) => c.isBorder).length,
    };
  }

  public updateSelectedCity(patch: {
    name?: string;
    isBorder?: boolean;
    isPort?: boolean;
    isJunction?: boolean;
    economyWeight?: number;
    elevationM?: number;
  }): void {
    const city = this.getSelectedEditorCity();
    if (!city) return;
    this.pushUndo();
    if (typeof patch.name === 'string') {
      const trimmed = patch.name.trim();
      if (trimmed.length > 0 || city.isJunction) {
        city.name = trimmed;
      }
    }
    if (typeof patch.isBorder === 'boolean') {
      city.isBorder = patch.isBorder;
      city.borderTargetRegion = patch.isBorder ? city.borderTargetRegion ?? 'Uluslararası Koridor' : undefined;
    }
    if (typeof patch.isPort === 'boolean') {
      city.isPort = patch.isPort;
    }
    if (typeof patch.isJunction === 'boolean') {
      city.isJunction = patch.isJunction;
      if (patch.isJunction) {
        city.isBorder = false;
        city.isPort = false;
        city.economyWeight = 1;
      }
    }
    if (typeof patch.economyWeight === 'number') {
      city.economyWeight = Math.max(1, Math.min(5, Math.round(patch.economyWeight)));
    }
    if (typeof patch.elevationM === 'number' && !Number.isNaN(patch.elevationM)) {
      city.elevationM = Math.max(0, Math.min(4000, Math.round(patch.elevationM)));
    }
    saveCustomMapData(this.customMap);
    this.rebuildGeometry();
    this.onEditorChange?.(`${city.name} güncellendi`);
  }

  public deleteSelectedCity(): void {
    if (!this.editorSelectedCityId) return;
    const city = this.cityMap[this.editorSelectedCityId];
    if (!city) return;
    this.pushUndo();
    const id = city.id;
    this.customMap.cities = this.customMap.cities.filter((c) => c.id !== id);
    const removedRoadIds = this.customMap.roads
      .filter((r) => r.from === id || r.to === id)
      .map((r) => r.id);
    this.customMap.roads = this.customMap.roads.filter((r) => r.from !== id && r.to !== id);
    for (const rid of removedRoadIds) delete this.customMap.waypoints[rid];
    this.editorSelectedCityId = null;
    if (this.selectedCityId === id) this.selectedCityId = this.customMap.cities[0]?.id ?? null;
    saveCustomMapData(this.customMap);
    this.rebuildGeometry();
    this.onEditorChange?.(`${city.name} ve bağlı ${removedRoadIds.length} yol silindi`);
  }

  public updateSelectedRoad(patch: {
    roadClass?: RoadClass;
    distanceKm?: number;
    passName?: string;
    isPass?: boolean;
  }): void {
    const road = this.getSelectedEditorRoad();
    if (!road) return;
    this.pushUndo();
    if (patch.roadClass) {
      road.roadClass = patch.roadClass;
      road.speedLimitKmh = patch.roadClass === 'highway' ? 90 : patch.roadClass === 'divided' ? 85 : 80;
    }
    if (typeof patch.distanceKm === 'number' && patch.distanceKm >= 10) {
      road.distanceKm = Math.round(patch.distanceKm);
    }
    if (typeof patch.passName === 'string') {
      road.passName = patch.passName.trim() || undefined;
      if (road.passName) road.isPass = true;
    }
    if (typeof patch.isPass === 'boolean') {
      road.isPass = patch.isPass;
      if (!patch.isPass) road.passName = undefined;
    }
    saveCustomMapData(this.customMap);
    this.rebuildGeometry();
    this.onEditorChange?.('Yol güncellendi');
  }

  public addWaypointToSelectedRoad(): void {
    const road = this.getSelectedEditorRoad();
    if (!road) return;
    const fromC = this.cityMap[road.from];
    const toC = this.cityMap[road.to];
    if (!fromC || !toC) return;
    this.pushUndo();
    const list = this.customMap.waypoints[road.id] ?? [];
    if (list.length === 0) {
      list.push([Number(((fromC.lon + toC.lon) / 2).toFixed(3)), Number(((fromC.lat + toC.lat) / 2).toFixed(3))]);
    } else {
      const last = list[list.length - 1];
      list.push([Number(((last[0] + toC.lon) / 2).toFixed(3)), Number(((last[1] + toC.lat) / 2).toFixed(3))]);
    }
    this.customMap.waypoints[road.id] = list;
    saveCustomMapData(this.customMap);
    this.rebuildGeometry();
    this.onEditorChange?.('Yeni kıvrım noktası eklendi — sarı noktayı sürükleyin');
  }

  public removeLastWaypointFromSelectedRoad(): void {
    const road = this.getSelectedEditorRoad();
    if (!road) return;
    const list = this.customMap.waypoints[road.id];
    if (list && list.length > 0) {
      this.pushUndo();
      list.pop();
      if (list.length === 0) delete this.customMap.waypoints[road.id];
      saveCustomMapData(this.customMap);
      this.rebuildGeometry();
      this.onEditorChange?.('Son kıvrım noktası silindi');
    }
  }

  public deleteSelectedRoad(): void {
    if (!this.editorSelectedRoadId) return;
    const idx = this.customMap.roads.findIndex((r) => r.id === this.editorSelectedRoadId);
    if (idx >= 0) {
      this.pushUndo();
      const removed = this.customMap.roads.splice(idx, 1)[0];
      delete this.customMap.waypoints[removed.id];
      this.editorSelectedRoadId = null;
      saveCustomMapData(this.customMap);
      this.rebuildGeometry();
      this.onEditorChange?.('Yol silindi');
    }
  }

  public exportEditorJson(): string {
    return buildExportPayload(this.customMap);
  }

  public importEditorJson(raw: string): boolean {
    const parsed = parseCustomMapJson(raw);
    if (!parsed) return false;
    this.pushUndo();
    this.customMap = parsed;
    this.editorSelectedRoadId = null;
    this.editorSelectedCityId = null;
    this.editorAddStartCityId = null;
    saveCustomMapData(this.customMap);
    this.rebuildGeometry();
    this.onEditorChange?.(`JSON yüklendi (${parsed.cities.length} şehir, ${parsed.roads.length} yol)`);
    return true;
  }

  public resetEditorMap(): void {
    this.pushUndo();
    this.customMap = resetCustomMapData();
    this.editorSelectedRoadId = null;
    this.editorSelectedCityId = null;
    this.editorAddStartCityId = null;
    this.rebuildGeometry();
    this.onEditorChange?.('Harita varsayılana sıfırlandı');
  }

  private findNearestCityId(sx: number, sy: number, maxDist = 26): string | null {
    let bestId: string | null = null;
    let bestDist = maxDist;
    for (const city of this.customMap.cities) {
      const pos = this.cityPos[city.id];
      if (!pos) continue;
      const sp = this.worldToScreen(pos.x, pos.y);
      const d = Math.hypot(sp.x - sx, sp.y - sy);
      if (d < bestDist) {
        bestDist = d;
        bestId = city.id;
      }
    }
    return bestId;
  }

  private findNearestRoadId(sx: number, sy: number, maxDist = 14): string | null {
    let bestId: string | null = null;
    let bestDist = maxDist;
    for (const road of this.customMap.roads) {
      const curve = this.roadCurves[road.id];
      if (!curve || curve.length < 2) continue;
      for (let i = 0; i < curve.length - 1; i++) {
        const a = this.worldToScreen(curve[i].x, curve[i].y);
        const b = this.worldToScreen(curve[i + 1].x, curve[i + 1].y);
        const d = distToSegment(sx, sy, a.x, a.y, b.x, b.y);
        if (d < bestDist) {
          bestDist = d;
          bestId = road.id;
        }
      }
    }
    return bestId;
  }

  private findNearestWaypointIdx(sx: number, sy: number, maxDist = 18): number | null {
    if (!this.editorSelectedRoadId) return null;
    const wps = this.customMap.waypoints[this.editorSelectedRoadId];
    if (!wps) return null;
    let bestIdx: number | null = null;
    let bestDist = maxDist;
    for (let i = 0; i < wps.length; i++) {
      const p = project(wps[i][0], wps[i][1]);
      const sp = this.worldToScreen(p.x, p.y);
      const d = Math.hypot(sp.x - sx, sp.y - sy);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }
    return bestIdx;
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
        if (this.editorMode === 'edit_node') {
          const hitCity = this.findNearestCityId(pos.x, pos.y, 24);
          if (hitCity) {
            this.draggingCityId = hitCity;
            this.editorSelectedCityId = hitCity;
            this.selectedCityId = hitCity;
            this.dragMoved = false;
            this.dragUndoSaved = false;
            this.onEditorChange?.();
            return;
          }
        } else if (this.editorMode === 'edit_road' && this.editorSelectedRoadId) {
          const wpIdx = this.findNearestWaypointIdx(pos.x, pos.y, 18);
          if (wpIdx !== null) {
            this.draggingWaypointIdx = wpIdx;
            this.dragMoved = false;
            this.dragUndoSaved = false;
            return;
          }
        }
        this.isDragging = true;
        this.dragMoved = false;
        this.lastPanPos = pos;
      } else if (this.activePointers.size === 2) {
        this.draggingCityId = null;
        this.draggingWaypointIdx = null;
        const pts = Array.from(this.activePointers.values());
        this.lastPinchDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      }
    });

    this.canvas.addEventListener('pointermove', (e) => {
      if (!this.activePointers.has(e.pointerId)) return;
      const rect = this.canvas.getBoundingClientRect();
      const pos = { x: e.clientX - rect.left, y: e.clientY - rect.top };
      this.activePointers.set(e.pointerId, pos);

      if (this.activePointers.size === 1 && this.draggingCityId) {
        if (!this.dragUndoSaved) {
          this.pushUndo();
          this.dragUndoSaved = true;
        }
        const w = this.screenToWorld(pos.x, pos.y);
        const geo = unproject(w.x, w.y);
        const city = this.cityMap[this.draggingCityId];
        if (city) {
          city.lon = geo.lon;
          city.lat = geo.lat;
          this.dragMoved = true;
          this.rebuildGeometry();
        }
        return;
      }

      if (this.activePointers.size === 1 && this.draggingWaypointIdx !== null && this.editorSelectedRoadId) {
        if (!this.dragUndoSaved) {
          this.pushUndo();
          this.dragUndoSaved = true;
        }
        const w = this.screenToWorld(pos.x, pos.y);
        const geo = unproject(w.x, w.y);
        const wps = this.customMap.waypoints[this.editorSelectedRoadId];
        if (wps && wps[this.draggingWaypointIdx]) {
          wps[this.draggingWaypointIdx] = [geo.lon, geo.lat];
          this.dragMoved = true;
          this.rebuildGeometry();
        }
        return;
      }

      if (this.activePointers.size === 1 && this.isDragging) {
        const dx = pos.x - this.lastPanPos.x;
        const dy = pos.y - this.lastPanPos.y;
        if (Math.hypot(dx, dy) > 10) {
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
      const wasSingleTap = this.activePointers.size === 1 && !this.dragMoved && !this.draggingCityId && this.draggingWaypointIdx === null;

      if (this.draggingCityId) {
        if (this.dragMoved) {
          saveCustomMapData(this.customMap);
          this.onEditorChange?.(`${this.cityMap[this.draggingCityId]?.name ?? this.draggingCityId} konumu kaydedildi`);
        }
        this.draggingCityId = null;
      }
      if (this.draggingWaypointIdx !== null) {
        if (this.dragMoved) {
          saveCustomMapData(this.customMap);
          this.onEditorChange?.('Yol kıvrımı kaydedildi');
        }
        this.draggingWaypointIdx = null;
      }

      this.activePointers.delete(e.pointerId);
      if (this.activePointers.size < 2) this.lastPinchDist = 0;
      if (this.activePointers.size === 0) this.isDragging = false;

      if (wasSingleTap) {
        if (this.editorMode) {
          this.handleEditorTap(pos.x, pos.y);
        } else {
          this.pickCityAt(pos.x, pos.y);
        }
      }
    };

    this.canvas.addEventListener('pointerup', handlePointerEnd);
    this.canvas.addEventListener('pointercancel', handlePointerEnd);
  }

  private handleEditorTap(sx: number, sy: number): void {
    if (this.editorMode === 'node_add_delete' && this.editorNodeSub === 'delete') {
      const hitCity = this.findNearestCityId(sx, sy, 26);
      if (!hitCity) return;
      this.editorSelectedCityId = hitCity;
      this.deleteSelectedCity();
      return;
    }

    if (this.editorMode === 'node_add_delete' && this.editorNodeSub === 'add_junction') {
      const w = this.screenToWorld(sx, sy);
      const geo = unproject(w.x, w.y);
      const hitRoadId = this.findNearestRoadId(sx, sy, 18);
      const jCount = this.customMap.cities.filter((c) => c.isJunction).length + 1;
      const newName = `Kavşak ${jCount}`;
      const id = createCityId(`kavsak_${jCount}`, this.customMap.cities);

      this.pushUndo();
      this.customMap.cities.push({
        id,
        name: newName,
        region: 'ic_anadolu',
        lat: geo.lat,
        lon: geo.lon,
        economyWeight: 1,
        specialties: ['curtainsider'],
        isJunction: true,
      });

      if (hitRoadId) {
        const idx = this.customMap.roads.findIndex((r) => r.id === hitRoadId);
        if (idx >= 0) {
          const orig = this.customMap.roads.splice(idx, 1)[0];
          delete this.customMap.waypoints[orig.id];
          const fromC = this.cityMap[orig.from];
          const toC = this.cityMap[orig.to];
          const d1 = fromC ? estimateKmBetween(fromC, geo) : Math.max(15, Math.round(orig.distanceKm / 2));
          const d2 = toC ? estimateKmBetween(geo, toC) : Math.max(15, orig.distanceKm - d1);
          const id1 = createRoadId(orig.from, id, orig.roadClass, this.customMap.roads);
          this.customMap.roads.push({
            id: id1,
            from: orig.from,
            to: id,
            distanceKm: d1,
            roadClass: orig.roadClass,
            speedLimitKmh: orig.speedLimitKmh,
            passName: orig.passName,
          });
          const id2 = createRoadId(id, orig.to, orig.roadClass, this.customMap.roads);
          this.customMap.roads.push({
            id: id2,
            from: id,
            to: orig.to,
            distanceKm: d2,
            roadClass: orig.roadClass,
            speedLimitKmh: orig.speedLimitKmh,
          });
        }
      }

      this.editorSelectedCityId = id;
      this.selectedCityId = id;
      saveCustomMapData(this.customMap);
      this.rebuildGeometry();
      this.onEditorChange?.(
        hitRoadId
          ? `${newName} eklendi ve yol ikiye bölündü — şimdi ➕ Yol ile ayrım çekebilirsiniz`
          : `${newName} eklendi — ➕ Yol ile diğer şehirlere bağlayabilirsiniz`
      );
      return;
    }

    if (this.editorMode === 'node_add_delete' && this.editorNodeSub === 'add_city') {
      const w = this.screenToWorld(sx, sy);
      const geo = unproject(w.x, w.y);
      const newName = `Yeni Şehir ${this.customMap.cities.length + 1}`;
      const id = createCityId(newName, this.customMap.cities);
      this.pushUndo();
      this.customMap.cities.push({
        id,
        name: newName,
        region: 'ic_anadolu',
        lat: geo.lat,
        lon: geo.lon,
        economyWeight: 2,
        specialties: ['curtainsider'],
        isBorder: false,
        isPort: false,
      });
      this.editorSelectedCityId = id;
      this.selectedCityId = id;
      saveCustomMapData(this.customMap);
      this.rebuildGeometry();
      this.onEditorChange?.(`${newName} eklendi`);
      return;
    }

    if (this.editorMode === 'edit_node') {
      const hitCity = this.findNearestCityId(sx, sy, 26);
      this.editorSelectedCityId = hitCity;
      if (hitCity) this.selectedCityId = hitCity;
      this.onEditorChange?.(hitCity ? `Seçili: ${this.cityMap[hitCity]?.name}` : undefined);
      return;
    }

    if (this.editorMode === 'road_add_delete' && this.editorRoadSub === 'add') {
      const cityId = this.findNearestCityId(sx, sy, 28);
      if (!cityId) return;
      if (!this.editorAddStartCityId) {
        this.editorAddStartCityId = cityId;
        this.onEditorChange?.(`Başlangıç: ${this.cityMap[cityId]?.name ?? cityId}. Şimdi 2. şehre dokunun.`);
        return;
      }
      if (this.editorAddStartCityId === cityId) {
        this.editorAddStartCityId = null;
        this.onEditorChange?.('Seçim iptal edildi');
        return;
      }
      const from = this.editorAddStartCityId;
      const to = cityId;
      const coordA = this.cityMap[from];
      const coordB = this.cityMap[to];
      if (!coordA || !coordB) return;
      this.pushUndo();
      const id = createRoadId(from, to, this.editorRoadClass, this.customMap.roads);
      const km = estimateKmBetween(coordA, coordB);
      const speedLimitKmh =
        this.editorRoadClass === 'highway' ? 88 : this.editorRoadClass === 'divided' ? 76 : 62;
      this.customMap.roads.push({
        id,
        from,
        to,
        distanceKm: km,
        roadClass: this.editorRoadClass,
        speedLimitKmh,
      });
      this.editorAddStartCityId = null;
      this.editorSelectedRoadId = id;
      saveCustomMapData(this.customMap);
      this.rebuildGeometry();
      this.onEditorChange?.(
        `Yol eklendi: ${this.cityMap[from]?.name} – ${this.cityMap[to]?.name} (${km} km)`
      );
      return;
    }

    if (this.editorMode === 'road_add_delete' && this.editorRoadSub === 'delete') {
      const roadId = this.findNearestRoadId(sx, sy, 16);
      if (!roadId) return;
      const idx = this.customMap.roads.findIndex((r) => r.id === roadId);
      if (idx >= 0) {
        this.pushUndo();
        const removed = this.customMap.roads.splice(idx, 1)[0];
        delete this.customMap.waypoints[removed.id];
        if (this.editorSelectedRoadId === roadId) this.editorSelectedRoadId = null;
        saveCustomMapData(this.customMap);
        this.rebuildGeometry();
        this.onEditorChange?.(
          `Yol silindi: ${this.cityMap[removed.from]?.name ?? removed.from} – ${this.cityMap[removed.to]?.name ?? removed.to}`
        );
      }
      return;
    }

    if (this.editorMode === 'edit_road') {
      const roadId = this.findNearestRoadId(sx, sy, 16);
      if (!roadId) {
        this.editorSelectedRoadId = null;
        this.onEditorChange?.();
        return;
      }
      if (this.editorSelectedRoadId === roadId) {
        this.pushUndo();
        const w = this.screenToWorld(sx, sy);
        const geo = unproject(w.x, w.y);
        const list = this.customMap.waypoints[roadId] ?? [];
        list.push([geo.lon, geo.lat]);
        this.customMap.waypoints[roadId] = list;
        saveCustomMapData(this.customMap);
        this.rebuildGeometry();
        this.onEditorChange?.('Tıklanan yere kıvrım noktası eklendi — sarı noktayı sürükleyin');
      } else {
        this.editorSelectedRoadId = roadId;
        const r = this.getSelectedEditorRoad();
        if (r && (!this.customMap.waypoints[roadId] || this.customMap.waypoints[roadId].length === 0)) {
          const a = this.cityMap[r.from];
          const b = this.cityMap[r.to];
          if (a && b) {
            this.customMap.waypoints[roadId] = [
              [Number(((a.lon + b.lon) / 2).toFixed(3)), Number(((a.lat + b.lat) / 2).toFixed(3))],
            ];
            this.rebuildGeometry();
          }
        }
        this.onEditorChange?.(
          r ? `Seçili yol: ${this.cityMap[r.from]?.name ?? r.from} – ${this.cityMap[r.to]?.name ?? r.to}` : undefined
        );
      }
    }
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

    const bestId = this.findNearestCityId(sx, sy, 28);
    if (bestId && !this.cityMap[bestId]?.isJunction) {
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
    for (const road of this.customMap.roads) {
      const curve = this.roadCurves[road.id];
      if (!curve) continue;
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

    for (const road of this.customMap.roads) {
      const curve = this.roadCurves[road.id];
      if (!curve) continue;
      traceVecPath(ctx, curve);
      if (road.roadClass === 'highway') {
        ctx.strokeStyle = pal.highwayFill;
        ctx.lineWidth = 3.6;
        ctx.stroke();
        // ETS tarzı çift şerit orta ayırıcı çizgi
        ctx.strokeStyle = pal.highwayCasing;
        ctx.lineWidth = 0.7;
        ctx.stroke();
      } else if (road.roadClass === 'divided') {
        ctx.strokeStyle = pal.dividedFill;
        ctx.lineWidth = 1.9;
        ctx.stroke();
      } else {
        ctx.strokeStyle = pal.mountainFill;
        ctx.lineWidth = 1.25;
        ctx.stroke();
      }
      if (road.isPass || road.passName) {
        const mid = curve[Math.floor(curve.length / 2)];
        if (mid) {
          ctx.save();
          ctx.beginPath();
          ctx.arc(mid.x, mid.y, 4.2, 0, Math.PI * 2);
          ctx.fillStyle = '#ca8a04';
          ctx.fill();
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 1;
          ctx.stroke();
          ctx.restore();
        }
      }
    }

    ctx.restore();
    this.staticDirty = false;
  }

  private getTripPose(trip: ActiveTrip): { pos: Vec2; angle: number } | null {
    const path = trip.pathCityIds;
    if (path.length < 2) {
      const p = this.cityPos[trip.originCityId];
      return p ? { pos: p, angle: 0 } : null;
    }

    let remainingKm = trip.traveledKm;
    for (let i = 0; i < path.length - 1; i++) {
      const a = path[i];
      const b = path[i + 1];
      const road =
        this.customMap.roads.find((r) => (r.from === a && r.to === b) || (r.from === b && r.to === a)) ??
        findRoadBetween(a, b);
      const segKm = road?.distanceKm ?? 150;

      if (remainingKm <= segKm || i === path.length - 2) {
        const frac = Math.max(0, Math.min(1, remainingKm / Math.max(segKm, 1)));
        let pts = road && this.roadCurves[road.id] ? this.roadCurves[road.id] : [this.cityPos[a], this.cityPos[b]];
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

    const claimedRoadIds = new Set<string>();
    const sortedTrips = Object.values(state.activeTrips).sort((a, b) =>
      a.id.localeCompare(b.id, undefined, { numeric: true })
    );
    for (const trip of sortedTrips) {
      ctx.save();
      ctx.strokeStyle = getDriverColor(state, trip.driverId);
      ctx.lineWidth = Math.max(2.4, 3.4 / this.zoom);
      ctx.setLineDash([8 / this.zoom, 6 / this.zoom]);
      for (let i = 0; i < trip.pathCityIds.length - 1; i++) {
        const a = trip.pathCityIds[i];
        const b = trip.pathCityIds[i + 1];
        const road = findRoadBetween(a, b);
        if (road && !claimedRoadIds.has(road.id) && this.roadCurves[road.id]) {
          claimedRoadIds.add(road.id);
          traceVecPath(ctx, this.roadCurves[road.id]);
          ctx.stroke();
        }
      }
      ctx.restore();
    }

    ctx.restore();

    const playerDriver = state.drivers['player'];
    const playerIdleCityId = playerDriver && !playerDriver.activeTripId ? playerDriver.cityId : null;

    // Şehirlerde işi bitmiş / boşta bekleyen veya haftalık tatilde olan işçi şoför sayıları
    const idleWorkersByCity: Record<string, number> = {};
    const leaveWorkersByCity: Record<string, number> = {};
    for (const d of Object.values(state.drivers)) {
      if (!d.isPlayer && !d.activeTripId) {
        idleWorkersByCity[d.cityId] = (idleWorkersByCity[d.cityId] ?? 0) + 1;
        if ((d.leaveHoursRemaining ?? 0) > 0) {
          leaveWorkersByCity[d.cityId] = (leaveWorkersByCity[d.cityId] ?? 0) + 1;
        }
      }
    }

    for (const city of this.customMap.cities) {
      const pos = this.cityPos[city.id];
      if (!pos) continue;
      const sp = this.worldToScreen(pos.x, pos.y);
      if (sp.x < -70 || sp.x > this.width + 70 || sp.y < -50 || sp.y > this.height + 50) continue;

      if (city.isJunction) {
        if (this.editorMode) {
          const isSelJ = this.editorSelectedCityId === city.id;
          ctx.save();
          ctx.translate(sp.x, sp.y);
          ctx.rotate(Math.PI / 4);
          ctx.fillStyle = isSelJ ? '#fbbf24' : '#a855f7';
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 2;
          ctx.fillRect(-5.5, -5.5, 11, 11);
          ctx.strokeRect(-5.5, -5.5, 11, 11);
          ctx.restore();
          if ((isSelJ || this.zoom >= 1.8) && city.name.trim().length > 0) {
            ctx.font = '600 11px system-ui, sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'bottom';
            ctx.lineWidth = 3.0;
            ctx.strokeStyle = pal.labelHalo;
            ctx.strokeText(city.name, sp.x, sp.y - 9);
            ctx.fillStyle = '#c084fc';
            ctx.fillText(city.name, sp.x, sp.y - 9);
          }
        } else {
          if (this.zoom >= 0.85) {
            ctx.beginPath();
            ctx.arc(sp.x, sp.y, 2.4, 0, Math.PI * 2);
            ctx.fillStyle = pal.cityDot;
            ctx.fill();
          }
          if (this.zoom >= 2.1 && city.name.trim().length > 0) {
            ctx.font = '600 11px system-ui, -apple-system, sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'bottom';
            ctx.lineWidth = 3.0;
            ctx.strokeStyle = pal.labelHalo;
            ctx.strokeText(city.name, sp.x, sp.y - 6);
            ctx.fillStyle = pal.labelText;
            ctx.fillText(city.name, sp.x, sp.y - 6);
          }
        }
        continue;
      }

      const branch = state.branches[city.id];
      const isSelected = this.selectedCityId === city.id;
      const isPlayerHere = playerIdleCityId === city.id;
      const isPlayerOnLeave = Boolean(playerDriver && (playerDriver.leaveHoursRemaining ?? 0) > 0);
      const idleWorkers = idleWorkersByCity[city.id] ?? 0;
      const leaveWorkers = leaveWorkersByCity[city.id] ?? 0;
      const isMajor = city.economyWeight >= 4;

      if (!this.editorMode && this.zoom < 0.55 && !EXTREME_FAR_CITY_IDS.has(city.id) && !isSelected) {
        continue;
      }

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

            // M5.5: İşi biten veya haftalık tatildeki Ana Şoför ikonu
      if (isPlayerHere) {
        ctx.save();
        const px = sp.x - 14;
        const py = sp.y - 2;
        ctx.beginPath();
        ctx.arc(px, py, 8.5, 0, Math.PI * 2);
        ctx.fillStyle = isPlayerOnLeave ? '#06b6d4' : '#f59e0b';
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.6;
        ctx.stroke();
        ctx.fillStyle = '#0f172a';
        ctx.font = '700 10px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(isPlayerOnLeave ? '🏖️' : '👤', px, py + 0.5);
        ctx.restore();
      }

      // M5.5: İşi biten veya haftalık tatildeki diğer işçilerin/şoförlerin ikonu
      if (idleWorkers > 0) {
        ctx.save();
        const wx = sp.x + 15;
        const wy = sp.y - 2;
        const allOnLeave = leaveWorkers === idleWorkers;
        const iconPrefix = allOnLeave ? '🏖️' : leaveWorkers > 0 ? '🏖️👷' : '👷';
        const badgeText = idleWorkers > 1 ? `${iconPrefix}${idleWorkers}` : iconPrefix;
        const bw = idleWorkers > 1 || leaveWorkers > 0 ? 28 : 18;
        ctx.fillStyle = allOnLeave ? '#0891b2' : '#0284c7';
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
        this.zoom < 0.55
          ? EXTREME_FAR_CITY_IDS.has(city.id) || isSelected
          : this.zoom < 0.85
            ? FAR_HUB_CITY_IDS.has(city.id) || isSelected || isPlayerHere
            : this.zoom < 1.2
              ? FAR_HUB_CITY_IDS.has(city.id) || isMajor || Boolean(branch) || isSelected || isPlayerHere || idleWorkers > 0
              : true;
      if (showLabel) {
        ctx.font = `${isMajor || branch ? '700 14px' : '600 12.5px'} system-ui, -apple-system, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        ctx.lineWidth = 3.6;
        ctx.strokeStyle = pal.labelHalo;
        ctx.strokeText(city.name, sp.x, sp.y - labelOffsetY);
        ctx.fillStyle = pal.labelText;
        ctx.fillText(city.name, sp.x, sp.y - labelOffsetY);
      }
    }

    // M5: Kış geçidi olay ikonları (harita üzerinde canlı)
    for (const ev of Object.values(state.roadEvents)) {
      const curve = this.roadCurves[ev.roadId];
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

    // Editör Modu Katmanı (Seçili yol, kıvrım tutamaçları ve başlangıç şehri)
    if (this.editorMode) {
      if (this.editorAddStartCityId && this.cityPos[this.editorAddStartCityId]) {
        const sp = this.worldToScreen(
          this.cityPos[this.editorAddStartCityId].x,
          this.cityPos[this.editorAddStartCityId].y
        );
        ctx.save();
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, 13, 0, Math.PI * 2);
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 3;
        ctx.stroke();
        ctx.restore();
      }

      if (this.editorSelectedRoadId && this.roadCurves[this.editorSelectedRoadId]) {
        const curve = this.roadCurves[this.editorSelectedRoadId];
        ctx.save();
        ctx.beginPath();
        curve.forEach((pt, idx) => {
          const sp = this.worldToScreen(pt.x, pt.y);
          if (idx === 0) ctx.moveTo(sp.x, sp.y);
          else ctx.lineTo(sp.x, sp.y);
        });
        ctx.strokeStyle = '#fbbf24';
        ctx.lineWidth = 5;
        ctx.lineCap = 'round';
        ctx.stroke();
        ctx.restore();

        const wps = this.customMap.waypoints[this.editorSelectedRoadId] ?? [];
        wps.forEach(([lon, lat], idx) => {
          const p = project(lon, lat);
          const sp = this.worldToScreen(p.x, p.y);
          ctx.save();
          ctx.beginPath();
          ctx.arc(sp.x, sp.y, 8, 0, Math.PI * 2);
          ctx.fillStyle = '#fbbf24';
          ctx.fill();
          ctx.lineWidth = 2.5;
          ctx.strokeStyle = '#0f172a';
          ctx.stroke();
          ctx.fillStyle = '#0f172a';
          ctx.font = '700 9px system-ui, sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(String(idx + 1), sp.x, sp.y + 0.5);
          ctx.restore();
        });
      }
    }

    ctx.restore();
  }
}
