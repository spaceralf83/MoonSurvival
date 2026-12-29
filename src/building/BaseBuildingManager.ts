import type { Scene } from '@babylonjs/core/scene';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { ShadowGenerator } from '@babylonjs/core/Lights/Shadows/shadowGenerator';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { PhysicsAggregate } from '@babylonjs/core/Physics/v2/physicsAggregate';
import { PhysicsShapeType } from '@babylonjs/core/Physics/v2/IPhysicsEnginePlugin';

import { DEFAULT_WORLD_SEED } from '../terrain/lunarHeightmap';
import {
  MODULE_CATALOG,
  type ModuleKind,
  type PlacedModuleRecord,
} from './baseCatalog';
import {
  computeBuildPlacement,
  findTargetedPlacedModule,
  type PlacementCandidate,
} from './snapping';
import type { BaseLink } from './baseSimulation';

interface BuiltModuleVisual {
  record: PlacedModuleRecord;
  root: TransformNode;
  colliderMesh: Mesh;
  aggregate: PhysicsAggregate;
  shadowMeshes: Mesh[];
}

/**
 * Manages 3D lunar base construction:
 * - Semi-realistic multi-part procedural PBR meshes for all 6 module types
 * - Translucent snapping ghost preview (cyan/emerald when valid, rose when blocked)
 * - Static Havok Physics V2 colliders for every built structure
 * - Visible glowing power/oxygen conduit links between nearby base modules
 */
export class BaseBuildingManager {
  private readonly scene: Scene;
  private readonly seed: number;
  private readonly built = new Map<string, BuiltModuleVisual>();

  // Shared PBR materials
  private readonly hullWhiteMat: PBRMaterial;
  private readonly hullDarkMat: PBRMaterial;
  private readonly solarBlueMat: PBRMaterial;
  private readonly copperAccentMat: PBRMaterial;
  private readonly cyanGlowMat: StandardMaterial;
  private readonly amberGlowMat: StandardMaterial;
  private readonly ghostValidMat: StandardMaterial;
  private readonly ghostInvalidMat: StandardMaterial;

  private shadowGenerator: ShadowGenerator | null;
  private ghostRoot: TransformNode | null = null;
  private ghostKind: ModuleKind | null = null;
  private ghostMeshes: Mesh[] = [];
  private conduitPipes: Mesh[] = [];
  private moduleCounter = 1;

  constructor(
    scene: Scene,
    shadowGenerator: ShadowGenerator | null,
    seed: number = DEFAULT_WORLD_SEED,
  ) {
    this.scene = scene;
    this.shadowGenerator = shadowGenerator;
    this.seed = seed;

    this.hullWhiteMat = new PBRMaterial('baseHullWhite', scene);
    this.hullWhiteMat.albedoColor = new Color3(0.84, 0.87, 0.91);
    this.hullWhiteMat.metallic = 0.25;
    this.hullWhiteMat.roughness = 0.42;

    this.hullDarkMat = new PBRMaterial('baseHullDark', scene);
    this.hullDarkMat.albedoColor = new Color3(0.22, 0.25, 0.3);
    this.hullDarkMat.metallic = 0.72;
    this.hullDarkMat.roughness = 0.44;

    this.solarBlueMat = new PBRMaterial('baseSolarBlue', scene);
    this.solarBlueMat.albedoColor = new Color3(0.08, 0.22, 0.56);
    this.solarBlueMat.emissiveColor = new Color3(0.02, 0.06, 0.16);
    this.solarBlueMat.metallic = 0.65;
    this.solarBlueMat.roughness = 0.18;

    this.copperAccentMat = new PBRMaterial('baseCopperAccent', scene);
    this.copperAccentMat.albedoColor = new Color3(0.82, 0.55, 0.2);
    this.copperAccentMat.metallic = 0.75;
    this.copperAccentMat.roughness = 0.32;

    this.cyanGlowMat = new StandardMaterial('baseCyanGlow', scene);
    this.cyanGlowMat.emissiveColor = new Color3(0.24, 0.84, 1.0);
    this.cyanGlowMat.disableLighting = true;

    this.amberGlowMat = new StandardMaterial('baseAmberGlow', scene);
    this.amberGlowMat.emissiveColor = new Color3(1.0, 0.68, 0.2);
    this.amberGlowMat.disableLighting = true;

    this.ghostValidMat = new StandardMaterial('ghostValidMat', scene);
    this.ghostValidMat.emissiveColor = new Color3(0.18, 0.88, 0.78);
    this.ghostValidMat.diffuseColor = new Color3(0.18, 0.88, 0.78);
    this.ghostValidMat.alpha = 0.42;
    this.ghostValidMat.disableLighting = true;

    this.ghostInvalidMat = new StandardMaterial('ghostInvalidMat', scene);
    this.ghostInvalidMat.emissiveColor = new Color3(0.95, 0.26, 0.35);
    this.ghostInvalidMat.diffuseColor = new Color3(0.95, 0.26, 0.35);
    this.ghostInvalidMat.alpha = 0.42;
    this.ghostInvalidMat.disableLighting = true;
  }

