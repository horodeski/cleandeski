import { describe, expect, it } from 'vitest';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { StateStore } from '../src/store/stateStore';
import { initialState } from '../src/store/initialState';

describe('StateStore', () => {
  it('grava e lê de volta o estado', () => {
    const file = join(mkdtempSync(join(tmpdir(), 'cleandeski-')), 'state.json');
    const a = new StateStore(file, initialState('r', '/p'));
    a.update(s => { s.settings.prefs.limitUsd = 6; });
    expect(JSON.parse(readFileSync(file, 'utf8')).settings.prefs.limitUsd).toBe(6);
    const b = new StateStore(file, initialState('r', '/p'));
    expect(b.get().settings.prefs.limitUsd).toBe(6);
  });
  it('abre um estado salvo antes de existir a contagem de consumo', () => {
    const file = join(mkdtempSync(join(tmpdir(), 'cleandeski-')), 'state.json');
    const { usage: _, ...old } = initialState('antigo', '/p');
    writeFileSync(file, JSON.stringify(old));
    const s = new StateStore(file, initialState('novo', '/p')).get();
    expect(s.settings.repo).toBe('antigo');
    expect(s.usage).toEqual([]);
  });
  it('abre um estado salvo antes de existirem as preferências e os avisos', () => {
    const file = join(mkdtempSync(join(tmpdir(), 'cleandeski-')), 'state.json');
    const { notices: _, clockAt: __, ...old } = initialState('antigo', '/p');
    const { prefs: ___, ...settings } = old.settings;
    writeFileSync(file, JSON.stringify({ ...old, settings }));
    const s = new StateStore(file, initialState('novo', '/p')).get();
    expect(s.settings.repo).toBe('antigo');
    expect(s.settings.prefs.limitUsd).toBe(5);
    expect(s.notices).toEqual([]);
  });
  it('um diário antigo continua na porta certa depois da troca, e a troca só acontece uma vez', () => {
    const file = join(mkdtempSync(join(tmpdir(), 'cleandeski-')), 'state.json');
    const { version: _, ...old } = initialState('r', '/p');
    const d = (id: string, door: number | null) => ({ id, at: '', issue: 1, door, title: '', choice: '', outcome: 'accepted' });
    writeFileSync(file, JSON.stringify({ ...old, decisions: [d('refinar', 1), d('priorizar', 2), d('plano', 3), d('x', null)] }));
    const a = new StateStore(file, initialState('r', '/p'));
    expect(a.get().decisions.map(x => x.door)).toEqual([1, 1, 2, null]);
    a.update(() => {});
    expect(new StateStore(file, initialState('r', '/p')).get().decisions.map(x => x.door)).toEqual([1, 1, 2, null]);
  });
  it('um estado com o papel que ordenava o backlog abre inteiro, e o gasto dele fica com o PO', () => {
    const file = join(mkdtempSync(join(tmpdir(), 'cleandeski-')), 'state.json');
    const old = initialState('antigo', '/p');
    const use = (id: string, role: string) => ({ id, at: '', issue: null, role, costUsd: 1, inputTokens: 1, outputTokens: 1 });
    writeFileSync(file, JSON.stringify({ ...old, version: 2, settings: { ...old.settings, roles: { ...old.settings.roles, sm: { enabled: true, model: 'fast' } } }, usage: [use('a', 'sm'), use('b', 'dv')] }));
    const s = new StateStore(file, initialState('novo', '/p')).get();
    expect(s.settings.repo).toBe('antigo');
    expect(Object.keys(s.settings.roles)).toEqual(['po', 'tl', 'dv', 'qa']);
    expect(s.usage.map(u => u.role)).toEqual(['po', 'dv']);
    expect(s.version).toBe(4);
  });
  it('do estado com 4 portas para o de 3: priorizar e refinar viram o Backlog', () => {
    const file = join(mkdtempSync(join(tmpdir(), 'cleandeski-')), 'state.json');
    const d = (door: number) => ({ id: `${door}`, at: '', issue: 1, door, title: '', choice: '', outcome: 'accepted' });
    writeFileSync(file, JSON.stringify({ ...initialState('r', '/p'), version: 3, decisions: [d(1), d(2), d(3), d(4)] }));
    expect(new StateStore(file, initialState('r', '/p')).get().decisions.map(x => x.door)).toEqual([1, 1, 2, 3]);
  });
  it('um estado de quando o PO ordenava o backlog abre inteiro, sem a ordem sugerida', () => {
    const file = join(mkdtempSync(join(tmpdir(), 'cleandeski-')), 'state.json');
    const old = initialState('antigo', '/p');
    const suggestion = { order: [2, 1], highlight: null, weekNote: '', status: 'pending' };
    writeFileSync(file, JSON.stringify({ ...old, backlog: { order: [1, 2], reasons: { 1: 'bug' }, goals: {}, sizes: { 1: 'M' }, ordering: 'idle', suggestion, week: [1] } }));
    const s = new StateStore(file, initialState('novo', '/p')).get();
    expect(s.settings.repo).toBe('antigo');
    expect(s.backlog).toEqual({ order: [1, 2], sizes: { 1: 'M' }, week: [1] });
  });
  it('um estado de quando havia limite de tarefas e metas abre inteiro, sem os dois', () => {
    const file = join(mkdtempSync(join(tmpdir(), 'cleandeski-')), 'state.json');
    const old = initialState('antigo', '/p');
    writeFileSync(file, JSON.stringify({ ...old, settings: { ...old.settings, goals: ['Acessibilidade'], capacity: 4 } }));
    expect(new StateStore(file, initialState('novo', '/p')).get().settings).toEqual(old.settings);
  });
  it('update não muda o estado antigo por referência', () => {
    const s = new StateStore(null, initialState('r', '/p'));
    const before = s.get();
    s.update(d => { d.backlog.week.push(1); });
    expect(before.backlog.week).not.toContain(1);
  });
});
