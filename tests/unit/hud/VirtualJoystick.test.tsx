import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { VirtualJoystick } from '@/components/hud/VirtualJoystick';
import { TourHud } from '@/components/hud/TourHud';
import type { InputVector2D } from '@/lib/dronePhysics';

function mockPadRect(element: HTMLElement, rect = { left: 100, top: 100, width: 120, height: 120 }) {
  vi.spyOn(element, 'getBoundingClientRect').mockReturnValue({
    ...rect,
    right: rect.left + rect.width,
    bottom: rect.top + rect.height,
    x: rect.left,
    y: rect.top,
    toJSON: () => ({}),
  });
}

function dispatchPointer(
  element: HTMLElement,
  type: 'pointerdown' | 'pointermove' | 'pointerup' | 'pointercancel',
  init: { pointerId: number; clientX: number; clientY: number },
) {
  const event = new MouseEvent(type, {
    bubbles: true,
    cancelable: true,
    clientX: init.clientX,
    clientY: init.clientY,
  });
  Object.defineProperty(event, 'pointerId', { value: init.pointerId });
  fireEvent(element, event);
}

describe('VirtualJoystick (Happy Path & Keyboard Fallback)', () => {
  it('emits normalized (x, y) vectors on pointer drag and resets to (0, 0) on pointer up', () => {
    const onChange = vi.fn<(vec: InputVector2D) => void>();
    render(<VirtualJoystick onChange={onChange} />);

    const pad = screen.getByTestId('virtual-joystick-pad');
    mockPadRect(pad);

    // Center is (160, 160), maxRadius is 60
    dispatchPointer(pad, 'pointerdown', { pointerId: 1, clientX: 160, clientY: 130 });
    expect(onChange).toHaveBeenLastCalledWith({
      x: 0,
      y: expect.closeTo(0.5, 2),
    });

    dispatchPointer(pad, 'pointermove', { pointerId: 1, clientX: 190, clientY: 160 });
    expect(onChange).toHaveBeenLastCalledWith({
      x: expect.closeTo(0.5, 2),
      y: 0,
    });

    dispatchPointer(pad, 'pointerup', { pointerId: 1, clientX: 190, clientY: 160 });
    expect(onChange).toHaveBeenLastCalledWith({ x: 0, y: 0 });
  });

  it('supports WASD and Arrow key fallbacks and returns to (0, 0) on keyup', () => {
    const onChange = vi.fn<(vec: InputVector2D) => void>();
    render(<VirtualJoystick onChange={onChange} />);

    fireEvent.keyDown(window, { key: 'w' });
    expect(onChange).toHaveBeenLastCalledWith({ x: 0, y: 1 });

    fireEvent.keyDown(window, { key: 'ArrowRight' });
    const diagonalCall = onChange.mock.calls.at(-1)?.[0];
    expect(diagonalCall).toBeDefined();
    expect(Math.hypot(diagonalCall!.x, diagonalCall!.y)).toBeCloseTo(1, 5);
    expect(diagonalCall!.x).toBeGreaterThan(0);
    expect(diagonalCall!.y).toBeGreaterThan(0);

    fireEvent.keyUp(window, { key: 'w' });
    expect(onChange).toHaveBeenLastCalledWith({ x: 1, y: 0 });

    fireEvent.keyUp(window, { key: 'ArrowRight' });
    expect(onChange).toHaveBeenLastCalledWith({ x: 0, y: 0 });
  });
});

