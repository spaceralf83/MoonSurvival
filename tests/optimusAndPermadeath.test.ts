import { describe, expect, it } from 'vitest';
import { computeOptimusArmKinematics } from '../src/player/OptimusRig';
import {
  generateChunkResourceNodes,
  generateFreshResourceSeed,
  ICE_CRATER_THRESHOLD,
} from '../src/world/resourceNodes';
import { DEFAULT_WORLD_SEED, sampleLunarSurface } from '../src/terrain/lunarHeightmap';
import {
  AUTOSAVE_SLOT_ID,
  decodeMoonSave,
  encodeMoonSave,
  SAVE_SCHEMA_VERSION,
  type MoonSaveData,
} from '../src/persistence/saveManager';
import { createInitialSuitVitals, stepSuitSimulation } from '../src/survival/suitSimulation';
import { createDefaultInventory } from '../src/survival/inventory';
import { ExplorationMapTracker } from '../src/world/explorationMap';

describe('Optimus Articulated Arm Kinematics', () => {
  it('rests both arms in a relaxed downward posture at idle instead of rigidly stretched forward', () => {
    const idle = computeOptimusArmKinematics({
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
    });

    // Positive shoulderRotX pitches arms naturally downward; negative elbowRotX gives natural elbow bend
    expect(idle.left.shoulderRotX).toBeGreaterThan(0.4);
    expect(idle.right.shoulderRotX).toBeGreaterThan(0.35);
    expect(idle.left.elbowRotX).toBeLessThan(-0.2);
    expect(idle.right.elbowRotX).toBeLessThan(-0.15);
  });

  it('swings left and right arms in opposite pendulum phases with dynamic elbow flexion while walking and sprinting', () => {
    const walkPeakA = computeOptimusArmKinematics({
      walkPhase: Math.PI / 2,
      idleTime: 0,
      moveBlend: 1,
      sprintBlend: 0,
      airBlend: 0,
      landingDip: 0,
      drillExtend: 0,
      cableBlend: 0,
      buildBlend: 0,
      isMining: false,
    });

    const walkPeakB = computeOptimusArmKinematics({
      walkPhase: (3 * Math.PI) / 2,
      idleTime: 0,
      moveBlend: 1,
      sprintBlend: 0,
      airBlend: 0,
      landingDip: 0,
      drillExtend: 0,
      cableBlend: 0,
      buildBlend: 0,
      isMining: false,
    });

    // Opposite-phase shoulder swing
    expect(walkPeakA.left.shoulderRotX).toBeLessThan(walkPeakB.left.shoulderRotX - 0.5);
    expect(walkPeakA.right.shoulderRotX).toBeGreaterThan(walkPeakB.right.shoulderRotX + 0.4);

    // Opposite-phase Z travel
    expect(walkPeakA.left.posZ).toBeGreaterThan(walkPeakB.left.posZ + 0.12);
    expect(walkPeakA.right.posZ).toBeLessThan(walkPeakB.right.posZ - 0.1);

    // Elbow bends more on forward swing than backswing
    expect(walkPeakA.left.elbowRotX).toBeLessThan(walkPeakB.left.elbowRotX - 0.2);

    // Sprinting increases swing amplitude and elbow pump
    const sprintPeakA = computeOptimusArmKinematics({
      walkPhase: Math.PI / 2,
      idleTime: 0,
      moveBlend: 1,
      sprintBlend: 1,
      airBlend: 0,
      landingDip: 0,
      drillExtend: 0,
      cableBlend: 0,
      buildBlend: 0,
      isMining: false,
    });

    expect(sprintPeakA.left.shoulderRotX).toBeLessThan(walkPeakA.left.shoulderRotX - 0.2);
    expect(sprintPeakA.left.elbowRotX).toBeLessThan(walkPeakA.left.elbowRotX - 0.2);
  });

  it('smoothly raises the right arm forward into active boring alignment while mining', () => {
    const idle = computeOptimusArmKinematics({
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
    });

    const mining = computeOptimusArmKinematics({
      walkPhase: Math.PI / 2,
      idleTime: 0,
      moveBlend: 0.5,
      sprintBlend: 0,
      airBlend: 0,
      landingDip: 0,
      drillExtend: 1,
      cableBlend: 0,
      buildBlend: 0,
      isMining: true,
    });

    expect(mining.right.shoulderRotX).toBeLessThan(idle.right.shoulderRotX - 0.35);
    expect(mining.right.posZ).toBeGreaterThan(idle.right.posZ + 0.12);
  });
});

