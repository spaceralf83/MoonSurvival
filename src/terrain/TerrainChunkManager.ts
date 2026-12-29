import type { Scene } from '@babylonjs/core/scene';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import type { ShadowGenerator } from '@babylonjs/core/Lights/Shadows/shadowGenerator';
import { PhysicsAggregate } from '@babylonjs/core/Physics/v2/physicsAggregate';
import { PhysicsShapeType } from '@babylonjs/core/Physics/v2/IPhysicsEnginePlugin';
import '@babylonjs/core/Meshes/thinInstanceMesh';

import { QUALITY_PRESETS, type QualityLevel } from '../config/qualityPresets';
import { DEFAULT_WORLD_SEED } from './lunarHeightmap';
import {
  buildChunkMeshData,
  CHUNK_SIZE,
  type ChunkBuildRequest,
  type ChunkLod,
  type ChunkMeshPayload,
} from './chunkMeshBuilder';
import { createLunarMaterials, type LunarMaterialSet } from './regolithMaterial';

/** Chebyshev chunk radius around the player that gets active Havok collision meshes (3x3 = 9 chunks). */
const PHYSICS_CHUNK_RADIUS = 1;

interface ActiveChunk {
  key: string;
  cx: number;
  cz: number;
  lod: ChunkLod;
  mesh: Mesh;
  rockMesh: Mesh | null;
  physics: PhysicsAggregate | null;
}

export function chunkKey(cx: number, cz: number): string {
  return `${cx},${cz}`;
}

export function worldToChunkCoord(coord: number): number {
  return Math.floor(coord / CHUNK_SIZE);
}

export function computeDesiredLod(dx: number, dz: number): ChunkLod {
  const dist = Math.max(Math.abs(dx), Math.abs(dz));
  if (dist <= 1) return 0;
  if (dist <= 2) return 1;
  return 2;
}

/**
 * Streams procedural lunar heightmap chunks around the player using a Web Worker,
 * managing LOD transitions, anti-crack skirts, ThinInstances basalt rocks,
 * and near-field Havok mesh colliders.
 */
export class TerrainChunkManager {
  private readonly scene: Scene;
  private readonly seed: number;
  private readonly materials: LunarMaterialSet;
  private readonly rockBaseMesh: Mesh;
  private readonly chunks = new Map<string, ActiveChunk>();
  private readonly pendingKeys = new Map<string, { lod: ChunkLod; requestId: number }>();

  private worker: Worker | null = null;
  private quality: QualityLevel;
  private shadowGenerator: ShadowGenerator | null = null;
  private centerCx = Number.NaN;
  private centerCz = Number.NaN;
  private nextRequestId = 1;
  private disposed = false;

  constructor(
    scene: Scene,
    initialQuality: QualityLevel,
    shadowGenerator: ShadowGenerator | null,
    seed: number = DEFAULT_WORLD_SEED,
  ) {
    this.scene = scene;
    this.quality = initialQuality;
    this.shadowGenerator = shadowGenerator;
    this.seed = seed;
    this.materials = createLunarMaterials(scene);

    // Hidden prototype geometry cloned per chunk for GPU ThinInstances basalt rocks
    this.rockBaseMesh = MeshBuilder.CreatePolyhedron('lunarRockTemplate', { type: 1, size: 0.42 }, scene);
    this.rockBaseMesh.material = this.materials.rockMaterial;
    this.rockBaseMesh.isVisible = false;
    this.rockBaseMesh.isPickable = false;

    this.initWorker();
  }

  private initWorker(): void {
    if (typeof Worker === 'undefined') return;
    try {
      this.worker = new Worker(new URL('./terrainWorker.ts', import.meta.url), { type: 'module' });
      this.worker.onmessage = (event: MessageEvent<ChunkMeshPayload>) => {
        if (this.disposed) return;
        this.handleWorkerPayload(event.data);
      };
      this.worker.onerror = (err) => {
        console.warn('[MoonSurvival] Terrain worker error, falling back to sync build:', err);
        this.worker?.terminate();
        this.worker = null;
      };
    } catch {
      this.worker = null;
    }
  }

