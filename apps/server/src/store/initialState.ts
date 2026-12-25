import { STATE_VERSION, type State } from '@cleandeski/shared';

export function initialState(repo: string, repoPath: string): State {
  return {
    version: STATE_VERSION,
    settings: {
      repo, repoPath,
      goals: ['Praticar testes E2E', 'Acessibilidade'],
      capacity: 4,
      roles: {
        po: { enabled: true, model: 'big' },
        tl: { enabled: true, model: 'big' },
        dv: { enabled: true, model: 'fast' },
        qa: { enabled: true, model: 'big' },
      },
    },
    issues: [],
    proposals: {},
    backlog: { order: [], reasons: {}, goals: {}, sizes: {}, ordering: 'idle', suggestion: null, week: [] },
    plans: {},
    runs: {},
    reviews: {},
    decisions: [],
    usage: [],
    syncedAt: null,
  };
}
