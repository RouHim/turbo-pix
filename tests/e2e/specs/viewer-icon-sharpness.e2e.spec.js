import { test, expect } from '@playwright/test';

/**
 * Action-bar icon sharpness at device scale factor 1.
 *
 * Feather icons are drawn on a 24px grid with stroke-width 2. Rendered at the
 * 18px size ViewerControls uses, that yields 1.5px strokes, which antialias
 * across two pixel rows on dsf1 displays and read as blurry (text stays sharp
 * through font hinting, so only the icons look soft). The bar must render an
 * effective stroke width of ~2px instead.
 *
 * Three regressions are pinned here, all invisible to DOM geometry alone:
 * - W_eff sums the per-row stroke coverage of the minus icon's horizontal
 *   line, relative to the button background and the resolved icon color. It is
 *   subpixel-alignment independent. Calibrated on dsf1: 1.5px strokes measure
 *   ~1.5, 2px strokes measure ~1.95; the threshold sits at 1.75.
 * - A bar centered with translateX(-50%) at an odd width lands on x.5 at dsf1,
 *   smearing every vertical stroke across three pixel columns. The plus icon's
 *   vertical line must therefore concentrate its ink in two columns (>= 0.9).
 * - Light theme: the 45% veil over white glass leaves white icons at ~2.9:1
 *   contrast; the bar must hold >= 4:1 (WCAG non-text minimum is 3:1).
 *
 * Read-only: opens one photo viewer and presses Escape. Runs against any
 * healthy server that has at least one photo.
 */
test.use({
  viewport: { width: 1280, height: 800 },
  deviceScaleFactor: 1,
  colorScheme: 'light',
});

async function measureMinusStrokeWidth(page) {
  const box = await page.locator('.viewer-controls .zoom-out').boundingBox();
  const screenshot = await page.screenshot({ clip: box });
  return page.evaluate(async (b64) => {
    const img = new Image();
    img.src = 'data:image/png;base64,' + b64;
    await img.decode();
    const canvas = document.createElement('canvas');
    canvas.width = img.width;
    canvas.height = img.height;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(img, 0, 0);
    const { data, width, height } = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const lum = (x, y) => {
      const i = (y * width + x) * 4;
      return 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
    };

    // Resolve the icon color (currentColor of the injected svg) via a 1x1 probe.
    const svg = document.querySelector('.viewer-controls .zoom-out svg');
    const probe = document.createElement('canvas');
    probe.width = 1;
    probe.height = 1;
    const pctx = probe.getContext('2d');
    pctx.fillStyle = getComputedStyle(svg).color;
    pctx.fillRect(0, 0, 1, 1);
    const [r, g, b] = pctx.getImageData(0, 0, 1, 1).data;
    const iconLum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    const toLinear = (c) => {
      c /= 255;
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    };
    const wcagLum = (x, y) => {
      const i = (y * width + x) * 4;
      return (
        0.2126 * toLinear(data[i]) + 0.7152 * toLinear(data[i + 1]) + 0.0722 * toLinear(data[i + 2])
      );
    };
    const iconWcagLum = 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);

    // Button background: median of interior pixels away from the stroke band.
    const cy = height / 2;
    const cx = width / 2;
    const samples = [];
    const wcagSamples = [];
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        if (Math.hypot(y - cy, x - cx) < 0.42 * width && Math.abs(y - cy) > 0.22 * height) {
          samples.push(lum(x, y));
          wcagSamples.push(wcagLum(x, y));
        }
      }
    }
    samples.sort((a, b) => a - b);
    wcagSamples.sort((a, b) => a - b);
    const bg = samples[Math.floor(samples.length / 2)];
    const bgWcagLum = wcagSamples[Math.floor(wcagSamples.length / 2)];
    const contrast =
      (Math.max(bgWcagLum, iconWcagLum) + 0.05) / (Math.min(bgWcagLum, iconWcagLum) + 0.05);

    // Effective stroke width: coverage summed over the rows around the line,
    // averaged over the central columns (safely on the minus line, away from
    // its rounded caps).
    const x0 = Math.floor(width * 0.4);
    const x1 = Math.ceil(width * 0.6);
    let wEff = 0;
    for (let y = 0; y < height; y++) {
      if (Math.abs(y - cy) > 0.25 * height) continue;
      let sum = 0;
      for (let x = x0; x < x1; x++) sum += lum(x, y);
      const rowLum = sum / (x1 - x0);
      wEff += Math.min(1, Math.max(0, (rowLum - bg) / (iconLum - bg)));
    }
    return { wEff, bg, iconLum, contrast };
  }, screenshot.toString('base64'));
}

