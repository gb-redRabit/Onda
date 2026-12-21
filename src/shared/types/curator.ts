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

export interface CuratorDeleteRequest {
  paths: string[];
  /** Foldery wybrane w sesji; każda ścieżka musi się w nich mieścić. */
  roots: string[];
  category: CuratorCategory;
  /** `false` = kosz systemowy, `true` = trwałe usunięcie. */
  permanent: boolean;
}

export interface CuratorDeleteResult {
  deleted: string[];
  failed: Array<{ path: string; error: string }>;
}

export interface CuratorScanResult {
  files: MediaFile[];
}
