import { render } from 'preact';
import './index.css';

import type { ModuleKind, TechTier } from './building/baseCatalog';
import { configureBabylonOffline } from './config/babylonOffline';
import { applyQualityScaling, createLunarEngine } from './engine/createEngine';
import { createMoonScene, type MoonSceneController } from './engine/MoonScene';
import {
  clearSavedGame,
  decodeMoonSave,
  downloadMoonSaveFile,
  loadGameFromIndexedDb,
  saveGameToIndexedDb,
} from './persistence/saveManager';
import { initPwaLifecycle, refreshStorageStatus } from './pwa/registerPwa';
import { gameStore } from './state/gameStore';
import type { FieldRecipe } from './survival/inventory';
import { App } from './ui/App';

// 1. Configure Zero-CDN local decoder & WASM URLs before any Babylon.js call
configureBabylonOffline();

// 2. Register PWA Service Worker, offline/update hooks, storage status & wake lock
initPwaLifecycle();

let sceneController: MoonSceneController | null = null;
let noticeTimer: number | null = null;

function showNotice(message: string) {
  gameStore.getState().setNotice(message);
  if (noticeTimer !== null) {
    window.clearTimeout(noticeTimer);
  }
  noticeTimer = window.setTimeout(() => {
    gameStore.getState().setNotice(null);
    noticeTimer = null;
  }, 3200);
}

function syncTelemetryNow() {
  if (!sceneController) return;
  gameStore.getState().setTelemetry(sceneController.getStats());
}

async function persistSave(silent = false): Promise<void> {
  if (!sceneController) return;
  if (sceneController.getStats().suit.incapacitated) {
    return;
  }
  try {
    const snapshot = sceneController.buildSaveSnapshot();
    await saveGameToIndexedDb(snapshot);
    gameStore.getState().setLastSavedAt(snapshot.savedAt);
    void refreshStorageStatus();
    if (!silent) {
      showNotice('Spielstand lokal gespeichert (IndexedDB).');
    }
  } catch (err) {
    console.warn('[MoonSurvival] Save failed:', err);
    if (!silent) {
      showNotice('Speichern fehlgeschlagen.');
    }
  }
}

function handleDropCrate() {
  sceneController?.dropSupplyCrate();
}

function handleToggleLamp() {
  sceneController?.toggleHelmetLamp();
}

function handleToggleRover() {
  if (sceneController?.toggleRover()) {
    syncTelemetryNow();
  }
}

function handleToggleRoverHeadlights() {
  sceneController?.toggleRoverHeadlights();
  syncTelemetryNow();
}

function handleAdvanceLunarTime(phaseDelta: number) {
  sceneController?.advanceLunarTime(phaseDelta);
  syncTelemetryNow();
}

function handleToggleBuildMode() {
  if (!sceneController) return;
  const st = gameStore.getState();
  const next = !(st.buildMode || st.cableMode);
  sceneController.setBuildMode(next);
  syncTelemetryNow();
}

function handleToggleCableMode() {
  if (!sceneController) return;
  const next = !gameStore.getState().cableMode;
  sceneController.setCableMode(next);
  syncTelemetryNow();
}

function handleSelectBuildTier(tier: TechTier) {
  if (!sceneController) return;
  sceneController.selectBuildTier(tier);
  syncTelemetryNow();
}

function handleSelectModuleKind(kind: ModuleKind) {
  if (!sceneController) return;
  sceneController.selectModuleKind(kind);
  syncTelemetryNow();
}

function handleTriggerCableAction() {
  if (sceneController?.triggerCableAction()) {
    syncTelemetryNow();
    void persistSave(true);
  }
}

function handleDisconnectCables() {
  if (sceneController?.disconnectTargetedCables()) {
    syncTelemetryNow();
    void persistSave(true);
  }
}

function handleCancelCable() {
  sceneController?.cancelCableStart();
  syncTelemetryNow();
}

function handleRotateBuild() {
  sceneController?.rotateBuildGhost();
  syncTelemetryNow();
}

function handlePlaceBuild() {
  if (sceneController?.placeCurrentGhost()) {
    syncTelemetryNow();
    void persistSave(true);
  }
}

function handleDismantleBuild() {
  if (sceneController?.dismantleTargetedModule()) {
    syncTelemetryNow();
    void persistSave(true);
  }
}

