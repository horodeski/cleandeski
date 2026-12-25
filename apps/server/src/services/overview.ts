import { isResolved, type Door, type Overview, type State } from '@cleandeski/shared';

const title = (s: State, n: number) => s.issues.find(i => i.number === n)?.title ?? `#${n}`;
const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** As 3 portas: tudo que espera você, agrupado pelo tipo de decisão. */
export function buildDoors(s: State): Door[] {
  const proposals = Object.values(s.proposals).filter(p => p.status === 'pending');
  const sug = s.backlog.suggestion?.status === 'pending' ? s.backlog.suggestion : null;
  const plans = Object.values(s.plans).filter(p => p.status === 'pending');
  const reviews = Object.values(s.reviews).filter(r => !r.prUrl && s.runs[r.issue]?.phase === 'preview');
  return [
    { n: 1, title: proposals.length + (sug ? 1 : 0) === 1 ? 'decisão no backlog' : 'decisões no backlog', role: 'po', count: proposals.length + (sug ? 1 : 0),
      // A ordem não é de uma issue só: vai com 0.
      items: [
        ...(sug ? [{ issue: 0, title: 'Nova ordem de prioridade', sub: sug.highlight ? `a #${sug.highlight.issue} subiria para ${sug.highlight.to}º` : sug.weekNote }] : []),
        ...proposals.map(p => ({ issue: p.issue, title: title(s, p.issue), sub: `proposta pronta · ${count(p.questions.length, 'pergunta', 'perguntas')}` })),
      ] },
    { n: 2, title: plans.length > 1 ? 'planos para aprovar' : 'plano para aprovar', role: 'tl', count: plans.length,
      items: plans.map(p => ({ issue: p.issue, title: title(s, p.issue), sub: `${count(p.steps.length, 'passo', 'passos')} · ${count(p.questions.filter(q => !isResolved(q, p)).length, 'pergunta aberta', 'perguntas abertas')}` })) },
    { n: 3, title: reviews.length > 1 ? 'PRs para abrir' : 'PR para abrir', role: 'dv', count: reviews.length,
      items: reviews.map(r => ({ issue: r.issue, title: title(s, r.issue), sub: r.suggestions.length ? `o QA revisou · ${count(r.suggestions.length, 'sugestão', 'sugestões')}` : 'o QA revisou' })) },
  ];
}

export function buildOverview(s: State, agents: 'claude' | 'mock'): Overview {
  return {
    doors: buildDoors(s),
    running: Object.values(s.runs).filter(r => r.status === 'working' || r.status === 'error'),
    week: s.backlog.week,
    capacity: s.settings.capacity,
    agents,
    repo: s.settings.repo,
    syncedAt: s.syncedAt,
  };
}
