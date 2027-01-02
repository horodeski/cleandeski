import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { State } from '@cleandeski/shared';
import { fakeOverview, fakeState as emptyState, renderAt } from './render';

const api = vi.hoisted(() => ({ overview: vi.fn(), state: vi.fn(), pull: vi.fn(), shelve: vi.fn(), retry: vi.fn(), takeToRefine: vi.fn(), setWeek: vi.fn() }));
vi.mock('../src/api/client', () => ({ api, ApiError: Error }));

import { NovaPage } from '../src/features/folha/NovaPage';
import { PortasPage } from '../src/features/portas/PortasPage';
import { matcher } from '../src/features/portas/matcher';
import { stopped } from '../src/features/portas/Gaveta';

/** A #23 já foi refinada: é uma folha na Mesa, e não um cartão do backlog. */
function fakeState(patch: Partial<State> = {}): State {
  const s = emptyState(patch);
  return { ...s, proposals: { ...s.proposals, 23: { ...s.proposals[40]!, issue: 23, status: 'accepted', questions: [] } } };
}
const lista = () => localStorage.setItem('cleandeski.vista', '"lista"');
const daysAgo = (d: number) => new Date(Date.now() - d * 86_400_000 - 1000).toISOString();
const mesa = (path = '/') => renderAt(path, '/', <PortasPage />);
const sheet = async (name: string) => (await screen.findByRole('link', { name })).closest('article')!;

beforeEach(() => {
  localStorage.clear();
  Object.values(api).forEach(f => f.mockReset().mockResolvedValue({ ok: true }));
  api.overview.mockResolvedValue(fakeOverview());
  api.state.mockResolvedValue(fakeState());
});

describe('a busca', () => {
  it('ignora acentos e maiúsculas, e acha pelo número', () => {
    const x = { issue: 21, title: 'Lentidão no login' };
    expect(['LENTIDAO', 'lentidão', '21', '#21', ' '].every(q => matcher(q)(x))).toBe(true);
    expect(['guias', '#1', '33'].some(q => matcher(q)(x))).toBe(false);
  });

  it('na Mesa, apaga as outras folhas e conta por coluna; o ✕ limpa', async () => {
    mesa();
    await sheet('Melhorar o campo de hora');
    await userEvent.keyboard('/');
    const input = screen.getByRole('textbox', { name: 'Buscar tarefa ou número' });
    expect(input).toHaveFocus();
    await userEvent.type(input, 'playwright');
    expect(await sheet('Testes E2E com Playwright')).toHaveClass('found');
    expect(await sheet('Melhorar o campo de hora')).toHaveClass('dim');
    expect(within(screen.getByTestId('porta-1')).getByText('1 de 2')).toBeInTheDocument();
    expect(screen.getByText('1 tarefa encontrada.').parentElement).toHaveTextContent('1 tarefa encontrada. As outras ficam apagadas.');
    await userEvent.click(screen.getByRole('button', { name: 'Limpar a busca' }));
    expect(await sheet('Melhorar o campo de hora')).not.toHaveClass('dim');
  });

  it('na Lista, some com as outras linhas e avisa na pasta vazia', async () => {
    lista();
    mesa();
    const p1 = within(await screen.findByTestId('pasta-1'));
    await userEvent.type(screen.getByRole('textbox'), 'playwright');
    expect(p1.getAllByRole('link')).toHaveLength(1);
    expect(within(screen.getByTestId('pasta-3')).getAllByText('Nada aqui com essa busca')[0]).toBeInTheDocument();
  });
});

