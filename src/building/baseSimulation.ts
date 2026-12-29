import { MODULE_CATALOG, type PlacedModuleRecord } from './baseCatalog';

/** Maximum distance (m) for automatic base power/oxygen conduit links between placed modules. */
export const BASE_CONDUIT_RANGE = 16.0;

/** Distance (m) within which a powered & oxygenated Habitat/Airlock supplies the astronaut. */
export const BASE_SUPPLY_RADIUS = 6.8;

/** Distance (m) within which a powered Crafting Station unlocks Base Fabrication recipes. */
export const CRAFTING_STATION_RADIUS = 6.8;

export interface BaseLink {
  fromId: string;
  toId: string;
}

export interface BaseNetworkSnapshot {
  id: string;
  moduleIds: string[];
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
  /** Normalized shared battery energy stored per module ID or global base reserve (kWh). */
  storedEnergy: number;
  networks: BaseNetworkSnapshot[];
  links: BaseLink[];
  totalModules: number;
  totalPowerGenKw: number;
  totalPowerDemandKw: number;
  totalBatteryStored: number;
  totalBatteryCapacity: number;
  batteryPercent: number;
  anyPowered: boolean;
  anyOxygenated: boolean;
  playerInBaseSupply: boolean;
  nearCraftingStation: boolean;
}

export function createEmptyBaseSimState(): BaseSimulationState {
  return {
    storedEnergy: 0,
    networks: [],
    links: [],
    totalModules: 0,
    totalPowerGenKw: 0,
    totalPowerDemandKw: 0,
    totalBatteryStored: 0,
    totalBatteryCapacity: 0,
    batteryPercent: 0,
    anyPowered: false,
    anyOxygenated: false,
    playerInBaseSupply: false,
    nearCraftingStation: false,
  };
}

/**
 * Computes connected local base networks (BFS within BASE_CONDUIT_RANGE), steps battery charge/discharge,
 * evaluates power & oxygen availability, and determines if the player is inside a supplied base zone
 * or next to a powered Crafting Station.
 */
export function stepBaseSimulation(params: {
  prevStoredEnergy: number;
  modules: readonly PlacedModuleRecord[];
  playerX: number;
  playerZ: number;
  dtSec: number;
  /** Solar illumination factor in [0, 1] (1.0 in Phase 3 daylight, dynamic in Phase 4 day/night). */
  sunlightFactor?: number;
}): BaseSimulationState {
  const { prevStoredEnergy, modules, playerX, playerZ, dtSec, sunlightFactor = 1.0 } = params;

  if (modules.length === 0) {
    return createEmptyBaseSimState();
  }

  const n = modules.length;
  const adj: number[][] = Array.from({ length: n }, () => []);
  const links: BaseLink[] = [];

  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const d = Math.hypot(modules[i].x - modules[j].x, modules[i].z - modules[j].z);
      if (d <= BASE_CONDUIT_RANGE) {
        adj[i].push(j);
        adj[j].push(i);
        links.push({ fromId: modules[i].id, toId: modules[j].id });
      }
    }
  }

  // BFS connected components = local power & oxygen networks
  const visited = new Uint8Array(n);
  const componentLists: number[][] = [];
  for (let i = 0; i < n; i++) {
    if (visited[i]) continue;
    const queue = [i];
    visited[i] = 1;
    const comp: number[] = [];
    while (queue.length > 0) {
      const cur = queue.shift()!;
      comp.push(cur);
      for (const next of adj[cur]) {
        if (!visited[next]) {
          visited[next] = 1;
          queue.push(next);
        }
      }
    }
    componentLists.push(comp);
  }

  // Distribute total stored energy proportionally across networks by capacity
  let totalCapacityAll = 0;
  for (const mod of modules) {
    totalCapacityAll += MODULE_CATALOG[mod.kind].batteryCapacity;
  }
  const clampedPrevEnergy = Math.max(0, Math.min(totalCapacityAll, prevStoredEnergy));
  const initialRatio = totalCapacityAll > 0 ? clampedPrevEnergy / totalCapacityAll : 0;

  const dt = Math.min(Math.max(dtSec, 0), 0.5);
  const networks: BaseNetworkSnapshot[] = [];
  let totalPowerGenKw = 0;
  let totalPowerDemandKw = 0;
  let totalBatteryStored = 0;
  let anyPowered = false;
  let anyOxygenated = false;
  let playerInBaseSupply = false;
  let nearCraftingStation = false;

  componentLists.forEach((comp, idx) => {
    let powerGenKw = 0;
    let powerDemandKw = 0;
    let batteryCapacity = 0;
    let o2GenRate = 0;
    let o2DemandRate = 0;

    for (const mIdx of comp) {
      const def = MODULE_CATALOG[modules[mIdx].kind];
      powerGenKw += def.powerGenKw * sunlightFactor;
      powerDemandKw += def.powerDemandKw;
      batteryCapacity += def.batteryCapacity;
      o2GenRate += def.o2GenRate;
      o2DemandRate += def.o2DemandRate;
    }

    // Step battery charge/discharge (1 kW for 1 second = 1 unit for responsive gameplay feel)
    const netKw = powerGenKw - powerDemandKw;
    let batteryStored = batteryCapacity * initialRatio;
    if (batteryCapacity > 0) {
      batteryStored = Math.max(0, Math.min(batteryCapacity, batteryStored + netKw * dt));
    }

    const powered =
      powerDemandKw <= 0
        ? powerGenKw > 0 || batteryStored > 0
        : powerGenKw >= powerDemandKw || batteryStored > 0.05;

    // O2 generators only produce oxygen while their local network is powered
    const effectiveO2Gen = powered ? o2GenRate : 0;
    const oxygenated = powered && effectiveO2Gen >= o2DemandRate && effectiveO2Gen > 0;

    const batteryPercent =
      batteryCapacity > 0 ? Math.round((batteryStored / batteryCapacity) * 100) : 0;

    networks.push({
      id: `net-${idx + 1}`,
      moduleIds: comp.map((mIdx) => modules[mIdx].id),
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

    // Check player proximity to life-support modules & powered crafting stations in this network
    for (const mIdx of comp) {
      const mod = modules[mIdx];
      const def = MODULE_CATALOG[mod.kind];
      const dist = Math.hypot(playerX - mod.x, playerZ - mod.z);

      if (def.providesLifeSupport && powered && oxygenated && dist <= BASE_SUPPLY_RADIUS) {
        playerInBaseSupply = true;
      }
      if (def.providesCrafting && powered && dist <= CRAFTING_STATION_RADIUS) {
        nearCraftingStation = true;
      }
    }
  });

  return {
    storedEnergy: Math.round(totalBatteryStored * 100) / 100,
    networks,
    links,
    totalModules: modules.length,
    totalPowerGenKw: Math.round(totalPowerGenKw * 10) / 10,
    totalPowerDemandKw: Math.round(totalPowerDemandKw * 10) / 10,
    totalBatteryStored: Math.round(totalBatteryStored * 10) / 10,
    totalBatteryCapacity: totalCapacityAll,
    batteryPercent:
      totalCapacityAll > 0 ? Math.round((totalBatteryStored / totalCapacityAll) * 100) : 0,
    anyPowered,
    anyOxygenated,
    playerInBaseSupply,
    nearCraftingStation,
  };
}
