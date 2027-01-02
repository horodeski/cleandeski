import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { isAbsolute, relative, resolve } from 'node:path';
import {
  BuildDraft, DIGEST_HOUR, KICKOFF_CHOSEN, PO_WRITING, SKIPPABLE, STANDARD_LABEL, DRAWER_DAYS, PageDraft, PlanDraft, ProposalDraft, ROLE_INFO, ReviewDraft, KickoffDraft, STARTERS, WARN_AT, blockers, inBacklog, inDrawer, isDocPath, isResolved, nextAdr, parsePage, sectionOf, setMeta, slugOf, spentOn, statusOf,
  type Connection, type Decision, type DecisionDraft, type Dep, type DocDraft, type Docs, type FollowUp, type Issue, type KickoffAccept, type KickoffAnswers, type KickoffChanges, type KickoffSwap, type NewImage, type Notice, type Phase, type Plan, type PlanEdits, type ProposalEdits, type Review, type ReviewComment, type RoleId, type RunState, type Scenario, type Settings, type Standards, type State,
} from '@cleandeski/shared';
import { buildDelivery, codeSize } from './delivery';
import { OverBudget, type AgentRequest, type AgentRunner } from '../agents/runner';
import { KICKOFF_SYSTEM, PROMPT, SYSTEM, brief, imagesText, standardsText, type OtherIssue } from '../agents/prompts';
import type { GitHub } from '../github/github';
import type { Git, Worktree } from '../git/git';
import type { ImageStore } from '../store/imageStore';
import type { StateStore } from '../store/stateStore';
import type { EventBus } from '../events';
import { adrText, buildDocs, docsText } from './docs';
import { buildDoors } from './overview';
import { buildHarness, type HarnessInfo } from './harness';
import { NoSite, type Site, type SiteRunner } from './site';

const now = () => new Date().toISOString();
const slug = (t: string) => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);

const DAY = 86_400_000;
/** Por quantos dias um aviso fica guardado. */
const NOTICE_DAYS = 14;
/** De quanto em quanto tempo o login do Claude é conferido de novo. */
const LOGIN_TTL = 5 * 60_000;

