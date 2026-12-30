import type { Scene } from '@babylonjs/core/scene';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { ShadowGenerator } from '@babylonjs/core/Lights/Shadows/shadowGenerator';
import type { CascadedShadowGenerator } from '@babylonjs/core/Lights/Shadows/cascadedShadowGenerator';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { PointLight } from '@babylonjs/core/Lights/pointLight';
import { PhysicsAggregate } from '@babylonjs/core/Physics/v2/physicsAggregate';
import { PhysicsShapeType } from '@babylonjs/core/Physics/v2/IPhysicsEnginePlugin';

import { DEFAULT_WORLD_SEED, sampleLunarHeight } from '../terrain/lunarHeightmap';

/** Virtual network node ID used to connect external power cables directly to the landed Starship. */
export const STARSHIP_NODE_ID = 'starship_core';

/** Radius (m) around the 1:1 Starship where the Optimus robot & Rover recharge directly. */
export const STARSHIP_SUPPLY_RADIUS = 16.0;

/** Minimum horizontal clearance around (0, 0) where player modules cannot overlap the 9 m Starship & legs. */
export const STARSHIP_PAD_BLOCK_RADIUS = 8.8;

/** Continuous auxiliary reactor/solar bus output (kW) & internal buffer battery (kWh) of the landed Starship. */
export const STARSHIP_POWER_GEN_KW = 4.5;
export const STARSHIP_BATTERY_CAPACITY = 60;

/** Local world offset of the Starship external power cable junction terminal relative to (0, groundY, 0). */
export const STARSHIP_TERMINAL_OFFSET = {
  x: 7.9,
  y: 1.85,
  z: 2.5,
} as const;

export interface StarshipBaseHandle {
  root: TransformNode;
  groundY: number;
  terminalPosition: Vector3;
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

  // 5. 6 Splayed Lunar Landing Legs + Wide Footpads resting directly on natural lunar regolith
  const legCount = 6;
  const topR = hullDiameter * 0.48;
  const botR = 7.4;
  for (let i = 0; i < legCount; i++) {
    const angle = (i / legCount) * Math.PI * 2 + Math.PI / 6;
    const cosA = Math.cos(angle);
    const sinA = Math.sin(angle);
    const footWorldX = cosA * botR;
    const footWorldZ = sinA * botR;
    const footLocalY = sampleLunarHeight(footWorldX, footWorldZ, seed) - groundY;

    const topY = skirtBottomY + 1.8;
    const legHeight = Math.hypot(botR - topR, topY - footLocalY);
    const tiltAngle = Math.atan2(botR - topR, topY - footLocalY);

    const strut = MeshBuilder.CreateCylinder(
      `starshipLegStrut_${i}`,
      { diameterTop: 0.48, diameterBottom: 0.34, height: legHeight, tessellation: 10 },
      scene,
    );
    const midR = (topR + botR) * 0.5;
    strut.position.set(cosA * midR, (topY + footLocalY) * 0.5, sinA * midR);
    strut.rotation.z = -cosA * tiltAngle;
    strut.rotation.x = sinA * tiltAngle;
    addPart(strut, darkMetalMat, true);

    const footpad = MeshBuilder.CreateCylinder(
      `starshipFootpad_${i}`,
      { diameter: 1.85, height: 0.28, tessellation: 14 },
      scene,
    );
    footpad.position.set(footWorldX, footLocalY + 0.12, footWorldZ);
    addPart(footpad, darkMetalMat, true);
  }

  // 6. Raptor Engine Bell Cluster underneath the skirt (3 outer RVac + 3 inner Sea-Level)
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

  // 7. Lunar HLS Cargo Elevator Bay + Surface Boarding Platform (facing player spawn -X/-Z)
  const airlockDoor = MeshBuilder.CreateBox(
    'starshipAirlockDoor',
    { width: 2.2, height: 3.1, depth: 0.34 },
    scene,
  );
  airlockDoor.position.set(-3.25, skirtBottomY + 18.8, -3.25);
  airlockDoor.rotation.y = Math.PI * 0.25;
  addPart(airlockDoor, darkMetalMat, false);

  const elevatorRail = MeshBuilder.CreateBox(
    'starshipElevatorRail',
    { width: 0.38, height: 24.5, depth: 0.38 },
    scene,
  );
  elevatorRail.position.set(-3.65, 12.25, -3.65);
  elevatorRail.rotation.y = Math.PI * 0.25;
  addPart(elevatorRail, darkMetalMat, true);

  const rampLocalY = sampleLunarHeight(-4.95, -4.95, seed) - groundY;
  const boardingRamp = MeshBuilder.CreateBox(
    'starshipBoardingPlatform',
    { width: 2.6, height: 0.18, depth: 2.8 },
    scene,
  );
  boardingRamp.position.set(-4.95, rampLocalY + 0.1, -4.95);
  boardingRamp.rotation.y = Math.PI * 0.25;
  addPart(boardingRamp, darkMetalMat, false);

  // Subtle glowing charging-bay strip on the boarding platform indicating Starship acts as initial charger
  const chargeStrip = MeshBuilder.CreateBox(
    'starshipChargeStrip',
    { width: 2.2, height: 0.05, depth: 0.18 },
    scene,
  );
  chargeStrip.position.set(-5.65, rampLocalY + 0.21, -5.65);
  chargeStrip.rotation.y = Math.PI * 0.25;
  addPart(chargeStrip, cyanGlowMat, false);

  // 8. External Power Distribution Terminal (Starship -> Base Power Cable Junction)
  const termGroundLocalY =
    sampleLunarHeight(STARSHIP_TERMINAL_OFFSET.x, STARSHIP_TERMINAL_OFFSET.z, seed) - groundY;
  const termPedestal = MeshBuilder.CreateBox(
    'starshipPowerPedestal',
    { width: 0.95, height: 1.45, depth: 0.95 },
    scene,
  );
  termPedestal.position.set(
    STARSHIP_TERMINAL_OFFSET.x,
    termGroundLocalY + 0.725,
    STARSHIP_TERMINAL_OFFSET.z,
  );
  addPart(termPedestal, darkMetalMat, true);

  const termMast = MeshBuilder.CreateCylinder(
    'starshipPowerMast',
    { diameter: 0.16, height: 0.7, tessellation: 10 },
    scene,
  );
  termMast.position.set(
    STARSHIP_TERMINAL_OFFSET.x,
    termGroundLocalY + 1.65,
    STARSHIP_TERMINAL_OFFSET.z,
  );
  addPart(termMast, stainlessMat, true);

  const termRing = MeshBuilder.CreateTorus(
    'starshipPowerTerminalRing',
    { diameter: 0.56, thickness: 0.08, tessellation: 18 },
    scene,
  );
  termRing.position.set(
    STARSHIP_TERMINAL_OFFSET.x,
    termGroundLocalY + STARSHIP_TERMINAL_OFFSET.y,
    STARSHIP_TERMINAL_OFFSET.z,
  );
  addPart(termRing, cyanGlowMat, false);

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

  const terminalPosition = new Vector3(
    STARSHIP_TERMINAL_OFFSET.x,
    groundY + termGroundLocalY + STARSHIP_TERMINAL_OFFSET.y,
    STARSHIP_TERMINAL_OFFSET.z,
  );

  return {
    root,
    groundY,
    terminalPosition,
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
      for (const mat of materials) mat.dispose();
      root.dispose();
    },
  };
}
