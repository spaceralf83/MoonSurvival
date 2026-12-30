import {
  getStarshipPortOffset,
  isStarshipNodeId,
  STARSHIP_BATTERY_CAPACITY,
  STARSHIP_INITIAL_CHARGE,
  STARSHIP_NODE_ID,
  STARSHIP_POWER_GEN_KW,
  STARSHIP_RATED_LOAD_KW,
  STARSHIP_SOLAR_GEN_KW,
} from '../world/StarshipBase';
import { MODULE_CATALOG, type PlacedModuleRecord, type TechTier } from './baseCatalog';
import { PRINTER_BUILD_RADIUS } from './snapping';

/** Maximum distance (m) for a single power cable span between two terminals or pylons. */
export const MAX_CABLE_LENGTH = 26.0;

/** Direct on-pad radius (m) for the Optimus robot to charge on a powered Robot Charging Station. */
export const ROBOT_DOCK_CHARGE_RADIUS = 1.55;

/** Direct on-pad radius (m) for the Lunar Rover to charge on a powered Rover Charging Station. */
export const ROVER_DOCK_CHARGE_RADIUS = 2.6;

/** Legacy alias retained for imports; robot charging now strictly uses ROBOT_DOCK_CHARGE_RADIUS. */
export const BASE_SUPPLY_RADIUS = ROBOT_DOCK_CHARGE_RADIUS;

/** Distance (m) within which a powered Tier 2 factory unlocks its recipes. */
export const CRAFTING_STATION_RADIUS = 7.6;

/** Rated continuous load (kW) per Battery Bank used to compute side-panel load utilization (%). */
export const BATTERY_RATED_LOAD_KW = 10.0;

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

export interface BatteryNodeStatus {
  id: string;
  stored: number;
  capacity: number;
  chargePercent: number;
  /** Load utilization percentage [0..100] of this battery's connected grid. */
  loadPercent: number;
  /** Net power flow on this battery's grid in kW (>0 charging, <0 discharging). */
  netKw: number;
  /** Total demand on this battery's grid in kW. */
  demandKw: number;
  /** Total generation on this battery's grid in kW. */
  genKw: number;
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
  /** Sum of stored battery energy across placed base battery banks (+ Starship when wired), in kWh. */
  storedEnergy: number;
  /** Per-battery stored energy map (kWh), keyed by module ID and STARSHIP_NODE_ID. */
  batteryLevels: Record<string, number>;
  /** Per-battery live telemetry for 3D side displays and HUD. */
  batteryStatuses: Record<string, BatteryNodeStatus>;
  /** Landed Starship internal battery telemetry. */
  starshipBatteryStored: number;
  starshipBatteryCapacity: number;
  starshipBatteryPercent: number;
  networks: BaseNetworkSnapshot[];
  links: BaseLink[];
  /** IDs of all placed modules that currently have live power via cables. */
  poweredModuleIds: string[];
  /** IDs of all placed modules connected to at least one power cable. */
  connectedModuleIds: string[];
  /** IDs of 3D printers currently in elevated active production mode. */
  activePrinterIds: string[];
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
  /** True when at least one placed 3D-Drucker currently has live power. */
  hasPowered3DPrinter: boolean;
  /** True when the player is within direct build proximity of a powered 3D-Drucker. */
  near3DPrinter: boolean;
  /** True once at least one Rover Charging Station has been built. */
  hasRoverChargingDock: boolean;
  /** Highest unlocked Tech Tier (1 = Robot/Power, 2 = Factories, 3 = Human Settlers). */
  unlockedTechTier: TechTier;
  /** Total human settler capacity provided by powered & oxygenated Tier 3 habitats. */
  readySettlerCapacity: number;
  /** Total built settler capacity (even if unpowered/unoxygenated). */
  totalSettlerCapacity: number;
  /** True ONLY when Optimus stands directly on a powered Robot Charging Station. */
  playerInBaseSupply: boolean;
  /** True ONLY when the Lunar Rover is parked directly on a powered Rover Charging Station. */
  roverOnChargingDock: boolean;
  nearRefinery: boolean;
  nearCraftingStation: boolean;
  nearIcePlant: boolean;
}