const RESTARTED = 'O cleandeski foi reiniciado no meio do trabalho.';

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
    private images: ImageStore,
    /** Liga o site da tarefa para o QA testar no navegador. */
    private site: SiteRunner = NoSite,
  ) {}

  /** Liga o app a outro repositório: usado no fim da primeira vez, sem reiniciar o servidor. */
  reconnect(github: GitHub, git: Git, agents: AgentRunner) {
    this.github = github; this.git = git; this.agents = agents; this.login = undefined; this.syncError = undefined;
  }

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
    this.notify('error', n, `“${this.titleOf(n)}” parou: ${message}`);
  }

  private titleOf(n: number) { return this.state.issues.find(i => i.number === n)?.title ?? `Tarefa #${n}`; }

  /** Guarda um aviso para a pessoa. A web mostra na hora certa, onde ela escolheu. */
  private notify(kind: Notice['kind'], issue: number | null, text: string) {
    const since = Date.now() - NOTICE_DAYS * DAY;
    this.store.update(s => { s.notices = [...s.notices.filter(x => Date.parse(x.at) > since), { id: randomUUID(), at: now(), kind, issue, text }]; });
    this.bus.emit({ topic: 'state', reason: 'notice' }); // sem o número: avisar não é mexer na tarefa
  }

  /** Os avisos com hora marcada: a tarefa que acabou de ir para a gaveta e o resumo do dia. Roda de minuto em minuto. */
  tick(at = new Date()) {
    const s = this.state, last = Date.parse(s.clockAt ?? ''), t = at.getTime();
    const passed = (when: number) => last < when && when <= t; // na primeira vez, `last` é NaN e nada passou
    this.store.update(st => { st.clockAt = at.toISOString(); });
    for (const { number: n, title } of s.issues) {
      if (!s.shelved[n] && passed(Date.parse(s.touched[n] ?? '') + DRAWER_DAYS * DAY) && inDrawer(s, n, t)) this.notify('drawer', n, `“${title}” foi para a gaveta: ficou ${DRAWER_DAYS} dias sem ninguém mexer.`);
    }
    if (s.settings.prefs.digest && passed(new Date(at).setHours(DIGEST_HOUR, 0, 0, 0))) {
      const text = digestText(s, at);
      if (text) this.notify('digest', null, text);
    }
  }

  /** Ao iniciar, nenhum agente está rodando: o que ficou pela metade vira erro, em vez de esperar para sempre. */
  recover() {
    this.startClocks();
    this.store.update(st => { for (const d of Object.values(st.docs)) if (d.status === 'writing') { d.status = 'error'; d.error = RESTARTED; } if (st.kickoff?.status === 'working') st.kickoff = { ...st.kickoff, status: 'error', error: RESTARTED }; });
    const s = this.state;
    const stuck = new Set([
      ...Object.values(s.runs).filter(r => r.status === 'working').map(r => r.issue),
      ...Object.values(s.proposals).filter(p => p.status === 'refining').map(p => p.issue),
      ...Object.values(s.plans).filter(p => p.status === 'planning').map(p => p.issue),
    ]);
    for (const n of stuck) {
      const stopped = s.runs[n];
      this.fail(n, stopped?.status === 'error' ? stopped.note : RESTARTED);
      // O agente parou quando o servidor caiu, e não agora.
      if (stopped?.status === 'working') this.store.update(st => { const last = st.trail[n]?.at(-1); if (last?.status === 'error') last.at = stopped.updatedAt; });
    }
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
    if (run?.status !== 'error') throw new Conflict('Esta tarefa não parou com erro.');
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
      if (isNew && desk.cloneDirty) this.setRun(n, {}, { role: this.state.runs[n]!.role, text: 'O seu clone tem mudanças sem commit. Elas não entram nesta tarefa' });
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
    if (!i) throw new NotFound(`A tarefa #${n} não está aberta no GitHub.`);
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
      // Uma tarefa que já estava no meio do caminho fica sem tempo: começar a contar agora daria um número errado.
      const trail = s.trail[issue] ?? (prev.status === 'idle' ? [] : undefined);
      const last = trail?.at(-1);
      if (trail && next.phase !== 'done' && (last?.phase !== next.phase || last.status !== next.status)) s.trail[issue] = [...trail, { at: next.updatedAt, phase: next.phase, status: next.status }];
    });
    this.change('run', issue);
  }

  private model(role: RoleId) { return this.state.settings.roles[role]?.model ?? 'big'; }
  private enabled(role: RoleId) { return this.state.settings.roles[role]?.enabled !== false; }
  /** O que a pessoa tirou deste papel em Time, só dentro do que o papel deixa tirar. */
  private skip(role: RoleId) { return (this.state.settings.roles[role]?.skip ?? []).filter(k => SKIPPABLE[role].includes(k)); }
  /** Todo trabalho de agente passa por aqui: o que ele gastou fica guardado na issue. null: não é de uma tarefa. */
  private async ask<T>(issue: number | null, req: Omit<AgentRequest<T>, 'onUsage'>): Promise<T> {
    // Sem docs/, ou se o git não responder, o agente trabalha só com o código.
    const skip = this.skip(req.role);
    const docs = skip.includes('docs') ? '' : await this.git.readDocs().then(docsText, () => '');
    const system = req.system + (skip.includes('standards') ? '' : standardsText(this.state.settings.standards)) + docs;
    const budgetUsd = this.budgetLeft();
    if (budgetUsd <= 0) throw new Error(this.overLimit());
    const prompt = req.prompt + imagesText(issue === null ? [] : this.imagesOf(issue));
    return this.agents.run({ ...req, prompt, system, budgetUsd, skip, onUsage: spent => {
      if (!spent.costUsd && !spent.inputTokens && !spent.outputTokens) return; // caiu antes de chamar o modelo
      const { limitUsd, warn } = this.state.settings.prefs, before = spentOn(this.state.usage);
      this.store.update(s => { s.usage.push({ ...spent, id: randomUUID(), at: now(), issue, role: req.role }); });
      if (warn && before < limitUsd * WARN_AT && before + spent.costUsd >= limitUsd * WARN_AT) this.notify('budget', null, `Os agentes já usaram ${usd(before + spent.costUsd)} de ${usd(limitUsd)} hoje.`);
      this.change('usage', issue ?? undefined);
    } }).catch(e => { throw e instanceof OverBudget ? new Error(this.overLimit()) : e; });
  }
  /** As imagens que ela juntou à tarefa, com o caminho no disco. Uma que sumiu da pasta fica de fora. */
  private imagesOf(n: number) { return (this.state.images[n] ?? []).flatMap(i => { const path = this.images.path(i.file); return path ? [{ name: i.name, path }] : []; }); }
  image(file: string) {
    const img = this.images.read(file);
    if (!img) throw new NotFound('Esta imagem não está mais no seu computador.');
    return img;
  }
  private budgetLeft() { return this.state.settings.prefs.limitUsd - spentOn(this.state.usage); }
  private overLimit() { return `O limite de gasto de hoje, ${usd(this.state.settings.prefs.limitUsd)}, acabou. Aumente em Preferências, ou tente de novo amanhã.`; }
  private progress(issue: number, role: RoleId) {
    return (text: string) => this.setRun(issue, { note: text }, { role, text });
  }

  /* ---------------- 0 · conectar e sincronizar ---------------- */
  /** O que deu errado na última leitura do GitHub. */
  private syncError?: string;
  private login?: { at: number; ok: Promise<boolean> };

  /** Como estão o GitHub, o Claude e o clone. O login do Claude fica guardado por alguns minutos: conferir abre um processo. */
  async connection(): Promise<Connection> {
    const branch = await this.git.readDocs().then(d => d.branch, () => null);
    if (this.agents.kind === 'mock') return { branch, github: { status: 'mock' }, claude: { status: 'mock' } };
    if (!this.login || Date.now() - this.login.at > LOGIN_TTL) this.login = { at: Date.now(), ok: this.agents.loggedIn() };
    const problem = this.syncError ?? (this.github.canWrite ? undefined : 'Falta o GITHUB_TOKEN no .env.');
    return {
      branch,
      github: problem ? { status: 'error', note: problem } : { status: 'ok' },
      claude: await this.login.ok ? { status: 'ok' } : { status: 'error', note: 'O login do Claude Code não respondeu.' },
    };
  }

  async sync() {
    this.login = undefined;
    const issues = await this.github.listIssues().catch(e => { this.syncError = e instanceof Error ? e.message : String(e); throw e; });
    this.syncError = undefined;
    // Na primeira leitura, tudo é novo: não há o que avisar.
    const known = this.state.syncedAt ? new Set(this.state.issues.map(i => i.number)) : undefined;
    const waiting = Object.keys(this.state.deps).map(Number).filter(n => blockers(this.state, n).length);
    const ended = (n: number) => this.state.deps[n]!.filter(d => !d.freed && !issues.some(i => i.number === d.issue)).map(d => `#${d.issue}`);
    const freed = waiting.filter(n => issues.some(i => i.number === n)).map(n => ({ n, ended: ended(n) }));
    this.store.update(s => {
      // A que chegou agora, ou que a pessoa editou no GitHub, conta como mexida.
      for (const i of issues) {
        const old = s.issues.find(x => x.number === i.number);
        if (!s.touched[i.number] || (old && (old.title !== i.title || old.body !== i.body || (old.notes && old.notes.join('\n') !== i.notes?.join('\n'))))) { s.touched[i.number] = now(); delete s.shelved[i.number]; }
      }
      s.issues = issues;
      const open = new Set(issues.map(i => i.number));
      s.backlog.order = [...s.backlog.order.filter(n => open.has(n)), ...issues.map(i => i.number).filter(n => !s.backlog.order.includes(n))];
      s.backlog.week = s.backlog.week.filter(n => open.has(n));
      s.deps = Object.fromEntries(Object.entries(s.deps).filter(([n]) => open.has(Number(n))).map(([n, list]) => [n, list.filter(d => open.has(d.issue))] as const).filter(([, list]) => list.length));
      s.syncedAt = now();
    });
    if (known) for (const i of issues) if (!known.has(i.number)) this.notify('new', i.number, `“${i.title}” chegou do GitHub e entrou no backlog.`);
    for (const { n, ended } of freed) if (ended.length && !blockers(this.state, n).length) this.notify(this.state.plans[n] ? 'plan' : 'new', n, `“${this.titleOf(n)}” já pode seguir: ${ended.join(' e ')} ${ended.length === 1 ? 'terminou' : 'terminaram'}. Atualize o seu clone antes.`);
    this.change('sync');
    return { issues: issues.length, shallow: issues.filter(isShallow).length };
  }

  updateSettings(patch: Partial<Settings>) {
    // O Dev não desliga, e cada papel só tira o que pode tirar.
    const roles = Object.fromEntries(Object.entries(patch.roles ?? {}).map(([r, v]) => [r, { ...v, enabled: r === 'dv' ? true : v.enabled, skip: [...new Set(v.skip ?? [])].filter(k => SKIPPABLE[r as RoleId].includes(k)) }]));
    this.store.update(s => { s.settings = { ...s.settings, ...patch, roles: { ...s.settings.roles, ...roles } }; });
    this.change('settings');
    return this.state.settings;
  }

  /** Tarefa nova, escrita pela pessoa. Basta o título: entra no backlog, e só vai para o PO quando a pessoa levar. */
  async createTask(title: string, body = '', images: NewImage[] = []) {
    if (!this.github.canWrite) throw new Conflict('Para criar tarefas, ponha um GITHUB_TOKEN no .env.');
    // As imagens vêm antes: se uma não serve, a tarefa não chega a ser criada. Para o GitHub, vai só o texto.
    const saved = this.images.save(images);
    const created = await this.github.createIssue({ title, body }).catch(e => { this.images.remove(saved); throw e; });
    if (saved.length) this.store.update(s => { s.images[created.number] = saved; });
    this.addToBacklog(created);
    this.decide({ issue: created.number, door: null, title: 'Nova tarefa', choice: `criou a #${created.number}`, outcome: 'accepted' });
    this.change('issue', created.number);
    return created;
  }

  /* ---------------- por onde começar (projeto novo) ---------------- */
  /** Ela contou o que quer construir: o Tech Lead propõe a arquitetura, os padrões e as primeiras tarefas. Nada é criado aqui. */
  startKickoff(answers: KickoffAnswers) {
    this.notCreating();
    this.store.update(s => { s.kickoff = { status: 'working', answers, note: 'O Tech Lead está lendo as suas respostas', created: [], updatedAt: now() }; });
    this.runKickoff();
  }

  /** Refaz a partir da versão dela, e não da que o agente escreveu. */
  adjustKickoff(feedback: string, edits: KickoffAccept) {
    this.notCreating();
    const k = this.state.kickoff;
    if (k?.status !== 'pending' || !k.draft) throw new Conflict('Esta proposta não está esperando você.');
    const mine = this.recordKickoffEdits(edits);
    this.store.update(s => { s.kickoff = { ...k, ...mine, status: 'working', feedback, note: 'O Tech Lead está refazendo as sugestões', updatedAt: now() }; });
    this.decide({ issue: null, door: null, title: 'Começo do projeto', choice: 'pediu ajuste', outcome: 'adjusted', reason: feedback });
    this.runKickoff();
  }

  /** O que ela mudou na folha vai para o diário: a tecnologia trocada, o padrão reescrito e a tarefa que ficou de fora. Devolve a versão dela. */
  private recordKickoffEdits({ standards, tasks, stack }: KickoffAccept) {
    const { draft, swaps = [] } = this.state.kickoff!, was = draft!;
    const fresh = swapsOf(was.stack, stack);
    for (const w of fresh) this.decide({ issue: null, door: null, title: `Tecnologia: ${w.from}`, choice: `trocou por ${w.to}`, outcome: 'different' });
    for (const f of Object.keys(STANDARD_LABEL) as Array<keyof Standards>)
      if (standards[f] !== was.standards[f].trim()) this.decide({ issue: null, door: null, title: `Padrão: ${STANDARD_LABEL[f]}`, choice: 'editou', outcome: 'adjusted' });
    const out = was.tasks.filter(t => !tasks.some(x => x.title === t.title));
    if (out.length) this.decide({ issue: null, door: null, title: 'Primeiras tarefas', choice: `deixou de fora: ${out.map(t => t.title).join('; ')}`, outcome: 'rejected' });
    const next = { ...was, standards, tasks, stack: stack?.map(t => (fresh.some(w => w.to === t.name) ? { ...t, why: KICKOFF_CHOSEN } : t)) ?? was.stack };
    return { draft: next, swaps: [...swaps, ...fresh].filter(w => next.stack.some(t => t.name === w.to)) };
  }

  retryKickoff() {
    this.notCreating();
    if (this.state.kickoff?.status !== 'error') throw new Conflict('A proposta não parou com erro.');
    this.store.update(s => { s.kickoff = { ...s.kickoff!, status: 'working', error: undefined, note: 'O Tech Lead está tentando de novo', updatedAt: now() }; });
    this.runKickoff();
  }

  private runKickoff() {
    const { answers, draft, feedback, swaps } = this.state.kickoff!;
    const redo = draft && feedback ? { draft, feedback, swaps } : undefined;
    const set = (patch: Partial<NonNullable<State['kickoff']>>) => { this.store.update(s => { if (s.kickoff) s.kickoff = { ...s.kickoff, ...patch, updatedAt: now() }; }); this.change('kickoff'); };
    this.change('kickoff');
    this.background(undefined, async () => {
      try {
        const next = await this.ask(null, { role: 'tl', mode: 'read', model: this.model('tl'), system: KICKOFF_SYSTEM, prompt: PROMPT.kickoff(answers, redo), schema: KickoffDraft, context: { kickoff: answers, redo }, onProgress: note => set({ note: note === PO_WRITING ? 'Escrevendo as sugestões' : note }) });
        set({ status: 'pending', draft: next, feedback: undefined, note: undefined, error: undefined,
          ...(redo && { swaps: swaps?.filter(w => next.stack.some(t => t.name === w.to)).map(w => ({ ...w, settled: true })), redone: { feedback: redo.feedback, changed: kickoffChanges(redo.draft, next) } }) });
        this.notify('plan', null, 'As sugestões para começar o projeto esperam você.');
      } catch (e) {
        const error = e instanceof Error ? e.message : String(e);
        set({ status: 'error', error, note: undefined });
        this.notify('error', null, `As sugestões para começar o projeto pararam: ${error}`);
      }
    });
  }

  private creating = false;
  private notCreating() {
    if (this.creating) throw new Conflict('As tarefas ainda estão sendo criadas.');
    if (this.state.kickoff?.status === 'working') throw new Conflict('O Tech Lead ainda está escrevendo a proposta.');
  }

  /** Ela aceitou: guarda os padrões, com as tecnologias que ela trocou, e cria as tarefas que ficaram, em ordem. Se o GitHub falhar no meio, o que falta continua na proposta. */
  async acceptKickoff(edits: KickoffAccept) {
    const { standards, tasks } = edits;
    this.notCreating();
    const k = this.state.kickoff;
    if (k?.status !== 'pending' || !k.draft) throw new Conflict('Esta proposta não está esperando você.');
    if (tasks.length && !this.github.canWrite) throw new Conflict('Para criar tarefas, ponha um GITHUB_TOKEN no .env.');
    const was = k.draft, kept = edits.stack ?? was.stack;
    const unsettled = [...(k.swaps ?? []).filter(w => !w.settled), ...swapsOf(was.stack, edits.stack)].filter(w => kept.some(t => t.name === w.to));
    const final = withSwaps(standards, unsettled);
    this.creating = true;
    try {
      const edited = unsettled.length > 0 || JSON.stringify(tasks) !== JSON.stringify(was.tasks) || Object.entries(standards).some(([f, v]) => v !== was.standards[f as keyof typeof was.standards].trim());
      const mine = this.recordKickoffEdits(edits);
      this.store.update(s => { s.settings.standards = final; s.kickoff = { ...s.kickoff!, ...mine }; });
      for (const t of tasks) {
        const { number } = await this.createTask(t.title, t.body);
        this.store.update(s => { const x = s.kickoff!; x.created.push(number); x.draft!.tasks.shift(); });
        // As sugestões falam pelo título: aqui ele vira o número das que já foram criadas.
        const made = this.state.issues.filter(i => i.number !== number && this.state.kickoff!.created.includes(i.number));
        this.setDeps(number, made.filter(i => t.after?.includes(i.title)).map(i => ({ issue: i.number })));
      }
      this.store.update(s => { s.kickoff = { ...s.kickoff!, status: 'done', updatedAt: now() }; });
      this.decide({ issue: null, door: null, title: 'Começo do projeto', choice: edited ? 'aceitou com edição' : 'aceitou', outcome: edited ? 'adjusted' : 'accepted' });
      return { created: this.state.kickoff!.created };
    } finally { this.creating = false; this.change('kickoff'); }
  }

  /** Guarda a tarefa na gaveta sem esperar os dias. A que está com um agente anda sozinha, e fica na Mesa. */
  shelve(n: number) {
    this.issue(n);
    const run = this.state.runs[n];
    if (run?.status === 'working') throw new Conflict('Um agente está com esta tarefa. Guarde quando ele terminar.');
    if (run?.phase === 'done') throw new Conflict('Esta tarefa já tem PR.');
    if (inBacklog(this.state, n)) throw new Conflict('Esta tarefa ainda está no backlog.');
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

  /* ---------------- dependências ---------------- */
  /** O que o Tech Lead marcou. Só valem tarefas abertas, sem dar a volta; a que a pessoa já tirou continua tirada. */
  private setDeps(n: number, list: Dep[]) {
    const s = this.state, kept = (s.deps[n] ?? []).filter(d => d.freed);
    const waitsFor = (from: number, seen = new Set<number>()): boolean => from === n || (!seen.has(from) && (seen.add(from), blockers(s, from).some(d => waitsFor(d.issue, seen))));
    const fresh = list.filter((d, i) => s.issues.some(x => x.number === d.issue) && !kept.some(k => k.issue === d.issue) && list.findIndex(x => x.issue === d.issue) === i && !waitsFor(d.issue));
    this.store.update(st => { if (kept.length + fresh.length) st.deps[n] = [...kept, ...fresh]; else delete st.deps[n]; });
  }

  /** A pessoa diz que esta tarefa não precisa esperar a outra. */
  freeDep(n: number, on: number) {
    this.issue(n);
    if (!blockers(this.state, n).some(d => d.issue === on)) throw new Conflict(`A #${n} não está esperando a #${on}.`);
    this.store.update(s => { s.deps[n] = s.deps[n]!.map(d => (d.issue === on ? { ...d, freed: true } : d)); });
    this.decide({ issue: n, door: null, title: `Esperar a #${on}`, choice: 'tirou a dependência', outcome: 'different' });
    this.change('deps', n);
  }

  /** A tarefa só começa depois que as outras terminarem. */
  private notBlocked(n: number) {
    const on = blockers(this.state, n).map(d => `#${d.issue}`);
    if (on.length) throw new Conflict(`A #${n} só começa depois que ${on.join(' e ')} ${on.length === 1 ? 'terminar' : 'terminarem'}.`);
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
    if (!this.github.canWrite) throw new Conflict('Para criar tarefas, ponha um GITHUB_TOKEN no .env.');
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
  /** Leva tarefas do backlog para a Mesa. A pessoa pediu o Refinar: o PO começa por todas, mesmo pelas que já estão claras. */
  takeToRefine(issues: number[]) {
    const ns = [...new Set(issues)];
    for (const n of ns) { this.issue(n); if (!inBacklog(this.state, n)) throw new Conflict(`A #${n} já saiu do backlog.`); this.notBlocked(n); }
    this.store.update(s => { s.backlog.week = [...s.backlog.week.filter(n => !ns.includes(n)), ...ns]; });
    for (const n of ns) {
      this.decide({ issue: n, door: 1, title: 'Backlog', choice: 'levou para o Refinar', outcome: 'accepted' });
      if (this.enabled('po')) this.refine(n); else this.plan(n);
    }
  }

  /** Manda as issues da fila para a Mesa: as rasas vão para o PO, e as que já estão claras, direto para o Tech Lead. */
  setWeek(issues: number[]) {
    issues.forEach(n => this.issue(n));
    const fresh = issues.filter(n => !this.state.backlog.week.includes(n));
    fresh.forEach(n => this.notBlocked(n));
    this.store.update(s => { s.backlog.week = issues; });
    this.decide({ issue: null, door: 1, title: 'Mesa', choice: issues.map(n => `#${n}`).join(' '), outcome: 'accepted' });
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
    this.store.update(s => { s.proposals[n] = { issue: n, status: 'refining', title: i.title, observation: '', problem: '', criteria: ['…'], files: [], size: 'P', questions: [], answers: {}, updatedAt: now() }; });
    this.setRun(n, { phase: 'refine', status: 'working', role: 'po', note: 'O PO está lendo a tarefa e o código' });
    this.background(n, async () => {
      const draft = await this.ask(n, { role: 'po', mode: 'read', model: this.model('po'), system: SYSTEM.po, prompt: PROMPT.refine(i), schema: ProposalDraft, context: { issue: i }, onProgress: this.progress(n, 'po') });
      this.store.update(s => { s.proposals[n] = { ...draft, issue: n, status: 'pending', answers: {}, updatedAt: now() }; });
      this.setRun(n, { status: 'waiting', note: 'Proposta pronta: espera você na porta 1' });
      this.notify('question', n, draft.questions.length ? `O PO tem ${count(draft.questions.length, 'pergunta', 'perguntas')} sobre “${draft.title}”.` : `O PO refinou “${draft.title}” e espera a sua resposta.`);
    });
  }

  answerProposal(n: number, qid: string, answer: string) {
    const p = this.state.proposals[n];
    if (!p) throw new NotFound('Sem proposta para esta tarefa.');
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

  /** Devolve a issue para o fim do backlog: ela sai da Mesa. */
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
    if (!this.enabled('tl')) { this.store.update(s => { s.plans[n] = { issue: n, status: 'approved', summary: 'Sem Tech Lead: o Dev segue a tarefa.', steps: [{ title: 'Implementar', detail: i.title }], questions: [], filesRead: 0, answers: {}, updatedAt: now() }; }); return this.build(n); }
    const { previous, earlier } = carried(this.state.plans[n]);
    this.store.update(s => { s.plans[n] = { issue: n, status: 'planning', previous, earlier, summary: '', steps: [{ title: '…', detail: '' }], questions: [], filesRead: 0, answers: {}, feedback, updatedAt: now() }; });
    this.setRun(n, { phase: 'plan', status: 'working', role: 'tl', note: 'O Tech Lead está lendo o código' });
    const proposal = this.state.proposals[n], redo = this.state.plans[n]!;
    this.background(n, () => this.atDesk(n, async desk => {
      const draft = await this.ask(n, { role: 'tl', mode: 'read', cwd: desk.dir, model: this.model('tl'), system: SYSTEM.tl, prompt: PROMPT.plan(i, proposal, redo, this.others(n)), schema: PlanDraft, context: { issue: i }, onProgress: this.progress(n, 'tl') });
      this.store.update(s => { s.plans[n] = { ...draft, issue: n, status: 'pending', answers: {}, earlier: withFeedback(earlier, feedback), updatedAt: now() }; });
      // Sem a lista, vale o que já estava marcado.
      if (draft.dependsOn) this.setDeps(n, draft.dependsOn);
      await this.propose(n, draft.decision);
      this.setRun(n, { status: 'waiting', note: 'Plano pronto: espera você na porta 2' });
      if (draft.questions.length) this.notify('question', n, `O Tech Lead tem ${count(draft.questions.length, 'pergunta', 'perguntas')} sobre o plano de “${this.titleOf(n)}”.`);
      else if (blockers(this.state, n).length) this.notify('plan', n, `O plano de “${this.titleOf(n)}” está pronto, mas espera ${blockers(this.state, n).map(d => `#${d.issue}`).join(' e ')} terminar.`);
      else this.notify('plan', n, `O plano de “${this.titleOf(n)}” espera o seu ok.`);
    }));
  }

  /** As outras tarefas abertas, para o Tech Lead dizer de quais esta depende. */
  private others(n: number): OtherIssue[] {
    const s = this.state;
    return s.issues.filter(i => i.number !== n).map(i => ({
      number: i.number, title: i.title,
      where: s.runs[i.number]?.phase === 'done' ? 'com PR aberto, ainda fora do código' : inBacklog(s, i.number) ? 'ainda não começou' : 'em andamento',
      known: s.deps[n]?.find(d => d.issue === i.number),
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
    this.notBlocked(n);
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
    this.setRun(n, { phase: 'build', status: 'working', role: 'dv', note: 'Abrindo a pasta desta tarefa' });
    this.background(n, () => this.atDesk(n, async desk => {
      this.setRun(n, { note: 'Preparando a pasta e as dependências' });
      await this.git.prepare(desk.dir);
      this.setRun(n, { note: adjustments ? 'O Dev está fazendo os ajustes' : 'O Dev está implementando' });
      const out = await this.ask(n, { role: 'dv', mode: 'write', cwd: desk.dir, model: this.model('dv'), system: SYSTEM.dv, prompt: PROMPT.build(i, this.state.proposals[n], plan, adjustments), schema: BuildDraft, context: { issue: i, plan }, onProgress: this.progress(n, 'dv') });
      this.setRun(n, { note: out.summary }, { role: 'dv', text: `${out.summary} · ${out.testsRun}` });
      await this.document(n, out.docs);
      await this.review(n, desk, plan, out, adjustments);
    }));
  }

  private async review(n: number, desk: Worktree, plan: Plan, built: BuildDraft, adjustments?: string) {
    const i = this.issue(n);
    this.setRun(n, { phase: 'review', status: 'working', role: 'qa', note: 'O QA está revisando o diff e rodando os testes' });
    const criteria = this.state.proposals[n]?.status === 'accepted' ? this.state.proposals[n]!.criteria : [];
    const diff = await this.git.diff(desk.dir, desk.base);
    // O cleandeski liga o site da tarefa, e não o agente. O QA só recebe o endereço local.
    let site: Site | undefined, note: string | undefined;
    if (this.skip('qa').includes('e2e')) note = 'Você tirou o testar no navegador do QA em Time.';
    else {
      this.setRun(n, { note: 'Ligando o site da tarefa para o QA testar' });
      const on = await this.site.start(desk.dir);
      if ('error' in on) note = on.error; else site = on;
    }
    this.setRun(n, { note: site ? 'O QA está testando no navegador' : 'O QA está revisando o diff e rodando os testes' });
    let r: ReviewDraft;
    try {
      r = await this.ask(n, { role: 'qa', mode: 'test', cwd: desk.dir, model: this.model('qa'), system: SYSTEM.qa, prompt: PROMPT.review(i, this.state.proposals[n], plan, built, diff, adjustments, site ? { url: site.url } : { why: note! }), schema: ReviewDraft, env: site && { BASE_URL: site.url }, context: { issue: i, criteria, site: site?.url }, onProgress: this.progress(n, 'qa') });
    } finally { site?.stop(); }
    const checks = site ? (r.e2e ?? []).map(c => ({ ...c, shot: this.keepShot(desk.dir, c.shot, n) })) : [];
    this.store.update(s => {
      s.reviews[n] = { issue: n, summary: r.summary, suggestions: r.suggestions, updatedAt: now(), prUrl: s.reviews[n]?.prUrl, e2e: { url: site?.url, note, checks } };
    });
    this.setRun(n, { phase: 'preview', status: 'waiting', role: 'qa', note: 'Revisão pronta: o PR espera você na porta 3' });
    this.notify('pr', n, `O QA revisou “${this.titleOf(n)}”. Falta você abrir o PR.`);
  }

  /** A captura de uma falha vai para as imagens da tarefa: a pasta da tarefa some quando ela acaba. Só PNG de dentro da pasta. */
  private keepShot(dir: string, shot: string | undefined, n: number): string | undefined {
    if (!shot) return undefined;
    const file = resolve(dir, shot), rel = relative(dir, file);
    if (!rel || rel.startsWith('..') || isAbsolute(rel) || !file.endsWith('.png') || !existsSync(file)) return undefined;
    try { return this.images.save([{ name: `Teste da #${n}.png`, data: readFileSync(file).toString('base64') }])[0]?.file; } catch { return undefined; }
  }

  /* ---------------- documentação (docs/) ---------------- */
  async docs(): Promise<Docs> { return buildDocs(this.state, await this.git.readDocs()); }
  /** A tela Harness: só leitura. Sem docs/, ou se o git não responder, mostra o resto. */
  async harness(info: HarnessInfo) { return buildHarness(this.state, await this.git.readDocs().catch(() => null), info); }

  /** Uma gravação por página de cada vez: um clique duplo não vira dois commits. */
  private saving = new Set<string>();
  private async once<T>(path: string, fn: () => Promise<T>): Promise<T> {
    if (this.saving.has(path)) throw new Conflict('Esta página já está sendo salva.');
    this.saving.add(path);
    try { return await fn(); } finally { this.saving.delete(path); }
  }
  private async file(path: string) { return (await this.git.readDocs()).files.find(f => f.path === path); }
  private dropDoc(path: string) { this.store.update(s => { delete s.docs[path]; }); }
  private setDoc(path: string, patch: Partial<DocDraft>) {
    this.store.update(s => { const d = s.docs[path]; if (d) s.docs[path] = { ...d, ...patch, updatedAt: now() }; });
    this.change('docs');
  }

  /** O plano trouxe uma decisão nova: ela espera a pessoa, fora do repositório. Refazer o plano troca a proposta anterior. */
  private async propose(issue: number, decision?: DecisionDraft) {
    const old = Object.values(this.state.docs).find(d => d.issue === issue && d.kind === 'new' && d.status !== 'rejected');
    const files = decision && !old ? (await this.git.readDocs().catch(() => ({ files: [] }))).files.map(f => f.path) : [];
    this.store.update(s => {
      if (old) delete s.docs[old.path];
      if (!decision) return;
      const number = /^adr\/(\d+)/.exec(old?.path ?? '')?.[1] ?? nextAdr([...files, ...Object.keys(s.docs)]);
      const path = `adr/${number}-${slugOf(decision.title) || 'decisao'}.md`;
      s.docs[path] = { path, role: 'tl', issue, kind: 'new', status: 'pending', text: adrText(number, decision, issue), updatedAt: now() };
    });
  }

  /** As páginas que o Dev escreveu ao implementar: esperam a pessoa, fora do repositório. Refazer a construção troca as dele. */
  private async document(issue: number, pages: BuildDraft['docs'] = []) {
    if (!pages.length) return;
    // Sem ler o docs/, não dá para saber se a página é nova: a entrega segue, e o diário da tarefa conta.
    const folder = await this.git.readDocs().catch(() => null);
    const lost: string[] = [];
    this.store.update(s => {
      for (const p of pages) {
        const path = p.path.replace(/^\.?\/?(docs\/)?/, ''), old = s.docs[path], file = folder?.files.find(f => f.path === path);
        // As decisões são do Tech Lead, e a página que outra tarefa deixou esperando não se perde.
        if (!folder || !isDocPath(path) || sectionOf(path) === 'Decisões' || !p.text.trim() || (old && (old.issue !== issue || old.role !== 'dv' || old.status === 'writing'))) { lost.push(p.path); continue; }
        if (old?.status === 'rejected') continue; // ela já disse não
        let text = `${p.text.trim()}\n`;
        if (!file) text = setMeta(text, { autor: 'Dev', tarefa: issue });
        else if (!parsePage(text).head && parsePage(file.text).head) text = `${parsePage(file.text).head}\n${text}`;
        if (file?.text.trim() === text.trim()) { delete s.docs[path]; continue; }
        s.docs[path] = { path, role: 'dv', issue, kind: file ? 'review' : 'new', status: 'pending', text, rev: file?.rev, updatedAt: now() };
      }
    });
    if (lost.length) this.setRun(issue, {}, { role: 'dv', text: `Não deu para guardar na Documentação: ${lost.join(', ')}` });
    this.change('docs');
  }

  /** A pessoa aceita ou recusa o que um agente escreveu. Só o aceite vira commit. Diz se o plano vai ser refeito. */
  decideDoc(path: string, choice: 'accept' | 'reject') {
    return this.once(path, async () => {
      const draft = this.state.docs[path], file = await this.file(path), accept = choice === 'accept';
      const open = draft ? draft.status === 'pending' : file && statusOf(path, parsePage(file.text).meta) === 'proposta';
      if (!open) throw new Conflict('Esta página não está esperando você.');
      const isDecision = sectionOf(path) === 'Decisões';
      const text = isDecision ? setMeta(draft?.text ?? file!.text, { status: accept ? 'aceita' : 'recusada' }) : draft?.text ?? file!.text;
      if (accept || !draft) {
        if (draft && file?.rev !== draft.rev) throw new Conflict('Esta página mudou no repositório depois que o agente leu. Peça de novo.');
        await this.git.commitDocs([{ path, text }], `docs: ${file ? 'atualiza' : 'adiciona'} ${path}`);
        this.dropDoc(path);
      } else if (draft.kind === 'new') this.setDoc(path, { status: 'rejected', text });
      else this.dropDoc(path);
      const issue = draft?.issue ?? null;
      this.decide({ issue, door: null, title: `docs/${path}`, choice: accept ? 'aceitou' : 'recusou', outcome: accept ? 'accepted' : 'rejected' });
      const replan = !accept && draft?.role === 'tl' && draft.kind === 'new' && this.state.plans[draft.issue]?.status === 'pending';
      if (replan) this.requestPlanChanges(draft.issue, `Ela recusou a decisão “${parsePage(text).title}”. Refaça essa parte do plano sem ela.`);
      this.change('docs');
      return { replan };
    });
  }

  /** O agente reescreve a proposta com o que a pessoa pediu, e ela volta a esperar. */
  async adjustDoc(path: string, feedback: string) {
    const file = await this.file(path);
    let draft = this.state.docs[path];
    if (!draft && file) {
      const { meta } = parsePage(file.text), issue = Number(meta.tarefa?.replace('#', ''));
      if (statusOf(path, meta) !== 'proposta') throw new Conflict('Esta página não está esperando você.');
      if (!issue) throw new Conflict('Esta página não diz de qual tarefa ela veio. Edite a página, ou aceite e recuse.');
      draft = { path, role: 'tl', issue, kind: 'review', status: 'pending', text: file.text, rev: file.rev, updatedAt: now() };
    }
    if (!draft?.text || (draft.status !== 'pending' && draft.status !== 'error')) throw new Conflict('Esta página não está esperando você.');
    this.rewrite(draft, PROMPT.adjustPage(path, draft.text, feedback, this.briefOf(draft.issue)));
    this.decide({ issue: draft.issue, door: null, title: `docs/${path}`, choice: 'pediu ajuste', outcome: 'adjusted', reason: feedback });
  }

  /** O PO confere uma página que uma tarefa pode ter deixado para trás. A versão nova espera a pessoa. */
  async reviewDoc(path: string) {
    const page = (await this.docs()).pages.find(p => p.path === path);
    const file = await this.file(path), failed = this.state.docs[path];
    const issue = page?.stale?.issue ?? (failed?.status === 'error' && failed.kind === 'review' ? failed.issue : undefined);
    if (!file || issue === undefined) throw new Conflict('Esta página não parece desatualizada.');
    this.rewrite({ path, role: 'po', issue, kind: 'review', status: 'writing', text: '', rev: file.rev, updatedAt: now() },
      PROMPT.reviewPage(path, file.text, issue, page?.stale?.change, this.briefOf(issue)));
    this.decide({ issue, door: null, title: `docs/${path}`, choice: 'pediu para o PO revisar', outcome: 'adjusted' });
  }

  private briefOf(n: number) {
    const i = this.state.issues.find(x => x.number === n);
    return i ? brief(i, this.state.proposals[n], this.state.plans[n]) : `#${n} (já fechada)`;
  }

  private rewrite(draft: DocDraft, prompt: string) {
    const { path, role, issue } = draft;
    if (!this.enabled(role)) throw new Conflict(`O ${ROLE_INFO[role].name} está desligado. Ligue em Time.`);
    if (this.state.docs[path]?.status === 'writing') throw new Conflict('Um agente já está com esta página.');
    this.store.update(s => { s.docs[path] = { ...draft, status: 'writing', error: undefined, updatedAt: now() }; });
    this.change('docs');
    this.background(undefined, async () => {
      try {
        const before = draft.text || (await this.file(path))?.text || '';
        const out = await this.ask(issue, { role, mode: 'read', model: this.model(role), system: SYSTEM[role], prompt, schema: PageDraft, context: { page: before } });
        // O cabeçalho é do cleandeski: se o agente não o devolveu, continua o de antes.
        let text = parsePage(out.text).head ? out.text : `${parsePage(before).head}\n${out.text.trimStart()}`.trimStart();
        if (sectionOf(path) === 'Decisões') text = setMeta(text, { status: 'proposta' });
        this.setDoc(path, { status: 'pending', text: `${text.trimEnd()}\n` });
      } catch (e) { this.setDoc(path, { status: 'error', error: e instanceof Error ? e.message : String(e) }); }
    });
  }

  /** O que a pessoa escreveu. Numa página do repositório vira um commit; numa proposta, espera o aceite. */
  saveDoc(path: string, text: string, rev?: string) {
    return this.once(path, async () => {
      const draft = this.state.docs[path];
      if (draft?.status === 'writing') throw new Conflict('Um agente está reescrevendo esta página. Espere ele terminar.');
      if (draft?.text) { this.setDoc(path, { text }); return { committed: false }; }
      const file = await this.file(path);
      if (file?.rev !== rev) throw new Conflict(rev ? 'Esta página mudou no repositório enquanto você editava. Copie o que escreveu, cancele e abra de novo.' : 'Já existe uma página com este nome.');
      await this.git.commitDocs([{ path, text }], `docs: ${file ? 'atualiza' : 'adiciona'} ${path}`);
      if (draft) this.dropDoc(path); // uma revisão que parou com erro: vale o que a pessoa escreveu
      this.decide({ issue: null, door: null, title: `docs/${path}`, choice: file ? 'editou' : 'criou', outcome: 'accepted' });
      this.change('docs');
      return { committed: true };
    });
  }

  /** As primeiras páginas de docs/, num commit só. */
  createDocs(ids: string[]) {
    return this.once('', async () => {
      const have = new Set((await this.git.readDocs()).files.map(f => f.path));
      const files = STARTERS.filter(x => ids.includes(x.id) && !have.has(x.path));
      if (!files.length) throw new Conflict('Escolha pelo menos um item.');
      await this.git.commitDocs(files.map(({ path, text }) => ({ path, text })), 'docs: cria a pasta docs/');
      this.decide({ issue: null, door: null, title: 'docs/', choice: 'criou a pasta', outcome: 'accepted' });
      this.change('docs');
    });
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

  /** Manda de volta para o Dev o que falhou no navegador, com a captura, as sugestões aceitas, os comentários nas linhas e o que a pessoa escreveu. */
  sendAdjustments(n: number, feedback?: string) {
    const { comments = [] } = this.openReview(n);
    this.store.update(s => { s.reviews[n]!.feedback = feedback; });
    const items = this.adjustments(n);
    if (!items) throw new Conflict('Nada para ajustar: aceite uma sugestão, comente uma linha ou escreva o que mudar.');
    const failed = failedOf(this.state.reviews[n]!).length;
    if (failed) this.decide({ issue: n, door: 3, title: 'Teste do QA', choice: `mandou para o Dev arrumar: ${count(failed, 'critério falhou', 'critérios falharam')}`, outcome: 'adjusted', reason: feedback });
    else if (feedback) this.decide({ issue: n, door: 3, title: 'Construção', choice: 'pediu ajuste', outcome: 'adjusted', reason: feedback });
    for (const c of comments) this.decide({ issue: n, door: 3, title: `Comentário em ${c.path}, linha ${c.line}`, choice: 'pediu ajuste', outcome: 'adjusted', reason: c.text });
    this.build(n, items);
  }

  /** O que a pessoa pediu para mudar na revisão, em texto para o Dev. */
  private adjustments(n: number): string | undefined {
    const r = this.state.reviews[n];
    if (!r) return undefined;
    return [
      ...failedOf(r).map(c => {
        const shot = c.shot && this.images.path(c.shot);
        return [`- Falhou no navegador: ${c.text}`, `  Como repetir: ${c.how}`, c.expected && `  Esperado: ${c.expected}`, c.actual && `  Aconteceu: ${c.actual}`, c.file && `  O teste: ${c.file}`,
          shot && `  A captura da tela (abra com Read; é privada: não copie para o repositório nem cite o caminho): ${shot}`].filter(Boolean).join('\n');
      }),
      ...(r.feedback ? [`- Ela pediu: ${r.feedback}`] : []),
      ...(r.comments ?? []).map(c => `- Ela comentou em ${c.path}, ${c.side === 'old' ? 'na linha removida' : 'linha'} ${c.line}${c.code.trim() ? ` (\`${c.code.trim()}\`)` : ''}: ${c.text}`),
      ...r.suggestions.filter(x => x.decision === 'accepted').map(x => `- Sugestão aceita: ${x.text}${x.why ? ` (${x.why})` : ''}`),
    ].join('\n') || undefined;
  }

  async openPR(n: number) {
    const r = this.state.reviews[n];
    const run = this.state.runs[n];
    if (!r || !run?.branch) throw new Conflict('Esta tarefa ainda não tem revisão.');
    if (run.phase !== 'preview') throw new Conflict(run.phase === 'done' ? 'Esta tarefa já tem PR.' : 'O Dev e o QA ainda estão com esta tarefa.');
    const i = this.issue(n);
    await this.git.push(run.branch);
    const url = await this.github.createDraftPR({ head: run.branch, title: `#${n} ${i.title}`, body: prMarkdown(this.state, n) });
    this.store.update(s => { s.reviews[n]!.prUrl = url; s.backlog.week = s.backlog.week.filter(x => x !== n); });
    this.decide({ issue: n, door: 3, title: 'Construção', choice: failedOf(r).length ? `abriu o PR em rascunho, com ${count(failedOf(r).length, 'critério falhando', 'critérios falhando')}` : 'abriu o PR em rascunho', outcome: 'accepted' });
    const code = await this.git.changes(run.branch).then(codeSize, () => undefined);
    this.store.update(s => {
      s.deliveries.push(buildDelivery(s, { issue: n, title: i.title, prUrl: url, at: now(), code }));
      delete s.trail[n];
    });
    const closed = await this.git.closeWorktree(run.branch); // a branch continua, no computador e no GitHub
    this.setRun(n, { phase: 'done', status: 'idle', note: `PR em rascunho: ${url}`, ...(closed && { worktree: undefined }) });
    return url;
  }
}

/** As tecnologias que não estavam na proposta: cada uma entrou no lugar da que estava naquela linha. */
function swapsOf(was: Array<{ name: string }>, now: Array<{ name: string }> = []): KickoffSwap[] {
  return now.flatMap((t, i) => (was.some(x => x.name === t.name) ? [] : [{ from: was[i]?.name ?? '', to: t.name }])).filter(w => w.from);
}

/** A troca que ninguém acertou nos padrões entra no de código, para todo agente saber dela. */
function withSwaps(standards: Standards, swaps: KickoffSwap[]): Standards {
  const has = (name: string) => new RegExp(`(?<![\\p{L}\\p{N}])${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}])`, 'iu').test(standards.code);
  const lines = swaps.filter(w => !has(w.to)).map(w => `Usar ${w.to}, e não ${w.from}.`);
  const code = [standards.code, ...lines].filter(Boolean).join('\n');
  if (code.length > 4000) throw new Conflict(`Encurte o padrão “${STANDARD_LABEL.code}”: a tecnologia que você trocou precisa caber nele.`);
  return { ...standards, code };
}

/** O que o Tech Lead mudou em relação à versão dela. */
function kickoffChanges(was: KickoffDraft, next: KickoffDraft): KickoffChanges {
  const differs = (a: unknown, b: unknown) => JSON.stringify(a) !== JSON.stringify(b);
  return {
    summary: differs(was.summary, next.summary), architecture: differs(was.architecture, next.architecture),
    stack: next.stack.filter(t => !was.stack.some(x => x.name === t.name)).map(t => t.name),
    tasks: next.tasks.filter(t => !was.tasks.some(x => x.title === t.title && x.body.trim() === t.body.trim())).map(t => t.title),
    standards: (Object.keys(STANDARD_LABEL) as Array<keyof Standards>).filter(f => was.standards[f].trim() !== next.standards[f].trim()),
  };
}

const usd = (n: number) => `US$ ${n.toFixed(2).replace('.', ',')}`;
const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** O que andou hoje e o que espera a pessoa. Vazio num dia parado. */
function digestText(s: State, at: Date) {
  const moved = s.issues.filter(i => !inBacklog(s, i.number) && new Date(s.touched[i.number] ?? '').toDateString() === at.toDateString()).length;
  const waiting = buildDoors(s).reduce((a, d) => a + d.count, 0) + Object.values(s.runs).filter(r => r.status === 'error').length;
  if (!moved && !waiting) return '';
  return `Hoje ${moved ? count(moved, 'tarefa andou', 'tarefas andaram') : 'nenhuma tarefa andou'}. ${waiting ? count(waiting, 'espera', 'esperam') : 'Nada espera'} você.`;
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

export function proposalMarkdown(i: Issue, p: { problem: string; criteria: string[]; rules?: string[]; scenarios?: Scenario[]; files: string[]; size: string; answers: Record<string, string>; followUps?: FollowUp[]; questions: Array<{ id: string; text: string }> }) {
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
    `**Tamanho:** ${p.size}`,
    answered.length ? `\n### Decisões\n${answered.join('\n')}` : '',
    i.body ? `\n<details><summary>Descrição original</summary>\n\n${i.body}\n</details>` : '',
    `\n${REFINED}`,
  ].filter(x => x !== '').join('\n');
}

/** Os critérios que não passaram no navegador. */
const failedOf = (r: Pick<Review, 'e2e'>) => r.e2e?.checks.filter(c => c.status === 'falhou') ?? [];

function prMarkdown(s: State, n: number) {
  const plan = s.plans[n];
  const r = s.reviews[n]!, checks = r.e2e?.checks ?? [];
  const decisions = s.decisions.filter(d => d.issue === n && d.door !== null).reverse();
  return [
    `Fecha #${n}`,
    plan ? `\n### Plano\n${plan.summary}\n${plan.steps.map((x, k) => `${k + 1}. ${x.title}`).join('\n')}` : '',
    `\n### Revisão do QA\n${r.summary}`,
    checks.length ? `\n### Testado no navegador\n${checks.map(c => `- ${{ passou: '✅', falhou: '❌', 'sem teste': '➖ Sem teste:' }[c.status]} ${c.text}${c.status === 'falhou' ? `${c.expected ? `\n  - Esperado: ${c.expected}` : ''}${c.actual ? `\n  - Aconteceu: ${c.actual}` : ''}\n  - Como repetir: ${c.how}` : ''}`).join('\n')}` : '',
    decisions.length ? `\n### Decisões\n${decisions.map(d => `- ${d.title}: ${d.choice}${d.reason ? ` — “${d.reason}”` : ''}`).join('\n')}` : '',
  ].join('\n');
}