  /**
   * Builds a composite multi-part lunar module mesh hierarchy anchored at local Y=0 (ground level).
   */
  private buildModuleGeometry(kind: ModuleKind, namePrefix: string, isGhost: boolean): {
    root: TransformNode;
    meshes: Mesh[];
  } {
    const root = new TransformNode(`${namePrefix}_root`, this.scene);
    const meshes: Mesh[] = [];

    const attach = (mesh: Mesh, mat: PBRMaterial | StandardMaterial) => {
      mesh.parent = root;
      mesh.material = isGhost ? this.ghostValidMat : mat;
      mesh.isPickable = false;
      mesh.receiveShadows = !isGhost;
      meshes.push(mesh);
    };

    if (kind === 'habitat') {
      // Base structural frame / legs
      const base = MeshBuilder.CreateBox(`${namePrefix}_base`, { width: 4.2, height: 0.45, depth: 4.2 }, this.scene);
      base.position.y = 0.225;
      attach(base, this.hullDarkMat);

      // Pressurized octagonal white hull
      const hull = MeshBuilder.CreateCylinder(
        `${namePrefix}_hull`,
        { diameter: 4.3, height: 2.35, tessellation: 8 },
        this.scene,
      );
      hull.position.y = 1.6;
      attach(hull, this.hullWhiteMat);

      // Domed roof cap + thermal shield
      const dome = MeshBuilder.CreateCylinder(
        `${namePrefix}_dome`,
        { diameterTop: 2.4, diameterBottom: 4.2, height: 0.6, tessellation: 8 },
        this.scene,
      );
      dome.position.y = 3.05;
      attach(dome, this.hullDarkMat);

      // Illuminated observation viewport strip
      const viewport = MeshBuilder.CreateBox(`${namePrefix}_win`, { width: 1.9, height: 0.55, depth: 4.36 }, this.scene);
      viewport.position.y = 1.78;
      attach(viewport, this.cyanGlowMat);
    } else if (kind === 'airlock') {
      const floor = MeshBuilder.CreateBox(`${namePrefix}_floor`, { width: 2.5, height: 0.35, depth: 2.6 }, this.scene);
      floor.position.y = 0.175;
      attach(floor, this.hullDarkMat);

      const chamber = MeshBuilder.CreateBox(`${namePrefix}_chamber`, { width: 2.4, height: 2.25, depth: 2.5 }, this.scene);
      chamber.position.y = 1.45;
      attach(chamber, this.hullWhiteMat);

      // Front/back pressurized hatch rings
      const hatch = MeshBuilder.CreateBox(`${namePrefix}_hatch`, { width: 1.3, height: 1.9, depth: 2.64 }, this.scene);
      hatch.position.y = 1.3;
      attach(hatch, this.hullDarkMat);

      const statusStrip = MeshBuilder.CreateBox(`${namePrefix}_strip`, { width: 1.4, height: 0.12, depth: 2.68 }, this.scene);
      statusStrip.position.y = 2.38;
      attach(statusStrip, this.cyanGlowMat);
    } else if (kind === 'solar_panel') {
      const pedestal = MeshBuilder.CreateCylinder(
        `${namePrefix}_ped`,
        { diameterTop: 0.25, diameterBottom: 0.8, height: 1.5, tessellation: 8 },
        this.scene,
      );
      pedestal.position.y = 0.75;
      attach(pedestal, this.hullDarkMat);

      // Tilted dual-wing photovoltaic array facing the lunar sun
      const panel = MeshBuilder.CreateBox(`${namePrefix}_panel`, { width: 3.4, height: 0.1, depth: 1.75 }, this.scene);
      panel.position.y = 1.72;
      panel.rotation.x = 0.42;
      attach(panel, this.solarBlueMat);

      const frame = MeshBuilder.CreateBox(`${namePrefix}_frame`, { width: 3.48, height: 0.06, depth: 0.14 }, this.scene);
      frame.position.y = 1.66;
      frame.rotation.x = 0.42;
      attach(frame, this.hullWhiteMat);
    } else if (kind === 'battery_bank') {
      const skid = MeshBuilder.CreateBox(`${namePrefix}_skid`, { width: 2.2, height: 0.25, depth: 1.6 }, this.scene);
      skid.position.y = 0.125;
      attach(skid, this.hullDarkMat);

      for (const ox of [-0.55, 0.55]) {
        const cell = MeshBuilder.CreateCylinder(
          `${namePrefix}_cell_${ox}`,
          { diameter: 0.88, height: 1.5, tessellation: 12 },
          this.scene,
        );
        cell.position.set(ox, 1.0, 0);
        attach(cell, this.copperAccentMat);
      }

      const bar = MeshBuilder.CreateBox(`${namePrefix}_bar`, { width: 1.8, height: 0.16, depth: 0.96 }, this.scene);
      bar.position.y = 1.55;
      attach(bar, this.amberGlowMat);
    } else if (kind === 'o2_generator') {
      const base = MeshBuilder.CreateBox(`${namePrefix}_base`, { width: 2.3, height: 0.32, depth: 1.9 }, this.scene);
      base.position.y = 0.16;
      attach(base, this.hullDarkMat);

      const core = MeshBuilder.CreateBox(`${namePrefix}_core`, { width: 1.0, height: 1.9, depth: 1.2 }, this.scene);
      core.position.y = 1.25;
      attach(core, this.hullWhiteMat);

      // Twin glowing cyan oxygen pressure tanks
      for (const ox of [-0.75, 0.75]) {
        const tank = MeshBuilder.CreateCylinder(
          `${namePrefix}_tank_${ox}`,
          { diameter: 0.62, height: 2.0, tessellation: 12 },
          this.scene,
        );
        tank.position.set(ox, 1.32, 0);
        attach(tank, this.cyanGlowMat);
      }
    } else {
      // crafting_station: rugged lunar fabrication bench with glowing cyan holo-console
      const bench = MeshBuilder.CreateBox(`${namePrefix}_bench`, { width: 2.2, height: 1.05, depth: 1.45 }, this.scene);
      bench.position.y = 0.525;
      attach(bench, this.hullDarkMat);

      const gantry = MeshBuilder.CreateBox(`${namePrefix}_gantry`, { width: 2.1, height: 0.85, depth: 0.25 }, this.scene);
      gantry.position.set(0, 1.48, -0.52);
      attach(gantry, this.hullWhiteMat);

      const holo = MeshBuilder.CreateBox(`${namePrefix}_holo`, { width: 1.45, height: 0.55, depth: 0.08 }, this.scene);
      holo.position.set(0, 1.48, -0.35);
      attach(holo, this.cyanGlowMat);
    }

    return { root, meshes };
  }

