import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { State } from '@cleandeski/shared';
import { fakeOverview, fakeState, renderAt } from './render';

const api = vi.hoisted(() => ({ overview: vi.fn(), state: vi.fn(), pull: vi.fn(), shelve: vi.fn(), retry: vi.fn() }));
vi.mock('../src/api/client', () => ({ api, ApiError: Error }));

import { NovaPage } from '../src/features/folha/NovaPage';
import { PortasPage } from '../src/features/portas/PortasPage';
import { matcher } from '../src/features/portas/matcher';
import { stopped } from '../src/features/portas/Gaveta';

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
    mesa('/?vista=lista');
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

  it.each([['/?vista=lista', '.pastas', '.lanes', 'Voltar à lista'], ['/', '.lanes', '.pastas', 'Voltar à mesa']])('a folha aberta de %s mantém a mesma vista atrás', async (path, behind, other, back) => {
    const first = mesa(path);
    await waitFor(() => expect(first.container.querySelector(behind)).toBeInTheDocument());
    first.unmount();
    const { container } = renderAt('/nova', '/nova', <NovaPage />);
    expect(await screen.findByRole('button', { name: back })).toBeInTheDocument();
    expect(container.querySelector(`.folha-bg ${behind}`)).toBeInTheDocument();
    expect(container.querySelector(`.folha-bg ${other}`)).not.toBeInTheDocument();
  });

  it('abre e fecha pela abinha e pela frente, e todas de uma vez', async () => {
    mesa('/?vista=lista');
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
    expect(document.querySelectorAll('.pasta.aberta')).toHaveLength(3);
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
    expect(screen.getByText(/1 parada na gaveta\./)).toBeInTheDocument();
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
