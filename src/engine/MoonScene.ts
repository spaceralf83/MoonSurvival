import type { AbstractEngine } from '@babylonjs/core/Engines/abstractEngine';
import { Scene } from '@babylonjs/core/scene';
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color';
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight';
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight';
import { ShadowGenerator } from '@babylonjs/core/Lights/Shadows/shadowGenerator';
import { CascadedShadowGenerator } from '@babylonjs/core/Lights/Shadows/cascadedShadowGenerator';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import { ImageProcessingConfiguration } from '@babylonjs/core/Materials/imageProcessingConfiguration';
import { PhysicsAggregate } from '@babylonjs/core/Physics/v2/physicsAggregate';
import { PhysicsShapeType } from '@babylonjs/core/Physics/v2/IPhysicsEnginePlugin';
import '@babylonjs/core/Lights/Shadows/shadowGeneratorSceneComponent';
import '@babylonjs/core/Meshes/thinInstanceMesh';

import { QUALITY_PRESETS, type QualityLevel } from '../config/qualityPresets';
import { enableLunarPhysics, LUNAR_GRAVITY } from './createPhysics';
import { DEFAULT_WORLD_SEED, sampleLunarHeight, sampleLunarSurface } from '../terrain/lunarHeightmap';
import { TerrainChunkManager } from '../terrain/TerrainChunkManager';
import { InputManager } from '../input/InputManager';
import { LunarPlayerController, type PlayerTelemetry } from '../player/LunarPlayerController';
import {
  addItem,
  ALL_RECIPES,
  applyRecipe,
  consumeItem,
  createDefaultInventory,
  ITEM_CATALOG,
  type FieldRecipe,
  type InventoryMap,
} from '../survival/inventory';
import {
  createInitialSuitVitals,
  stepSuitSimulation,
  type SuitVitals,
} from '../survival/suitSimulation';
import {
  AUTOSAVE_SLOT_ID,
  SAVE_SCHEMA_VERSION,
  type MoonSaveData,
} from '../persistence/saveManager';
import {
  ResourceNodeManager,
  type TargetedResourceNode,
} from '../world/ResourceNodeManager';
import {
  canAffordModule,
  deductModuleCost,
  MODULE_CATALOG,
  MODULE_ORDER,
  refundModuleCost,
  type ModuleKind,
} from '../building/baseCatalog';
import {
  createEmptyBaseSimState,
  stepBaseSimulation,
  type BaseSimulationState,
} from '../building/baseSimulation';
import type { PlacementCandidate } from '../building/snapping';
import { BaseBuildingManager } from '../building/BaseBuildingManager';

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Creates an infinite-horizon procedural starfield dome + Earthrise anchored to skyRoot. */
function createLunarSky(scene: Scene): TransformNode {
  const skyRoot = new TransformNode('lunarSkyRoot', scene);

  const starProto = MeshBuilder.CreateBox('starProto', { size: 0.72 }, scene);
  const starMat = new StandardMaterial('starMat', scene);
  starMat.emissiveColor = new Color3(0.92, 0.96, 1.0);
  starMat.disableLighting = true;
  starProto.material = starMat;
  starProto.isPickable = false;
  starProto.alwaysSelectAsActiveMesh = true;
  starProto.parent = skyRoot;

  const starCount = 850;
  const matrices = new Float32Array(starCount * 16);
  const rng = mulberry32(19690720);
  const tmpMatrix = new Matrix();
  const tmpScale = new Vector3();
  const tmpPos = new Vector3();
  const identityQuat = Quaternion.Identity();

  for (let i = 0; i < starCount; i++) {
    const theta = rng() * Math.PI * 2;
    const phi = Math.acos(0.03 + rng() * 0.97);
    const radius = 340 + rng() * 40;
    tmpPos.set(
      radius * Math.sin(phi) * Math.cos(theta),
      radius * Math.cos(phi),
      radius * Math.sin(phi) * Math.sin(theta),
    );
    const s = 0.55 + rng() * 1.45;
    tmpScale.set(s, s, s);
    Matrix.ComposeToRef(tmpScale, identityQuat, tmpPos, tmpMatrix);
    tmpMatrix.copyToArray(matrices, i * 16);
  }
  starProto.thinInstanceSetBuffer('matrix', matrices, 16, true);

  // Earthrise prominently visible above the northeastern lunar horizon on spawn
  const earth = MeshBuilder.CreateSphere('earthrise', { diameter: 34, segments: 32 }, scene);
  earth.position.set(175, 58, 190);
  earth.isPickable = false;
  earth.alwaysSelectAsActiveMesh = true;
  earth.parent = skyRoot;

  const earthTex = new DynamicTexture('earthTex', 256, scene, true);
  const ctx = earthTex.getContext() as unknown as CanvasRenderingContext2D;
  ctx.fillStyle = '#0f3d7a';
  ctx.fillRect(0, 0, 256, 256);

  const erng = mulberry32(9001);
  ctx.fillStyle = '#2d6a4f';
  for (let i = 0; i < 18; i++) {
    ctx.beginPath();
    ctx.ellipse(erng() * 256, 35 + erng() * 185, 14 + erng() * 26, 8 + erng() * 16, erng() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = 'rgba(235, 245, 255, 0.46)';
  for (let i = 0; i < 36; i++) {
    ctx.beginPath();
    ctx.ellipse(erng() * 256, 20 + erng() * 216, 18 + erng() * 44, 3 + erng() * 8, (erng() - 0.5) * 0.4, 0, Math.PI * 2);
    ctx.fill();
  }
  earthTex.update(true);

  const earthMat = new StandardMaterial('earthMat', scene);
  earthMat.diffuseTexture = earthTex;
  earthMat.emissiveTexture = earthTex;
  earthMat.emissiveColor = new Color3(0.45, 0.68, 0.98);
  earthMat.specularColor = new Color3(0.15, 0.25, 0.4);
  earth.material = earthMat;

  return skyRoot;
}

export interface TargetedBaseModuleInfo {
  id: string;
  kind: ModuleKind;
  name: string;
}

export interface MoonSceneStats {
  fps: number;
  drawCalls: number;
  activeBodies: number;
  gravity: number;
  loadedChunks: number;
  physicsChunks: number;
  player: PlayerTelemetry;
  suit: SuitVitals;
  inventory: InventoryMap;
  targetNode: TargetedResourceNode | null;
  isMining: boolean;
  base: BaseSimulationState;
  buildMode: boolean;
  selectedModuleKind: ModuleKind;
  buildPreview: PlacementCandidate | null;
  targetedModule: TargetedBaseModuleInfo | null;
}

export interface MoonSceneCallbacks {
  onPointerLockChange?: (locked: boolean) => void;
  onInventoryToggle?: () => void;
  onNotice?: (message: string) => void;
}

export interface MoonSceneController {
  scene: Scene;
  input: InputManager;
  applyQuality: (quality: QualityLevel) => void;
  setInputEnabled: (enabled: boolean) => void;
  setLookSensitivity: (sensitivity: number) => void;
  dropSupplyCrate: () => void;
  toggleHelmetLamp: () => void;
  setBuildMode: (active: boolean) => void;
  selectModuleKind: (kind: ModuleKind) => void;
  rotateBuildGhost: () => void;
  placeCurrentGhost: () => boolean;
  dismantleTargetedModule: () => boolean;
  useConsumable: (item: 'o2_canister' | 'battery_cell') => boolean;
  craftRecipe: (recipeId: FieldRecipe['id']) => boolean;
  emergencyRescue: () => void;
  buildSaveSnapshot: () => MoonSaveData;
  applySaveSnapshot: (save: MoonSaveData) => void;
  resetWorldState: () => void;
  toggleInspector: () => Promise<boolean>;
  stepAndRender: () => void;
  getStats: () => MoonSceneStats;
  dispose: () => void;
}

/**
 * Phase 3 Lunar Survival & Modular Base-Building Scene:
 * - Procedural Web Worker heightmap terrain + multi-scale craters + basalt rocks
 * - Deterministic resource veins (Regolith, Crater Ice, Ilmenite Ore) + 3D EVA Mining Laser
 * - Modular base building with magnetic socket snapping, ghost preview, Havok colliders & conduit links
 * - Local power/battery/O2 base network simulation + Base Crafting Station recipes
 * - EVA suit survival simulation + Schema v2 IndexedDB / .moonsave persistence
 */
export async function createMoonScene(
  engine: AbstractEngine,
  canvas: HTMLCanvasElement,
  initialQuality: QualityLevel,
  initialSave: MoonSaveData | null,
  callbacks: MoonSceneCallbacks = {},
): Promise<MoonSceneController> {
  const worldSeed = initialSave?.worldSeed ?? DEFAULT_WORLD_SEED;
  const scene = new Scene(engine);
  scene.clearColor = new Color4(0.01, 0.014, 0.024, 1);

  scene.imageProcessingConfiguration.toneMappingEnabled = true;
  scene.imageProcessingConfiguration.toneMappingType = ImageProcessingConfiguration.TONEMAPPING_ACES;
  scene.imageProcessingConfiguration.exposure = 1.15;
  scene.imageProcessingConfiguration.contrast = 1.08;

  // 1. Enable Havok Physics V2 (Zero-CDN local WASM) with 1.62 m/s² lunar gravity
  await enableLunarPhysics(scene);

  // 2. Hard directional lunar sunlight + subtle cool earthshine fill
  const sunDirection = new Vector3(-0.7, -0.42, 0.57).normalize();
  const sunLight = new DirectionalLight('sunLight', sunDirection, scene);
  sunLight.position = sunDirection.scale(-48);
  sunLight.intensity = 3.25;
  sunLight.diffuse = new Color3(1.0, 0.99, 0.96);
  sunLight.specular = new Color3(1.0, 0.99, 0.96);
  sunLight.shadowMinZ = 2;
  sunLight.shadowMaxZ = 120;
  sunLight.shadowOrthoScale = 0.16;

  const earthshine = new HemisphericLight('earthshine', new Vector3(0, 1, 0), scene);
  earthshine.intensity = 0.2;
  earthshine.diffuse = new Color3(0.45, 0.62, 0.92);
  earthshine.groundColor = new Color3(0.06, 0.07, 0.09);

  // 3. Infinite-horizon starfield + Earthrise
  const skyRoot = createLunarSky(scene);

  // 4. First-Person EVA Player Controller & Cross-Device InputManager
  const input = new InputManager(canvas, callbacks.onPointerLockChange);
  const player = new LunarPlayerController(scene, -5.8, -5.8, worldSeed);
  scene.activeCamera = player.camera;

  // 5. Shadow generator & landing pad landmark
  const dynamicBodies: Array<{ mesh: Mesh; aggregate: PhysicsAggregate }> = [];
  let shadowGen: ShadowGenerator | CascadedShadowGenerator | null = null;

  const padGroundY = sampleLunarHeight(0, 0, worldSeed);
  const pad = MeshBuilder.CreateCylinder('landingPad', { diameter: 5.8, height: 0.24, tessellation: 8 }, scene);
  pad.position.set(0, padGroundY + 0.12, 0);
  const padMat = new PBRMaterial('padMat', scene);
  padMat.albedoColor = new Color3(0.26, 0.29, 0.34);
  padMat.metallic = 0.65;
  padMat.roughness = 0.42;
  pad.material = padMat;
  pad.receiveShadows = true;
  pad.freezeWorldMatrix();
  new PhysicsAggregate(pad, PhysicsShapeType.CYLINDER, { mass: 0, restitution: 0.1, friction: 0.8 }, scene);

  const beaconRing = MeshBuilder.CreateTorus('beaconRing', { diameter: 5.1, thickness: 0.08, tessellation: 32 }, scene);
  beaconRing.position.set(0, pad.position.y + 0.13, 0);
  const beaconMat = new StandardMaterial('beaconMat', scene);
  beaconMat.emissiveColor = new Color3(0.22, 0.74, 0.97);
  beaconMat.disableLighting = true;
  beaconRing.material = beaconMat;
  beaconRing.isPickable = false;
  beaconRing.freezeWorldMatrix();

  const mast = MeshBuilder.CreateCylinder('beaconMast', { diameterTop: 0.08, diameterBottom: 0.14, height: 3.4, tessellation: 8 }, scene);
  mast.position.set(2.3, padGroundY + 1.7, 1.4);
  mast.material = padMat;
  mast.freezeWorldMatrix();
  const mastLamp = MeshBuilder.CreateSphere('beaconMastLamp', { diameter: 0.24, segments: 12 }, scene);
  mastLamp.position.set(2.3, padGroundY + 3.45, 1.4);
  mastLamp.material = beaconMat;
  mastLamp.isPickable = false;
  mastLamp.freezeWorldMatrix();

  const rebuildShadows = (quality: QualityLevel) => {
    if (shadowGen) {
      shadowGen.dispose();
      shadowGen = null;
    }

    const preset = QUALITY_PRESETS[quality];
    if (preset.useCascadedShadows) {
      const csm = new CascadedShadowGenerator(preset.shadowMapSize, sunLight);
      csm.numCascades = preset.shadowCascades;
      csm.lambda = 0.65;
      csm.stabilizeCascades = true;
      csm.shadowMaxZ = 75;
      csm.bias = 0.0008;
      csm.normalBias = 0.02;
      shadowGen = csm;
    } else {
      const sg = new ShadowGenerator(preset.shadowMapSize, sunLight);
      sg.usePercentageCloserFiltering = quality !== 'low';
      sg.bias = 0.001;
      sg.normalBias = 0.02;
      shadowGen = sg;
    }

    shadowGen.addShadowCaster(pad, true);
    shadowGen.addShadowCaster(mast, true);
    for (const item of dynamicBodies) {
      shadowGen.addShadowCaster(item.mesh, true);
    }
  };

  rebuildShadows(initialQuality);

  // 6. Terrain chunks, resource veins & modular base building manager
  const terrain = new TerrainChunkManager(scene, initialQuality, shadowGen, worldSeed);
  terrain.ensureSpawnChunkReady();

  const resources = new ResourceNodeManager(scene, worldSeed, initialSave?.depletedNodeIds ?? []);
  const building = new BaseBuildingManager(scene, shadowGen, worldSeed);

  // 7. Survival, Inventory, Build Mode & Base Network simulation state
  let suit: SuitVitals = createInitialSuitVitals();
  let inventory: InventoryMap = createDefaultInventory();
  let playTimeSec = 0;
  let targetNode: TargetedResourceNode | null = null;
  let isMiningNow = false;

  let buildMode = false;
  let selectedModuleKind: ModuleKind = 'solar_panel';
  let manualRotationY = 0;
  let buildPreview: PlacementCandidate | null = null;
  let targetedModule: TargetedBaseModuleInfo | null = null;
  let baseSim: BaseSimulationState = createEmptyBaseSimState();
  let baseStoredEnergy = 0;
  let lastLinkHash = '';

  const syncBaseConduits = (force = false) => {
    const hash = `${baseSim.links.length}:${baseSim.anyPowered ? 1 : 0}:${baseSim.totalModules}`;
    if (force || hash !== lastLinkHash) {
      lastLinkHash = hash;
      building.syncConduitLinks(baseSim.links, baseSim.anyPowered);
    }
  };

  const applySaveSnapshot = (save: MoonSaveData) => {
    player.restoreState(save.player);
    suit = {
      ...createInitialSuitVitals(),
      oxygen: save.suit.oxygen,
      power: save.suit.power,
      suitTempC: save.suit.suitTempC,
      health: save.suit.health,
      incapacitated: save.suit.health <= 0,
    };
    inventory = { ...save.inventory };
    playTimeSec = save.playTimeSec;
    baseStoredEnergy = save.baseStoredEnergy ?? 0;

    const p = player.getPosition();
    terrain.update(p.x, p.z, true);
    resources.setDepletedNodeIds(save.depletedNodeIds, p.x, p.z);
    building.restoreModules(save.placedModules ?? []);
    baseSim = stepBaseSimulation({
      prevStoredEnergy: baseStoredEnergy,
      modules: building.getRecords(),
      playerX: p.x,
      playerZ: p.z,
      dtSec: 0,
    });
    syncBaseConduits(true);
  };

  if (initialSave) {
    applySaveSnapshot(initialSave);
  } else {
    const spawnPos = player.getPosition();
    terrain.update(spawnPos.x, spawnPos.z, true);
    resources.updateStreaming(spawnPos.x, spawnPos.z, true);
  }

  // 8. Interactive Havok 1/6 g supply crates
  const crateMat = new PBRMaterial('supplyCrateMat', scene);
  crateMat.albedoColor = new Color3(0.84, 0.86, 0.9);
  crateMat.metallic = 0.35;
  crateMat.roughness = 0.4;

  const accentMat = new PBRMaterial('crateAccentMat', scene);
  accentMat.albedoColor = new Color3(0.88, 0.52, 0.14);
  accentMat.metallic = 0.25;
  accentMat.roughness = 0.5;

  let crateCounter = 0;

  const spawnCrateAt = (x: number, y: number, z: number) => {
    if (dynamicBodies.length >= 20) {
      const oldest = dynamicBodies.shift();
      oldest?.aggregate.dispose();
      oldest?.mesh.dispose();
    }

    crateCounter += 1;
    const size = 0.72 + (crateCounter % 3) * 0.14;
    const crate = MeshBuilder.CreateBox(`supplyCrate_${crateCounter}`, { size }, scene);
    crate.position.set(x, y, z);
    crate.rotation.set(crateCounter * 0.3, crateCounter * 0.5, crateCounter * 0.2);
    crate.material = crateCounter % 2 === 0 ? crateMat : accentMat;
    crate.receiveShadows = true;

    const aggregate = new PhysicsAggregate(
      crate,
      PhysicsShapeType.BOX,
      { mass: 12, restitution: 0.22, friction: 0.72 },
      scene,
    );

    shadowGen?.addShadowCaster(crate, true);
    dynamicBodies.push({ mesh: crate, aggregate });
  };

  spawnCrateAt(-0.8, padGroundY + 4.8, 0.6);
  spawnCrateAt(0.7, padGroundY + 6.2, -0.5);
  spawnCrateAt(0.1, padGroundY + 7.6, 0.9);

  const dropSupplyCrate = () => {
    const p = player.getPosition();
    const forward = player.camera.getDirection(Vector3.Forward());
    const dropX = p.x + forward.x * 3.8;
    const dropZ = p.z + forward.z * 3.8;
    const groundY = sampleLunarHeight(dropX, dropZ, worldSeed);
    spawnCrateAt(dropX, Math.max(p.y + 4.2, groundY + 5.5), dropZ);
  };

  // Build Mode actions
  const setBuildMode = (active: boolean) => {
    buildMode = active;
    if (!active) {
      building.hideGhost();
      buildPreview = null;
      targetedModule = null;
    }
  };

  const selectModuleKind = (kind: ModuleKind) => {
    selectedModuleKind = kind;
    if (!buildMode) {
      buildMode = true;
    }
  };

  const rotateBuildGhost = () => {
    manualRotationY = (manualRotationY + Math.PI / 4) % (Math.PI * 2);
  };

  const placeCurrentGhost = (): boolean => {
    if (!buildMode || !buildPreview) return false;
    if (!buildPreview.valid) {
      callbacks.onNotice?.(buildPreview.reason ?? 'Hier nicht platzierbar.');
      return false;
    }

    const nextInv = deductModuleCost(inventory, buildPreview.kind);
    if (!nextInv) {
      callbacks.onNotice?.('Ressourcen fehlen.');
      return false;
    }

    inventory = nextInv;
    const placed = building.placeModule({
      kind: buildPreview.kind,
      x: buildPreview.x,
      y: buildPreview.y,
      z: buildPreview.z,
      rotationY: buildPreview.rotationY,
    });

    const p = player.getPosition();
    baseSim = stepBaseSimulation({
      prevStoredEnergy: baseStoredEnergy,
      modules: building.getRecords(),
      playerX: p.x,
      playerZ: p.z,
      dtSec: 0,
    });
    baseStoredEnergy = baseSim.storedEnergy;
    syncBaseConduits(true);

    const def = MODULE_CATALOG[placed.kind];
    callbacks.onNotice?.(
      buildPreview.snappedToModuleId
        ? `${def.name} magnetisch angedockt!`
        : `${def.name} errichtet.`,
    );
    return true;
  };

  const dismantleTargetedModule = (): boolean => {
    if (!buildMode || !targetedModule) return false;
    const removed = building.removeModule(targetedModule.id);
    if (!removed) return false;

    inventory = refundModuleCost(inventory, removed.kind);
    const p = player.getPosition();
    baseSim = stepBaseSimulation({
      prevStoredEnergy: baseStoredEnergy,
      modules: building.getRecords(),
      playerX: p.x,
      playerZ: p.z,
      dtSec: 0,
    });
    baseStoredEnergy = baseSim.storedEnergy;
    syncBaseConduits(true);

    callbacks.onNotice?.(`${MODULE_CATALOG[removed.kind].name} zurückgebaut (100 % erstattet).`);
    targetedModule = null;
    return true;
  };

  const useConsumable = (item: 'o2_canister' | 'battery_cell'): boolean => {
    const nextInv = consumeItem(inventory, item, 1);
    if (!nextInv) return false;
    inventory = nextInv;
    if (item === 'o2_canister') {
      suit = { ...suit, oxygen: Math.min(100, Math.round((suit.oxygen + 45) * 100) / 100) };
      callbacks.onNotice?.('O₂-Kanister genutzt (+45 % Sauerstoff)');
    } else {
      suit = { ...suit, power: Math.min(100, Math.round((suit.power + 45) * 100) / 100) };
      callbacks.onNotice?.('Batteriezelle genutzt (+45 % Energie)');
    }
    return true;
  };

  const craftRecipe = (recipeId: FieldRecipe['id']): boolean => {
    const recipe = ALL_RECIPES.find((r) => r.id === recipeId);
    if (!recipe) return false;
    if (recipe.requiresCraftingStation && !baseSim.nearCraftingStation) {
      callbacks.onNotice?.('Benötigt eine mit Strom versorgte Crafting-Station in der Nähe.');
      return false;
    }
    const nextInv = applyRecipe(inventory, recipe);
    if (!nextInv) return false;
    inventory = nextInv;
    const outDef = ITEM_CATALOG[recipe.output.item];
    callbacks.onNotice?.(`Hergestellt: +${recipe.output.count} ${outDef.name}`);
    return true;
  };

  const emergencyRescue = () => {
    player.respawnAtLander();
    suit = createInitialSuitVitals();
    const p = player.getPosition();
    terrain.update(p.x, p.z, true);
    resources.updateStreaming(p.x, p.z, true);
    callbacks.onNotice?.('Notfall-Bergung zum Landepad abgeschlossen.');
  };

  const resetWorldState = () => {
    player.respawnAtLander();
    suit = createInitialSuitVitals();
    inventory = createDefaultInventory();
    playTimeSec = 0;
    baseStoredEnergy = 0;
    setBuildMode(false);
    building.restoreModules([]);
    baseSim = createEmptyBaseSimState();
    syncBaseConduits(true);

    const p = player.getPosition();
    terrain.update(p.x, p.z, true);
    resources.setDepletedNodeIds([], p.x, p.z);
    callbacks.onNotice?.('Neue Mond-Mission gestartet.');
  };

  const buildSaveSnapshot = (): MoonSaveData => ({
    schemaVersion: SAVE_SCHEMA_VERSION,
    slotId: AUTOSAVE_SLOT_ID,
    saveName: 'Mond-Mission',
    worldSeed,
    savedAt: Date.now(),
    playTimeSec: Math.round(playTimeSec),
    player: player.getSaveState(),
    suit: {
      oxygen: suit.oxygen,
      power: suit.power,
      suitTempC: suit.suitTempC,
      health: suit.health,
    },
    inventory: { ...inventory },
    depletedNodeIds: resources.getDepletedNodeIds(),
    placedModules: building.getRecords(),
    baseStoredEnergy: Math.round(baseStoredEnergy * 100) / 100,
  });

  const applyQuality = (quality: QualityLevel) => {
    rebuildShadows(quality);
    terrain.applyQuality(quality, shadowGen);
    building.setShadowGenerator(shadowGen);
  };

  let inspectorVisible = false;
  const toggleInspector = async (): Promise<boolean> => {
    if (!import.meta.env.DEV) return false;
    await import('@babylonjs/inspector');
    if (inspectorVisible) {
      scene.debugLayer.hide();
      inspectorVisible = false;
    } else {
      await scene.debugLayer.show({ embedMode: false });
      inspectorVisible = true;
    }
    return inspectorVisible;
  };

  // Frame loop
  let lastFrameTime = performance.now();
  const rayForward = new Vector3();
  const rayRight = new Vector3();
  const beamOrigin = new Vector3();

  const stepAndRender = () => {
    const now = performance.now();
    const dtSec = Math.min(0.1, Math.max(0.001, (now - lastFrameTime) / 1000));
    lastFrameTime = now;

    const frameInput = input.sample(dtSec);

    if (frameInput.toggleInventoryJustPressed) {
      callbacks.onInventoryToggle?.();
    }
    if (frameInput.toggleBuildJustPressed && !suit.incapacitated) {
      setBuildMode(!buildMode);
    }
    if (frameInput.selectBuildSlot !== null && !suit.incapacitated) {
      const kind = MODULE_ORDER[frameInput.selectBuildSlot];
      if (kind) selectModuleKind(kind);
    }
    if (buildMode && frameInput.rotateBuildJustPressed) {
      rotateBuildGhost();
    }

    if (!suit.incapacitated) {
      playTimeSec += dtSec;
      player.update(frameInput, dtSec);
    }

    const p = player.getPosition();
    terrain.update(p.x, p.z);
    resources.updateStreaming(p.x, p.z);

    player.camera.getDirectionToRef(Vector3.Forward(), rayForward);
    player.camera.getDirectionToRef(Vector3.Right(), rayRight);

    // Build Mode ghost & placement vs Mining Mode resource laser
    if (buildMode && !suit.incapacitated) {
      targetNode = null;
      isMiningNow = false;
      resources.updateMining(false, null, beamOrigin, dtSec);

      buildPreview = building.updateGhost({
        active: true,
        kind: selectedModuleKind,
        cameraPos: player.camera.position,
        cameraForward: rayForward,
        playerX: p.x,
        playerZ: p.z,
        manualRotationY,
        canAfford: canAffordModule(inventory, selectedModuleKind),
      });

      const aimedMod = building.findTargetedModule(player.camera.position, rayForward);
      targetedModule = aimedMod
        ? { id: aimedMod.id, kind: aimedMod.kind, name: MODULE_CATALOG[aimedMod.kind].name }
        : null;

      if (frameInput.primaryClickJustPressed) {
        placeCurrentGhost();
      }
      if (frameInput.dismantleJustPressed) {
        dismantleTargetedModule();
      }
    } else {
      building.hideGhost();
      buildPreview = null;
      targetedModule = null;

      targetNode = suit.incapacitated
        ? null
        : resources.findTargetedNode(player.camera.position, rayForward);

      const canFireLaser =
        !suit.incapacitated && frameInput.mineHeld && targetNode !== null && suit.power > 0.5;
      isMiningNow = canFireLaser;

      beamOrigin
        .copyFrom(player.camera.position)
        .addInPlaceFromFloats(rayRight.x * 0.34, rayRight.y * 0.34 - 0.24, rayRight.z * 0.34)
        .addInPlaceFromFloats(rayForward.x * 0.45, rayForward.y * 0.45, rayForward.z * 0.45);

      const harvest = resources.updateMining(canFireLaser, targetNode, beamOrigin, dtSec);
      if (harvest) {
        inventory = addItem(inventory, harvest.kind, harvest.amount);
        const itemDef = ITEM_CATALOG[harvest.kind];
        callbacks.onNotice?.(`+${harvest.amount} ${itemDef.name} abgebaut`);
      }
    }

    // Step Local Base Power & Oxygen Network Simulation
    baseSim = stepBaseSimulation({
      prevStoredEnergy: baseStoredEnergy,
      modules: building.getRecords(),
      playerX: p.x,
      playerZ: p.z,
      dtSec,
      sunlightFactor: 1.0,
    });
    baseStoredEnergy = baseSim.storedEnergy;
    syncBaseConduits(false);

    // Step EVA Suit Survival Simulation (incorporating powered base life-support zones!)
    const surface = sampleLunarSurface(p.x, p.z, worldSeed);
    const distToLander = Math.hypot(p.x, p.z);
    const playerStats = player.getTelemetry();

    suit = stepSuitSimulation(suit, {
      dtSec,
      distanceToLander: distToLander,
      craterDelta: surface.craterDelta,
      lampOn: playerStats.lampOn,
      isMining: isMiningNow,
      isSprinting:
        frameInput.sprint && (Math.abs(frameInput.moveX) > 0.1 || Math.abs(frameInput.moveZ) > 0.1),
      inBaseSupply: baseSim.playerInBaseSupply,
    });

    if (suit.power <= 0.1 && playerStats.lampOn) {
      player.setLampEnabled(false);
    }

    skyRoot.position.set(p.x, p.y, p.z);
    sunLight.position.set(
      p.x - sunDirection.x * 48,
      p.y - sunDirection.y * 48,
      p.z - sunDirection.z * 48,
    );

    scene.render();
  };

  return {
    scene,
    input,
    applyQuality,
    setInputEnabled: (enabled) => input.setEnabled(enabled),
    setLookSensitivity: (sensitivity) => input.setSensitivity(sensitivity),
    dropSupplyCrate,
    toggleHelmetLamp: () => input.triggerLampToggle(),
    setBuildMode,
    selectModuleKind,
    rotateBuildGhost,
    placeCurrentGhost,
    dismantleTargetedModule,
    useConsumable,
    craftRecipe,
    emergencyRescue,
    buildSaveSnapshot,
    applySaveSnapshot,
    resetWorldState,
    toggleInspector,
    stepAndRender,
    getStats: () => {
      const chunkStats = terrain.getStats();
      return {
        fps: Math.round(engine.getFps()),
        drawCalls: scene.getActiveMeshes().length,
        activeBodies: dynamicBodies.length,
        gravity: LUNAR_GRAVITY,
        loadedChunks: chunkStats.loadedChunks,
        physicsChunks: chunkStats.physicsChunks,
        player: player.getTelemetry(),
        suit,
        inventory,
        targetNode,
        isMining: isMiningNow,
        base: baseSim,
        buildMode,
        selectedModuleKind,
        buildPreview,
        targetedModule,
      };
    },
    dispose: () => {
      input.dispose();
      player.dispose();
      building.dispose();
      resources.dispose();
      terrain.dispose();
      for (const item of dynamicBodies) {
        item.aggregate.dispose();
      }
      shadowGen?.dispose();
      scene.dispose();
    },
  };
}
