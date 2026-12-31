import { describe, expect, it } from 'vitest';
import type { FileChange, Step } from '@cleandeski/shared';
import { codeSize, redosOf, timeOf } from '../src/services/delivery';
import { answerAll, setup, toPlan } from './helpers';

const step = (min: number, phase: Step['phase'], status: Step['status']): Step => ({ at: new Date(min * 60_000).toISOString(), phase, status });
const MIN = 60_000;

describe('entregas', () => {
  it('separa o tempo dos agentes do tempo esperando a pessoa, e não conta o que ficou parado', () => {
    const trail = [step(0, 'plan', 'working'), step(5, 'plan', 'waiting'), step(20, 'build', 'working'), step(22, 'build', 'error'), step(90, 'build', 'working'), step(100, 'preview', 'waiting')];
    expect(timeOf(trail, new Date(103 * MIN).toISOString())).toEqual({ agentsMs: 17 * MIN, waitingMs: 18 * MIN });
    expect(redosOf(trail)).toBe(0); // aprovar e repetir por erro não são ajustes
    expect(redosOf([...trail, step(103, 'build', 'working'), step(110, 'preview', 'waiting')])).toBe(1);
  });

  it('não conta as linhas do package-lock', () => {
    const f = (path: string, additions: number) => ({ path, additions, deletions: 1 }) as FileChange;
    expect(codeSize({ files: [f('src/a.ts', 10), f('apps/web/package-lock.json', 9000)], uncommitted: false })).toEqual({ files: 1, additions: 10, deletions: 1 });
  });

  it('ao abrir o PR, a tarefa vira uma entrega com custo, ajustes e código', async () => {
    const { company } = await setup();
    await toPlan(company, 33);
    company.requestPlanChanges(33, 'mais simples'); await company.idle();
    answerAll(company, 'plan', 33); company.approvePlan(33); await company.idle();
    company.sendAdjustments(33, 'falta o som'); await company.idle();
    expect(company.state.deliveries).toEqual([]);
    const url = await company.openPR(33);
    const [d] = company.state.deliveries;
    expect(d).toMatchObject({ issue: 33, repo: 'horodeski/workspace', prUrl: url, redos: 2, time: { agentsMs: expect.any(Number) } });
    expect(d!.costUsd).toBeCloseTo(company.state.usage.reduce((a, u) => a + u.costUsd, 0));
    expect(d!.code!.additions).toBeGreaterThan(0);
    expect(company.state.trail[33]).toBeUndefined();
  });

  it('uma tarefa que já estava no meio do caminho fica sem tempo, em vez de um número errado', async () => {
    const { company, store, git } = await setup();
    await toPlan(company, 33);
    store.update(s => { s.trail = {}; });
    answerAll(company, 'plan', 33); company.approvePlan(33); await company.idle();
    git.changes = async () => { throw new Error('git caiu'); };
    await company.openPR(33);
    expect(company.state.deliveries[0]).toMatchObject({ issue: 33 });
    expect(company.state.deliveries[0]).not.toHaveProperty('time');
    expect(company.state.deliveries[0]!.code).toBeUndefined();
  });

  it('se o servidor cai, o tempo do agente para na última notícia dele', async () => {
    const { company, store } = await setup();
    store.update(s => {
      s.runs[21] = { issue: 21, phase: 'refine', status: 'working', role: 'po', note: '', log: [], updatedAt: '2026-01-01T10:05:00.000Z' };
      s.trail[21] = [{ at: '2026-01-01T10:00:00.000Z', phase: 'refine', status: 'working' }];
    });
    company.recover();
    expect(company.state.trail[21]!.at(-1)).toMatchObject({ status: 'error', at: '2026-01-01T10:05:00.000Z' });
  });
});
