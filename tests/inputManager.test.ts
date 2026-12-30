import { describe, expect, it } from 'vitest';
import { InputManager, resolveTouchControlsEnabled } from '../src/input/InputManager';

type ListenerMap = Record<string, Set<(e: unknown) => void>>;

function createEventHub() {
  const listeners: ListenerMap = {};
  return {
    addEventListener(type: string, fn: (e: unknown) => void) {
      (listeners[type] ??= new Set()).add(fn);
    },
    removeEventListener(type: string, fn: (e: unknown) => void) {
      listeners[type]?.delete(fn);
    },
    emit(type: string, event: Record<string, unknown>) {
      for (const fn of listeners[type] ?? []) {
        fn(event);
      }
    },
  };
}

describe('InputManager control mode & mouse look', () => {
  it('respects explicit desktop and touch overrides as well as auto coarse-pointer detection', () => {
    expect(resolveTouchControlsEnabled('touch', false)).toBe(true);
    expect(resolveTouchControlsEnabled('desktop', true)).toBe(false);
    expect(resolveTouchControlsEnabled('auto', true)).toBe(true);
    expect(resolveTouchControlsEnabled('auto', false)).toBe(false);
  });

  it('captures drag-look via Pointer Events and Pointer Lock deltas via mousemove without double counting', () => {
    const winHub = createEventHub();
    const docHub = createEventHub();
    const canvasHub = createEventHub();
    let pointerLockRequested = 0;

    const fakeCanvas = {
      ...canvasHub,
      requestPointerLock: () => {
        pointerLockRequested += 1;
      },
    } as unknown as HTMLCanvasElement;

    const fakeDoc = {
      ...docHub,
      pointerLockElement: null as HTMLCanvasElement | null,
      exitPointerLock: () => {
        fakeDoc.pointerLockElement = null;
      },
    };

    const origWindow = globalThis.window;
    const origDocument = globalThis.document;
    Object.defineProperty(globalThis, 'window', { value: winHub, configurable: true });
    Object.defineProperty(globalThis, 'document', { value: fakeDoc, configurable: true });

    try {
      const input = new InputManager(fakeCanvas);

      // 1. Unlocked drag-look via pointerdown -> pointermove -> pointerup
      canvasHub.emit('pointerdown', { pointerType: 'mouse', button: 0, pointerId: 1, clientX: 500, clientY: 400 });
      expect(pointerLockRequested).toBe(1);

      winHub.emit('pointermove', { pointerType: 'mouse', pointerId: 1, clientX: 600, clientY: 360 });
      const dragFrame = input.sample(0.016);
      expect(dragFrame.lookYaw).toBeGreaterThan(0.2);
      expect(dragFrame.lookPitch).toBeLessThan(-0.1);

      winHub.emit('pointerup', { pointerType: 'mouse', button: 0, pointerId: 1 });

      // 2. Pointer Lock active -> mousemove drives look, pointermove does not double-count
      fakeDoc.pointerLockElement = fakeCanvas;
      docHub.emit('pointerlockchange', {});

      winHub.emit('pointermove', { pointerType: 'mouse', pointerId: 1, clientX: 650, clientY: 360, movementX: 50, movementY: 0 });
      winHub.emit('mousemove', { movementX: 50, movementY: -20 });

      const lockedFrame = input.sample(0.016);
      expect(lockedFrame.lookYaw).toBeCloseTo(50 * 0.0022, 5);
      expect(lockedFrame.lookPitch).toBeCloseTo(-20 * 0.0022, 5);

      input.dispose();
    } finally {
      Object.defineProperty(globalThis, 'window', { value: origWindow, configurable: true });
      Object.defineProperty(globalThis, 'document', { value: origDocument, configurable: true });
    }
  });

  it('supports build slots 1..7 (including Tier 1 Rover) and no longer binds KeyC to a separate cable toggle', () => {
    const winHub = createEventHub();
    const docHub = createEventHub();
    const canvasHub = createEventHub();

    const fakeCanvas = { ...canvasHub } as unknown as HTMLCanvasElement;
    const fakeDoc = { ...docHub, pointerLockElement: null };

    const origWindow = globalThis.window;
    const origDocument = globalThis.document;
    Object.defineProperty(globalThis, 'window', { value: winHub, configurable: true });
    Object.defineProperty(globalThis, 'document', { value: fakeDoc, configurable: true });

    try {
      const input = new InputManager(fakeCanvas);

      winHub.emit('keydown', { code: 'Digit7', preventDefault: () => {} });
      winHub.emit('keydown', { code: 'KeyC', preventDefault: () => {} });
      const frame = input.sample(0.016);
      expect(frame.selectBuildSlot).toBe(6);
      expect('toggleCableJustPressed' in frame).toBe(false);

      input.dispose();
    } finally {
      Object.defineProperty(globalThis, 'window', { value: origWindow, configurable: true });
      Object.defineProperty(globalThis, 'document', { value: origDocument, configurable: true });
    }
  });
});
