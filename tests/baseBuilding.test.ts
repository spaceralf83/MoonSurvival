import { describe, expect, it } from 'vitest';
import {
  canAffordModule,
  deductModuleCost,
  MODULES_BY_TIER,
  refundModuleCost,
  type PlacedModuleRecord,
} from '../src/building/baseCatalog';
import { computeBuildPlacement } from '../src/building/snapping';
import {
  stepBaseSimulation,
  validatePowerCableConnection,
  type PowerCableRecord,
} from '../src/building/baseSimulation';
import { createDefaultInventory } from '../src/survival/inventory';
import { STARSHIP_NODE_ID } from '../src/world/StarshipBase';

describe('Modular Base Building, Starship Clearance & Tech Tiers', () => {
  it('magnetically snaps an Airlock flush onto a Habitat port and protects the Starship landing apron', () => {
    const habitat: PlacedModuleRecord = {
      id: 'hab-1',
      kind: 'habitat',
      x: 15,
      y: 0,
      z: 10,
      rotationY: 0,
    };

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

    // Aiming directly on top of the landed SpaceX Starship (0, 0) must be rejected
    const onStarship = computeBuildPlacement({
      kind: 'solar_panel',
      aimX: 1.5,
      aimZ: 1.5,
      playerX: -10,
      playerZ: -10,
      manualRotationY: 0,
      placedModules: [],
      canAfford: true,
    });
    expect(onStarship.valid).toBe(false);
    expect(onStarship.reason).toContain('Starship');
  });

  it('deducts and refunds 100% of module resource costs and organizes modules into 3 Tech Tiers', () => {
    expect(MODULES_BY_TIER[1]).toContain('solar_panel');
    expect(MODULES_BY_TIER[1]).toContain('battery_bank');
    expect(MODULES_BY_TIER[1]).toContain('power_pylon');
    expect(MODULES_BY_TIER[1]).toContain('charging_dock');
    expect(MODULES_BY_TIER[2]).toContain('regolith_refinery');
    expect(MODULES_BY_TIER[2]).toContain('crafting_station');
    expect(MODULES_BY_TIER[2]).toContain('ice_extractor');
    expect(MODULES_BY_TIER[3]).toContain('habitat');
    expect(MODULES_BY_TIER[3]).toContain('hab_dome');
    expect(MODULES_BY_TIER[3]).toContain('hydroponics_bay');
    expect(MODULES_BY_TIER[3]).toContain('med_research_lab');

    const start = createDefaultInventory();
    expect(canAffordModule(start, 'solar_panel')).toBe(true);

    const afterBuild = deductModuleCost(start, 'solar_panel')!;
    expect(afterBuild.ore).toBe(start.ore - 2);
    expect(afterBuild.regolith).toBe(start.regolith - 1);

    const afterDismantle = refundModuleCost(afterBuild, 'solar_panel');
    expect(afterDismantle).toEqual(start);
  });
});

