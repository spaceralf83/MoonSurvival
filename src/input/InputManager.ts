export type ControlMode = 'auto' | 'desktop' | 'touch';

export interface InputFrame {
  /** Strafe axis in [-1, 1] (-1 = left, +1 = right). */
  moveX: number;
  /** Forward axis in [-1, 1] (-1 = backward, +1 = forward). */
  moveZ: number;
  /** Accumulated yaw look delta in radians for this frame. */
  lookYaw: number;
  /** Accumulated pitch look delta in radians for this frame. */
  lookPitch: number;
  /** Sprint / lunar lope modifier. */
  sprint: boolean;
  /** Edge-triggered jump press (true for 1 frame on press). */
  jumpJustPressed: boolean;
  /** Held jump / EVA jetpack boost state. */
  jumpHeld: boolean;
  /** Held mining laser trigger (LMB while pointer-locked, E key, Gamepad RT, or Touch button). */
  mineHeld: boolean;
  /** Edge-triggered primary click (LMB while pointer-locked) for placing build modules. */
  primaryClickJustPressed: boolean;
  /** Edge-triggered helmet spotlight toggle. */
  toggleLampJustPressed: boolean;
  /** Edge-triggered inventory panel toggle (I or Tab). */
  toggleInventoryJustPressed: boolean;
  /** Edge-triggered Build Mode toggle (B). */
  toggleBuildJustPressed: boolean;
  /** Edge-triggered Power Cable wiring mode toggle (C). */
  toggleCableJustPressed: boolean;
  /** Edge-triggered ghost rotation by 45° (R). */
  rotateBuildJustPressed: boolean;
  /** Edge-triggered dismantle aimed module (X). */
  dismantleJustPressed: boolean;
  /** Module hotbar slot pressed this frame (0..5 for keys 1..6), or null. */
  selectBuildSlot: number | null;
  /** Edge-triggered Lunar Rover board/exit toggle (V). */
  toggleVehicleJustPressed: boolean;
}

/**
 * Resolves whether touch HUD controls should be displayed for a given control mode.
 */
export function resolveTouchControlsEnabled(
  mode: ControlMode,
  isCoarsePointer?: boolean,
): boolean {
  if (mode === 'touch') return true;
  if (mode === 'desktop') return false;
  if (typeof isCoarsePointer === 'boolean') return isCoarsePointer;
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    // Only auto-enable Touch Dual-Stick on primary touch devices (phones/tablets),
    // not on desktop/laptop PCs that happen to have a touchscreen alongside a mouse.
    const coarse = window.matchMedia('(pointer: coarse)').matches;
    const fine = window.matchMedia('(pointer: fine)').matches;
    const noHover = window.matchMedia('(hover: none)').matches;
    return (coarse && !fine) || (coarse && noHover);
  }
  return false;
}

/**
 * Cross-device input abstraction merging Desktop (Pointer Lock + Keyboard + Mouse drag fallback),
 * Gamepad API, and Mobile/Tablet virtual Dual-Stick touch inputs into a single InputFrame.
 */
export class InputManager {
  private readonly canvas: HTMLCanvasElement;
  private readonly keys = new Set<string>();
  private pointerLocked = false;
  private mouseDragActive = false;
  private dragPointerId: number | null = null;
  private mouseLeftHeld = false;
  private lastMouseX = 0;
  private lastMouseY = 0;

  // Accumulated look deltas (radians) cleared on every sample()
  private accumYaw = 0;
  private accumPitch = 0;

  // Edge triggers
  private jumpQueued = false;
  private lampQueued = false;
  private inventoryQueued = false;
  private buildQueued = false;
  private cableQueued = false;
  private rotateQueued = false;
  private dismantleQueued = false;
  private primaryClickQueued = false;
  private vehicleQueued = false;
  private buildSlotQueued: number | null = null;
  private prevGamepadJump = false;
  private prevGamepadLamp = false;
  private prevGamepadVehicle = false;

  // Virtual touch controls state
  private touchMoveX = 0;
  private touchMoveZ = 0;
  private touchSprint = false;
  private touchJumpHeld = false;
  private touchMineHeld = false;

  private sensitivity = 1.0;
  private enabled = true;
  private onPointerLockChangeCb: ((locked: boolean) => void) | null = null;