describe('Permadeath & Fresh Resource Distribution', () => {
  it('generates fresh resource seeds and redistributes lunar resource nodes while preserving crater ice geology', () => {
    const freshSeed = generateFreshResourceSeed(DEFAULT_WORLD_SEED);
    expect(freshSeed).toBeGreaterThan(0);
    expect(freshSeed).not.toBe(DEFAULT_WORLD_SEED);

    const originalPositions: string[] = [];
    const regeneratedPositions: string[] = [];
    let freshIceCount = 0;

    for (let cx = -2; cx <= 2; cx++) {
      for (let cz = -2; cz <= 2; cz++) {
        const orig = generateChunkResourceNodes(cx, cz, DEFAULT_WORLD_SEED, DEFAULT_WORLD_SEED);
        const fresh = generateChunkResourceNodes(cx, cz, DEFAULT_WORLD_SEED, freshSeed);

        for (const n of orig) {
          originalPositions.push(`${n.kind}:${n.x.toFixed(1)},${n.z.toFixed(1)}`);
        }
        for (const n of fresh) {
          regeneratedPositions.push(`${n.kind}:${n.x.toFixed(1)},${n.z.toFixed(1)}`);
          if (n.kind === 'ice') {
            freshIceCount += 1;
            const surf = sampleLunarSurface(n.x, n.z, DEFAULT_WORLD_SEED);
            expect(surf.craterDelta).toBeLessThanOrEqual(ICE_CRATER_THRESHOLD);
          }
        }
      }
    }

    expect(regeneratedPositions).not.toEqual(originalPositions);
    expect(freshIceCount).toBeGreaterThan(0);
  });

  it('persists resourceSeed cleanly through gzip .moonsave round-trips', () => {
    const freshSeed = 987654321;
    const save: MoonSaveData = {
      schemaVersion: SAVE_SCHEMA_VERSION,
      slotId: AUTOSAVE_SLOT_ID,
      saveName: 'Permadeath-Run',
      worldSeed: DEFAULT_WORLD_SEED,
      resourceSeed: freshSeed,
      savedAt: 1767000000000,
      playTimeSec: 120,
      player: { x: 0, y: 2, z: 0, yaw: 0, pitch: 0, jetpackFuel: 100, lampOn: true },
      suit: { oxygen: 100, power: 90, suitTempC: 24, health: 100 },
      inventory: createDefaultInventory(),
      depletedNodeIds: [],
      placedModules: [],
      powerCables: [],
      baseStoredEnergy: 0,
      lunarCyclePhase: 0.14,
      rover: { x: -8, y: 1, z: -1, yaw: 0, battery: 100, headlightsOn: true },
    };

    const restored = decodeMoonSave(encodeMoonSave(save));
    expect(restored.resourceSeed).toBe(freshSeed);
  });

  it('triggers incapacitated state (permadeath) when chassis integrity reaches 0', () => {
    let vitals = { ...createInitialSuitVitals(), power: 0, health: 2, inSupplyZone: false };
    for (let i = 0; i < 4; i++) {
      vitals = stepSuitSimulation(vitals, {
        dtSec: 0.25,
        distanceToLander: 50,
        craterDelta: -2.0,
        lampOn: false,
        isMining: false,
        isSprinting: false,
        moveSpeed: 0,
        sunlightFactor: 0,
      });
    }
    expect(vitals.health).toBe(0);
    expect(vitals.incapacitated).toBe(true);
  });
});

describe('Tesla Rover Exploration Map Tracker', () => {
  it('reveals new terrain cells as the rover moves, resets cleanly on permadeath, and persists exploredCells', () => {
    const tracker = new ExplorationMapTracker(DEFAULT_WORLD_SEED);
    const initialCount = tracker.getSnapshot().exploredCount;
    expect(initialCount).toBeGreaterThan(0);

    // Driving 80m away reveals new cells
    const revealed = tracker.revealAround(80, -40, 40);
    expect(revealed).toBe(true);
    const afterDriveCount = tracker.getSnapshot().exploredCount;
    expect(afterDriveCount).toBeGreaterThan(initialCount);

    // Persist & restore via MoonSaveData
    const keys = tracker.getCellKeys();
    const save: MoonSaveData = {
      schemaVersion: SAVE_SCHEMA_VERSION,
      slotId: AUTOSAVE_SLOT_ID,
      saveName: 'Rover-Nav-Test',
      worldSeed: DEFAULT_WORLD_SEED,
      savedAt: 1767000000000,
      playTimeSec: 90,
      player: { x: 80, y: 2, z: -40, yaw: 0, pitch: 0, jetpackFuel: 100, lampOn: true },
      suit: { oxygen: 100, power: 90, suitTempC: 24, health: 100 },
      inventory: createDefaultInventory(),
      depletedNodeIds: [],
      placedModules: [],
      powerCables: [],
      baseStoredEnergy: 0,
      lunarCyclePhase: 0.2,
      rover: { x: 80, y: 1, z: -40, yaw: 0, battery: 85, headlightsOn: true },
      exploredCells: keys,
    };

    const restored = decodeMoonSave(encodeMoonSave(save));
    expect(restored.exploredCells?.length).toBe(keys.length);

    // Permadeath reset clears explored cells back to Starship landing zone
    tracker.reset();
    expect(tracker.getSnapshot().exploredCount).toBe(initialCount);
  });
});
