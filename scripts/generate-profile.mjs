import { randomInt, createHash } from 'node:crypto';
import { readFile, writeFile, mkdir, readdir, unlink } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { createRNG } from '../src/core/geometry.js';
import { createDefaultState, snapshotWallpaper } from '../src/core/state.js';
import { ART_MODES, MAX_SEED } from '../src/core/validation.js';
import { PALETTES } from '../src/constants/palettes.js';
import { createWallpaperScene } from '../src/core/scene.js';
import { pathToSVG } from '../src/core/path.js';
import { generateSVGString } from '../src/core/svg-exporter.js';
import { createShareURL } from '../src/core/session.js';
import { hexToRgb, rgbToHsl, hslToHex, contrastRatio, mixHex } from '../src/core/color.js';

const START = '<!-- WALLPAPER:START -->';
const END = '<!-- WALLPAPER:END -->';
const MONET_START = '<!-- MONET:START -->';
const MONET_END = '<!-- MONET:END -->';
const SITE = 'https://beilusm.github.io/material-you-wallpaper/';
const FONT_SANS = "'Google Sans', 'Plus Jakarta Sans', 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Noto Sans', Helvetica, Arial, sans-serif";
const FONT_MONO = "'JetBrains Mono', 'SFMono-Regular', Consolas, 'Liberation Mono', Menlo, monospace";

const MODE_NAMES = {
  waves: 'Minimal Waves', pebbles: 'Organic Pebbles', topography: 'Paper Topography',
  arcs: 'Sunrise Arcs', bloom: 'Layered Bloom', hills: 'Distant Hills',
  bento: 'Expressive Bento', ribbons: 'Silk Ribbons', prisms: 'Origami Prisms',
  arches: 'Portal Arches'
};
const PALETTE_NAMES = {
  sage: 'Sage', matcha: 'Matcha', lavender: 'Lavender', glacier: 'Glacier Blue',
  apricot: 'Warm Apricot', sakura: 'Sakura Pink', mist: 'Golden Mist', clay: 'Clay',
  terracotta: 'Terracotta', berry: 'Berry Crush', amber: 'Warm Amber',
  pine: 'Pine Forest', ocean: 'Deep Ocean', twilight: 'Starlight Dusk',
  dark: 'Midnight Green', slate: 'Slate'
};

const PROJECTS = [
  {
    key: 'wallpaper',
    title: 'Material You Wallpaper',
    badge: 'LIVE STUDIO',
    badgeTone: 'tertiary',
    iconTone: 'primary',
    shape: 'cookie',
    summary: 'Generative wallpaper studio with 10 procedural styles, Oklab color science & worker exports.',
    tags: ['JavaScript', 'Oklab & Monet M3', 'OffscreenCanvas', 'SVG · WebP · PNG'],
    cta: 'Explore ↗',
    url: 'https://github.com/beilusm/material-you-wallpaper',
    corners: [28, 28, 10, 10]
  },
  {
    key: 'riden',
    title: 'RIDEN',
    badge: 'MULTIPLATFORM',
    badgeTone: 'secondary',
    iconTone: 'secondary',
    shape: 'clover',
    summary: 'Compose Multiplatform bench power supply console with 150 ms Modbus telemetry & live waveforms.',
    tags: ['Kotlin', 'Compose Multiplatform', 'Modbus RTU / USB', 'Linux · Windows · Android'],
    cta: 'Explore ↗',
    url: 'https://github.com/beilusm/RIDEN',
    corners: [10, 10, 10, 10]
  },
  {
    key: 'imagegen',
    title: 'Relay ImageGen',
    badge: 'CLI & AGENT SKILL',
    badgeTone: 'primary',
    iconTone: 'tertiary',
    shape: 'sunny',
    summary: 'Session-tracked AI image generation, mask & markup-guided editing, and iterative cover workflows.',
    tags: ['Python', 'Agent Skill', 'Mask & Markup Edit', 'SVG · GIF · Cover'],
    cta: 'Explore ↗',
    url: 'https://github.com/beilusm/relay-imagegen',
    corners: [10, 10, 28, 28]
  }
];

const TOOLKIT_PILLS = [
  { label: 'Kotlin · Compose', tone: 'primary', radius: 20 },
  { label: 'JavaScript · Web', tone: 'secondary', radius: 12 },
  { label: 'Python · Agents', tone: 'tertiary', radius: 20 },
  { label: 'STM32 · ESP32', tone: 'neutral', radius: 12 },
  { label: 'Linux', tone: 'primary', radius: 20 }
];

const GENERATED_ASSET_RE = /^(?:banner(?:-light)?|wallpaper|work-(?:wallpaper|riden|imagegen)-(?:light|dark)|toolkit-(?:light|dark))-[a-f0-9]{16}\.svg$/;

