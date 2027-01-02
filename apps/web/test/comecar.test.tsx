import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import type { Kickoff, State } from '@cleandeski/shared';
import { fakeOverview, fakeState, renderAt } from './render';

const api = vi.hoisted(() => ({ overview: vi.fn(), state: vi.fn(), startKickoff: vi.fn(), adjustKickoff: vi.fn(), retryKickoff: vi.fn(), acceptKickoff: vi.fn(), takeToRefine: vi.fn() }));
vi.mock('../src/api/client', () => ({ api, ApiError: Error }));
import { TourProvider } from '../src/features/tour/TourProvider';
import { PortasPage } from '../src/features/portas/PortasPage';

const about = 'Um sistema de orçamentos com link para o cliente.';
let clock = 0; // cada proposta é uma versão nova: o que foi mexido num teste não aparece no outro
const kickoff = (patch: Partial<Kickoff> = {}): Kickoff => ({
  status: 'pending', answers: { about, picks: {}, stack: '' }, created: [], updatedAt: String(++clock),
  draft: { summary: 'Orçamentos por link.', architecture: { choice: 'Uma aplicação só', why: 'Você cuida de tudo.', later: 'Quando crescer.' }, stack: [{ name: 'React', why: 'A tela.' }, { name: 'SQLite', why: 'Um arquivo.' }], assumptions: ['O cliente não tem conta.'],
    standards: { architecture: 'Por assunto', design: '', code: '', tests: '', avoid: '' }, tasks: [{ title: 'Criar a base', body: 'A primeira.\n\n**Pronto quando**\n- npm test roda\n- o site abre' }, { title: 'Cadastrar serviços', body: 'b' }, { title: 'Montar orçamento', body: 'c' }] },
  ...patch,
});
const vazio = (patch: Partial<State> = {}) => fakeState({ issues: [], proposals: {}, backlog: { order: [], sizes: {}, week: [] }, ...patch });
const app = (path: string, s: State, wrap = (el: React.ReactElement) => el) => {
  api.state.mockResolvedValue(s);
  return renderAt(path, '/*', wrap(<Routes><Route path="/" element={<PortasPage />} /><Route path="/comecar" element={<PortasPage comecar />} /><Route path="/nova" element={<p>a folha nova</p>} /></Routes>));
};
const solta = () => screen.queryByRole('article', { name: 'A sua mesa está vazia.' });

beforeEach(() => {
  localStorage.clear();
  Object.values(api).forEach(f => f.mockReset().mockResolvedValue({ ok: true }));
  api.overview.mockResolvedValue(fakeOverview({ doors: fakeOverview().doors.map(d => ({ ...d, count: 0, items: [] })), running: [], week: [] }));
});

describe('a folha solta', () => {
  it.each([[/Abrir a ficha do projeto/, 'Ficha do projeto'], [/^Nova tarefa$/, null]])('num projeto vazio, %s leva para o lugar certo', async (link, ficha) => {
    app('/', vazio());
    const folha = within(await screen.findByRole('article', { name: 'A sua mesa está vazia.' }));
    expect(screen.queryByRole('link', { name: 'Por onde começar' })).not.toBeInTheDocument();
    await userEvent.click(folha.getByRole('link', { name: link }));
    if (ficha) expect(await screen.findByRole('dialog', { name: new RegExp(ficha) })).toBeInTheDocument();
    else expect(await screen.findByText('a folha nova')).toBeInTheDocument();
  });

  it('guardada, não volta sozinha, e a faixa leva até a ficha', async () => {
    const first = app('/', vazio());
    await userEvent.click(await screen.findByRole('button', { name: 'Agora não, deixar a mesa vazia' }));
    expect(solta()).not.toBeInTheDocument();
    first.unmount();
    app('/', vazio());
    expect(await screen.findByRole('link', { name: 'Por onde começar' })).toHaveAttribute('href', '/comecar');
    expect(solta()).not.toBeInTheDocument();
  });

  it('espera o tour da primeira visita acabar', async () => {
    app('/', vazio(), el => <TourProvider>{el}</TourProvider>);
    await userEvent.click(await screen.findByRole('button', { name: 'Pular o tour' }, { timeout: 2000 }));
    expect(await screen.findByRole('article', { name: 'A sua mesa está vazia.' })).toBeInTheDocument();
  });

  it.each([['antes da primeira leitura do GitHub', vazio({ syncedAt: null })], ['com tarefas', fakeState()], ['com as sugestões em andamento', vazio({ kickoff: kickoff({ status: 'working', note: 'Lendo as suas respostas' }) })]])('não cai %s', async (_, s) => {
    app('/', s);
    await screen.findByTestId('porta-1');
    await screen.findByText(/com você|Nada espera você|escrevendo/);
    expect(solta()).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Por onde começar' })).not.toBeInTheDocument();
  });
});

