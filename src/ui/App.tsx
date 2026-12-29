import { useStore } from '../state/useStore';
import type { FieldRecipe } from '../survival/inventory';
import { HudOverlay } from './HudOverlay';
import { InventoryPanel } from './InventoryPanel';
import { SettingsPanel } from './SettingsPanel';
import { PwaBanner } from './PwaBanner';
import { TouchControls } from './TouchControls';

interface AppProps {
  onDropCrate: () => void;
  onToggleLamp: () => void;
  onToggleInspector: () => void;
  onTouchMove: (x: number, z: number, sprint: boolean) => void;
  onTouchLook: (dxPx: number, dyPx: number) => void;
  onTouchJumpChange: (held: boolean) => void;
  onTouchMineChange: (held: boolean) => void;
  onUseConsumable: (item: 'o2_canister' | 'battery_cell') => void;
  onCraftRecipe: (recipeId: FieldRecipe['id']) => void;
  onEmergencyRescue: () => void;
  onSaveNow: () => void;
  onExportSave: () => void;
  onImportSaveFile: (file: File) => void;
  onResetWorld: () => void;
}

export function App({
  onDropCrate,
  onToggleLamp,
  onToggleInspector,
  onTouchMove,
  onTouchLook,
  onTouchJumpChange,
  onTouchMineChange,
  onUseConsumable,
  onCraftRecipe,
  onEmergencyRescue,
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
        <div class="fixed inset-0 z-40 flex flex-col items-center justify-center bg-[#05070a]/95 text-slate-200 pointer-events-auto">
          <div class="h-10 w-10 animate-spin rounded-full border-2 border-slate-700 border-t-sky-400" />
          <p class="mt-4 text-xs font-semibold tracking-[0.2em] uppercase text-sky-300">
            MoonSurvival
          </p>
          <p class="mt-1 text-xs text-slate-400">
            Lade Mondoberfläche, Spielstand & Havok 1/6 g Physik…
          </p>
        </div>
      )}

      {status === 'error' && (
        <div class="fixed inset-0 z-40 flex items-center justify-center bg-[#05070a] p-6 text-slate-100 pointer-events-auto">
          <div class="max-w-md rounded-2xl border border-rose-500/40 bg-slate-950 p-5 shadow-2xl">
            <h1 class="text-sm font-semibold uppercase tracking-wider text-rose-400">
              Startfehler
            </h1>
            <p class="mt-2 text-xs text-slate-300 leading-relaxed">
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
      />
      <HudOverlay
        onDropCrate={onDropCrate}
        onToggleLamp={onToggleLamp}
        onToggleInspector={onToggleInspector}
        onEmergencyRescue={onEmergencyRescue}
      />
      <InventoryPanel onUseConsumable={onUseConsumable} onCraftRecipe={onCraftRecipe} />
      <SettingsPanel
        onSaveNow={onSaveNow}
        onExportSave={onExportSave}
        onImportSaveFile={onImportSaveFile}
        onResetWorld={onResetWorld}
      />
      <PwaBanner />
    </>
  );
}
