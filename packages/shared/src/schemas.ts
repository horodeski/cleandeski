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
  /** A última mudança no GitHub. */
  updatedAt: z.string().optional(),
  /** Quem abriu, no GitHub. */
  author: z.string().optional(),
  /** Os comentários de quem cuida do repositório: na tela, são as notas. */
  notes: z.array(z.string()).optional(),
});
export type Issue = z.infer<typeof Issue>;

export const Question = z.object({
  id: z.string(),
  text: z.string(),
  why: z.string().optional().describe('O que a resposta muda, numa frase curta'),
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

/** Um cenário de teste: dado, quando, então. */
export const Scenario = z.object({ given: z.string(), when: z.string(), then: z.string() });
export type Scenario = z.infer<typeof Scenario>;

/* ---------- Porta 1 · Backlog: refinar (PO) ---------- */
/** O que o agente devolve: é o schema enviado ao Claude. */
export const ProposalDraft = z.object({
  title: z.string().describe('Título claro, no infinitivo ou como resultado'),
  observation: z.string().describe('O que o PO percebeu ao ler a issue e o código, em 1 ou 2 frases'),
  problem: z.string().describe('O problema e a ideia, em 1 ou 2 frases'),
  criteria: z.array(z.string()).min(1).max(6).describe('Critérios de aceite: "Pronto quando"'),
  rules: z.array(z.string()).max(6).optional().describe('Regras de negócio: o que vale sempre, uma por item'),
  scenarios: z.array(Scenario).max(6).optional().describe('Cenários de teste que provam os critérios'),
  files: z.array(z.string()).max(6).describe('Arquivos prováveis, caminhos relativos'),
  size: Size,
  questions: z.array(Question).max(3).describe('Só o que a pessoa precisa decidir'),
});
export type ProposalDraft = z.infer<typeof ProposalDraft>;

/** O aviso de que o PO parou de ler e começou a escrever a folha. A tela usa para saber a etapa. */
export const PO_WRITING = 'Escrevendo as regras';

/** O que a pessoa pode reescrever na folha antes de aceitar. */
export const ProposalEdits = ProposalDraft.pick({ title: true, problem: true, criteria: true, rules: true, scenarios: true }).partial();
export type ProposalEdits = z.infer<typeof ProposalEdits>;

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

/* ---------- Porta 1 · Backlog ---------- */
export const Backlog = z.object({
  /** As tarefas da coluna do PO, na ordem em que aparecem. */
  order: z.array(z.number().int()),
  /** Palpites de tamanho de quando o PO ordenava o backlog. Ninguém escreve mais aqui: depois de refinar, vale a medida. */
  sizes: z.record(z.string(), Size).default({}),
  /** As que a pessoa mandou para o time e ainda não têm PR. */
  week: z.array(z.number().int()).default([]),
});
export type Backlog = z.infer<typeof Backlog>;

/* ---------- Porta 2 · Aprovar o plano (Tech Lead) ---------- */
/** Uma decisão que o Tech Lead propõe para docs/adr/. Só vai para o repositório quando a pessoa aceita. */
export const DecisionDraft = z.object({
  title: z.string().describe('A decisão, em até 8 palavras'),
  context: z.string().describe('Por que foi preciso decidir, em 1 ou 2 frases'),
  decision: z.string().describe('O que foi decidido, em 1 a 3 frases'),
  consequences: z.array(z.string()).max(5).describe('O que muda daqui para a frente'),
  alternatives: z.array(z.string()).max(3).optional().describe('O que foi pensado e não escolhido, com o motivo'),
});
export type DecisionDraft = z.infer<typeof DecisionDraft>;

export const PlanDraft = z.object({
  summary: z.string().describe('O que muda para quem usa, em 1 frase curta e sem nomes de código. Se precisar, mais 1 ou 2 frases com o jeito escolhido'),
  steps: z.array(z.object({
    title: z.string().describe('O resultado do passo, em até 8 palavras simples, sem número e sem nomes de código'),
    detail: z.string().describe('O detalhe técnico para o Dev: arquivos, funções e casos de teste, entre crases'),
    files: z.array(z.string()).max(6).optional().describe('Arquivos que o passo muda, caminhos relativos'),
  })).min(1).max(8),
  questions: z.array(Question).max(3),
  outOfScope: z.array(z.string()).max(4).optional().describe('O que fica fora deste plano, em linguagem simples'),
  filesRead: z.number().int().describe('Quantos arquivos foram lidos'),
  docs: z.array(z.object({
    path: z.string().describe('O caminho dentro de docs/, como regras/anexos.md'),
    change: z.string().optional().describe('Só se esta issue muda algo que a página diz: o que muda, em até 8 palavras, para completar a frase "a issue mudou…"'),
  })).max(8).optional().describe('As páginas de docs/ que este plano segue ou deixa desatualizadas'),
  dependsOn: z.array(z.object({
    issue: z.number().int().describe('O número da outra issue, só entre as abertas que você recebeu'),
    why: z.string().describe('O que falta dela para esta poder ser feita, em até 12 palavras simples'),
  })).max(5).optional().describe('As issues abertas que precisam terminar antes desta. Vazio se dá para fazer agora'),
  decision: DecisionDraft.optional().describe('Só se o plano toma uma decisão técnica nova, que deve valer para os próximos planos e ainda não está em docs/'),
});
export type PlanDraft = z.infer<typeof PlanDraft>;

/** O que a pessoa pode reescrever na folha do plano. O título e os critérios são da issue: mudam nela também. */
export const PlanEdits = PlanDraft.pick({ summary: true, steps: true, outOfScope: true })
  .extend(ProposalDraft.pick({ title: true, criteria: true }).shape).partial();
export type PlanEdits = z.infer<typeof PlanEdits>;

export const Plan = PlanDraft.extend({
  issue: z.number().int(),
  status: z.enum(['planning', 'pending', 'approved', 'changes', 'error']),
  answers: z.record(z.string(), z.string()).default({}),
  followUps: z.array(FollowUp).optional(),
  feedback: z.string().optional(),
  /** O plano que a pessoa pediu para ajustar, enquanto o Tech Lead refaz. */
  previous: PlanDraft.pick({ summary: true, steps: true, outOfScope: true }).optional(),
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
  docs: z.array(z.object({
    path: z.string().describe('O caminho dentro de docs/, como regras/anexos.md'),
    text: z.string().describe('A página inteira, em Markdown'),
  })).optional().describe('As páginas de docs/ que esta entrega cria ou muda. Vazio se nada mudou para quem lê a documentação'),
});
export type BuildDraft = z.infer<typeof BuildDraft>;

/** Um critério de aceite testado no navegador, pelo QA. */
export const E2eCheck = z.object({
  text: z.string().describe('O critério de aceite, com as palavras da tarefa'),
  status: z.enum(['passou', 'falhou', 'sem teste']),
  file: z.string().optional().describe('O teste que você escreveu, como e2e/link-vencido.spec.ts'),
  how: z.string().describe('Como você testou, em uma frase, como uma pessoa faria'),
  expected: z.string().optional().describe('Só se falhou: o que devia acontecer'),
  actual: z.string().optional().describe('Só se falhou: o que aconteceu'),
  shot: z.string().optional().describe('Só se falhou: o caminho da captura de tela PNG, dentro da pasta da tarefa'),
});
export type E2eCheck = z.infer<typeof E2eCheck>;
export const ReviewDraft = z.object({
  summary: z.string(),
  suggestions: z.array(z.object({
    text: z.string().describe('O que mudar, em uma frase curta'),
    why: z.string().optional().describe('Por que vale a pena, em uma frase'),
    severity: z.enum(['baixa', 'media', 'alta']),
  })).max(5),
  e2e: z.array(E2eCheck).max(12).optional().describe('Um item por critério de aceite, se o site estava ligado para você testar no navegador'),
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
  suggestions: z.array(z.object({ text: z.string(), why: z.string().optional(), severity: z.enum(['baixa', 'media', 'alta']), decision: z.enum(['accepted', 'rejected']).optional() })),
  /** O ajuste que a pessoa pediu ao Dev, com as palavras dela. */
  feedback: z.string().optional(),
  /** Comentários nas linhas, que ainda não foram para o Dev. */
  comments: z.array(ReviewComment).optional(),
  /** O checklist manual saiu da tela. Continua aqui para não apagar o que já foi marcado num state.json antigo. */
  checklist: z.array(z.object({ id: z.string(), text: z.string(), result: z.enum(['pass', 'fail']).optional(), note: z.string().optional() })).optional(),
  prUrl: z.string().optional(),
  /** O teste no navegador. `shot` é a captura guardada com as imagens da tarefa. `note` diz por que não houve teste. */
  e2e: z.object({ url: z.string().optional(), note: z.string().optional(), checks: z.array(E2eCheck) }).optional(),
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
  /** null: um trabalho que não é de uma tarefa, como o começo do projeto. */
  issue: z.number().int().nullable(),
  role: RoleId,
  costUsd: z.number(),
  /** Tudo que o modelo leu, inclusive o que veio do cache. */
  inputTokens: z.number().int(),
  outputTokens: z.number().int(),
});
export type Usage = z.infer<typeof Usage>;

/* ---------- Entregas ---------- */
/** Um trecho do caminho de uma tarefa. Dura até o próximo começar. */
export const Step = z.object({ at: z.string(), phase: Phase, status: RunState.shape.status });
export type Step = z.infer<typeof Step>;

/** Uma tarefa que virou PR, com os números daquele dia. Fica guardada mesmo depois de a tarefa fechar no GitHub. */
export const Delivery = z.object({
  issue: z.number().int(),
  repo: z.string(),
  title: z.string(),
  prUrl: z.string(),
  at: z.string(),
  costUsd: z.number(),
  /** O tempo com os agentes e o tempo esperando a pessoa. Vazio: a tarefa começou antes de existir a contagem. */
  time: z.object({ agentsMs: z.number(), waitingMs: z.number() }).optional(),
  /** Quantas vezes ela mandou refazer o plano ou o código. */
  redos: z.number().int().optional(),
  /** Sem os arquivos de versões, como o package-lock. Vazio: o git não respondeu. */
  code: z.object({ files: z.number().int(), additions: z.number().int(), deletions: z.number().int() }).optional(),
});
export type Delivery = z.infer<typeof Delivery>;

/* ---------- Configurações ---------- */
/**
 * O que a pessoa pode tirar de um papel, em Time. Só tira: nada aqui libera o que o papel não faz.
 * standards e docs saem do pacote; search, commands, tests e git saem das ferramentas.
 */
export const Skip = z.enum(['standards', 'docs', 'search', 'commands', 'tests', 'git', 'e2e']);
export type Skip = z.infer<typeof Skip>;
/** O que cada papel deixa tirar. O manual, a tarefa e o que define o papel (o Dev editar, fazer commit) ficam sempre. */
export const SKIPPABLE: Record<'po' | 'tl' | 'dv' | 'qa', Skip[]> = {
  po: ['standards', 'docs', 'search'],
  tl: ['standards', 'docs', 'search'],
  dv: ['standards', 'docs', 'commands'],
  qa: ['standards', 'docs', 'e2e', 'tests', 'git'],
};
export const RoleSettings = z.object({ enabled: z.boolean(), model: z.enum(['big', 'fast']), skip: z.array(Skip).optional() });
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

/** O que faz o cleandeski chamar a pessoa. Cada um liga e desliga em Preferências. */
export const NoticeKind = z.enum(['question', 'plan', 'error', 'pr', 'drawer', 'new']);
export type NoticeKind = z.infer<typeof NoticeKind>;

/** Um aviso para a pessoa. Quem decide se ele aparece, onde e quando é a web, pelas preferências. */
export const Notice = z.object({
  id: z.string(),
  at: z.string(),
  /** budget: perto do limite de gasto. digest: o resumo do dia. */
  kind: z.union([NoticeKind, z.enum(['budget', 'digest'])]),
  issue: z.number().int().nullable(),
  text: z.string(),
});
export type Notice = z.infer<typeof Notice>;

const Channels = z.object({ app: z.boolean(), system: z.boolean() });
const Hour = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Escreva a hora assim: 19:00.');
/** As preferências da pessoa: como o cleandeski a chama e quanto os agentes podem gastar. O tema fica no navegador. */
export const Prefs = z.object({
  notices: z.object({ question: Channels, plan: Channels, error: Channels, pr: Channels, drawer: Channels, new: Channels }),
  quiet: z.object({ on: z.boolean(), from: Hour, to: Hour }),
  digest: z.boolean(),
  /** Quanto os agentes podem gastar por dia, em dólar. */
  limitUsd: z.number().min(0, 'O limite não pode ser negativo.').max(10_000, 'O limite vai até US$ 10.000.'),
  /** Avisa ao chegar a 80% do limite. */
  warn: z.boolean(),
});
export type Prefs = z.infer<typeof Prefs>;
export const DEFAULT_PREFS: Prefs = {
  notices: {
    question: { app: true, system: true }, plan: { app: true, system: true }, error: { app: true, system: true },
    pr: { app: true, system: false }, drawer: { app: true, system: false }, new: { app: false, system: false },
  },
  quiet: { on: true, from: '19:00', to: '08:00' },
  digest: true,
  limitUsd: 5,
  warn: true,
};
export const DIGEST_HOUR = 18;
export const WARN_AT = 0.8;

const minutes = (h: string) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3));
/** Agora é hora de não incomodar. O horário pode passar da meia-noite. */
export const isQuiet = ({ on, from, to }: Prefs['quiet'], at = new Date()) => {
  const now = at.getHours() * 60 + at.getMinutes(), a = minutes(from), b = minutes(to);
  return on && (a <= b ? now >= a && now < b : now >= a || now < b);
};
/** O que os agentes gastaram no dia, pelo relógio da pessoa. */
export const spentOn = (list: Usage[], day = new Date()) =>
  list.filter(u => new Date(u.at).toDateString() === day.toDateString()).reduce((a, u) => a + u.costUsd, 0);

