export interface FileItem {
  name: string;
  path: string;
  isDirectory: boolean;
  size: number;
  modifiedAt: number;
  createdAt: number;
  extension?: string;
  mimeType?: string;
  thumbnail?: string;
}

/** Wynik operacji przenoszenia/kopiowania pliku wraz z metadanymi celu. */
export interface FsTransferChange {
  from: string;
  to: string;
  item: FileItem;
}

/** Zbiór zmian przekazywany między oknami Eksploratora (bez pełnego przeładowania). */
export interface ExplorerChangeSet {
  removed?: string[];
  upserted?: FileItem[];
}

export type ViewMode = 'extraSmall' | 'small' | 'medium' | 'large' | 'extraLarge' | 'details';
export type SortBy = 'name' | 'size' | 'modified' | 'type';
export type SortOrder = 'asc' | 'desc';

export interface ExplorerTab {
  id: string;
  path: string;
  label: string;
}

export const VIEW_MODES: ViewMode[] = [
  'extraSmall',
  'small',
  'medium',
  'large',
  'extraLarge',
  'details'
];