const fmt = n => Number(n.toFixed(2));
const esc = text => String(text)
  .replaceAll('&', '&amp;')
  .replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;')
  .replaceAll('"', '&quot;');

function measureSansWidth(text, fontSize, letterSpacing = 0) {
  let units = 0;
  for (const ch of text) {
    if ('ilIj1|.,:;!\' '.includes(ch)) units += 0.30;
    else if ('ftrJ()[]/-·'.includes(ch)) units += 0.42;
    else if ('mwMW@#%&'.includes(ch)) units += 0.86;
    else if (ch >= 'A' && ch <= 'Z') units += 0.68;
    else units += 0.56;
  }
  return Math.round(units * fontSize + Math.max(0, text.length - 1) * letterSpacing);
}

function ensureContrast(colorHsl, backgrounds, preferLighter, minimum = 4.6) {
  const passes = l => backgrounds.every(bg => contrastRatio(hslToHex(colorHsl.h, colorHsl.s, l), bg) >= minimum);
  if (passes(colorHsl.l)) return hslToHex(colorHsl.h, colorHsl.s, colorHsl.l);
  let good = preferLighter ? 100 : 0;
  let bad = colorHsl.l;
  for (let i = 0; i < 18; i++) {
    const mid = (good + bad) / 2;
    if (passes(mid)) good = mid; else bad = mid;
  }
  const adjusted = (preferLighter ? Math.ceil(good * 100) : Math.floor(good * 100)) / 100;
  return hslToHex(colorHsl.h, colorHsl.s, adjusted);
}

/** Derive an M3 Expressive hex palette (with shifted tertiary accent) from wallpaper colors. */
export function createExpressivePalette(color1, color2, isDark = true) {
  const c1 = rgbToHsl(...Object.values(hexToRgb(color1)));
  const c2 = rgbToHsl(...Object.values(hexToRgb(color2)));
  const seed = c1.s >= c2.s ? c1 : c2;
  const h = seed.h;
  const sH = (h + 14) % 360;
  const tH = (h + 52) % 360;
  const pS = Math.round(Math.min(74, Math.max(46, seed.s * 1.3)));
  const sS = Math.round(Math.min(44, Math.max(28, pS * 0.58)));
  const tS = Math.round(Math.min(70, Math.max(46, pS * 0.94)));
  const nS = Math.round(Math.min(24, Math.max(12, seed.s * 0.4)));

  const surfaceContainerLow = hslToHex(h, isDark ? Math.min(18, nS) : Math.min(26, nS + 6), isDark ? 12.2 : 95.4);
  const surfaceContainer = hslToHex(h, isDark ? Math.min(20, nS + 2) : Math.min(28, nS + 8), isDark ? 15.8 : 92.2);
  const surfaceContainerHigh = hslToHex(h, isDark ? Math.min(22, nS + 4) : Math.min(30, nS + 10), isDark ? 20.8 : 88.0);
  const primaryContainer = hslToHex(h, isDark ? pS : Math.min(76, pS + 6), isDark ? 27.5 : 85.0);
  const secondaryContainer = hslToHex(sH, sS, isDark ? 24.5 : 88.2);
  const tertiaryContainer = hslToHex(tH, tS, isDark ? 28.0 : 85.5);

  const primary = ensureContrast(
    { h, s: isDark ? Math.min(82, pS + 10) : pS, l: isDark ? 78 : 35 },
    [surfaceContainer, surfaceContainerHigh],
    isDark,
    4.6
  );
  const onPrimary = ensureContrast(
    { h, s: pS, l: isDark ? 13 : 99 },
    [primary],
    !isDark,
    4.8
  );

  return {
    scheme: isDark ? 'dark' : 'light',
    surfaceContainerLow,
    surfaceContainer,
    surfaceContainerHigh,
    primary,
    onPrimary,
    primaryContainer,
    onPrimaryContainer: ensureContrast({ h, s: Math.min(82, pS + 12), l: isDark ? 91 : 16 }, [primaryContainer], isDark, 5.2),
    secondaryContainer,
    onSecondaryContainer: ensureContrast({ h: sH, s: sS + 10, l: isDark ? 90 : 17 }, [secondaryContainer], isDark, 5.2),
    tertiaryContainer,
    onTertiaryContainer: ensureContrast({ h: tH, s: Math.min(82, tS + 12), l: isDark ? 91 : 16 }, [tertiaryContainer], isDark, 5.2),
    onSurface: ensureContrast({ h, s: 16, l: isDark ? 93 : 12 }, [surfaceContainerLow, surfaceContainer, surfaceContainerHigh], isDark, 7.2),
    onSurfaceVariant: ensureContrast({ h, s: 15, l: isDark ? 75 : 33 }, [surfaceContainerLow, surfaceContainer, surfaceContainerHigh], isDark, 4.6),
    outlineVariant: hslToHex(h, 18, isDark ? 29 : 76)
  };
}

