import type { Changes, Issue, Overview, ReviewComment, Settings, State } from '@cleandeski/shared';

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
  state: () => call<State>('GET', '/state'),
  sync: () => call<{ issues: number; shallow: number }>('POST', '/sync'),
  settings: (patch: Partial<Settings>) => call<Settings>('PUT', '/settings', patch),

  createTask: (title: string, body: string) => call<Issue>('POST', '/tasks', { title, body }),
  createIssue: (p: { door: 1 | 2; from: number; qid: string; option: string; title: string }) => call<Issue>('POST', '/issues', p),
  retry: (n: number) => call('POST', `/runs/${n}/retry`),
  answerProposal: (n: number, qid: string, answer: string) => call('POST', `/proposals/${n}/answer`, { qid, answer }),
  acceptProposal: (n: number, edits: { title?: string; criteria?: string[] } = {}) => call('POST', `/proposals/${n}/accept`, edits),
  returnToBacklog: (n: number, reason?: string) => call('POST', `/proposals/${n}/return`, { reason }),

  prioritize: () => call('POST', '/backlog/prioritize'),
  decideSuggestion: (accept: boolean, reason?: string) => call('POST', '/backlog/suggestion', { accept, reason }),
  reorder: (order: number[]) => call('PUT', '/backlog/order', { order }),
  setWeek: (issues: number[]) => call('POST', '/week', { issues }),

  answerPlan: (n: number, qid: string, answer: string) => call('POST', `/plans/${n}/answer`, { qid, answer }),
  approvePlan: (n: number) => call('POST', `/plans/${n}/approve`),
  planChanges: (n: number, feedback: string) => call('POST', `/plans/${n}/changes`, { feedback }),

  reviewSuggestion: (n: number, i: number, decision: 'accepted' | 'rejected') => call('POST', `/reviews/${n}/suggestions/${i}`, { decision }),
  changes: (n: number) => call<Changes>('GET', `/changes/${n}`),
  addComment: (n: number, c: Omit<ReviewComment, 'id'>) => call<ReviewComment>('POST', `/reviews/${n}/comments`, c),
  removeComment: (n: number, id: string) => call('DELETE', `/reviews/${n}/comments/${id}`),
  adjust: (n: number, feedback?: string) => call('POST', `/reviews/${n}/adjust`, { feedback }),
  openPR: (n: number) => call<{ url: string }>('POST', `/reviews/${n}/pr`),
};
