import { describe, expect, it } from 'vitest';
import {
  canAffordModule,
  deductModuleCost,
  refundModuleCost,
  type PlacedModuleRecord,
} from '../src/building/baseCatalog';
import { computeBuildPlacement } from '../src/building/snapping';
import { stepBaseSimulation } from '../src/building/baseSimulation';
import { createDefaultInventory } from '../src/survival/inventory';

describe('Modular Base Building & Snapping', () => {
  it('magnetically snaps an Airlock flush onto a Habitat port and blocks overlapping placements', () => {
    const habitat: PlacedModuleRecord = {
      id: 'hab-1',
      kind: 'habitat',
      x: 15,
      y: 0,
      z: 10,
      rotationY: 0,
    };

    // Aim just north of the habitat's +Z socket (15, 12.2) -> Airlock (dz=1.3) snaps centered at z=13.5!
    const snapped = computeBuildPlacement({
      kind: 'airlock',
      aimX: 15.4,
      aimZ: 14.0,
      playerX: 10,
      playerZ: 10,
      manualRotationY: 0.7,
      placedModules: [habitat],
      canAfford: true,
    });

    expect(snapped.snappedToModuleId).toBe('hab-1');
    expect(snapped.x).toBeCloseTo(15, 1);
    expect(snapped.z).toBeCloseTo(13.5, 1);
    expect(snapped.valid).toBe(true);

    // Aiming directly on top of the landing pad (0, 0) must be rejected
    const onPad = computeBuildPlacement({
      kind: 'solar_panel',
      aimX: 0.5,
      aimZ: 0.5,
      playerX: -8,
      playerZ: -8,
      manualRotationY: 0,
      placedModules: [],
      canAfford: true,
    });
    expect(onPad.valid).toBe(false);
    expect(onPad.reason).toContain('Landepad');
  });

  it('deducts and refunds 100% of module resource costs cleanly', () => {
    const start = createDefaultInventory();
    expect(canAffordModule(start, 'solar_panel')).toBe(true);

    const afterBuild = deductModuleCost(start, 'solar_panel')!;
    expect(afterBuild.ore).toBe(start.ore - 2);
    expect(afterBuild.regolith).toBe(start.regolith - 1);

    const afterDismantle = refundModuleCost(afterBuild, 'solar_panel');
    expect(afterDismantle).toEqual(start);
  });
});

describe('Local Base Power & Oxygen Network Simulation', () => {
  it('links nearby modules via BFS, charges batteries, powers O2/Habitats, and unlocks Crafting Station', () => {
    const modules: PlacedModuleRecord[] = [
      { id: 'sol-1', kind: 'solar_panel', x: 12, y: 0, z: 10, rotationY: 0 },
      { id: 'bat-1', kind: 'battery_bank', x: 16, y: 0, z: 10, rotationY: 0 },
      { id: 'o2-1', kind: 'o2_generator', x: 18, y: 0, z: 13, rotationY: 0 },
      { id: 'hab-1', kind: 'habitat', x: 15, y: 0, z: 16, rotationY: 0 },
      { id: 'fab-1', kind: 'crafting_station', x: 12, y: 0, z: 15, rotationY: 0 },
    ];

    // Solar (+6.5 kW) vs Demand (O2 2.5 + Hab 2.0 + Fab 1.0 = 5.5 kW) -> +1.0 kW surplus charges battery!
    const step1 = stepBaseSimulation({
      prevStoredEnergy: 0,
      modules,
      playerX: 14,
      playerZ: 15.5,
      dtSec: 0.5,
      sunlightFactor: 1.0,
    });

    expect(step1.networks).toHaveLength(1);
    expect(step1.totalPowerGenKw).toBeCloseTo(6.5, 1);
    expect(step1.totalPowerDemandKw).toBeCloseTo(5.5, 1);
    expect(step1.storedEnergy).toBeGreaterThan(0);
    expect(step1.anyPowered).toBe(true);
    expect(step1.anyOxygenated).toBe(true);
    expect(step1.playerInBaseSupply).toBe(true);
    expect(step1.nearCraftingStation).toBe(true);

    // Simulate lunar night (sunlightFactor = 0): battery energy keeps base running until depleted!
    const nightStep = stepBaseSimulation({
      prevStoredEnergy: 40,
      modules,
      playerX: 14,
      playerZ: 15.5,
      dtSec: 0.5,
      sunlightFactor: 0,
    });
    expect(nightStep.anyPowered).toBe(true);
    expect(nightStep.storedEnergy).toBeLessThan(40);
  });

  it('isolates disconnected outposts beyond conduit range into separate networks', () => {
    const modules: PlacedModuleRecord[] = [
      { id: 'sol-near', kind: 'solar_panel', x: 12, y: 0, z: 10, rotationY: 0 },
      { id: 'hab-far', kind: 'habitat', x: 80, y: 0, z: 80, rotationY: 0 },
    ];

    const sim = stepBaseSimulation({
      prevStoredEnergy: 0,
      modules,
      playerX: 80,
      playerZ: 80,
      dtSec: 0.2,
    });

    expect(sim.networks).toHaveLength(2);
    expect(sim.playerInBaseSupply).toBe(false);
  });
});
