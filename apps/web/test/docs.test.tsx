import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { DocPage, Docs } from '@cleandeski/shared';
import { fakeOverview, fakeState, renderAt } from './render';

const api = vi.hoisted(() => ({ overview: vi.fn(), state: vi.fn(), docs: vi.fn(), saveDoc: vi.fn(), decideDoc: vi.fn(), adjustDoc: vi.fn(), reviewDoc: vi.fn(), createDocs: vi.fn() }));
vi.mock('../src/api/client', () => ({ api, ApiError: Error }));
import { DocsPage, rascunhos } from '../src/features/docs/DocsPage';

const base = { rev: 'r1', at: '2026-12-20T00:00:00Z', author: 'Dona', usedBy: [] };
const README: DocPage = { ...base, path: 'README.md', text: '# Visão geral\n\nO que é o app.\n' };
const REGRA: DocPage = { ...base, path: 'regras/anexos.md', text: '# Anexos\n\n> Até 5 MB.\n\n- Só imagem\n', usedBy: [40], stale: { issue: 22, change: 'o limite' } };
const ADR: DocPage = { path: 'adr/0005-hora.md', at: '2026-12-24T00:00:00Z', author: '', usedBy: [40], text: '---\nstatus: proposta\nautor: Tech Lead\ntarefa: 40\n---\n\n# 0005 · Hora em 24 h\n\n## Decisão\n\nUsar 24 h.\n', draft: { role: 'tl', issue: 40, kind: 'new', status: 'pending', updatedAt: 'a' } };
const docs = (...pages: DocPage[]): Docs => ({ branch: 'main', pages });
const open = (path = '/documentacao') => renderAt(path, '/documentacao', <DocsPage />);
const at = (p: string) => `/documentacao?p=${encodeURIComponent(p)}`;
const write = (el: HTMLElement, text: string) => { el.textContent = text; fireEvent.input(el); };

beforeEach(() => {
  rascunhos.clear();
  Object.values(api).forEach(f => f.mockReset().mockResolvedValue({ ok: true }));
  api.overview.mockResolvedValue(fakeOverview());
  api.state.mockResolvedValue(fakeState());
  api.docs.mockResolvedValue(docs(README, REGRA, ADR));
});

