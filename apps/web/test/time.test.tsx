import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { HarnessView } from '@cleandeski/shared';
import { fakeOverview, fakeState, renderAt } from './render';

const api = vi.hoisted(() => ({ overview: vi.fn(), state: vi.fn(), harness: vi.fn(), settings: vi.fn() }));
vi.mock('../src/api/client', () => ({ api, ApiError: Error }));

import { TimePage } from '../src/features/time/TimePage';
import { modelo } from '../src/features/time/papeis';

const role = (r: HarnessView['roles'][number]['role'], mode: 'read' | 'test' | 'write', model: 'big' | 'fast', desk: boolean) =>
  ({ role: r, enabled: true, skip: [], skippable: ({ po: ['standards', 'docs', 'search'], tl: ['standards', 'docs', 'search'], dv: ['standards', 'docs', 'commands'], qa: ['standards', 'docs', 'tests', 'git'] } as const)[r].slice(), model, modelName: model === 'big' ? 'claude-opus-5-5' : 'claude-sonnet-5-5', mode, tools: [], desk, manual: `Você é o ${r.toUpperCase()}.\nLeia a tarefa.` });
const view = (patch: Partial<HarnessView> = {}): HarnessView => ({
  repo: 'horodeski/workspace', models: { big: 'claude-opus-5-5', fast: 'claude-sonnet-5-5' },
  roles: [role('po', 'read', 'big', false), role('tl', 'read', 'big', true), role('dv', 'write', 'fast', true), role('qa', 'test', 'big', true)],
  standards: [], docs: { branch: 'main', decisions: 2, rules: 1, others: 4 },
  limitUsd: 5, spentUsd: 1.84, blocked: ['git push', 'curl'], worktrees: '/ws-worktrees', ...patch,
});

