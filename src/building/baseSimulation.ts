import {
  STARSHIP_BATTERY_CAPACITY,
  STARSHIP_NODE_ID,
  STARSHIP_POWER_GEN_KW,
  STARSHIP_TERMINAL_OFFSET,
} from '../world/StarshipBase';
import { MODULE_CATALOG, type PlacedModuleRecord, type TechTier } from './baseCatalog';
import { PRINTER_BUILD_RADIUS } from './snapping';

/** Maximum distance (m) for a single power cable span between two terminals or pylons. */
export const MAX_CABLE_LENGTH = 26.0;

/** Distance (m) within which a powered Charging Dock / Battery / Base node recharges Optimus. */
export const BASE_SUPPLY_RADIUS = 7.2;

/** Distance (m) within which a powered Tier 2 factory unlocks its recipes. */
export const CRAFTING_STATION_RADIUS = 7.6;

export interface PowerCableRecord {
  id: string;
  fromId: string;
  toId: string;
}

export interface BaseLink {
  id: string;
  fromId: string;
  toId: string;
  powered: boolean;
}

export interface BaseNetworkSnapshot {
  id: string;
  moduleIds: string[];
  includesStarship: boolean;
  powerGenKw: number;
  powerDemandKw: number;
  batteryStored: number;
  batteryCapacity: number;
  batteryPercent: number;
  powered: boolean;
  o2GenRate: number;
  o2DemandRate: number;
  oxygenated: boolean;
}

export interface BaseSimulationState {
  /** Normalized shared battery energy stored across placed base networks (kWh). */
  storedEnergy: number;
  networks: BaseNetworkSnapshot[];
  links: BaseLink[];
  /** IDs of all placed modules that currently have live power via cables. */
  poweredModuleIds: string[];
  /** IDs of all placed modules connected to at least one power cable. */
  connectedModuleIds: string[];
  totalModules: number;
  totalCables: number;
  totalPowerGenKw: number;
  totalPowerDemandKw: number;
  totalBatteryStored: number;
  totalBatteryCapacity: number;
  batteryPercent: number;
  anyPowered: boolean;
  anyOxygenated: boolean;
  /** True once at least one 3D-Drucker (cornerstone) has been placed. */
  has3DPrinter: boolean;
  /** True when the player is within direct build proximity of a placed 3D-Drucker. */
  near3DPrinter: boolean;
  /** Highest unlocked Tech Tier (1 = Robot/Power, 2 = Factories, 3 = Human Settlers). */
  unlockedTechTier: TechTier;
  /** Total human settler capacity provided by powered & oxygenated Tier 3 habitats. */
  readySettlerCapacity: number;
  /** Total built settler capacity (even if unpowered/unoxygenated). */
  totalSettlerCapacity: number;
  playerInBaseSupply: boolean;
  nearRefinery: boolean;
  nearCraftingStation: boolean;
  nearIcePlant: boolean;
}

export function createEmptyBaseSimState(): BaseSimulationState {
  return {
    storedEnergy: 0,
    networks: [],
    links: [],
    poweredModuleIds: [],
    connectedModuleIds: [],
    totalModules: 0,
    totalCables: 0,
    totalPowerGenKw: 0,
    totalPowerDemandKw: 0,
    totalBatteryStored: 0,
    totalBatteryCapacity: 0,
    batteryPercent: 0,
    anyPowered: false,
    anyOxygenated: false,
    has3DPrinter: false,
    near3DPrinter: false,
    unlockedTechTier: 1,
    readySettlerCapacity: 0,
    totalSettlerCapacity: 0,
    playerInBaseSupply: false,
    nearRefinery: false,
    nearCraftingStation: false,
    nearIcePlant: false,
  };
}

export function canonicalCableKey(a: string, b: string): string {
  return a < b ? `${a}<->${b}` : `${b}<->${a}`;
}

export interface CableValidationResult {
  valid: boolean;
  distance: number;
  alreadyConnected: boolean;
  reason: string | null;
}

/**
 * Validates whether a power cable can be drawn between two power nodes (placed modules or 'starship_core').
 */