describe('Explicit Power Cable Grid & Tech-Tier Unlocks', () => {
  it('requires explicit power cables between Solar, Batteries, Factories, and Habitats', () => {
    const modules: PlacedModuleRecord[] = [
      { id: 'sol-1', kind: 'solar_panel', x: 12, y: 0, z: 10, rotationY: 0 },
      { id: 'bat-1', kind: 'battery_bank', x: 16, y: 0, z: 10, rotationY: 0 },
      { id: 'ref-1', kind: 'regolith_refinery', x: 12, y: 0, z: 15, rotationY: 0 },
      { id: 'o2-1', kind: 'o2_generator', x: 18, y: 0, z: 13, rotationY: 0 },
      { id: 'hab-1', kind: 'habitat', x: 15, y: 0, z: 16, rotationY: 0 },
    ];

    // Without cables, modules stay isolated & unpowered even though they are nearby!
    const unwired = stepBaseSimulation({
      prevStoredEnergy: 0,
      modules,
      cables: [],
      playerX: 15,
      playerZ: 15.5,
      dtSec: 0.5,
      sunlightFactor: 1.0,
    });
    expect(unwired.networks).toHaveLength(5);
    expect(unwired.poweredModuleIds).not.toContain('hab-1');
    expect(unwired.poweredModuleIds).not.toContain('ref-1');
    expect(unwired.playerInBaseSupply).toBe(false);
    expect(unwired.nearRefinery).toBe(false);

    // Draw explicit power cables linking Solar -> Battery -> Refinery -> O2 -> Habitat
    const cables: PowerCableRecord[] = [
      { id: 'c1', fromId: 'sol-1', toId: 'bat-1' },
      { id: 'c2', fromId: 'bat-1', toId: 'ref-1' },
      { id: 'c3', fromId: 'bat-1', toId: 'o2-1' },
      { id: 'c4', fromId: 'o2-1', toId: 'hab-1' },
    ];

    const wired = stepBaseSimulation({
      prevStoredEnergy: 20,
      modules,
      cables,
      playerX: 14,
      playerZ: 15.5,
      dtSec: 0.5,
      sunlightFactor: 1.0,
    });

    expect(wired.networks).toHaveLength(1);
    expect(wired.totalCables).toBe(4);
    expect(wired.anyPowered).toBe(true);
    expect(wired.anyOxygenated).toBe(true);
    expect(wired.poweredModuleIds).toContain('hab-1');
    expect(wired.poweredModuleIds).toContain('ref-1');
    expect(wired.playerInBaseSupply).toBe(true);
    expect(wired.nearRefinery).toBe(true);
    expect(wired.readySettlerCapacity).toBe(4);
    expect(wired.unlockedTechTier).toBe(3);

    // Simulate lunar night (sunlightFactor = 0): Battery energy sustains the wired grid!
    const nightStep = stepBaseSimulation({
      prevStoredEnergy: 40,
      modules,
      cables,
      playerX: 14,
      playerZ: 15.5,
      dtSec: 0.5,
      sunlightFactor: 0,
    });
    expect(nightStep.anyPowered).toBe(true);
    expect(nightStep.storedEnergy).toBeLessThan(40);
  });

  it('unlocks Tech Tier 2 when Tier 1 Solar + Battery are wired, and validates max cable length', () => {
    const modules: PlacedModuleRecord[] = [
      { id: 'sol-1', kind: 'solar_panel', x: 10, y: 0, z: 10, rotationY: 0 },
      { id: 'bat-1', kind: 'battery_bank', x: 15, y: 0, z: 10, rotationY: 0 },
      { id: 'far-1', kind: 'charging_dock', x: 60, y: 0, z: 10, rotationY: 0 },
    ];

    // Unwired Tier 1 stays at Tier 1
    const tier1 = stepBaseSimulation({
      prevStoredEnergy: 0,
      modules: modules.slice(0, 2),
      cables: [],
      playerX: 10,
      playerZ: 10,
      dtSec: 0.5,
      sunlightFactor: 1,
    });
    expect(tier1.unlockedTechTier).toBe(1);

    // Wired Solar + Battery unlocks Tier 2 (Factories)!
    const tier2 = stepBaseSimulation({
      prevStoredEnergy: 0,
      modules: modules.slice(0, 2),
      cables: [{ id: 'c1', fromId: 'sol-1', toId: 'bat-1' }],
      playerX: 15,
      playerZ: 10,
      dtSec: 0.5,
      sunlightFactor: 1,
    });
    expect(tier2.unlockedTechTier).toBe(2);
    expect(tier2.playerInBaseSupply).toBe(true);

    // Cable directly from Starship power terminal is valid when within 26 m
    const toStarship = validatePowerCableConnection({
      fromId: STARSHIP_NODE_ID,
      toId: 'sol-1',
      modules,
      existingCables: [],
    });
    expect(toStarship.valid).toBe(true);

    // Exceeding 26 m span must be rejected with hint to use Power Pylons
    const tooFar = validatePowerCableConnection({
      fromId: 'bat-1',
      toId: 'far-1',
      modules,
      existingCables: [],
    });
    expect(tooFar.valid).toBe(false);
    expect(tooFar.reason).toContain('Strommast');
  });
});
