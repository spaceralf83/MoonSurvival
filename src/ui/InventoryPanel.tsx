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
    if (recipe.requiresRefinery && !base.nearRefinery) return 'Raffinerie fehlt';
    if (recipe.requiresCraftingStation && !base.nearCraftingStation) return 'Fabrik fehlt';
    if (recipe.requiresIcePlant && !base.nearIcePlant) return 'Eiswerk fehlt';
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
        class={`flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 rounded-lg border p-3 ${
          locked
            ? 'border-white/6 bg-white/[0.015] opacity-60'
            : 'border-white/10 bg-white/[0.03]'
        }`}
      >
        <div>
          <div class="text-xs font-semibold text-white">{recipe.label}</div>
          <div class="mt-0.5 text-[11px] text-zinc-400">{recipe.description}</div>
          <div class="mt-1 spx-num text-[11px] text-zinc-300">
            {costSummary} →{' '}
            <strong class="text-white">
              +{recipe.output.count} {ITEM_CATALOG[recipe.output.item].name}
            </strong>
          </div>
        </div>
        <button
          type="button"
          disabled={!craftable}
          onClick={() => onCraftRecipe(recipe.id)}
          class={`min-h-[34px] shrink-0 rounded-md px-3.5 py-1.5 text-[10px] font-semibold uppercase tracking-wider transition ${
            craftable
              ? 'bg-white text-black hover:bg-zinc-200 cursor-pointer'
              : 'border border-white/10 bg-white/[0.03] text-zinc-500 cursor-not-allowed'
          }`}
        >
          {lockReason ?? 'Fertigen'}
        </button>
      </div>
    );
  };

  return (
    <div
      class="safe-area-hud fixed inset-0 z-30 flex items-center justify-center bg-black/70 backdrop-blur-sm pointer-events-auto"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          setInventoryOpen(false);
        }
      }}
    >
      <div
        role="dialog"
        aria-label="Optimus Frachtraum & Fabriken"
        class="spx-panel-solid w-full max-w-lg max-h-full overflow-y-auto rounded-xl p-5 text-white"
      >
        <div class="flex items-center justify-between border-b border-white/10 pb-3.5">
          <div>
            <div class="spx-label text-zinc-400">OPTIMUS PAYLOAD BAY</div>
            <h2 class="mt-0.5 text-sm font-semibold tracking-wide uppercase text-white">
              Frachtraum &amp; Fertigung
            </h2>
            <p class="mt-0.5 spx-num text-[11px] text-zinc-400">
              BATTERY {Math.round(suit.power)}% · CHASSIS {Math.round(suit.health)}% · CORE{' '}
              {suit.suitTempC.toFixed(1)}°C
            </p>
          </div>
          <button
            type="button"
            onClick={() => setInventoryOpen(false)}
            class="min-h-[34px] min-w-[34px] rounded-md border border-white/15 bg-white/5 px-2.5 text-xs text-zinc-300 hover:border-white/40 hover:text-white cursor-pointer"
          >
            ✕
          </button>
        </div>

        {/* Stored Resources & Battery Cells */}
        <div class="mt-4">
          <div class="spx-label mb-2">FRACHT-KOMPARTIMENT</div>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {ITEM_ORDER.map((id) => {
              const def = ITEM_CATALOG[id];
              const count = inventory[id] ?? 0;
              const isBattery = id === 'battery_cell';
              const canUse = isBattery && count > 0 && suit.power < 99.5;

              return (
                <div
                  key={id}
                  class="flex flex-col justify-between rounded-lg border border-white/10 bg-white/[0.03] p-3"
                >
                  <div class="flex items-start justify-between gap-2">
                    <div>
                      <div class="text-xs font-semibold text-white">{def.name}</div>
                      <p class="mt-0.5 text-[11px] text-zinc-400 leading-snug">{def.description}</p>
                    </div>
                    <span class="spx-num rounded border border-white/15 bg-black/60 px-2 py-0.5 text-sm font-semibold text-white">
                      {count}
                    </span>
                  </div>

                  {isBattery && (
                    <button
                      type="button"
                      disabled={!canUse}
                      onClick={() => onUseConsumable(id)}
                      class={`mt-2.5 min-h-[32px] w-full rounded-md px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider transition ${
                        canUse
                          ? 'bg-emerald-500 text-black hover:bg-emerald-400 cursor-pointer'
                          : 'border border-white/10 bg-white/[0.02] text-zinc-600 cursor-not-allowed'
                      }`}
                    >
                      Optimus laden (+45 %)
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Field Crafting */}
        <div class="mt-5">
          <div class="spx-label mb-2">FELD-SYNTHESE (ÜBERALL VERFÜGBAR)</div>
          <div class="space-y-2">{FIELD_RECIPES.map((recipe) => renderRecipeRow(recipe))}</div>
        </div>

        {/* Tier 2 Industrial Factories */}
        <div class="mt-5">
          <div class="flex flex-wrap items-center justify-between gap-2 mb-2">
            <span class="spx-label">TIER-2-FABRIKEN (VERKABELT)</span>
            <div class="flex items-center gap-1.5 text-[9px] font-semibold uppercase tracking-wider">
              <span
                class={`rounded border px-2 py-0.5 ${
                  base.nearRefinery
                    ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-400'
                    : 'border-white/10 bg-white/[0.03] text-zinc-500'
                }`}
              >
                Raffinerie {base.nearRefinery ? '●' : '○'}
              </span>
              <span
                class={`rounded border px-2 py-0.5 ${
                  base.nearCraftingStation
                    ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-400'
                    : 'border-white/10 bg-white/[0.03] text-zinc-500'
                }`}
              >
                Fabrik {base.nearCraftingStation ? '●' : '○'}
              </span>
              <span
                class={`rounded border px-2 py-0.5 ${
                  base.nearIcePlant
                    ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-400'
                    : 'border-white/10 bg-white/[0.03] text-zinc-500'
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
