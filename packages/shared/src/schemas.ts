import { z } from 'zod';

/** Os cinco papéis do cleandeski. */
export const RoleId = z.enum(['po', 'sm', 'tl', 'dv', 'qa']);
export type RoleId = z.infer<typeof RoleId>;

export const Size = z.enum(['P', 'M', 'G']);
export type Size = z.infer<typeof Size>;

export const Issue = z.object({
  number: z.number().int(),
  title: z.string(),
  body: z.string().default(''),
  labels: z.array(z.string()).default([]),
  state: z.enum(['open', 'closed']).default('open'),
  url: z.string().default(''),
  createdAt: z.string().default(''),
});
export type Issue = z.infer<typeof Issue>;

export const Question = z.object({
  id: z.string(),
  text: z.string(),
  options: z.array(z.string()).min(2).max(3),
  recommended: z.number().int().min(0).optional(),
});
export type Question = z.infer<typeof Question>;

/** Opção de uma pergunta que a pessoa levou para uma issue separada. */
export const FollowUp = z.object({ qid: z.string(), option: z.string(), number: z.number().int(), title: z.string(), url: z.string() });
export type FollowUp = z.infer<typeof FollowUp>;

/** A pergunta está resolvida: tem resposta, ou todas as opções viraram issues. */
export const isResolved = (q: Question, p: { answers: Record<string, string>; followUps?: FollowUp[] }) =>
  Boolean(p.answers[q.id]) || q.options.every(o => p.followUps?.some(f => f.qid === q.id && f.option === o));

/* ---------- Porta 1 · Refinar (PO) ---------- */
/** O que o agente devolve: é o schema enviado ao Claude. */
export const ProposalDraft = z.object({
  title: z.string().describe('Título claro, no infinitivo ou como resultado'),
  observation: z.string().describe('O que o PO percebeu ao ler a issue e o código, em 1 ou 2 frases'),
  problem: z.string().describe('O problema e a ideia, em 1 ou 2 frases'),
  criteria: z.array(z.string()).min(1).max(6).describe('Critérios de aceite: "Pronto quando"'),
  files: z.array(z.string()).max(6).describe('Arquivos prováveis, caminhos relativos'),
  size: Size,
  goal: z.string().nullable().describe('Qual meta da pessoa a issue treina, ou null'),
  questions: z.array(Question).max(3).describe('Só o que a pessoa precisa decidir'),
});
export type ProposalDraft = z.infer<typeof ProposalDraft>;

export const Proposal = ProposalDraft.extend({
  issue: z.number().int(),
  status: z.enum(['refining', 'pending', 'accepted', 'discarded', 'error']),
  answers: z.record(z.string(), z.string()).default({}),
  followUps: z.array(FollowUp).optional(),
  error: z.string().optional(),
  updatedAt: z.string(),
});
export type Proposal = z.infer<typeof Proposal>;

/* ---------- Porta 2 · Priorizar (Scrum) ---------- */
export const RankDraft = z.object({
  order: z.array(z.object({
    issue: z.number().int(),
    reason: z.string().describe('Uma linha: por que está nesta posição'),
    goal: z.string().nullable(),
  })),
  highlight: z.object({
    issue: z.number().int(),
    reason: z.string().describe('Por que esta issue mudou de posição, em 1 ou 2 frases'),
  }).nullable(),
  weekNote: z.string().describe('Uma frase sobre o que cabe na fila e o que fica de fora, sem falar em semana ou prazo'),
});
export type RankDraft = z.infer<typeof RankDraft>;

export const Backlog = z.object({
  order: z.array(z.number().int()),
  reasons: z.record(z.string(), z.string()).default({}),
  goals: z.record(z.string(), z.string()).default({}),
  suggestion: z.object({
    order: z.array(z.number().int()),
    highlight: z.object({ issue: z.number().int(), reason: z.string(), from: z.number().int(), to: z.number().int() }).nullable(),
    weekNote: z.string(),
    status: z.enum(['pending', 'accepted', 'rejected']),
  }).nullable(),
  week: z.array(z.number().int()).default([]),
});
export type Backlog = z.infer<typeof Backlog>;

/** A ordem sugerida, só com o que ainda está no backlog. O que chegou depois da sugestão vai para o fim. */
export const suggestedOrder = (suggested: number[], current: number[]) =>
  [...suggested.filter(n => current.includes(n)), ...current.filter(n => !suggested.includes(n))];

/* ---------- Porta 3 · Aprovar o plano (Tech Lead) ---------- */
export const PlanDraft = z.object({
  summary: z.string().describe('O que muda para quem usa, em 1 frase curta e sem nomes de código. Se precisar, mais 1 ou 2 frases com o jeito escolhido'),
  steps: z.array(z.object({
    title: z.string().describe('O resultado do passo, em até 8 palavras simples, sem número e sem nomes de código'),
    detail: z.string().describe('O detalhe técnico para o Dev: arquivos, funções e casos de teste, entre crases'),
  })).min(1).max(8),
  questions: z.array(Question).max(3),
  filesRead: z.number().int().describe('Quantos arquivos foram lidos'),
});
export type PlanDraft = z.infer<typeof PlanDraft>;

export const Plan = PlanDraft.extend({
  issue: z.number().int(),
  status: z.enum(['planning', 'pending', 'approved', 'changes', 'error']),
  answers: z.record(z.string(), z.string()).default({}),
  followUps: z.array(FollowUp).optional(),
  feedback: z.string().optional(),
  error: z.string().optional(),
  updatedAt: z.string(),
});
export type Plan = z.infer<typeof Plan>;

