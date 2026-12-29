import {
  canAffordModule,
  MODULE_CATALOG,
  MODULES_BY_TIER,
  TECH_TIERS,
  type ModuleKind,
  type TechTier,
} from '../building/baseCatalog';
import { ITEM_CATALOG, type ItemId } from '../survival/inventory';
import { useStore } from '../state/useStore';

interface BuildBarProps {
  onSelectTier: (tier: TechTier) => void;
  onSelectModule: (kind: ModuleKind) => void;
  onToggleCableMode: () => void;
  onTriggerCableAction: () => void;
  onDisconnectCables: () => void;
  onCancelCable: () => void;
  onRotate: () => void;
  onPlace: () => void;
  onDismantle: () => void;
  onClose: () => void;
}

const TIER_LIST: readonly TechTier[] = [1, 2, 3];

export function BuildBar({
  onSelectTier,
  onSelectModule,
  onToggleCableMode,
  onTriggerCableAction,
  onDisconnectCables,
  onCancelCable,
  onRotate,
  onPlace,
  onDismantle,
  onClose,
}: BuildBarProps) {
  const status = useStore((s) => s.status);
  const buildMode = useStore((s) => s.buildMode);
  const cableMode = useStore((s) => s.cableMode);
  const selectedTier = useStore((s) => s.selectedBuildTier);
  const selectedKind = useStore((s) => s.selectedModuleKind);
  const unlockedTier = useStore((s) => s.base.unlockedTechTier);
  const preview = useStore((s) => s.buildPreview);
  const targetedModule = useStore((s) => s.targetedModule);
  const cableStartNodeId = useStore((s) => s.cableStartNodeId);
  const cableStartNodeName = useStore((s) => s.cableStartNodeName);
  const targetedPowerNode = useStore((s) => s.targetedPowerNode);
  const cableValidation = useStore((s) => s.cableValidation);
  const inventory = useStore((s) => s.inventory);
  const settingsOpen = useStore((s) => s.settingsOpen);
  const inventoryOpen = useStore((s) => s.inventoryOpen);

  if (status !== 'ready' || (!buildMode && !cableMode) || settingsOpen || inventoryOpen) {
    return null;
  }

  const activeDef = MODULE_CATALOG[selectedKind];
  const tierLocked = selectedTier > unlockedTier;
  const tierInfo = TECH_TIERS[selectedTier];
  const tierModules = MODULES_BY_TIER[selectedTier];

  return (
    <div class="safe-area-hud fixed bottom-2 left-0 right-0 z-25 flex flex-col items-center gap-1.5 pointer-events-none px-2">
      {/* Status & Action Pill */}
      {cableMode ? (
        <div class="pointer-events-auto flex flex-wrap items-center justify-center gap-2 rounded-xl border border-cyan-500/60 bg-slate-950/92 px-3 py-1.5 text-xs backdrop-blur-md shadow-xl">
          <span class="font-semibold text-cyan-300">⚡ Stromleitungen ziehen</span>
          <span class="text-slate-600">·</span>
          {cableStartNodeId ? (
            <span class="text-[11px] text-amber-200">
              Start: <strong>{cableStartNodeName}</strong> →{' '}
              {targetedPowerNode && targetedPowerNode.id !== cableStartNodeId
                ? `${targetedPowerNode.name} (${cableValidation?.distance ?? '?'} m)`
                : 'Zielmodul anvisieren'}
            </span>
          ) : (
            <span class="text-[11px] text-slate-300">
              {targetedPowerNode
                ? `Anvisiert: ${targetedPowerNode.name}`
                : 'Solar-Array, Akku, Modul oder Starship-Verteiler anvisieren'}
            </span>
          )}

          <div class="flex items-center gap-1.5 ml-1">
            <button
              type="button"
              disabled={!targetedPowerNode}
              onClick={onTriggerCableAction}
              class={`min-h-[30px] rounded-lg px-2.5 text-[11px] font-semibold transition ${
                targetedPowerNode
                  ? 'bg-cyan-400 text-slate-950 hover:bg-cyan-300 cursor-pointer'
                  : 'bg-slate-800 text-slate-500 cursor-not-allowed'
              }`}
            >
              {!cableStartNodeId
                ? 'Start setzen'
                : cableValidation?.alreadyConnected
                  ? 'Trennen'
                  : 'Verbinden'}
            </button>

            {cableStartNodeId && (
              <button
                type="button"
                onClick={onCancelCable}
                class="min-h-[30px] rounded-lg border border-slate-700 bg-slate-900 px-2 text-[11px] text-slate-300 hover:border-slate-500 cursor-pointer"
              >
                Abbrechen
              </button>
            )}

            {!cableStartNodeId && targetedPowerNode && (
              <button
                type="button"
                onClick={onDisconnectCables}
                class="min-h-[30px] rounded-lg border border-rose-500/50 bg-rose-500/20 px-2 text-[11px] text-rose-200 hover:bg-rose-500/30 cursor-pointer"
                title="Alle Kabel dieses Moduls entfernen (Taste X)"
              >
                Kabel lösen (X)
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              class="min-h-[30px] rounded-lg border border-slate-700 bg-slate-900 px-2 text-[11px] text-slate-300 hover:border-slate-500 cursor-pointer"
              title="Beenden (Taste B / C)"
            >
              ✕
            </button>
          </div>
        </div>
      ) : (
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
              class="min-h-[30px] rounded-lg border border-slate-700 bg-slate-900 px-2.5 text-[11px] font-medium text-slate-200 hover:border-sky-400 cursor-pointer"
              title="Um 45° drehen (Taste R)"
            >
              Drehen (R)
            </button>

            <button
              type="button"
              disabled={!preview?.valid}
              onClick={onPlace}
              class={`min-h-[30px] rounded-lg px-3 text-[11px] font-semibold transition ${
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
                class="min-h-[30px] rounded-lg border border-rose-500/50 bg-rose-500/20 px-2.5 text-[11px] font-medium text-rose-200 hover:bg-rose-500/30 cursor-pointer"
                title="Anvisiertes Modul zurückbauen (Taste X)"
              >
                Rückbau: {targetedModule.name} (X)
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              class="min-h-[30px] rounded-lg border border-slate-700 bg-slate-900 px-2 text-[11px] text-slate-300 hover:border-slate-500 cursor-pointer"
              title="Baumodus beenden (Taste B)"
            >
              ✕
            </button>
          </div>
        </div>
      )}

      {/* Tech Tier Selector Tabs + Power Cable Tool Button */}
      <div class="pointer-events-auto flex flex-wrap items-center justify-center gap-1.5 rounded-xl border border-slate-700/80 bg-slate-950/90 p-1.5 backdrop-blur-md shadow-xl">
        {TIER_LIST.map((tier) => {
          const info = TECH_TIERS[tier];
          const locked = tier > unlockedTier;
          const active = !cableMode && selectedTier === tier;
          return (
            <button
              key={tier}
              type="button"
              onClick={() => onSelectTier(tier)}
              class={`min-h-[30px] rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition cursor-pointer ${
                active
                  ? 'border-sky-400 bg-sky-500/25 text-white'
                  : locked
                    ? 'border-slate-800 bg-slate-900/60 text-slate-500 hover:border-slate-700'
                    : 'border-slate-800 bg-slate-900/80 text-slate-300 hover:border-slate-600'
              }`}
              title={locked ? info.unlockRequirement : info.subtitle}
            >
              {locked ? '🔒 ' : '✓ '}
              {info.shortLabel}
            </button>
          );
        })}

        <div class="h-5 w-px bg-slate-700/80 mx-0.5" />

        <button
          type="button"
          onClick={onToggleCableMode}
          class={`min-h-[30px] rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition cursor-pointer ${
            cableMode
              ? 'border-cyan-400 bg-cyan-500/30 text-cyan-100 shadow-[0_0_10px_rgba(34,211,238,0.3)]'
              : 'border-cyan-500/40 bg-cyan-950/50 text-cyan-200 hover:border-cyan-400'
          }`}
          title="Stromleitungen zwischen Solar-Arrays, Akkus, Fabriken & Habitaten ziehen (Taste C)"
        >
          ⚡ Stromleitung (C)
        </button>
      </div>

      {/* Tier Unlock Banner OR Tier Module Cards */}
      {!cableMode && (
        <div class="pointer-events-auto flex max-w-full flex-col items-center gap-1.5 rounded-2xl border border-slate-700/80 bg-slate-950/90 p-2 backdrop-blur-md shadow-2xl">
          {tierLocked && (
            <div class="rounded-lg border border-amber-500/40 bg-amber-950/50 px-3 py-1 text-[11px] text-amber-200">
              🔒 <strong>{tierInfo.label} gesperrt:</strong> {tierInfo.unlockRequirement}
            </div>
          )}

          <div class="flex max-w-full items-stretch gap-1.5 overflow-x-auto">
            {tierModules.map((kind) => {
              const def = MODULE_CATALOG[kind];
              const selected = selectedKind === kind;
              const affordable = canAffordModule(inventory, kind);
              const costText = Object.entries(def.cost)
                .map(([id, qty]) => `${qty} ${ITEM_CATALOG[id as ItemId].shortLabel}`)
                .join(' · ');

              const specBadge =
                def.powerGenKw > 0
                  ? `+${def.powerGenKw} kW`
                  : def.batteryCapacity >= 50
                    ? `${def.batteryCapacity} kWh`
                    : def.settlerCapacity > 0
                      ? `${def.settlerCapacity} Siedler`
                      : def.o2GenRate > 0
                        ? `+${def.o2GenRate} O₂/s`
                        : def.powerDemandKw > 0
                          ? `-${def.powerDemandKw} kW`
                          : 'Relais 26m';

              return (
                <button
                  key={kind}
                  type="button"
                  onClick={() => onSelectModule(kind)}
                  class={`flex min-w-[116px] flex-col justify-between rounded-xl border px-2.5 py-2 text-left transition cursor-pointer ${
                    tierLocked
                      ? 'border-slate-800/70 bg-slate-900/40 text-slate-500 opacity-75'
                      : selected
                        ? 'border-sky-400 bg-sky-500/20 text-white'
                        : 'border-slate-800 bg-slate-900/80 text-slate-300 hover:border-slate-600'
                  }`}
                  title={def.description}
                >
                  <div class="flex items-center justify-between gap-1">
                    <span class="text-xs font-semibold truncate">{def.shortLabel}</span>
                    <span class="rounded bg-slate-950/80 px-1 py-0.5 text-[9px] font-mono text-slate-400">
                      {def.hotkey}
                    </span>
                  </div>
                  <div class="mt-0.5 text-[10px] font-mono text-sky-300/90">{specBadge}</div>
                  <div
                    class={`mt-1 text-[10px] font-mono leading-tight ${
                      tierLocked
                        ? 'text-slate-500'
                        : affordable
                          ? 'text-emerald-300/90'
                          : 'text-rose-400/90'
                    }`}
                  >
                    {costText}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
