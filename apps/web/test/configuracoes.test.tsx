import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { DEFAULT_PREFS, type Notice, type Prefs, type State } from '@cleandeski/shared';
import { fakeOverview, fakeState } from './render';

const api = vi.hoisted(() => ({ overview: vi.fn(), state: vi.fn(), connection: vi.fn(), settings: vi.fn(), sync: vi.fn() }));
vi.mock('../src/api/client', () => ({ api, ApiError: Error }));

import { ConfiguracoesPage } from '../src/features/configuracoes/ConfiguracoesPage';
import { readHour, readMoney } from '../src/features/configuracoes/Preferencias';
import { Avisos } from '../src/features/avisos/Avisos';

const Onde = () => <output data-testid="onde">{useLocation().pathname}</output>;
function open(path: string) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}><MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/conectar" element={<ConfiguracoesPage />} />
        <Route path="/preferencias" element={<ConfiguracoesPage />} />
        <Route path="*" element={<div>outra tela</div>} />
      </Routes>
      <Avisos /><Onde />
    </MemoryRouter></QueryClientProvider>,
  );
}

let state: State;
const OPEN = { ...DEFAULT_PREFS.quiet, on: false };
const notice = (id: string, kind: Notice['kind'], issue: number | null = 40): Notice => ({ id, kind, issue, at: new Date().toISOString(), text: `texto ${id}` });

class FakeNotification {
  static permission: NotificationPermission = 'default';
  static requestPermission = vi.fn(async () => (FakeNotification.permission = 'granted'));
  static sent: { title: string; body?: string }[] = [];
  onclick: (() => void) | null = null;
  constructor(title: string, o?: NotificationOptions) { FakeNotification.sent.push({ title, body: o?.body }); }
  close() {}
}

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  state = fakeState();
  api.overview.mockResolvedValue(fakeOverview());
  api.state.mockImplementation(async () => structuredClone(state));
  api.connection.mockResolvedValue({ branch: 'main', github: { status: 'ok' }, claude: { status: 'ok' } });
  api.settings.mockImplementation(async (p: { prefs: Prefs }) => { state.settings.prefs = p.prefs; return state.settings; });
  FakeNotification.permission = 'default';
  FakeNotification.sent = [];
  FakeNotification.requestPermission.mockImplementation(async () => (FakeNotification.permission = 'granted'));
  vi.stubGlobal('Notification', FakeNotification);
});

describe('As folhas de Configurações', () => {
  it('a barra lateral troca a folha de cima, e a de baixo fica sem foco, clique nem leitura', async () => {
    open('/conectar');
    expect(await screen.findByText('Tudo conectado')).toBeInTheDocument();
    const projeto = screen.getByTestId('folha-projeto'), prefs = screen.getByTestId('folha-preferencias');
    expect(prefs).toHaveAttribute('inert');
    expect(projeto).not.toHaveAttribute('inert');
    // Chegar na tela não anima; trocar de folha, sim.
    expect(projeto.parentElement).not.toHaveClass('trocou');
    await userEvent.click(prefs);
    expect(screen.getByTestId('onde')).toHaveTextContent('/conectar');

    await userEvent.click(screen.getByRole('link', { name: 'Preferências' }));
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Preferências');
    // É o mesmo papel, que só mudou de lugar.
    expect(screen.getByTestId('folha-projeto')).toBe(projeto);
    expect(projeto).toHaveAttribute('inert');
    expect(prefs).not.toHaveAttribute('inert');
    expect(projeto.parentElement).toHaveClass('trocou');
  });

  it('a roda e o arrasto movem o papel dentro dos limites, e trocar de folha volta para o topo', async () => {
    const height = vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(976);
    const view = vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(600);
    open('/conectar');
    await screen.findByText('Tudo conectado');
    const pilha = screen.getByTestId('pilha'), off = () => pilha.style.getPropertyValue('--off');
    fireEvent.wheel(pilha, { deltaY: 100 });
    expect(off()).toBe('-100px');
    fireEvent.wheel(pilha, { deltaY: 5000 });
    expect(off()).toBe('-400px');
    fireEvent.pointerDown(screen.getByText('Combinados'), { button: 0, clientY: 100 });
    fireEvent.pointerMove(window, { clientY: 250 });
    expect(off()).toBe('-250px');
    expect(pilha).toHaveClass('arrasta');
    fireEvent.pointerUp(window);
    fireEvent.pointerMove(window, { clientY: 400 });
    expect(off()).toBe('-250px');
    fireEvent.pointerDown(screen.getByRole('button', { name: 'Ver na Mesa' }), { button: 0, clientY: 100 });
    expect(pilha).not.toHaveClass('arrasta');
    await userEvent.click(screen.getByRole('link', { name: 'Preferências' }));
    expect(pilha.style.getPropertyValue('--off')).toMatch(/^-?0px$/);
    height.mockRestore(); view.mockRestore();
  });
});

