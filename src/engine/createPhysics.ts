import HavokPhysics from '@babylonjs/havok';
import havokWasmUrl from '@babylonjs/havok/lib/esm/HavokPhysics.wasm?url';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { HavokPlugin } from '@babylonjs/core/Physics/v2/Plugins/havokPlugin';
import type { Scene } from '@babylonjs/core/scene';
import '@babylonjs/core/Physics/joinedPhysicsEngineComponent';
import '@babylonjs/core/Physics/v2/physicsEngineComponent';

/** Surface gravitational acceleration on the Moon in m/s² (~1/6 g). */
export const LUNAR_GRAVITY = 1.62;

export interface LunarPhysicsResult {
  plugin: HavokPlugin;
  gravity: number;
}

/**
 * Loads Havok Physics WASM from the locally bundled, content-hashed PWA asset (Zero-CDN)
 * and enables Babylon.js Physics V2 with lunar surface gravity.
 */
export async function enableLunarPhysics(scene: Scene): Promise<LunarPhysicsResult> {
  const havokInstance = await HavokPhysics({
    locateFile: () => havokWasmUrl,
  });

  const plugin = new HavokPlugin(true, havokInstance);
  const enabled = scene.enablePhysics(new Vector3(0, -LUNAR_GRAVITY, 0), plugin);

  if (!enabled) {
    throw new Error('[MoonSurvival] Failed to enable Havok Physics V2 on Babylon.js scene.');
  }

  return {
    plugin,
    gravity: LUNAR_GRAVITY,
  };
}
