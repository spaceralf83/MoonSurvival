import type { Scene } from '@babylonjs/core/scene';
import { UniversalCamera } from '@babylonjs/core/Cameras/universalCamera';
import { SpotLight } from '@babylonjs/core/Lights/spotLight';
import type { ShadowGenerator } from '@babylonjs/core/Lights/Shadows/shadowGenerator';
import type { CascadedShadowGenerator } from '@babylonjs/core/Lights/Shadows/cascadedShadowGenerator';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { PhysicsAggregate } from '@babylonjs/core/Physics/v2/physicsAggregate';
import { PhysicsShapeType } from '@babylonjs/core/Physics/v2/IPhysicsEnginePlugin';

import type { InputFrame } from '../input/InputManager';
import { DEFAULT_WORLD_SEED, sampleLunarHeight } from '../terrain/lunarHeightmap';

export const DEFAULT_ROVER_SPAWN = {
  x: -12.5,
  z: -3.5,
  yaw: 0.55,
} as const;

export const ROVER_BOARD_RANGE_M = 6.2;

const CHASSIS_WIDTH = 1.95;
const CHASSIS_HEIGHT = 0.9;
const CHASSIS_LENGTH = 2.95;
const WHEEL_RADIUS = 0.44;
const CLEARANCE_Y = CHASSIS_HEIGHT * 0.5 + 0.24;

const MAX_SPEED_NORMAL = 12.5; // ~45 km/h
const MAX_SPEED_BOOST = 16.5; // ~59 km/h
const MAX_REVERSE_SPEED = 5.5;
const LIMP_SPEED = 2.8;

export interface RoverTelemetry {
  x: number;
  y: number;
  z: number;
  speedMs: number;
  speedKmh: number;
  headingDeg: number;
  battery: number;
  headlightsOn: boolean;
  charging: boolean;
  occupied: boolean;
}

export interface SavedRoverState {
  x: number;
  y: number;
  z: number;
  yaw: number;
  battery: number;
  headlightsOn: boolean;
}

/**
 * Semi-realistic 4x4 Lunar Rover powered by Havok Physics V2 under 1/6 g lunar gravity.
 * Features articulated steering wheels, terrain-slope suspension alignment, dual LED headlights
 * for pitch-black craters & lunar nights, solar/base battery recharging, and a smooth chase camera.
 */
export class LunarRoverController {
  public readonly camera: UniversalCamera;
  private readonly seed: number;
  private readonly colliderMesh: Mesh;
  private readonly aggregate: PhysicsAggregate;
  private readonly visualRoot: TransformNode;
  private readonly headlight: SpotLight;
  private readonly headlightLensMat: StandardMaterial;
  private readonly statusMat: StandardMaterial;
  private readonly wheelSpinNodes: TransformNode[] = [];
  private readonly frontSteerPivots: TransformNode[] = [];
  private readonly visualMeshes: Mesh[] = [];
  private readonly velTmp = new Vector3();

  private yaw: number = DEFAULT_ROVER_SPAWN.yaw;
  private currentSpeed = 0;
  private steerAngle = 0;
  private wheelSpin = 0;
  private slopePitch = 0;
  private slopeRoll = 0;
  private camOrbitYaw = 0;
  private camOrbitPitch = 0.24;

  private battery = 100;
  private headlightsOn = true;
  private charging = false;
  private occupied = false;

