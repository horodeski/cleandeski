import type { BuildDraft, Issue, KickoffDraft, KickoffSwap, PageDraft, PlanDraft, ProposalDraft, ReviewDraft } from '@cleandeski/shared';
import { PO_WRITING, slugOf } from '@cleandeski/shared';
import type { AgentRequest, AgentRunner, Spent } from './runner';

const wait = (ms: number) => new Promise(r => setTimeout(r, ms));

/** Consumo de exemplo: nada é gasto de verdade. */
const EXAMPLE_SPENT: Record<AgentRequest<unknown>['role'], Spent> = {
  po: { costUsd: 0.12, inputTokens: 90_000, outputTokens: 1_800 },
  tl: { costUsd: 0.25, inputTokens: 210_000, outputTokens: 3_200 },
  dv: { costUsd: 0.6, inputTokens: 900_000, outputTokens: 14_000 },
  qa: { costUsd: 0.2, inputTokens: 160_000, outputTokens: 2_500 },
};

const EXAMPLE_KICKOFF: KickoffDraft = {
  summary: 'Um sistema em que o profissional monta orçamentos e o cliente aprova por um link.',
  architecture: { choice: 'Um site só: React no navegador e uma API Node com SQLite', why: 'É você cuidando de tudo, com pouca gente usando ao mesmo tempo. Uma aplicação só é mais fácil de testar e de publicar.', later: 'Separe uma parte só quando ela precisar crescer ou ser publicada sozinha.' },
  stack: [{ name: 'React e TypeScript', why: 'A tela avisa dos erros antes de rodar.' }, { name: 'Node e Fastify', why: 'A mesma linguagem na tela e no servidor.' }, { name: 'SQLite', why: 'Um arquivo só, sem servidor de banco para cuidar.' }],
  assumptions: ['O cliente não precisa de conta: basta o link.'],
  standards: { architecture: 'Uma pasta por assunto: servicos, orcamentos, clientes.\nA rota chama o serviço; só o serviço fala com o banco.', design: 'Componentes em src/ui. Textos curtos, em português.', code: 'React e TypeScript, sem any.\nDinheiro sempre em centavos inteiros.', tests: 'Vitest. Todo cálculo de total tem teste. npm test roda tudo.', avoid: 'Microsserviços, filas e cache.\nBiblioteca nova sem motivo no plano.' },
  tasks: [
    { title: 'Criar a base do projeto', body: 'React, Node e SQLite numa aplicação só.\n\nPronto quando:\n- um comando abre a tela e o servidor\n- a tela mostra um dado que veio do banco\n- há um teste passando' },
    { title: 'Cadastrar serviços com preço', after: ['Criar a base do projeto'], body: 'O profissional guarda o que oferece.\n\nPronto quando:\n- dá para criar, editar e apagar um serviço\n- um preço negativo mostra um erro' },
    { title: 'Montar um orçamento', after: ['Cadastrar serviços com preço'], body: 'Juntar serviços e quantidades para um cliente.\n\nPronto quando:\n- o total é calculado no servidor\n- o orçamento aparece numa lista' },
    { title: 'Aprovar o orçamento por um link', after: ['Montar um orçamento'], body: 'O cliente abre o link, sem conta.\n\nPronto quando:\n- o link não dá para adivinhar\n- aprovar ou recusar aparece para o profissional' },
  ],
};

/** A proposta de exemplo refeita: troca as tecnologias no texto todo. Sem troca, o ajuste entra na última tarefa. */
function redoKickoff({ draft, feedback, swaps = [] }: { draft: KickoffDraft; feedback: string; swaps?: KickoffSwap[] }): KickoffDraft {
  const open = swaps.filter(w => !w.settled);
  if (!open.length) return { ...draft, tasks: draft.tasks.map((t, i, all) => (i === all.length - 1 ? { ...t, body: `${t.body}\n- ${feedback}` } : t)) };
  // “React e TypeScript” aparece no texto inteiro ou só como “React”.
  const swap = (text: string) => open.reduce((out, { from, to }) => out.replaceAll(from, to).replaceAll(from.split(' ')[0]!, to), text);
  const { architecture: a, standards: st } = draft;
  return { ...draft, architecture: { choice: swap(a.choice), why: swap(a.why), later: swap(a.later) },
    standards: Object.fromEntries(Object.entries(st).map(([k, v]) => [k, swap(v)])) as KickoffDraft['standards'], tasks: draft.tasks.map(t => ({ ...t, body: swap(t.body) })) };
}

/** Respostas de exemplo, coerentes com a issue. Sem custo, para testar a interface e para os testes. */
export class MockRunner implements AgentRunner {
  readonly kind = 'mock' as const;
  constructor(private delayMs = 600) {}
  async loggedIn() { return true; }

  async run<T>(req: AgentRequest<T>): Promise<T> {
    const steps = req.role === 'po' ? ['Procurou hora', 'Leu form/Campo.tsx', 'Leu form/Campo.test.tsx', 'Leu lib/format.ts', PO_WRITING] : req.context.kickoff ? ['Lendo as suas respostas', 'Escolhendo a arquitetura', 'Escrevendo os padrões', 'Separando as primeiras tarefas'] : ['Leu a tarefa', 'Procurou arquivos parecidos', 'Leu o código relacionado'];
    for (const s of steps) { req.onProgress?.(s); await wait(this.delayMs / steps.length); }
    req.onUsage?.(EXAMPLE_SPENT[req.role]);
    const out = this.answer(req);
    return req.schema.parse(out);
  }

