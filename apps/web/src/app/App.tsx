import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { api } from '../api/client';
import { PrimeiraVez } from '../features/primeira-vez/PrimeiraVez';
import { useLiveUpdates } from '../api/hooks';
import { PortasPage } from '../features/portas/PortasPage';
import { ListaPage } from '../features/lista/ListaPage';
import { IssuePage } from '../features/issue/IssuePage';
import { NovaPage } from '../features/folha/NovaPage';
import { RefinarPage } from '../features/folha/RefinarPage';
import { TimePage } from '../features/time/TimePage';
import { DocsPage } from '../features/docs/DocsPage';
import { ConfiguracoesPage } from '../features/configuracoes/ConfiguracoesPage';
import { Avisos } from '../features/avisos/Avisos';
import { DadosPage } from '../features/dados/DadosPage';
import { ComecarPage } from '../features/comecar/ComecarPage';
import { TarefasPage } from '../features/tarefas/TarefasPage';
import { PadroesPage } from '../features/padroes/PadroesPage';
import { TourProvider } from '../features/tour/TourProvider';

function Live() { useLiveUpdates(); return null; }

/** Sem repositório configurado, o app abre na primeira vez, sem barra lateral. `/primeira-vez` abre ela de novo, para ver. */
export function Portao({ children }: { children: ReactNode }) {
  const { data, isPending } = useQuery({ queryKey: ['setup'], queryFn: api.setup, retry: false, staleTime: Infinity });
  const { pathname } = useLocation();
  if (pathname === '/primeira-vez' || data?.needed) return <PrimeiraVez home={data?.home ?? ''} />;
  if (isPending) return null;
  return <>{children}</>;
}

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={<PortasPage />} />
      <Route path="/conectar" element={<ConfiguracoesPage />} />
      <Route path="/padroes" element={<PadroesPage />} />
      <Route path="/harness" element={<Navigate to="/time" replace />} />
      <Route path="/comecar" element={<ComecarPage />} />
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
      <Route path="/preferencias" element={<ConfiguracoesPage />} />
    </Routes>
  );
}

export function App() {
  const qc = new QueryClient({ defaultOptions: { queries: { refetchOnWindowFocus: true, staleTime: 2000 } } });
  return (
    <QueryClientProvider client={qc}>
      <BrowserRouter><Portao><Live /><TourProvider><AppRoutes /><Avisos /></TourProvider></Portao></BrowserRouter>
    </QueryClientProvider>
  );
}
