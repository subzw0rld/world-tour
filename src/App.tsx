import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { WorldTourView } from '@/components/WorldTourView';

export function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Navigate to="/city/paris" replace />} />
        <Route path="/city/:cityId" element={<WorldTourView />} />
        <Route path="*" element={<Navigate to="/city/paris" replace />} />
      </Routes>
    </BrowserRouter>
  );
}
