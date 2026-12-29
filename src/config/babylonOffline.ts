import { KhronosTextureContainer2 } from '@babylonjs/core/Misc/khronosTextureContainer2';
import { MeshoptCompression } from '@babylonjs/core/Meshes/Compression/meshoptCompression';

export interface OfflineDecoderPaths {
  ktx2: {
    wasmUASTCToASTC: string;
    wasmUASTCToBC7: string;
    wasmUASTCToRGBA_UNORM: string;
    wasmUASTCToRGBA_SRGB: string;
    wasmUASTCToR8_UNORM: string;
    wasmUASTCToRG8_UNORM: string;
    jsMSCTranscoder: string;
    wasmMSCTranscoder: string;
    wasmZSTDDecoder: string;
  };
}

/**
 * Normalizes a base URL so it always ends with a single forward slash.
 */
export function normalizeBaseUrl(baseUrl?: string): string {
  const raw = baseUrl ?? (typeof import.meta !== 'undefined' ? import.meta.env?.BASE_URL : undefined) ?? './';
  if (!raw || raw === '.') return './';
  return raw.endsWith('/') ? raw : `${raw}/`;
}

/**
 * Builds local, Zero-CDN paths for all KTX2/Basis/ZSTD decoder binaries precached by the PWA.
 */
export function getOfflineDecoderPaths(baseUrl?: string): OfflineDecoderPaths {
  const base = normalizeBaseUrl(baseUrl);
  const ktx2Base = `${base}wasm/ktx2/`;

  return {
    ktx2: {
      wasmUASTCToASTC: `${ktx2Base}uastc_astc.wasm`,
      wasmUASTCToBC7: `${ktx2Base}uastc_bc7.wasm`,
      wasmUASTCToRGBA_UNORM: `${ktx2Base}uastc_rgba8_unorm_v2.wasm`,
      wasmUASTCToRGBA_SRGB: `${ktx2Base}uastc_rgba8_srgb_v2.wasm`,
      wasmUASTCToR8_UNORM: `${ktx2Base}uastc_r8_unorm.wasm`,
      wasmUASTCToRG8_UNORM: `${ktx2Base}uastc_rg8_unorm.wasm`,
      jsMSCTranscoder: `${ktx2Base}msc_basis_transcoder.js`,
      wasmMSCTranscoder: `${ktx2Base}msc_basis_transcoder.wasm`,
      wasmZSTDDecoder: `${ktx2Base}zstddec.wasm`,
    },
  };
}

/**
 * Redirects Babylon.js decoder URLs away from cdn.babylonjs.com to locally bundled PWA assets.
 * Must be called once during app bootstrap before creating scenes or loading compressed assets.
 */
export function configureBabylonOffline(baseUrl?: string): OfflineDecoderPaths {
  const paths = getOfflineDecoderPaths(baseUrl);

  KhronosTextureContainer2.URLConfig = {
    ...KhronosTextureContainer2.URLConfig,
    jsDecoderModule: '',
    wasmUASTCToASTC: paths.ktx2.wasmUASTCToASTC,
    wasmUASTCToBC7: paths.ktx2.wasmUASTCToBC7,
    wasmUASTCToRGBA_UNORM: paths.ktx2.wasmUASTCToRGBA_UNORM,
    wasmUASTCToRGBA_SRGB: paths.ktx2.wasmUASTCToRGBA_SRGB,
    wasmUASTCToR8_UNORM: paths.ktx2.wasmUASTCToR8_UNORM,
    wasmUASTCToRG8_UNORM: paths.ktx2.wasmUASTCToRG8_UNORM,
    jsMSCTranscoder: paths.ktx2.jsMSCTranscoder,
    wasmMSCTranscoder: paths.ktx2.wasmMSCTranscoder,
    wasmZSTDDecoder: paths.ktx2.wasmZSTDDecoder,
  };

  // Prevent accidental fallback CDN fetches for Meshopt until local decoder is added in Phase 2/3
  MeshoptCompression.Configuration = {
    decoder: {
      url: '',
    },
  };

  return paths;
}