function roundedRectPath(x, y, w, h, radii) {
  const [tl, tr, br, bl] = (typeof radii === 'number' ? [radii, radii, radii, radii] : radii)
    .map(r => Math.max(0, Math.min(r, w / 2, h / 2)));
  return [
    `M${fmt(x + tl)} ${fmt(y)}`,
    `H${fmt(x + w - tr)}`,
    tr ? `A${fmt(tr)} ${fmt(tr)} 0 0 1 ${fmt(x + w)} ${fmt(y + tr)}` : '',
    `V${fmt(y + h - br)}`,
    br ? `A${fmt(br)} ${fmt(br)} 0 0 1 ${fmt(x + w - br)} ${fmt(y + h)}` : '',
    `H${fmt(x + bl)}`,
    bl ? `A${fmt(bl)} ${fmt(bl)} 0 0 1 ${fmt(x)} ${fmt(y + h - bl)}` : '',
    `V${fmt(y + tl)}`,
    tl ? `A${fmt(tl)} ${fmt(tl)} 0 0 1 ${fmt(x + tl)} ${fmt(y)}` : '',
    'Z'
  ].filter(Boolean).join('');
}

function scallopPath(cx, cy, rOuter, rInner, lobes = 12, rotationDeg = 0) {
  const total = Math.max(32, lobes * 6);
  const rot = (rotationDeg * Math.PI) / 180;
  const mid = (rOuter + rInner) / 2;
  const amp = (rOuter - rInner) / 2;
  const pts = Array.from({ length: total }, (_, i) => {
    const theta = (i / total) * Math.PI * 2;
    const r = mid + amp * Math.cos(lobes * theta);
    return { x: cx + r * Math.cos(theta + rot), y: cy + r * Math.sin(theta + rot) };
  });
  const segs = [`M${fmt(pts[0].x)} ${fmt(pts[0].y)}`];
  for (let i = 0; i < total; i++) {
    const p0 = pts[(i - 1 + total) % total];
    const p1 = pts[i];
    const p2 = pts[(i + 1) % total];
    const p3 = pts[(i + 2) % total];
    const c1x = p1.x + (p2.x - p0.x) / 6;
    const c1y = p1.y + (p2.y - p0.y) / 6;
    const c2x = p2.x - (p3.x - p1.x) / 6;
    const c2y = p2.y - (p3.y - p1.y) / 6;
    segs.push(`C${fmt(c1x)} ${fmt(c1y)},${fmt(c2x)} ${fmt(c2y)},${fmt(p2.x)} ${fmt(p2.y)}`);
  }
  segs.push('Z');
  return segs.join('');
}

function sparklePath(cx, cy, rOuter, rInner = rOuter * 0.28) {
  const pts = [];
  for (let i = 0; i < 8; i++) {
    const angle = (i * Math.PI) / 4 - Math.PI / 2;
    const r = i % 2 === 0 ? rOuter : rInner;
    pts.push({ x: cx + r * Math.cos(angle), y: cy + r * Math.sin(angle) });
  }
  return `M${fmt(pts[0].x)} ${fmt(pts[0].y)}` + pts.map((p, i) => {
    const next = pts[(i + 1) % 8];
    return i % 2 === 0
      ? `Q${fmt((p.x + next.x) * 0.5)} ${fmt((p.y + next.y) * 0.5)} ${fmt(next.x)} ${fmt(next.y)}`
      : `L${fmt(next.x)} ${fmt(next.y)}`;
  }).join('') + 'Z';
}

function toneColors(theme, tone) {
  if (tone === 'primary') return { bg: theme.primaryContainer, fg: theme.onPrimaryContainer };
  if (tone === 'secondary') return { bg: theme.secondaryContainer, fg: theme.onSecondaryContainer };
  if (tone === 'tertiary') return { bg: theme.tertiaryContainer, fg: theme.onTertiaryContainer };
  return { bg: theme.surfaceContainerHigh, fg: theme.onSurface };
}

