import { z } from 'zod';

/** Os quatro papéis do cleandeski. */
export const RoleId = z.enum(['po', 'tl', 'dv', 'qa']);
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

/* ---------- Porta 1 · Backlog: refinar (PO) ---------- */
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

/** O tamanho que o PO mediu ao ler o código. Enquanto ele trabalha, ou se parou com erro, ainda não há medida. */
export const measuredSize = (p?: Proposal): Size | undefined =>
  p && p.status !== 'refining' && p.status !== 'error' ? p.size : undefined;

/* ---------- Porta 1 · Backlog: a ordem (PO) ---------- */
export const RankDraft = z.object({
  order: z.array(z.object({
    issue: z.number().int(),
    reason: z.string().describe('Uma linha: por que está nesta posição'),
    goal: z.string().nullable(),
    size: Size.describe('Tamanho estimado, sem ler o código: P até ~1 h de agente, M até meio dia, G mais que isso'),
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
  /** O palpite do PO ao ordenar, sem ler o código. Quando ele refina, vale a medida. */
  sizes: z.record(z.string(), Size).default({}),
  /** O PO está comparando as issues agora, ou parou com erro. */
  ordering: z.enum(['idle', 'working', 'error']).default('idle'),
  /** A última ordem que o PO montou. Depois de respondida, fica guardada para mostrar o que a pessoa mudou. */
  suggestion: z.object({
    at: z.string().optional(),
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

/* ---------- Porta 2 · Aprovar o plano (Tech Lead) ---------- */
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
  /** O plano que a pessoa pediu para ajustar, enquanto o Tech Lead refaz. */
  previous: PlanDraft.pick({ summary: true, steps: true }).optional(),
  /** O que ela decidiu nas versões anteriores deste plano: continua valendo para o Tech Lead, o Dev e o QA. */
  earlier: z.object({
    decisions: z.array(z.object({ question: z.string(), answer: z.string() })),
    followUps: z.array(FollowUp),
  }).optional(),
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
});
export type ReviewDraft = z.infer<typeof ReviewDraft>;

/** Uma linha do que mudou. `old` e `new` são os números da linha antes e depois. */
export const DiffLine = z.object({
  kind: z.enum(['hunk', 'add', 'del', 'ctx']),
  text: z.string(),
  old: z.number().int().optional(),
  new: z.number().int().optional(),
});
export type DiffLine = z.infer<typeof DiffLine>;

export const FileChange = z.object({
  path: z.string(),
  /** O nome anterior, se o arquivo foi renomeado. */
  from: z.string().optional(),
  status: z.enum(['added', 'deleted', 'renamed', 'modified']),
  additions: z.number().int(),
  deletions: z.number().int(),
  binary: z.boolean(),
  /** A quebra de linha do arquivo inteiro mudou (CRLF ou LF). As linhas mostram só o resto, mas o PR mostra tudo. */
  eol: z.boolean(),
  /** O arquivo mudou demais: só o começo veio. */
  truncated: z.boolean(),
  lines: z.array(DiffLine),
});
export type FileChange = z.infer<typeof FileChange>;

/** O que o Dev mudou numa issue, em relação ao código de onde ele partiu. */
export const Changes = z.object({
  files: z.array(FileChange),
  /** O Dev deixou algo sem commit: não aparece aqui e não entra no PR. */
  uncommitted: z.boolean(),
});
export type Changes = z.infer<typeof Changes>;

/** O comentário da pessoa numa linha do código. O trecho vai junto: o número da linha pode mudar. */
export const ReviewComment = z.object({
  id: z.string(),
  path: z.string(),
  line: z.number().int(),
  /** new: a linha como ficou. old: uma linha que o Dev tirou. */
  side: z.enum(['new', 'old']),
  code: z.string(),
  text: z.string(),
});
export type ReviewComment = z.infer<typeof ReviewComment>;

export const Review = z.object({
  issue: z.number().int(),
  summary: z.string(),
  suggestions: z.array(z.object({ text: z.string(), severity: z.enum(['baixa', 'media', 'alta']), decision: z.enum(['accepted', 'rejected']).optional() })),
  /** O ajuste que a pessoa pediu ao Dev, com as palavras dela. */
  feedback: z.string().optional(),
  /** Comentários nas linhas, que ainda não foram para o Dev. */
  comments: z.array(ReviewComment).optional(),
  /** O checklist manual saiu da tela. Continua aqui para não apagar o que já foi marcado num state.json antigo. */
  checklist: z.array(z.object({ id: z.string(), text: z.string(), result: z.enum(['pass', 'fail']).optional(), note: z.string().optional() })).optional(),
  prUrl: z.string().optional(),
  updatedAt: z.string(),
});
export type Review = z.infer<typeof Review>;

/* ---------- Diário ---------- */
export const Decision = z.object({
  id: z.string(),
  at: z.string(),
  issue: z.number().int().nullable(),
  door: z.number().int().min(1).max(3).nullable(),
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
  /** null: o trabalho é do backlog inteiro, e não de uma issue (a ordem do PO). */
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
const Standard = z.string().trim().max(4000, 'Cada campo aceita até 4.000 letras.').default('');
/** Os padrões do projeto, com as palavras da pessoa. O que fica vazio, os agentes tiram do código. */
export const Standards = z.object({ architecture: Standard, design: Standard, code: Standard, tests: Standard, avoid: Standard });
export type Standards = z.infer<typeof Standards>;

/** O nome de cada padrão, na tela e no pedido aos agentes. */
export const STANDARD_LABEL: Record<keyof Standards, string> = {
  architecture: 'Arquitetura',
  design: 'Design e interface',
  code: 'Jeito de escrever o código',
  tests: 'Testes',
  avoid: 'O que não fazer',
};

export const Settings = z.object({
  repo: z.string(),
  repoPath: z.string(),
  goals: z.array(z.string()).default([]),
  capacity: z.number().int().min(1).max(10).default(4),
  roles: z.record(RoleId, RoleSettings),
  standards: Standards.optional(),
});
export type Settings = z.infer<typeof Settings>;

/** 1: a porta 1 era Refinar e a 2, Priorizar. 2: Priorizar vem primeiro. 3: o PO também ordena, e o papel `sm` saiu. 4: priorizar e refinar viraram uma porta só. */
export const STATE_VERSION = 4;

export const State = z.object({
  version: z.number().int().default(1),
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

/* ---------- As 3 portas ---------- */
export const DoorItem = z.object({ issue: z.number().int(), title: z.string(), sub: z.string() });
export const Door = z.object({
  n: z.number().int().min(1).max(3),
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

export const ROLE_INFO: Record<RoleId, { name: string; doors: number[]; does: string; short: string }> = {
  po: { name: 'PO', doors: [1], does: 'Sugere a ordem do backlog, sempre com o modelo rápido, e aprofunda as issues rasas da fila. Desligado, a fila pula o refinamento.', short: 'Sugere a ordem e deixa cada issue da fila clara' },
  tl: { name: 'Tech Lead', doors: [2], does: 'Lê o código e escreve o plano em passos.', short: 'Planeja como fazer, antes do código' },
  dv: { name: 'Dev', doors: [3], does: 'Implementa o plano em passos pequenos, com testes.', short: 'Escreve o código e os testes' },
  qa: { name: 'QA', doors: [3], does: 'Revisa o que o Dev fez, roda os testes e sugere ajustes.', short: 'Revisa e testa, antes de você abrir o PR' },
};
