import { randomUUID } from 'node:crypto';
import {
  BuildDraft, PlanDraft, ProposalDraft, RankDraft, ReviewDraft, isResolved, suggestedOrder,
  type Decision, type FollowUp, type Issue, type Phase, type RoleId, type RunState, type Settings, type State,
} from '@cleandeski/shared';
import type { AgentRequest, AgentRunner } from '../agents/runner';
import { PROMPT, SYSTEM } from '../agents/prompts';
import type { GitHub } from '../github/github';
import type { Git, Worktree } from '../git/git';
import type { StateStore } from '../store/stateStore';
import type { EventBus } from '../events';

const now = () => new Date().toISOString();
const slug = (t: string) => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);

export class NotFound extends Error {}
export class Conflict extends Error {}

/**
 * Os casos de uso do cleandeski. Cada ação sua vira uma decisão no diário;
 * cada trabalho de agente roda em segundo plano e avisa a interface pelo EventBus.
 */
export class Company {
  private jobs = new Set<Promise<unknown>>();
  /** Cada issue tem a sua pasta, e várias andam ao mesmo tempo. Dentro de uma issue, é um trabalho por vez. */
  private desks = new Map<number, Promise<unknown>>();

  constructor(
    private store: StateStore,
    private github: GitHub,
    private git: Git,
    private agents: AgentRunner,
    private bus: EventBus,
  ) {}

  /* ---------------- infraestrutura ---------------- */
  get state() { return this.store.get(); }
  get agentKind() { return this.agents.kind; }

  /** Espera os trabalhos em segundo plano: usado nos testes. */
  async idle() { while (this.jobs.size) await Promise.allSettled([...this.jobs]); }

  private background(issue: number | undefined, fn: () => Promise<void>) {
    const p = fn().catch(err => {
      const message = err instanceof Error ? err.message : String(err);
      if (issue !== undefined) this.fail(issue, message);
      this.bus.emit({ topic: 'state', reason: 'error', issue });
    }).finally(() => this.jobs.delete(p));
    this.jobs.add(p);
  }

  /** A issue parou: o que estava sendo escrito também fica com erro, para dar para tentar de novo. */
  private fail(n: number, message: string) {
    this.store.update(s => {
      const p = s.proposals[n], plan = s.plans[n];
      if (p?.status === 'refining') { p.status = 'error'; p.error = message; }
      if (plan?.status === 'planning') { plan.status = 'error'; plan.error = message; }
    });
    this.setRun(n, { status: 'error', note: message });
  }

  /** Ao iniciar, nenhum agente está rodando: o que ficou pela metade vira erro, em vez de esperar para sempre. */
  recover() {
    const s = this.state;
    const stuck = new Set([
      ...Object.values(s.runs).filter(r => r.status === 'working').map(r => r.issue),
      ...Object.values(s.proposals).filter(p => p.status === 'refining').map(p => p.issue),
      ...Object.values(s.plans).filter(p => p.status === 'planning').map(p => p.issue),
    ]);
    for (const n of stuck) this.fail(n, s.runs[n]?.status === 'error' ? s.runs[n]!.note : 'O cleandeski foi reiniciado no meio do trabalho.');
  }

  /** Repete o passo que parou com erro. */
  retry(n: number) {
    const run = this.state.runs[n];
    if (run?.status !== 'error') throw new Conflict('Esta issue não parou com erro.');
    if (run.phase === 'refine') this.refine(n);
    else if (run.phase === 'plan') this.plan(n, this.state.plans[n]?.feedback);
    else if (run.phase === 'build' || run.phase === 'review') this.build(n, this.adjustments(n));
    else throw new Conflict('Não há o que repetir nesta fase.');
  }

