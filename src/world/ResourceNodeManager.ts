import type { Scene } from '@babylonjs/core/scene';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';

import { ITEM_CATALOG, type ResourceKind } from '../survival/inventory';
import { DEFAULT_WORLD_SEED } from '../terrain/lunarHeightmap';
import { chunkKey, worldToChunkCoord } from '../terrain/TerrainChunkManager';
import { generateChunkResourceNodes, type ResourceNodeSpec } from './resourceNodes';

const RESOURCE_CHUNK_RADIUS = 2;
const MAX_MINE_DISTANCE = 4.6; // Physical rotary core drill contact reach
const TARGET_HIT_RADIUS = 1.15;
const MINING_DPS = 62; // ~1.6-2.0 s to drill through a vein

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
 * Streams 3D lunar resource veins around the Optimus robot, handles close-range drill targeting,
 * renders mechanical rotary drill impact sparks & rock/ice debris chips (no laser beam),
 * and tracks depleted node IDs for tiny delta saves.
 */
export class ResourceNodeManager {
  private readonly scene: Scene;
  private readonly worldSeed: number;
  private resourceSeed: number;
  private readonly loadedChunks = new Map<string, string[]>();
  private readonly activeNodes = new Map<string, ActiveResourceNode>();
  private readonly depletedIds = new Set<string>();

  private readonly regolithMat: PBRMaterial;
  private readonly iceMat: PBRMaterial;
  private readonly oreMat: PBRMaterial;
  private readonly debrisChips: Mesh[] = [];
  private readonly sparkMesh: Mesh;
  private readonly sparkMat: StandardMaterial;

  private centerCx = Number.NaN;
  private centerCz = Number.NaN;
  private drillEffectPhase = 0;

  constructor(
    scene: Scene,
    worldSeed: number = DEFAULT_WORLD_SEED,
    initialDepletedIds: string[] = [],
    resourceSeed: number = worldSeed,
  ) {
    this.scene = scene;
    this.worldSeed = worldSeed;
    this.resourceSeed = resourceSeed;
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

    // Mechanical rotary drill contact sparks + ejected mineral rock/ice chips (no laser beam!)
    this.sparkMat = new StandardMaterial('drillSparkMat', scene);
    this.sparkMat.emissiveColor = new Color3(1.0, 0.72, 0.25);
    this.sparkMat.disableLighting = true;
    this.sparkMat.alpha = 0.9;

    this.sparkMesh = MeshBuilder.CreateSphere(
      'drillContactSpark',
      { diameter: 0.18, segments: 8 },
      scene,
    );
    this.sparkMesh.material = this.sparkMat;
    this.sparkMesh.isPickable = false;
    this.sparkMesh.isVisible = false;

    for (let i = 0; i < 6; i++) {
      const chip = MeshBuilder.CreatePolyhedron(
        `drillDebrisChip_${i}`,
        { type: 1, size: 0.075 },
        scene,
      );
      chip.material = this.regolithMat;
      chip.isPickable = false;
      chip.isVisible = false;
      this.debrisChips.push(chip);
    }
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
          const specs = generateChunkResourceNodes(cx + dx, cz + dz, this.worldSeed, this.resourceSeed);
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

  private hideDrillEffects(): void {
    this.sparkMesh.isVisible = false;
    for (const chip of this.debrisChips) {
      chip.isVisible = false;
    }
  }

  /**
   * Applies mechanical rotary drill damage to the targeted deposit and animates
   * contact sparks and flying mineral/ice debris chips right at the boring point (no laser beam).
   * Returns a HarvestEvent when the vein breaks apart completely.
   */
  public updateMining(
    isMining: boolean,
    target: TargetedResourceNode | null,
    _drillOrigin: Vector3,
    dtSec: number,
  ): HarvestEvent | null {
    if (!isMining || !target) {
      this.hideDrillEffects();
      return null;
    }

    const active = this.activeNodes.get(target.id);
    if (!active) {
      this.hideDrillEffects();
      return null;
    }

    const hitPoint = active.mesh.position;
    this.drillEffectPhase += dtSec * 32;

    // Small mechanical friction flash at drill contact point
    this.sparkMesh.isVisible = true;
    this.sparkMesh.position.set(
      hitPoint.x + Math.sin(this.drillEffectPhase * 1.9) * 0.08,
      hitPoint.y + Math.cos(this.drillEffectPhase * 2.3) * 0.08,
      hitPoint.z + Math.sin(this.drillEffectPhase * 1.3) * 0.08,
    );
    this.sparkMesh.scaling.setAll(0.45 + Math.abs(Math.sin(this.drillEffectPhase * 1.7)) * 0.55);

    const chipMat =
      active.spec.kind === 'ice'
        ? this.iceMat
        : active.spec.kind === 'ore'
          ? this.oreMat
          : this.regolithMat;

    if (active.spec.kind === 'ice') {
      this.sparkMat.emissiveColor.set(0.55, 0.94, 1.0);
    } else if (active.spec.kind === 'ore') {
      this.sparkMat.emissiveColor.set(1.0, 0.68, 0.2);
    } else {
      this.sparkMat.emissiveColor.set(0.88, 0.84, 0.72);
    }

    // Eject mineral rock / ice chips radially in 1/6 g arcs around the drill contact point
    for (let i = 0; i < this.debrisChips.length; i++) {
      const chip = this.debrisChips[i];
      chip.isVisible = true;
      chip.material = chipMat;
      const cycle = ((this.drillEffectPhase * 0.14 + i / this.debrisChips.length) % 1 + 1) % 1;
      const angle = i * 1.047 + this.drillEffectPhase * 0.25;
      const radial = 0.16 + cycle * 0.75;
      const arcY = 0.1 + cycle * 0.62 - cycle * cycle * 0.58;
      chip.position.set(
        hitPoint.x + Math.cos(angle) * radial,
        hitPoint.y + arcY,
        hitPoint.z + Math.sin(angle) * radial,
      );
      chip.rotation.set(this.drillEffectPhase * 0.4 + i, this.drillEffectPhase * 0.5, i);
      const chipScale = Math.max(0.25, 1.15 - cycle * 0.9);
      chip.scaling.setAll(chipScale);
    }

    // Damage vein & shrink slightly with mechanical drill vibration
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
      this.hideDrillEffects();
      return event;
    }

    return null;
  }

