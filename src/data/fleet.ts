import type { TrailerType } from '../sim/types';

export interface TruckModelDef {
  id: string;
  name: string;
  price: number;
  hp: number;
  fuelPer100Km: number;
  speedBonus: number;
  isUsed?: boolean;
}

export interface TrailerModelDef {
  type: TrailerType;
  name: string;
  price: number;
  usedPrice?: number;
  rateMultiplier: number;
}

export const TRUCK_MODELS: readonly TruckModelDef[] = [
  { id: 'anadolu_1840_used', name: 'Anadolu 1840 (2. El)', price: 1850000, hp: 400, fuelPer100Km: 35, speedBonus: 0.94, isUsed: true },
  { id: 'anadolu_1840', name: 'Anadolu 1844 (Sıfır)', price: 4200000, hp: 440, fuelPer100Km: 32, speedBonus: 0.98 },
  { id: 'toros_1848', name: 'Toros 1848 Eco (Sıfır)', price: 5600000, hp: 480, fuelPer100Km: 28.5, speedBonus: 1.02 },
  { id: 'kuzey_540', name: 'Kuzey 540 Heavy (Sıfır)', price: 7000000, hp: 540, fuelPer100Km: 31, speedBonus: 1.06 },
] as const;

export const TRAILER_MODELS: readonly TrailerModelDef[] = [
  { type: 'curtainsider', name: 'Tenteli Dorse', price: 1500000, usedPrice: 750000, rateMultiplier: 1.0 },
  { type: 'tipper', name: 'Damperli / Silobas', price: 1650000, rateMultiplier: 1.08 },
  { type: 'reefer', name: 'Frigorifik Dorse', price: 1850000, rateMultiplier: 1.18 },
  { type: 'tanker', name: 'Tanker / ADR', price: 1950000, rateMultiplier: 1.26 },
  { type: 'lowbed', name: 'Lowbed Ağır Nakliye', price: 2000000, rateMultiplier: 1.34 },
] as const;

export const TRUCK_MODEL_MAP: Record<string, TruckModelDef> = Object.fromEntries(
  TRUCK_MODELS.map((m) => [m.id, m])
);

export const TRAILER_MODEL_MAP: Record<TrailerType, TrailerModelDef> = Object.fromEntries(
  TRAILER_MODELS.map((m) => [m.type, m])
) as Record<TrailerType, TrailerModelDef>;