  /** Abre a pasta da issue (git worktree) e trabalha nela. O Tech Lead, o Dev e o QA veem o mesmo código. */
  private atDesk(n: number, fn: (desk: Worktree) => Promise<void>) {
    const work = async () => {
      const branch = this.state.runs[n]?.branch ?? `cleandeski/${n}-${slug(this.issue(n).title)}`;
      const desk = await this.git.openWorktree(branch);
      const isNew = this.state.runs[n]?.worktree !== desk.dir;
      this.setRun(n, { branch, worktree: desk.dir });
      if (isNew && desk.cloneDirty) this.setRun(n, {}, { role: this.state.runs[n]!.role, text: 'O seu clone tem mudanças sem commit. Elas não entram nesta issue' });
      await fn(desk);
    };
    const turn = (this.desks.get(n) ?? Promise.resolve()).then(work, work);
    this.desks.set(n, turn.catch(() => undefined));
    return turn;
  }

  private change(reason: string, issue?: number) { this.bus.emit({ topic: 'state', reason, issue }); }

  private issue(n: number): Issue {
    const i = this.state.issues.find(x => x.number === n);
    if (!i) throw new NotFound(`Issue #${n} não está no backlog.`);
    return i;
  }

  private decide(d: Omit<Decision, 'id' | 'at'>) {
    this.store.update(s => { s.decisions.unshift({ ...d, id: randomUUID(), at: now() }); });
  }

  private setRun(issue: number, patch: Partial<RunState> & { log?: never }, logLine?: { role: RoleId; text: string }) {
    this.store.update(s => {
      const prev = s.runs[issue] ?? { issue, phase: 'refine' as Phase, status: 'idle' as const, role: 'po' as RoleId, note: '', log: [], updatedAt: now() };
      const next = { ...prev, ...patch, updatedAt: now() };
      if (logLine) next.log = [...prev.log, { at: now(), ...logLine }].slice(-200);
      s.runs[issue] = next;
    });
    this.change('run', issue);
  }

  private model(role: RoleId) { return this.state.settings.roles[role]?.model ?? 'big'; }
  private enabled(role: RoleId) { return this.state.settings.roles[role]?.enabled !== false; }
  /** Todo trabalho de agente passa por aqui: o que ele gastou fica guardado na issue, ou no backlog (null). */
  private ask<T>(issue: number | null, req: Omit<AgentRequest<T>, 'onUsage'>): Promise<T> {
    return this.agents.run({ ...req, onUsage: spent => {
      if (!spent.costUsd && !spent.inputTokens && !spent.outputTokens) return; // caiu antes de chamar o modelo
      this.store.update(s => { s.usage.push({ ...spent, id: randomUUID(), at: now(), issue, role: req.role }); });
      this.change('usage', issue ?? undefined);
    } });
  }
  private progress(issue: number, role: RoleId) {
    return (text: string) => this.setRun(issue, { note: text }, { role, text });
  }

  /* ---------------- 0 · conectar e sincronizar ---------------- */
  async sync() {
    const issues = await this.github.listIssues();
    this.store.update(s => {
      s.issues = issues;
      const open = new Set(issues.map(i => i.number));
      s.backlog.order = [...s.backlog.order.filter(n => open.has(n)), ...issues.map(i => i.number).filter(n => !s.backlog.order.includes(n))];
      s.backlog.week = s.backlog.week.filter(n => open.has(n));
      s.syncedAt = now();
    });
    this.change('sync');
    return { issues: issues.length, shallow: issues.filter(isShallow).length };
  }

  updateSettings(patch: Partial<Settings>) {
    this.store.update(s => { s.settings = { ...s.settings, ...patch, roles: { ...s.settings.roles, ...(patch.roles ?? {}) } }; });
    this.change('settings');
    return this.state.settings;
  }

