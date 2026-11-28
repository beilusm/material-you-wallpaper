import { test, expect } from './fixtures.js';
import { readFile } from 'node:fs/promises';

test('unchanged choices do not add undo steps and restored palettes stay selected', async ({ page }) => {
  await page.goto('/');
  await page.locator('[data-mode="waves"]').click();
  await page.locator('[data-id="sage"]').click();
  await expect(page.locator('#undoBtn')).toBeDisabled();
  await page.locator('[data-id="lavender"]').click();
  await page.locator('#undoBtn').click();
  await expect(page.locator('[data-id="sage"]')).toHaveClass(/active/);
  await expect(page.locator('[data-id="lavender"]')).not.toHaveClass(/active/);
  await page.locator('[data-id="sage"]').click();
  await expect(page.locator('#redoBtn')).toBeEnabled();
  await page.locator('#redoBtn').click();
  await expect(page.locator('#color1Input')).toHaveValue('#c5c4e8');
});

test('download captures its artwork and ignores overlapping export requests', async ({ page }) => {
  await page.goto('/');
  await page.locator('[data-w="1920"]').click();
  await page.evaluate(() => {
    window.Worker = undefined; // Delay the fallback encoder to test immutable snapshots.
    const original = HTMLCanvasElement.prototype.toBlob;
    HTMLCanvasElement.prototype.toBlob = function(callback, type) {
      return original.call(this, blob => setTimeout(() => callback(blob), 500), type);
    };
  });
  const downloading = page.waitForEvent('download');
  await page.locator('#downloadPngBtn').click();
  await expect(page.locator('#downloadSvgBtn')).toBeDisabled();
  await page.locator('[data-mode="pebbles"]').click();
  const download = await downloading;
  expect(download.suggestedFilename()).toBe('material_you_waves_1920x1080_42.png');
  await expect(page.locator('#downloadPngBtn')).toBeEnabled();
});

test('failed export shows an error and restores buttons', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => { window.Worker = undefined; HTMLCanvasElement.prototype.toBlob = callback => callback(null); });
  await page.locator('#downloadPngBtn').click();
  await expect(page.locator('#toast')).toContainText('PNG 编码失败');
  await expect(page.locator('#downloadPngBtn')).toBeEnabled();
});

test('Space on a focused art button activates it instead of randomizing', async ({ page }) => {
  await page.goto('/');
  await page.locator('[data-mode="pebbles"]').focus();
  await page.keyboard.press('Space');
  await expect(page.locator('[data-mode="pebbles"]')).toHaveClass(/active/);
  await page.keyboard.press('Control+z');
  await expect(page.locator('[data-mode="waves"]')).toHaveClass(/active/);
});

test('image copy sends a PNG at the selected dimensions to the native clipboard', async ({ page, context, browserName }) => {
  if (browserName === 'chromium') await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('/');
  if (browserName !== 'chromium') {
    // These Linux headless browsers cannot read back OS image clipboard data. Keep their native write
    // and inspect the actual ClipboardItem sent to that API, without bypassing permissions.
    await page.evaluate(() => {
      const write = navigator.clipboard.write.bind(navigator.clipboard);
      navigator.clipboard.write = items => { window.lastWrittenClipboardItem = items[0]; return write(items); };
    });
  }
  await page.locator('#outputWidthInput').fill('640');
  await page.locator('#outputHeightInput').fill('480');
  await page.locator('#customResolutionForm button[type=submit]').click();
  await page.locator('#copyClipboardBtn').click();
  await expect(page.locator('#toast')).toContainText('已成功复制');
  const dimensions = await page.evaluate(async browserName => {
    const item = browserName !== 'chromium' ? window.lastWrittenClipboardItem : (await navigator.clipboard.read())[0];
    const blob = await item.getType('image/png');
    const bitmap = await createImageBitmap(blob);
    const size = { width: bitmap.width, height: bitmap.height };
    bitmap.close(); return size;
  }, browserName);
  expect(dimensions).toEqual({ width: 640, height: 480 });
});

test('mobileRatioBtn swaps dimensions without overwriting custom resolution', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.locator('#mobileSettingsBtn').click();
  await page.locator('#outputWidthInput').fill('3840');
  await page.locator('#outputHeightInput').fill('2160');
  await page.locator('#customResolutionForm button[type=submit]').click();
  await page.locator('#closePanelBtn').click();
  await page.locator('#mobileRatioBtn').click();
  await page.locator('#mobileSettingsBtn').click();
  await expect(page.locator('#outputWidthInput')).toHaveValue('2160');
  await expect(page.locator('#outputHeightInput')).toHaveValue('3840');
  await page.locator('#closePanelBtn').click();
  await page.locator('#mobileRatioBtn').click();
  await page.locator('#mobileSettingsBtn').click();
  await expect(page.locator('#outputWidthInput')).toHaveValue('3840');
  await expect(page.locator('#outputHeightInput')).toHaveValue('2160');

  // Square resolution toggles to mobile portrait
  await page.locator('#outputWidthInput').fill('2048');
  await page.locator('#outputHeightInput').fill('2048');
  await page.locator('#customResolutionForm button[type=submit]').click();
  await page.locator('#closePanelBtn').click();
  await page.locator('#mobileRatioBtn').click();
  await page.locator('#mobileSettingsBtn').click();
  await expect(page.locator('#outputWidthInput')).toHaveValue('1080');
  await expect(page.locator('#outputHeightInput')).toHaveValue('2400');
});

