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

  const swapped = (k: { draft?: KickoffDraft }, to = 'Vue') => k.draft!.stack.map((t, i) => (i === 0 ? { name: to, why: 'qualquer coisa' } : t));
  const diary = (company: Awaited<ReturnType<typeof setup>>['company']) => company.state.decisions.map(d => [d.title, d.choice, d.outcome]);

  it('a tecnologia que ela trocou vai para o padrão de código no aceite, e cada escolha para o diário', async () => {
    const { company } = await setup();
    company.startKickoff(answers); await company.idle();
    const k = company.state.kickoff!, a = accepted(k);
    await company.acceptKickoff({ standards: { ...a.standards, avoid: 'jQuery' }, tasks: a.tasks.slice(1), stack: swapped(k) });
    expect(company.state.settings.standards!.code).toBe(`${a.standards.code}\nUsar Vue, e não React e TypeScript.`);
    expect(company.state.kickoff!.draft!.stack[0]).toEqual({ name: 'Vue', why: 'escolha sua' });
    expect(diary(company)).toEqual(expect.arrayContaining([
      ['Tecnologia: React e TypeScript', 'trocou por Vue', 'different'], ['Padrão: O que não fazer', 'editou', 'adjusted'],
      ['Primeiras tarefas', `deixou de fora: ${a.tasks[0]!.title}`, 'rejected'], ['Começo do projeto', 'aceitou com edição', 'adjusted'],
    ]));
  });

  it('se ela já acertou o padrão, a troca não se repete; sem nenhuma mudança, só aceitou', async () => {
    const { company } = await setup();
    company.startKickoff(answers); await company.idle();
    const k = company.state.kickoff!, a = accepted(k);
    await company.acceptKickoff({ standards: { ...a.standards, code: 'Vue, sem any.' }, tasks: [], stack: swapped(k) });
    expect(company.state.settings.standards!.code).toBe('Vue, sem any.');

    const same = (await setup()).company;
    same.startKickoff(answers); await same.idle();
    await same.acceptKickoff(accepted(same.state.kickoff!));
    expect(diary(same).filter(([t]) => t !== 'Nova tarefa')).toEqual([['Começo do projeto', 'aceitou', 'accepted']]);
  });

  it('a troca que não cabe no padrão é recusada antes de criar qualquer tarefa', async () => {
    const { company } = await setup();
    company.startKickoff(answers); await company.idle();
    const k = company.state.kickoff!, a = accepted(k), before = company.state.issues.length;
    await expect(company.acceptKickoff({ ...a, standards: { ...a.standards, code: 'x'.repeat(3999) }, stack: swapped(k) })).rejects.toThrow(/Encurte o padrão/);
    expect(company.state.issues).toHaveLength(before);
    expect(company.state.kickoff!.status).toBe('pending');
  });

  it('se o GitHub falha no meio, a troca continua valendo na segunda vez, e o diário não repete', async () => {
    const { company, github } = await setup();
    company.startKickoff(answers); await company.idle();
    const k = company.state.kickoff!, a = accepted(k), create = github.createIssue.bind(github);
    github.createIssue = async () => { throw new Error('GitHub fora do ar'); };
    await expect(company.acceptKickoff({ ...a, stack: swapped(k) })).rejects.toThrow('GitHub fora do ar');
    github.createIssue = create;
    await company.acceptKickoff(accepted(company.state.kickoff!));
    expect(company.state.settings.standards!.code).toContain('Usar Vue, e não React e TypeScript.');
    expect(diary(company).filter(([t]) => t!.startsWith('Tecnologia'))).toHaveLength(1);
  });

  it('pedir para acertar o resto leva a troca no pedido, e a proposta volta com o que mudou', async () => {
    const { company, runner } = await setup();
    company.startKickoff(answers); await company.idle();
    const k = company.state.kickoff!, run = runner.run.bind(runner), prompts: string[] = [];
    runner.run = (async (req: Parameters<typeof run>[0]) => { prompts.push(req.prompt); return run(req); }) as typeof runner.run;
    company.adjustKickoff('Trocar React e TypeScript por Vue, e acertar o resto.', { ...accepted(k), stack: swapped(k) });
    await company.idle();
    expect(prompts[0]).toContain('Tecnologias que ela trocou: React e TypeScript por Vue');
    const next = company.state.kickoff!;
    expect(next).toMatchObject({ status: 'pending', swaps: [{ from: 'React e TypeScript', to: 'Vue', settled: true }] });
    expect(next.redone).toMatchObject({ feedback: 'Trocar React e TypeScript por Vue, e acertar o resto.', changed: { summary: false, architecture: true, stack: [], standards: ['code'] } });
    expect(diary(company)[0]).toEqual(['Começo do projeto', 'pediu ajuste', 'adjusted']);
    expect(diary(company)[1]).toEqual(['Tecnologia: React e TypeScript', 'trocou por Vue', 'different']);
    // O Tech Lead já acertou: o aceite não escreve a troca de novo.
    await company.acceptKickoff(accepted(next));
    expect(company.state.settings.standards!.code).toBe(next.draft!.standards.code);
  });

  it('um ajuste escrito marca as tarefas que mudaram', async () => {
    const { company } = await setup();
    company.startKickoff(answers); await company.idle();
    const a = accepted(company.state.kickoff!);
    company.adjustKickoff('Sem deploy por agora.', a); await company.idle();
    expect(company.state.kickoff!.redone).toMatchObject({ feedback: 'Sem deploy por agora.', changed: { architecture: false, tasks: [a.tasks.at(-1)!.title], standards: [] } });
  });

  it('a API recebe a tecnologia trocada no ajuste e no aceite, e recusa um nome vazio', async () => {
    const { company, bus } = await setup();
    const app = buildApp(company, bus), post = (path: string, payload: object) => app.inject({ method: 'POST', url: `/api/kickoff/${path}`, payload });
    company.startKickoff(answers); await company.idle();
    const k = company.state.kickoff!;
    expect((await post('adjust', { ...accepted(k), stack: swapped(k, ' '), feedback: 'troque' })).statusCode).toBe(400);
    expect((await post('adjust', { ...accepted(k), stack: swapped(k), feedback: 'troque' })).statusCode).toBe(202);
    await company.idle();
    const again = company.state.kickoff!;
    expect(again.draft!.stack[0]!.name).toBe('Vue');
    expect((await post('accept', { ...accepted(again), stack: swapped(again, 'Svelte') })).statusCode).toBe(201);
    expect(company.state.settings.standards!.code).toContain('Usar Svelte, e não Vue.');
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