  /** Leva uma opção de uma pergunta para uma issue nova, no fim do backlog. A opção deixa de poder ser escolhida. */
  async createFollowUp(door: 1 | 3, from: number, qid: string, option: string, title: string) {
    const list = door === 1 ? 'proposals' : 'plans';
    const source = this.state[list][from];
    const q = source?.questions.find(x => x.id === qid);
    if (!source || !q?.options.includes(option)) throw new NotFound('Opção não encontrada.');
    if (source.status !== 'pending') throw new Conflict('Esta pergunta não está esperando você.');
    this.notMoved(source, qid, option);
    if (!this.github.canWrite) throw new Conflict('Para criar issues, ponha um GITHUB_TOKEN no .env.');
    // Descrição curta de propósito: a issue nasce rasa, e o PO pode refinar depois.
    const text = option.length > 100 ? `${option.slice(0, 99)}…` : option;
    const created = await this.github.createIssue({ title, body: `Separada da #${from}, a partir de: “${text}”` });
    this.store.update(s => {
      if (!s.issues.some(i => i.number === created.number)) s.issues.push(created);
      if (!s.backlog.order.includes(created.number)) s.backlog.order.push(created.number);
      const target = s[list][from];
      if (!target) return;
      target.followUps = [...(target.followUps ?? []), { qid, option, number: created.number, title: created.title, url: created.url }];
      if (target.answers[qid] === option) delete target.answers[qid];
    });
    this.decide({ issue: from, door, title: q.text, choice: `levou “${option}” para a #${created.number}`, outcome: 'adjusted' });
    this.change('issue', created.number);
    return created;
  }

  private notMoved(source: { followUps?: FollowUp[] }, qid: string, option: string) {
    const moved = source.followUps?.find(f => f.qid === qid && f.option === option);
    if (moved) throw new Conflict(`Esta opção já virou a #${moved.number}.`);
  }

  /* ---------------- porta 1 · refinar (PO) ---------------- */
  /** Refina uma issue, ou as próximas rasas até o limite semanal. */
  refine(n?: number) {
    const s = this.state;
    const targets = n !== undefined ? [this.issue(n)]
      : s.issues.filter(i => isShallow(i) && (!s.proposals[i.number] || s.proposals[i.number]!.status === 'error')).slice(0, Math.max(1, s.settings.maxSuggestionsPerWeek));
    for (const i of targets) {
      this.store.update(st => { st.proposals[i.number] = { issue: i.number, status: 'refining', title: i.title, observation: '', problem: '', criteria: ['…'], files: [], size: 'P', goal: null, questions: [], answers: {}, updatedAt: now() }; });
      this.setRun(i.number, { phase: 'refine', status: 'working', role: 'po', note: 'O PO está lendo a issue e o código' });
      this.background(i.number, async () => {
        const draft = await this.ask(i.number, { role: 'po', mode: 'read', model: this.model('po'), system: SYSTEM.po, prompt: PROMPT.refine(i, this.state.settings), schema: ProposalDraft, context: { issue: i, goals: this.state.settings.goals }, onProgress: this.progress(i.number, 'po') });
        this.store.update(st => { st.proposals[i.number] = { ...draft, issue: i.number, status: 'pending', answers: {}, updatedAt: now() }; });
        this.setRun(i.number, { status: 'waiting', note: 'Proposta pronta: espera você na porta 1' });
      });
    }
    return targets.map(i => i.number);
  }

  answerProposal(n: number, qid: string, answer: string) {
    const p = this.state.proposals[n];
    if (!p) throw new NotFound('Sem proposta para esta issue.');
    if (!p.questions.some(q => q.id === qid)) throw new NotFound('Pergunta não encontrada.');
    this.notMoved(p, qid, answer);
    this.store.update(s => { s.proposals[n]!.answers[qid] = answer; });
    this.change('proposal', n);
  }

  async acceptProposal(n: number, edits: { title?: string; criteria?: string[] } = {}) {
    const p = this.state.proposals[n];
    if (!p || p.status !== 'pending') throw new Conflict('Esta proposta não está esperando você.');
    const final = { ...p, ...edits };
    if (this.github.canWrite) await this.github.updateIssue(n, { title: final.title, body: proposalMarkdown(this.issue(n), final) });
    this.store.update(s => {
      s.proposals[n] = { ...final, status: 'accepted', updatedAt: now() };
      const idx = s.issues.findIndex(i => i.number === n);
      if (idx >= 0) s.issues[idx] = { ...s.issues[idx]!, title: final.title };
    });
    for (const q of p.questions) {
      const a = p.answers[q.id];
      if (!a) continue;
      const rec = q.recommended !== undefined ? q.options[q.recommended] : undefined;
      this.decide({ issue: n, door: 1, title: q.text, choice: a, outcome: rec === undefined || rec === a ? 'followed' : 'different' });
    }
    this.decide({ issue: n, door: 1, title: 'Refinamento do PO', choice: edits.title || edits.criteria ? 'aceitou com edição' : 'aceitou', outcome: edits.title || edits.criteria ? 'adjusted' : 'accepted' });
    this.setRun(n, { phase: 'refine', status: 'idle', note: 'Refinada: entra na ordem do backlog' });
  }

