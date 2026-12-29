import { describe, expect, it } from 'vitest';
import { createGameStore } from '../src/state/gameStore';
import { LUNAR_GRAVITY } from '../src/engine/createPhysics';

describe('gameStore', () => {
  it('initializes with lunar gravity and transitions cleanly on boot', () => {
    const store = createGameStore('medium');
    expect(store.getState().status).toBe('booting');
    expect(store.getState().gravity).toBe(LUNAR_GRAVITY);
    expect(store.getState().quality).toBe('medium');

    store.getState().setBootSuccess('webgl2', 'Test GPU');
    expect(store.getState().status).toBe('ready');
    expect(store.getState().backend).toBe('webgl2');

    store.getState().setTelemetry(60, 12, 3, 1.62);
    expect(store.getState().fps).toBe(60);
    expect(store.getState().activeBodies).toBe(3);

    store.getState().setOnline(false);
    expect(store.getState().isOnline).toBe(false);
  });
});
