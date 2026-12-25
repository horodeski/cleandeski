import type { ReactElement } from 'react';
import { render } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import type { Overview, State } from '@cleandeski/shared';

export function renderAt(path: string, routePath: string, el: ReactElement) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[path]}><Routes><Route path={routePath} element={el} /><Route path="*" element={<div>outra tela</div>} /></Routes></MemoryRouter>
    </QueryClientProvider>,
  );
}

export function fakeState(patch: Partial<State> = {}): State {
  return {
    settings: { repo: 'horodeski/workspace', repoPath: '/ws', goals: ['Praticar testes E2E'], capacity: 4, maxSuggestionsPerWeek: 3, roles: { po: { enabled: true, model: 'big' }, sm: { enabled: true, model: 'fast' }, tl: { enabled: true, model: 'big' }, dv: { enabled: true, model: 'fast' }, qa: { enabled: true, model: 'big' } } },
    issues: [
      { number: 40, title: 'Melhorar o campo de hora', body: 'ruim de usar', labels: [], state: 'open', url: 'u', createdAt: '' },
      { number: 23, title: 'Testes E2E com Playwright', body: '', labels: [], state: 'open', url: 'u', createdAt: '' },
      { number: 22, title: 'PUT de anexos', body: '', labels: ['bug'], state: 'open', url: 'u', createdAt: '' },
    ],
    proposals: {
      40: { issue: 40, status: 'pending', title: 'Campo de hora que só aceita horário válido', observation: 'Texto livre.', problem: 'Aceita 25:99.', criteria: ['Só aceita 00:00 a 23:59', 'Teclado numérico no celular'], files: ['ActivityForm.tsx'], size: 'P', goal: 'Acessibilidade', questions: [{ id: 'q1', text: 'Formato de 24 h?', options: ['Sim', 'Seguir o sistema'], recommended: 0 }], answers: {}, updatedAt: '' },
    },
    backlog: { order: [22, 40, 23], reasons: { 23: 'treina E2E' }, goals: {}, suggestion: null, week: [] },
    plans: {}, runs: {}, reviews: {}, decisions: [], usage: [], syncedAt: '2026-12-24T10:00:00Z',
    ...patch,
  };
}

export function fakeOverview(patch: Partial<Overview> = {}): Overview {
  return {
    doors: [
      { n: 1, title: 'para refinar', role: 'po', count: 1, items: [{ issue: 40, title: 'Melhorar o campo de hora', sub: 'proposta pronta · 1 pergunta' }] },
      { n: 2, title: 'para priorizar', role: 'sm', count: 0, items: [] },
      { n: 3, title: 'plano para aprovar', role: 'tl', count: 0, items: [] },
      { n: 4, title: 'prévia para testar', role: 'qa', count: 2, items: [{ issue: 33, title: 'Pomodoro', sub: 'checklist 1 / 6' }] },
    ],
    running: [{ issue: 22, phase: 'build', status: 'working', role: 'dv', note: 'Editou attachments.ts', log: [], updatedAt: '' }],
    week: [22], capacity: 4, agents: 'mock', repo: 'horodeski/workspace', syncedAt: '2026-12-24T10:00:00Z',
    ...patch,
  };
}