  discardProposal(n: number, reason?: string) {
    const p = this.state.proposals[n];
    if (!p) throw new NotFound('Sem proposta para esta issue.');
    this.store.update(s => { s.proposals[n] = { ...p, status: 'discarded', updatedAt: now() }; });
    this.decide({ issue: n, door: 1, title: 'Refinamento do PO', choice: 'descartou', outcome: 'rejected', reason });
    this.setRun(n, { status: 'idle', note: 'Proposta descartada' });
  }

  /* ---------------- porta 2 · priorizar (Scrum) ---------------- */
  prioritize() {
    const s = this.state;
    const issues = s.backlog.order.map(n => s.issues.find(i => i.number === n)).filter((i): i is Issue => Boolean(i))
      .map(i => ({ ...i, size: s.proposals[i.number]?.status === 'accepted' ? s.proposals[i.number]!.size : undefined }));
    this.background(undefined, async () => {
      const draft = await this.ask(null, { role: 'sm', mode: 'read', model: this.model('sm'), system: SYSTEM.sm, prompt: PROMPT.prioritize(issues, s.settings, s.backlog.week), schema: RankDraft, context: { issues, goals: s.settings.goals, week: s.backlog.week, capacity: s.settings.capacity } });
      const known = new Set(issues.map(i => i.number));
      const order = [...new Set(draft.order.map(o => o.issue).filter(n => known.has(n)))];
      for (const n of s.backlog.order) if (!order.includes(n)) order.push(n);
      const h = draft.highlight && known.has(draft.highlight.issue) ? draft.highlight : null;
      this.store.update(st => {
        st.backlog.reasons = Object.fromEntries(draft.order.map(o => [String(o.issue), o.reason]));
        st.backlog.goals = Object.fromEntries(draft.order.filter(o => o.goal).map(o => [String(o.issue), o.goal as string]));
        st.backlog.suggestion = {
          order, weekNote: draft.weekNote, status: 'pending',
          highlight: h ? { issue: h.issue, reason: h.reason, from: st.backlog.order.indexOf(h.issue) + 1, to: order.indexOf(h.issue) + 1 } : null,
        };
      });
      this.change('suggestion');
    });
  }

  decideSuggestion(accept: boolean, reason?: string) {
    const sug = this.state.backlog.suggestion;
    if (!sug || sug.status !== 'pending') throw new Conflict('Nenhuma sugestão esperando você.');
    this.store.update(s => {
      if (accept) s.backlog.order = suggestedOrder(sug.order, s.backlog.order);
      s.backlog.suggestion = { ...sug, status: accept ? 'accepted' : 'rejected' };
    });
    this.decide({ issue: sug.highlight?.issue ?? null, door: 2, title: sug.highlight ? `#${sug.highlight.issue} subir de ${sug.highlight.from}º para ${sug.highlight.to}º` : 'Nova ordem do backlog', choice: accept ? 'aceitou a ordem do Scrum' : 'manteve a ordem anterior', outcome: accept ? 'accepted' : 'rejected', reason });
    this.change('backlog');
  }

