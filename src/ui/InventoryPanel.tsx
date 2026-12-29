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
  const base = useStore((s) => s.base);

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

  const isRecipeLocked = (recipe: FieldRecipe): string | null => {
    if (recipe.requiresRefinery && !base.nearRefinery) return 'Erz-Raffinerie fehlt';
    if (recipe.requiresCraftingStation && !base.nearCraftingStation) return 'Komponenten-Fabrik fehlt';
    if (recipe.requiresIcePlant && !base.nearIcePlant) return 'Eis-Werk fehlt';
    return null;
  };

  const renderRecipeRow = (recipe: FieldRecipe) => {
    const lockReason = isRecipeLocked(recipe);
    const locked = lockReason !== null;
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
          {lockReason ?? 'Herstellen'}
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
        aria-label="Optimus Frachtraum & Fabriken"
        class="w-full max-w-lg max-h-full overflow-y-auto rounded-2xl border border-slate-700/80 bg-slate-950/95 p-5 text-slate-100 shadow-2xl"
      >
        <div class="flex items-center justify-between border-b border-slate-800 pb-3">
          <div>
            <h2 class="text-sm font-semibold tracking-wider uppercase text-sky-300">
              Optimus Frachtraum & Fabriken
            </h2>
            <p class="text-xs text-slate-400">
              Energie {Math.round(suit.power)}% · Chassis {Math.round(suit.health)}% · Kern{' '}
              {suit.suitTempC.toFixed(1)} °C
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

        {/* Stored Resources, Manufactured Materials & Battery Cells */}
        <div class="mt-4">
          <div class="text-xs font-medium uppercase tracking-wider text-slate-400 mb-2">
            Fracht-Kompartiment
          </div>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {ITEM_ORDER.map((id) => {
              const def = ITEM_CATALOG[id];
              const count = inventory[id] ?? 0;
              const isBattery = id === 'battery_cell';
              const canUse = isBattery && count > 0 && suit.power < 99.5;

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

                  {isBattery && (
                    <button
                      type="button"
                      disabled={!canUse}
                      onClick={() => onUseConsumable(id)}
                      class={`mt-2.5 min-h-[32px] w-full rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                        canUse
                          ? 'bg-emerald-400 text-slate-950 hover:bg-emerald-300 cursor-pointer'
                          : 'bg-slate-900/60 text-slate-500 cursor-not-allowed'
                      }`}
                    >
                      Optimus laden (+45 % Energie)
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
            Optimus Feld-Fertigung (überall verfügbar)
          </div>
          <div class="space-y-2">{FIELD_RECIPES.map((recipe) => renderRecipeRow(recipe))}</div>
        </div>

        {/* Tier 2 Industrial Factories */}
        <div class="mt-5">
          <div class="flex flex-wrap items-center justify-between gap-2 mb-2">
            <span class="text-xs font-medium uppercase tracking-wider text-slate-400">
              Stufe-2-Fabriken (verkabelt & bestromt)
            </span>
            <div class="flex items-center gap-1.5 text-[10px] font-semibold">
              <span
                class={`rounded-full px-2 py-0.5 border ${
                  base.nearRefinery
                    ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                    : 'bg-slate-800 text-slate-400 border-slate-700'
                }`}
              >
                Raffinerie {base.nearRefinery ? '●' : '○'}
              </span>
              <span
                class={`rounded-full px-2 py-0.5 border ${
                  base.nearCraftingStation
                    ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                    : 'bg-slate-800 text-slate-400 border-slate-700'
                }`}
              >
                Fabrik {base.nearCraftingStation ? '●' : '○'}
              </span>
              <span
                class={`rounded-full px-2 py-0.5 border ${
                  base.nearIcePlant
                    ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                    : 'bg-slate-800 text-slate-400 border-slate-700'
                }`}
              >
                Eiswerk {base.nearIcePlant ? '●' : '○'}
              </span>
            </div>
          </div>
          <div class="space-y-2">{BASE_RECIPES.map((recipe) => renderRecipeRow(recipe))}</div>
        </div>
      </div>
    </div>
  );
}