  constructor(
    scene: Scene,
    shadowGen: ShadowGenerator | CascadedShadowGenerator | null,
    seed: number = DEFAULT_WORLD_SEED,
    initialSpawn?: { x: number; z: number; yaw: number },
  ) {
    this.seed = seed;
    const spawn = initialSpawn ?? DEFAULT_ROVER_SPAWN;
    this.yaw = spawn.yaw;

    const spawnGroundY = sampleLunarHeight(spawn.x, spawn.z, seed);
    const spawnY = spawnGroundY + CLEARANCE_Y + 0.12;

    // 1. Dynamic Havok box collider (upright-locked; visualRoot handles realistic terrain pitch/roll)
    this.colliderMesh = MeshBuilder.CreateBox(
      'lunarRoverCollider',
      { width: CHASSIS_WIDTH, height: CHASSIS_HEIGHT, depth: CHASSIS_LENGTH },
      scene,
    );
    this.colliderMesh.position.set(spawn.x, spawnY, spawn.z);
    this.colliderMesh.isVisible = false;
    this.colliderMesh.isPickable = false;

    this.aggregate = new PhysicsAggregate(
      this.colliderMesh,
      PhysicsShapeType.BOX,
      { mass: 420, friction: 0.14, restitution: 0.04 },
      scene,
    );
    this.aggregate.body.setMassProperties({ inertia: Vector3.Zero() });
    this.aggregate.body.setAngularDamping(100);
    this.aggregate.body.setLinearDamping(0.18);
    this.aggregate.body.disablePreStep = false;

    // 2. Detailed Semi-Realistic PBR Rover Visual Hierarchy
    this.visualRoot = new TransformNode('lunarRoverVisual', scene);
    this.visualRoot.position.copyFrom(this.colliderMesh.position);
    this.visualRoot.rotation.set(0, this.yaw, 0);

    const titaniumMat = new PBRMaterial('roverTitaniumMat', scene);
    titaniumMat.albedoColor = new Color3(0.24, 0.27, 0.32);
    titaniumMat.metallic = 0.72;
    titaniumMat.roughness = 0.38;

    const hullWhiteMat = new PBRMaterial('roverHullWhiteMat', scene);
    hullWhiteMat.albedoColor = new Color3(0.84, 0.86, 0.9);
    hullWhiteMat.metallic = 0.22;
    hullWhiteMat.roughness = 0.44;

    const goldFoilMat = new PBRMaterial('roverGoldFoilMat', scene);
    goldFoilMat.albedoColor = new Color3(0.88, 0.65, 0.18);
    goldFoilMat.metallic = 0.85;
    goldFoilMat.roughness = 0.28;

    const solarMat = new PBRMaterial('roverSolarDeckMat', scene);
    solarMat.albedoColor = new Color3(0.06, 0.13, 0.28);
    solarMat.metallic = 0.62;
    solarMat.roughness = 0.18;

    const wheelMat = new PBRMaterial('roverWheelMat', scene);
    wheelMat.albedoColor = new Color3(0.16, 0.17, 0.19);
    wheelMat.metallic = 0.45;
    wheelMat.roughness = 0.68;

    this.headlightLensMat = new StandardMaterial('roverHeadlightLensMat', scene);
    this.headlightLensMat.emissiveColor = new Color3(0.95, 0.98, 1.0);
    this.headlightLensMat.disableLighting = true;

    this.statusMat = new StandardMaterial('roverStatusMat', scene);
    this.statusMat.emissiveColor = new Color3(0.18, 0.82, 0.98);
    this.statusMat.disableLighting = true;

    const addPart = (mesh: Mesh, mat: PBRMaterial | StandardMaterial, parent: TransformNode = this.visualRoot) => {
      mesh.material = mat;
      mesh.parent = parent;
      mesh.receiveShadows = true;
      mesh.isPickable = false;
      this.visualMeshes.push(mesh);
      return mesh;
    };

    // Lower titanium frame deck
    const lowerDeck = addPart(
      MeshBuilder.CreateBox('roverLowerDeck', { width: 1.48, height: 0.26, depth: 2.65 }, scene),
      titaniumMat,
    );
    lowerDeck.position.set(0, -0.14, 0);

    // Front sloping nose hood
    const frontHood = addPart(
      MeshBuilder.CreateBox('roverFrontHood', { width: 1.36, height: 0.34, depth: 0.85 }, scene),
      hullWhiteMat,
    );
    frontHood.position.set(0, 0.1, 0.92);
    frontHood.rotation.x = 0.14;

    // Rear MLI gold-foil battery & RTG bay
    const batteryBay = addPart(
      MeshBuilder.CreateBox('roverBatteryBay', { width: 1.34, height: 0.46, depth: 0.96 }, scene),
      goldFoilMat,
    );
    batteryBay.position.set(0, 0.18, -0.78);

    // Inclined rear solar trickle-charge panel deck
    const solarDeck = addPart(
      MeshBuilder.CreateBox('roverSolarDeck', { width: 1.42, height: 0.06, depth: 0.92 }, scene),
      solarMat,
    );
    solarDeck.position.set(0, 0.46, -0.82);
    solarDeck.rotation.x = -0.1;

    // Cockpit console & roll-cage frame
    const seatBack = addPart(
      MeshBuilder.CreateBox('roverSeat', { width: 1.02, height: 0.52, depth: 0.14 }, scene),
      titaniumMat,
    );
    seatBack.position.set(0, 0.28, -0.24);
    seatBack.rotation.x = -0.16;

    const dash = addPart(
      MeshBuilder.CreateBox('roverDash', { width: 1.12, height: 0.22, depth: 0.28 }, scene),
      titaniumMat,
    );
    dash.position.set(0, 0.28, 0.44);

    const dashScreen = addPart(
      MeshBuilder.CreateBox('roverDashScreen', { width: 0.58, height: 0.08, depth: 0.04 }, scene),
      this.statusMat,
    );
    dashScreen.position.set(0, 0.36, 0.32);

    // Roll cage bars
    for (const sx of [-0.62, 0.62]) {
      const rearPillar = addPart(
        MeshBuilder.CreateCylinder(`roverRearPillar_${sx}`, { diameter: 0.065, height: 0.92, tessellation: 8 }, scene),
        titaniumMat,
      );
      rearPillar.position.set(sx, 0.48, -0.26);

      const frontPillar = addPart(
        MeshBuilder.CreateCylinder(`roverFrontPillar_${sx}`, { diameter: 0.06, height: 0.86, tessellation: 8 }, scene),
        titaniumMat,
      );
      frontPillar.position.set(sx, 0.44, 0.46);
      frontPillar.rotation.x = -0.28;

      const topRail = addPart(
        MeshBuilder.CreateBox(`roverTopRail_${sx}`, { width: 0.06, height: 0.06, depth: 0.96 }, scene),
        titaniumMat,
      );
      topRail.position.set(sx, 0.88, 0.08);
    }

    const roofBar = addPart(
      MeshBuilder.CreateBox('roverRoofBar', { width: 1.32, height: 0.07, depth: 0.16 }, scene),
      hullWhiteMat,
    );
    roofBar.position.set(0, 0.9, -0.22);

    // High-gain communications dish mast at rear corner
    const commMast = addPart(
      MeshBuilder.CreateCylinder('roverCommMast', { diameter: 0.05, height: 0.78, tessellation: 8 }, scene),
      titaniumMat,
    );
    commMast.position.set(0.54, 0.78, -1.14);

    const commDish = addPart(
      MeshBuilder.CreateCylinder('roverCommDish', { diameterTop: 0.44, diameterBottom: 0.08, height: 0.14, tessellation: 14 }, scene),
      goldFoilMat,
    );
    commDish.position.set(0.54, 1.16, -1.14);
    commDish.rotation.x = 0.55;

    // Dual front LED headlight lenses
    for (const sx of [-0.46, 0.46]) {
      const lamp = addPart(
        MeshBuilder.CreateBox(`roverLampLens_${sx}`, { width: 0.24, height: 0.12, depth: 0.08 }, scene),
        this.headlightLensMat,
      );
      lamp.position.set(sx, 0.14, 1.36);
    }

    // 4 Articulated Lunar Wire-Mesh Wheels
    const wheelCoords: Array<{ x: number; z: number; front: boolean; id: string }> = [
      { x: -0.94, z: 0.96, front: true, id: 'fl' },
      { x: 0.94, z: 0.96, front: true, id: 'fr' },
      { x: -0.94, z: -0.96, front: false, id: 'rl' },
      { x: 0.94, z: -0.96, front: false, id: 'rr' },
    ];

    for (const wc of wheelCoords) {
      const steerPivot = new TransformNode(`roverSteer_${wc.id}`, scene);
      steerPivot.parent = this.visualRoot;
      steerPivot.position.set(wc.x, -0.24, wc.z);
      if (wc.front) {
        this.frontSteerPivots.push(steerPivot);
      }

      const spinNode = new TransformNode(`roverWheelSpin_${wc.id}`, scene);
      spinNode.parent = steerPivot;
      this.wheelSpinNodes.push(spinNode);

      const tire = addPart(
        MeshBuilder.CreateCylinder(
          `roverTire_${wc.id}`,
          { diameter: WHEEL_RADIUS * 2, height: 0.34, tessellation: 18 },
          scene,
        ),
        wheelMat,
        spinNode,
      );
      tire.rotation.z = Math.PI / 2;

      const hub = addPart(
        MeshBuilder.CreateCylinder(
          `roverHub_${wc.id}`,
          { diameter: WHEEL_RADIUS * 0.95, height: 0.37, tessellation: 12 },
          scene,
        ),
        goldFoilMat,
        spinNode,
      );
      hub.rotation.z = Math.PI / 2;

      // Suspension wishbone strut connecting chassis to wheel hub
      const strut = addPart(
        MeshBuilder.CreateBox(`roverStrut_${wc.id}`, { width: 0.42, height: 0.08, depth: 0.12 }, scene),
        titaniumMat,
      );
      strut.position.set(wc.x * 0.62, -0.18, wc.z);
    }

    // 3. Forward LED SpotLight for lunar night driving & dark crater exploration
    this.headlight = new SpotLight(
      'roverHeadlight',
      new Vector3(0, 0.25, 1.45),
      new Vector3(0, -0.14, 1).normalize(),
      Math.PI * 0.46,
      10,
      scene,
    );
    this.headlight.intensity = 135;
    this.headlight.range = 68;
    this.headlight.diffuse = new Color3(0.94, 0.98, 1.0);
    this.headlight.specular = new Color3(0.92, 0.96, 1.0);
    this.headlight.parent = this.visualRoot;
    this.headlight.setEnabled(this.headlightsOn);

    // 4. Third-Person Chase Camera
    this.camera = new UniversalCamera(
      'roverChaseCamera',
      new Vector3(DEFAULT_ROVER_SPAWN.x, spawnY + 3.2, DEFAULT_ROVER_SPAWN.z - 6.5),
      scene,
    );
    this.camera.minZ = 0.15;
    this.camera.maxZ = 560;
    this.camera.fov = 1.08;

    this.setShadowGenerator(shadowGen);
    this.syncVisualPose(1.0);
  }

