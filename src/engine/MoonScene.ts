import type { AbstractEngine } from '@babylonjs/core/Engines/abstractEngine';
import { Scene } from '@babylonjs/core/scene';
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color';
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { ArcRotateCamera } from '@babylonjs/core/Cameras/arcRotateCamera';
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight';
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight';
import { ShadowGenerator } from '@babylonjs/core/Lights/Shadows/shadowGenerator';
import { CascadedShadowGenerator } from '@babylonjs/core/Lights/Shadows/cascadedShadowGenerator';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import { ImageProcessingConfiguration } from '@babylonjs/core/Materials/imageProcessingConfiguration';
import { PhysicsAggregate } from '@babylonjs/core/Physics/v2/physicsAggregate';
import { PhysicsShapeType } from '@babylonjs/core/Physics/v2/IPhysicsEnginePlugin';
import '@babylonjs/core/Lights/Shadows/shadowGeneratorSceneComponent';
import '@babylonjs/core/Meshes/thinInstanceMesh';
import '@babylonjs/core/Physics/v2/physicsEngineComponent';

import { QUALITY_PRESETS, type QualityLevel } from '../config/qualityPresets';
import { enableLunarPhysics, LUNAR_GRAVITY } from './createPhysics';

/** Deterministic PRNG (Mulberry32) for reproducible lunar test terrain & rocks. */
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

/** Simple analytical crater + undulation preview height function for Phase 0. */
function samplePreviewLunarHeight(x: number, z: number): number {
  let h =
    Math.sin(x * 0.045) * Math.cos(z * 0.045) * 0.9 +
    Math.sin(x * 0.13 + z * 0.09) * 0.28 +
    Math.cos(x * 0.27 - z * 0.22) * 0.08;

  const craters = [
    { cx: 14, cz: -10, r: 9.5, depth: 2.3 },
    { cx: -16, cz: 12, r: 12.0, depth: 2.8 },
    { cx: -10, cz: -18, r: 6.5, depth: 1.5 },
    { cx: 20, cz: 16, r: 7.5, depth: 1.7 },
    { cx: 3, cz: 13, r: 4.2, depth: 0.85 },
  ];

  for (const c of craters) {
    const d = Math.hypot(x - c.cx, z - c.cz) / c.r;
    if (d < 1.35) {
      if (d < 1.0) {
        // Parabolic bowl
        h -= c.depth * (1 - d * d);
      }
      // Subtle raised ejecta rim near d = 1.0
      const rim = Math.exp(-Math.pow((d - 1.0) / 0.16, 2));
      h += c.depth * 0.22 * rim;
    }
  }

  // Keep landing pad center relatively flat for Phase 0 physics drops
  const centerDist = Math.hypot(x, z);
  const padFlat = Math.max(0, 1 - centerDist / 7.5);
  h *= 1 - padFlat * padFlat * 0.85;

  return h;
}

