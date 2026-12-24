import type { BuildDraft, Issue, PlanDraft, ProposalDraft, RankDraft, ReviewDraft } from '@cleandeski/shared';
import type { AgentRequest, AgentRunner } from './runner';

const wait = (ms: number) => new Promise(r => setTimeout(r, ms));

/** Respostas de exemplo, coerentes com a issue. Sem custo, para testar a interface e para os testes. */
export class MockRunner implements AgentRunner {
  readonly kind = 'mock' as const;
  constructor(private delayMs = 600) {}

  async run<T>(req: AgentRequest<T>): Promise<T> {
    const steps = ['Leu a issue', 'Procurou arquivos parecidos', 'Leu o código relacionado'];
    for (const s of steps) { req.onProgress?.(s); await wait(this.delayMs / steps.length); }
    const out = this.answer(req);
    return req.schema.parse(out);
  }

  private answer(req: AgentRequest<unknown>): unknown {
    const c = req.context;
    const issue = c.issue as Issue | undefined;
    const t = issue?.title ?? 'a issue';
    switch (req.role) {
      case 'po': return {
        title: t.replace(/^melhorar\s+/i, '').replace(/^./, s => s.toUpperCase()),
        observation: `A issue diz pouco sobre o que é “pronto”. Li o código perto de “${t.split(' ').slice(-1)[0]}” para entender o comportamento de hoje.`,
        problem: `Deixar claro o que muda para quem usa: ${t.toLowerCase()}.`,
        criteria: ['O comportamento novo funciona no caso comum', 'Um caso de erro mostra uma mensagem clara', 'Tem teste cobrindo o caso principal'],
        files: ['frontend/src/features/…', 'backend/src/modules/…'],
        size: (issue?.body.length ?? 0) > 80 ? 'M' : 'P',
        goal: /test|e2e|playwright/i.test(t) ? 'Praticar testes E2E' : /campo|form|hora|acess/i.test(t) ? 'Acessibilidade' : null,
        questions: [{ id: 'q1', text: 'Entra já nesta versão ou fica para depois?', options: ['Agora', 'Depois'], recommended: 0 }],
      } satisfies ProposalDraft;
      case 'sm': {
        const issues = (c.issues as Issue[]) ?? [];
        const week = (c.week as number[]) ?? [];
        const goals = ((c.goals as string[]) ?? []).join(' ').toLowerCase();
        const score = (i: Issue) => (week.includes(i.number) ? 0 : 10) + (i.labels.includes('bug') ? 0 : 3) + (/e2e|test/i.test(i.title) && goals.includes('e2e') ? -2 : 0);
        const order = [...issues].sort((a, b) => score(a) - score(b) || a.number - b.number);
        const up = order.find(i => /e2e|test/i.test(i.title));
        return {
          order: order.map(i => ({ issue: i.number, reason: week.includes(i.number) ? 'já na Mesa' : i.labels.includes('bug') ? 'bug: atrapalha o uso' : 'melhoria', goal: up?.number === i.number ? 'Praticar testes E2E' : null })),
          highlight: up ? { issue: up.number, reason: 'Treina testes E2E, uma das suas metas, e protege as próximas mudanças no board.' } : null,
          weekNote: `Cabem ${c.capacity ?? 4} issues. As maiores ficam para a próxima semana.`,
        } satisfies RankDraft;
      }
      case 'tl': return {
        summary: `Seguir o padrão dos módulos que já existem para ${t.toLowerCase()}.`,
        steps: [
          { title: 'Modelo e dados', detail: 'O que muda no banco ou nos tipos' },
          { title: 'API', detail: 'Rotas e service, com testes' },
          { title: 'Estado no front', detail: 'Store e chamadas' },
          { title: 'Tela', detail: 'Componente e testes' },
        ],
        questions: [{ id: 't1', text: 'Criar um componente novo ou estender o que existe?', options: ['Estender', 'Criar novo'], recommended: 0 }],
        filesRead: 12,
      } satisfies PlanDraft;
      case 'dv': return { summary: `Implementei os passos do plano da #${issue?.number}.`, filesChanged: ['frontend/src/features/x.tsx', 'backend/src/modules/x.ts'], testsRun: 'npm test · 23 passaram' } satisfies BuildDraft;
      case 'qa': {
        const given = (c.criteria as string[] | undefined) ?? [];
        const criteria = given.length ? given : ['O caso principal funciona', 'O erro mostra mensagem clara'];
        return { summary: 'Os testes passam. Duas sugestões pequenas.', suggestions: [{ text: 'Extrair a lógica repetida para um hook', severity: 'baixa' }, { text: 'Validar a entrada também no servidor', severity: 'media' }], checklist: criteria } satisfies ReviewDraft;
      }
    }
  }
}
