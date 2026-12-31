import { DEFAULT_PREFS, STATE_VERSION, type State } from '@cleandeski/shared';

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
      prefs: structuredClone(DEFAULT_PREFS),
    },
    issues: [],
    proposals: {},
    backlog: { order: [], sizes: {}, week: [] },
    plans: {},
    runs: {},
    reviews: {},
    decisions: [],
    usage: [],
    trail: {},
    deliveries: [],
    touched: {},
    shelved: {},
    docs: {},
    notices: [],
    images: {},
    clockAt: null,
    syncedAt: null,
  };
}
