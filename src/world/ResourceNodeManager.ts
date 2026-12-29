import type { Scene } from '@babylonjs/core/scene';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';

import { ITEM_CATALOG, type ResourceKind } from '../survival/inventory';
import { DEFAULT_WORLD_SEED } from '../terrain/lunarHeightmap';
import { chunkKey, worldToChunkCoord } from '../terrain/TerrainChunkManager';
import { generateChunkResourceNodes, type ResourceNodeSpec } from './resourceNodes';

const RESOURCE_CHUNK_RADIUS = 2;
const MAX_MINE_DISTANCE = 7.5;
const TARGET_HIT_RADIUS = 1.15;
const MINING_DPS = 62; // ~1.5-2.0 s to harvest a vein

export interface TargetedResourceNode {
  id: string;
  kind: ResourceKind;
  name: string;
  distance: number;
  hpPercent: number;
  yieldAmount: number;
}

export interface HarvestEvent {
  nodeId: string;
  kind: ResourceKind;
  amount: number;
}

interface ActiveResourceNode {
  spec: ResourceNodeSpec;
  hp: number;
  mesh: Mesh;
}

/**
 * Streams 3D lunar resource veins around the player, handles fast ray-sphere targeting,
 * renders the glowing EVA mining laser beam, and tracks depleted node IDs for tiny delta saves.
 */
export class ResourceNodeManager {
  private readonly scene: Scene;
  private readonly seed: number;
  private readonly loadedChunks = new Map<string, string[]>();
  private readonly activeNodes = new Map<string, ActiveResourceNode>();
  private readonly depletedIds = new Set<string>();

  private readonly regolithMat: PBRMaterial;
  private readonly iceMat: PBRMaterial;
  private readonly oreMat: PBRMaterial;
  private readonly beamMesh: Mesh;
  private readonly sparkMesh: Mesh;
  private readonly beamMat: StandardMaterial;

  private centerCx = Number.NaN;
  private centerCz = Number.NaN;
  private beamPulse = 0;

  constructor(scene: Scene, seed: number = DEFAULT_WORLD_SEED, initialDepletedIds: string[] = []) {
    this.scene = scene;
    this.seed = seed;
    for (const id of initialDepletedIds) {
      this.depletedIds.add(id);
    }

    // Distinct semi-realistic PBR materials for each resource type
    this.regolithMat = new PBRMaterial('nodeRegolithMat', scene);
    this.regolithMat.albedoColor = new Color3(0.68, 0.7, 0.74);
    this.regolithMat.emissiveColor = new Color3(0.04, 0.05, 0.06);
    this.regolithMat.metallic = 0.05;
    this.regolithMat.roughness = 0.88;

    this.iceMat = new PBRMaterial('nodeIceMat', scene);
    this.iceMat.albedoColor = new Color3(0.62, 0.92, 1.0);
    this.iceMat.emissiveColor = new Color3(0.14, 0.45, 0.62);
    this.iceMat.metallic = 0.12;
    this.iceMat.roughness = 0.22;

    this.oreMat = new PBRMaterial('nodeOreMat', scene);
    this.oreMat.albedoColor = new Color3(0.45, 0.34, 0.22);
    this.oreMat.emissiveColor = new Color3(0.24, 0.13, 0.03);
    this.oreMat.metallic = 0.78;
    this.oreMat.roughness = 0.35;

    // EVA Mining Laser Beam (unit height cylinder stretched between tool origin and hit point)
    this.beamMat = new StandardMaterial('miningBeamMat', scene);
    this.beamMat.emissiveColor = new Color3(0.25, 0.85, 1.0);
    this.beamMat.disableLighting = true;
    this.beamMat.alpha = 0.88;

    this.beamMesh = MeshBuilder.CreateCylinder(
      'evaMiningBeam',
      { height: 1, diameter: 0.045, tessellation: 8 },
      scene,
    );
    this.beamMesh.material = this.beamMat;
    this.beamMesh.isPickable = false;
    this.beamMesh.isVisible = false;

    this.sparkMesh = MeshBuilder.CreateSphere(
      'evaMiningSpark',
      { diameter: 0.24, segments: 8 },
      scene,
    );
    this.sparkMesh.material = this.beamMat;
    this.sparkMesh.isPickable = false;
    this.sparkMesh.isVisible = false;
  }

