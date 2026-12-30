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
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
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
import {
  DEFAULT_PLAYER_SPAWN,
  LunarPlayerController,
  type PlayerTelemetry,
} from '../player/LunarPlayerController';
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
import { generateFreshResourceSeed, ICE_CRATER_THRESHOLD } from '../world/resourceNodes';
import {
  canAffordModule,
  deductModuleCost,
  MODULE_CATALOG,
  MODULES_BY_TIER,
  refundModuleCost,
  TECH_TIERS,
  type ModuleKind,
  type TechTier,
} from '../building/baseCatalog';
import {
  createEmptyBaseSimState,
  stepBaseSimulation,
  validatePowerCableConnection,
  type BaseSimulationState,
  type CableValidationResult,
} from '../building/baseSimulation';
import {
  PRINTER_BUILD_RADIUS,
  type PlacementCandidate,
  type TargetedPowerCable,
  type TargetedPowerNode,
} from '../building/snapping';
import { BaseBuildingManager } from '../building/BaseBuildingManager';
import {
  advanceLunarPhase,
  evaluateLunarCycle,
  INITIAL_LUNAR_CYCLE_PHASE,
  type LunarCycleSnapshot,
} from '../world/lunarCycle';
import {
  DEFAULT_ROVER_SPAWN,
  LunarRoverController,
  type RoverTelemetry,
  type SavedRoverState,
} from '../vehicle/LunarRoverController';
import { LunarAudioEngine } from '../audio/LunarAudioEngine';
import {
  createStarshipBase,
  STARSHIP_INITIAL_CHARGE,
  STARSHIP_NODE_ID,
} from '../world/StarshipBase';
import {
  ExplorationMapTracker,
  type ExplorationMapSnapshot,
} from '../world/explorationMap';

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

interface LunarSkyHandle {
  skyRoot: TransformNode;
  earthMesh: Mesh;
  cloudMesh: Mesh;
  sunPivot: TransformNode;
  sunInnerMat: StandardMaterial;
  sunOuterMat: StandardMaterial;
}

/**
 * Creates an infinite-horizon procedural starfield dome + photorealistic Earthrise
 * using NASA Earth Observatory's Blue Marble Next Generation texture (Wikimedia Commons, Public Domain),
 * complete with 23.4° axial tilt, drifting translucent cloud deck, and subtle atmospheric halo.
 */
function createLunarSky(scene: Scene): LunarSkyHandle {
  const skyRoot = new TransformNode('lunarSkyRoot', scene);

  const starProto = MeshBuilder.CreateBox('starProto', { size: 0.72 }, scene);
  const starMat = new StandardMaterial('starMat', scene);
  starMat.emissiveColor = new Color3(0.92, 0.96, 1.0);
  starMat.disableLighting = true;
  starProto.material = starMat;
  starProto.isPickable = false;
  starProto.alwaysSelectAsActiveMesh = true;
  starProto.parent = skyRoot;

  const starCount = 900;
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

  // Earthrise framed prominently beside the landed SpaceX Starship above the lunar horizon on spawn
  const earthPivot = new TransformNode('earthrisePivot', scene);
  earthPivot.position.set(92, 74, 228);
  earthPivot.rotation.z = 0.41; // 23.4° authentic axial tilt
  earthPivot.parent = skyRoot;

  const earth = MeshBuilder.CreateSphere('earthrise', { diameter: 38, segments: 48 }, scene);
  earth.parent = earthPivot;
  earth.rotation.y = 2.65; // Show Europe, Africa & Atlantic clearly on spawn
  earth.isPickable = false;
  earth.alwaysSelectAsActiveMesh = true;

  // Photorealistic NASA Blue Marble Next Generation equirectangular map (bundled locally for 100% offline PWA)
  const earthTex = new Texture('./textures/earth-blue-marble.jpg', scene, false, true);
  earthTex.anisotropicFilteringLevel = 4;

  const earthMat = new StandardMaterial('earthMat', scene);
  earthMat.diffuseTexture = earthTex;
  earthMat.emissiveTexture = earthTex;
  earthMat.emissiveColor = new Color3(0.46, 0.52, 0.6);
  earthMat.specularColor = new Color3(0.14, 0.24, 0.38);
  earthMat.specularPower = 24;
  earth.material = earthMat;

  // Subtle translucent procedural cloud layer slightly above Earth's surface
  const cloudMesh = MeshBuilder.CreateSphere('earthClouds', { diameter: 38.65, segments: 36 }, scene);
  cloudMesh.parent = earthPivot;
  cloudMesh.isPickable = false;
  cloudMesh.alwaysSelectAsActiveMesh = true;

  const cloudTex = new DynamicTexture('earthCloudTex', { width: 512, height: 256 }, scene, true);
  cloudTex.hasAlpha = true;
  const cctx = cloudTex.getContext() as unknown as CanvasRenderingContext2D;
  cctx.clearRect(0, 0, 512, 256);
  const crng = mulberry32(20261229);
  for (let i = 0; i < 64; i++) {
    const cx = crng() * 512;
    const cy = 22 + crng() * 212;
    const rx = 14 + crng() * 48;
    const ry = 3 + crng() * 10;
    const alpha = 0.08 + crng() * 0.22;
    cctx.fillStyle = `rgba(245, 250, 255, ${alpha.toFixed(2)})`;
    cctx.beginPath();
    cctx.ellipse(cx, cy, rx, ry, (crng() - 0.5) * 0.35, 0, Math.PI * 2);
    cctx.fill();
  }
  cloudTex.update(true);

  const cloudMat = new StandardMaterial('earthCloudMat', scene);
  cloudMat.diffuseTexture = cloudTex;
  cloudMat.emissiveTexture = cloudTex;
  cloudMat.emissiveColor = new Color3(0.62, 0.68, 0.78);
  cloudMat.useAlphaFromDiffuseTexture = true;
  cloudMat.specularColor = Color3.Black();
  cloudMat.backFaceCulling = true;
  cloudMesh.material = cloudMat;

  // Thin atmospheric Rayleigh blue glow shell around Earth
  const atmo = MeshBuilder.CreateSphere('earthAtmosphere', { diameter: 40.4, segments: 32 }, scene);
  atmo.parent = earthPivot;
  atmo.isPickable = false;
  atmo.alwaysSelectAsActiveMesh = true;
  const atmoMat = new StandardMaterial('earthAtmoMat', scene);
  atmoMat.emissiveColor = new Color3(0.24, 0.56, 1.0);
  atmoMat.diffuseColor = Color3.Black();
  atmoMat.alpha = 0.14;
  atmoMat.disableLighting = true;
  atmo.material = atmoMat;

  // Blazing stellar Sun (photosphere + inner corona + outer glare) aligned with DirectionalLight
  const sunPivot = new TransformNode('lunarSunPivot', scene);
  sunPivot.parent = skyRoot;

  const sunCore = MeshBuilder.CreateSphere('lunarSunCore', { diameter: 14.5, segments: 24 }, scene);
  sunCore.parent = sunPivot;
  sunCore.isPickable = false;
  sunCore.alwaysSelectAsActiveMesh = true;
  const sunCoreMat = new StandardMaterial('lunarSunCoreMat', scene);
  sunCoreMat.emissiveColor = new Color3(1.0, 0.99, 0.95);
  sunCoreMat.diffuseColor = Color3.Black();
  sunCoreMat.specularColor = Color3.Black();
  sunCoreMat.disableLighting = true;
  sunCore.material = sunCoreMat;

  const sunInnerHalo = MeshBuilder.CreateSphere(
    'lunarSunInnerHalo',
    { diameter: 25, segments: 20 },
    scene,
  );
  sunInnerHalo.parent = sunPivot;
  sunInnerHalo.isPickable = false;
  sunInnerHalo.alwaysSelectAsActiveMesh = true;
  const sunInnerMat = new StandardMaterial('lunarSunInnerHaloMat', scene);
  sunInnerMat.emissiveColor = new Color3(1.0, 0.94, 0.78);
  sunInnerMat.diffuseColor = Color3.Black();
  sunInnerMat.specularColor = Color3.Black();
  sunInnerMat.alpha = 0.28;
  sunInnerMat.alphaMode = 1; // ALPHA_ADD
  sunInnerMat.disableLighting = true;
  sunInnerHalo.material = sunInnerMat;

  const sunOuterHalo = MeshBuilder.CreateSphere(
    'lunarSunOuterHalo',
    { diameter: 44, segments: 18 },
    scene,
  );
  sunOuterHalo.parent = sunPivot;
  sunOuterHalo.isPickable = false;
  sunOuterHalo.alwaysSelectAsActiveMesh = true;
  const sunOuterMat = new StandardMaterial('lunarSunOuterHaloMat', scene);
  sunOuterMat.emissiveColor = new Color3(1.0, 0.86, 0.62);
  sunOuterMat.diffuseColor = Color3.Black();
  sunOuterMat.specularColor = Color3.Black();
  sunOuterMat.alpha = 0.11;
  sunOuterMat.alphaMode = 1; // ALPHA_ADD
  sunOuterMat.disableLighting = true;
  sunOuterHalo.material = sunOuterMat;

  return { skyRoot, earthMesh: earth, cloudMesh, sunPivot, sunInnerMat, sunOuterMat };
}

