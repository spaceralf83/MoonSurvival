import { DEFAULT_WORLD_SEED, hash2D, sampleLunarSurface } from './lunarHeightmap';

export const CHUNK_SIZE = 64;

export type ChunkLod = 0 | 1 | 2;

export const LOD_SEGMENTS: Record<ChunkLod, number> = {
  0: 32, // 2.0 m spacing (near player + physics mesh)
  1: 16, // 4.0 m spacing (mid range)
  2: 8,  // 8.0 m spacing (far horizon)
};

export interface ChunkBuildRequest {
  requestId: number;
  cx: number;
  cz: number;
  lod: ChunkLod;
  seed: number;
  rockDensity: number;
}

export interface ChunkMeshPayload {
  requestId: number;
  cx: number;
  cz: number;
  lod: ChunkLod;
  positions: Float32Array;
  normals: Float32Array;
  uvs: Float32Array;
  colors: Float32Array;
  indices: Uint32Array;
  /** Packed 4x4 column-major transform matrices (16 floats each) for basalt rock ThinInstances. */
  rockMatrices: Float32Array;
  rockCount: number;
}

const SKIRT_DROP = 4.0;

/**
 * Builds a complete chunk geometry (with anti-crack edge skirts, analytical normals,
 * semi-realistic regolith vertex colors, and deterministic basalt rock ThinInstance matrices).
 */