describe('a ficha do projeto', () => {
  it('a margem muda com as respostas, e só a parte 1 é obrigatória', async () => {
    app('/comecar', vazio());
    const send = await screen.findByRole('button', { name: 'Pedir as sugestões' });
    const margem = within(screen.getByRole('complementary', { name: 'O que isso vai decidir' }));
    expect(send).toBeDisabled();
    expect(margem.getByText('Falta só a parte 1: o que ele faz e para quem.')).toBeInTheDocument();
    expect(margem.getAllByText('Em branco: ele escolhe o mais simples')).toHaveLength(6);
    await userEvent.click(screen.getByRole('checkbox', { name: 'Só eu' }));
    await userEvent.click(screen.getByRole('checkbox', { name: 'Qualquer pessoa com um link' }));
    expect(margem.getByText('Acesso').nextElementSibling).toHaveTextContent('Sem login: só você usa; um link que abre sem conta');
    await userEvent.click(screen.getByRole('checkbox', { name: 'Dinheiro' }));
    await userEvent.click(screen.getByRole('checkbox', { name: 'Nada disso' }));
    expect(screen.getByRole('checkbox', { name: 'Dinheiro' })).not.toBeChecked();
    await userEvent.type(screen.getByLabelText('O que você quer construir?'), about);
    await userEvent.click(send);
    expect(api.startKickoff).toHaveBeenCalledWith({ about, stack: '', picks: { who: ['Só eu', 'Qualquer pessoa com um link'], data: ['Nada disso'] } });
  });

  it('o exemplo preenche só o texto, e não aparece por cima do que ela escreveu', async () => {
    app('/comecar', vazio());
    await userEvent.click(await screen.findByRole('button', { name: 'Agenda de um salão' }));
    const text = screen.getByLabelText('O que você quer construir?');
    expect((text as HTMLTextAreaElement).value).toContain('salão de beleza');
    expect(screen.getAllByRole('checkbox').some(x => (x as HTMLInputElement).checked)).toBe(false);
    await userEvent.type(text, ' E mais.');
    expect(screen.queryByRole('button', { name: 'Agenda de um salão' })).not.toBeInTheDocument();
  });

  it('uma resposta única pode voltar a ficar em branco', async () => {
    app('/comecar', vazio());
    const nav = await screen.findByRole('radio', { name: 'No navegador' });
    await userEvent.click(nav); expect(nav).toBeChecked();
    await userEvent.click(nav); expect(nav).not.toBeChecked();
  });
});

describe('a folha na coluna Plano', () => {
  it('mostra o que o Tech Lead está fazendo', async () => {
    app('/', vazio({ kickoff: kickoff({ status: 'working', draft: undefined, note: 'Lendo as suas respostas' }) }));
    expect(await screen.findByText('O Tech Lead está escrevendo as sugestões.')).toBeInTheDocument();
    expect(screen.getByText('Lendo as suas respostas…')).toBeInTheDocument();
  });

  it('pronta, espera a pessoa e abre as sugestões', async () => {
    app('/', vazio({ kickoff: kickoff() }));
    await userEvent.click(await screen.findByRole('link', { name: 'Ler as sugestões' }));
    expect(await screen.findByRole('dialog', { name: /Sugestões para o projeto/ })).toBeInTheDocument();
  });

  it('se parou, diz por quê e tenta de novo', async () => {
    app('/', vazio({ kickoff: kickoff({ status: 'error', draft: undefined, error: 'caiu' }) }));
    expect(await screen.findByRole('alert')).toHaveTextContent('caiu');
    await userEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    expect(api.retryKickoff).toHaveBeenCalled();
  });
});