/** Como estão as ligações do projeto. mock: o modo de exemplo. */
const Link = z.object({ status: z.enum(['ok', 'mock', 'error']), note: z.string().optional() });
export const Connection = z.object({ branch: z.string().nullable(), github: Link, claude: Link });
export type Connection = z.infer<typeof Connection>;

export const Settings = z.object({
  repo: z.string(),
  repoPath: z.string(),
  roles: z.record(RoleId, RoleSettings),
  standards: Standards.optional(),
  prefs: Prefs.default(DEFAULT_PREFS),
});
export type Settings = z.infer<typeof Settings>;

/* ---------- Harness ---------- */

/** O que a tela Harness mostra: como o programa entre a pessoa e o modelo está montado neste projeto. Só leitura. */
export const HarnessRole = z.object({
  role: RoleId,
  enabled: z.boolean(),
  /** O que a pessoa tirou deste papel, e o que ela pode tirar. */
  skip: z.array(Skip),
  skippable: z.array(Skip),
  model: z.enum(['big', 'fast']),
  modelName: z.string(),
  /** O que o harness libera: ler, editar, rodar comandos. */
  mode: z.enum(['read', 'test', 'write']),
  tools: z.array(z.string()),
  /** Trabalha numa pasta só da tarefa (git worktree)? */
  desk: z.boolean(),
  /** O manual do papel, como vai para o modelo. */
  manual: z.string(),
});
export const HarnessView = z.object({
  repo: z.string(),
  /** Os dois modelos que dá para escolher em Time. */
  models: z.object({ big: z.string(), fast: z.string() }),
  roles: z.array(HarnessRole),
  /** Os padrões preenchidos na tela Padrões. Vazios, não entram no pacote. */
  standards: z.array(z.string()),
  /** O que da pasta docs/ entra no pacote: decisões aceitas e regras por inteiro, o resto só pelo nome. */
  docs: z.object({ branch: z.string().nullable(), decisions: z.number(), rules: z.number(), others: z.number() }),
  limitUsd: z.number(),
  spentUsd: z.number(),
  blocked: z.array(z.string()),
  worktrees: z.string(),
});
export type HarnessView = z.infer<typeof HarnessView>;