  public setShadowGenerator(shadowGen: ShadowGenerator | CascadedShadowGenerator | null): void {
    if (!shadowGen) return;
    for (const mesh of this.visualMeshes) {
      shadowGen.addShadowCaster(mesh, true);
    }
  }

  public getPosition(): Vector3 {
    return this.colliderMesh.position;
  }

  public isOccupied(): boolean {
    return this.occupied;
  }

  public isNearPosition(x: number, z: number): boolean {
    const pos = this.colliderMesh.position;
    return Math.hypot(pos.x - x, pos.z - z) <= ROVER_BOARD_RANGE_M;
  }

  public setOccupied(occupied: boolean): void {
    this.occupied = occupied;
    if (occupied) {
      this.camOrbitYaw = 0;
      this.camOrbitPitch = 0.24;
      this.updateChaseCamera(1.0);
    }
  }

  public toggleHeadlights(): void {
    if (!this.headlightsOn && this.battery <= 0.5) {
      this.setHeadlightsEnabled(false);
      return;
    }
    this.setHeadlightsEnabled(!this.headlightsOn);
  }

  public setHeadlightsEnabled(enabled: boolean): void {
    this.headlightsOn = enabled;
    this.headlight.setEnabled(enabled);
    this.headlightLensMat.emissiveColor = enabled
      ? new Color3(0.95, 0.98, 1.0)
      : new Color3(0.18, 0.2, 0.24);
  }

