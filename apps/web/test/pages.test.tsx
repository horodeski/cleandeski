import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { fakeOverview, fakeState, renderAt } from './render';

const api = vi.hoisted(() => ({
  overview: vi.fn(), state: vi.fn(), answerProposal: vi.fn(), acceptProposal: vi.fn(), returnToBacklog: vi.fn(), createTask: vi.fn(),
  prioritize: vi.fn(), decideSuggestion: vi.fn(), reorder: vi.fn(), setWeek: vi.fn(), sync: vi.fn(), settings: vi.fn(),
  answerPlan: vi.fn(), approvePlan: vi.fn(), planChanges: vi.fn(), reviewSuggestion: vi.fn(), adjust: vi.fn(), changes: vi.fn(), addComment: vi.fn(), removeComment: vi.fn(), openPR: vi.fn(), retry: vi.fn(), createIssue: vi.fn(),
}));
vi.mock('../src/api/client', () => ({ api, ApiError: Error }));

import { usageSince } from '../src/lib/usage';
import { PortasPage } from '../src/features/portas/PortasPage';
import { Route, Routes } from 'react-router-dom';
import { BacklogPage } from '../src/features/backlog/BacklogPage';
import { ListaPage } from '../src/features/lista/ListaPage';
import { IssuePage } from '../src/features/issue/IssuePage';
import { PadroesPage } from '../src/features/padroes/PadroesPage';
import { DiarioPage } from '../src/features/diario/DiarioPage';

beforeEach(() => {
  Object.values(api).forEach(f => f.mockReset());
  api.overview.mockResolvedValue(fakeOverview());
  api.state.mockResolvedValue(fakeState());
  Object.entries(api).forEach(([k, f]) => { if (k !== 'overview' && k !== 'state') f.mockResolvedValue({ ok: true }); });
  api.changes.mockResolvedValue({ files: [], uncommitted: false });
});

