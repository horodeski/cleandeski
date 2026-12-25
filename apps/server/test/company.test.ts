import { describe, expect, it } from 'vitest';
import { answerAll, setup } from './helpers';
import { buildDoors } from '../src/services/overview';
import { PROMPT } from '../src/agents/prompts';
import { isShallow, proposalMarkdown } from '../src/services/company';

describe('porta 1 · refinar', () => {
  it('refina as issues rasas até o limite semanal e põe na porta 1', async () => {
    const { company } = await setup();
    const started = company.refine();
    expect(started).toHaveLength(3);
    await company.idle();
    const door = buildDoors(company.state)[0]!;
    expect(door.count).toBe(3);
    expect(door.items[0]!.sub).toMatch(/proposta pronta/);
  });

  it('aceitar atualiza a issue no GitHub e registra as decisões', async () => {
    const { company, github } = await setup();
    company.refine(40); await company.idle();
    answerAll(company, 'proposal', 40);
    await company.acceptProposal(40);
    expect(github.updates[0]!.n).toBe(40);
    expect(github.updates[0]!.body).toContain('### Pronto quando');
    expect(company.state.proposals[40]!.status).toBe('accepted');
    expect(company.state.decisions.map(d => d.outcome)).toEqual(['accepted', 'followed']);
  });

  it('marca como “diferente” quando você foge da recomendação', async () => {
    const { company } = await setup();
    company.refine(40); await company.idle();
    const q = company.state.proposals[40]!.questions[0]!;
    company.answerProposal(40, q.id, q.options[1]!);
    await company.acceptProposal(40);
    expect(company.state.decisions.find(d => d.title === q.text)!.outcome).toBe('different');
  });

  it('não aceita duas vezes', async () => {
    const { company } = await setup();
    company.refine(40); await company.idle();
    await company.acceptProposal(40);
    await expect(company.acceptProposal(40)).rejects.toThrow(/não está esperando/);
  });
});

describe('opção que vira uma issue separada', () => {
  it('vai para o GitHub, o backlog e o diário, e não pode mais ser escolhida', async () => {
    const { company, github } = await setup();
    company.refine(40); await company.idle();
    const q = company.state.proposals[40]!.questions[0]!;
    const option = q.options[0]!;
    company.answerProposal(40, q.id, option);
    const created = await company.createFollowUp(1, 40, q.id, option, 'Implementar testes E2E');
    expect(github.issues.at(-1)).toMatchObject({ number: created.number, title: 'Implementar testes E2E', body: expect.stringContaining('#40') });
    expect(company.state.backlog.order.at(-1)).toBe(created.number);
    expect(isShallow(created)).toBe(true);
    expect(company.state.proposals[40]!.answers[q.id]).toBeUndefined();
    expect(company.state.decisions[0]).toMatchObject({ issue: 40, door: 1, outcome: 'adjusted' });
    expect(() => company.answerProposal(40, q.id, option)).toThrow(/já virou/);
    await expect(company.createFollowUp(1, 40, q.id, option, 'De novo')).rejects.toThrow(/já virou/);
    company.answerProposal(40, q.id, q.options[1]!);
    await company.acceptProposal(40);
    expect(github.updates.at(-1)!.body).toContain(`ficou para a #${created.number}`);
    expect(PROMPT.plan(company.state.issues[0]!, company.state.proposals[40])).toContain(`ficou para a #${created.number}`);
  });

  it('com todas as opções em issues, a pergunta não trava a aprovação do plano', async () => {
    const { company } = await setup();
    company.setWeek([21]); await company.idle();
    const plan = company.state.plans[21]!;
    expect(plan.questions.length).toBeGreaterThan(0);
    for (const q of plan.questions) for (const o of q.options) await company.createFollowUp(3, 21, q.id, o, `Fazer ${o}`);
    company.approvePlan(21); await company.idle();
    expect(company.state.plans[21]!.status).toBe('approved');
  });

  it('sem token, explica o que falta', async () => {
    const { company, github } = await setup();
    company.refine(40); await company.idle();
    github.canWrite = false;
    const q = company.state.proposals[40]!.questions[0]!;
    await expect(company.createFollowUp(1, 40, q.id, q.options[0]!, 'Testes')).rejects.toThrow(/GITHUB_TOKEN/);
  });
});

