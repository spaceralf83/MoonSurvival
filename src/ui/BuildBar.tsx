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
  const base = useStore((s) => s.base);
  const unlockedTier = base.unlockedTechTier;
  const has3DPrinter = base.has3DPrinter;
  const hasPowered3DPrinter = base.hasPowered3DPrinter;
  const hasRoverChargingDock = base.hasRoverChargingDock;
  const roverBuilt = useStore((s) => s.roverBuilt);
  const starterRobotDockUsed = useStore((s) => s.starterRobotDockUsed);
  const preview = useStore((s) => s.buildPreview);
  const targetedModule = useStore((s) => s.targetedModule);
  const cableStartNodeId = useStore((s) => s.cableStartNodeId);
  const cableStartNodeName = useStore((s) => s.cableStartNodeName);
  const targetedPowerNode = useStore((s) => s.targetedPowerNode);
  const targetedCable = useStore((s) => s.targetedCable);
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
  const canAffordCable = canAffordModule(inventory, 'power_cable');

  return (
    <div class="safe-area-hud fixed bottom-2 left-0 right-0 z-25 flex flex-col items-center gap-1.5 pointer-events-none px-2">
      {/* Status & Action Command Strip */}
      {cableMode ? (
        <div class="spx-panel-solid pointer-events-auto flex flex-wrap items-center justify-center gap-2.5 rounded-lg border-blue-500/50 px-3.5 py-2 text-xs">
          <span class="text-[10px] font-semibold uppercase tracking-[0.14em] text-blue-400">
            ⚡ STROMKABEL (1 ERZ)
          </span>
          <span class="text-white/15">|</span>
          {!canAffordCable && !cableValidation?.alreadyConnected && !targetedCable ? (
            <span class="text-[11px] text-red-400">Ressourcen fehlen (1 Erz)</span>
          ) : cableStartNodeId ? (
            <span class="text-[11px] text-zinc-200 spx-num">
              START <strong class="text-white">{cableStartNodeName}</strong> →{' '}
              {targetedPowerNode && targetedPowerNode.id !== cableStartNodeId
                ? `${targetedPowerNode.name} (${cableValidation?.distance ?? '?'} m)`
                : 'Zielmodul anvisieren'}
            </span>
          ) : targetedCable ? (
            <span class="text-[11px] text-red-300">
              KABEL: {targetedCable.fromName} ↔ {targetedCable.toName}
            </span>
          ) : (
            <span class="text-[11px] text-zinc-300">
              {targetedPowerNode
                ? `TARGET: ${targetedPowerNode.name}`
                : 'Solar-Array, Akku, Modul, Kabel oder Starship-Port anvisieren'}
            </span>
          )}

          <div class="flex items-center gap-1.5 ml-1">
            <button
              type="button"
              disabled={!targetedPowerNode}
              onClick={onTriggerCableAction}
              class={`min-h-[30px] rounded-md px-3 text-[10px] font-semibold uppercase tracking-wider transition ${
                targetedPowerNode
                  ? 'bg-blue-500 text-white hover:bg-blue-400 cursor-pointer'
                  : 'bg-white/5 text-zinc-600 cursor-not-allowed'
              }`}
            >
              {!cableStartNodeId
                ? 'Start'
                : cableValidation?.alreadyConnected
                  ? 'Trennen'
                  : 'Verbinden'}
            </button>

            {cableStartNodeId && (
              <button
                type="button"
                onClick={onCancelCable}
                class="min-h-[30px] rounded-md border border-white/15 bg-white/5 px-2.5 text-[10px] font-medium uppercase tracking-wider text-zinc-300 hover:border-white/40 cursor-pointer"
              >
                Abbrechen
              </button>
            )}

            {!cableStartNodeId && (targetedCable || targetedPowerNode) && (
              <button
                type="button"
                onClick={onDisconnectCables}
                class="min-h-[30px] rounded-md border border-red-500/40 bg-red-500/15 px-2.5 text-[10px] font-semibold uppercase tracking-wider text-red-300 hover:bg-red-500/25 cursor-pointer"
                title={
                  targetedCable
                    ? 'Anvisiertes Stromkabel entfernen (Taste X)'
                    : 'Alle Kabel dieses Moduls entfernen (Taste X)'
                }
              >
                {targetedCable ? 'Kabel entfernen [X]' : 'Kabel lösen [X]'}
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              class="min-h-[30px] rounded-md border border-white/15 bg-white/5 px-2 text-xs text-zinc-400 hover:border-white/40 hover:text-white cursor-pointer"
              title="Baumodus beenden (Taste B)"
            >
              ✕
            </button>
          </div>
        </div>
      ) : (
        <div class="spx-panel-solid pointer-events-auto flex flex-wrap items-center justify-center gap-2.5 rounded-lg px-3.5 py-2 text-xs">
          <span class="font-semibold text-white">{activeDef.name}</span>
          <span class="text-white/15">|</span>
          {preview?.snappedToModuleId && (
            <span class="rounded border border-blue-400/40 bg-blue-500/15 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-blue-300">
              MAG-SNAP
            </span>
          )}
          {preview?.valid ? (
            <span class="text-[11px] font-medium text-emerald-400">READY</span>
          ) : (
            <span class="text-[11px] text-red-400">{preview?.reason ?? 'Position prüfen'}</span>
          )}

          <div class="flex items-center gap-1.5 ml-1">
            <button
              type="button"
              onClick={onRotate}
              class="min-h-[30px] rounded-md border border-white/15 bg-white/5 px-2.5 text-[10px] font-semibold uppercase tracking-wider text-zinc-200 hover:border-white/40 cursor-pointer"
              title="Um 45° drehen (Taste R)"
            >
              Drehen [R]
            </button>

            <button
              type="button"
              disabled={!preview?.valid}
              onClick={onPlace}
              class={`min-h-[30px] rounded-md px-3 text-[10px] font-semibold uppercase tracking-wider transition ${
                preview?.valid
                  ? 'bg-white text-black hover:bg-zinc-200 cursor-pointer'
                  : 'bg-white/5 text-zinc-600 cursor-not-allowed'
              }`}
            >
              Platzieren
            </button>

            {targetedModule ? (
              <button
                type="button"
                onClick={onDismantle}
                class="min-h-[30px] rounded-md border border-red-500/40 bg-red-500/15 px-2.5 text-[10px] font-semibold uppercase tracking-wider text-red-300 hover:bg-red-500/25 cursor-pointer"
                title="Anvisiertes Modul zurückbauen (Taste X)"
              >
                Rückbau: {targetedModule.name} [X]
              </button>
            ) : targetedCable ? (
              <button
                type="button"
                onClick={onDismantle}
                class="min-h-[30px] rounded-md border border-red-500/40 bg-red-500/15 px-2.5 text-[10px] font-semibold uppercase tracking-wider text-red-300 hover:bg-red-500/25 cursor-pointer"
                title="Anvisiertes Stromkabel entfernen (Taste X)"
              >
                Kabel entfernen [X]
              </button>
            ) : null}

            <button
              type="button"
              onClick={onClose}
              class="min-h-[30px] rounded-md border border-white/15 bg-white/5 px-2 text-xs text-zinc-400 hover:border-white/40 hover:text-white cursor-pointer"
              title="Baumodus beenden (Taste B)"
            >
              ✕
            </button>
          </div>
        </div>
      )}

      {/* Tesla-style Segmented Tech Tier Selector */}
      <div class="spx-panel-solid pointer-events-auto flex flex-wrap items-center justify-center gap-1 rounded-lg p-1">
        {TIER_LIST.map((tier) => {
          const info = TECH_TIERS[tier];
          const locked = tier > unlockedTier;
          const active = selectedTier === tier;
          return (
            <button
              key={tier}
              type="button"
              onClick={() => onSelectTier(tier)}
              class={`min-h-[30px] rounded-md px-3 py-1 text-[10px] font-semibold uppercase tracking-wider transition cursor-pointer ${
                active
                  ? 'bg-white text-black'
                  : locked
                    ? 'text-zinc-600 hover:text-zinc-400'
                    : 'text-zinc-300 hover:bg-white/8 hover:text-white'
              }`}
              title={locked ? info.unlockRequirement : info.subtitle}
            >
              {locked ? '🔒 ' : ''}
              {info.shortLabel}
            </button>
          );
        })}
      </div>

      {/* Tier Unlock / Cornerstone Banner & Module Selection Cards */}
      <div class="spx-panel-solid pointer-events-auto flex max-w-full flex-col items-center gap-1.5 rounded-xl p-2">
        {!has3DPrinter && selectedTier === 1 && (
          <div class="rounded-md border border-cyan-500/35 bg-cyan-500/10 px-3 py-1 text-[11px] text-cyan-200">
            <strong>Start:</strong> Platziere den <strong>3D-Drucker [1]</strong> &amp; deine{' '}
            <strong>Gratis-Roboter-Ladestation [6]</strong> und verbinde sie per{' '}
            <strong>Stromkabel [2]</strong> mit einem der 4 Starship-Ports!
          </div>
        )}

        {has3DPrinter && !hasPowered3DPrinter && selectedTier === 1 && (
          <div class="rounded-md border border-amber-500/35 bg-amber-500/10 px-3 py-1 text-[11px] text-amber-200">
            ⚡ <strong>3D-Drucker ohne Strom:</strong> Verbinde den 3D-Drucker per{' '}
            <strong>Stromkabel [2]</strong> mit dem Starship-Akku oder Solar/Batterie.
          </div>
        )}

        {tierLocked && (
          <div class="rounded-md border border-amber-500/35 bg-amber-500/10 px-3 py-1 text-[11px] text-amber-300">
            🔒 <strong>{tierInfo.label} gesperrt:</strong> {tierInfo.unlockRequirement}
          </div>
        )}

        <div class="flex max-w-full items-stretch gap-1.5 overflow-x-auto">
          {tierModules.map((kind) => {
            const def = MODULE_CATALOG[kind];
            const selected = selectedKind === kind;
            const isFreeStarterDock = kind === 'charging_dock' && !starterRobotDockUsed;
            const affordable = isFreeStarterDock || canAffordModule(inventory, kind);
            const needsPrinterFirst =
              kind !== 'printer_3d' &&
              kind !== 'power_cable' &&
              !isFreeStarterDock &&
              (!has3DPrinter || !hasPowered3DPrinter);
            const needsRoverDock = kind === 'lunar_rover' && !hasRoverChargingDock;
            const roverDone = kind === 'lunar_rover' && roverBuilt;
            const cardDimmed = tierLocked || needsPrinterFirst || needsRoverDock || roverDone;
            const costText = isFreeStarterDock
              ? '1× Gratis-Start'
              : Object.entries(def.cost)
                  .map(([id, qty]) => `${qty} ${ITEM_CATALOG[id as ItemId].shortLabel}`)
                  .join(' · ');

            const specBadge =
              kind === 'printer_3d'
                ? '-0,5 / -5,5 kW'
                : kind === 'power_cable'
                  ? '⚡ Kabel · 26m'
                  : kind === 'charging_dock'
                    ? isFreeStarterDock
                      ? '1× GRATIS · -1,2 kW'
                      : 'Roboter · -1,2 kW'
                    : kind === 'rover_charging_dock'
                      ? 'Rover · -2,5 kW'
                      : kind === 'lunar_rover'
                        ? roverBuilt
                          ? 'Bereits gebaut'
                          : needsRoverDock
                            ? '🔒 Rover-Dock nötig'
                            : '4×4 Rover'
                        : def.powerGenKw > 0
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
                class={`flex min-w-[118px] flex-col justify-between rounded-lg border px-3 py-2 text-left transition cursor-pointer ${
                  cardDimmed
                    ? 'border-white/5 bg-white/[0.02] text-zinc-600 opacity-70'
                    : selected
                      ? kind === 'power_cable'
                        ? 'border-blue-400 bg-blue-500/20 text-white'
                        : 'border-white bg-white/12 text-white'
                      : 'border-white/10 bg-white/[0.03] text-zinc-300 hover:border-white/30 hover:text-white'
                }`}
                title={def.description}
              >
                <div class="flex items-center justify-between gap-1.5">
                  <span class="text-xs font-semibold truncate">
                    {needsPrinterFirst || needsRoverDock ? '🔒 ' : ''}
                    {def.shortLabel}
                  </span>
                  <span class="spx-num rounded border border-white/15 px-1 py-0.5 text-[9px] text-zinc-400">
                    {def.hotkey}
                  </span>
                </div>
                <div class="mt-1 spx-num text-[10px] font-medium uppercase tracking-wider text-zinc-300">
                  {specBadge}
                </div>
                <div
                  class={`mt-1 spx-num text-[10px] leading-tight ${
                    cardDimmed
                      ? 'text-zinc-600'
                      : affordable
                        ? 'text-emerald-400'
                        : 'text-red-400'
                  }`}
                >
                  {costText}
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