export function validatePowerCableConnection(params: {
  fromId: string;
  toId: string;
  modules: readonly PlacedModuleRecord[];
  existingCables: readonly PowerCableRecord[];
}): CableValidationResult {
  const { fromId, toId, modules, existingCables } = params;
  if (fromId === toId) {
    return { valid: false, distance: 0, alreadyConnected: false, reason: 'Gleiches Modul gewählt' };
  }

  const getPos = (id: string): { x: number; z: number } | null => {
    if (id === STARSHIP_NODE_ID) {
      return { x: STARSHIP_TERMINAL_OFFSET.x, z: STARSHIP_TERMINAL_OFFSET.z };
    }
    const mod = modules.find((m) => m.id === id);
    return mod ? { x: mod.x, z: mod.z } : null;
  };

  const posA = getPos(fromId);
  const posB = getPos(toId);
  if (!posA || !posB) {
    return { valid: false, distance: 0, alreadyConnected: false, reason: 'Anschluss nicht gefunden' };
  }

  const distance = Math.round(Math.hypot(posA.x - posB.x, posA.z - posB.z) * 10) / 10;
  const key = canonicalCableKey(fromId, toId);
  const alreadyConnected = existingCables.some(
    (c) => canonicalCableKey(c.fromId, c.toId) === key,
  );
  if (alreadyConnected) {
    return {
      valid: false,
      distance,
      alreadyConnected: true,
      reason: 'Leitung bereits vorhanden',
    };
  }

  if (distance > MAX_CABLE_LENGTH) {
    return {
      valid: false,
      distance,
      alreadyConnected: false,
      reason: `Zu weit (${distance} m > ${MAX_CABLE_LENGTH} m — Strommast nutzen!)`,
    };
  }

  return { valid: true, distance, alreadyConnected: false, reason: null };
}

/**
 * Evaluates explicit player-wired power cable networks (including the landed Starship power terminal),
 * steps battery charging/discharging, determines powered & oxygenated modules, computes Tech Tier
 * unlocks (Tier 1 -> Tier 2 -> Tier 3), and checks Optimus proximity to Charging Docks & Factories.
 */
