import type { Scene } from '@babylonjs/core/scene';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { ShadowGenerator } from '@babylonjs/core/Lights/Shadows/shadowGenerator';
import type { CascadedShadowGenerator } from '@babylonjs/core/Lights/Shadows/cascadedShadowGenerator';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import { PointLight } from '@babylonjs/core/Lights/pointLight';
import { PhysicsAggregate } from '@babylonjs/core/Physics/v2/physicsAggregate';
import { PhysicsShapeType } from '@babylonjs/core/Physics/v2/IPhysicsEnginePlugin';

import { DEFAULT_WORLD_SEED, sampleLunarHeight } from '../terrain/lunarHeightmap';

/** Virtual network node ID used for the landed Starship internal battery & power bus. */
export const STARSHIP_NODE_ID = 'starship_core';

/** Legacy radius constant retained for backward compatibility; charging now requires a Charging Dock. */
export const STARSHIP_SUPPLY_RADIUS = 16.0;

/** Minimum horizontal clearance around (0, 0) where player modules cannot overlap the 9 m Starship & legs. */
export const STARSHIP_PAD_BLOCK_RADIUS = 8.8;

/**
 * The landed Starship acts as an initially charged high-capacity battery (Akku) with
 * hull-mounted photovoltaic solar cells that recharge its battery in lunar sunlight.
 */
export const STARSHIP_POWER_GEN_KW = 0;
export const STARSHIP_SOLAR_GEN_KW = 3.5;
export const STARSHIP_BATTERY_CAPACITY = 200;
export const STARSHIP_INITIAL_CHARGE = 200;
export const STARSHIP_RATED_LOAD_KW = 15.0;

export interface StarshipTerminalPort {
  id: string;
  label: string;
  x: number;
  y: number;
  z: number;
}

/** Multiple external power cable connection points distributed around the Starship perimeter. */
export const STARSHIP_TERMINAL_PORTS: readonly StarshipTerminalPort[] = [
  { id: 'starship_port_1', label: 'Starship-Port 1 (O)', x: 7.9, y: 1.85, z: 2.5 },
  { id: 'starship_port_2', label: 'Starship-Port 2 (W)', x: -7.9, y: 1.85, z: -2.5 },
  { id: 'starship_port_3', label: 'Starship-Port 3 (N)', x: -2.5, y: 1.85, z: 7.9 },
  { id: 'starship_port_4', label: 'Starship-Port 4 (S)', x: 2.5, y: 1.85, z: -7.9 },
] as const;

/** Default primary Starship power terminal offset (Port 1) for backward compatibility. */
export const STARSHIP_TERMINAL_OFFSET = {
  x: STARSHIP_TERMINAL_PORTS[0].x,
  y: STARSHIP_TERMINAL_PORTS[0].y,
  z: STARSHIP_TERMINAL_PORTS[0].z,
} as const;

export function isStarshipNodeId(id: string): boolean {
  return id === STARSHIP_NODE_ID || STARSHIP_TERMINAL_PORTS.some((p) => p.id === id);
}

export function getStarshipPortOffset(id: string): { x: number; y: number; z: number } {
  const port = STARSHIP_TERMINAL_PORTS.find((p) => p.id === id);
  if (port) {
    return { x: port.x, y: port.y, z: port.z };
  }
  return STARSHIP_TERMINAL_OFFSET;
}

export interface StarshipBaseHandle {
  root: TransformNode;
  groundY: number;
  terminalPosition: Vector3;
  terminalPositions: Record<string, Vector3>;
  shadowMeshes: Mesh[];
  setShadowGenerator: (shadowGen: ShadowGenerator | CascadedShadowGenerator | null) => void;
  dispose: () => void;
}

/**
 * Constructs a true 1:1 scale landed SpaceX Starship (Lunar HLS / Stainless-Steel variant,
 * 50 m tall, 9.0 m hull diameter) resting directly on the lunar regolith at world origin (0, groundY, 0).
 * Serves as the initial charging station and power bus for the Optimus robot & Rover (no landing pad).
 */
