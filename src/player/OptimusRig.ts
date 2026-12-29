import type { Scene } from '@babylonjs/core/scene';
import type { Camera } from '@babylonjs/core/Cameras/camera';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';

export interface OptimusRigFrameState {
  dtSec: number;
  visible: boolean;
  speed: number;
  sprinting: boolean;
  grounded: boolean;
  isMining: boolean;
  buildMode: boolean;
  cableMode: boolean;
  powerPercent: number;
}

/**
 * First-Person (POV) articulated Tesla Optimus-inspired robot arms with a physical
 * rotary core drill mounted in the right hand.
 * Rendered in renderingGroupId = 1 (with depth clear) so arms and drill never clip into rocks.
 */
export class OptimusRig {
  private readonly root: TransformNode;
  private readonly leftArm: TransformNode;
  private readonly rightArm: TransformNode;
  private readonly drillHeadPivot: TransformNode;
  private readonly drillBitSpinNode: TransformNode;
  private readonly cableToolIndicator: Mesh;

  private readonly meshes: Mesh[] = [];
  private readonly materials: Array<PBRMaterial | StandardMaterial> = [];
  private readonly statusLedMat: StandardMaterial;
  private readonly drillLedMat: StandardMaterial;

  private walkPhase = 0;
  private idleTime = 0;
  private drillExtend = 0;
  private drillSpinAngle = 0;
  private currentVisible = true;

