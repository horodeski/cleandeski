import { describe, expect, it } from 'vitest';
import { blockers, type PlanDraft } from '@cleandeski/shared';
import { PROMPT } from '../src/agents/prompts';
import { buildApp } from '../src/http/app';
import { buildDoors } from '../src/services/overview';
import { answerAll, setup, toPlan } from './helpers';

type Kit = Awaited<ReturnType<typeof setup>>;
const answers = { about: 'Um sistema de orçamentos com link para o cliente.', picks: {}, stack: '' };
/** O Tech Lead passa a marcar estas dependências nos planos. */
const marks = ({ runner }: Kit, dependsOn: PlanDraft['dependsOn']) => {
  const run = runner.run.bind(runner), prompts: string[] = [];
  runner.run = (async (req: Parameters<typeof run>[0]) => {
    const out = await run(req);
    if (req.role !== 'tl') return out;
    prompts.push(req.prompt);
    return { ...(out as object), dependsOn };
  }) as typeof runner.run;
  return prompts;
};
const close = async ({ github, company }: Kit, n: number) => { github.issues = github.issues.filter(i => i.number !== n); await company.sync(); };
const waits = ({ company }: Kit, n: number) => blockers(company.state, n).map(d => d.issue);

describe('uma tarefa que depende de outra', () => {
  it('as sugestões do começo já nascem ligadas, e a segunda só começa quando a primeira fecha no GitHub', async () => {
    const kit = await setup(), { company } = kit;
    company.startKickoff(answers); await company.idle();
    const { standards, tasks } = company.state.kickoff!.draft!;
    const { created: [a, b, c] } = await company.acceptKickoff({ standards, tasks });
    expect([a, b, c].map(n => waits(kit, n!))).toEqual([[], [a], [b]]);
    expect(() => company.takeToRefine([b!])).toThrow(`A #${b} só começa depois que #${a} terminar.`);
    expect(() => company.takeToRefine([a!, b!])).toThrow(/só começa depois/);
    expect(() => company.setWeek([b!])).toThrow(/só começa depois/);
    expect(company.state.backlog.week).toEqual([]);

    company.takeToRefine([a!]); await company.idle();
    await company.acceptProposal(a!); await company.idle();
    answerAll(company, 'plan', a!); company.approvePlan(a!); await company.idle();
    await company.openPR(a!);
    expect(waits(kit, b!)).toEqual([a]); // com o PR aberto, o código ainda não está no projeto

    await close(kit, a!);
    expect(waits(kit, b!)).toEqual([]);
    company.takeToRefine([b!]); await company.idle();
    expect(company.state.proposals[b!]!.status).toBe('pending');
  });

  it('a tarefa que ficou de fora das sugestões não trava ninguém', async () => {
    const kit = await setup(), { company } = kit;
    company.startKickoff(answers); await company.idle();
    const { standards, tasks } = company.state.kickoff!.draft!;
    const { created } = await company.acceptKickoff({ standards, tasks: tasks.slice(1) });
    expect(created.map(n => waits(kit, n))).toEqual([[], [created[0]], [created[1]]]);
  });

  it('o plano marca a dependência: dá para ler e responder, mas não para aprovar até a outra terminar', async () => {
    const kit = await setup(), { company } = kit;
    const prompts = marks(kit, [{ issue: 22, why: 'usa o envio de anexos' }, { issue: 33, why: 'ela mesma' }, { issue: 999, why: 'não existe' }]);
    await toPlan(company, 33);
    expect(prompts[0]).toContain('- #22 ');
    expect(prompts[0]).not.toMatch(/^- #33 /m);
    expect(company.state.deps[33]).toEqual([{ issue: 22, why: 'usa o envio de anexos' }]);

    expect(buildDoors(company.state)[1]!.count).toBe(1); // ainda há uma pergunta para ela
    answerAll(company, 'plan', 33);
    expect(buildDoors(company.state)[1]).toMatchObject({ count: 0, items: [{ issue: 33 }] });
    await expect(company.approveEditedPlan(33)).rejects.toThrow('A #33 só começa depois que #22 terminar.');
    expect(company.state.plans[33]!.status).toBe('pending');

    await close(kit, 22);
    expect(company.state.deps[33]).toBeUndefined();
    expect(company.state.notices.at(-1)).toMatchObject({ kind: 'plan', issue: 33, text: expect.stringContaining('já pode seguir: #22 terminou') });
    await company.approveEditedPlan(33); await company.idle();
    expect(company.state.runs[33]!.phase).toBe('preview');
  });

  it('a pessoa tira a dependência, fica no diário, e o Tech Lead não a põe de volta', async () => {
    const kit = await setup(), { company, bus } = kit;
    const prompts = marks(kit, [{ issue: 22, why: 'x' }]);
    await toPlan(company, 33);
    const app = buildApp(company, bus), free = (on: number) => app.inject({ method: 'POST', url: '/api/tasks/33/free', payload: { on } });
    expect((await free(22)).statusCode).toBe(200);
    expect((await free(22)).statusCode).toBe(409);
    expect(company.state.decisions[0]).toMatchObject({ issue: 33, title: 'Esperar a #22', choice: 'tirou a dependência' });
    company.requestPlanChanges(33, 'mais curto'); await company.idle();
    expect(prompts.at(-1)).toContain('Ela já disse que não precisa esperar esta');
    expect(waits(kit, 33)).toEqual([]);
  });

  it('duas tarefas nunca esperam uma pela outra', async () => {
    const kit = await setup(), { company, store } = kit;
    store.update(s => { s.deps = { 22: [{ issue: 40 }], 40: [{ issue: 33 }] }; });
    marks(kit, [{ issue: 22, why: 'x' }]);
    await toPlan(company, 33);
    expect(waits(kit, 33)).toEqual([]);
  });

  it('sem a lista no plano novo, vale o que já estava marcado; vazia, limpa', async () => {
    const kit = await setup(), { company, store } = kit;
    await toPlan(company, 33);
    store.update(s => { s.deps = { 33: [{ issue: 22 }] }; });
    company.requestPlanChanges(33, 'mais curto'); await company.idle();
    expect(waits(kit, 33)).toEqual([22]);
    marks(kit, []);
    company.requestPlanChanges(33, 'mais curto'); await company.idle();
    expect(waits(kit, 33)).toEqual([]);
  });

  it('sem outras tarefas abertas, o pedido não fala delas', async () => {
    const { company } = await setup();
    expect(PROMPT.plan(company.state.issues[0]!)).not.toContain('As outras issues abertas');
  });
});
