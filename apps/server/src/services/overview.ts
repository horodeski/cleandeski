import { isResolved, type Door, type Overview, type State } from '@cleandeski/shared';

const title = (s: State, n: number) => s.issues.find(i => i.number === n)?.title ?? `#${n}`;
const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** As 4 portas: tudo que espera você, agrupado pelo tipo de decisão. */
export function buildDoors(s: State): Door[] {
  const proposals = Object.values(s.proposals).filter(p => p.status === 'pending');
  const sug = s.backlog.suggestion?.status === 'pending' ? s.backlog.suggestion : null;
  const plans = Object.values(s.plans).filter(p => p.status === 'pending');
  const reviews = Object.values(s.reviews).filter(r => !r.prUrl && s.runs[r.issue]?.phase === 'preview');
  return [
    { n: 1, title: 'para refinar', role: 'po', count: proposals.length,
      items: proposals.map(p => ({ issue: p.issue, title: title(s, p.issue), sub: `proposta pronta · ${p.questions.length} ${p.questions.length === 1 ? 'pergunta' : 'perguntas'}` })) },
    { n: 2, title: 'para priorizar', role: 'sm', count: sug ? 1 : 0,
      items: sug?.highlight ? [{ issue: sug.highlight.issue, title: `Sugestão: #${sug.highlight.issue} ${title(s, sug.highlight.issue)}`, sub: `subiria para ${sug.highlight.to}º${s.backlog.goals[sug.highlight.issue] ? ' · pratica a sua meta' : ''}` }]
        : sug ? [{ issue: 0, title: 'Nova ordem do backlog', sub: sug.weekNote }] : [] },
    { n: 3, title: plans.length > 1 ? 'planos para aprovar' : 'plano para aprovar', role: 'tl', count: plans.length,
      items: plans.map(p => ({ issue: p.issue, title: title(s, p.issue), sub: `${count(p.steps.length, 'passo', 'passos')} · ${count(p.questions.filter(q => !isResolved(q, p)).length, 'pergunta aberta', 'perguntas abertas')}` })) },
    { n: 4, title: reviews.length > 1 ? 'prévias para testar' : 'prévia para testar', role: 'qa', count: reviews.length,
      items: reviews.map(r => ({ issue: r.issue, title: title(s, r.issue), sub: `checklist ${r.checklist.filter(c => c.result).length} / ${r.checklist.length}` })) },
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