describe('a Lista em pastas', () => {
  it('lembra da vista e mostra cada tarefa na pasta da etapa', async () => {
    const first = mesa();
    await userEvent.click(await screen.findByRole('button', { name: 'Lista' }));
    expect(await screen.findByRole('link', { name: /Melhorar o campo de hora#40 · pequena · 1 pergunta para vocêé com vocêRefinar →/ })).toHaveAttribute('href', '/refinar/40');
    expect(screen.getByRole('link', { name: /PUT de anexos.*andando sozinha/ })).toBeInTheDocument();
    first.unmount();
    mesa();
    expect(await screen.findByTestId('pasta-1')).toBeInTheDocument();
    expect(screen.queryByTestId('porta-1')).not.toBeInTheDocument();
  });

  it.each([['lista', '.pastas', '.lanes', 'Voltar à lista'], ['mesa', '.lanes', '.pastas', 'Voltar à mesa']])('a folha aberta da %s mantém a mesma vista atrás', async (view, behind, other, back) => {
    if (view === 'lista') lista();
    const first = mesa();
    await waitFor(() => expect(first.container.querySelector(behind)).toBeInTheDocument());
    first.unmount();
    const { container } = renderAt('/nova', '/nova', <NovaPage />);
    expect(await screen.findByRole('button', { name: back })).toBeInTheDocument();
    expect(container.querySelector(`.folha-bg ${behind}`)).toBeInTheDocument();
    expect(container.querySelector(`.folha-bg ${other}`)).not.toBeInTheDocument();
  });

  it('abre e fecha pela abinha e pela frente, e todas de uma vez', async () => {
    lista();
    mesa();
    const pasta = await screen.findByTestId('pasta-1');
    const [tab, front] = within(pasta).getAllByRole('button') as [HTMLElement, HTMLElement];
    const content = pasta.querySelector('.pasta-m')!;
    expect(tab).toHaveAttribute('aria-expanded', 'true');
    expect(front).toHaveTextContent('Fechar a pasta');
    await userEvent.click(tab);
    expect(front).toHaveAttribute('aria-expanded', 'false');
    expect(content).toHaveAttribute('aria-hidden', 'true');
    expect(front).toHaveTextContent('Melhorar o campo de hora, Testes E2E com Playwright');
    await userEvent.click(front);
    expect(content).toHaveAttribute('aria-hidden', 'false');
    await userEvent.click(screen.getByRole('button', { name: 'Fechar todas' }));
    expect(document.querySelectorAll('.pasta.aberta')).toHaveLength(0);
    await userEvent.click(screen.getByRole('button', { name: 'Abrir todas' }));
    expect(document.querySelectorAll('.pasta.aberta')).toHaveLength(4);
  });
});

describe('a gaveta', () => {
  const parked = (touched: State['touched']) => api.state.mockResolvedValue(fakeState({ touched }));

  it('vazia, fica discreta e não abre', async () => {
    mesa();
    expect(await screen.findByRole('button', { name: /Gaveta vazia/ })).toBeDisabled();
  });

  it('guarda o que está parado há 2 dias, menos o que está com um agente, e puxa de volta com o anel', async () => {
    parked({ 40: daysAgo(3), 23: daysAgo(1), 22: daysAgo(9) }); // a #22 está com o Dev
    mesa();
    const front = await screen.findByRole('button', { name: /1 tarefa espera você há dias/ });
    expect(screen.queryByRole('link', { name: 'Melhorar o campo de hora' })).not.toBeInTheDocument();
    expect(await sheet('PUT de anexos')).toHaveClass('away');
    expect(screen.getByText(/1 na gaveta\./)).toBeInTheDocument();
    await userEvent.click(front);
    const tray = within(screen.getByRole('region', { name: 'Na gaveta' }));
    expect(tray.getByRole('article')).toHaveTextContent('Refinarparada há 3 dias#40 · Melhorar o campo de horaPO1 pergunta para você');
    parked({ 40: new Date().toISOString() });
    await userEvent.click(tray.getByRole('button', { name: 'Puxar a #40 para a mesa' }));
    expect(api.pull).toHaveBeenCalledExactlyOnceWith(40);
    await waitFor(async () => expect(await sheet('Melhorar o campo de hora')).toHaveClass('found'));
    await waitFor(async () => expect(await sheet('Melhorar o campo de hora')).not.toHaveClass('found'), { timeout: 3000 });
  });

  it('com a Mesa aberta, a folha vai para a gaveta quando passa do prazo', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      parked({ 40: new Date(Date.now() - 2 * 86_400_000 + 30_000).toISOString() });
      mesa();
      await sheet('Melhorar o campo de hora');
      act(() => { vi.advanceTimersByTime(60_000); });
      expect(screen.getByRole('button', { name: /1 tarefa espera/ })).toBeInTheDocument();
      expect(screen.queryByRole('link', { name: 'Melhorar o campo de hora' })).not.toBeInTheDocument();
    } finally { vi.useRealTimers(); }
  });

  it('arrastar a folha até a gaveta guarda na hora; a que está com um agente não sai do lugar', async () => {
    mesa();
    const dataTransfer = { setData: vi.fn(), setDragImage: vi.fn() };
    const away = await sheet('PUT de anexos');
    expect(fireEvent.dragStart(away, { dataTransfer })).toBe(false);
    fireEvent.dragStart(screen.getByRole('link', { name: 'Testes E2E com Playwright' }), { dataTransfer });
    const target = await screen.findByTestId('solte');
    fireEvent.dragOver(target, { dataTransfer });
    api.state.mockResolvedValue(fakeState({ shelved: { 23: new Date().toISOString() } }));
    fireEvent.drop(target, { dataTransfer });
    await waitFor(() => expect(api.shelve).toHaveBeenCalledExactlyOnceWith(23));
    await userEvent.click(await screen.findByRole('button', { name: /1 tarefa guardada/ }));
    expect(within(screen.getByRole('region', { name: 'Na gaveta' })).getByText('guardada por você')).toBeInTheDocument();
    expect(screen.queryByTestId('solte')).not.toBeInTheDocument();
  });

  it('soltar fora da gaveta não guarda, e o botão da folha faz o mesmo sem arrastar', async () => {
    mesa();
    const link = await screen.findByRole('link', { name: 'Testes E2E com Playwright' });
    fireEvent.dragStart(link, { dataTransfer: { setData: vi.fn() } });
    await screen.findByTestId('solte');
    fireEvent.dragEnd(link);
    await waitFor(() => expect(screen.queryByTestId('solte')).not.toBeInTheDocument());
    expect(api.shelve).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Guardar a #23 na gaveta' }));
    expect(api.shelve).toHaveBeenCalledExactlyOnceWith(23);
    expect(screen.queryByRole('button', { name: 'Guardar a #22 na gaveta' })).not.toBeInTheDocument();
  });

  it('guardar é direto, e a que volta voa até a Mesa; a cópia some no fim', async () => {
    // O jsdom não anima: estas funções só contam o que foi pedido e terminam quando o teste manda.
    const ends: Array<() => void> = [];
    const proto = Element.prototype as unknown as Record<string, unknown>;
    proto.animate = vi.fn(() => ({ finished: new Promise<void>(r => ends.push(r)) }));
    proto.getAnimations = () => [];
    proto.scrollIntoView = vi.fn();
    const rect = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({ left: 0, top: 0, width: 100, height: 80 } as DOMRect);
    const flying = () => document.querySelectorAll('.voo');
    try {
      mesa();
      await sheet('Testes E2E com Playwright');
      api.state.mockResolvedValue(fakeState({ shelved: { 23: new Date().toISOString() } }));
      await userEvent.click(screen.getByRole('button', { name: 'Guardar a #23 na gaveta' }));
      await userEvent.click(await screen.findByRole('button', { name: /1 tarefa guardada/ }));
      expect(flying()).toHaveLength(0);
      api.state.mockResolvedValue(fakeState());
      await userEvent.click(screen.getByRole('button', { name: 'Puxar a #23 para a mesa' }));
      await waitFor(() => expect(flying()).toHaveLength(1));
      expect(flying()[0]).toHaveAttribute('aria-hidden', 'true');
      await act(async () => { ends.forEach(f => f()); });
      expect(flying()).toHaveLength(0);
    } finally { rect.mockRestore(); delete proto.animate; delete proto.getAnimations; delete proto.scrollIntoView; }
  });

  it('durante o arrasto, a folha na mão segue o mouse, e some ao soltar', async () => {
    const proto = Element.prototype as unknown as Record<string, unknown>;
    proto.animate = vi.fn(() => ({ finished: Promise.resolve() }));
    proto.getAnimations = () => [];
    // O jsdom para de desenhar quadros depois de um teste com relógio simulado.
    const frames = vi.spyOn(window, 'requestAnimationFrame').mockImplementation(f => Number(setTimeout(() => f(performance.now()), 5)));
    const cancel = vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(id => clearTimeout(id));
    const held = () => document.querySelector<HTMLElement>('body > .na-mao');
    try {
      mesa();
      const link = await screen.findByRole('link', { name: 'Testes E2E com Playwright' });
      const dataTransfer = { setData: vi.fn(), setDragImage: vi.fn() };
      // O jsdom não põe a posição do mouse nos eventos de arrasto.
      const start = () => fireEvent(link, Object.assign(new MouseEvent('dragstart', { bubbles: true, cancelable: true, clientX: 10, clientY: 10 }), { dataTransfer }));
      start();
      expect(held()).toHaveTextContent('Testes E2E com Playwright');
      const target = await screen.findByTestId('solte');
      const over = new MouseEvent('dragover', { bubbles: true, cancelable: true, clientX: 300, clientY: 200 });
      document.body.dispatchEvent(over);
      expect(over.defaultPrevented).toBe(true);
      await waitFor(() => expect(parseFloat(held()!.style.transform.replace('translate(', ''))).toBeGreaterThan(200));
      fireEvent.drop(target, { dataTransfer });
      expect(held()).not.toBeInTheDocument();
      await waitFor(() => expect(link.closest('article')).not.toHaveClass('dragging'));
      start();
      await screen.findByTestId('solte');
      fireEvent.dragEnd(link);
      await waitFor(() => expect(held()).not.toBeInTheDocument());
      expect(api.shelve).toHaveBeenCalledOnce();
    } finally { frames.mockRestore(); cancel.mockRestore(); delete proto.animate; delete proto.getAnimations; }
  });

  it('arrastar da gaveta para a Mesa puxa a tarefa de volta; soltar fora não muda nada', async () => {
    api.state.mockResolvedValue(fakeState({ shelved: { 23: new Date().toISOString() } }));
    mesa();
    await userEvent.click(await screen.findByRole('button', { name: /1 tarefa guardada/ }));
    const card = within(screen.getByRole('region', { name: 'Na gaveta' })).getByRole('article');
    const dataTransfer = { setData: vi.fn(), setDragImage: vi.fn() };
    fireEvent.dragStart(card, { dataTransfer });
    expect(await screen.findByText('Solte aqui para pôr na mesa')).toBeInTheDocument();
    expect(card).toHaveClass('dragging');
    fireEvent.dragEnd(card);
    await waitFor(() => expect(card).not.toHaveClass('dragging'));
    expect(api.pull).not.toHaveBeenCalled();
    fireEvent.dragStart(card, { dataTransfer });
    const target = await screen.findByTestId('solte');
    api.state.mockResolvedValue(fakeState());
    fireEvent.drop(target, { dataTransfer });
    await waitFor(async () => expect(await sheet('Testes E2E com Playwright')).toHaveClass('found'));
    expect(api.pull).toHaveBeenCalledExactlyOnceWith(23);
    expect(api.shelve).not.toHaveBeenCalled();
    expect(screen.queryByTestId('solte')).not.toBeInTheDocument();
  });

  it('se guardar falha, a folha volta ao lugar e o erro aparece', async () => {
    mesa();
    const link = await screen.findByRole('link', { name: 'Testes E2E com Playwright' });
    fireEvent.dragStart(link, { dataTransfer: { setData: vi.fn() } });
    api.shelve.mockRejectedValue(new Error('Um agente está com esta tarefa.'));
    fireEvent.drop(await screen.findByTestId('solte'));
    expect(await screen.findByRole('alert')).toHaveTextContent('Um agente está com esta tarefa.');
    await waitFor(() => expect(link.closest('article')).not.toHaveClass('dragging'));
  });

  it('diz há quanto tempo parou', () => {
    expect([1, 2, 7, 20, 65].map(stopped)).toEqual(['parada há 1 dia', 'parada há 2 dias', 'parada há 1 semana', 'parada há 2 semanas', 'parada há 2 meses']);
  });
});

describe('o quadro do backlog', () => {
  const tasks = () => {
    const s = fakeState();
    s.issues.push({ ...s.issues[1]!, number: 51, title: 'Erro ao salvar', labels: ['bug'], body: 'Some o texto. Ver tela.png', notes: ['Só no celular'] }, { ...s.issues[1]!, number: 50, title: 'Tema por projeto', labels: ['ideia'] });
    return s;
  };
  const strip = () => screen.findByRole('button', { name: /^Backlog/ });
  const board = () => within(screen.getByRole('region', { name: 'Quadro do backlog' }));
  beforeEach(() => api.state.mockResolvedValue(tasks()));

  it('fechado, é uma faixa com a quantidade; aberto, separa por tipo e volta a fechar', async () => {
    mesa();
    expect(await strip()).toHaveTextContent('Backlog2');
    expect(await strip()).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('link', { name: /Erro ao salvar/ })).not.toBeInTheDocument();
    await userEvent.click(await strip());
    expect(within(board().getByRole('region', { name: 'Bugs' })).getByRole('link', { name: /Erro ao salvar/ })).toBeInTheDocument();
    expect(within(board().getByRole('region', { name: 'Ideias' })).getByRole('link', { name: /Tema por projeto/ })).toBeInTheDocument();
    await userEvent.click(board().getByRole('button', { name: 'Ver tudo' }));
    expect(board().getByRole('button', { name: 'Ver menos' })).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(await strip());
    expect(await strip()).toHaveAttribute('aria-expanded', 'false');
  });

  it('a alça muda a altura do quadro, com o mouse e com o teclado, e ela fica guardada', async () => {
    const first = mesa('/?quadro=aberto');
    await strip();
    const grip = board().getByRole('separator', { name: 'Altura do quadro' });
    const box = () => screen.getByRole('region', { name: 'Quadro do backlog' });
    expect(box()).toHaveStyle({ height: '330px' });
    grip.setPointerCapture = vi.fn(); // no jsdom não há um ponteiro de verdade para capturar
    fireEvent.pointerDown(grip, { clientY: 400 });
    fireEvent.pointerMove(grip, { clientY: 500 });
    expect(box()).toHaveStyle({ height: '430px' });
    fireEvent.pointerMove(grip, { clientY: 0 });
    expect(box()).toHaveStyle({ height: '200px' });
    fireEvent.pointerMove(grip, { clientY: 500 });
    fireEvent.pointerUp(grip);
    fireEvent.pointerMove(grip, { clientY: 600 });
    expect(box()).toHaveStyle({ height: '430px' });
    grip.focus();
    await userEvent.keyboard('{ArrowDown}');
    expect(grip).toHaveAttribute('aria-valuenow', '470');
    first.unmount();
    mesa('/?quadro=aberto');
    await strip();
    expect(box()).toHaveStyle({ height: '470px' });
    await userEvent.dblClick(board().getByRole('separator'));
    expect(box()).toHaveStyle({ height: '330px' });
  });

  it('a busca do quadro filtra os cartões', async () => {
    mesa('/?quadro=aberto');
    await strip();
    await userEvent.type(board().getByRole('textbox', { name: 'Buscar no backlog' }), 'tema');
    expect(board().getAllByRole('link')).toHaveLength(1);
    expect(board().getByText('1 encontrada')).toBeInTheDocument();
  });

  it('o cartão abre a tarefa, e só o botão leva para o Refinar', async () => {
    mesa('/?quadro=aberto');
    await strip();
    await userEvent.click(board().getByRole('link', { name: /Erro ao salvar/ }));
    const dialog = within(await screen.findByRole('dialog', { name: 'Erro ao salvar' }));
    expect(dialog.getByText('Só no celular')).toBeInTheDocument();
    expect(api.takeToRefine).not.toHaveBeenCalled();
    await userEvent.click(dialog.getByRole('button', { name: /Levar para o Refinar/ }));
    expect(api.takeToRefine).toHaveBeenCalledExactlyOnceWith([51]);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('Esc fecha a tarefa; se levar falha, ela continua aberta com o erro', async () => {
    api.takeToRefine.mockRejectedValue(new Error('A #50 já saiu do backlog.'));
    mesa('/?tarefa=50');
    await userEvent.click(await screen.findByRole('button', { name: /Levar para o Refinar/ }));
    expect(await screen.findByRole('alert')).toHaveTextContent('A #50 já saiu do backlog.');
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('a que já está clara também pode ir direto para o Plano', async () => {
    const s = tasks();
    s.issues.at(-1)!.body = 'Pronto quando: troca a cor';
    api.state.mockResolvedValue(s);
    mesa('/?tarefa=50');
    await userEvent.click(await screen.findByRole('button', { name: 'Direto para o Plano' }));
    expect(api.setWeek).toHaveBeenCalledExactlyOnceWith([40, 50]);
  });
});
