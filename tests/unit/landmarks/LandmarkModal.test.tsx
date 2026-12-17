import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { LandmarkModal } from '@/components/landmarks/LandmarkModal';
import type { Landmark } from '@/types/city';

const EIFFEL: Landmark = {
  id: 'eiffel-tower',
  name: 'Eiffel Tower',
  category: 'Monument',
  meshName: 'Landmark_EiffelTower',
  position: [0, 35, 0],
  triggerRadius: 60,
  shortSummary: "An iconic iron lattice tower built for the 1889 World's Fair.",
  detailedDescription:
    'Designed by Gustave Eiffel, this 330-meter-tall tower was once the tallest man-made structure in the world.',
  funFacts: [
    'It takes 60 tons of paint every 7 years to keep it from rusting.',
    'There are 1,665 steps to reach the very top.',
  ],
  yearBuilt: 1889,
  imageUrl: '/images/landmarks/eiffel-tower.webp',
};

describe('LandmarkModal (Task 4.3)', () => {
  it('renders landmark facts, yearBuilt, image, and discovered progress count', () => {
    const onClose = vi.fn();

    render(
      <LandmarkModal
        landmark={EIFFEL}
        open={true}
        discoveredCount={1}
        totalLandmarks={3}
        onClose={onClose}
      />,
    );

    expect(screen.getByRole('heading', { level: 1, name: 'Eiffel Tower' })).toBeInTheDocument();
    expect(screen.getByText('Monument')).toBeInTheDocument();
    expect(screen.getByText('Built in 1889')).toBeInTheDocument();
    expect(screen.getByText('Discovered (1 / 3)')).toBeInTheDocument();
    expect(screen.getByText(/iconic iron lattice tower/i)).toBeInTheDocument();
    expect(screen.getByText(/60 tons of paint/i)).toBeInTheDocument();
    expect(screen.getByText(/1,665 steps/i)).toBeInTheDocument();
    expect(screen.getByAltText('Eiffel Tower')).toHaveAttribute(
      'src',
      '/images/landmarks/eiffel-tower.webp',
    );

    fireEvent.click(screen.getByRole('button', { name: /keep flying/i }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('handles missing optional fields (empty funFacts, missing yearBuilt, missing imageUrl) cleanly', () => {
    const minimalLandmark: Landmark = {
      id: 'mystery-plaza',
      name: 'Mystery Plaza',
      category: 'Park',
      meshName: 'Landmark_MysteryPlaza',
      position: [10, 10, 10],
      triggerRadius: 40,
      shortSummary: 'A sunny gathering square.',
      detailedDescription: 'People gather here to play music and relax.',
      funFacts: [],
    };

    render(
      <LandmarkModal
        landmark={minimalLandmark}
        open={true}
        discoveredCount={2}
        totalLandmarks={5}
        onClose={vi.fn()}
      />,
    );

    expect(screen.getByRole('heading', { level: 1, name: 'Mystery Plaza' })).toBeInTheDocument();
    expect(screen.queryByText(/built in/i)).not.toBeInTheDocument();
    expect(screen.getByTestId('landmark-image-fallback')).toBeInTheDocument();
    expect(screen.getByText(/keep flying around the city to discover more stories/i)).toBeInTheDocument();
  });

  it('falls back gracefully when imageUrl fails to load', () => {
    render(
      <LandmarkModal
        landmark={EIFFEL}
        open={true}
        discoveredCount={1}
        totalLandmarks={3}
        onClose={vi.fn()}
      />,
    );

    const img = screen.getByAltText('Eiffel Tower');
    fireEvent.error(img);

    expect(screen.queryByAltText('Eiffel Tower')).not.toBeInTheDocument();
    expect(screen.getByTestId('landmark-image-fallback')).toBeInTheDocument();
  });

  it('handles rapid open/close and native close/Escape spamming without errors or duplicate callbacks', () => {
    const onClose = vi.fn();

    const { container, rerender } = render(
      <LandmarkModal
        landmark={EIFFEL}
        open={true}
        discoveredCount={1}
        totalLandmarks={3}
        onClose={onClose}
      />,
    );

    const dialog = container.querySelector('dialog');
    expect(dialog).not.toBeNull();

    // Simulate Escape / native close event
    fireEvent(dialog!, new Event('close'));
    expect(onClose).toHaveBeenCalledTimes(1);

    // Rerender closed and spam close events -> should NOT fire onClose again
    rerender(
      <LandmarkModal
        landmark={EIFFEL}
        open={false}
        discoveredCount={1}
        totalLandmarks={3}
        onClose={onClose}
      />,
    );

    fireEvent(dialog!, new Event('close'));
    fireEvent(dialog!, new Event('close'));
    expect(onClose).toHaveBeenCalledTimes(1);

    // Reopen cleanly
    rerender(
      <LandmarkModal
        landmark={EIFFEL}
        open={true}
        discoveredCount={1}
        totalLandmarks={3}
        onClose={onClose}
      />,
    );
    expect(dialog!.hasAttribute('open')).toBe(true);
  });

  it('supports light-dismiss fallback when clicking outside the dialog rect', () => {
    const onClose = vi.fn();

    const { container } = render(
      <LandmarkModal
        landmark={EIFFEL}
        open={true}
        discoveredCount={1}
        totalLandmarks={3}
        onClose={onClose}
      />,
    );

    const dialog = container.querySelector('dialog')!;
    vi.spyOn(dialog, 'getBoundingClientRect').mockReturnValue({
      left: 100,
      top: 100,
      right: 500,
      bottom: 500,
      width: 400,
      height: 400,
      x: 100,
      y: 100,
      toJSON: () => {},
    });

    const dispatchPointer = (type: 'pointerdown' | 'pointerup', clientX: number, clientY: number) => {
      fireEvent(
        dialog,
        new MouseEvent(type, { bubbles: true, cancelable: true, clientX, clientY }),
      );
    };

    // Click inside should NOT close
    dispatchPointer('pointerdown', 250, 250);
    dispatchPointer('pointerup', 250, 250);
    expect(onClose).not.toHaveBeenCalled();

    // Press and release outside (on backdrop) SHOULD close
    dispatchPointer('pointerdown', 20, 20);
    dispatchPointer('pointerup', 20, 20);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('returns null when landmark is null', () => {
    const { container } = render(
      <LandmarkModal
        landmark={null}
        open={false}
        discoveredCount={0}
        totalLandmarks={3}
        onClose={vi.fn()}
      />,
    );

    expect(container.firstChild).toBeNull();
  });
});
