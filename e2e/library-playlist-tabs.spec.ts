import { test, expect } from '@playwright/test';
import { launchOnda, dismissWizard } from './helpers/app';

interface OndaTestApi {
  invoke: (channel: string, ...args: unknown[]) => Promise<unknown>;
}

test('playlist tabs open, switch, close and survive a reload', async () => {
  const onda = await launchOnda();
  const { page } = onda;
  try {
    await dismissWizard(page);

    // Playlisty są stanem renderera zapisywanym przez IPC; seedujemy je przed
    // reloadem, żeby biblioteka wczytała je tak samo jak po restarcie aplikacji.
    await page.evaluate(async () => {
      const api = (window as unknown as { api: OndaTestApi }).api;
      const now = Date.now();
      await api.invoke('playlist:saveAll', [
        { id: 'e2e-chill', name: 'Chill', tracks: [], createdAt: now, updatedAt: now },
        { id: 'e2e-road', name: 'Road trip', tracks: [], createdAt: now, updatedAt: now }
      ]);
      localStorage.setItem('onda.libraryTab', 'playlists');
      window.location.hash = '#/library';
    });

    await page.reload();
    await expect(page.getByTestId('app-root')).toBeVisible();
    await dismissWizard(page);

    const manager = page.getByTestId('playlist-manager');
    await expect(manager).toBeVisible();
    await expect(page.getByTestId('playlist-item-e2e-chill')).toBeVisible();
    await expect(page.getByTestId('playlist-item-e2e-road')).toBeVisible();

    await page.getByTestId('playlist-item-e2e-chill').click();
    await page.getByTestId('playlist-item-e2e-road').click();

    const tabs = page.getByTestId('playlist-tabs').getByRole('tab');
    await expect(tabs).toHaveCount(2);
    await expect(page.getByTestId('playlist-tab-e2e-road')).toHaveAttribute(
      'aria-selected',
      'true'
    );

    await page.getByTestId('playlist-tab-e2e-chill').click();
    await expect(page.getByTestId('playlist-tab-e2e-chill')).toHaveAttribute(
      'aria-selected',
      'true'
    );

    await page.getByTestId('playlist-tab-close-e2e-road').click();
    await expect(page.getByTestId('playlist-tabs').getByRole('tab')).toHaveCount(1);
    await expect(page.getByTestId('playlist-tab-e2e-chill')).toHaveAttribute(
      'aria-selected',
      'true'
    );

    await page.getByTestId('playlist-tab-close-e2e-chill').click();
    await expect(page.getByTestId('playlist-tabs')).toHaveCount(0);
    await expect(page.getByTestId('playlist-panel')).toHaveCount(0);

    // Otwarte karty i aktywna playlista są zapisywane w localStorage.
    await page.getByTestId('playlist-item-e2e-chill').click();
    await page.getByTestId('playlist-item-e2e-road').click();
    await expect(page.getByTestId('playlist-tabs').getByRole('tab')).toHaveCount(2);

    await page.reload();
    await expect(page.getByTestId('app-root')).toBeVisible();
    await dismissWizard(page);

    await expect(page.getByTestId('playlist-manager')).toBeVisible();
    await expect(page.getByTestId('playlist-tabs').getByRole('tab')).toHaveCount(2);
    await expect(page.getByTestId('playlist-tab-e2e-road')).toHaveAttribute(
      'aria-selected',
      'true'
    );

    expect(onda.pageErrors).toEqual([]);
  } finally {
    await onda.dispose();
  }
});
