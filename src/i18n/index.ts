import { tr, type I18nKey } from './tr';

export function t(key: I18nKey): string {
  return tr[key];
}
