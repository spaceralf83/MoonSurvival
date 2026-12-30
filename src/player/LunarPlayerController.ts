import type { Scene } from '@babylonjs/core/scene';
import { UniversalCamera } from '@babylonjs/core/Cameras/universalCamera';
import { SpotLight } from '@babylonjs/core/Lights/spotLight';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import { PhysicsAggregate } from '@babylonjs/core/Physics/v2/physicsAggregate';
import { PhysicsShapeType } from '@babylonjs/core/Physics/v2/IPhysicsEnginePlugin';
import { PhysicsRaycastResult } from '@babylonjs/core/Physics/physicsRaycastResult';

import type { InputFrame } from '../input/InputManager';
import { DEFAULT_WORLD_SEED, sampleLunarHeight } from '../terrain/lunarHeightmap';
import { OptimusRig, type OptimusRigFrameState } from './OptimusRig';

const CAPSULE_HEIGHT = 1.8;
const CAPSULE_RADIUS = 0.38;
const EYE_OFFSET_Y = 0.72; // Relative to capsule center (total eye height ~1.62 m above soles)
const WALK_SPEED = 4.0;
const SPRINT_SPEED = 6.6;
const LUNAR_JUMP_VELOCITY = 3.45; // Under 1.62 m/s² -> graceful ~3.6 m high Apollo-style arc
const JETPACK_ACCEL = 3.6; // Net upward acceleration ~2.0 m/s² against 1.62 m/s² gravity
const JETPACK_BURN_RATE = 34; // % per second
const JETPACK_RECHARGE_RATE = 22; // % per second when grounded
const MAX_PITCH = Math.PI * 0.46;

export const DEFAULT_PLAYER_SPAWN = {
  x: -10.5,
  z: -10.5,
  yaw: 0.785,
  pitch: -0.18,
} as const;

export interface PlayerTelemetry {
  x: number;
  y: number;
  z: number;
  headingDeg: number;
  speed: number;
  grounded: boolean;
  jetpackFuel: number;
  lampOn: boolean;
}

/**
 * First-Person Tesla Optimus Robot controller powered by Havok Physics V2 under 1/6 g lunar gravity.
 * Supports articulated POV robot arms & rotary drill, low-gravity hops, stabilizer thrusters,
 * visor LED spotlight, and a heightmap safety floor so the robot can never tunnel through terrain.
 */
export class LunarPlayerController {
  public readonly camera: UniversalCamera;
  private readonly scene: Scene;
  private readonly seed: number;
  private readonly colliderMesh: Mesh;
  private readonly aggregate: PhysicsAggregate;
  private readonly helmetLamp: SpotLight;
  private readonly optimusRig: OptimusRig;
  private readonly rayResult = new PhysicsRaycastResult();
  private readonly rayStart = new Vector3();
  private readonly rayEnd = new Vector3();
  private readonly velTmp = new Vector3();

  private yaw: number = DEFAULT_PLAYER_SPAWN.yaw; // Start looking toward the landed SpaceX Starship
  private pitch: number = DEFAULT_PLAYER_SPAWN.pitch;
  private grounded = true;
  private airborneTime = 0;
  private jetpackFuel = 100;
  private lampOn = true;
  private headBobPhase = 0;
  private lastJetpackActive = false;

