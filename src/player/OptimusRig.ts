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

export interface ArmPose {
  posX: number;
  posY: number;
  posZ: number;
  shoulderRotX: number;
  shoulderRotY: number;
  shoulderRotZ: number;
  elbowRotX: number;
}

export interface OptimusKinematicsInput {
  walkPhase: number;
  idleTime: number;
  moveBlend: number;
  sprintBlend: number;
  airBlend: number;
  landingDip: number;
  drillExtend: number;
  cableBlend: number;
  buildBlend: number;
  isMining: boolean;
}

export interface OptimusKinematicsOutput {
  left: ArmPose;
  right: ArmPose;
}

/**
 * Pure humanoid arm kinematics for the first-person Tesla Optimus robot:
 * - At rest, both arms hang relaxed & angled downward at the sides (never rigidly stretched forward).
 * - While walking/sprinting, shoulders swing in opposite-phase pendulum arcs with natural cross-body yaw
 *   and dynamic elbow flexion (elbows bend on the forward swing and extend slightly on the backswing).
 * - Contextual actions (drilling, cable wiring, building, 1/6 g airborne balance) blend smoothly.
 */
export function computeOptimusArmKinematics(input: OptimusKinematicsInput): OptimusKinematicsOutput {
  const {
    walkPhase,
    idleTime,
    moveBlend,
    sprintBlend,
    airBlend,
    landingDip,
    drillExtend,
    cableBlend,
    buildBlend,
    isMining,
  } = input;

  // Natural humanoid pendulum swing cycle
  const swingSin = Math.sin(walkPhase);
  const strideBob = Math.abs(Math.cos(walkPhase)) * moveBlend * (0.014 + sprintBlend * 0.014);
  const idleBreath = Math.sin(idleTime * 1.55);
  const idleMicro = Math.cos(idleTime * 0.92);

  // Left arm swings freely across a generous natural arc; damp slightly when holding cable spool
  const leftFreeFactor = 1 - cableBlend * 0.65 - buildBlend * 0.45;
  const leftSwingAmp = moveBlend * (0.42 + sprintBlend * 0.28) * leftFreeFactor;
  const leftForward = Math.max(0, swingSin);
  const leftBack = Math.max(0, -swingSin);

  // Base idle pose: relaxed downward hang (positive rotX pitches +Z arm downward)
  const leftIdleShoulderX = 0.56 + idleBreath * 0.018;
  const leftIdleElbowX = -0.34 - idleBreath * 0.012;

  // Blend toward raised utility poses for cable wiring / building
  const leftToolLift = cableBlend * 0.62 + buildBlend * 0.34;
  const leftShoulderRotX =
    leftIdleShoulderX -
    swingSin * leftSwingAmp -
    leftToolLift -
    airBlend * 0.22 -
    drillExtend * 0.14 +
    landingDip * 0.18;

  const leftShoulderRotY =
    0.16 +
    swingSin * moveBlend * (0.14 + sprintBlend * 0.08) * leftFreeFactor +
    cableBlend * 0.18 +
    buildBlend * 0.1 -
    airBlend * 0.08;

  const leftShoulderRotZ =
    0.11 +
    swingSin * moveBlend * 0.09 * leftFreeFactor +
    idleMicro * 0.012 +
    airBlend * 0.1;

  // Elbow bends naturally on forward swing and relaxes slightly on backswing
  const leftElbowRotX =
    leftIdleElbowX -
    leftForward * moveBlend * (0.28 + sprintBlend * 0.26) * leftFreeFactor +
    leftBack * moveBlend * 0.14 * leftFreeFactor -
    sprintBlend * moveBlend * 0.18 * leftFreeFactor -
    cableBlend * 0.14 -
    airBlend * 0.12;

  const leftPosX = -0.35 + cableBlend * 0.06 + buildBlend * 0.03 - airBlend * 0.03;
  const leftPosY =
    -0.34 -
    strideBob -
    landingDip * 0.045 +
    idleBreath * 0.005 +
    airBlend * 0.055 +
    cableBlend * 0.09 +
    buildBlend * 0.045 +
    leftForward * moveBlend * 0.035 * leftFreeFactor;
  const leftPosZ =
    0.11 +
    swingSin * moveBlend * (0.095 + sprintBlend * 0.045) * leftFreeFactor +
    cableBlend * 0.09 +
    buildBlend * 0.05;

  // Right arm (carries rotary core drill at relaxed low-ready; swings in counter-phase to left arm)
  const rightFreeFactor = 1 - drillExtend;
  const rightSwingSin = -swingSin;
  const rightForward = Math.max(0, rightSwingSin);
  const rightBack = Math.max(0, -rightSwingSin);
  const rightSwingAmp = moveBlend * (0.34 + sprintBlend * 0.24) * rightFreeFactor;

  const vibX = isMining ? Math.sin(idleTime * 78) * 0.006 : 0;
  const vibY = isMining ? Math.cos(idleTime * 64) * 0.005 : 0;
  const vibZ = isMining ? Math.sin(idleTime * 52) * 0.011 : 0;

  const rightIdleShoulderX = 0.44 - idleBreath * 0.015;
  const rightIdleElbowX = -0.26 + idleBreath * 0.01;

  // When drilling, smoothly raise right arm into active forward boring alignment
  const rightActiveShoulderX = -0.02;
  const rightActiveElbowX = -0.04;

  const rightBaseShoulderX =
    rightIdleShoulderX * rightFreeFactor + rightActiveShoulderX * drillExtend;
  const rightBaseElbowX = rightIdleElbowX * rightFreeFactor + rightActiveElbowX * drillExtend;

  const rightShoulderRotX =
    rightBaseShoulderX -
    rightSwingSin * rightSwingAmp +
    (cableBlend * 0.14 + buildBlend * 0.12) * rightFreeFactor -
    airBlend * 0.18 * rightFreeFactor +
    landingDip * 0.15 * rightFreeFactor;

  const rightShoulderRotY =
    -0.17 -
    rightSwingSin * moveBlend * (0.11 + sprintBlend * 0.06) * rightFreeFactor -
    drillExtend * 0.11 +
    airBlend * 0.07 * rightFreeFactor;

  const rightShoulderRotZ =
    -0.09 -
    rightSwingSin * moveBlend * 0.07 * rightFreeFactor -
    idleMicro * 0.01 +
    drillExtend * 0.06 -
    airBlend * 0.08 * rightFreeFactor;

  const rightElbowRotX =
    rightBaseElbowX -
    rightForward * moveBlend * (0.22 + sprintBlend * 0.22) * rightFreeFactor +
    rightBack * moveBlend * 0.11 * rightFreeFactor -
    sprintBlend * moveBlend * 0.14 * rightFreeFactor -
    airBlend * 0.08 * rightFreeFactor;

  const rightPosX = 0.36 - drillExtend * 0.12 + airBlend * 0.025 * rightFreeFactor + vibX;
  const rightPosY =
    -0.33 -
    strideBob * (1 - drillExtend * 0.75) -
    landingDip * 0.04 * rightFreeFactor -
    idleBreath * 0.004 +
    airBlend * 0.045 * rightFreeFactor +
    drillExtend * 0.1 +
    rightForward * moveBlend * 0.028 * rightFreeFactor +
    vibY;
  const rightPosZ =
    0.12 +
    rightSwingSin * moveBlend * (0.08 + sprintBlend * 0.04) * rightFreeFactor +
    drillExtend * 0.17 +
    vibZ;

  return {
    left: {
      posX: leftPosX,
      posY: leftPosY,
      posZ: leftPosZ,
      shoulderRotX: leftShoulderRotX,
      shoulderRotY: leftShoulderRotY,
      shoulderRotZ: leftShoulderRotZ,
      elbowRotX: leftElbowRotX,
    },
    right: {
      posX: rightPosX,
      posY: rightPosY,
      posZ: rightPosZ,
      shoulderRotX: rightShoulderRotX,
      shoulderRotY: rightShoulderRotY,
      shoulderRotZ: rightShoulderRotZ,
      elbowRotX: rightElbowRotX,
    },
  };
}

