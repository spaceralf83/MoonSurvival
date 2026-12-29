export type QualityLevel = 'low' | 'medium' | 'high';

export interface QualityPreset {
  id: QualityLevel;
  label: string;
  description: string;
  /** Upper cap on effective device pixel ratio to avoid GPU overload on 3x mobile displays. */
  maxDpr: number;
  /** Shadow map resolution (pixels). */
  shadowMapSize: number;
  /** Use CascadedShadowGenerator (Desktop) vs single ShadowGenerator (Mobile). */
  useCascadedShadows: boolean;
  /** Number of CSM cascades when useCascadedShadows is enabled. */
  shadowCascades: number;
  /** Whether procedural basalt rock ThinInstances cast shadows. */
  castRockShadows: boolean;
  /** Number of procedural basalt rock ThinInstances in the viewport test zone. */
  rockInstances: number;
  /** Target terrain chunk radius for upcoming Phase 1 heightmap streaming. */
  chunkRadius: number;
  /** Enable screen-space anti-aliasing where supported. */
  antialias: boolean;
}

export const QUALITY_PRESETS: Record<QualityLevel, QualityPreset> = {
  low: {
    id: 'low',
    label: 'Niedrig',
    description: 'Mobil-Sparmodus (1× Auflösung, kompakte Schatten, max. Akku)',
    maxDpr: 1.0,
    shadowMapSize: 512,
    useCascadedShadows: false,
    shadowCascades: 1,
    castRockShadows: false,
    rockInstances: 160,
    chunkRadius: 3,
    antialias: false,
  },
  medium: {
    id: 'medium',
    label: 'Mittel',
    description: 'Mobil & Tablet (bis 1,5× Auflösung, ausgewogene Schatten)',
    maxDpr: 1.5,
    shadowMapSize: 1024,
    useCascadedShadows: false,
    shadowCascades: 1,
    castRockShadows: false,
    rockInstances: 400,
    chunkRadius: 5,
    antialias: true,
  },
  high: {
    id: 'high',
    label: 'Hoch',
    description: 'Desktop Semi-Realistisch (bis 2× Auflösung, 2-Kaskaden-Schatten)',
    maxDpr: 2.0,
    shadowMapSize: 1024,
    useCascadedShadows: true,
    shadowCascades: 2,
    castRockShadows: true,
    rockInstances: 750,
    chunkRadius: 8,
    antialias: true,
  },
};

export interface DeviceHints {
  isCoarsePointer: boolean;
  hardwareConcurrency: number;
  viewportWidth: number;
  devicePixelRatio: number;
}

const SOFTWARE_RENDERER_PATTERN = /swiftshader|llvmpipe|softpipe|software|basic render driver|mesa offscreen/i;

/**
 * Returns true if the GPU renderer string indicates CPU software rasterization.
 */
export function isSoftwareRenderer(rendererInfo: string): boolean {
  return SOFTWARE_RENDERER_PATTERN.test(rendererInfo);
}

/**
 * Computes Babylon.js hardwareScalingLevel (= 1 / effectiveDpr) for a given DPR cap.
 */
export function computeHardwareScalingLevel(devicePixelRatio: number, maxDpr: number): number {
  const safeDpr = Number.isFinite(devicePixelRatio) && devicePixelRatio > 0 ? devicePixelRatio : 1;
  const safeCap = Number.isFinite(maxDpr) && maxDpr > 0 ? maxDpr : 1;
  const effectiveDpr = Math.min(safeDpr, safeCap);
  return 1 / effectiveDpr;
}

/**
 * Chooses a sensible initial quality preset across Desktop, Tablet, and Smartphone.
 */
export function detectDefaultQualityPreset(hints?: Partial<DeviceHints>): QualityLevel {
  const isCoarsePointer =
    hints?.isCoarsePointer ??
    (typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(pointer: coarse)').matches
      : false);

  const hardwareConcurrency =
    hints?.hardwareConcurrency ??
    (typeof navigator !== 'undefined' && typeof navigator.hardwareConcurrency === 'number'
      ? navigator.hardwareConcurrency
      : 4);

  const viewportWidth =
    hints?.viewportWidth ?? (typeof window !== 'undefined' ? window.innerWidth : 1280);

  if (isCoarsePointer || viewportWidth < 768) {
    return hardwareConcurrency <= 4 ? 'low' : 'medium';
  }

  if (hardwareConcurrency <= 2) {
    return 'medium';
  }

  return 'high';
}
