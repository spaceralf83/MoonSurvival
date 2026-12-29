import { useStore } from '../state/useStore';
import { QUALITY_PRESETS } from '../config/qualityPresets';

interface HudOverlayProps {
  onDropCrate: () => void;
  onToggleInspector: () => void;
}

export function HudOverlay({ onDropCrate, onToggleInspector }: HudOverlayProps) {
  const status = useStore((s) => s.status);
  const backend = useStore((s) => s.backend);
  const fps = useStore((s) => s.fps);
  const gravity = useStore((s) => s.gravity);
  const activeBodies = useStore((s) => s.activeBodies);
  const quality = useStore((s) => s.quality);
  const isOnline = useStore((s) => s.isOnline);
  const offlineReady = useStore((s) => s.offlineReady);
  const settingsOpen = useStore((s) => s.settingsOpen);
  const inspectorOpen = useStore((s) => s.inspectorOpen);
  const setSettingsOpen = useStore((s) => s.setSettingsOpen);

  if (status !== 'ready') return null;

  return (
    <div class="safe-area-hud fixed inset-0 flex flex-col justify-between pointer-events-none">
      {/* Top Bar */}
      <div class="flex items-start justify-between gap-2">
        {/* Telemetry & Status Pill */}
        <div class="pointer-events-auto rounded-xl border border-slate-700/60 bg-slate-950/75 px-3 py-2 backdrop-blur-md shadow-lg">
          <div class="flex items-center gap-2">
            <span class="h-2 w-2 rounded-full bg-sky-400 shadow-[0_0_8px_#38bdf8]" />
            <span class="text-xs font-semibold tracking-[0.14em] text-slate-100 uppercase">
              MoonSurvival
            </span>
            <span class="rounded bg-slate-800/90 px-1.5 py-0.5 text-[10px] font-mono text-sky-300">
              P0
            </span>
          </div>

          <div class="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-mono text-slate-300">
            <span title="Grafik-Backend">
              {backend === 'webgpu' ? 'WebGPU' : 'WebGL2'}
            </span>
            <span class="text-slate-600">|</span>
            <span title="Bilder pro Sekunde">{fps} FPS</span>
            <span class="text-slate-600">|</span>
            <span title="Mond-Gravitation (Havok Physics V2)">{gravity.toFixed(2)} m/s²</span>
            <span class="hidden sm:inline text-slate-600">|</span>
            <span class="hidden sm:inline text-slate-400">
              {QUALITY_PRESETS[quality].label}
            </span>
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

        {/* Action Controls (min 44px touch friendly) */}
        <div class="pointer-events-auto flex flex-wrap justify-end gap-2">
          <button
            type="button"
            onClick={onDropCrate}
            class="min-h-[40px] rounded-xl border border-amber-500/40 bg-slate-950/80 px-3 py-2 text-xs font-medium text-amber-200 backdrop-blur-md transition hover:border-amber-400 hover:bg-slate-900 active:scale-95 cursor-pointer"
            title="Testet Havok 1/6 g Mondphysik"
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

      {/* Bottom Controls Hint */}
      <div class="flex justify-center">
        <div class="rounded-full border border-slate-800/80 bg-slate-950/65 px-3.5 py-1 text-[11px] text-slate-400 backdrop-blur-sm">
          Ziehen: Kamera drehen · Scrollen / Pinch: Zoom · Phase 0 Sandbox-Fundament
        </div>
      </div>
    </div>
  );
}
