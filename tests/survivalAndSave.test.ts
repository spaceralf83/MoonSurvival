import { describe, expect, it } from 'vitest';
import {
  addItem,
  applyRecipe,
  BASE_RECIPES,
  canCraftRecipe,
  consumeItem,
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
import { DEFAULT_WORLD_SEED } from '../src/terrain/lunarHeightmap';
import { generateChunkResourceNodes } from '../src/world/resourceNodes';

describe('EVA Suit Survival Simulation', () => {
  it('drains O2 and power away from the lander and recharges rapidly on the landing pad or powered habitat', () => {
    let suit = createInitialSuitVitals();
    for (let i = 0; i < 40; i++) {
      suit = stepSuitSimulation(suit, {
        dtSec: 0.25,
        distanceToLander: 40,
        craterDelta: -2.0,
        lampOn: true,
        isMining: true,
        isSprinting: true,
      });
    }
    expect(suit.inSupplyZone).toBe(false);
    expect(suit.oxygen).toBeLessThan(95);
    expect(suit.power).toBeLessThan(85);
    expect(suit.ambientTempC).toBeLessThan(-50);
    expect(suit.suitTempC).toBeCloseTo(21, 0);

    // Standing near a powered & oxygenated base habitat far from the lander recharges vitals too
    const oxygenBefore = suit.oxygen;
    const powerBefore = suit.power;
    for (let i = 0; i < 8; i++) {
      suit = stepSuitSimulation(suit, {
        dtSec: 0.25,
        distanceToLander: 85,
        craterDelta: 0,
        lampOn: false,
        isMining: false,
        isSprinting: false,
        inBaseSupply: true,
      });
    }
    expect(suit.inSupplyZone).toBe(true);
    expect(suit.oxygen).toBeGreaterThan(oxygenBefore);
    expect(suit.power).toBeGreaterThan(powerBefore);
  });

  it('models extreme lunar surface temperatures between sunlit plains and shadowed crater floors', () => {
    expect(computeLunarAmbientTemp(0.4)).toBeGreaterThan(75);
    expect(computeLunarAmbientTemp(-2.6)).toBeLessThan(-100);
  });
});

describe('Inventory, Field Synthesis & Base Crafting', () => {
  it('crafts O2 canisters and battery cells via field recipes and high-efficiency base station recipes', () => {
    let inv: InventoryMap = {
      regolith: 0,
      ice: 0,
      ore: 0,
      o2_canister: 1,
      battery_cell: 1,
    };
    const o2Recipe = FIELD_RECIPES.find((r) => r.id === 'craft_o2')!;
    const batRecipe = FIELD_RECIPES.find((r) => r.id === 'craft_battery')!;
    const baseO2 = BASE_RECIPES.find((r) => r.id === 'base_o2_efficient')!;

    expect(canCraftRecipe(inv, o2Recipe)).toBe(false);
    inv = addItem(inv, 'ice', 3);
    expect(canCraftRecipe(inv, o2Recipe)).toBe(true);

    const afterO2 = applyRecipe(inv, o2Recipe)!;
    expect(afterO2.ice).toBe(1);
    expect(afterO2.o2_canister).toBe(2);

    // Base Crafting Station converts the last 1x ice into a full O2 canister
    const afterBaseO2 = applyRecipe(afterO2, baseO2)!;
    expect(afterBaseO2.ice).toBe(0);
    expect(afterBaseO2.o2_canister).toBe(3);

    inv = addItem(afterBaseO2, 'ore', 2);
    inv = addItem(inv, 'regolith', 1);
    const afterBat = applyRecipe(inv, batRecipe)!;
    expect(afterBat.ore).toBe(0);
    expect(afterBat.regolith).toBe(0);
    expect(afterBat.battery_cell).toBe(2);

    const afterUse = consumeItem(afterBat, 'o2_canister', 1)!;
    expect(afterUse.o2_canister).toBe(2);
  });
});

describe('Deterministic Resource Nodes', () => {
  it('generates identical nodes for the same seed and includes starter veins near the lander', () => {
    const a = generateChunkResourceNodes(0, 0, DEFAULT_WORLD_SEED);
    const b = generateChunkResourceNodes(0, 0, DEFAULT_WORLD_SEED);
    expect(a).toEqual(b);
    expect(a.some((n) => n.id === 'starter:regolith:0')).toBe(true);

    const south = generateChunkResourceNodes(0, -1, DEFAULT_WORLD_SEED);
    expect(south.some((n) => n.id === 'starter:ice:2')).toBe(true);

    const west = generateChunkResourceNodes(-1, 0, DEFAULT_WORLD_SEED);
    expect(west.some((n) => n.id === 'starter:ore:1')).toBe(true);
  });
});

describe('.moonsave Schema v2 Compression & Backward Compatibility', () => {
  it('round-trips a full v2 MoonSaveData snapshot with placed base modules through gzip encoding', () => {
    const snapshot: MoonSaveData = {
      schemaVersion: SAVE_SCHEMA_VERSION,
      slotId: AUTOSAVE_SLOT_ID,
      saveName: 'Test-Mission',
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
        oxygen: 68.5,
        power: 54.2,
        suitTempC: 21.0,
        health: 96,
      },
      inventory: {
        regolith: 9,
        ice: 5,
        ore: 4,
        o2_canister: 2,
        battery_cell: 1,
      },
      depletedNodeIds: ['starter:regolith:0', '0:0:2'],
      placedModules: [
        { id: 'mod_1', kind: 'solar_panel', x: 10.5, y: 0.2, z: 8.0, rotationY: 0.78 },
        { id: 'mod_2', kind: 'habitat', x: 14.0, y: 0.2, z: 12.0, rotationY: 0 },
      ],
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
    };

    const compressed = encodeMoonSave(snapshot);
    expect(compressed[0]).toBe(0x1f);
    expect(compressed[1]).toBe(0x8b);

    const restored = decodeMoonSave(compressed);
    expect(restored).toEqual(snapshot);
  });

  it('upgrades legacy Schema v1 saves cleanly with empty placedModules', () => {
    const legacyV1 = new TextEncoder().encode(
      JSON.stringify({
        schemaVersion: 1,
        worldSeed: DEFAULT_WORLD_SEED,
        player: { x: 1, y: 2, z: 3, yaw: 0, pitch: 0, jetpackFuel: 90, lampOn: true },
        suit: { oxygen: 80, power: 80, suitTempC: 21, health: 100 },
        inventory: { regolith: 3, ice: 1, ore: 2, o2_canister: 1, battery_cell: 1 },
        depletedNodeIds: ['starter:ice:2'],
      }),
    );

    const upgraded = decodeMoonSave(legacyV1);
    expect(upgraded.schemaVersion).toBe(SAVE_SCHEMA_VERSION);
    expect(upgraded.placedModules).toEqual([]);
    expect(upgraded.baseStoredEnergy).toBe(0);
    expect(upgraded.depletedNodeIds).toEqual(['starter:ice:2']);
  });

  it('rejects unsupported save schema versions', () => {
    const badJson = new TextEncoder().encode(JSON.stringify({ schemaVersion: 99 }));
    expect(() => decodeMoonSave(badJson)).toThrow(/Nicht unterstützte Spielstands-Version/);
  });
});