function renderEmbeddedWallpaper(state, x, y, width, height, prefix) {
  const scene = createWallpaperScene(state, width, height);
  const defs = [];
  const elements = [];
  const f4 = n => Number(n.toFixed(4));
  const fillAttr = (fill, id) => {
    if (typeof fill === 'string') return fill;
    defs.push(`<linearGradient id="${prefix}-${id}" gradientUnits="userSpaceOnUse" x1="${f4(fill.x1)}" y1="${f4(fill.y1)}" x2="${f4(fill.x2)}" y2="${f4(fill.y2)}"><stop offset="0" stop-color="${fill.colorA}"/><stop offset="1" stop-color="${fill.colorB}"/></linearGradient>`);
    return `url(#${prefix}-${id})`;
  };
  elements.push(`<rect width="${width}" height="${height}" fill="${fillAttr(scene.background, 'bg')}"/>`);
  scene.layers.forEach((layer, index) => {
    let filter = '';
    if (layer.shadow) {
      const { color, opacity, blur, x: sx, y: sy } = layer.shadow;
      const margin = Math.ceil(blur * 3 + Math.max(Math.abs(sx), Math.abs(sy)));
      defs.push(`<filter id="${prefix}-sh-${index}" filterUnits="userSpaceOnUse" x="${-margin}" y="${-margin}" width="${width + margin * 2}" height="${height + margin * 2}" color-interpolation-filters="sRGB"><feDropShadow dx="${f4(sx)}" dy="${f4(sy)}" stdDeviation="${f4(blur / 2)}" flood-color="${color}" flood-opacity="${opacity}"/></filter>`);
      filter = ` filter="url(#${prefix}-sh-${index})"`;
    }
    elements.push(`<path d="${pathToSVG(layer.path)}" fill="${fillAttr(layer.fill, `gr-${index}`)}"${filter}/>`);
  });
  return {
    defs: defs.join('\n'),
    body: `<g transform="translate(${x} ${y})" style="isolation:isolate">${elements.join('\n')}</g>`
  };
}