  constructor(
    scene: Scene,
    spawnX: number = DEFAULT_PLAYER_SPAWN.x,
    spawnZ: number = DEFAULT_PLAYER_SPAWN.z,
    seed: number = DEFAULT_WORLD_SEED,
  ) {
    this.scene = scene;
    this.seed = seed;

    const groundY = sampleLunarHeight(spawnX, spawnZ, seed);
    const spawnY = groundY + CAPSULE_HEIGHT * 0.5 + 0.35;

    // Invisible dynamic physics capsule representing the Optimus robot chassis
    this.colliderMesh = MeshBuilder.CreateCapsule(
      'playerCapsule',
      { height: CAPSULE_HEIGHT, radius: CAPSULE_RADIUS, tessellation: 12 },
      scene,
    );
    this.colliderMesh.position.set(spawnX, spawnY, spawnZ);
    this.colliderMesh.isVisible = false;
    this.colliderMesh.isPickable = false;

    this.aggregate = new PhysicsAggregate(
      this.colliderMesh,
      PhysicsShapeType.CAPSULE,
      { mass: 78, friction: 0.0, restitution: 0.0 },
      scene,
    );
    // Lock rotational inertia so the robot stays strictly upright on crater slopes
    this.aggregate.body.setMassProperties({ inertia: Vector3.Zero() });
    this.aggregate.body.setAngularDamping(100);
    this.aggregate.body.setLinearDamping(0.08);
    this.aggregate.body.disablePreStep = false;

    // First-person Optimus optical sensor camera
    this.camera = new UniversalCamera(
      'playerFpCamera',
      new Vector3(spawnX, spawnY + EYE_OFFSET_Y, spawnZ),
      scene,
    );
    this.camera.minZ = 0.05;
    this.camera.maxZ = 520;
    this.camera.fov = 1.08; // ~62° vertical FOV (balanced for both landscape Desktop and Mobile)
    this.camera.rotation.set(this.pitch, this.yaw, 0);

    // Visor-mounted LED spotlight for exploring permanently shadowed ice craters
    this.helmetLamp = new SpotLight(
      'helmetSpotlight',
      new Vector3(0, 0, 0),
      new Vector3(0, 0, 1),
      Math.PI * 0.36,
      14,
      scene,
    );
    this.helmetLamp.intensity = 65;
    this.helmetLamp.range = 42;
    this.helmetLamp.diffuse = new Color3(0.92, 0.97, 1.0);
    this.helmetLamp.specular = new Color3(0.9, 0.95, 1.0);
    this.helmetLamp.parent = this.camera;
    this.helmetLamp.position.set(0.18, 0.06, 0.1);
    this.helmetLamp.direction.set(0, -0.04, 1).normalize();

    // First-person Tesla Optimus articulated arms + rotary core drill tool
    this.optimusRig = new OptimusRig(scene, this.camera);
  }

  public getPosition(): Vector3 {
    return this.colliderMesh.position;
  }

  public setLampEnabled(enabled: boolean): void {
    this.lampOn = enabled;
    this.helmetLamp.setEnabled(enabled);
  }

  /** Keeps astronaut capsule safely parked above the Rover while driving so streaming follows smoothly. */
  public syncToVehicle(x: number, y: number, z: number): void {
    this.colliderMesh.position.set(x, y + 3.4, z);
    this.aggregate.body.setLinearVelocity(Vector3.Zero());
    this.grounded = true;
    this.airborneTime = 0;
  }

  /** Places astronaut cleanly beside the Lunar Rover upon exiting. */
  public dismountAt(x: number, y: number, z: number, yaw: number): void {
    const minY = sampleLunarHeight(x, z, this.seed) + CAPSULE_HEIGHT * 0.5 + 0.12;
    const targetY = Math.max(y, minY);
    this.colliderMesh.position.set(x, targetY, z);
    this.aggregate.body.setLinearVelocity(Vector3.Zero());
    this.yaw = yaw;
    this.pitch = 0.06;
    this.grounded = true;
    this.airborneTime = 0;
    this.camera.position.set(x, targetY + EYE_OFFSET_Y, z);
    this.camera.rotation.set(this.pitch, this.yaw, 0);
  }

