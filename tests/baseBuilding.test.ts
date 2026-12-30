import { describe, expect, it } from 'vitest';
import {
  canAffordModule,
  deductModuleCost,
  MODULE_CATALOG,
  MODULES_BY_TIER,
  refundModuleCost,
  type PlacedModuleRecord,
} from '../src/building/baseCatalog';
import {
  computeBuildPlacement,
  findTargetedPowerCable,
  PRINTER_BUILD_RADIUS,
} from '../src/building/snapping';
import {
  stepBaseSimulation,
  validatePowerCableConnection,
  type PowerCableRecord,
} from '../src/building/baseSimulation';
import { createDefaultInventory } from '../src/survival/inventory';
import { STARSHIP_NODE_ID } from '../src/world/StarshipBase';

describe('Modular Base Building, 3D-Drucker Cornerstone, Starship Clearance & Tech Tiers', () => {
  it('requires 3D-Drucker as the Tier 1 cornerstone and enforces direct build proximity (18 m)', () => {
    expect(MODULES_BY_TIER[1][0]).toBe('printer_3d');

    // Cannot build any other module before placing a 3D-Drucker
    const beforePrinter = computeBuildPlacement({
      kind: 'solar_panel',
      aimX: 16,
      aimZ: 10,
      playerX: 10,
      playerZ: 10,
      manualRotationY: 0,
      placedModules: [],
      canAfford: true,
    });
    expect(beforePrinter.valid).toBe(false);
    expect(beforePrinter.reason).toContain('3D-Drucker');

    // The 3D-Drucker itself can be placed freely outside the Starship landing zone
    const placePrinter = computeBuildPlacement({
      kind: 'printer_3d',
      aimX: 14,
      aimZ: 8,
      playerX: 10,
      playerZ: 8,
      manualRotationY: 0,
      placedModules: [],
      canAfford: true,
    });
    expect(placePrinter.valid).toBe(true);

    const printer: PlacedModuleRecord = {
      id: 'printer-1',
      kind: 'printer_3d',
      x: 14,
      y: 0,
      z: 8,
      rotationY: 0,
    };

    // Building within PRINTER_BUILD_RADIUS (18 m) succeeds
    const nearPrinter = computeBuildPlacement({
      kind: 'solar_panel',
      aimX: 22,
      aimZ: 10,
      playerX: 17,
      playerZ: 10,
      manualRotationY: 0,
      placedModules: [printer],
      canAfford: true,
    });
    expect(nearPrinter.valid).toBe(true);

    // Building outside PRINTER_BUILD_RADIUS is rejected
    const farFromPrinter = computeBuildPlacement({
      kind: 'solar_panel',
      aimX: 14 + PRINTER_BUILD_RADIUS + 5,
      aimZ: 8,
      playerX: 14 + PRINTER_BUILD_RADIUS,
      playerZ: 8,
      manualRotationY: 0,
      placedModules: [printer],
      canAfford: true,
    });
    expect(farFromPrinter.valid).toBe(false);
    expect(farFromPrinter.reason).toContain('3D-Drucker');

    // Unpowered 3D-Drucker is tracked as placed, but near3DPrinter requires live power
    const simUnpowered = stepBaseSimulation({
      prevStoredEnergy: 0,
      modules: [printer],
      cables: [],
      playerX: 18,
      playerZ: 10,
      dtSec: 0.1,
    });
    expect(simUnpowered.has3DPrinter).toBe(true);
    expect(simUnpowered.hasPowered3DPrinter).toBe(false);
    expect(simUnpowered.near3DPrinter).toBe(false);

    // Once wired to a Starship port (initially charged battery), 3D-Drucker is powered and active
    const simNearPowered = stepBaseSimulation({
      prevBatteryLevels: { [STARSHIP_NODE_ID]: 200 },
      modules: [printer],
      cables: [{ id: 'c-star', fromId: 'starship_port_1', toId: 'printer-1' }],
      playerX: 18,
      playerZ: 10,
      dtSec: 0.1,
    });
    expect(simNearPowered.has3DPrinter).toBe(true);
    expect(simNearPowered.hasPowered3DPrinter).toBe(true);
    expect(simNearPowered.near3DPrinter).toBe(true);

    const simFar = stepBaseSimulation({
      prevBatteryLevels: { [STARSHIP_NODE_ID]: 200 },
      modules: [printer],
      cables: [{ id: 'c-star', fromId: 'starship_port_1', toId: 'printer-1' }],
      playerX: 60,
      playerZ: 60,
      dtSec: 0.1,
    });
    expect(simFar.has3DPrinter).toBe(true);
    expect(simFar.near3DPrinter).toBe(false);
  });

  it('magnetically snaps an Airlock flush onto a Habitat port and protects the Starship landing apron', () => {
    const printer: PlacedModuleRecord = {
      id: 'printer-1',
      kind: 'printer_3d',
      x: 10,
      y: 0,
      z: 10,
      rotationY: 0,
    };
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
      placedModules: [printer, habitat],
      canAfford: true,
    });

    expect(snapped.snappedToModuleId).toBe('hab-1');
    expect(snapped.x).toBeCloseTo(15, 1);
    expect(snapped.z).toBeCloseTo(13.5, 1);
    expect(snapped.valid).toBe(true);

    // Aiming directly on top of the landed SpaceX Starship (0, 0) must be rejected
    const onStarship = computeBuildPlacement({
      kind: 'printer_3d',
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

  it('includes craftable power_cable, charging docks, and high-cost lunar_rover in Tier 1, and deducts/refunds 100% of resource costs', () => {
    expect(MODULES_BY_TIER[1]).toContain('printer_3d');
    expect(MODULES_BY_TIER[1]).toContain('power_cable');
    expect(MODULES_BY_TIER[1]).toContain('solar_panel');
    expect(MODULES_BY_TIER[1]).toContain('battery_bank');
    expect(MODULES_BY_TIER[1]).toContain('power_pylon');
    expect(MODULES_BY_TIER[1]).toContain('charging_dock');
    expect(MODULES_BY_TIER[1]).toContain('rover_charging_dock');
    expect(MODULES_BY_TIER[1]).toContain('lunar_rover');
    expect(MODULES_BY_TIER[2]).toContain('regolith_refinery');
    expect(MODULES_BY_TIER[2]).toContain('crafting_station');
    expect(MODULES_BY_TIER[2]).toContain('ice_extractor');
    expect(MODULES_BY_TIER[3]).toContain('habitat');
    expect(MODULES_BY_TIER[3]).toContain('hab_dome');
    expect(MODULES_BY_TIER[3]).toContain('hydroponics_bay');
    expect(MODULES_BY_TIER[3]).toContain('med_research_lab');

    // Charging stations and Rover have high resource costs
    expect(MODULE_CATALOG.charging_dock.cost.ore ?? 0).toBeGreaterThanOrEqual(7);
    expect(MODULE_CATALOG.rover_charging_dock.cost.ore ?? 0).toBeGreaterThanOrEqual(8);
    expect(MODULE_CATALOG.rover_charging_dock.cost.regolith ?? 0).toBeGreaterThanOrEqual(8);
    const roverCost = MODULE_CATALOG.lunar_rover.cost;
    expect(roverCost.ore ?? 0).toBeGreaterThanOrEqual(10);
    expect(roverCost.regolith ?? 0).toBeGreaterThanOrEqual(8);

    // Duplicate rover placement is prevented once already built
    const printer: PlacedModuleRecord = {
      id: 'printer-1',
      kind: 'printer_3d',
      x: 15,
      y: 0,
      z: 10,
      rotationY: 0,
    };
    const roverDock: PlacedModuleRecord = {
      id: 'rdock-1',
      kind: 'rover_charging_dock',
      x: 24,
      y: 0,
      z: 15,
      rotationY: 0,
    };
    const duplicateRover = computeBuildPlacement({
      kind: 'lunar_rover',
      aimX: 20,
      aimZ: 10,
      playerX: 14,
      playerZ: 10,
      manualRotationY: 0,
      placedModules: [printer, roverDock],
      canAfford: true,
      roverAlreadyBuilt: true,
    });
    expect(duplicateRover.valid).toBe(false);
    expect(duplicateRover.reason).toContain('bereits gebaut');

    const start = createDefaultInventory();
    expect(canAffordModule(start, 'printer_3d')).toBe(true);
    expect(canAffordModule(start, 'power_cable')).toBe(true);
    expect(canAffordModule(start, 'lunar_rover')).toBe(false);

    const afterCable = deductModuleCost(start, 'power_cable')!;
    expect(afterCable.ore).toBe(start.ore - 1);
    expect(refundModuleCost(afterCable, 'power_cable')).toEqual(start);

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
    // Standing near Habitat/Battery does NOT charge Optimus (only Robot Charging Dock does)
    expect(wired.playerInBaseSupply).toBe(false);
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
    expect(tier2.playerInBaseSupply).toBe(false);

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

describe('Direct Solar vs Battery Night Behavior, Starship Battery Ports, 3D Printer Load & Strict Charging Docks', () => {
  it('cuts power at night for devices wired directly to Solar Panels while Battery-backed devices continue operating with readable side telemetry', () => {
    const modules: PlacedModuleRecord[] = [
      { id: 'sol-direct', kind: 'solar_panel', x: 12, y: 0, z: 10, rotationY: 0 },
      { id: 'ref-direct', kind: 'regolith_refinery', x: 16, y: 0, z: 10, rotationY: 0 },
      { id: 'bat-1', kind: 'battery_bank', x: 30, y: 0, z: 10, rotationY: 0 },
      { id: 'ref-bat', kind: 'regolith_refinery', x: 34, y: 0, z: 10, rotationY: 0 },
    ];
    const cables: PowerCableRecord[] = [
      { id: 'c1', fromId: 'sol-direct', toId: 'ref-direct' },
      { id: 'c2', fromId: 'bat-1', toId: 'ref-bat' },
    ];

    // Daytime: Solar directly powers ref-direct; charged battery powers ref-bat
    const day = stepBaseSimulation({
      prevBatteryLevels: { 'bat-1': 70 },
      modules,
      cables,
      playerX: 0,
      playerZ: 0,
      dtSec: 0.5,
      sunlightFactor: 1.0,
    });
    expect(day.poweredModuleIds).toContain('ref-direct');
    expect(day.poweredModuleIds).toContain('ref-bat');

    // Lunar Night: ref-direct immediately loses function, while ref-bat keeps working on battery charge!
    const night = stepBaseSimulation({
      prevBatteryLevels: day.batteryLevels,
      modules,
      cables,
      playerX: 0,
      playerZ: 0,
      dtSec: 0.5,
      sunlightFactor: 0.0,
    });
    expect(night.poweredModuleIds).not.toContain('ref-direct');
    expect(night.poweredModuleIds).toContain('ref-bat');

    // Battery side telemetry reports accurate Ladezustand (chargePercent) and Auslastung (loadPercent)
    const batStatus = night.batteryStatuses['bat-1'];
    expect(batStatus).toBeDefined();
    expect(batStatus.chargePercent).toBeGreaterThan(0);
    expect(batStatus.chargePercent).toBeLessThan(100);
    expect(batStatus.loadPercent).toBeGreaterThan(0);
    expect(batStatus.demandKw).toBeCloseTo(3.0, 1);
    expect(batStatus.netKw).toBeCloseTo(-3.0, 1);
  });

  it('operates Starship as an initially charged battery with multiple cable connection ports', () => {
    const modules: PlacedModuleRecord[] = [
      { id: 'p1', kind: 'printer_3d', x: 14, y: 0, z: 4, rotationY: 0 },
      { id: 'd1', kind: 'charging_dock', x: -14, y: 0, z: -4, rotationY: 0 },
    ];

    // Connecting two Starship ports to each other is invalid
    const selfWire = validatePowerCableConnection({
      fromId: 'starship_port_1',
      toId: 'starship_port_2',
      modules,
      existingCables: [],
    });
    expect(selfWire.valid).toBe(false);

    // Wiring two different modules to two different Starship ports shares the initially charged Starship battery
    const cables: PowerCableRecord[] = [
      { id: 'c1', fromId: 'starship_port_1', toId: 'p1' },
      { id: 'c2', fromId: 'starship_port_2', toId: 'd1' },
    ];

    const nightSim = stepBaseSimulation({
      prevBatteryLevels: {},
      modules,
      cables,
      playerX: -14,
      playerZ: -4,
      dtSec: 0.5,
      sunlightFactor: 0.0,
    });
    expect(nightSim.poweredModuleIds).toContain('p1');
    expect(nightSim.poweredModuleIds).toContain('d1');
    expect(nightSim.starshipBatteryStored).toBeLessThan(200);
    expect(nightSim.starshipBatteryStored).toBeGreaterThan(190);
    expect(nightSim.totalPowerGenKw).toBe(0);

    // During lunar day (sunlightFactor = 1), Starship hull-mounted solar cells recharge its depleted battery
    const dayWiredRecharge = stepBaseSimulation({
      prevBatteryLevels: { [STARSHIP_NODE_ID]: 100 },
      modules,
      cables,
      playerX: -14,
      playerZ: -4,
      dtSec: 0.5,
      sunlightFactor: 1.0,
    });
    expect(dayWiredRecharge.totalPowerGenKw).toBeGreaterThan(0);
    expect(dayWiredRecharge.starshipBatteryStored).toBeGreaterThan(100);

    // Even when unwired (no modules placed yet), Starship hull solar cells recharge its battery in sunlight
    const dayUnwiredRecharge = stepBaseSimulation({
      prevBatteryLevels: { [STARSHIP_NODE_ID]: 100 },
      modules: [],
      cables: [],
      playerX: 0,
      playerZ: 0,
      dtSec: 0.5,
      sunlightFactor: 1.0,
    });
    expect(dayUnwiredRecharge.starshipBatteryStored).toBeGreaterThan(100);
    expect(dayUnwiredRecharge.batteryStatuses[STARSHIP_NODE_ID].genKw).toBeGreaterThan(0);
  });

  it('draws light idle power on 3D-Drucker and spikes sharply during active production, and blocks unpowered printing', () => {
    const printer: PlacedModuleRecord = {
      id: 'printer-1',
      kind: 'printer_3d',
      x: 14,
      y: 0,
      z: 4,
      rotationY: 0,
    };

    // Unpowered 3D-Drucker blocks building new modules
    const blockedUnpowered = computeBuildPlacement({
      kind: 'solar_panel',
      aimX: 20,
      aimZ: 4,
      playerX: 16,
      playerZ: 4,
      manualRotationY: 0,
      placedModules: [printer],
      canAfford: true,
      poweredModuleIds: [],
    });
    expect(blockedUnpowered.valid).toBe(false);
    expect(blockedUnpowered.reason).toContain('Strom');

    const cables: PowerCableRecord[] = [{ id: 'c1', fromId: 'starship_port_1', toId: 'printer-1' }];
    const idleSim = stepBaseSimulation({
      prevBatteryLevels: { [STARSHIP_NODE_ID]: 200 },
      modules: [printer],
      cables,
      playerX: 14,
      playerZ: 4,
      activePrinterIds: [],
      dtSec: 0.5,
      sunlightFactor: 0.0,
    });
    const activeSim = stepBaseSimulation({
      prevBatteryLevels: { [STARSHIP_NODE_ID]: 200 },
      modules: [printer],
      cables,
      playerX: 14,
      playerZ: 4,
      activePrinterIds: ['printer-1'],
      dtSec: 0.5,
      sunlightFactor: 0.0,
    });

    expect(idleSim.totalPowerDemandKw).toBeGreaterThan(0);
    expect(idleSim.totalPowerDemandKw).toBeLessThan(1.0);
    expect(activeSim.totalPowerDemandKw).toBeGreaterThan(idleSim.totalPowerDemandKw * 5);
  });

  it('enforces 1x free starter Robot Dock, Rover Dock prerequisite before Rover, and strict on-pad charging for Robot and Rover', () => {
    // 1. Free starter Robot Charging Dock can be placed immediately at game start without a 3D printer or resources
    const freeStarterDock = computeBuildPlacement({
      kind: 'charging_dock',
      aimX: 14,
      aimZ: 4,
      playerX: 10,
      playerZ: 4,
      manualRotationY: 0,
      placedModules: [],
      canAfford: false,
      starterRobotDockAvailable: true,
    });
    expect(freeStarterDock.valid).toBe(true);

    // After starter dock is used, building another Robot Charging Dock requires 3D printer & high resources
    const secondDock = computeBuildPlacement({
      kind: 'charging_dock',
      aimX: 14,
      aimZ: 4,
      playerX: 10,
      playerZ: 4,
      manualRotationY: 0,
      placedModules: [],
      canAfford: false,
      starterRobotDockAvailable: false,
    });
    expect(secondDock.valid).toBe(false);

    // 2. Lunar Rover cannot be built before a Rover Charging Station is built
    const printer: PlacedModuleRecord = {
      id: 'printer-1',
      kind: 'printer_3d',
      x: 14,
      y: 0,
      z: 4,
      rotationY: 0,
    };
    const roverWithoutDock = computeBuildPlacement({
      kind: 'lunar_rover',
      aimX: 20,
      aimZ: 4,
      playerX: 15,
      playerZ: 4,
      manualRotationY: 0,
      placedModules: [printer],
      canAfford: true,
      poweredModuleIds: ['printer-1'],
    });
    expect(roverWithoutDock.valid).toBe(false);
    expect(roverWithoutDock.reason).toContain('Rover-Ladestation');

    // 3. Strict on-pad charging for Robot and Rover
    const robotDock: PlacedModuleRecord = {
      id: 'rd-1',
      kind: 'charging_dock',
      x: 14,
      y: 0,
      z: 10,
      rotationY: 0,
    };
    const roverDock: PlacedModuleRecord = {
      id: 'rv-1',
      kind: 'rover_charging_dock',
      x: 22,
      y: 0,
      z: 10,
      rotationY: 0,
    };
    const cables: PowerCableRecord[] = [
      { id: 'c1', fromId: 'starship_port_1', toId: 'rd-1' },
      { id: 'c2', fromId: 'rd-1', toId: 'rv-1' },
    ];

    // Directly on their respective pads -> both charge
    const onPads = stepBaseSimulation({
      prevBatteryLevels: { [STARSHIP_NODE_ID]: 200 },
      modules: [robotDock, roverDock],
      cables,
      playerX: 14.2,
      playerZ: 10.3,
      roverX: 22.5,
      roverZ: 10.4,
      dtSec: 0.2,
      sunlightFactor: 0.0,
    });
    expect(onPads.playerInBaseSupply).toBe(true);
    expect(onPads.roverOnChargingDock).toBe(true);

    // Standing 4m off the pad (or swapped onto each other's pads) -> neither charges!
    const offPads = stepBaseSimulation({
      prevBatteryLevels: { [STARSHIP_NODE_ID]: 200 },
      modules: [robotDock, roverDock],
      cables,
      playerX: 22.0,
      playerZ: 10.0,
      roverX: 14.0,
      roverZ: 10.0,
      dtSec: 0.2,
      sunlightFactor: 0.0,
    });
    expect(offPads.playerInBaseSupply).toBe(false);
    expect(offPads.roverOnChargingDock).toBe(false);
  });

  it('scales battery charging and discharging rates proportionally across multiple solar panels, batteries, and devices', () => {
    const sol1: PlacedModuleRecord = { id: 's1', kind: 'solar_panel', x: 10, y: 0, z: 10, rotationY: 0 };
    const sol2: PlacedModuleRecord = { id: 's2', kind: 'solar_panel', x: 14, y: 0, z: 10, rotationY: 0 };
    const bat1: PlacedModuleRecord = { id: 'b1', kind: 'battery_bank', x: 10, y: 0, z: 15, rotationY: 0 };
    const bat2: PlacedModuleRecord = { id: 'b2', kind: 'battery_bank', x: 14, y: 0, z: 15, rotationY: 0 };
    const ref1: PlacedModuleRecord = { id: 'r1', kind: 'regolith_refinery', x: 10, y: 0, z: 20, rotationY: 0 };
    const ref2: PlacedModuleRecord = { id: 'r2', kind: 'regolith_refinery', x: 14, y: 0, z: 20, rotationY: 0 };

    // 1 Solar -> 1 Battery: +7.0 kW into b1
    const oneSolarOneBat = stepBaseSimulation({
      prevBatteryLevels: { b1: 0 },
      modules: [sol1, bat1],
      cables: [{ id: 'c1', fromId: 's1', toId: 'b1' }],
      playerX: 0,
      playerZ: 0,
      dtSec: 0.5,
      sunlightFactor: 1.0,
    });
    expect(oneSolarOneBat.batteryStatuses.b1.netKw).toBeCloseTo(7.0, 1);
    const delta1S1B = oneSolarOneBat.batteryLevels.b1;

    // 1 Solar -> 2 Batteries: each battery charges at half speed (+3.5 kW each)
    const oneSolarTwoBats = stepBaseSimulation({
      prevBatteryLevels: { b1: 0, b2: 0 },
      modules: [sol1, bat1, bat2],
      cables: [
        { id: 'c1', fromId: 's1', toId: 'b1' },
        { id: 'c2', fromId: 's1', toId: 'b2' },
      ],
      playerX: 0,
      playerZ: 0,
      dtSec: 0.5,
      sunlightFactor: 1.0,
    });
    expect(oneSolarTwoBats.batteryStatuses.b1.netKw).toBeCloseTo(3.5, 1);
    expect(oneSolarTwoBats.batteryStatuses.b2.netKw).toBeCloseTo(3.5, 1);
    expect(oneSolarTwoBats.batteryLevels.b1).toBeCloseTo(delta1S1B * 0.5, 2);
    expect(oneSolarTwoBats.batteryLevels.b2).toBeCloseTo(delta1S1B * 0.5, 2);

    // 2 Solars -> 1 Battery: charges twice as fast (+14.0 kW)
    const twoSolarsOneBat = stepBaseSimulation({
      prevBatteryLevels: { b1: 0 },
      modules: [sol1, sol2, bat1],
      cables: [
        { id: 'c1', fromId: 's1', toId: 'b1' },
        { id: 'c2', fromId: 's2', toId: 'b1' },
      ],
      playerX: 0,
      playerZ: 0,
      dtSec: 0.5,
      sunlightFactor: 1.0,
    });
    expect(twoSolarsOneBat.batteryStatuses.b1.netKw).toBeCloseTo(14.0, 1);
    expect(twoSolarsOneBat.batteryLevels.b1).toBeCloseTo(delta1S1B * 2, 2);

    // 2 Devices (-6.0 kW) -> 2 Batteries at night: each battery shares half the load (-3.0 kW each)
    const twoDevsTwoBats = stepBaseSimulation({
      prevBatteryLevels: { b1: 80, b2: 40 },
      modules: [bat1, bat2, ref1, ref2],
      cables: [
        { id: 'c1', fromId: 'b1', toId: 'r1' },
        { id: 'c2', fromId: 'b2', toId: 'r2' },
        { id: 'c3', fromId: 'b1', toId: 'b2' },
      ],
      playerX: 0,
      playerZ: 0,
      dtSec: 0.5,
      sunlightFactor: 0.0,
    });
    expect(twoDevsTwoBats.batteryStatuses.b1.netKw).toBeCloseTo(-3.0, 1);
    expect(twoDevsTwoBats.batteryStatuses.b2.netKw).toBeCloseTo(-3.0, 1);
    // Batteries preserve their individual charge levels without teleporting energy between them
    expect(twoDevsTwoBats.batteryLevels.b1).toBeCloseTo(78.5, 1);
    expect(twoDevsTwoBats.batteryLevels.b2).toBeCloseTo(38.5, 1);
  });

  it('targets a hanging 3D power cable directly via raycast for removal', () => {
    const modules: PlacedModuleRecord[] = [
      { id: 's1', kind: 'solar_panel', x: 10, y: 0, z: 10, rotationY: 0 },
      { id: 'b1', kind: 'battery_bank', x: 20, y: 0, z: 10, rotationY: 0 },
    ];
    const cables: PowerCableRecord[] = [{ id: 'cab-1', fromId: 's1', toId: 'b1' }];

    // Midpoint of cable between (10, 1.45, 10) and (20, 1.75, 10) with sag ~0.65m is around (15, 0.95, 10)
    const hit = findTargetedPowerCable(
      { x: 15, y: 0.95, z: 5 },
      { x: 0, y: 0, z: 1 },
      cables,
      modules,
      0,
    );
    expect(hit).not.toBeNull();
    expect(hit?.id).toBe('cab-1');
    expect(hit?.fromId).toBe('s1');
    expect(hit?.toId).toBe('b1');

    // Ray pointing away does not hit
    const miss = findTargetedPowerCable(
      { x: 15, y: 0.95, z: 5 },
      { x: 0, y: 0, z: -1 },
      cables,
      modules,
      0,
    );
    expect(miss).toBeNull();
  });
});
