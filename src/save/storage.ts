import { INITIAL_RIVALS } from '../data/competition';
import { ECONOMY } from '../data/economy';
import type { GameState } from '../sim/types';

export const CURRENT_SAVE_VERSION = 8;
const DB_NAME = 'anadolu_lojistik_db';
const DB_VERSION = 1;
const STORE_NAME = 'saves';

export type SaveSlotKind = 'auto' | 'manual';

export interface SaveSlotMeta {
  slotId: string;
  kind: SaveSlotKind;
  name: string;
  savedAt: string;
  gameDate: string;
  money: number;
  truckCount: number;
  companyName: string | null;
}

export interface SaveRecord extends SaveSlotMeta {
  state: GameState;
}

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'slotId' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function formatGameDate(state: GameState): string {
  const c = state.calendar;
  return `${String(c.day).padStart(2, '0')}.${String(c.month).padStart(2, '0')}.${c.year}`;
}

/**
 * v1/v2/v3 kayıtlarını v4 (M5: takograf, belgeler, yol olayları, kontratlar, fuelTrend) biçimine taşır.
 */
export function migrateState(raw: GameState): GameState {
  const migrated: GameState = {
    ...raw,
    saveVersion: CURRENT_SAVE_VERSION,
    gameMode: raw.gameMode ?? 'career',
    creditScore: typeof raw.creditScore === 'number' ? raw.creditScore : ECONOMY.startingCreditScore,
    fuelTrend: raw.fuelTrend ?? 'stable',
    loans: raw.loans ?? {},
    roadEvents: raw.roadEvents ?? {},
    contractOffers: raw.contractOffers ?? {},
    activeContracts: raw.activeContracts ?? {},
    activeTenders: raw.activeTenders ?? {},
    completedTenderTemplateIds: Array.isArray(raw.completedTenderTemplateIds) ? raw.completedTenderTemplateIds : [],
    rivals: Array.isArray(raw.rivals) && raw.rivals.length > 0 ? raw.rivals : INITIAL_RIVALS.map((r) => ({ ...r })),
    playerMarketScore: typeof raw.playerMarketScore === 'number' ? raw.playerMarketScore : 10,
    unlockedAchievements: Array.isArray(raw.unlockedAchievements) ? raw.unlockedAchievements : [],
    onboardingDismissed: Boolean(raw.onboardingDismissed),
    currentMonthRevenue: raw.currentMonthRevenue ?? 0,
    currentMonthExpenses: raw.currentMonthExpenses ?? 0,
    history: Array.isArray(raw.history) ? raw.history : [],
    notifications: Array.isArray(raw.notifications) ? raw.notifications : [],
    autoPauseOnCritical: typeof raw.autoPauseOnCritical === 'boolean' ? raw.autoPauseOnCritical : true,
    autoSaveEnabled: typeof raw.autoSaveEnabled === 'boolean' ? raw.autoSaveEnabled : true,
    autoSaveFrequency: raw.autoSaveFrequency ?? 'weekly',
    maintenancePreference: raw.maintenancePreference ?? 'auto_drop_city',
    lastCriticalAlertIds: Array.isArray(raw.lastCriticalAlertIds) ? raw.lastCriticalAlertIds : [],
    stats: {
      ...raw.stats,
      totalTollCost: raw.stats?.totalTollCost ?? 0,
      totalLoanInterestPaid: raw.stats?.totalLoanInterestPaid ?? 0,
      completedContracts: raw.stats?.completedContracts ?? 0,
      completedTenders: raw.stats?.completedTenders ?? 0,
    },
  };

  for (const br of Object.values(migrated.branches)) {
    if (br.managerName === undefined) br.managerName = null;
    if (!br.managerMode) br.managerMode = 'contracts_first';
  }

  let tNum = 1;
  for (const trk of Object.values(migrated.trucks)) {
    if (!trk.homeBranchCityId) {
      trk.homeBranchCityId = migrated.hqCityId ?? trk.cityId;
    }
    if (typeof trk.fleetNumber !== 'number') trk.fleetNumber = tNum;
    tNum = Math.max(tNum, trk.fleetNumber) + 1;
  }
  migrated.nextTruckNumber = Math.max(migrated.nextTruckNumber ?? 1, tNum);

  let trlNum = 1;
  for (const trl of Object.values(migrated.trailers)) {
    if (typeof trl.condition !== 'number') trl.condition = 100;
    if (typeof trl.fleetNumber !== 'number') trl.fleetNumber = trlNum;
    trlNum = Math.max(trlNum, trl.fleetNumber) + 1;
  }
  migrated.nextTrailerNumber = Math.max(migrated.nextTrailerNumber ?? 1, trlNum);

  for (const drv of Object.values(migrated.drivers)) {
    if (typeof drv.driveHoursSinceRest !== 'number') drv.driveHoursSinceRest = 0;
    if (typeof drv.restHoursRemaining !== 'number') drv.restHoursRemaining = 0;
    if (typeof drv.weeklyDriveHours !== 'number') drv.weeklyDriveHours = 0;
    if (typeof drv.leaveHoursRemaining !== 'number') drv.leaveHoursRemaining = 0;
    if (!Array.isArray(drv.certifications)) drv.certifications = drv.isPlayer ? ['reefer'] : [];
  }

  for (const trip of Object.values(migrated.activeTrips)) {
    if (trip.contractId === undefined) trip.contractId = null;
    if (trip.trailerType === undefined) trip.trailerType = null;
    if (trip.tenderId === undefined) trip.tenderId = null;
    if (typeof trip.tollCostPerKm !== 'number') trip.tollCostPerKm = 0;
    if (typeof trip.driverBonus !== 'number') trip.driverBonus = 0;
    if (typeof trip.loadingHoursRemaining !== 'number') trip.loadingHoursRemaining = 0;
  }

  for (const job of Object.values(migrated.marketJobs)) {
    if (typeof job.tractorOnlyReward !== 'number') {
      job.tractorOnlyReward = Math.round(job.grossReward * ECONOMY.tractorOnlyCommissionRate);
    }
  }

  return migrated;
}

