import { describe, expect, it } from 'vitest';
import {
  addItem,
  applyRecipe,
  BASE_RECIPES,
  canCraftRecipe,
  consumeItem,
  createDefaultInventory,
  FIELD_RECIPES,
  type InventoryMap,
} from '../src/survival/inventory';
import {
  computeLunarAmbientTemp,
  createInitialSuitVitals,
  stepSuitSimulation,
} from '../src/survival/suitSimulation';
import {
  AUTOSAVE_SLOT_ID,
  decodeMoonSave,
  encodeMoonSave,
  SAVE_SCHEMA_VERSION,
  type MoonSaveData,
} from '../src/persistence/saveManager';
import { DEFAULT_WORLD_SEED, sampleLunarSurface } from '../src/terrain/lunarHeightmap';
import { generateChunkResourceNodes, ICE_CRATER_THRESHOLD } from '../src/world/resourceNodes';

describe('Optimus Robot Energy Survival Simulation', () => {
  it('never consumes oxygen for the robot, drains proportionally more energy when moving/sprinting/drilling, and recharges at Starship or powered base', () => {
    let idleRobot = createInitialSuitVitals();
    let movingRobot = createInitialSuitVitals();

    for (let i = 0; i < 20; i++) {
      idleRobot = stepSuitSimulation(idleRobot, {
        dtSec: 0.25,
        distanceToLander: 45,
        craterDelta: 0,
        lampOn: false,
        isMining: false,
        isSprinting: false,
        moveSpeed: 0,
      });
      movingRobot = stepSuitSimulation(movingRobot, {
        dtSec: 0.25,
        distanceToLander: 45,
        craterDelta: 0,
        lampOn: false,
        isMining: false,
        isSprinting: true,
        moveSpeed: 6.5,
      });
    }

    // Robot does not breathe oxygen
    expect(idleRobot.oxygen).toBe(100);
    expect(movingRobot.oxygen).toBe(100);
    // Moving & sprinting drains significantly more battery energy than standing still (50% reduced drain)
    expect(movingRobot.power).toBeLessThan(idleRobot.power - 5);
    expect(movingRobot.powerRatePerSec).toBeLessThan(idleRobot.powerRatePerSec);

    // Standing near a powered Charging Dock / Base recharges Optimus rapidly
    const powerBefore = movingRobot.power;
    for (let i = 0; i < 8; i++) {
      movingRobot = stepSuitSimulation(movingRobot, {
        dtSec: 0.25,
        distanceToLander: 85,
        craterDelta: 0,
        lampOn: false,
        isMining: false,
        isSprinting: false,
        moveSpeed: 0,
        inBaseSupply: true,
      });
    }
    expect(movingRobot.inSupplyZone).toBe(true);
    expect(movingRobot.power).toBeGreaterThan(powerBefore);
  });

  it('models extreme lunar surface temperatures between sunlit plains and shadowed crater floors', () => {
    expect(computeLunarAmbientTemp(0.4)).toBeGreaterThan(75);
    expect(computeLunarAmbientTemp(-2.6)).toBeLessThan(-100);
  });
});

describe('Inventory, Field Synthesis & Tier 2 Factory Recipes', () => {
  it('crafts battery cells, titanium alloys, and electronics via field and Tier 2 factory recipes', () => {
    let inv: InventoryMap = {
      ...createDefaultInventory(),
      regolith: 0,
      ice: 0,
      ore: 0,
      alloy: 0,
      components: 0,
      battery_cell: 1,
      o2_canister: 0,
    };
    const batRecipe = FIELD_RECIPES.find((r) => r.id === 'craft_battery')!;
    const alloyRecipe = BASE_RECIPES.find((r) => r.id === 'refine_alloy')!;
    const compRecipe = BASE_RECIPES.find((r) => r.id === 'fabricate_components')!;

    expect(canCraftRecipe(inv, batRecipe)).toBe(false);
    inv = addItem(inv, 'ore', 5);
    inv = addItem(inv, 'regolith', 2);

    const afterBat = applyRecipe(inv, batRecipe)!;
    expect(afterBat.battery_cell).toBe(2);

    // Smelt Titanium Alloy in Refinery
    const afterAlloy = applyRecipe(afterBat, alloyRecipe)!;
    expect(afterAlloy.alloy).toBe(2);

    // Fabricate Electronics in Component Factory
    const afterComp = applyRecipe(afterAlloy, compRecipe)!;
    expect(afterComp.components).toBe(2);

    const afterUse = consumeItem(afterComp, 'battery_cell', 1)!;
    expect(afterUse.battery_cell).toBe(1);
  });
});

