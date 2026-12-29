import { describe, expect, it } from 'vitest';
import {
  computeHardwareScalingLevel,
  detectDefaultQualityPreset,
  isSoftwareRenderer,
  QUALITY_PRESETS,
} from '../src/config/qualityPresets';

describe('qualityPresets (Desktop & Mobile)', () => {
  it('caps high-DPR mobile screens to avoid excessive fragment shader load', () => {
    // 3x mobile display on low preset (maxDpr 1.0) -> hardwareScalingLevel = 1.0
    expect(computeHardwareScalingLevel(3, QUALITY_PRESETS.low.maxDpr)).toBeCloseTo(1.0);
    // 3x mobile display on medium preset (maxDpr 1.5) -> hardwareScalingLevel = 1 / 1.5
    expect(computeHardwareScalingLevel(3, QUALITY_PRESETS.medium.maxDpr)).toBeCloseTo(1 / 1.5);
    // 2x desktop display on high preset (maxDpr 2.0) -> hardwareScalingLevel = 0.5
    expect(computeHardwareScalingLevel(2, QUALITY_PRESETS.high.maxDpr)).toBeCloseTo(0.5);
    // 1x desktop display on high preset -> stays at 1.0 (never supersamples above native)
    expect(computeHardwareScalingLevel(1, QUALITY_PRESETS.high.maxDpr)).toBeCloseTo(1.0);
  });

  it('auto-selects appropriate preset by device hints', () => {
    expect(
      detectDefaultQualityPreset({
        isCoarsePointer: false,
        hardwareConcurrency: 8,
        viewportWidth: 1920,
      }),
    ).toBe('high');

    expect(
      detectDefaultQualityPreset({
        isCoarsePointer: true,
        hardwareConcurrency: 8,
        viewportWidth: 844,
      }),
    ).toBe('medium');

    expect(
      detectDefaultQualityPreset({
        isCoarsePointer: true,
        hardwareConcurrency: 4,
        viewportWidth: 390,
      }),
    ).toBe('low');
  });

  it('detects CPU software rasterizers reliably', () => {
    expect(isSoftwareRenderer('ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)))')).toBe(true);
    expect(isSoftwareRenderer('llvmpipe (LLVM 15.0.7, 256 bits)')).toBe(true);
    expect(isSoftwareRenderer('ANGLE (Apple, ANGLE Metal Renderer: Apple M3 Pro)')).toBe(false);
    expect(isSoftwareRenderer('ANGLE (NVIDIA, NVIDIA GeForce RTX 4070)')).toBe(false);
  });
});
