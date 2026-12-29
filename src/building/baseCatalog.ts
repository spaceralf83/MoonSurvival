import type { InventoryMap, ItemId } from '../survival/inventory';

export type ModuleKind =
  | 'habitat'
  | 'airlock'
  | 'solar_panel'
  | 'battery_bank'
  | 'o2_generator'
  | 'crafting_station';

export interface SnapSocket {
  /** Local offset from module center along X/Z before rotationY. */
  dx: number;
  dz: number;
  /** Outward facing angle in radians (0 = +Z, PI/2 = +X, PI = -Z, -PI/2 = -X). */
  normalAngle: number;
}

export interface ModuleDefinition {
  kind: ModuleKind;
  name: string;
  shortLabel: string;
  hotkey: string;
  description: string;
  /** Approximate bounding box dimensions in meters (width X, height Y, depth Z). */
  size: { x: number; y: number; z: number };
  /** Minimum horizontal clearance radius for overlap validation. */
  footprintRadius: number;
  /** Power produced in kW under full lunar sunlight (0 if not a generator). */
  powerGenKw: number;
  /** Continuous power consumed in kW when active. */
  powerDemandKw: number;
  /** Stored energy capacity in kWh-equivalent units (battery banks). */
  batteryCapacity: number;
  /** O2 generated per second into the local base network. */
  o2GenRate: number;
  /** O2 consumed per second to keep module pressurized. */
  o2DemandRate: number;
  /** Whether standing near this powered & oxygenated module recharges EVA suit vitals. */
  providesLifeSupport: boolean;
  /** Whether standing near this powered module unlocks Base Crafting Station recipes. */
  providesCrafting: boolean;
  /** Magnetic snap sockets for seamless modular docking (Habitats & Airlocks). */
  sockets: readonly SnapSocket[];
  /** Resource cost required to construct this module. */
  cost: Partial<Record<ItemId, number>>;
}

export interface PlacedModuleRecord {
  id: string;
  kind: ModuleKind;
  x: number;
  y: number;
  z: number;
  rotationY: number;
}

export const MODULE_ORDER: readonly ModuleKind[] = [
  'habitat',
  'airlock',
  'solar_panel',
  'battery_bank',
  'o2_generator',
  'crafting_station',
];

