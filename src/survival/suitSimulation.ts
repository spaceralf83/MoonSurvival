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
 * (sunlit highlands/plains are hot ~+88 °C; deep shadowed crater bowls plunge down to -125 °C).
 */
export function computeLunarAmbientTemp(craterDelta: number): number {
  if (craterDelta < -0.35) {
    // Transition smoothly into freezing shadowed crater floor
    const shadowT = clamp((-craterDelta - 0.35) / 2.2, 0, 1);
    return Math.round((78 - shadowT * 205) * 10) / 10;
  }
  const sunlit = 78 + clamp(craterDelta, 0, 1.5) * 14;
  return Math.round(sunlit * 10) / 10;
}

/**
 * Pure simulation step for EVA suit oxygen, battery power, thermal regulation, and health.
 */
export function stepSuitSimulation(prev: SuitVitals, ctx: SuitStepContext): SuitVitals {
  const dt = clamp(ctx.dtSec, 0, 0.25);
  const inSupplyZone = ctx.distanceToLander <= LANDER_SUPPLY_RADIUS || Boolean(ctx.inBaseSupply);
  const ambientTempC = computeLunarAmbientTemp(ctx.craterDelta);

  if (prev.incapacitated) {
    return { ...prev, inSupplyZone, ambientTempC };
  }

  // 1. Oxygen: steady EVA consumption outside, fast recharge on the Lander Supply Pad
  let oxygen = prev.oxygen;
  if (inSupplyZone) {
    oxygen = clamp(oxygen + 22 * dt, 0, 100);
  } else {
    const o2Drain = 0.42 + (ctx.isSprinting ? 0.28 : 0) + (ctx.isMining ? 0.14 : 0);
    oxygen = clamp(oxygen - o2Drain * dt, 0, 100);
  }

  // 2. Power: life-support thermal loop + helmet lamp + mining laser vs Lander/solar recharge
  let power = prev.power;
  const thermalLoad = Math.abs(ambientTempC - 21) / 140; // Higher thermal load in freezing craters
  if (inSupplyZone) {
    const netRecharge = 24 - (ctx.isMining ? 1.5 : 0);
    power = clamp(power + netRecharge * dt, 0, 100);
  } else {
    const baseDrain = 0.18 + thermalLoad * 0.22;
    const lampDrain = ctx.lampOn ? 0.28 : 0;
    const miningDrain = ctx.isMining ? 1.65 : 0;
    // Small passive EVA shoulder solar trickle when on sunlit surface (outside deep cold craters)
    const solarTrickle = ambientTempC > 25 ? 0.24 : 0;
    power = clamp(power + (solarTrickle - baseDrain - lampDrain - miningDrain) * dt, 0, 100);
  }

  // 3. Internal Suit Temperature: active thermal regulation to 21 °C while power > 0 or on Lander
  let suitTempC = prev.suitTempC;
  const targetTemp = inSupplyZone || power > 0.5 ? 21.0 : ambientTempC;
  const thermalRate = inSupplyZone ? 2.4 : power > 0.5 ? 0.85 : 0.08;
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
