import { useStore } from '../state/useStore';
import { QUALITY_PRESETS } from '../config/qualityPresets';

interface HudOverlayProps {
  onDropCrate: () => void;
  onToggleLamp: () => void;
  onToggleInspector: () => void;
}

const CARDINALS = ['N', 'NO', 'O', 'SO', 'S', 'SW', 'W', 'NW'] as const;

function headingToCardinal(deg: number): string {
  const idx = Math.round((((deg % 360) + 360) % 360) / 45) % 8;
  return CARDINALS[idx];
}

export function HudOverlay({ onDropCrate, onToggleLamp, onToggleInspector }: HudOverlayProps) {
  const status = useStore((s) => s.status);
  const backend = useStore((s) => s.backend);
  const fps = useStore((s) => s.fps);
  const gravity = useStore((s) => s.gravity);
  const activeBodies = useStore((s) => s.activeBodies);
  const loadedChunks = useStore((s) => s.loadedChunks);
  const player = useStore((s) => s.player);
  const quality = useStore((s) => s.quality);
  const touchControlsActive = useStore((s) => s.touchControlsActive);
  const pointerLocked = useStore((s) => s.pointerLocked);
  const isOnline = useStore((s) => s.isOnline);
  const offlineReady = useStore((s) => s.offlineReady);
  const settingsOpen = useStore((s) => s.settingsOpen);
  const inspectorOpen = useStore((s) => s.inspectorOpen);
  const setSettingsOpen = useStore((s) => s.setSettingsOpen);

  if (status !== 'ready') return null;

  const cardinal = headingToCardinal(player.headingDeg);

  return (
    <div class="safe-area-hud fixed inset-0 z-15 flex flex-col justify-between pointer-events-none">
      {/* Subtle EVA Center Crosshair */}
      {!settingsOpen && (
        <div class="fixed left-1/2 top-1/2 -ml-1.5 -mt-1.5 h-3 w-3 pointer-events-none flex items-center justify-center">
          <span
            class={`h-1.5 w-1.5 rounded-full transition-opacity ${
              pointerLocked || touchControlsActive
                ? 'bg-sky-300/90 shadow-[0_0_6px_#38bdf8]'
                : 'bg-slate-200/45'
            }`}
          />
        </div>
      )}

      {/* Top Bar */}
      <div class="flex items-start justify-between gap-2">
        {/* Left: Telemetry & Status Pill */}
        <div class="pointer-events-auto rounded-xl border border-slate-700/60 bg-slate-950/75 px-3 py-2 backdrop-blur-md shadow-lg">
          <div class="flex items-center gap-2">
            <span class="h-2 w-2 rounded-full bg-sky-400 shadow-[0_0_8px_#38bdf8]" />
            <span class="text-xs font-semibold tracking-[0.14em] text-slate-100 uppercase">
              MoonSurvival
            </span>
            <span class="rounded bg-slate-800/90 px-1.5 py-0.5 text-[10px] font-mono text-sky-300">
              P1
            </span>
          </div>

          <div class="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] font-mono text-slate-300">
            <span title="Grafik-Backend">{backend === 'webgpu' ? 'WebGPU' : 'WebGL2'}</span>
            <span class="text-slate-600">|</span>
            <span title="Bilder pro Sekunde">{fps} FPS</span>
            <span class="text-slate-600">|</span>
            <span title="Mond-Gravitation (Havok Physics V2)">{gravity.toFixed(2)} m/s²</span>
            <span class="hidden sm:inline text-slate-600">|</span>
            <span class="hidden sm:inline text-slate-400" title="Aktive Terrain-Chunks">
              {loadedChunks} Chunks
            </span>
            <span class="hidden md:inline text-slate-600">|</span>
            <span class="hidden md:inline text-slate-400">{QUALITY_PRESETS[quality].label}</span>
          </div>

          <div class="mt-1.5 flex items-center gap-2 text-[10px] font-medium">
            <span
              class={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 ${
                isOnline
                  ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                  : 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
              }`}
            >
              <span
                class={`h-1.5 w-1.5 rounded-full ${isOnline ? 'bg-emerald-400' : 'bg-amber-400'}`}
              />
              {isOnline ? 'Online' : 'Offline-Modus'}
            </span>

            {offlineReady && (
              <span class="inline-flex items-center rounded-full bg-sky-500/15 border border-sky-500/30 px-2 py-0.5 text-sky-300">
                PWA Offline bereit
              </span>
            )}
          </div>
        </div>

        {/* Center: EVA Navigation Compass & Lunar Coordinates */}
        <div class="hidden sm:flex flex-col items-center rounded-xl border border-slate-700/60 bg-slate-950/70 px-3.5 py-1.5 backdrop-blur-md shadow-lg">
          <div class="flex items-center gap-2 text-xs font-mono text-sky-200">
            <span class="font-bold text-sky-400">{cardinal}</span>
            <span>{String(player.headingDeg).padStart(3, '0')}°</span>
            <span class="text-slate-600">·</span>
            <span class="text-slate-300">
              X {player.x.toFixed(1)} · Z {player.z.toFixed(1)}
            </span>
            <span class="text-slate-600">·</span>
            <span class="text-slate-400">H {player.y.toFixed(1)}m</span>
          </div>
          <div class="mt-0.5 text-[10px] font-mono text-slate-400">
            {player.grounded ? 'Regolith-Kontakt' : '1/6 g Ballistik'} · {player.speed.toFixed(1)} m/s
          </div>
        </div>

        {/* Right: Quick Action Controls */}
        <div class="pointer-events-auto flex flex-wrap justify-end gap-2">
          <button
            type="button"
            onClick={onToggleLamp}
            class={`hidden sm:inline-flex items-center min-h-[40px] rounded-xl border px-3 py-2 text-xs font-medium backdrop-blur-md transition active:scale-95 cursor-pointer ${
              player.lampOn
                ? 'border-sky-400/70 bg-sky-500/20 text-sky-100'
                : 'border-slate-700/70 bg-slate-950/80 text-slate-400 hover:border-slate-500'
            }`}
            title="Helmlampe umschalten (Taste F)"
          >
            Lampe {player.lampOn ? 'AN' : 'AUS'}
          </button>

          <button
            type="button"
            onClick={onDropCrate}
            class="min-h-[40px] rounded-xl border border-amber-500/40 bg-slate-950/80 px-3 py-2 text-xs font-medium text-amber-200 backdrop-blur-md transition hover:border-amber-400 hover:bg-slate-900 active:scale-95 cursor-pointer"
            title="Wirft eine Versorgungskiste vor dir ab (1/6 g)"
          >
            + Kiste ({activeBodies})
          </button>

          {import.meta.env.DEV && (
            <button
              type="button"
              onClick={onToggleInspector}
              class={`min-h-[40px] rounded-xl border px-3 py-2 text-xs font-medium backdrop-blur-md transition active:scale-95 cursor-pointer ${
                inspectorOpen
                  ? 'border-sky-400 bg-sky-500/25 text-sky-100'
                  : 'border-slate-700/70 bg-slate-950/80 text-slate-300 hover:border-slate-500'
              }`}
            >
              Inspector
            </button>
          )}

          <button
            type="button"
            onClick={() => setSettingsOpen(!settingsOpen)}
            aria-expanded={settingsOpen}
            class="min-h-[40px] rounded-xl border border-slate-700/70 bg-slate-950/80 px-3.5 py-2 text-xs font-medium text-slate-100 backdrop-blur-md transition hover:border-sky-400/70 hover:bg-slate-900 active:scale-95 cursor-pointer"
          >
            Einstellungen
          </button>
        </div>
      </div>

      {/* Bottom EVA Thruster Bar + Desktop Control Hint */}
      <div class="flex flex-col items-center gap-2">
        {/* EVA Jetpack Fuel Gauge */}
        <div class="flex items-center gap-2.5 rounded-xl border border-slate-700/60 bg-slate-950/75 px-3 py-1.5 backdrop-blur-md">
          <span class="text-[10px] font-mono uppercase tracking-wider text-sky-300">
            EVA Jetpack
          </span>
          <div class="h-2 w-28 overflow-hidden rounded-full bg-slate-800">
            <div
              class={`h-full transition-all duration-150 ${
                player.jetpackFuel > 25 ? 'bg-sky-400' : 'bg-amber-400'
              }`}
              style={{ width: `${player.jetpackFuel}%` }}
            />
          </div>
          <span class="w-8 text-right text-[10px] font-mono text-slate-300">
            {player.jetpackFuel}%
          </span>
        </div>

        {/* Desktop Control Hint (hidden when Touch Dual-Stick is shown) */}
        {!touchControlsActive && (
          <div class="rounded-full border border-slate-800/80 bg-slate-950/70 px-3.5 py-1 text-[11px] text-slate-400 backdrop-blur-sm">
            {pointerLocked
              ? 'WASD: Gehen · Shift: Sprint · Leertaste: 1/6 g Sprung / Jetpack · F: Helmlampe · ESC: Maus frei'
              : 'Klick auf Mondoberfläche: Maus-Steuerung · WASD: Bewegen · Leertaste: Sprung / Jetpack · F: Lampe'}
          </div>
        )}
      </div>
    </div>
  );
}