describe('VirtualJoystick (Break & Harden)', () => {
  it('clamps drags far outside the joystick ring to unit vector magnitude <= 1', () => {
    const onChange = vi.fn<(vec: InputVector2D) => void>();
    render(<VirtualJoystick onChange={onChange} />);

    const pad = screen.getByTestId('virtual-joystick-pad');
    mockPadRect(pad);

    dispatchPointer(pad, 'pointerdown', { pointerId: 2, clientX: 9999, clientY: -9999 });
    const last = onChange.mock.calls.at(-1)?.[0];
    expect(last).toBeDefined();
    expect(Math.hypot(last!.x, last!.y)).toBeCloseTo(1, 5);
    expect(last!.x).toBeLessThanOrEqual(1);
    expect(last!.y).toBeLessThanOrEqual(1);
  });

  it('combines rapid simultaneous keyboard + touch inputs safely without exceeding magnitude 1', () => {
    const onChange = vi.fn<(vec: InputVector2D) => void>();
    render(<VirtualJoystick onChange={onChange} />);

    const pad = screen.getByTestId('virtual-joystick-pad');
    mockPadRect(pad);

    fireEvent.keyDown(window, { key: 'd' });
    fireEvent.keyDown(window, { key: 'ArrowUp' });
    dispatchPointer(pad, 'pointerdown', { pointerId: 3, clientX: 500, clientY: -500 });

    const last = onChange.mock.calls.at(-1)?.[0];
    expect(last).toBeDefined();
    expect(Math.hypot(last!.x, last!.y)).toBeLessThanOrEqual(1.0001);
  });

  it('snaps cleanly back to (0, 0) on pointercancel and window blur so the drone never gets stuck', () => {
    const onChange = vi.fn<(vec: InputVector2D) => void>();
    render(<VirtualJoystick onChange={onChange} />);

    const pad = screen.getByTestId('virtual-joystick-pad');
    mockPadRect(pad);

    dispatchPointer(pad, 'pointerdown', { pointerId: 4, clientX: 220, clientY: 160 });
    expect(onChange).toHaveBeenLastCalledWith({ x: 1, y: 0 });

    dispatchPointer(pad, 'pointercancel', { pointerId: 4, clientX: 220, clientY: 160 });
    expect(onChange).toHaveBeenLastCalledWith({ x: 0, y: 0 });

    fireEvent.keyDown(window, { key: 'ArrowUp' });
    expect(onChange).toHaveBeenLastCalledWith({ x: 0, y: 1 });

    fireEvent.blur(window);
    expect(onChange).toHaveBeenLastCalledWith({ x: 0, y: 0 });
  });

  it('ignores non-active pointer moves and disabled state', () => {
    const onChange = vi.fn<(vec: InputVector2D) => void>();
    const { rerender } = render(<VirtualJoystick onChange={onChange} />);

    const pad = screen.getByTestId('virtual-joystick-pad');
    mockPadRect(pad);

    // Move without pointerDown should not emit
    dispatchPointer(pad, 'pointermove', { pointerId: 9, clientX: 200, clientY: 200 });
    expect(onChange).not.toHaveBeenCalled();

    // Active pointer 1 ignores pointer 2
    dispatchPointer(pad, 'pointerdown', { pointerId: 1, clientX: 220, clientY: 160 });
    dispatchPointer(pad, 'pointermove', { pointerId: 2, clientX: 100, clientY: 100 });
    expect(onChange).toHaveBeenLastCalledWith({ x: 1, y: 0 });

    // Switching to disabled resets to (0, 0)
    rerender(<VirtualJoystick onChange={onChange} disabled />);
    expect(onChange).toHaveBeenLastCalledWith({ x: 0, y: 0 });

    // Keyboard ignored when disabled
    const callsBefore = onChange.mock.calls.length;
    fireEvent.keyDown(window, { key: 'w' });
    dispatchPointer(pad, 'pointerdown', { pointerId: 10, clientX: 200, clientY: 200 });
    expect(onChange.mock.calls.length).toBe(callsBefore);
  });

  it('ignores non-movement keys, duplicate keydown repeats, and unrelated pointer releases', () => {
    const onChange = vi.fn<(vec: InputVector2D) => void>();
    render(<VirtualJoystick onChange={onChange} />);

    const pad = screen.getByTestId('virtual-joystick-pad');
    mockPadRect(pad);

    fireEvent.keyDown(window, { key: 'x' });
    fireEvent.keyUp(window, { key: 'w' });
    expect(onChange).not.toHaveBeenCalled();

    fireEvent.keyDown(window, { key: 'w' });
    fireEvent.keyDown(window, { key: 'w' });
    expect(onChange).toHaveBeenCalledTimes(1);

    dispatchPointer(pad, 'pointerup', { pointerId: 99, clientX: 160, clientY: 160 });
    expect(onChange).toHaveBeenCalledTimes(1);
  });
});

describe('TourHud', () => {
  it('renders city name, discovery counter, compass, reset button, and back link', () => {
    const onReset = vi.fn();
    const onVectorChange = vi.fn();

    render(
      <TourHud
        cityName="Paris"
        discoveredCount={2}
        totalLandmarks={5}
        headingDeg={90}
        onResetDrone={onReset}
        onInputChange={onVectorChange}
      />,
    );

    expect(screen.getByText('Paris')).toBeInTheDocument();
    expect(screen.getByText('2 / 5 Landmarks')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /back to cities/i })).toHaveAttribute('href', '/');

    fireEvent.click(screen.getByRole('button', { name: /reset drone/i }));
    expect(onReset).toHaveBeenCalledTimes(1);
  });

  it('falls back safely to 0 degrees when headingDeg is non-finite', () => {
    render(
      <TourHud
        cityName="Paris"
        discoveredCount={0}
        totalLandmarks={3}
        headingDeg={Number.NaN}
        onResetDrone={vi.fn()}
        onInputChange={vi.fn()}
      />,
    );

    expect(screen.getByLabelText('Compass heading 0 degrees')).toBeInTheDocument();
  });
});