interface ArticulatedArmNodes {
  shoulderPivot: TransformNode;
  elbowPivot: TransformNode;
}

/**
 * First-Person (POV) articulated Tesla Optimus-inspired robot arms with shoulder + elbow
 * pivots and a physical rotary core drill mounted in the right hand.
 * Rendered in renderingGroupId = 1 (with depth clear) so arms and drill never clip into rocks.
 */
export class OptimusRig {
  private readonly root: TransformNode;
  private readonly leftArm: ArticulatedArmNodes;
  private readonly rightArm: ArticulatedArmNodes;
  private readonly drillHeadPivot: TransformNode;
  private readonly drillBitSpinNode: TransformNode;
  private readonly cableToolIndicator: Mesh;

  private readonly meshes: Mesh[] = [];
  private readonly materials: Array<PBRMaterial | StandardMaterial> = [];
  private readonly statusLedMat: StandardMaterial;
  private readonly drillLedMat: StandardMaterial;

  private walkPhase = 0;
  private idleTime = 0;
  private moveBlend = 0;
  private sprintBlend = 0;
  private airBlend = 0;
  private landingDip = 0;
  private wasGrounded = true;
  private drillExtend = 0;
  private cableBlend = 0;
  private buildBlend = 0;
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

    // Helper to build an articulated Optimus arm with separate shoulder and elbow pivots
    const buildOptimusArm = (side: -1 | 1, namePrefix: string): ArticulatedArmNodes => {
      const shoulderPivot = new TransformNode(`${namePrefix}_shoulderPivot`, scene);
      shoulderPivot.parent = this.root;

      // Upper arm extending from shoulder forward/downward to the elbow joint
      const upperInner = MeshBuilder.CreateCylinder(
        `${namePrefix}_upperInner`,
        { diameter: 0.08, height: 0.26, tessellation: 12 },
        scene,
      );
      upperInner.position.set(side * 0.015, -0.025, 0.05);
      upperInner.rotation.x = Math.PI * 0.44;
      upperInner.rotation.z = side * 0.08;
      attach(upperInner, shoulderPivot, carbonBlackMat);

      const upperShell = MeshBuilder.CreateBox(
        `${namePrefix}_upperShell`,
        { width: 0.092, height: 0.066, depth: 0.21 },
        scene,
      );
      upperShell.position.set(side * 0.022, 0.002, 0.055);
      upperShell.rotation.x = -0.14;
      upperShell.rotation.y = side * -0.08;
      attach(upperShell, shoulderPivot, shellWhiteMat);

      // Articulated elbow pivot (forearm + hand bend cleanly here!)
      const elbowPivot = new TransformNode(`${namePrefix}_elbowPivot`, scene);
      elbowPivot.parent = shoulderPivot;
      elbowPivot.position.set(0, -0.032, 0.16);

      const elbow = MeshBuilder.CreateSphere(
        `${namePrefix}_elbow`,
        { diameter: 0.092, segments: 12 },
        scene,
      );
      elbow.position.set(0, 0, 0);
      attach(elbow, elbowPivot, carbonBlackMat);

      const elbowRing = MeshBuilder.CreateTorus(
        `${namePrefix}_elbowRing`,
        { diameter: 0.094, thickness: 0.014, tessellation: 16 },
        scene,
      );
      elbowRing.position.set(0, 0, 0);
      elbowRing.rotation.z = Math.PI * 0.5;
      attach(elbowRing, elbowPivot, jointMetalMat);

      // Sculpted Optimus forearm: matte black structural core + pearl-white outer fairing
      const forearmCore = MeshBuilder.CreateCylinder(
        `${namePrefix}_forearmCore`,
        { diameterTop: 0.064, diameterBottom: 0.082, height: 0.28, tessellation: 12 },
        scene,
      );
      forearmCore.position.set(0, -0.004, 0.14);
      forearmCore.rotation.x = Math.PI * 0.5;
      attach(forearmCore, elbowPivot, carbonBlackMat);

      const forearmShell = MeshBuilder.CreateBox(
        `${namePrefix}_forearmShell`,
        { width: 0.088, height: 0.066, depth: 0.24 },
        scene,
      );
      forearmShell.position.set(side * 0.008, 0.018, 0.145);
      attach(forearmShell, elbowPivot, shellWhiteMat);

      // Wrist telemetry LED strip (shows live battery status right on Optimus's wrist)
      const wristLed = MeshBuilder.CreateBox(
        `${namePrefix}_wristLed`,
        { width: 0.048, height: 0.009, depth: 0.055 },
        scene,
      );
      wristLed.position.set(side * 0.006, 0.054, 0.22);
      attach(wristLed, elbowPivot, this.statusLedMat);

      // Articulated wrist actuator
      const wrist = MeshBuilder.CreateCylinder(
        `${namePrefix}_wrist`,
        { diameter: 0.054, height: 0.04, tessellation: 10 },
        scene,
      );
      wrist.position.set(0, 0.006, 0.285);
      wrist.rotation.x = Math.PI * 0.5;
      attach(wrist, elbowPivot, jointMetalMat);

      // Robotic Palm + dorsal white armor plate
      const palm = MeshBuilder.CreateBox(
        `${namePrefix}_palm`,
        { width: 0.078, height: 0.036, depth: 0.095 },
        scene,
      );
      palm.position.set(0, 0.01, 0.345);
      attach(palm, elbowPivot, carbonBlackMat);

      const handPlate = MeshBuilder.CreateBox(
        `${namePrefix}_handPlate`,
        { width: 0.072, height: 0.016, depth: 0.078 },
        scene,
      );
      handPlate.position.set(0, 0.03, 0.345);
      attach(handPlate, elbowPivot, shellWhiteMat);

      // 4 Articulated mechanical fingers + opposable thumb
      for (let f = 0; f < 4; f++) {
        const fx = (f - 1.5) * 0.019;
        const finger = MeshBuilder.CreateBox(
          `${namePrefix}_finger_${f}`,
          { width: 0.013, height: 0.015, depth: 0.064 },
          scene,
        );
        finger.position.set(fx, 0, 0.415);
        finger.rotation.x = 0.28;
        attach(finger, elbowPivot, carbonBlackMat);
      }
      const thumb = MeshBuilder.CreateBox(
        `${namePrefix}_thumb`,
        { width: 0.015, height: 0.016, depth: 0.052 },
        scene,
      );
      thumb.position.set(-side * 0.045, -0.002, 0.365);
      thumb.rotation.y = side * 0.48;
      thumb.rotation.x = 0.18;
      attach(thumb, elbowPivot, carbonBlackMat);

      return { shoulderPivot, elbowPivot };
    };

