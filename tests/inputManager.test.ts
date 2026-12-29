import { describe, expect, it } from 'vitest';
import { resolveTouchControlsEnabled } from '../src/input/InputManager';

describe('InputManager control mode resolution', () => {
  it('respects explicit desktop and touch overrides as well as auto coarse-pointer detection', () => {
    expect(resolveTouchControlsEnabled('touch', false)).toBe(true);
    expect(resolveTouchControlsEnabled('desktop', true)).toBe(false);
    expect(resolveTouchControlsEnabled('auto', true)).toBe(true);
    expect(resolveTouchControlsEnabled('auto', false)).toBe(false);
  });
});