describe('a folha das sugestões', () => {
  const trocar = async (by: string) => {
    await userEvent.click(await screen.findByRole('button', { name: 'trocar React' }));
    const field = screen.getByLabelText('Trocar React por');
    await userEvent.clear(field); await userEvent.type(field, by);
    await userEvent.click(screen.getByRole('button', { name: 'Trocar' }));
  };

  it('“trocar” e “editar” estão sempre à vista, e o que não foi pedido não vai', async () => {
    app('/comecar', vazio({ kickoff: kickoff() }));
    expect(await screen.findAllByRole('button', { name: /^trocar / })).toHaveLength(2);
    expect(screen.getAllByRole('button', { name: /^editar / })).toHaveLength(5);
    expect(screen.getByText('Pronto quando: npm test roda · o site abre')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('checkbox', { name: /Cadastrar serviços/ }));
    await userEvent.click(screen.getByRole('button', { name: 'editar O que não fazer' }));
    await userEvent.type(screen.getByLabelText('O que não fazer'), 'jQuery');
    expect(screen.getByRole('button', { name: /^Criar/ })).toBeDisabled(); // ainda está escrevendo
    await userEvent.click(screen.getByRole('button', { name: 'Pronto' }));
    await userEvent.click(screen.getByRole('button', { name: 'Criar 2 tarefas e salvar os padrões' }));
    const sent = api.acceptKickoff.mock.calls[0]![0];
    expect(sent).toMatchObject({ standards: { architecture: 'Por assunto', avoid: 'jQuery' }, tasks: [{ title: 'Criar a base' }, { title: 'Montar orçamento' }] });
    expect(sent).not.toHaveProperty('stack');
  });

  it('trocar avisa o que ficou desencontrado, e o Tech Lead acerta o resto', async () => {
    app('/comecar', vazio({ kickoff: kickoff() }));
    await trocar('Vue');
    expect(screen.getByText('escolha sua')).toBeInTheDocument();
    expect(screen.getByText('Você trocou React por Vue. A arquitetura e os padrões ainda falam de React.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Pedir para o Tech Lead acertar o resto' }));
    expect(api.adjustKickoff).toHaveBeenCalledWith('Trocar React por Vue, e acertar o resto.', expect.objectContaining({ stack: [{ name: 'Vue', why: 'escolha sua' }, { name: 'SQLite', why: 'Um arquivo.' }] }));
  });

  it('“Eu mesma acerto” tira o aviso, e a troca vai no aceite', async () => {
    app('/comecar', vazio({ kickoff: kickoff() }));
    await trocar('Vue');
    await userEvent.click(screen.getByRole('button', { name: 'Eu mesma acerto' }));
    expect(screen.queryByText(/Você trocou/)).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /^Criar 3 tarefas/ }));
    expect(api.acceptKickoff).toHaveBeenCalledWith(expect.objectContaining({ stack: [{ name: 'Vue', why: 'escolha sua' }, expect.anything()] }));
  });

  it('pedir um ajuste manda o texto, e a volta mostra o que mudou', async () => {
    const first = app('/comecar', vazio({ kickoff: kickoff() }));
    await userEvent.click(await screen.findByRole('button', { name: 'Pedir um ajuste' }));
    await userEvent.type(screen.getByLabelText(/O que mudar/), 'use PostgreSQL');
    expect(screen.queryByRole('button', { name: /^Criar/ })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Mandar o ajuste' }));
    expect(api.adjustKickoff).toHaveBeenCalledWith('use PostgreSQL', expect.objectContaining({ tasks: expect.any(Array) }));
    first.unmount();
    app('/comecar', vazio({ kickoff: kickoff({ redone: { feedback: 'use PostgreSQL', changed: { summary: false, architecture: true, stack: [], tasks: ['Criar a base'], standards: [] } } }) }));
    expect(await screen.findByText('Refiz com o seu ajuste:')).toBeInTheDocument();
    expect(screen.getAllByText('Mudou com o seu ajuste')).toHaveLength(1);
  });
});

describe('depois de criar', () => {
  const criadas = (week: number[] = []) => fakeState({ proposals: {}, runs: Object.fromEntries(week.map(n => [n, { issue: n, phase: 'refine', status: 'working', role: 'po', note: '', log: [], updatedAt: '' }])), backlog: { order: [22, 23, 40], sizes: {}, week }, kickoff: kickoff({ status: 'done', created: [22, 23] }) });

  it('o quadro desce com as tarefas criadas, na ordem, e cada uma vai para o Refinar dali', async () => {
    app('/comecar', vazio({ kickoff: kickoff() }));
    const create = await screen.findByRole('button', { name: /^Criar 3 tarefas/ });
    api.acceptKickoff.mockImplementation(async () => { api.state.mockResolvedValue(criadas()); return { ok: true }; });
    await userEvent.click(create);
    expect(await screen.findByText('3 tarefas no backlog. Por onde começar é com você.')).toBeInTheDocument();
    expect(await screen.findByText(/^Os padrões estão guardados/)).toBeInTheDocument();
    const novas = within(screen.getByRole('region', { name: 'As primeiras tarefas' }));
    expect(novas.getAllByRole('button').map(b => b.getAttribute('aria-label'))).toEqual(['Levar a #22 para o Refinar', 'Levar a #23 para o Refinar']);
    expect(api.takeToRefine).not.toHaveBeenCalled();
    await userEvent.click(novas.getByRole('button', { name: 'Levar a #22 para o Refinar' }));
    await waitFor(() => expect(api.takeToRefine).toHaveBeenCalledWith([22]));
  });

  it('quando a primeira sai, o backlog volta a ser o de sempre', async () => {
    app('/?quadro=aberto', criadas([22]));
    await screen.findByTestId('porta-1');
    await waitFor(() => expect(screen.queryByText(/Por onde começar é com você/)).not.toBeInTheDocument());
    expect(screen.queryByRole('region', { name: 'As primeiras tarefas' })).not.toBeInTheDocument();
  });
});
