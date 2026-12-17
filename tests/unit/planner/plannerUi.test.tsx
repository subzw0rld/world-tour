import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import HomePage from '@/app/page';
import PlannerPage from '@/app/planner/page';
import { CityPlannerClient } from '@/components/planner/CityPlannerClient';

const notFoundMock = vi.fn(() => {
  throw new Error('NEXT_NOT_FOUND');
});

vi.mock('next/navigation', () => ({
  notFound: () => notFoundMock(),
}));

describe('City Planner isolation & UI', () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    delete process.env.ENABLE_CITY_PLANNER;
    notFoundMock.mockClear();
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    vi.restoreAllMocks();
  });

  it('contains zero links or references to /planner in the player-facing HomePage', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ cities: [] }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    );

    const { container } = render(<HomePage />);
    await waitFor(() => {
      expect(screen.getByText(/no cities ready to fly yet/i)).toBeInTheDocument();
    });
    expect(container.innerHTML.toLowerCase()).not.toContain('planner');
    expect(screen.queryByRole('link', { name: /planner/i })).toBeNull();
  });

  it('triggers Next.js 404 notFound() on /planner when ENABLE_CITY_PLANNER is not true', () => {
    expect(() => PlannerPage()).toThrow('NEXT_NOT_FOUND');
    expect(notFoundMock).toHaveBeenCalledTimes(1);
  });

  it('renders the City Planner workspace when ENABLE_CITY_PLANNER is true', () => {
    process.env.ENABLE_CITY_PLANNER = 'true';
    render(PlannerPage());
    expect(screen.getByRole('heading', { name: /city planner mode/i })).toBeInTheDocument();
  });

  it('submits an uploaded image and renders the generated city result', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          city: {
            id: 'venice',
            name: 'Venice',
            country: 'Italy',
            landmarks: [
              {
                id: 'st-marks',
                name: "St. Mark's Square",
                category: 'Historic',
                meshName: 'Landmark_StMarksSquare',
                position: [0, 25, 0],
                triggerRadius: 55,
                shortSummary: 'Historic square.',
                detailedDescription: 'Famous Venice plaza.',
                funFacts: ['Known for pigeons.'],
              },
            ],
          },
          poiMarkers: { 'st-marks': { x: 0.5, y: 0.5 } },
          modelPath: '/models/venice-compressed.glb',
          jsonPath: '/data/cities/venice.json',
        }),
        { status: 201, headers: { 'content-type': 'application/json' } },
      ),
    );

    render(<CityPlannerClient />);

    const fileInput = screen.getByLabelText(/city reference image/i);
    const file = new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], 'venice.png', {
      type: 'image/png',
    });
    fireEvent.change(fileInput, { target: { files: [file] } });
    fireEvent.change(screen.getByLabelText(/city name/i), { target: { value: 'Venice' } });
    fireEvent.change(screen.getByLabelText(/country/i), { target: { value: 'Italy' } });
    fireEvent.change(screen.getByLabelText(/admin key/i), { target: { value: 'secret-key' } });

    fireEvent.click(screen.getByRole('button', { name: /generate 3d city/i }));

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /exported: venice/i })).toBeInTheDocument();
      expect(screen.getByText(/\/models\/venice-compressed\.glb/i)).toBeInTheDocument();
    });
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/planner/generate',
      expect.objectContaining({
        method: 'POST',
        headers: { 'x-planner-key': 'secret-key' },
      }),
    );
  });

  it('shows a validation error if submitted without selecting an image', () => {
    render(<CityPlannerClient />);
    fireEvent.click(screen.getByRole('button', { name: /generate 3d city/i }));
    expect(screen.getByRole('alert')).toHaveTextContent(/please select a city reference image/i);
  });

  it('shows a clean error alert when the planner API fails or rejects the upload', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ error: 'Corrupted image file.', code: 'CORRUPTED_IMAGE' }), {
        status: 400,
        headers: { 'content-type': 'application/json' },
      }),
    );

    render(<CityPlannerClient />);
    const fileInput = screen.getByLabelText(/city reference image/i);
    const file = new File(['bad'], 'bad.png', { type: 'image/png' });
    fireEvent.change(fileInput, { target: { files: [file] } });
    fireEvent.click(screen.getByRole('button', { name: /generate 3d city/i }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/corrupted image file/i);
    });
  });

  it('handles network exceptions cleanly without throwing', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValueOnce(new Error('Network down'));

    render(<CityPlannerClient />);
    const fileInput = screen.getByLabelText(/city reference image/i);
    const file = new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], 'rome.png', {
      type: 'image/png',
    });
    fireEvent.change(fileInput, { target: { files: [file] } });
    fireEvent.click(screen.getByRole('button', { name: /generate 3d city/i }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/network down/i);
    });
  });

  it('analyzes an uploaded image, lets the planner pin and edit POIs, and saves curated datapoints', async () => {
    const createObjectUrlSpy = vi.fn(() => 'blob:mock-shanghai');
    const revokeObjectUrlSpy = vi.fn();
    Object.defineProperty(URL, 'createObjectURL', {
      value: createObjectUrlSpy,
      writable: true,
      configurable: true,
    });
    Object.defineProperty(URL, 'revokeObjectURL', {
      value: revokeObjectUrlSpy,
      writable: true,
      configurable: true,
    });

    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            city: {
              id: 'shanghai',
              name: 'Shanghai',
              country: 'China',
              description: 'Explore Shanghai.',
              loadingTrivia: ['Shanghai Tower twists 120 degrees.'],
              landmarks: [
                {
                  id: 'oriental-pearl',
                  name: 'Oriental Pearl Tower',
                  category: 'Tower',
                  meshName: 'Landmark_OrientalPearlTower',
                  position: [-25, 55, -20],
                  triggerRadius: 55,
                  shortSummary: 'Pink sphere tower.',
                  detailedDescription: 'Iconic riverfront tower.',
                  funFacts: ['Has 11 spheres.'],
                  yearBuilt: 1994,
                },
              ],
            },
            poiMarkers: { 'oriental-pearl': { x: 0.4, y: 0.4 } },
            analysisMode: 'vision-ai',
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            city: {
              id: 'shanghai',
              name: 'Shanghai',
              country: 'China',
              description: 'Explore Shanghai.',
              loadingTrivia: ['Shanghai Tower twists 120 degrees.'],
              landmarks: [
                {
                  id: 'oriental-pearl',
                  name: 'Oriental Pearl TV Tower',
                  category: 'Tower',
                  meshName: 'Landmark_OrientalPearlTvTower',
                  position: [-25, 55, -20],
                  triggerRadius: 55,
                  shortSummary: 'Pink sphere tower.',
                  detailedDescription: 'Iconic riverfront tower.',
                  funFacts: ['Has 11 spheres.'],
                  yearBuilt: 1994,
                },
                {
                  id: 'shanghai-poi-2',
                  name: 'Point of Interest 2',
                  category: 'Landmark',
                  meshName: 'Landmark_PointOfInterest2',
                  position: [0, 25, 0],
                  triggerRadius: 55,
                  shortSummary: 'Pinned landmark.',
                  detailedDescription: 'Pinned landmark.',
                  funFacts: ['Pinned.'],
                },
              ],
            },
            modelPath: '/models/shanghai-compressed.glb',
            jsonPath: '/data/cities/shanghai.json',
          }),
          { status: 201, headers: { 'content-type': 'application/json' } },
        ),
      );

    render(<CityPlannerClient />);

    const fileInput = screen.getByLabelText(/city reference image/i);
    const file = new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], 'shanghai.png', {
      type: 'image/png',
    });
    fireEvent.change(fileInput, { target: { files: [file] } });
    fireEvent.change(screen.getByLabelText(/gemini vision api key/i), {
      target: { value: 'gem-key' },
    });

    fireEvent.click(screen.getByRole('button', { name: /analyze image & identify pois/i }));

    await waitFor(() => {
      expect(screen.getByText(/vision ai identified/i)).toBeInTheDocument();
      expect(screen.getByDisplayValue('Oriental Pearl Tower')).toBeInTheDocument();
    });

    // Edit the identified POI fields (name, category, position, year, summary, description, facts)
    fireEvent.change(screen.getByLabelText(/landmark name/i), {
      target: { value: 'Oriental Pearl TV Tower' },
    });
    fireEvent.change(screen.getByLabelText(/category/i), {
      target: { value: 'Monument' },
    });
    fireEvent.change(screen.getByLabelText(/3d x/i), { target: { value: '-26' } });
    fireEvent.change(screen.getByLabelText(/3d y/i), { target: { value: '58' } });
    fireEvent.change(screen.getByLabelText(/3d z/i), { target: { value: '-24' } });
    fireEvent.change(screen.getByLabelText(/year built/i), { target: { value: '1994' } });
    fireEvent.change(screen.getByLabelText(/year built/i), { target: { value: '' } });
    fireEvent.change(screen.getByLabelText(/short summary/i), {
      target: { value: 'Updated summary' },
    });
    fireEvent.change(screen.getByLabelText(/detailed description/i), {
      target: { value: 'Updated detailed description' },
    });
    fireEvent.change(screen.getByLabelText(/fun facts/i), {
      target: { value: 'Fact A\nFact B' },
    });

    // Click on the image canvas to pin a second POI, then add and remove a third POI
    const canvas = screen.getByTestId('poi-image-canvas');
    vi.spyOn(canvas, 'getBoundingClientRect').mockReturnValue({
      left: 0,
      top: 0,
      width: 200,
      height: 100,
      right: 200,
      bottom: 100,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    });
    fireEvent.click(canvas, { clientX: 120, clientY: 40 });
    fireEvent.click(screen.getByRole('button', { name: /\+ add poi/i }));
    fireEvent.click(screen.getByRole('button', { name: /remove poi/i }));

    // Select a POI via its map pin and via the list
    fireEvent.click(screen.getByRole('button', { name: /select poi oriental pearl tv tower/i }));
    fireEvent.click(screen.getByRole('button', { name: /2\. point of interest 2/i }));

    await waitFor(() => {
      expect(screen.getByText(/identified points of interest \(2\)/i)).toBeInTheDocument();
    });

    // Save curated POIs
    fireEvent.click(screen.getByRole('button', { name: /save city json & 3d model \(2 pois\)/i }));

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /exported: shanghai/i })).toBeInTheDocument();
    });

    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      '/api/planner/generate',
      expect.objectContaining({
        headers: { 'x-vision-api-key': 'gem-key' },
      }),
    );
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('shows errors cleanly when Analyze Image is clicked without a file or fails', async () => {
    render(<CityPlannerClient />);

    fireEvent.click(screen.getByRole('button', { name: /analyze image & identify pois/i }));
    expect(screen.getByRole('alert')).toHaveTextContent(/please select a city reference image/i);

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ error: 'Vision model unavailable' }), {
        status: 502,
        headers: { 'content-type': 'application/json' },
      }),
    );

    const fileInput = screen.getByLabelText(/city reference image/i);
    const file = new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], 'shanghai.png', {
      type: 'image/png',
    });
    fireEvent.change(fileInput, { target: { files: [file] } });
    fireEvent.click(screen.getByRole('button', { name: /analyze image & identify pois/i }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/vision model unavailable/i);
    });

    // Also test network failure during analyze and fallback mode badge
    vi.spyOn(globalThis, 'fetch')
      .mockRejectedValueOnce(new Error('Analyze network error'))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            city: {
              id: 'shanghai',
              name: 'Shanghai',
              country: 'China',
              description: 'Explore Shanghai.',
              loadingTrivia: [],
              landmarks: [
                {
                  id: 'custom-poi',
                  name: 'Custom Spot',
                  category: 'CustomCategory',
                  meshName: 'Landmark_CustomSpot',
                  position: [0, 25, 0],
                  triggerRadius: 55,
                  shortSummary: 'Summary.',
                  detailedDescription: 'Details.',
                  funFacts: ['Fact.'],
                },
              ],
            },
            analysisMode: 'fallback',
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        ),
      );

    fireEvent.click(screen.getByRole('button', { name: /analyze image & identify pois/i }));
    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/analyze network error/i);
    });

    fireEvent.click(screen.getByRole('button', { name: /analyze image & identify pois/i }));
    await waitFor(() => {
      expect(screen.getByText(/manual \/ fallback mode/i)).toBeInTheDocument();
    });
  });
});
