import { createRNG } from '../geometry.js';

function appendOpenSpline(path, pts) {
  const n = pts.length;
  for (let i = 0; i < n - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[Math.min(n - 1, i + 2)];
    path.push([
      'C',
      p1.x + (p2.x - p0.x) / 6,
      p1.y + (p2.y - p0.y) / 6,
      p2.x - (p3.x - p1.x) / 6,
      p2.y - (p3.y - p1.y) / 6,
      p2.x,
      p2.y
    ]);
  }
}

function ribbonBezierPath(upper, lower) {
  const path = [['M', upper[0].x, upper[0].y]];
  appendOpenSpline(path, upper);
  path.push(['L', lower[0].x, lower[0].y]);
  appendOpenSpline(path, lower);
  path.push(['Z']);
  return path;
}

/**
 * Flowing variable-width silk ribbons sweeping across the canvas along state.angle.
 * Uses true curve-normal offsets and cubic Bézier splines so ribbons stay lush
 * and free of pinches or polyline faceting across engines.
 */
export function buildRibbonLayers(state, width, height) {
  const rng = createRNG(state.seed);
  const minDim = Math.min(width, height);
  const count = state.bandCount;
  const rad = (state.angle * Math.PI) / 180;
  const cosA = Math.cos(rad);
  const sinA = Math.sin(rad);

  const tx = cosA, ty = sinA;
  const nx = -sinA, ny = cosA;
  const cx = width / 2, cy = height / 2;

  const Ln = Math.abs(width * sinA) + Math.abs(height * cosA);
  const Lt = Math.abs(width * cosA) + Math.abs(height * sinA);
  const waveScale = Math.min(Ln, Lt);
  const sMax = Lt * 0.76;
  const steps = 40;
  const twoPiOverLt = (Math.PI * 2) / Lt;

  const layers = [];
  for (let i = 0; i < count; i++) {
    const p1 = rng() * Math.PI * 2;
    const p2 = rng() * Math.PI * 2;
    const p3 = rng() * Math.PI * 2;
    const wp = rng() * Math.PI * 2;
    const f1 = 0.82 + rng() * 0.24;
    const f2 = 1.55 + rng() * 0.35;
    const wf = 0.65 + rng() * 0.45;
    const laneJitter = (rng() - 0.5) * (Ln * 0.035);

    const spread = Ln * 0.74;
    const dBase = count === 1 ? 0 : -spread / 2 + (i * spread) / (count - 1) + laneJitter;
    const amp = waveScale * (0.026 + 0.068 * state.curvature);
    const baseSpan = Math.min(Ln / (count + 1.1), waveScale * 0.22);
    const halfThicknessBase = baseSpan * (0.46 + 0.16 * state.curvature);

    const upper = [];
    const lower = [];
    for (let sIdx = 0; sIdx <= steps; sIdx++) {
      const s = -sMax + (sIdx * 2 * sMax) / steps;
      const u = s / Lt;

      const a1 = 2 * Math.PI * f1 * u + p1;
      const a2 = 2 * Math.PI * f2 * u + p2;
      const a3 = 2 * Math.PI * 2.3 * u + p3;

      let centerOffset = amp * Math.sin(a1);
      let slope = amp * twoPiOverLt * f1 * Math.cos(a1);

      if (state.harmonics >= 2) {
        centerOffset += amp * 0.25 * Math.sin(a2);
        slope += amp * 0.25 * twoPiOverLt * f2 * Math.cos(a2);
      }
      if (state.harmonics >= 3) {
        centerOffset += amp * 0.09 * Math.sin(a3);
        slope += amp * 0.09 * twoPiOverLt * 2.3 * Math.cos(a3);
      }

      const speed = Math.hypot(1, slope);
      const unx = (-slope * tx + nx) / speed;
      const uny = (-slope * ty + ny) / speed;

      const halfW = halfThicknessBase * (0.78 + 0.22 * Math.sin(2 * Math.PI * wf * u + wp));
      const dMid = dBase + centerOffset;
      const mx = cx + s * tx + dMid * nx;
      const my = cy + s * ty + dMid * ny;

      upper.push({ x: mx - halfW * unx, y: my - halfW * uny });
      lower.push({ x: mx + halfW * unx, y: my + halfW * uny });
    }

    lower.reverse();
    layers.push({
      path: ribbonBezierPath(upper, lower),
      tone: count === 1 ? 0.72 : 0.18 + (0.68 * i) / (count - 1),
      shadow: { color: '#101a14', opacity: 0.13, blur: minDim * 0.024, x: -nx * 3.5, y: -ny * 3.5 }
    });
  }

  return layers;
}
