import { useStore } from '../state/useStore';
import type { ModuleKind, TechTier } from '../building/baseCatalog';
import type { FieldRecipe } from '../survival/inventory';
import { BuildBar } from './BuildBar';
import { HudOverlay } from './HudOverlay';
import { InventoryPanel } from './InventoryPanel';
import { SettingsPanel } from './SettingsPanel';
import { PwaBanner } from './PwaBanner';
import { TouchControls } from './TouchControls';

interface AppProps {
  onDropCrate: () => void;
  onToggleLamp: () => void;
  onToggleRover: () => void;
  onToggleRoverHeadlights: () => void;
  onAdvanceLunarTime: (phaseDelta: number) => void;
  onToggleBuildMode: () => void;
  onToggleCableMode: () => void;
  onSelectBuildTier: (tier: TechTier) => void;
  onSelectModuleKind: (kind: ModuleKind) => void;
  onTriggerCableAction: () => void;
  onDisconnectCables: () => void;
  onCancelCable: () => void;
  onRotateBuild: () => void;
  onPlaceBuild: () => void;
  onDismantleBuild: () => void;
  onToggleInspector: () => void;
  onTouchMove: (x: number, z: number, sprint: boolean) => void;
  onTouchLook: (dxPx: number, dyPx: number) => void;
  onTouchJumpChange: (held: boolean) => void;
  onTouchMineChange: (held: boolean) => void;
  onUseConsumable: (item: 'o2_canister' | 'battery_cell') => void;
  onCraftRecipe: (recipeId: FieldRecipe['id']) => void;
  onPermadeathRestart: () => void;
  onSaveNow: () => void;
  onExportSave: () => void;
  onImportSaveFile: (file: File) => void;
  onResetWorld: () => void;
}

export function App({
  onDropCrate,
  onToggleLamp,
  onToggleRover,
  onToggleRoverHeadlights,
  onAdvanceLunarTime,
  onToggleBuildMode,
  onToggleCableMode,
  onSelectBuildTier,
  onSelectModuleKind,
  onTriggerCableAction,
  onDisconnectCables,
  onCancelCable,
  onRotateBuild,
  onPlaceBuild,
  onDismantleBuild,
  onToggleInspector,
  onTouchMove,
  onTouchLook,
  onTouchJumpChange,
  onTouchMineChange,
  onUseConsumable,
  onCraftRecipe,
  onPermadeathRestart,
  onSaveNow,
  onExportSave,
  onImportSaveFile,
  onResetWorld,
}: AppProps) {
  const status = useStore((s) => s.status);
  const errorMessage = useStore((s) => s.errorMessage);

  return (
    <>
      {status === 'booting' && (
        <div class="fixed inset-0 z-40 flex flex-col items-center justify-center bg-black text-white pointer-events-auto">
          <div class="relative flex h-12 w-12 items-center justify-center">
            <div class="absolute inset-0 rounded-full border border-white/15" />
            <div class="h-12 w-12 animate-spin rounded-full border-2 border-transparent border-t-white" />
          </div>
          <p class="mt-5 text-[11px] font-semibold tracking-[0.3em] uppercase text-white">
            SPACEX · MOONSURVIVAL
          </p>
          <p class="mt-2 text-xs text-zinc-400">
            Initialisiere Starship, Optimus-Einheit &amp; 1/6 g Telemetrie…
          </p>
        </div>
      )}

      {status === 'error' && (
        <div class="fixed inset-0 z-40 flex items-center justify-center bg-black p-6 text-white pointer-events-auto">
          <div class="spx-panel-solid max-w-md rounded-xl p-6">
            <div class="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-red-400">
              <span class="h-1.5 w-1.5 rounded-full bg-red-500" />
              SYSTEM FAULT
            </div>
            <h1 class="mt-2 text-base font-semibold tracking-tight text-white">Startfehler</h1>
            <p class="mt-2 text-xs text-zinc-400 leading-relaxed">
              {errorMessage ?? 'Die 3D-Engine konnte in diesem Browser nicht gestartet werden.'}
            </p>
          </div>
        </div>
      )}

      <TouchControls
        onMove={onTouchMove}
        onLook={onTouchLook}
        onJumpChange={onTouchJumpChange}
        onMineChange={onTouchMineChange}
        onToggleLamp={onToggleLamp}
        onToggleRover={onToggleRover}
        onToggleRoverHeadlights={onToggleRoverHeadlights}
      />
      <HudOverlay
        onDropCrate={onDropCrate}
        onToggleLamp={onToggleLamp}
        onToggleRover={onToggleRover}
        onToggleRoverHeadlights={onToggleRoverHeadlights}
        onToggleBuildMode={onToggleBuildMode}
        onToggleCableMode={onToggleCableMode}
        onToggleInspector={onToggleInspector}
        onPermadeathRestart={onPermadeathRestart}
      />
      <BuildBar
        onSelectTier={onSelectBuildTier}
        onSelectModule={onSelectModuleKind}
        onToggleCableMode={onToggleCableMode}
        onTriggerCableAction={onTriggerCableAction}
        onDisconnectCables={onDisconnectCables}
        onCancelCable={onCancelCable}
        onRotate={onRotateBuild}
        onPlace={onPlaceBuild}
        onDismantle={onDismantleBuild}
        onClose={onToggleBuildMode}
      />
      <InventoryPanel onUseConsumable={onUseConsumable} onCraftRecipe={onCraftRecipe} />
      <SettingsPanel
        onSaveNow={onSaveNow}
        onExportSave={onExportSave}
        onImportSaveFile={onImportSaveFile}
        onResetWorld={onResetWorld}
        onAdvanceLunarTime={onAdvanceLunarTime}
      />
      <PwaBanner />
    </>
  );
}
