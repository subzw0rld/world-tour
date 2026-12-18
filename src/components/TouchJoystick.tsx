import { useCallback, useRef, useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';

interface TouchJoystickProps {
  onChange: (x: number, y: number, altitude: number) => void;
}

const PAD_SIZE = 96;
const KNOB_SIZE = 36;
const MAX_RADIUS = (PAD_SIZE - KNOB_SIZE) / 2;

export function TouchJoystick({ onChange }: TouchJoystickProps) {
  const padRef = useRef<HTMLDivElement | null>(null);
  const pointerIdRef = useRef<number | null>(null);
  const stickRef = useRef({ x: 0, y: 0 });
  const altRef = useRef(0);
  const [knobOffset, setKnobOffset] = useState({ x: 0, y: 0 });
  const [activeAlt, setActiveAlt] = useState<number>(0);

  const emit = useCallback(() => {
    onChange(stickRef.current.x, stickRef.current.y, altRef.current);
  }, [onChange]);

  const updateStickFromEvent = useCallback(
    (clientX: number, clientY: number) => {
      const pad = padRef.current;
      if (!pad) return;
      const rect = pad.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;

      let dx = clientX - cx;
      let dy = clientY - cy;
      const dist = Math.hypot(dx, dy);
      if (dist > MAX_RADIUS) {
        dx = (dx / dist) * MAX_RADIUS;
        dy = (dy / dist) * MAX_RADIUS;
      }

      setKnobOffset({ x: dx, y: dy });
      // Invert Y so dragging up flies forward (+y)
      stickRef.current = { x: dx / MAX_RADIUS, y: -dy / MAX_RADIUS };
      emit();
    },
    [emit],
  );

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (pointerIdRef.current !== null) return;
    pointerIdRef.current = e.pointerId;
    e.currentTarget.setPointerCapture(e.pointerId);
    updateStickFromEvent(e.clientX, e.clientY);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (pointerIdRef.current !== e.pointerId) return;
    updateStickFromEvent(e.clientX, e.clientY);
  };

  const resetStick = (e: React.PointerEvent<HTMLDivElement>) => {
    if (pointerIdRef.current !== e.pointerId) return;
    pointerIdRef.current = null;
    setKnobOffset({ x: 0, y: 0 });
    stickRef.current = { x: 0, y: 0 };
    emit();
  };

  const setAltitude = (dir: number) => {
    altRef.current = dir;
    setActiveAlt(dir);
    emit();
  };

  return (
    <div
      className="fixed bottom-5 left-5 z-10 flex items-center gap-2.5 select-none"
      aria-label="Flight joystick"
    >
      {/* Circular analog flight pad */}
      <div
        ref={padRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={resetStick}
        onPointerCancel={resetStick}
        style={{ width: PAD_SIZE, height: PAD_SIZE }}
        className="relative grid touch-none place-items-center rounded-full border border-sky-400/30 bg-[rgba(5,11,22,0.58)] shadow-[0_8px_24px_rgba(0,0,0,0.35)] backdrop-blur-md"
      >
        {/* Subtle crosshair */}
        <span className="pointer-events-none absolute h-px w-8 bg-sky-400/20" />
        <span className="pointer-events-none absolute h-8 w-px bg-sky-400/20" />

        {/* Thumb knob */}
        <div
          style={{
            width: KNOB_SIZE,
            height: KNOB_SIZE,
            transform: `translate(${knobOffset.x}px, ${knobOffset.y}px)`,
          }}
          className="pointer-events-none rounded-full border border-sky-300/70 bg-sky-400/30 shadow-[0_0_12px_rgba(56,189,248,0.45)]"
        />
      </div>

      {/* Compact altitude up/down controls */}
      <div className="flex flex-col gap-1.5">
        <button
          type="button"
          aria-label="Fly higher"
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            setAltitude(1);
          }}
          onPointerUp={() => setAltitude(0)}
          onPointerCancel={() => setAltitude(0)}
          className={`grid h-9 w-9 touch-none place-items-center rounded-full border backdrop-blur-md transition-colors ${
            activeAlt === 1
              ? 'border-sky-300 bg-sky-400/35 text-white'
              : 'border-sky-400/30 bg-[rgba(5,11,22,0.58)] text-sky-300'
          }`}
        >
          <ChevronUp className="size-4" />
        </button>
        <button
          type="button"
          aria-label="Fly lower"
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            setAltitude(-1);
          }}
          onPointerUp={() => setAltitude(0)}
          onPointerCancel={() => setAltitude(0)}
          className={`grid h-9 w-9 touch-none place-items-center rounded-full border backdrop-blur-md transition-colors ${
            activeAlt === -1
              ? 'border-sky-300 bg-sky-400/35 text-white'
              : 'border-sky-400/30 bg-[rgba(5,11,22,0.58)] text-sky-300'
          }`}
        >
          <ChevronDown className="size-4" />
        </button>
      </div>
    </div>
  );
}
