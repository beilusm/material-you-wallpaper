import { hslToHex } from '../core/color.js';

/**
 * Material You 自然和谐调色板预设 (精选 12 种自然美学方案)
 * 采用低饱和、高明度差配比，契合 M3 Monet 动态着色美学
 */
export const PALETTES = [
  { id: 'sage', name: '鼠尾草绿', c1: '#b2ccc1', c2: '#e7f2ed' },
  { id: 'matcha', name: '宇治抹茶', c1: '#c4d7b2', c2: '#f1f5eb' },
  { id: 'lavender', name: '薰衣草紫', c1: '#c5c4e8', c2: '#f3f1f9' },
  { id: 'glacier', name: '冰川微蓝', c1: '#b0cbd6', c2: '#ebf3f6' },
  { id: 'apricot', name: '暮沙暖杏', c1: '#dfc4b8', c2: '#faf4f1' },
  { id: 'sakura', name: '早樱晨粉', c1: '#e8b8c8', c2: '#fcf3f6' },
  { id: 'mist', name: '灰雾金沙', c1: '#d2ccbe', c2: '#f7f5ef' },
  { id: 'clay', name: '陶土大地', c1: '#c9a690', c2: '#f6ece5' },
  { id: 'terracotta', name: '晚霞赤陶', c1: '#d98a6c', c2: '#fdf1eb' },
  { id: 'berry', name: '浆果紫红', c1: '#b86b8d', c2: '#fbf0f5' },
  { id: 'amber', name: '琥珀晨光', c1: '#d6ad60', c2: '#fcf6e8' },
  { id: 'pine', name: '松针雨林', c1: '#537060', c2: '#e2ece6' },
  { id: 'ocean', name: '深海墨蓝', c1: '#4a6b82', c2: '#e1ecf4' },
  { id: 'twilight', name: '暮光星紫', c1: '#3b3556', c2: '#191626' },
  { id: 'dark', name: '墨夜绿境', c1: '#232b27', c2: '#131715' },
  { id: 'slate', name: '极简玄石', c1: '#2c3338', c2: '#191d21' }
];

/**
 * 随机生成一组全新的 Material 3 Expressive 自然和谐配色（涵盖清新浅调、浓郁表现力与静谧暗调）
 */
export function generateRandomHarmoniousPalette() {
  const h = Math.floor(Math.random() * 360);
  const hShift = (h + (Math.random() < 0.5 ? 12 : -12) + 360) % 360;
  const roll = Math.random();
  if (roll < 0.22) {
    // 静谧暗调 (Expressive Dark Tonal)
    const s = 22 + Math.floor(Math.random() * 28);
    return {
      c1: hslToHex(h, s, 26 + Math.floor(Math.random() * 10)),
      c2: hslToHex(hShift, Math.max(14, s - 8), 10 + Math.floor(Math.random() * 5))
    };
  }
  if (roll < 0.56) {
    // 浓郁表现力色调 (M3 Expressive Vibrant Tonal)
    const s = 42 + Math.floor(Math.random() * 28);
    return {
      c1: hslToHex(h, s, 48 + Math.floor(Math.random() * 14)),
      c2: hslToHex(hShift, Math.max(22, Math.round(s * 0.65)), 91 + Math.floor(Math.random() * 5))
    };
  }
  // 柔和莫奈粉彩 (Calm Pastel Monet)
  const s = 26 + Math.floor(Math.random() * 24);
  return {
    c1: hslToHex(h, s, 64 + Math.floor(Math.random() * 10)),
    c2: hslToHex(hShift, Math.max(16, s - 10), 93 + Math.floor(Math.random() * 4))
  };
}
