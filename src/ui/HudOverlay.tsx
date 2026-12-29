import { useStore } from '../state/useStore';
import { QUALITY_PRESETS } from '../config/qualityPresets';

interface HudOverlayProps {
  onDropCrate: () => void;
  onToggleLamp: () => void;
  onToggleRover: () => void;
  onToggleRoverHeadlights: () => void;
  onToggleBuildMode: () => void;
  onToggleCableMode: () => void;
  onToggleInspector: () => void;
  onEmergencyRescue: () => void;
}

const CARDINALS = ['N', 'NO', 'O', 'SO', 'S', 'SW', 'W', 'NW'] as const;

function headingToCardinal(deg: number): string {
  const idx = Math.round((((deg % 360) + 360) % 360) / 45) % 8;
  return CARDINALS[idx];
}

function VitalBar({
  label,
  value,
  colorClass,
  warnBelow = 25,
  suffix,
}: {
  label: string;
  value: number;
  colorClass: string;
  warnBelow?: number;
  suffix?: string;
}) {
  const pct = Math.max(0, Math.min(100, Math.round(value)));
  const low = pct <= warnBelow;
  return (
    <div class="flex items-center gap-2 text-[11px] font-mono">
      <span class={`w-14 uppercase ${low ? 'text-rose-400 font-bold' : 'text-slate-300'}`}>
        {label}
      </span>
      <div class="h-1.5 w-24 overflow-hidden rounded-full bg-slate-800/90">
        <div
          class={`h-full transition-all duration-150 ${low ? 'bg-rose-500' : colorClass}`}
          style={{ width: `${pct}%` }}
        />
      </div>
      <span class={`w-9 text-right ${low ? 'text-rose-300' : 'text-slate-200'}`}>{pct}%</span>
      {suffix && <span class="text-[10px] text-slate-400">{suffix}</span>}
    </div>
  );
}

