import type { Scene } from '@babylonjs/core/scene';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface LunarMaterialSet {
  regolithMaterial: PBRMaterial;
  rockMaterial: PBRMaterial;
  dispose: () => void;
}

/**
 * Generates shared, 100% offline procedural PBR materials for lunar regolith terrain
 * (tileable micro-crater albedo + tangent-space normal map) and basalt boulders.
 */
export function createLunarMaterials(scene: Scene): LunarMaterialSet {
  const size = 512;
  const albedo = new DynamicTexture('lunarRegolithAlbedo', size, scene, true);
  const normalMap = new DynamicTexture('lunarRegolithNormal', size, scene, true);

  const aCtx = albedo.getContext() as unknown as CanvasRenderingContext2D;
  const nCtx = normalMap.getContext() as unknown as CanvasRenderingContext2D;

  const aImg = aCtx.createImageData(size, size);
  const nImg = nCtx.createImageData(size, size);
  const rng = mulberry32(421969);

  // Base fine regolith grain
  const heights = new Float32Array(size * size);
  for (let i = 0; i < heights.length; i++) {
    heights[i] = 0.5 + (rng() - 0.5) * 0.2;
  }

  // Stamp seamless tileable micro-craters and pebbles
  for (let k = 0; k < 170; k++) {
    const cx = rng() * size;
    const cy = rng() * size;
    const r = 2.5 + rng() * 14;
    const depth = 0.12 + rng() * 0.2;
    const rCeil = Math.ceil(r * 1.3);

    for (let dy = -rCeil; dy <= rCeil; dy++) {
      for (let dx = -rCeil; dx <= rCeil; dx++) {
        const px = (((Math.floor(cx) + dx) % size) + size) % size;
        const py = (((Math.floor(cy) + dy) % size) + size) % size;
        const d = Math.hypot(dx, dy) / r;
        if (d < 1.25) {
          const idx = py * size + px;
          if (d < 1.0) {
            heights[idx] -= depth * (1 - d * d);
          } else {
            const rim = Math.exp(-Math.pow((d - 1.0) / 0.15, 2));
            heights[idx] += depth * 0.28 * rim;
          }
        }
      }
    }
  }

  const normalStrength = 3.0;
  for (let y = 0; y < size; y++) {
    const yUp = (y - 1 + size) % size;
    const yDown = (y + 1) % size;
    for (let x = 0; x < size; x++) {
      const xLeft = (x - 1 + size) % size;
      const xRight = (x + 1) % size;
      const i = y * size + x;
      const h = Math.max(0, Math.min(1, heights[i]));

      // Dusty lunar regolith grey (vertex colors modulate slopes, highlands & crater floors)
      const lum = Math.round(122 + h * 86);
      const off = i * 4;
      aImg.data[off] = lum;
      aImg.data[off + 1] = Math.min(255, lum + 2);
      aImg.data[off + 2] = Math.min(255, lum + 6);
      aImg.data[off + 3] = 255;

      // Tangent-space normal map (flat = 128, 128, 255)
      const dx = (heights[y * size + xRight] - heights[y * size + xLeft]) * normalStrength;
      const dy = (heights[yDown * size + x] - heights[yUp * size + x]) * normalStrength;
      const invLen = 1 / Math.hypot(-dx, -dy, 1);
      const nx = -dx * invLen;
      const ny = -dy * invLen;
      const nz = invLen;

      nImg.data[off] = Math.round((nx * 0.5 + 0.5) * 255);
      nImg.data[off + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      nImg.data[off + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      nImg.data[off + 3] = 255;
    }
  }

  aCtx.putImageData(aImg, 0, 0);
  nCtx.putImageData(nImg, 0, 0);
  albedo.wrapU = Texture.WRAP_ADDRESSMODE;
  albedo.wrapV = Texture.WRAP_ADDRESSMODE;
  normalMap.wrapU = Texture.WRAP_ADDRESSMODE;
  normalMap.wrapV = Texture.WRAP_ADDRESSMODE;
  albedo.update(true);
  normalMap.update(true);

  const regolithMaterial = new PBRMaterial('lunarRegolithPbr', scene);
  regolithMaterial.albedoTexture = albedo;
  regolithMaterial.bumpTexture = normalMap;
  regolithMaterial.bumpTexture.level = 0.85;
  regolithMaterial.metallic = 0.02;
  regolithMaterial.roughness = 0.94;
  regolithMaterial.specularIntensity = 0.25;

  const rockMaterial = new PBRMaterial('lunarBasaltRockPbr', scene);
  rockMaterial.albedoColor = new Color3(0.38, 0.4, 0.44);
  rockMaterial.bumpTexture = normalMap;
  rockMaterial.bumpTexture.level = 0.55;
  rockMaterial.metallic = 0.06;
  rockMaterial.roughness = 0.9;

  return {
    regolithMaterial,
    rockMaterial,
    dispose: () => {
      albedo.dispose();
      normalMap.dispose();
      regolithMaterial.dispose();
      rockMaterial.dispose();
    },
  };
}
