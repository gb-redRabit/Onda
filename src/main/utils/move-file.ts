import { copyFile, rename, unlink } from 'fs/promises';

/**
 * Moves a file using `rename` when possible (atomic, no extra disk copy) and
 * falls back to copy + unlink across volumes or when rename is refused.
 */
export async function moveFile(source: string, destination: string): Promise<void> {
  try {
    await rename(source, destination);
  } catch {
    await copyFile(source, destination);
    await unlink(source);
  }
}