  private ensureGhost(kind: ModuleKind): void {
    if (this.ghostKind === kind && this.ghostRoot) return;
    this.hideGhost();

    const built = this.buildModuleGeometry(kind, `ghost_${kind}`, true);
    this.ghostRoot = built.root;
    this.ghostMeshes = built.meshes;
    this.ghostKind = kind;
  }

  public hideGhost(): void {
    if (this.ghostRoot) {
      for (const m of this.ghostMeshes) m.dispose();
      this.ghostRoot.dispose();
      this.ghostRoot = null;
      this.ghostMeshes = [];
      this.ghostKind = null;
    }
  }

  /**
   * Projects aim forward onto lunar terrain, applies magnetic snapping, and updates the 3D ghost preview.
   */
  public updateGhost(params: {
    active: boolean;
    kind: ModuleKind;
    cameraPos: Vector3;
    cameraForward: Vector3;
    playerX: number;
    playerZ: number;
    manualRotationY: number;
    canAfford: boolean;
  }): PlacementCandidate | null {
    if (!params.active) {
      this.hideGhost();
      return null;
    }

    this.ensureGhost(params.kind);

    // Project 7.5 m along horizontal look direction (tilting up/down shifts distance between 4.5m and 11.5m)
    const horizX = params.cameraForward.x;
    const horizZ = params.cameraForward.z;
    const hLen = Math.hypot(horizX, horizZ) || 1;
    const dist = Math.max(4.5, Math.min(11.5, 7.5 + params.cameraForward.y * 5.0));
    const aimX = params.cameraPos.x + (horizX / hLen) * dist;
    const aimZ = params.cameraPos.z + (horizZ / hLen) * dist;

    const candidate = computeBuildPlacement({
      kind: params.kind,
      aimX,
      aimZ,
      playerX: params.playerX,
      playerZ: params.playerZ,
      manualRotationY: params.manualRotationY,
      placedModules: this.getRecords(),
      canAfford: params.canAfford,
      seed: this.seed,
    });

    if (this.ghostRoot) {
      this.ghostRoot.position.set(candidate.x, candidate.y, candidate.z);
      this.ghostRoot.rotation.y = candidate.rotationY;
      const mat = candidate.valid ? this.ghostValidMat : this.ghostInvalidMat;
      for (const m of this.ghostMeshes) {
        m.material = mat;
      }
    }

    return candidate;
  }

