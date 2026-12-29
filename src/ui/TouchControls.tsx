import { useRef, useState } from 'preact/hooks';
import { useStore } from '../state/useStore';

interface TouchControlsProps {
  onMove: (x: number, z: number, sprint: boolean) => void;
  onLook: (dxPx: number, dyPx: number) => void;
  onJumpChange: (held: boolean) => void;
  onToggleLamp: () => void;
}

const JOYSTICK_MAX_RADIUS = 44;

export function TouchControls({
  onMove,
  onLook,
  onJumpChange,
  onToggleLamp,
}: TouchControlsProps) {
  const status = useStore((s) => s.status);
  const touchActive = useStore((s) => s.touchControlsActive);
  const settingsOpen = useStore((s) => s.settingsOpen);
  const lampOn = useStore((s) => s.player.lampOn);

  const [knobOffset, setKnobOffset] = useState({ x: 0, y: 0, sprinting: false });
  const [jumpActive, setJumpActive] = useState(false);

  const joyPointerId = useRef<number | null>(null);
  const joyOrigin = useRef({ x: 0, y: 0 });
  const lookPointerId = useRef<number | null>(null);
  const lookLast = useRef({ x: 0, y: 0 });
  const jumpPointerId = useRef<number | null>(null);

  if (status !== 'ready' || !touchActive || settingsOpen) return null;

  const updateJoystick = (clientX: number, clientY: number) => {
    const dx = clientX - joyOrigin.current.x;
    const dy = clientY - joyOrigin.current.y;
    const dist = Math.hypot(dx, dy);
    const clampedDist = Math.min(dist, JOYSTICK_MAX_RADIUS);
    const angle = Math.atan2(dy, dx);
    const nx = dist > 0.5 ? Math.cos(angle) * clampedDist : 0;
    const ny = dist > 0.5 ? Math.sin(angle) * clampedDist : 0;

    const normX = nx / JOYSTICK_MAX_RADIUS;
    const normZ = -ny / JOYSTICK_MAX_RADIUS; // Up on screen = forward (+Z)
    const ratio = clampedDist / JOYSTICK_MAX_RADIUS;
    const sprinting = ratio > 0.85;

    setKnobOffset({ x: nx, y: ny, sprinting });
    onMove(normX, normZ, sprinting);
  };

  const resetJoystick = () => {
    joyPointerId.current = null;
    setKnobOffset({ x: 0, y: 0, sprinting: false });
    onMove(0, 0, false);
  };

  return (
    <div class="fixed inset-0 z-10 pointer-events-none select-none">
      {/* Right-half invisible Touch-Look surface (leaves top HUD bar interactive) */}
      <div
        aria-label="Kamera-Touch-Bereich"
        class="pointer-events-auto fixed top-20 bottom-0 right-0 left-1/2 touch-none"
        onPointerDown={(e) => {
          if (lookPointerId.current !== null) return;
          lookPointerId.current = e.pointerId;
          lookLast.current = { x: e.clientX, y: e.clientY };
          (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          if (e.pointerId !== lookPointerId.current) return;
          const dx = e.clientX - lookLast.current.x;
          const dy = e.clientY - lookLast.current.y;
          lookLast.current = { x: e.clientX, y: e.clientY };
          onLook(dx, dy);
        }}
        onPointerUp={(e) => {
          if (e.pointerId === lookPointerId.current) lookPointerId.current = null;
        }}
        onPointerCancel={(e) => {
          if (e.pointerId === lookPointerId.current) lookPointerId.current = null;
        }}
      />

      {/* Left Virtual Movement Joystick */}
      <div
        aria-label="Bewegungs-Joystick"
        class="safe-area-hud fixed bottom-3 left-3 pointer-events-auto touch-none"
      >
        <div
          class={`relative h-32 w-32 rounded-full border-2 backdrop-blur-sm transition-colors ${
            knobOffset.sprinting
              ? 'border-sky-400/80 bg-sky-950/35'
              : 'border-slate-500/50 bg-slate-950/45'
          }`}
          onPointerDown={(e) => {
            if (joyPointerId.current !== null) return;
            joyPointerId.current = e.pointerId;
            const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
            joyOrigin.current = {
              x: rect.left + rect.width * 0.5,
              y: rect.top + rect.height * 0.5,
            };
            (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
            updateJoystick(e.clientX, e.clientY);
          }}
          onPointerMove={(e) => {
            if (e.pointerId !== joyPointerId.current) return;
            updateJoystick(e.clientX, e.clientY);
          }}
          onPointerUp={(e) => {
            if (e.pointerId === joyPointerId.current) resetJoystick();
          }}
          onPointerCancel={(e) => {
            if (e.pointerId === joyPointerId.current) resetJoystick();
          }}
        >
          {/* Outer sprint ring guide */}
          <div class="pointer-events-none absolute inset-2 rounded-full border border-dashed border-slate-500/35" />

          {/* Movable thumb stick */}
          <div
            class={`pointer-events-none absolute left-1/2 top-1/2 h-12 w-12 -ml-6 -mt-6 rounded-full border shadow-lg ${
              knobOffset.sprinting
                ? 'border-sky-300 bg-sky-400/75'
                : 'border-slate-300/70 bg-slate-200/45'
            }`}
            style={{
              transform: `translate3d(${knobOffset.x}px, ${knobOffset.y}px, 0)`,
            }}
          />
        </div>
      </div>

      {/* Right Ergonomic EVA Action Buttons */}
      <div class="safe-area-hud fixed bottom-4 right-4 z-20 flex flex-col items-end gap-3 pointer-events-auto touch-none">
        <button
          type="button"
          onClick={onToggleLamp}
          class={`h-12 min-w-[68px] rounded-2xl border px-3 text-xs font-semibold backdrop-blur-md active:scale-95 ${
            lampOn
              ? 'border-sky-400/80 bg-sky-500/25 text-sky-100'
              : 'border-slate-600/70 bg-slate-950/70 text-slate-300'
          }`}
        >
          Lampe
        </button>

        <button
          type="button"
          aria-label="Sprung und EVA-Jetpack"
          class={`flex h-18 w-18 flex-col items-center justify-center rounded-full border-2 text-[11px] font-bold uppercase tracking-wider backdrop-blur-md shadow-xl transition ${
            jumpActive
              ? 'border-amber-300 bg-amber-400/40 text-amber-100 scale-95'
              : 'border-sky-400/70 bg-slate-950/75 text-sky-200'
          }`}
          onPointerDown={(e) => {
            jumpPointerId.current = e.pointerId;
            (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
            setJumpActive(true);
            onJumpChange(true);
          }}
          onPointerUp={(e) => {
            if (e.pointerId === jumpPointerId.current) {
              jumpPointerId.current = null;
              setJumpActive(false);
              onJumpChange(false);
            }
          }}
          onPointerCancel={(e) => {
            if (e.pointerId === jumpPointerId.current) {
              jumpPointerId.current = null;
              setJumpActive(false);
              onJumpChange(false);
            }
          }}
        >
          <span>Sprung</span>
          <span class="text-[9px] font-normal text-sky-300/80">Jetpack</span>
        </button>
      </div>
    </div>
  );
}
