import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { useLiveUpdates } from '../api/hooks';
import { PortasPage } from '../features/portas/PortasPage';
import { ListaPage } from '../features/lista/ListaPage';
import { IssuePage } from '../features/issue/IssuePage';
import { NovaPage } from '../features/folha/NovaPage';
import { RefinarPage } from '../features/folha/RefinarPage';
import { TimePage } from '../features/time/TimePage';
import { DadosPage } from '../features/dados/DadosPage';
import { DocsPage } from '../features/docs/DocsPage';
import { PreferenciasPage } from '../features/preferencias/PreferenciasPage';
import { TarefasPage } from '../features/tarefas/TarefasPage';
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
      <Route path="/nova" element={<NovaPage />} />
      <Route path="/refinar/:n" element={<RefinarPage />} />
      {/* Endereços de telas que mudaram. A antiga ordem de prioridade virou o quadro do backlog. */}
      <Route path="/backlog/:n?" element={<Navigate to="/?quadro=aberto" replace />} />
      <Route path="/refinar" element={<Navigate to="/" replace />} />
      <Route path="/priorizar" element={<Navigate to="/?quadro=aberto" replace />} />
      <Route path="/planos" element={<ListaPage door={2} />} />
      <Route path="/construcao" element={<ListaPage door={3} />} />
      <Route path="/previas" element={<Navigate to="/construcao" replace />} />
      <Route path="/issue/:n" element={<IssuePage />} />
      <Route path="/time" element={<TimePage />} />
      <Route path="/tarefas" element={<TarefasPage />} />
      <Route path="/documentacao" element={<DocsPage />} />
      <Route path="/dados" element={<DadosPage />} />
      <Route path="/diario" element={<Navigate to="/dados" replace />} />
      <Route path="/preferencias" element={<PreferenciasPage />} />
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