  /**
   * Instantiates a permanent placed module with Havok static collision and shadows.
   */
  public placeModule(record: Omit<PlacedModuleRecord, 'id'> & { id?: string }): PlacedModuleRecord {
    const id = record.id ?? `mod_${Date.now().toString(36)}_${this.moduleCounter++}`;
    const fullRecord: PlacedModuleRecord = {
      id,
      kind: record.kind,
      x: record.x,
      y: record.y,
      z: record.z,
      rotationY: record.rotationY,
    };

    const def = MODULE_CATALOG[fullRecord.kind];
    const built = this.buildModuleGeometry(fullRecord.kind, id, false);
    built.root.position.set(fullRecord.x, fullRecord.y, fullRecord.z);
    built.root.rotation.y = fullRecord.rotationY;

    // Lightweight invisible bounding box for static Havok collision
    const colliderMesh = MeshBuilder.CreateBox(
      `${id}_col`,
      { width: def.size.x, height: def.size.y, depth: def.size.z },
      this.scene,
    );
    colliderMesh.position.set(fullRecord.x, fullRecord.y + def.size.y * 0.5, fullRecord.z);
    colliderMesh.rotation.y = fullRecord.rotationY;
    colliderMesh.isVisible = false;
    colliderMesh.isPickable = false;
    colliderMesh.freezeWorldMatrix();

    const aggregate = new PhysicsAggregate(
      colliderMesh,
      PhysicsShapeType.BOX,
      { mass: 0, restitution: 0.1, friction: 0.85 },
      this.scene,
    );

    if (this.shadowGenerator) {
      for (const m of built.meshes) {
        this.shadowGenerator.addShadowCaster(m, false);
      }
    }

    this.built.set(id, {
      record: fullRecord,
      root: built.root,
      colliderMesh,
      aggregate,
      shadowMeshes: built.meshes,
    });

    return fullRecord;
  }

