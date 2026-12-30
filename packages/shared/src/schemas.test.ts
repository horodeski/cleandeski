import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { PlanDraft, ProposalDraft, ROLE_INFO } from './schemas';

describe('schemas', () => {
  it('aceita uma proposta completa do PO', () => {
    const ok = ProposalDraft.safeParse({
      title: 'Campo de hora que só aceita horário válido',
      observation: 'O campo é texto livre.',
      problem: 'Hoje aceita 25:99.',
      criteria: ['Só aceita 00:00 a 23:59'],
      files: ['src/ActivityForm.tsx'],
      size: 'P',
      goal: 'acessibilidade',
      questions: [{ id: 'q1', text: 'Formato de 24 h?', options: ['Sim', 'Seguir o sistema'], recommended: 0 }],
    });
    expect(ok.success).toBe(true);
  });

  it('recusa proposta sem critério de aceite', () => {
    const bad = ProposalDraft.safeParse({ title: 'x', observation: '', problem: '', criteria: [], files: [], size: 'P', goal: null, questions: [] });
    expect(bad.success).toBe(false);
  });

  it('gera JSON Schema para mandar ao Claude', () => {
    const schema = z.toJSONSchema(PlanDraft) as { type: string; properties: Record<string, unknown> };
    expect(schema.type).toBe('object');
    expect(Object.keys(schema.properties)).toEqual(['summary', 'steps', 'questions', 'outOfScope', 'filesRead', 'docs', 'decision']);
  });

  it('cada papel tem a sua porta, e o Dev e o QA dividem a Construção', () => {
    expect([ROLE_INFO.po, ROLE_INFO.tl, ROLE_INFO.dv, ROLE_INFO.qa].map(r => r.doors)).toEqual([[1], [2], [3], [3]]);
  });
});
