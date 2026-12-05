import { ACHIEVEMENT_MAP } from '../data/achievements';
import { computeMarketShare, pushNotification } from './analytics';
import type { GameState } from './types';

function checkCondition(state: GameState, id: string): boolean {
  switch (id) {
    case 'ach_first_job':
      return state.stats.completedJobs >= 1;
    case 'ach_company_founded':
      return Boolean(state.companyName);
    case 'ach_first_truck':
      return Object.keys(state.trucks).length >= 1;
    case 'ach_multi_branch':
      return Object.keys(state.branches).length >= 2;
    case 'ach_hub_level3':
      return Object.values(state.branches).some((b) => b.garageLevel === 3);
    case 'ach_first_manager':
      return Object.values(state.branches).some((b) => Boolean(b.managerId));
    case 'ach_specialist_driver':
      return Object.values(state.drivers).some(
        (d) => d.certifications.includes('adr') || d.certifications.includes('heavy')
      );
    case 'ach_first_contract':
      return state.stats.completedContracts >= 1;
    case 'ach_first_tender':
      return state.stats.completedTenders >= 1;
    case 'ach_millionaire':
      return state.money >= 1_000_000;
    case 'ach_big_fleet':
      return Object.keys(state.trucks).length >= 10;
    case 'ach_market_leader':
      return computeMarketShare(state).playerRank === 1;
    default:
      return false;
  }
}

/**
 * Yeni açılan başarımları kontrol eder, state.unlockedAchievements listesine ekler
 * ve yeni açılanların ID listesini döner.
 */
export function evaluateAchievements(state: GameState): string[] {
  const newlyUnlocked: string[] = [];
  for (const def of Object.values(ACHIEVEMENT_MAP)) {
    if (state.unlockedAchievements.includes(def.id)) continue;
    if (checkCondition(state, def.id)) {
      state.unlockedAchievements.push(def.id);
      newlyUnlocked.push(def.id);
      pushNotification(
        state,
        'info',
        `Başarım Açıldı: ${def.icon} ${def.title}`,
        def.description
      );
    }
  }
  return newlyUnlocked;
}
