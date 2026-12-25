import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { useLiveUpdates } from '../api/hooks';
import { PortasPage } from '../features/portas/PortasPage';
import { RefinarPage } from '../features/refinar/RefinarPage';
import { PriorizarPage } from '../features/priorizar/PriorizarPage';
import { ListaPage } from '../features/lista/ListaPage';
import { IssuePage } from '../features/issue/IssuePage';
import { TimePage } from '../features/time/TimePage';
import { DiarioPage } from '../features/diario/DiarioPage';
import { ConectarPage } from '../features/conectar/ConectarPage';
import { TourProvider } from '../features/tour/TourProvider';

function Live() { useLiveUpdates(); return null; }

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={<PortasPage />} />
      <Route path="/conectar" element={<ConectarPage />} />
      <Route path="/refinar/:n?" element={<RefinarPage />} />
      <Route path="/priorizar" element={<PriorizarPage />} />
      <Route path="/planos" element={<ListaPage door={3} />} />
      <Route path="/construcao" element={<ListaPage door="dv" />} />
      <Route path="/previas" element={<ListaPage door={4} />} />
      <Route path="/issue/:n" element={<IssuePage />} />
      <Route path="/time" element={<TimePage />} />
      <Route path="/diario" element={<DiarioPage />} />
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
