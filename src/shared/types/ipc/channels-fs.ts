import type { IpcFileItem, OpenFileOptions } from './media';
import type { ExplorerChangeSet, FsTransferChange } from '../explorer';
import type { QuarantineBatchEntry, QuarantineItem, QuarantineRestoreResult } from '../quarantine';

// Kanały systemu plików, dialogów i powłoki (wydzielone z byłego `channels-system.ts`).
export type { ExplorerChangeSet, FsTransferChange };

export interface FsChannels {
  'fs:getDrives': { args: []; result: IpcFileItem[] };
  'fs:getDriveUsage': {
    args: [];
    result: { name: string; path: string; total: number; free: number }[];
  };
  'fs:readdir': {
    args: [dirPath: string, options?: { showHidden?: boolean }];
    result: void;
  };
  'fs:mkdir': { args: [dirPath: string]; result: boolean };
  'fs:delete': { args: [filePath: string]; result: boolean };
  'fs:quarantine': { args: [filePath: string]; result: QuarantineItem | null };
  'fs:quarantineMany': { args: [paths: string[]]; result: QuarantineBatchEntry[] };
  'fs:quarantine:list': { args: []; result: QuarantineItem[] };
  'fs:quarantine:restore': { args: [id: string]; result: QuarantineRestoreResult };
  'fs:quarantine:purge': { args: [id: string]; result: boolean };
  'fs:move': { args: [paths: string[], destination: string]; result: FsTransferChange[] };
  'fs:copy': { args: [paths: string[], destination: string]; result: FsTransferChange[] };
  'fs:findDuplicates': {
    args: [directory: string];
    result: { original: string; duplicates: string[] }[];
  };
  'fs:findSimilarDuplicates': {
    args: [directory: string];
    result: { original: string; duplicates: string[] }[];
  };
  'fs:getProperties': {
    args: [filePath: string];
    result: {
      name: string;
      path: string;
      isDirectory: boolean;
      size: number;
      createdAt: number;
      modifiedAt: number;
      itemCount?: number;
      dirCount?: number;
      fileCount?: number;
      totalSize?: number;
      truncated?: boolean;
    } | null;
  };
  'dialog:openFile': {
    args: [options?: OpenFileOptions];
    result: { canceled: boolean; filePaths: string[] };
  };
  'dialog:openImage': { args: []; result: { canceled: boolean; filePaths: string[] } };
  'dialog:openSubtitle': {
    args: [];
    result: { canceled: boolean; filePaths: string[] };
  };
  'dialog:openFolder': { args: []; result: string[] };
  'dialog:openFolderFiles': { args: []; result: { canceled: boolean; filePaths: string[] } };
  'shell:showItemInFolder': { args: [fullPath: string]; result: void };
  'shell:openTerminal': { args: [dirPath: string]; result: void };
  'shell:openWithDefault': { args: [filePath: string]; result: void };
  'shell:getFileIcon': {
    args: [filePath: string];
    result: string | null;
  };
  'fs:copyPath': { args: [filePath: string]; result: void };
  'fs:readTextFile': { args: [filePath: string]; result: string | null };
  // Zbiorcza weryfikacja istnienia plików (np. sprzątanie sesji po usuniętych plikach).
  'fs:existing': { args: [paths: string[]]; result: string[] };
}
