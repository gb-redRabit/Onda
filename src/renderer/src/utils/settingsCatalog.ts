// Katalog wyszukiwania ustawień: każdy wpis jest celem przeskoku. Wyszukiwanie dopasowuje
// przetłumaczoną etykietę plus słowa kluczowe; wybranie wyniku otwiera `tab` i przewija do
// elementu noszącego id wpisu (SettingsRow `anchor`).
export interface SettingsCatalogEntry {
  id: string;
  labelKey: string;
  tab: string;
  keywords: string[];
}

import { SETTINGS_CATALOG_ENTRIES_A } from './settingsCatalogEntriesA';
import { SETTINGS_CATALOG_ENTRIES_B } from './settingsCatalogEntriesB';

export const SETTINGS_CATALOG: SettingsCatalogEntry[] = [
  ...SETTINGS_CATALOG_ENTRIES_A,
  ...SETTINGS_CATALOG_ENTRIES_B
];
