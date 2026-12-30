/** Full playable lunar day/night cycle duration in real-time seconds (8 minutes). */
export const LUNAR_DAY_DURATION_SEC = 480;

/** Starting cycle phase (~morning daylight so new missions start in crisp sunlit relief). */
export const INITIAL_LUNAR_CYCLE_PHASE = 0.22;

export type LunarDayPhaseLabel = 'Mondtag' | 'Dämmerung' | 'Mondnacht';

export interface LunarCycleSnapshot {
  /** Normalized phase in [0, 1): 0.0 = sunrise, 0.25 = noon, 0.5 = sunset, 0.75 = midnight. */
  phase: number;
  /** Sun elevation sine in [-1, 1] (> 0 above horizon). */
  sunElevation: number;
  /** Smooth solar irradiance factor in [0, 1] driving Solar Panel output & surface temperature. */
  sunlightFactor: number;
  /** Normalized directional light vector pointing FROM sun TOWARD surface. */
  sunDirection: { x: number; y: number; z: number };
  /** Normalized vector pointing FROM surface TOWARD the visible stellar Sun in the sky dome. */
  sunSkyPosition: { x: number; y: number; z: number };
  /** Recommended Babylon.js DirectionalLight intensity. */
  sunIntensity: number;
  /** Recommended HemisphericLight earthshine intensity (brighter relative fill at lunar night). */
  earthshineIntensity: number;
  /** Human-readable phase label for HUD. */
  phaseLabel: LunarDayPhaseLabel;
  /** Virtual lunar clock string ("05:18" .. "23:59") mapped across [0, 1). */
  clockLabel: string;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

/**
 * Advances the normalized lunar cycle phase in [0, 1).
 */
export function advanceLunarPhase(
  currentPhase: number,
  dtSec: number,
  timeScale = 1.0,
): number {
  const delta = (Math.max(0, dtSec) * Math.max(0, timeScale)) / LUNAR_DAY_DURATION_SEC;
  return (((currentPhase + delta) % 1) + 1) % 1;
}

/**
 * Evaluates sun direction, stellar sky position, solar irradiance, lighting intensities,
 * and lunar clock for a given normalized cycle phase in [0, 1).
 */
export function evaluateLunarCycle(phase: number): LunarCycleSnapshot {
  const normPhase = ((phase % 1) + 1) % 1;
  const angle = normPhase * Math.PI * 2;

  // Sun orbits East -> Zenith -> West with a slight lunar axial tilt (inclination)
  const sinA = Math.sin(angle);
  const cosA = Math.cos(angle);
  const sunElevation = sinA;

  // Direction pointing FROM sun TOWARD lunar surface (negative of sun sky position during daytime)
  const rawX = -cosA * 0.88;
  const rawY = -Math.max(0.06, sinA) * 0.82; // Keep shadow light slightly elevated during twilight
  const rawZ = 0.44;
  const invLen = 1 / Math.hypot(rawX, rawY, rawZ);

  // True stellar sky vector pointing FROM lunar surface TOWARD the Sun (unclamped so it rises & sets)
  const skyX = cosA * 0.88;
  const skyY = sinA * 0.82;
  const skyZ = -0.44;
  const skyInvLen = 1 / Math.hypot(skyX, skyY, skyZ);

  // Smooth terminator ramp across lunar sunrise/sunset
  const sunlightFactor = smoothstep(-0.08, 0.16, sunElevation);

  const sunIntensity = Math.round(sunlightFactor * 3.35 * 100) / 100;
  // Earthshine softly illuminates the lunar night so craters stay navigable with headlamps
  const earthshineIntensity = Math.round((0.18 + (1 - sunlightFactor) * 0.1) * 100) / 100;

  let phaseLabel: LunarDayPhaseLabel;
  if (sunlightFactor >= 0.72) {
    phaseLabel = 'Mondtag';
  } else if (sunlightFactor <= 0.12) {
    phaseLabel = 'Mondnacht';
  } else {
    phaseLabel = 'Dämmerung';
  }

  // Map 0.0 -> 06:00 (sunrise), 0.25 -> 12:00 (noon), 0.5 -> 18:00 (sunset), 0.75 -> 00:00 (midnight)
  const totalMinutes = Math.floor(((normPhase + 0.25) % 1) * 24 * 60);
  const hours = String(Math.floor(totalMinutes / 60)).padStart(2, '0');
  const mins = String(totalMinutes % 60).padStart(2, '0');

  return {
    phase: normPhase,
    sunElevation: Math.round(sunElevation * 1000) / 1000,
    sunlightFactor: Math.round(sunlightFactor * 1000) / 1000,
    sunDirection: {
      x: rawX * invLen,
      y: rawY * invLen,
      z: rawZ * invLen,
    },
    sunSkyPosition: {
      x: skyX * skyInvLen,
      y: skyY * skyInvLen,
      z: skyZ * skyInvLen,
    },
    sunIntensity,
    earthshineIntensity,
    phaseLabel,
    clockLabel: `${hours}:${mins}`,
  };
}