describe('porta 2 · priorizar', () => {
  it('a sugestão do Scrum sobe a issue da sua meta e mostra de onde para onde', async () => {
    const { company } = await setup();
    company.prioritize(); await company.idle();
    const sug = company.state.backlog.suggestion!;
    expect(sug.highlight!.issue).toBe(23);
    expect(sug.highlight!.to).toBeLessThan(sug.highlight!.from);
    expect(buildDoors(company.state)[1]!.count).toBe(1);
  });

  it('aceitar troca a ordem; recusar mantém', async () => {
    const a = await setup();
    a.company.prioritize(); await a.company.idle();
    a.company.decideSuggestion(true);
    expect(a.company.state.backlog.order).toEqual(a.company.state.backlog.suggestion!.order);
    const b = await setup();
    const before = [...b.company.state.backlog.order];
    b.company.prioritize(); await b.company.idle();
    b.company.decideSuggestion(false, 'prefiro bugs primeiro');
    expect(b.company.state.backlog.order).toEqual(before);
    expect(b.company.state.decisions[0]!.reason).toBe('prefiro bugs primeiro');
  });

  it('mexer na ordem sugerida vale como resposta ao Scrum', async () => {
    const { company } = await setup();
    company.prioritize(); await company.idle();
    const mine = [...company.state.backlog.suggestion!.order].reverse();
    company.reorder(mine);
    expect(company.state.backlog.order).toEqual(mine);
    expect(buildDoors(company.state)[1]!.count).toBe(0);
    expect(company.state.decisions[0]).toMatchObject({ door: 2, outcome: 'adjusted', choice: 'ajustou a ordem do Scrum' });
  });

  it('reordenar à mão registra o que você moveu', async () => {
    const { company } = await setup();
    const o = [...company.state.backlog.order];
    const moved = [o[3]!, ...o.filter((_, i) => i !== 3)];
    company.reorder(moved);
    expect(company.state.decisions[0]!.title).toBe(`Você moveu a #${o[3]}`);
  });

  it('a semana respeita as vagas', async () => {
    const { company } = await setup();
    expect(() => company.setWeek([33, 22, 40, 26, 32])).toThrow(/4 vagas/);
  });
});

