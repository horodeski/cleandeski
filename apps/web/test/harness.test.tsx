import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { HarnessView } from '@cleandeski/shared';
import { fakeOverview, fakeState, renderAt } from './render';

const api = vi.hoisted(() => ({ overview: vi.fn(), state: vi.fn(), harness: vi.fn() }));
vi.mock('../src/api/client', () => ({ api, ApiError: Error }));

import { HarnessPage } from '../src/features/harness/HarnessPage';
import { modelo } from '../src/features/harness/papeis';

const role = (r: HarnessView['roles'][number]['role'], mode: 'read' | 'test' | 'write', model: 'big' | 'fast', desk: boolean) =>
  ({ role: r, enabled: true, model, modelName: model === 'big' ? 'claude-opus-5-5' : 'claude-sonnet-5-5', mode, tools: [], desk, manual: `Você é o ${r.toUpperCase()}.\nLeia a tarefa.` });
const view = (patch: Partial<HarnessView> = {}): HarnessView => ({
  repo: 'horodeski/workspace',
  roles: [role('po', 'read', 'big', false), role('tl', 'read', 'big', true), role('dv', 'write', 'fast', true), role('qa', 'test', 'big', true)],
  standards: [], docs: { branch: 'main', decisions: 2, rules: 1, others: 4 },
  limitUsd: 5, spentUsd: 1.84, blocked: ['git push', 'curl'], worktrees: '/ws-worktrees', ...patch,
});

describe('Harness', () => {
  beforeEach(() => {
    api.overview.mockResolvedValue(fakeOverview()); api.state.mockResolvedValue(fakeState()); api.harness.mockResolvedValue(view());
    window.matchMedia = ((q: string) => ({ matches: q.includes('reduce'), media: q, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
  });

  it('abre no harness do projeto: os quatro, com o modelo, o pacote e os limites', async () => {
    renderAt('/harness', '/harness', <HarnessPage />);
    const po = await screen.findByRole('article', { name: 'PO' });
    expect(within(po).getByText('Opus 5.5')).toBeInTheDocument();
    expect(within(po).getByText('vazio: não entra')).toBeInTheDocument();
    expect(within(po).getByText('2 decisões, 1 regra')).toBeInTheDocument();
    expect(within(po).getByText('Para em Refinar')).toBeInTheDocument();
    expect(within(screen.getByRole('article', { name: 'Dev' })).getByText('Sonnet 5.5')).toBeInTheDocument();
    expect(within(screen.getByRole('article', { name: 'Dev' })).getByText('Segue direto para o QA')).toBeInTheDocument();
    expect(screen.getByText('US$ 1,84 de US$ 5,00')).toBeInTheDocument();
    expect(screen.getByText('git push')).toBeInTheDocument();
    // a explicação não aparece antes de pedir
    expect(screen.queryByRole('dialog', { name: 'Como funciona o harness' })).not.toBeInTheDocument();
  });

  it('abre o manual do papel como ele vai para o modelo', async () => {
    const user = userEvent.setup();
    renderAt('/harness', '/harness', <HarnessPage />);
    const po = await screen.findByRole('article', { name: 'PO' });
    await user.click(within(po).getByRole('button', { name: /Manual do papel/ }));
    const folha = screen.getByRole('dialog', { name: 'Manual do papel' });
    expect(within(folha).getByText('Você é o PO.')).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog', { name: 'Manual do papel' })).not.toBeInTheDocument();
  });

  it('o "?" abre a explicação, que anda pelo caminho e volta ao harness', async () => {
    const user = userEvent.setup();
    renderAt('/harness', '/harness', <HarnessPage />);
    await user.click(await screen.findByRole('button', { name: /Não sabe o que é o harness/ }));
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
    renderAt('/harness', '/harness', <HarnessPage />);
    const qa = await screen.findByRole('article', { name: 'QA' });
    expect(within(qa).getByText('Arquitetura, Testes')).toBeInTheDocument();
  });

  it('o nome do modelo fica curto', () => {
    expect(modelo('claude-opus-5-5')).toBe('Opus 5.5');
    expect(modelo('meu-modelo')).toBe('meu-modelo');
  });
});
