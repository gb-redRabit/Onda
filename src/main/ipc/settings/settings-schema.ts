import type { AppSettings } from '../../../shared/types/settings';
import { isPlainObject } from './settings-sanitizers';
import { migrateSettingsPayload, SETTINGS_VERSION } from './settings-migrations';
import { TOP_LEVEL } from './settings-schema-fields';

export const SETTINGS_ALLOWED_KEYS: readonly string[] = Object.freeze(Object.keys(TOP_LEVEL));

interface SanitizedSettings {
  sanitized: Partial<AppSettings>;
  droppedKeys: string[];
}

/**
 * Whitelist + walidacja typ?w dla ?adunk?w ustawie? przychodz?cych z renderera
 * (settings:set) lub z importowanych plik?w JSON (settings:import). Nieznane klucze i
 * warto?ci z?ego typu s? odrzucane ? nigdy nie trafiaj? do electron-store.
 * Warto?ci sekret?w kluczy API s? tu traktowane jako nieprzezroczyste stringi; szyfrowanie odbywa si?
 * w handlerach przez settings-crypto.
 */
export function sanitizeSettings(raw: unknown): SanitizedSettings {
  if (!isPlainObject(raw)) return { sanitized: {}, droppedKeys: ['(root)'] };
  const migrated = migrateSettingsPayload(raw);
  const sanitized: Record<string, unknown> = {};
  const droppedKeys: string[] = [];
  for (const [key, value] of Object.entries(migrated)) {
    const fn = TOP_LEVEL[key];
    if (!fn) {
      droppedKeys.push(key);
      continue;
    }
    const cleaned = fn(value);
    if (cleaned === undefined) {
      droppedKeys.push(key);
    } else {
      sanitized[key] = cleaned;
    }
  }
  // Zawsze wbijaj wersj? schematu, niezale?nie od tego, co przes?a? wywo?uj?cy, aby
  // zapisany ?adunek ni?s? wersj?, z kt?r? aplikacja go zapisa?a.
  sanitized.version = SETTINGS_VERSION;
  return { sanitized: sanitized as Partial<AppSettings>, droppedKeys };
}
