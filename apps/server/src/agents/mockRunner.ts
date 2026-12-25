import type { BuildDraft, Issue, PlanDraft, ProposalDraft, RankDraft, ReviewDraft, Size } from '@cleandeski/shared';
import type { AgentRequest, AgentRunner, Spent } from './runner';

const wait = (ms: number) => new Promise(r => setTimeout(r, ms));

/** Consumo de exemplo: nada é gasto de verdade. */
const EXAMPLE_SPENT: Record<AgentRequest<unknown>['role'], Spent> = {
  po: { costUsd: 0.12, inputTokens: 90_000, outputTokens: 1_800 },
  tl: { costUsd: 0.25, inputTokens: 210_000, outputTokens: 3_200 },
  dv: { costUsd: 0.6, inputTokens: 900_000, outputTokens: 14_000 },
  qa: { costUsd: 0.2, inputTokens: 160_000, outputTokens: 2_500 },
};

const ORDER_SPENT: Spent = { costUsd: 0.03, inputTokens: 30_000, outputTokens: 900 };
/** O PO recebe a lista de issues para ordenar, ou uma só para refinar. */
const isOrder = (req: AgentRequest<unknown>) => req.role === 'po' && Array.isArray(req.context.issues);

/** Respostas de exemplo, coerentes com a issue. Sem custo, para testar a interface e para os testes. */
export class MockRunner implements AgentRunner {
  readonly kind = 'mock' as const;
  constructor(private delayMs = 600) {}

  async run<T>(req: AgentRequest<T>): Promise<T> {
    const steps = ['Leu a issue', 'Procurou arquivos parecidos', 'Leu o código relacionado'];
    for (const s of steps) { req.onProgress?.(s); await wait(this.delayMs / steps.length); }
    req.onUsage?.(isOrder(req) ? ORDER_SPENT : EXAMPLE_SPENT[req.role]);
    const out = this.answer(req);
    return req.schema.parse(out);
  }

  private order(c: Record<string, unknown>) {
    const issues = (c.issues as Array<Issue & { size?: Size }>) ?? [];
    const week = (c.week as number[]) ?? [];
    const goals = ((c.goals as string[]) ?? []).join(' ').toLowerCase();
    const score = (i: Issue) => (week.includes(i.number) ? 0 : 10) + (i.labels.includes('bug') ? 0 : 3) + (/e2e|test/i.test(i.title) && goals.includes('e2e') ? -2 : 0);
    const order = [...issues].sort((a, b) => score(a) - score(b) || a.number - b.number);
    const up = order.find(i => /e2e|test/i.test(i.title));
    return {
      order: order.map(i => ({ issue: i.number, reason: week.includes(i.number) ? 'já na Mesa' : i.labels.includes('bug') ? 'bug: atrapalha o uso' : 'melhoria', goal: up?.number === i.number ? 'Praticar testes E2E' : null, size: i.size ?? (i.labels.includes('bug') ? 'P' : 'M') })),
      highlight: up ? { issue: up.number, reason: 'Treina testes E2E, uma das suas metas, e protege as próximas mudanças no board.' } : null,
      weekNote: `Cabem ${c.capacity ?? 4} issues. As maiores ficam para depois.`,
    } satisfies RankDraft;
  }

  private answer(req: AgentRequest<unknown>): unknown {
    const c = req.context;
    const issue = c.issue as Issue | undefined;
    const t = issue?.title ?? 'a issue';
    if (isOrder(req)) return this.order(c);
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
      case 'qa': return { summary: 'Os testes passam. Duas sugestões pequenas.', suggestions: [{ text: 'Extrair a lógica repetida para um hook', severity: 'baixa' }, { text: 'Validar a entrada também no servidor', severity: 'media' }] } satisfies ReviewDraft;
    }
  }
}
