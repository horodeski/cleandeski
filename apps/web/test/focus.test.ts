import { describe, expect, it } from 'vitest';
import { START, at, clock, toggled } from '../src/lib/focus';

const MIN = 60_000;
describe('foco', () => {
  it('pausar guarda quanto falta', () => {
    const paused = toggled(toggled(START, 0), 5 * MIN);
    expect(clock(paused.left)).toBe('20:00');
    expect(at(paused, 99 * MIN).left).toBe(20 * MIN);
  });
  it('passa sozinho para a pausa e para o próximo ciclo', () => {
    const f = toggled(START, 0);
    expect(at(f, 26 * MIN)).toMatchObject({ phase: 'break', cycle: 1, left: 4 * MIN });
    expect(at(f, 31 * MIN)).toMatchObject({ phase: 'focus', cycle: 2, left: 24 * MIN });
  });
  it('para depois do último ciclo', () => {
    expect(at(toggled(START, 0), 115 * MIN)).toEqual(START);
  });
});
