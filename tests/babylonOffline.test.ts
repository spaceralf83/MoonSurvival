import { describe, expect, it } from 'vitest';
import { KhronosTextureContainer2 } from '@babylonjs/core/Misc/khronosTextureContainer2';
import { configureBabylonOffline, getOfflineDecoderPaths, normalizeBaseUrl } from '../src/config/babylonOffline';

describe('babylonOffline (Zero-CDN)', () => {
  it('normalizes base URLs consistently', () => {
    expect(normalizeBaseUrl('./')).toBe('./');
    expect(normalizeBaseUrl('.')).toBe('./');
    expect(normalizeBaseUrl('/')).toBe('/');
    expect(normalizeBaseUrl('/moon')).toBe('/moon/');
    expect(normalizeBaseUrl('/moon/')).toBe('/moon/');
  });

  it('builds local paths for all KTX2 transcoders without external CDNs', () => {
    const paths = getOfflineDecoderPaths('./');
    expect(paths.ktx2.wasmUASTCToASTC).toBe('./wasm/ktx2/uastc_astc.wasm');
    expect(paths.ktx2.wasmUASTCToBC7).toBe('./wasm/ktx2/uastc_bc7.wasm');
    expect(paths.ktx2.wasmMSCTranscoder).toBe('./wasm/ktx2/msc_basis_transcoder.wasm');
    expect(paths.ktx2.wasmZSTDDecoder).toBe('./wasm/ktx2/zstddec.wasm');

    const allUrls = Object.values(paths.ktx2);
    for (const url of allUrls) {
      expect(url).not.toMatch(/^https?:\/\//i);
    }
  });

  it('overrides Babylon.js KhronosTextureContainer2 CDN defaults', () => {
    configureBabylonOffline('/');
    expect(KhronosTextureContainer2.URLConfig.jsDecoderModule).toBe('');
    expect(KhronosTextureContainer2.URLConfig.wasmUASTCToASTC).toBe('/wasm/ktx2/uastc_astc.wasm');
    expect(KhronosTextureContainer2.URLConfig.wasmMSCTranscoder).toBe('/wasm/ktx2/msc_basis_transcoder.wasm');
  });
});
