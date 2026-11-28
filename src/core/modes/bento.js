import { createRNG } from '../geometry.js';
import { closedSplinePath } from '../path.js';

const KAPPA = 4 / 3 * (Math.SQRT2 - 1);

function roundedRectBezierPath(x, y, w, h, radii) {
  const [tl, tr, br, bl] = (typeof radii === 'number' ? [radii, radii, radii, radii] : radii)
    .map(r => Math.max(0, Math.min(r, w / 2, h / 2)));
  const path = [['M', x + tl, y], ['L', x + w - tr, y]];
  if (tr > 0) path.push(['C', x + w - tr + tr * KAPPA, y, x + w, y + tr - tr * KAPPA, x + w, y + tr]);
  path.push(['L', x + w, y + h - br]);
  if (br > 0) path.push(['C', x + w, y + h - br + br * KAPPA, x + w - br + br * KAPPA, y + h, x + w - br, y + h]);
  path.push(['L', x + bl, y + h]);
  if (bl > 0) path.push(['C', x + bl - bl * KAPPA, y + h, x, y + h - bl + bl * KAPPA, x, y + h - bl]);
  path.push(['L', x, y + tl]);
  if (tl > 0) path.push(['C', x, y + tl - tl * KAPPA, x + tl - tl * KAPPA, y, x + tl, y]);
  path.push(['Z']);
  return path;
}

function scallopSplinePath(cx, cy, rOuter, rInner, lobes, rotation) {
  const total = Math.max(36, lobes * 8);
  const mid = (rOuter + rInner) / 2;
  const amp = (rOuter - rInner) / 2;
  const points = Array.from({ length: total }, (_, i) => {
    const theta = (i / total) * Math.PI * 2;
    const r = mid + amp * Math.cos(lobes * (theta - rotation));
    return { x: cx + r * Math.cos(theta), y: cy + r * Math.sin(theta) };
  });
  return closedSplinePath(points);
}

/**
 * Material 3 Expressive Bento collage: asymmetric rounded blocks, capsules,
 * and optional scalloped cookie emblems arranged via balanced subdivision.
 */
export function buildBentoLayers(state, width, height) {
  const rng = createRNG(state.seed);
  const minDim = Math.min(width, height);
  const padX = width * 0.055;
  const padY = height * 0.055;
  const gap = minDim * 0.024;
  const targetCells = Math.max(3, state.bandCount + 2);

  const cells = [{ x: padX, y: padY, w: width - padX * 2, h: height - padY * 2 }];
  const intersections = [];

  for (let step = 0; step < targetCells - 1; step++) {
    let pickIdx = 0;
    let bestScore = -1;
    for (let i = 0; i < cells.length; i++) {
      const score = cells[i].w * cells[i].h * (0.82 + rng() * 0.36);
      if (score > bestScore) { bestScore = score; pickIdx = i; }
    }
    const cell = cells[pickIdx];
    const splitVert = cell.w > cell.h * 1.18 ? true : cell.h > cell.w * 1.18 ? false : rng() > 0.5;
    const ratio = 0.36 + rng() * 0.28;

    if (splitVert && cell.w > gap * 4) {
      const w1 = (cell.w - gap) * ratio;
      const w2 = cell.w - gap - w1;
      const seamX = cell.x + w1 + gap / 2;
      intersections.push({ x: seamX, y: cell.y + cell.h * (0.35 + rng() * 0.3) });
      cells.splice(pickIdx, 1,
        { x: cell.x, y: cell.y, w: w1, h: cell.h },
        { x: cell.x + w1 + gap, y: cell.y, w: w2, h: cell.h }
      );
    } else if (cell.h > gap * 4) {
      const h1 = (cell.h - gap) * ratio;
      const h2 = cell.h - gap - h1;
      const seamY = cell.y + h1 + gap / 2;
      intersections.push({ x: cell.x + cell.w * (0.35 + rng() * 0.3), y: seamY });
      cells.splice(pickIdx, 1,
        { x: cell.x, y: cell.y, w: cell.w, h: h1 },
        { x: cell.x, y: cell.y + h1 + gap, w: cell.w, h: h2 }
      );
    } else {
      rng();
    }
  }

  const layers = cells.map((cell, idx) => {
    const shortSide = Math.min(cell.w, cell.h);
    const bigR = shortSide * (0.16 + state.curvature * 0.34);
    const smallR = shortSide * (0.045 + state.curvature * 0.09);
    const pattern = Math.floor(rng() * 5);
    let radii;
    if (state.harmonics >= 2 && pattern === 0) {
      radii = shortSide * 0.5;
    } else if (pattern === 1) {
      radii = [bigR, smallR, bigR, smallR];
    } else if (pattern === 2) {
      radii = [smallR, bigR, smallR, bigR];
    } else if (pattern === 3) {
      radii = [bigR, bigR, smallR, smallR];
    } else {
      radii = [smallR, smallR, bigR, bigR];
    }
    const toneStep = cells.length > 1 ? idx / (cells.length - 1) : 0.6;
    const toneJitter = (rng() - 0.5) * 0.14;
    return {
      path: roundedRectBezierPath(cell.x, cell.y, cell.w, cell.h, radii),
      tone: Math.max(0.2, Math.min(0.92, 0.24 + 0.64 * toneStep + toneJitter)),
      shadow: { color: '#101a14', opacity: 0.15, blur: minDim * 0.026, x: 0, y: minDim * 0.009 }
    };
  });

  const anchor = intersections.length > 0
    ? intersections[intersections.length - 1]
    : { x: width * 0.5, y: height * 0.5 };
  const spin = (rng() * Math.PI * 2) + (state.angle * Math.PI) / 180;
  const badgeR = minDim * (0.095 + state.curvature * 0.065);

  if (state.harmonics === 3) {
    const lobes = rng() > 0.45 ? 12 : 4;
    const innerRatio = lobes === 4 ? 0.62 : 0.8;
    layers.push({
      path: scallopSplinePath(anchor.x, anchor.y, badgeR, badgeR * innerRatio, lobes, spin),
      tone: 1,
      shadow: { color: '#101a14', opacity: 0.2, blur: minDim * 0.034, x: 0, y: minDim * 0.012 }
    });
  } else if (state.harmonics === 2) {
    const pillW = badgeR * 2.35;
    const pillH = badgeR * 1.18;
    layers.push({
      path: roundedRectBezierPath(anchor.x - pillW / 2, anchor.y - pillH / 2, pillW, pillH, pillH / 2),
      tone: 1,
      shadow: { color: '#101a14', opacity: 0.19, blur: minDim * 0.032, x: 0, y: minDim * 0.011 }
    });
  }

  return layers;
}
