import { describe, expect, it } from 'vitest';
import { KICKOFF_QUESTIONS, KickoffDraft } from '@cleandeski/shared';
import { buildApp } from '../src/http/app';
import { bashPolicy, outputSchema } from '../src/agents/claudeRunner';
import { KICKOFF_SYSTEM, PROMPT } from '../src/agents/prompts';
import { setup } from './helpers';

const answers = { about: 'Um sistema de orçamentos com link para o cliente.', picks: { who: ['Só eu', 'Qualquer pessoa com um link'] }, stack: 'React' };
const accepted = (k: { draft?: KickoffDraft }) => ({ standards: k.draft!.standards, tasks: k.draft!.tasks });

describe('por onde começar', () => {
  it('o pedido leva as respostas, e o que ela não sabe vira uma suposição dita', () => {
    const p = PROMPT.kickoff(answers);
    expect(p).toContain('Quem vai usar? Só eu; Qualquer pessoa com um link');
    expect(p).toContain('React');
    expect(p.match(/ela ainda não sabe/g)).toHaveLength(KICKOFF_QUESTIONS.length - 1);
  });

  it('a proposta parte do que o QA consegue rodar', () => {
    for (const c of ['npm test', 'pnpm test', 'yarn test']) expect(bashPolicy('test', c).ok).toBe(true);
    expect(bashPolicy('test', 'pytest').ok).toBe(false);
    expect(KICKOFF_SYSTEM).toContain('só roda testes com npm, pnpm ou yarn');
  });

  it('o formato vira um JSON Schema para o Claude', () => { expect(() => outputSchema(KickoffDraft)).not.toThrow(); });

  it('a proposta não cria nada; o aceite guarda os padrões e cria só o que ficou, em ordem', async () => {
    const { company } = await setup();
    const before = company.state.issues.length;
    company.startKickoff(answers);
    expect(() => company.startKickoff(answers)).toThrow(/ainda está escrevendo/);
    await company.idle();
    const k = company.state.kickoff!;
    expect(k.status).toBe('pending');
    expect(company.state.issues).toHaveLength(before);
    expect(company.state.settings.standards).toBeUndefined();
    expect(company.state.usage.at(-1)).toMatchObject({ issue: null, role: 'tl' });

    const a = accepted(k);
    const { created } = await company.acceptKickoff({ standards: { ...a.standards, avoid: 'jQuery' }, tasks: a.tasks.slice(0, 2) });
    expect(created).toHaveLength(2);
    expect(company.state.issues.slice(before).map(i => i.title)).toEqual(a.tasks.slice(0, 2).map(t => t.title));
    expect(company.state.settings.standards!.avoid).toBe('jQuery');
    expect(company.state.kickoff!.status).toBe('done');
    expect(company.state.decisions[0]).toMatchObject({ title: 'Começo do projeto', outcome: 'adjusted' });
    expect(Object.keys(company.state.runs)).toEqual([]); // nenhum agente começou sozinho
    await expect(company.acceptKickoff(a)).rejects.toThrow(/não está esperando/);
  });

  it('se o GitHub falha no meio, tentar de novo não repete as que já foram criadas', async () => {
    const { company, github } = await setup();
    company.startKickoff(answers); await company.idle();
    const a = accepted(company.state.kickoff!), before = company.state.issues.length;
    const create = github.createIssue.bind(github);
    let n = 0;
    github.createIssue = async p => { if (++n === 2) throw new Error('GitHub fora do ar'); return create(p); };
    await expect(company.acceptKickoff(a)).rejects.toThrow('GitHub fora do ar');
    expect(company.state.kickoff).toMatchObject({ status: 'pending', created: [expect.any(Number)] });
    expect(company.state.kickoff!.draft!.tasks).toHaveLength(a.tasks.length - 1);
    await company.acceptKickoff(accepted(company.state.kickoff!));
    expect(company.state.issues.slice(before).map(i => i.title)).toEqual(a.tasks.map(t => t.title));
  });

  it('o ajuste parte da versão dela, e um erro deixa tentar de novo', async () => {
    const { company, runner } = await setup();
    company.startKickoff(answers); await company.idle();
    const a = accepted(company.state.kickoff!), run = runner.run.bind(runner);
    let prompt = '';
    runner.run = (async (req: Parameters<typeof run>[0]) => { prompt = req.prompt; throw new Error('caiu'); }) as typeof runner.run;
    company.adjustKickoff('use PostgreSQL', { ...a, tasks: [{ title: 'Título dela', body: '' }, ...a.tasks.slice(1)] });
    await company.idle();
    expect(prompt).toContain('use PostgreSQL');
    expect(prompt).toContain('Título dela');
    expect(company.state.kickoff).toMatchObject({ status: 'error', error: 'caiu' });
    runner.run = run;
    company.retryKickoff(); await company.idle();
    expect(company.state.kickoff!.status).toBe('pending');
  });

  it('se o servidor reinicia no meio, a proposta para com erro em vez de esperar para sempre', async () => {
    const { company, store } = await setup();
    store.update(s => { s.kickoff = { status: 'working', answers, created: [], updatedAt: '' }; });
    company.recover();
    expect(company.state.kickoff!.status).toBe('error');
  });

  it('a API recusa uma descrição curta demais, com a frase para a tela', async () => {
    const { company, bus } = await setup();
    const app = buildApp(company, bus);
    const bad = await app.inject({ method: 'POST', url: '/api/kickoff', payload: { about: 'loja', picks: {} } });
    expect(bad.statusCode).toBe(400);
    expect(bad.json().error).toMatch(/Conte um pouco mais/);
    expect((await app.inject({ method: 'POST', url: '/api/kickoff', payload: answers })).statusCode).toBe(202);
    await company.idle();
    expect((await app.inject({ method: 'POST', url: '/api/kickoff/accept', payload: accepted(company.state.kickoff!) })).statusCode).toBe(201);
  });
});
