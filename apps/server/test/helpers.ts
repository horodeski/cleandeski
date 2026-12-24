import { EventBus } from '../src/events';
import { StateStore } from '../src/store/stateStore';
import { initialState } from '../src/store/initialState';
import { MemoryGitHub } from '../src/github/github';
import { SAMPLE_ISSUES } from '../src/github/sampleIssues';
import { MemoryGit } from '../src/git/git';
import { MockRunner } from '../src/agents/mockRunner';
import { Company } from '../src/services/company';

export async function setup() {
  const bus = new EventBus();
  const store = new StateStore(null, initialState('horodeski/workspace', '/tmp/ws'));
  const github = new MemoryGitHub(structuredClone(SAMPLE_ISSUES));
  const git = new MemoryGit();
  const runner = new MockRunner(0);
  const company = new Company(store, github, git, runner, bus);
  await company.sync();
  return { bus, store, github, git, runner, company };
}

/** Responde todas as perguntas com a opção recomendada. */
export function answerAll(company: Company, kind: 'proposal' | 'plan', n: number) {
  const s = company.state;
  const qs = kind === 'proposal' ? s.proposals[n]!.questions : s.plans[n]!.questions;
  for (const q of qs) (kind === 'proposal' ? company.answerProposal(n, q.id, q.options[q.recommended ?? 0]!) : company.answerPlan(n, q.id, q.options[q.recommended ?? 0]!));
}
