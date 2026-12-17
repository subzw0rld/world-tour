'use client';

import { useEffect, useState, type ChangeEvent, type FormEvent, type MouseEvent } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import {
  imageCoordsToWorldPosition,
  slugifyIdentifier,
  toMeshName,
  type PoiImageCoordinates,
} from '@/lib/planner/visionProvider';
import type { Landmark } from '@/lib/schemas/city';

interface AnalyzedCityResponse {
  city: {
    id: string;
    name: string;
    country: string;
    description: string;
    loadingTrivia: string[];
    landmarks: Landmark[];
  };
  poiMarkers?: Record<string, PoiImageCoordinates>;
  analysisMode?: 'vision-ai' | 'fallback';
}

interface GeneratedCityResponse extends AnalyzedCityResponse {
  modelPath: string;
  jsonPath: string;
}

const POI_CATEGORIES = [
  'Landmark',
  'Tower',
  'Skyscraper',
  'Monument',
  'Museum',
  'Historic',
  'Waterfront',
  'Bridge',
  'Park',
  'Architecture',
] as const;

export function CityPlannerClient() {
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [cityName, setCityName] = useState('');
  const [country, setCountry] = useState('');
  const [description, setDescription] = useState('');
  const [loadingTrivia, setLoadingTrivia] = useState<string[]>([]);
  const [adminKey, setAdminKey] = useState('');
  const [visionApiKey, setVisionApiKey] = useState('');

  const [landmarks, setLandmarks] = useState<Landmark[]>([]);
  const [poiMarkers, setPoiMarkers] = useState<Record<string, PoiImageCoordinates>>({});
  const [selectedPoiId, setSelectedPoiId] = useState<string | null>(null);
  const [analysisMode, setAnalysisMode] = useState<'vision-ai' | 'fallback' | null>(null);

  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [result, setResult] = useState<GeneratedCityResponse | null>(null);

  useEffect(() => {
    if (!selectedFile || typeof URL.createObjectURL !== 'function') {
      setPreviewUrl(null);
      return;
    }
    const objectUrl = URL.createObjectURL(selectedFile);
    setPreviewUrl(objectUrl);
    return () => {
      if (typeof URL.revokeObjectURL === 'function') {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [selectedFile]);

  const buildHeaders = (): Record<string, string> => {
    const headers: Record<string, string> = {};
    if (adminKey.trim()) {
      headers['x-planner-key'] = adminKey.trim();
    }
    if (visionApiKey.trim()) {
      headers['x-vision-api-key'] = visionApiKey.trim();
    }
    return headers;
  };

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0] ?? null;
    setSelectedFile(file);
    setErrorMessage(null);
    setResult(null);
    setLandmarks([]);
    setPoiMarkers({});
    setSelectedPoiId(null);
    setAnalysisMode(null);
  };

  const handleAnalyze = async () => {
    setErrorMessage(null);
    if (!selectedFile) {
      setErrorMessage('Please select a city reference image (PNG, JPEG, or WebP).');
      return;
    }

    setIsAnalyzing(true);
    try {
      const formData = new FormData();
      formData.append('image', selectedFile);
      formData.append('mode', 'analyze');
      if (cityName.trim()) formData.append('cityName', cityName.trim());
      if (country.trim()) formData.append('country', country.trim());

      const response = await fetch('/api/planner/generate', {
        method: 'POST',
        body: formData,
        headers: buildHeaders(),
      });

      const payload = (await response.json()) as
        | AnalyzedCityResponse
        | { error?: string; code?: string };

      if (!response.ok || !('city' in payload)) {
        const message =
          'error' in payload && typeof payload.error === 'string'
            ? payload.error
            : 'Failed to analyze image for points of interest.';
        setErrorMessage(message);
        return;
      }

      setCityName(payload.city.name);
      setCountry(payload.city.country);
      setDescription(payload.city.description);
      setLoadingTrivia(payload.city.loadingTrivia ?? []);
      setLandmarks(payload.city.landmarks);
      setPoiMarkers(payload.poiMarkers ?? {});
      setSelectedPoiId(payload.city.landmarks[0]?.id ?? null);
      setAnalysisMode(payload.analysisMode ?? 'fallback');
      setResult(null);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unexpected network error.';
      setErrorMessage(message);
    } finally {
      setIsAnalyzing(false);
    }
  };

  const addPoiAtCoords = (coords: PoiImageCoordinates) => {
    const nextIndex = landmarks.length + 1;
    const baseName = `Point of Interest ${nextIndex}`;
    let id = slugifyIdentifier(`${cityName || 'city'}-poi-${nextIndex}`, `poi-${nextIndex}`);
    while (landmarks.some((l) => l.id === id)) {
      id = `${id}-${Math.floor(Math.random() * 1000)}`;
    }

    const newLandmark: Landmark = {
      id,
      name: baseName,
      category: 'Landmark',
      meshName: toMeshName(baseName, nextIndex - 1),
      position: imageCoordsToWorldPosition(coords.x, coords.y, 25),
      triggerRadius: 55,
      shortSummary: `Notable landmark pinned on the ${cityName || 'city'} reference image.`,
      detailedDescription: `Point of interest mapped in City Planner Mode for ${cityName || 'this city'}.`,
      funFacts: [`Pinned at (${Math.round(coords.x * 100)}%, ${Math.round(coords.y * 100)}%) in the reference view.`],
    };

    setLandmarks((prev) => [...prev, newLandmark]);
    setPoiMarkers((prev) => ({ ...prev, [id]: coords }));
    setSelectedPoiId(id);
  };

  const handleImageClick = (event: MouseEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const x = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
    const y = Math.min(1, Math.max(0, (event.clientY - rect.top) / rect.height));
    addPoiAtCoords({
      x: Math.round(x * 100) / 100,
      y: Math.round(y * 100) / 100,
    });
  };

  const updateLandmark = (id: string, patch: Partial<Landmark>) => {
    setLandmarks((prev) =>
      prev.map((item, idx) => {
        if (item.id !== id) return item;
        const updated = { ...item, ...patch };
        if (patch.name !== undefined && patch.name.trim()) {
          updated.meshName = toMeshName(patch.name, idx);
        }
        return updated;
      }),
    );
  };

  const removeLandmark = (id: string) => {
    setLandmarks((prev) => {
      const next = prev.filter((item) => item.id !== id);
      if (selectedPoiId === id) {
        setSelectedPoiId(next[0]?.id ?? null);
      }
      return next;
    });
    setPoiMarkers((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrorMessage(null);

    if (!selectedFile) {
      setErrorMessage('Please select a city reference image (PNG, JPEG, or WebP).');
      return;
    }

    setIsSubmitting(true);
    try {
      const formData = new FormData();
      formData.append('image', selectedFile);
      if (cityName.trim()) {
        formData.append('cityName', cityName.trim());
      }
      if (country.trim()) {
        formData.append('country', country.trim());
      }
      if (description.trim()) {
        formData.append('description', description.trim());
      }
      if (loadingTrivia.length > 0) {
        formData.append('loadingTrivia', JSON.stringify(loadingTrivia));
      }
      if (landmarks.length > 0) {
        formData.append('landmarks', JSON.stringify(landmarks));
      }

      const response = await fetch('/api/planner/generate', {
        method: 'POST',
        body: formData,
        headers: buildHeaders(),
      });

      const payload = (await response.json()) as
        | GeneratedCityResponse
        | { error?: string; code?: string };

      if (!response.ok) {
        const message =
          'error' in payload && typeof payload.error === 'string'
            ? payload.error
            : 'Failed to generate city assets.';
        setErrorMessage(message);
        setResult(null);
        return;
      }

      const exported = payload as GeneratedCityResponse;
      setResult(exported);
      const fullLandmarks = (exported.city.landmarks ?? []).filter(
        (l): l is Landmark => Array.isArray(l.position) && l.position.length === 3,
      );
      if (fullLandmarks.length > 0 && landmarks.length === 0) {
        setLandmarks(fullLandmarks);
        setPoiMarkers(exported.poiMarkers ?? {});
        setSelectedPoiId(fullLandmarks[0]?.id ?? null);
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unexpected network error.';
      setErrorMessage(message);
      setResult(null);
    } finally {
      setIsSubmitting(false);
    }
  };

  const parseAxis = (raw: string): number => {
    const parsed = Number(raw);
    return Number.isFinite(parsed) ? parsed : 0;
  };

  const activePoi = landmarks.find((l) => l.id === selectedPoiId) ?? null;

  return (
    <main className="mx-auto max-w-5xl space-y-6 p-8">
      <div className="space-y-2">
        <Badge>Internal Admin Tool</Badge>
        <h1 className="text-3xl font-bold tracking-tight">City Planner Mode</h1>
        <p className="text-sm text-muted-foreground">
          Upload a city reference image to identify buildings and landmarks, refine their
          datapoints, and export standardized 3D `.glb` and `.json` assets.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Image-to-3D City Generator</CardTitle>
          <CardDescription>
            Accepted formats: PNG, JPEG, or WebP (max 10 MB). Analyze the image to auto-detect POIs
            or click directly on the image to pin landmarks before saving.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="planner-image" className="text-sm font-medium">
                City Reference Image
              </label>
              <Input
                id="planner-image"
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={handleFileChange}
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label htmlFor="planner-city-name" className="text-sm font-medium">
                  City Name (optional)
                </label>
                <Input
                  id="planner-city-name"
                  type="text"
                  placeholder="e.g., Shanghai"
                  value={cityName}
                  onChange={(e) => setCityName(e.target.value)}
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="planner-country" className="text-sm font-medium">
                  Country (optional)
                </label>
                <Input
                  id="planner-country"
                  type="text"
                  placeholder="e.g., China"
                  value={country}
                  onChange={(e) => setCountry(e.target.value)}
                />
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label htmlFor="planner-secret" className="text-sm font-medium">
                  Admin Key (if required)
                </label>
                <Input
                  id="planner-secret"
                  type="password"
                  placeholder="Optional x-planner-key"
                  value={adminKey}
                  onChange={(e) => setAdminKey(e.target.value)}
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="planner-vision-key" className="text-sm font-medium">
                  Gemini Vision API Key (optional)
                </label>
                <Input
                  id="planner-vision-key"
                  type="password"
                  placeholder="Uses GEMINI_API_KEY env if blank"
                  value={visionApiKey}
                  onChange={(e) => setVisionApiKey(e.target.value)}
                />
              </div>
            </div>

            {previewUrl ? (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium">
                    Interactive POI Map (click image to pin a landmark)
                  </span>
                  {analysisMode ? (
                    <Badge>
                      {analysisMode === 'vision-ai'
                        ? 'Vision AI Identified'
                        : 'Manual / Fallback Mode (set GEMINI_API_KEY for AI detection)'}
                    </Badge>
                  ) : null}
                </div>

                <div
                  data-testid="poi-image-canvas"
                  onClick={handleImageClick}
                  className="relative cursor-crosshair overflow-hidden rounded-lg border bg-muted"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={previewUrl}
                    alt="Uploaded city reference preview"
                    className="block max-h-[420px] w-full object-contain select-none"
                  />
                  {landmarks.map((poi, index) => {
                    const marker = poiMarkers[poi.id];
                    if (!marker) return null;
                    const isSelected = poi.id === selectedPoiId;
                    return (
                      <button
                        key={poi.id}
                        type="button"
                        aria-label={`Select POI ${poi.name}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedPoiId(poi.id);
                        }}
                        style={{
                          left: `${marker.x * 100}%`,
                          top: `${marker.y * 100}%`,
                        }}
                        className={`absolute flex h-7 w-7 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 text-xs font-bold shadow transition-transform ${
                          isSelected
                            ? 'scale-115 border-white bg-primary text-primary-foreground'
                            : 'border-white bg-amber-500 text-slate-950 hover:scale-110'
                        }`}
                        title={poi.name}
                      >
                        {index + 1}
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : null}

            {errorMessage ? (
              <div
                role="alert"
                className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive"
              >
                {errorMessage}
              </div>
            ) : null}

            <div className="flex flex-wrap gap-3">
              <Button
                type="button"
                variant="secondary"
                disabled={isAnalyzing || isSubmitting}
                onClick={handleAnalyze}
              >
                {isAnalyzing ? 'Identifying POIs...' : 'Analyze Image & Identify POIs'}
              </Button>

              <Button type="submit" disabled={isSubmitting || isAnalyzing}>
                {isSubmitting
                  ? 'Saving City Assets...'
                  : landmarks.length > 0
                    ? `Save City JSON & 3D Model (${landmarks.length} POIs)`
                    : 'Generate 3D City'}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {landmarks.length > 0 ? (
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0">
            <div>
              <CardTitle>Identified Points of Interest ({landmarks.length})</CardTitle>
              <CardDescription>
                Review and edit landmark datapoints before writing them to the city JSON file.
              </CardDescription>
            </div>
            <Button
              type="button"
              variant="outline"
              onClick={() => addPoiAtCoords({ x: 0.5, y: 0.5 })}
            >
              + Add POI
            </Button>
          </CardHeader>
          <CardContent className="grid gap-6 md:grid-cols-[240px_1fr]">
            <ul className="space-y-2" aria-label="Identified POI list">
              {landmarks.map((poi, idx) => (
                <li key={poi.id}>
                  <button
                    type="button"
                    onClick={() => setSelectedPoiId(poi.id)}
                    className={`flex w-full items-center justify-between rounded-md border px-3 py-2 text-left text-sm transition ${
                      poi.id === selectedPoiId
                        ? 'border-primary bg-primary/10 font-medium'
                        : 'hover:bg-muted'
                    }`}
                  >
                    <span className="truncate">
                      {idx + 1}. {poi.name}
                    </span>
                    <Badge className="ml-2 shrink-0 text-[10px]">
                      {poi.category}
                    </Badge>
                  </button>
                </li>
              ))}
            </ul>

            {activePoi ? (
              <div className="space-y-3 rounded-lg border p-4">
                <div className="flex items-center justify-between">
                  <h3 className="font-semibold">Edit Datapoint: {activePoi.name}</h3>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => removeLandmark(activePoi.id)}
                  >
                    Remove POI
                  </Button>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1">
                    <label htmlFor="poi-name" className="text-xs font-medium">
                      Landmark Name
                    </label>
                    <Input
                      id="poi-name"
                      value={activePoi.name}
                      onChange={(e) => updateLandmark(activePoi.id, { name: e.target.value })}
                    />
                  </div>
                  <div className="space-y-1">
                    <label htmlFor="poi-category" className="text-xs font-medium">
                      Category
                    </label>
                    <select
                      id="poi-category"
                      value={activePoi.category}
                      onChange={(e) => updateLandmark(activePoi.id, { category: e.target.value })}
                      className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-xs"
                    >
                      {POI_CATEGORIES.map((cat) => (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      ))}
                      {!POI_CATEGORIES.includes(
                        activePoi.category as (typeof POI_CATEGORIES)[number],
                      ) ? (
                        <option value={activePoi.category}>{activePoi.category}</option>
                      ) : null}
                    </select>
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-4">
                  <div className="space-y-1">
                    <label htmlFor="poi-x" className="text-xs font-medium">
                      3D X
                    </label>
                    <Input
                      id="poi-x"
                      type="number"
                      step="0.5"
                      value={activePoi.position[0]}
                      onChange={(e) =>
                        updateLandmark(activePoi.id, {
                          position: [
                            parseAxis(e.target.value),
                            activePoi.position[1],
                            activePoi.position[2],
                          ],
                        })
                      }
                    />
                  </div>
                  <div className="space-y-1">
                    <label htmlFor="poi-y" className="text-xs font-medium">
                      3D Y (Height)
                    </label>
                    <Input
                      id="poi-y"
                      type="number"
                      step="0.5"
                      value={activePoi.position[1]}
                      onChange={(e) =>
                        updateLandmark(activePoi.id, {
                          position: [
                            activePoi.position[0],
                            parseAxis(e.target.value),
                            activePoi.position[2],
                          ],
                        })
                      }
                    />
                  </div>
                  <div className="space-y-1">
                    <label htmlFor="poi-z" className="text-xs font-medium">
                      3D Z
                    </label>
                    <Input
                      id="poi-z"
                      type="number"
                      step="0.5"
                      value={activePoi.position[2]}
                      onChange={(e) =>
                        updateLandmark(activePoi.id, {
                          position: [
                            activePoi.position[0],
                            activePoi.position[1],
                            parseAxis(e.target.value),
                          ],
                        })
                      }
                    />
                  </div>
                  <div className="space-y-1">
                    <label htmlFor="poi-year" className="text-xs font-medium">
                      Year Built
                    </label>
                    <Input
                      id="poi-year"
                      type="number"
                      placeholder="Optional"
                      value={activePoi.yearBuilt ?? ''}
                      onChange={(e) => {
                        const val = e.target.value.trim();
                        updateLandmark(activePoi.id, {
                          yearBuilt: val ? Number.parseInt(val, 10) : undefined,
                        });
                      }}
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <label htmlFor="poi-summary" className="text-xs font-medium">
                    Short Summary
                  </label>
                  <Input
                    id="poi-summary"
                    value={activePoi.shortSummary}
                    onChange={(e) =>
                      updateLandmark(activePoi.id, { shortSummary: e.target.value })
                    }
                  />
                </div>

                <div className="space-y-1">
                  <label htmlFor="poi-description" className="text-xs font-medium">
                    Detailed Description
                  </label>
                  <textarea
                    id="poi-description"
                    rows={2}
                    value={activePoi.detailedDescription}
                    onChange={(e) =>
                      updateLandmark(activePoi.id, { detailedDescription: e.target.value })
                    }
                    className="flex w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-xs"
                  />
                </div>

                <div className="space-y-1">
                  <label htmlFor="poi-facts" className="text-xs font-medium">
                    Fun Facts (one per line)
                  </label>
                  <textarea
                    id="poi-facts"
                    rows={2}
                    value={activePoi.funFacts.join('\n')}
                    onChange={(e) =>
                      updateLandmark(activePoi.id, {
                        funFacts: e.target.value
                          .split('\n')
                          .map((line) => line.trim())
                          .filter(Boolean),
                      })
                    }
                    className="flex w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-xs"
                  />
                </div>
              </div>
            ) : null}
          </CardContent>
        </Card>
      ) : null}

      {result ? (
        <Card>
          <CardHeader>
            <CardTitle>
              Exported: {result.city.name} ({result.city.country})
            </CardTitle>
            <CardDescription>
              Saved validated city metadata and 3D rendition assets.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <div>
              <span className="font-medium">JSON Path:</span> <code>{result.jsonPath}</code>
            </div>
            <div>
              <span className="font-medium">3D Model Path:</span> <code>{result.modelPath}</code>
            </div>
            <div className="space-y-1">
              <span className="font-medium">
                Identified Landmarks ({result.city.landmarks.length}):
              </span>
              <ul className="list-disc pl-5">
                {result.city.landmarks.map((landmark) => (
                  <li key={landmark.id}>
                    {landmark.name} ({landmark.category})
                  </li>
                ))}
              </ul>
            </div>
          </CardContent>
        </Card>
      ) : null}
    </main>
  );
}