  /** Computes a safe dismount position to the left side of the Rover on the lunar surface. */
  public getExitPosition(): { x: number; y: number; z: number; yaw: number } {
    const pos = this.colliderMesh.position;
    const leftX = -Math.cos(this.yaw);
    const leftZ = Math.sin(this.yaw);
    const exitX = pos.x + leftX * 2.55;
    const exitZ = pos.z + leftZ * 2.55;
    const exitY = sampleLunarHeight(exitX, exitZ, this.seed) + 1.1;
    return { x: exitX, y: exitY, z: exitZ, yaw: this.yaw };
  }

  public update(
    input: InputFrame | null,
    dtSec: number,
    sunlightFactor: number,
    nearBasePower: boolean,
  ): void {
    const dt = Math.min(Math.max(dtSec, 0.001), 0.1);
    const pos = this.colliderMesh.position;

    // 1. Battery charging (Lander / Powered Base fast charge OR integrated Rover solar deck)
    const solarChargeRate = 1.65 * Math.max(0, Math.min(1, sunlightFactor));
    const baseChargeRate = nearBasePower ? 14.0 : 0;
    const chargeRate = baseChargeRate + solarChargeRate;
    let drainRate = this.headlightsOn ? 0.12 : 0;

    if (this.occupied && input) {
      if (input.toggleLampJustPressed) {
        this.toggleHeadlights();
      }

      // Free-look chase camera orbit with gentle auto-recentering when driving forward
      this.camOrbitYaw += input.lookYaw;
      this.camOrbitPitch = Math.max(-0.15, Math.min(0.85, this.camOrbitPitch + input.lookPitch));
      if (Math.abs(input.lookYaw) < 0.0005 && Math.abs(this.currentSpeed) > 1.2) {
        this.camOrbitYaw *= Math.max(0, 1 - 1.8 * dt);
      }

      const maxForward =
        this.battery <= 0.5 ? LIMP_SPEED : input.sprint ? MAX_SPEED_BOOST : MAX_SPEED_NORMAL;
      const throttle = input.moveZ;
      const braking = input.jumpHeld;

      if (braking) {
        const brakeDecel = 14.0 * dt;
        if (Math.abs(this.currentSpeed) <= brakeDecel) {
          this.currentSpeed = 0;
        } else {
          this.currentSpeed -= Math.sign(this.currentSpeed) * brakeDecel;
        }
      } else if (Math.abs(throttle) > 0.04) {
        const targetSpeed = throttle > 0 ? throttle * maxForward : throttle * MAX_REVERSE_SPEED;
        const accelRate = throttle > 0 ? (input.sprint ? 10.5 : 7.8) : 7.0;
        this.currentSpeed += (targetSpeed - this.currentSpeed) * Math.min(1, accelRate * dt);
        drainRate += Math.abs(throttle) * (input.sprint ? 0.85 : 0.48);
      } else {
        // Natural regolith rolling resistance
        const drag = Math.min(1, 2.2 * dt);
        this.currentSpeed *= 1 - drag;
        if (Math.abs(this.currentSpeed) < 0.05) this.currentSpeed = 0;
      }

      // Steering (smooth wheel turn + speed-scaled yaw rotation)
      const targetSteer = input.moveX * 0.48;
      this.steerAngle += (targetSteer - this.steerAngle) * Math.min(1, 9.5 * dt);

      if (Math.abs(input.moveX) > 0.04) {
        const dirSign = this.currentSpeed < -0.25 ? -1 : 1;
        const speedFactor = Math.min(1, 0.35 + Math.abs(this.currentSpeed) / 7.5);
        this.yaw += input.moveX * 1.68 * speedFactor * dirSign * dt;
      }
    } else {
      // Parked: smoothly coast to a halt and straighten front wheels
      this.currentSpeed *= Math.max(0, 1 - 4.5 * dt);
      if (Math.abs(this.currentSpeed) < 0.04) this.currentSpeed = 0;
      this.steerAngle *= Math.max(0, 1 - 6.0 * dt);
    }

    // Update battery state
    const netBatteryDelta = (chargeRate - drainRate) * dt;
    this.battery = Math.max(0, Math.min(100, this.battery + netBatteryDelta));
    this.charging = chargeRate > drainRate + 0.05 && this.battery < 99.9;
    if (this.battery <= 0.1 && this.headlightsOn) {
      this.setHeadlightsEnabled(false);
    }

    // Status dash light reflects power state
    this.statusMat.emissiveColor =
      this.battery < 18
        ? new Color3(0.95, 0.28, 0.22)
        : this.charging
          ? new Color3(0.24, 0.92, 0.56)
          : new Color3(0.18, 0.82, 0.98);

    // 2. Apply horizontal velocity via Havok body while preserving lunar gravity & terrain floor safety
    const sinYaw = Math.sin(this.yaw);
    const cosYaw = Math.cos(this.yaw);
    this.aggregate.body.getLinearVelocityToRef(this.velTmp);

    const groundY = sampleLunarHeight(pos.x, pos.z, this.seed);
    const minCenterY = groundY + CLEARANCE_Y;

    const targetVx = sinYaw * this.currentSpeed;
    const targetVz = cosYaw * this.currentSpeed;
    const blend = Math.min(1, 9.0 * dt);
    const nextVx = this.velTmp.x + (targetVx - this.velTmp.x) * blend;
    const nextVz = this.velTmp.z + (targetVz - this.velTmp.z) * blend;
    let nextVy = this.velTmp.y;

    // Gentle slope climb assistance so Rover smoothly crests crater rims in 1/6 g
    const aheadX = pos.x + sinYaw * 1.4 * Math.sign(this.currentSpeed || 1);
    const aheadZ = pos.z + cosYaw * 1.4 * Math.sign(this.currentSpeed || 1);
    const aheadY = sampleLunarHeight(aheadX, aheadZ, this.seed);
    const slopeRise = aheadY - groundY;
    if (pos.y <= minCenterY + 0.25 && Math.abs(this.currentSpeed) > 0.3 && slopeRise > 0.02) {
      nextVy = Math.max(nextVy, Math.min(3.5, (slopeRise / 1.4) * Math.abs(this.currentSpeed)));
    }

    if (pos.y < minCenterY) {
      pos.y = minCenterY;
      if (nextVy < 0) nextVy = 0;
    }

    this.velTmp.set(nextVx, nextVy, nextVz);
    this.aggregate.body.setLinearVelocity(this.velTmp);

    // 3. Spin wheels & align visual suspension to terrain slope
    this.wheelSpin += (this.currentSpeed / WHEEL_RADIUS) * dt;
    this.syncVisualPose(Math.min(1, 10 * dt));

    if (this.occupied) {
      this.updateChaseCamera(Math.min(1, 7.5 * dt));
    }
  }

