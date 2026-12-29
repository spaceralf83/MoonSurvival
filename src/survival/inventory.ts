export type ItemId = 'regolith' | 'ice' | 'ore' | 'o2_canister' | 'battery_cell';

export type ResourceKind = 'regolith' | 'ice' | 'ore';

export interface ItemDefinition {
  id: ItemId;
  name: string;
  shortLabel: string;
  description: string;
  category: 'resource' | 'consumable';
  accentClass: string;
}

export const ITEM_CATALOG: Record<ItemId, ItemDefinition> = {
  regolith: {
    id: 'regolith',
    name: 'Mond-Regolith',
    shortLabel: 'Regolith',
    description: 'Feines Silikat-Pulver für Basismaterialien, Strahlenschutz und Synthese.',
    category: 'resource',
    accentClass: 'text-slate-200 border-slate-500/50 bg-slate-800/70',
  },
  ice: {
    id: 'ice',
    name: 'Wassereis',
    shortLabel: 'Eis',
    description: 'Gefrorenes Wasser aus kalten Kraterböden – Rohstoff für O₂-Elektrolyse.',
    category: 'resource',
    accentClass: 'text-cyan-200 border-cyan-400/50 bg-cyan-950/60',
  },
  ore: {
    id: 'ore',
    name: 'Ilmenit-Erz',
    shortLabel: 'Erz',
    description: 'Titan- & Eisen-haltiges Basalt-Erz für Energiezellen und Module.',
    category: 'resource',
    accentClass: 'text-amber-200 border-amber-400/50 bg-amber-950/60',
  },
  o2_canister: {
    id: 'o2_canister',
    name: 'O₂-Kanister',
    shortLabel: 'O₂-Tank',
    description: 'Tragbarer Sauerstoff-Nachfülltank (+45 % O₂ im EVA-Anzug).',
    category: 'consumable',
    accentClass: 'text-sky-200 border-sky-400/60 bg-sky-950/70',
  },
  battery_cell: {
    id: 'battery_cell',
    name: 'EVA-Batteriezelle',
    shortLabel: 'Akku',
    description: 'Hochleistungs-Notfallzelle (+45 % Anzug-Energie).',
    category: 'consumable',
    accentClass: 'text-emerald-200 border-emerald-400/60 bg-emerald-950/70',
  },
};

export const ITEM_ORDER: readonly ItemId[] = [
  'regolith',
  'ice',
  'ore',
  'o2_canister',
  'battery_cell',
];

export type InventoryMap = Record<ItemId, number>;

export interface FieldRecipe {
  id: 'craft_o2' | 'craft_battery' | 'base_o2_efficient' | 'base_battery_efficient' | 'base_regolith_refine';
  label: string;
  description: string;
  requiresCraftingStation?: boolean;
  inputs: Partial<Record<ItemId, number>>;
  output: { item: ItemId; count: number };
}

export const FIELD_RECIPES: readonly FieldRecipe[] = [
  {
    id: 'craft_o2',
    label: 'O₂-Elektrolyse (Anzug)',
    description: 'Spaltet Wassereis im Anzug in atembaren Sauerstoff für einen EVA-Kanister.',
    inputs: { ice: 2 },
    output: { item: 'o2_canister', count: 1 },
  },
  {
    id: 'craft_battery',
    label: 'Notfall-Batteriezelle',
    description: 'Synthetisiert eine tragbare Anzug-Energiezelle aus Erz & Regolith.',
    inputs: { ore: 2, regolith: 1 },
    output: { item: 'battery_cell', count: 1 },
  },
];

export const BASE_RECIPES: readonly FieldRecipe[] = [
  {
    id: 'base_o2_efficient',
    label: 'Hochdruck-O₂-Abfüllung',
    description: 'Doppelte Effizienz an einer mit Strom versorgten Crafting-Station.',
    requiresCraftingStation: true,
    inputs: { ice: 1 },
    output: { item: 'o2_canister', count: 1 },
  },
  {
    id: 'base_battery_efficient',
    label: 'Präzisions-Akkuzelle',
    description: 'Spart Ilmenit-Erz durch automatisierte Werkbank-Fertigung.',
    requiresCraftingStation: true,
    inputs: { ore: 1, regolith: 1 },
    output: { item: 'battery_cell', count: 1 },
  },
  {
    id: 'base_regolith_refine',
    label: 'Regolith-Sinter-Raffination',
    description: 'Extrahiert wertvolles Ilmenit-Erz aus abgebautem Mond-Regolith.',
    requiresCraftingStation: true,
    inputs: { regolith: 3 },
    output: { item: 'ore', count: 1 },
  },
];

export const ALL_RECIPES: readonly FieldRecipe[] = [...FIELD_RECIPES, ...BASE_RECIPES];

export function createDefaultInventory(): InventoryMap {
  return {
    regolith: 5,
    ice: 2,
    ore: 4,
    o2_canister: 1,
    battery_cell: 1,
  };
}

export function sanitizeInventory(raw?: Partial<Record<string, unknown>> | null): InventoryMap {
  const base = createDefaultInventory();
  if (!raw || typeof raw !== 'object') return base;
  for (const id of ITEM_ORDER) {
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