  public update(input: InputFrame, dtSec: number, lowPowerMode = false): void {
    const dt = Math.min(Math.max(dtSec, 0.001), 0.1);

    // 1. Apply look rotation (yaw/pitch)
    this.yaw += input.lookYaw;
    this.pitch = Math.max(-MAX_PITCH, Math.min(MAX_PITCH, this.pitch + input.lookPitch));

    if (input.toggleLampJustPressed) {
      this.setLampEnabled(!this.lampOn);
    }

    // 2. Ground detection via Havok raycast straight down from capsule center
    const pos = this.colliderMesh.position;
    const physicsEngine = this.scene.getPhysicsEngine() as
      | { raycastToRef?: (from: Vector3, to: Vector3, result: PhysicsRaycastResult) => void }
      | null;
    let hitGround = false;
    const rayCheckDist = CAPSULE_HEIGHT * 0.5 + 0.24;

    if (physicsEngine?.raycastToRef) {
      this.rayStart.set(pos.x, pos.y - 0.1, pos.z);
      this.rayEnd.set(pos.x, pos.y - rayCheckDist, pos.z);
      physicsEngine.raycastToRef(this.rayStart, this.rayEnd, this.rayResult);
      if (this.rayResult.hasHit) {
        hitGround = true;
      }
    }

    // Analytical heightmap floor safety net (guarantees robot never falls through streaming chunks)
    const analyticalGroundY = sampleLunarHeight(pos.x, pos.z, this.seed);
    const minCenterY = analyticalGroundY + CAPSULE_HEIGHT * 0.5;
    if (pos.y <= minCenterY + 0.16) {
      hitGround = true;
    }

    this.grounded = hitGround;
    if (this.grounded) {
      this.airborneTime = 0;
      this.jetpackFuel = Math.min(100, this.jetpackFuel + JETPACK_RECHARGE_RATE * dt);
    } else {
      this.airborneTime += dt;
    }

    // 3. Horizontal movement relative to camera yaw (low-power limp mode limits actuators when battery < 8%)
    const sinYaw = Math.sin(this.yaw);
    const cosYaw = Math.cos(this.yaw);
    const forwardX = sinYaw;
    const forwardZ = cosYaw;
    const rightX = cosYaw;
    const rightZ = -sinYaw;

    const powerScale = lowPowerMode ? 0.45 : 1.0;
    const moveSpeed = (input.sprint && !lowPowerMode ? SPRINT_SPEED : WALK_SPEED) * powerScale;
    const targetVx = (forwardX * input.moveZ + rightX * input.moveX) * moveSpeed;
    const targetVz = (forwardZ * input.moveZ + rightZ * input.moveX) * moveSpeed;

    this.aggregate.body.getLinearVelocityToRef(this.velTmp);

    // Responsive traction on regolith, gentler thruster air-control when floating in 1/6 g
    const blend = Math.min(1, (this.grounded ? 10.5 : 2.6) * dt);
    let nextVx = this.velTmp.x + (targetVx - this.velTmp.x) * blend;
    let nextVz = this.velTmp.z + (targetVz - this.velTmp.z) * blend;
    let nextVy = this.velTmp.y;

    // 4. Lunar Jump & Stabilizer Jetpack boost
    this.lastJetpackActive = false;
    if (input.jumpJustPressed && this.grounded && !lowPowerMode) {
      nextVy = LUNAR_JUMP_VELOCITY;
      this.grounded = false;
      this.airborneTime = 0.05;
    } else if (
      input.jumpHeld &&
      !this.grounded &&
      !lowPowerMode &&
      this.airborneTime > 0.22 &&
      this.jetpackFuel > 0.5
    ) {
      nextVy = Math.min(4.8, nextVy + JETPACK_ACCEL * dt);
      this.jetpackFuel = Math.max(0, this.jetpackFuel - JETPACK_BURN_RATE * dt);
      this.lastJetpackActive = true;
    }

    // Safety clamp if body slipped slightly below analytical lunar surface
    if (pos.y < minCenterY - 0.15) {
      pos.y = minCenterY;
      if (nextVy < 0) nextVy = 0;
    }

    this.velTmp.set(nextVx, nextVy, nextVz);
    this.aggregate.body.setLinearVelocity(this.velTmp);

    // 5. Sync First-Person camera + subtle servo footstep head-bob
    const horizSpeed = Math.hypot(nextVx, nextVz);
    let bobOffsetY = 0;
    if (this.grounded && horizSpeed > 0.4) {
      this.headBobPhase += dt * (input.sprint && !lowPowerMode ? 7.8 : 5.4);
      bobOffsetY = Math.sin(this.headBobPhase) * 0.04;
    } else {
      this.headBobPhase = 0;
    }

    this.camera.position.set(pos.x, pos.y + EYE_OFFSET_Y + bobOffsetY, pos.z);
    this.camera.rotation.set(this.pitch, this.yaw, 0);
  }