describe('Time', () => {
  beforeEach(() => {
    api.overview.mockResolvedValue(fakeOverview()); api.state.mockResolvedValue(fakeState()); api.harness.mockResolvedValue(view()); api.settings.mockImplementation(async (p: unknown) => p);
    window.matchMedia = ((q: string) => ({ matches: q.includes('reduce'), media: q, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
  });

  it('abre no harness do projeto: os quatro, com o modelo, o pacote e os limites', async () => {
    renderAt('/time', '/time', <TimePage />);
    const po = await screen.findByRole('article', { name: 'PO' });
    expect(within(po).getByRole('radio', { name: /Grande/ })).toHaveAttribute('aria-checked', 'true');
    expect(within(po).getByRole('radio', { name: /Rápido/ })).toHaveTextContent('Sonnet 5.5');
    expect(within(po).getByText('vazio: preencha em Padrões')).toBeInTheDocument();
    expect(within(po).getByText('2 decisões, 1 regra')).toBeInTheDocument();
    expect(within(po).getByText('Para em Refinar')).toBeInTheDocument();
    expect(within(screen.getByRole('article', { name: 'Dev' })).getByRole('radio', { name: /Rápido/ })).toHaveAttribute('aria-checked', 'true');
    expect(within(screen.getByRole('article', { name: 'Dev' })).getByText('Segue direto para o Teste')).toBeInTheDocument();
    expect(screen.getByText('US$ 1,84 de US$ 5,00')).toBeInTheDocument();
    expect(screen.getByText('git push')).toBeInTheDocument();
    // a explicação não aparece antes de pedir
    expect(screen.queryByRole('dialog', { name: 'Como funciona o harness' })).not.toBeInTheDocument();
  });

  it('abre o manual do papel como ele vai para o modelo', async () => {
    const user = userEvent.setup();
    renderAt('/time', '/time', <TimePage />);
    const po = await screen.findByRole('article', { name: 'PO' });
    await user.click(within(po).getByRole('button', { name: 'Ler Manual do papel' }));
    const folha = screen.getByRole('dialog', { name: 'Manual do papel' });
    expect(within(folha).getByText('Você é o PO.')).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog', { name: 'Manual do papel' })).not.toBeInTheDocument();
  });

  it('o "?" abre a explicação, que anda pelo caminho e volta ao harness', async () => {
    const user = userEvent.setup();
    renderAt('/time', '/time', <TimePage />);
    await user.click(await screen.findByRole('button', { name: /Como o harness cuida do time/ }));
    const ajuda = screen.getByRole('dialog', { name: 'Como funciona o harness' });
    expect(within(ajuda).getByText('O PO lê a tarefa e o código e escreve o refinamento.')).toBeInTheDocument();
    await user.click(within(ajuda).getByRole('button', { name: 'Avançar →' }));
    expect(within(ajuda).getByText(/A folha para\. Você lê o refinamento/)).toBeInTheDocument();
    // sem movimento, o ciclo aparece inteiro, com as recusas do harness
    expect(within(ajuda).getByText('“Edit não está liberado para este papel.”')).toBeInTheDocument();
    await user.click(within(ajuda).getByRole('button', { name: 'Voltar ao harness' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Como funciona o harness' })).not.toBeInTheDocument());
  });

  it('com padrões preenchidos, eles entram no pacote', async () => {
    api.harness.mockResolvedValue(view({ standards: ['Arquitetura', 'Testes'] }));
    renderAt('/time', '/time', <TimePage />);
    const qa = await screen.findByRole('article', { name: 'QA' });
    expect(within(qa).getByText('Arquitetura, Testes')).toBeInTheDocument();
  });

  it('troca o modelo, tira o opcional e não mexe no que é fixo', async () => {
    const user = userEvent.setup();
    api.state.mockResolvedValue(fakeState());
    renderAt('/time', '/time', <TimePage />);
    const qa = await screen.findByRole('article', { name: 'QA' });
    await user.click(within(qa).getByRole('radio', { name: /Rápido/ }));
    await waitFor(() => expect(api.settings).toHaveBeenLastCalledWith(expect.objectContaining({ roles: expect.objectContaining({ qa: { enabled: true, model: 'fast', skip: [] } }) })));
    expect(await screen.findByText('Salvo')).toBeInTheDocument();
    await user.click(within(qa).getByRole('checkbox', { name: 'Consultar o git' }));
    await waitFor(() => expect(api.settings).toHaveBeenLastCalledWith(expect.objectContaining({ roles: expect.objectContaining({ qa: { enabled: true, model: 'big', skip: ['git'] } }) })));
    const calls = api.settings.mock.calls.length;
    const manual = within(qa).getByRole('checkbox', { name: 'Manual do papel' });
    expect(manual).toHaveAttribute('aria-disabled', 'true');
    await user.click(manual);
    await user.click(within(qa).getByRole('checkbox', { name: 'Ler e procurar' }));
    expect(api.settings).toHaveBeenCalledTimes(calls);
  });

  it('o Dev não desliga, e o que foi tirado aparece riscado', async () => {
    api.harness.mockResolvedValue(view({ roles: [role('po', 'read', 'big', false), role('tl', 'read', 'big', true), { ...role('dv', 'write', 'fast', true), skip: ['commands'] }, { ...role('qa', 'test', 'big', true), enabled: false }] }));
    renderAt('/time', '/time', <TimePage />);
    const dv = await screen.findByRole('article', { name: 'Dev' });
    expect(within(dv).getByRole('switch', { name: 'Ligar Dev' })).toBeDisabled();
    expect(within(dv).getByRole('checkbox', { name: 'Rodar comandos' })).toHaveAttribute('aria-checked', 'false');
    expect(within(dv).getByText('sem isso, ele não roda os testes')).toBeInTheDocument();
    expect(within(screen.getByRole('article', { name: 'QA' })).getByRole('switch', { name: 'Ligar QA' })).toHaveAttribute('aria-checked', 'false');
  });

  it('a tela Time mostra o que cada papel está fazendo', async () => {
    const run = { status: 'working' as const, note: '', log: [], updatedAt: new Date().toISOString() };
    api.state.mockResolvedValue(fakeState({ runs: {
      22: { ...run, issue: 22, phase: 'build', role: 'dv' }, 26: { ...run, issue: 26, phase: 'build', role: 'dv' },
      32: { ...run, issue: 32, phase: 'plan', role: 'tl' }, 23: { ...run, issue: 23, phase: 'done', status: 'idle', role: 'qa' },
    } }));
    renderAt('/time', '/time', <TimePage />);
    expect(await screen.findByText('#22 e #26')).toBeInTheDocument();
    expect(screen.getByText('planejando a #32')).toBeInTheDocument();
    expect(await screen.findByText('refinou a #40')).toBeInTheDocument();
  });

  it('o nome do modelo fica curto', () => {
    expect(modelo('claude-opus-5-5')).toBe('Opus 5.5');
    expect(modelo('meu-modelo')).toBe('meu-modelo');
  });
});