  public getResourceSeed(): number {
    return this.resourceSeed;
  }

  public getDepletedNodeIds(): string[] {
    return Array.from(this.depletedIds);
  }

  /** Replaces depleted node deltas (and optionally resourceSeed) when loading a savegame. */
  public setDepletedNodeIds(
    ids: string[],
    playerX: number,
    playerZ: number,
    resourceSeed?: number,
  ): void {
    if (typeof resourceSeed === 'number' && Number.isFinite(resourceSeed)) {
      this.resourceSeed = Math.floor(resourceSeed);
    }
    this.depletedIds.clear();
    for (const id of ids) {
      this.depletedIds.add(id);
    }

    for (const node of this.activeNodes.values()) {
      node.mesh.dispose();
    }
    this.activeNodes.clear();
    this.loadedChunks.clear();
    this.hideDrillEffects();
    this.updateStreaming(playerX, playerZ, true);
  }

  /**
   * Regenerates all lunar resource deposits with a brand-new distribution seed
   * (used on permadeath restarts so the resource map starts completely fresh).
   */
  public regenerateWithSeed(newResourceSeed: number, playerX: number, playerZ: number): void {
    this.setDepletedNodeIds([], playerX, playerZ, newResourceSeed);
  }

  public dispose(): void {
    for (const node of this.activeNodes.values()) {
      node.mesh.dispose();
    }
    this.activeNodes.clear();
    this.loadedChunks.clear();
    for (const chip of this.debrisChips) {
      chip.dispose();
    }
    this.debrisChips.length = 0;
    this.sparkMesh.dispose();
    this.sparkMat.dispose();
    this.regolithMat.dispose();
    this.iceMat.dispose();
    this.oreMat.dispose();
  }
}