export function stepBaseSimulation(params: {
  prevStoredEnergy: number;
  modules: readonly PlacedModuleRecord[];
  cables?: readonly PowerCableRecord[];
  playerX: number;
  playerZ: number;
  dtSec: number;
  /** Solar illumination factor in [0, 1] (1.0 in daylight, 0.0 in lunar night). */
  sunlightFactor?: number;
}): BaseSimulationState {
  const {
    prevStoredEnergy,
    modules,
    cables = [],
    playerX,
    playerZ,
    dtSec,
    sunlightFactor = 1.0,
  } = params;

  if (modules.length === 0) {
    return createEmptyBaseSimState();
  }

  // Node index 0..modules.length-1 = placed modules; optional node index = modules.length for Starship when wired
  const idToIndex = new Map<string, number>();
  modules.forEach((mod, idx) => idToIndex.set(mod.id, idx));

  const starshipWired = cables.some(
    (c) => c.fromId === STARSHIP_NODE_ID || c.toId === STARSHIP_NODE_ID,
  );
  const starshipIdx = starshipWired ? modules.length : -1;
  if (starshipWired) {
    idToIndex.set(STARSHIP_NODE_ID, starshipIdx);
  }

  const totalNodes = starshipWired ? modules.length + 1 : modules.length;
  const adj: number[][] = Array.from({ length: totalNodes }, () => []);
  const connectedSet = new Set<string>();
  const validCables: PowerCableRecord[] = [];
  const seenCableKeys = new Set<string>();

  for (const cable of cables) {
    const a = idToIndex.get(cable.fromId);
    const b = idToIndex.get(cable.toId);
    if (a === undefined || b === undefined || a === b) continue;
    const key = canonicalCableKey(cable.fromId, cable.toId);
    if (seenCableKeys.has(key)) continue;
    seenCableKeys.add(key);

    adj[a].push(b);
    adj[b].push(a);
    connectedSet.add(cable.fromId);
    connectedSet.add(cable.toId);
    validCables.push(cable);
  }

  // BFS connected components strictly across player-drawn power cables!
  const visited = new Uint8Array(totalNodes);
  const componentLists: number[][] = [];
  const nodeComponentIdx = new Int32Array(totalNodes).fill(-1);

  for (let i = 0; i < totalNodes; i++) {
    if (visited[i]) continue;
    const compId = componentLists.length;
    const queue = [i];
    visited[i] = 1;
    nodeComponentIdx[i] = compId;
    const comp: number[] = [];
    while (queue.length > 0) {
      const cur = queue.shift()!;
      comp.push(cur);
      for (const next of adj[cur]) {
        if (!visited[next]) {
          visited[next] = 1;
          nodeComponentIdx[next] = compId;
          queue.push(next);
        }
      }
    }
    componentLists.push(comp);
  }

  // Distribute total stored energy proportionally across networks by battery capacity
  let totalCapacityAll = starshipWired ? STARSHIP_BATTERY_CAPACITY : 0;
  for (const mod of modules) {
    totalCapacityAll += MODULE_CATALOG[mod.kind].batteryCapacity;
  }
  const clampedPrevEnergy = Math.max(0, Math.min(totalCapacityAll, prevStoredEnergy));
  const initialRatio = totalCapacityAll > 0 ? clampedPrevEnergy / totalCapacityAll : 0;

  const dt = Math.min(Math.max(dtSec, 0), 0.5);
  const networks: BaseNetworkSnapshot[] = [];
  const compPowered: boolean[] = [];
  const poweredModuleSet = new Set<string>();

  let totalPowerGenKw = 0;
  let totalPowerDemandKw = 0;
  let totalBatteryStored = 0;
  let anyPowered = false;
  let anyOxygenated = false;
  let playerInBaseSupply = false;
  let nearRefinery = false;
  let nearCraftingStation = false;
  let nearIcePlant = false;
  let readySettlerCapacity = 0;
  let totalSettlerCapacity = 0;

  let has3DPrinter = false;
  let near3DPrinter = false;
  let hasPoweredSolar = false;
  let hasPoweredBattery = false;
  let hasPoweredTier2Factory = false;

  componentLists.forEach((comp, idx) => {
    let powerGenKw = 0;
    let powerDemandKw = 0;
    let batteryCapacity = 0;
    let o2GenRate = 0;
    let o2DemandRate = 0;
    let includesStarship = false;
    const compModuleIds: string[] = [];

    for (const nodeIdx of comp) {
      if (nodeIdx === starshipIdx) {
        includesStarship = true;
        powerGenKw += STARSHIP_POWER_GEN_KW;
        batteryCapacity += STARSHIP_BATTERY_CAPACITY;
        compModuleIds.push(STARSHIP_NODE_ID);
        continue;
      }
      const mod = modules[nodeIdx];
      const def = MODULE_CATALOG[mod.kind];
      compModuleIds.push(mod.id);
      powerGenKw += def.powerGenKw * sunlightFactor;
      powerDemandKw += def.powerDemandKw;
      batteryCapacity += def.batteryCapacity;
      o2GenRate += def.o2GenRate;
      o2DemandRate += def.o2DemandRate;
      totalSettlerCapacity += def.settlerCapacity;
    }

    const netKw = powerGenKw - powerDemandKw;
    let batteryStored = batteryCapacity * initialRatio;
    if (batteryCapacity > 0) {
      batteryStored = Math.max(0, Math.min(batteryCapacity, batteryStored + netKw * dt));
    }

    // A component is powered only if it actually has generation >= demand or stored battery energy!
    const hasEnergySource = powerGenKw > 0.05 || batteryStored > 0.05;
    const powered =
      powerDemandKw <= 0
        ? hasEnergySource
        : powerGenKw >= powerDemandKw || batteryStored > 0.05;

    compPowered.push(powered);

    const effectiveO2Gen = powered ? o2GenRate : 0;
    const oxygenated = powered && effectiveO2Gen >= o2DemandRate && effectiveO2Gen > 0;

    const batteryPercent =
      batteryCapacity > 0 ? Math.round((batteryStored / batteryCapacity) * 100) : 0;

    networks.push({
      id: `net-${idx + 1}`,
      moduleIds: compModuleIds,
      includesStarship,
      powerGenKw: Math.round(powerGenKw * 10) / 10,
      powerDemandKw: Math.round(powerDemandKw * 10) / 10,
      batteryStored: Math.round(batteryStored * 10) / 10,
      batteryCapacity,
      batteryPercent,
      powered,
      o2GenRate: Math.round(effectiveO2Gen * 10) / 10,
      o2DemandRate: Math.round(o2DemandRate * 10) / 10,
      oxygenated,
    });

    totalPowerGenKw += powerGenKw;
    totalPowerDemandKw += powerDemandKw;
    totalBatteryStored += batteryStored;
    if (powered) anyPowered = true;
    if (oxygenated) anyOxygenated = true;

    // Evaluate per-module status, Tech Tier unlock triggers, and robot proximity
    const hasMultiNodeWire = comp.length >= 2;
    for (const nodeIdx of comp) {
      if (nodeIdx === starshipIdx) continue;
      const mod = modules[nodeIdx];
      const def = MODULE_CATALOG[mod.kind];

      if (powered) {
        poweredModuleSet.add(mod.id);
      }

      // Tech Tier 2 unlock: at least one wired Solar Array + Battery Bank (or Charging Dock) in a powered grid
      if (powered && hasMultiNodeWire && mod.kind === 'solar_panel') {
        hasPoweredSolar = true;
      }
      if (powered && hasMultiNodeWire && (mod.kind === 'battery_bank' || mod.kind === 'charging_dock')) {
        hasPoweredBattery = true;
      }
      // Tech Tier 3 unlock: at least one powered Tier 2 factory (Refinery or Component Factory)
      if (powered && (mod.kind === 'regolith_refinery' || mod.kind === 'crafting_station')) {
        hasPoweredTier2Factory = true;
      }

      if (powered && oxygenated && def.settlerCapacity > 0) {
        readySettlerCapacity += def.settlerCapacity;
      }

      const dist = Math.hypot(playerX - mod.x, playerZ - mod.z);
      if (mod.kind === 'printer_3d') {
        has3DPrinter = true;
        if (dist <= PRINTER_BUILD_RADIUS) {
          near3DPrinter = true;
        }
      }
      // Optimus robot only needs live ELECTRICITY (no O2!) to recharge at powered Charging Docks / Batteries / Habitats
      if (def.providesRobotCharging && powered && dist <= BASE_SUPPLY_RADIUS) {
        playerInBaseSupply = true;
      }
      if (def.providesRefinery && powered && dist <= CRAFTING_STATION_RADIUS) {
        nearRefinery = true;
      }
      if (def.providesCrafting && powered && dist <= CRAFTING_STATION_RADIUS) {
        nearCraftingStation = true;
      }
      if (def.providesIcePlant && powered && dist <= CRAFTING_STATION_RADIUS) {
        nearIcePlant = true;
      }
    }
  });

  // Also allow Tier 2 unlock if a battery/charging dock is wired to Starship OR if Solar + Battery are wired together
  const tier2Unlocked =
    (hasPoweredSolar && hasPoweredBattery) ||
    hasPoweredTier2Factory ||
    modules.some((m) => MODULE_CATALOG[m.kind].tier >= 2);
  const tier3Unlocked =
    hasPoweredTier2Factory || modules.some((m) => MODULE_CATALOG[m.kind].tier === 3);

  const unlockedTechTier: TechTier = tier3Unlocked ? 3 : tier2Unlocked ? 2 : 1;

  const links: BaseLink[] = validCables.map((cable) => {
    const aIdx = idToIndex.get(cable.fromId)!;
    const compId = nodeComponentIdx[aIdx];
    return {
      id: cable.id,
      fromId: cable.fromId,
      toId: cable.toId,
      powered: compId >= 0 ? Boolean(compPowered[compId]) : false,
    };
  });

  return {
    storedEnergy: Math.round(totalBatteryStored * 100) / 100,
    networks,
    links,
    poweredModuleIds: Array.from(poweredModuleSet),
    connectedModuleIds: Array.from(connectedSet),
    totalModules: modules.length,
    totalCables: links.length,
    totalPowerGenKw: Math.round(totalPowerGenKw * 10) / 10,
    totalPowerDemandKw: Math.round(totalPowerDemandKw * 10) / 10,
    totalBatteryStored: Math.round(totalBatteryStored * 10) / 10,
    totalBatteryCapacity: totalCapacityAll,
    batteryPercent:
      totalCapacityAll > 0 ? Math.round((totalBatteryStored / totalCapacityAll) * 100) : 0,
    anyPowered,
    anyOxygenated,
    has3DPrinter,
    near3DPrinter,
    unlockedTechTier,
    readySettlerCapacity,
    totalSettlerCapacity,
    playerInBaseSupply,
    nearRefinery,
    nearCraftingStation,
    nearIcePlant,
  };
}
