import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import type { Kickoff } from '@cleandeski/shared';
import { fakeOverview, fakeState, renderAt } from './render';

const api = vi.hoisted(() => ({ overview: vi.fn(), state: vi.fn(), startKickoff: vi.fn(), adjustKickoff: vi.fn(), retryKickoff: vi.fn(), acceptKickoff: vi.fn() }));
vi.mock('../src/api/client', () => ({ api, ApiError: Error }));
import { ComecarPage } from '../src/features/comecar/ComecarPage';
import { TourProvider } from '../src/features/tour/TourProvider';
import { PortasPage } from '../src/features/portas/PortasPage';

const about = 'Um sistema de orçamentos com link para o cliente.';
const kickoff = (patch: Partial<Kickoff> = {}): Kickoff => ({
  status: 'pending', answers: { about, picks: {}, stack: '' }, created: [], updatedAt: '1',
  draft: { summary: 'Orçamentos por link.', architecture: { choice: 'Uma aplicação só', why: 'Você cuida de tudo.', later: 'Quando crescer.' }, stack: [{ name: 'SQLite', why: 'Um arquivo.' }], assumptions: ['O cliente não tem conta.'],
    standards: { architecture: 'Por assunto', design: '', code: '', tests: '', avoid: '' }, tasks: [{ title: 'Criar a base', body: 'a' }, { title: 'Cadastrar serviços', body: 'b' }, { title: 'Montar orçamento', body: 'c' }] },
  ...patch,
});
const open = (k?: Kickoff) => { api.state.mockResolvedValue(fakeState({ kickoff: k })); renderAt('/comecar', '/comecar', <ComecarPage />); };

beforeEach(() => {
  localStorage.clear();
  Object.values(api).forEach(f => f.mockReset().mockResolvedValue({ ok: true }));
  api.overview.mockResolvedValue(fakeOverview());
});

describe('Por onde começar', () => {
  it('manda as respostas; “Nada disso” desmarca as outras', async () => {
    open();
    const send = await screen.findByRole('button', { name: 'Pedir a proposta' });
    expect(send).toBeDisabled();
    await userEvent.type(screen.getByLabelText('O que você quer construir'), about);
    await userEvent.click(screen.getByRole('button', { name: 'Só eu' }));
    await userEvent.click(screen.getByRole('button', { name: 'Qualquer pessoa com um link' }));
    await userEvent.click(screen.getByRole('button', { name: 'Dinheiro' }));
    await userEvent.click(screen.getByRole('button', { name: 'Nada disso' }));
    await userEvent.click(send);
    expect(api.startKickoff).toHaveBeenCalledWith({ about, stack: '', picks: { who: ['Só eu', 'Qualquer pessoa com um link'], data: ['Nada disso'] } });
  });

  it('cria só as tarefas marcadas, com o que ela editou', async () => {
    open(kickoff());
    expect(await screen.findByText('Uma aplicação só')).toBeInTheDocument();
    expect(screen.getByText('O cliente não tem conta.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('checkbox', { name: 'Criar a tarefa 2' }));
    await userEvent.type(screen.getByLabelText('Título da tarefa 1'), ' do projeto');
    await userEvent.type(screen.getByLabelText('O que não fazer'), 'jQuery');
    await userEvent.click(screen.getByRole('button', { name: 'Aceitar e criar 2 tarefas' }));
    expect(api.acceptKickoff).toHaveBeenCalledWith({ standards: expect.objectContaining({ architecture: 'Por assunto', avoid: 'jQuery' }), tasks: [{ title: 'Criar a base do projeto', body: 'a' }, { title: 'Montar orçamento', body: 'c' }] });
  });

  it('com um ajuste escrito, não dá para aceitar por engano', async () => {
    open(kickoff());
    await userEvent.type(await screen.findByLabelText(/Quer mudar algo/), 'use PostgreSQL');
    expect(screen.getByRole('button', { name: /Aceitar/ })).toBeDisabled();
    await userEvent.click(screen.getByRole('button', { name: 'Pedir ajuste' }));
    expect(api.adjustKickoff).toHaveBeenCalledWith('use PostgreSQL', expect.objectContaining({ tasks: expect.any(Array) }));
  });

  it('se parou, tenta de novo; se terminou, diz por qual começar', async () => {
    open(kickoff({ status: 'error', error: 'caiu' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('caiu');
    await userEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    expect(api.retryKickoff).toHaveBeenCalled();
    open(kickoff({ status: 'done', created: [1, 2] }));
    expect(await screen.findByRole('link', { name: 'Abrir a #1' })).toHaveAttribute('href', '/?tarefa=1');
  });

  const limpa = (patch = {}) => { api.state.mockResolvedValue(fakeState({ issues: [], proposals: {}, backlog: { order: [], sizes: {}, week: [] }, ...patch })); return renderAt('/', '/', <PortasPage />); };

  it('com a mesa limpa, o pop-up oferece ajuda e pergunta uma vez só', async () => {
    const first = limpa();
    expect(await screen.findByRole('dialog', { name: /Sua mesa está limpa/ })).toBeInTheDocument();
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    first.unmount();
    limpa();
    expect(await screen.findByRole('link', { name: 'Por onde começar' })).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it.each([['Quero ajuda', '/comecar'], ['Já sei por onde começar', '/nova']])('no pop-up, “%s” leva para %s', async (name, to) => {
    api.state.mockResolvedValue(fakeState({ issues: [], proposals: {}, backlog: { order: [], sizes: {}, week: [] } }));
    renderAt('/', '/*', <Routes><Route path="/" element={<PortasPage />} /><Route path={to} element={<p>chegou</p>} /></Routes>);
    await userEvent.click(await screen.findByRole('button', { name }));
    expect(await screen.findByText('chegou')).toBeInTheDocument();
  });

  it('o pop-up espera o tour da primeira visita acabar', async () => {
    api.state.mockResolvedValue(fakeState({ issues: [], proposals: {}, backlog: { order: [], sizes: {}, week: [] } }));
    renderAt('/', '/', <TourProvider><PortasPage /></TourProvider>);
    await screen.findByRole('link', { name: 'Por onde começar' });
    expect(screen.queryByRole('dialog', { name: /mesa está limpa/ })).not.toBeInTheDocument();
    await userEvent.click(await screen.findByRole('button', { name: 'Pular o tour' }, { timeout: 2000 }));
    expect(await screen.findByRole('dialog', { name: /mesa está limpa/ })).toBeInTheDocument();
  });

  it('antes da primeira leitura do GitHub, não pergunta nada', async () => {
    limpa({ syncedAt: null });
    await screen.findByText(/com você\.|Nada espera você/);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('a Mesa convida só num projeto sem tarefas', async () => {
    api.state.mockResolvedValue(fakeState({ issues: [], proposals: {}, backlog: { order: [], sizes: {}, week: [] } }));
    renderAt('/', '/', <PortasPage />);
    expect(await screen.findByRole('link', { name: 'Por onde começar' })).toHaveAttribute('href', '/comecar');
  });

  it('com tarefas, a Mesa não mostra o convite', async () => {
    api.state.mockResolvedValue(fakeState());
    renderAt('/', '/', <PortasPage />);
    await screen.findAllByText('Testes E2E com Playwright');
    expect(screen.queryByRole('link', { name: 'Por onde começar' })).not.toBeInTheDocument();
  });
});
