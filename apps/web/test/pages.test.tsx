import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { fakeOverview, fakeState, renderAt } from './render';

const api = vi.hoisted(() => ({
  overview: vi.fn(), state: vi.fn(), refine: vi.fn(), answerProposal: vi.fn(), acceptProposal: vi.fn(), discardProposal: vi.fn(),
  prioritize: vi.fn(), decideSuggestion: vi.fn(), reorder: vi.fn(), setWeek: vi.fn(), sync: vi.fn(), settings: vi.fn(),
  answerPlan: vi.fn(), approvePlan: vi.fn(), planChanges: vi.fn(), reviewSuggestion: vi.fn(), check: vi.fn(), adjust: vi.fn(), openPR: vi.fn(), retry: vi.fn(), createIssue: vi.fn(),
}));
vi.mock('../src/api/client', () => ({ api, ApiError: Error }));

import { usageSince } from '../src/lib/usage';
import { PortasPage } from '../src/features/portas/PortasPage';
import { RefinarPage } from '../src/features/refinar/RefinarPage';
import { PriorizarPage } from '../src/features/priorizar/PriorizarPage';
import { IssuePage } from '../src/features/issue/IssuePage';
import { DiarioPage } from '../src/features/diario/DiarioPage';

beforeEach(() => {
  Object.values(api).forEach(f => f.mockReset());
  api.overview.mockResolvedValue(fakeOverview());
  api.state.mockResolvedValue(fakeState());
  Object.entries(api).forEach(([k, f]) => { if (k !== 'overview' && k !== 'state') f.mockResolvedValue({ ok: true }); });
});