  /**
   * Synchronously constructs the 4 chunks meeting at origin (0, 0) so the landing pad
   * and player have immediate seamless terrain & Havok collision on frame 0.
   */
  public ensureSpawnChunkReady(): void {
    const preset = QUALITY_PRESETS[this.quality];
    const originCoords: ReadonlyArray<[number, number]> = [
      [0, 0],
      [-1, 0],
      [0, -1],
      [-1, -1],
    ];
    for (const [cx, cz] of originCoords) {
      const payload = buildChunkMeshData({
        requestId: this.nextRequestId++,
        cx,
        cz,
        lod: 0,
        seed: this.seed,
        rockDensity: preset.rockInstances,
      });
      this.mountChunk(payload, true);
    }
  }

  /**
   * Streams chunks in/out around the player's current world position (x, z).
   */
  public update(playerX: number, playerZ: number, forceRefresh = false): void {
    const cx = worldToChunkCoord(playerX);
    const cz = worldToChunkCoord(playerZ);

    if (!forceRefresh && cx === this.centerCx && cz === this.centerCz) {
      return;
    }

    this.centerCx = cx;
    this.centerCz = cz;

    const preset = QUALITY_PRESETS[this.quality];
    const radius = preset.chunkRadius;

    // 1. Collect desired chunks sorted nearest-first so close terrain loads first
    const desired = new Map<string, { cx: number; cz: number; lod: ChunkLod; distSq: number }>();
    for (let dz = -radius; dz <= radius; dz++) {
      for (let dx = -radius; dx <= radius; dx++) {
        const targetCx = cx + dx;
        const targetCz = cz + dz;
        const key = chunkKey(targetCx, targetCz);
        desired.set(key, {
          cx: targetCx,
          cz: targetCz,
          lod: computeDesiredLod(dx, dz),
          distSq: dx * dx + dz * dz,
        });
      }
    }

    // 2. Dispose chunks outside radius
    for (const [key, chunk] of this.chunks.entries()) {
      if (!desired.has(key)) {
        this.disposeChunk(chunk);
        this.chunks.delete(key);
      } else {
        // Sync near-field Havok collider state when player crosses chunk boundaries
        const shouldHavePhysics =
          Math.abs(chunk.cx - cx) <= PHYSICS_CHUNK_RADIUS &&
          Math.abs(chunk.cz - cz) <= PHYSICS_CHUNK_RADIUS;
        this.syncChunkPhysics(chunk, shouldHavePhysics);
      }
    }

    // Clear stale pending entries no longer desired
    for (const key of this.pendingKeys.keys()) {
      if (!desired.has(key)) {
        this.pendingKeys.delete(key);
      }
    }

    // 3. Queue missing or LOD-changed chunks nearest-first
    const sortedTargets = Array.from(desired.values()).sort((a, b) => a.distSq - b.distSq);
    for (const target of sortedTargets) {
      const key = chunkKey(target.cx, target.cz);
      const existing = this.chunks.get(key);
      if (existing && existing.lod === target.lod && !forceRefresh) {
        continue;
      }

      const pending = this.pendingKeys.get(key);
      if (pending && pending.lod === target.lod && !forceRefresh) {
        continue;
      }

      const requestId = this.nextRequestId++;
      this.pendingKeys.set(key, { lod: target.lod, requestId });

      const request: ChunkBuildRequest = {
        requestId,
        cx: target.cx,
        cz: target.cz,
        lod: target.lod,
        seed: this.seed,
        rockDensity: preset.rockInstances,
      };

      if (this.worker) {
        this.worker.postMessage(request);
      } else {
        const payload = buildChunkMeshData(request);
        this.handleWorkerPayload(payload);
      }
    }
  }

  private handleWorkerPayload(payload: ChunkMeshPayload): void {
    const key = chunkKey(payload.cx, payload.cz);
    const pending = this.pendingKeys.get(key);
    if (!pending || pending.requestId !== payload.requestId) {
      // Stale result from an older camera position or quality change -> drop cleanly
      return;
    }
    this.pendingKeys.delete(key);

    const needsPhysics =
      !Number.isNaN(this.centerCx) &&
      Math.abs(payload.cx - this.centerCx) <= PHYSICS_CHUNK_RADIUS &&
      Math.abs(payload.cz - this.centerCz) <= PHYSICS_CHUNK_RADIUS;

    this.mountChunk(payload, needsPhysics);
  }

