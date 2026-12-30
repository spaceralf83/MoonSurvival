import type { Scene } from '@babylonjs/core/scene';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { ShadowGenerator } from '@babylonjs/core/Lights/Shadows/shadowGenerator';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { PhysicsAggregate } from '@babylonjs/core/Physics/v2/physicsAggregate';
import { PhysicsShapeType } from '@babylonjs/core/Physics/v2/IPhysicsEnginePlugin';

import { DEFAULT_WORLD_SEED } from '../terrain/lunarHeightmap';
import { STARSHIP_NODE_ID } from '../world/StarshipBase';
import {
  MODULE_CATALOG,
  type ModuleKind,
  type PlacedModuleRecord,
} from './baseCatalog';
import {
  computeBuildPlacement,
  findTargetedPlacedModule,
  findTargetedPowerNode,
  PRINTER_BUILD_RADIUS,
  type PlacementCandidate,
  type TargetedPowerNode,
} from './snapping';
import {
  canonicalCableKey,
  validatePowerCableConnection,
  type BaseLink,
  type PowerCableRecord,
} from './baseSimulation';

interface BuiltModuleVisual {
  record: PlacedModuleRecord;
  root: TransformNode;
  colliderMesh: Mesh;
  aggregate: PhysicsAggregate;
  shadowMeshes: Mesh[];
  statusBeacon: Mesh;
}

/**
 * Generates a realistic gravity-sagging catenary arc of 3D points between two power terminals.
 */
function buildCatenaryPath(start: Vector3, end: Vector3, segments = 12): Vector3[] {
  const dist = Vector3.Distance(start, end);
  // Realistic 1/6 g lunar cable sag proportional to span length
  const sag = Math.min(1.85, Math.max(0.18, dist * 0.065));
  const points: Vector3[] = [];
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const x = start.x + (end.x - start.x) * t;
    const z = start.z + (end.z - start.z) * t;
    const baseY = start.y + (end.y - start.y) * t;
    const parabola = 4 * t * (1 - t);
    const y = baseY - sag * parabola;
    points.push(new Vector3(x, y, z));
  }
  return points;
}

/**
 * Manages 3D lunar base construction & explicit power cable infrastructure:
 * - Multi-part procedural PBR meshes for all Tech Tier 1–3 modules (including 3D-Drucker & Rover ghost)
 * - Per-module live power status beacons & power terminal insulator rings
 * - Translucent snapping ghost preview + 3D-Drucker build-zone rings + Static Havok Physics V2 colliders
 * - Player-drawn sagging catenary 3D power cables + live wiring preview cable
 */
export class BaseBuildingManager {
  private readonly scene: Scene;
  private readonly seed: number;
  private readonly built = new Map<string, BuiltModuleVisual>();
  private readonly cables = new Map<string, PowerCableRecord>();
  private starshipTerminalPos = new Vector3(4.35, 1.85, 1.4);
  private starshipGroundY = 0;

  // Shared PBR & emissive materials
  private readonly hullWhiteMat: PBRMaterial;
  private readonly hullDarkMat: PBRMaterial;
  private readonly solarBlueMat: PBRMaterial;
  private readonly copperAccentMat: PBRMaterial;
  private readonly glassDomeMat: StandardMaterial;
  private readonly greenHydroMat: StandardMaterial;
  private readonly furnaceGlowMat: StandardMaterial;
  private readonly cyanGlowMat: StandardMaterial;
  private readonly emeraldGlowMat: StandardMaterial;
  private readonly amberGlowMat: StandardMaterial;
  private readonly unpoweredRedMat: StandardMaterial;
  private readonly cablePoweredMat: StandardMaterial;
  private readonly cableUnpoweredMat: StandardMaterial;
  private readonly ghostValidMat: StandardMaterial;
  private readonly ghostInvalidMat: StandardMaterial;

  private shadowGenerator: ShadowGenerator | null;
  private ghostRoot: TransformNode | null = null;
  private ghostKind: ModuleKind | null = null;
  private ghostMeshes: Mesh[] = [];
  private conduitMeshes: Mesh[] = [];
  private printerRangeRings: Mesh[] = [];
  private previewCableMesh: Mesh | null = null;
  private moduleCounter = 1;
  private cableCounter = 1;

