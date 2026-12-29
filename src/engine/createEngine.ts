import type { AbstractEngine } from '@babylonjs/core/Engines/abstractEngine';
import { Engine } from '@babylonjs/core/Engines/engine';
import { WebGPUEngine } from '@babylonjs/core/Engines/webgpuEngine';
import {
  computeHardwareScalingLevel,
  isSoftwareRenderer,
  QUALITY_PRESETS,
  type QualityLevel,
} from '../config/qualityPresets';

export type RenderBackend = 'webgpu' | 'webgl2';

export interface EngineInitResult {
  engine: AbstractEngine;
  backend: RenderBackend;
  rendererInfo: string;
  effectiveQuality: QualityLevel;
}

/**
 * Creates a Babylon.js engine preferring WebGPU where fully supported,
 * with a seamless fallback to WebGL2 for broad Desktop & Mobile compatibility.
 * Automatically steps down initial quality to 'low' on CPU software rasterizers.
 */
export async function createLunarEngine(
  canvas: HTMLCanvasElement,
  initialQuality: QualityLevel,
  hasSavedPreference = false,
): Promise<EngineInitResult> {
  const preset = QUALITY_PRESETS[initialQuality];
  let engine: AbstractEngine | null = null;
  let backend: RenderBackend = 'webgl2';

  const webGpuSupported = await WebGPUEngine.IsSupportedAsync.catch(() => false);
  if (webGpuSupported) {
    try {
      const gpuEngine = new WebGPUEngine(canvas, {
        antialias: preset.antialias,
        adaptToDeviceRatio: true,
        powerPreference: 'high-performance',
      });
      await gpuEngine.initAsync();
      engine = gpuEngine;
      backend = 'webgpu';
    } catch (err) {
      console.warn('[MoonSurvival] WebGPU init failed, falling back to WebGL2:', err);
      engine = null;
    }
  }

  if (!engine) {
    engine = new Engine(
      canvas,
      preset.antialias,
      {
        preserveDrawingBuffer: false,
        stencil: true,
        powerPreference: 'high-performance',
        antialias: preset.antialias,
        disableWebGL2Support: false,
      },
      true,
    );
    backend = 'webgl2';
  }

  const rendererInfo =
    engine instanceof Engine
      ? engine.getInfo().renderer || engine.description || 'WebGL2 Renderer'
      : engine.description || 'WebGPU Adapter';

  const softwareGpu = isSoftwareRenderer(rendererInfo);
  if (softwareGpu && engine instanceof Engine) {
    engine.disableUniformBuffers = true;
    engine.disableVertexArrayObjects = true;
    engine.getCaps().vertexArrayObject = false;
  }

  const effectiveQuality: QualityLevel =
    !hasSavedPreference && softwareGpu ? 'low' : initialQuality;

  applyQualityScaling(engine, effectiveQuality);

  return { engine, backend, rendererInfo, effectiveQuality };
}

/**
 * Applies the hardware scaling level for the selected quality preset.
 */
export function applyQualityScaling(engine: AbstractEngine, quality: QualityLevel): void {
  const preset = QUALITY_PRESETS[quality];
  const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
  const scaling = computeHardwareScalingLevel(dpr, preset.maxDpr);
  engine.setHardwareScalingLevel(scaling);
  engine.resize();
}