/* ---------- Documentação ---------- */
/** O que o agente devolve quando reescreve uma página. */
export const PageDraft = z.object({ text: z.string().min(1).describe('A página inteira, em Markdown') });
export type PageDraft = z.infer<typeof PageDraft>;

/** Uma página que um agente escreveu e que ainda não está no repositório: ela espera a pessoa. */
export const DocDraft = z.object({
  path: z.string(),
  role: RoleId,
  issue: z.number().int(),
  /** new: uma página nova. review: uma versão nova de uma página que já existe. */
  kind: z.enum(['new', 'review']),
  status: z.enum(['writing', 'pending', 'rejected', 'error']),
  /** Vazio enquanto o agente ainda não escreveu nada. */
  text: z.string(),
  /** A versão da página de onde a revisão partiu. */
  rev: z.string().optional(),
  error: z.string().optional(),
  updatedAt: z.string(),
});
export type DocDraft = z.infer<typeof DocDraft>;

export const DocPage = z.object({
  /** O caminho dentro de docs/. */
  path: z.string(),
  text: z.string(),
  /** A versão do que está no repositório. Vazio: a página ainda não está lá. */
  rev: z.string().optional(),
  at: z.string(),
  /** Quem escreveu, quando a própria página não diz. */
  author: z.string(),
  usedBy: z.array(z.number().int()),
  /** Uma tarefa que ficou pronta depois da página mudou o que ela diz. */
  stale: z.object({ issue: z.number().int(), change: z.string() }).optional(),
  draft: DocDraft.omit({ path: true, text: true }).optional(),
  /** O que está no repositório, quando `text` é a versão nova de um agente. */
  before: z.string().optional(),
});
export type DocPage = z.infer<typeof DocPage>;
export const Docs = z.object({ branch: z.string(), pages: z.array(DocPage) });
export type Docs = z.infer<typeof Docs>;