  constructor(
    scene: Scene,
    shadowGenerator: ShadowGenerator | null,
    seed: number = DEFAULT_WORLD_SEED,
  ) {
    this.scene = scene;
    this.shadowGenerator = shadowGenerator;
    this.seed = seed;

    this.hullWhiteMat = new PBRMaterial('baseHullWhite', scene);
    this.hullWhiteMat.albedoColor = new Color3(0.86, 0.89, 0.93);
    this.hullWhiteMat.metallic = 0.25;
    this.hullWhiteMat.roughness = 0.4;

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
    this.copperAccentMat.albedoColor = new Color3(0.84, 0.56, 0.22);
    this.copperAccentMat.metallic = 0.78;
    this.copperAccentMat.roughness = 0.3;

    this.glassDomeMat = new StandardMaterial('baseGlassDomeMat', scene);
    this.glassDomeMat.diffuseColor = new Color3(0.65, 0.88, 0.98);
    this.glassDomeMat.emissiveColor = new Color3(0.14, 0.34, 0.45);
    this.glassDomeMat.specularColor = new Color3(0.9, 0.95, 1.0);
    this.glassDomeMat.alpha = 0.52;

    this.greenHydroMat = new StandardMaterial('baseGreenHydroMat', scene);
    this.greenHydroMat.emissiveColor = new Color3(0.24, 0.88, 0.44);
    this.greenHydroMat.diffuseColor = new Color3(0.18, 0.62, 0.28);

    this.furnaceGlowMat = new StandardMaterial('baseFurnaceGlowMat', scene);
    this.furnaceGlowMat.emissiveColor = new Color3(1.0, 0.44, 0.12);
    this.furnaceGlowMat.disableLighting = true;

    this.cyanGlowMat = new StandardMaterial('baseCyanGlow', scene);
    this.cyanGlowMat.emissiveColor = new Color3(0.24, 0.84, 1.0);
    this.cyanGlowMat.disableLighting = true;

    this.emeraldGlowMat = new StandardMaterial('baseEmeraldGlow', scene);
    this.emeraldGlowMat.emissiveColor = new Color3(0.22, 0.95, 0.62);
    this.emeraldGlowMat.disableLighting = true;

    this.amberGlowMat = new StandardMaterial('baseAmberGlow', scene);
    this.amberGlowMat.emissiveColor = new Color3(1.0, 0.68, 0.2);
    this.amberGlowMat.disableLighting = true;

    this.unpoweredRedMat = new StandardMaterial('baseUnpoweredRed', scene);
    this.unpoweredRedMat.emissiveColor = new Color3(0.95, 0.24, 0.24);
    this.unpoweredRedMat.disableLighting = true;

    this.cablePoweredMat = new StandardMaterial('powerCablePoweredMat', scene);
    this.cablePoweredMat.emissiveColor = new Color3(0.22, 0.9, 0.98);
    this.cablePoweredMat.diffuseColor = new Color3(0.15, 0.65, 0.8);

    this.cableUnpoweredMat = new StandardMaterial('powerCableUnpoweredMat', scene);
    this.cableUnpoweredMat.diffuseColor = new Color3(0.25, 0.27, 0.3);
    this.cableUnpoweredMat.emissiveColor = new Color3(0.45, 0.26, 0.08);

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

  public setStarshipAnchor(terminalPosition: Vector3, groundY: number): void {
    this.starshipTerminalPos.copyFrom(terminalPosition);
    this.starshipGroundY = groundY;
  }

  /**
   * Builds a composite multi-part lunar module mesh hierarchy anchored at local Y=0 (ground level),
   * including a universal power terminal insulator ring and live status beacon LED.
   */
  private buildModuleGeometry(
    kind: ModuleKind,
    namePrefix: string,
    isGhost: boolean,
  ): {
    root: TransformNode;
    meshes: Mesh[];
    statusBeacon: Mesh;
  } {
    const root = new TransformNode(`${namePrefix}_root`, this.scene);
    const meshes: Mesh[] = [];
    const def = MODULE_CATALOG[kind];

    const attach = (mesh: Mesh, mat: PBRMaterial | StandardMaterial): Mesh => {
      mesh.parent = root;
      mesh.material = isGhost ? this.ghostValidMat : mat;
      mesh.isPickable = false;
      mesh.receiveShadows = !isGhost;
      meshes.push(mesh);
      return mesh;
    };

    if (kind === 'printer_3d') {
      // Heavy lunar regolith-sintering 3D-Drucker gantry
      const bed = MeshBuilder.CreateBox(
        `${namePrefix}_bed`,
        { width: 2.75, height: 0.24, depth: 2.75 },
        this.scene,
      );
      bed.position.y = 0.12;
      attach(bed, this.hullDarkMat);

      const printPlate = MeshBuilder.CreateBox(
        `${namePrefix}_plate`,
        { width: 2.1, height: 0.08, depth: 2.1 },
        this.scene,
      );
      printPlate.position.y = 0.28;
      attach(printPlate, this.hullWhiteMat);

      // 4 vertical gantry columns
      for (const sx of [-1.2, 1.2]) {
        for (const sz of [-1.2, 1.2]) {
          const post = MeshBuilder.CreateBox(
            `${namePrefix}_post_${sx}_${sz}`,
            { width: 0.18, height: 2.35, depth: 0.18 },
            this.scene,
          );
          post.position.set(sx, 1.35, sz);
          attach(post, this.hullDarkMat);
        }
      }

      // Top perimeter frame rails
      for (const sz of [-1.2, 1.2]) {
        const railX = MeshBuilder.CreateBox(
          `${namePrefix}_railX_${sz}`,
          { width: 2.58, height: 0.16, depth: 0.18 },
          this.scene,
        );
        railX.position.set(0, 2.48, sz);
        attach(railX, this.hullWhiteMat);
      }
      for (const sx of [-1.2, 1.2]) {
        const railZ = MeshBuilder.CreateBox(
          `${namePrefix}_railZ_${sx}`,
          { width: 0.18, height: 0.16, depth: 2.58 },
          this.scene,
        );
        railZ.position.set(sx, 2.48, 0);
        attach(railZ, this.hullWhiteMat);
      }

      // Movable X-bridge & laser sintering extruder head
      const bridge = MeshBuilder.CreateBox(
        `${namePrefix}_bridge`,
        { width: 2.38, height: 0.16, depth: 0.28 },
        this.scene,
      );
      bridge.position.set(0, 1.95, 0.15);
      attach(bridge, this.copperAccentMat);

      const head = MeshBuilder.CreateBox(
        `${namePrefix}_head`,
        { width: 0.44, height: 0.48, depth: 0.44 },
        this.scene,
      );
      head.position.set(0, 1.72, 0.15);
      attach(head, this.hullDarkMat);

      const nozzle = MeshBuilder.CreateCylinder(
        `${namePrefix}_nozzle`,
        { diameterTop: 0.22, diameterBottom: 0.06, height: 0.34, tessellation: 10 },
        this.scene,
      );
      nozzle.position.set(0, 1.32, 0.15);
      attach(nozzle, this.amberGlowMat);

      // Laser sintering beam glow to build plate
      const beam = MeshBuilder.CreateCylinder(
        `${namePrefix}_beam`,
        { diameterTop: 0.04, diameterBottom: 0.14, height: 0.85, tessellation: 8 },
        this.scene,
      );
      beam.position.set(0, 0.75, 0.15);
      attach(beam, this.cyanGlowMat);

      // Side Regolith material hopper
      const hopper = MeshBuilder.CreateCylinder(
        `${namePrefix}_hopper`,
        { diameterTop: 0.62, diameterBottom: 0.34, height: 1.15, tessellation: 10 },
        this.scene,
      );
      hopper.position.set(-1.05, 1.05, -0.75);
      attach(hopper, this.copperAccentMat);
    } else if (kind === 'lunar_rover') {
      // 4x4 Lunar Rover silhouette (used for translucent build ghost)
      const deck = MeshBuilder.CreateBox(
        `${namePrefix}_deck`,
        { width: 1.5, height: 0.32, depth: 2.7 },
        this.scene,
      );
      deck.position.y = 0.62;
      attach(deck, this.hullDarkMat);

      const hood = MeshBuilder.CreateBox(
        `${namePrefix}_hood`,
        { width: 1.36, height: 0.36, depth: 0.86 },
        this.scene,
      );
      hood.position.set(0, 0.86, 0.92);
      attach(hood, this.hullWhiteMat);

      const rearBay = MeshBuilder.CreateBox(
        `${namePrefix}_rearBay`,
        { width: 1.34, height: 0.48, depth: 0.96 },
        this.scene,
      );
      rearBay.position.set(0, 0.92, -0.78);
      attach(rearBay, this.copperAccentMat);

      const cage = MeshBuilder.CreateBox(
        `${namePrefix}_cage`,
        { width: 1.32, height: 0.08, depth: 0.95 },
        this.scene,
      );
      cage.position.set(0, 1.55, 0.08);
      attach(cage, this.hullWhiteMat);

      for (const sx of [-0.94, 0.94]) {
        for (const sz of [-0.95, 0.95]) {
          const wheel = MeshBuilder.CreateCylinder(
            `${namePrefix}_wheel_${sx}_${sz}`,
            { diameter: 0.88, height: 0.36, tessellation: 12 },
            this.scene,
          );
          wheel.rotation.z = Math.PI / 2;
          wheel.position.set(sx, 0.44, sz);
          attach(wheel, this.hullDarkMat);
        }
      }
    } else if (kind === 'power_cable') {
      const spool = MeshBuilder.CreateCylinder(
        `${namePrefix}_spool`,
        { diameter: 0.45, height: 0.35, tessellation: 10 },
        this.scene,
      );
      spool.position.y = 0.18;
      attach(spool, this.copperAccentMat);
    } else if (kind === 'solar_panel') {
      const pedestal = MeshBuilder.CreateCylinder(
        `${namePrefix}_ped`,
        { diameterTop: 0.26, diameterBottom: 0.82, height: 1.5, tessellation: 8 },
        this.scene,
      );
      pedestal.position.y = 0.75;
      attach(pedestal, this.hullDarkMat);

      const panel = MeshBuilder.CreateBox(
        `${namePrefix}_panel`,
        { width: 3.4, height: 0.1, depth: 1.75 },
        this.scene,
      );
      panel.position.y = 1.72;
      panel.rotation.x = 0.42;
      attach(panel, this.solarBlueMat);

      const frame = MeshBuilder.CreateBox(
        `${namePrefix}_frame`,
        { width: 3.48, height: 0.06, depth: 0.14 },
        this.scene,
      );
      frame.position.y = 1.66;
      frame.rotation.x = 0.42;
      attach(frame, this.hullWhiteMat);
    } else if (kind === 'battery_bank') {
      const skid = MeshBuilder.CreateBox(
        `${namePrefix}_skid`,
        { width: 2.2, height: 0.25, depth: 1.6 },
        this.scene,
      );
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

      const bar = MeshBuilder.CreateBox(
        `${namePrefix}_bar`,
        { width: 1.8, height: 0.16, depth: 0.96 },
        this.scene,
      );
      bar.position.y = 1.55;
      attach(bar, this.amberGlowMat);
    } else if (kind === 'power_pylon') {
      const base = MeshBuilder.CreateCylinder(
        `${namePrefix}_base`,
        { diameterTop: 0.55, diameterBottom: 1.0, height: 0.4, tessellation: 6 },
        this.scene,
      );
      base.position.y = 0.2;
      attach(base, this.hullDarkMat);

      const mast = MeshBuilder.CreateCylinder(
        `${namePrefix}_mast`,
        { diameterTop: 0.14, diameterBottom: 0.24, height: 2.8, tessellation: 8 },
        this.scene,
      );
      mast.position.y = 1.65;
      attach(mast, this.hullWhiteMat);

      const crossArm = MeshBuilder.CreateBox(
        `${namePrefix}_cross`,
        { width: 1.05, height: 0.12, depth: 0.14 },
        this.scene,
      );
      crossArm.position.y = 2.85;
      attach(crossArm, this.hullDarkMat);
    } else if (kind === 'charging_dock') {
      const pad = MeshBuilder.CreateCylinder(
        `${namePrefix}_pad`,
        { diameter: 2.75, height: 0.24, tessellation: 16 },
        this.scene,
      );
      pad.position.y = 0.12;
      attach(pad, this.hullDarkMat);

      const padRing = MeshBuilder.CreateTorus(
        `${namePrefix}_ring`,
        { diameter: 2.25, thickness: 0.08, tessellation: 24 },
        this.scene,
      );
      padRing.position.y = 0.26;
      attach(padRing, this.emeraldGlowMat);

      for (const ox of [-1.05, 1.05]) {
        const pillar = MeshBuilder.CreateBox(
          `${namePrefix}_pillar_${ox}`,
          { width: 0.22, height: 2.1, depth: 0.28 },
          this.scene,
        );
        pillar.position.set(ox, 1.15, -0.5);
        attach(pillar, this.hullWhiteMat);
      }

      const arch = MeshBuilder.CreateBox(
        `${namePrefix}_arch`,
        { width: 2.35, height: 0.26, depth: 0.42 },
        this.scene,
      );
      arch.position.set(0, 2.2, -0.5);
      attach(arch, this.hullDarkMat);
    } else if (kind === 'regolith_refinery') {
      const deck = MeshBuilder.CreateBox(
        `${namePrefix}_deck`,
        { width: 3.3, height: 0.35, depth: 2.5 },
        this.scene,
      );
      deck.position.y = 0.175;
      attach(deck, this.hullDarkMat);

      // Horizontal rotating sinter furnace drum
      const kiln = MeshBuilder.CreateCylinder(
        `${namePrefix}_kiln`,
        { diameter: 1.45, height: 2.6, tessellation: 14 },
        this.scene,
      );
      kiln.rotation.z = Math.PI * 0.5;
      kiln.position.set(-0.15, 1.35, 0);
      attach(kiln, this.copperAccentMat);

      // Glowing thermal smelter core band
      const coreGlow = MeshBuilder.CreateCylinder(
        `${namePrefix}_glow`,
        { diameter: 1.5, height: 0.52, tessellation: 14 },
        this.scene,
      );
      coreGlow.rotation.z = Math.PI * 0.5;
      coreGlow.position.set(-0.15, 1.35, 0);
      attach(coreGlow, this.furnaceGlowMat);

      // Vertical exhaust chimney + ore hopper
      const stack = MeshBuilder.CreateCylinder(
        `${namePrefix}_stack`,
        { diameterTop: 0.42, diameterBottom: 0.62, height: 2.75, tessellation: 10 },
        this.scene,
      );
      stack.position.set(1.1, 1.7, -0.55);
      attach(stack, this.hullDarkMat);

      const hopper = MeshBuilder.CreateCylinder(
        `${namePrefix}_hopper`,
        { diameterTop: 1.05, diameterBottom: 0.45, height: 0.85, tessellation: 8 },
        this.scene,
      );
      hopper.position.set(-0.8, 2.35, 0.3);
      attach(hopper, this.hullWhiteMat);
    } else if (kind === 'crafting_station') {
      // Tier 2 Component Factory: enclosed CNC/3D-printer bay + holo console
      const base = MeshBuilder.CreateBox(
        `${namePrefix}_base`,
        { width: 2.9, height: 0.35, depth: 2.1 },
        this.scene,
      );
      base.position.y = 0.175;
      attach(base, this.hullDarkMat);

      const bench = MeshBuilder.CreateBox(
        `${namePrefix}_bench`,
        { width: 2.6, height: 0.95, depth: 1.65 },
        this.scene,
      );
      bench.position.y = 0.82;
      attach(bench, this.hullWhiteMat);

      const gantry = MeshBuilder.CreateBox(
        `${namePrefix}_gantry`,
        { width: 2.75, height: 1.1, depth: 0.32 },
        this.scene,
      );
      gantry.position.set(0, 1.75, -0.62);
      attach(gantry, this.hullDarkMat);

      const holo = MeshBuilder.CreateBox(
        `${namePrefix}_holo`,
        { width: 1.75, height: 0.62, depth: 0.08 },
        this.scene,
      );
      holo.position.set(0, 1.78, -0.4);
      attach(holo, this.cyanGlowMat);
    } else if (kind === 'ice_extractor') {
      // Tier 2 Cryo Ice & Fuel Electrolysis Plant
      const base = MeshBuilder.CreateBox(
        `${namePrefix}_base`,
        { width: 2.9, height: 0.35, depth: 2.3 },
        this.scene,
      );
      base.position.y = 0.175;
      attach(base, this.hullDarkMat);

      // Twin cryogenic spherical tanks
      for (const ox of [-0.75, 0.75]) {
        const tank = MeshBuilder.CreateSphere(
          `${namePrefix}_cryoTank_${ox}`,
          { diameter: 1.32, segments: 14 },
          this.scene,
        );
        tank.position.set(ox, 1.15, 0.25);
        attach(tank, this.hullWhiteMat);
      }

      // Central distillation tower with glowing cryo column
      const tower = MeshBuilder.CreateCylinder(
        `${namePrefix}_tower`,
        { diameter: 0.72, height: 2.85, tessellation: 12 },
        this.scene,
      );
      tower.position.set(0, 1.7, -0.58);
      attach(tower, this.cyanGlowMat);
    } else if (kind === 'habitat') {
      const base = MeshBuilder.CreateBox(
        `${namePrefix}_base`,
        { width: 4.2, height: 0.45, depth: 4.2 },
        this.scene,
      );
      base.position.y = 0.225;
      attach(base, this.hullDarkMat);

      const hull = MeshBuilder.CreateCylinder(
        `${namePrefix}_hull`,
        { diameter: 4.3, height: 2.35, tessellation: 8 },
        this.scene,
      );
      hull.position.y = 1.6;
      attach(hull, this.hullWhiteMat);

      const dome = MeshBuilder.CreateCylinder(
        `${namePrefix}_dome`,
        { diameterTop: 2.4, diameterBottom: 4.2, height: 0.6, tessellation: 8 },
        this.scene,
      );
      dome.position.y = 3.05;
      attach(dome, this.hullDarkMat);

      const viewport = MeshBuilder.CreateBox(
        `${namePrefix}_win`,
        { width: 1.9, height: 0.55, depth: 4.36 },
        this.scene,
      );
      viewport.position.y = 1.78;
      attach(viewport, this.cyanGlowMat);
    } else if (kind === 'hab_dome') {
      // Tier 3 Geodesic Settlement Dome (large 6m colony centerpiece)
      const ringBase = MeshBuilder.CreateCylinder(
        `${namePrefix}_ringBase`,
        { diameter: 6.1, height: 1.15, tessellation: 16 },
        this.scene,
      );
      ringBase.position.y = 0.575;
      attach(ringBase, this.hullDarkMat);

      const innerCore = MeshBuilder.CreateCylinder(
        `${namePrefix}_innerCore`,
        { diameter: 2.1, height: 1.7, tessellation: 12 },
        this.scene,
      );
      innerCore.position.y = 1.45;
      attach(innerCore, this.hullWhiteMat);

      const domeGlass = MeshBuilder.CreateSphere(
        `${namePrefix}_domeGlass`,
        { diameter: 5.7, segments: 12, slice: 0.55 },
        this.scene,
      );
      domeGlass.position.y = 1.1;
      attach(domeGlass, this.glassDomeMat);

      // Geodesic structural ribs
      for (let i = 0; i < 4; i++) {
        const rib = MeshBuilder.CreateTorus(
          `${namePrefix}_rib_${i}`,
          { diameter: 5.78, thickness: 0.11, tessellation: 24 },
          this.scene,
        );
        rib.position.y = 1.1;
        rib.rotation.x = Math.PI * 0.5;
        rib.rotation.y = (i / 4) * Math.PI;
        attach(rib, this.hullWhiteMat);
      }
    } else if (kind === 'hydroponics_bay') {
      // Tier 3 Hydroponics Greenhouse Tunnel with illuminated plant beds
      const floor = MeshBuilder.CreateBox(
        `${namePrefix}_floor`,
        { width: 3.5, height: 0.42, depth: 4.9 },
        this.scene,
      );
      floor.position.y = 0.21;
      attach(floor, this.hullDarkMat);

      // Twin lush glowing hydroponic crop racks inside
      for (const ox of [-0.88, 0.88]) {
        const bed = MeshBuilder.CreateBox(
          `${namePrefix}_cropBed_${ox}`,
          { width: 0.95, height: 0.85, depth: 3.85 },
          this.scene,
        );
        bed.position.set(ox, 0.88, 0);
        attach(bed, this.greenHydroMat);
      }

      // Vaulted transparent greenhouse canopy
      const vault = MeshBuilder.CreateCylinder(
        `${namePrefix}_vault`,
        { diameter: 3.45, height: 4.75, tessellation: 14 },
        this.scene,
      );
      vault.rotation.x = Math.PI * 0.5;
      vault.position.y = 1.25;
      attach(vault, this.glassDomeMat);

      // End bulkheads
      for (const oz of [-2.42, 2.42]) {
        const wall = MeshBuilder.CreateBox(
          `${namePrefix}_end_${oz}`,
          { width: 3.4, height: 2.35, depth: 0.22 },
          this.scene,
        );
        wall.position.set(0, 1.45, oz);
        attach(wall, this.hullWhiteMat);
      }
    } else if (kind === 'med_research_lab') {
      // Tier 3 Medical & Science Lab with roof dish antenna & med strip
      const base = MeshBuilder.CreateBox(
        `${namePrefix}_base`,
        { width: 3.9, height: 0.42, depth: 3.9 },
        this.scene,
      );
      base.position.y = 0.21;
      attach(base, this.hullDarkMat);

      const labHull = MeshBuilder.CreateBox(
        `${namePrefix}_hull`,
        { width: 3.7, height: 2.3, depth: 3.7 },
        this.scene,
      );
      labHull.position.y = 1.55;
      attach(labHull, this.hullWhiteMat);

      // Illuminated science bay windows + medical cross accent
      const medBand = MeshBuilder.CreateBox(
        `${namePrefix}_medBand`,
        { width: 3.78, height: 0.24, depth: 3.78 },
        this.scene,
      );
      medBand.position.y = 2.15;
      attach(medBand, this.cyanGlowMat);

      const dishMast = MeshBuilder.CreateCylinder(
        `${namePrefix}_dishMast`,
        { diameter: 0.22, height: 0.85, tessellation: 8 },
        this.scene,
      );
      dishMast.position.set(0.8, 3.0, 0.4);
      attach(dishMast, this.hullDarkMat);

      const dish = MeshBuilder.CreateCylinder(
        `${namePrefix}_dish`,
        { diameterTop: 1.35, diameterBottom: 0.2, height: 0.32, tessellation: 14 },
        this.scene,
      );
      dish.position.set(0.8, 3.45, 0.4);
      dish.rotation.x = 0.45;
      attach(dish, this.hullWhiteMat);
    } else if (kind === 'airlock') {
      const floor = MeshBuilder.CreateBox(
        `${namePrefix}_floor`,
        { width: 2.5, height: 0.35, depth: 2.6 },
        this.scene,
      );
      floor.position.y = 0.175;
      attach(floor, this.hullDarkMat);

      const chamber = MeshBuilder.CreateBox(
        `${namePrefix}_chamber`,
        { width: 2.4, height: 2.25, depth: 2.5 },
        this.scene,
      );
      chamber.position.y = 1.45;
      attach(chamber, this.hullWhiteMat);

      const hatch = MeshBuilder.CreateBox(
        `${namePrefix}_hatch`,
        { width: 1.3, height: 1.9, depth: 2.64 },
        this.scene,
      );
      hatch.position.y = 1.3;
      attach(hatch, this.hullDarkMat);

      const statusStrip = MeshBuilder.CreateBox(
        `${namePrefix}_strip`,
        { width: 1.4, height: 0.12, depth: 2.68 },
        this.scene,
      );
      statusStrip.position.y = 2.38;
      attach(statusStrip, this.cyanGlowMat);
    } else {
      // o2_generator (Tier 3 Life Support O2 Plant)
      const base = MeshBuilder.CreateBox(
        `${namePrefix}_base`,
        { width: 2.3, height: 0.32, depth: 1.9 },
        this.scene,
      );
      base.position.y = 0.16;
      attach(base, this.hullDarkMat);

      const core = MeshBuilder.CreateBox(
        `${namePrefix}_core`,
        { width: 1.0, height: 1.9, depth: 1.2 },
        this.scene,
      );
      core.position.y = 1.25;
      attach(core, this.hullWhiteMat);

      for (const ox of [-0.75, 0.75]) {
        const tank = MeshBuilder.CreateCylinder(
          `${namePrefix}_tank_${ox}`,
          { diameter: 0.62, height: 2.0, tessellation: 12 },
          this.scene,
        );
        tank.position.set(ox, 1.32, 0);
        attach(tank, this.cyanGlowMat);
      }
    }

    // Universal Power Cable Insulator Ring + Live Power Status Beacon atop every module
    const insulator = MeshBuilder.CreateTorus(
      `${namePrefix}_terminalRing`,
      { diameter: 0.42, thickness: 0.06, tessellation: 16 },
      this.scene,
    );
    insulator.position.set(0, def.terminalHeight, 0);
    attach(insulator, this.copperAccentMat);

    const statusBeacon = MeshBuilder.CreateSphere(
      `${namePrefix}_statusBeacon`,
      { diameter: 0.24, segments: 10 },
      this.scene,
    );
    statusBeacon.position.set(0, def.terminalHeight + 0.14, 0);
    attach(statusBeacon, this.unpoweredRedMat);

    return { root, meshes, statusBeacon };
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

  public hideCablePreview(): void {
    if (this.previewCableMesh) {
      this.previewCableMesh.dispose();
      this.previewCableMesh = null;
    }
  }

  public updateGhost(params: {
    active: boolean;
    kind: ModuleKind;
    cameraPos: Vector3;
    cameraForward: Vector3;
    playerX: number;
    playerZ: number;
    manualRotationY: number;
    canAfford: boolean;
    tierUnlocked: boolean;
    roverAlreadyBuilt?: boolean;
  }): PlacementCandidate | null {
    if (!params.active) {
      this.hideGhost();
      return null;
    }

    this.ensureGhost(params.kind);

    const horizX = params.cameraForward.x;
    const horizZ = params.cameraForward.z;
    const hLen = Math.hypot(horizX, horizZ) || 1;
    const dist = Math.max(4.5, Math.min(12.5, 7.8 + params.cameraForward.y * 5.0));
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
      tierUnlocked: params.tierUnlocked,
      roverAlreadyBuilt: params.roverAlreadyBuilt,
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
      statusBeacon: built.statusBeacon,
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
    this.removeCablesForNode(id);
    return item.record;
  }

  public findTargetedModule(rayOrigin: Vector3, rayDir: Vector3): PlacedModuleRecord | null {
    return findTargetedPlacedModule(rayOrigin, rayDir, this.getRecords(), 14);
  }

  public findTargetedPowerNode(rayOrigin: Vector3, rayDir: Vector3): TargetedPowerNode | null {
    return findTargetedPowerNode(
      rayOrigin,
      rayDir,
      this.getRecords(),
      this.starshipGroundY,
      18,
    );
  }

  public getTerminalPosition(nodeId: string): Vector3 | null {
    if (nodeId === STARSHIP_NODE_ID) {
      return this.starshipTerminalPos.clone();
    }
    const item = this.built.get(nodeId);
    if (!item) return null;
    const def = MODULE_CATALOG[item.record.kind];
    return new Vector3(item.record.x, item.record.y + def.terminalHeight, item.record.z);
  }

  /**
   * Adds an explicit player-drawn power cable between two terminals (modules or Starship).
   */
  public addCable(
    fromId: string,
    toId: string,
    explicitId?: string,
  ): { cable: PowerCableRecord | null; reason: string | null } {
    const check = validatePowerCableConnection({
      fromId,
      toId,
      modules: this.getRecords(),
      existingCables: this.getCables(),
    });
    if (!check.valid) {
      return { cable: null, reason: check.reason };
    }

    const id = explicitId ?? `cab_${Date.now().toString(36)}_${this.cableCounter++}`;
    const cable: PowerCableRecord = { id, fromId, toId };
    this.cables.set(canonicalCableKey(fromId, toId), cable);
    return { cable, reason: null };
  }

  public removeCableBetween(aId: string, bId: string): boolean {
    return this.cables.delete(canonicalCableKey(aId, bId));
  }

  public removeCablesForNode(nodeId: string): number {
    let removed = 0;
    for (const [key, cab] of Array.from(this.cables.entries())) {
      if (cab.fromId === nodeId || cab.toId === nodeId) {
        this.cables.delete(key);
        removed += 1;
      }
    }
    return removed;
  }

  public getCables(): PowerCableRecord[] {
    return Array.from(this.cables.values());
  }

  public restoreCables(records: readonly PowerCableRecord[]): void {
    this.cables.clear();
    for (const cab of records) {
      if (!cab.fromId || !cab.toId || cab.fromId === cab.toId) continue;
      // Only restore cables whose endpoints exist (Starship or placed module)
      const validFrom = cab.fromId === STARSHIP_NODE_ID || this.built.has(cab.fromId);
      const validTo = cab.toId === STARSHIP_NODE_ID || this.built.has(cab.toId);
      if (validFrom && validTo) {
        this.cables.set(canonicalCableKey(cab.fromId, cab.toId), {
          id: cab.id || `cab_${this.cableCounter++}`,
          fromId: cab.fromId,
          toId: cab.toId,
        });
      }
    }
  }

  /**
   * Renders a live sagging preview cable while the player is pulling a power line in Cable Mode.
   */
  public updateCablePreview(
    startNodeId: string | null,
    endWorldPos: Vector3 | null,
    valid: boolean,
  ): void {
    this.hideCablePreview();
    if (!startNodeId || !endWorldPos) return;

    const startPos = this.getTerminalPosition(startNodeId);
    if (!startPos) return;
    if (Vector3.Distance(startPos, endWorldPos) < 0.25) return;

    const path = buildCatenaryPath(startPos, endWorldPos, 10);
    const tube = MeshBuilder.CreateTube(
      'powerCablePreview',
      { path, radius: 0.042, tessellation: 8, updatable: false },
      this.scene,
    );
    tube.material = valid ? this.ghostValidMat : this.ghostInvalidMat;
    tube.isPickable = false;
    this.previewCableMesh = tube;
  }

  /**
   * Rebuilds sagging 3D catenary power cables and updates per-module power status beacon LEDs.
   */
  public syncConduitLinks(
    links: readonly BaseLink[],
    poweredModuleIds: readonly string[],
  ): void {
    for (const pipe of this.conduitMeshes) {
      pipe.dispose();
    }
    this.conduitMeshes = [];

    const poweredSet = new Set(poweredModuleIds);
    for (const [id, visual] of this.built.entries()) {
      if (visual.record.kind === 'printer_3d') {
        visual.statusBeacon.material = this.cyanGlowMat;
      } else {
        visual.statusBeacon.material = poweredSet.has(id)
          ? this.emeraldGlowMat
          : this.unpoweredRedMat;
      }
    }

    for (let i = 0; i < links.length; i++) {
      const link = links[i];
      const start = this.getTerminalPosition(link.fromId);
      const end = this.getTerminalPosition(link.toId);
      if (!start || !end) continue;
      if (Vector3.Distance(start, end) < 0.2) continue;

      const path = buildCatenaryPath(start, end, 12);
      const cableMesh = MeshBuilder.CreateTube(
        `powerCable_${i}`,
        { path, radius: 0.048, tessellation: 8, updatable: false },
        this.scene,
      );
      cableMesh.material = link.powered ? this.cablePoweredMat : this.cableUnpoweredMat;
      cableMesh.isPickable = false;
      cableMesh.freezeWorldMatrix();
      this.conduitMeshes.push(cableMesh);
    }
  }

  private lastPrinterRingKey = '';

  /**
   * Displays subtle translucent ground rings showing the 18 m build radius around placed 3D-Drucker units.
   */
  public setPrinterRangeVisible(visible: boolean): void {
    const printers = visible
      ? Array.from(this.built.values())
          .filter((v) => v.record.kind === 'printer_3d')
          .map((v) => v.record)
      : [];
    const key = printers.map((p) => p.id).join(',');
    if (key === this.lastPrinterRingKey) return;
    this.lastPrinterRingKey = key;

    for (const ring of this.printerRangeRings) {
      ring.dispose();
    }
    this.printerRangeRings = [];

    for (const p of printers) {
      const ring = MeshBuilder.CreateTorus(
        `printerRange_${p.id}`,
        {
          diameter: PRINTER_BUILD_RADIUS * 2,
          thickness: 0.14,
          tessellation: 48,
        },
        this.scene,
      );
      ring.position.set(p.x, p.y + 0.22, p.z);
      ring.material = this.ghostValidMat;
      ring.isPickable = false;
      ring.freezeWorldMatrix();
      this.printerRangeRings.push(ring);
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
    this.hideCablePreview();
    this.setPrinterRangeVisible(false);
    for (const pipe of this.conduitMeshes) pipe.dispose();
    this.conduitMeshes = [];
    for (const id of Array.from(this.built.keys())) {
      this.removeModule(id);
    }
    this.cables.clear();
    this.hullWhiteMat.dispose();
    this.hullDarkMat.dispose();
    this.solarBlueMat.dispose();
    this.copperAccentMat.dispose();
    this.glassDomeMat.dispose();
    this.greenHydroMat.dispose();
    this.furnaceGlowMat.dispose();
    this.cyanGlowMat.dispose();
    this.emeraldGlowMat.dispose();
    this.amberGlowMat.dispose();
    this.unpoweredRedMat.dispose();
    this.cablePoweredMat.dispose();
    this.cableUnpoweredMat.dispose();
    this.ghostValidMat.dispose();
    this.ghostInvalidMat.dispose();
  }
}
