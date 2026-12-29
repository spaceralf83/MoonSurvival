import { describe, expect, it } from 'vitest';
import { createGameStore } from '../src/state/gameStore';
import { LUNAR_GRAVITY } from '../src/engine/createPhysics';

describe('gameStore', () => {
  it('initializes with lunar gravity and transitions cleanly on boot and telemetry updates', () => {
    const store = createGameStore('medium', 'desktop');
    expect(store.getState().status).toBe('booting');
    expect(store.getState().gravity).toBe(LUNAR_GRAVITY);
    expect(store.getState().quality).toBe('medium');
    expect(store.getState().touchControlsActive).toBe(false);

    store.getState().setBootSuccess('webgl2', 'Test GPU');
    expect(store.getState().status).toBe('ready');
    expect(store.getState().backend).toBe('webgl2');

    store.getState().setTelemetry(60, 18, 4, 1.62, 25, 9, {
      x: 12.4,
      y: 1.2,
      z: -8.5,
      headingDeg: 90,
      speed: 4.0,
      grounded: true,
      jetpackFuel: 88,
      lampOn: true,
    });
    expect(store.getState().fps).toBe(60);
    expect(store.getState().activeBodies).toBe(4);
    expect(store.getState().loadedChunks).toBe(25);
    expect(store.getState().physicsChunks).toBe(9);
    expect(store.getState().player.x).toBe(12.4);

    store.getState().setControlMode('touch');
    expect(store.getState().touchControlsActive).toBe(true);

    store.getState().setOnline(false);
    expect(store.getState().isOnline).toBe(false);
  });
});