  private mountChunk(payload: ChunkMeshPayload, attachPhysics: boolean): void {
    const key = chunkKey(payload.cx, payload.cz);
    const previous = this.chunks.get(key);
    if (previous) {
      this.disposeChunk(previous);
      this.chunks.delete(key);
    }

    const mesh = new Mesh(`lunarChunk_${key}_lod${payload.lod}`, this.scene);
    const vertexData = new VertexData();
    vertexData.positions = payload.positions;
    vertexData.normals = payload.normals;
    vertexData.uvs = payload.uvs;
    vertexData.colors = payload.colors;
    vertexData.indices = payload.indices;
    vertexData.applyToMesh(mesh, false);

    mesh.position.set(payload.cx * CHUNK_SIZE, 0, payload.cz * CHUNK_SIZE);
    mesh.material = this.materials.regolithMaterial;
    mesh.useVertexColors = true;
    mesh.receiveShadows = true;
    mesh.freezeWorldMatrix();

    let rockMesh: Mesh | null = null;
    if (payload.rockCount > 0) {
      rockMesh = this.rockBaseMesh.clone(`lunarRocks_${key}`, null, true);
      if (rockMesh) {
        rockMesh.isVisible = true;
        rockMesh.isPickable = false;
        rockMesh.position.set(payload.cx * CHUNK_SIZE, 0, payload.cz * CHUNK_SIZE);
        rockMesh.receiveShadows = true;
        rockMesh.thinInstanceSetBuffer('matrix', payload.rockMatrices, 16, true);
        rockMesh.freezeWorldMatrix();

        if (this.shadowGenerator && QUALITY_PRESETS[this.quality].castRockShadows) {
          this.shadowGenerator.addShadowCaster(rockMesh, false);
        }
      }
    }

    const chunk: ActiveChunk = {
      key,
      cx: payload.cx,
      cz: payload.cz,
      lod: payload.lod,
      mesh,
      rockMesh,
      physics: null,
    };

    if (attachPhysics) {
      this.syncChunkPhysics(chunk, true);
    }

    this.chunks.set(key, chunk);
  }

  private syncChunkPhysics(chunk: ActiveChunk, shouldHavePhysics: boolean): void {
    if (shouldHavePhysics && !chunk.physics) {
      chunk.physics = new PhysicsAggregate(
        chunk.mesh,
        PhysicsShapeType.MESH,
        { mass: 0, restitution: 0.08, friction: 0.92 },
        this.scene,
      );
    } else if (!shouldHavePhysics && chunk.physics) {
      chunk.physics.dispose();
      chunk.physics = null;
    }
  }

  private disposeChunk(chunk: ActiveChunk): void {
    if (chunk.physics) {
      chunk.physics.dispose();
      chunk.physics = null;
    }
    if (chunk.rockMesh) {
      if (this.shadowGenerator) {
        this.shadowGenerator.removeShadowCaster(chunk.rockMesh, false);
      }
      chunk.rockMesh.dispose();
      chunk.rockMesh = null;
    }
    chunk.mesh.dispose();
  }

  public applyQuality(quality: QualityLevel, shadowGenerator: ShadowGenerator | null): void {
    this.quality = quality;
    this.shadowGenerator = shadowGenerator;

    if (!Number.isNaN(this.centerCx) && !Number.isNaN(this.centerCz)) {
      this.update((this.centerCx + 0.5) * CHUNK_SIZE, (this.centerCz + 0.5) * CHUNK_SIZE, true);
    }
  }

  public getStats(): { loadedChunks: number; physicsChunks: number } {
    let physicsChunks = 0;
    for (const chunk of this.chunks.values()) {
      if (chunk.physics) physicsChunks += 1;
    }
    return {
      loadedChunks: this.chunks.size,
      physicsChunks,
    };
  }

  public dispose(): void {
    this.disposed = true;
    this.worker?.terminate();
    this.worker = null;
    this.pendingKeys.clear();
    for (const chunk of this.chunks.values()) {
      this.disposeChunk(chunk);
    }
    this.chunks.clear();
    this.rockBaseMesh.dispose();
    this.materials.dispose();
  }
}