/* ---------- Dev e QA ---------- */
export const Phase = z.enum(['refine', 'plan', 'build', 'review', 'preview', 'done']);
export type Phase = z.infer<typeof Phase>;

export const RunState = z.object({
  issue: z.number().int(),
  phase: Phase,
  status: z.enum(['working', 'waiting', 'error', 'idle']),
  role: RoleId,
  note: z.string(),
  branch: z.string().optional(),
  /** A pasta da issue no computador, enquanto ela existe. */
  worktree: z.string().optional(),
  log: z.array(z.object({ at: z.string(), role: RoleId, text: z.string() })).default([]),
  updatedAt: z.string(),
});
export type RunState = z.infer<typeof RunState>;

export const BuildDraft = z.object({
  summary: z.string(),
  filesChanged: z.array(z.string()),
  testsRun: z.string().describe('Comando de teste e resultado, em uma linha'),
});
export type BuildDraft = z.infer<typeof BuildDraft>;

export const ReviewDraft = z.object({
  summary: z.string(),
  suggestions: z.array(z.object({ text: z.string(), severity: z.enum(['baixa', 'media', 'alta']) })).max(5),
  checklist: z.array(z.string()).min(1).max(8).describe('O que a pessoa deve testar à mão, um item por critério de aceite'),
});
export type ReviewDraft = z.infer<typeof ReviewDraft>;

export const CheckResult = z.enum(['pass', 'fail']);
export const Review = z.object({
  issue: z.number().int(),
  summary: z.string(),
  suggestions: z.array(z.object({ text: z.string(), severity: z.enum(['baixa', 'media', 'alta']), decision: z.enum(['accepted', 'rejected']).optional() })),
  checklist: z.array(z.object({ id: z.string(), text: z.string(), result: CheckResult.optional(), note: z.string().optional() })),
  prUrl: z.string().optional(),
  updatedAt: z.string(),
});
export type Review = z.infer<typeof Review>;

/* ---------- Diário ---------- */
export const Decision = z.object({
  id: z.string(),
  at: z.string(),
  issue: z.number().int().nullable(),
  door: z.number().int().min(1).max(4).nullable(),
  title: z.string(),
  choice: z.string(),
  outcome: z.enum(['followed', 'different', 'accepted', 'rejected', 'adjusted']),
  reason: z.string().optional(),
});
export type Decision = z.infer<typeof Decision>;

/* ---------- Consumo ---------- */
/** O que um trabalho de agente gastou. O custo é a estimativa do Claude, em dólar, pelo preço da API. */
export const Usage = z.object({
  id: z.string(),
  at: z.string(),
  /** null: o trabalho é do backlog inteiro, e não de uma issue (a ordem do Scrum). */
  issue: z.number().int().nullable(),
  role: RoleId,
  costUsd: z.number(),
  /** Tudo que o modelo leu, inclusive o que veio do cache. */
  inputTokens: z.number().int(),
  outputTokens: z.number().int(),
});
export type Usage = z.infer<typeof Usage>;

/* ---------- Configurações ---------- */
export const RoleSettings = z.object({ enabled: z.boolean(), model: z.enum(['big', 'fast']) });
export const Settings = z.object({
  repo: z.string(),
  repoPath: z.string(),
  goals: z.array(z.string()).default([]),
  capacity: z.number().int().min(1).max(10).default(4),
  maxSuggestionsPerWeek: z.number().int().min(0).max(10).default(3),
  roles: z.record(RoleId, RoleSettings),
});
export type Settings = z.infer<typeof Settings>;

export const State = z.object({
  settings: Settings,
  issues: z.array(Issue),
  proposals: z.record(z.string(), Proposal),
  backlog: Backlog,
  plans: z.record(z.string(), Plan),
  runs: z.record(z.string(), RunState),
  reviews: z.record(z.string(), Review),
  decisions: z.array(Decision),
  // O padrão mantém válido um state.json salvo antes de existir a contagem.
  usage: z.array(Usage).default([]),
  syncedAt: z.string().nullable(),
});
export type State = z.infer<typeof State>;

/* ---------- As 4 portas ---------- */
export const DoorItem = z.object({ issue: z.number().int(), title: z.string(), sub: z.string() });
export const Door = z.object({
  n: z.number().int().min(1).max(4),
  title: z.string(),
  role: RoleId,
  count: z.number().int(),
  items: z.array(DoorItem),
});
export type Door = z.infer<typeof Door>;

export const Overview = z.object({
  doors: z.array(Door),
  running: z.array(RunState),
  week: z.array(z.number().int()),
  capacity: z.number().int(),
  agents: z.enum(['claude', 'mock']),
  repo: z.string(),
  syncedAt: z.string().nullable(),
});
export type Overview = z.infer<typeof Overview>;

export const ROLE_INFO: Record<RoleId, { name: string; door: number | null; does: string; short: string }> = {
  po: { name: 'PO', door: 1, does: 'Aprofunda as issues rasas: problema, critérios de aceite e perguntas.', short: 'Deixa cada issue clara: o que é pronto, os arquivos e o tamanho' },
  sm: { name: 'Scrum', door: 2, does: 'Ordena o backlog pelos seus critérios e monta a fila.', short: 'Ordena o backlog e monta a fila' },
  tl: { name: 'Tech Lead', door: 3, does: 'Lê o código e escreve o plano em passos.', short: 'Planeja como fazer, antes do código' },
  dv: { name: 'Dev', door: null, does: 'Implementa o plano em passos pequenos, com testes.', short: 'Escreve o código e os testes' },
  qa: { name: 'QA', door: 4, does: 'Revisa o diff, roda os testes e monta o checklist da prévia.', short: 'Revisa e prepara a prévia para você testar' },
};
