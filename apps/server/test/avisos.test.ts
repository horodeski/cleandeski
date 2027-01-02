import { describe, expect, it } from 'vitest';
import { DEFAULT_PREFS, isQuiet, type Prefs } from '@cleandeski/shared';
import { OverBudget } from '../src/agents/runner';
import { buildApp } from '../src/http/app';
import { answerAll, setup, toPlan } from './helpers';

const prefs = (patch: Partial<Prefs>) => ({ prefs: { ...DEFAULT_PREFS, ...patch } });
type Company = Awaited<ReturnType<typeof setup>>['company'];
const kinds = (c: Company) => c.state.notices.map(n => `${n.kind}:${n.issue}`);

describe('avisos', () => {
  it('chama a pessoa em cada porta, e a primeira leitura do GitHub não avisa nada', async () => {
    const { company } = await setup();
    expect(company.state.notices).toEqual([]);
    await toPlan(company, 40);
    answerAll(company, 'plan', 40);
    company.approvePlan(40);
    await company.idle();
    // O plano de exemplo traz uma pergunta: vale como pergunta, e não como "espera o seu ok".
    expect(kinds(company)).toEqual(['question:40', 'question:40', 'pr:40']);
  });

  it('avisa quando uma tarefa para num erro', async () => {
    const { company, runner } = await setup();
    runner.run = async () => { throw new Error('caiu'); };
    company.setWeek([40]);
    await company.idle();
    expect(kinds(company)).toEqual(['error:40']);
    expect(company.state.notices[0]!.text).toContain('caiu');
  });

  it('avisa a tarefa que chegou do GitHub, mas não a que a pessoa criou aqui', async () => {
    const { company, github } = await setup();
    await company.createTask('Criada aqui');
    const outside = await github.createIssue({ title: 'Criada lá', body: '' });
    await company.sync();
    await company.sync();
    expect(kinds(company)).toEqual([`new:${outside.number}`]);
  });

  it('a gaveta avisa uma vez, na hora em que a tarefa cai nela', async () => {
    const { company, store } = await setup();
    company.setWeek([40]);
    await company.idle();
    store.update(s => { s.notices = []; s.settings.prefs.digest = false; });
    const at = (days: number) => new Date(Date.parse(company.state.touched[40]!) + days * 86_400_000);
    company.tick(at(1));
    expect(kinds(company)).toEqual([]);
    company.tick(at(2.01));
    company.tick(at(2.02));
    expect(kinds(company)).toEqual(['drawer:40']);
  });

  it('o resumo do dia sai uma vez, às 18h, e respeita a chave', async () => {
    const { company } = await setup();
    company.setWeek([40]);
    await company.idle();
    const at = (h: number, m = 0) => new Date(new Date().setHours(h, m, 0, 0));
    company.tick(at(17, 59)); company.tick(at(18)); company.tick(at(18, 1));
    const digest = company.state.notices.filter(n => n.kind === 'digest');
    expect(digest.map(n => n.text)).toEqual(['Hoje 1 tarefa andou. 1 espera você.']);
    company.updateSettings(prefs({ digest: false }));
    company.tick(at(17, 59)); company.tick(at(18));
    expect(company.state.notices.filter(n => n.kind === 'digest')).toHaveLength(1);
  });

  it('o horário de não incomodar passa da meia-noite', () => {
    const q = { on: true, from: '19:00', to: '08:00' }, at = (h: number, m = 0) => new Date(2026, 11, 30, h, m);
    expect([at(18, 59), at(19), at(2), at(7, 59), at(8)].map(d => isQuiet(q, d))).toEqual([false, true, true, true, false]);
    expect(isQuiet({ ...q, on: false }, at(2))).toBe(false);
    expect(isQuiet({ on: true, from: '12:00', to: '13:00' }, at(12, 30))).toBe(true);
  });
});

describe('limite de gasto', () => {
  it('ao chegar no limite, o agente nem começa; com um limite maior, dá para tentar de novo', async () => {
    const { company } = await setup();
    company.updateSettings(prefs({ limitUsd: 0.12 }));
    company.setWeek([40]); // o PO de exemplo gasta 0,12
    await company.idle();
    await company.acceptProposal(40);
    await company.idle();
    expect(company.state.runs[40]).toMatchObject({ phase: 'plan', status: 'error', note: expect.stringContaining('US$ 0,12') });
    expect(company.state.usage).toHaveLength(1);
    company.updateSettings(prefs({ limitUsd: 5 }));
    company.retry(40);
    await company.idle();
    expect(company.state.plans[40]!.status).toBe('pending');
  });

  it('o gasto de ontem não conta', async () => {
    const { company, store } = await setup();
    const at = new Date(Date.now() - 86_400_000).toISOString();
    store.update(s => { s.usage.push({ id: 'x', at, issue: 40, role: 'dv', costUsd: 50, inputTokens: 1, outputTokens: 1 }); });
    company.setWeek([40]);
    await company.idle();
    expect(company.state.proposals[40]!.status).toBe('pending');
  });

  it('o agente recebe quanto ainda pode gastar, e parar por isso vira uma mensagem clara', async () => {
    const { company, runner } = await setup();
    let budget: number | undefined;
    runner.run = async req => { budget = req.budgetUsd; throw new OverBudget(); };
    company.setWeek([40]);
    await company.idle();
    expect(budget).toBe(5);
    expect(company.state.runs[40]!.note).toContain('O limite de gasto de hoje, US$ 5,00, acabou');
  });

  it('avisa uma vez ao passar de 80%, e só com a chave ligada', async () => {
    for (const warn of [true, false]) {
      const { company } = await setup();
      company.updateSettings(prefs({ limitUsd: 0.4, warn }));
      await toPlan(company, 40); // 0,12 do PO + 0,25 do Tech Lead
      expect(company.state.notices.filter(n => n.kind === 'budget').map(n => n.text)).toEqual(warn ? ['Os agentes já usaram US$ 0,37 de US$ 0,40 hoje.'] : []);
    }
  });
});

describe('preferências e ligações na API', () => {
  it('salva as preferências sem mexer no resto, e recusa uma hora que não existe', async () => {
    const { company, bus } = await setup();
    const app = buildApp(company, bus);
    const put = (p: Partial<Prefs>) => app.inject({ method: 'PUT', url: '/api/settings', payload: prefs(p) });
    const { roles } = company.state.settings;
    expect((await put({ limitUsd: 8 })).json()).toMatchObject({ roles, prefs: { limitUsd: 8 } });
    expect((await put({ quiet: { on: true, from: '25:00', to: '08:00' } })).statusCode).toBe(400);
    expect(company.state.settings.prefs.quiet.from).toBe('19:00');
  });

  it('diz o que está desconectado, e confere de novo depois de uma leitura', async () => {
    const { company, bus, runner, github } = await setup();
    const app = buildApp(company, bus);
    const get = async () => (await app.inject({ method: 'GET', url: '/api/connection' })).json();
    expect(await get()).toMatchObject({ github: { status: 'mock' }, claude: { status: 'mock' } });
    let logged = false;
    Object.assign(runner, { kind: 'claude', loggedIn: async () => logged });
    expect(await get()).toMatchObject({ github: { status: 'ok' }, claude: { status: 'error' } });
    logged = true;
    github.listIssues = async () => { throw new Error('O GitHub recusou o token.'); };
    await expect(company.sync()).rejects.toThrow();
    expect(await get()).toMatchObject({ github: { status: 'error', note: 'O GitHub recusou o token.' }, claude: { status: 'ok' } });
  });
});
