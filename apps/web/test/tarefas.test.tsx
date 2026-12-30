import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { fakeOverview, fakeState, renderAt } from './render';

const api = vi.hoisted(() => ({ overview: vi.fn(), state: vi.fn(), takeToRefine: vi.fn() }));
vi.mock('../src/api/client', () => ({ api, ApiError: Error }));
import { TarefasPage } from '../src/features/tarefas/TarefasPage';

const titles = () => screen.getAllByRole('row').slice(1).map(r => within(r).getByRole('link').textContent);
const open = async () => { renderAt('/tarefas', '/tarefas', <TarefasPage />); await screen.findByRole('link', { name: 'PUT de anexos' }); };

beforeEach(() => {
  Object.values(api).forEach(f => f.mockReset().mockResolvedValue({ ok: true }));
  const s = fakeState();
  s.issues.push({ ...s.issues[1]!, number: 21, title: 'Guardada' });
  s.proposals[21] = { ...s.proposals[40]!, issue: 21, status: 'accepted', questions: [] };
  s.backlog.order.push(21);
  s.shelved = { 21: '2026-12-20T00:00:00Z' };
  s.issues.forEach(i => { i.createdAt = `2026-12-${i.number === 23 ? 25 : i.number === 40 ? 24 : i.number === 22 ? 23 : 20}T00:00:00Z`; });
  api.state.mockResolvedValue(s);
  api.overview.mockResolvedValue(fakeOverview());
});

describe('Tarefas', () => {
  it('mostra todas, com o lugar de cada uma, da mexida mais recente para a mais antiga', async () => {
    await open();
    expect(titles()).toEqual(['Testes E2E com Playwright', 'Melhorar o campo de hora', 'PUT de anexos', 'Guardada']);
    const row = (t: string) => screen.getByRole('link', { name: t }).closest('tr')!;
    expect(row('Testes E2E com Playwright')).toHaveTextContent('Backlog');
    expect(row('Melhorar o campo de hora')).toHaveTextContent('Na MesaRefinar');
    expect(row('Melhorar o campo de hora')).toHaveTextContent('1 pergunta para você');
    expect(row('Guardada')).toHaveTextContent('Gaveta');
    expect(screen.getByRole('link', { name: 'Testes E2E com Playwright' })).toHaveAttribute('href', '/?tarefa=23');
    expect(screen.getByText('4 tarefas de 4')).toBeInTheDocument();
  });

  it('ordena pelo número e pela data, e diz a ordem no cabeçalho', async () => {
    await open();
    await userEvent.click(screen.getByRole('button', { name: 'Número' }));
    expect(titles()[0]).toBe('Guardada');
    expect(screen.getByRole('columnheader', { name: /Número|#/ })).toHaveAttribute('aria-sort', 'ascending');
    await userEvent.click(screen.getByRole('button', { name: 'Número' }));
    expect(titles()[0]).toBe('Melhorar o campo de hora');
  });

  it('junta os filtros, e a quantidade de cada lugar respeita os outros', async () => {
    await open();
    await userEvent.click(screen.getByRole('switch', { name: 'Só o que espera você' }));
    expect(titles()).toEqual(['Melhorar o campo de hora']);
    expect(screen.getByRole('button', { name: 'Backlog0' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Bug' }));
    expect(screen.getByText('Nenhuma tarefa com esses filtros.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Limpar filtros' }));
    expect(titles()).toHaveLength(4);
    await userEvent.type(screen.getByRole('textbox', { name: 'Buscar por título ou número' }), '#22');
    expect(titles()).toEqual(['PUT de anexos']);
  });

  it('leva várias do backlog de uma vez, e avisa das que não estão lá', async () => {
    await open();
    await userEvent.click(screen.getByRole('checkbox', { name: 'Selecionar a #22' }));
    expect(screen.getByRole('button', { name: 'Levar para o Refinar' })).toBeDisabled();
    expect((screen.getByRole('checkbox', { name: 'Selecionar todas' }) as HTMLInputElement).indeterminate).toBe(true);
    await userEvent.click(screen.getByRole('checkbox', { name: 'Selecionar todas' }));
    expect(screen.getByText(/só 1 está no backlog/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Levar para o Refinar' }));
    expect(api.takeToRefine).toHaveBeenCalledExactlyOnceWith([23]);
    await waitFor(() => expect(screen.getByRole('checkbox', { name: 'Selecionar todas' })).not.toBeChecked());
    expect(screen.getByText(/1 tarefa foi para o Refinar/)).toBeInTheDocument();
  });
});