export interface TargetedBaseModuleInfo {
  id: string;
  kind: ModuleKind;
  name: string;
  powered: boolean;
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
  inColdCrater: boolean;
  base: BaseSimulationState;
  buildMode: boolean;
  cableMode: boolean;
  selectedBuildTier: TechTier;
  selectedModuleKind: ModuleKind;
  buildPreview: PlacementCandidate | null;
  targetedModule: TargetedBaseModuleInfo | null;
  cableStartNodeId: string | null;
  cableStartNodeName: string | null;
  targetedPowerNode: TargetedPowerNode | null;
  targetedCable: TargetedPowerCable | null;
  cableValidation: CableValidationResult | null;
  lunarCycle: LunarCycleSnapshot;
  rover: RoverTelemetry;
  roverBuilt: boolean;
  starterRobotDockUsed: boolean;
  inRover: boolean;
  nearRover: boolean;
  playTimeSec: number;
  resourceSeed: number;
  exploration: ExplorationMapSnapshot;
  mapModules: Array<{ x: number; z: number; powered: boolean; kind: ModuleKind }>;
}

export interface MoonSceneCallbacks {
  onPointerLockChange?: (locked: boolean) => void;
  onInventoryToggle?: () => void;
  onNotice?: (message: string) => void;
  onPermadeath?: () => void;
}

export interface MoonSceneController {
  scene: Scene;
  input: InputManager;
  applyQuality: (quality: QualityLevel) => void;
  setInputEnabled: (enabled: boolean) => void;
  setLookSensitivity: (sensitivity: number) => void;
  setAudioMuted: (muted: boolean) => void;
  setAudioVolume: (volume: number) => void;
  dropSupplyCrate: () => void;
  toggleHelmetLamp: () => void;
  toggleRover: () => boolean;
  toggleRoverHeadlights: () => void;
  advanceLunarTime: (phaseDelta: number) => void;
  setBuildMode: (active: boolean) => void;
  setCableMode: (active: boolean) => void;
  selectBuildTier: (tier: TechTier) => void;
  selectModuleKind: (kind: ModuleKind) => void;
  rotateBuildGhost: () => void;
  placeCurrentGhost: () => boolean;
  dismantleTargetedModule: () => boolean;
  triggerCableAction: () => boolean;
  disconnectTargetedCables: () => boolean;
  cancelCableStart: () => void;
  useConsumable: (item: 'o2_canister' | 'battery_cell') => boolean;
  craftRecipe: (recipeId: FieldRecipe['id']) => boolean;
  restartAfterPermadeath: () => void;
  buildSaveSnapshot: () => MoonSaveData;
  applySaveSnapshot: (save: MoonSaveData) => void;
  resetWorldState: (reason?: 'permadeath' | 'manual') => void;
  toggleInspector: () => Promise<boolean>;
  stepAndRender: () => void;
  getStats: () => MoonSceneStats;
  dispose: () => void;
}

/**
 * Lunar Survival Sandbox Scene:
 * - Landed SpaceX Starship starter base with external power terminal & charging apron
 * - Tesla Optimus-inspired humanoid robot POV arms + physical spinning rotary core drill
 * - Energy-driven robot survival (O2 irrelevant; energy draw scales with movement, sprinting & drilling)
 * - Explicit player-wired sagging 3D power cables (Solar -> Battery -> Factories -> Habitats)
 * - 3 Tech Tiers (1: Robot & Power, 2: Factories, 3: Human Settler Habitats & Hydroponics)
 * - Sparse geologically realistic deposits (Water Ice strictly in deep sheltered craters)
 * - Photorealistic NASA Blue Marble Earth texture (Wikimedia Commons, offline bundled)
 */
