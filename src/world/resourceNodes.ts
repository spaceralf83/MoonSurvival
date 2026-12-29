import { CHUNK_SIZE } from '../terrain/chunkMeshBuilder';
import { DEFAULT_WORLD_SEED, hash2D, sampleLunarSurface } from '../terrain/lunarHeightmap';
import type { ResourceKind } from '../survival/inventory';

export interface ResourceNodeSpec {
  /** Stable deterministic ID ("cx:cz:idx" or "starter:...") for delta savegames. */
  id: string;
  kind: ResourceKind;
  x: number;
  y: number;
  z: number;
  scale: number;
  rotationY: number;
  yieldAmount: number;
  maxHp: number;
}

/**
 * Only two modest geological starter outcrops outside the Starship blast apron
 * (Regolith + Ilmenite Ore). Water Ice is NEVER placed in sunlit open plains —
 * the Optimus robot must explore genuine sheltered/shadowed craters to drill Ice!
 */
const STARTER_NODES: ReadonlyArray<{
  id: string;
  kind: ResourceKind;
  x: number;
  z: number;
  yieldAmount: number;
}> = [
  { id: 'starter:regolith:0', kind: 'regolith', x: 13.4, z: 6.2, yieldAmount: 4 },
  { id: 'starter:ore:1', kind: 'ore', x: -12.6, z: 10.8, yieldAmount: 4 },
];

/** Deep crater depression threshold below which permanently shadowed Water Ice can exist. */
export const ICE_CRATER_THRESHOLD = -1.25;

/** Minimum horizontal spacing (m) between resource nodes to keep distribution realistic & sparse. */
const MIN_NODE_SPACING_M = 20.0;

/** Maximum deterministic nodes spawned per 64x64 m chunk (sparse lunar geology). */
const MAX_NODES_PER_CHUNK = 2;

/**
 * Generates sparse, geologically realistic lunar resource veins for chunk (cx, cz):
 * - Water Ice: EXCLUSIVELY inside deep, sheltered/shadowed craters (craterDelta <= -1.25)
 * - Ilmenite Titanium Ore: dark basaltic maria (highlandFactor < 0.44) & raised crater ejecta rims (craterDelta >= 0.22)
 * - Silicate Regolith: sparse anorthosite highland slopes & crater flanks
 */
export function generateChunkResourceNodes(
  cx: number,
  cz: number,
  seed: number = DEFAULT_WORLD_SEED,
): ResourceNodeSpec[] {
  const nodes: ResourceNodeSpec[] = [];

  // Two reachable starter outcrops (Regolith + Ore) outside the Starship blast apron
  for (const starter of STARTER_NODES) {
    const scx = Math.floor(starter.x / CHUNK_SIZE);
    const scz = Math.floor(starter.z / CHUNK_SIZE);
    if (scx === cx && scz === cz) {
      const surface = sampleLunarSurface(starter.x, starter.z, seed);
      nodes.push({
        id: starter.id,
        kind: starter.kind,
        x: starter.x,
        y: surface.height,
        z: starter.z,
        scale: 1.05,
        rotationY: 0.7,
        yieldAmount: starter.yieldAmount,
        maxHp: starter.kind === 'ore' ? 115 : 95,
      });
    }
  }

  const chunkSeed = (seed + Math.imul(cx, 2654435761)) ^ Math.imul(cz, 2246822519);
  const originX = cx * CHUNK_SIZE;
  const originZ = cz * CHUNK_SIZE;

  // Probe deterministic candidate sites and only accept genuine geological matches
  const candidateProbes = 7;
  let chunkAccepted = 0;

  for (let i = 0; i < candidateProbes && chunkAccepted < MAX_NODES_PER_CHUNK; i++) {
    const lx = 5 + hash2D(i, 11, chunkSeed) * (CHUNK_SIZE - 10);
    const lz = 5 + hash2D(i, 23, chunkSeed) * (CHUNK_SIZE - 10);
    const x = originX + lx;
    const z = originZ + lz;

    // Keep Starship landing zone & immediate apron clear
    if (Math.hypot(x, z) < 14.5) continue;

    // Enforce sparse minimum spacing between deposits
    let tooClose = false;
    for (const existing of nodes) {
      if (Math.hypot(x - existing.x, z - existing.z) < MIN_NODE_SPACING_M) {
        tooClose = true;
        break;
      }
    }
    if (tooClose) continue;

    const surface = sampleLunarSurface(x, z, seed);
    const roll = hash2D(i, 41, chunkSeed);
    let kind: ResourceKind | null = null;

    if (surface.craterDelta <= ICE_CRATER_THRESHOLD) {
      // Sheltered cold crater bowl -> Water Ice cold trap!
      if (roll < 0.72) {
        kind = 'ice';
      }
    } else if (surface.craterDelta >= 0.22) {
      // Raised impact crater ejecta rim -> excavated subsurface Ilmenite Ore
      if (roll < 0.44) {
        kind = 'ore';
      }
    } else if (surface.highlandFactor < 0.44 && surface.craterDelta > -0.45) {
      // Dark basaltic mare plains -> sparse titanium-bearing Ilmenite Ore
      if (roll < 0.26) {
        kind = 'ore';
      }
    } else if (surface.highlandFactor >= 0.44 && surface.craterDelta > -0.7) {
      // Anorthosite highlands & gentle slopes -> sparse Silicate Regolith
      if (roll < 0.34) {
        kind = 'regolith';
      }
    }

    if (!kind) continue;

    const scale = 0.82 + hash2D(i, 53, chunkSeed) * 0.5;
    const rotationY = hash2D(i, 67, chunkSeed) * Math.PI * 2;
    const yieldAmount = 3 + Math.floor(hash2D(i, 79, chunkSeed) * 3); // 3..5 units (rarer but richer)

    nodes.push({
      id: `${cx}:${cz}:${i}`,
      kind,
      x,
      y: surface.height,
      z,
      scale,
      rotationY,
      yieldAmount,
      maxHp: kind === 'ore' ? 125 : kind === 'ice' ? 105 : 95,
    });
    chunkAccepted += 1;
  }

  return nodes;
}