/* ---------- Por onde começar ---------- */
/** Uma resposta pronta, e o que ela decide no projeto: é o que a margem da ficha mostra na hora. */
export interface KickoffOption { text: string; means: string }
/** O que muda a arquitetura de um projeto novo, numa pergunta curta. `label`: o que ela decide. `many`: dá para marcar mais de uma. */
export const KICKOFF_QUESTIONS: Array<{ id: string; label: string; text: string; why: string; options: KickoffOption[]; many?: boolean }> = [
  { id: 'who', label: 'Acesso', text: 'Quem vai usar?', why: 'Decide o login e quem vê o quê.', many: true, options: [
    { text: 'Só eu', means: 'sem login: só você usa' }, { text: 'Uma equipe', means: 'login para cada pessoa da equipe' },
    { text: 'Clientes com conta', means: 'uma conta para cada cliente' }, { text: 'Qualquer pessoa com um link', means: 'um link que abre sem conta' }] },
  { id: 'where', label: 'Onde', text: 'Onde vai funcionar?', why: 'Decide se há tela, e de que tipo.', options: [
    { text: 'No navegador', means: 'um site, que abre no celular também' }, { text: 'App de celular', means: 'um app instalado no celular' },
    { text: 'Nos dois', means: 'um site e um app de celular' }, { text: 'Sem tela: API ou terminal', means: 'sem tela: uma API ou um comando' }] },
  { id: 'data', label: 'Cuidados', text: 'O que ele guarda de delicado?', why: 'Muda os cuidados com segurança e com os cálculos.', many: true, options: [
    { text: 'Dados pessoais', means: 'proteger dados pessoais' }, { text: 'Dinheiro', means: 'valores em centavos, sem arredondar errado' },
    { text: 'Arquivos e fotos', means: 'um lugar seguro para os arquivos' }, { text: 'Nada disso', means: 'nenhum cuidado especial' }] },
  { id: 'load', label: 'Tamanho', text: 'Quantas pessoas ao mesmo tempo, no primeiro ano?', why: 'Evita montar uma estrutura maior do que precisa.', options: [
    { text: 'Até 50', means: 'um servidor simples basta' }, { text: 'Centenas', means: 'um servidor só, com folga' }, { text: 'Milhares', means: 'uma estrutura que dê para crescer' }] },
  { id: 'links', label: 'Ligações', text: 'Conversa com outros sistemas?', why: 'Cada ligação é um ponto que pode falhar.', many: true, options: [
    { text: 'E-mail ou WhatsApp', means: 'mandar mensagens' }, { text: 'Pagamento', means: 'cobrar por um serviço de pagamento' },
    { text: 'Outra API', means: 'conversar com outra API' }, { text: 'Nenhum', means: 'nada de fora para dar errado' }] },
  { id: 'goal', label: 'Deploy', text: 'Para que é o projeto?', why: 'Muda o quanto vale investir em deploy e em operação.', options: [
    { text: 'Estudar e mostrar', means: 'um deploy simples e barato' }, { text: 'Usar no dia a dia', means: 'backup e um deploy confiável' }, { text: 'Vender', means: 'deploy confiável, backup e alguém avisado se cair' }] },
];
/** O que as respostas marcadas numa pergunta decidem, numa frase. Vazio: ela deixou em branco. */
export const kickoffMeans = (q: (typeof KICKOFF_QUESTIONS)[number], picks: string[] = []) => q.options.filter(o => picks.includes(o.text)).map(o => o.means).join('; ');
export const KickoffAnswers = z.object({
  about: z.string().trim().min(20, 'Conte um pouco mais: o que o sistema faz e para quem.').max(4000),
  /** O que ela marcou em cada pergunta. Vazio: ainda não sabe. */
  picks: z.record(z.string(), z.array(z.string().max(100)).max(6)),
  stack: z.string().trim().max(1000).default(''),
});
export type KickoffAnswers = z.infer<typeof KickoffAnswers>;

