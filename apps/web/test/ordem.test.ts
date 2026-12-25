import { describe, expect, it } from 'vitest';
import { movedByYou } from '../src/lib/ordem';

describe('o que a pessoa mudou na ordem do PO', () => {
  it('ao subir uma issue, só ela conta; as que desceram um lugar, não', () => {
    expect([...movedByYou([1, 2, 3, 4], [4, 1, 2, 3])]).toEqual([[4, 4]]);
  });
  it('ordem igual não tem mudança, mesmo com issue nova no fim ou uma já fechada', () => {
    expect(movedByYou([1, 2, 3], [1, 3, 9]).size).toBe(0);
    expect(movedByYou([], [1, 2]).size).toBe(0);
  });
});
