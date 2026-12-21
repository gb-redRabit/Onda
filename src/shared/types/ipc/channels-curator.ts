import type { MediaFile } from '../media';
import type {
  CuratorCategory,
  CuratorDeleteRequest,
  CuratorDeleteResult,
  CuratorImageAnalysis
} from '../curator';

export interface CuratorChannels {
  /** Skanuje dowolny folder (już przyznany jako allowed root) na potrzeby sesji. */
  'curator:scanFolder': {
    args: [folder: string, category: CuratorCategory];
    result: MediaFile[];
  };
  /** Listuje bezpośrednie podfoldery (do wyboru w drzewie). */
  'curator:listFolders': {
    args: [folder: string];
    result: string[];
  };
  /** Usuwa pliki wybrane w sesji; domyślnie do kosza, opcjonalnie trwale. */
  'curator:delete': {
    args: [request: CuratorDeleteRequest];
    result: CuratorDeleteResult;
  };
  /** Klasyczna analiza CV obrazów: SHA-256, dHash i wariancja Laplacianu. */
  'curator:analyze': {
    args: [paths: string[]];
    result: CuratorImageAnalysis[] | null;
  };
  /** Anuluje trwającą analizę obrazów (wynik `curator:analyze` będzie wtedy `null`). */
  'curator:cancelAnalyze': {
    args: [];
    result: boolean;
  };
}
