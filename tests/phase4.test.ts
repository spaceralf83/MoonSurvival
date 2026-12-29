import { describe, expect, it } from 'vitest';
import {
  advanceLunarPhase,
  evaluateLunarCycle,
  INITIAL_LUNAR_CYCLE_PHASE,
  LUNAR_DAY_DURATION_SEC,
} from '../src/world/lunarCycle';
import {
  computeLunarAmbientTemp,
  createInitialSuitVitals,
  stepSuitSimulation,
} from '../src/survival/suitSimulation';
import { decodeMoonSave, SAVE_SCHEMA_VERSION } from '../src/persistence/saveManager';
import { DEFAULT_WORLD_SEED } from '../src/terrain/lunarHeightmap';
import { DEFAULT_ROVER_SPAWN } from '../src/vehicle/LunarRoverController';
import { stepBaseSimulation } from '../src/building/baseSimulation';

describe('Phase 4: Lunar Day/Night Cycle', () => {
  it('evaluates sunlit lunar noon, twilight, and pitch-black lunar night accurately', () => {
    const noon = evaluateLunarCycle(0.25);
    expect(noon.phaseLabel).toBe('Mondtag');
    expect(noon.sunlightFactor).toBe(1);
    expect(noon.sunIntensity).toBeGreaterThan(3.0);
    expect(noon.clockLabel).toBe('12:00');

    const midnight = evaluateLunarCycle(0.75);
    expect(midnight.phaseLabel).toBe('Mondnacht');
    expect(midnight.sunlightFactor).toBe(0);
    expect(midnight.sunIntensity).toBe(0);
    expect(midnight.earthshineIntensity).toBeGreaterThan(noon.earthshineIntensity);
    expect(midnight.clockLabel).toBe('00:00');

    const dawn = evaluateLunarCycle(0.0);
    expect(dawn.phaseLabel).toBe('Dämmerung');
    expect(dawn.sunlightFactor).toBeGreaterThan(0.1);
    expect(dawn.sunlightFactor).toBeLessThan(0.75);
    expect(dawn.clockLabel).toBe('06:00');
  });

  it('wraps phase smoothly across full lunar days', () => {
    const wrapped = advanceLunarPhase(0.95, LUNAR_DAY_DURATION_SEC * 0.1);
    expect(wrapped).toBeCloseTo(0.05, 5);
  });

  it('drops base Solar Array output to 0 kW during lunar night while Batteries sustain the network', () => {
    const night = evaluateLunarCycle(0.75);
    const modules = [
      { id: 's1', kind: 'solar_panel' as const, x: 0, y: 0, z: 0, rotationY: 0 },
      { id: 'b1', kind: 'battery_bank' as const, x: 3, y: 0, z: 0, rotationY: 0 },
      { id: 'h1', kind: 'habitat' as const, x: 6, y: 0, z: 0, rotationY: 0 },
    ];

    const nightState = stepBaseSimulation({
      prevStoredEnergy: 50,
      modules,
      playerX: 6,
      playerZ: 0,
      dtSec: 2,
      sunlightFactor: night.sunlightFactor,
    });

    expect(nightState.totalPowerGenKw).toBe(0);
    expect(nightState.anyPowered).toBe(true);
    expect(nightState.storedEnergy).toBeLessThan(50);
  });
});

describe('Phase 4: Lunar Night Thermal & Rover Cabin Protection', () => {
  it('plunges lunar surface temperature below -150 °C at night and conserves O2 inside the Rover', () => {
    expect(computeLunarAmbientTemp(0.2, 1.0)).toBeGreaterThan(80);
    expect(computeLunarAmbientTemp(0.2, 0.0)).toBeLessThan(-150);

    let onFoot = createInitialSuitVitals();
    let inRover = createInitialSuitVitals();
    onFoot = { ...onFoot, power: 60 };
    inRover = { ...inRover, power: 60 };

    for (let i = 0; i < 20; i++) {
      onFoot = stepSuitSimulation(onFoot, {
        dtSec: 0.5,
        distanceToLander: 120,
        craterDelta: 0,
        lampOn: false,
        isMining: false,
        isSprinting: false,
        sunlightFactor: 0.0,
        inRover: false,
      });
      inRover = stepSuitSimulation(inRover, {
        dtSec: 0.5,
        distanceToLander: 120,
        craterDelta: 0,
        lampOn: false,
        isMining: false,
        isSprinting: false,
        sunlightFactor: 0.0,
        inRover: true,
      });
    }

    expect(onFoot.ambientTempC).toBeLessThan(-150);
    expect(inRover.oxygen).toBeGreaterThan(onFoot.oxygen);
    expect(inRover.power).toBeGreaterThan(onFoot.power);
    expect(inRover.suitTempC).toBeCloseTo(21, 0);
  });
});

describe('Phase 4: Schema v3 Backward Compatibility', () => {
  it('upgrades legacy Schema v2 saves cleanly with default Rover spawn and lunarCyclePhase', () => {
    const legacyV2 = new TextEncoder().encode(
      JSON.stringify({
        schemaVersion: 2,
        worldSeed: DEFAULT_WORLD_SEED,
        player: { x: 2, y: 1.5, z: -3, yaw: 0.2, pitch: 0, jetpackFuel: 95, lampOn: true },
        suit: { oxygen: 88, power: 75, suitTempC: 21, health: 100 },
        inventory: { regolith: 5, ice: 2, ore: 3, o2_canister: 1, battery_cell: 1 },
        depletedNodeIds: [],
        placedModules: [{ id: 'm1', kind: 'solar_panel', x: 5, y: 0, z: 5, rotationY: 0 }],
        baseStoredEnergy: 20,
      }),
    );

    const upgraded = decodeMoonSave(legacyV2);
    expect(upgraded.schemaVersion).toBe(SAVE_SCHEMA_VERSION);
    expect(upgraded.lunarCyclePhase).toBe(INITIAL_LUNAR_CYCLE_PHASE);
    expect(upgraded.rover.x).toBe(DEFAULT_ROVER_SPAWN.x);
    expect(upgraded.rover.z).toBe(DEFAULT_ROVER_SPAWN.z);
    expect(upgraded.rover.battery).toBe(100);
    expect(upgraded.placedModules).toHaveLength(1);
  });
});
