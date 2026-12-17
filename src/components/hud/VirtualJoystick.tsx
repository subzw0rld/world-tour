'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp } from 'lucide-react';
import { sanitizeInputVector, type InputVector2D } from '@/lib/dronePhysics';

export interface VirtualJoystickProps {
  onChange: (vector: InputVector2D) => void;
  disabled?: boolean;
  className?: string;
}

const MAX_KNOB_OFFSET_PX = 40;

const KEY_TO_AXIS: Record<string, InputVector2D> = {
  w: { x: 0, y: 1 },
  arrowup: { x: 0, y: 1 },
  s: { x: 0, y: -1 },
  arrowdown: { x: 0, y: -1 },
  a: { x: -1, y: 0 },
  arrowleft: { x: -1, y: 0 },
  d: { x: 1, y: 0 },
  arrowright: { x: 1, y: 0 },
};

function computeKeyboardVector(pressedKeys: Set<string>): InputVector2D {
  let x = 0;
  let y = 0;
  for (const key of pressedKeys) {
    const axis = KEY_TO_AXIS[key];
    if (axis) {
      x += axis.x;
      y += axis.y;
    }
  }
  return sanitizeInputVector({ x, y });
}

export function VirtualJoystick({
  onChange,
  disabled = false,
  className = '',
}: VirtualJoystickProps) {
  const padRef = useRef<HTMLDivElement | null>(null);
  const activePointerIdRef = useRef<number | null>(null);
  const pointerVectorRef = useRef<InputVector2D>({ x: 0, y: 0 });
  const pressedKeysRef = useRef<Set<string>>(new Set());
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const [displayVector, setDisplayVector] = useState<InputVector2D>({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);

  const emitCombined = useCallback(() => {
    const keyVec = computeKeyboardVector(pressedKeysRef.current);
    const pointerVec = pointerVectorRef.current;
    const combined = sanitizeInputVector({
      x: pointerVec.x + keyVec.x,
      y: pointerVec.y + keyVec.y,
    });
    setDisplayVector(combined);
    onChangeRef.current(combined);
  }, []);

  const resetAll = useCallback(() => {
    activePointerIdRef.current = null;
    pointerVectorRef.current = { x: 0, y: 0 };
    pressedKeysRef.current.clear();
    setIsDragging(false);
    setDisplayVector({ x: 0, y: 0 });
    onChangeRef.current({ x: 0, y: 0 });
  }, []);

  const updatePointerVector = useCallback(
    (clientX: number, clientY: number) => {
      const pad = padRef.current;
      if (!pad) return;

      const rect = pad.getBoundingClientRect();
      const radius = Math.max(1, Math.min(rect.width, rect.height) / 2);
      const centerX = rect.left + rect.width / 2;
      const centerY = rect.top + rect.height / 2;

      const rawX = (clientX - centerX) / radius;
      // Screen Y grows downward; invert so pushing up emits +y (forward)
      const rawY = -(clientY - centerY) / radius;

      pointerVectorRef.current = sanitizeInputVector({ x: rawX, y: rawY });
      emitCombined();
    },
    [emitCombined],
  );

  useEffect(() => {
    if (disabled) {
      resetAll();
      return;
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      const normalized = event.key.toLowerCase();
      if (!(normalized in KEY_TO_AXIS)) return;
      if (pressedKeysRef.current.has(normalized)) return;

      pressedKeysRef.current.add(normalized);
      emitCombined();
    };

    const handleKeyUp = (event: KeyboardEvent) => {
      const normalized = event.key.toLowerCase();
      if (!pressedKeysRef.current.has(normalized)) return;

      pressedKeysRef.current.delete(normalized);
      emitCombined();
    };

    const handleWindowBlur = () => {
      resetAll();
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', handleWindowBlur);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('blur', handleWindowBlur);
    };
  }, [disabled, emitCombined, resetAll]);

  const handlePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (disabled) return;
    activePointerIdRef.current = event.pointerId;
    setIsDragging(true);
    event.currentTarget.setPointerCapture?.(event.pointerId);
    updatePointerVector(event.clientX, event.clientY);
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    if (disabled || activePointerIdRef.current !== event.pointerId) return;
    updatePointerVector(event.clientX, event.clientY);
  };

  const handlePointerRelease = (event: React.PointerEvent<HTMLDivElement>) => {
    if (activePointerIdRef.current !== event.pointerId) return;
    activePointerIdRef.current = null;
    setIsDragging(false);
    pointerVectorRef.current = { x: 0, y: 0 };
    emitCombined();
  };

  const knobX = displayVector.x * MAX_KNOB_OFFSET_PX;
  const knobY = -displayVector.y * MAX_KNOB_OFFSET_PX;

  return (
    <div className={`select-none touch-none ${className}`}>
      <div
        ref={padRef}
        data-testid="virtual-joystick-pad"
        role="application"
        aria-label="Drone flight joystick"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerRelease}
        onPointerCancel={handlePointerRelease}
        className={`relative flex h-32 w-32 items-center justify-center rounded-full border-2 border-white/40 bg-slate-950/60 shadow-xl backdrop-blur-md transition-opacity ${
          disabled ? 'pointer-events-none opacity-40' : 'cursor-grab active:cursor-grabbing'
        }`}
      >
        <ArrowUp
          aria-hidden="true"
          className="pointer-events-none absolute top-2 h-3.5 w-3.5 text-white/60"
        />
        <ArrowDown
          aria-hidden="true"
          className="pointer-events-none absolute bottom-2 h-3.5 w-3.5 text-white/60"
        />
        <ArrowLeft
          aria-hidden="true"
          className="pointer-events-none absolute left-2 h-3.5 w-3.5 text-white/60"
        />
        <ArrowRight
          aria-hidden="true"
          className="pointer-events-none absolute right-2 h-3.5 w-3.5 text-white/60"
        />

        <div
          data-testid="virtual-joystick-knob"
          style={{
            transform: `translate3d(${knobX}px, ${knobY}px, 0)`,
          }}
          className={`pointer-events-none h-12 w-12 rounded-full border-2 border-white bg-sky-500/90 shadow-lg transition-transform ${
            isDragging ? 'duration-0 scale-105' : 'duration-100'
          }`}
        />
      </div>
      <p className="mt-2 text-center text-xs font-medium text-white/85 drop-shadow">
        Drag or use WASD / Arrows
      </p>
    </div>
  );
}
