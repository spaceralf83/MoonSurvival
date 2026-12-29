export interface SuitVitals {
  /** EVA oxygen reserve in percent [0..100]. */
  oxygen: number;
  /** EVA suit battery charge in percent [0..100]. */
  power: number;
  /** Internal EVA suit temperature in °C (ideal ~21 °C). */
  suitTempC: number;
  /** External lunar surface ambient temperature in °C (approx -130 °C in craters to +98 °C in sun). */
  ambientTempC: number;
  /** Astronaut health / suit integrity in percent [0..100]. */
  health: number;
  /** True while standing inside the Lander Beacon Supply Field around (0, 0). */
  inSupplyZone: boolean;
  /** True when health reached 0 and emergency recovery is required. */
  incapacitated: boolean;
}

export interface SuitStepContext {
  dtSec: number;
  /** Distance in meters to the central Landing Pad Supply Field at (0, 0). */
  distanceToLander: number;
  /** Crater depression factor (< -0.4 indicates cold shadowed crater floor). */
  craterDelta: number;
  /** Whether the helmet spotlight is active. */
  lampOn: boolean;
  /** Whether the mining laser is firing this frame. */
  isMining: boolean;
  /** Whether the astronaut is sprinting. */
  isSprinting: boolean;
  /** True when inside the supply radius of a powered & oxygenated Habitat or Airlock. */
  inBaseSupply?: boolean;
  /** Solar irradiance factor in [0, 1] from lunar day/night cycle (1 = full day, 0 = lunar night). */
  sunlightFactor?: number;
  /** True while driving inside the Lunar Exploration Rover (reduces O2 drain & shields thermal extremes). */
  inRover?: boolean;
}

export const LANDER_SUPPLY_RADIUS = 5.4;

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function createInitialSuitVitals(): SuitVitals {
  return {
    oxygen: 100,
    power: 100,
    suitTempC: 21.0,
    ambientTempC: 72.0,
    health: 100,
    inSupplyZone: true,
    incapacitated: false,
  };
}

/**
 * Computes realistic-feeling lunar surface ambient temperature based on crater depth
 * and solar irradiance: sunlit plains reach ~+95 °C during lunar day, deep shadowed
 * craters drop to -125 °C, and full lunar night plunges the whole surface to ~-165 °C.
 */
export function computeLunarAmbientTemp(craterDelta: number, sunlightFactor = 1.0): number {
  const sun = clamp(sunlightFactor, 0, 1);
  let dayTemp: number;
  if (craterDelta < -0.35) {
    const shadowT = clamp((-craterDelta - 0.35) / 2.2, 0, 1);
    dayTemp = 78 - shadowT * 205;
  } else {
    dayTemp = 78 + clamp(craterDelta, 0, 1.5) * 14;
  }

  const nightTemp = -155 + clamp(craterDelta, -2.5, 0) * 8;
  const blended = nightTemp + (dayTemp - nightTemp) * sun;
  return Math.round(blended * 10) / 10;
}

/**
 * Pure simulation step for EVA suit oxygen, battery power, thermal regulation, and health.
 */
export function stepSuitSimulation(prev: SuitVitals, ctx: SuitStepContext): SuitVitals {
  const dt = clamp(ctx.dtSec, 0, 0.25);
  const sunlight = clamp(ctx.sunlightFactor ?? 1.0, 0, 1);
  const inSupplyZone = ctx.distanceToLander <= LANDER_SUPPLY_RADIUS || Boolean(ctx.inBaseSupply);
  const inRover = Boolean(ctx.inRover);
  const ambientTempC = computeLunarAmbientTemp(ctx.craterDelta, sunlight);

  if (prev.incapacitated) {
    return { ...prev, inSupplyZone, ambientTempC };
  }

  // 1. Oxygen: steady EVA consumption outside (75% reduced inside Rover), fast recharge at Lander/Habitat
  let oxygen = prev.oxygen;
  if (inSupplyZone) {
    oxygen = clamp(oxygen + 22 * dt, 0, 100);
  } else {
    const baseO2 = inRover ? 0.11 : 0.42;
    const o2Drain = baseO2 + (ctx.isSprinting && !inRover ? 0.28 : 0) + (ctx.isMining ? 0.14 : 0);
    oxygen = clamp(oxygen - o2Drain * dt, 0, 100);
  }

  // 2. Power: life-support thermal loop + helmet lamp + mining laser vs Lander/solar/Rover recharge
  let power = prev.power;
  const thermalLoad = Math.abs(ambientTempC - 21) / 140;
  if (inSupplyZone) {
    const netRecharge = 24 - (ctx.isMining ? 1.5 : 0);
    power = clamp(power + netRecharge * dt, 0, 100);
  } else if (inRover) {
    // Rover dock gently tops up EVA suit battery & shields thermal load
    power = clamp(power + 2.5 * dt, 0, 100);
  } else {
    const baseDrain = 0.18 + thermalLoad * 0.24;
    const lampDrain = ctx.lampOn ? 0.28 : 0;
    const miningDrain = ctx.isMining ? 1.65 : 0;
    const solarTrickle = ambientTempC > 25 ? 0.24 * sunlight : 0;
    power = clamp(power + (solarTrickle - baseDrain - lampDrain - miningDrain) * dt, 0, 100);
  }

  // 3. Internal Suit Temperature: active thermal regulation to 21 °C while powered, in Rover, or at Base
  let suitTempC = prev.suitTempC;
  const targetTemp = inSupplyZone || inRover || power > 0.5 ? 21.0 : ambientTempC;
  const thermalRate = inSupplyZone || inRover ? 2.4 : power > 0.5 ? 0.85 : 0.08;
  suitTempC += (targetTemp - suitTempC) * Math.min(1, thermalRate * dt);
  suitTempC = Math.round(suitTempC * 10) / 10;

  // 4. Health / Suit Integrity
  let health = prev.health;
  const hypoxic = oxygen <= 0.1;
  const thermalStress = suitTempC < 4 || suitTempC > 40;

  if (hypoxic) {
    health = clamp(health - 6.5 * dt, 0, 100);
  }
  if (thermalStress) {
    health = clamp(health - 3.5 * dt, 0, 100);
  }
  if (inSupplyZone && oxygen > 40 && power > 20 && !thermalStress) {
    health = clamp(health + 8.0 * dt, 0, 100);
  }

  return {
    oxygen: Math.round(oxygen * 100) / 100,
    power: Math.round(power * 100) / 100,
    suitTempC,
    ambientTempC,
    health: Math.round(health * 100) / 100,
    inSupplyZone,
    incapacitated: health <= 0,
  };
}
