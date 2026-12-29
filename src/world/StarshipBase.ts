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

/** Radius (m) around the Starship where the Optimus robot & Rover recharge automatically. */
export const STARSHIP_SUPPLY_RADIUS = 8.4;

/** Minimum horizontal clearance around (0, 0) where player modules cannot overlap the Starship legs. */
export const STARSHIP_PAD_BLOCK_RADIUS = 5.4;

/** Continuous auxiliary reactor/solar bus output (kW) & internal buffer battery (kWh) of the landed Starship. */
export const STARSHIP_POWER_GEN_KW = 4.5;
export const STARSHIP_BATTERY_CAPACITY = 60;

/** Local world offset of the Starship external power cable junction terminal relative to (0, groundY, 0). */
export const STARSHIP_TERMINAL_OFFSET = {
  x: 4.35,
  y: 1.85,
  z: 1.4,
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
 * Constructs a landed SpaceX Starship (Lunar HLS / Stainless-Steel variant) at world origin (0, groundY, 0).
 * Features:
 * - Sintered basalt landing apron with glowing charging zone ring
 * - 6 splayed lunar landing legs + Raptor Vacuum / Sea-Level engine cluster
 * - Brushed stainless-steel cylindrical fuselage, weld rings, thermal heatshield belly & HLS upper deck
 * - Smooth ogive nosecone, crew observation windows, aft & forward aero flaps
 * - Base cargo ramp & external Power Junction Terminal for drawing power cables to the base grid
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

  // 1. Sintered lunar landing pad apron & glowing charging perimeter ring
  const pad = MeshBuilder.CreateCylinder(
    'starshipLandingApron',
    { diameter: 10.6, height: 0.22, tessellation: 24 },
    scene,
  );
  pad.position.set(0, 0.11, 0);
  addPart(pad, darkMetalMat, false);

  const padCollider = MeshBuilder.CreateCylinder(
    'starshipLandingApronCol',
    { diameter: 10.6, height: 0.24, tessellation: 12 },
    scene,
  );
  padCollider.position.set(0, groundY + 0.11, 0);
  padCollider.isVisible = false;
  padCollider.isPickable = false;
  padCollider.freezeWorldMatrix();
  meshes.push(padCollider);
  aggregates.push(
    new PhysicsAggregate(
      padCollider,
      PhysicsShapeType.CYLINDER,
      { mass: 0, restitution: 0.08, friction: 0.85 },
      scene,
    ),
  );

  const chargingRing = MeshBuilder.CreateTorus(
    'starshipChargingRing',
    { diameter: 9.8, thickness: 0.08, tessellation: 40 },
    scene,
  );
  chargingRing.position.set(0, 0.23, 0);
  addPart(chargingRing, cyanGlowMat, false);

  // 2. Aft engine skirt (elevated 2.5m above pad on 6 lunar landing legs)
  const skirtBottomY = 2.4;
  const mainCylinderHeight = 14.8;
  const hullDiameter = 4.9;

  const lowerHull = MeshBuilder.CreateCylinder(
    'starshipLowerHull',
    { diameter: hullDiameter, height: 9.6, tessellation: 32 },
    scene,
  );
  lowerHull.position.set(0, skirtBottomY + 4.8, 0);
  addPart(lowerHull, stainlessMat, true);

  // Upper HLS white pressurized crew & solar collar section
  const upperHull = MeshBuilder.CreateCylinder(
    'starshipUpperHull',
    { diameter: hullDiameter + 0.04, height: 5.2, tessellation: 32 },
    scene,
  );
  upperHull.position.set(0, skirtBottomY + 9.6 + 2.6, 0);
  addPart(upperHull, hlsWhiteMat, true);

  // Stainless circumferential weld-seam rings
  for (const ringY of [2.55, 5.2, 8.0, 10.8, 12.0, 14.6, 17.1]) {
    const seam = MeshBuilder.CreateTorus(
      `starshipWeldRing_${ringY}`,
      { diameter: hullDiameter + 0.08, thickness: 0.07, tessellation: 32 },
      scene,
    );
    seam.position.set(0, ringY, 0);
    addPart(seam, darkMetalMat, false);
  }

  // Ceramic heatshield tile spine along the windward (+Z) flank
  const heatshield = MeshBuilder.CreateCylinder(
    'starshipHeatshield',
    {
      diameter: hullDiameter + 0.12,
      height: mainCylinderHeight - 0.6,
      tessellation: 24,
      arc: 0.42,
    },
    scene,
  );
  heatshield.position.set(0, skirtBottomY + mainCylinderHeight * 0.5, 0);
  heatshield.rotation.y = Math.PI * 0.3;
  addPart(heatshield, heatshieldMat, false);

  // 3. Smooth multi-segment Ogive Nosecone (y = 17.2 .. 26.8 m)
  const noseStartY = skirtBottomY + mainCylinderHeight;
  const noseSections: Array<{ h: number; dBot: number; dTop: number; mat: PBRMaterial }> = [
    { h: 2.6, dBot: hullDiameter + 0.02, dTop: 4.35, mat: hlsWhiteMat },
    { h: 2.4, dBot: 4.35, dTop: 3.45, mat: stainlessMat },
    { h: 2.2, dBot: 3.45, dTop: 2.25, mat: stainlessMat },
    { h: 1.8, dBot: 2.25, dTop: 0.92, mat: stainlessMat },
  ];
  let cursorY = noseStartY;
  noseSections.forEach((sec, idx) => {
    const seg = MeshBuilder.CreateCylinder(
      `starshipNose_${idx}`,
      { diameterBottom: sec.dBot, diameterTop: sec.dTop, height: sec.h, tessellation: 28 },
      scene,
    );
    seg.position.set(0, cursorY + sec.h * 0.5, 0);
    addPart(seg, sec.mat, true);
    cursorY += sec.h;
  });

  // Rounded nose tip dome + red aviation strobe beacon
  const noseCap = MeshBuilder.CreateSphere(
    'starshipNoseCap',
    { diameter: 0.94, segments: 14 },
    scene,
  );
  noseCap.position.set(0, cursorY, 0);
  addPart(noseCap, stainlessMat, true);

  const noseTipBeacon = MeshBuilder.CreateSphere(
    'starshipTipBeacon',
    { diameter: 0.24, segments: 10 },
    scene,
  );
  noseTipBeacon.position.set(0, cursorY + 0.55, 0);
  addPart(noseTipBeacon, redBeaconMat, false);

  // 4. Crew deck panoramic windows & mid-body HLS solar/radiator band
  const windowBand = MeshBuilder.CreateCylinder(
    'starshipCrewWindows',
    { diameter: hullDiameter + 0.14, height: 0.85, tessellation: 28, arc: 0.36 },
    scene,
  );
  windowBand.position.set(0, noseStartY - 1.3, 0);
  windowBand.rotation.y = -Math.PI * 0.68;
  addPart(windowBand, warmCabinMat, false);

  // 5. Aft Aerodynamic Flaps (2 large left/right fins) & Forward Canard Flaps (2 upper fins)
  for (const side of [-1, 1]) {
    const aftFlap = MeshBuilder.CreateBox(
      `starshipAftFlap_${side}`,
      { width: 2.35, height: 5.4, depth: 0.28 },
      scene,
    );
    aftFlap.position.set(side * (hullDiameter * 0.5 + 0.92), skirtBottomY + 2.9, 0.25);
    aftFlap.rotation.y = side * -0.14;
    aftFlap.rotation.z = side * 0.08;
    addPart(aftFlap, heatshieldMat, true);

    const aftHinge = MeshBuilder.CreateCylinder(
      `starshipAftHinge_${side}`,
      { diameter: 0.34, height: 5.5, tessellation: 10 },
      scene,
    );
    aftHinge.position.set(side * (hullDiameter * 0.5 + 0.02), skirtBottomY + 2.9, 0.15);
    addPart(aftHinge, darkMetalMat, false);

    const fwdFlap = MeshBuilder.CreateBox(
      `starshipFwdFlap_${side}`,
      { width: 1.55, height: 3.1, depth: 0.22 },
      scene,
    );
    fwdFlap.position.set(side * 2.25, noseStartY + 3.1, 0.18);
    fwdFlap.rotation.z = side * 0.34;
    fwdFlap.rotation.y = side * -0.12;
    addPart(fwdFlap, heatshieldMat, true);
  }

  // 6. 6 Splayed Lunar Landing Legs + Footpads
  const legCount = 6;
  for (let i = 0; i < legCount; i++) {
    const angle = (i / legCount) * Math.PI * 2 + Math.PI / 6;
    const cosA = Math.cos(angle);
    const sinA = Math.sin(angle);

    // Outer telescopic strut
    const strut = MeshBuilder.CreateCylinder(
      `starshipLegStrut_${i}`,
      { diameterTop: 0.28, diameterBottom: 0.2, height: 3.8, tessellation: 10 },
      scene,
    );
    const topR = hullDiameter * 0.48;
    const botR = 4.1;
    const midR = (topR + botR) * 0.5;
    strut.position.set(cosA * midR, 1.85, sinA * midR);
    strut.rotation.z = -cosA * 0.48;
    strut.rotation.x = sinA * 0.48;
    addPart(strut, darkMetalMat, true);

    // Wide circular lunar footpad
    const footpad = MeshBuilder.CreateCylinder(
      `starshipFootpad_${i}`,
      { diameter: 1.05, height: 0.18, tessellation: 12 },
      scene,
    );
    footpad.position.set(cosA * botR, 0.26, sinA * botR);
    addPart(footpad, darkMetalMat, true);
  }

  // 7. Raptor Engine Bell Cluster underneath the skirt (3 outer RVac + 3 inner Sea-Level)
  const enginePositions: Array<{ x: number; z: number; diamBot: number; h: number }> = [];
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    enginePositions.push({ x: Math.cos(a) * 1.45, z: Math.sin(a) * 1.45, diamBot: 1.25, h: 1.4 });
    const aInner = a + Math.PI / 3;
    enginePositions.push({
      x: Math.cos(aInner) * 0.62,
      z: Math.sin(aInner) * 0.62,
      diamBot: 0.72,
      h: 1.0,
    });
  }
  enginePositions.forEach((eng, idx) => {
    const bell = MeshBuilder.CreateCylinder(
      `starshipRaptor_${idx}`,
      { diameterTop: eng.diamBot * 0.38, diameterBottom: eng.diamBot, height: eng.h, tessellation: 14 },
      scene,
    );
    bell.position.set(eng.x, skirtBottomY - eng.h * 0.38, eng.z);
    addPart(bell, nozzleMat, false);
  });

  // 8. Lunar Cargo Elevator Airlock Bay + Base Boarding Platform (facing player spawn -X/-Z)
  const airlockDoor = MeshBuilder.CreateBox(
    'starshipAirlockDoor',
    { width: 1.5, height: 2.3, depth: 0.26 },
    scene,
  );
  airlockDoor.position.set(-1.78, skirtBottomY + 1.5, -1.78);
  airlockDoor.rotation.y = Math.PI * 0.25;
  addPart(airlockDoor, darkMetalMat, false);

  const elevatorRail = MeshBuilder.CreateBox(
    'starshipElevatorRail',
    { width: 0.28, height: 10.5, depth: 0.28 },
    scene,
  );
  elevatorRail.position.set(-2.05, 5.4, -2.05);
  elevatorRail.rotation.y = Math.PI * 0.25;
  addPart(elevatorRail, darkMetalMat, true);

  const boardingRamp = MeshBuilder.CreateBox(
    'starshipBoardingPlatform',
    { width: 2.1, height: 0.16, depth: 2.4 },
    scene,
  );
  boardingRamp.position.set(-2.85, 0.32, -2.85);
  boardingRamp.rotation.y = Math.PI * 0.25;
  addPart(boardingRamp, darkMetalMat, false);

  // 9. External Power Distribution Terminal (Starship -> Base Power Cable Junction)
  const termPedestal = MeshBuilder.CreateBox(
    'starshipPowerPedestal',
    { width: 0.9, height: 1.45, depth: 0.9 },
    scene,
  );
  termPedestal.position.set(STARSHIP_TERMINAL_OFFSET.x, 0.725, STARSHIP_TERMINAL_OFFSET.z);
  addPart(termPedestal, darkMetalMat, true);

  const termMast = MeshBuilder.CreateCylinder(
    'starshipPowerMast',
    { diameter: 0.16, height: 0.7, tessellation: 10 },
    scene,
  );
  termMast.position.set(STARSHIP_TERMINAL_OFFSET.x, 1.65, STARSHIP_TERMINAL_OFFSET.z);
  addPart(termMast, stainlessMat, true);

  const termRing = MeshBuilder.CreateTorus(
    'starshipPowerTerminalRing',
    { diameter: 0.56, thickness: 0.08, tessellation: 18 },
    scene,
  );
  termRing.position.set(
    STARSHIP_TERMINAL_OFFSET.x,
    STARSHIP_TERMINAL_OFFSET.y,
    STARSHIP_TERMINAL_OFFSET.z,
  );
  addPart(termRing, cyanGlowMat, false);

  // Ground floodlight around the Starship base apron for lunar night visibility
  const apronLight = new PointLight('starshipApronLight', new Vector3(-3.6, 5.2, -3.6), scene);
  apronLight.parent = root;
  apronLight.intensity = 22;
  apronLight.range = 22;
  apronLight.diffuse = new Color3(0.84, 0.94, 1.0);

  // 10. Static Havok collision cylinder for the Starship fuselage + engine bay
  const hullCollider = MeshBuilder.CreateCylinder(
    'starshipHullCollider',
    { diameter: 5.5, height: 26, tessellation: 12 },
    scene,
  );
  hullCollider.position.set(0, groundY + 13.0, 0);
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
    groundY + STARSHIP_TERMINAL_OFFSET.y,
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
