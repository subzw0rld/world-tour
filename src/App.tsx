import { lazy, Suspense } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { DeviceGuard } from '@/components/DeviceGuard';
import { LandingPage } from '@/components/LandingPage';

const WorldTourView = lazy(() => import('@/components/WorldTourView'));

function TourLoadingFallback() {
  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed inset-0 grid place-items-center bg-[#050b16] font-mono text-xs uppercase tracking-[0.2em] text-sky-300"
    >
      Initializing 3D Viewport...
    </div>
  );
}

export function App() {
  return (
    <DeviceGuard>
      <BrowserRouter>
        <Suspense fallback={<TourLoadingFallback />}>
          <Routes>
            <Route path="/" element={<LandingPage />} />
            <Route path="/city/:cityId" element={<WorldTourView />} />
            <Route path="/city/:cityId/:landmarkId" element={<WorldTourView />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
      </BrowserRouter>
    </DeviceGuard>
  );
}
