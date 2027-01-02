import type { Issue } from '@cleandeski/shared';

export interface GitHub {
  listIssues(): Promise<Issue[]>;
  createIssue(p: { title: string; body: string }): Promise<Issue>;
  updateIssue(n: number, patch: { title?: string; body?: string }): Promise<void>;
  createDraftPR(p: { head: string; title: string; body: string }): Promise<string>;
  readonly canWrite: boolean;
}

type RawIssue = { number: number; title: string; body: string | null; labels: Array<{ name?: string } | string>; state: string; html_url: string; created_at: string; updated_at?: string; pull_request?: unknown; user?: { login: string } | null; comments?: number };
type RawComment = { body: string | null; author_association?: string };

const toIssue = (i: RawIssue): Issue => ({
  number: i.number, title: i.title, body: i.body ?? '', state: 'open', url: i.html_url, createdAt: i.created_at,
  labels: i.labels.map(l => (typeof l === 'string' ? l : l.name ?? '')).filter(Boolean),
  ...(i.updated_at && { updatedAt: i.updated_at }),
  ...(i.user && { author: i.user.login }),
});

export class RestGitHub implements GitHub {
  constructor(private repo: string, private token: string, private fetchImpl: typeof fetch = fetch) {}
  get canWrite() { return Boolean(this.token); }

  private async call<T>(path: string, init: RequestInit = {}): Promise<T> {
    const res = await this.fetchImpl(`https://api.github.com/repos/${this.repo}${path}`, {
      ...init,
      headers: {
        accept: 'application/vnd.github+json',
        'x-github-api-version': '2022-11-28',
        ...(this.token ? { authorization: `Bearer ${this.token}` } : {}),
        ...(init.body ? { 'content-type': 'application/json' } : {}),
      },
    });
    if (!res.ok) {
      const text = (await res.text()).slice(0, 200);
      if (res.status === 401) throw new Error('O GitHub recusou o token. Confira o GITHUB_TOKEN no .env.');
      if (res.status === 403 && /rate limit/i.test(text)) throw new Error('Limite de chamadas do GitHub atingido. Com um GITHUB_TOKEN o limite é bem maior.');
      if (res.status === 403 && /not accessible by personal access token/i.test(text)) {
        const what = path.startsWith('/issues') ? 'Issues (leitura e escrita)' : path.startsWith('/pulls') ? 'Pull requests (leitura e escrita)' : 'Contents (leitura)';
        throw new Error(`O seu token do GitHub não tem permissão para isso. Em github.com/settings/personal-access-tokens, abra o token, dê acesso a ${this.repo} com ${what} e tente de novo.`);
      }
      if (res.status === 404) throw new Error(`Não achei ${this.repo}${path} no GitHub. Confira o GITHUB_REPO e se o token enxerga o repositório.`);
      throw new Error(`GitHub ${res.status}: ${text}`);
    }
    return res.status === 204 ? (undefined as T) : ((await res.json()) as T);
  }

  async listIssues(): Promise<Issue[]> {
    const out: Issue[] = [];
    for (let page = 1; page <= 5; page++) {
      const raw = await this.call<RawIssue[]>(`/issues?state=open&per_page=100&page=${page}`);
      for (const i of raw) {
        if (i.pull_request) continue;
        out.push({ ...toIssue(i), notes: i.comments ? await this.notes(i.number) : [] });
      }
      if (raw.length < 100) break;
    }
    return out;
  }

  /** Os comentários da tarefa. Num repositório público qualquer pessoa comenta: só valem os de quem cuida dele. */
  private async notes(n: number) {
    const raw = await this.call<RawComment[]>(`/issues/${n}/comments?per_page=100`);
    return raw.filter(c => ['OWNER', 'MEMBER', 'COLLABORATOR'].includes(c.author_association ?? '')).map(c => c.body?.trim() ?? '').filter(Boolean);
  }

  async createIssue(p: { title: string; body: string }) {
    return toIssue(await this.call<RawIssue>('/issues', { method: 'POST', body: JSON.stringify(p) }));
  }

  async updateIssue(n: number, patch: { title?: string; body?: string }) {
    await this.call(`/issues/${n}`, { method: 'PATCH', body: JSON.stringify(patch) });
  }

  async createDraftPR(p: { head: string; title: string; body: string }) {
    const repo = await this.call<{ default_branch: string }>('');
    const pr = await this.call<{ html_url: string }>('/pulls', { method: 'POST', body: JSON.stringify({ ...p, base: repo.default_branch, draft: true }) });
    return pr.html_url;
  }
}

/** GitHub em memória: para o modo de exemplo e para os testes. */
export class MemoryGitHub implements GitHub {
  canWrite = true;
  updates: Array<{ n: number; title?: string; body?: string }> = [];
  prs: Array<{ head: string; title: string; body: string }> = [];
  constructor(public issues: Issue[]) {}
  async listIssues() { return structuredClone(this.issues); }
  async createIssue(p: { title: string; body: string }) {
    const number = Math.max(0, ...this.issues.map(i => i.number)) + 1;
    const issue: Issue = { number, ...p, labels: [], state: 'open', url: `https://github.com/exemplo/issues/${number}`, createdAt: new Date().toISOString() };
    this.issues.push(issue);
    return structuredClone(issue);
  }
  async updateIssue(n: number, patch: { title?: string; body?: string }) {
    this.updates.push({ n, ...patch });
    const i = this.issues.find(x => x.number === n);
    if (i) Object.assign(i, patch);
  }
  async createDraftPR(p: { head: string; title: string; body: string }) {
    this.prs.push({ head: p.head, title: p.title, body: p.body });
    return `https://github.com/exemplo/pull/${40 + this.prs.length}`;
  }
}
