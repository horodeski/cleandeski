import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import { fakeOverview, fakeState, renderAt } from './render';

const api = vi.hoisted(() => ({
  overview: vi.fn(), state: vi.fn(), answerProposal: vi.fn(), acceptProposal: vi.fn(), returnToBacklog: vi.fn(), createTask: vi.fn(),
  setWeek: vi.fn(), sync: vi.fn(), settings: vi.fn(),
  answerPlan: vi.fn(), approvePlan: vi.fn(), planChanges: vi.fn(), reviewSuggestion: vi.fn(), adjust: vi.fn(), changes: vi.fn(), addComment: vi.fn(), removeComment: vi.fn(), openPR: vi.fn(), retry: vi.fn(), pull: vi.fn(), createIssue: vi.fn(),
}));
vi.mock('../src/api/client', () => ({ api, ApiError: Error }));

import type { Delivery } from '@cleandeski/shared';
import { duration } from '../src/lib/numeros';
import { usageSince } from '../src/lib/usage';
import { PortasPage } from '../src/features/portas/PortasPage';
import { ListaPage } from '../src/features/lista/ListaPage';
import { IssuePage } from '../src/features/issue/IssuePage';
import { NovaPage } from '../src/features/folha/NovaPage';
import { RefinarPage } from '../src/features/folha/RefinarPage';
import { PadroesPage } from '../src/features/padroes/PadroesPage';
import { AppRoutes } from '../src/app/App';
import { DadosPage } from '../src/features/dados/DadosPage';
import { TourProvider } from '../src/features/tour/TourProvider';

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
    expect(await screen.findByText('2 folhas com você.')).toBeInTheDocument();
    const p1 = screen.getByTestId('porta-1');
    expect(within(p1).getByRole('link', { name: 'Melhorar o campo de hora' })).toBeInTheDocument();
    expect(within(screen.getByTestId('porta-2')).getByText('Nenhum plano na mesa.')).toBeInTheDocument();
    expect(screen.getByText(/Editou attachments.ts/)).toBeInTheDocument();
  });

  it('sem nada esperando, diz quantas há no backlog, e R abre o quadro', async () => {
    api.overview.mockResolvedValue(fakeOverview({ doors: fakeOverview().doors.map(d => ({ ...d, count: 0, items: [] })) }));
    api.state.mockResolvedValue(fakeState({ proposals: {} }));
    renderAt('/', '/', <PortasPage />);
    expect(await screen.findByText(/2 no backlog\./)).toBeInTheDocument();
    await userEvent.keyboard('r');
    expect(screen.getByRole('button', { name: /^Backlog/ })).toHaveAttribute('aria-expanded', 'true');
  });

  it('na coluna do PO fica só o que já saiu do backlog', async () => {
    const s = fakeState();
    s.issues.push({ ...s.issues[1]!, number: 41, title: 'Refinada' });
    s.backlog.order.push(41);
    s.proposals[41] = { ...s.proposals[40]!, issue: 41, status: 'accepted', questions: [] };
    api.state.mockResolvedValue(s);
    renderAt('/', '/', <PortasPage />);
    const p1 = within(await screen.findByTestId('porta-1'));
    await p1.findByRole('link', { name: 'Refinada' });
    expect(p1.getAllByRole('article').map(x => x.textContent)).toEqual([expect.stringMatching(/#40.*1 pergunta para você.*Refinar/), expect.stringMatching(/#41.*refinada.*Mandar para o Plano/)]);
  });

  it('a Construção mostra o que o Dev está fazendo, e o Teste, o PR que espera você', async () => {
    renderAt('/', '/', <PortasPage />);
    const p3 = within(await screen.findByTestId('porta-3'));
    const p4 = within(screen.getByTestId('porta-4'));
    expect((await p3.findByRole('link', { name: 'PUT de anexos' })).closest('article')).toHaveClass('away');
    expect(p4.getByRole('heading', { name: 'Teste' }).parentElement).toHaveTextContent('QA');
    const pr = p4.getByRole('link', { name: 'Pomodoro' });
    expect(pr).toHaveAttribute('href', '/issue/33?aba=andamento');
    expect(pr.closest('article')).not.toHaveClass('away');
    await userEvent.click(p4.getByRole('heading', { name: 'Teste' }));
    expect(await screen.findByText('outra tela')).toBeInTheDocument();
  });

  it('a que deu erro vem na frente e conta como sua; cada agente trabalha na faixa dele', async () => {
    const run = { phase: 'build' as const, role: 'dv' as const, note: '', log: [], updatedAt: '' };
    const doors = fakeOverview().doors.map(d => (d.n === 3 ? { ...d, count: 0, items: [] } : d));
    api.overview.mockResolvedValue(fakeOverview({ doors, running: [{ ...run, issue: 22, status: 'working' }, { ...run, issue: 23, status: 'error' }, { ...run, issue: 40, role: 'tl', phase: 'plan', status: 'working' }] }));
    renderAt('/', '/', <PortasPage />);
    const p3 = within(await screen.findByTestId('porta-3'));
    expect(screen.getByText('2 folhas com você.')).toBeInTheDocument();
    expect(p3.getAllByRole('article').map(b => b.textContent)).toEqual([expect.stringContaining('#23'), expect.stringContaining('#22')]);
    expect(within(screen.getByTestId('porta-2')).getByRole('article')).toHaveTextContent('#40');
  });

  it('tenta de novo a issue com erro sem sair da Mesa, e só nela há o botão', async () => {
    const run = { phase: 'build' as const, role: 'dv' as const, note: '', log: [], updatedAt: '' };
    api.overview.mockResolvedValue(fakeOverview({ running: [{ ...run, issue: 22, status: 'working' }, { ...run, issue: 23, status: 'error' }] }));
    api.retry.mockRejectedValue(new Error('Esta tarefa não parou com erro.'));
    renderAt('/', '/', <PortasPage />);
    const button = await screen.findByRole('button', { name: /Tentar de novo/ });
    await userEvent.click(button);
    expect(api.retry).toHaveBeenCalledExactlyOnceWith(23);
    expect(await screen.findByRole('alert')).toHaveTextContent('Esta tarefa não parou com erro.');
    expect(screen.queryByText('outra tela')).not.toBeInTheDocument();
  });

  it('sem nada em construção, a faixa continua na Mesa e diz isso', async () => {
    const doors = fakeOverview().doors.map(d => (d.n === 3 ? { ...d, count: 0, items: [] } : d));
    api.overview.mockResolvedValue(fakeOverview({ doors, running: [] }));
    renderAt('/', '/', <PortasPage />);
    const p3 = within(await screen.findByTestId('porta-3'));
    expect(p3.getByText('Nada em construção.')).toBeInTheDocument();
    expect(p3.queryByRole('article')).not.toBeInTheDocument();
  });

  it('a Mesa não tem mais o foco', async () => {
    localStorage.clear();
    renderAt('/', '/', <PortasPage />);
    expect(await screen.findByRole('button', { name: 'Avisos: algo espera você' })).toBeInTheDocument();
    await userEvent.keyboard('f');
    expect(screen.queryByRole('button', { name: /^Foco/ })).not.toBeInTheDocument();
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
      expect(screen.getByText('3 folhas com você.')).toBeInTheDocument();
      first.unmount();

      const second = renderAt('/', '/', <PortasPage />);
      await screen.findByText('3 folhas com você.');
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

describe('Tarefa nova', () => {
  it.each([['o botão', () => userEvent.click(screen.getByRole('button', { name: 'Nova tarefa' }))], ['a tecla N', () => userEvent.keyboard('n')]])('%s cria uma tarefa a partir de qualquer tela', async (_, act) => {
    renderAt('/dados', '/dados', <DadosPage />);
    await screen.findByRole('button', { name: 'Nova tarefa' });
    await act();
    expect(await screen.findByText('outra tela')).toBeInTheDocument();
  });

  it('na tarefa nova, diz para onde ela vai; se falha, mostra o erro e guarda o texto', async () => {
    api.createTask.mockRejectedValue(new Error('Para criar issues, ponha um GITHUB_TOKEN no .env.'));
    renderAt('/nova', '/nova', <NovaPage />);
    await userEvent.type(await screen.findByLabelText('O que você quer fazer'), 'Calculadora');
    expect(screen.getByText(/O PO detalha quando/)).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText(/Detalhes/), 'Pronto quando: soma dois números');
    expect(screen.getByText(/dá para ir direto para o Plano\.$/, { selector: '[role=status]' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Criar no GitHub' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('GITHUB_TOKEN');
    expect(screen.getByLabelText('O que você quer fazer')).toHaveValue('Calculadora');
  });
});

describe('Porta 1 · a tarefa sem proposta aberta', () => {
  const open = () => renderAt('/refinar/23', '/refinar/:n', <RefinarPage />);
  const refined = () => { const s = fakeState(); s.proposals[23] = { ...s.proposals[40]!, issue: 23, status: 'accepted', questions: [] }; return s; };

  it('a que está no backlog abre lá, por cima da Mesa', async () => {
    open();
    expect(await screen.findByText('outra tela')).toBeInTheDocument();
  });

  it('a refinada vai para o Plano, sem mexer no resto', async () => {
    const s = refined();
    s.backlog.week = [40, 22];
    s.runs[22] = { issue: 22, phase: 'done', status: 'idle', role: 'qa', note: '', log: [], updatedAt: '' };
    api.state.mockResolvedValue(s);
    open();
    await userEvent.click(await screen.findByRole('button', { name: 'Mandar para o Plano' }));
    expect(api.setWeek).toHaveBeenCalledExactlyOnceWith([40, 23]);
  });

  it('com a Mesa cheia, diz o motivo e não deixa mandar', async () => {
    const s = refined();
    s.settings.capacity = 1;
    api.state.mockResolvedValue(s);
    open();
    expect(await screen.findByText('A Mesa está cheia.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Mandar para o Plano' })).toBeDisabled();
  });

  it('se o PO parou com erro, mostra o motivo e tenta de novo', async () => {
    const s = fakeState();
    s.proposals[23] = { ...s.proposals[40]!, issue: 23, status: 'error' };
    s.runs[23] = { issue: 23, phase: 'refine', status: 'error', role: 'po', note: 'Sem resposta', log: [], updatedAt: '' };
    api.state.mockResolvedValue(s);
    open();
    expect(await screen.findByRole('alert')).toHaveTextContent('Sem resposta');
    await userEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    expect(api.retry).toHaveBeenCalledWith(23);
  });

  it('a tarefa nova é uma folha em branco e, criada, abre por cima da Mesa', async () => {
    api.createTask.mockResolvedValue({ ...fakeState().issues[1]!, number: 41 });
    renderAt('/nova', '/nova', <NovaPage />);
    expect(await screen.findByRole('button', { name: 'Criar no GitHub' })).toBeDisabled();
    await userEvent.type(screen.getByLabelText('O que você quer fazer'), 'Calculadora');
    await userEvent.click(screen.getByRole('button', { name: 'Criar no GitHub' }));
    expect(api.createTask).toHaveBeenCalledWith('Calculadora', '', []);
    expect(await screen.findByText('outra tela')).toBeInTheDocument();
  });
});

describe('Porta 1 · a folha do PO', () => {
  const open = () => renderAt('/refinar/40', '/refinar/:n', <RefinarPage />);
  const answered = () => { const s = fakeState(); s.proposals[40]!.answers = { q1: 'Sim' }; return s; };
  const send = () => screen.findByRole('button', { name: 'Mandar para o Plano' });

  describe('enquanto o PO escreve', () => {
    const at = '2026-12-27T10:00:00Z';
    const writing = (log?: string[]) => {
      const s = fakeState();
      s.proposals[40] = { ...s.proposals[40]!, status: 'refining', questions: [], updatedAt: at };
      if (log) s.runs[40] = { issue: 40, phase: 'refine', status: 'working', role: 'po', note: '', updatedAt: at, log: [{ at: '2026-12-26T10:00:00Z', role: 'po', text: 'Leu velho.ts' }, ...log.map(text => ({ at, role: 'po' as const, text }))] };
      return s;
    };
    const steps = async () => { await screen.findByText('O PO está escrevendo a folha'); return screen.getAllByRole('listitem').filter(x => x.closest('.etapas')).map(x => `${x.className}: ${x.textContent}`); };

    it('mostra as etapas e as seções, com a folha ocupada', async () => {
      api.state.mockResolvedValue(writing(['Leu a.ts', 'Leu b.ts', 'Leu a.ts', 'Escrevendo as regras']));
      open();
      expect(await steps()).toEqual(['feita: Leu a tarefa', 'feita: Leu 2 arquivos', 'atual: Escrevendo as regras', 'proxima: Perguntas para você']);
      const sheet = screen.getByText('O PO está escrevendo a folha').closest('article')!;
      expect(sheet).toHaveAttribute('aria-busy', 'true');
      expect(within(sheet).getAllByRole('heading').map(h => h.textContent)).toEqual(['POO PO está escrevendo a folha', 'Melhorar o campo de hora', 'Regras de negócio', 'Critérios de aceite', 'Cenários de teste']);
      const order = [...sheet.querySelectorAll<HTMLElement>('.tinta i')].map(x => x.style.getPropertyValue('--i'));
      expect(order).toEqual(order.map((_, i) => String(i)));
    });

    it('a etapa acompanha o que o PO registrou nesta tentativa', async () => {
      api.state.mockResolvedValue(writing([]));
      const { unmount } = open();
      expect((await steps())[0]).toBe('atual: Lendo a tarefa');
      unmount();
      api.state.mockResolvedValue(writing(['Procurou hora', 'Leu a.ts']));
      open();
      expect((await steps()).slice(0, 2)).toEqual(['feita: Leu a tarefa', 'atual: Lendo o código, 1 arquivo']);
    });

    it('sem registro do trabalho, mostra as quatro etapas fixas', async () => {
      api.state.mockResolvedValue(writing());
      open();
      expect(await steps()).toEqual(['feita: Leu a tarefa', 'feita: Leu 3 arquivos', 'atual: Escrevendo as regras', 'proxima: Perguntas para você']);
    });
  });

  it('clicar na mesa em volta fecha a folha; no papel, não', async () => {
    open();
    await userEvent.click(await screen.findByText('Falta 1 resposta sua.'));
    await userEvent.click(screen.getByLabelText('Título'));
    // Selecionar um texto e soltar fora do papel também não fecha.
    fireEvent.mouseDown(screen.getByLabelText('Título'));
    fireEvent.click(screen.getByRole('main'));
    expect(screen.queryByText('outra tela')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('main'));
    expect(await screen.findByText('outra tela')).toBeInTheDocument();
  });

  it('com uma resposta escrita e não salva, clicar fora volta para ela', async () => {
    open();
    await userEvent.click(await screen.findByRole('button', { name: 'Outra' }));
    await userEvent.type(screen.getByLabelText('Sua resposta'), 'só no celular');
    await userEvent.click(screen.getByRole('main'));
    expect(screen.getByLabelText('Sua resposta')).toHaveFocus();
    expect(screen.getByLabelText('Sua resposta')).toHaveValue('só no celular');
  });

  it('mostra a tarefa com regras e cenários, e só libera o Plano com tudo respondido', async () => {
    const s = fakeState();
    Object.assign(s.proposals[40]!, { rules: ['Vale para os dois campos'], scenarios: [{ given: 'o campo vazio', when: 'digito 25:00', then: 'aparece um aviso' }] });
    api.state.mockResolvedValue(s);
    open();
    expect(await screen.findByLabelText('Título')).toHaveValue('Campo de hora que só aceita horário válido');
    expect(screen.getByLabelText('Regra 1')).toHaveValue('Vale para os dois campos');
    expect(screen.getByLabelText('Quando, no cenário 1')).toHaveValue('digito 25:00');
    expect(screen.getByText('Falta 1 resposta sua.')).toBeInTheDocument();
    expect(await send()).toBeDisabled();
    await userEvent.keyboard('a');
    expect(api.acceptProposal).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Sim recomendada' }));
    expect(api.answerProposal).toHaveBeenCalledWith(40, 'q1', 'Sim');
  });

  it('dá para responder com as próprias palavras, e mudar depois', async () => {
    open();
    await userEvent.click(await screen.findByRole('button', { name: 'Outra' }));
    await userEvent.type(screen.getByLabelText('Sua resposta'), 'só no celular');
    api.state.mockResolvedValue({ ...fakeState(), proposals: { 40: { ...fakeState().proposals[40]!, answers: { q1: 'só no celular' } } } });
    await userEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    expect(api.answerProposal).toHaveBeenCalledWith(40, 'q1', 'só no celular');
    expect(await screen.findByText('só no celular')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /^Mudar a resposta/ }));
    expect(screen.getByRole('button', { name: 'Sim recomendada' })).toBeInTheDocument();
  });

  it('leva uma opção para uma issue separada, só com o clique final', async () => {
    open();
    await userEvent.click(await screen.findByRole('button', { name: 'levar para outra tarefa' }));
    const title = screen.getByLabelText('Título da nova tarefa');
    expect(title).toHaveValue('Sim');
    await userEvent.clear(title);
    await userEvent.type(title, 'Implementar testes E2E');
    expect(api.createIssue).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Criar no GitHub' }));
    expect(api.createIssue).toHaveBeenCalledWith({ door: 1, from: 40, qid: 'q1', option: 'Sim', title: 'Implementar testes E2E' });
  });

  it('a opção que virou issue sai das respostas, com o link', async () => {
    const s = fakeState();
    s.proposals[40]!.followUps = [{ qid: 'q1', option: 'Sim', number: 41, title: 'Testes', url: 'https://x/41' }];
    api.state.mockResolvedValue(s);
    open();
    expect(await screen.findByRole('link', { name: /virou a #41/ })).toHaveAttribute('href', 'https://x/41');
    expect(screen.queryByRole('button', { name: /^Sim/ })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Seguir o sistema' })).toBeEnabled();
  });

  it('respondida, a tecla A manda para o Plano, sem edições', async () => {
    api.state.mockResolvedValue(answered());
    open();
    expect(await send()).toBeEnabled();
    await userEvent.keyboard('a');
    await waitFor(() => expect(api.acceptProposal).toHaveBeenCalledWith(40, {}));
  });

  it('avisa quando ficou maior que o palpite, e D devolve ao backlog', async () => {
    const s = fakeState();
    s.proposals[40]!.size = 'G';
    s.backlog.sizes = { 40: 'P' };
    api.state.mockResolvedValue(s);
    open();
    expect(await screen.findByRole('note')).toHaveTextContent('de pequena para grande');
    await userEvent.keyboard('d');
    await waitFor(() => expect(api.returnToBacklog).toHaveBeenCalledWith(40, undefined));
    expect(await screen.findByText('outra tela')).toBeInTheDocument();
  });

  it('mostra que está mandando e segue para a folha do Tech Lead', async () => {
    let finish = () => {};
    api.state.mockResolvedValue(answered());
    api.acceptProposal.mockReturnValue(new Promise<void>(r => { finish = r; }));
    open();
    await userEvent.click(await send());
    expect(await screen.findByRole('button', { name: 'Mandando…' })).toBeDisabled();
    expect(screen.getByText('Atualizando a tarefa no GitHub…')).toBeInTheDocument();
    const s = answered();
    s.proposals[40]!.status = 'accepted';
    s.plans[40] = { issue: 40, status: 'planning', summary: '', steps: [{ title: 'a', detail: '' }], questions: [], filesRead: 0, answers: {}, updatedAt: '' };
    api.state.mockResolvedValue(s);
    finish();
    expect(await screen.findByText('outra tela')).toBeInTheDocument();
  });

  it('o que você escreve na folha vai junto, sem as linhas vazias', async () => {
    api.state.mockResolvedValue(answered());
    open();
    const title = await screen.findByLabelText('Título');
    await userEvent.clear(title);
    await userEvent.type(title, 'Campo de hora melhor');
    await userEvent.click(screen.getByRole('button', { name: '+ regra' }));
    await userEvent.type(screen.getByLabelText('Regra 1'), 'Vale para os dois campos');
    await userEvent.click(screen.getByRole('button', { name: '+ critério' }));
    await userEvent.click(await send());
    await waitFor(() => expect(api.acceptProposal).toHaveBeenCalledWith(40, { title: 'Campo de hora melhor', rules: ['Vale para os dois campos'] }));
  });

  it('um erro da API aparece na tela', async () => {
    api.state.mockResolvedValue(answered());
    api.acceptProposal.mockRejectedValue(new Error('GitHub 403: sem permissão'));
    open();
    await userEvent.click(await send());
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
    expect(await screen.findByText('1 tarefa precisa de você')).toBeInTheDocument();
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
    expect(await screen.findByLabelText('Resumo do plano')).toHaveValue('Buscar sem as conclusões.');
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
    expect(await screen.findByRole('heading', { name: /^Andamento/ }, { timeout: 3000 })).toBeInTheDocument();
    expect(screen.getByText('Preparando a pasta e as dependências')).toBeInTheDocument();
    expect(screen.queryByText('Passando para o Dev…')).not.toBeInTheDocument();
  });

  it('com o plano aprovado, mostra o que foi escolhido, mas não deixa mudar', async () => {
    const s = withPlan();
    s.plans[22] = { ...s.plans[22]!, status: 'approved', answers: { t1: 'Não' } };
    api.state.mockResolvedValue(s);
    renderAt('/issue/22?aba=plano', '/issue/:n', <IssuePage />);
    expect(await screen.findByText('Não')).toBeInTheDocument();
    for (const name of [/^Mudar a resposta/, 'Sim', 'levar para outra tarefa', 'Aprovar o plano']) expect(screen.queryByRole('button', { name })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Ver a construção' })).toBeInTheDocument();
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
    s.plans[22] = { ...s.plans[22]!, status: 'approved', summary: 'A lista abre mais rápido. O `select` fica menor.', steps: [{ title: '1. Buscar menos dados', detail: 'Mudar o `select` do repository.' }] };
    s.proposals[22] = { ...s.proposals[40]!, issue: 22, status: 'accepted', criteria: ['Abre em 1 s'] };
    api.state.mockResolvedValue(s);
    renderAt('/issue/22?aba=plano', '/issue/:n', <IssuePage />);
    expect(await screen.findByText('A lista abre mais rápido.')).toBeVisible();
    expect(screen.getByText(/do repository/)).not.toBeVisible();
    // A folha do PO fica atrás. Um clique traz ela para a frente, e outro volta ao plano.
    expect(screen.getAllByText('Abre em 1 s')).toHaveLength(2);
    await userEvent.click(screen.getByRole('button', { name: 'Ver a tarefa do PO' }));
    await userEvent.click(screen.getByRole('button', { name: 'Voltar ao plano' }));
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
    expect(api.planChanges).toHaveBeenCalledWith(22, 'use o select existente', {});
  });

  it('dá para editar tudo na folha do plano, e só o que mudou vai junto ao aprovar', async () => {
    const s = withPlan();
    s.plans[22] = { ...s.plans[22]!, updatedAt: 'editar', answers: { t1: 'Não' }, steps: [{ title: 'Repository', detail: 'select menor', files: ['a.ts'] }] };
    s.proposals[22] = { ...s.proposals[40]!, issue: 22, status: 'accepted', criteria: ['Abre em 1 s'] };
    api.state.mockResolvedValue(s);
    const user = userEvent.setup();
    const write = async (label: string, text: string) => { const el = screen.getByLabelText(label); await user.clear(el); await user.type(el, text); };
    renderAt('/issue/22?aba=plano', '/issue/:n', <IssuePage />);
    await screen.findByLabelText('Resumo do plano');
    await write('Título', 'Lista rápida');
    await write('Resumo do plano', 'Outro resumo.');
    await write('Passo 1', 'Buscar menos');
    await user.click(screen.getByRole('button', { name: 'Detalhe do passo 1' }));
    await write('Detalhe técnico do passo 1', 'linha 1{Enter}linha 2');
    await write('Arquivo 1 do passo 1', 'b.ts');
    await write('Critério 1', 'Abre em 2 s');
    await user.click(screen.getByRole('button', { name: '+ item' }));
    await user.type(screen.getByLabelText('Fora do plano 1'), 'Paginação');
    await user.click(screen.getByRole('button', { name: '+ passo' }));
    await user.click(screen.getByRole('button', { name: 'Aprovar o plano' }));
    expect(api.approvePlan).toHaveBeenCalledWith(22, {
      title: 'Lista rápida', summary: 'Outro resumo.', criteria: ['Abre em 2 s'], outOfScope: ['Paginação'],
      steps: [{ title: 'Buscar menos', detail: 'linha 1\nlinha 2', files: ['b.ts'] }],
    });
  });

  const reviewed = () => fakeState({
    runs: { 22: { issue: 22, phase: 'preview', status: 'waiting', role: 'qa', note: '', branch: 'cleandeski/22-put', log: [{ at: '2026-12-24T10:00:00Z', role: 'dv', text: 'Editou a.ts' }], updatedAt: '' } },
    reviews: { 22: { issue: 22, summary: 'Testes passam.', suggestions: [{ text: 'Validar no servidor', why: 'Hoje só o navegador confere.', severity: 'media', decision: 'accepted' }], updatedAt: '' } },
  });

  it('a revisão do QA e o PR ficam junto do andamento, e o PR abre com o seu clique', async () => {
    api.state.mockResolvedValue(reviewed());
    renderAt('/issue/22', '/issue/:n', <IssuePage />);
    expect(await screen.findByText('Testes passam.')).toBeInTheDocument();
    expect(screen.getByText('Editou a.ts')).toBeInTheDocument();
    expect(api.openPR).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Seguir para o PR' }));
    expect(api.openPR).toHaveBeenCalledWith(22);
  });

  it('o teste no navegador mostra cada critério, e a falha abre com o esperado e a captura', async () => {
    const st = reviewed();
    st.reviews[22]!.e2e = { url: 'http://127.0.0.1:5401', checks: [
      { text: 'O link é único', status: 'passou', file: 'e2e/link.spec.ts', how: 'Criou dois e comparou.' },
      { text: 'O link vence em 15 dias', status: 'falhou', file: 'e2e/vence.spec.ts', how: 'Avançou o relógio.', expected: 'Avisar que venceu.', actual: 'Abriu normal.', shot: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa.png' },
    ] };
    api.state.mockResolvedValue(st);
    renderAt('/issue/22', '/issue/:n', <IssuePage />);
    const nav = await screen.findByRole('region', { name: 'Critério por critério' });
    expect(screen.getByText('falhou').parentElement).toHaveTextContent('1 passou1 falhouO QA testou no navegador, em 127.0.0.1:5401');
    expect(screen.getByRole('complementary', { name: 'É com você' })).toHaveTextContent('Um critério falhou: “O link vence em 15 dias”.');
    expect(within(nav).getByText('Abriu normal.')).toBeInTheDocument();
    expect(within(nav).getByRole('img', { name: 'Captura do QA: O link vence em 15 dias' })).toHaveAttribute('src', '/api/images/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa.png');
    await userEvent.click(within(nav).getByRole('button', { name: /Captura do QA/ }));
    expect(screen.getByRole('dialog', { name: 'Captura do QA: O link vence em 15 dias' })).toBeInTheDocument();
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await userEvent.click(within(nav).getByRole('button', { name: /^falhou/ }));
    expect(within(nav).queryByText('Abriu normal.')).not.toBeInTheDocument();
  });

  it('sem site, o teste no navegador diz por quê', async () => {
    const st = reviewed();
    st.reviews[22]!.e2e = { note: 'O projeto ainda não tem testes no navegador (falta o @playwright/test).', checks: [] };
    api.state.mockResolvedValue(st);
    renderAt('/issue/22', '/issue/:n', <IssuePage />);
    expect(await screen.findByText('O projeto ainda não tem testes no navegador (falta o @playwright/test).')).toBeInTheDocument();
  });

  it('a sugestão do QA diz o porquê, e você aceita ou recusa na folha', async () => {
    const s = reviewed();
    delete s.reviews[22]!.suggestions[0]!.decision;
    api.state.mockResolvedValue(s);
    renderAt('/issue/22', '/issue/:n', <IssuePage />);
    expect(await screen.findByText('Hoje só o navegador confere.')).toBeInTheDocument();
    expect(screen.getByText('1 sugestão aberta · não impede de seguir')).toBeInTheDocument();
    expect(screen.getByText('PR com você')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Mandar/ })).toBeDisabled();
    await userEvent.click(screen.getByRole('button', { name: 'Recusar' }));
    expect(api.reviewSuggestion).toHaveBeenCalledWith(22, 0, 'rejected');
  });

  it('dá para mandar só as sugestões aceitas, ou escrever o que mudar', async () => {
    api.state.mockResolvedValue(reviewed());
    renderAt('/issue/22', '/issue/:n', <IssuePage />);
    expect(await screen.findByText(/Vai junto a sugestão aceita\./)).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText('Pedir um ajuste ao Dev'), 'mensagem genérica');
    expect(screen.getByRole('button', { name: 'Seguir para o PR' })).toBeDisabled();
    await userEvent.click(screen.getByRole('button', { name: 'Mandar para o Dev' }));
    expect(api.adjust).toHaveBeenLastCalledWith(22, 'mensagem genérica');
  });

  it('com uma falha, manda para o Dev sem escrever nada, e a Mesa diz o que foi junto', async () => {
    const st = reviewed();
    st.reviews[22]!.suggestions = [];
    st.reviews[22]!.e2e = { checks: [{ text: 'O link vence', status: 'falhou', how: 'Avançou o relógio.', shot: 'a.png' }] };
    api.state.mockResolvedValue(st);
    renderAt('/issue/22', '/*', <Routes><Route path="/issue/:n" element={<IssuePage />} /><Route path="/" element={<PortasPage />} /></Routes>);
    await userEvent.click(await screen.findByRole('button', { name: 'Mandar para o Dev' }));
    expect(api.adjust).toHaveBeenLastCalledWith(22, undefined);
    expect(await screen.findByText('A #22 voltou para a Construção, com a falha e a captura.')).toBeInTheDocument();
  });

  it('com uma falha, dá para seguir para o PR assim', async () => {
    const st = reviewed();
    st.reviews[22]!.e2e = { checks: [{ text: 'O link vence', status: 'falhou', how: 'Avançou o relógio.' }] };
    api.state.mockResolvedValue(st);
    renderAt('/issue/22', '/issue/:n', <IssuePage />);
    expect(await screen.findByText('O PR abre em rascunho, com a falha anotada nele.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Seguir para o PR' }));
    expect(api.openPR).toHaveBeenCalledWith(22);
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
    await userEvent.click(screen.getByText('novo()')); // a linha toda abre o comentário, não só o número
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
    await userEvent.click(screen.getByRole('button', { name: 'Mandar para o Dev' }));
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
  it.each([['plano', 'Planos'], ['andamento', 'Construção']])('antes de começar, em %s, as portas continuam no topo e dá para voltar', async (aba, marcada) => {
    api.overview.mockResolvedValue(fakeOverview({ running: [{ issue: 22, phase: 'plan', status: 'working', role: 'tl', note: '', log: [], updatedAt: '' }] }));
    renderAt(`/issue/22?aba=${aba}`, '/issue/:n', <IssuePage />);
    const doors = within(await screen.findByRole('navigation', { name: 'Etapas' }));
    expect(await doors.findByRole('link', { name: 'Refinar · 1 PO' })).toHaveAttribute('href', '/refinar/40');
    await waitFor(() => expect(doors.getByRole('link', { name: new RegExp(marcada) })).toHaveClass('active'));
    expect(screen.queryByRole('navigation', { name: 'Partes desta issue' })).not.toBeInTheDocument();
  });

  it('com o PR aberto, a linha do tempo ainda abre o plano e a construção', async () => {
    api.state.mockResolvedValue(fakeState({
      plans: { 22: { issue: 22, status: 'approved', summary: 'Buscar menos dados.', steps: [{ title: 'a', detail: '' }], questions: [], filesRead: 1, answers: {}, updatedAt: '' } },
      runs: { 22: { issue: 22, phase: 'done', status: 'idle', role: 'qa', note: '', log: [{ at: '2026-12-24T10:00:00Z', role: 'dv', text: 'Editou a.ts' }], updatedAt: '' } },
    }));
    renderAt('/issue/22', '/issue/:n', <IssuePage />);
    const back = await screen.findByRole('button', { name: 'Ver o plano' });
    // A etiqueta aparece com o mouse em cima da folha, e some quando ele sai.
    await userEvent.hover(back);
    expect(screen.getByText('Ver o plano')).toHaveClass('etiqueta');
    await userEvent.unhover(back);
    expect(screen.queryByText('Ver o plano')).not.toBeInTheDocument();
    await userEvent.click(await screen.findByRole('button', { name: 'Plano' }));
    const sheet = (text: string) => screen.getByText(text).closest('.stage > div');
    expect(sheet('Buscar menos dados.')).toHaveClass('stage-front');
    // A construção espera ao lado: volta-se clicando nela, ou na linha do tempo.
    await userEvent.click(screen.getByRole('button', { name: 'Voltar ao teste' }));
    expect(sheet('Editou a.ts')).toHaveClass('stage-front');
    await userEvent.click(screen.getByRole('button', { name: 'Ver o plano' }));
    await userEvent.click(screen.getByRole('button', { name: 'Construção' }));
    expect(sheet('Editou a.ts')).toHaveClass('stage-front');
  });

  it('o endereço do plano abre a pilha com o plano na frente, e o Esc volta à construção', async () => {
    const s = fakeState({
      plans: { 22: { issue: 22, status: 'approved', summary: 'Buscar menos dados.', steps: [{ title: 'a', detail: '' }], questions: [], filesRead: 1, answers: {}, updatedAt: '' } },
      runs: { 22: { issue: 22, phase: 'build', status: 'working', role: 'dv', note: 'Escrevendo', log: [], updatedAt: '' } },
    });
    s.proposals[22] = { ...s.proposals[40]!, issue: 22, status: 'accepted' };
    api.state.mockResolvedValue(s);
    renderAt('/issue/22?aba=plano', '/issue/:n', <IssuePage />);
    const sheet = (text: string) => screen.getByText(text).closest('.stage > div');
    await waitFor(() => expect(sheet('Buscar menos dados.')).toHaveClass('stage-front'));
    await userEvent.click(screen.getByRole('button', { name: 'Ver a tarefa do PO' }));
    expect(sheet('Buscar menos dados.')).toHaveClass('stage-ahead');
    expect(sheet('Escrevendo')).toHaveClass('stage-ahead', 'far');
    await userEvent.keyboard('{Escape}');
    expect(sheet('Escrevendo')).toHaveClass('stage-front');
  });

  it('enquanto o Tech Lead planeja, mostra os passos dele; o que ainda não chegou não abre', async () => {
    api.state.mockResolvedValue(fakeState({
      plans: { 22: { issue: 22, status: 'planning', summary: '', steps: [{ title: 'a', detail: '' }], questions: [], filesRead: 0, answers: {}, updatedAt: '' } },
      runs: { 22: { issue: 22, phase: 'plan', status: 'working', role: 'tl', note: 'Lendo', log: [{ at: '2026-12-24T10:00:00Z', role: 'tl', text: 'Leu a.ts' }], updatedAt: '' } },
    }));
    renderAt('/issue/22?aba=plano', '/issue/:n', <IssuePage />);
    expect(await screen.findByText('Leu a.ts')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Ver a construção' })).not.toBeInTheDocument();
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
    expect(tabs.getAllByRole('link').map(l => l.textContent)).toEqual(['Refinar · 1 PO', 'Planos · 0 Tech Lead', 'Construção · 2 Dev']);
  });

  it('separa o que deu erro do que está com o Dev ou com o QA', async () => {
    api.state.mockResolvedValue(fakeState({ runs: {
      22: { ...run, issue: 22, status: 'working' }, 23: { ...run, issue: 23, status: 'error' }, 40: { ...run, issue: 40, role: 'qa', phase: 'review', status: 'working' },
    } }));
    renderAt('/construcao', '/construcao', <ListaPage door={3} />);
    expect(await screen.findByText('1 tarefa precisa de você')).toBeInTheDocument();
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
    renderAt('/dados', '/dados', <DadosPage />);
    expect(await screen.findByText('Seu motivo: “uso 12 h”')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Refinar · 1' }));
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
    expect(screen.getByText('Fora das tarefas')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /^Semana/ }));
    expect(screen.getByText('Na semana, por tarefa')).toBeInTheDocument();
  });

  it('dentro da issue, só conta o que é dela', async () => {
    api.state.mockResolvedValue(fakeState({ usage, runs: { 22: { issue: 22, phase: 'preview', status: 'waiting', role: 'qa', note: '', log: [], updatedAt: '' } } }));
    renderAt('/issue/22', '/issue/:n', <IssuePage />);
    expect(await screen.findByText('US$ 5,50')).toBeInTheDocument();
    expect(screen.getByText('PO 4,00 · Dev 1,50')).toBeInTheDocument(); // sem a ordem do backlog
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
    const names = ['Mesa', 'Tarefas', 'Documentação', 'Dados', 'Projeto', 'Time', 'Preferências'];
    expect(rail.getAllByRole('link').map(i => i.textContent)).toEqual(names);
    expect(rail.getByText('Padrões')).toHaveTextContent('em breve');
    expect(screen.getByRole('button', { name: 'Tour desta tela' })).toBeInTheDocument();
  });
});

describe('Dados', () => {
  const MIN = 60_000;
  const delivery = (issue: number, patch: Partial<Delivery> = {}): Delivery => ({ issue, repo: 'a/b', title: `Tarefa ${issue}`, prUrl: `https://x/pull/${issue}`, at: '2026-12-24T10:00:00Z', costUsd: 1, time: { agentsMs: 10 * MIN, waitingMs: 80 * MIN }, redos: 0, code: { files: 2, additions: 1200, deletions: 30 }, ...patch });
  const deliveries = [delivery(1), delivery(2, { costUsd: 2, redos: 1, time: { agentsMs: 20 * MIN, waitingMs: 100 * MIN } }), delivery(3, { costUsd: 3, time: undefined, redos: undefined, code: undefined })];

  it('o endereço antigo do diário abre a tela, e sem entregas ela não inventa números', async () => {
    renderAt('/diario', '/*', <AppRoutes />);
    expect(await screen.findByRole('heading', { name: 'Dados' })).toBeInTheDocument();
    expect(await screen.findByText(/começam quando você abrir o próximo PR/)).toBeInTheDocument();
  });

  it('mostra os números, e o que não foi contado fica de fora', async () => {
    api.state.mockResolvedValue(fakeState({ deliveries }));
    renderAt('/dados', '/dados', <DadosPage />);
    const box = async (label: string) => (await screen.findByText(label, { selector: 'dt' })).parentElement;
    expect(await box('Tarefas viraram PR')).toHaveTextContent('3');
    expect(await box('Trabalho dos agentes')).toHaveTextContent('15 min');
    expect(await box('Esperando você')).toHaveTextContent('1 h 30');
    expect(await box('Custo por tarefa')).toHaveTextContent(/2,00/);
    expect(await box('De primeira')).toHaveTextContent('1 de 2');
    expect(await box('Linhas novas')).toHaveTextContent('+2.400');
    expect(screen.getByRole('link', { name: 'Tarefa 3' })).toHaveAttribute('href', 'https://x/pull/3');
    expect(screen.queryByRole('button', { name: 'Copiar resumo' })).not.toBeInTheDocument(); // o modo de exemplo não é real
  });

  it('copia o resumo sem o nome do projeto nem das tarefas', async () => {
    const user = userEvent.setup();
    api.overview.mockResolvedValue(fakeOverview({ agents: 'claude' }));
    api.state.mockResolvedValue(fakeState({ deliveries }));
    renderAt('/dados', '/dados', <DadosPage />);
    await user.click(await screen.findByRole('button', { name: 'Copiar resumo' }));
    expect(await screen.findByText('Copiado')).toBeInTheDocument();
    const text = await navigator.clipboard.readText();
    expect(text).toContain('3 tarefas viraram PR');
    expect(text).toContain('15 min de trabalho dos agentes');
    expect(text).not.toMatch(/a\/b|Tarefa \d|workspace/);
  });

  it('escreve a duração numa medida que dá para ler', () => {
    expect([10_000, 8 * MIN, 60 * MIN, 65 * MIN, 1440 * MIN, 51 * 60 * MIN].map(duration)).toEqual(['menos de 1 min', '8 min', '1 h', '1 h 05', '1 dia', '2 dias e 3 h']);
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
