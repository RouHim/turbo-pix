import { test, expect } from '@playwright/test';
import { TestHelpers } from '../setup/test-helpers.js';

async function deleteAllAlbums(page) {
  const res = await page.request.get('/api/albums');
  expect(res.ok()).toBe(true);
  const { albums = [] } = await res.json();
  for (const album of albums) {
    const del = await page.request.delete(`/api/albums/${album.id}`);
    expect(del.ok()).toBe(true);
  }
}

async function createAlbumViaApi(page, name) {
  const res = await page.request.post('/api/albums', { data: { name } });
  expect(res.status()).toBe(201);
  return res.json();
}

const albumNames = (page) => page.locator('[data-testid="album-name"]').allTextContents();

const pickerNames = (page) => page.locator('[data-testid="album-pick-name"]').allTextContents();

test.describe('Album sorting', () => {
  test.beforeEach(async ({ page }) => {
    TestHelpers.setupConsoleMonitoring(page);
    await deleteAllAlbums(page);
    await TestHelpers.goto(page);
    await TestHelpers.waitForSearchReady(page);
  });

  test('the overview offers album sorting and defaults to newest created first', async ({
    page,
  }) => {
    await createAlbumViaApi(page, 'Alpha');
    await createAlbumViaApi(page, 'Zulu');

    await TestHelpers.navigateToView(page, 'albums');
    const select = page.locator('[data-testid="album-sort-select"]');
    await expect(select).toBeVisible();
    await expect(select).toHaveValue('created_desc');
    // The photo sort control belongs to photo listings, not the album list.
    await expect(page.locator('#sort-select')).toHaveCount(0);
    await expect.poll(() => albumNames(page)).toEqual(['Zulu', 'Alpha']);

    await select.selectOption('created_asc');
    await expect.poll(() => albumNames(page)).toEqual(['Alpha', 'Zulu']);
  });

  test('name sorting is locale-aware and reversible', async ({ page }) => {
    await createAlbumViaApi(page, 'Zulu');
    await createAlbumViaApi(page, 'Äpfel');
    await createAlbumViaApi(page, 'Mango');

    await TestHelpers.navigateToView(page, 'albums');
    const select = page.locator('[data-testid="album-sort-select"]');
    await select.selectOption('name_asc');
    // Byte order would put "Äpfel" last; the collator puts it first.
    await expect.poll(() => albumNames(page)).toEqual(['Äpfel', 'Mango', 'Zulu']);

    await select.selectOption('name_desc');
    await expect.poll(() => albumNames(page)).toEqual(['Zulu', 'Mango', 'Äpfel']);
  });

  test('the chosen order survives a reload', async ({ page }) => {
    await createAlbumViaApi(page, 'Zulu');
    await createAlbumViaApi(page, 'Alpha');

    await TestHelpers.navigateToView(page, 'albums');
    await page.locator('[data-testid="album-sort-select"]').selectOption('name_asc');
    await expect.poll(() => albumNames(page)).toEqual(['Alpha', 'Zulu']);

    await page.reload();
    await TestHelpers.waitForSearchReady(page);
    await expect(page.locator('[data-testid="album-row"]')).toHaveCount(2);
    await expect(page.locator('[data-testid="album-sort-select"]')).toHaveValue('name_asc');
    await expect.poll(() => albumNames(page)).toEqual(['Alpha', 'Zulu']);
  });

  test('the album picker uses the same order as the overview', async ({ page }) => {
    await createAlbumViaApi(page, 'Zulu');
    await createAlbumViaApi(page, 'Alpha');

    await TestHelpers.navigateToView(page, 'albums');
    await page.locator('[data-testid="album-sort-select"]').selectOption('name_asc');
    await expect.poll(() => albumNames(page)).toEqual(['Alpha', 'Zulu']);

    await TestHelpers.navigateToView(page, 'all');
    await TestHelpers.waitForPhotosToLoad(page);
    await page.click('[data-action="select-mode"]');
    await page.locator('[data-photo-id]').first().click();
    await page.click('[data-action="batch-add-to-album"]');

    await expect(page.locator('[data-testid="album-pick-row"]')).toHaveCount(2);
    await expect.poll(() => pickerNames(page)).toEqual(['Alpha', 'Zulu']);

    await page.click('[data-testid="album-pick-cancel"]');
    await page.click('[data-action="batch-exit"]');
  });

  test('shift-range selection follows the displayed order', async ({ page }) => {
    await createAlbumViaApi(page, 'Zulu');
    await createAlbumViaApi(page, 'Äpfel');
    await createAlbumViaApi(page, 'Mango');

    await TestHelpers.navigateToView(page, 'albums');
    await page.locator('[data-testid="album-sort-select"]').selectOption('name_asc');
    await expect.poll(() => albumNames(page)).toEqual(['Äpfel', 'Mango', 'Zulu']);

    await page.click('[data-action="select-mode"]');
    // Anchor on Mango (2nd row), shift-click Zulu (3rd row): the range must
    // cover exactly those two rows in display order, not store order.
    await page.locator('[data-testid="album-row"]').nth(1).click();
    await page
      .locator('[data-testid="album-row"]')
      .nth(2)
      .click({ modifiers: ['Shift'] });

    await expect(page.locator('#selection-bar')).toContainText('2 selected');
    const pressed = page.locator('[data-testid="album-open"]');
    await expect(pressed.nth(0)).toHaveAttribute('aria-pressed', 'false');
    await expect(pressed.nth(1)).toHaveAttribute('aria-pressed', 'true');
    await expect(pressed.nth(2)).toHaveAttribute('aria-pressed', 'true');
  });

  test('the control stays visible when there are no albums', async ({ page }) => {
    await TestHelpers.navigateToView(page, 'albums');
    await expect(page.locator('[data-testid="album-sort-select"]')).toBeVisible();
    await expect(page.locator('[data-testid="album-row"]')).toHaveCount(0);
  });
});