  private createNodeMesh(spec: ResourceNodeSpec): Mesh {
    let mesh: Mesh;
    if (spec.kind === 'ice') {
      // Tall sharp crystalline prism cluster
      mesh = MeshBuilder.CreateCylinder(
        `res_${spec.id}`,
        { diameterTop: 0.08, diameterBottom: 0.95, height: 1.35, tessellation: 6 },
        this.scene,
      );
      mesh.material = this.iceMat;
      mesh.position.set(spec.x, spec.y + 0.55 * spec.scale, spec.z);
    } else if (spec.kind === 'ore') {
      // Faceted metallic ilmenite outcrop
      mesh = MeshBuilder.CreatePolyhedron(
        `res_${spec.id}`,
        { type: 2, size: 0.68 },
        this.scene,
      );
      mesh.material = this.oreMat;
      mesh.position.set(spec.x, spec.y + 0.45 * spec.scale, spec.z);
    } else {
      // Wide silicate regolith mound
      mesh = MeshBuilder.CreatePolyhedron(
        `res_${spec.id}`,
        { type: 1, size: 0.72 },
        this.scene,
      );
      mesh.material = this.regolithMat;
      mesh.scaling.set(1.25 * spec.scale, 0.72 * spec.scale, 1.15 * spec.scale);
      mesh.position.set(spec.x, spec.y + 0.34 * spec.scale, spec.z);
      mesh.rotation.y = spec.rotationY;
      mesh.receiveShadows = true;
      mesh.isPickable = false;
      return mesh;
    }

    mesh.scaling.setAll(spec.scale);
    mesh.rotation.y = spec.rotationY;
    mesh.receiveShadows = true;
    mesh.isPickable = false;
    return mesh;
  }

  public updateStreaming(playerX: number, playerZ: number, force = false): void {
    const cx = worldToChunkCoord(playerX);
    const cz = worldToChunkCoord(playerZ);
    if (!force && cx === this.centerCx && cz === this.centerCz) return;

    this.centerCx = cx;
    this.centerCz = cz;

    const desired = new Set<string>();
    for (let dz = -RESOURCE_CHUNK_RADIUS; dz <= RESOURCE_CHUNK_RADIUS; dz++) {
      for (let dx = -RESOURCE_CHUNK_RADIUS; dx <= RESOURCE_CHUNK_RADIUS; dx++) {
        const key = chunkKey(cx + dx, cz + dz);
        desired.add(key);

        if (!this.loadedChunks.has(key)) {
          const specs = generateChunkResourceNodes(cx + dx, cz + dz, this.seed);
          const ids: string[] = [];
          for (const spec of specs) {
            if (this.depletedIds.has(spec.id)) continue;
            const mesh = this.createNodeMesh(spec);
            this.activeNodes.set(spec.id, { spec, hp: spec.maxHp, mesh });
            ids.push(spec.id);
          }
          this.loadedChunks.set(key, ids);
        }
      }
    }

    // Unload distant resource chunks
    for (const [key, ids] of this.loadedChunks.entries()) {
      if (!desired.has(key)) {
        for (const id of ids) {
          const node = this.activeNodes.get(id);
          if (node) {
            node.mesh.dispose();
            this.activeNodes.delete(id);
          }
        }
        this.loadedChunks.delete(key);
      }
    }
  }

  /**
   * Fast analytic ray-sphere targeting from the EVA visor camera to nearby resource veins.
   */
  public findTargetedNode(rayOrigin: Vector3, rayDir: Vector3): TargetedResourceNode | null {
    let best: ActiveResourceNode | null = null;
    let bestDist = MAX_MINE_DISTANCE;

    for (const node of this.activeNodes.values()) {
      const center = node.mesh.position;
      const ox = center.x - rayOrigin.x;
      const oy = center.y - rayOrigin.y;
      const oz = center.z - rayOrigin.z;

      const proj = ox * rayDir.x + oy * rayDir.y + oz * rayDir.z;
      if (proj < 0.4 || proj > bestDist) continue;

      const perpSq = ox * ox + oy * oy + oz * oz - proj * proj;
      const hitRadius = TARGET_HIT_RADIUS * Math.max(0.85, node.spec.scale);
      if (perpSq <= hitRadius * hitRadius) {
        bestDist = proj;
        best = node;
      }
    }

    if (!best) return null;
    return {
      id: best.spec.id,
      kind: best.spec.kind,
      name: ITEM_CATALOG[best.spec.kind].name,
      distance: Math.round(bestDist * 10) / 10,
      hpPercent: Math.max(0, Math.round((best.hp / best.spec.maxHp) * 100)),
      yieldAmount: best.spec.yieldAmount,
    };
  }