  constructor(canvas: HTMLCanvasElement, onPointerLockChange?: (locked: boolean) => void) {
    this.canvas = canvas;
    this.onPointerLockChangeCb = onPointerLockChange ?? null;
    this.bindEvents();
  }

  private readonly onKeyDown = (e: KeyboardEvent) => {
    const code = e.code;

    if ((code === 'KeyI' || code === 'Tab') && !this.keys.has(code)) {
      e.preventDefault();
      this.inventoryQueued = true;
      this.keys.add(code);
      return;
    }

    if (!this.enabled) return;

    if (code === 'Space' && !this.keys.has('Space')) {
      this.jumpQueued = true;
    }
    if (code === 'KeyF' && !this.keys.has('KeyF')) {
      this.lampQueued = true;
    }
    if (code === 'KeyB' && !this.keys.has('KeyB')) {
      this.buildQueued = true;
    }
    if (code === 'KeyC' && !this.keys.has('KeyC')) {
      this.cableQueued = true;
    }
    if (code === 'KeyR' && !this.keys.has('KeyR')) {
      this.rotateQueued = true;
    }
    if (code === 'KeyX' && !this.keys.has('KeyX')) {
      this.dismantleQueued = true;
    }
    if (code === 'KeyV' && !this.keys.has('KeyV')) {
      this.vehicleQueued = true;
    }
    if (code.startsWith('Digit') && code.length === 6) {
      const idx = Number(code[5]) - 1;
      if (idx >= 0 && idx <= 5) {
        this.buildSlotQueued = idx;
      }
    }

    this.keys.add(code);

    // Prevent page scroll when using arrow keys or Space while playing
    if (code === 'Space' || code.startsWith('Arrow')) {
      e.preventDefault();
    }
  };

  private readonly onKeyUp = (e: KeyboardEvent) => {
    this.keys.delete(e.code);
  };

  private readonly onWindowBlur = () => {
    this.keys.clear();
    this.mouseDragActive = false;
    this.dragPointerId = null;
    this.mouseLeftHeld = false;
    this.touchMoveX = 0;
    this.touchMoveZ = 0;
    this.touchSprint = false;
    this.touchJumpHeld = false;
    this.touchMineHeld = false;
  };

  private readonly onPointerLockChange = () => {
    this.pointerLocked = document.pointerLockElement === this.canvas;
    if (!this.pointerLocked) {
      this.mouseLeftHeld = false;
    } else {
      this.mouseDragActive = false;
      this.dragPointerId = null;
    }
    this.onPointerLockChangeCb?.(this.pointerLocked);
  };

  private readonly onContextMenu = (e: MouseEvent) => {
    if (this.enabled) {
      e.preventDefault();
    }
  };

  private readonly onPointerDown = (e: PointerEvent) => {
    if (!this.enabled || e.pointerType === 'touch') return;

    if (e.button === 0) {
      if (this.pointerLocked || document.pointerLockElement === this.canvas) {
        this.pointerLocked = true;
        this.mouseLeftHeld = true;
        this.primaryClickQueued = true;
        return;
      }

      // Start immediate drag-look fallback AND request Pointer Lock for full FPS mouse look
      this.mouseDragActive = true;
      this.dragPointerId = e.pointerId;
      this.lastMouseX = e.clientX;
      this.lastMouseY = e.clientY;

      if (typeof this.canvas.requestPointerLock === 'function') {
        try {
          const maybePromise = this.canvas.requestPointerLock() as unknown as Promise<void> | undefined;
          if (maybePromise && typeof maybePromise.catch === 'function') {
            maybePromise.catch(() => {
              // Ignore rejected pointer lock (e.g. rapid ESC cooldown or sandboxed context);
              // drag-look remains seamlessly active as fallback.
            });
          }
        } catch {
          // Ignore synchronous pointer lock errors
        }
      }
    } else if (e.button === 2) {
      // Right-click drag-look without forcing Pointer Lock
      this.mouseDragActive = true;
      this.dragPointerId = e.pointerId;
      this.lastMouseX = e.clientX;
      this.lastMouseY = e.clientY;
    }
  };

  private readonly onPointerUp = (e: PointerEvent) => {
    if (e.pointerType === 'touch') return;
    if (this.dragPointerId === null || e.pointerId === this.dragPointerId) {
      this.mouseDragActive = false;
      this.dragPointerId = null;
    }
    if (e.button === 0) {
      this.mouseLeftHeld = false;
    }
  };

