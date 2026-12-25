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
    a.update(s => { s.settings.capacity = 6; });
    expect(JSON.parse(readFileSync(file, 'utf8')).settings.capacity).toBe(6);
    const b = new StateStore(file, initialState('r', '/p'));
    expect(b.get().settings.capacity).toBe(6);
  });
  it('abre um estado salvo antes de existir a contagem de consumo', () => {
    const file = join(mkdtempSync(join(tmpdir(), 'cleandeski-')), 'state.json');
    const { usage: _, ...old } = initialState('antigo', '/p');
    writeFileSync(file, JSON.stringify(old));
    const s = new StateStore(file, initialState('novo', '/p')).get();
    expect(s.settings.repo).toBe('antigo');
    expect(s.usage).toEqual([]);
  });
  it('update não muda o estado antigo por referência', () => {
    const s = new StateStore(null, initialState('r', '/p'));
    const before = s.get();
    s.update(d => { d.settings.goals.push('x'); });
    expect(before.settings.goals).not.toContain('x');
  });
});
