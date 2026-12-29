import { render } from 'preact';
import './index.css';

import { configureBabylonOffline } from './config/babylonOffline';
import { applyQualityScaling, createLunarEngine } from './engine/createEngine';
import { createMoonScene, type MoonSceneController } from './engine/MoonScene';
import { initPwaLifecycle } from './pwa/registerPwa';
import { gameStore } from './state/gameStore';
import { App } from './ui/App';

// 1. Configure Zero-CDN local decoder & WASM URLs before any Babylon.js call
configureBabylonOffline();

// 2. Register PWA Service Worker, offline/update hooks, storage status & wake lock
initPwaLifecycle();

let sceneController: MoonSceneController | null = null;

function handleDropCrate() {
  sceneController?.dropSupplyCrate();
}

async function handleToggleInspector() {
  if (!sceneController) return;
  const open = await sceneController.toggleInspector();
  gameStore.getState().setInspectorOpen(open);
}

// 3. Mount Preact HUD overlay immediately so boot progress is visible
const hudRoot = document.getElementById('hud-root');
if (hudRoot) {
  render(<App onDropCrate={handleDropCrate} onToggleInspector={handleToggleInspector} />, hudRoot);
}

// 4. Boot Babylon.js engine (WebGPU with WebGL2 fallback) + Havok 1/6 g lunar scene
async function bootstrapEngine(): Promise<void> {
  const canvas = document.getElementById('render-canvas');
  if (!(canvas instanceof HTMLCanvasElement)) {
    gameStore.getState().setBootError('Canvas-Element #render-canvas nicht gefunden.');
    return;
  }

  try {
    const initialQuality = gameStore.getState().quality;
    const { engine, backend, rendererInfo, effectiveQuality } = await createLunarEngine(
      canvas,
      initialQuality,
    );
    if (effectiveQuality !== initialQuality) {
      gameStore.setState({ quality: effectiveQuality });
    }
    sceneController = await createMoonScene(engine, canvas, effectiveQuality);

    gameStore.getState().setBootSuccess(backend, rendererInfo);

    // Subscribe to quality changes from Settings UI
    let lastQuality = effectiveQuality;
    gameStore.subscribe((state) => {
      if (state.quality !== lastQuality) {
        lastQuality = state.quality;
        applyQualityScaling(engine, state.quality);
        sceneController?.applyQuality(state.quality);
      }
    });

    // Responsive resize handling (Desktop window resize & Mobile orientation change)
    const handleResize = () => {
      applyQualityScaling(engine, gameStore.getState().quality);
    };
    window.addEventListener('resize', handleResize);
    window.addEventListener('orientationchange', handleResize);

    // Throttled HUD telemetry bridge (~4 Hz) – keeps Preact decoupled from 60 FPS loop
    let lastTelemetryTs = 0;
    engine.runRenderLoop(() => {
      sceneController?.scene.render();

      const now = performance.now();
      if (now - lastTelemetryTs >= 250 && sceneController) {
        lastTelemetryTs = now;
        const stats = sceneController.getStats();
        gameStore.getState().setTelemetry(stats.fps, stats.drawCalls, stats.activeBodies, stats.gravity);
      }
    });
  } catch (error) {
    console.error('[MoonSurvival] Engine bootstrap failed:', error);
    const message = error instanceof Error ? error.message : String(error);
    gameStore.getState().setBootError(message);
  }
}

void bootstrapEngine();
