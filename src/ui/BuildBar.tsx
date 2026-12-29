import {
  canAffordModule,
  MODULE_CATALOG,
  MODULE_ORDER,
  type ModuleKind,
} from '../building/baseCatalog';
import { ITEM_CATALOG, type ItemId } from '../survival/inventory';
import { useStore } from '../state/useStore';

interface BuildBarProps {
  onSelectModule: (kind: ModuleKind) => void;
  onRotate: () => void;
  onPlace: () => void;
  onDismantle: () => void;
  onClose: () => void;
}

export function BuildBar({
  onSelectModule,
  onRotate,
  onPlace,
  onDismantle,
  onClose,
}: BuildBarProps) {
  const status = useStore((s) => s.status);
  const buildMode = useStore((s) => s.buildMode);
  const selectedKind = useStore((s) => s.selectedModuleKind);
  const preview = useStore((s) => s.buildPreview);
  const targetedModule = useStore((s) => s.targetedModule);
  const inventory = useStore((s) => s.inventory);
  const settingsOpen = useStore((s) => s.settingsOpen);
  const inventoryOpen = useStore((s) => s.inventoryOpen);

  if (status !== 'ready' || !buildMode || settingsOpen || inventoryOpen) return null;

  const activeDef = MODULE_CATALOG[selectedKind];

  return (
    <div class="safe-area-hud fixed bottom-2 left-0 right-0 z-25 flex flex-col items-center gap-2 pointer-events-none">
      {/* Placement & Snapping Status Pill */}
      <div class="pointer-events-auto flex flex-wrap items-center justify-center gap-2 rounded-xl border border-slate-700/80 bg-slate-950/90 px-3 py-1.5 text-xs backdrop-blur-md shadow-xl">
        <span class="font-semibold text-sky-200">{activeDef.name}</span>
        <span class="text-slate-600">·</span>
        {preview?.snappedToModuleId && (
          <span class="rounded bg-cyan-500/20 border border-cyan-400/40 px-1.5 py-0.5 text-[10px] font-mono text-cyan-200">
            Magnet-Snap
          </span>
        )}
        {preview?.valid ? (
          <span class="text-[11px] text-emerald-300">Platzierbar</span>
        ) : (
          <span class="text-[11px] text-rose-300">{preview?.reason ?? 'Position prüfen'}</span>
        )}

        <div class="flex items-center gap-1.5 ml-1">
          <button
            type="button"
            onClick={onRotate}
            class="min-h-[32px] rounded-lg border border-slate-700 bg-slate-900 px-2.5 text-[11px] font-medium text-slate-200 hover:border-sky-400 cursor-pointer"
            title="Um 45° drehen (Taste R)"
          >
            Drehen (R)
          </button>

          <button
            type="button"
            disabled={!preview?.valid}
            onClick={onPlace}
            class={`min-h-[32px] rounded-lg px-3 text-[11px] font-semibold transition ${
              preview?.valid
                ? 'bg-emerald-400 text-slate-950 hover:bg-emerald-300 cursor-pointer'
                : 'bg-slate-800 text-slate-500 cursor-not-allowed'
            }`}
          >
            Platzieren
          </button>

          {targetedModule && (
            <button
              type="button"
              onClick={onDismantle}
              class="min-h-[32px] rounded-lg border border-rose-500/50 bg-rose-500/20 px-2.5 text-[11px] font-medium text-rose-200 hover:bg-rose-500/30 cursor-pointer"
              title="Anvisiertes Modul zurückbauen (Taste X)"
            >
              Rückbau: {targetedModule.name} (X)
            </button>
          )}

          <button
            type="button"
            onClick={onClose}
            class="min-h-[32px] rounded-lg border border-slate-700 bg-slate-900 px-2 text-[11px] text-slate-300 hover:border-slate-500 cursor-pointer"
            title="Baumodus beenden (Taste B)"
          >
            ✕
          </button>
        </div>
      </div>

      {/* 6-Module Build Hotbar */}
      <div class="pointer-events-auto flex max-w-full items-stretch gap-1.5 overflow-x-auto rounded-2xl border border-slate-700/80 bg-slate-950/90 p-2 backdrop-blur-md shadow-2xl">
        {MODULE_ORDER.map((kind) => {
          const def = MODULE_CATALOG[kind];
          const selected = selectedKind === kind;
          const affordable = canAffordModule(inventory, kind);
          const costText = Object.entries(def.cost)
            .map(([id, qty]) => `${qty} ${ITEM_CATALOG[id as ItemId].shortLabel}`)
            .join(' · ');

          return (
            <button
              key={kind}
              type="button"
              onClick={() => onSelectModule(kind)}
              class={`flex min-w-[104px] flex-col justify-between rounded-xl border px-2.5 py-2 text-left transition cursor-pointer ${
                selected
                  ? 'border-sky-400 bg-sky-500/20 text-white'
                  : 'border-slate-800 bg-slate-900/80 text-slate-300 hover:border-slate-600'
              }`}
            >
              <div class="flex items-center justify-between gap-1">
                <span class="text-xs font-semibold truncate">{def.shortLabel}</span>
                <span class="rounded bg-slate-950/80 px-1 py-0.5 text-[9px] font-mono text-slate-400">
                  {def.hotkey}
                </span>
              </div>
              <div
                class={`mt-1 text-[10px] font-mono leading-tight ${
                  affordable ? 'text-emerald-300/90' : 'text-rose-400/90'
                }`}
              >
                {costText}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
