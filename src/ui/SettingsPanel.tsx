import { useEffect, useRef } from 'preact/hooks';
import { QUALITY_PRESETS, type QualityLevel } from '../config/qualityPresets';
import type { ControlMode } from '../input/InputManager';
import { useStore } from '../state/useStore';
import { requestPersistentStorage, triggerPwaInstall } from '../pwa/registerPwa';

const PRESET_ORDER: QualityLevel[] = ['low', 'medium', 'high'];
const CONTROL_MODES: ReadonlyArray<{ id: ControlMode; label: string }> = [
  { id: 'auto', label: 'Automatisch' },
  { id: 'desktop', label: 'Desktop' },
  { id: 'touch', label: 'Touch Dual-Stick' },
];

interface SettingsPanelProps {
  onSaveNow: () => void;
  onExportSave: () => void;
  onImportSaveFile: (file: File) => void;
  onResetWorld: () => void;
  onAdvanceLunarTime: (phaseDelta: number) => void;
}

export function SettingsPanel({
  onSaveNow,
  onExportSave,
  onImportSaveFile,
  onResetWorld,
  onAdvanceLunarTime,
}: SettingsPanelProps) {
  const settingsOpen = useStore((s) => s.settingsOpen);
  const setSettingsOpen = useStore((s) => s.setSettingsOpen);
  const quality = useStore((s) => s.quality);
  const setQuality = useStore((s) => s.setQuality);
  const controlMode = useStore((s) => s.controlMode);
  const setControlMode = useStore((s) => s.setControlMode);
  const lookSensitivity = useStore((s) => s.lookSensitivity);
  const setLookSensitivity = useStore((s) => s.setLookSensitivity);
  const audioMuted = useStore((s) => s.audioMuted);
  const setAudioMuted = useStore((s) => s.setAudioMuted);
  const audioVolume = useStore((s) => s.audioVolume);
  const setAudioVolume = useStore((s) => s.setAudioVolume);
  const lunarCycle = useStore((s) => s.lunarCycle);
  const backend = useStore((s) => s.backend);
  const rendererInfo = useStore((s) => s.rendererInfo);
  const storage = useStore((s) => s.storage);
  const lastSavedAt = useStore((s) => s.lastSavedAt);
  const installPromptAvailable = useStore((s) => s.installPromptAvailable);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!settingsOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSettingsOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [settingsOpen, setSettingsOpen]);

  if (!settingsOpen) return null;

  const savedLabel = lastSavedAt
    ? new Date(lastSavedAt).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
    : 'Noch nicht gespeichert';

  return (
    <div
      class="safe-area-hud fixed inset-0 z-30 flex items-center justify-center bg-black/55 backdrop-blur-xs pointer-events-auto"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          setSettingsOpen(false);
        }
      }}
    >
      <div
        role="dialog"
        aria-label="Einstellungen"
        class="w-full max-w-md max-h-full overflow-y-auto rounded-2xl border border-slate-700/80 bg-slate-950/95 p-5 text-slate-100 shadow-2xl"
      >
        <div class="flex items-center justify-between border-b border-slate-800 pb-3">
          <div>
            <h2 class="text-sm font-semibold tracking-wider uppercase text-sky-300">
              System, Spielstand & Grafik
            </h2>
            <p class="text-xs text-slate-400">Offline-Savegames, Audio, Mondzeit & Presets</p>
          </div>
          <button
            type="button"
            onClick={() => setSettingsOpen(false)}
            class="min-h-[36px] min-w-[36px] rounded-lg border border-slate-700 bg-slate-900 px-2.5 text-xs text-slate-300 hover:border-slate-500 cursor-pointer"
          >
            ✕
          </button>
        </div>

        {/* Savegame Management (IndexedDB + .moonsave Export/Import) */}
        <div class="mt-4 rounded-xl border border-slate-800 bg-slate-900/70 p-3">
          <div class="flex items-center justify-between text-xs">
            <span class="font-medium uppercase tracking-wider text-slate-300">
              Offline-Spielstand (v4)
            </span>
            <span class="font-mono text-[11px] text-sky-300">{savedLabel}</span>
          </div>

          <div class="mt-2.5 grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={onSaveNow}
              class="min-h-[36px] rounded-lg bg-sky-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-sky-400 cursor-pointer"
            >
              Jetzt speichern
            </button>
            <button
              type="button"
              onClick={onExportSave}
              class="min-h-[36px] rounded-lg border border-sky-500/50 bg-sky-500/15 px-3 py-1.5 text-xs font-medium text-sky-200 hover:bg-sky-500/25 cursor-pointer"
            >
              Export (.moonsave)
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              class="min-h-[36px] rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-slate-500 cursor-pointer"
            >
              Import (.moonsave)
            </button>
            <button
              type="button"
              onClick={onResetWorld}
              class="min-h-[36px] rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-1.5 text-xs font-medium text-rose-300 hover:bg-rose-500/20 cursor-pointer"
            >
              Welt zurücksetzen
            </button>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept=".moonsave,.json,application/octet-stream,application/json"
            class="hidden"
            onChange={(e) => {
              const input = e.currentTarget as HTMLInputElement;
              const file = input.files?.[0];
              if (file) {
                onImportSaveFile(file);
                input.value = '';
              }
            }}
          />
        </div>

        {/* Procedural Web Audio & Lunar Day/Night Cycle */}
        <div class="mt-4 rounded-xl border border-slate-800 bg-slate-900/70 p-3 space-y-2.5">
          <div class="flex items-center justify-between text-xs">
            <span class="font-medium uppercase tracking-wider text-slate-300">
              Audio & Mondzeit
            </span>
            <span class="font-mono text-[11px] text-amber-300">
              {lunarCycle.phaseLabel} · {lunarCycle.clockLabel}
            </span>
          </div>

          <div class="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setAudioMuted(!audioMuted)}
              class={`min-h-[34px] rounded-lg border px-3 py-1 text-xs font-medium cursor-pointer ${
                audioMuted
                  ? 'border-slate-700 bg-slate-900 text-slate-400'
                  : 'border-sky-400/70 bg-sky-500/20 text-sky-100'
              }`}
            >
              {audioMuted ? 'Stumm' : 'Ton AN'}
            </button>
            <input
              aria-label="Audio-Lautstärke"
              type="range"
              min="0"
              max="1"
              step="0.05"
              value={audioVolume}
              disabled={audioMuted}
              onInput={(e) => setAudioVolume(Number((e.currentTarget as HTMLInputElement).value))}
              class="flex-1 accent-sky-400 cursor-pointer disabled:opacity-40"
            />
            <span class="w-10 text-right font-mono text-[11px] text-slate-300">
              {Math.round(audioVolume * 100)}%
            </span>
          </div>

          <div class="grid grid-cols-2 gap-2 pt-1">
            <button
              type="button"
              onClick={() => onAdvanceLunarTime(0.25)}
              class="min-h-[34px] rounded-lg border border-indigo-400/50 bg-indigo-500/15 px-3 py-1 text-xs font-medium text-indigo-200 hover:bg-indigo-500/25 cursor-pointer"
            >
              Mondzeit +6h
            </button>
            <button
              type="button"
              onClick={() => onAdvanceLunarTime(0.5)}
              class="min-h-[34px] rounded-lg border border-amber-400/40 bg-amber-500/15 px-3 py-1 text-xs font-medium text-amber-200 hover:bg-amber-500/25 cursor-pointer"
            >
              Tag / Nacht wechseln
            </button>
          </div>
        </div>

        {/* Control Mode & Sensitivity */}
        <div class="mt-4">
          <div class="text-xs font-medium uppercase tracking-wider text-slate-400 mb-2">
            Steuerung
          </div>
          <div class="grid grid-cols-3 gap-1.5">
            {CONTROL_MODES.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setControlMode(m.id)}
                class={`min-h-[36px] rounded-lg border px-2 py-1.5 text-[11px] font-medium transition cursor-pointer ${
                  controlMode === m.id
                    ? 'border-sky-400 bg-sky-500/20 text-sky-100'
                    : 'border-slate-800 bg-slate-900/70 text-slate-300 hover:border-slate-600'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          <div class="mt-3 flex items-center justify-between text-xs text-slate-300">
            <label htmlFor="look-sensitivity" class="text-slate-400">
              Kamera-Sensitivität
            </label>
            <span class="font-mono text-sky-300">{lookSensitivity.toFixed(2)}×</span>
          </div>
          <input
            id="look-sensitivity"
            type="range"
            min="0.4"
            max="2.2"
            step="0.1"
            value={lookSensitivity}
            onInput={(e) => setLookSensitivity(Number((e.currentTarget as HTMLInputElement).value))}
            class="mt-1 w-full accent-sky-400 cursor-pointer"
          />
        </div>

        {/* Quality Presets */}
        <div class="mt-4">
          <div class="text-xs font-medium uppercase tracking-wider text-slate-400 mb-2">
            Grafik-Qualität
          </div>
          <div class="grid grid-cols-1 gap-2">
            {PRESET_ORDER.map((level) => {
              const preset = QUALITY_PRESETS[level];
              const active = quality === level;
              return (
                <button
                  key={level}
                  type="button"
                  onClick={() => setQuality(level)}
                  class={`flex flex-col items-start rounded-xl border p-3 text-left transition cursor-pointer ${
                    active
                      ? 'border-sky-400 bg-sky-500/15 text-slate-100'
                      : 'border-slate-800 bg-slate-900/70 text-slate-300 hover:border-slate-600'
                  }`}
                >
                  <div class="flex w-full items-center justify-between">
                    <span class="text-xs font-semibold">{preset.label}</span>
                    <span class="text-[10px] font-mono text-slate-400">
                      max {preset.maxDpr}× DPR · {preset.shadowMapSize}px Schatten
                    </span>
                  </div>
                  <span class="mt-0.5 text-[11px] text-slate-400">{preset.description}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Hardware & Offline Storage */}
        <div class="mt-4 rounded-xl border border-slate-800 bg-slate-900/60 p-3 text-xs space-y-1.5">
          <div class="flex justify-between gap-2">
            <span class="text-slate-400">Renderer</span>
            <span class="font-mono text-right text-slate-200 truncate max-w-[220px]">
              {backend?.toUpperCase() ?? '—'} · {rendererInfo}
            </span>
          </div>
          <div class="flex justify-between gap-2">
            <span class="text-slate-400">Lokaler Speicher</span>
            <span class="font-mono text-slate-200">
              {storage.usageMb != null ? `${storage.usageMb} MB` : '—'}
              {storage.quotaMb != null ? ` / ${Math.round(storage.quotaMb)} MB` : ''}
            </span>
          </div>
          <div class="flex items-center justify-between gap-2 pt-1">
            <span class="text-slate-400">Persistenter Speicher</span>
            {storage.persisted ? (
              <span class="text-emerald-400 font-medium">Aktiv geschützt</span>
            ) : (
              <button
                type="button"
                onClick={() => void requestPersistentStorage()}
                class="rounded-lg border border-sky-500/40 bg-sky-500/15 px-2.5 py-1 text-[11px] font-medium text-sky-200 hover:bg-sky-500/25 cursor-pointer"
              >
                Schutz anfordern
              </button>
            )}
          </div>
        </div>

        {/* PWA Install Prompt */}
        {installPromptAvailable && (
          <button
            type="button"
            onClick={() => void triggerPwaInstall()}
            class="mt-4 w-full min-h-[42px] rounded-xl bg-sky-500 px-4 py-2 text-xs font-semibold text-slate-950 transition hover:bg-sky-400 cursor-pointer"
          >
            Als Offline-App (PWA) installieren
          </button>
        )}
      </div>
    </div>
  );
}