/** Generates a procedural PBR regolith albedo + bump texture offline without external files. */
function createRegolithTextures(scene: Scene): { albedo: DynamicTexture; bump: DynamicTexture } {
  const size = 512;
  const albedo = new DynamicTexture('regolithAlbedo', size, scene, true);
  const bump = new DynamicTexture('regolithBump', size, scene, true);

  const aCtx = albedo.getContext() as unknown as CanvasRenderingContext2D;
  const bCtx = bump.getContext() as unknown as CanvasRenderingContext2D;

  const aImg = aCtx.createImageData(size, size);
  const bImg = bCtx.createImageData(size, size);
  const rng = mulberry32(421969);

  // Base noisy regolith grain
  const heights = new Float32Array(size * size);
  for (let i = 0; i < heights.length; i++) {
    heights[i] = 0.5 + (rng() - 0.5) * 0.22;
  }

  // Stamp subtle micro-pockmarks / tiny craters into tileable texture
  for (let k = 0; k < 140; k++) {
    const cx = rng() * size;
    const cy = rng() * size;
    const r = 3 + rng() * 14;
    const depth = 0.14 + rng() * 0.2;
    const rCeil = Math.ceil(r * 1.3);

    for (let dy = -rCeil; dy <= rCeil; dy++) {
      for (let dx = -rCeil; dx <= rCeil; dx++) {
        const px = ((Math.floor(cx) + dx) % size + size) % size;
        const py = ((Math.floor(cy) + dy) % size + size) % size;
        const d = Math.hypot(dx, dy) / r;
        if (d < 1.25) {
          const idx = py * size + px;
          if (d < 1.0) {
            heights[idx] -= depth * (1 - d * d);
          } else {
            const rim = Math.exp(-Math.pow((d - 1.0) / 0.15, 2));
            heights[idx] += depth * 0.28 * rim;
          }
        }
      }
    }
  }

  const normalStrength = 3.2;
  for (let y = 0; y < size; y++) {
    const yUp = (y - 1 + size) % size;
    const yDown = (y + 1) % size;
    for (let x = 0; x < size; x++) {
      const xLeft = (x - 1 + size) % size;
      const xRight = (x + 1) % size;
      const i = y * size + x;
      const h = Math.max(0, Math.min(1, heights[i]));

      // Dusty cool-grey lunar regolith albedo calibrated for ACES Filmic tone mapping
      const lum = Math.round(108 + h * 92);
      const off = i * 4;
      aImg.data[off] = lum;
      aImg.data[off + 1] = Math.min(255, lum + 2);
      aImg.data[off + 2] = Math.min(255, lum + 6);
      aImg.data[off + 3] = 255;

      // Tangent-space normal map (flat = 128, 128, 255) required by Babylon.js PBRMaterial.bumpTexture
      const dx = (heights[y * size + xRight] - heights[y * size + xLeft]) * normalStrength;
      const dy = (heights[yDown * size + x] - heights[yUp * size + x]) * normalStrength;
      const invLen = 1 / Math.hypot(-dx, -dy, 1);
      const nx = -dx * invLen;
      const ny = -dy * invLen;
      const nz = invLen;

      bImg.data[off] = Math.round((nx * 0.5 + 0.5) * 255);
      bImg.data[off + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      bImg.data[off + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      bImg.data[off + 3] = 255;
    }
  }

  aCtx.putImageData(aImg, 0, 0);
  bCtx.putImageData(bImg, 0, 0);
  albedo.update(true);
  bump.update(true);

  albedo.uScale = 14;
  albedo.vScale = 14;
  bump.uScale = 14;
  bump.vScale = 14;

  return { albedo, bump };
}

/** Creates a crisp procedural starfield dome + Earthrise on the lunar horizon. */
function createLunarSky(scene: Scene): void {
  // Procedural star dome using ThinInstances of tiny glowing quads/dots
  const starProto = MeshBuilder.CreateBox('starProto', { size: 0.55 }, scene);
  const starMat = new StandardMaterial('starMat', scene);
  starMat.emissiveColor = new Color3(0.92, 0.96, 1.0);
  starMat.disableLighting = true;
  starProto.material = starMat;
  starProto.isPickable = false;
  starProto.alwaysSelectAsActiveMesh = true;

  const starCount = 750;
  const matrices = new Float32Array(starCount * 16);
  const rng = mulberry32(19690720);
  const tmpMatrix = new Matrix();
  const tmpScale = new Vector3();
  const tmpPos = new Vector3();
  const identityQuat = Quaternion.Identity();

  for (let i = 0; i < starCount; i++) {
    const theta = rng() * Math.PI * 2;
    const phi = Math.acos(0.05 + rng() * 0.95); // Upper hemisphere above horizon
    const radius = 210 + rng() * 30;
    tmpPos.set(
      radius * Math.sin(phi) * Math.cos(theta),
      radius * Math.cos(phi),
      radius * Math.sin(phi) * Math.sin(theta),
    );
    const s = 0.45 + rng() * 1.15;
    tmpScale.set(s, s, s);
    Matrix.ComposeToRef(tmpScale, identityQuat, tmpPos, tmpMatrix);
    tmpMatrix.copyToArray(matrices, i * 16);
  }
  starProto.thinInstanceSetBuffer('matrix', matrices, 16, true);

  // Earthrise sphere low on the lunar horizon
  const earth = MeshBuilder.CreateSphere('earthrise', { diameter: 24, segments: 32 }, scene);
  earth.position.set(-85, 34, -125);
  earth.isPickable = false;

  const earthTex = new DynamicTexture('earthTex', 256, scene, true);
  const ctx = earthTex.getContext() as unknown as CanvasRenderingContext2D;
  ctx.fillStyle = '#0f3d7a';
  ctx.fillRect(0, 0, 256, 256);

  // Stylized semi-realistic continents & swirling cloud bands
  const erng = mulberry32(9001);
  ctx.fillStyle = '#2d6a4f';
  for (let i = 0; i < 18; i++) {
    ctx.beginPath();
    ctx.ellipse(erng() * 256, 35 + erng() * 185, 14 + erng() * 26, 8 + erng() * 16, erng() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = 'rgba(235, 245, 255, 0.42)';
  for (let i = 0; i < 36; i++) {
    ctx.beginPath();
    ctx.ellipse(erng() * 256, 20 + erng() * 216, 18 + erng() * 44, 3 + erng() * 8, (erng() - 0.5) * 0.4, 0, Math.PI * 2);
    ctx.fill();
  }
  earthTex.update(true);

  const earthMat = new StandardMaterial('earthMat', scene);
  earthMat.diffuseTexture = earthTex;
  earthMat.emissiveTexture = earthTex;
  earthMat.emissiveColor = new Color3(0.45, 0.65, 0.95);
  earthMat.specularColor = new Color3(0.15, 0.25, 0.4);
  earth.material = earthMat;
}

export interface MoonSceneController {
  scene: Scene;
  applyQuality: (quality: QualityLevel) => void;
  dropSupplyCrate: () => void;
  toggleInspector: () => Promise<boolean>;
  getStats: () => {
    fps: number;
    drawCalls: number;
    activeBodies: number;
    gravity: number;
  };
  dispose: () => void;
}

/**
 * Builds the Phase 0 Lunar Sandbox foundation scene:
 * - Semi-realistic PBR regolith surface & craters
 * - Hard lunar sunlight + subtle earthshine fill + adaptive shadows
 * - GPU ThinInstances for basalt rocks
 * - Havok Physics V2 running at 1.62 m/s² with interactive drop crates
 */
export async function createMoonScene(
  engine: AbstractEngine,
  canvas: HTMLCanvasElement,
  initialQuality: QualityLevel,
): Promise<MoonSceneController> {
  const scene = new Scene(engine);
  scene.clearColor = new Color4(0.012, 0.016, 0.026, 1);

  // ACES Filmic tone mapping for crisp high-contrast lunar highlights
  scene.imageProcessingConfiguration.toneMappingEnabled = true;
  scene.imageProcessingConfiguration.toneMappingType = ImageProcessingConfiguration.TONEMAPPING_ACES;
  scene.imageProcessingConfiguration.exposure = 1.15;
  scene.imageProcessingConfiguration.contrast = 1.1;

  // Enable Havok Physics V2 (Zero-CDN local WASM) with 1/6 g lunar gravity
  await enableLunarPhysics(scene);

  // Cross-device orbit camera (mouse + touch pinch/drag out of the box for Phase 0)
  const camera = new ArcRotateCamera('orbitCam', -Math.PI * 0.35, Math.PI * 0.36, 22, new Vector3(0, 1.2, 0), scene);
  camera.attachControl(canvas, true);
  camera.lowerRadiusLimit = 5;
  camera.upperRadiusLimit = 65;
  camera.lowerBetaLimit = 0.15;
  camera.upperBetaLimit = Math.PI * 0.47;
  camera.wheelPrecision = 20;
  camera.pinchPrecision = 40;
  camera.minZ = 0.2;
  camera.maxZ = 400;

  // Hard directional sunlight (no atmospheric scattering on the Moon)
  const sunLight = new DirectionalLight('sunLight', new Vector3(-0.72, -0.45, 0.52).normalize(), scene);
  sunLight.position = new Vector3(36, 24, -26);
  sunLight.intensity = 3.2;
  sunLight.diffuse = new Color3(1.0, 0.99, 0.96);
  sunLight.specular = new Color3(1.0, 0.99, 0.96);
  sunLight.shadowMinZ = 2;
  sunLight.shadowMaxZ = 110;
  sunLight.shadowOrthoScale = 0.15;

  // Very subtle cool earthshine fill so shadow sides remain readable (semi-realistic compromise)
  const earthshine = new HemisphericLight('earthshine', new Vector3(0, 1, 0), scene);
  earthshine.intensity = 0.18;
  earthshine.diffuse = new Color3(0.45, 0.62, 0.9);
  earthshine.groundColor = new Color3(0.05, 0.06, 0.08);

  createLunarSky(scene);

  // Build Phase 0 preview heightmap mesh (84x84 m, 96x96 subdivisions)
  const groundSize = 84;
  const subdivisions = 96;
  const ground = MeshBuilder.CreateGround(
    'lunarRegolithPreview',
    { width: groundSize, height: groundSize, subdivisions, updatable: true },
    scene,
  );

  const positions = ground.getVerticesData('position');
  const indices = ground.getIndices();
  if (positions && indices) {
    for (let i = 0; i < positions.length; i += 3) {
      positions[i + 1] = samplePreviewLunarHeight(positions[i], positions[i + 2]);
    }
    const normals = new Float32Array(positions.length);
    VertexData.ComputeNormals(positions, indices, normals);
    ground.updateVerticesData('position', positions);
    ground.updateVerticesData('normal', normals);
  }

  const { albedo, bump } = createRegolithTextures(scene);
  const regolithMat = new PBRMaterial('regolithPbrMat', scene);
  regolithMat.albedoTexture = albedo;
  regolithMat.bumpTexture = bump;
  regolithMat.bumpTexture.level = 0.95;
  regolithMat.metallic = 0.02;
  regolithMat.roughness = 0.94;
  ground.material = regolithMat;
  ground.receiveShadows = true;

  // Static Havok mesh collider for the lunar surface
  ground.freezeWorldMatrix();
  new PhysicsAggregate(ground, PhysicsShapeType.MESH, { mass: 0, restitution: 0.15, friction: 0.85 }, scene);

  // Central landing beacon pad (visual landmark & scale reference)
  const pad = MeshBuilder.CreateCylinder('landingPad', { diameter: 5.5, height: 0.22, tessellation: 8 }, scene);
  pad.position.set(0, samplePreviewLunarHeight(0, 0) + 0.11, 0);
  const padMat = new PBRMaterial('padMat', scene);
  padMat.albedoColor = new Color3(0.24, 0.27, 0.31);
  padMat.metallic = 0.65;
  padMat.roughness = 0.45;
  pad.material = padMat;
  pad.receiveShadows = true;
  pad.freezeWorldMatrix();
  new PhysicsAggregate(pad, PhysicsShapeType.CYLINDER, { mass: 0, restitution: 0.1, friction: 0.8 }, scene);

  // Subtle cyan status beacon ring on pad
  const beaconRing = MeshBuilder.CreateTorus('beaconRing', { diameter: 4.9, thickness: 0.08, tessellation: 32 }, scene);
  beaconRing.position.set(0, pad.position.y + 0.12, 0);
  const beaconMat = new StandardMaterial('beaconMat', scene);
  beaconMat.emissiveColor = new Color3(0.22, 0.74, 0.97);
  beaconMat.disableLighting = true;
  beaconRing.material = beaconMat;
  beaconRing.isPickable = false;
  beaconRing.freezeWorldMatrix();

  // GPU-instanced basalt rocks (count scales with quality preset)
  const rockProto = MeshBuilder.CreatePolyhedron('lunarRockProto', { type: 1, size: 0.38 }, scene);
  const rockMat = new PBRMaterial('rockMat', scene);
  rockMat.albedoColor = new Color3(0.32, 0.34, 0.37);
  rockMat.metallic = 0.05;
  rockMat.roughness = 0.92;
  rockProto.material = rockMat;
  rockProto.receiveShadows = true;
  rockProto.isPickable = false;

  const populateRocks = (count: number) => {
    const matrices = new Float32Array(count * 16);
    const rng = mulberry32(77331);
    const m = new Matrix();
    const s = new Vector3();
    const p = new Vector3();
    const q = new Quaternion();

    for (let i = 0; i < count; i++) {
      let rx = 0;
      let rz = 0;
      do {
        rx = (rng() - 0.5) * (groundSize - 6);
        rz = (rng() - 0.5) * (groundSize - 6);
      } while (Math.hypot(rx, rz) < 4.5);

      const ry = samplePreviewLunarHeight(rx, rz);
      const scaleBase = 0.22 + Math.pow(rng(), 2.4) * 2.1;
      s.set(scaleBase * (0.75 + rng() * 0.5), scaleBase * (0.45 + rng() * 0.45), scaleBase * (0.75 + rng() * 0.5));
      p.set(rx, ry + s.y * 0.15, rz);
      Quaternion.FromEulerAnglesToRef(rng() * Math.PI, rng() * Math.PI, rng() * Math.PI, q);
      Matrix.ComposeToRef(s, q, p, m);
      m.copyToArray(matrices, i * 16);
    }

    rockProto.thinInstanceSetBuffer('matrix', matrices, 16, true);
  };

  // Dynamic supply crates to showcase Havok 1/6 g lunar gravity
  const crateMat = new PBRMaterial('supplyCrateMat', scene);
  crateMat.albedoColor = new Color3(0.84, 0.86, 0.9);
  crateMat.metallic = 0.35;
  crateMat.roughness = 0.4;

  const accentMat = new PBRMaterial('crateAccentMat', scene);
  accentMat.albedoColor = new Color3(0.88, 0.52, 0.14);
  accentMat.metallic = 0.25;
  accentMat.roughness = 0.5;

  const dynamicBodies: Array<{ mesh: Mesh; aggregate: PhysicsAggregate }> = [];
  let shadowGen: ShadowGenerator | CascadedShadowGenerator | null = null;
  let crateCounter = 0;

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
      csm.shadowMaxZ = 65;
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
    if (preset.castRockShadows) {
      shadowGen.addShadowCaster(rockProto, false);
    }
    for (const item of dynamicBodies) {
      shadowGen.addShadowCaster(item.mesh, true);
    }
  };

  const dropSupplyCrate = () => {
    // Keep max 20 active test crates in Phase 0 so mobile memory stays tight
    if (dynamicBodies.length >= 20) {
      const oldest = dynamicBodies.shift();
      oldest?.aggregate.dispose();
      oldest?.mesh.dispose();
    }

    crateCounter += 1;
    const size = 0.72 + (crateCounter % 3) * 0.16;
    const crate = MeshBuilder.CreateBox(`supplyCrate_${crateCounter}`, { size }, scene);
    const angle = crateCounter * 1.15;
    const radius = 0.6 + (crateCounter % 4) * 0.45;
    crate.position.set(Math.cos(angle) * radius, 7.5 + (crateCounter % 3) * 1.4, Math.sin(angle) * radius);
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

  const applyQuality = (quality: QualityLevel) => {
    const preset = QUALITY_PRESETS[quality];
    populateRocks(preset.rockInstances);
    rebuildShadows(quality);
  };

  // Apply initial quality & spawn 3 initial lunar supply crates to demonstrate 1/6 g
  applyQuality(initialQuality);
  dropSupplyCrate();
  dropSupplyCrate();
  dropSupplyCrate();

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

  return {
    scene,
    applyQuality,
    dropSupplyCrate,
    toggleInspector,
    getStats: () => ({
      fps: Math.round(engine.getFps()),
      drawCalls: scene.getActiveMeshes().length,
      activeBodies: dynamicBodies.length,
      gravity: LUNAR_GRAVITY,
    }),
    dispose: () => {
      for (const item of dynamicBodies) {
        item.aggregate.dispose();
      }
      shadowGen?.dispose();
      scene.dispose();
    },
  };
}
