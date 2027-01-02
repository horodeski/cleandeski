import type { Changes, Connection, Docs, HarnessView, Issue, KickoffAccept, KickoffAnswers, NewImage, Overview, PlanEdits, ProposalEdits, ReviewComment, Settings, State } from '@cleandeski/shared';

/** Um repositório da pessoa, para escolher na primeira vez. */
export interface SetupRepo { name: string; branch: string; pushedAt: string }

export class ApiError extends Error { constructor(public status: number, message: string) { super(message); } }

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(`/api${path}`, {
    method,
    headers: body === undefined ? {} : { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, (data as { error?: string }).error ?? `Erro ${res.status}`);
  return data as T;
}

/** Todas as chamadas da interface. Uma função por ação: é só isso que as telas conhecem. */
export const api = {
  overview: () => call<Overview>('GET', '/overview'),
  /** A tela Harness: como o programa entre você e o modelo está montado neste projeto. */
  harness: () => call<HarnessView>('GET', '/harness'),

  /** A primeira vez: sem repositório configurado, a web abre nela. */
  setup: () => call<{ needed: boolean; home: string }>('GET', '/setup'),
  setupClaude: () => call<{ ok: boolean }>('POST', '/setup/claude'),
  setupGitHub: (token: string) => call<{ repos: SetupRepo[] }>('POST', '/setup/github', { token }),
  /** Abre o explorador de arquivos da máquina e devolve a pasta escolhida. */
  setupPick: (start: string) => call<{ path?: string; canceled?: true }>('POST', '/setup/pick', { start }),
  setupFolder: (path: string, repo: string) => call<{ ok: true; branch: string }>('POST', '/setup/folder', { path, repo }),
  setupFinish: (c: { token: string; repo: string; branch: string; path: string }) =>
    call<{ issues: number; docs: number; tasks: Array<{ number: number; title: string }> }>('POST', '/setup/finish', c),
  state: () => call<State>('GET', '/state'),
  connection: () => call<Connection>('GET', '/connection'),
  sync: () => call<{ issues: number; shallow: number }>('POST', '/sync'),
  settings: (patch: Partial<Settings>) => call<Settings>('PUT', '/settings', patch),

  /** Um projeto novo: manda as respostas e recebe uma proposta. Só o aceite cria tarefas. */
  startKickoff: (a: KickoffAnswers) => call('POST', '/kickoff', a),
  adjustKickoff: (feedback: string, edits: KickoffAccept) => call('POST', '/kickoff/adjust', { feedback, ...edits }),
  retryKickoff: () => call('POST', '/kickoff/retry'),
  acceptKickoff: (a: KickoffAccept) => call<{ created: number[] }>('POST', '/kickoff/accept', a),

  /** As imagens ficam no computador da pessoa; para o GitHub, vai só o texto. */
  createTask: (title: string, body: string, images: NewImage[] = []) => call<Issue>('POST', '/tasks', { title, body, images }),
  createIssue: (p: { door: 1 | 2; from: number; qid: string; option: string; title: string }) => call<Issue>('POST', '/issues', p),
  /** Guarda a tarefa na gaveta. */
  shelve: (n: number) => call('POST', `/tasks/${n}/shelve`),
  /** Tira a tarefa da gaveta. */
  pull: (n: number) => call('POST', `/tasks/${n}/pull`),
  /** Esta tarefa não precisa esperar a outra. */
  freeDep: (n: number, on: number) => call('POST', `/tasks/${n}/free`, { on }),
  retry: (n: number) => call('POST', `/runs/${n}/retry`),
  answerProposal: (n: number, qid: string, answer: string) => call('POST', `/proposals/${n}/answer`, { qid, answer }),
  acceptProposal: (n: number, edits: ProposalEdits = {}) => call('POST', `/proposals/${n}/accept`, edits),
  returnToBacklog: (n: number, reason?: string) => call('POST', `/proposals/${n}/return`, { reason }),

  /** Leva tarefas do backlog para a Mesa: o PO começa na hora. */
  takeToRefine: (issues: number[]) => call('POST', '/tasks/refine', { issues }),
  /** As tarefas na Mesa. As que já estão claras vão direto para o Tech Lead. */
  setWeek: (issues: number[]) => call('POST', '/week', { issues }),

  docs: () => call<Docs>('GET', '/docs'),
  /** Sem `rev`, é uma página nova. */
  saveDoc: (path: string, text: string, rev?: string) => call<{ committed: boolean }>('POST', '/docs/save', { path, text, rev }),
  decideDoc: (path: string, choice: 'accept' | 'reject') => call<{ replan: boolean }>('POST', '/docs/decide', { path, choice }),
  adjustDoc: (path: string, feedback: string) => call('POST', '/docs/adjust', { path, feedback }),
  reviewDoc: (path: string) => call('POST', '/docs/review', { path }),
  createDocs: (items: string[]) => call('POST', '/docs/create', { items }),

  answerPlan: (n: number, qid: string, answer: string) => call('POST', `/plans/${n}/answer`, { qid, answer }),
  approvePlan: (n: number, edits: PlanEdits = {}) => call('POST', `/plans/${n}/approve`, edits),
  planChanges: (n: number, feedback: string, edits: PlanEdits = {}) => call('POST', `/plans/${n}/changes`, { feedback, edits }),

  reviewSuggestion: (n: number, i: number, decision: 'accepted' | 'rejected') => call('POST', `/reviews/${n}/suggestions/${i}`, { decision }),
  changes: (n: number) => call<Changes>('GET', `/changes/${n}`),
  addComment: (n: number, c: Omit<ReviewComment, 'id'>) => call<ReviewComment>('POST', `/reviews/${n}/comments`, c),
  removeComment: (n: number, id: string) => call('DELETE', `/reviews/${n}/comments/${id}`),
  adjust: (n: number, feedback?: string) => call('POST', `/reviews/${n}/adjust`, { feedback }),
  openPR: (n: number) => call<{ url: string }>('POST', `/reviews/${n}/pr`),
};