  private syncVisualPose(lerpAlpha: number): void {
    const pos = this.colliderMesh.position;
    const sinYaw = Math.sin(this.yaw);
    const cosYaw = Math.cos(this.yaw);

    // Sample analytical lunar surface at front/rear and left/right wheel tracks for authentic pitch/roll
    const hFront = sampleLunarHeight(pos.x + sinYaw * 1.1, pos.z + cosYaw * 1.1, this.seed);
    const hRear = sampleLunarHeight(pos.x - sinYaw * 1.1, pos.z - cosYaw * 1.1, this.seed);
    const hRight = sampleLunarHeight(pos.x + cosYaw * 0.9, pos.z - sinYaw * 0.9, this.seed);
    const hLeft = sampleLunarHeight(pos.x - cosYaw * 0.9, pos.z + sinYaw * 0.9, this.seed);

    const targetPitch = Math.max(-0.45, Math.min(0.45, -Math.atan2(hFront - hRear, 2.2)));
    const targetRoll = Math.max(-0.4, Math.min(0.4, Math.atan2(hRight - hLeft, 1.8)));

    this.slopePitch += (targetPitch - this.slopePitch) * lerpAlpha;
    this.slopeRoll += (targetRoll - this.slopeRoll) * lerpAlpha;

    this.visualRoot.position.copyFrom(pos);
    this.visualRoot.rotation.set(this.slopePitch, this.yaw, this.slopeRoll);

    for (const pivot of this.frontSteerPivots) {
      pivot.rotation.y = this.steerAngle;
    }
    for (const wheel of this.wheelSpinNodes) {
      wheel.rotation.x = this.wheelSpin;
    }
  }

