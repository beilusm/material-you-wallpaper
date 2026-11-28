import { hexToRgb, rgbToHsl, hslToHex, contrastRatio } from './color.js';

const hex = color => typeof color === 'string' ? color : hslToHex(color.h, color.s, color.l);
const css = color => typeof color === 'string' ? color : `hsl(${color.h}, ${color.s}%, ${color.l}%)`;

function withContrast(color, backgrounds, lighter, minimum = 4.6) {
  const meets = lightness => backgrounds.every(background =>
    contrastRatio(hex({ ...color, l: lightness }), hex(background)) >= minimum);
  if (meets(color.l)) return color;
  let good = lighter ? 100 : 0, bad = color.l;
  for (let i = 0; i < 16; i++) {
    const mid = (good + bad) / 2;
    if (meets(mid)) good = mid; else bad = mid;
  }
  // Round toward the passing side and allow headroom for CSS color quantization.
  const l = (lighter ? Math.ceil(good * 100) : Math.floor(good * 100)) / 100;
  return { ...color, l };
}

/**
 * Material 3 Expressive interface palette derived from wallpaper seed color:
 * - Primary preserves seed identity with expressive chroma
 * - Secondary shifts +14° for warm tonal harmony
 * - Tertiary shifts +52° for vibrant M3 Expressive accents & badges
 * All text and control boundaries enforce WCAG 2.2 sRGB contrast targets.
 */
export function createMaterialTheme(seedHex, isDark = true) {
  const { r, g, b } = hexToRgb(seedHex);
  const { h, s } = rgbToHsl(r, g, b);
  const sH = (h + 14) % 360;
  const tH = (h + 52) % 360;

  const primary = Math.round(Math.min(72, Math.max(34, s * 1.15)));
  const neutral = Math.min(16, Math.max(5, Math.round(s * 0.24)));
  const secondary = Math.round(Math.min(48, Math.max(24, primary * 0.62)));
  const container = Math.round(Math.min(54, Math.max(26, primary * 0.64)));
  const tertiary = Math.round(Math.min(70, Math.max(38, primary * 0.94)));

  const tone = (hue, saturation, lightness) => ({ h: hue, s: saturation, l: lightness });

  const colors = {
    primary: tone(h, primary, isDark ? 79 : 36),
    'on-primary': isDark ? tone(h, Math.min(80, primary + 12), 14) : '#ffffff',
    'primary-container': tone(h, primary, isDark ? 27 : 87),
    'on-primary-container': tone(h, isDark ? primary : Math.min(82, primary + 14), isDark ? 91 : 13),

    secondary: tone(sH, secondary, isDark ? 75 : 40),
    'on-secondary': isDark ? tone(sH, secondary, 16) : '#ffffff',
    'secondary-container': tone(sH, container, isDark ? 25 : 88),
    'on-secondary-container': tone(sH, container + 6, isDark ? 90 : 14),

    tertiary: tone(tH, tertiary, isDark ? 80 : 36),
    'on-tertiary': isDark ? tone(tH, tertiary, 15) : '#ffffff',
    'tertiary-container': tone(tH, tertiary, isDark ? 28 : 87),
    'on-tertiary-container': tone(tH, Math.min(82, tertiary + 12), isDark ? 91 : 14),

    surface: tone(h, neutral, isDark ? 9 : 98),
    'on-surface': tone(h, neutral, isDark ? 92 : 11),
    'on-surface-variant': tone(h, Math.min(20, neutral + 4), isDark ? 74 : 34),
    'surface-dim': tone(h, neutral, isDark ? 7 : 92),
    'surface-container-lowest': isDark ? tone(h, neutral, 6) : '#ffffff',
    'surface-container-low': tone(h, neutral, isDark ? 11.5 : 96),
    'surface-container': tone(h, neutral, isDark ? 14.5 : 93.5),
    'surface-container-high': tone(h, neutral, isDark ? 18.5 : 91),
    'surface-container-highest': tone(h, neutral, isDark ? 23 : 88.5),

    outline: tone(h, neutral, isDark ? 46 : 52),
    'outline-variant': tone(h, neutral + 2, isDark ? 26 : 79),

    'inverse-surface': tone(h, neutral, isDark ? 90 : 20),
    'inverse-on-surface': tone(h, neutral, isDark ? 15 : 95),
    'inverse-primary': tone(h, primary, isDark ? 38 : 78)
  };

  const surfaces = [
    colors['surface-container-lowest'],
    colors['surface-container-low'],
    colors['surface-container'],
    colors['surface-container-high'],
    colors['surface-container-highest']
  ];

  colors.primary = withContrast(colors.primary, [...surfaces, colors['on-primary']], isDark);
  colors.secondary = withContrast(colors.secondary, [...surfaces, colors['on-secondary']], isDark);
  colors.tertiary = withContrast(colors.tertiary, [...surfaces, colors['on-tertiary']], isDark);
  colors['on-surface'] = withContrast(colors['on-surface'], surfaces, isDark, 7);
  colors['on-surface-variant'] = withContrast(colors['on-surface-variant'], surfaces, isDark, 4.65);
  colors['on-primary-container'] = withContrast(colors['on-primary-container'], [colors['primary-container']], isDark);
  colors['on-secondary-container'] = withContrast(colors['on-secondary-container'], [colors['secondary-container']], isDark);
  colors['on-tertiary-container'] = withContrast(colors['on-tertiary-container'], [colors['tertiary-container']], isDark);
  colors['inverse-primary'] = withContrast(colors['inverse-primary'], [colors['inverse-surface']], !isDark);
  colors.outline = withContrast(colors.outline, surfaces, isDark, 3.15);

  return {
    colorScheme: isDark ? 'dark' : 'light',
    colors: Object.fromEntries(Object.entries(colors).map(([name, color]) => [name, css(color)]))
  };
}

export function applyMaterialTheme(seedHex, isDark = true) {
  const theme = createMaterialTheme(seedHex, isDark);
  const root = document.documentElement;
  const switching = root.style.colorScheme !== theme.colorScheme;
  if (switching) root.classList.add('theme-switching');
  root.style.colorScheme = theme.colorScheme;
  for (const [name, value] of Object.entries(theme.colors)) {
    root.style.setProperty(`--md-sys-color-${name}`, value);
  }
  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) metaTheme.setAttribute('content', hex(theme.colors['surface-dim'] || seedHex));
  if (switching) {
    // Commit inverted text/background roles without passing through matching gray colors.
    void root.offsetHeight;
    root.classList.remove('theme-switching');
  }
}