const KickoffTask = z.object({
  title: z.string().trim().min(3).max(200).describe('O que passa a existir, no infinitivo, em até 10 palavras'),
  body: z.string().trim().max(20_000).describe('O contexto em 1 a 3 frases e, numa linha própria, "Pronto quando:" com 2 a 4 itens de lista que dê para testar'),
  after: z.array(z.string()).max(7).optional().describe('O título exato das tarefas desta lista que precisam terminar antes desta. Só o que ela usa de verdade; vazio se não depende de nenhuma'),
});
const KickoffTech = z.object({ name: z.string(), why: z.string().describe('O motivo, em uma frase curta') });
/** O que o Tech Lead devolve para um projeto que ainda não tem código. */
export const KickoffDraft = z.object({
  summary: z.string().describe('O sistema que você entendeu, em 1 ou 2 frases simples'),
  architecture: z.object({
    choice: z.string().describe('A arquitetura escolhida, em até 12 palavras'),
    why: z.string().describe('Por que ela serve para as respostas dela, em 1 a 3 frases simples'),
    later: z.string().describe('O sinal concreto de que é hora de mudar, em 1 frase'),
  }),
  stack: z.array(KickoffTech).min(1).max(8),
  assumptions: z.array(z.string()).max(4).describe('O que ela não disse e você supôs, uma frase por item'),
  standards: z.object({
    architecture: z.string().describe('A estrutura de pastas, as camadas e quem pode chamar quem'),
    design: z.string().describe('Componentes, cores, tom dos textos e acessibilidade. Vazio se não há tela'),
    code: z.string().describe('Idioma dos nomes, tipos, erros e bibliotecas'),
    tests: z.string().describe('O que testar, com o quê e o comando que roda tudo'),
    avoid: z.string().describe('O que não entra agora'),
  }),
  tasks: z.array(KickoffTask).min(3).max(8).describe('As primeiras tarefas, na ordem de fazer'),
});
export type KickoffDraft = z.infer<typeof KickoffDraft>;
/** O motivo que aparece numa tecnologia que a pessoa trocou. */
export const KICKOFF_CHOSEN = 'escolha sua';
/** O que ela aceitou: os padrões e só as tarefas que quer criar. `stack` vem quando ela trocou alguma tecnologia. */
export const KickoffAccept = z.object({
  standards: Standards,
  tasks: z.array(KickoffTask).max(8),
  stack: z.array(z.object({ name: z.string().trim().min(1, 'Escreva o nome da tecnologia.').max(200), why: z.string().max(2000) })).min(1).max(8).optional(),
});
export type KickoffAccept = z.infer<typeof KickoffAccept>;
/** Uma tecnologia que a pessoa trocou. `settled`: o Tech Lead já acertou o resto da proposta com ela. */
export const KickoffSwap = z.object({ from: z.string(), to: z.string(), settled: z.boolean().optional() });
export type KickoffSwap = z.infer<typeof KickoffSwap>;
/** O que mudou numa proposta refeita, para a tela marcar. */
export const KickoffChanges = z.object({
  summary: z.boolean(), architecture: z.boolean(),
  /** Os nomes das tecnologias e os títulos das tarefas que mudaram ou são novas. */
  stack: z.array(z.string()), tasks: z.array(z.string()),
  standards: z.array(Standards.keyof()),
});
export type KickoffChanges = z.infer<typeof KickoffChanges>;
export const Kickoff = z.object({
  status: z.enum(['working', 'pending', 'error', 'done']),
  answers: KickoffAnswers,
  draft: KickoffDraft.extend({ tasks: z.array(KickoffTask) }).optional(),
  feedback: z.string().optional(),
  /** As tecnologias que ela trocou nesta proposta. */
  swaps: z.array(KickoffSwap).optional(),
  /** O último ajuste que o Tech Lead já fez, e o que mudou com ele. */
  redone: z.object({ feedback: z.string(), changed: KickoffChanges }).optional(),
  note: z.string().optional(),
  error: z.string().optional(),
  /** As tarefas que já foram criadas no GitHub. */
  created: z.array(z.number().int()).default([]),
  updatedAt: z.string(),
});
export type Kickoff = z.infer<typeof Kickoff>;