export function createStarshipBase(
  scene: Scene,
  shadowGen: ShadowGenerator | CascadedShadowGenerator | null,
  seed: number = DEFAULT_WORLD_SEED,
): StarshipBaseHandle {
  const groundY = sampleLunarHeight(0, 0, seed);
  const root = new TransformNode('starshipBaseRoot', scene);
  root.position.set(0, groundY, 0);

  const meshes: Mesh[] = [];
  const shadowMeshes: Mesh[] = [];
  const aggregates: PhysicsAggregate[] = [];
  const materials: Array<PBRMaterial | StandardMaterial> = [];

  // Shared materials
  const stainlessMat = new PBRMaterial('starshipStainlessMat', scene);
  stainlessMat.albedoColor = new Color3(0.76, 0.79, 0.84);
  stainlessMat.metallic = 0.92;
  stainlessMat.roughness = 0.24;
  materials.push(stainlessMat);

  const hlsWhiteMat = new PBRMaterial('starshipHlsWhiteMat', scene);
  hlsWhiteMat.albedoColor = new Color3(0.9, 0.92, 0.95);
  hlsWhiteMat.metallic = 0.18;
  hlsWhiteMat.roughness = 0.34;
  materials.push(hlsWhiteMat);

  const heatshieldMat = new PBRMaterial('starshipHeatshieldMat', scene);
  heatshieldMat.albedoColor = new Color3(0.11, 0.12, 0.15);
  heatshieldMat.metallic = 0.35;
  heatshieldMat.roughness = 0.68;
  materials.push(heatshieldMat);

  const darkMetalMat = new PBRMaterial('starshipDarkMetalMat', scene);
  darkMetalMat.albedoColor = new Color3(0.22, 0.25, 0.3);
  darkMetalMat.metallic = 0.78;
  darkMetalMat.roughness = 0.42;
  materials.push(darkMetalMat);

  const nozzleMat = new PBRMaterial('starshipRaptorNozzleMat', scene);
  nozzleMat.albedoColor = new Color3(0.32, 0.29, 0.27);
  nozzleMat.metallic = 0.88;
  nozzleMat.roughness = 0.38;
  materials.push(nozzleMat);

  const cyanGlowMat = new StandardMaterial('starshipCyanGlowMat', scene);
  cyanGlowMat.emissiveColor = new Color3(0.22, 0.82, 1.0);
  cyanGlowMat.disableLighting = true;
  materials.push(cyanGlowMat);

  const warmCabinMat = new StandardMaterial('starshipWarmCabinMat', scene);
  warmCabinMat.emissiveColor = new Color3(0.82, 0.92, 1.0);
  warmCabinMat.disableLighting = true;
  materials.push(warmCabinMat);

  const redBeaconMat = new StandardMaterial('starshipRedBeaconMat', scene);
  redBeaconMat.emissiveColor = new Color3(1.0, 0.22, 0.18);
  redBeaconMat.disableLighting = true;
  materials.push(redBeaconMat);

  // Procedural photovoltaic solar cell grid texture mounted flush onto the Starship hull
  const hullSolarTex = new DynamicTexture('starshipHullSolarTex', { width: 512, height: 256 }, scene, true);
  const sctx = hullSolarTex.getContext() as unknown as CanvasRenderingContext2D;
  sctx.fillStyle = '#081b44';
  sctx.fillRect(0, 0, 512, 256);
  // Subtle wafer sheen bands
  for (let row = 0; row < 8; row++) {
    sctx.fillStyle = row % 2 === 0 ? 'rgba(26, 76, 168, 0.35)' : 'rgba(12, 42, 108, 0.28)';
    sctx.fillRect(0, row * 32, 512, 30);
  }
  // Fine silver cell grid lines
  sctx.strokeStyle = 'rgba(180, 212, 255, 0.42)';
  sctx.lineWidth = 1.5;
  for (let x = 0; x <= 512; x += 32) {
    sctx.beginPath();
    sctx.moveTo(x, 0);
    sctx.lineTo(x, 256);
    sctx.stroke();
  }
  for (let y = 0; y <= 256; y += 32) {
    sctx.beginPath();
    sctx.moveTo(0, y);
    sctx.lineTo(512, y);
    sctx.stroke();
  }
  // Heavier module frame dividers
  sctx.strokeStyle = 'rgba(215, 228, 245, 0.78)';
  sctx.lineWidth = 4;
  for (let x = 0; x <= 512; x += 128) {
    sctx.beginPath();
    sctx.moveTo(x, 0);
    sctx.lineTo(x, 256);
    sctx.stroke();
  }
  sctx.strokeRect(2, 2, 508, 252);
  hullSolarTex.update(true);

  const hullSolarMat = new PBRMaterial('starshipHullSolarMat', scene);
  hullSolarMat.albedoTexture = hullSolarTex;
  hullSolarMat.albedoColor = new Color3(0.85, 0.92, 1.0);
  hullSolarMat.emissiveColor = new Color3(0.03, 0.08, 0.2);
  hullSolarMat.metallic = 0.62;
  hullSolarMat.roughness = 0.16;
  materials.push(hullSolarMat);

  const addPart = (mesh: Mesh, mat: PBRMaterial | StandardMaterial, castShadow = true): Mesh => {
    mesh.parent = root;
    mesh.material = mat;
    mesh.isPickable = false;
    mesh.receiveShadows = true;
    meshes.push(mesh);
    if (castShadow) {
      shadowMeshes.push(mesh);
      shadowGen?.addShadowCaster(mesh, false);
    }
    return mesh;
  };

  // 1. True 1:1 cylindrical fuselage (9.0 m diameter, elevated 4.2 m on 6 lunar landing legs)
  const skirtBottomY = 4.2;
  const lowerHullHeight = 18.0;
  const upperHullHeight = 9.6;
  const mainCylinderHeight = lowerHullHeight + upperHullHeight; // 27.6 m
  const hullDiameter = 9.0;

  const lowerHull = MeshBuilder.CreateCylinder(
    'starshipLowerHull',
    { diameter: hullDiameter, height: lowerHullHeight, tessellation: 36 },
    scene,
  );
  lowerHull.position.set(0, skirtBottomY + lowerHullHeight * 0.5, 0);
  addPart(lowerHull, stainlessMat, true);

  // Upper HLS white pressurized crew & solar collar section
  const upperHull = MeshBuilder.CreateCylinder(
    'starshipUpperHull',
    { diameter: hullDiameter + 0.06, height: upperHullHeight, tessellation: 36 },
    scene,
  );
  upperHull.position.set(0, skirtBottomY + lowerHullHeight + upperHullHeight * 0.5, 0);
  addPart(upperHull, hlsWhiteMat, true);

  // Stainless circumferential weld-seam rings along the 9 m barrel
  for (const ringY of [4.4, 8.8, 13.2, 17.6, 22.2, 26.8, 31.6]) {
    const seam = MeshBuilder.CreateTorus(
      `starshipWeldRing_${ringY}`,
      { diameter: hullDiameter + 0.12, thickness: 0.1, tessellation: 36 },
      scene,
    );
    seam.position.set(0, ringY, 0);
    addPart(seam, darkMetalMat, false);
  }

  // Ceramic heatshield tile spine along the windward flank
  const heatshield = MeshBuilder.CreateCylinder(
    'starshipHeatshield',
    {
      diameter: hullDiameter + 0.18,
      height: mainCylinderHeight - 1.0,
      tessellation: 28,
      arc: 0.42,
    },
    scene,
  );
  heatshield.position.set(0, skirtBottomY + mainCylinderHeight * 0.5, 0);
  heatshield.rotation.y = Math.PI * 0.3;
  addPart(heatshield, heatshieldMat, false);

  // Hull-mounted photovoltaic solar cell arrays wrapped directly onto the sunlit side of the fuselage
  const hullSolarBands: Array<{ id: string; y: number; h: number; arc: number }> = [
    { id: 'upperCollar', y: skirtBottomY + lowerHullHeight + 3.2, h: 3.4, arc: 0.52 },
    { id: 'midHull', y: skirtBottomY + 11.4, h: 6.2, arc: 0.5 },
  ];
  for (const band of hullSolarBands) {
    const solarWrap = MeshBuilder.CreateCylinder(
      `starshipHullSolar_${band.id}`,
      {
        diameter: hullDiameter + 0.22,
        height: band.h,
        tessellation: 32,
        arc: band.arc,
      },
      scene,
    );
    solarWrap.position.set(0, band.y, 0);
    solarWrap.rotation.y = Math.PI * 1.18;
    addPart(solarWrap, hullSolarMat, false);

    // Top & bottom metallic mounting trim bands framing each hull solar array
    for (const dy of [-band.h * 0.5, band.h * 0.5]) {
      const trim = MeshBuilder.CreateCylinder(
        `starshipHullSolarTrim_${band.id}_${dy > 0 ? 'top' : 'bot'}`,
        {
          diameter: hullDiameter + 0.26,
          height: 0.14,
          tessellation: 32,
          arc: band.arc,
        },
        scene,
      );
      trim.position.set(0, band.y + dy, 0);
      trim.rotation.y = Math.PI * 1.18;
      addPart(trim, darkMetalMat, false);
    }
  }

  // 2. Smooth multi-segment Ogive Nosecone (y = 31.8 .. 49.0 m, total height ~50 m)
  const noseStartY = skirtBottomY + mainCylinderHeight;
  const noseSections: Array<{ h: number; dBot: number; dTop: number; mat: PBRMaterial }> = [
    { h: 4.8, dBot: hullDiameter + 0.04, dTop: 8.05, mat: hlsWhiteMat },
    { h: 4.6, dBot: 8.05, dTop: 6.35, mat: stainlessMat },
    { h: 4.2, dBot: 6.35, dTop: 4.15, mat: stainlessMat },
    { h: 3.6, dBot: 4.15, dTop: 1.75, mat: stainlessMat },
  ];
  let cursorY = noseStartY;
  noseSections.forEach((sec, idx) => {
    const seg = MeshBuilder.CreateCylinder(
      `starshipNose_${idx}`,
      { diameterBottom: sec.dBot, diameterTop: sec.dTop, height: sec.h, tessellation: 32 },
      scene,
    );
    seg.position.set(0, cursorY + sec.h * 0.5, 0);
    addPart(seg, sec.mat, true);
    cursorY += sec.h;
  });

  // Rounded nose tip dome (~49.9 m) + red aviation strobe beacon (~50.3 m)
  const noseCap = MeshBuilder.CreateSphere(
    'starshipNoseCap',
    { diameter: 1.78, segments: 16 },
    scene,
  );
  noseCap.position.set(0, cursorY, 0);
  addPart(noseCap, stainlessMat, true);

  const noseTipBeacon = MeshBuilder.CreateSphere(
    'starshipTipBeacon',
    { diameter: 0.38, segments: 10 },
    scene,
  );
  noseTipBeacon.position.set(0, cursorY + 1.05, 0);
  addPart(noseTipBeacon, redBeaconMat, false);

  // 3. Crew deck panoramic windows
  const windowBand = MeshBuilder.CreateCylinder(
    'starshipCrewWindows',
    { diameter: hullDiameter + 0.2, height: 1.45, tessellation: 32, arc: 0.36 },
    scene,
  );
  windowBand.position.set(0, noseStartY - 2.4, 0);
  windowBand.rotation.y = -Math.PI * 0.68;
  addPart(windowBand, warmCabinMat, false);

  // 4. Aft Aerodynamic Flaps & Forward Canard Flaps (1:1 scale)
  for (const side of [-1, 1]) {
    const aftFlap = MeshBuilder.CreateBox(
      `starshipAftFlap_${side}`,
      { width: 4.2, height: 9.8, depth: 0.48 },
      scene,
    );
    aftFlap.position.set(side * (hullDiameter * 0.5 + 1.65), skirtBottomY + 5.2, 0.42);
    aftFlap.rotation.y = side * -0.14;
    aftFlap.rotation.z = side * 0.08;
    addPart(aftFlap, heatshieldMat, true);

    const aftHinge = MeshBuilder.CreateCylinder(
      `starshipAftHinge_${side}`,
      { diameter: 0.58, height: 10.0, tessellation: 10 },
      scene,
    );
    aftHinge.position.set(side * (hullDiameter * 0.5 + 0.04), skirtBottomY + 5.2, 0.24);
    addPart(aftHinge, darkMetalMat, false);

    const fwdFlap = MeshBuilder.CreateBox(
      `starshipFwdFlap_${side}`,
      { width: 2.8, height: 5.6, depth: 0.38 },
      scene,
    );
    fwdFlap.position.set(side * 4.1, noseStartY + 5.8, 0.32);
    fwdFlap.rotation.z = side * 0.34;
    fwdFlap.rotation.y = side * -0.12;
    addPart(fwdFlap, heatshieldMat, true);
  }

  // 5. 6 Splayed Lunar Landing Legs + Wide Footpads resting directly on the blast crater slope
  const legCount = 6;
  const topR = hullDiameter * 0.48;
  const botR = 7.4;
  const upVec = Vector3.Up();
  for (let i = 0; i < legCount; i++) {
    const angle = (i / legCount) * Math.PI * 2 + Math.PI / 6;
    const cosA = Math.cos(angle);
    const sinA = Math.sin(angle);
    const footWorldX = cosA * botR;
    const footWorldZ = sinA * botR;
    const footLocalY = sampleLunarHeight(footWorldX, footWorldZ, seed) - groundY;

    const topPos = new Vector3(cosA * topR, skirtBottomY + 2.2, sinA * topR);
    const botPos = new Vector3(footWorldX, footLocalY + 0.14, footWorldZ);
    const delta = topPos.subtract(botPos);
    const legHeight = delta.length();
    const legDir = delta.normalize();

    const strut = MeshBuilder.CreateCylinder(
      `starshipLegStrut_${i}`,
      { diameterTop: 0.48, diameterBottom: 0.34, height: legHeight, tessellation: 10 },
      scene,
    );
    strut.position.copyFrom(topPos).addInPlace(botPos).scaleInPlace(0.5);
    strut.rotationQuaternion = Quaternion.FromUnitVectorsToRef(upVec, legDir, new Quaternion());
    addPart(strut, darkMetalMat, true);

    const footpad = MeshBuilder.CreateCylinder(
      `starshipFootpad_${i}`,
      { diameter: 1.85, height: 0.28, tessellation: 14 },
      scene,
    );
    footpad.position.set(footWorldX, footLocalY + 0.12, footWorldZ);
    addPart(footpad, darkMetalMat, true);
  }

  // 6. Raptor Engine Bell Cluster hovering over the scoured blast crater (3 outer RVac + 3 inner Sea-Level)
  const enginePositions: Array<{ x: number; z: number; diamBot: number; h: number }> = [];
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    enginePositions.push({ x: Math.cos(a) * 2.65, z: Math.sin(a) * 2.65, diamBot: 2.3, h: 2.5 });
    const aInner = a + Math.PI / 3;
    enginePositions.push({
      x: Math.cos(aInner) * 1.15,
      z: Math.sin(aInner) * 1.15,
      diamBot: 1.32,
      h: 1.85,
    });
  }
  enginePositions.forEach((eng, idx) => {
    const bell = MeshBuilder.CreateCylinder(
      `starshipRaptor_${idx}`,
      { diameterTop: eng.diamBot * 0.38, diameterBottom: eng.diamBot, height: eng.h, tessellation: 16 },
      scene,
    );
    bell.position.set(eng.x, skirtBottomY - eng.h * 0.38, eng.z);
    addPart(bell, nozzleMat, false);
  });

  // 7. Upper HLS Airlock Hatch mounted flush on the hull (no ground landing-platform remnants)
  const airlockDoor = MeshBuilder.CreateBox(
    'starshipAirlockDoor',
    { width: 2.2, height: 3.1, depth: 0.34 },
    scene,
  );
  airlockDoor.position.set(-3.25, skirtBottomY + 18.8, -3.25);
  airlockDoor.rotation.y = Math.PI * 0.25;
  addPart(airlockDoor, darkMetalMat, false);

  // 8. External Power Distribution Terminals (4 Starship -> Base Power Cable Junction Ports)
  const terminalPositions: Record<string, Vector3> = {};
  for (const port of STARSHIP_TERMINAL_PORTS) {
    const termGroundLocalY = sampleLunarHeight(port.x, port.z, seed) - groundY;
    const termPedestal = MeshBuilder.CreateBox(
      `starshipPowerPedestal_${port.id}`,
      { width: 0.95, height: 1.45, depth: 0.95 },
      scene,
    );
    termPedestal.position.set(port.x, termGroundLocalY + 0.725, port.z);
    addPart(termPedestal, darkMetalMat, true);

    const termMast = MeshBuilder.CreateCylinder(
      `starshipPowerMast_${port.id}`,
      { diameter: 0.16, height: 0.7, tessellation: 10 },
      scene,
    );
    termMast.position.set(port.x, termGroundLocalY + 1.65, port.z);
    addPart(termMast, stainlessMat, true);

    const termRing = MeshBuilder.CreateTorus(
      `starshipPowerTerminalRing_${port.id}`,
      { diameter: 0.56, thickness: 0.08, tessellation: 18 },
      scene,
    );
    termRing.position.set(port.x, termGroundLocalY + port.y, port.z);
    addPart(termRing, cyanGlowMat, false);

    terminalPositions[port.id] = new Vector3(
      port.x,
      groundY + termGroundLocalY + port.y,
      port.z,
    );
  }
  const terminalPosition = terminalPositions[STARSHIP_TERMINAL_PORTS[0].id].clone();
  terminalPositions[STARSHIP_NODE_ID] = terminalPosition.clone();

  // Ground floodlight around the Starship base for lunar night visibility
  const apronLight = new PointLight('starshipApronLight', new Vector3(-6.2, 8.5, -6.2), scene);
  apronLight.parent = root;
  apronLight.intensity = 42;
  apronLight.range = 34;
  apronLight.diffuse = new Color3(0.84, 0.94, 1.0);

  // 9. Static Havok collision cylinder for the 9 m Starship fuselage + engine bay
  const hullCollider = MeshBuilder.CreateCylinder(
    'starshipHullCollider',
    { diameter: 9.6, height: 49, tessellation: 14 },
    scene,
  );
  hullCollider.position.set(0, groundY + 24.5, 0);
  hullCollider.isVisible = false;
  hullCollider.isPickable = false;
  hullCollider.freezeWorldMatrix();
  meshes.push(hullCollider);
  aggregates.push(
    new PhysicsAggregate(
      hullCollider,
      PhysicsShapeType.CYLINDER,
      { mass: 0, restitution: 0.08, friction: 0.8 },
      scene,
    ),
  );

  // Freeze static visual meshes for peak WebGPU / WebGL2 performance
  for (const m of meshes) {
    m.freezeWorldMatrix();
  }

  return {
    root,
    groundY,
    terminalPosition,
    terminalPositions,
    shadowMeshes,
    setShadowGenerator: (nextShadowGen) => {
      if (!nextShadowGen) return;
      for (const m of shadowMeshes) {
        nextShadowGen.addShadowCaster(m, false);
      }
    },
    dispose: () => {
      for (const agg of aggregates) agg.dispose();
      for (const m of meshes) m.dispose();
      apronLight.dispose();
      hullSolarTex.dispose();
      for (const mat of materials) mat.dispose();
      root.dispose();
    },
  };
}