  /**
   * Applies mining laser damage to the targeted node and updates the 3D beam visual.
   * Returns a HarvestEvent when the vein breaks apart completely.
   */
  public updateMining(
    isMining: boolean,
    target: TargetedResourceNode | null,
    beamOrigin: Vector3,
    dtSec: number,
  ): HarvestEvent | null {
    if (!isMining || !target) {
      this.beamMesh.isVisible = false;
      this.sparkMesh.isVisible = false;
      return null;
    }

    const active = this.activeNodes.get(target.id);
    if (!active) {
      this.beamMesh.isVisible = false;
      this.sparkMesh.isVisible = false;
      return null;
    }

    // Position and orient glowing laser beam from right-hand EVA tool to target vein
    const hitPoint = active.mesh.position;
    const diff = hitPoint.subtract(beamOrigin);
    const length = diff.length();
    if (length > 0.1) {
      this.beamPulse += dtSec * 28;
      const pulseScale = 0.85 + Math.sin(this.beamPulse) * 0.25;

      this.beamMesh.isVisible = true;
      this.beamMesh.position.copyFrom(beamOrigin).addInPlace(hitPoint).scaleInPlace(0.5);
      this.beamMesh.scaling.set(pulseScale, length, pulseScale);

      const dir = diff.scale(1 / length);
      const up = Vector3.Up();
      const dot = Vector3.Dot(up, dir);
      if (Math.abs(dot) > 0.999) {
        this.beamMesh.rotationQuaternion = Quaternion.Identity();
      } else {
        const axis = Vector3.Cross(up, dir).normalize();
        const angle = Math.acos(Math.max(-1, Math.min(1, dot)));
        this.beamMesh.rotationQuaternion = Quaternion.RotationAxis(axis, angle);
      }

      this.sparkMesh.isVisible = true;
      this.sparkMesh.position.copyFrom(hitPoint);
      this.sparkMesh.scaling.setAll(0.75 + Math.abs(Math.sin(this.beamPulse * 1.4)) * 0.65);

      // Tint beam slightly toward the resource being mined
      if (active.spec.kind === 'ice') {
        this.beamMat.emissiveColor.set(0.3, 0.92, 1.0);
      } else if (active.spec.kind === 'ore') {
        this.beamMat.emissiveColor.set(1.0, 0.65, 0.22);
      } else {
        this.beamMat.emissiveColor.set(0.65, 0.88, 1.0);
      }
    }

    // Damage vein & shrink slightly with jitter feedback
    active.hp -= MINING_DPS * dtSec;
    const ratio = Math.max(0.25, active.hp / active.spec.maxHp);
    const s = active.spec.scale * (0.45 + 0.55 * ratio);
    if (active.spec.kind === 'regolith') {
      active.mesh.scaling.set(1.25 * s, 0.72 * s, 1.15 * s);
    } else {
      active.mesh.scaling.setAll(s);
    }

    if (active.hp <= 0) {
      const event: HarvestEvent = {
        nodeId: active.spec.id,
        kind: active.spec.kind,
        amount: active.spec.yieldAmount,
      };
      this.depletedIds.add(active.spec.id);
      active.mesh.dispose();
      this.activeNodes.delete(active.spec.id);
      this.beamMesh.isVisible = false;
      this.sparkMesh.isVisible = false;
      return event;
    }

    return null;
  }

  public getDepletedNodeIds(): string[] {
    return Array.from(this.depletedIds);
  }

  /** Replaces depleted node deltas (e.g. when loading a savegame or importing `.moonsave`). */
  public setDepletedNodeIds(ids: string[], playerX: number, playerZ: number): void {
    this.depletedIds.clear();
    for (const id of ids) {
      this.depletedIds.add(id);
    }

    for (const node of this.activeNodes.values()) {
      node.mesh.dispose();
    }
    this.activeNodes.clear();
    this.loadedChunks.clear();
    this.updateStreaming(playerX, playerZ, true);
  }

  public dispose(): void {
    for (const node of this.activeNodes.values()) {
      node.mesh.dispose();
    }
    this.activeNodes.clear();
    this.loadedChunks.clear();
    this.beamMesh.dispose();
    this.sparkMesh.dispose();
    this.beamMat.dispose();
    this.regolithMat.dispose();
    this.iceMat.dispose();
    this.oreMat.dispose();
  }
}
