export interface SuitVitals {
  /** Legacy field kept at 100 for save compatibility; Optimus robot does not consume oxygen. */
  oxygen: number;
  /** Optimus internal battery charge in percent [0..100]. Core survival metric! */
  power: number;
  /** Instantaneous net power rate in %/s (< 0 draining, > 0 charging) for HUD telemetry. */
  powerRatePerSec: number;
  /** Internal chassis/actuator temperature in °C (ideal ~24 °C). */
  suitTempC: number;
  /** External lunar surface ambient temperature in °C (approx -165 °C in craters/night to +98 °C in sun). */
  ambientTempC: number;
  /** Chassis & system integrity in percent [0..100]. */
  health: number;
  /** True while standing inside the Starship Charging Apron or a powered Charging Dock / Base node. */
  inSupplyZone: boolean;
  /** True when battery depletion / extreme thermal damage triggered emergency shutdown. */
  incapacitated: boolean;
}

export interface SuitStepContext {
  dtSec: number;
  /** Distance in meters to the landed SpaceX Starship at (0, 0). */
  distanceToLander: number;
  /** Crater depression factor (< -0.4 indicates cold shadowed crater floor). */
  craterDelta: number;
  /** Whether the visor LED spotlight is active. */
  lampOn: boolean;
  /** Whether the mechanical rotary core drill is boring this frame. */
  isMining: boolean;
  /** Whether the robot is sprinting. */
  isSprinting: boolean;
  /** Current horizontal movement speed in m/s (more movement = proportionally higher energy consumption). */
  moveSpeed?: number;
  /** True while airborne or firing 1/6 g stabilizer thrusters. */
  jetpackActive?: boolean;
  /** True when inside the charging radius of a powered Charging Dock / Battery / Base node. */
  inBaseSupply?: boolean;
  /** Solar irradiance factor in [0, 1] from lunar day/night cycle (1 = full day, 0 = lunar night). */
  sunlightFactor?: number;
  /** True while driving inside the Lunar Exploration Rover (charges robot via vehicle bus). */
  inRover?: boolean;
}

import { STARSHIP_SUPPLY_RADIUS } from '../world/StarshipBase';

export const LANDER_SUPPLY_RADIUS = STARSHIP_SUPPLY_RADIUS;

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function createInitialSuitVitals(): SuitVitals {
  return {
    oxygen: 100,
    power: 100,
    powerRatePerSec: 0,
    suitTempC: 24.0,
    ambientTempC: 72.0,
    health: 100,
    inSupplyZone: true,
    incapacitated: false,
  };
}

/**
 * Computes realistic-feeling lunar surface ambient temperature based on crater depth
 * and solar irradiance: sunlit plains reach ~+95 °C during lunar day, deep shadowed
 * craters drop below -125 °C, and full lunar night plunges the whole surface below -155 °C.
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
 * Pure simulation step for the Tesla Optimus robot:
 * - Oxygen plays NO survival role (robot does not breathe).
 * - Battery energy is critical: standing idle uses minimal standby power, whereas
 *   walking, sprinting, jumping/thrusters, and mechanical drilling draw proportionally more power.
 * - Extreme lunar night / crater cold increases chassis thermal heater draw.
 */
export function stepSuitSimulation(prev: SuitVitals, ctx: SuitStepContext): SuitVitals {
  const dt = clamp(ctx.dtSec, 0, 0.25);
  const sunlight = clamp(ctx.sunlightFactor ?? 1.0, 0, 1);
  const inSupplyZone = ctx.distanceToLander <= LANDER_SUPPLY_RADIUS || Boolean(ctx.inBaseSupply);
  const inRover = Boolean(ctx.inRover);
  const ambientTempC = computeLunarAmbientTemp(ctx.craterDelta, sunlight);

  if (prev.incapacitated) {
    return { ...prev, oxygen: 100, powerRatePerSec: 0, inSupplyZone, ambientTempC };
  }

  // 1. Oxygen: Optimus is a humanoid robot — O2 is never consumed for player survival.
  const oxygen = 100;

  // 2. Energy / Battery: strongly coupled to movement speed, sprinting, thrusters & rotary drill!
  let power = prev.power;
  const thermalLoad = Math.abs(ambientTempC - 24) / 145;
  const speed = Math.max(0, ctx.moveSpeed ?? (ctx.isSprinting ? 6.5 : 0));

  let powerRatePerSec = 0;
  if (inSupplyZone) {
    powerRatePerSec = 26.0 - (ctx.isMining ? 2.0 : 0);
    power = clamp(power + powerRatePerSec * dt, 0, 100);
  } else if (inRover) {
    // Rover power bus recharges the Optimus robot while seated & shields chassis temperature
    powerRatePerSec = 3.5;
    power = clamp(power + powerRatePerSec * dt, 0, 100);
  } else {
    const standbyDrain = 0.14 + thermalLoad * 0.28;
    // Proportional actuator energy cost: walking drains moderately, sprinting drains rapidly
    const movementDrain = speed * (ctx.isSprinting ? 0.38 : 0.24) + (ctx.isSprinting ? 0.55 : 0);
    const thrusterDrain = ctx.jetpackActive ? 3.2 : 0;
    const lampDrain = ctx.lampOn ? 0.22 : 0;
    const drillDrain = ctx.isMining ? 2.35 : 0;

    powerRatePerSec = -(standbyDrain + movementDrain + thrusterDrain + lampDrain + drillDrain);
    power = clamp(power + powerRatePerSec * dt, 0, 100);
  }

  // 3. Internal Chassis Temperature: active thermal loop holds ~24 °C while powered or docked
  let suitTempC = prev.suitTempC;
  const targetTemp = inSupplyZone || inRover || power > 0.5 ? 24.0 : ambientTempC;
  const thermalRate = inSupplyZone || inRover ? 2.4 : power > 0.5 ? 0.9 : 0.1;
  suitTempC += (targetTemp - suitTempC) * Math.min(1, thermalRate * dt);
  suitTempC = Math.round(suitTempC * 10) / 10;

  // 4. Chassis / System Integrity: depletes when battery hits 0% (deep discharge shutdown) or severe thermal shock
  let health = prev.health;
  const batteryEmpty = power <= 0.05;
  const thermalStress = suitTempC < -18 || suitTempC > 62;

  if (batteryEmpty) {
    health = clamp(health - 9.5 * dt, 0, 100);
  }
  if (thermalStress) {
    health = clamp(health - 4.0 * dt, 0, 100);
  }
  if (inSupplyZone && power > 15 && !thermalStress) {
    health = clamp(health + 10.0 * dt, 0, 100);
  }

  return {
    oxygen,
    power: Math.round(power * 100) / 100,
    powerRatePerSec: Math.round(powerRatePerSec * 100) / 100,
    suitTempC,
    ambientTempC,
    health: Math.round(health * 100) / 100,
    inSupplyZone,
    incapacitated: health <= 0,
  };
}