async function handleToggleInspector() {
  if (!sceneController) return;
  const open = await sceneController.toggleInspector();
  gameStore.getState().setInspectorOpen(open);
}

function handleTouchMove(x: number, z: number, sprint: boolean) {
  sceneController?.input.setTouchMove(x, z, sprint);
}

function handleTouchLook(dxPx: number, dyPx: number) {
  sceneController?.input.addTouchLook(dxPx, dyPx);
}

function handleTouchJumpChange(held: boolean) {
  sceneController?.input.setTouchJump(held);
}

function handleTouchMineChange(held: boolean) {
  sceneController?.input.setTouchMine(held);
}

function handleUseConsumable(item: 'o2_canister' | 'battery_cell') {
  if (sceneController?.useConsumable(item)) {
    syncTelemetryNow();
  }
}

function handleCraftRecipe(recipeId: FieldRecipe['id']) {
  if (sceneController?.craftRecipe(recipeId)) {
    syncTelemetryNow();
  }
}

async function handlePermadeathRestart() {
  if (!sceneController) return;
  await clearSavedGame();
  sceneController.restartAfterPermadeath();
  gameStore.getState().setLastSavedAt(null);
  syncTelemetryNow();
}

function handleSaveNow() {
  void persistSave(false);
}

function handleExportSave() {
  if (!sceneController) return;
  const snapshot = sceneController.buildSaveSnapshot();
  const filename = downloadMoonSaveFile(snapshot);
  showNotice(`Exportiert: ${filename}`);
}

async function handleImportSaveFile(file: File) {
  if (!sceneController) return;
  try {
    const buffer = await file.arrayBuffer();
    const save = decodeMoonSave(new Uint8Array(buffer));
    sceneController.applySaveSnapshot(save);
    await saveGameToIndexedDb(save);
    gameStore.getState().setLastSavedAt(save.savedAt);
    syncTelemetryNow();
    gameStore.getState().setSettingsOpen(false);
    showNotice(`Spielstand geladen (${file.name}).`);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unbekannter Fehler';
    showNotice(`Import fehlgeschlagen: ${msg}`);
  }
}

async function handleResetWorld() {
  if (!sceneController) return;
  await clearSavedGame();
  sceneController.resetWorldState('manual');
  gameStore.getState().setLastSavedAt(null);
  syncTelemetryNow();
  gameStore.getState().setSettingsOpen(false);
}

// 3. Mount Preact HUD overlay immediately so boot progress is visible
const hudRoot = document.getElementById('hud-root');
if (hudRoot) {
  render(
    <App
      onDropCrate={handleDropCrate}
      onToggleLamp={handleToggleLamp}
      onToggleRover={handleToggleRover}
      onToggleRoverHeadlights={handleToggleRoverHeadlights}
      onAdvanceLunarTime={handleAdvanceLunarTime}
      onToggleBuildMode={handleToggleBuildMode}
      onToggleCableMode={handleToggleCableMode}
      onSelectBuildTier={handleSelectBuildTier}
      onSelectModuleKind={handleSelectModuleKind}
      onTriggerCableAction={handleTriggerCableAction}
      onDisconnectCables={handleDisconnectCables}
      onCancelCable={handleCancelCable}
      onRotateBuild={handleRotateBuild}
      onPlaceBuild={handlePlaceBuild}
      onDismantleBuild={handleDismantleBuild}
      onToggleInspector={handleToggleInspector}
      onTouchMove={handleTouchMove}
      onTouchLook={handleTouchLook}
      onTouchJumpChange={handleTouchJumpChange}
      onTouchMineChange={handleTouchMineChange}
      onUseConsumable={handleUseConsumable}
      onCraftRecipe={handleCraftRecipe}
      onPermadeathRestart={() => void handlePermadeathRestart()}
      onSaveNow={handleSaveNow}
      onExportSave={handleExportSave}
      onImportSaveFile={(file) => void handleImportSaveFile(file)}
      onResetWorld={() => void handleResetWorld()}
    />,
    hudRoot,
  );
}

