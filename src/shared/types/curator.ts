import type { MediaFile } from './media';

export type CuratorCategory = 'music' | 'image';

/** Wynik klasycznej analizy CV dla jednego obrazu. */
export interface CuratorImageAnalysis {
  path: string;
  sha256: string;
  /** 64-bitowy dHash jako 16 znaków hex. */
  dhash: string;
  /** Wariancja Laplacianu; niższa = bardziej rozmyte. */
  blur: number;
  width: number;
  height: number;
}

export interface CuratorAnalyzeProgress {
  done: number;
  total: number;
}

export type CuratorKeepKind = 'path' | 'folder' | 'album' | 'artist';

export interface CuratorKeepRule {
  kind: CuratorKeepKind;
  value: string;
  addedAt: number;
}

export interface CuratorDeleteRequest {
  paths: string[];
  /** Foldery wybrane w sesji; każda ścieżka musi się w nich mieścić. */
  roots: string[];
  category: CuratorCategory;
  /** `false` = kosz systemowy, `true` = trwałe usunięcie. */
  permanent: boolean;
  /** `true` = zamiast kosza przenieś do kwarantanny aplikacji. */
  quarantine?: boolean;
}

export interface CuratorDeleteResult {
  deleted: string[];
  failed: Array<{ path: string; error: string }>;
  /** IDs of items moved to the app quarantine (when requested). */
  quarantineIds?: string[];
}

export interface CuratorScanResult {
  files: MediaFile[];
}
