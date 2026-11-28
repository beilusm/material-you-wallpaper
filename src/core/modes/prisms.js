import { createRNG } from '../geometry.js';
import { polygonPath } from '../path.js';

/**
 * Faceted origami paper-cut strata tilted along state.angle.
 * Vertices pre-sample deterministic jitter so changing facet density preserves overall rhythm.
 */
export function buildPrismLayers(state, width, height) {
  const rng = createRNG(state.seed);
  const minDim = Math.min(width, height);
  const totalBands = state.bandCount + 1;
  const rad = (state.angle * Math.PI) / 180;
  const cosA = Math.cos(rad);
  const sinA = Math.sin(rad);

  const tx = cosA, ty = sinA;
  const nx = -sinA, ny = cosA;
  const cx = width / 2, cy = height / 2;

  const Ln = Math.abs(width * sinA) + Math.abs(height * cosA);
  const Lt = Math.abs(width * cosA) + Math.abs(height * sinA);
  const sMax = Lt * 0.76;
  const dMax = Ln * 0.78;

  const segmentsByHarmonics = [6, 11, 17];
  const maxSegments = 17;
  const segments = segmentsByHarmonics[Math.max(0, Math.min(2, (state.harmonics || 1) - 1))];

  const layers = [];
  for (let i = 1; i < totalBands; i++) {
    const vertexRand = Array.from({ length: maxSegments + 1 }, () => ({
      sShift: (rng() - 0.5) * 0.42,
      dPeak: (rng() - 0.5) * 2
    }));
    const phase = rng() * Math.PI * 2;
    const dNom = -Ln * 0.46 + (i * Ln * 0.92) / totalBands;
    const amp = Ln * (0.035 + 0.135 * state.curvature);

    const points = [];
    for (let k = 0; k <= segments; k++) {
      const sample = vertexRand[Math.round((k * maxSegments) / segments)];
      const jitterS = k === 0 || k === segments ? 0 : sample.sShift * ((2 * sMax) / segments);
      const s = -sMax + (k * 2 * sMax) / segments + jitterS;
      const u = s / Lt;
      const macro = Math.sin(2 * Math.PI * u + phase) * 0.45;
      const facet = sample.dPeak * 0.55 + (k % 2 === 0 ? 0.22 : -0.22);
      const d = dNom + amp * (macro + facet);
      points.push({ x: cx + s * tx + d * nx, y: cy + s * ty + d * ny });
    }

    points.push(
      { x: cx + sMax * tx + dMax * nx, y: cy + sMax * ty + dMax * ny },
      { x: cx - sMax * tx + dMax * nx, y: cy - sMax * ty + dMax * ny }
    );

    layers.push({
      path: polygonPath(points),
      tone: totalBands <= 2 ? 0.85 : 0.25 + (0.75 * (i - 1)) / (totalBands - 2),
      shadow: { color: '#101a14', opacity: 0.18, blur: minDim * 0.024, x: -nx * 5, y: -ny * 5 }
    });
  }

  return layers;
}