  reorder(order: number[]) {
    const current = this.state.backlog.order;
    if (order.length !== current.length || order.some(n => !current.includes(n))) throw new Conflict('A nova ordem precisa ter as mesmas issues.');
    const sug = this.state.backlog.suggestion;
    if (sug?.status === 'pending') {
      // A pessoa mexeu na sugestão do Scrum: vale a ordem dela, e a sugestão está respondida.
      this.store.update(s => { s.backlog.order = order; s.backlog.suggestion = { ...sug, status: 'accepted' }; });
      this.decide({ issue: sug.highlight?.issue ?? null, door: 2, title: 'Nova ordem do backlog', choice: 'ajustou a ordem do Scrum', outcome: 'adjusted' });
      this.change('backlog');
      return;
    }
    const moved = order.find((n, i) => current.indexOf(n) !== i && Math.abs(current.indexOf(n) - i) > 0);
    this.store.update(s => { s.backlog.order = order; });
    if (moved !== undefined) this.decide({ issue: moved, door: 2, title: `Você moveu a #${moved}`, choice: `de ${current.indexOf(moved) + 1}º para ${order.indexOf(moved) + 1}º`, outcome: 'adjusted' });
    this.change('backlog');
  }

  /** Manda as issues da fila para a Mesa: o Tech Lead começa a planejar cada uma. */
  setWeek(issues: number[]) {
    const cap = this.state.settings.capacity;
    if (issues.length > cap) throw new Conflict(`A fila tem ${cap} vagas.`);
    issues.forEach(n => this.issue(n));
    const fresh = issues.filter(n => !this.state.backlog.week.includes(n));
    this.store.update(s => { s.backlog.week = issues; });
    this.decide({ issue: null, door: 2, title: 'Fila', choice: issues.map(n => `#${n}`).join(' '), outcome: 'accepted' });
    for (const n of fresh) if (!this.state.plans[n]) this.plan(n);
    this.change('week');
  }

  /* ---------------- porta 3 · aprovar o plano (Tech Lead) ---------------- */
  plan(n: number, feedback?: string) {
    const i = this.issue(n);
    if (!this.enabled('tl')) { this.store.update(s => { s.plans[n] = { issue: n, status: 'approved', summary: 'Sem Tech Lead: o Dev segue a issue.', steps: [{ title: 'Implementar', detail: i.title }], questions: [], filesRead: 0, answers: {}, updatedAt: now() }; }); return this.build(n); }
    this.store.update(s => { s.plans[n] = { issue: n, status: 'planning', summary: '', steps: [{ title: '…', detail: '' }], questions: [], filesRead: 0, answers: {}, feedback, updatedAt: now() }; });
    this.setRun(n, { phase: 'plan', status: 'working', role: 'tl', note: 'O Tech Lead está lendo o código' });
    this.background(n, () => this.atDesk(n, async desk => {
      const draft = await this.ask(n, { role: 'tl', mode: 'read', cwd: desk.dir, model: this.model('tl'), system: SYSTEM.tl, prompt: PROMPT.plan(i, this.state.proposals[n], feedback), schema: PlanDraft, context: { issue: i }, onProgress: this.progress(n, 'tl') });
      this.store.update(s => { s.plans[n] = { ...draft, issue: n, status: 'pending', answers: {}, updatedAt: now() }; });
      this.setRun(n, { status: 'waiting', note: 'Plano pronto: espera você na porta 3' });
    }));
  }

  answerPlan(n: number, qid: string, answer: string) {
    const p = this.state.plans[n];
    if (!p?.questions.some(q => q.id === qid)) throw new NotFound('Pergunta não encontrada.');
    // Depois do ok, o Dev já trabalha com estas respostas.
    if (p.status !== 'pending') throw new Conflict('Este plano não está esperando você.');
    this.notMoved(p, qid, answer);
    this.store.update(s => { s.plans[n]!.answers[qid] = answer; });
    this.change('plan', n);
  }

  approvePlan(n: number) {
    const p = this.state.plans[n];
    if (!p || p.status !== 'pending') throw new Conflict('Este plano não está esperando você.');
    const open = p.questions.filter(q => !isResolved(q, p));
    if (open.length) throw new Conflict(`Falta responder: ${open.map(q => q.text).join('; ')}`);
    this.store.update(s => { s.plans[n] = { ...p, status: 'approved', updatedAt: now() }; });
    for (const q of p.questions) {
      const a = p.answers[q.id];
      if (!a) continue;
      const rec = q.recommended !== undefined ? q.options[q.recommended] : undefined;
      this.decide({ issue: n, door: 3, title: q.text, choice: a, outcome: rec === undefined || rec === a ? 'followed' : 'different' });
    }
    this.decide({ issue: n, door: 3, title: 'Plano do Tech Lead', choice: 'aprovou', outcome: 'accepted' });
    this.build(n);
  }