/** 1: a porta 1 era Refinar e a 2, Priorizar. 2: Priorizar vem primeiro. 3: o PO também ordena, e o papel `sm` saiu. 4: priorizar e refinar viraram uma porta só. */
export const STATE_VERSION = 4;

/* ---------- Imagens da tarefa: ficam só no computador da pessoa ---------- */
export const IMAGE_MAX_COUNT = 6;
export const IMAGE_MAX_BYTES = 5 * 1024 * 1024;
/** Uma imagem guardada. `file` é o nome na pasta `data/images`; `name`, o que ela tinha. */
export const TaskImage = z.object({ file: z.string(), name: z.string() });
export type TaskImage = z.infer<typeof TaskImage>;
/** Uma imagem que chega com a tarefa nova, em base64. */
export const NewImage = z.object({ name: z.string().trim().min(1).max(200).transform(n => n.replace(/\s+/g, ' ')), data: z.string().min(1) });
export type NewImage = z.infer<typeof NewImage>;

/* ---------- Dependências ---------- */
/** Uma tarefa que precisa terminar antes. Quem marca é o Tech Lead. `freed`: a pessoa tirou, e ela não trava mais. */
export const Dep = z.object({ issue: z.number().int(), why: z.string().optional(), freed: z.boolean().optional() });
export type Dep = z.infer<typeof Dep>;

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
  /** O caminho de cada tarefa que ainda não tem PR. Ao abrir o PR, vira uma entrega e sai daqui. */
  trail: z.record(z.string(), z.array(Step)).default({}),
  deliveries: z.array(Delivery).default([]),
  /** Quando alguém mexeu em cada tarefa pela última vez: a pessoa ou um agente. É o que decide a gaveta. */
  touched: z.record(z.string(), z.string()).default({}),
  /** As que a pessoa guardou na gaveta, e quando. Saem daqui na próxima mexida. */
  shelved: z.record(z.string(), z.string()).default({}),
  /** O que os agentes escreveram para docs/ e espera a pessoa, pelo caminho da página. */
  docs: z.record(z.string(), DocDraft).default({}),
  /** O que cada tarefa espera terminar. Terminar é fechar no GitHub: só com o PR aberto, o código ainda não está no projeto. */
  deps: z.record(z.string(), z.array(Dep)).default({}),
  /** Os avisos dos últimos dias, do mais antigo para o mais novo. */
  notices: z.array(Notice).default([]),
  /** Até que hora os avisos com hora marcada (a gaveta e o resumo do dia) já foram conferidos. */
  clockAt: z.string().nullable().default(null),
  /** As imagens de cada tarefa. Não vão para o GitHub. */
  images: z.record(z.string(), z.array(TaskImage)).default({}),
  /** A conversa de um projeto novo: as respostas dela e a proposta do Tech Lead. */
  kickoff: Kickoff.optional(),
  syncedAt: z.string().nullable(),
});
export type State = z.infer<typeof State>;

