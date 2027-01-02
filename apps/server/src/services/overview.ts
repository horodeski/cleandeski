import { isResolved, planLocked, type Door, type Overview, type State } from '@cleandeski/shared';

const title = (s: State, n: number) => s.issues.find(i => i.number === n)?.title ?? `#${n}`;
const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** As 3 portas: tudo que espera você, agrupado pelo tipo de decisão. */
export function buildDoors(s: State): Door[] {
  const proposals = Object.values(s.proposals).filter(p => p.status === 'pending');
  // O que espera outra tarefa continua na porta, no fim, mas não conta: não há o que a pessoa decidir.
  const all = Object.values(s.plans).filter(p => p.status === 'pending'), plans = all.filter(p => !planLocked(s, p.issue));
  const locked = all.filter(p => planLocked(s, p.issue));
  const reviews = Object.values(s.reviews).filter(r => !r.prUrl && s.runs[r.issue]?.phase === 'preview');
  return [
    { n: 1, title: proposals.length === 1 ? 'decisão com o PO' : 'decisões com o PO', role: 'po', count: proposals.length,
      items: proposals.map(p => ({ issue: p.issue, title: title(s, p.issue), sub: `proposta pronta · ${count(p.questions.length, 'pergunta', 'perguntas')}` })) },
    { n: 2, title: plans.length > 1 ? 'planos para aprovar' : 'plano para aprovar', role: 'tl', count: plans.length,
      items: [...plans, ...locked].map(p => ({ issue: p.issue, title: title(s, p.issue), sub: `${count(p.steps.length, 'passo', 'passos')} · ${count(p.questions.filter(q => !isResolved(q, p)).length, 'pergunta aberta', 'perguntas abertas')}` })) },
    { n: 3, title: reviews.length > 1 ? 'PRs para abrir' : 'PR para abrir', role: 'dv', count: reviews.length,
      items: reviews.map(r => ({ issue: r.issue, title: title(s, r.issue), sub: r.e2e?.checks.length ? `${r.e2e.checks.filter(c => c.status === 'passou').length} de ${count(r.e2e.checks.length, 'critério passou', 'critérios passaram')}` : r.suggestions.length ? `o QA revisou · ${count(r.suggestions.length, 'sugestão', 'sugestões')}` : 'o QA revisou' })) },
  ];
}

export function buildOverview(s: State, agents: 'claude' | 'mock'): Overview {
  return {
    doors: buildDoors(s),
    running: Object.values(s.runs).filter(r => r.status === 'working' || r.status === 'error'),
    week: s.backlog.week,
    agents,
    repo: s.settings.repo,
    syncedAt: s.syncedAt,
  };
}