  public isJetpackActive(): boolean {
    return this.lastJetpackActive;
  }

  public updateOptimusRig(state: OptimusRigFrameState): void {
    this.optimusRig.update(state);
  }

  public getSaveState(): {
    x: number;
    y: number;
    z: number;
    yaw: number;
    pitch: number;
    jetpackFuel: number;
    lampOn: boolean;
  } {
    const pos = this.colliderMesh.position;
    return {
      x: Math.round(pos.x * 100) / 100,
      y: Math.round(pos.y * 100) / 100,
      z: Math.round(pos.z * 100) / 100,
      yaw: Math.round(this.yaw * 1000) / 1000,
      pitch: Math.round(this.pitch * 1000) / 1000,
      jetpackFuel: Math.round(this.jetpackFuel),
      lampOn: this.lampOn,
    };
  }

  public restoreState(saved: {
    x: number;
    y: number;
    z: number;
    yaw: number;
    pitch: number;
    jetpackFuel: number;
    lampOn: boolean;
  }): void {
    const minY = sampleLunarHeight(saved.x, saved.z, this.seed) + CAPSULE_HEIGHT * 0.5 + 0.15;
    const targetY = Math.max(saved.y, minY);

    this.colliderMesh.position.set(saved.x, targetY, saved.z);
    this.aggregate.body.setLinearVelocity(Vector3.Zero());
    this.yaw = saved.yaw;
    this.pitch = Math.max(-MAX_PITCH, Math.min(MAX_PITCH, saved.pitch));
    this.jetpackFuel = Math.max(0, Math.min(100, saved.jetpackFuel));
    this.setLampEnabled(saved.lampOn);

    this.camera.position.set(saved.x, targetY + EYE_OFFSET_Y, saved.z);
    this.camera.rotation.set(this.pitch, this.yaw, 0);
  }

  public respawnAtLander(): void {
    const groundY = sampleLunarHeight(DEFAULT_PLAYER_SPAWN.x, DEFAULT_PLAYER_SPAWN.z, this.seed);
    this.restoreState({
      x: DEFAULT_PLAYER_SPAWN.x,
      y: groundY + CAPSULE_HEIGHT * 0.5 + 0.35,
      z: DEFAULT_PLAYER_SPAWN.z,
      yaw: DEFAULT_PLAYER_SPAWN.yaw,
      pitch: DEFAULT_PLAYER_SPAWN.pitch,
      jetpackFuel: 100,
      lampOn: true,
    });
  }

  public getTelemetry(): PlayerTelemetry {
    const pos = this.colliderMesh.position;
    this.aggregate.body.getLinearVelocityToRef(this.velTmp);
    const rawDeg = ((this.yaw * 180) / Math.PI) % 360;
    const headingDeg = Math.round((rawDeg + 360) % 360);

    return {
      x: Math.round(pos.x * 10) / 10,
      y: Math.round((pos.y - CAPSULE_HEIGHT * 0.5) * 10) / 10,
      z: Math.round(pos.z * 10) / 10,
      headingDeg,
      speed: Math.round(Math.hypot(this.velTmp.x, this.velTmp.z) * 10) / 10,
      grounded: this.grounded,
      jetpackFuel: Math.round(this.jetpackFuel),
      lampOn: this.lampOn,
    };
  }

  public dispose(): void {
    this.optimusRig.dispose();
    this.helmetLamp.dispose();
    this.aggregate.dispose();
    this.colliderMesh.dispose();
    this.camera.dispose();
  }
}