  /** Universal Pointer Lock mouse movement handler (works identically across Blink, Gecko & WebKit). */
  private readonly onLockedMouseMove = (e: MouseEvent) => {
    if (!this.enabled) return;
    const locked = this.pointerLocked || document.pointerLockElement === this.canvas;
    if (!locked) return;

    const baseRadPerPx = 0.0022 * this.sensitivity;
    // Clamp extreme spikes that occasionally occur on pointer-lock re-entry
    const dx = Math.max(-180, Math.min(180, e.movementX));
    const dy = Math.max(-180, Math.min(180, e.movementY));
    this.accumYaw += dx * baseRadPerPx;
    this.accumPitch += dy * baseRadPerPx;
  };

  /** Unlocked drag-look handler via Pointer Events (immune to pointerdown preventDefault). */
  private readonly onPointerMove = (e: PointerEvent) => {
    if (!this.enabled || e.pointerType === 'touch') return;
    const locked = this.pointerLocked || document.pointerLockElement === this.canvas;
    if (locked) return;

    if (
      this.mouseDragActive &&
      (this.dragPointerId === null || e.pointerId === this.dragPointerId)
    ) {
      const baseRadPerPx = 0.0022 * this.sensitivity;
      const dx = e.clientX - this.lastMouseX;
      const dy = e.clientY - this.lastMouseY;
      this.lastMouseX = e.clientX;
      this.lastMouseY = e.clientY;
      this.accumYaw += dx * baseRadPerPx * 1.4;
      this.accumPitch += dy * baseRadPerPx * 1.4;
    }
  };

