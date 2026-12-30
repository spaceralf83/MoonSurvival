/**
 * Pure, deterministic lunar heightmap & crater generator.
 * Zero DOM/Babylon dependencies so it runs identically in Web Workers,
 * on the main thread (spawn/safety queries), and in Vitest unit tests.
 */

export const DEFAULT_WORLD_SEED = 19690720;

export interface LunarSurfaceSample {
  /** World-space Y elevation in meters. */
  height: number;
  /** Signed crater influence (< 0 inside bowl, > 0 on raised ejecta rim). */
  craterDelta: number;
  /** Maria vs highland blend factor in [0, 1] (0 = dark flat mare, 1 = bright highland). */
  highlandFactor: number;
}

/** Fast deterministic 2D integer hash returning a float in [0, 1). */
export function hash2D(ix: number, iz: number, seed: number): number {
  let h = Math.imul(ix, 374761393) + Math.imul(iz, 668265263) + Math.imul(seed, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h = h ^ (h >>> 16);
  return (h >>> 0) / 4294967296;
}

function fade(t: number): number {
  return t * t * t * (t * (t * 6 - 15) + 10);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

/** Smooth 2D value noise in [-1, 1]. */
function valueNoise2D(x: number, z: number, seed: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = fade(x - ix);
  const fz = fade(z - iz);

  const n00 = hash2D(ix, iz, seed) * 2 - 1;
  const n10 = hash2D(ix + 1, iz, seed) * 2 - 1;
  const n01 = hash2D(ix, iz + 1, seed) * 2 - 1;
  const n11 = hash2D(ix + 1, iz + 1, seed) * 2 - 1;

  return lerp(lerp(n00, n10, fx), lerp(n01, n11, fx), fz);
}

/** Fractal Brownian Motion (fBm) noise in roughly [-1, 1]. */
function fbm2D(x: number, z: number, seed: number, octaves: number): number {
  let value = 0;
  let amplitude = 0.5;
  let frequency = 1;
  let norm = 0;

  for (let i = 0; i < octaves; i++) {
    value += amplitude * valueNoise2D(x * frequency, z * frequency, seed + i * 97);
    norm += amplitude;
    amplitude *= 0.5;
    frequency *= 2.04;
  }

  return value / norm;
}

/** Ridged multifractal noise for lunar mountain ridges and cratered highlands. */
function ridgedNoise2D(x: number, z: number, seed: number, octaves: number): number {
  let value = 0;
  let amplitude = 0.5;
  let frequency = 1;
  let norm = 0;

  for (let i = 0; i < octaves; i++) {
    const n = 1 - Math.abs(valueNoise2D(x * frequency, z * frequency, seed + i * 131));
    value += amplitude * n * n;
    norm += amplitude;
    amplitude *= 0.5;
    frequency *= 2.1;
  }

  return value / norm;
}

interface CraterLayerConfig {
  cellSize: number;
  spawnChance: number;
  minRadius: number;
  maxRadius: number;
  depthRatio: number;
  rimHeightRatio: number;
  centralPeakChance: number;
  seedOffset: number;
}

const CRATER_LAYERS: readonly CraterLayerConfig[] = [
  // Large impact basins with raised ejecta rims & occasional central peaks
  {
    cellSize: 150,
    spawnChance: 0.72,
    minRadius: 22,
    maxRadius: 56,
    depthRatio: 0.17,
    rimHeightRatio: 0.055,
    centralPeakChance: 0.45,
    seedOffset: 1013,
  },
  // Medium lunar craters
  {
    cellSize: 54,
    spawnChance: 0.68,
    minRadius: 6.5,
    maxRadius: 20,
    depthRatio: 0.19,
    rimHeightRatio: 0.052,
    centralPeakChance: 0.0,
    seedOffset: 3571,
  },
  // Small pockmark craters
  {
    cellSize: 18,
    spawnChance: 0.55,
    minRadius: 1.8,
    maxRadius: 5.8,
    depthRatio: 0.18,
    rimHeightRatio: 0.045,
    centralPeakChance: 0.0,
    seedOffset: 7919,
  },
];

/**
 * Evaluates a single smooth lunar impact crater profile for normalized distance d = dist / radius.
 * Returns elevation delta in meters.
 */
function evaluateCraterProfile(
  d: number,
  radius: number,
  depthRatio: number,
  rimHeightRatio: number,
  hasCentralPeak: boolean,
): number {
  if (d >= 1.55) return 0;

  const depth = radius * depthRatio;
  const rimHeight = radius * rimHeightRatio;

  let delta = 0;

  if (d < 1.0) {
    // Slightly flattened crater floor transitioning smoothly up the crater wall
    const floorShape = Math.pow(d, 2.35);
    delta -= depth * (1 - floorShape);

    if (hasCentralPeak && d < 0.28) {
      const peakT = 1 - d / 0.28;
      delta += depth * 0.26 * peakT * peakT * (3 - 2 * peakT);
    }
  }

  // Asymmetric raised ejecta rim peaking right near d = 1.02 and fading outward
  const rimSigma = d < 1.02 ? 0.14 : 0.26;
  const rim = Math.exp(-Math.pow((d - 1.02) / rimSigma, 2));
  delta += rimHeight * rim;

  return delta;
}

/**
 * Samples a single hash-grid crater layer across the 3x3 cell neighborhood around (x, z).
 */
function sampleCraterLayer(x: number, z: number, seed: number, layer: CraterLayerConfig): number {
  const gx = Math.floor(x / layer.cellSize);
  const gz = Math.floor(z / layer.cellSize);
  const layerSeed = seed + layer.seedOffset;

  let total = 0;

  for (let dz = -1; dz <= 1; dz++) {
    for (let dx = -1; dx <= 1; dx++) {
      const cx = gx + dx;
      const cz = gz + dz;

      const chance = hash2D(cx, cz, layerSeed);
      if (chance > layer.spawnChance) continue;

      const r = lerp(layer.minRadius, layer.maxRadius, Math.pow(hash2D(cx, cz, layerSeed + 17), 1.4));
      // Keep crater center safely inside cell margin so influence never clips outside 3x3 neighborhood
      const margin = Math.min(0.42, (r * 0.45) / layer.cellSize);
      const ox = lerp(margin, 1 - margin, hash2D(cx, cz, layerSeed + 31));
      const oz = lerp(margin, 1 - margin, hash2D(cx, cz, layerSeed + 53));

      const worldCx = (cx + ox) * layer.cellSize;
      const worldCz = (cz + oz) * layer.cellSize;

      // Avoid placing huge craters directly on top of the initial landing site (0, 0)
      const distToOrigin = Math.hypot(worldCx, worldCz);
      if (distToOrigin < r + 10) continue;

      const dist = Math.hypot(x - worldCx, z - worldCz);
      const d = dist / r;
      if (d < 1.55) {
        const hasPeak =
          layer.centralPeakChance > 0 &&
          r > 32 &&
          hash2D(cx, cz, layerSeed + 79) < layer.centralPeakChance;
        total += evaluateCraterProfile(d, r, layer.depthRatio, layer.rimHeightRatio, hasPeak);
      }
    }
  }

  return total;
}

/**
 * Samples full lunar surface data (height, crater influence, highland factor) at world (x, z).
 */
export function sampleLunarSurface(
  x: number,
  z: number,
  seed: number = DEFAULT_WORLD_SEED,
): LunarSurfaceSample {
  // Large-scale mare (flat basalt plains) vs highlands mask
  const mareRaw = fbm2D(x * 0.0028, z * 0.0028, seed + 11, 3);
  const highlandFactor = clamp((mareRaw + 0.25) * 1.15, 0, 1);

  // Rolling lunar hills & ridges (stronger in highlands, gentler in maria)
  const macroHills = fbm2D(x * 0.0075, z * 0.0075, seed + 43, 4) * (3.2 + highlandFactor * 9.5);
  const ridges = (ridgedNoise2D(x * 0.011, z * 0.011, seed + 89, 3) - 0.35) * highlandFactor * 7.0;
  const microUndulation = fbm2D(x * 0.065, z * 0.065, seed + 199, 2) * 0.42;

  let craterDelta = 0;
  for (const layer of CRATER_LAYERS) {
    craterDelta += sampleCraterLayer(x, z, seed, layer);
  }

  let height = macroHills + ridges + microUndulation + craterDelta;

  // Carve a realistic Starship rocket-exhaust blast crater at (0, 0):
  // flat scoured floor directly under the Raptor engines (r < 4.5 m), sloped crater wall,
  // and a raised regolith ejecta berm peaking around r ~ 9.2 m before blending into terrain.
  const originDist = Math.hypot(x, z);
  if (originDist < 18) {
    const blendT = clamp(1 - originDist / 18, 0, 1);
    const smooth = blendT * blendT * (3 - 2 * blendT);
    height *= 1 - smooth * 0.92;
    craterDelta *= 1 - smooth;

    const blastRadius = 8.4;
    const d = originDist / blastRadius;
    if (d < 1.9) {
      let blastDelta = 0;
      if (d < 1.0) {
        // Broad flat-bottomed engine scour bowl (floor stays level within r <= 4m)
        const wall = Math.pow(d, 3.2);
        blastDelta -= 1.65 * (1 - wall);
      }
      // Raised regolith ejecta rim pushed outward by Raptor exhaust
      const rimSigma = d < 1.08 ? 0.18 : 0.34;
      const rim = Math.exp(-Math.pow((d - 1.08) / rimSigma, 2));
      blastDelta += 0.72 * rim;

      height += blastDelta;
    }
  }

  return { height, craterDelta, highlandFactor };
}

/**
 * Convenience wrapper returning only the world-space lunar elevation Y at (x, z).
 */
export function sampleLunarHeight(x: number, z: number, seed: number = DEFAULT_WORLD_SEED): number {
  return sampleLunarSurface(x, z, seed).height;
}