export function buildChunkMeshData(req: ChunkBuildRequest): ChunkMeshPayload {
  const { cx, cz, lod, seed = DEFAULT_WORLD_SEED, rockDensity } = req;
  const segs = LOD_SEGMENTS[lod];
  const vertsPerSide = segs + 1;
  const gridVertCount = vertsPerSide * vertsPerSide;
  // 4 edge skirts (each has vertsPerSide vertices dropped below the edge)
  const skirtVertCount = vertsPerSide * 4;
  const totalVerts = gridVertCount + skirtVertCount;

  const gridQuadCount = segs * segs;
  const skirtQuadCount = segs * 4;
  const totalIndices = (gridQuadCount + skirtQuadCount) * 6;

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const uvs = new Float32Array(totalVerts * 2);
  const colors = new Float32Array(totalVerts * 4);
  const indices = new Uint32Array(totalIndices);

  const worldOriginX = cx * CHUNK_SIZE;
  const worldOriginZ = cz * CHUNK_SIZE;
  const step = CHUNK_SIZE / segs;
  const eps = Math.max(0.6, step * 0.45);
  const uvTileScale = 1 / 6.0; // Repeats 512px micro-regolith texture every 6 meters

  // 1. Sample grid vertices, analytical normals (seamless across chunk borders!), UVs & vertex tint
  for (let iz = 0; iz <= segs; iz++) {
    const localZ = iz * step;
    const worldZ = worldOriginZ + localZ;
    for (let ix = 0; ix <= segs; ix++) {
      const localX = ix * step;
      const worldX = worldOriginX + localX;
      const vIdx = iz * vertsPerSide + ix;

      const center = sampleLunarSurface(worldX, worldZ, seed);
      const hL = sampleLunarSurface(worldX - eps, worldZ, seed).height;
      const hR = sampleLunarSurface(worldX + eps, worldZ, seed).height;
      const hD = sampleLunarSurface(worldX, worldZ - eps, seed).height;
      const hU = sampleLunarSurface(worldX, worldZ + eps, seed).height;

      // Analytical surface normal from world-space central differences -> zero seam discontinuities!
      const dx = (hR - hL) / (2 * eps);
      const dz = (hU - hD) / (2 * eps);
      const invLen = 1 / Math.hypot(-dx, 1, -dz);
      const nx = -dx * invLen;
      const ny = invLen;
      const nz = -dz * invLen;

      const pOff = vIdx * 3;
      positions[pOff] = localX;
      positions[pOff + 1] = center.height;
      positions[pOff + 2] = localZ;

      normals[pOff] = nx;
      normals[pOff + 1] = ny;
      normals[pOff + 2] = nz;

      const uOff = vIdx * 2;
      uvs[uOff] = worldX * uvTileScale;
      uvs[uOff + 1] = worldZ * uvTileScale;

      // Semi-realistic lunar regolith tinting:
      // - Steep crater walls expose slightly darker basalt bedrock
      // - Raised ejecta rims & highlands are slightly brighter fresh dust
      // - Deep crater floors gather slightly darker fine regolith
      const slope = 1 - ny; // 0 = flat, ~0.4 = steep crater wall
      const rimBright = Math.max(0, center.craterDelta) * 0.045;
      const floorDark = Math.min(0, center.craterDelta) * 0.018;
      const shade = Math.max(
        0.58,
        Math.min(1.12, 0.84 + center.highlandFactor * 0.14 + rimBright + floorDark - slope * 0.42),
      );

      const cOff = vIdx * 4;
      colors[cOff] = shade;
      colors[cOff + 1] = shade * 1.005;
      colors[cOff + 2] = Math.min(1.15, shade * 1.02);
      colors[cOff + 3] = 1.0;
    }
  }

  // 2. Main terrain grid indices (clockwise/left-handed upward-facing winding for Babylon.js)
  let iPtr = 0;
  for (let iz = 0; iz < segs; iz++) {
    for (let ix = 0; ix < segs; ix++) {
      const a = iz * vertsPerSide + ix;
      const b = a + 1;
      const c = a + vertsPerSide;
      const d = c + 1;

      indices[iPtr++] = a;
      indices[iPtr++] = b;
      indices[iPtr++] = c;

      indices[iPtr++] = b;
      indices[iPtr++] = d;
      indices[iPtr++] = c;
    }
  }

  // 3. Anti-crack skirt strips along all 4 chunk borders
  let skirtCursor = gridVertCount;

  const appendSkirt = (edgeIndices: number[], flipWinding: boolean) => {
    const baseSkirt = skirtCursor;
    for (let k = 0; k < edgeIndices.length; k++) {
      const src = edgeIndices[k];
      const dst = skirtCursor++;
      positions[dst * 3] = positions[src * 3];
      positions[dst * 3 + 1] = positions[src * 3 + 1] - SKIRT_DROP;
      positions[dst * 3 + 2] = positions[src * 3 + 2];

      normals[dst * 3] = normals[src * 3];
      normals[dst * 3 + 1] = normals[src * 3 + 1];
      normals[dst * 3 + 2] = normals[src * 3 + 2];

      uvs[dst * 2] = uvs[src * 2];
      uvs[dst * 2 + 1] = uvs[src * 2 + 1];

      colors[dst * 4] = colors[src * 4] * 0.85;
      colors[dst * 4 + 1] = colors[src * 4 + 1] * 0.85;
      colors[dst * 4 + 2] = colors[src * 4 + 2] * 0.85;
      colors[dst * 4 + 3] = 1.0;
    }

    for (let k = 0; k < edgeIndices.length - 1; k++) {
      const top0 = edgeIndices[k];
      const top1 = edgeIndices[k + 1];
      const bot0 = baseSkirt + k;
      const bot1 = baseSkirt + k + 1;

      if (flipWinding) {
        indices[iPtr++] = top0;
        indices[iPtr++] = bot0;
        indices[iPtr++] = top1;

        indices[iPtr++] = top1;
        indices[iPtr++] = bot0;
        indices[iPtr++] = bot1;
      } else {
        indices[iPtr++] = top0;
        indices[iPtr++] = top1;
        indices[iPtr++] = bot0;

        indices[iPtr++] = top1;
        indices[iPtr++] = bot1;
        indices[iPtr++] = bot0;
      }
    }
  };

  const southEdge: number[] = [];
  const northEdge: number[] = [];
  const westEdge: number[] = [];
  const eastEdge: number[] = [];
  for (let k = 0; k <= segs; k++) {
    southEdge.push(k); // iz = 0
    northEdge.push(segs * vertsPerSide + k); // iz = segs
    westEdge.push(k * vertsPerSide); // ix = 0
    eastEdge.push(k * vertsPerSide + segs); // ix = segs
  }

  appendSkirt(southEdge, true);
  appendSkirt(northEdge, false);
  appendSkirt(westEdge, false);
  appendSkirt(eastEdge, true);

  // 4. Deterministic basalt rock ThinInstance matrices (only on LOD 0 & LOD 1 for performance)
  const targetRocks = lod === 0 ? rockDensity : lod === 1 ? Math.floor(rockDensity * 0.45) : 0;
  const rockMatrices = new Float32Array(targetRocks * 16);
  let rockCount = 0;

  if (targetRocks > 0) {
    const chunkSeed = seed + Math.imul(cx, 73856093) ^ Math.imul(cz, 19349663);
    for (let i = 0; i < targetRocks; i++) {
      const rxLocal = hash2D(i, 1, chunkSeed) * CHUNK_SIZE;
      const rzLocal = hash2D(i, 2, chunkSeed) * CHUNK_SIZE;
      const rx = worldOriginX + rxLocal;
      const rz = worldOriginZ + rzLocal;

      // Keep landing pad center clear of boulders
      if (Math.hypot(rx, rz) < 6.5) continue;

      const surface = sampleLunarSurface(rx, rz, seed);
      const rScale = hash2D(i, 3, chunkSeed);
      // Slight boulder clustering / larger rocks near crater rims
      const rimBoost = surface.craterDelta > 0.25 ? 1.35 : 1.0;
      const baseScale = (0.18 + Math.pow(rScale, 2.5) * 1.95) * rimBoost;
      const sx = baseScale * (0.7 + hash2D(i, 4, chunkSeed) * 0.6);
      const sy = baseScale * (0.42 + hash2D(i, 5, chunkSeed) * 0.48);
      const sz = baseScale * (0.7 + hash2D(i, 6, chunkSeed) * 0.6);

      const yaw = hash2D(i, 7, chunkSeed) * Math.PI * 2;
      const pitch = (hash2D(i, 8, chunkSeed) - 0.5) * 0.6;
      const roll = (hash2D(i, 9, chunkSeed) - 0.5) * 0.6;

      // Compose TRS column-major 4x4 matrix directly without Babylon dependency
      const cy = Math.cos(yaw);
      const syaw = Math.sin(yaw);
      const cp = Math.cos(pitch);
      const sp = Math.sin(pitch);
      const cr = Math.cos(roll);
      const sr = Math.sin(roll);

      // Rotation matrix (Y * X * Z) scaled by (sx, sy, sz)
      const m00 = (cy * cr + syaw * sp * sr) * sx;
      const m01 = (cp * sr) * sx;
      const m02 = (-syaw * cr + cy * sp * sr) * sx;

      const m10 = (-cy * sr + syaw * sp * cr) * sy;
      const m11 = (cp * cr) * sy;
      const m12 = (syaw * sr + cy * sp * cr) * sy;

      const m20 = (syaw * cp) * sz;
      const m21 = (-sp) * sz;
      const m22 = (cy * cp) * sz;

      const off = rockCount * 16;
      rockMatrices[off] = m00;
      rockMatrices[off + 1] = m01;
      rockMatrices[off + 2] = m02;
      rockMatrices[off + 3] = 0;

      rockMatrices[off + 4] = m10;
      rockMatrices[off + 5] = m11;
      rockMatrices[off + 6] = m12;
      rockMatrices[off + 7] = 0;

      rockMatrices[off + 8] = m20;
      rockMatrices[off + 9] = m21;
      rockMatrices[off + 10] = m22;
      rockMatrices[off + 11] = 0;

      rockMatrices[off + 12] = rxLocal;
      rockMatrices[off + 13] = surface.height + sy * 0.14;
      rockMatrices[off + 14] = rzLocal;
      rockMatrices[off + 15] = 1;

      rockCount += 1;
    }
  }

  return {
    requestId: req.requestId,
    cx,
    cz,
    lod,
    positions,
    normals,
    uvs,
    colors,
    indices,
    rockMatrices: rockCount === targetRocks ? rockMatrices : rockMatrices.slice(0, rockCount * 16),
    rockCount,
  };
}