describe('portas 3 e 4 · do plano ao PR', () => {
  it('fluxo completo: semana → plano → Dev → QA → checklist → PR', async () => {
    const { company, git, github } = await setup();
    company.setWeek([33]); await company.idle();
    expect(buildDoors(company.state)[2]!.count).toBe(1);
    expect(() => company.approvePlan(33)).toThrow(/Falta responder/);
    answerAll(company, 'plan', 33);
    company.approvePlan(33); await company.idle();
    expect(git.branches[0]).toBe('cleandeski/33-pomodoro-timer-integrado');
    const run = company.state.runs[33]!;
    expect(run.phase).toBe('preview');
    expect(run.log.some(l => l.role === 'dv')).toBe(true);
    const doors = buildDoors(company.state);
    expect(doors[3]!.count).toBe(1);
    const r = company.state.reviews[33]!;
    await expect(company.openPR(33)).rejects.toThrow(/checklist/);
    for (const c of r.checklist) company.setCheck(33, c.id, 'pass');
    const url = await company.openPR(33);
    expect(url).toMatch(/pull/);
    expect(git.pushed).toEqual(['cleandeski/33-pomodoro-timer-integrado']);
    expect(github.prs[0]!.title).toContain('#33');
    expect(company.state.runs[33]!.phase).toBe('done');
    expect(company.state.backlog.week).not.toContain(33);
  });

  it('depois de aprovar, a resposta do plano não muda mais', async () => {
    const { company } = await setup();
    company.setWeek([33]); await company.idle();
    answerAll(company, 'plan', 33);
    const q = company.state.plans[33]!.questions[0]!;
    const chosen = company.state.plans[33]!.answers[q.id];
    company.approvePlan(33);
    expect(() => company.answerPlan(33, q.id, q.options.find(o => o !== chosen)!)).toThrow(/não está esperando/);
    expect(company.state.plans[33]!.answers[q.id]).toBe(chosen);
    await company.idle();
  });

  it('item que não passou volta para o Dev com o seu comentário', async () => {
    const { company } = await setup();
    company.setWeek([22]); await company.idle();
    answerAll(company, 'plan', 22); company.approvePlan(22); await company.idle();
    const c = company.state.reviews[22]!.checklist[0]!;
    company.setCheck(22, c.id, 'fail', 'voltou 2 min atrasado');
    company.sendAdjustments(22);
    expect(company.state.runs[22]!.phase).toBe('build');
    await company.idle();
    expect(company.state.runs[22]!.phase).toBe('preview');
    expect(company.state.decisions.some(d => d.reason === 'voltou 2 min atrasado')).toBe(true);
  });

  it('pedir ajuste no plano manda o Tech Lead replanejar com o seu comentário', async () => {
    const { company } = await setup();
    company.setWeek([26]); await company.idle();
    company.requestPlanChanges(26, 'use o store que já existe');
    expect(company.state.plans[26]!.feedback).toBe('use o store que já existe');
    await company.idle();
    expect(company.state.plans[26]!.status).toBe('pending');
  });

  it('um erro do agente aparece no run, sem derrubar o servidor', async () => {
    const { company, git } = await setup();
    git.prepare = async () => { throw new Error('Não consegui instalar as dependências.'); };
    company.setWeek([21]); await company.idle();
    answerAll(company, 'plan', 21); company.approvePlan(21); await company.idle();
    expect(company.state.runs[21]!.status).toBe('error');
    expect(company.state.runs[21]!.note).toMatch(/instalar as dependências/);
  });
});

describe('quando um agente para com erro', () => {
  it('a proposta sai de “refinando”, e tentar de novo resolve', async () => {
    const { company, runner } = await setup();
    const run = runner.run.bind(runner);
    runner.run = async () => { throw new Error('caiu'); };
    company.refine(40); await company.idle();
    expect(company.state.proposals[40]).toMatchObject({ status: 'error', error: 'caiu' });
    runner.run = run;
    company.retry(40); await company.idle();
    expect(company.state.proposals[40]!.status).toBe('pending');
    expect(() => company.retry(40)).toThrow(/não parou com erro/);
  });

  it('ao reiniciar, o que ficou pela metade vira erro', async () => {
    const { company, runner } = await setup();
    runner.run = () => new Promise(() => {});
    company.setWeek([21]);
    company.recover();
    expect(company.state.plans[21]!.status).toBe('error');
    expect(company.state.runs[21]).toMatchObject({ status: 'error', note: expect.stringMatching(/reiniciado/) });
  });
});

describe('utilitários', () => {
  it('issue rasa = pouca descrição e sem critério', () => {
    expect(isShallow({ number: 1, title: 'x', body: '', labels: [], state: 'open', url: '', createdAt: '' })).toBe(true);
    expect(isShallow({ number: 1, title: 'x', body: 'Critérios de aceite: ...', labels: [], state: 'open', url: '', createdAt: '' })).toBe(false);
  });
  it('o markdown da issue refinada guarda a descrição original', () => {
    const md = proposalMarkdown({ number: 1, title: 'x', body: 'texto antigo', labels: [], state: 'open', url: '', createdAt: '' }, { problem: 'P', criteria: ['a'], files: ['f.ts'], size: 'P', goal: null, answers: {}, questions: [] });
    expect(md).toContain('- [ ] a');
    expect(md).toContain('<summary>Descrição original</summary>');
  });
});