describe('Mesa · as 4 portas', () => {
  it('soma o que espera você e mostra cada porta', async () => {
    renderAt('/', '/', <PortasPage />);
    expect(await screen.findByText('3 coisas esperam você, em 2 portas')).toBeInTheDocument();
    const p1 = screen.getByTestId('porta-1');
    expect(within(p1).getByText('#40 · Melhorar o campo de hora')).toBeInTheDocument();
    expect(within(screen.getByTestId('porta-3')).getByText('Nada esperando.')).toBeInTheDocument();
    expect(screen.getByText(/Editou attachments.ts/)).toBeInTheDocument();
  });

  it('sem nada esperando, mostra as issues lidas e por onde começar', async () => {
    api.overview.mockResolvedValue(fakeOverview({ doors: fakeOverview().doors.map(d => ({ ...d, count: 0, items: [] })) }));
    api.state.mockResolvedValue(fakeState({ proposals: {} }));
    renderAt('/', '/', <PortasPage />);
    expect(await screen.findByText(/3 issues lidas do GitHub/)).toBeInTheDocument();
    expect(within(screen.getByTestId('porta-1')).getByText('3 issues rasas')).toBeInTheDocument();
    expect(within(screen.getByTestId('porta-2')).getByText('3 issues no backlog')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Refinar' }));
    expect(await screen.findByText('outra tela')).toBeInTheDocument();
  });

  it('a semana e o time mostram o que está acontecendo', async () => {
    const run = { status: 'working' as const, note: '', log: [], updatedAt: new Date().toISOString() };
    api.state.mockResolvedValue(fakeState({ runs: {
      22: { ...run, issue: 22, phase: 'build', role: 'dv' }, 26: { ...run, issue: 26, phase: 'build', role: 'dv' },
      32: { ...run, issue: 32, phase: 'plan', role: 'tl' }, 23: { ...run, issue: 23, phase: 'done', status: 'idle', role: 'qa' },
    } }));
    renderAt('/', '/', <PortasPage />);
    expect(await screen.findByText('#22 e #26')).toBeInTheDocument();
    expect(screen.getByText('planejando a #32')).toBeInTheDocument();
    expect(screen.getByText('refinou a #40')).toBeInTheDocument();
    expect(await screen.findByRole('img', { name: '1 feita, 1 na Mesa, 2 vagas livres' })).toBeInTheDocument();
  });

  it('a tecla F liga o foco, e nele só um erro acende o sino', async () => {
    localStorage.clear();
    renderAt('/', '/', <PortasPage />);
    expect(await screen.findByRole('button', { name: 'Avisos: algo espera você' })).toBeInTheDocument();
    await userEvent.keyboard('f');
    expect(screen.getByRole('button', { name: /Pausar o foco/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Avisos' })).toBeInTheDocument();
    await userEvent.keyboard('f');
    expect(screen.getByRole('button', { name: 'Ligar o foco' })).toBeInTheDocument();
  });

  it('a tecla 1 abre a porta 1', async () => {
    renderAt('/', '/', <PortasPage />);
    await screen.findByTestId('porta-1');
    await userEvent.keyboard('1');
    expect(await screen.findByText('outra tela')).toBeInTheDocument();
  });
});

describe('Porta 1 · Refinar', () => {
  it('mostra a issue ao lado da proposta e responde a pergunta', async () => {
    renderAt('/refinar/40', '/refinar/:n?', <RefinarPage />);
    expect(await screen.findByText('Campo de hora que só aceita horário válido')).toBeInTheDocument();
    expect(screen.getByText('ruim de usar')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Sim recomendada' }));
    expect(api.answerProposal).toHaveBeenCalledWith(40, 'q1', 'Sim');
  });

  it('leva uma opção para uma issue separada; enquanto isso ela não pode ser escolhida', async () => {
    renderAt('/refinar/40', '/refinar/:n?', <RefinarPage />);
    await userEvent.click(await screen.findByRole('button', { name: 'Criar uma issue para “Sim”' }));
    expect(screen.queryByRole('button', { name: 'Sim recomendada' })).not.toBeInTheDocument();
    const title = screen.getByLabelText('Título da nova issue');
    expect(title).toHaveValue('Sim');
    await userEvent.clear(title);
    await userEvent.type(title, 'Implementar testes E2E');
    expect(api.createIssue).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Criar no GitHub' }));
    expect(api.createIssue).toHaveBeenCalledWith({ door: 1, from: 40, qid: 'q1', option: 'Sim', title: 'Implementar testes E2E' });
  });

  it('a opção que virou issue fica travada, com o link', async () => {
    const s = fakeState();
    s.proposals[40]!.followUps = [{ qid: 'q1', option: 'Sim', number: 41, title: 'Testes', url: 'https://x/41' }];
    api.state.mockResolvedValue(s);
    renderAt('/refinar/40', '/refinar/:n?', <RefinarPage />);
    expect(await screen.findByRole('link', { name: /virou a #41/ })).toHaveAttribute('href', 'https://x/41');
    expect(screen.getByRole('button', { name: 'Sim' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Seguir o sistema' })).toBeEnabled();
  });

  it('a tecla A aceita a proposta', async () => {
    renderAt('/refinar/40', '/refinar/:n?', <RefinarPage />);
    await screen.findByText('Campo de hora que só aceita horário válido');
    await userEvent.keyboard('a');
    await waitFor(() => expect(api.acceptProposal).toHaveBeenCalledWith(40, {}));
  });

  it('mostra que está salvando e, depois de aceitar, para onde a issue foi', async () => {
    let finish = () => {};
    api.acceptProposal.mockReturnValue(new Promise<void>(r => { finish = r; }));
    renderAt('/refinar/40', '/refinar/:n?', <RefinarPage />);
    await userEvent.click(await screen.findByRole('button', { name: 'Aceitar' }));
    expect(await screen.findByRole('button', { name: 'Aceitando…' })).toBeDisabled();
    expect(screen.getByText('Atualizando a issue no GitHub…')).toBeInTheDocument();
    const s = fakeState();
    s.proposals[40]!.status = 'accepted';
    api.state.mockResolvedValue(s);
    finish();
    expect(await screen.findByText('#40 refinada')).toBeInTheDocument();
    expect(screen.getByText(/está em 2º no backlog/)).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'Voltar para a Mesa' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Ver no backlog' }));
    expect(await screen.findByText('outra tela')).toBeInTheDocument();
  });

  it('editar e aceitar manda o título e os critérios novos', async () => {
    renderAt('/refinar/40', '/refinar/:n?', <RefinarPage />);
    await userEvent.click(await screen.findByRole('button', { name: 'Editar' }));
    const title = screen.getByLabelText('Título');
    await userEvent.clear(title);
    await userEvent.type(title, 'Campo de hora melhor');
    await userEvent.click(screen.getByRole('button', { name: 'Aceitar' }));
    await waitFor(() => expect(api.acceptProposal).toHaveBeenCalledWith(40, { title: 'Campo de hora melhor', criteria: ['Só aceita 00:00 a 23:59', 'Teclado numérico no celular'] }));
  });

  it('um erro da API aparece na tela', async () => {
    api.acceptProposal.mockRejectedValue(new Error('GitHub 403: sem permissão'));
    renderAt('/refinar/40', '/refinar/:n?', <RefinarPage />);
    await userEvent.click(await screen.findByRole('button', { name: 'Aceitar' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('GitHub 403');
  });
});

describe('Porta 2 · Priorizar', () => {
  it('a sugestão do Scrum mostra de onde para onde e pode ser aceita', async () => {
    api.state.mockResolvedValue(fakeState({ backlog: { order: [22, 40, 23], reasons: {}, goals: { 23: 'Praticar testes E2E' }, week: [], suggestion: { order: [22, 23, 40], highlight: { issue: 23, reason: 'Treina E2E.', from: 3, to: 2 }, weekNote: 'Cabe.', status: 'pending' } } }));
    renderAt('/priorizar', '/priorizar', <PriorizarPage />);
    expect(await screen.findByText('▲ 3º → 2º')).toBeInTheDocument();
    expect(screen.getByText('Por que a #23 subiu')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Aceitar a ordem' }));
    expect(api.decideSuggestion).toHaveBeenCalledWith(true, undefined);
  });

  it('↓ move a linha selecionada e salvar manda a nova ordem', async () => {
    renderAt('/priorizar', '/priorizar', <PriorizarPage />);
    await userEvent.click(await screen.findByTestId('linha-22'));
    await userEvent.keyboard('{ArrowDown}');
    await userEvent.click(screen.getByRole('button', { name: 'Salvar a ordem' }));
    expect(api.reorder).toHaveBeenCalledWith([40, 22, 23]);
  });

  it('mandar a semana leva as primeiras issues até a capacidade', async () => {
    renderAt('/priorizar', '/priorizar', <PriorizarPage />);
    await userEvent.click(await screen.findByRole('button', { name: 'Mandar a semana para a Mesa' }));
    expect(api.setWeek).toHaveBeenCalledWith([22, 40, 23]);
  });
});

describe('Portas 3 e 4 · issue', () => {
  const withPlan = () => fakeState({
    plans: { 22: { issue: 22, status: 'pending', summary: 'Buscar sem as conclusões.', steps: [{ title: 'Repository', detail: 'select menor' }], questions: [{ id: 't1', text: 'Paginar?', options: ['Não', 'Sim'], recommended: 0 }], filesRead: 9, answers: {}, updatedAt: '' } },
    runs: { 22: { issue: 22, phase: 'plan', status: 'waiting', role: 'tl', note: 'Plano pronto', log: [], updatedAt: '' } },
  });

  it('não deixa aprovar o plano com pergunta aberta', async () => {
    api.state.mockResolvedValue(withPlan());
    renderAt('/issue/22?aba=plano', '/issue/:n', <IssuePage />);
    expect(await screen.findByText('Buscar sem as conclusões.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Aprovar o plano' })).toBeDisabled();
  });

  it('pedir ajuste manda o seu texto para o Tech Lead', async () => {
    api.state.mockResolvedValue(withPlan());
    renderAt('/issue/22?aba=plano', '/issue/:n', <IssuePage />);
    await userEvent.click(await screen.findByRole('button', { name: 'Pedir ajuste' }));
    await userEvent.type(screen.getByLabelText('O que mudar no plano'), 'use o select existente');
    await userEvent.click(screen.getByRole('button', { name: 'Mandar para o Tech Lead' }));
    expect(api.planChanges).toHaveBeenCalledWith(22, 'use o select existente');
  });

  it('o PR só abre quando o checklist todo passou', async () => {
    api.state.mockResolvedValue(fakeState({
      runs: { 22: { issue: 22, phase: 'preview', status: 'waiting', role: 'qa', note: '', branch: 'cleandeski/22-put', log: [], updatedAt: '' } },
      reviews: { 22: { issue: 22, summary: 'Testes passam.', suggestions: [], checklist: [{ id: 'c1', text: 'Subir anexo com 400 atividades', result: 'pass' }, { id: 'c2', text: 'Ver o erro claro' }], updatedAt: '' } },
    }));
    renderAt('/issue/22?aba=previa', '/issue/:n', <IssuePage />);
    expect(await screen.findByText('Subir anexo com 400 atividades')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Abrir PR em rascunho' })).toBeDisabled();
    await userEvent.click(screen.getByRole('button', { name: 'Não passou' }));
    await userEvent.type(screen.getByLabelText('O que aconteceu'), 'mensagem genérica');
    await userEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    expect(api.check).toHaveBeenCalledWith(22, 'c2', 'fail', 'mensagem genérica');
  });
});

describe('Issue parada com erro', () => {
  it('mostra o motivo e tenta de novo', async () => {
    api.state.mockResolvedValue(fakeState({ runs: { 22: { issue: 22, phase: 'refine', status: 'error', role: 'po', note: 'caiu', log: [], updatedAt: '' } } }));
    renderAt('/issue/22?aba=andamento', '/issue/:n', <IssuePage />);
    expect(await screen.findByText('caiu')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    expect(api.retry).toHaveBeenCalledWith(22);
  });
});

describe('Diário', () => {
  it('filtra por porta e mostra o seu motivo', async () => {
    api.state.mockResolvedValue(fakeState({ decisions: [
      { id: '1', at: '2026-12-24T10:00:00Z', issue: 40, door: 1, title: 'Formato de 24 h?', choice: 'Seguir o sistema', outcome: 'different', reason: 'uso 12 h' },
      { id: '2', at: '2026-12-24T10:05:00Z', issue: null, door: 2, title: 'Semana', choice: '#22', outcome: 'accepted' },
    ] }));
    renderAt('/diario', '/diario', <DiarioPage />);
    expect(await screen.findByText('Seu motivo: “uso 12 h”')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Priorizar · 1' }));
    expect(screen.queryByText('Formato de 24 h?')).not.toBeInTheDocument();
    expect(screen.getByText('Semana')).toBeInTheDocument();
  });
});

describe('Consumo', () => {
  const use = (id: string, at: Date, issue: number | null, role: 'po' | 'sm' | 'dv', costUsd: number) => ({ id, at: at.toISOString(), issue, role, costUsd, inputTokens: 1000, outputTokens: 100 });
  const old = new Date(Date.now() - 30 * 86_400_000);
  const usage = [use('0', old, 22, 'po', 4), use('1', new Date(), 22, 'dv', 1.5), use('2', new Date(), 40, 'po', 0.25), use('3', new Date(), null, 'sm', 0.05)];

  it('o topo soma todas as tarefas de hoje e mostra quanto foi de cada uma', async () => {
    api.state.mockResolvedValue(fakeState({ usage }));
    renderAt('/', '/', <PortasPage />);
    const top = await screen.findByRole('button', { name: 'Consumo de todas as tarefas' });
    expect(top).toHaveTextContent('Hoje, no totalUS$ 1,80');
    await userEvent.click(top);
    expect(screen.getByRole('button', { name: /^#22 · PUT de anexos.*1,50$/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^#40 · Melhorar o campo de hora.*0,25$/ })).toBeInTheDocument();
    expect(screen.getByText('Ordem do backlog (Scrum)')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /^Semana/ }));
    expect(screen.getByText('Na semana, por tarefa')).toBeInTheDocument();
  });

  it('dentro da issue, só conta o que é dela', async () => {
    api.state.mockResolvedValue(fakeState({ usage }));
    renderAt('/issue/22', '/issue/:n', <IssuePage />);
    const panel = (await screen.findByRole('heading', { name: 'Consumo da #22' })).closest('section')!;
    expect(await within(panel).findByText('US$ 5,50')).toBeInTheDocument();
    expect(within(panel).getByText('Dev')).toBeInTheDocument();
    expect(within(panel).queryByText('Scrum')).not.toBeInTheDocument();
  });

  it('sem nada contado, não finge que o gasto foi zero', async () => {
    renderAt('/', '/', <PortasPage />);
    expect(await screen.findByRole('button', { name: 'Consumo de todas as tarefas' })).toHaveTextContent('—');
  });
});

describe('a semana do consumo', () => {
  it('começa na segunda, e o dia à meia-noite', () => {
    const at = (iso: string) => ({ id: iso, at: new Date(iso).toISOString(), issue: 1, role: 'po' as const, costUsd: 1, inputTokens: 1, outputTokens: 1 });
    const list = [at('2026-12-20T23:59:00'), at('2026-12-21T00:01:00'), at('2026-12-23T23:59:00'), at('2026-12-24T00:01:00')];
    const now = new Date('2026-12-24T12:00:00');
    expect(usageSince(list, 'week', now)).toHaveLength(3);
    expect(usageSince(list, 'day', now)).toHaveLength(1);
  });
});
