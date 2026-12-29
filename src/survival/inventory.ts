export type ItemId =
  | 'regolith'
  | 'ice'
  | 'ore'
  | 'alloy'
  | 'components'
  | 'battery_cell'
  | 'o2_canister';

export type ResourceKind = 'regolith' | 'ice' | 'ore';

export interface ItemDefinition {
  id: ItemId;
  name: string;
  shortLabel: string;
  description: string;
  category: 'resource' | 'manufactured' | 'consumable';
  accentClass: string;
}

export const ITEM_CATALOG: Record<ItemId, ItemDefinition> = {
  regolith: {
    id: 'regolith',
    name: 'Mond-Regolith',
    shortLabel: 'Regolith',
    description: 'Silikat-Regolith von Hochlandhängen – Basisrohstoff für Bau, Sinter-Schutz & Raffination.',
    category: 'resource',
    accentClass: 'text-slate-200 border-slate-500/50 bg-slate-800/70',
  },
  ice: {
    id: 'ice',
    name: 'Krater-Wassereis',
    shortLabel: 'Eis',
    description: 'Tiefgefrorenes Eis aus abgeschotteten Schattenkratern – für Treibstoffwerke & menschliche Habitate.',
    category: 'resource',
    accentClass: 'text-cyan-200 border-cyan-400/50 bg-cyan-950/60',
  },
  ore: {
    id: 'ore',
    name: 'Ilmenit-Erz',
    shortLabel: 'Erz',
    description: 'Titan- & eisenreiches Basalterz aus Maria-Becken und Kraterrändern.',
    category: 'resource',
    accentClass: 'text-amber-200 border-amber-400/50 bg-amber-950/60',
  },
  alloy: {
    id: 'alloy',
    name: 'Titan-Legierung',
    shortLabel: 'Legierung',
    description: 'In der Erz-Raffinerie geschmolzenes Strukturmetall für Druckhabitate & Fabriken.',
    category: 'manufactured',
    accentClass: 'text-indigo-200 border-indigo-400/50 bg-indigo-950/60',
  },
  components: {
    id: 'components',
    name: 'Elektronik-Module',
    shortLabel: 'Elektronik',
    description: 'In der Komponenten-Fabrik gefertigte Steuer- & Lebenserhaltungsplatinen (Stufe 3).',
    category: 'manufactured',
    accentClass: 'text-violet-200 border-violet-400/50 bg-violet-950/60',
  },
  battery_cell: {
    id: 'battery_cell',
    name: 'Hochleistungs-Akku',
    shortLabel: 'Akku-Zelle',
    description: 'Wechselbarer Reserve-Akku für den Optimus-Roboter (+45 % Energie sofort).',
    category: 'consumable',
    accentClass: 'text-emerald-200 border-emerald-400/60 bg-emerald-950/70',
  },
  o2_canister: {
    id: 'o2_canister',
    name: 'O₂-Drucktank',
    shortLabel: 'O₂-Tank',
    description: 'Industrieller Sauerstoff-Vorratstank für zukünftige menschliche Siedler (Roboter benötigt kein O₂).',
    category: 'manufactured',
    accentClass: 'text-sky-200 border-sky-400/50 bg-sky-950/60',
  },
};

export const ITEM_ORDER: readonly ItemId[] = [
  'regolith',
  'ice',
  'ore',
  'alloy',
  'components',
  'battery_cell',
];

export type InventoryMap = Record<ItemId, number>;

export interface FieldRecipe {
  id:
    | 'craft_battery'
    | 'base_battery_efficient'
    | 'base_regolith_refine'
    | 'refine_alloy'
    | 'fabricate_components'
    | 'extract_o2_tank';
  label: string;
  description: string;
  requiresRefinery?: boolean;
  requiresCraftingStation?: boolean;
  requiresIcePlant?: boolean;
  inputs: Partial<Record<ItemId, number>>;
  output: { item: ItemId; count: number };
}

export const FIELD_RECIPES: readonly FieldRecipe[] = [
  {
    id: 'craft_battery',
    label: 'Feld-Reserve-Akku (Optimus)',
    description: 'Baut im Feld einen tragbaren Notfall-Akku (+45 % Roboter-Energie) aus Erz & Regolith.',
    inputs: { ore: 2, regolith: 1 },
    output: { item: 'battery_cell', count: 1 },
  },
];