function renderHeroBanner(state, mode, paletteName, theme) {
  const W = 1200, H = 480;
  const artX = 566, artY = 0, artW = 634, artH = 480;
  const artCorners = [12, 32, 32, 12];
  const embedded = renderEmbeddedWallpaper(state, artX, artY, artW, artH, `art-${theme.scheme}`);
  const idCardPath = roundedRectPath(0, 0, 556, 332, [32, 12, 12, 12]);
  const metaTilePath = roundedRectPath(0, 342, 376, 138, [12, 12, 12, 32]);
  const ctaTilePath = roundedRectPath(386, 342, 170, 138, [12, 12, 12, 12]);
  const artClipPath = roundedRectPath(artX, artY, artW, artH, artCorners);
  const artRimPath = roundedRectPath(artX + 0.75, artY + 0.75, artW - 1.5, artH - 1.5, [11.5, 31.25, 31.25, 11.5]);
  const isDark = theme.scheme === 'dark';
  const seedChipBg = mixHex(theme.secondaryContainer, isDark ? '#000000' : '#ffffff', isDark ? 0.28 : 0.64);

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
<title>beilusm — Do something impossible.</title>
<desc>Material 3 Expressive generative profile hero (${esc(mode)} / ${esc(paletteName)}). Click to edit in Studio.</desc>
<defs>
<clipPath id="id-clip-${theme.scheme}"><path d="${idCardPath}"/></clipPath>
<clipPath id="art-clip-${theme.scheme}"><path d="${artClipPath}"/></clipPath>
${embedded.defs}
</defs>
<g font-family="${FONT_SANS}">
  <path d="${idCardPath}" fill="${theme.surfaceContainer}"/>
  <g clip-path="url(#id-clip-${theme.scheme})">
    <rect x="430" y="-26" width="172" height="92" rx="46" transform="rotate(-24 516 20)" fill="${theme.tertiaryContainer}" fill-opacity="${isDark ? '0.42' : '0.58'}"/>
    <path d="${scallopPath(512, 92, 68, 55, 12, 14)}" fill="${theme.primaryContainer}" fill-opacity="${isDark ? '0.46' : '0.62'}"/>
  </g>
  <path d="${idCardPath}" fill="none" stroke="${theme.outlineVariant}" stroke-width="1" stroke-opacity="0.35"/>

  <path d="${scallopPath(48, 46, 17.5, 13.5, 12, 0)}" fill="${theme.tertiaryContainer}"/>
  <path d="${sparklePath(48, 46, 7.5, 2.2)}" fill="${theme.onTertiaryContainer}"/>
  <rect x="74" y="29" width="252" height="34" rx="17" fill="${theme.surfaceContainerHigh}"/>
  <text x="200" y="50.5" text-anchor="middle" font-size="12" font-weight="700" letter-spacing="1.5" fill="${theme.onSurfaceVariant}">MATERIAL 3 · LIVE 6H</text>

  <text x="34" y="142" font-size="78" font-weight="800" letter-spacing="-3.2" fill="${theme.onSurface}">beilusm</text>

  <rect x="32" y="166" width="352" height="44" rx="22" fill="${theme.primaryContainer}"/>
  <path d="${scallopPath(56, 188, 10.5, 6.2, 4, 45)}" fill="${theme.primary}"/>
  <text x="75" y="195" font-size="20" font-weight="700" letter-spacing="-0.3" fill="${theme.onPrimaryContainer}">Do something impossible.</text>

  <text x="36" y="254" font-size="17.5" font-weight="500" fill="${theme.onSurfaceVariant}">Crafting tactile multiplatform apps, generative</text>
  <text x="36" y="282" font-size="17.5" font-weight="500" fill="${theme.onSurfaceVariant}">graphics, and AI-native tools from protocol to pixel.</text>

  <path d="${metaTilePath}" fill="${theme.secondaryContainer}"/>
  <text x="28" y="373" font-size="11.5" font-weight="700" letter-spacing="1.5" fill="${theme.onSecondaryContainer}" fill-opacity="0.78">CURRENT WALLPAPER</text>
  <text x="28" y="405" font-size="19.5" font-weight="750" letter-spacing="-0.3" fill="${theme.onSecondaryContainer}">${esc(mode)} · ${esc(paletteName)}</text>
  <circle cx="40" cy="443" r="11.5" fill="${state.color1}" stroke="${theme.outlineVariant}" stroke-width="1.5"/>
  <circle cx="59" cy="443" r="11.5" fill="${state.color2}" stroke="${theme.outlineVariant}" stroke-width="1.5"/>
  <rect x="82" y="428" width="184" height="30" rx="15" fill="${seedChipBg}"/>
  <text x="174" y="447.5" text-anchor="middle" font-family="${FONT_MONO}" font-size="12" font-weight="600" fill="${theme.onSecondaryContainer}">SEED #${state.seed}</text>

  <path d="${ctaTilePath}" fill="${theme.primary}"/>
  <path d="${scallopPath(516, 380, 22, 17.5, 12, 10)}" fill="${theme.primaryContainer}"/>
  <path d="M509 387L523 373M511 373H523V385" fill="none" stroke="${theme.onPrimaryContainer}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>
  <text x="408" y="431" font-size="16.5" font-weight="600" fill="${theme.onPrimary}" fill-opacity="0.9">Open in</text>
  <text x="408" y="457" font-size="23" font-weight="800" letter-spacing="-0.4" fill="${theme.onPrimary}">Studio</text>

  <g clip-path="url(#art-clip-${theme.scheme})">
    ${embedded.body}
    <rect x="1032" y="428" width="146" height="32" rx="16" fill="${theme.surfaceContainer}" fill-opacity="0.9"/>
    <text x="1105" y="448.5" text-anchor="middle" font-family="${FONT_MONO}" font-size="11.5" font-weight="700" fill="${theme.onSurface}">1600 × 640 SVG</text>
  </g>
  <path d="${artRimPath}" fill="none" stroke="${theme.outlineVariant}" stroke-width="1.5" stroke-opacity="0.55"/>
</g>
</svg>`;
}

function renderProjectGlyph(key, cx, cy, color) {
  if (key === 'wallpaper') {
    return `<g fill="none" stroke="${color}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round">
      <path d="M${cx - 15} ${cy - 5}C${cx - 8} ${cy - 13},${cx + 8} ${cy + 3},${cx + 15} ${cy - 5}"/>
      <path d="M${cx - 15} ${cy + 5}C${cx - 8} ${cy - 3},${cx + 8} ${cy + 13},${cx + 15} ${cy + 5}"/>
      <circle cx="${cx + 9}" cy="${cy - 12}" r="2.5" fill="${color}" stroke="none"/>
    </g>`;
  }
  if (key === 'riden') {
    return `<path d="M${cx - 17} ${cy + 3}H${cx - 9}L${cx - 4} ${cy - 13}L${cx + 3} ${cy + 13}L${cx + 9} ${cy - 5}H${cx + 17}" fill="none" stroke="${color}" stroke-width="2.7" stroke-linecap="round" stroke-linejoin="round"/>`;
  }
  return `<g fill="none" stroke="${color}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
    <rect x="${cx - 15}" y="${cy - 13}" width="26" height="24" rx="6"/>
    <path d="M${cx - 11} ${cy + 6}L${cx - 4} ${cy - 1}L${cx + 2} ${cy + 4}L${cx + 7} ${cy - 2}"/>
    <path d="${sparklePath(cx + 12, cy - 11, 7, 2.2)}" fill="${color}" stroke="none"/>
  </g>`;
}

function renderProjectCard(project, theme) {
  const W = 1200, H = 152;
  const cardPath = roundedRectPath(0, 0, W, H, project.corners);
  const rimPath = roundedRectPath(0.75, 0.75, W - 1.5, H - 1.5, project.corners.map(r => Math.max(4, r - 0.75)));
  const iconColors = toneColors(theme, project.iconTone);
  const badgeColors = toneColors(theme, project.badgeTone);

  const iconContainer = project.shape === 'cookie'
    ? scallopPath(76, 76, 42, 33.5, 12, 8)
    : project.shape === 'clover'
      ? scallopPath(76, 76, 43, 25.5, 4, 45)
      : scallopPath(76, 76, 42, 31.5, 8, 22.5);

  const titleWidthApprox = measureSansWidth(project.title, 23, -0.4);
  const badgeX = 144 + titleWidthApprox + 14;
  const badgeW = measureSansWidth(project.badge, 11, 1.1) + 28;

  let tagX = 144;
  const tagNodes = project.tags.map(tag => {
    const w = measureSansWidth(tag, 12.5, 0) + 30;
    const node = `<rect x="${tagX}" y="102" width="${w}" height="28" rx="14" fill="${theme.surfaceContainerHigh}"/>` +
      `<text x="${fmt(tagX + w / 2)}" y="120.5" text-anchor="middle" font-size="12.5" font-weight="600" fill="${theme.onSurfaceVariant}">${esc(tag)}</text>`;
    tagX += w + 8;
    return node;
  }).join('\n  ');

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
<title>${esc(project.title)} — ${esc(project.summary)}</title>
<g font-family="${FONT_SANS}">
  <path d="${cardPath}" fill="${theme.surfaceContainerLow}"/>
  <path d="${rimPath}" fill="none" stroke="${theme.outlineVariant}" stroke-width="1" stroke-opacity="0.42"/>

  <path d="${iconContainer}" fill="${iconColors.bg}"/>
  ${renderProjectGlyph(project.key, 76, 76, iconColors.fg)}

  <text x="144" y="53" font-size="23" font-weight="750" letter-spacing="-0.4" fill="${theme.onSurface}">${esc(project.title)}</text>
  <rect x="${badgeX}" y="32" width="${badgeW}" height="27" rx="13.5" fill="${badgeColors.bg}"/>
  <text x="${fmt(badgeX + badgeW / 2)}" y="49.5" text-anchor="middle" font-size="11" font-weight="700" letter-spacing="1.1" fill="${badgeColors.fg}">${esc(project.badge)}</text>

  <text x="144" y="84" font-size="16.5" font-weight="500" fill="${theme.onSurfaceVariant}">${esc(project.summary)}</text>

  ${tagNodes}

  <rect x="1024" y="52" width="144" height="48" rx="24" fill="${iconColors.bg}"/>
  <text x="1096" y="81.5" text-anchor="middle" font-size="15.5" font-weight="750" fill="${iconColors.fg}">${esc(project.cta)}</text>
</g>
</svg>`;
}

