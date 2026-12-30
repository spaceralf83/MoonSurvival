import type { InventoryMap, ItemId } from '../survival/inventory';

export type TechTier = 1 | 2 | 3;

export interface TechTierInfo {
  tier: TechTier;
  label: string;
  shortLabel: string;
  subtitle: string;
  unlockRequirement: string;
}

export const TECH_TIERS: Record<TechTier, TechTierInfo> = {
  1: {
    tier: 1,
    label: 'Stufe 1: 3D-Drucker, Energie & Rover',
    shortLabel: 'Stufe 1 · Basis',
    subtitle: '3D-Drucker als Grundstein, Stromkabel, Energiegewinnung, Akkus, Ladestation & Mond-Rover.',
    unlockRequirement: 'Von Beginn an verfügbar (zuerst 3D-Drucker platzieren)',
  },
  2: {
    tier: 2,
    label: 'Stufe 2: Industrie & Fabriken',
    shortLabel: 'Stufe 2 · Fabriken',
    subtitle: 'Raffination & Fertigung von Titan-Legierungen, Elektronik & Eis-Elektrolyse.',
    unlockRequirement: 'Benötigt ein verkabeltes, bestromtes Solar-Array + Akku-Speicher (Stufe 1)',
  },
  3: {
    tier: 3,
    label: 'Stufe 3: Menschliche Siedlung',
    shortLabel: 'Stufe 3 · Siedler',
    subtitle: 'Druckhabitate, geodätische Kuppeln, Hydroponik, O₂-Anlagen & Med-Labor.',
    unlockRequirement: 'Benötigt mind. eine verkabelte, bestromte Fabrik der Stufe 2',
  },
};

export type ModuleKind =
  // Tier 1: Cornerstone 3D Printer, Craftable Cables, Power Infrastructure & Lunar Rover
  | 'printer_3d'
  | 'power_cable'
  | 'solar_panel'
  | 'battery_bank'
  | 'power_pylon'
  | 'charging_dock'
  | 'rover_charging_dock'
  | 'lunar_rover'
  // Tier 2: Industrial Processing & Factories
  | 'regolith_refinery'
  | 'crafting_station'
  | 'ice_extractor'
  // Tier 3: Human Settler Habitats & Life Support
  | 'airlock'
  | 'habitat'
  | 'hab_dome'
  | 'hydroponics_bay'
  | 'o2_generator'
  | 'med_research_lab';

export interface SnapSocket {
  /** Local offset from module center along X/Z before rotationY. */
  dx: number;
  dz: number;
  /** Outward facing angle in radians (0 = +Z, PI/2 = +X, PI = -Z, -PI/2 = -X). */
  normalAngle: number;
}

export interface ModuleDefinition {
  kind: ModuleKind;
  tier: TechTier;
  name: string;
  shortLabel: string;
  hotkey: string;
  description: string;
  /** Approximate bounding box dimensions in meters (width X, height Y, depth Z). */
  size: { x: number; y: number; z: number };
  /** Minimum horizontal clearance radius for overlap validation. */
  footprintRadius: number;
  /** Local height (m) of the power cable terminal insulator above module ground Y. */
  terminalHeight: number;
  /** Power produced in kW under full lunar sunlight (0 if not a generator). */
  powerGenKw: number;
  /** Continuous power consumed in kW when idle / active. */
  powerDemandKw: number;
  /** Elevated power consumed in kW during active production (e.g. 3D printer printing). */
  activePowerDemandKw?: number;
  /** Stored energy capacity in kWh-equivalent units (battery banks). */
  batteryCapacity: number;
  /** O2 generated per second into the local base network (for Tier 3 human habitats). */
  o2GenRate: number;
  /** O2 consumed per second to keep a human habitat module pressurized. */
  o2DemandRate: number;
  /** Human settler housing capacity provided when powered & oxygenated. */
  settlerCapacity: number;
  /** True when standing directly on this powered module recharges the Optimus robot. */
  providesRobotCharging: boolean;
  /** True when parking the Lunar Rover directly on this powered module recharges the Rover. */
  providesRoverCharging?: boolean;
  /** Legacy flag: true for pressurized human habitats / airlocks. */
  providesLifeSupport: boolean;
  /** True when standing near this powered module unlocks Refinery recipes (alloy & ore). */
  providesRefinery: boolean;
  /** True when standing near this powered module unlocks Component Factory recipes. */
  providesCrafting: boolean;
  /** True when standing near this powered module unlocks Ice & O2 tank extraction. */
  providesIcePlant: boolean;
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
  /** True for the single free initial Robot Charging Station placed at game start. */
  isStarterFree?: boolean;
}