export const MODULE_CATALOG: Record<ModuleKind, ModuleDefinition> = {
  habitat: {
    kind: 'habitat',
    name: 'Habitat-Modul',
    shortLabel: 'Habitat',
    hotkey: '1',
    description: 'Druckbeaufschlagtes Wohnmodul. Lädt O₂, Energie & Hülle im Umkreis bei aktiver Versorgung.',
    size: { x: 4.4, y: 3.0, z: 4.4 },
    footprintRadius: 2.35,
    powerGenKw: 0,
    powerDemandKw: 2.0,
    batteryCapacity: 15,
    o2GenRate: 0,
    o2DemandRate: 1.4,
    providesLifeSupport: true,
    providesCrafting: false,
    sockets: [
      { dx: 0, dz: 2.2, normalAngle: 0 },
      { dx: 2.2, dz: 0, normalAngle: Math.PI / 2 },
      { dx: 0, dz: -2.2, normalAngle: Math.PI },
      { dx: -2.2, dz: 0, normalAngle: -Math.PI / 2 },
    ],
    cost: { regolith: 4, ore: 2 },
  },
  airlock: {
    kind: 'airlock',
    name: 'Luftschleuse',
    shortLabel: 'Schleuse',
    hotkey: '2',
    description: 'Magnetisch andockbare Schleuse – erweitert Basis-Versorgung & Verbindungsports.',
    size: { x: 2.6, y: 2.6, z: 2.6 },
    footprintRadius: 1.4,
    powerGenKw: 0,
    powerDemandKw: 0.8,
    batteryCapacity: 5,
    o2GenRate: 0,
    o2DemandRate: 0.5,
    providesLifeSupport: true,
    providesCrafting: false,
    sockets: [
      { dx: 0, dz: 1.3, normalAngle: 0 },
      { dx: 0, dz: -1.3, normalAngle: Math.PI },
    ],
    cost: { regolith: 2, ore: 2 },
  },
  solar_panel: {
    kind: 'solar_panel',
    name: 'Solarpaneel-Array',
    shortLabel: 'Solar',
    hotkey: '3',
    description: 'Erzeugt +6,5 kW saubere Sonnenenergie für das lokale Basisnetz (16 m Reichweite).',
    size: { x: 3.4, y: 2.4, z: 1.8 },
    footprintRadius: 1.5,
    powerGenKw: 6.5,
    powerDemandKw: 0,
    batteryCapacity: 0,
    o2GenRate: 0,
    o2DemandRate: 0,
    providesLifeSupport: false,
    providesCrafting: false,
    sockets: [],
    cost: { ore: 2, regolith: 1 },
  },
  battery_bank: {
    kind: 'battery_bank',
    name: 'Batterie-Speicher',
    shortLabel: 'Batterie',
    hotkey: '4',
    description: 'Speichert 120 kWh Solar-Überschuss und überbrückt Lastspitzen oder Mondnacht.',
    size: { x: 2.2, y: 1.8, z: 1.6 },
    footprintRadius: 1.25,
    powerGenKw: 0,
    powerDemandKw: 0,
    batteryCapacity: 120,
    o2GenRate: 0,
    o2DemandRate: 0,
    providesLifeSupport: false,
    providesCrafting: false,
    sockets: [],
    cost: { ore: 3, regolith: 1 },
  },
  o2_generator: {
    kind: 'o2_generator',
    name: 'O₂-Generator',
    shortLabel: 'O₂-Gen',
    hotkey: '5',
    description: 'Erzeugt +4,0 O₂/s aus Mond-Regolith & Eis-Katalyse für alle verbundenen Habitate.',
    size: { x: 2.4, y: 2.4, z: 2.0 },
    footprintRadius: 1.35,
    powerGenKw: 0,
    powerDemandKw: 2.5,
    batteryCapacity: 0,
    o2GenRate: 4.0,
    o2DemandRate: 0,
    providesLifeSupport: false,
    providesCrafting: false,
    sockets: [],
    cost: { ice: 2, ore: 2 },
  },
  crafting_station: {
    kind: 'crafting_station',
    name: 'Crafting-Station',
    shortLabel: 'Werkbank',
    hotkey: '6',
    description: 'Schaltet bei Stromversorgung effiziente Basis-Fertigung & Vorrats-Synthese frei.',
    size: { x: 2.2, y: 1.9, z: 1.6 },
    footprintRadius: 1.2,
    powerGenKw: 0,
    powerDemandKw: 1.0,
    batteryCapacity: 0,
    o2GenRate: 0,
    o2DemandRate: 0,
    providesLifeSupport: false,
    providesCrafting: true,
    sockets: [],
    cost: { regolith: 2, ore: 2 },
  },
};

export function canAffordModule(inventory: InventoryMap, kind: ModuleKind): boolean {
  const def = MODULE_CATALOG[kind];
  for (const [id, needed] of Object.entries(def.cost)) {
    if (needed && (inventory[id as ItemId] ?? 0) < needed) {
      return false;
    }
  }
  return true;
}

export function deductModuleCost(inventory: InventoryMap, kind: ModuleKind): InventoryMap | null {
  if (!canAffordModule(inventory, kind)) return null;
  const def = MODULE_CATALOG[kind];
  const next: InventoryMap = { ...inventory };
  for (const [id, needed] of Object.entries(def.cost)) {
    if (needed) {
      next[id as ItemId] -= needed;
    }
  }
  return next;
}

export function refundModuleCost(inventory: InventoryMap, kind: ModuleKind): InventoryMap {
  const def = MODULE_CATALOG[kind];
  const next: InventoryMap = { ...inventory };
  for (const [id, amount] of Object.entries(def.cost)) {
    if (amount) {
      next[id as ItemId] = Math.min(999, (next[id as ItemId] ?? 0) + amount);
    }
  }
  return next;
}