describe('Sparse Geologically Realistic Resource Nodes', () => {
  it('generates deterministic sparse veins and places Water Ice strictly inside deep sheltered craters', () => {
    const a = generateChunkResourceNodes(0, 0, DEFAULT_WORLD_SEED);
    const b = generateChunkResourceNodes(0, 0, DEFAULT_WORLD_SEED);
    expect(a).toEqual(b);
    expect(a.some((n) => n.id === 'starter:regolith:0')).toBe(true);

    // Verify across a 7x7 grid of chunks that Water Ice ONLY appears in deep sheltered craters
    let iceCount = 0;
    let totalProcedural = 0;
    for (let cx = -3; cx <= 3; cx++) {
      for (let cz = -3; cz <= 3; cz++) {
        const nodes = generateChunkResourceNodes(cx, cz, DEFAULT_WORLD_SEED);
        const procedural = nodes.filter((n) => !n.id.startsWith('starter:'));
        expect(procedural.length).toBeLessThanOrEqual(2);
        totalProcedural += procedural.length;
        for (const node of nodes) {
          if (node.kind === 'ice') {
            iceCount += 1;
            const surf = sampleLunarSurface(node.x, node.z, DEFAULT_WORLD_SEED);
            expect(surf.craterDelta).toBeLessThanOrEqual(ICE_CRATER_THRESHOLD);
          }
        }
      }
    }
    expect(iceCount).toBeGreaterThan(0);
    // Sparse distribution: average < 2 nodes per chunk across 49 chunks
    expect(totalProcedural).toBeLessThan(49 * 2);
  });
});

describe('.moonsave Schema v4 Compression & Backward Compatibility', () => {
  it('round-trips a full v4 MoonSaveData snapshot with placed modules and power cables through gzip encoding', () => {
    const snapshot: MoonSaveData = {
      schemaVersion: SAVE_SCHEMA_VERSION,
      slotId: AUTOSAVE_SLOT_ID,
      saveName: 'Starship-Mission',
      worldSeed: DEFAULT_WORLD_SEED,
      savedAt: 1767000000000,
      playTimeSec: 412,
      player: {
        x: 18.5,
        y: 2.1,
        z: -24.2,
        yaw: 1.25,
        pitch: -0.1,
        jetpackFuel: 74,
        lampOn: false,
      },
      suit: {
        oxygen: 100,
        power: 54.2,
        suitTempC: 24.0,
        health: 96,
      },
      inventory: {
        regolith: 9,
        ice: 5,
        ore: 4,
        alloy: 3,
        components: 2,
        o2_canister: 0,
        battery_cell: 2,
      },
      depletedNodeIds: ['starter:regolith:0', '0:0:2'],
      placedModules: [
        { id: 'mod_1', kind: 'solar_panel', x: 10.5, y: 0.2, z: 8.0, rotationY: 0.78 },
        { id: 'mod_2', kind: 'battery_bank', x: 14.0, y: 0.2, z: 12.0, rotationY: 0 },
      ],
      powerCables: [{ id: 'cab_1', fromId: 'mod_1', toId: 'mod_2' }],
      baseStoredEnergy: 42.5,
      lunarCyclePhase: 0.42,
      rover: {
        x: 24.5,
        y: 1.4,
        z: -12.8,
        yaw: 1.12,
        battery: 79.5,
        headlightsOn: true,
      },
      roverBuilt: true,
    };

    const compressed = encodeMoonSave(snapshot);
    expect(compressed[0]).toBe(0x1f);
    expect(compressed[1]).toBe(0x8b);

    const restored = decodeMoonSave(compressed);
    expect(restored).toEqual(snapshot);
  });

  it('upgrades legacy Schema v1 saves cleanly with empty placedModules and powerCables', () => {
    const legacyV1 = new TextEncoder().encode(
      JSON.stringify({
        schemaVersion: 1,
        worldSeed: DEFAULT_WORLD_SEED,
        player: { x: 1, y: 2, z: 3, yaw: 0, pitch: 0, jetpackFuel: 90, lampOn: true },
        suit: { oxygen: 80, power: 80, suitTempC: 21, health: 100 },
        inventory: { regolith: 3, ice: 1, ore: 2, o2_canister: 1, battery_cell: 1 },
        depletedNodeIds: ['starter:regolith:0'],
      }),
    );

    const upgraded = decodeMoonSave(legacyV1);
    expect(upgraded.schemaVersion).toBe(SAVE_SCHEMA_VERSION);
    expect(upgraded.placedModules).toEqual([]);
    expect(upgraded.powerCables).toEqual([]);
    expect(upgraded.baseStoredEnergy).toBe(0);
    expect(upgraded.inventory.alloy).toBe(0);
    expect(upgraded.inventory.components).toBe(0);
    expect(upgraded.depletedNodeIds).toEqual(['starter:regolith:0']);
  });

  it('rejects unsupported save schema versions', () => {
    const badJson = new TextEncoder().encode(JSON.stringify({ schemaVersion: 99 }));
    expect(() => decodeMoonSave(badJson)).toThrow(/Nicht unterstützte Spielstands-Version/);
  });
});