export const MODULE_ORDER: readonly ModuleKind[] = [
  // Tier 1
  'printer_3d',
  'power_cable',
  'solar_panel',
  'battery_bank',
  'power_pylon',
  'charging_dock',
  'rover_charging_dock',
  'lunar_rover',
  // Tier 2
  'regolith_refinery',
  'crafting_station',
  'ice_extractor',
  // Tier 3
  'airlock',
  'habitat',
  'hab_dome',
  'hydroponics_bay',
  'o2_generator',
  'med_research_lab',
];

export const MODULES_BY_TIER: Record<TechTier, readonly ModuleKind[]> = {
  1: [
    'printer_3d',
    'power_cable',
    'solar_panel',
    'battery_bank',
    'power_pylon',
    'charging_dock',
    'rover_charging_dock',
    'lunar_rover',
  ],
  2: ['regolith_refinery', 'crafting_station', 'ice_extractor'],
  3: ['airlock', 'habitat', 'hab_dome', 'hydroponics_bay', 'o2_generator', 'med_research_lab'],
};

export const MODULE_CATALOG: Record<ModuleKind, ModuleDefinition> = {
  // ── TIER 1: Cornerstone 3D Printer, Craftable Cables, Power Grid & Rover ───
  printer_3d: {
    kind: 'printer_3d',
    tier: 1,
    name: '3D-Drucker',
    shortLabel: '3D-Drucker',
    hotkey: '1',
    description:
      'Grundstein der Mondbasis (-0,5 kW Leerlauf, -5,5 kW beim Drucken). Benötigt Strom (z. B. vom Starship oder Solar/Akku) – alle weiteren Module & der Rover können nur in seiner Nähe (18 m) gedruckt werden.',
    size: { x: 2.8, y: 2.7, z: 2.8 },
    footprintRadius: 1.55,
    terminalHeight: 2.55,
    powerGenKw: 0,
    powerDemandKw: 0.5,
    activePowerDemandKw: 5.5,
    batteryCapacity: 0,
    o2GenRate: 0,
    o2DemandRate: 0,
    settlerCapacity: 0,
    providesRobotCharging: false,
    providesLifeSupport: false,
    providesRefinery: false,
    providesCrafting: false,
    providesIcePlant: false,
    sockets: [],
    cost: { ore: 2, regolith: 2 },
  },
  power_cable: {
    kind: 'power_cable',
    tier: 1,
    name: 'Stromkabel',
    shortLabel: 'Stromkabel',
    hotkey: '2',
    description:
      'Craftbares Hochspannungskabel zwischen Solar-Arrays, Akkus, Strommasten, Fabriken, Habitaten & Starship (max. 26 m je Segment).',
    size: { x: 0.4, y: 0.4, z: 0.4 },
    footprintRadius: 0.3,
    terminalHeight: 0.4,
    powerGenKw: 0,
    powerDemandKw: 0,
    batteryCapacity: 0,
    o2GenRate: 0,
    o2DemandRate: 0,
    settlerCapacity: 0,
    providesRobotCharging: false,
    providesLifeSupport: false,
    providesRefinery: false,
    providesCrafting: false,
    providesIcePlant: false,
    sockets: [],
    cost: { ore: 1 },
  },
  solar_panel: {
    kind: 'solar_panel',
    tier: 1,
    name: 'Solarpaneel-Array',
    shortLabel: 'Solar',
    hotkey: '3',
    description:
      'Erzeugt +7,0 kW Sonnenenergie. Muss per Stromkabel mit Akkus oder Modulen verbunden werden.',
    size: { x: 3.4, y: 2.4, z: 1.8 },
    footprintRadius: 1.5,
    terminalHeight: 1.45,
    powerGenKw: 7.0,
    powerDemandKw: 0,
    batteryCapacity: 0,
    o2GenRate: 0,
    o2DemandRate: 0,
    settlerCapacity: 0,
    providesRobotCharging: false,
    providesLifeSupport: false,
    providesRefinery: false,
    providesCrafting: false,
    providesIcePlant: false,
    sockets: [],
    cost: { ore: 2, regolith: 1 },
  },
  battery_bank: {
    kind: 'battery_bank',
    tier: 1,
    name: 'Akku-Speicher',
    shortLabel: 'Akku',
    hotkey: '4',
    description:
      'Speichert 140 kWh für die Mondnacht. Ladezustand & Auslastung sind an der Seite ablesbar. Per Stromkabel an Solar-Arrays & Verbraucher anschließen.',
    size: { x: 2.2, y: 1.8, z: 1.6 },
    footprintRadius: 1.25,
    terminalHeight: 1.75,
    powerGenKw: 0,
    powerDemandKw: 0,
    batteryCapacity: 140,
    o2GenRate: 0,
    o2DemandRate: 0,
    settlerCapacity: 0,
    providesRobotCharging: false,
    providesLifeSupport: false,
    providesRefinery: false,
    providesCrafting: false,
    providesIcePlant: false,
    sockets: [],
    cost: { ore: 3, regolith: 1 },
  },
  power_pylon: {
    kind: 'power_pylon',
    tier: 1,
    name: 'Strommast',
    shortLabel: 'Mast',
    hotkey: '5',
    description:
      'Verteiler- & Relais-Mast für Stromkabel über weite Strecken (bis 26 m je Segment).',
    size: { x: 1.0, y: 3.2, z: 1.0 },
    footprintRadius: 0.75,
    terminalHeight: 2.95,
    powerGenKw: 0,
    powerDemandKw: 0,
    batteryCapacity: 0,
    o2GenRate: 0,
    o2DemandRate: 0,
    settlerCapacity: 0,
    providesRobotCharging: false,
    providesLifeSupport: false,
    providesRefinery: false,
    providesCrafting: false,
    providesIcePlant: false,
    sockets: [],
    cost: { ore: 1, regolith: 1 },
  },
  charging_dock: {
    kind: 'charging_dock',
    tier: 1,
    name: 'Roboter-Ladestation',
    shortLabel: 'Roboter-Dock',
    hotkey: '6',
    description:
      'Ladepad für den Optimus-Roboter (-1,2 kW). 1× direkt nach Spielstart kostenlos aufstellbar, danach hoher Ressourcenaufwand. Lädt den Roboter nur direkt auf der Plattform bei Stromversorgung.',
    size: { x: 2.8, y: 2.3, z: 2.8 },
    footprintRadius: 1.55,
    terminalHeight: 2.25,
    powerGenKw: 0,
    powerDemandKw: 1.2,
    batteryCapacity: 0,
    o2GenRate: 0,
    o2DemandRate: 0,
    settlerCapacity: 0,
    providesRobotCharging: true,
    providesRoverCharging: false,
    providesLifeSupport: false,
    providesRefinery: false,
    providesCrafting: false,
    providesIcePlant: false,
    sockets: [],
    cost: { ore: 7, regolith: 6 },
  },
  rover_charging_dock: {
    kind: 'rover_charging_dock',
    tier: 1,
    name: 'Rover-Ladestation',
    shortLabel: 'Rover-Dock',
    hotkey: '7',
    description:
      'Hochleistungs-Ladestation für das Mondfahrzeug (-2,5 kW). Muss vor dem Bau des Mond-Rovers errichtet und ans Stromnetz angeschlossen werden. Lädt den Rover nur direkt auf dem Pad.',
    size: { x: 4.4, y: 2.6, z: 5.2 },
    footprintRadius: 2.75,
    terminalHeight: 2.55,
    powerGenKw: 0,
    powerDemandKw: 2.5,
    batteryCapacity: 0,
    o2GenRate: 0,
    o2DemandRate: 0,
    settlerCapacity: 0,
    providesRobotCharging: false,
    providesRoverCharging: true,
    providesLifeSupport: false,
    providesRefinery: false,
    providesCrafting: false,
    providesIcePlant: false,
    sockets: [],
    cost: { ore: 8, regolith: 8 },
  },
  lunar_rover: {
    kind: 'lunar_rover',
    tier: 1,
    name: 'Mond-Rover',
    shortLabel: 'Rover',
    hotkey: '8',
    description:
      '4×4 Erkundungs-Rover mit LED-Scheinwerfern & Tesla-Navigationskarte (Taste V). Benötigt vorher eine gebaute Rover-Ladestation und lädt nur direkt darauf.',
    size: { x: 2.1, y: 1.5, z: 3.1 },
    footprintRadius: 1.9,
    terminalHeight: 1.2,
    powerGenKw: 0,
    powerDemandKw: 0,
    batteryCapacity: 0,
    o2GenRate: 0,
    o2DemandRate: 0,
    settlerCapacity: 0,
    providesRobotCharging: false,
    providesLifeSupport: false,
    providesRefinery: false,
    providesCrafting: false,
    providesIcePlant: false,
    sockets: [],
    cost: { ore: 12, regolith: 10 },
  },

  // ── TIER 2: Industry & Factories ───────────────────────────────────────────
  regolith_refinery: {
    kind: 'regolith_refinery',
    tier: 2,
    name: 'Erz-Raffinerie',
    shortLabel: 'Raffinerie',
    hotkey: '1',
    description: 'Schmilzt Titan-Legierungen & raffiniert Ilmenit-Erz aus Regolith (-3,0 kW). Schaltet Stufe 3 frei.',
    size: { x: 3.4, y: 3.1, z: 2.6 },
    footprintRadius: 1.85,
    terminalHeight: 2.45,
    powerGenKw: 0,
    powerDemandKw: 3.0,
    batteryCapacity: 0,
    o2GenRate: 0,
    o2DemandRate: 0,
    settlerCapacity: 0,
    providesRobotCharging: false,
    providesLifeSupport: false,
    providesRefinery: true,
    providesCrafting: false,
    providesIcePlant: false,
    sockets: [],
    cost: { regolith: 3, ore: 3 },
  },
  crafting_station: {
    kind: 'crafting_station',
    tier: 2,
    name: 'Komponenten-Fabrik',
    shortLabel: 'Fabrik',
    hotkey: '2',
    description: 'Fertigt Elektronik-Module & Präzisions-Akkus für Siedlungs-Habitate (-2,5 kW). Schaltet Stufe 3 frei.',
    size: { x: 3.0, y: 2.4, z: 2.2 },
    footprintRadius: 1.6,
    terminalHeight: 2.3,
    powerGenKw: 0,
    powerDemandKw: 2.5,
    batteryCapacity: 0,
    o2GenRate: 0,
    o2DemandRate: 0,
    settlerCapacity: 0,
    providesRobotCharging: false,
    providesLifeSupport: false,
    providesRefinery: false,
    providesCrafting: true,
    providesIcePlant: false,
    sockets: [],
    cost: { regolith: 3, ore: 4 },
  },
  ice_extractor: {
    kind: 'ice_extractor',
    tier: 2,
    name: 'Eis- & Treibstoffwerk',
    shortLabel: 'Eiswerk',
    hotkey: '3',
    description: 'Elektrolysiert Krater-Eis zu Wasser, O₂ (+5,0 O₂/s) & Siedler-Vorräten (-3,5 kW).',
    size: { x: 3.0, y: 3.2, z: 2.4 },
    footprintRadius: 1.7,
    terminalHeight: 2.6,
    powerGenKw: 0,
    powerDemandKw: 3.5,
    batteryCapacity: 0,
    o2GenRate: 5.0,
    o2DemandRate: 0,
    settlerCapacity: 0,
    providesRobotCharging: false,
    providesLifeSupport: false,
    providesRefinery: false,
    providesCrafting: false,
    providesIcePlant: true,
    sockets: [],
    cost: { ice: 2, ore: 3, regolith: 2 },
  },

  // ── TIER 3: Human Settler Habitats & Facilities ────────────────────────────
  airlock: {
    kind: 'airlock',
    tier: 3,
    name: 'Luftschleuse',
    shortLabel: 'Schleuse',
    hotkey: '1',
    description: 'Magnetisch andockbare Druckschleuse für menschliche Siedler-Habitate (-0,8 kW).',
    size: { x: 2.6, y: 2.6, z: 2.6 },
    footprintRadius: 1.4,
    terminalHeight: 2.55,
    powerGenKw: 0,
    powerDemandKw: 0.8,
    batteryCapacity: 0,
    o2GenRate: 0,
    o2DemandRate: 0.5,
    settlerCapacity: 0,
    providesRobotCharging: false,
    providesLifeSupport: true,
    providesRefinery: false,
    providesCrafting: false,
    providesIcePlant: false,
    sockets: [
      { dx: 0, dz: 1.3, normalAngle: 0 },
      { dx: 0, dz: -1.3, normalAngle: Math.PI },
    ],
    cost: { regolith: 2, alloy: 2 },
  },
  habitat: {
    kind: 'habitat',
    tier: 3,
    name: 'Wohn-Habitat',
    shortLabel: 'Habitat',
    hotkey: '2',
    description: 'Druckbeaufschlagtes Wohnmodul für 4 menschliche Siedler mit 4 Andockports (-2,0 kW).',
    size: { x: 4.4, y: 3.0, z: 4.4 },
    footprintRadius: 2.35,
    terminalHeight: 3.1,
    powerGenKw: 0,
    powerDemandKw: 2.0,
    batteryCapacity: 0,
    o2GenRate: 0,
    o2DemandRate: 1.2,
    settlerCapacity: 4,
    providesRobotCharging: false,
    providesLifeSupport: true,
    providesRefinery: false,
    providesCrafting: false,
    providesIcePlant: false,
    sockets: [
      { dx: 0, dz: 2.2, normalAngle: 0 },
      { dx: 2.2, dz: 0, normalAngle: Math.PI / 2 },
      { dx: 0, dz: -2.2, normalAngle: Math.PI },
      { dx: -2.2, dz: 0, normalAngle: -Math.PI / 2 },
    ],
    cost: { regolith: 4, alloy: 2, components: 1 },
  },
  hab_dome: {
    kind: 'hab_dome',
    tier: 3,
    name: 'Geodätische Kuppel',
    shortLabel: 'Kuppel',
    hotkey: '3',
    description: 'Großraum-Koloniekuppel für 8 menschliche Siedler mit Panoramadach & 4 Ports (-3,0 kW).',
    size: { x: 6.2, y: 4.2, z: 6.2 },
    footprintRadius: 3.25,
    terminalHeight: 2.6,
    powerGenKw: 0,
    powerDemandKw: 3.0,
    batteryCapacity: 0,
    o2GenRate: 0,
    o2DemandRate: 1.8,
    settlerCapacity: 8,
    providesRobotCharging: false,
    providesLifeSupport: true,
    providesRefinery: false,
    providesCrafting: false,
    providesIcePlant: false,
    sockets: [
      { dx: 0, dz: 3.1, normalAngle: 0 },
      { dx: 3.1, dz: 0, normalAngle: Math.PI / 2 },
      { dx: 0, dz: -3.1, normalAngle: Math.PI },
      { dx: -3.1, dz: 0, normalAngle: -Math.PI / 2 },
    ],
    cost: { regolith: 5, alloy: 3, components: 2 },
  },
  hydroponics_bay: {
    kind: 'hydroponics_bay',
    tier: 3,
    name: 'Hydroponik-Gewächshaus',
    shortLabel: 'Hydroponik',
    hotkey: '4',
    description: 'Nahrungs- & Sauerstoff-Biosphäre (+1,4 O₂/s) für menschliche Kolonisten (-2,8 kW).',
    size: { x: 3.6, y: 2.9, z: 5.0 },
    footprintRadius: 2.25,
    terminalHeight: 2.85,
    powerGenKw: 0,
    powerDemandKw: 2.8,
    batteryCapacity: 0,
    o2GenRate: 1.4,
    o2DemandRate: 0,
    settlerCapacity: 2,
    providesRobotCharging: false,
    providesLifeSupport: true,
    providesRefinery: false,
    providesCrafting: false,
    providesIcePlant: false,
    sockets: [
      { dx: 0, dz: 2.5, normalAngle: 0 },
      { dx: 0, dz: -2.5, normalAngle: Math.PI },
    ],
    cost: { ice: 3, alloy: 2, components: 2 },
  },
  o2_generator: {
    kind: 'o2_generator',
    tier: 3,
    name: 'Lebenserhaltung (O₂)',
    shortLabel: 'O₂-Anlage',
    hotkey: '5',
    description: 'Erzeugt +4,5 O₂/s & Druckluft-Aufbereitung für alle angeschlossenen Siedler-Habitate (-2,5 kW).',
    size: { x: 2.4, y: 2.4, z: 2.0 },
    footprintRadius: 1.35,
    terminalHeight: 2.45,
    powerGenKw: 0,
    powerDemandKw: 2.5,
    batteryCapacity: 0,
    o2GenRate: 4.5,
    o2DemandRate: 0,
    settlerCapacity: 0,
    providesRobotCharging: false,
    providesLifeSupport: false,
    providesRefinery: false,
    providesCrafting: false,
    providesIcePlant: false,
    sockets: [],
    cost: { ice: 2, alloy: 2, components: 1 },
  },
  med_research_lab: {
    kind: 'med_research_lab',
    tier: 3,
    name: 'Med- & Forschungslabor',
    shortLabel: 'Med-Labor',
    hotkey: '6',
    description: 'Krankenstation, Strahlungsdiagnostik & Mond-Forschungsmodul für Siedler (-3,2 kW).',
    size: { x: 4.0, y: 3.3, z: 4.0 },
    footprintRadius: 2.15,
    terminalHeight: 3.15,
    powerGenKw: 0,
    powerDemandKw: 3.2,
    batteryCapacity: 0,
    o2GenRate: 0,
    o2DemandRate: 1.0,
    settlerCapacity: 2,
    providesRobotCharging: false,
    providesLifeSupport: true,
    providesRefinery: false,
    providesCrafting: false,
    providesIcePlant: false,
    sockets: [
      { dx: 0, dz: 2.0, normalAngle: 0 },
      { dx: 0, dz: -2.0, normalAngle: Math.PI },
    ],
    cost: { regolith: 3, alloy: 3, components: 2 },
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
