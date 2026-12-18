import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { DeviceGuard } from '@/components/DeviceGuard';
import { LandingPage } from '@/components/LandingPage';
import { WorldTourView } from '@/components/WorldTourView';

export function App() {
  return (
    <DeviceGuard>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<LandingPage />} />
          <Route path="/city/:cityId" element={<WorldTourView />} />
          <Route path="/city/:cityId/:landmarkId" element={<WorldTourView />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </DeviceGuard>
  );
}