// 4. Boot Babylon.js engine + IndexedDB autosave restore + Phase 4 complete lunar sandbox loop
async function bootstrapEngine(): Promise<void> {
  const canvas = document.getElementById('render-canvas');
  if (!(canvas instanceof HTMLCanvasElement)) {
    gameStore.getState().setBootError('Canvas-Element #render-canvas nicht gefunden.');
    return;
  }

  try {
    const initialQuality = gameStore.getState().quality;
    const [engineResult, rawSavedGame] = await Promise.all([
      createLunarEngine(canvas, initialQuality),
      loadGameFromIndexedDb(),
    ]);

    // Enforce Permadeath on boot: never restore a destroyed unit
    let savedGame = rawSavedGame;
    if (savedGame && savedGame.suit.health <= 0) {
      await clearSavedGame();
      savedGame = null;
    }

    const { engine, backend, rendererInfo, effectiveQuality } = engineResult;
    if (effectiveQuality !== initialQuality) {
      gameStore.setState({ quality: effectiveQuality });
    }

    sceneController = await createMoonScene(engine, canvas, effectiveQuality, savedGame, {
      onPointerLockChange: (locked) => gameStore.getState().setPointerLocked(locked),
      onInventoryToggle: () => {
        const current = gameStore.getState().inventoryOpen;
        gameStore.getState().setInventoryOpen(!current);
      },
      onNotice: (msg) => showNotice(msg),
      onPermadeath: () => {
        void clearSavedGame();
        gameStore.getState().setLastSavedAt(null);
        gameStore.getState().setSettingsOpen(false);
        gameStore.getState().setInventoryOpen(false);
        syncTelemetryNow();
        showNotice('SYSTEMVERLUST — Spielstand gelöscht (Permadeath).');
      },
    });

    const initialState = gameStore.getState();
    sceneController.setLookSensitivity(initialState.lookSensitivity);
    sceneController.setAudioMuted(initialState.audioMuted);
    sceneController.setAudioVolume(initialState.audioVolume);

    if (savedGame) {
      gameStore.getState().setLastSavedAt(savedGame.savedAt);
      showNotice('Gespeicherte Mond-Mission wiederhergestellt.');
    }

    gameStore.getState().setBootSuccess(backend, rendererInfo);
    syncTelemetryNow();

    let lastQuality = effectiveQuality;
    let lastSensitivity = initialState.lookSensitivity;
    let lastAudioMuted = initialState.audioMuted;
    let lastAudioVolume = initialState.audioVolume;
    let lastPaused = initialState.settingsOpen || initialState.inventoryOpen;

    gameStore.subscribe((state) => {
      if (state.quality !== lastQuality) {
        lastQuality = state.quality;
        applyQualityScaling(engine, state.quality);
        sceneController?.applyQuality(state.quality);
      }
      if (state.lookSensitivity !== lastSensitivity) {
        lastSensitivity = state.lookSensitivity;
        sceneController?.setLookSensitivity(state.lookSensitivity);
      }
      if (state.audioMuted !== lastAudioMuted) {
        lastAudioMuted = state.audioMuted;
        sceneController?.setAudioMuted(state.audioMuted);
      }
      if (state.audioVolume !== lastAudioVolume) {
        lastAudioVolume = state.audioVolume;
        sceneController?.setAudioVolume(state.audioVolume);
      }
      const paused = state.settingsOpen || state.inventoryOpen;
      if (paused !== lastPaused) {
        lastPaused = paused;
        sceneController?.setInputEnabled(!paused);
      }
    });

    const handleResize = () => {
      applyQualityScaling(engine, gameStore.getState().quality);
    };
    window.addEventListener('resize', handleResize);
    window.addEventListener('orientationchange', handleResize);

    // Non-blocking periodic IndexedDB autosave every 30 s + on tab hide/close
    window.setInterval(() => {
      void persistSave(true);
    }, 30_000);
    window.addEventListener('pagehide', () => {
      void persistSave(true);
    });
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') {
        void persistSave(true);
      }
    });

    // Throttled HUD telemetry bridge (~5 Hz)
    let lastTelemetryTs = 0;
    engine.runRenderLoop(() => {
      sceneController?.stepAndRender();

      const now = performance.now();
      if (now - lastTelemetryTs >= 200 && sceneController) {
        lastTelemetryTs = now;
        syncTelemetryNow();
      }
    });
  } catch (error) {
    console.error('[MoonSurvival] Engine bootstrap failed:', error);
    const message = error instanceof Error ? error.message : String(error);
    gameStore.getState().setBootError(message);
  }
}

void bootstrapEngine();