  private updateChaseCamera(lerpAlpha: number): void {
    const pos = this.colliderMesh.position;
    const totalYaw = this.yaw + this.camOrbitYaw;
    const dist = 6.4;
    const height = 2.1 + Math.sin(this.camOrbitPitch) * 3.2;
    const horizDist = Math.cos(Math.max(0, this.camOrbitPitch)) * dist;

    const desiredX = pos.x - Math.sin(totalYaw) * horizDist;
    const desiredZ = pos.z - Math.cos(totalYaw) * horizDist;
    const terrainAtCam = sampleLunarHeight(desiredX, desiredZ, this.seed);
    const desiredY = Math.max(terrainAtCam + 1.0, pos.y + height);

    if (lerpAlpha >= 0.99) {
      this.camera.position.set(desiredX, desiredY, desiredZ);
    } else {
      this.camera.position.x += (desiredX - this.camera.position.x) * lerpAlpha;
      this.camera.position.y += (desiredY - this.camera.position.y) * lerpAlpha;
      this.camera.position.z += (desiredZ - this.camera.position.z) * lerpAlpha;
    }

    this.camera.setTarget(
      new Vector3(pos.x + Math.sin(this.yaw) * 1.6, pos.y + 0.75, pos.z + Math.cos(this.yaw) * 1.6),
    );
  }