  private answer(req: AgentRequest<unknown>): unknown {
    const c = req.context;
    const issue = c.issue as Issue | undefined;
    const t = issue?.title ?? 'a issue';
    if (typeof c.page === 'string') return { text: `${c.page.trimEnd()}\n\n> Revisto agora, no modo de exemplo.\n` } satisfies PageDraft;
    if (c.kickoff) return c.redo ? redoKickoff(c.redo as Parameters<typeof redoKickoff>[0]) : EXAMPLE_KICKOFF;
    switch (req.role) {
      case 'po': return {
        title: t.replace(/^melhorar\s+/i, '').replace(/^./, s => s.toUpperCase()),
        observation: `A issue diz pouco sobre o que é “pronto”. Li o código perto de “${t.split(' ').slice(-1)[0]}” para entender o comportamento de hoje.`,
        problem: `Deixar claro o que muda para quem usa: ${t.toLowerCase()}.`,
        criteria: ['O comportamento novo funciona no caso comum', 'Um caso de erro mostra uma mensagem clara', 'Tem teste cobrindo o caso principal'],
        rules: ['O que já funciona hoje continua igual'],
        scenarios: [{ given: 'a tela aberta', when: 'uso o caso comum', then: 'funciona e salva' }, { given: 'um valor inválido', when: 'tento salvar', then: 'aparece uma mensagem clara e nada é salvo' }],
        files: ['frontend/src/features/…', 'backend/src/modules/…'],
        size: (issue?.body.length ?? 0) > 80 ? 'M' : 'P',
        questions: [{ id: 'q1', text: 'Entra já nesta versão ou fica para depois?', why: 'Isso muda o tamanho da tarefa.', options: ['Agora', 'Depois'], recommended: 0 }],
      } satisfies ProposalDraft;
      case 'tl': return {
        summary: `Seguir o padrão dos módulos que já existem para ${t.toLowerCase()}.`,
        steps: [
          { title: 'Modelo e dados', detail: 'O que muda no banco ou nos tipos', files: ['schema.prisma'] },
          { title: 'API', detail: 'Rotas e service, com testes' },
          { title: 'Estado no front', detail: 'Store e chamadas' },
          { title: 'Tela', detail: 'Componente e testes', files: ['Tela.tsx', 'Tela.test.tsx'] },
        ],
        questions: [{ id: 't1', text: 'Criar um componente novo ou estender o que existe?', why: 'Estender é mais rápido; um novo mexe em menos telas.', options: ['Estender', 'Criar novo'], recommended: 0 }],
        outOfScope: ['Mudar o visual do resto da tela'],
        filesRead: 12,
        ...(/recorrência|offline|sync/i.test(t) && { decision: { title: 'Calcular no cliente', context: `A issue pede: ${t.toLowerCase()}.`, decision: 'Fazer a conta no navegador e guardar só o resultado.', consequences: ['Nenhuma rota nova no backend'], alternatives: ['Calcular no servidor: mais lento para quem usa'] } }),
      } satisfies PlanDraft;
      case 'dv': return { summary: `Implementei os passos do plano da #${issue?.number}.`, filesChanged: ['frontend/src/features/x.tsx', 'backend/src/modules/x.ts'], testsRun: 'npm test · 23 passaram',
        docs: [{ path: `regras/${slugOf(t) || 'tarefa'}.md`, text: `# ${t}\n\n> Um valor inválido mostra uma mensagem clara, e nada é salvo.\n` }] } satisfies BuildDraft;
      case 'qa': {
        const criteria = ((req.context.criteria as string[] | undefined) ?? []).slice(0, 6);
        const e2e = req.context.site ? (criteria.length ? criteria : ['A tela abre sem erro']).map((text, k, all) => (k === all.length - 1 && all.length > 2
          ? { text, status: 'falhou' as const, file: `e2e/criterio-${k + 1}.spec.ts`, how: 'Abriu a tela e repetiu o passo da tarefa.', expected: 'A tela mostrar a mudança pedida.', actual: 'A tela continuou igual.' }
          : { text, status: 'passou' as const, file: `e2e/criterio-${k + 1}.spec.ts`, how: 'Abriu a tela no navegador e fez o que a tarefa pede.' })) : undefined;
        return { summary: e2e ? `Testei no navegador: ${e2e.filter(c => c.status === 'passou').length} de ${e2e.length} critérios passaram. Duas sugestões pequenas.` : 'Os testes passam. Duas sugestões pequenas.',
          suggestions: [{ text: 'Extrair a lógica repetida para um hook', why: 'Deixa o componente mais curto e fácil de testar.', severity: 'baixa' }, { text: 'Validar a entrada também no servidor', why: 'Hoje só o navegador confere; o servidor aceita qualquer coisa.', severity: 'media' }], ...(e2e && { e2e }) } satisfies ReviewDraft;
      }
    }
  }
}