  public removeModule(id: string): PlacedModuleRecord | null {
    const item = this.built.get(id);
    if (!item) return null;

    item.aggregate.dispose();
    item.colliderMesh.dispose();
    for (const m of item.shadowMeshes) {
      this.shadowGenerator?.removeShadowCaster(m, false);
      m.dispose();
    }
    item.root.dispose();
    this.built.delete(id);
    return item.record;
  }

  public findTargetedModule(rayOrigin: Vector3, rayDir: Vector3): PlacedModuleRecord | null {
    return findTargetedPlacedModule(rayOrigin, rayDir, this.getRecords(), 12);
  }

  /**
   * Rebuilds glowing 3D surface conduit cables showing active local power/O2 links between modules.
   */
  public syncConduitLinks(links: readonly BaseLink[], powered: boolean): void {
    for (const pipe of this.conduitPipes) {
      pipe.dispose();
    }
    this.conduitPipes = [];

    const mat = powered ? this.cyanGlowMat : this.amberGlowMat;
    const up = Vector3.Up();

    for (let i = 0; i < links.length; i++) {
      const a = this.built.get(links[i].fromId)?.record;
      const b = this.built.get(links[i].toId)?.record;
      if (!a || !b) continue;

      const start = new Vector3(a.x, a.y + 0.28, a.z);
      const end = new Vector3(b.x, b.y + 0.28, b.z);
      const diff = end.subtract(start);
      const length = diff.length();
      if (length < 0.2) continue;

      const pipe = MeshBuilder.CreateCylinder(
        `baseConduit_${i}`,
        { height: length, diameter: 0.09, tessellation: 8 },
        this.scene,
      );
      pipe.material = mat;
      pipe.isPickable = false;
      pipe.position.copyFrom(start).addInPlace(end).scaleInPlace(0.5);

      const dir = diff.scale(1 / length);
      const dot = Vector3.Dot(up, dir);
      if (Math.abs(dot) > 0.999) {
        pipe.rotationQuaternion = Quaternion.Identity();
      } else {
        const axis = Vector3.Cross(up, dir).normalize();
        const angle = Math.acos(Math.max(-1, Math.min(1, dot)));
        pipe.rotationQuaternion = Quaternion.RotationAxis(axis, angle);
      }
      pipe.freezeWorldMatrix();
      this.conduitPipes.push(pipe);
    }
  }

  public setShadowGenerator(shadowGenerator: ShadowGenerator | null): void {
    this.shadowGenerator = shadowGenerator;
    if (!shadowGenerator) return;
    for (const item of this.built.values()) {
      for (const m of item.shadowMeshes) {
        shadowGenerator.addShadowCaster(m, false);
      }
    }
  }

  public getRecords(): PlacedModuleRecord[] {
    return Array.from(this.built.values(), (item) => item.record);
  }

  public restoreModules(records: readonly PlacedModuleRecord[]): void {
    for (const id of Array.from(this.built.keys())) {
      this.removeModule(id);
    }
    for (const rec of records) {
      this.placeModule(rec);
    }
  }

  public dispose(): void {
    this.hideGhost();
    for (const pipe of this.conduitPipes) pipe.dispose();
    this.conduitPipes = [];
    for (const id of Array.from(this.built.keys())) {
      this.removeModule(id);
    }
    this.hullWhiteMat.dispose();
    this.hullDarkMat.dispose();
    this.solarBlueMat.dispose();
    this.copperAccentMat.dispose();
    this.cyanGlowMat.dispose();
    this.amberGlowMat.dispose();
    this.ghostValidMat.dispose();
    this.ghostInvalidMat.dispose();
  }
}