/* ---------- O backlog ---------- */
/** A tarefa chegou do GitHub e ainda não começou, ou a pessoa a devolveu. */
export const inBacklog = (s: Pick<State, 'proposals' | 'plans' | 'runs'>, n: number) => {
  const p = s.proposals[n]?.status;
  return !s.plans[n] && (!p || p === 'discarded') && s.runs[n]?.status !== 'working' && s.runs[n]?.status !== 'error' && s.runs[n]?.phase !== 'done';
};

/** O que ainda trava a tarefa: as que precisam terminar antes e continuam abertas no GitHub. */
export const blockers = (s: Pick<State, 'issues'> & Partial<Pick<State, 'deps'>>, n: number): Dep[] =>
  (s.deps?.[n] ?? []).filter(d => !d.freed && s.issues.some(i => i.number === d.issue));

/** O plano está pronto e sem pergunta aberta, mas espera outra tarefa: não há nada para a pessoa fazer nele. */
export const planLocked = (s: Pick<State, 'issues' | 'plans'> & Partial<Pick<State, 'deps'>>, n: number) => {
  const p = s.plans[n];
  return p?.status === 'pending' && p.questions.every(q => isResolved(q, p)) && blockers(s, n).length > 0;
};

/* ---------- A gaveta ---------- */
/** Quantos dias uma tarefa fica na Mesa sem ninguém mexer. Depois disso, ela vai para a gaveta. */
export const DRAWER_DAYS = 2;

