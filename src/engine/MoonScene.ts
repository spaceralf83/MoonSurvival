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
import { DEFAULT_WORLD_SEED, sampleLunarHeight } from '../terrain/lunarHeightmap';
import { TerrainChunkManager } from '../terrain/TerrainChunkManager';
import { InputManager } from '../input/InputManager';
import { LunarPlayerController, type PlayerTelemetry } from '../player/LunarPlayerController';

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

export interface MoonSceneStats {
  fps: number;
  drawCalls: number;
  activeBodies: number;
  gravity: number;
  loadedChunks: number;
  physicsChunks: number;
  player: PlayerTelemetry;
}

export interface MoonSceneController {
  scene: Scene;
  input: InputManager;
  applyQuality: (quality: QualityLevel) => void;
  setInputEnabled: (enabled: boolean) => void;
  setLookSensitivity: (sensitivity: number) => void;
  dropSupplyCrate: () => void;
  toggleHelmetLamp: () => void;
  toggleInspector: () => Promise<boolean>;
  stepAndRender: () => void;
  getStats: () => MoonSceneStats;
  dispose: () => void;
}

/**
 * Phase 1 Lunar Sandbox Scene:
 * - Infinite procedural heightmap + multi-scale craters streamed in a Web Worker (LOD 0..2 + skirts)
 * - Semi-realistic PBR regolith + basalt rock ThinInstances
 * - Havok Physics V2 (1.62 m/s²) with near-field 3x3 chunk colliders
 * - Cross-device First-Person EVA controller (Desktop Pointer Lock/WASD/Gamepad + Mobile Touch Dual-Stick)
 */
export async function createMoonScene(
  engine: AbstractEngine,
  canvas: HTMLCanvasElement,
  initialQuality: QualityLevel,
  onPointerLockChange?: (locked: boolean) => void,
): Promise<MoonSceneController> {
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
  const input = new InputManager(canvas, onPointerLockChange);
  const player = new LunarPlayerController(scene, -5.8, -5.8, DEFAULT_WORLD_SEED);
  scene.activeCamera = player.camera;

  // 5. Shadow generator management (rebuilt cleanly on quality switches)
  const dynamicBodies: Array<{ mesh: Mesh; aggregate: PhysicsAggregate }> = [];
  let shadowGen: ShadowGenerator | CascadedShadowGenerator | null = null;

  // Central landing beacon pad at (0, 0)
  const padGroundY = sampleLunarHeight(0, 0, DEFAULT_WORLD_SEED);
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

  // Comms mast landmark next to landing pad for spatial orientation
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

  // 6. Web Worker-powered procedural heightmap chunk manager
  const terrain = new TerrainChunkManager(scene, initialQuality, shadowGen, DEFAULT_WORLD_SEED);
  terrain.ensureSpawnChunkReady();
  const spawnPos = player.getPosition();
  terrain.update(spawnPos.x, spawnPos.z, true);

  // 7. Interactive Havok 1/6 g supply crates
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

  // Spawn 3 initial crates over the landing pad so the astronaut sees them gently settle at 1/6 g
  spawnCrateAt(-0.8, padGroundY + 4.8, 0.6);
  spawnCrateAt(0.7, padGroundY + 6.2, -0.5);
  spawnCrateAt(0.1, padGroundY + 7.6, 0.9);

  const dropSupplyCrate = () => {
    const p = player.getPosition();
    const forward = player.camera.getDirection(Vector3.Forward());
    const dropX = p.x + forward.x * 3.8;
    const dropZ = p.z + forward.z * 3.8;
    const groundY = sampleLunarHeight(dropX, dropZ, DEFAULT_WORLD_SEED);
    spawnCrateAt(dropX, Math.max(p.y + 4.2, groundY + 5.5), dropZ);
  };

  const applyQuality = (quality: QualityLevel) => {
    rebuildShadows(quality);
    terrain.applyQuality(quality, shadowGen);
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

  // Fixed-safe frame step tying InputManager -> LunarPlayerController -> TerrainChunkManager -> Sky/Sun Anchor -> Render
  let lastFrameTime = performance.now();
  const stepAndRender = () => {
    const now = performance.now();
    const dtSec = Math.min(0.1, Math.max(0.001, (now - lastFrameTime) / 1000));
    lastFrameTime = now;

    const frameInput = input.sample(dtSec);
    player.update(frameInput, dtSec);

    const p = player.getPosition();
    terrain.update(p.x, p.z);

    // Keep stars, Earthrise, and directional sun shadow frustum centered on the explorer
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
      };
    },
    dispose: () => {
      input.dispose();
      player.dispose();
      terrain.dispose();
      for (const item of dynamicBodies) {
        item.aggregate.dispose();
      }
      shadowGen?.dispose();
      scene.dispose();
    },
  };
}
