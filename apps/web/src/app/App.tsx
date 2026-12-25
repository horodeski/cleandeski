import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { useLiveUpdates } from '../api/hooks';
import { PortasPage } from '../features/portas/PortasPage';
import { BacklogPage } from '../features/backlog/BacklogPage';
import { ListaPage } from '../features/lista/ListaPage';
import { IssuePage } from '../features/issue/IssuePage';
import { TimePage } from '../features/time/TimePage';
import { DiarioPage } from '../features/diario/DiarioPage';
import { ConectarPage } from '../features/conectar/ConectarPage';
import { PadroesPage } from '../features/padroes/PadroesPage';
import { TourProvider } from '../features/tour/TourProvider';

function Live() { useLiveUpdates(); return null; }

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={<PortasPage />} />
      <Route path="/conectar" element={<ConectarPage />} />
      <Route path="/padroes" element={<PadroesPage />} />
      <Route path="/backlog/:n?" element={<BacklogPage />} />
      {/* Endereços de quando eram duas telas. */}
      <Route path="/refinar/:n?" element={<Navigate to="/backlog" replace />} />
      <Route path="/priorizar" element={<Navigate to="/backlog" replace />} />
      <Route path="/planos" element={<ListaPage door={2} />} />
      <Route path="/construcao" element={<ListaPage door={3} />} />
      <Route path="/previas" element={<Navigate to="/construcao" replace />} />
      <Route path="/issue/:n" element={<IssuePage />} />
      <Route path="/time" element={<TimePage />} />
      <Route path="/documentacao" element={<DiarioPage />} />
      <Route path="/diario" element={<Navigate to="/documentacao" replace />} />
    </Routes>
  );
}

export function App() {
  const qc = new QueryClient({ defaultOptions: { queries: { refetchOnWindowFocus: true, staleTime: 2000 } } });
  return (
    <QueryClientProvider client={qc}>
      <BrowserRouter><Live /><TourProvider><AppRoutes /></TourProvider></BrowserRouter>
    </QueryClientProvider>
  );
}