function renderToolkitStrip(paletteName, theme) {
  const W = 1200, H = 124;
  const leftW = 768, rightX = 778, rightW = 422;
  const leftPath = roundedRectPath(0, 0, leftW, H, [28, 12, 12, 28]);
  const rightPath = roundedRectPath(rightX, 0, rightW, H, [12, 28, 28, 12]);

  let pillX = 28;
  const pills = TOOLKIT_PILLS.map(item => {
    const colors = toneColors(theme, item.tone);
    const w = measureSansWidth(item.label, 13.5, 0) + 36;
    const node = `<rect x="${pillX}" y="56" width="${w}" height="40" rx="${item.radius}" fill="${colors.bg}"/>` +
      `<text x="${fmt(pillX + w / 2)}" y="81" text-anchor="middle" font-size="13.5" font-weight="700" fill="${colors.fg}">${esc(item.label)}</text>`;
    pillX += w + 10;
    return node;
  }).join('\n  ');

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
<title>Core Toolkit &amp; Material You Dynamic Theme</title>
<defs>
  <clipPath id="right-clip-${theme.scheme}"><path d="${rightPath}"/></clipPath>
</defs>
<g font-family="${FONT_SANS}">
  <path d="${leftPath}" fill="${theme.surfaceContainer}"/>
  <path d="${leftPath}" fill="none" stroke="${theme.outlineVariant}" stroke-width="1" stroke-opacity="0.38"/>
  <text x="30" y="36" font-size="11.5" font-weight="700" letter-spacing="1.6" fill="${theme.onSurfaceVariant}">CORE TOOLKIT &amp; DOMAINS</text>
  ${pills}

  <path d="${rightPath}" fill="${theme.tertiaryContainer}"/>
  <g clip-path="url(#right-clip-${theme.scheme})">
    <path d="${scallopPath(1162, 34, 54, 43, 12, 18)}" fill="${theme.onTertiaryContainer}" fill-opacity="0.1"/>
  </g>
  <text x="${rightX + 30}" y="36" font-size="11.5" font-weight="700" letter-spacing="1.5" fill="${theme.onTertiaryContainer}" fill-opacity="0.78">MONET EXPRESSIVE THEME</text>
  <text x="${rightX + 30}" y="70" font-size="20.5" font-weight="800" letter-spacing="-0.3" fill="${theme.onTertiaryContainer}">Built with curiosity.</text>
  <text x="${rightX + 30}" y="96" font-size="14.5" font-weight="600" fill="${theme.onTertiaryContainer}" fill-opacity="0.86">Painted by code · Synced to ${esc(paletteName)}</text>
</g>
</svg>`;
}

export function createProfileArtwork(seed = randomInt(1, MAX_SEED + 1)) {
  if (!Number.isInteger(seed) || seed < 1 || seed > MAX_SEED) throw new RangeError('Invalid seed');
  // Reuse the site's geometry and share format. No grain means no DOM or canvas dependency.
  const rng = createRNG(seed);
  const pick = items => items[Math.floor(rng() * items.length)];
  const palette = pick(PALETTES);
  const state = snapshotWallpaper({ ...createDefaultState(), seed,
    targetW: 1600, targetH: 640, artMode: pick(ART_MODES),
    color1: palette.c1, color2: palette.c2, bandCount: 3 + Math.floor(rng() * 4),
    angle: Math.floor(rng() * 111) - 55, curvature: 0.3 + rng() * 0.35,
    harmonics: 1 + Math.floor(rng() * 2), hasShadow: true, useGradient: true, grain: 0
  });
  const mode = MODE_NAMES[state.artMode] || state.artMode;
  const paletteName = PALETTE_NAMES[palette.id] || palette.id;
  const wallpaper = generateSVGString(state, state.targetW, state.targetH);
  const darkTheme = createExpressivePalette(state.color1, state.color2, true);
  const lightTheme = createExpressivePalette(state.color1, state.color2, false);

  const banner = renderHeroBanner(state, mode, paletteName, darkTheme);
  const bannerLight = renderHeroBanner(state, mode, paletteName, lightTheme);
  const cards = Object.fromEntries(PROJECTS.map(project => [
    project.key,
    {
      dark: renderProjectCard(project, darkTheme),
      light: renderProjectCard(project, lightTheme)
    }
  ]));
  const toolkit = {
    dark: renderToolkitStrip(paletteName, darkTheme),
    light: renderToolkitStrip(paletteName, lightTheme)
  };

  return {
    state,
    wallpaper,
    banner,
    bannerLight,
    cards,
    toolkit,
    themes: { dark: darkTheme, light: lightTheme },
    shareURL: createShareURL(state, SITE),
    mode,
    palette: paletteName
  };
}

function replaceMarkedBlock(readme, startMarker, endMarker, block) {
  const start = readme.indexOf(startMarker), end = readme.indexOf(endMarker);
  if (start < 0 || end < start || readme.indexOf(startMarker, start + startMarker.length) !== -1 ||
      readme.indexOf(endMarker, end + endMarker.length) !== -1) {
    throw new Error(`README must contain exactly one ordered ${startMarker} / ${endMarker} pair`);
  }
  return readme.slice(0, start + startMarker.length) + '\n' + block + '\n' + readme.slice(end);
}

export function replaceWallpaperBlock(readme, block) {
  return replaceMarkedBlock(readme, START, END, block);
}

export function replaceMonetBlock(readme, block) {
  return replaceMarkedBlock(readme, MONET_START, MONET_END, block);
}

function pictureLink({ href, darkSrc, lightSrc, alt }) {
  const picture = `<picture><source media="(prefers-color-scheme: dark)" srcset="${darkSrc}"><source media="(prefers-color-scheme: light)" srcset="${lightSrc}"><img alt="${esc(alt)}" src="${lightSrc}" width="100%"></picture>`;
  return href ? `<a href="${href}">${picture}</a>` : picture;
}

export async function updateProfile(profileDir, { seed, now = new Date() } = {}) {
  const readmePath = join(profileDir, 'README.md');
  const readme = await readFile(readmePath, 'utf8');
  const hasMonetMarkers = readme.includes(MONET_START) || readme.includes(MONET_END);
  const artwork = createProfileArtwork(seed);

  // Content-derived paths bust GitHub's image cache on every 6-hour rotation.
  const id = createHash('sha256')
    .update(artwork.banner)
    .update(artwork.bannerLight)
    .digest('hex')
    .slice(0, 16);

  const bannerName = `banner-${id}.svg`;
  const bannerLightName = `banner-light-${id}.svg`;
  const wallpaperName = `wallpaper-${id}.svg`;
  const assetPath = `assets/wallpaper/${bannerName}`;
  const lightAssetPath = `assets/wallpaper/${bannerLightName}`;
  const timestamp = now.toISOString();
  const formattedTime = `${timestamp.slice(0, 16).replace('T', ' ')} UTC`;

  const heroBlock = hasMonetMarkers
    ? `<p align="center">\n  ${pictureLink({
      href: artwork.shareURL,
      darkSrc: assetPath,
      lightSrc: lightAssetPath,
      alt: 'beilusm — Do something impossible. Click to customize this Material You wallpaper.'
    })}\n</p>`
    : `<p align="center">\n  ${pictureLink({
      href: artwork.shareURL,
      darkSrc: assetPath,
      lightSrc: lightAssetPath,
      alt: 'beilusm — a randomly generated Material You wallpaper. Click to edit.'
    })}\n</p>\n\n` +
      `<p align="center">\n<b>${artwork.mode} · ${artwork.palette}</b><br>\n` +
      `A new wallpaper every 6 hours · <a href="${artwork.shareURL}">Edit / download this wallpaper ↗</a><br>\n` +
      `<sub>Last generated: ${formattedTime}</sub>\n</p>`;

  let updatedReadme = replaceWallpaperBlock(readme, heroBlock);

  const writtenFiles = new Map([
    [bannerName, artwork.banner],
    [bannerLightName, artwork.bannerLight],
    [wallpaperName, artwork.wallpaper]
  ]);
  const manifestCards = {};

  if (hasMonetMarkers) {
    const projectLinks = PROJECTS.map(project => {
      const darkFile = `work-${project.key}-dark-${id}.svg`;
      const lightFile = `work-${project.key}-light-${id}.svg`;
      writtenFiles.set(darkFile, artwork.cards[project.key].dark);
      writtenFiles.set(lightFile, artwork.cards[project.key].light);
      manifestCards[project.key] = { dark: darkFile, light: lightFile };
      return '  ' + pictureLink({
        href: project.url,
        darkSrc: `assets/wallpaper/${darkFile}`,
        lightSrc: `assets/wallpaper/${lightFile}`,
        alt: `${project.title} — ${project.summary}`
      });
    }).join('<br>\n');

    const toolkitDarkFile = `toolkit-dark-${id}.svg`;
    const toolkitLightFile = `toolkit-light-${id}.svg`;
    writtenFiles.set(toolkitDarkFile, artwork.toolkit.dark);
    writtenFiles.set(toolkitLightFile, artwork.toolkit.light);

    const monetBlock =
      `<p align="center">\n${projectLinks}\n</p>\n\n` +
      `<p align="center">\n  ${pictureLink({
        darkSrc: `assets/wallpaper/${toolkitDarkFile}`,
        lightSrc: `assets/wallpaper/${toolkitLightFile}`,
        alt: 'Core toolkit: Kotlin & Compose, JavaScript & Web, Python & Agents, STM32 & ESP32, Linux'
      })}\n</p>\n\n` +
      `<p align="center">\n  <sub>Auto-regenerated every 6 hours (${formattedTime}) · <a href="${artwork.shareURL}">Download raw 1600×640 SVG or remix seed ↗</a></sub>\n</p>`;

    updatedReadme = replaceMonetBlock(updatedReadme, monetBlock);
  }

  const assetDir = join(profileDir, 'assets/wallpaper');
  await mkdir(assetDir, { recursive: true });
  for (const [filename, content] of writtenFiles) {
    await writeFile(join(assetDir, filename), content);
  }
  await writeFile(join(assetDir, 'current.json'), JSON.stringify({
    generatedAt: timestamp,
    banner: bannerName,
    bannerLight: bannerLightName,
    wallpaper: wallpaperName,
    ...(hasMonetMarkers ? { cards: manifestCards, toolkit: { dark: `toolkit-dark-${id}.svg`, light: `toolkit-light-${id}.svg` } } : {}),
    shareURL: artwork.shareURL,
    state: artwork.state
  }, null, 2) + '\n');
  await writeFile(readmePath, updatedReadme);

  // Only prune files owned by this generator.
  for (const name of await readdir(assetDir)) {
    if (GENERATED_ASSET_RE.test(name) && !writtenFiles.has(name)) {
      await unlink(join(assetDir, name));
    }
  }
  return { ...artwork, assetPath, lightAssetPath };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const { values } = parseArgs({ options: { profile: { type: 'string' }, seed: { type: 'string' } } });
  if (!values.profile) throw new Error('Usage: node scripts/generate-profile.mjs --profile /path/to/beilusm [--seed 42]');
  const artwork = await updateProfile(resolve(values.profile), {
    seed: values.seed === undefined ? undefined : Number(values.seed)
  });
  console.log(`Generated ${artwork.mode} / ${artwork.palette}: ${artwork.assetPath}`);
}
