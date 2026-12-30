import { useEffect, useRef } from 'preact/hooks';
import { QUALITY_PRESETS, type QualityLevel } from '../config/qualityPresets';
import type { ControlMode } from '../input/InputManager';
import { useStore } from '../state/useStore';
import { requestPersistentStorage, triggerPwaInstall } from '../pwa/registerPwa';

const PRESET_ORDER: QualityLevel[] = ['low', 'medium', 'high'];
const CONTROL_MODES: ReadonlyArray<{ id: ControlMode; label: string }> = [
  { id: 'auto', label: 'Auto' },
  { id: 'desktop', label: 'Desktop' },
  { id: 'touch', label: 'Touch' },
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
  const resourceSeed = useStore((s) => s.resourceSeed);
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
    ? new Date(lastSavedAt).toLocaleTimeString('de-DE', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      })
    : 'NICHT GESPEICHERT';

  return (
    <div
      class="safe-area-hud fixed inset-0 z-30 flex items-center justify-center bg-black/70 backdrop-blur-sm pointer-events-auto"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          setSettingsOpen(false);
        }
      }}
    >
      <div
        role="dialog"
        aria-label="Systemeinstellungen"
        class="spx-panel-solid w-full max-w-md max-h-full overflow-y-auto rounded-xl p-5 text-white"
      >
        <div class="flex items-center justify-between border-b border-white/10 pb-3.5">
          <div>
            <div class="spx-label text-zinc-400">STARSHIP VEHICLE CONTROLS</div>
            <h2 class="mt-0.5 text-sm font-semibold tracking-wide uppercase text-white">
              System &amp; Telemetrie
            </h2>
          </div>
          <button
            type="button"
            onClick={() => setSettingsOpen(false)}
            class="min-h-[34px] min-w-[34px] rounded-md border border-white/15 bg-white/5 px-2.5 text-xs text-zinc-300 hover:border-white/40 hover:text-white cursor-pointer"
          >
            ✕
          </button>
        </div>

        {/* Savegame & Permadeath Reset */}
        <div class="mt-4 rounded-lg border border-white/10 bg-white/[0.03] p-3">
          <div class="flex items-center justify-between">
            <span class="spx-label">OFFLINE-SPIELSTAND · PERMADEATH</span>
            <span class="spx-num text-[10px] text-zinc-300">{savedLabel}</span>
          </div>

          <div class="mt-2.5 grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={onSaveNow}
              class="min-h-[34px] rounded-md bg-white px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-black hover:bg-zinc-200 cursor-pointer"
            >
              Speichern
            </button>
            <button
              type="button"
              onClick={onExportSave}
              class="min-h-[34px] rounded-md border border-white/15 bg-white/5 px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-zinc-200 hover:border-white/40 cursor-pointer"
            >
              Export (.moonsave)
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              class="min-h-[34px] rounded-md border border-white/15 bg-white/5 px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-zinc-200 hover:border-white/40 cursor-pointer"
            >
              Import (.moonsave)
            </button>
            <button
              type="button"
              onClick={onResetWorld}
              class="min-h-[34px] rounded-md border border-red-500/40 bg-red-500/15 px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-red-300 hover:bg-red-500/25 cursor-pointer"
            >
              Neustart (Fresh Map)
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

        {/* Audio & Lunar Orbital Clock */}
        <div class="mt-4 rounded-lg border border-white/10 bg-white/[0.03] p-3 space-y-2.5">
          <div class="flex items-center justify-between">
            <span class="spx-label">AUDIO &amp; MONDZEIT</span>
            <span class="spx-num text-[10px] text-zinc-300 uppercase">
              {lunarCycle.phaseLabel} · {lunarCycle.clockLabel}
            </span>
          </div>

          <div class="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setAudioMuted(!audioMuted)}
              class={`min-h-[32px] rounded-md border px-3 py-1 text-[10px] font-semibold uppercase tracking-wider cursor-pointer transition ${
                audioMuted
                  ? 'border-white/15 bg-white/5 text-zinc-400'
                  : 'border-white bg-white text-black'
              }`}
            >
              {audioMuted ? 'Mute' : 'Audio AN'}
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
              class="spx-slider flex-1 disabled:opacity-40"
            />
            <span class="spx-num w-10 text-right text-[11px] text-zinc-300">
              {Math.round(audioVolume * 100)}%
            </span>
          </div>

          <div class="grid grid-cols-2 gap-2 pt-1">
            <button
              type="button"
              onClick={() => onAdvanceLunarTime(0.25)}
              class="min-h-[32px] rounded-md border border-white/15 bg-white/5 px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-200 hover:border-white/40 cursor-pointer"
            >
              Mondzeit +6h
            </button>
            <button
              type="button"
              onClick={() => onAdvanceLunarTime(0.5)}
              class="min-h-[32px] rounded-md border border-white/15 bg-white/5 px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-200 hover:border-white/40 cursor-pointer"
            >
              Tag / Nacht
            </button>
          </div>
        </div>

        {/* Tesla-style Segmented Control Mode & Sensitivity */}
        <div class="mt-4">
          <div class="spx-label mb-2">STEUERUNG</div>
          <div class="grid grid-cols-3 gap-1 rounded-lg border border-white/10 bg-white/[0.03] p-1">
            {CONTROL_MODES.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setControlMode(m.id)}
                class={`min-h-[32px] rounded-md px-2 py-1 text-[10px] font-semibold uppercase tracking-wider transition cursor-pointer ${
                  controlMode === m.id
                    ? 'bg-white text-black'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          <div class="mt-3 flex items-center justify-between text-xs">
            <label htmlFor="look-sensitivity" class="text-zinc-400">
              Kamera-Sensitivität
            </label>
            <span class="spx-num text-white">{lookSensitivity.toFixed(2)}×</span>
          </div>
          <input
            id="look-sensitivity"
            type="range"
            min="0.4"
            max="2.2"
            step="0.1"
            value={lookSensitivity}
            onInput={(e) => setLookSensitivity(Number((e.currentTarget as HTMLInputElement).value))}
            class="spx-slider mt-1.5 w-full"
          />
        </div>

        {/* Quality Presets */}
        <div class="mt-4">
          <div class="spx-label mb-2">GRAFIK-QUALITÄT</div>
          <div class="grid grid-cols-1 gap-1.5">
            {PRESET_ORDER.map((level) => {
              const preset = QUALITY_PRESETS[level];
              const active = quality === level;
              return (
                <button
                  key={level}
                  type="button"
                  onClick={() => setQuality(level)}
                  class={`flex flex-col items-start rounded-lg border p-2.5 text-left transition cursor-pointer ${
                    active
                      ? 'border-white bg-white/10 text-white'
                      : 'border-white/10 bg-white/[0.02] text-zinc-300 hover:border-white/30'
                  }`}
                >
                  <div class="flex w-full items-center justify-between">
                    <span class="text-xs font-semibold">{preset.label}</span>
                    <span class="spx-num text-[10px] text-zinc-400">
                      {preset.maxDpr}× DPR · {preset.shadowMapSize}px
                    </span>
                  </div>
                  <span class="mt-0.5 text-[11px] text-zinc-400">{preset.description}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Hardware & Diagnostics Table (Starlink App style) */}
        <div class="mt-4 rounded-lg border border-white/10 bg-white/[0.03] p-3 text-xs space-y-1.5">
          <div class="spx-label pb-1 border-b border-white/8">DIAGNOSTICS</div>
          <div class="flex justify-between gap-2">
            <span class="text-zinc-400">Renderer</span>
            <span class="spx-num text-right text-zinc-200 truncate max-w-[220px]">
              {backend?.toUpperCase() ?? '—'} · {rendererInfo}
            </span>
          </div>
          <div class="flex justify-between gap-2">
            <span class="text-zinc-400">Ressourcen-Seed</span>
            <span class="spx-num text-zinc-200">#{resourceSeed || '—'}</span>
          </div>
          <div class="flex justify-between gap-2">
            <span class="text-zinc-400">Lokaler Speicher</span>
            <span class="spx-num text-zinc-200">
              {storage.usageMb != null ? `${storage.usageMb} MB` : '—'}
              {storage.quotaMb != null ? ` / ${Math.round(storage.quotaMb)} MB` : ''}
            </span>
          </div>
          <div class="flex items-center justify-between gap-2 pt-1">
            <span class="text-zinc-400">Persistenter Speicher</span>
            {storage.persisted ? (
              <span class="text-[10px] font-semibold uppercase tracking-wider text-emerald-400">
                GESCHÜTZT
              </span>
            ) : (
              <button
                type="button"
                onClick={() => void requestPersistentStorage()}
                class="rounded border border-white/20 bg-white/8 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-white hover:bg-white/15 cursor-pointer"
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
            class="mt-4 w-full min-h-[40px] rounded-lg bg-white px-4 py-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-black transition hover:bg-zinc-200 cursor-pointer"
          >
            Als Offline-App (PWA) installieren
          </button>
        )}
      </div>
    </div>
  );
}
