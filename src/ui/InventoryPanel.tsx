import { useEffect } from 'preact/hooks';
import {
  BASE_RECIPES,
  canCraftRecipe,
  FIELD_RECIPES,
  ITEM_CATALOG,
  ITEM_ORDER,
  type FieldRecipe,
  type ItemId,
} from '../survival/inventory';
import { useStore } from '../state/useStore';

interface InventoryPanelProps {
  onUseConsumable: (item: 'o2_canister' | 'battery_cell') => void;
  onCraftRecipe: (recipeId: FieldRecipe['id']) => void;
}

export function InventoryPanel({ onUseConsumable, onCraftRecipe }: InventoryPanelProps) {
  const inventoryOpen = useStore((s) => s.inventoryOpen);
  const setInventoryOpen = useStore((s) => s.setInventoryOpen);
  const inventory = useStore((s) => s.inventory);
  const suit = useStore((s) => s.suit);
  const nearCraftingStation = useStore((s) => s.base.nearCraftingStation);

  useEffect(() => {
    if (!inventoryOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setInventoryOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [inventoryOpen, setInventoryOpen]);

  if (!inventoryOpen) return null;

  const renderRecipeRow = (recipe: FieldRecipe, locked: boolean) => {
    const craftable = !locked && canCraftRecipe(inventory, recipe);
    const costSummary = Object.entries(recipe.inputs)
      .map(([itemId, qty]) => `${qty}× ${ITEM_CATALOG[itemId as ItemId].shortLabel}`)
      .join(' + ');

    return (
      <div
        key={recipe.id}
        class={`flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-xl border p-3 ${
          locked
            ? 'border-slate-800/70 bg-slate-900/40 opacity-70'
            : 'border-slate-800 bg-slate-900/75'
        }`}
      >
        <div>
          <div class="text-xs font-semibold text-slate-100">{recipe.label}</div>
          <div class="text-[11px] text-slate-400">{recipe.description}</div>
          <div class="mt-1 text-[11px] font-mono text-sky-300">
            {costSummary} → +{recipe.output.count} {ITEM_CATALOG[recipe.output.item].name}
          </div>
        </div>
        <button
          type="button"
          disabled={!craftable}
          onClick={() => onCraftRecipe(recipe.id)}
          class={`min-h-[36px] shrink-0 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
            craftable
              ? 'bg-emerald-400 text-slate-950 hover:bg-emerald-300 cursor-pointer'
              : 'border border-slate-700 bg-slate-900 text-slate-500 cursor-not-allowed'
          }`}
        >
          {locked ? 'Werkbank fehlt' : 'Herstellen'}
        </button>
      </div>
    );
  };

  return (
    <div
      class="safe-area-hud fixed inset-0 z-30 flex items-center justify-center bg-black/55 backdrop-blur-xs pointer-events-auto"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          setInventoryOpen(false);
        }
      }}
    >
      <div
        role="dialog"
        aria-label="EVA-Inventar"
        class="w-full max-w-lg max-h-full overflow-y-auto rounded-2xl border border-slate-700/80 bg-slate-950/95 p-5 text-slate-100 shadow-2xl"
      >
        <div class="flex items-center justify-between border-b border-slate-800 pb-3">
          <div>
            <h2 class="text-sm font-semibold tracking-wider uppercase text-sky-300">
              EVA-Inventar & Basis-Werkbank
            </h2>
            <p class="text-xs text-slate-400">
              O₂ {Math.round(suit.oxygen)}% · Energie {Math.round(suit.power)}% · Anzug {suit.suitTempC.toFixed(1)} °C
            </p>
          </div>
          <button
            type="button"
            onClick={() => setInventoryOpen(false)}
            class="min-h-[36px] min-w-[36px] rounded-lg border border-slate-700 bg-slate-900 px-2.5 text-xs text-slate-300 hover:border-slate-500 cursor-pointer"
          >
            ✕
          </button>
        </div>

        {/* Stored Resources & Consumables */}
        <div class="mt-4">
          <div class="text-xs font-medium uppercase tracking-wider text-slate-400 mb-2">
            Anzug-Frachtraum
          </div>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {ITEM_ORDER.map((id) => {
              const def = ITEM_CATALOG[id];
              const count = inventory[id] ?? 0;
              const isO2 = id === 'o2_canister';
              const isBattery = id === 'battery_cell';
              const canUse =
                (isO2 && count > 0 && suit.oxygen < 99.5) ||
                (isBattery && count > 0 && suit.power < 99.5);

              return (
                <div
                  key={id}
                  class={`flex flex-col justify-between rounded-xl border p-3 ${def.accentClass}`}
                >
                  <div class="flex items-start justify-between gap-2">
                    <div>
                      <div class="text-xs font-semibold">{def.name}</div>
                      <p class="mt-0.5 text-[11px] text-slate-300/80 leading-snug">
                        {def.description}
                      </p>
                    </div>
                    <span class="rounded-lg bg-slate-950/75 px-2 py-0.5 text-sm font-mono font-bold text-white">
                      {count}
                    </span>
                  </div>

                  {(isO2 || isBattery) && (
                    <button
                      type="button"
                      disabled={!canUse}
                      onClick={() => onUseConsumable(id)}
                      class={`mt-2.5 min-h-[32px] w-full rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                        canUse
                          ? 'bg-sky-400 text-slate-950 hover:bg-sky-300 cursor-pointer'
                          : 'bg-slate-900/60 text-slate-500 cursor-not-allowed'
                      }`}
                    >
                      {isO2 ? 'O₂ nachfüllen (+45 %)' : 'Akku laden (+45 %)'}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Field Crafting / Synthesis */}
        <div class="mt-5">
          <div class="text-xs font-medium uppercase tracking-wider text-slate-400 mb-2">
            Anzug-Feldsynthese (überall verfügbar)
          </div>
          <div class="space-y-2">
            {FIELD_RECIPES.map((recipe) => renderRecipeRow(recipe, false))}
          </div>
        </div>

        {/* Base Crafting Station Recipes */}
        <div class="mt-5">
          <div class="flex items-center justify-between mb-2">
            <span class="text-xs font-medium uppercase tracking-wider text-slate-400">
              Basis-Crafting-Station
            </span>
            <span
              class={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                nearCraftingStation
                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                  : 'bg-slate-800 text-slate-400 border border-slate-700'
              }`}
            >
              {nearCraftingStation ? '● Station aktiv' : 'Benötigt bestromte Werkbank'}
            </span>
          </div>
          <div class="space-y-2">
            {BASE_RECIPES.map((recipe) => renderRecipeRow(recipe, !nearCraftingStation))}
          </div>
        </div>
      </div>
    </div>
  );
}