export function createEmptyBaseSimState(
  starshipStored: number = STARSHIP_INITIAL_CHARGE,
  starshipSolarGenKw = 0,
): BaseSimulationState {
  const clampedStarship = Math.max(0, Math.min(STARSHIP_BATTERY_CAPACITY, starshipStored));
  const starshipPct =
    STARSHIP_BATTERY_CAPACITY > 0
      ? Math.round((clampedStarship / STARSHIP_BATTERY_CAPACITY) * 100)
      : 0;
  const roundedGen = Math.round(starshipSolarGenKw * 10) / 10;
  return {
    storedEnergy: 0,
    batteryLevels: { [STARSHIP_NODE_ID]: Math.round(clampedStarship * 100) / 100 },
    batteryStatuses: {
      [STARSHIP_NODE_ID]: {
        id: STARSHIP_NODE_ID,
        stored: Math.round(clampedStarship * 10) / 10,
        capacity: STARSHIP_BATTERY_CAPACITY,
        chargePercent: starshipPct,
        loadPercent: 0,
        netKw: roundedGen,
        demandKw: 0,
        genKw: roundedGen,
        powered: clampedStarship > 0.05 || roundedGen > 0.05,
      },
    },
    starshipBatteryStored: Math.round(clampedStarship * 10) / 10,
    starshipBatteryCapacity: STARSHIP_BATTERY_CAPACITY,
    starshipBatteryPercent: starshipPct,
    networks: [],
    links: [],
    poweredModuleIds: [],
    connectedModuleIds: [],
    activePrinterIds: [],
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
    hasPowered3DPrinter: false,
    near3DPrinter: false,
    hasRoverChargingDock: false,
    unlockedTechTier: 1,
    readySettlerCapacity: 0,
    totalSettlerCapacity: 0,
    playerInBaseSupply: false,
    roverOnChargingDock: false,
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
 * Validates whether a power cable can be drawn between two power nodes (placed modules or any Starship port).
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
  if (isStarshipNodeId(fromId) && isStarshipNodeId(toId)) {
    return {
      valid: false,
      distance: 0,
      alreadyConnected: false,
      reason: 'Beide Anschlüsse gehören zum Starship',
    };
  }

  const getPos = (id: string): { x: number; z: number } | null => {
    if (isStarshipNodeId(id)) {
      const off = getStarshipPortOffset(id);
      return { x: off.x, z: off.z };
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
 * Evaluates explicit player-wired power cable networks (including all landed Starship power ports),
 * steps per-battery charging/discharging, models direct solar vs battery night behavior,
 * computes 3D printer idle vs active production power draw, determines powered & oxygenated modules,
 * evaluates Tech Tier unlocks, and enforces strict on-pad Robot & Rover charging.
 */
export function stepBaseSimulation(params: {
  prevStoredEnergy?: number;
  prevBatteryLevels?: Readonly<Record<string, number>>;
  modules: readonly PlacedModuleRecord[];
  cables?: readonly PowerCableRecord[];
  playerX: number;
  playerZ: number;
  roverX?: number;
  roverZ?: number;
  activePrinterIds?: readonly string[];
  dtSec: number;
  /** Solar illumination factor in [0, 1] (1.0 in daylight, 0.0 in lunar night). */
  sunlightFactor?: number;
}): BaseSimulationState {
  const {
    prevStoredEnergy = 0,
    prevBatteryLevels,
    modules,
    cables = [],
    playerX,
    playerZ,
    roverX,
    roverZ,
    activePrinterIds = [],
    dtSec,
    sunlightFactor = 1.0,
  } = params;

  const dt = Math.min(Math.max(dtSec, 0), 0.5);
  const starshipSolarGenKw = STARSHIP_SOLAR_GEN_KW * Math.max(0, Math.min(1, sunlightFactor));
  const initialStarshipStored =
    prevBatteryLevels && prevBatteryLevels[STARSHIP_NODE_ID] !== undefined
      ? Math.max(0, Math.min(STARSHIP_BATTERY_CAPACITY, prevBatteryLevels[STARSHIP_NODE_ID]))
      : STARSHIP_INITIAL_CHARGE;

  if (modules.length === 0) {
    const rechargedStarship = Math.min(
      STARSHIP_BATTERY_CAPACITY,
      initialStarshipStored + starshipSolarGenKw * dt,
    );
    return createEmptyBaseSimState(rechargedStarship, starshipSolarGenKw);
  }

  const activePrinterSet = new Set(activePrinterIds);

  // Node index 0..modules.length-1 = placed modules; optional node index = modules.length for Starship when wired
  const idToIndex = new Map<string, number>();
  modules.forEach((mod, idx) => idToIndex.set(mod.id, idx));

  const starshipWired = cables.some(
    (c) => isStarshipNodeId(c.fromId) || isStarshipNodeId(c.toId),
  );
  const starshipIdx = starshipWired ? modules.length : -1;

  const resolveNodeIndex = (id: string): number | undefined => {
    if (isStarshipNodeId(id)) {
      return starshipWired ? starshipIdx : undefined;
    }
    return idToIndex.get(id);
  };

  const totalNodes = starshipWired ? modules.length + 1 : modules.length;
  const adj: number[][] = Array.from({ length: totalNodes }, () => []);
  const connectedSet = new Set<string>();
  const validCables: PowerCableRecord[] = [];
  const seenCableKeys = new Set<string>();

  for (const cable of cables) {
    const a = resolveNodeIndex(cable.fromId);
    const b = resolveNodeIndex(cable.toId);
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

  // BFS connected components strictly across player-drawn power cables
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

  // Resolve per-battery starting energy (supports both per-node map & legacy prevStoredEnergy)
  let totalCapacityAll = starshipWired ? STARSHIP_BATTERY_CAPACITY : 0;
  for (const mod of modules) {
    totalCapacityAll += MODULE_CATALOG[mod.kind].batteryCapacity;
  }

  const nodePrevEnergy = new Map<string, number>();
  if (prevBatteryLevels) {
    nodePrevEnergy.set(STARSHIP_NODE_ID, initialStarshipStored);
    for (const mod of modules) {
      const cap = MODULE_CATALOG[mod.kind].batteryCapacity;
      if (cap > 0) {
        const stored = prevBatteryLevels[mod.id] ?? 0;
        nodePrevEnergy.set(mod.id, Math.max(0, Math.min(cap, stored)));
      }
    }
  } else {
    const clampedPrevEnergy = Math.max(0, Math.min(totalCapacityAll, prevStoredEnergy));
    const initialRatio = totalCapacityAll > 0 ? clampedPrevEnergy / totalCapacityAll : 0;
    nodePrevEnergy.set(
      STARSHIP_NODE_ID,
      starshipWired ? STARSHIP_BATTERY_CAPACITY * initialRatio : STARSHIP_INITIAL_CHARGE,
    );
    for (const mod of modules) {
      const cap = MODULE_CATALOG[mod.kind].batteryCapacity;
      if (cap > 0) {
        nodePrevEnergy.set(mod.id, cap * initialRatio);
      }
    }
  }

  const networks: BaseNetworkSnapshot[] = [];
  const compPowered: boolean[] = [];
  const poweredModuleSet = new Set<string>();
  const nextBatteryLevels: Record<string, number> = {
    [STARSHIP_NODE_ID]: Math.round((nodePrevEnergy.get(STARSHIP_NODE_ID) ?? initialStarshipStored) * 100) / 100,
  };
  const batteryStatuses: Record<string, BatteryNodeStatus> = {};

  let totalPowerGenKw = 0;
  let totalPowerDemandKw = 0;
  let totalBatteryStored = 0;
  let anyPowered = false;
  let anyOxygenated = false;
  let playerInBaseSupply = false;
  let roverOnChargingDock = false;
  let nearRefinery = false;
  let nearCraftingStation = false;
  let nearIcePlant = false;
  let readySettlerCapacity = 0;
  let totalSettlerCapacity = 0;

  let has3DPrinter = false;
  let hasPowered3DPrinter = false;
  let near3DPrinter = false;
  let hasRoverChargingDock = false;
  let hasPoweredSolar = false;
  let hasPoweredBattery = false;
  let hasPoweredTier2Factory = false;

  componentLists.forEach((comp, idx) => {
    let powerGenKw = 0;
    let powerDemandKw = 0;
    let batteryCapacity = 0;
    let batteryStored = 0;
    let ratedLoadKw = 0;
    let o2GenRate = 0;
    let o2DemandRate = 0;
    let includesStarship = false;
    const compModuleIds: string[] = [];
    const compBatteryNodes: Array<{ id: string; capacity: number }> = [];

    for (const nodeIdx of comp) {
      if (nodeIdx === starshipIdx) {
        includesStarship = true;
        powerGenKw += STARSHIP_POWER_GEN_KW + starshipSolarGenKw;
        batteryCapacity += STARSHIP_BATTERY_CAPACITY;
        batteryStored += nodePrevEnergy.get(STARSHIP_NODE_ID) ?? initialStarshipStored;
        ratedLoadKw += STARSHIP_RATED_LOAD_KW;
        compBatteryNodes.push({ id: STARSHIP_NODE_ID, capacity: STARSHIP_BATTERY_CAPACITY });
        compModuleIds.push(STARSHIP_NODE_ID);
        continue;
      }
      const mod = modules[nodeIdx];
      const def = MODULE_CATALOG[mod.kind];
      compModuleIds.push(mod.id);
      powerGenKw += def.powerGenKw * sunlightFactor;

      const isActivePrinter = mod.kind === 'printer_3d' && activePrinterSet.has(mod.id);
      const moduleDemand = isActivePrinter
        ? (def.activePowerDemandKw ?? def.powerDemandKw)
        : def.powerDemandKw;
      powerDemandKw += moduleDemand;

      if (def.batteryCapacity > 0) {
        batteryCapacity += def.batteryCapacity;
        batteryStored += nodePrevEnergy.get(mod.id) ?? 0;
        ratedLoadKw += BATTERY_RATED_LOAD_KW;
        compBatteryNodes.push({ id: mod.id, capacity: def.batteryCapacity });
      }
      o2GenRate += def.o2GenRate;
      o2DemandRate += def.o2DemandRate;
      totalSettlerCapacity += def.settlerCapacity;
    }

    const netKw = powerGenKw - powerDemandKw;
    const perBatteryNetKw = new Map<string, number>();
    const perBatteryStored = new Map<string, number>();
    const perBatteryDemandKw = new Map<string, number>();
    const perBatteryLoadPct = new Map<string, number>();

    for (const bNode of compBatteryNodes) {
      const prevVal = nodePrevEnergy.get(bNode.id) ?? 0;
      perBatteryStored.set(bNode.id, prevVal);
      perBatteryNetKw.set(bNode.id, 0);
      perBatteryDemandKw.set(bNode.id, 0);
      perBatteryLoadPct.set(bNode.id, 0);
    }

    if (compBatteryNodes.length > 0) {
      if (netKw > 0.0001) {
        // Distribute net charging power across non-full batteries proportionally by capacity (with overflow)
        let remainingKw = netKw;
        const active = new Set(compBatteryNodes.map((b) => b.id));
        for (let iter = 0; iter < compBatteryNodes.length && remainingKw > 0.0001; iter++) {
          let activeCap = 0;
          for (const bNode of compBatteryNodes) {
            if (!active.has(bNode.id)) continue;
            const cur = perBatteryStored.get(bNode.id) ?? 0;
            if (cur >= bNode.capacity - 1e-6) {
              active.delete(bNode.id);
              continue;
            }
            activeCap += bNode.capacity;
          }
          if (activeCap <= 0) break;

          let overflowKw = 0;
          for (const bNode of compBatteryNodes) {
            if (!active.has(bNode.id)) continue;
            const shareKw = remainingKw * (bNode.capacity / activeCap);
            const cur = perBatteryStored.get(bNode.id) ?? 0;
            const headroom = bNode.capacity - cur;
            const maxAcceptKw = dt > 0 ? headroom / dt : shareKw;
            if (dt > 0 && shareKw > maxAcceptKw) {
              perBatteryStored.set(bNode.id, bNode.capacity);
              perBatteryNetKw.set(bNode.id, (perBatteryNetKw.get(bNode.id) ?? 0) + maxAcceptKw);
              overflowKw += shareKw - maxAcceptKw;
              active.delete(bNode.id);
            } else {
              perBatteryStored.set(bNode.id, Math.min(bNode.capacity, cur + shareKw * dt));
              perBatteryNetKw.set(bNode.id, (perBatteryNetKw.get(bNode.id) ?? 0) + shareKw);
            }
          }
          remainingKw = overflowKw;
        }
      } else if (netKw < -0.0001) {
        // Distribute net discharging power across non-empty batteries proportionally by capacity (with overflow)
        let remainingDrawKw = -netKw;
        const active = new Set(compBatteryNodes.map((b) => b.id));
        for (let iter = 0; iter < compBatteryNodes.length && remainingDrawKw > 0.0001; iter++) {
          let activeCap = 0;
          for (const bNode of compBatteryNodes) {
            if (!active.has(bNode.id)) continue;
            const cur = perBatteryStored.get(bNode.id) ?? 0;
            if (cur <= 1e-6) {
              active.delete(bNode.id);
              continue;
            }
            activeCap += bNode.capacity;
          }
          if (activeCap <= 0) break;

          let overflowDrawKw = 0;
          for (const bNode of compBatteryNodes) {
            if (!active.has(bNode.id)) continue;
            const shareDrawKw = remainingDrawKw * (bNode.capacity / activeCap);
            const cur = perBatteryStored.get(bNode.id) ?? 0;
            const maxSupplyKw = dt > 0 ? cur / dt : shareDrawKw;
            if (dt > 0 && shareDrawKw > maxSupplyKw) {
              perBatteryStored.set(bNode.id, 0);
              perBatteryNetKw.set(bNode.id, (perBatteryNetKw.get(bNode.id) ?? 0) - maxSupplyKw);
              overflowDrawKw += shareDrawKw - maxSupplyKw;
              active.delete(bNode.id);
            } else {
              perBatteryStored.set(bNode.id, Math.max(0, cur - shareDrawKw * dt));
              perBatteryNetKw.set(bNode.id, (perBatteryNetKw.get(bNode.id) ?? 0) - shareDrawKw);
            }
          }
          remainingDrawKw = overflowDrawKw;
        }
      }

      // Compute per-battery demand share & load utilization (%)
      for (const bNode of compBatteryNodes) {
        const nodeRatedKw =
          bNode.id === STARSHIP_NODE_ID ? STARSHIP_RATED_LOAD_KW : BATTERY_RATED_LOAD_KW;
        const loadShare = ratedLoadKw > 0 ? nodeRatedKw / ratedLoadKw : 0;
        const nodeDemandKw = powerDemandKw * loadShare;
        perBatteryDemandKw.set(bNode.id, nodeDemandKw);
        perBatteryLoadPct.set(
          bNode.id,
          nodeRatedKw > 0 ? Math.min(100, Math.round((nodeDemandKw / nodeRatedKw) * 100)) : 0,
        );
      }

      batteryStored = 0;
      for (const bNode of compBatteryNodes) {
        batteryStored += perBatteryStored.get(bNode.id) ?? 0;
      }
    }

    // Direct solar: loses power immediately at night (sunlightFactor = 0 -> powerGenKw = 0 < demand).
    // With battery (or Starship): remains powered as long as any battery in the grid still has charge!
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

    for (const bNode of compBatteryNodes) {
      const nodeStored = perBatteryStored.get(bNode.id) ?? 0;
      const nodeNetKw = perBatteryNetKw.get(bNode.id) ?? 0;
      const nodeDemandKw = perBatteryDemandKw.get(bNode.id) ?? 0;
      const nodeLoadPct = perBatteryLoadPct.get(bNode.id) ?? 0;
      const roundedStored = Math.round(nodeStored * 100) / 100;
      nextBatteryLevels[bNode.id] = roundedStored;
      batteryStatuses[bNode.id] = {
        id: bNode.id,
        stored: Math.round(nodeStored * 10) / 10,
        capacity: bNode.capacity,
        chargePercent: bNode.capacity > 0 ? Math.round((nodeStored / bNode.capacity) * 100) : 0,
        loadPercent: nodeLoadPct,
        netKw: Math.round(nodeNetKw * 10) / 10,
        demandKw: Math.round(nodeDemandKw * 10) / 10,
        genKw:
          bNode.id === STARSHIP_NODE_ID
            ? Math.round(starshipSolarGenKw * 10) / 10
            : Math.round((powerGenKw * (bNode.capacity / Math.max(1, batteryCapacity))) * 10) / 10,
        powered,
      };
    }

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

    // Evaluate per-module status, Tech Tier unlock triggers, and strict on-pad charging
    const hasMultiNodeWire = comp.length >= 2;
    for (const nodeIdx of comp) {
      if (nodeIdx === starshipIdx) continue;
      const mod = modules[nodeIdx];
      const def = MODULE_CATALOG[mod.kind];

      if (powered) {
        poweredModuleSet.add(mod.id);
      }

      if (mod.kind === 'rover_charging_dock') {
        hasRoverChargingDock = true;
      }

      // Tech Tier 2 unlock: at least one wired Solar Array + Battery Bank in a powered grid
      if (powered && hasMultiNodeWire && mod.kind === 'solar_panel') {
        hasPoweredSolar = true;
      }
      if (powered && hasMultiNodeWire && mod.kind === 'battery_bank') {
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
        if (powered) {
          hasPowered3DPrinter = true;
          if (dist <= PRINTER_BUILD_RADIUS) {
            near3DPrinter = true;
          }
        }
      }

      // Optimus robot ONLY recharges when standing directly on a powered Robot Charging Station
      if (def.providesRobotCharging && powered && dist <= ROBOT_DOCK_CHARGE_RADIUS) {
        playerInBaseSupply = true;
      }

      // Lunar Rover ONLY recharges when parked directly on a powered Rover Charging Station
      if (
        def.providesRoverCharging &&
        powered &&
        roverX !== undefined &&
        roverZ !== undefined &&
        Math.hypot(roverX - mod.x, roverZ - mod.z) <= ROVER_DOCK_CHARGE_RADIUS
      ) {
        roverOnChargingDock = true;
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

  // Ensure Starship battery recharges from its hull-mounted solar cells even when unwired
  if (!batteryStatuses[STARSHIP_NODE_ID]) {
    const prevS = nextBatteryLevels[STARSHIP_NODE_ID] ?? initialStarshipStored;
    const sStored = Math.max(
      0,
      Math.min(STARSHIP_BATTERY_CAPACITY, prevS + starshipSolarGenKw * dt),
    );
    nextBatteryLevels[STARSHIP_NODE_ID] = Math.round(sStored * 100) / 100;
    const roundedGen = Math.round(starshipSolarGenKw * 10) / 10;
    batteryStatuses[STARSHIP_NODE_ID] = {
      id: STARSHIP_NODE_ID,
      stored: Math.round(sStored * 10) / 10,
      capacity: STARSHIP_BATTERY_CAPACITY,
      chargePercent:
        STARSHIP_BATTERY_CAPACITY > 0
          ? Math.round((sStored / STARSHIP_BATTERY_CAPACITY) * 100)
          : 0,
      loadPercent: 0,
      netKw: roundedGen,
      demandKw: 0,
      genKw: roundedGen,
      powered: sStored > 0.05 || roundedGen > 0.05,
    };
  }

  const tier2Unlocked =
    (hasPoweredSolar && hasPoweredBattery) ||
    hasPoweredTier2Factory ||
    modules.some((m) => MODULE_CATALOG[m.kind].tier >= 2);
  const tier3Unlocked =
    hasPoweredTier2Factory || modules.some((m) => MODULE_CATALOG[m.kind].tier === 3);

  const unlockedTechTier: TechTier = tier3Unlocked ? 3 : tier2Unlocked ? 2 : 1;

  const links: BaseLink[] = validCables.map((cable) => {
    const aIdx = resolveNodeIndex(cable.fromId)!;
    const compId = nodeComponentIdx[aIdx];
    return {
      id: cable.id,
      fromId: cable.fromId,
      toId: cable.toId,
      powered: compId >= 0 ? Boolean(compPowered[compId]) : false,
    };
  });

  const starshipStatus = batteryStatuses[STARSHIP_NODE_ID];

  return {
    storedEnergy: Math.round(totalBatteryStored * 100) / 100,
    batteryLevels: nextBatteryLevels,
    batteryStatuses,
    starshipBatteryStored: starshipStatus.stored,
    starshipBatteryCapacity: STARSHIP_BATTERY_CAPACITY,
    starshipBatteryPercent: starshipStatus.chargePercent,
    networks,
    links,
    poweredModuleIds: Array.from(poweredModuleSet),
    connectedModuleIds: Array.from(connectedSet),
    activePrinterIds: Array.from(activePrinterSet),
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
    hasPowered3DPrinter,
    near3DPrinter,
    hasRoverChargingDock,
    unlockedTechTier,
    readySettlerCapacity,
    totalSettlerCapacity,
    playerInBaseSupply,
    roverOnChargingDock,
    nearRefinery,
    nearCraftingStation,
    nearIcePlant,
  };
}
