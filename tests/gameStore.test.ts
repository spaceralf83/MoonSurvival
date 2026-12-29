import { describe, expect, it } from 'vitest';
import { createGameStore } from '../src/state/gameStore';
import { LUNAR_GRAVITY } from '../src/engine/createPhysics';
import { createEmptyBaseSimState } from '../src/building/baseSimulation';
import { createDefaultInventory } from '../src/survival/inventory';
import { createInitialSuitVitals } from '../src/survival/suitSimulation';
import { evaluateLunarCycle, INITIAL_LUNAR_CYCLE_PHASE } from '../src/world/lunarCycle';

describe('gameStore', () => {
  it('initializes with lunar gravity and transitions cleanly on boot, robot telemetry, cables, audio, and modals', () => {
    const store = createGameStore('medium', 'desktop');
    expect(store.getState().status).toBe('booting');
    expect(store.getState().gravity).toBe(LUNAR_GRAVITY);
    expect(store.getState().quality).toBe('medium');
    expect(store.getState().touchControlsActive).toBe(false);

    store.getState().setBootSuccess('webgl2', 'Test GPU');
    expect(store.getState().status).toBe('ready');
    expect(store.getState().backend).toBe('webgl2');

    store.getState().setTelemetry({
      fps: 60,
      drawCalls: 18,
      activeBodies: 4,
      gravity: 1.62,
      loadedChunks: 25,
      physicsChunks: 9,
      player: {
        x: 12.4,
        y: 1.2,
        z: -8.5,
        headingDeg: 90,
        speed: 4.0,
        grounded: true,
        jetpackFuel: 88,
        lampOn: true,
      },
      suit: { ...createInitialSuitVitals(), power: 76, powerRatePerSec: -1.2 },
      inventory: { ...createDefaultInventory(), ice: 4, ore: 2 },
      targetNode: null,
      isMining: false,
      inColdCrater: true,
      base: { ...createEmptyBaseSimState(), totalModules: 2, totalCables: 1, anyPowered: true },
      buildMode: true,
      cableMode: true,
      selectedBuildTier: 2,
      selectedModuleKind: 'regolith_refinery',
      buildPreview: null,
      targetedModule: null,
      cableStartNodeId: 'mod_1',
      cableStartNodeName: 'Solarpaneel-Array',
      targetedPowerNode: null,
      cableValidation: null,
      lunarCycle: evaluateLunarCycle(INITIAL_LUNAR_CYCLE_PHASE),
      rover: {
        x: -8.4,
        y: 0.9,
        z: -1.6,
        speedMs: 8.5,
        speedKmh: 31,
        headingDeg: 45,
        battery: 88,
        headlightsOn: true,
        charging: false,
        occupied: true,
      },
      inRover: true,
      nearRover: false,
    });
    expect(store.getState().fps).toBe(60);
    expect(store.getState().suit.power).toBe(76);
    expect(store.getState().inColdCrater).toBe(true);
    expect(store.getState().inventory.ice).toBe(4);
    expect(store.getState().base.totalModules).toBe(2);
    expect(store.getState().base.totalCables).toBe(1);
    expect(store.getState().buildMode).toBe(true);
    expect(store.getState().cableMode).toBe(true);
    expect(store.getState().selectedBuildTier).toBe(2);
    expect(store.getState().inRover).toBe(true);
    expect(store.getState().rover.speedKmh).toBe(31);

    store.getState().setAudioMuted(true);
    expect(store.getState().audioMuted).toBe(true);
    store.getState().setAudioVolume(0.4);
    expect(store.getState().audioVolume).toBe(0.4);

    // Opening inventory closes settings and vice versa
    store.getState().setSettingsOpen(true);
    expect(store.getState().settingsOpen).toBe(true);
    store.getState().setInventoryOpen(true);
    expect(store.getState().inventoryOpen).toBe(true);
    expect(store.getState().settingsOpen).toBe(false);

    store.getState().setControlMode('touch');
    expect(store.getState().touchControlsActive).toBe(true);
  });
});
