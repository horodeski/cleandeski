import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

const api = vi.hoisted(() => ({ setup: vi.fn(), setupClaude: vi.fn(), setupGitHub: vi.fn(), setupPick: vi.fn(), setupFolder: vi.fn(), setupFinish: vi.fn() }));
vi.mock('../src/api/client', () => ({ api, ApiError: Error }));

import { Portao } from '../src/app/App';

function open(path = '/') {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}><MemoryRouter initialEntries={[path]}>
      <Portao><Routes><Route path="*" element={<div>a mesa</div>} /></Routes></Portao>
    </MemoryRouter></QueryClientProvider>,
  );
}

const repos = [{ name: 'horodeski/workspace', branch: 'main', pushedAt: new Date().toISOString() }, { name: 'horodeski/estudos', branch: 'main', pushedAt: '2026-12-01T10:00:00Z' }];

describe('primeira vez', () => {
  beforeEach(() => {
    for (const f of Object.values(api)) f.mockReset();
    // Sem movimento: as tarefas aparecem de uma vez, sem esperar.
    window.matchMedia = ((q: string) => ({ matches: q.includes('reduce'), media: q, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
  });

  it('com tudo configurado, abre direto no app', async () => {
    api.setup.mockResolvedValue({ needed: false, home: '/home/voce' });
    open();
    expect(await screen.findByText('a mesa')).toBeInTheDocument();
  });

  it('sem repositório, passa pelos três passos e termina na Mesa pronta', async () => {
    const user = userEvent.setup();
    api.setup.mockResolvedValue({ needed: true, home: '/home/voce' });
    api.setupClaude.mockResolvedValue({ ok: true });
    api.setupGitHub.mockResolvedValue({ repos });
    api.setupFolder.mockResolvedValue({ ok: true, branch: 'main' });
    api.setupFinish.mockResolvedValue({ issues: 2, docs: 9, tasks: [{ number: 41, title: 'Filtro por etiqueta' }, { number: 38, title: 'Exportar o resumo' }] });
    open();

    await user.click(await screen.findByRole('button', { name: 'Começar' }));
    await user.click(await screen.findByRole('button', { name: 'Conferir o login' }));
    expect(await screen.findByText(/Login encontrado/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Seguir' }));

    const seguirGh = () => screen.getByRole('button', { name: 'Seguir' });
    expect(seguirGh()).toBeDisabled();
    await user.type(screen.getByLabelText('Token do GitHub'), 'ghp_certo');
    await user.click(screen.getByRole('button', { name: 'Conectar' }));
    expect(api.setupGitHub).toHaveBeenCalledWith('ghp_certo');
    await user.click(await screen.findByRole('radio', { name: /horodeski\/workspace/ }));
    expect(seguirGh()).toBeEnabled();
    await user.click(seguirGh());

    // A pasta vem com o palpite: a pasta de casa e o nome do repositório.
    expect(screen.getByLabelText('Pasta do clone')).toHaveValue('/home/voce/workspace');
    await user.click(screen.getByRole('button', { name: 'Conferir a pasta' }));
    expect(await screen.findByText('✓ Encontrei o clone de horodeski/workspace na branch main.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Ler o repositório' }));

    expect(api.setupFinish).toHaveBeenCalledWith({ token: 'ghp_certo', repo: 'horodeski/workspace', branch: 'main', path: '/home/voce/workspace' });
    expect(await screen.findByText('Sua mesa está pronta.')).toBeInTheDocument();
    expect(screen.getByText('2 tarefas no backlog · 9 páginas na Documentação')).toBeInTheDocument();
    expect(screen.getByText('Filtro por etiqueta')).toBeInTheDocument();

    api.setup.mockResolvedValue({ needed: false, home: '/home/voce' });
    await user.click(screen.getByRole('button', { name: 'Ir para a Mesa' }));
    expect(await screen.findByText('a mesa')).toBeInTheDocument();
  });

  it('num repositório novo, sem nenhuma tarefa, também chega na Mesa', async () => {
    const user = userEvent.setup();
    api.setup.mockResolvedValue({ needed: true, home: '/home/voce' });
    api.setupClaude.mockResolvedValue({ ok: true });
    api.setupGitHub.mockResolvedValue({ repos });
    api.setupFolder.mockResolvedValue({ ok: true, branch: 'main' });
    api.setupFinish.mockResolvedValue({ issues: 0, docs: 0, tasks: [] });
    open();
    await user.click(await screen.findByRole('button', { name: 'Começar' }));
    await user.click(await screen.findByRole('button', { name: 'Conferir o login' }));
    await user.click(await screen.findByRole('button', { name: 'Seguir' }));
    await user.type(screen.getByLabelText('Token do GitHub'), 'ghp_certo');
    await user.click(screen.getByRole('button', { name: 'Conectar' }));
    await user.click(await screen.findByRole('radio', { name: /horodeski\/workspace/ }));
    await user.click(screen.getByRole('button', { name: 'Seguir' }));
    await user.click(screen.getByRole('button', { name: 'Conferir a pasta' }));
    await user.click(await screen.findByRole('button', { name: 'Ler o repositório' }));
    expect(await screen.findByText(/Nenhuma tarefa ainda: o Tech Lead ajuda a começar/)).toBeInTheDocument();
    api.setup.mockResolvedValue({ needed: false, home: '/home/voce' });
    await user.click(screen.getByRole('button', { name: 'Ir para a Mesa' }));
    expect(await screen.findByText('a mesa')).toBeInTheDocument();
  });

  it('mostra o erro numa frase e deixa tentar de novo', async () => {
    const user = userEvent.setup();
    api.setup.mockResolvedValue({ needed: true, home: '/home/voce' });
    api.setupClaude.mockResolvedValueOnce({ ok: false }).mockResolvedValueOnce({ ok: true });
    open();
    await user.click(await screen.findByRole('button', { name: 'Começar' }));
    await user.click(await screen.findByRole('button', { name: 'Conferir o login' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Não encontrei o login.');
    await user.click(screen.getByRole('button', { name: 'Conferir o login' }));
    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
    expect(screen.getByText(/Login encontrado/)).toBeInTheDocument();
  });

  it('o Escolher abre o explorador e já confere a pasta escolhida', async () => {
    const user = userEvent.setup();
    api.setup.mockResolvedValue({ needed: true, home: '/home/voce' });
    api.setupClaude.mockResolvedValue({ ok: true });
    api.setupGitHub.mockResolvedValue({ repos });
    api.setupPick.mockResolvedValue({ path: '/home/voce/projetos/workspace' });
    api.setupFolder.mockResolvedValue({ ok: true, branch: 'main' });
    open();
    await user.click(await screen.findByRole('button', { name: 'Começar' }));
    await user.click(await screen.findByRole('button', { name: 'Conferir o login' }));
    await user.click(await screen.findByRole('button', { name: 'Seguir' }));
    await user.type(screen.getByLabelText('Token do GitHub'), 'ghp_certo');
    await user.click(screen.getByRole('button', { name: 'Conectar' }));
    await user.click(await screen.findByRole('radio', { name: /horodeski\/workspace/ }));
    await user.click(screen.getByRole('button', { name: 'Seguir' }));
    await user.click(screen.getByRole('button', { name: 'Escolher' }));
    expect(api.setupPick).toHaveBeenCalledWith('/home/voce/workspace');
    expect(await screen.findByText('✓ Encontrei o clone de horodeski/workspace na branch main.')).toBeInTheDocument();
    expect(screen.getByLabelText('Pasta do clone')).toHaveValue('/home/voce/projetos/workspace');
    expect(api.setupFolder).toHaveBeenCalledWith('/home/voce/projetos/workspace', 'horodeski/workspace');
  });

  it('o token recusado aparece em laranja', async () => {
    const user = userEvent.setup();
    api.setup.mockResolvedValue({ needed: true, home: '' });
    api.setupClaude.mockResolvedValue({ ok: true });
    api.setupGitHub.mockRejectedValue(new Error('O GitHub recusou esse token. Confira se ele tem acesso ao repositório.'));
    open();
    await user.click(await screen.findByRole('button', { name: 'Começar' }));
    await user.click(await screen.findByRole('button', { name: 'Conferir o login' }));
    await user.click(await screen.findByRole('button', { name: 'Seguir' }));
    await user.type(screen.getByLabelText('Token do GitHub'), 'ghp_errado');
    await user.click(screen.getByRole('button', { name: 'Conectar' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('O GitHub recusou esse token.');
  });
});
