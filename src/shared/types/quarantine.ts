export interface QuarantineItem {
  id: string;
  originalPath: string;
  name: string;
  size: number;
  quarantinedAt: number;
}

export interface QuarantineRestoreResult {
  success: boolean;
  path?: string;
  error?: string;
}
