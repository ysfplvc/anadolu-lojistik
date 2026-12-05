import type { TrailerType } from '../sim/types';

export interface TruckModelDef {
  id: string;
  name: string;
  price: number;
  hp: number;
  fuelPer100Km: number;
  speedBonus: number;
}

export interface TrailerModelDef {
  type: TrailerType;
  name: string;
  price: number;
  rateMultiplier: number;
}

export const TRUCK_MODELS: readonly TruckModelDef[] = [
  { id: 'anadolu_1840', name: 'Anadolu 1840', price: 110000, hp: 400, fuelPer100Km: 33, speedBonus: 0.96 },
  { id: 'toros_1848', name: 'Toros 1848 Eco', price: 175000, hp: 480, fuelPer100Km: 29, speedBonus: 1.0 },
  { id: 'kuzey_540', name: 'Kuzey 540 Heavy', price: 260000, hp: 540, fuelPer100Km: 31, speedBonus: 1.06 },
] as const;

export const TRAILER_MODELS: readonly TrailerModelDef[] = [
  { type: 'curtainsider', name: 'Tenteli Dorse', price: 32000, rateMultiplier: 1.0 },
  { type: 'tipper', name: 'Damperli / Silobas', price: 38000, rateMultiplier: 1.08 },
  { type: 'reefer', name: 'Frigorifik Dorse', price: 52000, rateMultiplier: 1.24 },
  { type: 'tanker', name: 'Tanker / ADR', price: 65000, rateMultiplier: 1.35 },
  { type: 'lowbed', name: 'Lowbed Ağır Nakliye', price: 78000, rateMultiplier: 1.45 },
] as const;

export const TRUCK_MODEL_MAP: Record<string, TruckModelDef> = Object.fromEntries(
  TRUCK_MODELS.map((m) => [m.id, m])
);

export const TRAILER_MODEL_MAP: Record<TrailerType, TrailerModelDef> = Object.fromEntries(
  TRAILER_MODELS.map((m) => [m.type, m])
) as Record<TrailerType, TrailerModelDef>;