export async function createMoonScene(
  engine: AbstractEngine,
  canvas: HTMLCanvasElement,
  initialQuality: QualityLevel,
  initialSave: MoonSaveData | null,
  callbacks: MoonSceneCallbacks = {},
): Promise<MoonSceneController> {
  const worldSeed = initialSave?.worldSeed ?? DEFAULT_WORLD_SEED;
  let resourceSeed = initialSave?.resourceSeed ?? worldSeed;
  const scene = new Scene(engine);
  scene.preventDefaultOnPointerDown = false;
  scene.preventDefaultOnPointerUp = false;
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
  sunLight.shadowMaxZ = 140;
  sunLight.shadowOrthoScale = 0.16;

  const earthshine = new HemisphericLight('earthshine', new Vector3(0, 1, 0), scene);
  earthshine.intensity = 0.2;
  earthshine.diffuse = new Color3(0.45, 0.62, 0.92);
  earthshine.groundColor = new Color3(0.06, 0.07, 0.09);

  // 3. Infinite-horizon starfield + photorealistic Blue Marble Earthrise
  const sky = createLunarSky(scene);

  // 4. First-Person Tesla Optimus Robot Controller & Cross-Device InputManager
  const input = new InputManager(canvas, callbacks.onPointerLockChange);
  const player = new LunarPlayerController(
    scene,
    DEFAULT_PLAYER_SPAWN.x,
    DEFAULT_PLAYER_SPAWN.z,
    worldSeed,
  );
  scene.activeCamera = player.camera;

  // 5. Shadow generator & landed SpaceX Starship base landmark at (0, groundY, 0)
  const dynamicBodies: Array<{ mesh: Mesh; aggregate: PhysicsAggregate }> = [];
  let shadowGen: ShadowGenerator | CascadedShadowGenerator | null = null;
  const starship = createStarshipBase(scene, null, worldSeed);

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
      csm.shadowMaxZ = 85;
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

    starship.setShadowGenerator(shadowGen);
    for (const item of dynamicBodies) {
      shadowGen.addShadowCaster(item.mesh, true);
    }
  };

  rebuildShadows(initialQuality);

  // 6. Terrain chunks, sparse resource veins, modular base + cable manager, Rover & Web Audio
  const terrain = new TerrainChunkManager(scene, initialQuality, shadowGen, worldSeed);
  terrain.ensureSpawnChunkReady();

  const resources = new ResourceNodeManager(
    scene,
    worldSeed,
    initialSave?.depletedNodeIds ?? [],
    resourceSeed,
  );
  const building = new BaseBuildingManager(scene, shadowGen, worldSeed);
  building.setStarshipAnchor(
    starship.terminalPosition,
    starship.groundY,
    starship.terminalPositions,
  );
  let rover: LunarRoverController | null = null;
  const audio = new LunarAudioEngine();
  const exploration = new ExplorationMapTracker(worldSeed, initialSave?.exploredCells ?? []);

  const IDLE_ROVER_TELEMETRY: RoverTelemetry = {
    x: DEFAULT_ROVER_SPAWN.x,
    y: 0,
    z: DEFAULT_ROVER_SPAWN.z,
    speedMs: 0,
    speedKmh: 0,
    headingDeg: 0,
    battery: 100,
    headlightsOn: true,
    charging: false,
    occupied: false,
  };

  const DEFAULT_SAVED_ROVER: SavedRoverState = {
    x: DEFAULT_ROVER_SPAWN.x,
    y: 1.2,
    z: DEFAULT_ROVER_SPAWN.z,
    yaw: DEFAULT_ROVER_SPAWN.yaw,
    battery: 100,
    headlightsOn: true,
  };

  const spawnRoverAt = (x: number, z: number, yaw: number): LunarRoverController => {
    if (rover) {
      rover.dispose();
    }
    rover = new LunarRoverController(scene, shadowGen, worldSeed, { x, z, yaw });
    return rover;
  };

  const disposeRover = () => {
    if (rover) {
      rover.setOccupied(false);
      rover.dispose();
      rover = null;
    }
  };

  // 7. Robot Survival, Inventory, Build/Cable Mode, Tech Tiers, Lunar Cycle & Base Network state
  let suit: SuitVitals = createInitialSuitVitals();
  let permadeathTriggered = false;
  let inventory: InventoryMap = createDefaultInventory();
  let playTimeSec = 0;
  let targetNode: TargetedResourceNode | null = null;
  let isMiningNow = false;
  let inColdCrater = false;

  let buildMode = false;
  let cableMode = false;
  let selectedBuildTier: TechTier = 1;
  let selectedModuleKind: ModuleKind = 'printer_3d';
  let manualRotationY = 0;
  let buildPreview: PlacementCandidate | null = null;
  let targetedModule: TargetedBaseModuleInfo | null = null;
  let cableStartNodeId: string | null = null;
  let cableStartNodeName: string | null = null;
  let targetedPowerNode: TargetedPowerNode | null = null;
  let targetedCable: TargetedPowerCable | null = null;
  let cableValidation: CableValidationResult | null = null;

  let baseSim: BaseSimulationState = createEmptyBaseSimState(STARSHIP_INITIAL_CHARGE);
  let baseStoredEnergy = 0;
  let batteryLevels: Record<string, number> = {
    [STARSHIP_NODE_ID]: STARSHIP_INITIAL_CHARGE,
  };
  let starterRobotDockUsed = false;
  const printerActiveUntil = new Map<string, number>();
  let lastLinkHash = '';
  let prevUnlockedTier: TechTier = 1;

  let lunarCyclePhase = initialSave?.lunarCyclePhase ?? INITIAL_LUNAR_CYCLE_PHASE;
  let cycleSnapshot: LunarCycleSnapshot = evaluateLunarCycle(lunarCyclePhase);
  let inRover = false;

  const getActivePrinterIds = (): string[] => {
    const active: string[] = [];
    for (const [id, until] of Array.from(printerActiveUntil.entries())) {
      if (until > playTimeSec) {
        active.push(id);
      } else {
        printerActiveUntil.delete(id);
      }
    }
    return active;
  };

  const triggerNearestPrinterProduction = (x: number, z: number, durationSec: number) => {
    const poweredSet = new Set(baseSim.poweredModuleIds);
    let bestId: string | null = null;
    let bestDist = PRINTER_BUILD_RADIUS + 0.5;
    for (const mod of building.getRecords()) {
      if (mod.kind !== 'printer_3d' || !poweredSet.has(mod.id)) continue;
      const d = Math.hypot(mod.x - x, mod.z - z);
      if (d <= bestDist) {
        bestDist = d;
        bestId = mod.id;
      }
    }
    if (bestId) {
      const nextUntil = Math.max(printerActiveUntil.get(bestId) ?? 0, playTimeSec + durationSec);
      printerActiveUntil.set(bestId, nextUntil);
    }
  };

  const applyCycleLighting = (anchorX: number, anchorY: number, anchorZ: number) => {
    sunDirection.set(
      cycleSnapshot.sunDirection.x,
      cycleSnapshot.sunDirection.y,
      cycleSnapshot.sunDirection.z,
    );
    sunLight.direction.copyFrom(sunDirection);
    sunLight.position.set(
      anchorX - sunDirection.x * 84,
      anchorY - sunDirection.y * 84,
      anchorZ - sunDirection.z * 84,
    );
    sunLight.intensity = cycleSnapshot.sunIntensity;
    earthshine.intensity = cycleSnapshot.earthshineIntensity;

    // Place the visible stellar Sun at the exact origin of the directional sunlight
    const sunOrbitDist = 310;
    sky.sunPivot.position.set(
      cycleSnapshot.sunSkyPosition.x * sunOrbitDist,
      cycleSnapshot.sunSkyPosition.y * sunOrbitDist,
      cycleSnapshot.sunSkyPosition.z * sunOrbitDist,
    );
    const sunVisible = cycleSnapshot.sunElevation > -0.06;
    sky.sunPivot.setEnabled(sunVisible);
    if (sunVisible) {
      const glare = 0.25 + cycleSnapshot.sunlightFactor * 0.75;
      sky.sunInnerMat.alpha = 0.28 * glare;
      sky.sunOuterMat.alpha = 0.11 * glare;
    }
  };

  const syncBaseConduits = (force = false) => {
    const hash = [
      baseSim.links.map((l) => `${l.id}:${l.powered ? 1 : 0}`).join(','),
      baseSim.poweredModuleIds.join(','),
      baseSim.activePrinterIds.join(','),
      baseSim.totalModules,
    ].join('|');
    if (force || hash !== lastLinkHash) {
      lastLinkHash = hash;
      building.syncConduitLinks(
        baseSim.links,
        baseSim.poweredModuleIds,
        baseSim.activePrinterIds,
      );
    }
    building.updateBatteryDisplays(baseSim.batteryStatuses);
  };

  const refreshBaseSimulationNow = (dtSec = 0) => {
    const p = player.getPosition();
    const rPos = rover ? rover.getPosition() : null;
    baseSim = stepBaseSimulation({
      prevStoredEnergy: baseStoredEnergy,
      prevBatteryLevels: batteryLevels,
      modules: building.getRecords(),
      cables: building.getCables(),
      playerX: p.x,
      playerZ: p.z,
      roverX: rPos?.x,
      roverZ: rPos?.z,
      activePrinterIds: getActivePrinterIds(),
      dtSec,
      sunlightFactor: cycleSnapshot.sunlightFactor,
    });
    baseStoredEnergy = baseSim.storedEnergy;
    batteryLevels = baseSim.batteryLevels;
    syncBaseConduits(false);

    if (baseSim.unlockedTechTier > prevUnlockedTier) {
      prevUnlockedTier = baseSim.unlockedTechTier;
      const tierInfo = TECH_TIERS[baseSim.unlockedTechTier];
      callbacks.onNotice?.(`🎉 ${tierInfo.label} freigeschaltet!`);
    }
  };

  const applySaveSnapshot = (save: MoonSaveData) => {
    if (inRover) {
      rover?.setOccupied(false);
      scene.activeCamera = player.camera;
      inRover = false;
    }

    player.restoreState(save.player);
    if (save.roverBuilt) {
      const activeRover = spawnRoverAt(save.rover.x, save.rover.z, save.rover.yaw);
      activeRover.restoreState(save.rover);
    } else {
      disposeRover();
    }
    lunarCyclePhase = save.lunarCyclePhase;
    cycleSnapshot = evaluateLunarCycle(lunarCyclePhase);

    suit = {
      ...createInitialSuitVitals(),
      oxygen: 100,
      power: save.suit.power,
      suitTempC: save.suit.suitTempC,
      health: save.suit.health,
      incapacitated: save.suit.health <= 0,
    };
    permadeathTriggered = suit.incapacitated;
    inventory = { ...save.inventory };
    playTimeSec = save.playTimeSec;
    baseStoredEnergy = save.baseStoredEnergy ?? 0;
    batteryLevels = save.batteryLevels
      ? { ...save.batteryLevels }
      : { [STARSHIP_NODE_ID]: STARSHIP_INITIAL_CHARGE };
    starterRobotDockUsed =
      save.starterRobotDockUsed ??
      (save.placedModules ?? []).some((m) => m.kind === 'charging_dock');
    printerActiveUntil.clear();
    resourceSeed = save.resourceSeed ?? save.worldSeed;

    const p = player.getPosition();
    const rPos = rover ? rover.getPosition() : null;
    terrain.update(p.x, p.z, true);
    resources.setDepletedNodeIds(save.depletedNodeIds, p.x, p.z, resourceSeed);
    exploration.restoreCellKeys(save.exploredCells ?? []);
    exploration.revealAround(p.x, p.z, 26);
    building.restoreModules(save.placedModules ?? []);
    building.restoreCables(save.powerCables ?? []);
    baseSim = stepBaseSimulation({
      prevStoredEnergy: baseStoredEnergy,
      prevBatteryLevels: save.batteryLevels ? batteryLevels : undefined,
      modules: building.getRecords(),
      cables: building.getCables(),
      playerX: p.x,
      playerZ: p.z,
      roverX: rPos?.x,
      roverZ: rPos?.z,
      activePrinterIds: [],
      dtSec: 0,
      sunlightFactor: cycleSnapshot.sunlightFactor,
    });
    baseStoredEnergy = baseSim.storedEnergy;
    batteryLevels = baseSim.batteryLevels;
    prevUnlockedTier = baseSim.unlockedTechTier;
    syncBaseConduits(true);
    applyCycleLighting(p.x, p.y, p.z);
  };

  if (initialSave) {
    applySaveSnapshot(initialSave);
  } else {
    const spawnPos = player.getPosition();
    terrain.update(spawnPos.x, spawnPos.z, true);
    resources.updateStreaming(spawnPos.x, spawnPos.z, true);
    applyCycleLighting(spawnPos.x, spawnPos.y, spawnPos.z);
  }

  // 8. Interactive Havok 1/6 g supply crates placed beside the Starship ramp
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

  spawnCrateAt(-8.8, starship.groundY + 3.2, -9.4);
  spawnCrateAt(-7.4, starship.groundY + 4.4, -10.2);

  const dropSupplyCrate = () => {
    const activeCam = inRover && rover ? rover.camera : player.camera;
    const p = inRover && rover ? rover.getPosition() : player.getPosition();
    const forward = activeCam.getDirection(Vector3.Forward());
    const dropX = p.x + forward.x * 4.5;
    const dropZ = p.z + forward.z * 4.5;
    const groundY = sampleLunarHeight(dropX, dropZ, worldSeed);
    spawnCrateAt(dropX, Math.max(p.y + 4.2, groundY + 5.5), dropZ);
  };

  // Build Mode & Craftable Power Cable Wiring actions
  const clearCableSelection = () => {
    cableStartNodeId = null;
    cableStartNodeName = null;
    cableValidation = null;
    building.hideCablePreview();
  };

  const setBuildMode = (active: boolean) => {
    if (active && inRover) {
      callbacks.onNotice?.('Verlasse zuerst den Mond-Rover (Taste V), um Module zu bauen.');
      return;
    }
    buildMode = active;
    if (active) {
      cableMode = selectedModuleKind === 'power_cable';
      if (cableMode) {
        building.hideGhost();
        buildPreview = null;
      }
    } else {
      cableMode = false;
      clearCableSelection();
      building.hideGhost();
      building.setPrinterRangeVisible(false);
      buildPreview = null;
      targetedModule = null;
      targetedPowerNode = null;
    }
  };

  const setCableMode = (active: boolean) => {
    if (active && inRover) {
      callbacks.onNotice?.('Verlasse zuerst den Mond-Rover (Taste V), um Stromkabel zu verlegen.');
      return;
    }
    cableMode = active;
    if (active) {
      buildMode = true;
      selectedBuildTier = 1;
      selectedModuleKind = 'power_cable';
      building.hideGhost();
      buildPreview = null;
      callbacks.onNotice?.(
        'Stromkabel gewählt (1 Erz): Klicke zwei Module (oder den Starship-Verteiler) in Nähe des 3D-Druckers an.',
      );
    } else {
      clearCableSelection();
      targetedPowerNode = null;
      if (selectedModuleKind === 'power_cable') {
        selectedModuleKind = baseSim.has3DPrinter ? 'solar_panel' : 'printer_3d';
      }
    }
  };

  const selectBuildTier = (tier: TechTier) => {
    selectedBuildTier = tier;
    cableMode = false;
    clearCableSelection();
    const tierModules = MODULES_BY_TIER[tier];
    if (tierModules.length > 0 && MODULE_CATALOG[selectedModuleKind].tier !== tier) {
      selectedModuleKind = tierModules[0];
    }
    if (!buildMode && !inRover) {
      buildMode = true;
    }
  };

  const selectModuleKind = (kind: ModuleKind) => {
    if (inRover) {
      callbacks.onNotice?.('Verlasse zuerst den Mond-Rover (Taste V), um Module zu bauen.');
      return;
    }
    const def = MODULE_CATALOG[kind];
    selectedBuildTier = def.tier;
    selectedModuleKind = kind;
    clearCableSelection();
    if (kind === 'power_cable') {
      buildMode = true;
      cableMode = true;
      building.hideGhost();
      buildPreview = null;
    } else {
      cableMode = false;
      targetedPowerNode = null;
      if (!buildMode) {
        buildMode = true;
      }
    }
  };

  const rotateBuildGhost = () => {
    manualRotationY = (manualRotationY + Math.PI / 4) % (Math.PI * 2);
  };

  const placeCurrentGhost = (): boolean => {
    if (!buildMode || cableMode || !buildPreview || inRover) return false;
    const def = MODULE_CATALOG[buildPreview.kind];
    if (def.tier > baseSim.unlockedTechTier) {
      callbacks.onNotice?.(TECH_TIERS[def.tier].unlockRequirement);
      return false;
    }
    if (!buildPreview.valid) {
      callbacks.onNotice?.(buildPreview.reason ?? 'Hier nicht platzierbar.');
      return false;
    }

    const isFreeStarterRobotDock =
      buildPreview.kind === 'charging_dock' && !starterRobotDockUsed;

    if (!isFreeStarterRobotDock) {
      const nextInv = deductModuleCost(inventory, buildPreview.kind);
      if (!nextInv) {
        callbacks.onNotice?.('Ressourcen fehlen.');
        return false;
      }
      inventory = nextInv;
    }

    if (buildPreview.kind === 'lunar_rover') {
      spawnRoverAt(buildPreview.x, buildPreview.z, buildPreview.rotationY);
      triggerNearestPrinterProduction(buildPreview.x, buildPreview.z, 8.0);
      refreshBaseSimulationNow(0);
      audio.playBuildChime(false);
      setBuildMode(false);
      callbacks.onNotice?.(
        'Mond-Rover gefertigt! Parke ihn zum Laden direkt auf der bestromten Rover-Ladestation.',
      );
      return true;
    }

    building.placeModule({
      kind: buildPreview.kind,
      x: buildPreview.x,
      y: buildPreview.y,
      z: buildPreview.z,
      rotationY: buildPreview.rotationY,
      ...(isFreeStarterRobotDock ? { isStarterFree: true } : {}),
    });

    if (isFreeStarterRobotDock) {
      starterRobotDockUsed = true;
    } else if (buildPreview.kind !== 'printer_3d') {
      const costUnits = Object.values(def.cost).reduce((sum, v) => sum + (v ?? 0), 0);
      const printDuration = Math.min(8.5, 3.0 + costUnits * 0.35);
      triggerNearestPrinterProduction(buildPreview.x, buildPreview.z, printDuration);
    }

    refreshBaseSimulationNow(0);
    syncBaseConduits(true);
    audio.playBuildChime(false);

    if (buildPreview.kind === 'printer_3d') {
      callbacks.onNotice?.(
        `3D-Drucker platziert! Verbinde ihn per Stromkabel [2] mit dem Starship oder Solar/Akku.`,
      );
    } else if (isFreeStarterRobotDock) {
      callbacks.onNotice?.(
        'Roboter-Ladestation (Startkit) aufgestellt — per Stromkabel [2] mit einem Starship-Port verbinden!',
      );
    } else {
      callbacks.onNotice?.(
        buildPreview.snappedToModuleId
          ? `${def.name} gedruckt & angedockt — per Stromkabel verbinden!`
          : `${def.name} gedruckt — per Stromkabel verbinden!`,
      );
    }
    return true;
  };

  const removeTargetedCable = (): boolean => {
    if (!targetedCable) return false;
    const removed = building.removeCableById(targetedCable.id);
    if (!removed) return false;
    const label = `${targetedCable.fromName} ↔ ${targetedCable.toName}`;
    targetedCable = null;
    building.setTargetedCableId(null);
    inventory = refundModuleCost(inventory, 'power_cable');
    refreshBaseSimulationNow(0);
    syncBaseConduits(true);
    audio.playBuildChime(true);
    callbacks.onNotice?.(`Stromkabel entfernt: ${label} (1 Erz erstattet).`);
    return true;
  };

  const dismantleTargetedModule = (): boolean => {
    if (!buildMode || cableMode || inRover) return false;
    if (!targetedModule) {
      return removeTargetedCable();
    }
    const attachedCables = building
      .getCables()
      .filter((c) => c.fromId === targetedModule!.id || c.toId === targetedModule!.id).length;
    const removed = building.removeModule(targetedModule.id);
    if (!removed) return false;

    if (removed.isStarterFree) {
      starterRobotDockUsed = false;
    } else {
      inventory = refundModuleCost(inventory, removed.kind);
    }
    for (let i = 0; i < attachedCables; i++) {
      inventory = refundModuleCost(inventory, 'power_cable');
    }
    delete batteryLevels[removed.id];
    printerActiveUntil.delete(removed.id);
    refreshBaseSimulationNow(0);
    syncBaseConduits(true);
    audio.playBuildChime(true);

    callbacks.onNotice?.(
      removed.isStarterFree
        ? `${MODULE_CATALOG[removed.kind].name} (Startkit) abgebaut — erneut kostenlos aufstellbar.`
        : `${MODULE_CATALOG[removed.kind].name} zurückgebaut (100 % erstattet).`,
    );
    targetedModule = null;
    return true;
  };

  const triggerCableAction = (): boolean => {
    if (!cableMode || inRover) return false;
    if (!targetedPowerNode) {
      if (cableStartNodeId) {
        clearCableSelection();
        callbacks.onNotice?.('Stromkabel abgebrochen.');
      } else {
        callbacks.onNotice?.('Ziele auf ein Modul oder einen Starship-Stromport.');
      }
      return false;
    }

    if (!cableStartNodeId) {
      cableStartNodeId = targetedPowerNode.id;
      cableStartNodeName = targetedPowerNode.name;
      audio.playPickupChime();
      callbacks.onNotice?.(`Startpunkt: ${targetedPowerNode.name} — Zielmodul anklicken!`);
      return true;
    }

    if (cableStartNodeId === targetedPowerNode.id) {
      clearCableSelection();
      callbacks.onNotice?.('Kabelauswahl aufgehoben.');
      return false;
    }

    // Toggle existing cable off if already connected (refunds cable cost)
    const validation = validatePowerCableConnection({
      fromId: cableStartNodeId,
      toId: targetedPowerNode.id,
      modules: building.getRecords(),
      existingCables: building.getCables(),
    });

    if (validation.alreadyConnected) {
      building.removeCableBetween(cableStartNodeId, targetedPowerNode.id);
      inventory = refundModuleCost(inventory, 'power_cable');
      clearCableSelection();
      refreshBaseSimulationNow(0);
      syncBaseConduits(true);
      audio.playBuildChime(true);
      callbacks.onNotice?.('Stromkabel getrennt (Ressourcen erstattet).');
      return true;
    }

    if (!canAffordModule(inventory, 'power_cable')) {
      callbacks.onNotice?.('Ressourcen fehlen (1 Erz für Stromkabel).');
      return false;
    }

    const res = building.addCable(cableStartNodeId, targetedPowerNode.id);
    if (!res.cable) {
      callbacks.onNotice?.(res.reason ?? 'Stromkabel nicht möglich.');
      return false;
    }

    const nextInv = deductModuleCost(inventory, 'power_cable');
    if (nextInv) {
      inventory = nextInv;
    }

    const pPos = player.getPosition();
    triggerNearestPrinterProduction(pPos.x, pPos.z, 1.8);

    const startName = cableStartNodeName ?? 'Modul';
    const endName = targetedPowerNode.name;
    clearCableSelection();
    refreshBaseSimulationNow(0);
    syncBaseConduits(true);
    audio.playBuildChime(false);
    callbacks.onNotice?.(`⚡ Stromkabel verlegt: ${startName} ↔ ${endName}`);
    return true;
  };

  const disconnectTargetedCables = (): boolean => {
    if (!cableMode || inRover) return false;
    if (cableStartNodeId) {
      clearCableSelection();
      callbacks.onNotice?.('Kabelziehung abgebrochen.');
      return true;
    }
    if (targetedCable) {
      return removeTargetedCable();
    }
    if (!targetedPowerNode) return false;
    const count = building.removeCablesForNode(targetedPowerNode.id);
    if (count === 0) return false;
    for (let i = 0; i < count; i++) {
      inventory = refundModuleCost(inventory, 'power_cable');
    }
    refreshBaseSimulationNow(0);
    syncBaseConduits(true);
    audio.playBuildChime(true);
    callbacks.onNotice?.(`${count} Stromkabel von ${targetedPowerNode.name} getrennt (erstattet).`);
    return true;
  };

  // Lunar Rover actions
  const toggleRover = (): boolean => {
    if (!rover) {
      callbacks.onNotice?.(
        'Kein Mond-Rover vorhanden — baue zuerst einen Rover in Stufe 1 des Tech-Trees (Taste B).',
      );
      return false;
    }
    if (inRover) {
      rover.setOccupied(false);
      const exit = rover.getExitPosition();
      player.dismountAt(exit.x, exit.y, exit.z, exit.yaw);
      scene.activeCamera = player.camera;
      inRover = false;
      audio.playBuildChime(true);
      callbacks.onNotice?.('Mond-Rover verlassen.');
      return true;
    }

    if (suit.incapacitated) return false;
    const p = player.getPosition();
    if (!rover.isNearPosition(p.x, p.z)) {
      callbacks.onNotice?.('Geh näher an den Mond-Rover heran, um einzusteigen.');
      return false;
    }

    setBuildMode(false);
    targetNode = null;
    isMiningNow = false;
    resources.updateMining(false, null, drillOrigin, 0);

    rover.setOccupied(true);
    scene.activeCamera = rover.camera;
    inRover = true;
    audio.playBuildChime(false);
    callbacks.onNotice?.(
      'Mond-Rover gekoppelt — WASD: Fahren · Shift: Boost · F: Scheinwerfer · V: Aussteigen',
    );
    return true;
  };

  const toggleRoverHeadlights = () => {
    rover?.toggleHeadlights();
  };

  const advanceLunarTime = (phaseDelta: number) => {
    lunarCyclePhase = (((lunarCyclePhase + phaseDelta) % 1) + 1) % 1;
    cycleSnapshot = evaluateLunarCycle(lunarCyclePhase);
    const anchor = inRover && rover ? rover.getPosition() : player.getPosition();
    applyCycleLighting(anchor.x, anchor.y, anchor.z);
    callbacks.onNotice?.(`Mondzeit: ${cycleSnapshot.clockLabel} (${cycleSnapshot.phaseLabel})`);
  };

  const useConsumable = (item: 'o2_canister' | 'battery_cell'): boolean => {
    if (item === 'o2_canister') {
      callbacks.onNotice?.('Optimus ist ein Roboter und benötigt keinen Sauerstoff.');
      return false;
    }
    const nextInv = consumeItem(inventory, item, 1);
    if (!nextInv) return false;
    inventory = nextInv;
    audio.playPickupChime();
    suit = { ...suit, power: Math.min(100, Math.round((suit.power + 45) * 100) / 100) };
    callbacks.onNotice?.('Reserve-Akku eingesetzt (+45 % Roboter-Energie)');
    return true;
  };

  const craftRecipe = (recipeId: FieldRecipe['id']): boolean => {
    const recipe = ALL_RECIPES.find((r) => r.id === recipeId);
    if (!recipe) return false;
    if (recipe.requiresRefinery && !baseSim.nearRefinery) {
      callbacks.onNotice?.('Benötigt eine bestromte Erz-Raffinerie (Stufe 2) in der Nähe.');
      return false;
    }
    if (recipe.requiresCraftingStation && !baseSim.nearCraftingStation) {
      callbacks.onNotice?.('Benötigt eine bestromte Komponenten-Fabrik (Stufe 2) in der Nähe.');
      return false;
    }
    if (recipe.requiresIcePlant && !baseSim.nearIcePlant) {
      callbacks.onNotice?.('Benötigt ein bestromtes Eis- & Treibstoffwerk (Stufe 2) in der Nähe.');
      return false;
    }
    const nextInv = applyRecipe(inventory, recipe);
    if (!nextInv) return false;
    inventory = nextInv;
    audio.playPickupChime();
    const outDef = ITEM_CATALOG[recipe.output.item];
    callbacks.onNotice?.(`Gefertigt: +${recipe.output.count} ${outDef.name}`);
    return true;
  };

  const resetWorldState = (reason: 'permadeath' | 'manual' = 'manual') => {
    if (inRover) {
      rover?.setOccupied(false);
      scene.activeCamera = player.camera;
      inRover = false;
    }
    player.respawnAtLander();
    disposeRover();
    lunarCyclePhase = INITIAL_LUNAR_CYCLE_PHASE;
    cycleSnapshot = evaluateLunarCycle(lunarCyclePhase);
    suit = createInitialSuitVitals();
    permadeathTriggered = false;
    inventory = createDefaultInventory();
    playTimeSec = 0;
    baseStoredEnergy = 0;
    batteryLevels = { [STARSHIP_NODE_ID]: STARSHIP_INITIAL_CHARGE };
    starterRobotDockUsed = false;
    printerActiveUntil.clear();
    prevUnlockedTier = 1;
    selectedBuildTier = 1;
    selectedModuleKind = 'printer_3d';
    targetNode = null;
    isMiningNow = false;
    setBuildMode(false);
    building.restoreModules([]);
    building.restoreCables([]);
    baseSim = createEmptyBaseSimState(STARSHIP_INITIAL_CHARGE);
    syncBaseConduits(true);

    // Permadeath & fresh start: regenerate the entire lunar resource distribution
    resourceSeed = generateFreshResourceSeed(resourceSeed);

    const p = player.getPosition();
    terrain.update(p.x, p.z, true);
    resources.regenerateWithSeed(resourceSeed, p.x, p.z);
    exploration.reset();
    exploration.revealAround(p.x, p.z, 26);
    applyCycleLighting(p.x, p.y, p.z);
    callbacks.onNotice?.(
      reason === 'permadeath'
        ? 'PERMADEATH — Neue Optimus-Einheit gestartet, Ressourcenkarte neu generiert.'
        : 'Frische Mond-Mission gestartet — Ressourcen neu verteilt.',
    );
  };

  const restartAfterPermadeath = () => {
    resetWorldState('permadeath');
  };

  const buildSaveSnapshot = (): MoonSaveData => {
    const savedPlayer = player.getSaveState();
    if (inRover && rover) {
      const exit = rover.getExitPosition();
      savedPlayer.x = Math.round(exit.x * 100) / 100;
      savedPlayer.y = Math.round(exit.y * 100) / 100;
      savedPlayer.z = Math.round(exit.z * 100) / 100;
      savedPlayer.yaw = Math.round(exit.yaw * 1000) / 1000;
    }
    return {
      schemaVersion: SAVE_SCHEMA_VERSION,
      slotId: AUTOSAVE_SLOT_ID,
      saveName: 'Starship-Mission',
      worldSeed,
      resourceSeed,
      savedAt: Date.now(),
      playTimeSec: Math.round(playTimeSec),
      player: savedPlayer,
      suit: {
        oxygen: 100,
        power: suit.power,
        suitTempC: suit.suitTempC,
        health: suit.health,
      },
      inventory: { ...inventory },
      depletedNodeIds: resources.getDepletedNodeIds(),
      placedModules: building.getRecords(),
      powerCables: building.getCables(),
      baseStoredEnergy: Math.round(baseStoredEnergy * 100) / 100,
      batteryLevels: { ...batteryLevels },
      starterRobotDockUsed,
      lunarCyclePhase: Math.round(lunarCyclePhase * 10000) / 10000,
      rover: rover ? rover.getSaveState() : { ...DEFAULT_SAVED_ROVER },
      roverBuilt: rover !== null,
      exploredCells: exploration.getCellKeys(),
    };
  };

  const applyQuality = (quality: QualityLevel) => {
    rebuildShadows(quality);
    terrain.applyQuality(quality, shadowGen);
    building.setShadowGenerator(shadowGen);
    rover?.setShadowGenerator(shadowGen);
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
  const drillOrigin = new Vector3();
  const cableAimPos = new Vector3();

  const stepAndRender = () => {
    const now = performance.now();
    const dtSec = Math.min(0.1, Math.max(0.001, (now - lastFrameTime) / 1000));
    lastFrameTime = now;

    // Gentle real-time axial rotation of Blue Marble Earth & drifting clouds
    sky.earthMesh.rotation.y += dtSec * 0.004;
    sky.cloudMesh.rotation.y += dtSec * 0.0065;

    const frameInput = input.sample(dtSec);

    if (frameInput.toggleInventoryJustPressed) {
      callbacks.onInventoryToggle?.();
    }
    if (frameInput.toggleVehicleJustPressed) {
      toggleRover();
    }

    if (!inRover && !suit.incapacitated) {
      if (frameInput.toggleBuildJustPressed) {
        setBuildMode(!buildMode);
      }
      if (frameInput.selectBuildSlot !== null) {
        const tierList = MODULES_BY_TIER[selectedBuildTier];
        const kind = tierList[frameInput.selectBuildSlot];
        if (kind) selectModuleKind(kind);
      }
      if (buildMode && !cableMode && frameInput.rotateBuildJustPressed) {
        rotateBuildGhost();
      }
    }

    // Advance dynamic Lunar Day/Night solar cycle
    if (!suit.incapacitated) {
      playTimeSec += dtSec;
      lunarCyclePhase = advanceLunarPhase(lunarCyclePhase, dtSec);
      cycleSnapshot = evaluateLunarCycle(lunarCyclePhase);
    }

    // Lunar Rover ONLY charges when parked directly on a powered Rover Charging Station
    const roverOnDock = rover !== null && baseSim.roverOnChargingDock;

    if (!suit.incapacitated) {
      if (inRover && rover) {
        rover.update(frameInput, dtSec, cycleSnapshot.sunlightFactor, roverOnDock);
        const rPos = rover.getPosition();
        player.syncToVehicle(rPos.x, rPos.y, rPos.z);
      } else {
        player.update(frameInput, dtSec, suit.power < 8);
        rover?.update(null, dtSec, cycleSnapshot.sunlightFactor, roverOnDock);
      }
    } else {
      rover?.update(null, dtSec, cycleSnapshot.sunlightFactor, roverOnDock);
    }

    const anchorPos = inRover && rover ? rover.getPosition() : player.getPosition();
    terrain.update(anchorPos.x, anchorPos.z);
    resources.updateStreaming(anchorPos.x, anchorPos.z);
    exploration.revealAround(anchorPos.x, anchorPos.z, inRover ? 40 : 26);

    // Show 18 m build-zone ground ring around placed 3D-Drucker(s) while in Build Mode
    building.setPrinterRangeVisible(buildMode && !inRover && !suit.incapacitated);

    // Build / Craftable Power Cable Mode vs Mechanical Rotary Core Drill Mode
    if (inRover) {
      building.hideGhost();
      building.hideCablePreview();
      building.setTargetedCableId(null);
      buildPreview = null;
      targetedModule = null;
      targetedPowerNode = null;
      targetedCable = null;
      cableValidation = null;
      targetNode = null;
      isMiningNow = false;
      resources.updateMining(false, null, drillOrigin, dtSec);
    } else {
      player.camera.getDirectionToRef(Vector3.Forward(), rayForward);
      player.camera.getDirectionToRef(Vector3.Right(), rayRight);

      if (cableMode && !suit.incapacitated) {
        building.hideGhost();
        buildPreview = null;
        targetedModule = null;
        targetNode = null;
        isMiningNow = false;
        resources.updateMining(false, null, drillOrigin, dtSec);

        targetedPowerNode = building.findTargetedPowerNode(player.camera.position, rayForward);
        targetedCable =
          !cableStartNodeId && !targetedPowerNode
            ? building.findTargetedCable(player.camera.position, rayForward)
            : null;
        building.setTargetedCableId(targetedCable?.id ?? null);

        if (cableStartNodeId) {
          if (targetedPowerNode && targetedPowerNode.id !== cableStartNodeId) {
            cableValidation = validatePowerCableConnection({
              fromId: cableStartNodeId,
              toId: targetedPowerNode.id,
              modules: building.getRecords(),
              existingCables: building.getCables(),
            });
            cableAimPos.set(
              targetedPowerNode.terminalX,
              targetedPowerNode.terminalY,
              targetedPowerNode.terminalZ,
            );
            building.updateCablePreview(
              cableStartNodeId,
              cableAimPos,
              cableValidation.valid || cableValidation.alreadyConnected,
            );
          } else {
            cableValidation = null;
            cableAimPos
              .copyFrom(player.camera.position)
              .addInPlaceFromFloats(rayForward.x * 5.2, rayForward.y * 5.2 - 0.15, rayForward.z * 5.2);
            const startPos = building.getTerminalPosition(cableStartNodeId);
            const withinRange = startPos ? Vector3.Distance(startPos, cableAimPos) <= 26.0 : false;
            building.updateCablePreview(cableStartNodeId, cableAimPos, withinRange);
          }
        } else {
          cableValidation = null;
          building.hideCablePreview();
        }

        if (frameInput.primaryClickJustPressed) {
          triggerCableAction();
        }
        if (frameInput.dismantleJustPressed) {
          disconnectTargetedCables();
        }
      } else if (buildMode && !suit.incapacitated) {
        building.hideCablePreview();
        targetedPowerNode = null;
        cableValidation = null;
        targetNode = null;
        isMiningNow = false;
        resources.updateMining(false, null, drillOrigin, dtSec);

        const def = MODULE_CATALOG[selectedModuleKind];
        buildPreview = building.updateGhost({
          active: true,
          kind: selectedModuleKind,
          cameraPos: player.camera.position,
          cameraForward: rayForward,
          playerX: anchorPos.x,
          playerZ: anchorPos.z,
          manualRotationY,
          canAfford: canAffordModule(inventory, selectedModuleKind),
          tierUnlocked: def.tier <= baseSim.unlockedTechTier,
          roverAlreadyBuilt: rover !== null,
          poweredModuleIds: baseSim.poweredModuleIds,
          starterRobotDockAvailable: !starterRobotDockUsed,
        });

        const aimedMod = building.findTargetedModule(player.camera.position, rayForward);
        targetedModule = aimedMod
          ? {
              id: aimedMod.id,
              kind: aimedMod.kind,
              name: MODULE_CATALOG[aimedMod.kind].name,
              powered: baseSim.poweredModuleIds.includes(aimedMod.id),
            }
          : null;
        targetedCable = !targetedModule
          ? building.findTargetedCable(player.camera.position, rayForward)
          : null;
        building.setTargetedCableId(targetedCable?.id ?? null);

        if (frameInput.primaryClickJustPressed) {
          placeCurrentGhost();
        }
        if (frameInput.dismantleJustPressed) {
          dismantleTargetedModule();
        }
      } else {
        building.hideGhost();
        building.hideCablePreview();
        building.setTargetedCableId(null);
        buildPreview = null;
        targetedModule = null;
        targetedPowerNode = null;
        targetedCable = null;
        cableValidation = null;

        targetNode = suit.incapacitated
          ? null
          : resources.findTargetedNode(player.camera.position, rayForward);

        const canDrill =
          !suit.incapacitated && frameInput.mineHeld && targetNode !== null && suit.power > 0.5;
        isMiningNow = canDrill;

        drillOrigin
          .copyFrom(player.camera.position)
          .addInPlaceFromFloats(rayRight.x * 0.28, rayRight.y * 0.28 - 0.22, rayRight.z * 0.28)
          .addInPlaceFromFloats(rayForward.x * 0.65, rayForward.y * 0.65, rayForward.z * 0.65);

        const harvest = resources.updateMining(canDrill, targetNode, drillOrigin, dtSec);
        if (harvest) {
          inventory = addItem(inventory, harvest.kind, harvest.amount);
          audio.playPickupChime();
          const itemDef = ITEM_CATALOG[harvest.kind];
          callbacks.onNotice?.(`+${harvest.amount} ${itemDef.name} erbohrt`);
        }
      }
    }

    // Step Explicit Power Cable Base Simulation coupled to Lunar Day/Night solar output
    refreshBaseSimulationNow(dtSec);

    // Step Tesla Optimus Robot Energy & Thermal Simulation (no O2 needed; movement drains power!)
    const surface = sampleLunarSurface(anchorPos.x, anchorPos.z, worldSeed);
    inColdCrater = surface.craterDelta <= ICE_CRATER_THRESHOLD;
    const distToLander = Math.hypot(anchorPos.x, anchorPos.z);
    const playerStats = player.getTelemetry();
    const roverStats = rover ? rover.getTelemetry() : IDLE_ROVER_TELEMETRY;
    const isMovingSprinting =
      !inRover &&
      frameInput.sprint &&
      suit.power >= 8 &&
      (Math.abs(frameInput.moveX) > 0.1 || Math.abs(frameInput.moveZ) > 0.1);
    const jetpackActive = !inRover && player.isJetpackActive();

    suit = stepSuitSimulation(suit, {
      dtSec,
      distanceToLander: distToLander,
      craterDelta: surface.craterDelta,
      lampOn: !inRover && playerStats.lampOn,
      isMining: isMiningNow,
      isSprinting: isMovingSprinting,
      moveSpeed: inRover ? 0 : playerStats.speed,
      jetpackActive,
      inBaseSupply: baseSim.playerInBaseSupply,
      sunlightFactor: cycleSnapshot.sunlightFactor,
      inRover,
    });

    if (suit.power <= 0.1 && playerStats.lampOn) {
      player.setLampEnabled(false);
    }

    if (suit.incapacitated && !permadeathTriggered) {
      permadeathTriggered = true;
      setBuildMode(false);
      isMiningNow = false;
      targetNode = null;
      resources.updateMining(false, null, drillOrigin, 0);
      if (document.pointerLockElement) {
        document.exitPointerLock?.();
      }
      callbacks.onPermadeath?.();
    }

    // Animate visible First-Person Tesla Optimus arms & spinning rotary core drill
    player.updateOptimusRig({
      dtSec,
      visible: !inRover && !suit.incapacitated,
      speed: playerStats.speed,
      sprinting: isMovingSprinting,
      grounded: playerStats.grounded,
      isMining: isMiningNow,
      buildMode: buildMode && !cableMode,
      cableMode,
      powerPercent: suit.power,
    });

    // Update procedural Web Audio soundscape (no oxygen alarm — battery warning only!)
    audio.update({
      dtSec,
      inSupplyZone: suit.inSupplyZone,
      isGrounded: playerStats.grounded,
      playerSpeed: playerStats.speed,
      jetpackActive,
      isMining: isMiningNow,
      inRover,
      roverSpeed: roverStats.speedMs,
      lowVitalWarning: !suit.incapacitated && suit.power < 18,
    });

    sky.skyRoot.position.set(anchorPos.x, anchorPos.y, anchorPos.z);
    applyCycleLighting(anchorPos.x, anchorPos.y, anchorPos.z);

    scene.render();
  };

  return {
    scene,
    input,
    applyQuality,
    setInputEnabled: (enabled) => input.setEnabled(enabled),
    setLookSensitivity: (sensitivity) => input.setSensitivity(sensitivity),
    setAudioMuted: (muted) => audio.setMuted(muted),
    setAudioVolume: (volume) => audio.setVolume(volume),
    dropSupplyCrate,
    toggleHelmetLamp: () => input.triggerLampToggle(),
    toggleRover,
    toggleRoverHeadlights,
    advanceLunarTime,
    setBuildMode,
    setCableMode,
    selectBuildTier,
    selectModuleKind,
    rotateBuildGhost,
    placeCurrentGhost,
    dismantleTargetedModule,
    triggerCableAction,
    disconnectTargetedCables,
    cancelCableStart: clearCableSelection,
    useConsumable,
    craftRecipe,
    restartAfterPermadeath,
    buildSaveSnapshot,
    applySaveSnapshot,
    resetWorldState,
    toggleInspector,
    stepAndRender,
    getStats: () => {
      const chunkStats = terrain.getStats();
      const pPos = player.getPosition();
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
        inColdCrater,
        base: baseSim,
        buildMode,
        cableMode,
        selectedBuildTier,
        selectedModuleKind,
        buildPreview,
        targetedModule,
        cableStartNodeId,
        cableStartNodeName,
        targetedPowerNode,
        targetedCable,
        cableValidation,
        lunarCycle: cycleSnapshot,
        rover: rover ? rover.getTelemetry() : IDLE_ROVER_TELEMETRY,
        roverBuilt: rover !== null,
        starterRobotDockUsed,
        inRover,
        nearRover: !inRover && rover !== null && rover.isNearPosition(pPos.x, pPos.z),
        playTimeSec: Math.round(playTimeSec),
        resourceSeed,
        exploration: exploration.getSnapshot(),
        mapModules: building.getRecords().map((rec) => ({
          x: Math.round(rec.x * 10) / 10,
          z: Math.round(rec.z * 10) / 10,
          powered: baseSim.poweredModuleIds.includes(rec.id),
          kind: rec.kind,
        })),
      };
    },
    dispose: () => {
      audio.dispose();
      input.dispose();
      disposeRover();
      player.dispose();
      building.dispose();
      resources.dispose();
      terrain.dispose();
      starship.dispose();
      for (const item of dynamicBodies) {
        item.aggregate.dispose();
      }
      shadowGen?.dispose();
      scene.dispose();
    },
  };
}