describe('Documentação', () => {
  it('abre na decisão que espera a pessoa, e o sumário troca de página', async () => {
    open();
    expect(await screen.findByRole('heading', { name: '0005 · Hora em 24 h' })).toBeInTheDocument();
    expect(screen.getByText('1 decisão esperando você.')).toBeInTheDocument();
    const nav = within(screen.getByRole('navigation', { name: 'Sumário' }));
    await userEvent.click(nav.getByRole('link', { name: /Anexos/ }));
    expect(await screen.findByRole('heading', { name: 'Anexos' })).toBeInTheDocument();
    expect(nav.getByRole('link', { name: /Anexos/ })).toHaveAttribute('aria-current', 'page');
    expect(nav.getByRole('link', { name: /Anexos/ })).toHaveTextContent('desatualizada?');
  });

  it('diz que quem escreve são os agentes, e de qual tarefa veio a página do Dev', async () => {
    api.docs.mockResolvedValue(docs({ ...ADR, path: 'regras/hora.md', text: '# Hora\n\n> Sempre em 24 h.\n', draft: { ...ADR.draft!, role: 'dv' } }));
    open();
    expect(await screen.findByText(/Quem escreve são os agentes/)).toBeInTheDocument();
    expect(await screen.findByRole('region', { name: 'Espera você' })).toHaveTextContent(/O Dev escreveu esta regra ao fazer a .*Ela só entra no repositório quando você aceitar/);
  });

  it('aceitar confirma no lugar', async () => {
    api.decideDoc.mockImplementation(async () => { api.docs.mockResolvedValue(docs(README, { ...base, ...ADR, draft: undefined, text: ADR.text.replace('proposta', 'aceita') })); return { replan: false }; });
    open();
    await userEvent.click(await screen.findByRole('button', { name: 'Aceitar' }));
    expect(api.decideDoc).toHaveBeenCalledExactlyOnceWith('adr/0005-hora.md', 'accept');
    expect(await screen.findByText(/Aceita por você agora/)).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Aceitar' })).not.toBeInTheDocument());
  });

  it('pedir ajuste manda o texto; recusar diz que o plano vai ser refeito', async () => {
    const first = open();
    await userEvent.click(await screen.findByRole('button', { name: 'Pedir ajuste' }));
    expect(screen.getByRole('button', { name: 'Enviar' })).toBeDisabled();
    await userEvent.type(screen.getByPlaceholderText('O que precisa mudar nesta decisão?'), 'seguir o sistema{Enter}');
    expect(api.adjustDoc).toHaveBeenCalledExactlyOnceWith('adr/0005-hora.md', 'seguir o sistema');
    expect(await screen.findByText(/Pedido enviado ao Tech Lead: seguir o sistema\./)).toBeInTheDocument();
    first.unmount();
    api.decideDoc.mockResolvedValue({ replan: true });
    open();
    await userEvent.click(await screen.findByRole('button', { name: 'Recusar' }));
    expect(await screen.findByText('Recusada. O Tech Lead vai refazer essa parte do plano da #40.')).toBeInTheDocument();
  });

  it('a página que envelheceu diz o motivo e pede a revisão do PO', async () => {
    open(at('regras/anexos.md'));
    expect(await screen.findByText(/Pode estar desatualizada/)).toHaveTextContent('a #22 mudou o limite depois');
    await userEvent.click(screen.getByRole('button', { name: 'Pedir para o PO revisar' }));
    expect(api.reviewDoc).toHaveBeenCalledExactlyOnceWith('regras/anexos.md');
  });

  it('edita a página inteira, guarda ao trocar de página e salva só o que mudou', async () => {
    api.saveDoc.mockResolvedValue({ committed: true });
    open(at('regras/anexos.md'));
    await userEvent.click(await screen.findByRole('button', { name: 'Editar página' }));
    const body = screen.getByRole('textbox', { name: 'Texto da página' });
    expect(body.children).toHaveLength(2);
    write(body.children[0] as HTMLElement, 'Até 10 MB.');
    await userEvent.click(screen.getByRole('link', { name: /Visão geral/ }));
    await screen.findByRole('heading', { name: 'Visão geral', level: 2 });
    await userEvent.click(screen.getByRole('link', { name: /Anexos/ }));
    expect(await screen.findByRole('textbox', { name: 'Texto da página' })).toHaveTextContent('Até 10 MB.');
    await userEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    expect(api.saveDoc).toHaveBeenCalledExactlyOnceWith('regras/anexos.md', '# Anexos\n\n> Até 10 MB.\n\n- Só imagem\n', 'r1');
    expect(await screen.findByText(/Salvo\. Commit “docs: atualiza regras\/anexos\.md” na main/)).toBeInTheDocument();
  });

  it('cancelar não salva; se salvar falha, o texto continua lá', async () => {
    api.saveDoc.mockRejectedValue(new Error('A página mudou no repositório.'));
    open(at('README.md'));
    await userEvent.click(await screen.findByRole('button', { name: 'Editar página' }));
    write(screen.getByRole('textbox', { name: 'Título da página' }), 'Outro nome');
    await userEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('A página mudou no repositório.');
    expect(screen.getByRole('textbox', { name: 'Título da página' })).toHaveTextContent('Outro nome');
    await userEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(await screen.findByRole('heading', { name: 'Visão geral', level: 2 })).toBeInTheDocument();
  });

  it('um documento novo começa pelo tipo e pelo título, e só existe depois de salvar', async () => {
    api.saveDoc.mockResolvedValue({ committed: true });
    open();
    await userEvent.click(await screen.findByRole('link', { name: 'Escrever uma página por conta própria' }));
    await userEvent.type(screen.getByLabelText('Título'), 'Limite de sessões');
    expect(screen.getByText('docs/adr/0006-limite-de-sessoes.md')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Regra de negócio' }));
    await userEvent.click(screen.getByRole('button', { name: 'Começar a escrever' }));
    expect(api.saveDoc).not.toHaveBeenCalled();
    await userEvent.click(await screen.findByRole('button', { name: 'Salvar' }));
    expect(api.saveDoc).toHaveBeenCalledExactlyOnceWith('regras/limite-de-sessoes.md', expect.stringContaining('# Limite de sessões'), undefined);
  });

  it('sem docs/, oferece as primeiras páginas', async () => {
    api.docs.mockResolvedValue(docs());
    open();
    expect(await screen.findByRole('heading', { name: 'Os agentes escrevem aqui' })).toBeInTheDocument();
    expect(screen.getByText(/Você não precisa escrever nada/)).toBeInTheDocument();
    const boxes = screen.getAllByRole('checkbox');
    await userEvent.click(boxes[0]!);
    await userEvent.click(screen.getByRole('button', { name: 'Criar docs/ no repositório' }));
    expect(api.createDocs).toHaveBeenCalledOnce();
  });
});
