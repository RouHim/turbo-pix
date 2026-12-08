import { test, expect } from '@playwright/test';
import { TestHelpers } from '../setup/test-helpers.js';
import { TestDataManager } from '../setup/test-data-manager.js';

// NOTE: this spec runs FIRST alphabetically (workers: 1) and MUST restore the
// shared seed state it consumes: favorites toggled back,
// 2 photos deleted (permanently — nothing asserts a minimum photo count),
// housekeeping candidate reseeded, pending collages reseeded.

const selectionBar = '#selection-bar';

const waitForCollagesOrEmpty = async (page) => {
  await page.waitForFunction(
    () => document.querySelector('.photo-card') || document.querySelector('.empty-state')
  );
};

const scrollMainContentToBottom = async (page) => {
  await page.evaluate(() => {
    const container = document.querySelector('.main-content');
    if (container) container.scrollTop = container.scrollHeight;
  });
};

const centerOf = (box) => ({ x: box.x + box.width / 2, y: box.y + box.height / 2 });

const selectedKeys = (page) =>
  page
    .locator('.photo-card.selected')
    .evaluateAll((cards) => cards.map((card) => card.getAttribute('data-select-key')));

test.describe('Batch select + actions', () => {
  test.beforeEach(async ({ page }) => {
    TestHelpers.setupConsoleMonitoring(page);
    await TestHelpers.goto(page);
    await TestHelpers.waitForPhotosToLoad(page);
  });

  test('enter and exit selection mode', async ({ page }) => {
    // GIVEN: the All view with photos loaded
    // WHEN: the user enters selection mode
    await page.click('[data-action="select-mode"]');

    // THEN: the action bar is visible and every action is disabled on an
    // empty selection (SC-010)
    await expect(page.locator(selectionBar)).toBeVisible();
    await expect(page.locator('[data-action="batch-delete"]')).toBeDisabled();

    // WHEN: the user exits selection mode
    await page.click('[data-action="batch-exit"]');

    // THEN: the bar is gone
    await expect(page.locator(selectionBar)).toHaveCount(0);
  });

  test('tap selection, count, and select-all-visible', async ({ page }) => {
    // GIVEN: selection mode is active
    await page.click('[data-action="select-mode"]');
    await expect(page.locator(selectionBar)).toBeVisible();

    // WHEN: three cards are tapped
    const cards = await TestHelpers.getPhotoCards(page);
    expect(cards.length).toBeGreaterThanOrEqual(3);
    await cards[0].click();
    await cards[1].click();
    await cards[2].click();

    // THEN: the count reflects the selection and delete becomes enabled
    await expect(page.locator(selectionBar)).toContainText('3 selected');
    await expect(page.locator('[data-action="batch-delete"]')).toBeEnabled();

    // WHEN: select-all-visible is triggered
    await page.click('[data-action="batch-select-all"]');
    const visibleCount = (await TestHelpers.getPhotoCards(page)).length;

    // THEN: every visible card is selected (FR-014)
    await expect(page.locator(selectionBar)).toContainText(`${visibleCount} selected`);

    // WHEN: select-all-visible is triggered again
    await page.click('[data-action="batch-select-all"]');

    // THEN: the selection is empty again
    await expect(page.locator(selectionBar)).toContainText('0 selected');
    await expect(page.locator('[data-action="batch-delete"]')).toBeDisabled();

    await page.click('[data-action="batch-exit"]');
    await expect(page.locator(selectionBar)).toHaveCount(0);
  });

  test('shift-click range selection and Escape exit', async ({ page }) => {
    // GIVEN: selection mode is active
    await page.click('[data-action="select-mode"]');
    await expect(page.locator(selectionBar)).toBeVisible();

    // WHEN: the user taps card A, then Shift+clicks card C two rows down
    const cards = await TestHelpers.getPhotoCards(page);
    expect(cards.length).toBeGreaterThanOrEqual(3);
    await cards[0].click();
    await page.keyboard.down('Shift');
    await cards[2].click();
    await page.keyboard.up('Shift');

    // THEN: the whole range is selected (FR-003)
    await expect(page.locator(selectionBar)).toContainText('3 selected');

    // WHEN: Escape is pressed
    await page.keyboard.press('Escape');

    // THEN: selection mode exits (FR-003) and re-entering starts empty
    await expect(page.locator(selectionBar)).toHaveCount(0);
    await page.click('[data-action="select-mode"]');
    await expect(page.locator(selectionBar)).toContainText('0 selected');
    await page.click('[data-action="batch-exit"]');
  });

  test('shift-click starts a selection outside selection mode', async ({ page }) => {
    // GIVEN: normal browsing with no selection bar
    await expect(page.locator(selectionBar)).toHaveCount(0);
    const cards = await TestHelpers.getPhotoCards(page);
    expect(cards.length).toBeGreaterThanOrEqual(3);
    const keys = await Promise.all(
      cards.slice(0, 3).map((card) => card.getAttribute('data-select-key'))
    );

    // WHEN: the first Shift+Click lands without pressing the header button
    await cards[0].click({ modifiers: ['Shift'] });

    // THEN: selection mode is active and the card is the anchor
    await expect(page.locator(selectionBar)).toBeVisible();
    await expect(page.locator(selectionBar)).toContainText('1 selected');
    expect(await selectedKeys(page)).toEqual([keys[0]]);

    // WHEN: a second Shift+Click lands two cards further
    await cards[2].click({ modifiers: ['Shift'] });

    // THEN: the range from the anchor is selected
    await expect(page.locator(selectionBar)).toContainText('3 selected');
    expect(await selectedKeys(page)).toEqual(keys);

    // AND: exiting restores browsing
    await page.click('[data-action="batch-exit"]');
    await expect(page.locator(selectionBar)).toHaveCount(0);
  });

  test('mouse drag paints a consecutive range without opening the viewer', async ({ page }) => {
    // GIVEN: normal browsing with three consecutive cards
    const cards = await TestHelpers.getPhotoCards(page);
    expect(cards.length).toBeGreaterThanOrEqual(3);
    const keys = await Promise.all(
      cards.slice(0, 3).map((card) => card.getAttribute('data-select-key'))
    );
    const start = centerOf(await cards[0].boundingBox());
    const end = centerOf(await cards[2].boundingBox());

    // WHEN: the user presses the first card and drags over the next two
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    await page.mouse.move(end.x, end.y, { steps: 10 });
    await page.mouse.up();

    // THEN: exactly the linear range is selected and the viewer stayed closed
    await expect(page.locator(selectionBar)).toBeVisible();
    await expect(page.locator(selectionBar)).toContainText('3 selected');
    expect(await selectedKeys(page)).toEqual(keys);
    await expect(page.locator(`${TestHelpers.selectors.viewer}.active`)).toHaveCount(0);

    await page.click('[data-action="batch-exit"]');
    await expect(page.locator(selectionBar)).toHaveCount(0);
  });

  test('a press below the paint threshold stays a click and opens the viewer', async ({ page }) => {
    // GIVEN: normal browsing
    const cards = await TestHelpers.getPhotoCards(page);
    expect(cards.length).toBeGreaterThan(0);
    const start = centerOf(await cards[0].boundingBox());

    // WHEN: the pointer moves less than the 10 px paint threshold before release
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    await page.mouse.move(start.x + 4, start.y + 4);
    await page.mouse.up();

    // THEN: it is an ordinary click: the viewer opens and no selection starts
    await expect(page.locator(`${TestHelpers.selectors.viewer}.active`)).toHaveCount(1);
    await expect(page.locator(selectionBar)).toHaveCount(0);
    await TestHelpers.closeViewer(page);
  });

  test('mouse drag adds to the selection and shrinks on the way back', async ({ page }) => {
    const cards = await TestHelpers.getPhotoCards(page);
    expect(cards.length).toBeGreaterThanOrEqual(3);
    const keys = await Promise.all(
      cards.slice(0, 3).map((card) => card.getAttribute('data-select-key'))
    );

    // GIVEN: one card selected via Shift+Click
    await cards[0].click({ modifiers: ['Shift'] });
    await expect(page.locator(selectionBar)).toContainText('1 selected');

    const dragStart = centerOf(await cards[1].boundingBox());
    const far = centerOf(await cards[2].boundingBox());

    // WHEN: the drag extends to the third card and returns to the second
    await page.mouse.move(dragStart.x, dragStart.y);
    await page.mouse.down();
    await page.mouse.move(far.x, far.y, { steps: 8 });
    await page.mouse.move(dragStart.x, dragStart.y, { steps: 8 });
    await page.mouse.up();

    // THEN: the pre-drag card plus the shorter range remain. Replace semantics
    // would leave 1; a missing shrink would leave 3.
    await expect(page.locator(selectionBar)).toContainText('2 selected');
    expect(await selectedKeys(page)).toEqual([keys[0], keys[1]]);
    await expect(page.locator(`${TestHelpers.selectors.viewer}.active`)).toHaveCount(0);

    await page.click('[data-action="batch-exit"]');
    await expect(page.locator(selectionBar)).toHaveCount(0);
  });

  test('batch favorite and unfavorite', async ({ page }) => {
    // GIVEN: two cluster photos (pinned dates, not favorited by default)
    const dataManager = new TestDataManager();
    const allPhotos = await dataManager.fetchAllPhotos();
    const clusterHashes = allPhotos
      .filter((p) => p.filename?.startsWith('cluster_'))
      .slice(0, 2)
      .map((p) => p.hash_sha256);
    expect(clusterHashes.length).toBe(2);
    const [hashA, hashB] = clusterHashes;

    // WHEN: both are selected and added to favorites
    await page.click('[data-action="select-mode"]');
    await page.locator(TestHelpers.selectors.photoCard(hashA)).first().click();
    await page.locator(TestHelpers.selectors.photoCard(hashB)).first().click();
    await expect(page.locator(selectionBar)).toContainText('2 selected');
    const addResponse = TestHelpers.waitForApiCall(page, '/api/photos/batch/favorite');
    await page.click('[data-action="batch-add-favorite"]');
    await addResponse;

    // THEN: both appear in the Favorites view (SC-005)
    await TestHelpers.navigateToView(page, 'favorites');
    await TestHelpers.waitForPhotosToLoad(page);
    await expect(page.locator(TestHelpers.selectors.photoCard(hashA))).toHaveCount(1);
    await expect(page.locator(TestHelpers.selectors.photoCard(hashB))).toHaveCount(1);

    // WHEN: both are selected again and removed from favorites
    await page.click('[data-action="select-mode"]');
    await page.click('[data-action="batch-select-all"]');
    const removeResponse = TestHelpers.waitForApiCall(page, '/api/photos/batch/favorite');
    await page.click('[data-action="batch-remove-favorite"]');
    await removeResponse;

    // THEN: the favorites grid empties (cards spliced + selection auto-exits)
    await expect(page.locator(TestHelpers.selectors.photoCard(hashA))).toHaveCount(0);
    await expect(page.locator(selectionBar)).toHaveCount(0);

    // AND: both photos are back to non-favorite in the library (restores the
    // shared seed state)
    const afterFavorite = await dataManager.fetchAllPhotos();
    for (const hash of [hashA, hashB]) {
      const photo = afterFavorite.find((p) => p.hash_sha256 === hash);
      expect(photo, `photo ${hash} should exist`).toBeTruthy();
      expect(photo.is_favorite, `photo ${hash} should not be favorite`).toBeFalsy();
    }
  });

  test('batch delete with confirmation', async ({ page }) => {
    // GIVEN: two cluster photos
    const dataManager = new TestDataManager();
    const allPhotos = await dataManager.fetchAllPhotos();
    const clusterHashes = allPhotos
      .filter((p) => p.filename?.startsWith('cluster_'))
      .slice(0, 2)
      .map((p) => p.hash_sha256);
    expect(clusterHashes.length).toBe(2);

    // WHEN: the user confirms the count-stating dialog and deletes
    await page.click('[data-action="select-mode"]');
    await page.locator(TestHelpers.selectors.photoCard(clusterHashes[0])).first().click();
    await page.locator(TestHelpers.selectors.photoCard(clusterHashes[1])).first().click();
    await expect(page.locator(selectionBar)).toContainText('2 selected');
    const deleteResponse = TestHelpers.waitForApiCall(page, '/api/photos/batch/delete');
    await page.click('[data-action="batch-delete"]');
    // The destructive accept is the app's own slide, not a button.
    await expect(page.locator('[data-testid="confirm-dialog-accept"]')).toHaveCount(0);
    await TestHelpers.slideToConfirm(page);
    await deleteResponse;

    // THEN: the cards disappear from the grid and the photos are permanently
    // gone from the library (SC-002)
    await expect(page.locator(TestHelpers.selectors.photoCard(clusterHashes[0]))).toHaveCount(0);
    await expect(page.locator(TestHelpers.selectors.photoCard(clusterHashes[1]))).toHaveCount(0);
    await expect(page.locator(selectionBar)).toHaveCount(0); // selection auto-exited
    const afterDelete = await dataManager.fetchAllPhotos();
    for (const hash of clusterHashes) {
      expect(afterDelete.find((p) => p.hash_sha256 === hash)).toBeUndefined();
    }
  });

  test('housekeeping batch keep', async ({ page }) => {
    // GIVEN: housekeeping candidates exist (seeded by global-setup)
    await TestHelpers.navigateToView(page, 'housekeeping');
    // Wait for the candidates grid OR the empty state (the view loads async;
    // reading cards immediately races the fetch and sees a skeleton).
    await page.waitForFunction(
      () => document.querySelector('.photo-card') || document.querySelector('.no-photos')
    );
    let cards = await TestHelpers.getPhotoCards(page);
    test.skip(cards.length === 0, 'No housekeeping candidates in dataset');
    expect(cards.length).toBeGreaterThan(0);
    const keptHash = await cards[0].getAttribute('data-photo-id');
    expect(keptHash).toBeTruthy();

    // WHEN: the user selects the first candidate and triggers batch keep
    await page.click('[data-action="select-mode"]');
    await page.locator(TestHelpers.selectors.photoCard(keptHash)).first().click();
    await expect(page.locator(selectionBar)).toContainText('1 selected');
    const keepResponse = TestHelpers.waitForApiCall(
      page,
      '/api/housekeeping/candidates/batch-remove'
    );
    await page.click('[data-action="batch-keep"]');
    await keepResponse;

    // THEN: the candidate card is dismissed without deleting the photo (SC-006)
    await expect(page.locator(TestHelpers.selectors.photoCard(keptHash))).toHaveCount(0);
    const dataManager = new TestDataManager();
    const allPhotos = await dataManager.fetchAllPhotos();
    expect(allPhotos.find((p) => p.hash_sha256 === keptHash)).toBeTruthy();

    // AND: the seed is restored for housekeeping.e2e.spec.js
    await TestDataManager.reseedHousekeepingCandidate();
  });

  test('collages batch accept and reject', async ({ page }) => {
    // GIVEN: at least two pending collages (seeded by global-setup)
    await TestHelpers.navigateToView(page, 'collages');
    await waitForCollagesOrEmpty(page);
    let cards = await TestHelpers.getPhotoCards(page);
    test.skip(cards.length < 2, 'Fewer than 2 pending collages in dataset');
    expect(cards.length).toBeGreaterThanOrEqual(2);

    // WHEN: all visible cards are selected and batch-accepted (no confirm)
    await page.click('[data-action="select-mode"]');
    await page.click('[data-action="batch-select-all"]');
    const acceptResponse = TestHelpers.waitForApiCall(page, '/api/collages/batch-accept');
    await page.click('[data-action="batch-accept"]');
    await acceptResponse;

    // THEN: every card is resolved and disappears from the pending list
    await expect(page.locator('.photo-card')).toHaveCount(0);
    await expect(page.locator(selectionBar)).toHaveCount(0); // selection auto-exited

    // AND: the seed is restored for collages.e2e.spec.js
    TestDataManager.reseedPendingCollages(2);
    await TestHelpers.goto(page, '/collages');
    await waitForCollagesOrEmpty(page);
    cards = await TestHelpers.getPhotoCards(page);
    expect(cards.length).toBeGreaterThanOrEqual(2);

    // WHEN: one card is selected and batch-rejected with confirmation
    const rejectHash = await cards[0].getAttribute('data-photo-id');
    await page.click('[data-action="select-mode"]');
    await page.locator(TestHelpers.selectors.photoCard(rejectHash)).first().click();
    await expect(page.locator(selectionBar)).toContainText('1 selected');
    const rejectResponse = TestHelpers.waitForApiCall(page, '/api/collages/batch-reject');
    await page.click('[data-action="batch-reject"]');
    // The confirmation is the app's own dialog, not window.confirm().
    await page.click('[data-testid="confirm-dialog-accept"]');
    await rejectResponse;

    // THEN: the rejected card is gone (FR-010 confirmation honored)
    await expect(page.locator(TestHelpers.selectors.photoCard(rejectHash))).toHaveCount(0);

    // AND: the seed is topped up again (one card remains from the last reseed)
    TestDataManager.reseedPendingCollages(2);
  });

  test('batch export downloads an archive', async ({ page }) => {
    // GIVEN: one JPEG card and the seeded video card (SC-004 mixed formats)
    const dataManager = new TestDataManager();
    const allPhotos = await dataManager.fetchAllPhotos();
    const videoHash = allPhotos.find((p) => p.filename === 'test_video.mp4')?.hash_sha256;
    const jpgHash = allPhotos
      .filter((p) => p.filename?.startsWith('cluster_'))
      .map((p) => p.hash_sha256)[0];
    expect(videoHash).toBeTruthy();
    expect(jpgHash).toBeTruthy();

    await page.click('[data-action="select-mode"]');
    await page.locator(TestHelpers.selectors.photoCard(jpgHash)).first().click();
    await expect(page.locator(selectionBar)).toContainText('1 selected');

    // The video sorts first (fresh creation time): scroll the grid container
    // until its card is loaded, then select it too.
    await page.waitForFunction(
      (hash) => {
        const container = document.querySelector('.main-content');
        if (container) container.scrollTop = container.scrollHeight;
        return !!document.querySelector(`[data-photo-id="${hash}"]`);
      },
      videoHash,
      { timeout: 30000 }
    );
    await page.locator(TestHelpers.selectors.photoCard(videoHash)).scrollIntoViewIfNeeded();
    await page.locator(TestHelpers.selectors.photoCard(videoHash)).click();
    await expect(page.locator(selectionBar)).toContainText('2 selected');

    // WHEN: the user exports the selection
    const downloadPromise = page.waitForEvent('download');
    await page.click('[data-action="batch-export"]');
    const download = await downloadPromise;

    // THEN: a ZIP archive is downloaded (SC-004)
    expect(download.suggestedFilename()).toMatch(/\.zip$/);
    const stream = await download.createReadStream();
    const chunks = [];
    for await (const chunk of stream) {
      chunks.push(chunk);
      if (chunks.length > 4) break;
    }
    const head = Buffer.concat(chunks);
    expect(head.length).toBeGreaterThan(0);
    expect(head.subarray(0, 4).toString('latin1')).toBe('PK\x03\x04');

    // Clean up: exit selection mode
    await page.keyboard.press('Escape');
    await expect(page.locator(selectionBar)).toHaveCount(0);
  });
});
