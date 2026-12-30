import { describe, expect, it } from 'vitest';
import { DEFAULT_WORLD_SEED, sampleLunarHeight, sampleLunarSurface } from '../src/terrain/lunarHeightmap';
import { buildChunkMeshData, CHUNK_SIZE, LOD_SEGMENTS } from '../src/terrain/chunkMeshBuilder';
import { computeDesiredLod, worldToChunkCoord } from '../src/terrain/TerrainChunkManager';

describe('lunarHeightmap & chunkMeshBuilder', () => {
  it('is strictly deterministic for a given world seed', () => {
    const a = sampleLunarSurface(123.4, -456.7, DEFAULT_WORLD_SEED);
    const b = sampleLunarSurface(123.4, -456.7, DEFAULT_WORLD_SEED);
    expect(a).toEqual(b);

    const otherSeed = sampleLunarHeight(123.4, -456.7, DEFAULT_WORLD_SEED + 99);
    expect(otherSeed).not.toBe(a.height);
  });

  it('carves a Starship rocket-exhaust blast crater at (0, 0) with a level floor and raised ejecta rim', () => {
    const centerY = sampleLunarHeight(0, 0);
    const padEdgeY = sampleLunarHeight(2.5, -2.5);
    const rimY = sampleLunarHeight(9.1, 0);
    expect(Math.abs(centerY - padEdgeY)).toBeLessThan(0.35);
    expect(rimY).toBeGreaterThan(centerY + 1.5);

    // Sample a wider grid to confirm varied elevation (craters, rims, highlands)
    let minH = Infinity;
    let maxH = -Infinity;
    for (let x = -220; x <= 220; x += 14) {
      for (let z = -220; z <= 220; z += 14) {
        const h = sampleLunarHeight(x, z);
        if (h < minH) minH = h;
        if (h > maxH) maxH = h;
      }
    }
    expect(maxH - minH).toBeGreaterThan(8);
  });

  it('builds seamless adjacent chunk borders with matching elevation and normals plus anti-crack skirts', () => {
    const west = buildChunkMeshData({
      requestId: 1,
      cx: 0,
      cz: 0,
      lod: 0,
      seed: DEFAULT_WORLD_SEED,
      rockDensity: 20,
    });
    const east = buildChunkMeshData({
      requestId: 2,
      cx: 1,
      cz: 0,
      lod: 0,
      seed: DEFAULT_WORLD_SEED,
      rockDensity: 20,
    });

    const segs = LOD_SEGMENTS[0];
    const vertsPerSide = segs + 1;
    // Grid + 4 skirts
    expect(west.positions.length).toBe((vertsPerSide * vertsPerSide + vertsPerSide * 4) * 3);
    expect(west.rockMatrices.length).toBe(west.rockCount * 16);

    // Check every shared vertex along x = CHUNK_SIZE of west chunk vs x = 0 of east chunk
    for (let iz = 0; iz <= segs; iz++) {
      const wIdx = (iz * vertsPerSide + segs) * 3;
      const eIdx = (iz * vertsPerSide + 0) * 3;

      expect(west.positions[wIdx]).toBeCloseTo(CHUNK_SIZE, 5);
      expect(east.positions[eIdx]).toBeCloseTo(0, 5);
      expect(west.positions[wIdx + 1]).toBeCloseTo(east.positions[eIdx + 1], 5);
      expect(west.normals[wIdx]).toBeCloseTo(east.normals[eIdx], 5);
      expect(west.normals[wIdx + 1]).toBeCloseTo(east.normals[eIdx + 1], 5);
      expect(west.normals[wIdx + 2]).toBeCloseTo(east.normals[eIdx + 2], 5);
    }
  });

  it('maps chunk coordinates and LOD rings accurately', () => {
    expect(worldToChunkCoord(0)).toBe(0);
    expect(worldToChunkCoord(-0.1)).toBe(-1);
    expect(worldToChunkCoord(CHUNK_SIZE)).toBe(1);

    expect(computeDesiredLod(0, 0)).toBe(0);
    expect(computeDesiredLod(1, -1)).toBe(0);
    expect(computeDesiredLod(2, 0)).toBe(1);
    expect(computeDesiredLod(3, 1)).toBe(2);
  });
});
