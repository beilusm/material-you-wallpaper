import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  createProfileArtwork,
  createExpressivePalette,
  updateProfile,
  replaceWallpaperBlock,
  replaceMonetBlock
} from '../../scripts/generate-profile.mjs';
import { PALETTES } from '../../src/constants/palettes.js';
import { ART_MODES } from '../../src/core/validation.js';
import { contrastRatio } from '../../src/core/color.js';
import { wallpaperFromHash } from '../../src/core/session.js';
import { generateSVGString } from '../../src/core/svg-exporter.js';

const template = '# Keep this heading\n<!-- WALLPAPER:START -->\nold\n<!-- WALLPAPER:END -->\nMy projects stay here.\n';
const fullTemplate = '<!-- WALLPAPER:START -->\nold hero\n<!-- WALLPAPER:END -->\n\n<!-- MONET:START -->\nold cards\n<!-- MONET:END -->\n';

test('generated art round-trips through the real share format and SVG exporter without a DOM', () => {
  const modes = new Set();
  for (let seed = 100000; modes.size < ART_MODES.length && seed < 100300; seed++) {
    const art = createProfileArtwork(seed);
    modes.add(art.state.artMode);
    const shared = wallpaperFromHash(new URL(art.shareURL).hash);
    assert.deepEqual(shared, art.state);
    assert.equal(generateSVGString(shared, shared.targetW, shared.targetH), art.wallpaper);
    for (const svg of [
      art.banner,
      art.bannerLight,
      ...Object.values(art.cards).flatMap(card => [card.dark, card.light]),
      art.toolkit.dark,
      art.toolkit.light
    ]) {
      assert.doesNotMatch(svg, /NaN|undefined|<script|<foreignObject|<image/);
    }
    assert.ok(art.banner.includes('Do something impossible.'));
    assert.ok(art.bannerLight.includes('Do something impossible.'));
  }
  assert.equal(modes.size, ART_MODES.length);
  assert.deepEqual(createProfileArtwork(42), createProfileArtwork(42));
  for (const seed of [0, -1, NaN, 1.1, 2147483647]) assert.throws(() => createProfileArtwork(seed));
});

test('expressive Monet palettes meet WCAG contrast across all preset palettes in light and dark modes', () => {
  for (const palette of PALETTES) {
    for (const isDark of [true, false]) {
      const theme = createExpressivePalette(palette.c1, palette.c2, isDark);
      assert.ok(contrastRatio(theme.onSurface, theme.surfaceContainer) >= 7);
      assert.ok(contrastRatio(theme.onSurfaceVariant, theme.surfaceContainer) >= 4.5);
      assert.ok(contrastRatio(theme.onSurfaceVariant, theme.surfaceContainerHigh) >= 4.5);
      assert.ok(contrastRatio(theme.onPrimary, theme.primary) >= 4.5);
      assert.ok(contrastRatio(theme.onPrimaryContainer, theme.primaryContainer) >= 4.5);
      assert.ok(contrastRatio(theme.onSecondaryContainer, theme.secondaryContainer) >= 4.5);
      assert.ok(contrastRatio(theme.onTertiaryContainer, theme.tertiaryContainer) >= 4.5);
    }
  }
});

test('refresh preserves manual text, rotates asset URLs, prunes only generated files and keeps matching links', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'wallpaper-profile-'));
  try {
    await writeFile(join(dir, 'README.md'), template);
    const first = await updateProfile(dir, { seed: 42, now: new Date('2026-11-07T00:00:00Z') });
    const assetDir = join(dir, 'assets/wallpaper');
    await writeFile(join(assetDir, 'keep.svg'), '<svg/>');
    const second = await updateProfile(dir, { seed: 20261107, now: new Date('2026-11-07T06:00:00Z') });
    const readme = await readFile(join(dir, 'README.md'), 'utf8');
    assert.notEqual(second.assetPath, first.assetPath);
    assert.ok(readme.startsWith('# Keep this heading\n'));
    assert.ok(readme.endsWith('\nMy projects stay here.\n'));
    assert.ok(readme.includes(second.shareURL) && readme.includes(second.assetPath) && readme.includes(second.lightAssetPath));
    assert.ok(!readme.includes(first.shareURL));
    assert.equal(await readFile(join(dir, second.assetPath), 'utf8'), second.banner);
    assert.equal(await readFile(join(dir, second.lightAssetPath), 'utf8'), second.bannerLight);
    const manifest = JSON.parse(await readFile(join(assetDir, 'current.json'), 'utf8'));
    assert.deepEqual(manifest.state, wallpaperFromHash(new URL(manifest.shareURL).hash));
    assert.equal(await readFile(join(assetDir, manifest.wallpaper), 'utf8'), second.wallpaper);
    assert.equal((await readdir(assetDir)).length, 5); // dark hero, light hero, raw wallpaper, manifest, manual file
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('full Monet showcase rotates project and toolkit cards in lockstep and prunes previous card hashes', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'wallpaper-monet-'));
  try {
    await writeFile(join(dir, 'README.md'), fullTemplate);
    await updateProfile(dir, { seed: 42, now: new Date('2026-11-28T00:00:00Z') });
    const second = await updateProfile(dir, { seed: 20261128, now: new Date('2026-11-28T06:00:00Z') });
    const readme = await readFile(join(dir, 'README.md'), 'utf8');
    const assetDir = join(dir, 'assets/wallpaper');
    const files = await readdir(assetDir);
    assert.ok(readme.includes('https://github.com/beilusm/material-you-wallpaper'));
    assert.ok(readme.includes('https://github.com/beilusm/RIDEN'));
    assert.ok(readme.includes('https://github.com/beilusm/relay-imagegen'));
    assert.ok(readme.includes(second.shareURL));
    // 2 hero + 1 raw wallpaper + 6 project cards + 2 toolkit cards + 1 manifest = 12 files
    assert.equal(files.length, 12);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('missing, reversed or duplicate markers fail before modifying the profile', async () => {
  for (const text of ['', '<!-- WALLPAPER:END --><!-- WALLPAPER:START -->',
    template + '<!-- WALLPAPER:START -->', template + '<!-- WALLPAPER:END -->']) {
    assert.throws(() => replaceWallpaperBlock(text, 'new'));
  }
  for (const text of ['', '<!-- MONET:END --><!-- MONET:START -->', '<!-- MONET:START -->']) {
    assert.throws(() => replaceMonetBlock(text, 'new'));
  }
  const dir = await mkdtemp(join(tmpdir(), 'wallpaper-profile-'));
  try {
    await writeFile(join(dir, 'README.md'), 'Manual README');
    await assert.rejects(updateProfile(dir, { seed: 42 }));
    assert.deepEqual(await readdir(dir), ['README.md']);
    assert.equal(await readFile(join(dir, 'README.md'), 'utf8'), 'Manual README');
  } finally { await rm(dir, { recursive: true, force: true }); }
});
