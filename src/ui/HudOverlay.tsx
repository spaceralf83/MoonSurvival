import { useStore } from '../state/useStore';
import { QUALITY_PRESETS } from '../config/qualityPresets';
import { TeslaRoverMap } from './TeslaRoverMap';

interface HudOverlayProps {
  onDropCrate: () => void;
  onToggleLamp: () => void;
  onToggleRover: () => void;
  onToggleRoverHeadlights: () => void;
  onToggleBuildMode: () => void;
  onToggleInspector: () => void;
  onPermadeathRestart: () => void;
}

const CARDINALS = ['N', 'NO', 'O', 'SO', 'S', 'SW', 'W', 'NW'] as const;

function headingToCardinal(deg: number): string {
  const idx = Math.round((((deg % 360) + 360) % 360) / 45) % 8;
  return CARDINALS[idx];
}

function formatMissionDuration(totalSec: number): string {
  const clamped = Math.max(0, Math.floor(totalSec));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

/**
 * Compact SpaceX / Tesla horizontal telemetry bar for Optimus Battery & Chassis.
 */
function CompactTelemetryBar({
  label,
  value,
  fillClass,
  warnBelow = 25,
  rightText,
  rightTextClass,
}: {
  label: string;
  value: number;
  fillClass: string;
  warnBelow?: number;
  rightText?: string;
  rightTextClass?: string;
}) {
  const pct = Math.max(0, Math.min(100, Math.round(value)));
  const low = pct <= warnBelow;
  return (
    <div class="flex items-center gap-2 text-[10px] spx-num">
      <span
        class={`w-11 text-[9px] font-semibold uppercase tracking-[0.12em] ${
          low ? 'text-red-400' : 'text-zinc-400'
        }`}
      >
        {label}
      </span>
      <div class="h-1 w-16 overflow-hidden rounded-full bg-white/12">
        <div
          class={`h-full transition-all duration-150 ${low ? 'bg-red-500' : fillClass}`}
          style={{ width: `${pct}%` }}
        />
      </div>
      <span class={`w-7 text-right font-medium ${low ? 'text-red-400' : 'text-white'}`}>
        {pct}%
      </span>
      {rightText && (
        <span class={`w-12 text-right text-[9px] ${rightTextClass ?? 'text-zinc-400'}`}>
          {rightText}
        </span>
      )}
    </div>
  );
}

/**
 * Tesla Vehicle Touchscreen-inspired horizontal battery glyph with live fill.
 */
function TeslaBatteryGlyph({
  percent,
  charging,
}: {
  percent: number;
  charging?: boolean;
}) {
  const pct = Math.max(0, Math.min(100, Math.round(percent)));
  const fillColor =
    pct <= 20
      ? 'bg-red-500'
      : charging
        ? 'bg-emerald-400'
        : pct <= 35
          ? 'bg-amber-400'
          : 'bg-white';

  return (
    <div class="inline-flex items-center gap-0.5">
      <div class="relative h-3.5 w-7 rounded-[3px] border border-white/40 p-[1.5px]">
        <div
          class={`h-full rounded-[1.5px] transition-all duration-150 ${fillColor}`}
          style={{ width: `${pct}%` }}
        />
      </div>
      <div class="h-1.5 w-[2px] rounded-r-xs bg-white/45" />
    </div>
  );
}

export function HudOverlay({
  onDropCrate,
  onToggleLamp,
  onToggleRover,
  onToggleRoverHeadlights,
  onToggleBuildMode,
  onToggleInspector,
  onPermadeathRestart,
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
  const targetedCable = useStore((s) => s.targetedCable);
  const cableValidation = useStore((s) => s.cableValidation);
  const lunarCycle = useStore((s) => s.lunarCycle);
  const rover = useStore((s) => s.rover);
  const roverBuilt = useStore((s) => s.roverBuilt);
  const inRover = useStore((s) => s.inRover);
  const nearRover = useStore((s) => s.nearRover);
  const playTimeSec = useStore((s) => s.playTimeSec);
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

  const chargingNow = suit.inSupplyZone;
  const powerRateText =
    suit.powerRatePerSec > 0.1
      ? `+${suit.powerRatePerSec.toFixed(1)}%/s`
      : `${suit.powerRatePerSec.toFixed(1)}%/s`;
  const powerRateColor =
    suit.powerRatePerSec > 0.1
      ? 'text-emerald-400'
      : suit.powerRatePerSec < -1.8
        ? 'text-red-400 font-semibold'
        : suit.powerRatePerSec < -0.6
          ? 'text-amber-400'
          : 'text-zinc-400';

  const unitStatus = suit.incapacitated
    ? { label: 'LOST', dot: 'bg-red-500', text: 'text-red-400' }
    : chargingNow
      ? { label: 'CHARGING', dot: 'bg-emerald-400', text: 'text-emerald-400' }
      : suit.power <= 20
        ? { label: 'LOW PWR', dot: 'bg-red-500 animate-pulse', text: 'text-red-400' }
        : { label: 'NOMINAL', dot: 'bg-emerald-400', text: 'text-zinc-200' };

  const roverGear = rover.speedKmh > 1 ? 'D' : 'P';

  return (
    <div class="safe-area-hud fixed inset-0 z-15 flex flex-col justify-between pointer-events-none">
      {/* Center Crew Dragon Precision Reticle + Drill / Cable Target Readout */}
      {!modalOpen && !suit.incapacitated && !inRover && (
        <div class="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 flex flex-col items-center pointer-events-none">
          <div class="relative flex h-6 w-6 items-center justify-center">
            <span
              class={`absolute top-0 h-1.5 w-px transition-colors ${
                cableMode
                  ? 'bg-blue-400'
                  : buildMode
                    ? 'bg-emerald-400'
                    : isMining
                      ? 'bg-amber-400'
                      : targetNode
                        ? 'bg-white'
                        : 'bg-white/35'
              }`}
            />
            <span
              class={`absolute bottom-0 h-1.5 w-px transition-colors ${
                cableMode
                  ? 'bg-blue-400'
                  : buildMode
                    ? 'bg-emerald-400'
                    : isMining
                      ? 'bg-amber-400'
                      : targetNode
                        ? 'bg-white'
                        : 'bg-white/35'
              }`}
            />
            <span
              class={`absolute left-0 h-px w-1.5 transition-colors ${
                cableMode
                  ? 'bg-blue-400'
                  : buildMode
                    ? 'bg-emerald-400'
                    : isMining
                      ? 'bg-amber-400'
                      : targetNode
                        ? 'bg-white'
                        : 'bg-white/35'
              }`}
            />
            <span
              class={`absolute right-0 h-px w-1.5 transition-colors ${
                cableMode
                  ? 'bg-blue-400'
                  : buildMode
                    ? 'bg-emerald-400'
                    : isMining
                      ? 'bg-amber-400'
                      : targetNode
                        ? 'bg-white'
                        : 'bg-white/35'
              }`}
            />
            <span
              class={`h-1 w-1 rounded-full transition-all ${
                cableMode
                  ? 'bg-blue-400 scale-125'
                  : buildMode
                    ? 'bg-emerald-400 scale-125'
                    : isMining
                      ? 'bg-amber-400 scale-125'
                      : targetNode
                        ? 'bg-white scale-125'
                        : pointerLocked || touchControlsActive
                          ? 'bg-white/85'
                          : 'bg-white/40'
              }`}
            />
          </div>

          {/* Cable Mode Target Telemetry */}
          {cableMode && targetedPowerNode && (
            <div class="spx-panel mt-3 rounded-lg px-3.5 py-2 text-center">
              <div class="flex items-center justify-center gap-2 text-xs font-medium text-white">
                <span class="text-blue-400">⚡</span>
                <span>{targetedPowerNode.name}</span>
                <span class="spx-num text-[10px] text-zinc-400">
                  {targetedPowerNode.distance}m
                </span>
              </div>
              <div class="mt-1 text-[10px] uppercase tracking-wider">
                {!cableStartNodeId ? (
                  <span class="text-emerald-400">[Klick] Leitung starten</span>
                ) : cableStartNodeId === targetedPowerNode.id ? (
                  <span class="text-amber-400">[Klick] Auswahl aufheben</span>
                ) : cableValidation?.alreadyConnected ? (
                  <span class="text-amber-400">[Klick] Leitung trennen</span>
                ) : cableValidation?.valid ? (
                  <span class="text-emerald-400">
                    [Klick] Verbinden mit {cableStartNodeName} ({cableValidation.distance} m)
                  </span>
                ) : (
                  <span class="text-red-400">
                    {cableValidation?.reason ?? 'Nicht verbindbar'}
                  </span>
                )}
              </div>
            </div>
          )}

          {/* Direct Targeted Power Cable Telemetry */}
          {(cableMode || buildMode) && targetedCable && !targetedPowerNode && (
            <div class="spx-panel mt-3 rounded-lg border-red-500/40 px-3.5 py-2 text-center">
              <div class="flex items-center justify-center gap-2 text-xs font-medium text-white">
                <span class="text-red-400">⚡</span>
                <span>
                  {targetedCable.fromName} ↔ {targetedCable.toName}
                </span>
                <span class="spx-num text-[10px] text-zinc-400">{targetedCable.distance}m</span>
              </div>
              <div class="mt-1 text-[10px] uppercase tracking-wider text-red-300">
                [X] Stromkabel entfernen (1 Erz erstattet)
              </div>
            </div>
          )}

          {/* Rotary Core Drill Target Telemetry */}
          {!buildMode && !cableMode && targetNode && (
            <div class="spx-panel mt-3 rounded-lg px-3.5 py-2 text-center">
              <div class="flex items-center justify-center gap-2 text-xs font-medium text-white">
                <span>{targetNode.name}</span>
                <span class="spx-num text-[10px] text-zinc-400">{targetNode.distance}m</span>
              </div>
              <div class="mt-1.5 h-1 w-36 overflow-hidden rounded-full bg-white/12">
                <div
                  class={`h-full transition-all duration-75 ${
                    isMining ? 'bg-amber-400' : 'bg-white'
                  }`}
                  style={{ width: `${targetNode.hpPercent}%` }}
                />
              </div>
              <div class="mt-1 text-[10px] uppercase tracking-wider text-zinc-400">
                {touchControlsActive
                  ? 'Taste „Bohren“ halten'
                  : pointerLocked
                    ? 'LMB / [E] halten · Bohrer'
                    : '[E] halten · Bohrer'}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Top Row: Starlink/Crew Dragon Telemetry (Left) · Flight Tape (Center) · Tesla Command Strip (Right) */}
      <div class="flex items-start justify-between gap-2">
        {/* Left Column: Starlink Status + Crew Dragon Optimus Gauges + Power Grid */}
        <div class="flex flex-col gap-2">
          {/* Starlink-style System Header & Telemetry */}
          <div class="spx-panel pointer-events-auto rounded-lg px-3 py-2">
            <div class="flex items-center justify-between gap-3">
              <div class="flex items-center gap-2">
                <span class={`h-1.5 w-1.5 rounded-full ${unitStatus.dot}`} />
                <span class="text-[11px] font-semibold tracking-[0.2em] text-white uppercase">
                  STARSHIP · OPTIMUS
                </span>
              </div>
              <span
                class={`text-[9px] font-semibold tracking-[0.16em] uppercase ${unitStatus.text}`}
              >
                {unitStatus.label}
              </span>
            </div>

            <div class="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] text-zinc-400 spx-num">
              <span>{backend === 'webgpu' ? 'WEBGPU' : 'WEBGL2'}</span>
              <span class="text-white/15">|</span>
              <span class="text-zinc-200">{fps} FPS</span>
              <span class="text-white/15">|</span>
              <span>{gravity.toFixed(2)} m/s²</span>
              <span class="hidden sm:inline text-white/15">|</span>
              <span class="hidden sm:inline">{loadedChunks} CHUNKS</span>
              <span class="hidden md:inline text-white/15">|</span>
              <span class="hidden md:inline">{QUALITY_PRESETS[quality].label.toUpperCase()}</span>
            </div>

            <div class="mt-1.5 flex items-center gap-2 border-t border-white/8 pt-1.5 text-[9px] font-medium tracking-[0.12em] uppercase">
              <span class="inline-flex items-center gap-1.5 text-zinc-300">
                <span
                  class={`h-1.5 w-1.5 rounded-full ${isOnline ? 'bg-emerald-400' : 'bg-amber-400'}`}
                />
                {isOnline ? 'STARLINK ONLINE' : 'OFFLINE CACHE'}
              </span>
              {offlineReady && <span class="text-zinc-500">· PWA READY</span>}
              <span class="ml-auto text-red-400/90">PERMADEATH</span>
            </div>
          </div>

          {/* Compact Optimus Battery & Chassis Telemetry */}
          <div class="spx-panel rounded-lg px-2.5 py-1.5 space-y-1">
            <CompactTelemetryBar
              label="ENERGIE"
              value={suit.power}
              fillClass={chargingNow ? 'bg-emerald-400' : 'bg-white'}
              warnBelow={25}
              rightText={powerRateText}
              rightTextClass={powerRateColor}
            />
            <CompactTelemetryBar
              label="CHASSIS"
              value={suit.health}
              fillClass="bg-blue-400"
              warnBelow={30}
              rightText={`${suit.suitTempC.toFixed(0)}°C`}
              rightTextClass={
                suit.suitTempC < -10 || suit.suitTempC > 55 ? 'text-red-400' : 'text-zinc-400'
              }
            />

            <div class="flex items-center justify-between gap-2 border-t border-white/8 pt-1 text-[9px] spx-num">
              <span class="text-zinc-400" title="Oberflächentemperatur">
                EXT{' '}
                <strong
                  class={
                    suit.ambientTempC < 0
                      ? 'text-sky-300 font-medium'
                      : 'text-amber-300 font-medium'
                  }
                >
                  {suit.ambientTempC > 0 ? '+' : ''}
                  {suit.ambientTempC.toFixed(0)}°C
                </strong>
              </span>
              {suit.inSupplyZone ? (
                <span class="font-medium text-emerald-400">⚡ LADESTATION</span>
              ) : inRover ? (
                <span class="font-medium text-sky-300">ROVER-KABINE</span>
              ) : inColdCrater ? (
                <span class="font-medium text-sky-300">❄ KALTKRATER</span>
              ) : suit.power < 8 ? (
                <span class="font-semibold text-red-400">⚠ LOW BAT</span>
              ) : (
                <span class="text-zinc-500">OPTIMUS</span>
              )}
            </div>
          </div>

          {/* Starlink / Powerwall-style Base Microgrid & Starship Battery Telemetry */}
          <div class="spx-panel rounded-lg px-3 py-2 text-[10px] space-y-1.5">
            <div class="flex items-center justify-between gap-2 border-b border-white/8 pb-1">
              <span class="spx-label">
                {base.totalModules > 0
                  ? `MICROGRID · ${base.totalModules} MOD · ${base.totalCables} KABEL`
                  : 'STARSHIP AKKU · 4 PORTS'}
              </span>
              <span
                class={`font-semibold tracking-wider uppercase ${
                  base.totalModules > 0
                    ? base.anyPowered
                      ? 'text-emerald-400'
                      : 'text-red-400'
                    : base.starshipBatteryPercent > 0
                      ? 'text-emerald-400'
                      : 'text-red-400'
                }`}
              >
                {base.totalModules > 0
                  ? base.anyPowered
                    ? 'ONLINE'
                    : 'OFFLINE'
                  : `${base.starshipBatteryPercent}%`}
              </span>
            </div>
            <div class="flex items-center justify-between gap-2 text-zinc-300 spx-num">
              <span>
                STARSHIP{' '}
                <strong
                  class={base.starshipBatteryPercent <= 20 ? 'text-red-400' : 'text-emerald-400'}
                >
                  {base.starshipBatteryPercent}%
                </strong>{' '}
                ({base.starshipBatteryStored.toFixed(0)}/{base.starshipBatteryCapacity} kWh)
              </span>
              {(base.batteryStatuses.starship_core?.genKw ?? 0) > 0.05 && (
                <span class="text-amber-300" title="Rumpf-Solarzellen laden Starship-Akku">
                  ☀ +{base.batteryStatuses.starship_core.genKw.toFixed(1)} kW
                </span>
              )}
            </div>
            {base.totalModules > 0 && (
              <>
                <div class="flex items-center justify-between gap-2 text-zinc-300 spx-num">
                  <span>
                    GEN <strong class="text-white">+{base.totalPowerGenKw.toFixed(1)}</strong> /
                    LOAD{' '}
                    <strong class="text-white">-{base.totalPowerDemandKw.toFixed(1)}</strong> kW
                  </span>
                  <span class="text-emerald-400">
                    {base.totalBatteryCapacity > 0 ? `PACK ${base.batteryPercent}%` : 'NO PACK'}
                  </span>
                </div>
                <div class="flex items-center justify-between gap-2 text-zinc-400">
                  <span class="uppercase tracking-wider">TIER {base.unlockedTechTier}/3</span>
                  {base.totalSettlerCapacity > 0 ? (
                    <span class={base.readySettlerCapacity > 0 ? 'text-white' : 'text-amber-400'}>
                      CREW {base.readySettlerCapacity}/{base.totalSettlerCapacity} · O₂{' '}
                      {base.anyOxygenated ? 'OK' : 'LOW'}
                    </span>
                  ) : (
                    <span class="uppercase tracking-wider text-zinc-300">
                      {base.activePrinterIds.length > 0
                        ? '● 3D-DRUCK AKTIV'
                        : base.nearRefinery
                          ? '● RAFFINERIE'
                          : base.nearCraftingStation
                            ? '● FABRIK'
                            : base.nearIcePlant
                              ? '● EISWERK'
                              : base.near3DPrinter
                                ? '● 3D-DRUCKER'
                                : 'BAUEN [B]'}
                    </span>
                  )}
                </div>
              </>
            )}
          </div>
        </div>

        {/* Center: Crew Dragon Flight & Lunar Orbital Telemetry Tape */}
        <div class="spx-panel hidden sm:flex flex-col items-center rounded-lg px-4 py-1.5">
          <div class="flex items-center gap-2.5 text-xs spx-num text-white">
            <span class="font-semibold tracking-wider">{cardinal}</span>
            <span class="font-semibold">{String(activeHeading).padStart(3, '0')}°</span>
            <span class="text-white/15">|</span>
            <span class="text-zinc-300">
              X {activeX.toFixed(1)} · Z {activeZ.toFixed(1)}
            </span>
            <span class="text-white/15">|</span>
            <span class="text-zinc-400">ALT {activeY.toFixed(1)}m</span>
          </div>
          <div class="mt-0.5 flex items-center gap-2 text-[10px] spx-num text-zinc-400 uppercase tracking-wider">
            <span class="text-zinc-200">
              {cycleIcon} {lunarCycle.phaseLabel} {lunarCycle.clockLabel}
            </span>
            <span class="text-white/15">·</span>
            <span>SOLAR {Math.round(lunarCycle.sunlightFactor * 100)}%</span>
            <span class="text-white/15">·</span>
            <span class="text-zinc-200">
              {inRover
                ? `${rover.speedKmh} KM/H`
                : player.grounded
                  ? `${player.speed.toFixed(1)} M/S`
                  : '1/6 G BALLISTIC'}
            </span>
          </div>
        </div>

        {/* Right: Tesla / Crew Dragon Minimalist Command Strip */}
        <div class="pointer-events-auto flex flex-wrap justify-end gap-1.5">
          {(nearRover || inRover) && (
            <button
              type="button"
              onClick={onToggleRover}
              class={`min-h-[38px] rounded-lg border px-3 py-1.5 text-[11px] font-semibold tracking-wider uppercase transition active:scale-95 cursor-pointer ${
                inRover
                  ? 'border-white bg-white text-black'
                  : 'spx-panel text-white hover:border-white/40'
              }`}
              title="In den Mond-Rover ein-/aussteigen (Taste V)"
            >
              {inRover ? 'Exit Rover [V]' : 'Rover [V]'}
            </button>
          )}

          {!inRover && (
            <button
              type="button"
              onClick={onToggleBuildMode}
              aria-pressed={buildMode || cableMode}
              class={`min-h-[38px] rounded-lg border px-3 py-1.5 text-[11px] font-semibold tracking-wider uppercase transition active:scale-95 cursor-pointer ${
                buildMode || cableMode
                  ? 'border-white bg-white text-black'
                  : 'spx-panel text-zinc-200 hover:border-white/40 hover:text-white'
              }`}
              title="Tech-Baumenü umschalten (Taste B)"
            >
              Bauen {buildMode || cableMode ? '●' : '[B]'}
            </button>
          )}

          <button
            type="button"
            onClick={() => setInventoryOpen(!inventoryOpen)}
            aria-expanded={inventoryOpen}
            class={`min-h-[38px] rounded-lg border px-3 py-1.5 text-[11px] font-semibold tracking-wider uppercase transition active:scale-95 cursor-pointer spx-num ${
              inventoryOpen
                ? 'border-white bg-white text-black'
                : 'spx-panel text-zinc-200 hover:border-white/40 hover:text-white'
            }`}
            title="Frachtraum & Fabriken (Taste I)"
          >
            Fracht ({totalResources})
          </button>

          <button
            type="button"
            onClick={inRover ? onToggleRoverHeadlights : onToggleLamp}
            class={`hidden sm:inline-flex items-center min-h-[38px] rounded-lg border px-3 py-1.5 text-[11px] font-medium tracking-wider uppercase transition active:scale-95 cursor-pointer ${
              (inRover ? rover.headlightsOn : player.lampOn)
                ? 'spx-panel border-white/35 text-white'
                : 'spx-panel text-zinc-500 hover:text-zinc-300'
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
            class={`hidden md:inline-flex items-center min-h-[38px] rounded-lg border px-2.5 py-1.5 text-[11px] font-medium tracking-wider uppercase transition active:scale-95 cursor-pointer ${
              audioMuted
                ? 'spx-panel text-zinc-500 hover:text-zinc-300'
                : 'spx-panel text-zinc-200 hover:border-white/40'
            }`}
            title="Prozedurales Web-Audio stumm-/einschalten"
          >
            {audioMuted ? 'Mute' : 'Audio'}
          </button>

          <button
            type="button"
            onClick={onDropCrate}
            class="spx-panel hidden xl:inline-flex items-center min-h-[38px] rounded-lg px-3 py-1.5 text-[11px] font-medium tracking-wider uppercase text-zinc-300 transition hover:border-white/40 hover:text-white active:scale-95 cursor-pointer spx-num"
            title="Wirft eine Versorgungskiste vor dir ab (1/6 g)"
          >
            + Cargo ({activeBodies})
          </button>

          {import.meta.env.DEV && (
            <button
              type="button"
              onClick={onToggleInspector}
              class={`min-h-[38px] rounded-lg border px-3 py-1.5 text-[11px] font-medium tracking-wider uppercase transition active:scale-95 cursor-pointer ${
                inspectorOpen
                  ? 'border-blue-500 bg-blue-500 text-white'
                  : 'spx-panel text-zinc-400 hover:text-white'
              }`}
            >
              Dev
            </button>
          )}

          <button
            type="button"
            onClick={() => setSettingsOpen(!settingsOpen)}
            aria-expanded={settingsOpen}
            class={`min-h-[38px] rounded-lg border px-3 py-1.5 text-[11px] font-semibold tracking-wider uppercase transition active:scale-95 cursor-pointer ${
              settingsOpen
                ? 'border-white bg-white text-black'
                : 'spx-panel text-zinc-200 hover:border-white/40 hover:text-white'
            }`}
          >
            System
          </button>
        </div>
      </div>

      {/* Transient Crew Dragon / Tesla Toast Notification */}
      {notice && (
        <div
          class={`fixed left-1/2 -translate-x-1/2 z-25 pointer-events-none ${
            inRover ? 'bottom-60' : 'bottom-40'
          }`}
        >
          <div class="spx-panel-solid rounded-lg border-white/25 px-4 py-2 text-xs font-medium tracking-wide text-white">
            {notice}
          </div>
        </div>
      )}

      {/* Bottom Dock: Tesla Car Dashboard + Explored Map (Rover) OR Crew Dragon EVA RCS Bar */}
      {!buildMode && !cableMode && (
        <div class="flex flex-col items-center gap-2">
          {inRover ? (
            <div class="flex flex-col items-center gap-2">
              {!modalOpen && !suit.incapacitated && <TeslaRoverMap />}
              <div class="spx-panel-solid pointer-events-auto flex flex-wrap items-center justify-center gap-4 rounded-xl px-5 py-2.5">
              {/* Tesla PRND Drive Strip */}
              <div class="flex items-center gap-1.5 text-[11px] font-semibold tracking-widest">
                {(['P', 'R', 'N', 'D'] as const).map((g) => (
                  <span
                    key={g}
                    class={g === roverGear ? 'text-white' : 'text-zinc-600'}
                  >
                    {g}
                  </span>
                ))}
              </div>

              <div class="h-6 w-px bg-white/12" />

              {/* Tesla Digital Speedometer */}
              <div class="flex items-baseline gap-1.5 spx-num">
                <span class="text-2xl font-semibold tracking-tight text-white leading-none">
                  {rover.speedKmh}
                </span>
                <span class="spx-label">KM/H</span>
              </div>

              <div class="h-6 w-px bg-white/12" />

              {/* Tesla Battery Bar */}
              <div class="flex items-center gap-2.5 spx-num">
                <TeslaBatteryGlyph percent={rover.battery} charging={rover.charging} />
                <div class="h-1.5 w-24 overflow-hidden rounded-full bg-white/12">
                  <div
                    class={`h-full transition-all duration-150 ${
                      rover.battery < 20
                        ? 'bg-red-500'
                        : rover.charging
                          ? 'bg-emerald-400'
                          : 'bg-white'
                    }`}
                    style={{ width: `${rover.battery}%` }}
                  />
                </div>
                <span
                  class={`text-xs font-medium ${
                    rover.charging ? 'text-emerald-400' : 'text-white'
                  }`}
                >
                  {rover.battery}%{rover.charging ? ' ⚡' : ''}
                </span>
              </div>

              <div class="h-6 w-px bg-white/12 hidden sm:block" />

              <button
                type="button"
                onClick={onToggleRoverHeadlights}
                class={`min-h-[32px] rounded-md border px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider cursor-pointer transition ${
                  rover.headlightsOn
                    ? 'border-white bg-white text-black'
                    : 'border-white/15 bg-white/5 text-zinc-400 hover:text-white'
                }`}
              >
                Licht {rover.headlightsOn ? 'AN' : 'AUS'}
              </button>

              <button
                type="button"
                onClick={onToggleRover}
                class="min-h-[32px] rounded-md border border-white/20 bg-white/10 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-white hover:bg-white/20 cursor-pointer transition"
              >
                Aussteigen [V]
              </button>
              </div>
            </div>
          ) : (
            <div class="spx-panel flex items-center gap-3 rounded-lg px-3.5 py-1.5">
              <span class="spx-label text-zinc-300">RCS THRUSTER</span>
              <div class="h-1.5 w-28 overflow-hidden rounded-full bg-white/12">
                <div
                  class={`h-full transition-all duration-150 ${
                    player.jetpackFuel > 25 ? 'bg-white' : 'bg-amber-400'
                  }`}
                  style={{ width: `${player.jetpackFuel}%` }}
                />
              </div>
              <span class="spx-num w-8 text-right text-[10px] font-medium text-white">
                {player.jetpackFuel}%
              </span>
            </div>
          )}

          {!touchControlsActive && (
            <div class="rounded-md border border-white/8 bg-black/65 px-3 py-1 text-[10px] tracking-wide text-zinc-400 backdrop-blur-sm">
              {inRover
                ? 'WASD: Fahren · SHIFT: Boost · SPACE: Bremse · F: Licht · V: Aussteigen'
                : pointerLocked
                  ? `WASD: Gehen · SHIFT: Sprint · LMB/E: Bohrer · B: Bauen${roverBuilt ? ' · V: Rover' : ''} · I: Fracht`
                  : `KLICK: Maus-Steuerung · WASD: Bewegen · E: Bohren · B: Bauen${roverBuilt ? ' · V: Rover' : ''} · I: Fracht`}
            </div>
          )}
        </div>
      )}

      {/* SpaceX Crew Dragon Red-Alert Permadeath Overlay */}
      {suit.incapacitated && (
        <div class="fixed inset-0 z-40 flex items-center justify-center bg-black/85 backdrop-blur-md pointer-events-auto p-4">
          <div class="spx-panel-solid w-full max-w-md overflow-hidden rounded-xl border-red-500/50 text-center">
            <div class="h-1 w-full bg-red-500" />
            <div class="p-6">
              <div class="inline-flex items-center gap-2 rounded border border-red-500/40 bg-red-500/10 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.2em] text-red-400">
                <span class="h-1.5 w-1.5 rounded-full bg-red-500 animate-pulse" />
                CRITICAL FAULT // PERMADEATH
              </div>

              <h2 class="mt-4 text-lg font-semibold tracking-tight text-white uppercase">
                Optimus-Einheit zerstört
              </h2>

              <p class="mt-2 text-xs text-zinc-400 leading-relaxed">
                Die Systemintegrität fiel auf 0 %. Alle gesammelten Ressourcen und errichteten
                Basismodule sind verloren. Beim Neustart wird die Ressourcenverteilung auf dem Mond
                komplett neu generiert.
              </p>

              <div class="mt-4 grid grid-cols-3 gap-2 rounded-lg border border-white/10 bg-white/[0.03] p-3 text-center spx-num">
                <div>
                  <div class="spx-label text-[9px]">MISSIONSDAUER</div>
                  <div class="mt-1 text-sm font-semibold text-white">
                    {formatMissionDuration(playTimeSec)}
                  </div>
                </div>
                <div class="border-x border-white/10">
                  <div class="spx-label text-[9px]">FRACHT VERLOREN</div>
                  <div class="mt-1 text-sm font-semibold text-red-400">{totalResources}</div>
                </div>
                <div>
                  <div class="spx-label text-[9px]">MODULE VERLOREN</div>
                  <div class="mt-1 text-sm font-semibold text-red-400">{base.totalModules}</div>
                </div>
              </div>

              <button
                type="button"
                onClick={onPermadeathRestart}
                class="mt-5 min-h-[44px] w-full rounded-lg bg-white px-4 py-2.5 text-xs font-semibold uppercase tracking-[0.16em] text-black transition hover:bg-zinc-200 active:scale-[0.99] cursor-pointer"
              >
                Neue Mission starten
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