  requestPlanChanges(n: number, feedback: string) {
    const p = this.state.plans[n];
    if (!p || p.status !== 'pending') throw new Conflict('Este plano não está esperando você.');
    this.decide({ issue: n, door: 3, title: 'Plano do Tech Lead', choice: 'pediu ajuste', outcome: 'adjusted', reason: feedback });
    this.plan(n, feedback);
  }

  /* ---------------- Dev (sem porta) e QA ---------------- */
  private build(n: number, adjustments?: string) {
    const i = this.issue(n);
    const plan = this.state.plans[n]!;
    this.setRun(n, { phase: 'build', status: 'working', role: 'dv', note: 'Abrindo a pasta desta issue' });
    this.background(n, () => this.atDesk(n, async desk => {
      this.setRun(n, { note: 'Preparando a pasta e as dependências' });
      await this.git.prepare(desk.dir);
      this.setRun(n, { note: adjustments ? 'O Dev está fazendo os ajustes' : 'O Dev está implementando' });
      const out = await this.ask(n, { role: 'dv', mode: 'write', cwd: desk.dir, model: this.model('dv'), system: SYSTEM.dv, prompt: PROMPT.build(i, plan, adjustments, this.state.proposals[n]?.followUps), schema: BuildDraft, context: { issue: i, plan }, onProgress: this.progress(n, 'dv') });
      this.setRun(n, { note: out.summary }, { role: 'dv', text: `${out.summary} · ${out.testsRun}` });
      await this.review(n, desk);
    }));
  }

  private async review(n: number, desk: Worktree) {
    const i = this.issue(n);
    this.setRun(n, { phase: 'review', status: 'working', role: 'qa', note: 'O QA está revisando o diff e rodando os testes' });
    const criteria = this.state.proposals[n]?.status === 'accepted' ? this.state.proposals[n]!.criteria : [];
    const diff = await this.git.diff(desk.dir, desk.base);
    const r = await this.ask(n, { role: 'qa', mode: 'test', cwd: desk.dir, model: this.model('qa'), system: SYSTEM.qa, prompt: PROMPT.review(i, diff, criteria), schema: ReviewDraft, context: { issue: i, criteria }, onProgress: this.progress(n, 'qa') });
    this.store.update(s => {
      s.reviews[n] = { issue: n, summary: r.summary, suggestions: r.suggestions, checklist: r.checklist.map((text, k) => ({ id: `c${k + 1}`, text })), updatedAt: now(), prUrl: s.reviews[n]?.prUrl };
    });
    this.setRun(n, { phase: 'preview', status: 'waiting', role: 'qa', note: 'Revisão pronta: teste na porta 4' });
  }

  /* ---------------- porta 4 · testar a prévia (QA) ---------------- */
  decideReviewSuggestion(n: number, index: number, decision: 'accepted' | 'rejected', reason?: string) {
    const r = this.state.reviews[n];
    const sug = r?.suggestions[index];
    if (!r || !sug) throw new NotFound('Sugestão não encontrada.');
    this.store.update(s => { s.reviews[n]!.suggestions[index] = { ...sug, decision }; });
    this.decide({ issue: n, door: 4, title: sug.text, choice: decision === 'accepted' ? 'aceitou' : 'recusou', outcome: decision, reason });
    this.change('review', n);
  }

  setCheck(n: number, id: string, result: 'pass' | 'fail', note?: string) {
    const r = this.state.reviews[n];
    const item = r?.checklist.find(c => c.id === id);
    if (!r || !item) throw new NotFound('Item do checklist não encontrado.');
    this.store.update(s => { const c = s.reviews[n]!.checklist.find(x => x.id === id)!; c.result = result; c.note = note; });
    if (result === 'fail') this.decide({ issue: n, door: 4, title: item.text, choice: 'não passou', outcome: 'adjusted', reason: note });
    this.change('review', n);
  }