async function measurePlusVerticalSharpness(page) {
  const box = await page.locator('.viewer-controls .zoom-in').boundingBox();
  const screenshot = await page.screenshot({ clip: box });
  return page.evaluate(async (b64) => {
    const img = new Image();
    img.src = 'data:image/png;base64,' + b64;
    await img.decode();
    const canvas = document.createElement('canvas');
    canvas.width = img.width;
    canvas.height = img.height;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(img, 0, 0);
    const { data, width, height } = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const toLinear = (c) => {
      c /= 255;
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    };
    const lum = (x, y) => {
      const i = (y * width + x) * 4;
      return (
        0.2126 * toLinear(data[i]) + 0.7152 * toLinear(data[i + 1]) + 0.0722 * toLinear(data[i + 2])
      );
    };

    // Resolve the icon color (currentColor of the injected svg) via a 1x1 probe.
    const svg = document.querySelector('.viewer-controls .zoom-in svg');
    const probe = document.createElement('canvas');
    probe.width = 1;
    probe.height = 1;
    const pctx = probe.getContext('2d');
    pctx.fillStyle = getComputedStyle(svg).color;
    pctx.fillRect(0, 0, 1, 1);
    const [r, g, b] = pctx.getImageData(0, 0, 1, 1).data;
    const iconLum = 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);

    // Sample rows strictly on the plus icon's vertical bar: clear of the
    // horizontal crossbar and of the rounded caps.
    const cx = width / 2;
    const cy = height / 2;
    const rows = [-4, -3, -2, 2, 3, 4].map((d) => cy + d);
    let ink = 0;
    const cols = [];
    for (let x = cx - 5; x <= cx + 5; x++) {
      let sum = 0;
      for (const y of rows) {
        const bg = lum(cx - 8, y);
        sum += Math.min(1, Math.max(0, (lum(x, y) - bg) / (iconLum - bg)));
      }
      const cov = sum / rows.length;
      cols.push(cov);
      ink += cov;
    }
    const top2 = [...cols]
      .sort((a, b) => b - a)
      .slice(0, 2)
      .reduce((a, b) => a + b, 0);
    return { ink, top2Fraction: top2 / ink };
  }, screenshot.toString('base64'));
}

test('viewer action bar icons render crisp strokes at dsf1', async ({ page }) => {
  // GIVEN: a loaded gallery with at least one photo
  await page.goto('/');
  await page.waitForSelector('.photo-card', { timeout: 15000 }).catch(() => {});
  const cards = page.locator('.photo-card');
  const count = await cards.count();
  if (count === 0) test.skip(true, 'no photos available');

  // WHEN: the first photo (not video) card is opened in the viewer
  let opened = false;
  for (let i = 0; i < Math.min(count, 10); i++) {
    const card = cards.nth(i);
    if ((await card.locator('.video-play-icon').count()) > 0) continue;
    await card.click();
    opened = true;
    break;
  }
  if (!opened) test.skip(true, 'no non-video photo card available');
  await page.waitForSelector('#photo-viewer.active');
  await page.waitForSelector('.viewer-controls .zoom-out svg');
  // Wait out the viewer fade-in so the measurement sees final pixels.
  await page.waitForFunction(
    () => getComputedStyle(document.querySelector('#photo-viewer')).opacity === '1'
  );

  // THEN: the minus icon's stroke measures ~2 device px, not the blurry 1.5px
  const { wEff, bg, iconLum, contrast } = await measureMinusStrokeWidth(page);
  expect(iconLum - bg).toBeGreaterThan(30);
  expect(wEff).toBeGreaterThanOrEqual(1.75);
  // Light-mode veil/glass contrast keeps the white icons legible.
  expect(contrast).toBeGreaterThanOrEqual(4);

  // AND: the plus icon's vertical stroke stays on two pixel columns (no x.5 shift)
  const { ink, top2Fraction } = await measurePlusVerticalSharpness(page);
  expect(ink).toBeGreaterThanOrEqual(1.75);
  expect(top2Fraction).toBeGreaterThanOrEqual(0.9);

  await page.keyboard.press('Escape');
});