export async function saveToSlot(
  slotId: string,
  kind: SaveSlotKind,
  name: string,
  state: GameState
): Promise<void> {
  const db = await openDB();
  const record: SaveRecord = {
    slotId,
    kind,
    name,
    savedAt: new Date().toISOString(),
    gameDate: formatGameDate(state),
    money: Math.round(state.money),
    truckCount: Object.keys(state.trucks).length,
    companyName: state.companyName,
    state: JSON.parse(JSON.stringify(state)) as GameState,
  };

  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function loadFromSlot(slotId: string): Promise<GameState | null> {
  const db = await openDB();
  const record = await new Promise<SaveRecord | undefined>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const req = tx.objectStore(STORE_NAME).get(slotId);
    req.onsuccess = () => resolve(req.result as SaveRecord | undefined);
    req.onerror = () => reject(req.error);
  });
  return record ? migrateState(record.state) : null;
}

export async function listSaveSlots(): Promise<SaveSlotMeta[]> {
  const db = await openDB();
  const records = await new Promise<SaveRecord[]>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const req = tx.objectStore(STORE_NAME).getAll();
    req.onsuccess = () => resolve(req.result as SaveRecord[]);
    req.onerror = () => reject(req.error);
  });
  return records.map(({ state: _state, ...meta }) => meta);
}

export function serializeState(state: GameState): string {
  return JSON.stringify(state, null, 2);
}

export function deserializeState(raw: string): GameState {
  const parsed = JSON.parse(raw) as GameState;
  if (!parsed || typeof parsed.saveVersion !== 'number' || !parsed.calendar || !parsed.drivers) {
    throw new Error('Geçersiz kayıt dosyası biçimi.');
  }
  return migrateState(parsed);
}