describe('uma pasta por issue', () => {
  it('duas issues aprovadas juntas andam ao mesmo tempo, cada uma na sua pasta', async () => {
    const { company, runner } = await setup();
    company.setWeek([33, 22]); await company.idle();
    answerAll(company, 'plan', 33); answerAll(company, 'plan', 22);
    const original = runner.run.bind(runner);
    const dirs = new Set<string>();
    let now = 0, most = 0;
    runner.run = async req => {
      if (req.role === 'dv') { dirs.add(req.cwd!); most = Math.max(most, ++now); await new Promise(r => setTimeout(r, 20)); now--; }
      return original(req);
    };
    company.approvePlan(33); company.approvePlan(22);
    await company.idle();
    expect(most).toBe(2);
    expect(dirs.size).toBe(2);
    expect(company.state.runs[33]!.phase).toBe('preview');
    expect(company.state.runs[22]!.phase).toBe('preview');
  });
  it('o Tech Lead, o Dev e o QA trabalham na mesma pasta, e só o Dev precisa das dependências', async () => {
    const { company, git, runner } = await setup();
    const seen: Array<[string, string | undefined]> = [];
    const original = runner.run.bind(runner);
    runner.run = async req => { seen.push([req.role, req.cwd]); return original(req); };
    company.setWeek([33]); await company.idle();
    expect(git.prepared).toEqual([]);
    answerAll(company, 'plan', 33); company.approvePlan(33); await company.idle();
    const dir = company.state.runs[33]!.worktree;
    expect(seen).toEqual([['tl', dir], ['dv', dir], ['qa', dir]]);
    expect(git.prepared).toEqual([dir]);
  });
  it('avisa uma vez que o que está sem commit no clone não entra', async () => {
    const { company, git } = await setup();
    git.cloneDirty = true;
    company.setWeek([33]); await company.idle();
    answerAll(company, 'plan', 33); company.approvePlan(33); await company.idle();
    expect(company.state.runs[33]!.log.filter(l => /sem commit/.test(l.text))).toHaveLength(1);
  });
  it('com o PR aberto, a pasta sai', async () => {
    const { company, git } = await setup();
    company.setWeek([33]); await company.idle();
    answerAll(company, 'plan', 33); company.approvePlan(33); await company.idle();
    for (const c of company.state.reviews[33]!.checklist) company.setCheck(33, c.id, 'pass');
    await company.openPR(33);
    expect(git.closed).toEqual([company.state.runs[33]!.branch]);
    expect(company.state.runs[33]!.worktree).toBeUndefined();
  });
});

describe('consumo', () => {
  it('cada trabalho conta na sua issue, com o papel que gastou', async () => {
    const { company } = await setup();
    company.setWeek([33]); await company.idle();
    answerAll(company, 'plan', 33); company.approvePlan(33); await company.idle();
    company.refine(40); await company.idle();
    expect(company.state.usage.map(u => [u.issue, u.role])).toEqual([[33, 'tl'], [33, 'dv'], [33, 'qa'], [40, 'po']]);
    expect(company.state.usage[0]!.costUsd).toBeGreaterThan(0);
  });
  it('a ordem do Scrum é do backlog, e não de uma issue', async () => {
    const { company } = await setup();
    company.prioritize(); await company.idle();
    expect(company.state.usage).toMatchObject([{ issue: null, role: 'sm' }]);
  });
  it('um trabalho que para com erro também conta', async () => {
    const { company, runner } = await setup();
    runner.run = async req => { req.onUsage?.({ costUsd: 0.5, inputTokens: 10, outputTokens: 1 }); throw new Error('caiu'); };
    company.refine(40); await company.idle();
    expect(company.state.runs[40]!.status).toBe('error');
    expect(company.state.usage).toMatchObject([{ issue: 40, costUsd: 0.5 }]);
  });
});