  public getTelemetry(): RoverTelemetry {
    const pos = this.colliderMesh.position;
    const absSpeed = Math.abs(this.currentSpeed);
    const rawDeg = ((this.yaw * 180) / Math.PI) % 360;
    const headingDeg = Math.round((rawDeg + 360) % 360);

    return {
      x: Math.round(pos.x * 10) / 10,
      y: Math.round(pos.y * 10) / 10,
      z: Math.round(pos.z * 10) / 10,
      speedMs: Math.round(absSpeed * 10) / 10,
      speedKmh: Math.round(absSpeed * 3.6),
      headingDeg,
      battery: Math.round(this.battery),
      headlightsOn: this.headlightsOn,
      charging: this.charging,
      occupied: this.occupied,
    };
  }

  public getSaveState(): SavedRoverState {
    const pos = this.colliderMesh.position;
    return {
      x: Math.round(pos.x * 100) / 100,
      y: Math.round(pos.y * 100) / 100,
      z: Math.round(pos.z * 100) / 100,
      yaw: Math.round(this.yaw * 1000) / 1000,
      battery: Math.round(this.battery * 10) / 10,
      headlightsOn: this.headlightsOn,
    };
  }

  public restoreState(saved: SavedRoverState): void {
    const minY = sampleLunarHeight(saved.x, saved.z, this.seed) + CLEARANCE_Y + 0.1;
    const targetY = Math.max(saved.y, minY);

    this.colliderMesh.position.set(saved.x, targetY, saved.z);
    this.aggregate.body.setLinearVelocity(Vector3.Zero());
    this.yaw = saved.yaw;
    this.currentSpeed = 0;
    this.steerAngle = 0;
    this.battery = Math.max(0, Math.min(100, saved.battery));
    this.setHeadlightsEnabled(saved.headlightsOn);
    this.syncVisualPose(1.0);
  }

  public resetAtLander(): void {
    const groundY = sampleLunarHeight(DEFAULT_ROVER_SPAWN.x, DEFAULT_ROVER_SPAWN.z, this.seed);
    this.setOccupied(false);
    this.restoreState({
      x: DEFAULT_ROVER_SPAWN.x,
      y: groundY + CLEARANCE_Y + 0.12,
      z: DEFAULT_ROVER_SPAWN.z,
      yaw: DEFAULT_ROVER_SPAWN.yaw,
      battery: 100,
      headlightsOn: true,
    });
  }

  public dispose(): void {
    this.headlight.dispose();
    this.aggregate.dispose();
    this.colliderMesh.dispose();
    this.visualRoot.dispose(false, true);
    this.camera.dispose();
  }
}