  private bindEvents(): void {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onWindowBlur);
    document.addEventListener('pointerlockchange', this.onPointerLockChange);
    this.canvas.addEventListener('pointerdown', this.onPointerDown);
    this.canvas.addEventListener('contextmenu', this.onContextMenu);
    window.addEventListener('pointerup', this.onPointerUp);
    window.addEventListener('pointercancel', this.onPointerUp);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('mousemove', this.onLockedMouseMove);
  }

  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) {
      this.keys.clear();
      this.mouseDragActive = false;
      this.dragPointerId = null;
      this.mouseLeftHeld = false;
      this.touchMoveX = 0;
      this.touchMoveZ = 0;
      this.touchJumpHeld = false;
      this.touchMineHeld = false;
      if (this.pointerLocked && typeof document.exitPointerLock === 'function') {
        document.exitPointerLock();
      }
    }
  }

  public setSensitivity(sensitivity: number): void {
    this.sensitivity = Math.max(0.25, Math.min(2.5, sensitivity));
  }

  public isPointerLocked(): boolean {
    return this.pointerLocked;
  }

  /** Called by TouchControls virtual left joystick. */
  public setTouchMove(x: number, z: number, sprint: boolean): void {
    this.touchMoveX = Math.max(-1, Math.min(1, x));
    this.touchMoveZ = Math.max(-1, Math.min(1, z));
    this.touchSprint = sprint;
  }

  /** Called by TouchControls right-side drag look pad (in CSS pixels). */
  public addTouchLook(dxPx: number, dyPx: number): void {
    if (!this.enabled) return;
    const radPerPx = 0.0042 * this.sensitivity;
    this.accumYaw += dxPx * radPerPx;
    this.accumPitch += dyPx * radPerPx;
  }

  /** Called by TouchControls Jump / Jetpack button. */
  public setTouchJump(held: boolean): void {
    if (held && !this.touchJumpHeld) {
      this.jumpQueued = true;
    }
    this.touchJumpHeld = held;
  }

  /** Called by TouchControls or HUD Mine button. */
  public setTouchMine(held: boolean): void {
    this.touchMineHeld = held;
  }

  /** Called by HUD or Touch Lamp button. */
  public triggerLampToggle(): void {
    this.lampQueued = true;
  }

  /** Called by HUD or Touch Rover button to board/exit the Lunar Rover. */
  public triggerVehicleToggle(): void {
    this.vehicleQueued = true;
  }

  /**
   * Samples unified input state for the current frame and resets accumulated deltas.
   */
  public sample(dtSec: number): InputFrame {
    let moveX = this.touchMoveX;
    let moveZ = this.touchMoveZ;
    let sprint = this.touchSprint;
    let jumpHeld = this.touchJumpHeld;
    let mineHeld = this.touchMineHeld;

    if (this.enabled) {
      if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) moveX += 1;
      if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) moveX -= 1;
      if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) moveZ += 1;
      if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) moveZ -= 1;

      if (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight')) sprint = true;
      if (this.keys.has('Space')) jumpHeld = true;
      if (this.keys.has('KeyE') || this.mouseLeftHeld) mineHeld = true;

      // Poll Gamepad API (standard layout)
      if (typeof navigator !== 'undefined' && typeof navigator.getGamepads === 'function') {
        const pads = navigator.getGamepads();
        const gp = pads?.[0];
        if (gp) {
          const deadzone = 0.16;
          const lx = Math.abs(gp.axes[0] ?? 0) > deadzone ? gp.axes[0] : 0;
          const ly = Math.abs(gp.axes[1] ?? 0) > deadzone ? -(gp.axes[1]) : 0;
          const rx = Math.abs(gp.axes[2] ?? 0) > deadzone ? gp.axes[2] : 0;
          const ry = Math.abs(gp.axes[3] ?? 0) > deadzone ? gp.axes[3] : 0;

          moveX += lx;
          moveZ += ly;
          const gpTurnSpeed = 2.2 * this.sensitivity * dtSec;
          this.accumYaw += rx * gpTurnSpeed;
          this.accumPitch += ry * gpTurnSpeed;

          const gpJump = Boolean(gp.buttons[0]?.pressed);
          if (gpJump && !this.prevGamepadJump) this.jumpQueued = true;
          this.prevGamepadJump = gpJump;
          if (gpJump) jumpHeld = true;

          if (gp.buttons[4]?.pressed || gp.buttons[10]?.pressed) sprint = true;
          if (gp.buttons[7]?.pressed || gp.buttons[2]?.pressed) mineHeld = true;

          const gpLamp = Boolean(gp.buttons[3]?.pressed);
          if (gpLamp && !this.prevGamepadLamp) this.lampQueued = true;
          this.prevGamepadLamp = gpLamp;

          const gpVehicle = Boolean(gp.buttons[1]?.pressed);
          if (gpVehicle && !this.prevGamepadVehicle) this.vehicleQueued = true;
          this.prevGamepadVehicle = gpVehicle;
        }
      }
    }

    // Normalize diagonal movement so diagonal speed never exceeds cardinal speed
    const mag = Math.hypot(moveX, moveZ);
    if (mag > 1) {
      moveX /= mag;
      moveZ /= mag;
    }

    const frame: InputFrame = {
      moveX,
      moveZ,
      lookYaw: this.accumYaw,
      lookPitch: this.accumPitch,
      sprint,
      jumpJustPressed: this.jumpQueued,
      jumpHeld,
      mineHeld,
      primaryClickJustPressed: this.primaryClickQueued,
      toggleLampJustPressed: this.lampQueued,
      toggleInventoryJustPressed: this.inventoryQueued,
      toggleBuildJustPressed: this.buildQueued,
      toggleCableJustPressed: this.cableQueued,
      rotateBuildJustPressed: this.rotateQueued,
      dismantleJustPressed: this.dismantleQueued,
      selectBuildSlot: this.buildSlotQueued,
      toggleVehicleJustPressed: this.vehicleQueued,
    };

    this.accumYaw = 0;
    this.accumPitch = 0;
    this.jumpQueued = false;
    this.lampQueued = false;
    this.inventoryQueued = false;
    this.buildQueued = false;
    this.cableQueued = false;
    this.rotateQueued = false;
    this.dismantleQueued = false;
    this.primaryClickQueued = false;
    this.vehicleQueued = false;
    this.buildSlotQueued = null;

    return frame;
  }

  public dispose(): void {
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onWindowBlur);
    document.removeEventListener('pointerlockchange', this.onPointerLockChange);
    this.canvas.removeEventListener('pointerdown', this.onPointerDown);
    this.canvas.removeEventListener('contextmenu', this.onContextMenu);
    window.removeEventListener('pointerup', this.onPointerUp);
    window.removeEventListener('pointercancel', this.onPointerUp);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('mousemove', this.onLockedMouseMove);
  }
}