describe('Mesa · as 3 portas', () => {
  it('soma o que espera você e mostra cada porta', async () => {
    renderAt('/', '/', <PortasPage />);
    expect(await screen.findByText('3 coisas esperam você, em 2 portas')).toBeInTheDocument();
    const p1 = screen.getByTestId('porta-1');
    expect(within(p1).getByText('#40 · Melhorar o campo de hora')).toBeInTheDocument();
    expect(within(screen.getByTestId('porta-2')).getByText('Nada esperando.')).toBeInTheDocument();
    expect(screen.getByText(/Editou attachments.ts/)).toBeInTheDocument();
  });

  it('sem nada esperando, mostra as issues lidas e por onde começar', async () => {
    api.overview.mockResolvedValue(fakeOverview({ doors: fakeOverview().doors.map(d => ({ ...d, count: 0, items: [] })) }));
    api.state.mockResolvedValue(fakeState({ proposals: {} }));
    renderAt('/', '/', <PortasPage />);
    expect(await screen.findByText(/3 issues lidas do GitHub/)).toBeInTheDocument();
    expect(within(screen.getByTestId('porta-1')).getByText('3 issues no backlog')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Ver o backlog' }));
    expect(await screen.findByText('outra tela')).toBeInTheDocument();
  });

  it('a Construção mostra o PR que espera você e o que está andando, e leva à lista', async () => {
    renderAt('/', '/', <PortasPage />);
    const p3 = within(await screen.findByTestId('porta-3'));
    expect(p3.getByText('PRs para abrir')).toBeInTheDocument();
    expect(await p3.findByRole('button', { name: /#22 · PUT de anexos/ })).toHaveTextContent('trabalhando');
    expect(p3.getByRole('button', { name: /#33/ })).toHaveTextContent('É com você');
    await userEvent.click(p3.getByRole('button', { name: 'Ver a construção' }));
    expect(await screen.findByText('outra tela')).toBeInTheDocument();
  });

  it('sem PR esperando, a Construção põe a que deu erro na frente', async () => {
    const run = { phase: 'build' as const, role: 'dv' as const, note: '', log: [], updatedAt: '' };
    const doors = fakeOverview().doors.map(d => (d.n === 3 ? { ...d, count: 0, items: [] } : d));
    api.overview.mockResolvedValue(fakeOverview({ doors, running: [{ ...run, issue: 22, status: 'working' }, { ...run, issue: 23, status: 'error' }, { ...run, issue: 40, role: 'tl', phase: 'plan', status: 'working' }] }));
    renderAt('/', '/', <PortasPage />);
    const p3 = within(await screen.findByTestId('porta-3'));
    expect(p3.getByText('parou com erro')).toBeInTheDocument();
    expect(p3.getAllByRole('button').map(b => b.textContent)).toEqual([expect.stringContaining('#23'), expect.stringContaining('#22'), 'Ver a construção']);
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

  it('sem nada em construção, o cartão continua na Mesa e diz isso', async () => {
    const doors = fakeOverview().doors.map(d => (d.n === 3 ? { ...d, count: 0, items: [] } : d));
    api.overview.mockResolvedValue(fakeOverview({ doors, running: [] }));
    renderAt('/', '/', <PortasPage />);
    const p3 = within(await screen.findByTestId('porta-3'));
    expect(p3.getByText('Nada em construção.')).toBeInTheDocument();
    expect(p3.getByRole('button', { name: 'Ver a construção' })).toBeDisabled();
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
    expect(screen.getByRole('button', { name: 'Foco ligado' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Avisos' })).toBeInTheDocument();
    await userEvent.keyboard('f');
    expect(screen.getByRole('button', { name: 'Foco' })).toBeInTheDocument();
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
      expect(screen.queryByRole('button', { name: /1 decisão no backlog/ })).not.toBeInTheDocument();
      await userEvent.click(screen.getByRole('button', { name: 'Ver mais 2' }));
      expect(screen.getByRole('button', { name: /1 decisão no backlog/ })).toBeInTheDocument();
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
      expect(screen.queryByRole('button', { name: /1 decisão no backlog/ })).not.toBeInTheDocument();
    });

    it('algo que saiu da porta e voltou avisa de novo', async () => {
      const vazias = fakeOverview().doors.map(d => ({ ...d, count: 0, items: [] }));
      localStorage.setItem('cleandeski.avisos', JSON.stringify(['porta:1:40', 'porta:3:33']));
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

describe('Porta 1 · Backlog, a ordem', () => {
  it('a sugestão do PO mostra de onde para onde e pode ser aceita', async () => {
    api.state.mockResolvedValue(fakeState({ backlog: { order: [22, 40, 23], reasons: {}, goals: { 23: 'Praticar testes E2E' }, sizes: { 23: 'M' }, ordering: 'idle', week: [], suggestion: { order: [22, 23, 40], highlight: { issue: 23, reason: 'Treina E2E.', from: 3, to: 2 }, weekNote: 'Cabe.', status: 'pending' } } }));
    renderAt('/backlog', '/backlog/:n?', <BacklogPage />);
    expect(await screen.findByText('O PO montou esta ordem de prioridade para você')).toBeInTheDocument();
    expect(screen.getByText(/A #23 subiu de 3º para 2º: Treina E2E/)).toBeInTheDocument();
    expect(screen.getByText('Nenhuma issue selecionada')).toBeInTheDocument();
    expect(within(screen.getByTestId('linha-23')).getByText('parece média')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Usar esta ordem' }));
    expect(api.decideSuggestion).toHaveBeenCalledWith(true, undefined);
  });

  it('quem vem de outra tela encontra a issue selecionada e marcada como refinada', async () => {
    const s = fakeState();
    s.proposals[40]!.status = 'accepted';
    api.state.mockResolvedValue(s);
    renderAt('/backlog/40', '/backlog/:n?', <BacklogPage />);
    const row = await screen.findByTestId('linha-40');
    expect(row).toHaveClass('sel');
    expect(row).toHaveTextContent('refinada');
  });

  it('a tag refinada continua na issue que já está na Mesa, e só nas refinadas', async () => {
    const s = fakeState();
    s.proposals[40]!.status = 'accepted';
    s.backlog.week = [40];
    api.state.mockResolvedValue(s);
    renderAt('/backlog', '/backlog/:n?', <BacklogPage />);
    const row = await screen.findByTestId('linha-40');
    expect(within(row).getByText('refinada')).toBeInTheDocument();
    expect(within(row).getByText('na Mesa')).toBeInTheDocument();
    expect(screen.getAllByText('refinada')).toHaveLength(1);
  });

  it('arrasta para dentro da fila, mesmo com uma sugestão do PO esperando', async () => {
    // Cada linha mede 40px, na ordem em que aparece.
    const rect = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      const i = [...document.querySelectorAll('[data-sort]')].indexOf(this);
      return { top: Math.max(0, i) * 40, height: 40, bottom: 1000 } as DOMRect;
    });
    const base = fakeState();
    api.state.mockResolvedValue(fakeState({ settings: { ...base.settings, capacity: 1 }, backlog: { ...base.backlog, suggestion: { order: [22, 23, 40], highlight: null, weekNote: 'Cabe.', status: 'pending' } } }));
    renderAt('/backlog', '/backlog/:n?', <BacklogPage />);
    // 22 · linha da fila · 23 · 40
    fireEvent.pointerDown(await screen.findByTestId('linha-40'), { button: 0, pointerId: 1, clientX: 0, clientY: 300 });
    fireEvent.pointerMove(window, { pointerId: 1, clientX: 0, clientY: 180 });
    expect(screen.getByTestId('linha-40')).toHaveClass('lifted', 'in');
    expect(screen.getByTestId('linha-22')).toHaveStyle({ transform: 'translateY(80px)' });
    fireEvent.pointerUp(window, { pointerId: 1, clientX: 0, clientY: 180 });
    expect(await screen.findByText(/Entram na fila: #40\./)).toBeInTheDocument();
    expect(screen.getByTestId('linha-40')).not.toHaveClass('lifted');
    expect(screen.getByRole('button', { name: 'Usar esta ordem' })).toBeDisabled();
    await userEvent.click(screen.getByRole('button', { name: 'Salvar a ordem' }));
    expect(api.reorder).toHaveBeenCalledWith([40, 22, 23]);
    rect.mockRestore();
  });

  it('perto da borda a lista rola sozinha', async () => {
    const { container } = renderAt('/backlog', '/backlog/:n?', <BacklogPage />);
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
    renderAt('/backlog', '/backlog/:n?', <BacklogPage />);
    const row = await screen.findByTestId('linha-22');
    fireEvent.pointerDown(row, { button: 0, pointerId: 1, clientX: 0, clientY: 0 });
    fireEvent.pointerMove(window, { pointerId: 1, clientX: 0, clientY: 50 });
    expect(row).toHaveClass('lifted');
    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => expect(row).not.toHaveClass('lifted'));
    expect(screen.queryByText(/Você mudou a ordem/)).not.toBeInTheDocument();
  });

  it('↓ move a linha selecionada e salvar manda a nova ordem', async () => {
    renderAt('/backlog', '/backlog/:n?', <BacklogPage />);
    await userEvent.click(await screen.findByTestId('linha-22'));
    await userEvent.keyboard('{ArrowDown}');
    await userEvent.click(screen.getByRole('button', { name: 'Salvar a ordem' }));
    expect(api.reorder).toHaveBeenCalledWith([40, 22, 23]);
  });

  it('dá para deixar só uma vaga e mandar uma issue', async () => {
    const base = fakeState();
    api.state.mockResolvedValue(fakeState({ settings: { ...base.settings, capacity: 2 } }));
    api.settings.mockImplementation(async () => { api.state.mockResolvedValue(fakeState({ settings: { ...base.settings, capacity: 1 } })); });
    renderAt('/backlog', '/backlog/:n?', <BacklogPage />);
    await screen.findByTestId('linha-22');
    await userEvent.click(screen.getByRole('button', { name: 'Menos uma vaga' }));
    expect(api.settings).toHaveBeenCalledWith({ capacity: 1 });
    expect(await screen.findByText('cabe 1 na fila')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Menos uma vaga' })).toBeDisabled();
    await userEvent.click(screen.getByRole('button', { name: 'Mandar a fila para a Mesa' }));
    expect(api.setWeek).toHaveBeenCalledWith([22]);
  });

  it('mandar a semana leva as primeiras issues até a capacidade', async () => {
    renderAt('/backlog', '/backlog/:n?', <BacklogPage />);
    await userEvent.click(await screen.findByRole('button', { name: 'Mandar a fila para a Mesa' }));
    expect(api.setWeek).toHaveBeenCalledWith([22, 40, 23]);
  });

  it('com tudo refinado, mandar a fila segue para a lista de planos', async () => {
    const s = fakeState();
    s.proposals[40]!.status = 'accepted';
    s.settings.capacity = 1;
    s.backlog = { ...s.backlog, order: [40, 22, 23], week: [] };
    api.state.mockResolvedValue(s);
    renderAt('/backlog', '*', <Routes><Route path="/backlog/:n?" element={<BacklogPage />} /><Route path="/planos" element={<ListaPage door={2} />} /></Routes>);
    await userEvent.click(await screen.findByRole('button', { name: 'Mandar a fila para a Mesa' }));
    expect(await screen.findByText('Nenhum plano espera você')).toBeInTheDocument();
  });

  it('com issue rasa na fila, mandar fica na tela e abre a que o PO vai refinar', async () => {
    renderAt('/backlog', '/backlog/:n?', <BacklogPage />);
    api.setWeek.mockImplementation(async () => {
      const s = fakeState();
      s.proposals[22] = { ...s.proposals[40]!, issue: 22, status: 'refining' };
      s.backlog.week = [22, 40, 23];
      api.state.mockResolvedValue(s);
    });
    await userEvent.click(await screen.findByRole('button', { name: 'Mandar a fila para a Mesa' }));
    expect(await screen.findByText('Quando terminar, a proposta aparece aqui.')).toBeInTheDocument();
    expect(screen.getByTestId('linha-22')).toHaveClass('sel');
    expect(within(screen.getByTestId('linha-22')).getByText('refinando…')).toBeInTheDocument();
  });

  describe('de quem é a ordem', () => {
    const suggestion = { order: [22, 40, 23], highlight: null, weekNote: 'Cabe.', status: 'accepted' as const };
    const band = () => within(screen.getByTestId('ordem-do-po'));

    it('sem prioridade ainda, diz isso e oferece pedir ao PO', async () => {
      renderAt('/backlog', '/backlog/:n?', <BacklogPage />);
      expect(await screen.findByText('Ainda não há uma ordem de prioridade')).toBeInTheDocument();
      await userEvent.click(screen.getByRole('button', { name: 'Pedir a ordem ao PO' }));
      expect(api.prioritize).toHaveBeenCalled();
    });

    it('enquanto o PO monta a ordem, avisa', async () => {
      const s = fakeState();
      s.backlog.ordering = 'working';
      api.state.mockResolvedValue(s);
      renderAt('/backlog', '/backlog/:n?', <BacklogPage />);
      expect(await screen.findByText('O PO está montando a ordem de prioridade…')).toBeInTheDocument();
      expect(band().queryByRole('button')).not.toBeInTheDocument();
    });

    it('depois de aceita, continua dizendo que foi o PO que montou', async () => {
      const s = fakeState();
      s.backlog.suggestion = suggestion;
      api.state.mockResolvedValue(s);
      renderAt('/backlog', '/backlog/:n?', <BacklogPage />);
      expect(await screen.findByText('Esta ordem de prioridade foi montada pelo PO para você')).toBeInTheDocument();
      expect(screen.queryByText(/Você mudou\. /)).not.toBeInTheDocument();
    });

    it('marca o que a pessoa mudou, com a posição que o PO sugeriu, e dá para voltar', async () => {
      const s = fakeState();
      s.backlog = { ...s.backlog, order: [23, 22, 40], suggestion };
      api.state.mockResolvedValue(s);
      renderAt('/backlog', '/backlog/:n?', <BacklogPage />);
      expect(await screen.findByText('Ordem de prioridade do PO, com 1 mudança sua')).toBeInTheDocument();
      expect(within(screen.getByTestId('linha-23')).getByText('Você mudou. O PO sugeriu 3º.')).toBeInTheDocument();
      await userEvent.click(screen.getByRole('button', { name: 'Voltar à ordem do PO' }));
      await userEvent.click(screen.getByRole('button', { name: 'Salvar a ordem' }));
      expect(api.reorder).toHaveBeenCalledWith([22, 40, 23]);
    });

    it('se ela manteve a sua, a tela não diz que é do PO', async () => {
      const s = fakeState();
      s.backlog.suggestion = { ...suggestion, status: 'rejected' };
      api.state.mockResolvedValue(s);
      renderAt('/backlog', '/backlog/:n?', <BacklogPage />);
      expect(await screen.findByText('Esta é a sua ordem')).toBeInTheDocument();
    });
  });

  it('issue fora da fila mostra o porquê da posição e como entrar', async () => {
    const s = fakeState();
    s.settings.capacity = 1;
    api.state.mockResolvedValue(s);
    renderAt('/backlog', '/backlog/:n?', <BacklogPage />);
    await userEvent.click(await screen.findByTestId('linha-23'));
    expect(screen.getByText('Por que está nesta posição')).toBeInTheDocument();
    expect(screen.getByText(/Arraste para cima da linha amarela/)).toBeInTheDocument();
  });

  it('cria uma tarefa só com o título, e ela aparece selecionada', async () => {
    const s = fakeState();
    api.createTask.mockImplementation(async () => {
      const issue = { ...s.issues[1]!, number: 41, title: 'Calculadora' };
      api.state.mockResolvedValue({ ...s, issues: [...s.issues, issue], backlog: { ...s.backlog, order: [...s.backlog.order, 41] } });
      return issue;
    });
    renderAt('/backlog', '/backlog/:n?', <BacklogPage />);
    await userEvent.click(await screen.findByRole('button', { name: 'Nova tarefa' }));
    expect(screen.getByRole('button', { name: 'Criar no GitHub' })).toBeDisabled();
    await userEvent.type(screen.getByLabelText('O que você quer fazer'), 'Calculadora');
    await userEvent.click(screen.getByRole('button', { name: 'Criar no GitHub' }));
    expect(api.createTask).toHaveBeenCalledWith('Calculadora', '');
    await waitFor(() => expect(screen.getByTestId('linha-41')).toHaveClass('sel'));
    expect(screen.queryByLabelText('O que você quer fazer')).not.toBeInTheDocument();
  });

  it.each([['o botão', () => userEvent.click(screen.getByRole('button', { name: 'Nova tarefa' }))], ['a tecla N', () => userEvent.keyboard('n')]])('%s cria uma tarefa a partir de qualquer tela', async (_, act) => {
    renderAt('/documentacao', '/documentacao', <DiarioPage />);
    await screen.findByRole('button', { name: 'Nova tarefa' });
    await act();
    expect(await screen.findByText('outra tela')).toBeInTheDocument();
  });

  it('com uma ordem sem salvar, a tarefa nova espera e a ordem não se perde', async () => {
    renderAt('/backlog', '/backlog/:n?', <BacklogPage />);
    await userEvent.click(await screen.findByTestId('linha-22'));
    await userEvent.keyboard('{ArrowDown}');
    await userEvent.click(screen.getByRole('button', { name: 'Nova tarefa' }));
    expect(screen.getByText('Salve ou desfaça a ordem antes de criar.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Salvar a ordem' })).toBeInTheDocument();
  });

  it('sem nenhuma issue, o convite é criar a primeira tarefa', async () => {
    const s = fakeState();
    api.state.mockResolvedValue({ ...s, issues: [], proposals: {}, backlog: { ...s.backlog, order: [], week: [] } });
    renderAt('/backlog', '/backlog/:n?', <BacklogPage />);
    await userEvent.click(await screen.findByRole('button', { name: 'Criar a primeira tarefa' }));
    expect(screen.getByLabelText('O que você quer fazer')).toBeInTheDocument();
  });

  it('na tarefa nova, diz para onde ela vai; se falha, mostra o erro e guarda o texto', async () => {
    api.createTask.mockRejectedValue(new Error('Para criar issues, ponha um GITHUB_TOKEN no .env.'));
    renderAt('/backlog?nova=1', '/backlog/:n?', <BacklogPage />);
    await userEvent.type(await screen.findByLabelText('O que você quer fazer'), 'Calculadora');
    expect(screen.getByText(/O PO detalha quando/)).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText(/Detalhes/), 'Pronto quando: soma dois números');
    expect(screen.getByText(/vai direto para o Tech Lead\.$/, { selector: '[role=status]' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Criar no GitHub' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('GITHUB_TOKEN');
    expect(screen.getByLabelText('O que você quer fazer')).toHaveValue('Calculadora');
  });

  it('se o envio falha, fica na tela e mostra o erro', async () => {
    api.setWeek.mockRejectedValue(new Error('A fila tem 1 vaga.'));
    renderAt('/backlog', '/backlog/:n?', <BacklogPage />);
    await userEvent.click(await screen.findByRole('button', { name: 'Mandar a fila para a Mesa' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('A fila tem 1 vaga.');
  });
});

describe('Porta 1 · Backlog, a proposta', () => {
  it('mostra a issue ao lado da proposta e responde a pergunta', async () => {
    renderAt('/backlog/40', '/backlog/:n?', <BacklogPage />);
    expect(await screen.findByText('Campo de hora que só aceita horário válido')).toBeInTheDocument();
    expect(screen.getByText('ruim de usar')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Sim recomendada' }));
    expect(api.answerProposal).toHaveBeenCalledWith(40, 'q1', 'Sim');
  });

  it('leva uma opção para uma issue separada; enquanto isso ela não pode ser escolhida', async () => {
    renderAt('/backlog/40', '/backlog/:n?', <BacklogPage />);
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
    renderAt('/backlog/40', '/backlog/:n?', <BacklogPage />);
    expect(await screen.findByRole('link', { name: /virou a #41/ })).toHaveAttribute('href', 'https://x/41');
    expect(screen.getByRole('button', { name: 'Sim' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Seguir o sistema' })).toBeEnabled();
  });

  it('a tecla A aceita a proposta', async () => {
    renderAt('/backlog/40', '/backlog/:n?', <BacklogPage />);
    await screen.findByText('Campo de hora que só aceita horário válido');
    await userEvent.keyboard('a');
    await waitFor(() => expect(api.acceptProposal).toHaveBeenCalledWith(40, {}));
  });

  it('avisa quando ficou maior que o palpite, e D devolve ao backlog', async () => {
    const s = fakeState();
    s.proposals[40]!.size = 'G';
    s.backlog.sizes = { 40: 'P' };
    api.state.mockResolvedValue(s);
    renderAt('/backlog/40', '/backlog/:n?', <BacklogPage />);
    expect(await screen.findByRole('note')).toHaveTextContent('de pequena para grande');
    await userEvent.keyboard('d');
    await waitFor(() => expect(api.returnToBacklog).toHaveBeenCalledWith(40, undefined));
    expect(await screen.findByText('#40 de volta ao backlog')).toBeInTheDocument();
  });

  it('mostra que está salvando e, depois de aceitar, para onde a issue foi', async () => {
    let finish = () => {};
    api.acceptProposal.mockReturnValue(new Promise<void>(r => { finish = r; }));
    renderAt('/backlog/40', '/backlog/:n?', <BacklogPage />);
    await userEvent.click(await screen.findByRole('button', { name: 'Aceitar' }));
    expect(await screen.findByRole('button', { name: 'Aceitando…' })).toBeDisabled();
    expect(screen.getByText('Atualizando a issue no GitHub…')).toBeInTheDocument();
    const s = fakeState();
    s.proposals[40]!.status = 'accepted';
    api.state.mockResolvedValue(s);
    finish();
    expect(await screen.findByText('#40 refinada')).toBeInTheDocument();
    expect(await screen.findByText(/Tech Lead já começou o plano/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Ver os planos' }));
    expect(await screen.findByText('outra tela')).toBeInTheDocument();
  });

  it('editar e aceitar manda o título e os critérios novos', async () => {
    renderAt('/backlog/40', '/backlog/:n?', <BacklogPage />);
    await userEvent.click(await screen.findByRole('button', { name: 'Editar' }));
    const title = screen.getByLabelText('Título');
    await userEvent.clear(title);
    await userEvent.type(title, 'Campo de hora melhor');
    await userEvent.click(screen.getByRole('button', { name: 'Aceitar' }));
    await waitFor(() => expect(api.acceptProposal).toHaveBeenCalledWith(40, { title: 'Campo de hora melhor', criteria: ['Só aceita 00:00 a 23:59', 'Teclado numérico no celular'] }));
  });

  it('um erro da API aparece na tela', async () => {
    api.acceptProposal.mockRejectedValue(new Error('GitHub 403: sem permissão'));
    renderAt('/backlog/40', '/backlog/:n?', <BacklogPage />);
    await userEvent.click(await screen.findByRole('button', { name: 'Aceitar' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('GitHub 403');
  });
});

describe('Portas 2 e 3 · a lista vem primeiro', () => {
  const plan = (issue: number, status: 'pending' | 'planning' | 'error' | 'approved') => ({ issue, status, summary: '', steps: [{ title: 'a', detail: '' }], questions: [{ id: 't1', text: 'Paginar?', options: ['Não', 'Sim'] }], filesRead: 1, answers: {}, updatedAt: '' });
  const run = (issue: number, phase: 'plan' | 'build' | 'preview' | 'done', status: 'working' | 'waiting' | 'error' | 'idle', role: 'tl' | 'dv' | 'qa') => ({ issue, phase, status, role, note: 'nota', log: [], updatedAt: '' });
  const row = (n: number) => screen.getByRole('link', { name: new RegExp(`#${n} ·`) });

  it('Planos separa o que espera você do que está a caminho, e cada um abre o seu', async () => {
    api.state.mockResolvedValue(fakeState({
      plans: { 22: plan(22, 'pending'), 40: plan(40, 'planning'), 23: plan(23, 'error') },
      runs: { 22: run(22, 'plan', 'waiting', 'tl'), 40: run(40, 'plan', 'working', 'tl'), 23: run(23, 'plan', 'error', 'tl') },
    }));
    renderAt('/planos', '/planos', <ListaPage door={2} />);
    expect(await screen.findByText('1 plano espera você')).toBeInTheDocument();
    expect(row(22)).toHaveAttribute('href', '/issue/22?aba=plano');
    expect(row(22)).toHaveTextContent('1 passo · 1 pergunta para você');
    expect(row(40)).toHaveTextContent('planejando');
    expect(row(23)).toHaveAttribute('href', '/issue/23?aba=andamento');
  });

  it('Construção mostra o PR que espera você, o que está sendo feito e o que já tem PR', async () => {
    const review = { issue: 22, summary: '', suggestions: [{ text: 'x', severity: 'baixa' as const }], updatedAt: '' };
    api.state.mockResolvedValue(fakeState({ reviews: { 22: review }, runs: { 22: run(22, 'preview', 'waiting', 'qa'), 40: run(40, 'build', 'working', 'dv'), 23: run(23, 'done', 'idle', 'qa') } }));
    renderAt('/construcao', '/construcao', <ListaPage door={3} />);
    expect(await screen.findByText('1 issue precisa de você')).toBeInTheDocument();
    expect(row(22)).toHaveTextContent('1 sugestão. Falta abrir o PR.');
    expect(row(22)).toHaveAttribute('href', '/issue/22?aba=andamento');
    expect(row(40)).toHaveTextContent('construindo');
    expect(row(23)).toHaveTextContent('PR aberto');
  });

  it('as abas levam para a lista, mesmo com nada esperando', async () => {
    renderAt('/construcao', '/construcao', <ListaPage door={3} />);
    expect(await screen.findByRole('link', { name: 'Planos · 0 Tech Lead' })).toHaveAttribute('href', '/planos');
    expect(screen.getByRole('link', { name: /Construção/ })).toHaveAttribute('href', '/construcao');
    expect(await screen.findByRole('button', { name: 'Ver os planos' })).toBeInTheDocument();
  });
});

describe('Portas 2 e 3 · issue', () => {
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

  const reviewed = () => fakeState({
    runs: { 22: { issue: 22, phase: 'preview', status: 'waiting', role: 'qa', note: '', branch: 'cleandeski/22-put', log: [{ at: '2026-12-24T10:00:00Z', role: 'dv', text: 'Editou a.ts' }], updatedAt: '' } },
    reviews: { 22: { issue: 22, summary: 'Testes passam.', suggestions: [{ text: 'Validar no servidor', severity: 'media', decision: 'accepted' }], updatedAt: '' } },
  });

  it('a revisão do QA e o PR ficam junto do andamento, e o PR abre com o seu clique', async () => {
    api.state.mockResolvedValue(reviewed());
    renderAt('/issue/22', '/issue/:n', <IssuePage />);
    expect(await screen.findByText('Testes passam.')).toBeInTheDocument();
    expect(screen.getByText('Editou a.ts')).toBeInTheDocument();
    expect(api.openPR).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Abrir PR em rascunho' }));
    expect(api.openPR).toHaveBeenCalledWith(22);
  });

  it('dá para mandar só as sugestões aceitas, ou escrever o que mudar', async () => {
    api.state.mockResolvedValue(reviewed());
    renderAt('/issue/22', '/issue/:n', <IssuePage />);
    await userEvent.click(await screen.findByRole('button', { name: 'Mandar 1 ajuste para o Dev' }));
    expect(api.adjust).toHaveBeenLastCalledWith(22, undefined);
    await userEvent.click(screen.getByRole('button', { name: 'Pedir ajuste' }));
    await userEvent.type(screen.getByLabelText('O que o Dev deve mudar'), 'mensagem genérica');
    await userEvent.click(screen.getByRole('button', { name: 'Mandar para o Dev' }));
    expect(api.adjust).toHaveBeenLastCalledWith(22, 'mensagem genérica');
  });

  const changed = { uncommitted: false, files: [
    { path: 'src/a.ts', status: 'modified', additions: 1, deletions: 1, binary: false, eol: false, truncated: false, lines: [{ kind: 'hunk', text: 'load' }, { kind: 'del', text: 'velho()', old: 3 }, { kind: 'add', text: 'novo()', new: 3 }] },
    { path: 'logo.png', status: 'added', additions: 0, deletions: 0, binary: true, eol: false, truncated: false, lines: [] },
  ] };

  it('mostra os arquivos que o Dev mudou e deixa comentar uma linha', async () => {
    api.state.mockResolvedValue(reviewed()); api.changes.mockResolvedValue(changed);
    renderAt('/issue/22', '/issue/:n', <IssuePage />);
    const file = await screen.findByRole('button', { name: /src\/a\.ts/ });
    expect(screen.queryByText('novo()')).not.toBeInTheDocument();
    await userEvent.click(file);
    expect(screen.getByText('velho()')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Comentar a linha 3' }));
    await userEvent.type(screen.getByLabelText('O que ajustar na linha 3'), 'troque o nome');
    await userEvent.click(screen.getByRole('button', { name: 'Comentar' }));
    expect(api.addComment).toHaveBeenCalledWith(22, { path: 'src/a.ts', line: 3, side: 'new', code: 'novo()', text: 'troque o nome' });
    await waitFor(() => expect(screen.queryByLabelText('O que ajustar na linha 3')).not.toBeInTheDocument());
    await userEvent.click(screen.getByRole('button', { name: 'Abrir todos' }));
    expect(screen.getByText(/Arquivo binário/)).toBeInTheDocument();
  });

  it('os comentários vão para o Dev junto com as sugestões, e dá para excluir', async () => {
    const s = reviewed();
    s.reviews[22]!.comments = [{ id: 'c1', path: 'src/a.ts', line: 3, side: 'new', code: 'novo()', text: 'troque o nome' }];
    api.state.mockResolvedValue(s); api.changes.mockResolvedValue(changed);
    renderAt('/issue/22', '/issue/:n', <IssuePage />);
    expect(await screen.findByText('O Dev ainda não viu o seu comentário.')).toBeInTheDocument();
    await userEvent.click(await screen.findByRole('button', { name: /src\/a\.ts/ }));
    expect(screen.getByText('troque o nome')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Excluir' }));
    expect(api.removeComment).toHaveBeenCalledWith(22, 'c1');
    await userEvent.click(screen.getByRole('button', { name: 'Mandar 2 ajustes para o Dev' }));
    expect(api.adjust).toHaveBeenCalledWith(22, undefined);
  });

  it('com o PR aberto, dá para ler as mudanças, mas não comentar', async () => {
    const s = reviewed();
    s.runs[22]!.phase = 'done'; s.reviews[22]!.prUrl = 'https://x/pull/1';
    api.state.mockResolvedValue(s); api.changes.mockResolvedValue(changed);
    renderAt('/issue/22', '/issue/:n', <IssuePage />);
    await userEvent.click(await screen.findByRole('button', { name: /src\/a\.ts/ }));
    expect(screen.getByText('novo()')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Comentar/ })).not.toBeInTheDocument();
  });

  it('enquanto o Dev ajusta, a revisão antiga não aparece', async () => {
    const s = reviewed();
    s.runs[22] = { ...s.runs[22]!, phase: 'build', status: 'working', role: 'dv' };
    api.state.mockResolvedValue(s);
    renderAt('/issue/22', '/issue/:n', <IssuePage />);
    expect(await screen.findByText('Editou a.ts')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Abrir PR em rascunho' })).not.toBeInTheDocument();
  });
});

describe('As 3 portas dentro de uma issue', () => {
  it.each([['plano', 'Planos'], ['andamento', 'Construção']])('em %s, as portas continuam no topo e dá para voltar', async (aba, marcada) => {
    api.overview.mockResolvedValue(fakeOverview({ running: [{ issue: 22, phase: 'plan', status: 'working', role: 'tl', note: '', log: [], updatedAt: '' }] }));
    api.state.mockResolvedValue(fakeState({ runs: { 22: { issue: 22, phase: 'build', status: 'working', role: 'dv', note: '', log: [], updatedAt: '' } } }));
    renderAt(`/issue/22?aba=${aba}`, '/issue/:n', <IssuePage />);
    const doors = within(await screen.findByRole('navigation', { name: 'Etapas' }));
    expect(await doors.findByRole('link', { name: 'Backlog · 1 PO' })).toHaveAttribute('href', '/backlog/40');
    await waitFor(() => expect(doors.getByRole('link', { name: new RegExp(marcada) })).toHaveClass('active'));
    expect(screen.queryByRole('navigation', { name: 'Partes desta issue' })).not.toBeInTheDocument();
  });

  it('com o PR aberto, a linha do tempo ainda abre o plano e a construção', async () => {
    api.state.mockResolvedValue(fakeState({
      plans: { 22: { issue: 22, status: 'approved', summary: 'Buscar menos dados.', steps: [{ title: 'a', detail: '' }], questions: [], filesRead: 1, answers: {}, updatedAt: '' } },
      runs: { 22: { issue: 22, phase: 'done', status: 'idle', role: 'qa', note: '', log: [{ at: '2026-12-24T10:00:00Z', role: 'dv', text: 'Editou a.ts' }], updatedAt: '' } },
    }));
    renderAt('/issue/22', '/issue/:n', <IssuePage />);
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

describe('Construção · o Dev e o QA', () => {
  const run = { phase: 'build' as const, role: 'dv' as const, note: 'Editou a.ts', log: [], updatedAt: '' };

  it('as abas mostram as 3 etapas, com quem cuida de cada uma', async () => {
    renderAt('/construcao', '/construcao', <ListaPage door={3} />);
    const tabs = within(await screen.findByRole('navigation', { name: 'Etapas' }));
    expect(await tabs.findByRole('link', { name: 'Construção · 2 Dev' })).toHaveClass('active');
    expect(tabs.getAllByRole('link').map(l => l.textContent)).toEqual(['Backlog · 1 PO', 'Planos · 0 Tech Lead', 'Construção · 2 Dev']);
  });

  it('separa o que deu erro do que está com o Dev ou com o QA', async () => {
    api.state.mockResolvedValue(fakeState({ runs: {
      22: { ...run, issue: 22, status: 'working' }, 23: { ...run, issue: 23, status: 'error' }, 40: { ...run, issue: 40, role: 'qa', phase: 'review', status: 'working' },
    } }));
    renderAt('/construcao', '/construcao', <ListaPage door={3} />);
    expect(await screen.findByText('1 issue precisa de você')).toBeInTheDocument();
    const group = (name: string) => within(screen.getByRole('heading', { name }).closest('section')!).getAllByRole('link').map(l => l.getAttribute('href'));
    expect(group('Precisam de você')).toEqual(['/issue/23?aba=andamento']);
    expect(group('Em construção')).toEqual(['/issue/22?aba=andamento', '/issue/40?aba=andamento']);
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
      { id: '1', at: '2026-12-24T10:00:00Z', issue: 40, door: 2, title: 'Formato de 24 h?', choice: 'Seguir o sistema', outcome: 'different', reason: 'uso 12 h' },
      { id: '2', at: '2026-12-24T10:05:00Z', issue: null, door: 1, title: 'Semana', choice: '#22', outcome: 'accepted' },
    ] }));
    renderAt('/documentacao', '/documentacao', <DiarioPage />);
    expect(await screen.findByText('Seu motivo: “uso 12 h”')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Backlog · 1' }));
    expect(screen.queryByText('Formato de 24 h?')).not.toBeInTheDocument();
    expect(screen.getByText('Semana')).toBeInTheDocument();
  });
});

describe('Consumo', () => {
  const use = (id: string, at: Date, issue: number | null, role: 'po' | 'dv', costUsd: number) => ({ id, at: at.toISOString(), issue, role, costUsd, inputTokens: 1000, outputTokens: 100 });
  const old = new Date(Date.now() - 30 * 86_400_000);
  const usage = [use('0', old, 22, 'po', 4), use('1', new Date(), 22, 'dv', 1.5), use('2', new Date(), 40, 'po', 0.25), use('3', new Date(), null, 'po', 0.05)];

  it('o topo soma todas as tarefas de hoje e mostra quanto foi de cada uma', async () => {
    api.state.mockResolvedValue(fakeState({ usage }));
    renderAt('/', '/', <PortasPage />);
    const top = await screen.findByRole('button', { name: 'Consumo de todas as tarefas' });
    expect(top).toHaveTextContent('Hoje, no totalUS$ 1,80');
    await userEvent.click(top);
    expect(screen.getByRole('button', { name: /^#22 · PUT de anexos.*1,50$/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^#40 · Melhorar o campo de hora.*0,25$/ })).toBeInTheDocument();
    expect(screen.getByText('Ordem do backlog (PO)')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /^Semana/ }));
    expect(screen.getByText('Na semana, por tarefa')).toBeInTheDocument();
  });

  it('dentro da issue, só conta o que é dela', async () => {
    api.state.mockResolvedValue(fakeState({ usage }));
    renderAt('/issue/22', '/issue/:n', <IssuePage />);
    const panel = (await screen.findByRole('heading', { name: 'Consumo da #22' })).closest('section')!;
    expect(await within(panel).findByText('US$ 5,50')).toBeInTheDocument();
    expect(within(panel).getByText('Dev')).toBeInTheDocument();
    expect(within(panel).getByText('US$ 4,00')).toBeInTheDocument(); // o PO, sem a ordem do backlog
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

describe('Barra lateral', () => {
  it('todo item tem nome, na ordem da tela', async () => {
    renderAt('/', '/', <PortasPage />);
    const rail = within(await screen.findByRole('navigation', { name: 'Navegação' }));
    const names = ['Mesa', 'Documentação', 'Projeto', 'Padrões', 'Time'];
    expect(rail.getAllByRole('link').map(i => i.textContent)).toEqual(names);
    expect(rail.getByRole('button', { name: 'Tour desta tela' })).toBeInTheDocument();
  });
  it('abre com o mouse, continua aberta ao trocar de tela e fecha quando ele sai', async () => {
    renderAt('/', '*', <Routes><Route path="/" element={<PortasPage />} /><Route path="/padroes" element={<PadroesPage />} /></Routes>);
    const panel = () => screen.getByRole('navigation', { name: 'Navegação' }).firstElementChild!;
    const link = await screen.findByRole('link', { name: 'Padrões' });
    expect(panel()).not.toHaveClass('open');
    await userEvent.hover(link);
    expect(panel()).toHaveClass('open');
    await userEvent.click(link);
    await screen.findByLabelText('Arquitetura');
    expect(panel()).toHaveClass('open');
    await userEvent.hover(panel());
    await userEvent.unhover(panel());
    expect(panel()).not.toHaveClass('open');
  });
});

describe('Padrões do projeto', () => {
  it('mostra o que está salvo e salva tudo junto, sem perder os outros campos', async () => {
    const s = fakeState();
    s.settings.standards = { architecture: 'em camadas', design: '', code: '', tests: '', avoid: '' };
    api.state.mockResolvedValue(s);
    renderAt('/padroes', '/padroes', <PadroesPage />);
    expect(await screen.findByLabelText('Arquitetura')).toHaveValue('em camadas');
    expect(screen.getByRole('button', { name: 'Salvar' })).toBeDisabled();
    await userEvent.type(screen.getByLabelText('Testes'), 'Vitest');
    await userEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    expect(api.settings).toHaveBeenCalledWith({ standards: { architecture: 'em camadas', design: '', code: '', tests: 'Vitest', avoid: '' } });
    expect(await screen.findByText(/^Salvo/)).toBeInTheDocument();
  });
  it('se não salvar, mostra o erro e mantém o que você escreveu', async () => {
    api.settings.mockRejectedValue(new Error('Sem conexão'));
    renderAt('/padroes', '/padroes', <PadroesPage />);
    await userEvent.type(await screen.findByLabelText('Arquitetura'), 'módulos');
    await userEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Sem conexão');
    expect(screen.getByLabelText('Arquitetura')).toHaveValue('módulos');
  });
});
