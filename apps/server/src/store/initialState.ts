import type { State } from '@cleandeski/shared';

export function initialState(repo: string, repoPath: string): State {
  return {
    settings: {
      repo, repoPath,
      goals: ['Praticar testes E2E', 'Acessibilidade'],
      capacity: 4,
      maxSuggestionsPerWeek: 3,
      roles: {
        po: { enabled: true, model: 'big' },
        sm: { enabled: true, model: 'fast' },
        tl: { enabled: true, model: 'big' },
        dv: { enabled: true, model: 'fast' },
        qa: { enabled: true, model: 'big' },
      },
    },
    issues: [],
    proposals: {},
    backlog: { order: [], reasons: {}, goals: {}, suggestion: null, week: [] },
    plans: {},
    runs: {},
    reviews: {},
    decisions: [],
    usage: [],
    syncedAt: null,
  };
}
