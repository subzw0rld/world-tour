'use client';

import { useCallback, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { useParams } from 'next/navigation';
import { TourHud } from '@/components/hud/TourHud';
import { LandmarkModal } from '@/components/landmarks/LandmarkModal';
import { CityPreloader } from '@/components/preloader/CityPreloader';
import { useAssetLoader } from '@/hooks/useAssetLoader';
import type { InputVector2D } from '@/lib/dronePhysics';
import type { Landmark } from '@/types/city';

const DynamicCitySceneCanvas = dynamic(
  () => import('@/components/scene/CitySceneCanvas').then((mod) => mod.CitySceneCanvas),
  { ssr: false },
);

export default function CityTourPage() {
  const params = useParams<{ cityId: string }>();
  const cityId = typeof params.cityId === 'string' ? params.cityId : '';
  const loader = useAssetLoader(cityId);

  const inputVectorRef = useRef<InputVector2D>({ x: 0, y: 0 });
  const [resetSignal, setResetSignal] = useState(0);
  const [headingDeg, setHeadingDeg] = useState(0);
  const [selectedLandmark, setSelectedLandmark] = useState<Landmark | null>(null);
  const [discoveredLandmarkIds, setDiscoveredLandmarkIds] = useState<Set<string>>(() => new Set());

  const handleInputChange = useCallback((vector: InputVector2D) => {
    inputVectorRef.current = vector;
  }, []);

  const handleResetDrone = useCallback(() => {
    inputVectorRef.current = { x: 0, y: 0 };
    setResetSignal((prev) => prev + 1);
  }, []);

  const handleSelectLandmark = useCallback((landmark: Landmark) => {
    inputVectorRef.current = { x: 0, y: 0 };
    setSelectedLandmark((current) => current ?? landmark);
    setDiscoveredLandmarkIds((prev) => {
      if (prev.has(landmark.id)) {
        return prev;
      }
      const next = new Set(prev);
      next.add(landmark.id);
      return next;
    });
  }, []);

  const handleCloseLandmarkModal = useCallback(() => {
    inputVectorRef.current = { x: 0, y: 0 };
    setSelectedLandmark(null);
  }, []);

  if (!loader.isReady || !loader.city) {
    return (
      <CityPreloader
        cityName={loader.city?.name ?? cityId}
        stage={loader.stage}
        progress={loader.progress}
        loadedMB={loader.loadedMB}
        totalMB={loader.totalMB}
        loadingTrivia={loader.city?.loadingTrivia}
        error={loader.error}
        onRetry={loader.retry}
      />
    );
  }

  const isModalOpen = selectedLandmark !== null;

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-slate-950">
      <DynamicCitySceneCanvas
        city={loader.city}
        cityModel={loader.scene}
        inputVectorRef={inputVectorRef}
        resetSignal={resetSignal}
        flightPaused={isModalOpen}
        selectedLandmarkId={selectedLandmark?.id ?? null}
        discoveredLandmarkIds={discoveredLandmarkIds}
        onSelectLandmark={handleSelectLandmark}
        onHeadingChange={setHeadingDeg}
      />
      <TourHud
        cityName={loader.city.name}
        discoveredCount={discoveredLandmarkIds.size}
        totalLandmarks={loader.city.landmarks.length}
        headingDeg={headingDeg}
        controlsDisabled={isModalOpen}
        onResetDrone={handleResetDrone}
        onInputChange={handleInputChange}
      />
      <LandmarkModal
        landmark={selectedLandmark}
        open={isModalOpen}
        discoveredCount={discoveredLandmarkIds.size}
        totalLandmarks={loader.city.landmarks.length}
        onClose={handleCloseLandmarkModal}
      />
    </main>
  );
}
