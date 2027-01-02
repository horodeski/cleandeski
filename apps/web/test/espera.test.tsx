import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Plan, State } from '@cleandeski/shared';
import { fakeOverview, fakeState, renderAt } from './render';

const api = vi.hoisted(() => ({ overview: vi.fn(), state: vi.fn(), freeDep: vi.fn(), sync: vi.fn(), takeToRefine: vi.fn(), setWeek: vi.fn(), retry: vi.fn(), answerPlan: vi.fn(), approvePlan: vi.fn(), planChanges: vi.fn(), changes: vi.fn(), docs: vi.fn() }));
vi.mock('../src/api/client', () => ({ api, ApiError: Error }));

import { IssuePage } from '../src/features/issue/IssuePage';
import { PortasPage } from '../src/features/portas/PortasPage';
import { TarefasPage } from '../src/features/tarefas/TarefasPage';

const deps = { 23: [{ issue: 22, why: 'usa o envio de anexos' }] };
const plan: Plan = { issue: 23, status: 'pending', summary: 'Testes no navegador.', steps: [{ title: 'Instalar', detail: 'x' }], questions: [], filesRead: 3, answers: {}, updatedAt: '' };
const use = (patch: Partial<State> = {}) => api.state.mockResolvedValue(fakeState({ deps, ...patch }));

beforeEach(() => {
  localStorage.clear();
  Object.values(api).forEach(f => f.mockReset().mockResolvedValue({ ok: true }));
  api.overview.mockResolvedValue(fakeOverview());
  use();
});

describe('uma tarefa que espera outra', () => {
  it('no backlog, o cartão avisa, e a folha não deixa começar até a pessoa tirar a dependência', async () => {
    renderAt('/?tarefa=23', '/', <PortasPage />);
    const folha = within(await screen.findByRole('dialog'));
    expect(document.querySelector('[data-cartao="23"]')).toHaveTextContent('espera a #22');
    expect(document.querySelector('[data-cartao="22"]')).toBeNull(); // está na construção
    expect(folha.getByText('#22 PUT de anexos')).toBeInTheDocument();
    expect(folha.getByText('usa o envio de anexos')).toBeInTheDocument();
    expect(folha.getByRole('button', { name: /Levar para o Refinar/ })).toBeDisabled();
    await userEvent.click(folha.getByRole('button', { name: 'Não precisa esperar a #22' }));
    expect(api.freeDep).toHaveBeenCalledWith(23, 22);
    await userEvent.click(folha.getByRole('button', { name: 'leia as tarefas de novo' }));
    expect(api.sync).toHaveBeenCalled();
  });

  it('quando a outra fecha no GitHub, o aviso some e dá para começar', async () => {
    use({ issues: fakeState().issues.filter(i => i.number !== 22) });
    renderAt('/?tarefa=23', '/', <PortasPage />);
    const folha = within(await screen.findByRole('dialog'));
    expect(folha.queryByText('Só começa depois')).not.toBeInTheDocument();
    expect(folha.getByRole('button', { name: /Levar para o Refinar/ })).toBeEnabled();
  });

  it('o plano pronto fica na Mesa sem dizer que é com você, e não dá para aprovar', async () => {
    use({ plans: { 23: plan } });
    const o = fakeOverview();
    api.overview.mockResolvedValue({ ...o, doors: o.doors.map(d => (d.n === 2 ? { ...d, items: [{ issue: 23, title: 'Testes E2E com Playwright', sub: '' }] } : d)) });
    const mesa = renderAt('/', '/', <PortasPage />);
    const sheet = (await screen.findByRole('link', { name: 'Testes E2E com Playwright' })).closest('article')!;
    expect(sheet).toHaveTextContent('plano pronto');
    expect(sheet).toHaveTextContent('espera a #22');
    expect(sheet).toHaveClass('locked');
    mesa.unmount();
    renderAt('/issue/23?aba=plano', '/issue/:n', <IssuePage />);
    expect(await screen.findByRole('button', { name: /Aprovar o plano/ })).toBeDisabled();
    expect(screen.getByRole('region', { name: 'O que precisa terminar antes' })).toHaveTextContent('Ainda não terminou.');
  });

  it('em Tarefas, a que espera não vai no lote', async () => {
    renderAt('/tarefas', '/tarefas', <TarefasPage />);
    await userEvent.click(await screen.findByRole('checkbox', { name: 'Selecionar a #23' }));
    expect(screen.getByText(/1 espera outra terminar/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Levar para o Refinar' })).toBeDisabled();
  });
});
