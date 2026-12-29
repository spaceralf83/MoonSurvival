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

const STARTER_NODES: ReadonlyArray<{ id: string; kind: ResourceKind; x: number; z: number; yieldAmount: number }> = [
  { id: 'starter:regolith:0', kind: 'regolith', x: 5.8, z: 3.4, yieldAmount: 3 },
  { id: 'starter:ore:1', kind: 'ore', x: -3.2, z: 6.4, yieldAmount: 3 },
  { id: 'starter:ice:2', kind: 'ice', x: 4.4, z: -5.2, yieldAmount: 3 },
];

/**
 * Generates deterministic lunar resource nodes for chunk (cx, cz).
 * Geology rules:
 * - Cold crater floors (craterDelta < -0.45) yield Water Ice clusters
 * - Crater rims & rocky highlands yield Ilmenite Titanium Ore
 * - Open plains & ejecta slopes yield rich Regolith veins
 */
export function generateChunkResourceNodes(
  cx: number,
  cz: number,
  seed: number = DEFAULT_WORLD_SEED,
): ResourceNodeSpec[] {
  const nodes: ResourceNodeSpec[] = [];

  // Guarantee 3 reachable starter veins right near the landing pad in chunk (0, 0) / (-1, 0) / (0, -1)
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
        maxHp: 100,
      });
    }
  }

  const chunkSeed = (seed + Math.imul(cx, 2654435761)) ^ Math.imul(cz, 2246822519);
  const count = 4 + Math.floor(hash2D(cx, cz, chunkSeed + 5) * 4); // 4..7 nodes per chunk
  const originX = cx * CHUNK_SIZE;
  const originZ = cz * CHUNK_SIZE;

  for (let i = 0; i < count; i++) {
    const lx = 4 + hash2D(i, 11, chunkSeed) * (CHUNK_SIZE - 8);
    const lz = 4 + hash2D(i, 23, chunkSeed) * (CHUNK_SIZE - 8);
    const x = originX + lx;
    const z = originZ + lz;

    // Keep landing pad immediate area clear
    if (Math.hypot(x, z) < 8.5) continue;

    const surface = sampleLunarSurface(x, z, seed);
    let kind: ResourceKind;

    if (surface.craterDelta < -0.45) {
      kind = 'ice';
    } else if (surface.craterDelta > 0.16 || surface.highlandFactor > 0.56) {
      kind = hash2D(i, 37, chunkSeed) < 0.72 ? 'ore' : 'regolith';
    } else {
      const roll = hash2D(i, 41, chunkSeed);
      kind = roll < 0.58 ? 'regolith' : roll < 0.84 ? 'ore' : 'ice';
    }

    const scale = 0.78 + hash2D(i, 53, chunkSeed) * 0.55;
    const rotationY = hash2D(i, 67, chunkSeed) * Math.PI * 2;
    const yieldAmount = 2 + Math.floor(hash2D(i, 79, chunkSeed) * 3); // 2..4 units

    nodes.push({
      id: `${cx}:${cz}:${i}`,
      kind,
      x,
      y: surface.height,
      z,
      scale,
      rotationY,
      yieldAmount,
      maxHp: kind === 'ore' ? 120 : 95,
    });
  }

  return nodes;
}
