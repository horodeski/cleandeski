import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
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
import { Route, Routes } from 'react-router-dom';
import { PriorizarPage } from '../src/features/priorizar/PriorizarPage';
import { ListaPage } from '../src/features/lista/ListaPage';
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

  it('o Dev aparece na Mesa e leva ao andamento da issue', async () => {
    renderAt('/', '/', <PortasPage />);
    const dev = within(await screen.findByTestId('dev'));
    expect(await dev.findByText('#22 · PUT de anexos')).toBeInTheDocument();
    expect(dev.getByText('em construção')).toBeInTheDocument();
    await userEvent.click(dev.getByRole('button', { name: 'Ver o andamento' }));
    expect(await screen.findByText('outra tela')).toBeInTheDocument();
  });

  it('com várias issues, o Dev põe a que deu erro na frente', async () => {
    const run = { phase: 'build' as const, role: 'dv' as const, note: '', log: [], updatedAt: '' };
    api.overview.mockResolvedValue(fakeOverview({ running: [{ ...run, issue: 22, status: 'working' }, { ...run, issue: 23, status: 'error' }, { ...run, issue: 40, role: 'tl', phase: 'plan', status: 'working' }] }));
    renderAt('/', '/', <PortasPage />);
    const dev = within(await screen.findByTestId('dev'));
    expect(dev.getByText('com o Dev, 1 com erro')).toBeInTheDocument();
    expect(dev.getAllByRole('button').map(b => b.textContent)).toEqual([expect.stringContaining('#23'), expect.stringContaining('#22'), 'Ver a #23']);
  });

  it('tenta de novo a issue com erro sem sair da Mesa, e só nela há o botão', async () => {
    const run = { phase: 'build' as const, role: 'dv' as const, note: '', log: [], updatedAt: '' };
    api.overview.mockResolvedValue(fakeOverview({ running: [{ ...run, issue: 22, status: 'working' }, { ...run, issue: 23, status: 'error' }] }));
    api.retry.mockRejectedValue(new Error('Esta issue não parou com erro.'));
    renderAt('/', '/', <PortasPage />);
    const button = await screen.findByRole('button', { name: /Tentar de novo/ });
    await userEvent.click(button);
    expect(api.retry).toHaveBeenCalledExactlyOnceWith(23);
    expect(await screen.findByRole('alert')).toHaveTextContent('Esta issue não parou com erro.');
    expect(screen.queryByText('outra tela')).not.toBeInTheDocument();
  });

  it('sem nada com o Dev, o cartão continua na Mesa e diz isso', async () => {
    api.overview.mockResolvedValue(fakeOverview({ running: [] }));
    renderAt('/', '/', <PortasPage />);
    const dev = within(await screen.findByTestId('dev'));
    expect(dev.getByText('Nada em construção.')).toBeInTheDocument();
    expect(dev.getByRole('button', { name: 'Ver o andamento' })).toBeDisabled();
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

  describe('o sino', () => {
    const erro = (issue: number, updatedAt = 'a') => ({ issue, phase: 'build' as const, status: 'error' as const, role: 'dv' as const, note: `falhou ${issue}`, log: [], updatedAt });
    beforeEach(() => localStorage.clear());

    it('mostra 5 avisos, e o resto em "Ver mais"', async () => {
      // 5 erros + 2 portas com algo esperando
      api.overview.mockResolvedValue(fakeOverview({ running: [1, 2, 3, 4, 5].map(n => erro(n)) }));
      renderAt('/', '/', <PortasPage />);
      await userEvent.click(await screen.findByRole('button', { name: 'Avisos: há um erro' }));
      expect(screen.getByRole('button', { name: /#5 · falhou 5/ })).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /1 para refinar/ })).not.toBeInTheDocument();
      await userEvent.click(screen.getByRole('button', { name: 'Ver mais 2' }));
      expect(screen.getByRole('button', { name: /1 para refinar/ })).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /Ver mais/ })).not.toBeInTheDocument();
    });

    it('limpar apaga os avisos, continua valendo ao voltar e não mexe nas portas', async () => {
      api.overview.mockResolvedValue(fakeOverview({ running: [erro(22)] }));
      const first = renderAt('/', '/', <PortasPage />);
      await userEvent.click(await screen.findByRole('button', { name: 'Avisos: há um erro' }));
      await userEvent.click(screen.getByRole('button', { name: 'Limpar' }));
      expect(screen.getByText('Nenhum aviso agora.')).toBeInTheDocument();
      expect(screen.getByText('3 coisas esperam você, em 2 portas')).toBeInTheDocument();
      first.unmount();

      const second = renderAt('/', '/', <PortasPage />);
      await screen.findByText('3 coisas esperam você, em 2 portas');
      expect(screen.getByRole('button', { name: 'Avisos' })).toBeInTheDocument();
      second.unmount();

      // Um erro novo na mesma issue avisa de novo, sem trazer de volta o que foi limpo.
      api.overview.mockResolvedValue(fakeOverview({ running: [erro(22, 'b')] }));
      renderAt('/', '/', <PortasPage />);
      await userEvent.click(await screen.findByRole('button', { name: 'Avisos: há um erro' }));
      expect(screen.queryByRole('button', { name: /1 para refinar/ })).not.toBeInTheDocument();
    });

    it('algo que saiu da porta e voltou avisa de novo', async () => {
      const vazias = fakeOverview().doors.map(d => ({ ...d, count: 0, items: [] }));
      localStorage.setItem('cleandeski.avisos', JSON.stringify(['porta:1:40', 'porta:4:33']));
      api.overview.mockResolvedValue(fakeOverview({ doors: vazias }));
      const first = renderAt('/', '/', <PortasPage />);
      await waitFor(() => expect(localStorage.getItem('cleandeski.avisos')).toBe('[]'));
      first.unmount();
      api.overview.mockResolvedValue(fakeOverview());
      renderAt('/', '/', <PortasPage />);
      expect(await screen.findByRole('button', { name: 'Avisos: algo espera você' })).toBeInTheDocument();
    });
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

  it('quem vem da porta 1 encontra a issue selecionada e marcada como refinada', async () => {
    const s = fakeState();
    s.proposals[40]!.status = 'accepted';
    api.state.mockResolvedValue(s);
    renderAt('/priorizar?issue=40', '/priorizar', <PriorizarPage />);
    const row = await screen.findByTestId('linha-40');
    expect(row).toHaveClass('sel');
    expect(row).toHaveTextContent('refinada');
  });

  it('a tag refinada continua na issue que já está na Mesa, e só nas refinadas', async () => {
    const s = fakeState();
    s.proposals[40]!.status = 'accepted';
    s.backlog.week = [40];
    api.state.mockResolvedValue(s);
    renderAt('/priorizar', '/priorizar', <PriorizarPage />);
    const row = await screen.findByTestId('linha-40');
    expect(within(row).getByText('refinada')).toBeInTheDocument();
    expect(within(row).getByText('na Mesa')).toBeInTheDocument();
    expect(screen.getAllByText('refinada')).toHaveLength(1);
  });

  it('arrasta para dentro da fila, mesmo com uma sugestão do Scrum esperando', async () => {
    // Cada linha mede 40px, na ordem em que aparece.
    const rect = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      const i = [...document.querySelectorAll('[data-sort]')].indexOf(this);
      return { top: Math.max(0, i) * 40, height: 40, bottom: 1000 } as DOMRect;
    });
    const base = fakeState();
    api.state.mockResolvedValue(fakeState({ settings: { ...base.settings, capacity: 1 }, backlog: { ...base.backlog, suggestion: { order: [22, 23, 40], highlight: null, weekNote: 'Cabe.', status: 'pending' } } }));
    renderAt('/priorizar', '/priorizar', <PriorizarPage />);
    // 22 · linha da fila · 23 · 40
    fireEvent.pointerDown(await screen.findByTestId('linha-40'), { button: 0, pointerId: 1, clientX: 0, clientY: 300 });
    fireEvent.pointerMove(window, { pointerId: 1, clientX: 0, clientY: 180 });
    expect(screen.getByTestId('linha-40')).toHaveClass('lifted', 'in');
    expect(screen.getByTestId('linha-22')).toHaveStyle({ transform: 'translateY(80px)' });
    fireEvent.pointerUp(window, { pointerId: 1, clientX: 0, clientY: 180 });
    expect(await screen.findByText(/Entram na fila: #40\./)).toBeInTheDocument();
    expect(screen.getByTestId('linha-40')).not.toHaveClass('lifted');
    expect(screen.getByRole('button', { name: 'Aceitar a ordem' })).toBeDisabled();
    await userEvent.click(screen.getByRole('button', { name: 'Salvar a ordem' }));
    expect(api.reorder).toHaveBeenCalledWith([40, 22, 23]);
    rect.mockRestore();
  });

  it('perto da borda a lista rola sozinha', async () => {
    const { container } = renderAt('/priorizar', '/priorizar', <PriorizarPage />);
    const row = await screen.findByTestId('linha-22');
    const content = container.querySelector<HTMLElement>('.content')!;
    vi.spyOn(content, 'getBoundingClientRect').mockReturnValue({ top: 0, bottom: 500 } as DOMRect);
    fireEvent.pointerDown(row, { button: 0, pointerId: 1, clientX: 0, clientY: 250 });
    fireEvent.pointerMove(window, { pointerId: 1, clientX: 0, clientY: 490 });
    await waitFor(() => expect(content.scrollTop).toBeGreaterThan(0));
    fireEvent.pointerUp(window, { pointerId: 1, clientX: 0, clientY: 490 });
    await waitFor(() => expect(row).not.toHaveClass('lifted'));
  });

  it('Esc cancela o arrasto', async () => {
    renderAt('/priorizar', '/priorizar', <PriorizarPage />);
    const row = await screen.findByTestId('linha-22');
    fireEvent.pointerDown(row, { button: 0, pointerId: 1, clientX: 0, clientY: 0 });
    fireEvent.pointerMove(window, { pointerId: 1, clientX: 0, clientY: 50 });
    expect(row).toHaveClass('lifted');
    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => expect(row).not.toHaveClass('lifted'));
    expect(screen.queryByText(/Você mudou a ordem/)).not.toBeInTheDocument();
  });

  it('↓ move a linha selecionada e salvar manda a nova ordem', async () => {
    renderAt('/priorizar', '/priorizar', <PriorizarPage />);
    await userEvent.click(await screen.findByTestId('linha-22'));
    await userEvent.keyboard('{ArrowDown}');
    await userEvent.click(screen.getByRole('button', { name: 'Salvar a ordem' }));
    expect(api.reorder).toHaveBeenCalledWith([40, 22, 23]);
  });

  it('dá para deixar só uma vaga e mandar uma issue', async () => {
    const base = fakeState();
    api.state.mockResolvedValue(fakeState({ settings: { ...base.settings, capacity: 2 } }));
    api.settings.mockImplementation(async () => { api.state.mockResolvedValue(fakeState({ settings: { ...base.settings, capacity: 1 } })); });
    renderAt('/priorizar', '/priorizar', <PriorizarPage />);
    await screen.findByTestId('linha-22');
    await userEvent.click(screen.getByRole('button', { name: 'Menos uma vaga' }));
    expect(api.settings).toHaveBeenCalledWith({ capacity: 1 });
    expect(await screen.findByText('cabe 1 na fila')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Menos uma vaga' })).toBeDisabled();
    await userEvent.click(screen.getByRole('button', { name: 'Mandar a fila para a Mesa' }));
    expect(api.setWeek).toHaveBeenCalledWith([22]);
  });

  it('mandar a semana leva as primeiras issues até a capacidade', async () => {
    renderAt('/priorizar', '/priorizar', <PriorizarPage />);
    await userEvent.click(await screen.findByRole('button', { name: 'Mandar a fila para a Mesa' }));
    expect(api.setWeek).toHaveBeenCalledWith([22, 40, 23]);
  });

  it('depois de mandar, segue para a lista de planos', async () => {
    renderAt('/priorizar', '*', <Routes><Route path="/priorizar" element={<PriorizarPage />} /><Route path="/planos" element={<ListaPage door={3} />} /></Routes>);
    await userEvent.click(await screen.findByRole('button', { name: 'Mandar a fila para a Mesa' }));
    expect(await screen.findByText('Nenhum plano espera você')).toBeInTheDocument();
  });

  it('se o envio falha, fica na tela e mostra o erro', async () => {
    api.setWeek.mockRejectedValue(new Error('A fila tem 1 vaga.'));
    renderAt('/priorizar', '/priorizar', <PriorizarPage />);
    await userEvent.click(await screen.findByRole('button', { name: 'Mandar a fila para a Mesa' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('A fila tem 1 vaga.');
  });
});

describe('Portas 3 e 4 · a lista vem primeiro', () => {
  const plan = (issue: number, status: 'pending' | 'planning' | 'error' | 'approved') => ({ issue, status, summary: '', steps: [{ title: 'a', detail: '' }], questions: [{ id: 't1', text: 'Paginar?', options: ['Não', 'Sim'] }], filesRead: 1, answers: {}, updatedAt: '' });
  const run = (issue: number, phase: 'plan' | 'build' | 'preview' | 'done', status: 'working' | 'waiting' | 'error' | 'idle', role: 'tl' | 'dv' | 'qa') => ({ issue, phase, status, role, note: 'nota', log: [], updatedAt: '' });
  const row = (n: number) => screen.getByRole('link', { name: new RegExp(`#${n} ·`) });

  it('Planos separa o que espera você do que está a caminho, e cada um abre o seu', async () => {
    api.state.mockResolvedValue(fakeState({
      plans: { 22: plan(22, 'pending'), 40: plan(40, 'planning'), 23: plan(23, 'error') },
      runs: { 22: run(22, 'plan', 'waiting', 'tl'), 40: run(40, 'plan', 'working', 'tl'), 23: run(23, 'plan', 'error', 'tl') },
    }));
    renderAt('/planos', '/planos', <ListaPage door={3} />);
    expect(await screen.findByText('1 plano espera você')).toBeInTheDocument();
    expect(row(22)).toHaveAttribute('href', '/issue/22?aba=plano');
    expect(row(22)).toHaveTextContent('1 passo · 1 pergunta para você');
    expect(row(40)).toHaveTextContent('planejando');
    expect(row(23)).toHaveAttribute('href', '/issue/23?aba=andamento');
  });

  it('Prévias mostra o que testar, o que está sendo feito e o que já tem PR', async () => {
    const review = { issue: 22, summary: '', suggestions: [], checklist: [{ id: 'c1', text: 'a', result: 'pass' as const }, { id: 'c2', text: 'b' }], updatedAt: '' };
    api.state.mockResolvedValue(fakeState({ reviews: { 22: review }, runs: { 22: run(22, 'preview', 'waiting', 'qa'), 40: run(40, 'build', 'working', 'dv'), 23: run(23, 'done', 'idle', 'qa') } }));
    renderAt('/previas', '/previas', <ListaPage door={4} />);
    expect(await screen.findByText('1 prévia espera você')).toBeInTheDocument();
    expect(row(22)).toHaveTextContent('1 de 2 itens testados');
    expect(row(40)).toHaveTextContent('construindo');
    expect(row(23)).toHaveTextContent('PR aberto');
  });

  it('as abas levam para a lista, mesmo com nada esperando', async () => {
    renderAt('/previas', '/previas', <ListaPage door={4} />);
    expect(await screen.findByRole('link', { name: 'Planos · 0 Tech Lead' })).toHaveAttribute('href', '/planos');
    expect(screen.getByRole('link', { name: /Prévias/ })).toHaveAttribute('href', '/previas');
    expect(await screen.findByRole('button', { name: 'Ver os planos' })).toBeInTheDocument();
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

  it('ao aprovar, passa para o Dev e segue para o Andamento', async () => {
    const s = withPlan();
    s.plans[22]!.answers = { t1: 'Não' };
    api.state.mockResolvedValue(s);
    api.approvePlan.mockImplementation(async () => { api.state.mockResolvedValue({ ...s, plans: { 22: { ...s.plans[22]!, status: 'approved' } }, runs: { 22: { ...s.runs[22]!, phase: 'build', status: 'working', role: 'dv', note: 'Preparando a pasta e as dependências' } } }); });
    renderAt('/issue/22?aba=plano', '/issue/:n', <IssuePage />);
    await userEvent.click(await screen.findByRole('button', { name: 'Aprovar o plano' }));
    expect(await screen.findByText('Passando para o Dev…')).toBeInTheDocument();
    expect(await screen.findByRole('heading', { name: 'Andamento' }, { timeout: 3000 })).toBeInTheDocument();
    expect(screen.getByText('Preparando a pasta e as dependências')).toBeInTheDocument();
    expect(screen.queryByText('Passando para o Dev…')).not.toBeInTheDocument();
  });

  it('com o plano aprovado, mostra o que foi escolhido, mas não deixa mudar', async () => {
    const s = withPlan();
    s.plans[22] = { ...s.plans[22]!, status: 'approved', answers: { t1: 'Não' } };
    api.state.mockResolvedValue(s);
    renderAt('/issue/22?aba=plano', '/issue/:n', <IssuePage />);
    const chosen = await screen.findByRole('button', { name: /^Não/ });
    expect(chosen).toHaveAttribute('aria-pressed', 'true');
    expect(chosen).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Sim' })).toBeDisabled();
    expect(screen.queryByRole('button', { name: /Criar uma issue/ })).not.toBeInTheDocument();
  });

  it('se a aprovação falha, fica no plano e mostra o erro', async () => {
    const s = withPlan();
    s.plans[22]!.answers = { t1: 'Não' };
    api.state.mockResolvedValue(s);
    api.approvePlan.mockRejectedValue(new Error('Este plano não está esperando você.'));
    renderAt('/issue/22?aba=plano', '/issue/:n', <IssuePage />);
    await userEvent.click(await screen.findByRole('button', { name: 'Aprovar o plano' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Este plano não está esperando você.');
    expect(screen.queryByText('Passando para o Dev…')).not.toBeInTheDocument();
  });

  it('a spec mostra o essencial e recolhe o detalhe técnico', async () => {
    const s = withPlan();
    s.plans[22] = { ...s.plans[22]!, summary: 'A lista abre mais rápido. O `select` fica menor.', steps: [{ title: '1. Buscar menos dados', detail: 'Mudar o `select` do repository.' }] };
    s.proposals[22] = { ...s.proposals[40]!, issue: 22, status: 'accepted', criteria: ['Abre em 1 s'] };
    api.state.mockResolvedValue(s);
    renderAt('/issue/22?aba=plano', '/issue/:n', <IssuePage />);
    expect(await screen.findByText('A lista abre mais rápido.')).toBeVisible();
    expect(screen.getByText(/do repository/)).not.toBeVisible();
    expect(screen.getByText('Abre em 1 s')).not.toBeVisible();
    await userEvent.click(screen.getByText('Buscar menos dados'));
    expect(screen.getByText(/do repository/)).toBeVisible();
    expect(screen.getByText('Paginar?').compareDocumentPosition(screen.getByText('Buscar menos dados'))).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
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

describe('As 4 portas dentro de uma issue', () => {
  it.each([['plano', 'Planos'], ['andamento', 'Construção'], ['previa', 'Prévias']])('em %s, as portas continuam no topo e dá para voltar', async (aba, marcada) => {
    api.overview.mockResolvedValue(fakeOverview({ running: [{ issue: 22, phase: 'plan', status: 'working', role: 'tl', note: '', log: [], updatedAt: '' }] }));
    api.state.mockResolvedValue(fakeState({ runs: { 22: { issue: 22, phase: 'build', status: 'working', role: 'dv', note: '', log: [], updatedAt: '' } } }));
    renderAt(`/issue/22?aba=${aba}`, '/issue/:n', <IssuePage />);
    const doors = within(await screen.findByRole('navigation', { name: 'Etapas' }));
    expect(await doors.findByRole('link', { name: 'Refinar · 1 PO' })).toHaveAttribute('href', '/refinar/40');
    expect(doors.getByRole('link', { name: 'Priorizar · 0 Scrum' })).toHaveAttribute('href', '/priorizar');
    await waitFor(() => expect(doors.getByRole('link', { name: new RegExp(marcada) })).toHaveClass('active'));
    expect(screen.queryByRole('navigation', { name: 'Partes desta issue' })).not.toBeInTheDocument();
  });

  it('com o PR aberto, a linha do tempo ainda abre o plano e a construção', async () => {
    api.state.mockResolvedValue(fakeState({
      plans: { 22: { issue: 22, status: 'approved', summary: 'Buscar menos dados.', steps: [{ title: 'a', detail: '' }], questions: [], filesRead: 1, answers: {}, updatedAt: '' } },
      runs: { 22: { issue: 22, phase: 'done', status: 'idle', role: 'qa', note: '', log: [{ at: '2026-12-24T10:00:00Z', role: 'dv', text: 'Editou a.ts' }], updatedAt: '' } },
    }));
    renderAt('/issue/22?aba=previa', '/issue/:n', <IssuePage />);
    await userEvent.click(await screen.findByRole('link', { name: '1. Plano' }));
    expect(screen.getByText('Buscar menos dados.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('link', { name: '2. Construção' }));
    expect(screen.getByText('Editou a.ts')).toBeInTheDocument();
  });

  it('enquanto o Tech Lead planeja, mostra os passos dele; o que ainda não chegou não abre', async () => {
    api.state.mockResolvedValue(fakeState({
      plans: { 22: { issue: 22, status: 'planning', summary: '', steps: [{ title: 'a', detail: '' }], questions: [], filesRead: 0, answers: {}, updatedAt: '' } },
      runs: { 22: { issue: 22, phase: 'plan', status: 'working', role: 'tl', note: 'Lendo', log: [{ at: '2026-12-24T10:00:00Z', role: 'tl', text: 'Leu a.ts' }], updatedAt: '' } },
    }));
    renderAt('/issue/22?aba=plano', '/issue/:n', <IssuePage />);
    expect(await screen.findByText('Leu a.ts')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: '2. Construção' })).not.toBeInTheDocument();
  });

  it('o link do andamento abre a spec quando o plano fica pronto', async () => {
    api.state.mockResolvedValue(fakeState({
      plans: { 22: { issue: 22, status: 'pending', summary: 'Buscar menos dados.', steps: [{ title: 'a', detail: '' }], questions: [], filesRead: 1, answers: {}, updatedAt: '' } },
      runs: { 22: { issue: 22, phase: 'plan', status: 'waiting', role: 'tl', note: '', log: [], updatedAt: '' } },
    }));
    renderAt('/issue/22?aba=andamento', '/issue/:n', <IssuePage />);
    expect(await screen.findByRole('button', { name: 'Aprovar o plano' })).toBeInTheDocument();
  });
});

describe('Construção · a etapa do Dev', () => {
  const run = { phase: 'build' as const, role: 'dv' as const, note: 'Editou a.ts', log: [], updatedAt: '' };

  it('as abas mostram as 5 etapas, com quem cuida de cada uma', async () => {
    renderAt('/construcao', '/construcao', <ListaPage door="dv" />);
    const tabs = within(await screen.findByRole('navigation', { name: 'Etapas' }));
    expect(await tabs.findByRole('link', { name: 'Construção · 1 Dev' })).toHaveClass('active');
    expect(tabs.getAllByRole('link').map(l => l.textContent)).toEqual(['Refinar · 1 PO', 'Priorizar · 0 Scrum', 'Planos · 0 Tech Lead', 'Construção · 1 Dev', 'Prévias · 2 QA']);
  });

  it('separa o que deu erro, o que está em construção e o que já foi para o QA', async () => {
    api.state.mockResolvedValue(fakeState({ runs: {
      22: { ...run, issue: 22, status: 'working' }, 23: { ...run, issue: 23, status: 'error' }, 40: { ...run, issue: 40, role: 'qa', phase: 'review', status: 'working' },
    } }));
    renderAt('/construcao', '/construcao', <ListaPage door="dv" />);
    expect(await screen.findByText('O Dev parou em 1 issue')).toBeInTheDocument();
    const group = (name: string) => within(screen.getByRole('heading', { name }).closest('section')!).getByRole('link');
    expect(group('Precisam de você')).toHaveAttribute('href', '/issue/23?aba=andamento');
    expect(group('Em construção')).toHaveAttribute('href', '/issue/22?aba=andamento');
    expect(group('Já com o QA')).toHaveAttribute('href', '/issue/40?aba=andamento');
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