describe('Projeto', () => {
  it('mostra as ligações, e cada ação explica o que trocar no .env', async () => {
    open('/conectar');
    const folha = within(await screen.findByTestId('folha-projeto'));
    expect(await folha.findAllByText('conectado')).toHaveLength(2);
    expect(folha.getByText('main')).toBeInTheDocument();
    await userEvent.click(folha.getByRole('button', { name: 'Renovar o token do GitHub' }));
    expect(folha.getByText('GITHUB_TOKEN')).toBeInTheDocument();
    await userEvent.click(folha.getByRole('button', { name: 'Se o Claude ou o GitHub desconectar' }));
    expect(folha.getByText('AGENTS=claude')).toBeInTheDocument();
  });

  it('não diz que está conectado quando não está', async () => {
    api.connection.mockResolvedValue({ branch: 'main', github: { status: 'error', note: 'O GitHub recusou o token.' }, claude: { status: 'ok' } });
    open('/conectar');
    expect(await screen.findByText('O GitHub desconectou')).toBeInTheDocument();
    expect(screen.getByText('O GitHub recusou o token.')).toBeInTheDocument();
    expect(screen.queryByText('Tudo conectado')).not.toBeInTheDocument();
  });

  it('"Ler de novo" lê o repositório, e um erro aparece na folha', async () => {
    api.sync.mockRejectedValue(new Error('Sem rede'));
    open('/conectar');
    await userEvent.click(await screen.findByRole('button', { name: 'Ler de novo' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Sem rede');
  });
});

describe('Preferências', () => {
  it('salva sozinha a cada mudança, e o canhoto acompanha', async () => {
    open('/preferencias');
    expect(await screen.findByText('5 de 6 avisos ligados · não incomodar das 19:00 às 08:00.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('switch', { name: 'Chegou tarefa nova do GitHub: no app' }));
    await userEvent.click(screen.getByRole('switch', { name: 'Não incomodar' }));
    expect(screen.getByText('6 de 6 avisos ligados.')).toBeInTheDocument();
    expect(await screen.findByText('Tudo salvo automaticamente')).toBeInTheDocument();
    expect(state.settings.prefs).toMatchObject({ notices: { new: { app: true, system: false } }, quiet: { on: false } });
    expect(screen.queryByRole('button', { name: /Salvar/ })).not.toBeInTheDocument();
  });

  it('se não salvar, avisa e volta ao que vale', async () => {
    api.settings.mockRejectedValue(new Error('Sem conexão'));
    open('/preferencias');
    const digest = await screen.findByRole('switch', { name: 'Resumo do dia' });
    await userEvent.click(digest);
    expect(await screen.findByRole('alert')).toHaveTextContent('Sem conexão');
    await waitFor(() => expect(digest).toBeChecked());
  });

  it('o limite e as horas salvam ao sair do campo; o que não dá para entender volta', async () => {
    state.usage = [{ id: 'a', at: new Date().toISOString(), issue: 40, role: 'dv', costUsd: 1.84, inputTokens: 1, outputTokens: 1 }];
    open('/preferencias');
    const limit = await screen.findByRole('textbox', { name: 'Limite por dia, em dólar' });
    expect(screen.getByText('US$ 1,84 de US$ 5,00 usados até agora.')).toBeInTheDocument();
    await userEvent.clear(limit); await userEvent.type(limit, '7,5'); await userEvent.tab();
    expect(await screen.findByText('US$ 1,84 de US$ 7,50 usados até agora.')).toBeInTheDocument();
    const from = screen.getByRole('textbox', { name: 'Não incomodar: começa às' });
    await userEvent.clear(from); await userEvent.type(from, 'tarde{Enter}');
    expect(from).toHaveValue('19:00');
    await userEvent.clear(from); await userEvent.type(from, '2030{Enter}');
    await waitFor(() => expect(state.settings.prefs).toMatchObject({ limitUsd: 7.5, quiet: { from: '20:30' } }));
  });

  it('lê horas e valores como a pessoa escreve', () => {
    expect(['9', '930', '19:00', '7h', '25:00', 'x'].map(t => readHour(t, true))).toEqual(['09:00', '09:30', '19:00', '07:00', null, null]);
    expect(readHour('1', false)).toBeNull(); // ainda está escrevendo
    expect(['5', '7,5', '0.25', '', '-1', '99999'].map(readMoney)).toEqual(['5,00', '7,50', '0,25', null, null, null]);
  });

  it('"Mandar um teste" pede permissão e manda uma notificação de verdade', async () => {
    open('/preferencias');
    await userEvent.click(await screen.findByRole('button', { name: 'Mandar um teste' }));
    expect(await screen.findByRole('button', { name: 'Enviada ✓' })).toBeInTheDocument();
    expect(FakeNotification.requestPermission).toHaveBeenCalledOnce();
    expect(FakeNotification.sent).toEqual([{ title: 'Cleandeski · #35', body: 'O plano das guias de alinhamento espera o seu ok.' }]);
    expect(await screen.findByRole('button', { name: 'Mandar um teste' }, { timeout: 3500 })).toBeInTheDocument();
  });

  it('com as notificações bloqueadas, não finge que mandou', async () => {
    FakeNotification.permission = 'denied';
    open('/preferencias');
    await userEvent.click(await screen.findByRole('button', { name: 'Mandar um teste' }));
    expect(await screen.findByRole('button', { name: 'Bloqueada' })).toBeInTheDocument();
    expect(screen.getByText(/O navegador bloqueou/)).toBeInTheDocument();
    expect(FakeNotification.sent).toEqual([]);
  });

  it('o tema começa no escuro, troca e lembra da escolha', async () => {
    open('/preferencias');
    expect(await screen.findByRole('button', { name: 'Escuro' })).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(screen.getByRole('button', { name: 'Claro' }));
    expect(document.documentElement).toHaveAttribute('data-theme', 'light');
    expect(localStorage.getItem('cleandeski.theme')).toBe('light');
    await userEvent.click(screen.getByRole('button', { name: 'Igual ao sistema' }));
    expect(document.documentElement).not.toHaveAttribute('data-theme');
  });
});

describe('Avisos', () => {
  const seen = (...ids: string[]) => localStorage.setItem('cleandeski.avisados', JSON.stringify(ids));
  beforeEach(() => { state.settings.prefs = { ...structuredClone(DEFAULT_PREFS), quiet: OPEN }; FakeNotification.permission = 'granted'; });

  it('mostra cada aviso só onde a pessoa escolheu, e uma vez só', async () => {
    seen('velho');
    state.notices = [notice('velho', 'error'), notice('a', 'question'), notice('b', 'pr'), notice('c', 'new')];
    const first = open('/outra');
    expect(await screen.findByText('texto a')).toBeInTheDocument();
    expect(screen.getByText('texto b')).toBeInTheDocument();
    expect(screen.queryByText('texto c')).not.toBeInTheDocument();
    expect(screen.queryByText('texto velho')).not.toBeInTheDocument();
    await waitFor(() => expect(FakeNotification.sent.map(n => n.body)).toEqual(['texto a']));
    first.unmount();
    open('/outra');
    await waitFor(() => expect(api.state).toHaveBeenCalledTimes(2));
    expect(screen.queryByText('texto a')).not.toBeInTheDocument();
  });

  it('clicar no aviso leva à tarefa', async () => {
    seen();
    state.notices = [notice('a', 'question')];
    open('/outra');
    await userEvent.click(await screen.findByRole('button', { name: /texto a/ }));
    expect(screen.getByTestId('onde')).toHaveTextContent('/refinar/40');
    expect(screen.queryByText('texto a')).not.toBeInTheDocument();
  });

  it('no Não incomodar, guarda tudo e mostra no fim do horário, numa mensagem só se forem muitos', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'], now: new Date(2026, 11, 30, 7, 59, 30) });
    try {
      seen();
      state.settings.prefs.quiet = { on: true, from: '19:00', to: '08:00' };
      state.notices = ['a', 'b', 'c', 'd'].map(id => notice(id, 'error'));
      open('/outra');
      await waitFor(() => expect(api.state).toHaveBeenCalled());
      await new Promise(r => setTimeout(r, 50));
      expect(screen.queryByText(/texto/)).not.toBeInTheDocument();
      expect(FakeNotification.sent).toEqual([]);
      vi.advanceTimersByTime(60_000);
      expect(await screen.findByText(/^4 avisos chegaram.*texto d$/)).toBeInTheDocument();
      await waitFor(() => expect(FakeNotification.sent).toHaveLength(1));
    } finally { vi.useRealTimers(); }
  });

  it('no foco, só um erro passa', async () => {
    seen();
    localStorage.setItem('cleandeski.focus', JSON.stringify({ phase: 'focus', cycle: 1, left: 60_000, endsAt: Date.now() + 60_000 }));
    state.notices = [notice('a', 'plan'), notice('b', 'error')];
    open('/outra');
    expect(await screen.findByText('texto b')).toBeInTheDocument();
    expect(screen.queryByText('texto a')).not.toBeInTheDocument();
  });

  it('na primeira visita, o que já passou não vira aviso', async () => {
    state.notices = [notice('a', 'error')];
    open('/outra');
    await waitFor(() => expect(localStorage.getItem('cleandeski.avisados')).toBe('["a"]'));
    expect(screen.queryByText('texto a')).not.toBeInTheDocument();
  });
});