    // 1. Left Optimus Arm (natural balance & cable-clamp utility hand)
    this.leftArm = buildOptimusArm(-1, 'optimusLeftArm');

    // Subtle glowing cable-connector spool held in left hand only while wiring cables
    this.cableToolIndicator = MeshBuilder.CreateTorus(
      'optimusCableSpool',
      { diameter: 0.095, thickness: 0.018, tessellation: 16 },
      scene,
    );
    this.cableToolIndicator.position.set(0.01, 0.044, 0.39);
    this.cableToolIndicator.rotation.x = Math.PI * 0.35;
    attach(this.cableToolIndicator, this.leftArm.elbowPivot, this.drillLedMat);
    this.cableToolIndicator.isVisible = false;

    // 2. Right Optimus Arm + Physical Lunar Rotary Core Drill (Bohrer)
    this.rightArm = buildOptimusArm(1, 'optimusRightArm');

    this.drillHeadPivot = new TransformNode('optimusDrillPivot', scene);
    this.drillHeadPivot.parent = this.rightArm.elbowPivot;
    this.drillHeadPivot.position.set(-0.01, 0.022, 0.38);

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

    // Apply initial relaxed idle pose
    this.applyPose(
      computeOptimusArmKinematics({
        walkPhase: 0,
        idleTime: 0,
        moveBlend: 0,
        sprintBlend: 0,
        airBlend: 0,
        landingDip: 0,
        drillExtend: 0,
        cableBlend: 0,
        buildBlend: 0,
        isMining: false,
      }),
    );
  }

  private applyPose(pose: OptimusKinematicsOutput): void {
    this.leftArm.shoulderPivot.position.set(pose.left.posX, pose.left.posY, pose.left.posZ);
    this.leftArm.shoulderPivot.rotation.set(
      pose.left.shoulderRotX,
      pose.left.shoulderRotY,
      pose.left.shoulderRotZ,
    );
    this.leftArm.elbowPivot.rotation.x = pose.left.elbowRotX;

    this.rightArm.shoulderPivot.position.set(pose.right.posX, pose.right.posY, pose.right.posZ);
    this.rightArm.shoulderPivot.rotation.set(
      pose.right.shoulderRotX,
      pose.right.shoulderRotY,
      pose.right.shoulderRotZ,
    );
    this.rightArm.elbowPivot.rotation.x = pose.right.elbowRotX;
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

    // Smoothly blend gait, sprint, airborne, landing impulse, and tool poses
    const smooth = (current: number, target: number, rate: number) =>
      current + (target - current) * (1 - Math.exp(-rate * dt));

    const moving = state.grounded && state.speed > 0.25;
    const targetMoveBlend = moving ? Math.min(1, state.speed / 4.2) : 0;
    const targetSprintBlend = moving && state.sprinting ? 1 : 0;

    this.moveBlend = smooth(this.moveBlend, targetMoveBlend, moving ? 9.5 : 6.5);
    this.sprintBlend = smooth(this.sprintBlend, targetSprintBlend, 7.5);
    this.airBlend = smooth(this.airBlend, state.grounded ? 0 : 1, 7.0);
    this.drillExtend = smooth(this.drillExtend, state.isMining ? 1 : 0, 12.0);
    this.cableBlend = smooth(this.cableBlend, state.cableMode ? 1 : 0, 9.0);
    this.buildBlend = smooth(this.buildBlend, state.buildMode && !state.cableMode ? 1 : 0, 8.5);

    // Subtle touchdown impulse when landing from a 1/6 g hop
    if (state.grounded && !this.wasGrounded) {
      this.landingDip = 1.0;
    }
    this.wasGrounded = state.grounded;
    this.landingDip = smooth(this.landingDip, 0, 9.0);

    // Advance walk phase proportionally to actual speed so stride cadence feels grounded
    if (this.moveBlend > 0.02) {
      const cadence = 4.6 + this.moveBlend * 1.4 + this.sprintBlend * 2.8;
      this.walkPhase += dt * cadence;
    }

    if (state.isMining) {
      this.drillSpinAngle += dt * 44;
      this.drillLedMat.emissiveColor.set(1.0, 0.72, 0.18);
    } else {
      this.drillSpinAngle += dt * 0.4;
      this.drillLedMat.emissiveColor.set(0.24, 0.85, 1.0);
    }
    this.drillBitSpinNode.rotation.z = this.drillSpinAngle;

    const pose = computeOptimusArmKinematics({
      walkPhase: this.walkPhase,
      idleTime: this.idleTime,
      moveBlend: this.moveBlend,
      sprintBlend: this.sprintBlend,
      airBlend: this.airBlend,
      landingDip: this.landingDip,
      drillExtend: this.drillExtend,
      cableBlend: this.cableBlend,
      buildBlend: this.buildBlend,
      isMining: state.isMining,
    });

    this.applyPose(pose);

    this.cableToolIndicator.isVisible = state.visible && state.cableMode;
    if (state.cableMode) {
      this.cableToolIndicator.rotation.z = this.idleTime * 2.2;
    }
  }

  public dispose(): void {
    for (const m of this.meshes) m.dispose();
    for (const mat of this.materials) mat.dispose();
    this.drillBitSpinNode.dispose();
    this.drillHeadPivot.dispose();
    this.leftArm.elbowPivot.dispose();
    this.leftArm.shoulderPivot.dispose();
    this.rightArm.elbowPivot.dispose();
    this.rightArm.shoulderPivot.dispose();
    this.root.dispose();
  }
}
