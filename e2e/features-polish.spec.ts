import { test, expect, type Page } from '@playwright/test';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { launchOnda, dismissWizard } from './helpers/app';
import { createImageFixture } from './helpers/media';

interface OndaTestApi {
  invoke: (channel: string, ...args: unknown[]) => Promise<unknown>;
}

async function seedLibrary(page: Page, dir: string, tab: string): Promise<void> {
  await dismissWizard(page);
  const scanned = await page.evaluate(async (folder) => {
    const bridge = (window as unknown as { api: OndaTestApi }).api;
    await bridge.invoke('library:saveFolders', [folder]);
    const result = (await bridge.invoke('library:scan', [folder])) as
      { count?: number } | undefined;
    return result?.count ?? 0;
  }, dir);
  expect(scanned).toBeGreaterThan(0);
  await page.waitForTimeout(1000);
  await page.evaluate((value) => {
    localStorage.setItem('onda.libraryTab', value);
  }, tab);
  await page.reload();
  await dismissWizard(page);
  await page.evaluate(() => {
    window.location.hash = '#/library';
  });
}

test.describe('polish features', () => {
  test('quarantine restore and automation rule run from settings', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'onda-polish-'));
    const source = join(dir, 'source');
    const target = join(dir, 'target');
    const trashed = join(dir, 'trash-me.txt');
    const purged = join(dir, 'purge-me.txt');
    const autoFile = join(source, 'a.txt');
    const { mkdirSync } = await import('fs');
    mkdirSync(source, { recursive: true });
    writeFileSync(trashed, 'trash');
    writeFileSync(purged, 'purge');
    writeFileSync(autoFile, 'auto');
    const onda = await launchOnda();
    const { page } = onda;
    try {
      await dismissWizard(page);
      await page.evaluate(async (file) => {
        const bridge = (window as unknown as { api: OndaTestApi }).api;
        await bridge.invoke('fs:quarantine', file);
      }, trashed);
      expect(existsSync(trashed)).toBe(false);

      await page.evaluate(() => {
        window.location.hash = '#/settings?tab=quarantine';
      });
      await expect(page.getByTestId('quarantine-list')).toContainText('trash-me.txt');
      await page.getByTestId('quarantine-restore').first().click();
      await expect.poll(() => existsSync(trashed), { timeout: 10_000 }).toBe(true);
      await expect(page.getByTestId('quarantine-empty')).toBeVisible();

      await page.evaluate(async (file) => {
        const bridge = (window as unknown as { api: OndaTestApi }).api;
        await bridge.invoke('fs:quarantine', file);
      }, purged);
      expect(existsSync(purged)).toBe(false);
      await page.getByTestId('quarantine-refresh').click();
      await expect(page.getByTestId('quarantine-list')).toContainText('purge-me.txt');
      await page.getByTestId('quarantine-purge').click();
      const confirmDialog = page.getByTestId('explorer-prompt-dialog');
      await expect(confirmDialog).toBeVisible();
      await confirmDialog.getByRole('button', { name: /ok/i }).click();
      await expect(page.getByTestId('quarantine-empty')).toBeVisible();
      expect(existsSync(purged)).toBe(false);

      await page.evaluate(
        async ({ sourceDir, targetDir }) => {
          const bridge = (window as unknown as { api: OndaTestApi }).api;
          await bridge.invoke('automation:save', {
            id: 'e2e-rule',
            name: 'Move txt',
            enabled: true,
            trigger: 'manual',
            sourceFolder: sourceDir,
            extensions: ['txt'],
            action: 'move',
            targetFolder: targetDir
          });
        },
        { sourceDir: source, targetDir: target }
      );
      await page.evaluate(() => {
        window.location.hash = '#/settings?tab=automation';
      });
      await expect(page.getByText('Move txt')).toBeVisible();
      await page.getByTestId('automation-run').first().click();
      await expect.poll(() => existsSync(join(target, 'a.txt')), { timeout: 10_000 }).toBe(true);
      expect(existsSync(autoFile)).toBe(false);
      expect(onda.pageErrors).toEqual([]);
    } finally {
      await onda.dispose();
      rmSync(dir, { recursive: true, force: true, maxRetries: 3, retryDelay: 200 });
    }
  });

  test('image multi-select and explorer file filters work', async () => {
    const images = createImageFixture(3);
    const explorerDir = mkdtempSync(join(tmpdir(), 'onda-explorer-filter-'));
    writeFileSync(join(explorerDir, 'a.mp3'), 'a');
    writeFileSync(join(explorerDir, 'b.flac'), 'b');
    const onda = await launchOnda();
    const { page } = onda;
    try {
      await seedLibrary(page, images.dir, 'images');
      await expect(page.getByTestId('image-select').first()).toBeVisible();
      await page.getByTestId('image-select').nth(0).click();
      await page.getByTestId('image-select').nth(1).click();
      const bar = page.getByTestId('library-media-selection-bar');
      await expect(bar).toContainText('2');
      await page.keyboard.press('Escape');
      await expect(bar).toHaveCount(0);

      await page.evaluate(() => {
        window.location.hash = '#/explorer';
      });
      await expect(page.getByTestId('explorer-view')).toBeVisible();
      await page.evaluate(async (dir) => {
        const bridge = (window as unknown as { api: OndaTestApi }).api;
        await bridge.invoke('explorer:sendTabToMain', dir);
      }, explorerDir);
      await expect(page.getByTestId('explorer-item-b.flac')).toBeVisible();
      await page.getByTestId('explorer-filters-toggle').click();
      await page.getByTestId('explorer-filter-extension').fill('flac');
      await expect(page.getByTestId('explorer-item-a.mp3')).toHaveCount(0);
      await expect(page.getByTestId('explorer-item-b.flac')).toBeVisible();
      await page.getByTestId('explorer-filter-clear').click();
      await expect(page.getByTestId('explorer-item-a.mp3')).toBeVisible();
      expect(onda.pageErrors).toEqual([]);
    } finally {
      await onda.dispose();
      rmSync(images.dir, { recursive: true, force: true, maxRetries: 3, retryDelay: 200 });
      rmSync(explorerDir, { recursive: true, force: true, maxRetries: 3, retryDelay: 200 });
    }
  });
});
