import { createRNG } from '../geometry.js';
import { circlePath } from '../path.js';

function archPortalPath(cx, topY, bottomY, halfW) {
  const r = Math.max(4, Math.min(halfW, (bottomY - topY) * 0.96));
  const springY = topY + r;
  const steps = 4;
  const step = Math.PI / steps;
  const k = (4 / 3) * Math.tan(step / 4) * r;

  const path = [['M', cx - r, bottomY], ['L', cx - r, springY]];
  for (let i = 0; i < steps; i++) {
    const a = Math.PI + i * step;
    const b = a + step;
    path.push([
      'C',
      cx + r * Math.cos(a) - k * Math.sin(a),
      springY + r * Math.sin(a) + k * Math.cos(a),
      cx + r * Math.cos(b) + k * Math.sin(b),
      springY + r * Math.sin(b) - k * cosSafe(b),
      cx + r * Math.cos(b),
      springY + r * Math.sin(b)
    ]);
  }
  path.push(['L', cx + r, bottomY], ['Z']);
  return path;
}

function cosSafe(angle) {
  return Math.cos(angle);
}

/**
 * Architectural round-top Bauhaus / Pixel portals with a warm celestial orb.
 */
export function buildArchLayers(state, width, height) {
  const rng = createRNG(state.seed);
  const minDim = Math.min(width, height);
  const count = state.bandCount + 1;
  const bottomY = height * 1.06;
  const layers = [];

  const anchorX = width * (0.34 + rng() * 0.32);
  const lean = (rng() - 0.5) * width * 0.18;
  const sunSide = rng() > 0.5 ? 1 : -1;
  const sunJitter = rng();

  if (state.harmonics === 2) {
    // Offset gallery portals across the horizon
    for (let i = 0; i < count; i++) {
      const progress = count === 1 ? 0.5 : i / (count - 1);
      const slot = ((i * 0.61803398875 + sunJitter) % 1);
      const cx = width * (0.16 + slot * 0.68);
      const halfW = width * (0.34 - 0.16 * progress) * (0.78 + state.curvature * 0.42);
      const topY = height * (0.14 + 0.46 * progress - state.curvature * 0.08);
      layers.push({
        path: archPortalPath(cx, topY, bottomY, halfW),
        tone: 0.24 + 0.7 * progress,
        shadow: { color: '#101a14', opacity: 0.17, blur: minDim * 0.03, x: 0, y: -minDim * 0.006 }
      });
    }
  } else if (state.harmonics === 3) {
    // Twin rhythmic colonnade portals with stepped inner alcoves
    const gap = width * (0.19 + state.curvature * 0.08);
    const leftX = width * 0.5 - gap;
    const rightX = width * 0.5 + gap;
    const pairs = Math.max(2, Math.ceil(count / 2));
    for (let i = 0; i < pairs; i++) {
      const t = pairs === 1 ? 0.5 : i / (pairs - 1);
      const halfW = width * (0.28 - 0.14 * t) * (0.82 + state.curvature * 0.32);
      const topLeft = height * (0.16 + 0.42 * t);
      const topRight = height * (0.22 + 0.38 * t);
      layers.push({
        path: archPortalPath(leftX, topLeft, bottomY, halfW),
        tone: Math.min(0.95, 0.24 + 0.62 * t),
        shadow: { color: '#101a14', opacity: 0.16, blur: minDim * 0.028, x: 0, y: -minDim * 0.006 }
      });
      if (layers.length < count + 1) {
        layers.push({
          path: archPortalPath(rightX, topRight, bottomY, halfW * 0.94),
          tone: Math.min(1, 0.32 + 0.64 * t),
          shadow: { color: '#101a14', opacity: 0.16, blur: minDim * 0.028, x: 0, y: -minDim * 0.006 }
        });
      }
    }
  } else {
    // Classic nested sanctuary arches
    const outerHalfW = Math.min(width * 0.44, minDim * (0.38 + state.curvature * 0.26));
    const outerTopY = height * (0.1 + (1 - state.curvature) * 0.12);
    for (let i = 0; i < count; i++) {
      const t = count === 1 ? 0 : i / (count - 1);
      const scale = 1 - 0.64 * t;
      const halfW = outerHalfW * scale;
      const topY = outerTopY + (height * 0.72 - outerTopY) * (t * 0.72);
      const cx = anchorX + lean * t;
      layers.push({
        path: archPortalPath(cx, topY, bottomY, halfW),
        tone: 0.24 + 0.68 * t,
        shadow: { color: '#101a14', opacity: 0.17, blur: minDim * 0.032, x: 0, y: -minDim * 0.006 }
      });
    }
  }

  // Celestial floating orb accent
  const orbR = minDim * (0.055 + state.curvature * 0.045);
  const orbX = state.harmonics === 1
    ? anchorX + lean * 0.85
    : width * 0.5 + sunSide * width * (0.2 + sunJitter * 0.12);
  const orbY = state.harmonics === 1
    ? height * (0.72 - state.curvature * 0.08)
    : height * (0.2 + sunJitter * 0.12);
  layers.push({
    path: circlePath(orbX, orbY, orbR, 8),
    tone: 1,
    shadow: { color: '#101a14', opacity: 0.19, blur: minDim * 0.03, x: 0, y: minDim * 0.01 }
  });

  return layers;
}