/** Há quantos dias inteiros ninguém mexe na tarefa. */
export const idleDays = (s: Pick<State, 'touched'>, n: number, now = Date.now()) => {
  const at = Date.parse(s.touched[n] ?? '');
  return Number.isNaN(at) ? 0 : Math.max(0, Math.floor((now - at) / 86_400_000));
};

/** A tarefa está na gaveta: a pessoa guardou, ou ninguém mexe nela há dias. A que está com um agente, no backlog, ou já tem PR, nunca está. */
export const inDrawer = (s: Pick<State, 'touched' | 'shelved' | 'runs' | 'proposals' | 'plans'>, n: number, now = Date.now()) =>
  !inBacklog(s, n) && s.runs[n]?.status !== 'working' && s.runs[n]?.phase !== 'done' && (Boolean(s.shelved[n]) || idleDays(s, n, now) >= DRAWER_DAYS);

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
  agents: z.enum(['claude', 'mock']),
  repo: z.string(),
  syncedAt: z.string().nullable(),
});
export type Overview = z.infer<typeof Overview>;

export const ROLE_INFO: Record<RoleId, { name: string; doors: number[]; does: string; short: string }> = {
  po: { name: 'PO', doors: [1], does: 'Aprofunda as tarefas que você manda refinar. Desligado, elas vão direto para o Tech Lead.', short: 'Deixa cada tarefa clara antes do plano' },
  tl: { name: 'Tech Lead', doors: [2], does: 'Lê o código e escreve o plano em passos.', short: 'Planeja como fazer, antes do código' },
  dv: { name: 'Dev', doors: [3], does: 'Implementa o plano em passos pequenos, com testes.', short: 'Escreve o código e os testes' },
  qa: { name: 'QA', doors: [3], does: 'Revisa o que o Dev fez, roda os testes e sugere ajustes.', short: 'Revisa e testa, antes de você abrir o PR' },
};