test('downloadWebpBtn downloads a valid webp file', async ({ page }) => {
  await page.goto('/');
  await page.locator('#outputWidthInput').fill('320');
  await page.locator('#outputHeightInput').fill('240');
  await page.locator('#customResolutionForm button[type=submit]').click();
  const downloading = page.waitForEvent('download');
  await page.locator('#downloadWebpBtn').click();
  const download = await downloading;
  expect(download.suggestedFilename()).toMatch(/\.webp$/);
  const buffer = await readFile(await download.path());
  expect(buffer.subarray(0, 4).toString('ascii')).toBe('RIFF');
  expect(buffer.subarray(8, 12).toString('ascii')).toBe('WEBP');
});

test('invertColorsBtn inverts wallpaper colors', async ({ page }) => {
  await page.goto('/');
  const initialC1 = await page.locator('#color1Input').inputValue();
  await page.locator('#invertColorsBtn').click();
  const invertedC1 = await page.locator('#color1Input').inputValue();
  expect(invertedC1).not.toBe(initialC1);
  // Undo restores original color
  await page.locator('#undoBtn').click();
  expect(await page.locator('#color1Input').inputValue()).toBe(initialC1);
  // Redo reapplies inverted color
  await page.locator('#redoBtn').click();
  expect(await page.locator('#color1Input').inputValue()).toBe(invertedC1);

  await page.keyboard.press('i');
  await expect(page.locator('#toast')).toContainText('已反转壁纸明暗色调');

  // Shift + themeToggleBtn inverts wallpaper colors as well
  const beforeShift = await page.locator('#color1Input').inputValue();
  await page.locator('#themeToggleBtn').click({ modifiers: ['Shift'] });
  const afterShift = await page.locator('#color1Input').inputValue();
  expect(afterShift).not.toBe(beforeShift);
});

test('copyLinuxConfigBtn copies Hyprland swww config to clipboard', async ({ page, context, browserName }) => {
  if (browserName === 'chromium') await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('/');
  await page.evaluate(() => {
    window.copiedText = null;
    const orig = navigator.clipboard.writeText.bind(navigator.clipboard);
    navigator.clipboard.writeText = text => { window.copiedText = text; return orig(text); };
  });
  await page.locator('#copyLinuxConfigBtn').click();
  await expect(page.locator('#toast')).toContainText('已复制 Hyprland / swww');
  const text = await page.evaluate(() => window.copiedText);
  expect(text).toContain('swww img');
  expect(text).toContain('hyprland.conf');
});

test('new expressive styles, surprise remix, seed steppers, double-click reset and canvas randomize work intuitively', async ({ page }) => {
  await page.goto('/');
  for (const [mode, expectedLabel] of [
    ['bento', '色块数量'],
    ['ribbons', '丝带数量'],
    ['prisms', '折纸层数'],
    ['arches', '拱门层数']
  ]) {
    await page.locator(`[data-mode="${mode}"]`).click();
    await expect(page.locator(`[data-mode="${mode}"]`)).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#bandCountLabel')).toHaveText(expectedLabel);
  }

  // Seed stepper increments & decrements cleanly
  await expect(page.locator('#seedInput')).toHaveValue('42');
  await page.locator('#nextSeedBtn').click();
  await expect(page.locator('#seedInput')).toHaveValue('43');
  await page.locator('#prevSeedBtn').click();
  await expect(page.locator('#seedInput')).toHaveValue('42');

  // Double-click slider resets to default
  await page.locator('#curvSlider').evaluate(el => {
    el.value = '80';
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await expect(page.locator('#curvVal')).toHaveText('80%');
  await page.locator('#curvLabel').dblclick();
  await expect(page.locator('#curvVal')).toHaveText('42%');

  // Surprise remix switches style and can be undone
  const beforeMode = await page.locator('.m3-segmented-btn.active').getAttribute('data-mode');
  await page.locator('#surpriseBtn').click();
  const afterMode = await page.locator('.m3-segmented-btn.active').getAttribute('data-mode');
  expect(afterMode).not.toBe(beforeMode);
  await page.locator('#undoBtn').click();
  await expect(page.locator(`[data-mode="${beforeMode}"]`)).toHaveClass(/active/);

  // Double-clicking the canvas randomizes the seed
  const seedBeforeDblClick = await page.locator('#seedInput').inputValue();
  await page.locator('#wallpaperCanvas').dblclick();
  await expect(page.locator('#seedInput')).not.toHaveValue(seedBeforeDblClick);
});