  constructor(scene: Scene, camera: Camera) {
    // Render POV robot arms cleanly above world geometry without terrain/boulder clipping
    scene.setRenderingAutoClearDepthStencil(1, true, false, false);

    this.root = new TransformNode('optimusPovRigRoot', scene);
    this.root.parent = camera;

    // Tesla Optimus Gen 2 materials: satin pearl-white shell, obsidian matte carbon frame, brushed titanium joints
    const shellWhiteMat = new PBRMaterial('optimusShellWhiteMat', scene);
    shellWhiteMat.albedoColor = new Color3(0.9, 0.92, 0.95);
    shellWhiteMat.metallic = 0.22;
    shellWhiteMat.roughness = 0.28;
    this.materials.push(shellWhiteMat);

    const carbonBlackMat = new PBRMaterial('optimusCarbonBlackMat', scene);
    carbonBlackMat.albedoColor = new Color3(0.09, 0.1, 0.12);
    carbonBlackMat.metallic = 0.45;
    carbonBlackMat.roughness = 0.48;
    this.materials.push(carbonBlackMat);

    const jointMetalMat = new PBRMaterial('optimusJointMetalMat', scene);
    jointMetalMat.albedoColor = new Color3(0.55, 0.58, 0.64);
    jointMetalMat.metallic = 0.88;
    jointMetalMat.roughness = 0.26;
    this.materials.push(jointMetalMat);

    const drillBodyMat = new PBRMaterial('optimusDrillBodyMat', scene);
    drillBodyMat.albedoColor = new Color3(0.24, 0.27, 0.31);
    drillBodyMat.metallic = 0.78;
    drillBodyMat.roughness = 0.36;
    this.materials.push(drillBodyMat);

    const drillAccentMat = new PBRMaterial('optimusDrillAccentMat', scene);
    drillAccentMat.albedoColor = new Color3(0.92, 0.58, 0.12);
    drillAccentMat.metallic = 0.38;
    drillAccentMat.roughness = 0.35;
    this.materials.push(drillAccentMat);

    const carbideMat = new PBRMaterial('optimusCarbideBitMat', scene);
    carbideMat.albedoColor = new Color3(0.72, 0.75, 0.8);
    carbideMat.metallic = 0.94;
    carbideMat.roughness = 0.22;
    this.materials.push(carbideMat);

    this.statusLedMat = new StandardMaterial('optimusStatusLedMat', scene);
    this.statusLedMat.emissiveColor = new Color3(0.2, 0.88, 1.0);
    this.statusLedMat.disableLighting = true;
    this.materials.push(this.statusLedMat);

    this.drillLedMat = new StandardMaterial('optimusDrillLedMat', scene);
    this.drillLedMat.emissiveColor = new Color3(0.25, 0.9, 1.0);
    this.drillLedMat.disableLighting = true;
    this.materials.push(this.drillLedMat);

    const attach = (mesh: Mesh, parent: TransformNode, mat: PBRMaterial | StandardMaterial): Mesh => {
      mesh.parent = parent;
      mesh.material = mat;
      mesh.isPickable = false;
      mesh.renderingGroupId = 1;
      mesh.alwaysSelectAsActiveMesh = true;
      this.meshes.push(mesh);
      return mesh;
    };

    // Helper to build a sleek Optimus forearm + articulated mechanical hand
    const buildOptimusArm = (side: -1 | 1, namePrefix: string): TransformNode => {
      const armRoot = new TransformNode(`${namePrefix}_root`, scene);
      armRoot.parent = this.root;

      // Upper arm segment entering from lower outer edge of visor
      const upperInner = MeshBuilder.CreateCylinder(
        `${namePrefix}_upperInner`,
        { diameter: 0.082, height: 0.26, tessellation: 12 },
        scene,
      );
      upperInner.position.set(side * 0.04, -0.09, -0.14);
      upperInner.rotation.x = Math.PI * 0.36;
      upperInner.rotation.z = side * 0.16;
      attach(upperInner, armRoot, carbonBlackMat);

      const upperShell = MeshBuilder.CreateBox(
        `${namePrefix}_upperShell`,
        { width: 0.095, height: 0.068, depth: 0.22 },
        scene,
      );
      upperShell.position.set(side * 0.048, -0.065, -0.13);
      upperShell.rotation.x = -0.35;
      upperShell.rotation.y = side * -0.14;
      attach(upperShell, armRoot, shellWhiteMat);

      // Articulated spherical elbow servo joint
      const elbow = MeshBuilder.CreateSphere(
        `${namePrefix}_elbow`,
        { diameter: 0.092, segments: 12 },
        scene,
      );
      elbow.position.set(side * 0.022, -0.032, -0.01);
      attach(elbow, armRoot, carbonBlackMat);

      const elbowRing = MeshBuilder.CreateTorus(
        `${namePrefix}_elbowRing`,
        { diameter: 0.094, thickness: 0.014, tessellation: 16 },
        scene,
      );
      elbowRing.position.set(side * 0.022, -0.032, -0.01);
      elbowRing.rotation.z = Math.PI * 0.5;
      attach(elbowRing, armRoot, jointMetalMat);

      // Sculpted Optimus forearm: matte black structural core + pearl-white outer fairing
      const forearmCore = MeshBuilder.CreateCylinder(
        `${namePrefix}_forearmCore`,
        { diameterTop: 0.064, diameterBottom: 0.082, height: 0.28, tessellation: 12 },
        scene,
      );
      forearmCore.position.set(0, -0.008, 0.14);
      forearmCore.rotation.x = Math.PI * 0.5;
      attach(forearmCore, armRoot, carbonBlackMat);

      const forearmShell = MeshBuilder.CreateBox(
        `${namePrefix}_forearmShell`,
        { width: 0.088, height: 0.066, depth: 0.24 },
        scene,
      );
      forearmShell.position.set(side * 0.008, 0.016, 0.145);
      attach(forearmShell, armRoot, shellWhiteMat);

      // Wrist telemetry LED strip (shows live battery status right on Optimus's wrist!)
      const wristLed = MeshBuilder.CreateBox(
        `${namePrefix}_wristLed`,
        { width: 0.048, height: 0.009, depth: 0.055 },
        scene,
      );
      wristLed.position.set(side * 0.006, 0.052, 0.22);
      attach(wristLed, armRoot, this.statusLedMat);

      // Articulated wrist actuator
      const wrist = MeshBuilder.CreateCylinder(
        `${namePrefix}_wrist`,
        { diameter: 0.054, height: 0.04, tessellation: 10 },
        scene,
      );
      wrist.position.set(0, 0.004, 0.285);
      wrist.rotation.x = Math.PI * 0.5;
      attach(wrist, armRoot, jointMetalMat);

      // Robotic Palm + dorsal white armor plate
      const palm = MeshBuilder.CreateBox(
        `${namePrefix}_palm`,
        { width: 0.078, height: 0.036, depth: 0.095 },
        scene,
      );
      palm.position.set(0, 0.008, 0.345);
      attach(palm, armRoot, carbonBlackMat);

      const handPlate = MeshBuilder.CreateBox(
        `${namePrefix}_handPlate`,
        { width: 0.072, height: 0.016, depth: 0.078 },
        scene,
      );
      handPlate.position.set(0, 0.028, 0.345);
      attach(handPlate, armRoot, shellWhiteMat);

      // 4 Articulated mechanical fingers + opposable thumb
      for (let f = 0; f < 4; f++) {
        const fx = (f - 1.5) * 0.019;
        const finger = MeshBuilder.CreateBox(
          `${namePrefix}_finger_${f}`,
          { width: 0.013, height: 0.015, depth: 0.064 },
          scene,
        );
        finger.position.set(fx, -0.002, 0.415);
        finger.rotation.x = 0.28;
        attach(finger, armRoot, carbonBlackMat);
      }
      const thumb = MeshBuilder.CreateBox(
        `${namePrefix}_thumb`,
        { width: 0.015, height: 0.016, depth: 0.052 },
        scene,
      );
      thumb.position.set(-side * 0.045, -0.004, 0.365);
      thumb.rotation.y = side * 0.48;
      thumb.rotation.x = 0.18;
      attach(thumb, armRoot, carbonBlackMat);

      return armRoot;
    };

    // 1. Left Optimus Arm (balance & cable-clamp utility hand)
    this.leftArm = buildOptimusArm(-1, 'optimusLeftArm');
    this.leftArm.position.set(-0.34, -0.27, 0.24);
    this.leftArm.rotation.set(-0.08, 0.16, 0.06);

    // Subtle glowing cable-connector spool held in left hand only while wiring cables
    this.cableToolIndicator = MeshBuilder.CreateTorus(
      'optimusCableSpool',
      { diameter: 0.095, thickness: 0.018, tessellation: 16 },
      scene,
    );
    this.cableToolIndicator.position.set(0.01, 0.042, 0.39);
    this.cableToolIndicator.rotation.x = Math.PI * 0.35;
    attach(this.cableToolIndicator, this.leftArm, this.drillLedMat);
    this.cableToolIndicator.isVisible = false;

    // 2. Right Optimus Arm + Physical Lunar Rotary Core Drill (Bohrer)
    this.rightArm = buildOptimusArm(1, 'optimusRightArm');
    this.rightArm.position.set(0.35, -0.26, 0.24);
    this.rightArm.rotation.set(-0.05, -0.18, -0.04);

    this.drillHeadPivot = new TransformNode('optimusDrillPivot', scene);
    this.drillHeadPivot.parent = this.rightArm;
    this.drillHeadPivot.position.set(-0.01, 0.02, 0.38);

    // Drill motor housing & pistol grip collar
    const motorHousing = MeshBuilder.CreateCylinder(
      'drillMotorHousing',
      { diameterTop: 0.105, diameterBottom: 0.118, height: 0.24, tessellation: 14 },
      scene,
    );
    motorHousing.rotation.x = Math.PI * 0.5;
    motorHousing.position.set(0, 0.022, 0.06);
    attach(motorHousing, this.drillHeadPivot, drillBodyMat);

    // Industrial safety-amber & Optimus white top shroud
    const topShroud = MeshBuilder.CreateBox(
      'drillTopShroud',
      { width: 0.092, height: 0.038, depth: 0.19 },
      scene,
    );
    topShroud.position.set(0, 0.072, 0.05);
    attach(topShroud, this.drillHeadPivot, drillAccentMat);

    const sideGuard = MeshBuilder.CreateBox(
      'drillSideGuard',
      { width: 0.125, height: 0.042, depth: 0.11 },
      scene,
    );
    sideGuard.position.set(0, 0.022, 0.11);
    attach(sideGuard, this.drillHeadPivot, shellWhiteMat);

    // Glowing work-status ring around chuck collar
    const workRing = MeshBuilder.CreateTorus(
      'drillWorkRing',
      { diameter: 0.11, thickness: 0.013, tessellation: 18 },
      scene,
    );
    workRing.rotation.x = Math.PI * 0.5;
    workRing.position.set(0, 0.022, 0.185);
    attach(workRing, this.drillHeadPivot, this.drillLedMat);

    // Spinning drill chuck + fluted carbide auger bit
    this.drillBitSpinNode = new TransformNode('drillBitSpinNode', scene);
    this.drillBitSpinNode.parent = this.drillHeadPivot;
    this.drillBitSpinNode.position.set(0, 0.022, 0.19);

    const chuck = MeshBuilder.CreateCylinder(
      'drillChuck',
      { diameterTop: 0.062, diameterBottom: 0.084, height: 0.07, tessellation: 8 },
      scene,
    );
    chuck.rotation.x = Math.PI * 0.5;
    chuck.position.set(0, 0, 0.035);
    attach(chuck, this.drillBitSpinNode, jointMetalMat);

    // Tapered core drill shaft + sharp carbide auger cone tip
    const augerShaft = MeshBuilder.CreateCylinder(
      'drillAugerShaft',
      { diameterTop: 0.014, diameterBottom: 0.054, height: 0.34, tessellation: 8 },
      scene,
    );
    augerShaft.rotation.x = Math.PI * 0.5;
    augerShaft.position.set(0, 0, 0.235);
    attach(augerShaft, this.drillBitSpinNode, carbideMat);

    // 3 helical-style cutting flute ribs along the drill bit so rotation is unmistakably visible
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      const flute = MeshBuilder.CreateBox(
        `drillFlute_${i}`,
        { width: 0.012, height: 0.012, depth: 0.29 },
        scene,
      );
      flute.position.set(Math.cos(a) * 0.02, Math.sin(a) * 0.02, 0.21);
      flute.rotation.z = a + 0.4;
      flute.rotation.x = 0.08;
      attach(flute, this.drillBitSpinNode, drillAccentMat);
    }
  }

  public setVisible(visible: boolean): void {
    if (this.currentVisible === visible) return;
    this.currentVisible = visible;
    for (const m of this.meshes) {
      if (m === this.cableToolIndicator) {
        m.isVisible = false;
      } else {
        m.isVisible = visible;
      }
    }
  }

  public update(state: OptimusRigFrameState): void {
    this.setVisible(state.visible);
    if (!state.visible) return;

    const dt = Math.min(0.1, Math.max(0.001, state.dtSec));
    this.idleTime += dt;

    // Update Optimus wrist battery telemetry LED color
    if (state.powerPercent <= 15) {
      const pulse = 0.45 + 0.55 * Math.abs(Math.sin(this.idleTime * 8));
      this.statusLedMat.emissiveColor.set(1.0 * pulse, 0.18 * pulse, 0.18 * pulse);
    } else if (state.powerPercent <= 35) {
      this.statusLedMat.emissiveColor.set(1.0, 0.68, 0.16);
    } else {
      this.statusLedMat.emissiveColor.set(0.2, 0.88, 1.0);
    }

    // Walk/sprint arm swing phase synced with lunar stride
    const moving = state.grounded && state.speed > 0.35;
    if (moving) {
      this.walkPhase += dt * (state.sprinting ? 8.2 : 5.4);
    } else {
      // Smoothly relax walk phase amplitude via speed scale
      this.walkPhase += dt * 1.1;
    }

    const moveNorm = Math.min(1, state.speed / 6.5);
    const swing = moving ? Math.sin(this.walkPhase) * (0.045 + moveNorm * 0.055) : 0;
    const bob = moving ? Math.abs(Math.cos(this.walkPhase)) * (0.014 + moveNorm * 0.022) : 0;
    const idleSway = Math.sin(this.idleTime * 1.6) * 0.005;
    const airRaise = state.grounded ? 0 : 0.048;

    // Smoothly extend & spin the physical rotary drill when mining
    const targetExtend = state.isMining ? 1 : 0;
    this.drillExtend += (targetExtend - this.drillExtend) * Math.min(1, dt * 11);

    if (state.isMining) {
      this.drillSpinAngle += dt * 44;
      this.drillLedMat.emissiveColor.set(1.0, 0.72, 0.18);
    } else {
      this.drillSpinAngle += dt * 0.4; // subtle idle servo readiness
      this.drillLedMat.emissiveColor.set(0.24, 0.85, 1.0);
    }
    this.drillBitSpinNode.rotation.z = this.drillSpinAngle;

    // Mechanical drill recoil vibration during rock boring
    const vibX = state.isMining ? Math.sin(this.idleTime * 78) * 0.007 : 0;
    const vibY = state.isMining ? Math.cos(this.idleTime * 64) * 0.006 : 0;
    const vibZ = state.isMining ? Math.sin(this.idleTime * 52) * 0.012 : 0;

    // Left arm pose (swings opposite to right arm, raises in Cable / Build mode)
    const cableLift = state.cableMode ? 0.07 : state.buildMode ? 0.035 : 0;
    this.leftArm.position.set(
      -0.33 + (state.cableMode ? 0.05 : 0),
      -0.27 - bob + idleSway + airRaise + cableLift,
      0.24 + swing * 0.9 + (state.cableMode ? 0.06 : 0),
    );
    this.leftArm.rotation.set(
      -0.08 + swing * 1.25 - (state.grounded ? 0 : 0.18) - cableLift * 1.2,
      0.16 + (state.cableMode ? 0.18 : 0),
      0.06,
    );
    this.cableToolIndicator.isVisible = state.visible && state.cableMode;
    if (state.cableMode) {
      this.cableToolIndicator.rotation.z = this.idleTime * 2.2;
    }

    // Right arm + Drill pose (swings during walk/sprint, thrusts toward target when drilling)
    const drillX = 0.34 - this.drillExtend * 0.13 + vibX;
    const drillY = -0.26 - bob * (1 - this.drillExtend * 0.7) - idleSway + airRaise * (1 - this.drillExtend) + this.drillExtend * 0.07 + vibY;
    const drillZ = 0.24 - swing * 0.85 * (1 - this.drillExtend) + this.drillExtend * 0.15 + vibZ;

    this.rightArm.position.set(drillX, drillY, drillZ);
    this.rightArm.rotation.set(
      -0.05 - swing * 1.15 * (1 - this.drillExtend) + this.drillExtend * 0.05 - (state.grounded ? 0 : 0.15),
      -0.18 - this.drillExtend * 0.12,
      -0.04 + this.drillExtend * 0.06,
    );
  }

  public dispose(): void {
    for (const m of this.meshes) m.dispose();
    for (const mat of this.materials) mat.dispose();
    this.drillBitSpinNode.dispose();
    this.drillHeadPivot.dispose();
    this.leftArm.dispose();
    this.rightArm.dispose();
    this.root.dispose();
  }
}