  /** Manda o que não passou e as sugestões aceitas de volta para o Dev. */
  sendAdjustments(n: number) {
    if (!this.state.reviews[n]) throw new NotFound('Sem revisão.');
    const items = this.adjustments(n);
    if (!items) throw new Conflict('Nada para ajustar: marque um item como “não passou” ou aceite uma sugestão.');
    this.build(n, items);
  }

  /** O que a pessoa pediu para mudar na revisão, em texto para o Dev. */
  private adjustments(n: number): string | undefined {
    const r = this.state.reviews[n];
    if (!r) return undefined;
    return [
      ...r.checklist.filter(c => c.result === 'fail').map(c => `- Não passou: ${c.text}${c.note ? ` (${c.note})` : ''}`),
      ...r.suggestions.filter(x => x.decision === 'accepted').map(x => `- Sugestão aceita: ${x.text}`),
    ].join('\n') || undefined;
  }

  async openPR(n: number) {
    const r = this.state.reviews[n];
    const run = this.state.runs[n];
    if (!r || !run?.branch) throw new Conflict('Esta issue ainda não tem revisão.');
    const pending = r.checklist.filter(c => c.result !== 'pass');
    if (pending.length) throw new Conflict(`Faltam ${pending.length} itens do checklist passarem.`);
    const i = this.issue(n);
    await this.git.push(run.branch);
    const url = await this.github.createDraftPR({ head: run.branch, title: `#${n} ${i.title}`, body: prMarkdown(this.state, n) });
    this.store.update(s => { s.reviews[n]!.prUrl = url; s.backlog.week = s.backlog.week.filter(x => x !== n); });
    this.decide({ issue: n, door: 4, title: 'Prévia', choice: 'abriu o PR em rascunho', outcome: 'accepted' });
    const closed = await this.git.closeWorktree(run.branch); // a branch continua, no computador e no GitHub
    this.setRun(n, { phase: 'done', status: 'idle', note: `PR em rascunho: ${url}`, ...(closed && { worktree: undefined }) });
    return url;
  }
}

export function isShallow(i: Issue) {
  return i.body.trim().length < 160 && !/pronto quando|crit[eé]rios? de aceite/i.test(i.body);
}

export function proposalMarkdown(i: Issue, p: { problem: string; criteria: string[]; files: string[]; size: string; goal: string | null; answers: Record<string, string>; followUps?: FollowUp[]; questions: Array<{ id: string; text: string }> }) {
  const answered = [
    ...p.questions.filter(q => p.answers[q.id]).map(q => `- ${q.text} **${p.answers[q.id]}**`),
    ...(p.followUps ?? []).map(f => `- “${f.option}” ficou para a #${f.number}`),
  ];
  return [
    p.problem,
    '', '### Pronto quando', ...p.criteria.map(c => `- [ ] ${c}`),
    p.files.length ? `\n**Arquivos prováveis:** ${p.files.map(f => `\`${f}\``).join(', ')}` : '',
    `**Tamanho:** ${p.size}${p.goal ? ` · **Treina:** ${p.goal}` : ''}`,
    answered.length ? `\n### Decisões\n${answered.join('\n')}` : '',
    i.body ? `\n<details><summary>Descrição original</summary>\n\n${i.body}\n</details>` : '',
    '\n_Refinada com o cleandeski._',
  ].filter(x => x !== '').join('\n');
}

function prMarkdown(s: State, n: number) {
  const plan = s.plans[n];
  const r = s.reviews[n]!;
  const decisions = s.decisions.filter(d => d.issue === n).reverse();
  return [
    `Fecha #${n}`,
    plan ? `\n### Plano\n${plan.summary}\n${plan.steps.map((x, k) => `${k + 1}. ${x.title}`).join('\n')}` : '',
    `\n### Testado à mão\n${r.checklist.map(c => `- [x] ${c.text}`).join('\n')}`,
    decisions.length ? `\n### Decisões\n${decisions.map(d => `- ${d.title}: ${d.choice}${d.reason ? ` — “${d.reason}”` : ''}`).join('\n')}` : '',
  ].join('\n');
}