export const BASE_RECIPES: readonly FieldRecipe[] = [
  {
    id: 'refine_alloy',
    label: 'Titan-Legierung schmelzen',
    description: 'Raffiniert Ilmenit-Erz & Regolith zu druckfesten Titan-Strukturplatten für Stufe-3-Habitate.',
    requiresRefinery: true,
    inputs: { ore: 2, regolith: 1 },
    output: { item: 'alloy', count: 2 },
  },
  {
    id: 'base_regolith_refine',
    label: 'Regolith-Sinter-Raffination',
    description: 'Extrahiert wertvolles Ilmenit-Erz aus abgebautem Mond-Regolith in der Raffinerie.',
    requiresRefinery: true,
    inputs: { regolith: 3 },
    output: { item: 'ore', count: 1 },
  },
  {
    id: 'fabricate_components',
    label: 'Elektronik-Module fertigen',
    description: 'Druckt Sensorik & Lebenserhaltungs-Steuerungen in der bestromten Komponenten-Fabrik.',
    requiresCraftingStation: true,
    inputs: { alloy: 1, ore: 1 },
    output: { item: 'components', count: 2 },
  },
  {
    id: 'base_battery_efficient',
    label: 'Präzisions-Akkuzelle',
    description: 'Effiziente Roboter-Akkus aus der bestromten Komponenten-Fabrik.',
    requiresCraftingStation: true,
    inputs: { ore: 1, regolith: 1 },
    output: { item: 'battery_cell', count: 1 },
  },
  {
    id: 'extract_o2_tank',
    label: 'Siedler-O₂-Vorrat abfüllen',
    description: 'Elektrolysiert Krater-Wassereis zu Sauerstoff-Vorratstanks für menschliche Kolonisten.',
    requiresIcePlant: true,
    inputs: { ice: 1 },
    output: { item: 'o2_canister', count: 1 },
  },
];

export const ALL_RECIPES: readonly FieldRecipe[] = [...FIELD_RECIPES, ...BASE_RECIPES];

export function createDefaultInventory(): InventoryMap {
  return {
    regolith: 6,
    ice: 0,
    ore: 6,
    alloy: 0,
    components: 0,
    battery_cell: 2,
    o2_canister: 0,
  };
}

export function sanitizeInventory(raw?: Partial<Record<string, unknown>> | null): InventoryMap {
  const base = createDefaultInventory();
  if (!raw || typeof raw !== 'object') return base;
  const allKeys: ItemId[] = [
    'regolith',
    'ice',
    'ore',
    'alloy',
    'components',
    'battery_cell',
    'o2_canister',
  ];
  for (const id of allKeys) {
    const val = raw[id];
    if (typeof val === 'number' && Number.isFinite(val) && val >= 0) {
      base[id] = Math.floor(val);
    }
  }
  return base;
}

export function addItem(inv: InventoryMap, item: ItemId, amount: number): InventoryMap {
  if (amount <= 0) return inv;
  return {
    ...inv,
    [item]: Math.min(999, (inv[item] ?? 0) + Math.floor(amount)),
  };
}

export function consumeItem(inv: InventoryMap, item: ItemId, amount = 1): InventoryMap | null {
  if (amount <= 0 || (inv[item] ?? 0) < amount) return null;
  return {
    ...inv,
    [item]: inv[item] - amount,
  };
}

export function canCraftRecipe(inv: InventoryMap, recipe: FieldRecipe): boolean {
  for (const [id, needed] of Object.entries(recipe.inputs)) {
    if (needed && (inv[id as ItemId] ?? 0) < needed) {
      return false;
    }
  }
  return true;
}

export function applyRecipe(inv: InventoryMap, recipe: FieldRecipe): InventoryMap | null {
  if (!canCraftRecipe(inv, recipe)) return null;
  const next: InventoryMap = { ...inv };
  for (const [id, needed] of Object.entries(recipe.inputs)) {
    if (needed) {
      next[id as ItemId] -= needed;
    }
  }
  next[recipe.output.item] = Math.min(999, next[recipe.output.item] + recipe.output.count);
  return next;
}
