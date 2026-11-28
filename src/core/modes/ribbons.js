import { createRNG } from '../geometry.js';
import { polygonPath } from '../path.js';

/**
 * Flowing variable-width silk ribbons sweeping across the canvas along state.angle.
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
  const sMax = Lt * 0.72;
  const steps = 140;

  const layers = [];
  for (let i = 0; i < count; i++) {
    const p1 = rng() * Math.PI * 2;
    const p2 = rng() * Math.PI * 2;
    const p3 = rng() * Math.PI * 2;
    const wp = rng() * Math.PI * 2;
    const f1 = 0.85 + rng() * 0.3;
    const f2 = 1.75 + rng() * 0.4;
    const wf = 0.7 + rng() * 0.6;
    const laneJitter = (rng() - 0.5) * (Ln * 0.06);

    const spread = Ln * 0.68;
    const dBase = count === 1 ? 0 : -spread / 2 + (i * spread) / (count - 1) + laneJitter;
    const amp = Ln * (0.05 + 0.15 * state.curvature);
    const halfThicknessBase = (Ln / (count + 2.4)) * (0.36 + 0.24 * state.curvature);

    const upper = [];
    const lower = [];
    for (let sIdx = 0; sIdx <= steps; sIdx++) {
      const s = -sMax + (sIdx * 2 * sMax) / steps;
      const u = s / Lt;

      let centerOffset = amp * Math.sin(2 * Math.PI * f1 * u + p1);
      if (state.harmonics >= 2) {
        centerOffset += amp * 0.34 * Math.sin(2 * Math.PI * f2 * u + p2);
      }
      if (state.harmonics >= 3) {
        centerOffset += amp * 0.15 * Math.sin(2 * Math.PI * 3.1 * u + p3);
      }

      const halfW = halfThicknessBase * (0.68 + 0.38 * Math.sin(2 * Math.PI * wf * u + wp));
      const dMid = dBase + centerOffset;
      const dTop = dMid - halfW;
      const dBot = dMid + halfW;

      upper.push({ x: cx + s * tx + dTop * nx, y: cy + s * ty + dTop * ny });
      lower.push({ x: cx + s * tx + dBot * nx, y: cy + s * ty + dBot * ny });
    }

    lower.reverse();
    layers.push({
      path: polygonPath([...upper, ...lower]),
      tone: count === 1 ? 0.85 : 0.28 + (0.72 * i) / (count - 1),
      shadow: { color: '#101a14', opacity: 0.17, blur: minDim * 0.03, x: -nx * 6, y: -ny * 6 }
    });
  }

  return layers;
}