export function HudOverlay({
  onDropCrate,
  onToggleLamp,
  onToggleRover,
  onToggleRoverHeadlights,
  onToggleBuildMode,
  onToggleCableMode,
  onToggleInspector,
  onEmergencyRescue,
}: HudOverlayProps) {
  const status = useStore((s) => s.status);
  const backend = useStore((s) => s.backend);
  const fps = useStore((s) => s.fps);
  const gravity = useStore((s) => s.gravity);
  const activeBodies = useStore((s) => s.activeBodies);
  const loadedChunks = useStore((s) => s.loadedChunks);
  const player = useStore((s) => s.player);
  const suit = useStore((s) => s.suit);
  const inventory = useStore((s) => s.inventory);
  const targetNode = useStore((s) => s.targetNode);
  const isMining = useStore((s) => s.isMining);
  const inColdCrater = useStore((s) => s.inColdCrater);
  const base = useStore((s) => s.base);
  const buildMode = useStore((s) => s.buildMode);
  const cableMode = useStore((s) => s.cableMode);
  const cableStartNodeId = useStore((s) => s.cableStartNodeId);
  const cableStartNodeName = useStore((s) => s.cableStartNodeName);
  const targetedPowerNode = useStore((s) => s.targetedPowerNode);
  const cableValidation = useStore((s) => s.cableValidation);
  const lunarCycle = useStore((s) => s.lunarCycle);
  const rover = useStore((s) => s.rover);
  const inRover = useStore((s) => s.inRover);
  const nearRover = useStore((s) => s.nearRover);
  const audioMuted = useStore((s) => s.audioMuted);
  const setAudioMuted = useStore((s) => s.setAudioMuted);
  const notice = useStore((s) => s.notice);
  const quality = useStore((s) => s.quality);
  const touchControlsActive = useStore((s) => s.touchControlsActive);
  const pointerLocked = useStore((s) => s.pointerLocked);
  const isOnline = useStore((s) => s.isOnline);
  const offlineReady = useStore((s) => s.offlineReady);
  const settingsOpen = useStore((s) => s.settingsOpen);
  const inventoryOpen = useStore((s) => s.inventoryOpen);
  const inspectorOpen = useStore((s) => s.inspectorOpen);
  const setSettingsOpen = useStore((s) => s.setSettingsOpen);
  const setInventoryOpen = useStore((s) => s.setInventoryOpen);

  if (status !== 'ready') return null;

  const modalOpen = settingsOpen || inventoryOpen;
  const activeHeading = inRover ? rover.headingDeg : player.headingDeg;
  const activeX = inRover ? rover.x : player.x;
  const activeY = inRover ? rover.y : player.y;
  const activeZ = inRover ? rover.z : player.z;
  const cardinal = headingToCardinal(activeHeading);
  const totalResources =
    inventory.regolith + inventory.ice + inventory.ore + inventory.alloy + inventory.components;

  const cycleIcon =
    lunarCycle.phaseLabel === 'Mondtag'
      ? '☀'
      : lunarCycle.phaseLabel === 'Mondnacht'
        ? '☾'
        : '◐';
  const cycleColor =
    lunarCycle.phaseLabel === 'Mondtag'
      ? 'text-amber-300'
      : lunarCycle.phaseLabel === 'Mondnacht'
        ? 'text-indigo-300'
        : 'text-sky-300';

  const powerRateText =
    suit.powerRatePerSec > 0.1
      ? `+${suit.powerRatePerSec.toFixed(1)}%/s`
      : `${suit.powerRatePerSec.toFixed(1)}%/s`;
  const powerRateColor =
    suit.powerRatePerSec > 0.1
      ? 'text-emerald-300'
      : suit.powerRatePerSec < -1.8
        ? 'text-rose-400 font-semibold'
        : suit.powerRatePerSec < -0.6
          ? 'text-amber-300'
          : 'text-slate-400';

  return (
    <div class="safe-area-hud fixed inset-0 z-15 flex flex-col justify-between pointer-events-none">
      {/* Center Crosshair + Drill / Cable Target Pill */}
      {!modalOpen && !suit.incapacitated && !inRover && (
        <div class="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 flex flex-col items-center pointer-events-none">
          <span
            class={`h-2 w-2 rounded-full transition-all ${
              cableMode
                ? 'scale-125 bg-cyan-300 shadow-[0_0_12px_#22d3ee]'
                : buildMode
                  ? 'scale-110 bg-emerald-300 shadow-[0_0_10px_#34d399]'
                  : isMining
                    ? 'scale-125 bg-amber-300 shadow-[0_0_12px_#fbbf24]'
                    : targetNode
                      ? 'scale-110 bg-cyan-300 shadow-[0_0_10px_#22d3ee]'
                      : pointerLocked || touchControlsActive
                        ? 'bg-sky-300/85 shadow-[0_0_6px_#38bdf8]'
                        : 'bg-slate-200/45'
            }`}
          />

          {/* Cable Mode Crosshair Tooltip */}
          {cableMode && targetedPowerNode && (
            <div class="mt-3 rounded-xl border border-cyan-400/60 bg-slate-950/90 px-3 py-1.5 text-center backdrop-blur-md shadow-xl">
              <div class="flex items-center justify-center gap-2 text-xs font-semibold text-cyan-200">
                <span>⚡ {targetedPowerNode.name}</span>
                <span class="font-mono text-[10px] text-slate-400">
                  {targetedPowerNode.distance}m
                </span>
              </div>
              <div class="mt-0.5 text-[10px] font-mono">
                {!cableStartNodeId ? (
                  <span class="text-emerald-300">[Klick] Stromleitung hier starten</span>
                ) : cableStartNodeId === targetedPowerNode.id ? (
                  <span class="text-amber-300">[Klick] Auswahl aufheben</span>
                ) : cableValidation?.alreadyConnected ? (
                  <span class="text-amber-300">[Klick] Bestehende Leitung trennen</span>
                ) : cableValidation?.valid ? (
                  <span class="text-emerald-300">
                    [Klick] Mit {cableStartNodeName} verbinden ({cableValidation.distance} m)
                  </span>
                ) : (
                  <span class="text-rose-400">
                    {cableValidation?.reason ?? 'Nicht verbindbar'}
                  </span>
                )}
              </div>
            </div>
          )}

          {/* Rotary Drill Resource Target Tooltip */}
          {!buildMode && !cableMode && targetNode && (
            <div class="mt-3 rounded-xl border border-cyan-400/50 bg-slate-950/85 px-3 py-1.5 text-center backdrop-blur-md shadow-xl">
              <div class="flex items-center justify-center gap-2 text-xs font-semibold text-cyan-200">
                <span>{targetNode.name}</span>
                <span class="font-mono text-[10px] text-slate-400">{targetNode.distance}m</span>
              </div>
              <div class="mt-1 h-1.5 w-36 overflow-hidden rounded-full bg-slate-800">
                <div
                  class={`h-full transition-all duration-75 ${
                    isMining ? 'bg-amber-400' : 'bg-cyan-400'
                  }`}
                  style={{ width: `${targetNode.hpPercent}%` }}
                />
              </div>
              <div class="mt-1 text-[10px] font-mono text-slate-300">
                {touchControlsActive
                  ? 'Button „Bohrer“ halten'
                  : pointerLocked
                    ? 'Linksklick oder [E] halten (Bohrer)'
                    : '[E] halten zum Bohren'}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Top Bar */}
      <div class="flex items-start justify-between gap-2">
        {/* Left: Telemetry + Optimus Robot Energy Vitals + Base Power Grid & Tech Tier */}
        <div class="flex flex-col gap-2">
          <div class="pointer-events-auto rounded-xl border border-slate-700/60 bg-slate-950/75 px-3 py-2 backdrop-blur-md shadow-lg">
            <div class="flex items-center gap-2">
              <span class="h-2 w-2 rounded-full bg-sky-400 shadow-[0_0_8px_#38bdf8]" />
              <span class="text-xs font-semibold tracking-[0.14em] text-slate-100 uppercase">
                MoonSurvival
              </span>
              <span class="rounded bg-slate-800/90 px-1.5 py-0.5 text-[10px] font-mono text-sky-300">
                OPTIMUS · STARSHIP
              </span>
            </div>

            <div class="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] font-mono text-slate-300">
              <span>{backend === 'webgpu' ? 'WebGPU' : 'WebGL2'}</span>
              <span class="text-slate-600">|</span>
              <span>{fps} FPS</span>
              <span class="text-slate-600">|</span>
              <span>{gravity.toFixed(2)} m/s²</span>
              <span class="hidden sm:inline text-slate-600">|</span>
              <span class="hidden sm:inline text-slate-400">{loadedChunks} Chunks</span>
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

          {/* Optimus Robot Energy & Chassis Telemetry (NO O2 needed for robot!) */}
          <div class="rounded-xl border border-slate-700/60 bg-slate-950/75 px-3 py-2 backdrop-blur-md shadow-lg space-y-1">
            <div class="flex items-center justify-between text-[10px] font-mono uppercase tracking-wider text-slate-400 pb-0.5">
              <span>Optimus Einheit</span>
              <span class={powerRateColor}>{powerRateText}</span>
            </div>

            <VitalBar label="Energie" value={suit.power} colorClass="bg-amber-400" warnBelow={25} />
            <VitalBar label="Chassis" value={suit.health} colorClass="bg-emerald-400" warnBelow={30} />

            <div class="pt-1 flex items-center justify-between gap-3 border-t border-slate-800/80 text-[10px] font-mono">
              <span class="text-slate-300">
                Kern{' '}
                <strong
                  class={
                    suit.suitTempC < -10 || suit.suitTempC > 55 ? 'text-rose-400' : 'text-sky-200'
                  }
                >
                  {suit.suitTempC.toFixed(0)}°C
                </strong>
              </span>
              <span
                class={suit.ambientTempC < 0 ? 'text-cyan-300' : 'text-amber-300'}
                title="Außen-Oberflächentemperatur"
              >
                Außen {suit.ambientTempC > 0 ? '+' : ''}
                {suit.ambientTempC.toFixed(0)}°C
              </span>
            </div>

            {suit.power < 8 && !suit.inSupplyZone && (
              <div class="pt-0.5 text-[10px] font-semibold text-rose-400">
                ⚠ Energiesparmodus — zum Starship / Ladepad zurückkehren!
              </div>
            )}

            {suit.inSupplyZone && (
              <div class="pt-0.5 text-[10px] font-medium text-emerald-300">
                ⚡ {base.playerInBaseSupply ? 'Basis-Ladestation aktiv' : 'Starship-Ladefeld aktiv'}
              </div>
            )}
            {inRover && !suit.inSupplyZone && (
              <div class="pt-0.5 text-[10px] font-medium text-amber-300">
                ⚡ Rover-Strombus lädt Optimus
              </div>
            )}
            {inColdCrater && (
              <div class="pt-0.5 text-[10px] font-medium text-cyan-300">
                ❄ Abgeschotteter Kaltkrater — Wassereis-Zone
              </div>
            )}
          </div>

          {/* Local Lunar Base Power Grid, Cables & Colony Readiness */}
          {base.totalModules > 0 && (
            <div class="rounded-xl border border-sky-500/35 bg-slate-950/80 px-3 py-2 backdrop-blur-md shadow-lg text-[10px] font-mono space-y-1">
              <div class="flex items-center justify-between gap-2 text-sky-300 font-semibold uppercase tracking-wider">
                <span>
                  Netz ({base.totalModules} Mod · {base.totalCables} Kabel)
                </span>
                <span class={base.anyPowered ? 'text-emerald-300' : 'text-rose-400'}>
                  {base.anyPowered ? 'STROM OK' : 'UNVERKABELT'}
                </span>
              </div>
              <div class="flex items-center justify-between gap-2 text-slate-300">
                <span>
                  +{base.totalPowerGenKw.toFixed(1)} / -{base.totalPowerDemandKw.toFixed(1)} kW
                </span>
                <span class="text-amber-300">
                  Akku {base.totalBatteryCapacity > 0 ? `${base.batteryPercent}%` : '—'}
                </span>
              </div>
              <div class="flex items-center justify-between gap-2 text-slate-300">
                <span class="text-indigo-300">Tech-Stufe {base.unlockedTechTier}/3</span>
                {base.totalSettlerCapacity > 0 ? (
                  <span class={base.readySettlerCapacity > 0 ? 'text-cyan-300' : 'text-amber-300'}>
                    Siedler: {base.readySettlerCapacity}/{base.totalSettlerCapacity} (O₂{' '}
                    {base.anyOxygenated ? 'OK' : 'Fehlt'})
                  </span>
                ) : (
                  <span class="text-slate-400">
                    {base.nearRefinery
                      ? '● Raffinerie'
                      : base.nearCraftingStation
                        ? '● Fabrik'
                        : base.nearIcePlant
                          ? '● Eiswerk'
                          : 'Kabel (C) ziehen'}
                  </span>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Center: Compass, Coordinates & Lunar Day/Night Clock */}
        <div class="hidden sm:flex flex-col items-center rounded-xl border border-slate-700/60 bg-slate-950/75 px-3.5 py-1.5 backdrop-blur-md shadow-lg">
          <div class="flex items-center gap-2 text-xs font-mono text-sky-200">
            <span class="font-bold text-sky-400">{cardinal}</span>
            <span>{String(activeHeading).padStart(3, '0')}°</span>
            <span class="text-slate-600">·</span>
            <span class="text-slate-300">
              X {activeX.toFixed(1)} · Z {activeZ.toFixed(1)}
            </span>
            <span class="text-slate-600">·</span>
            <span class="text-slate-400">H {activeY.toFixed(1)}m</span>
          </div>
          <div class="mt-0.5 flex items-center gap-2 text-[10px] font-mono text-slate-400">
            <span class={cycleColor}>
              {cycleIcon} {lunarCycle.phaseLabel} {lunarCycle.clockLabel}
            </span>
            <span class="text-slate-600">·</span>
            <span>Solar {Math.round(lunarCycle.sunlightFactor * 100)}%</span>
            <span class="text-slate-600">·</span>
            <span>
              {inRover
                ? `Rover ${rover.speedKmh} km/h`
                : player.grounded
                  ? `${player.speed.toFixed(1)} m/s`
                  : '1/6 g Ballistik'}
            </span>
          </div>
        </div>

        {/* Right: Quick Action Controls */}
        <div class="pointer-events-auto flex flex-wrap justify-end gap-2">
          {(nearRover || inRover) && (
            <button
              type="button"
              onClick={onToggleRover}
              class={`min-h-[40px] rounded-xl border px-3 py-2 text-xs font-semibold backdrop-blur-md transition active:scale-95 cursor-pointer ${
                inRover
                  ? 'border-amber-400 bg-amber-500/25 text-amber-100 shadow-[0_0_12px_rgba(251,191,36,0.3)]'
                  : 'border-amber-400/70 bg-slate-950/85 text-amber-200 hover:border-amber-300'
              }`}
              title="In den Mond-Rover ein-/aussteigen (Taste V)"
            >
              {inRover ? 'Aussteigen (V)' : 'Rover (V)'}
            </button>
          )}

          {!inRover && (
            <>
              <button
                type="button"
                onClick={onToggleBuildMode}
                aria-pressed={buildMode && !cableMode}
                class={`min-h-[40px] rounded-xl border px-3 py-2 text-xs font-semibold backdrop-blur-md transition active:scale-95 cursor-pointer ${
                  buildMode && !cableMode
                    ? 'border-emerald-400 bg-emerald-500/25 text-emerald-100 shadow-[0_0_12px_rgba(52,211,153,0.3)]'
                    : 'border-emerald-500/40 bg-slate-950/80 text-emerald-200 hover:border-emerald-400'
                }`}
                title="Tech-Baumenü umschalten (Taste B)"
              >
                Bauen {buildMode && !cableMode ? 'AN' : '(B)'}
              </button>

              <button
                type="button"
                onClick={onToggleCableMode}
                aria-pressed={cableMode}
                class={`min-h-[40px] rounded-xl border px-3 py-2 text-xs font-semibold backdrop-blur-md transition active:scale-95 cursor-pointer ${
                  cableMode
                    ? 'border-cyan-400 bg-cyan-500/25 text-cyan-100 shadow-[0_0_12px_rgba(34,211,238,0.35)]'
                    : 'border-cyan-500/40 bg-slate-950/80 text-cyan-200 hover:border-cyan-400'
                }`}
                title="Stromleitungen ziehen (Taste C)"
              >
                ⚡ Kabel {cableMode ? 'AN' : '(C)'}
              </button>
            </>
          )}

          <button
            type="button"
            onClick={() => setInventoryOpen(!inventoryOpen)}
            aria-expanded={inventoryOpen}
            class={`min-h-[40px] rounded-xl border px-3 py-2 text-xs font-medium backdrop-blur-md transition active:scale-95 cursor-pointer ${
              inventoryOpen
                ? 'border-sky-400 bg-sky-500/25 text-sky-100'
                : 'border-sky-500/40 bg-slate-950/80 text-sky-200 hover:border-sky-400'
            }`}
            title="Frachtraum & Fabriken (Taste I)"
          >
            Fracht ({totalResources})
          </button>

          <button
            type="button"
            onClick={inRover ? onToggleRoverHeadlights : onToggleLamp}
            class={`hidden sm:inline-flex items-center min-h-[40px] rounded-xl border px-3 py-2 text-xs font-medium backdrop-blur-md transition active:scale-95 cursor-pointer ${
              (inRover ? rover.headlightsOn : player.lampOn)
                ? 'border-sky-400/70 bg-sky-500/20 text-sky-100'
                : 'border-slate-700/70 bg-slate-950/80 text-slate-400 hover:border-slate-500'
            }`}
            title="Licht umschalten (Taste F)"
          >
            {inRover
              ? `Licht ${rover.headlightsOn ? 'AN' : 'AUS'}`
              : `Lampe ${player.lampOn ? 'AN' : 'AUS'}`}
          </button>

          <button
            type="button"
            onClick={() => setAudioMuted(!audioMuted)}
            aria-pressed={!audioMuted}
            class={`hidden md:inline-flex items-center min-h-[40px] rounded-xl border px-2.5 py-2 text-xs font-medium backdrop-blur-md transition active:scale-95 cursor-pointer ${
              audioMuted
                ? 'border-slate-700/70 bg-slate-950/80 text-slate-400'
                : 'border-sky-500/40 bg-slate-950/80 text-sky-200 hover:border-sky-400'
            }`}
            title="Prozedurales Web-Audio stumm-/einschalten"
          >
            {audioMuted ? 'Ton AUS' : 'Ton AN'}
          </button>

          <button
            type="button"
            onClick={onDropCrate}
            class="hidden xl:inline-flex items-center min-h-[40px] rounded-xl border border-amber-500/40 bg-slate-950/80 px-3 py-2 text-xs font-medium text-amber-200 backdrop-blur-md transition hover:border-amber-400 hover:bg-slate-900 active:scale-95 cursor-pointer"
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

      {/* Transient Event Toast */}
      {notice && (
        <div class="fixed bottom-40 left-1/2 -translate-x-1/2 z-25 pointer-events-none">
          <div class="rounded-xl border border-sky-400/50 bg-slate-950/90 px-4 py-1.5 text-xs font-medium text-sky-100 shadow-xl backdrop-blur-md">
            {notice}
          </div>
        </div>
      )}

      {/* Bottom Bar: Rover Dashboard OR Optimus Stabilizer Bar */}
      {!buildMode && !cableMode && (
        <div class="flex flex-col items-center gap-2">
          {inRover ? (
            <div class="pointer-events-auto flex flex-wrap items-center justify-center gap-3 rounded-2xl border border-amber-400/50 bg-slate-950/85 px-4 py-2 backdrop-blur-md shadow-2xl">
              <div class="flex items-baseline gap-1.5 font-mono">
                <span class="text-lg font-bold text-amber-300">{rover.speedKmh}</span>
                <span class="text-[10px] uppercase text-slate-400">km/h</span>
              </div>

              <div class="h-5 w-px bg-slate-700/80" />

              <div class="flex items-center gap-2 font-mono text-[11px]">
                <span class="text-slate-300 uppercase">Rover-Akku</span>
                <div class="h-2 w-24 overflow-hidden rounded-full bg-slate-800">
                  <div
                    class={`h-full transition-all duration-150 ${
                      rover.battery < 20
                        ? 'bg-rose-500'
                        : rover.charging
                          ? 'bg-emerald-400'
                          : 'bg-amber-400'
                    }`}
                    style={{ width: `${rover.battery}%` }}
                  />
                </div>
                <span class={rover.charging ? 'text-emerald-300' : 'text-slate-200'}>
                  {rover.battery}%{rover.charging ? ' ⚡' : ''}
                </span>
              </div>

              <div class="h-5 w-px bg-slate-700/80 hidden sm:block" />

              <button
                type="button"
                onClick={onToggleRoverHeadlights}
                class={`min-h-[32px] rounded-lg border px-2.5 py-1 text-[11px] font-medium cursor-pointer ${
                  rover.headlightsOn
                    ? 'border-sky-400 bg-sky-500/20 text-sky-100'
                    : 'border-slate-700 bg-slate-900 text-slate-400'
                }`}
              >
                Scheinwerfer {rover.headlightsOn ? 'AN' : 'AUS'}
              </button>

              <button
                type="button"
                onClick={onToggleRover}
                class="min-h-[32px] rounded-lg border border-amber-400/70 bg-amber-500/20 px-2.5 py-1 text-[11px] font-semibold text-amber-100 hover:bg-amber-500/30 cursor-pointer"
              >
                Aussteigen (V)
              </button>
            </div>
          ) : (
            <div class="flex items-center gap-2.5 rounded-xl border border-slate-700/60 bg-slate-950/75 px-3 py-1.5 backdrop-blur-md">
              <span class="text-[10px] font-mono uppercase tracking-wider text-sky-300">
                Optimus Schubdüsen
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
          )}

          {!touchControlsActive && (
            <div class="rounded-full border border-slate-800/80 bg-slate-950/70 px-3.5 py-1 text-[11px] text-slate-400 backdrop-blur-sm">
              {inRover
                ? 'WASD: Fahren & Lenken · Shift: Boost · Leertaste: Bremse · F: Scheinwerfer · V: Aussteigen'
                : pointerLocked
                  ? 'WASD: Gehen · Shift: Sprint (hoher Verbrauch) · LMB/E: Bohrer · B: Bauen · C: Stromkabel · V: Rover · I: Fracht'
                  : 'Klick: Maus-Steuerung · WASD: Bewegen · B: Bauen · C: Stromkabel · E: Bohren · V: Rover · I: Fracht'}
            </div>
          )}
        </div>
      )}

      {/* Emergency Shutdown Overlay when Optimus battery & backup integrity hit 0 */}
      {suit.incapacitated && (
        <div class="fixed inset-0 z-40 flex items-center justify-center bg-rose-950/70 backdrop-blur-sm pointer-events-auto">
          <div class="max-w-sm rounded-2xl border border-rose-500/60 bg-slate-950/95 p-6 text-center shadow-2xl">
            <h2 class="text-base font-bold uppercase tracking-wider text-rose-400">
              Optimus Tiefentladung
            </h2>
            <p class="mt-2 text-xs text-slate-300 leading-relaxed">
              Die interne Batterie wurde vollständig entladen. Das automatische Rückholsystem des
              SpaceX Starship kann deine Roboter-Einheit bergen und am Ladefeld reaktivieren.
            </p>
            <button
              type="button"
              onClick={onEmergencyRescue}
              class="mt-4 min-h-[42px] w-full rounded-xl bg-sky-400 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-sky-300 cursor-pointer"
            >
              Zum Starship bergen & aufladen
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
