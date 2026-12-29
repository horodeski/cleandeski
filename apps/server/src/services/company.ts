import { randomUUID } from 'node:crypto';
import {
  BuildDraft, PlanDraft, ProposalDraft, ReviewDraft, inDrawer, isResolved,
  type Decision, type FollowUp, type Issue, type Phase, type Plan, type PlanEdits, type ProposalEdits, type ReviewComment, type RoleId, type RunState, type Scenario, type Settings, type State,
} from '@cleandeski/shared';
import type { AgentRequest, AgentRunner } from '../agents/runner';
import { PROMPT, SYSTEM, standardsText } from '../agents/prompts';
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
    this.startClocks();
    const s = this.state;
    const stuck = new Set([
      ...Object.values(s.runs).filter(r => r.status === 'working').map(r => r.issue),
      ...Object.values(s.proposals).filter(p => p.status === 'refining').map(p => p.issue),
      ...Object.values(s.plans).filter(p => p.status === 'planning').map(p => p.issue),
    ]);
    for (const n of stuck) this.fail(n, s.runs[n]?.status === 'error' ? s.runs[n]!.note : 'O cleandeski foi reiniciado no meio do trabalho.');
  }

  /** Um estado salvo antes de existir a gaveta: vale a última mexida que ficou registrada. Sem nenhuma, conta a partir de agora. */
  private startClocks() {
    const s = this.state;
    const missing = s.issues.map(i => i.number).filter(n => !s.touched[n]);
    if (!missing.length) return;
    const last = (n: number) => [s.runs[n], s.proposals[n], s.plans[n], s.reviews[n]].map(x => x?.updatedAt ?? '')
      .concat(s.decisions.filter(d => d.issue === n).map(d => d.at)).sort().at(-1) || now();
    this.store.update(st => { for (const n of missing) st.touched[n] = last(n); });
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

  /** Avisa a interface. Se foi numa tarefa, alguém mexeu nela: ela volta para a Mesa, e a conta da gaveta recomeça. */
  private change(reason: string, issue?: number) {
    if (issue !== undefined) this.store.update(s => { s.touched[issue] = now(); delete s.shelved[issue]; });
    this.bus.emit({ topic: 'state', reason, issue });
  }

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
  /** Todo trabalho de agente passa por aqui: o que ele gastou fica guardado na issue. */
  private ask<T>(issue: number, req: Omit<AgentRequest<T>, 'onUsage'>): Promise<T> {
    const system = req.system + standardsText(this.state.settings.standards);
    return this.agents.run({ ...req, system, onUsage: spent => {
      if (!spent.costUsd && !spent.inputTokens && !spent.outputTokens) return; // caiu antes de chamar o modelo
      this.store.update(s => { s.usage.push({ ...spent, id: randomUUID(), at: now(), issue, role: req.role }); });
      this.change('usage', issue);
    } });
  }
  private progress(issue: number, role: RoleId) {
    return (text: string) => this.setRun(issue, { note: text }, { role, text });
  }

  /* ---------------- 0 · conectar e sincronizar ---------------- */
  async sync() {
    const issues = await this.github.listIssues();
    this.store.update(s => {
      // A que chegou agora, ou que a pessoa editou no GitHub, conta como mexida.
      for (const i of issues) {
        const old = s.issues.find(x => x.number === i.number);
        if (!s.touched[i.number] || (old && (old.title !== i.title || old.body !== i.body))) { s.touched[i.number] = now(); delete s.shelved[i.number]; }
      }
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

  /** Tarefa nova, escrita pela pessoa. Basta o título: entra no fim do backlog, e só vai para o PO se for para a fila. */
  async createTask(title: string, body = '') {
    if (!this.github.canWrite) throw new Conflict('Para criar issues, ponha um GITHUB_TOKEN no .env.');
    const created = await this.github.createIssue({ title, body });
    this.addToBacklog(created);
    this.decide({ issue: created.number, door: null, title: 'Nova tarefa', choice: `criou a #${created.number}`, outcome: 'accepted' });
    this.change('issue', created.number);
    return created;
  }

  /** Guarda a tarefa na gaveta sem esperar os dias. A que está com um agente anda sozinha, e fica na Mesa. */
  shelve(n: number) {
    this.issue(n);
    const run = this.state.runs[n];
    if (run?.status === 'working') throw new Conflict('Um agente está com esta tarefa. Guarde quando ele terminar.');
    if (run?.phase === 'done') throw new Conflict('Esta tarefa já tem PR.');
    if (inDrawer(this.state, n)) throw new Conflict('Esta tarefa já está na gaveta.');
    this.decide({ issue: n, door: null, title: 'Gaveta', choice: 'guardou na gaveta', outcome: 'accepted' });
    this.store.update(s => { s.shelved[n] = now(); });
    // Sem o número: guardar não é mexer na tarefa.
    this.change('drawer');
  }

  /** Puxa a tarefa da gaveta de volta para a Mesa. */
  pullBack(n: number) {
    this.issue(n);
    if (!inDrawer(this.state, n)) throw new Conflict('Esta tarefa já está na Mesa.');
    this.decide({ issue: n, door: null, title: 'Gaveta', choice: 'puxou de volta para a Mesa', outcome: 'accepted' });
    this.change('drawer', n);
  }

  private addToBacklog(created: Issue) {
    this.store.update(s => {
      if (!s.issues.some(i => i.number === created.number)) s.issues.push(created);
      if (!s.backlog.order.includes(created.number)) s.backlog.order.push(created.number);
    });
  }

  /** Leva uma opção de uma pergunta para uma issue nova, no fim do backlog. A opção deixa de poder ser escolhida. */
  async createFollowUp(door: 1 | 2, from: number, qid: string, option: string, title: string) {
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
    this.addToBacklog(created);
    this.store.update(s => {
      const target = s[list][from];
      if (!target) return;
      target.followUps = [...(target.followUps ?? []), { qid, option, number: created.number, title: created.title, url: created.url }];
      if (target.answers[qid] === option) delete target.answers[qid];
    });
    this.decide({ issue: from, door, title: q.text, choice: `levou “${option}” para a #${created.number}`, outcome: 'adjusted' });
    this.change('issue', from);
    this.change('issue', created.number);
    return created;
  }

  private notMoved(source: { followUps?: FollowUp[] }, qid: string, option: string) {
    const moved = source.followUps?.find(f => f.qid === qid && f.option === option);
    if (moved) throw new Conflict(`Esta opção já virou a #${moved.number}.`);
  }

  /* ---------------- porta 1 · refinar (PO) ---------------- */
  /** Manda as issues da fila para a Mesa: as rasas vão para o PO, e as que já estão claras, direto para o Tech Lead. */
  setWeek(issues: number[]) {
    const cap = this.state.settings.capacity;
    if (issues.length > cap) throw new Conflict(`A fila tem ${cap} vagas.`);
    issues.forEach(n => this.issue(n));
    const fresh = issues.filter(n => !this.state.backlog.week.includes(n));
    this.store.update(s => { s.backlog.week = issues; });
    this.decide({ issue: null, door: 1, title: 'Fila', choice: issues.map(n => `#${n}`).join(' '), outcome: 'accepted' });
    for (const n of fresh) this.start(n);
    this.change('week');
  }

  private start(n: number) {
    if (this.state.plans[n]) return;
    const status = this.state.proposals[n]?.status;
    if (status === 'pending' || status === 'refining') return; // já espera a pessoa, ou está a caminho
    if (this.enabled('po') && status !== 'accepted' && isShallow(this.issue(n))) this.refine(n);
    else this.plan(n);
  }

  private refine(n: number) {
    const i = this.issue(n);
    this.store.update(s => { s.proposals[n] = { issue: n, status: 'refining', title: i.title, observation: '', problem: '', criteria: ['…'], files: [], size: 'P', goal: null, questions: [], answers: {}, updatedAt: now() }; });
    this.setRun(n, { phase: 'refine', status: 'working', role: 'po', note: 'O PO está lendo a issue e o código' });
    this.background(n, async () => {
      const draft = await this.ask(n, { role: 'po', mode: 'read', model: this.model('po'), system: SYSTEM.po, prompt: PROMPT.refine(i, this.state.settings), schema: ProposalDraft, context: { issue: i, goals: this.state.settings.goals }, onProgress: this.progress(n, 'po') });
      this.store.update(s => { s.proposals[n] = { ...draft, issue: n, status: 'pending', answers: {}, updatedAt: now() }; });
      this.setRun(n, { status: 'waiting', note: 'Proposta pronta: espera você na porta 1' });
    });
  }

  answerProposal(n: number, qid: string, answer: string) {
    const p = this.state.proposals[n];
    if (!p) throw new NotFound('Sem proposta para esta issue.');
    if (!p.questions.some(q => q.id === qid)) throw new NotFound('Pergunta não encontrada.');
    this.notMoved(p, qid, answer);
    this.store.update(s => { s.proposals[n]!.answers[qid] = answer; });
    this.change('proposal', n);
  }

  async acceptProposal(n: number, edits: ProposalEdits = {}) {
    const p = this.state.proposals[n];
    if (!p || p.status !== 'pending') throw new Conflict('Esta proposta não está esperando você.');
    const final = { ...p, ...edits };
    const edited = Object.keys(edits).length > 0;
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
    this.decide({ issue: n, door: 1, title: 'Refinamento do PO', choice: edited ? 'aceitou com edição' : 'aceitou', outcome: edited ? 'adjusted' : 'accepted' });
    this.setRun(n, { phase: 'refine', status: 'idle', note: 'Refinada' });
    // Está na fila: segue direto para o Tech Lead. Se saiu dela, fica refinada no backlog.
    if (this.state.backlog.week.includes(n) && !this.state.plans[n]) this.plan(n);
  }

  /** Devolve a issue para o fim do backlog: ela sai da fila e libera a vaga. */
  returnToBacklog(n: number, reason?: string) {
    const p = this.state.proposals[n];
    if (!p || p.status !== 'pending') throw new Conflict('Esta proposta não está esperando você.');
    this.store.update(s => {
      s.proposals[n] = { ...p, status: 'discarded', updatedAt: now() };
      s.backlog.week = s.backlog.week.filter(x => x !== n);
      s.backlog.order = [...s.backlog.order.filter(x => x !== n), n];
    });
    this.decide({ issue: n, door: 1, title: 'Refinamento do PO', choice: 'devolveu ao backlog', outcome: 'rejected', reason });
    this.setRun(n, { status: 'idle', note: 'Devolvida ao backlog' });
  }

  /* ---------------- porta 2 · aprovar o plano (Tech Lead) ---------------- */
  plan(n: number, feedback?: string) {
    const i = this.issue(n);
    if (!this.enabled('tl')) { this.store.update(s => { s.plans[n] = { issue: n, status: 'approved', summary: 'Sem Tech Lead: o Dev segue a issue.', steps: [{ title: 'Implementar', detail: i.title }], questions: [], filesRead: 0, answers: {}, updatedAt: now() }; }); return this.build(n); }
    const { previous, earlier } = carried(this.state.plans[n]);
    this.store.update(s => { s.plans[n] = { issue: n, status: 'planning', previous, earlier, summary: '', steps: [{ title: '…', detail: '' }], questions: [], filesRead: 0, answers: {}, feedback, updatedAt: now() }; });
    this.setRun(n, { phase: 'plan', status: 'working', role: 'tl', note: 'O Tech Lead está lendo o código' });
    const proposal = this.state.proposals[n], redo = this.state.plans[n]!;
    this.background(n, () => this.atDesk(n, async desk => {
      const draft = await this.ask(n, { role: 'tl', mode: 'read', cwd: desk.dir, model: this.model('tl'), system: SYSTEM.tl, prompt: PROMPT.plan(i, proposal, redo), schema: PlanDraft, context: { issue: i }, onProgress: this.progress(n, 'tl') });
      this.store.update(s => { s.plans[n] = { ...draft, issue: n, status: 'pending', answers: {}, earlier: withFeedback(earlier, feedback), updatedAt: now() }; });
      this.setRun(n, { status: 'waiting', note: 'Plano pronto: espera você na porta 2' });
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

  /** O plano que espera a pessoa. */
  private pendingPlan(n: number) {
    const p = this.state.plans[n];
    if (!p || p.status !== 'pending') throw new Conflict('Este plano não está esperando você.');
    return p;
  }

  /** O plano que ela já pode aprovar: sem pergunta aberta. */
  private readyPlan(n: number) {
    const p = this.pendingPlan(n);
    const open = p.questions.filter(q => !isResolved(q, p));
    if (open.length) throw new Conflict(`Falta responder: ${open.map(q => q.text).join('; ')}`);
    return p;
  }

  /** Aprova com o que ela reescreveu na folha: é essa versão que o Dev e o QA recebem. */
  async approveEditedPlan(n: number, edits: PlanEdits = {}) {
    this.readyPlan(n);
    this.approvePlan(n, await this.editPlan(n, edits));
  }

  /** O Tech Lead refaz a partir da versão dela, e não da que ele escreveu. */
  async changeEditedPlan(n: number, feedback: string, edits: PlanEdits = {}) {
    this.pendingPlan(n);
    await this.editPlan(n, edits);
    this.requestPlanChanges(n, feedback);
  }

  /** Guarda o que ela reescreveu. O título e os critérios são da issue, então mudam no GitHub também. */
  private async editPlan(n: number, { title, criteria, ...plan }: PlanEdits) {
    const i = this.issue(n), p = this.state.proposals[n];
    const refined = criteria && p?.status === 'accepted' ? { ...p, criteria } : undefined;
    if (title !== undefined || refined) {
      const synced = i.body.includes(REFINED);
      const body = refined && (synced ? replaceCriteria(i.body, refined.criteria) : proposalMarkdown(i, refined));
      if (this.github.canWrite) await this.github.updateIssue(n, { ...(title !== undefined && { title }), ...(body !== undefined && { body }) });
      this.pendingPlan(n);
      this.store.update(s => {
        s.issues = s.issues.map(x => (x.number === n ? { ...x, title: title ?? x.title, body: synced && body !== undefined ? body : x.body } : x));
        const old = s.proposals[n];
        if (old?.status === 'accepted') s.proposals[n] = { ...old, title: title ?? old.title, criteria: refined?.criteria ?? old.criteria };
      });
    }
    this.store.update(s => { s.plans[n] = { ...s.plans[n]!, ...plan }; });
    return title !== undefined || Boolean(refined) || Object.keys(plan).length > 0;
  }

  approvePlan(n: number, edited = false) {
    const p = this.readyPlan(n);
    this.store.update(s => { s.plans[n] = { ...p, status: 'approved', updatedAt: now() }; });
    for (const q of p.questions) {
      const a = p.answers[q.id];
      if (!a) continue;
      const rec = q.recommended !== undefined ? q.options[q.recommended] : undefined;
      this.decide({ issue: n, door: 2, title: q.text, choice: a, outcome: rec === undefined || rec === a ? 'followed' : 'different' });
    }
    this.decide({ issue: n, door: 2, title: 'Plano do Tech Lead', choice: edited ? 'aprovou com edição' : 'aprovou', outcome: edited ? 'adjusted' : 'accepted' });
    this.build(n);
  }

  requestPlanChanges(n: number, feedback: string) {
    this.pendingPlan(n);
    this.decide({ issue: n, door: 2, title: 'Plano do Tech Lead', choice: 'pediu ajuste', outcome: 'adjusted', reason: feedback });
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
      const out = await this.ask(n, { role: 'dv', mode: 'write', cwd: desk.dir, model: this.model('dv'), system: SYSTEM.dv, prompt: PROMPT.build(i, this.state.proposals[n], plan, adjustments), schema: BuildDraft, context: { issue: i, plan }, onProgress: this.progress(n, 'dv') });
      this.setRun(n, { note: out.summary }, { role: 'dv', text: `${out.summary} · ${out.testsRun}` });
      await this.review(n, desk, plan, out, adjustments);
    }));
  }

  private async review(n: number, desk: Worktree, plan: Plan, built: BuildDraft, adjustments?: string) {
    const i = this.issue(n);
    this.setRun(n, { phase: 'review', status: 'working', role: 'qa', note: 'O QA está revisando o diff e rodando os testes' });
    const criteria = this.state.proposals[n]?.status === 'accepted' ? this.state.proposals[n]!.criteria : [];
    const diff = await this.git.diff(desk.dir, desk.base);
    const r = await this.ask(n, { role: 'qa', mode: 'test', cwd: desk.dir, model: this.model('qa'), system: SYSTEM.qa, prompt: PROMPT.review(i, this.state.proposals[n], plan, built, diff, adjustments), schema: ReviewDraft, context: { issue: i, criteria }, onProgress: this.progress(n, 'qa') });
    this.store.update(s => {
      s.reviews[n] = { issue: n, summary: r.summary, suggestions: r.suggestions, updatedAt: now(), prUrl: s.reviews[n]?.prUrl };
    });
    this.setRun(n, { phase: 'preview', status: 'waiting', role: 'qa', note: 'Revisão pronta: o PR espera você na porta 3' });
  }

  /* ---------------- porta 3 · revisar e abrir o PR (Dev e QA) ---------------- */
  decideReviewSuggestion(n: number, index: number, decision: 'accepted' | 'rejected', reason?: string) {
    const r = this.state.reviews[n];
    const sug = r?.suggestions[index];
    if (!r || !sug) throw new NotFound('Sugestão não encontrada.');
    this.store.update(s => { s.reviews[n]!.suggestions[index] = { ...sug, decision }; });
    this.decide({ issue: n, door: 3, title: sug.text, choice: decision === 'accepted' ? 'aceitou' : 'recusou', outcome: decision, reason });
    this.change('review', n);
  }

  /** O que o Dev mudou nesta issue, para a pessoa ler antes do PR. */
  async changes(n: number) {
    const branch = this.state.runs[n]?.branch;
    return branch ? this.git.changes(branch) : { files: [], uncommitted: false };
  }

  /** Comentário numa linha. Fica guardado até a pessoa mandar tudo para o Dev. */
  addComment(n: number, comment: Omit<ReviewComment, 'id'>) {
    this.openReview(n);
    const created = { ...comment, id: randomUUID() };
    this.store.update(s => { const r = s.reviews[n]!; r.comments = [...(r.comments ?? []), created]; });
    this.change('review', n);
    return created;
  }

  removeComment(n: number, id: string) {
    if (!this.openReview(n).comments?.some(c => c.id === id)) throw new NotFound('Comentário não encontrado.');
    this.store.update(s => { const r = s.reviews[n]!; r.comments = r.comments?.filter(c => c.id !== id); });
    this.change('review', n);
  }

  /** A revisão que espera a pessoa: antes do PR, e sem ninguém mexendo no código. */
  private openReview(n: number) {
    const r = this.state.reviews[n];
    if (!r) throw new NotFound('Sem revisão.');
    if (this.state.runs[n]?.phase !== 'preview') throw new Conflict('Esta revisão não está esperando você.');
    return r;
  }

  /** Manda de volta para o Dev as sugestões aceitas, os comentários nas linhas e o que a pessoa escreveu. */
  sendAdjustments(n: number, feedback?: string) {
    const { comments = [] } = this.openReview(n);
    this.store.update(s => { s.reviews[n]!.feedback = feedback; });
    const items = this.adjustments(n);
    if (!items) throw new Conflict('Nada para ajustar: aceite uma sugestão, comente uma linha ou escreva o que mudar.');
    if (feedback) this.decide({ issue: n, door: 3, title: 'Construção', choice: 'pediu ajuste', outcome: 'adjusted', reason: feedback });
    for (const c of comments) this.decide({ issue: n, door: 3, title: `Comentário em ${c.path}, linha ${c.line}`, choice: 'pediu ajuste', outcome: 'adjusted', reason: c.text });
    this.build(n, items);
  }

  /** O que a pessoa pediu para mudar na revisão, em texto para o Dev. */
  private adjustments(n: number): string | undefined {
    const r = this.state.reviews[n];
    if (!r) return undefined;
    return [
      ...(r.feedback ? [`- Ela pediu: ${r.feedback}`] : []),
      ...(r.comments ?? []).map(c => `- Ela comentou em ${c.path}, ${c.side === 'old' ? 'na linha removida' : 'linha'} ${c.line}${c.code.trim() ? ` (\`${c.code.trim()}\`)` : ''}: ${c.text}`),
      ...r.suggestions.filter(x => x.decision === 'accepted').map(x => `- Sugestão aceita: ${x.text}${x.why ? ` (${x.why})` : ''}`),
    ].join('\n') || undefined;
  }

  async openPR(n: number) {
    const r = this.state.reviews[n];
    const run = this.state.runs[n];
    if (!r || !run?.branch) throw new Conflict('Esta issue ainda não tem revisão.');
    if (run.phase !== 'preview') throw new Conflict(run.phase === 'done' ? 'Esta issue já tem PR.' : 'O Dev e o QA ainda estão com esta issue.');
    const i = this.issue(n);
    await this.git.push(run.branch);
    const url = await this.github.createDraftPR({ head: run.branch, title: `#${n} ${i.title}`, body: prMarkdown(this.state, n) });
    this.store.update(s => { s.reviews[n]!.prUrl = url; s.backlog.week = s.backlog.week.filter(x => x !== n); });
    this.decide({ issue: n, door: 3, title: 'Construção', choice: 'abriu o PR em rascunho', outcome: 'accepted' });
    const closed = await this.git.closeWorktree(run.branch); // a branch continua, no computador e no GitHub
    this.setRun(n, { phase: 'done', status: 'idle', note: `PR em rascunho: ${url}`, ...(closed && { worktree: undefined }) });
    return url;
  }
}

/** O que passa de uma versão do plano para a próxima. Se a tentativa parou com erro, vale o que ela já tinha recebido. */
function carried(old?: Plan): Pick<Plan, 'previous' | 'earlier'> {
  if (!old) return {};
  if (old.status !== 'pending') return { previous: old.previous, earlier: old.earlier };
  const answers = old.questions.filter(q => old.answers[q.id]).map(q => ({ question: q.text, answer: old.answers[q.id]! }));
  return {
    previous: { summary: old.summary, steps: old.steps, outOfScope: old.outOfScope },
    earlier: {
      decisions: [...(old.earlier?.decisions ?? []).filter(d => !answers.some(a => a.question === d.question)), ...answers],
      followUps: [...(old.earlier?.followUps ?? []), ...(old.followUps ?? [])],
    },
  };
}

/** O ajuste já entrou no plano novo, e fica guardado como decisão dela para o Dev e o QA. */
function withFeedback(earlier: Plan['earlier'], feedback?: string): Plan['earlier'] {
  if (!feedback) return earlier;
  return { decisions: [...(earlier?.decisions ?? []), { question: 'Ajuste pedido no plano', answer: feedback }], followUps: earlier?.followUps ?? [] };
}

export function isShallow(i: Issue) {
  return i.body.trim().length < 160 && !/pronto quando|crit[eé]rios? de aceite/i.test(i.body);
}

/** A última linha da descrição que o cleandeski escreve no GitHub. */
const REFINED = '_Refinada com o cleandeski._';
const criteriaText = (criteria: string[]) => ['### Pronto quando', ...criteria.map(c => `- [ ] ${c}`)].join('\n');

/** Troca só os critérios numa descrição já refinada: o que ela escreveu à mão no GitHub continua lá. */
function replaceCriteria(body: string, criteria: string[]) {
  return body.replace(/### Pronto quando(\r?\n- \[.\] .*)*/, () => criteriaText(criteria));
}

export function proposalMarkdown(i: Issue, p: { problem: string; criteria: string[]; rules?: string[]; scenarios?: Scenario[]; files: string[]; size: string; goal: string | null; answers: Record<string, string>; followUps?: FollowUp[]; questions: Array<{ id: string; text: string }> }) {
  const answered = [
    ...p.questions.filter(q => p.answers[q.id]).map(q => `- ${q.text} **${p.answers[q.id]}**`),
    ...(p.followUps ?? []).map(f => `- “${f.option}” ficou para a #${f.number}`),
  ];
  return [
    p.problem,
    '', criteriaText(p.criteria),
    p.rules?.length ? `\n### Regras de negócio\n${p.rules.map(r => `- ${r}`).join('\n')}` : '',
    p.scenarios?.length ? `\n### Cenários de teste\n${p.scenarios.map(c => `- **Dado** ${c.given}, **quando** ${c.when}, **então** ${c.then}`).join('\n')}` : '',
    p.files.length ? `\n**Arquivos prováveis:** ${p.files.map(f => `\`${f}\``).join(', ')}` : '',
    `**Tamanho:** ${p.size}${p.goal ? ` · **Treina:** ${p.goal}` : ''}`,
    answered.length ? `\n### Decisões\n${answered.join('\n')}` : '',
    i.body ? `\n<details><summary>Descrição original</summary>\n\n${i.body}\n</details>` : '',
    `\n${REFINED}`,
  ].filter(x => x !== '').join('\n');
}

function prMarkdown(s: State, n: number) {
  const plan = s.plans[n];
  const r = s.reviews[n]!;
  const decisions = s.decisions.filter(d => d.issue === n && d.door !== null).reverse();
  return [
    `Fecha #${n}`,
    plan ? `\n### Plano\n${plan.summary}\n${plan.steps.map((x, k) => `${k + 1}. ${x.title}`).join('\n')}` : '',
    `\n### Revisão do QA\n${r.summary}`,
    decisions.length ? `\n### Decisões\n${decisions.map(d => `- ${d.title}: ${d.choice}${d.reason ? ` — “${d.reason}”` : ''}`).join('\n')}` : '',
  ].join('\n');
}
