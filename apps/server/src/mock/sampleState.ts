import type { Issue, Plan, Proposal, RoleId, RunState, State } from '@cleandeski/shared';
import { adrText } from '../services/docs';
import { initialState } from '../store/initialState';

const HOUR = 3_600_000;
const ago = (hours: number) => new Date(Date.now() - hours * HOUR).toISOString();
const days = (n: number) => ago(n * 24 + 1);

const task = (number: number, title: string, label: string, age: number, body = '', notes: string[] = []): Issue => ({
  number, title, body, notes, labels: [label], state: 'open', author: 'horodeski', createdAt: days(age), url: `https://github.com/horodeski/workspace/issues/${number}`,
});

/** As tarefas do modo de exemplo: um backlog cheio e uma tarefa em cada situação da Mesa. */
export const sampleTasks = (): Issue[] => [
  task(33, 'Pomodoro timer integrado', 'enhancement', 12, '- Ciclos configuráveis\n- Vincular a uma atividade\n- Contador do dia'),
  task(35, 'Guias de alinhamento no board', 'enhancement', 9, 'Mostrar linhas guia ao arrastar um post-it perto de outro.'),
  task(26, 'Board sem barreira em x:0 y:0', 'bug', 20, 'Tirar o clamp do drag.'),
  task(22, 'PUT de anexos falha com muitos dados', 'bug', 30, 'Com o seed-bulk o upload trava.'),
  task(38, 'Ícone do quadro some no tema claro', 'bug', 14),
  task(29, 'Histórico do weekly review por ano', 'enhancement', 25),
  task(40, 'Melhorar o campo de hora', 'enhancement', 5, 'O campo de hora aceita qualquer texto. Queria que ele entendesse "9", "9h", "930" e virasse 09:30.\n\n![print-campo-hora.png](https://github.com/user-attachments/assets/print-campo-hora.png)', ['Testar no celular, o teclado numérico some', 'Igual ao campo do Google Agenda']),
  task(21, 'Lentidão no login', 'bug', 28, 'Depois de uns dias sem abrir, o login demora uns 6 segundos. Acho que é a troca do token de renovação.\n\nVer docs/adr/0002-jwt-acesso-e-renovacao.md', ['Só acontece no Chrome?', 'Ver ADR 0002']),
  task(23, 'Testes E2E com Playwright', 'enhancement', 27),
  task(44, 'Exportar weekly review em PDF', 'enhancement', 29),
  task(45, 'Recorrência mensal nos lembretes', 'enhancement', 36),
  task(48, 'Atalho para novo post-it', 'enhancement', 0),
  task(32, 'Habit Tracker', 'idea', 25),
  task(50, 'Anexo some ao duplicar lembrete', 'bug', 31),
  task(51, 'Data errada no fuso de Lisboa', 'bug', 38),
  task(52, 'Post-it perde a cor ao recarregar', 'bug', 5),
  task(53, 'Arrastar vários post-its de uma vez', 'enhancement', 12, '', ['Shift + clique para juntar']),
  task(54, 'Atalho para finalizar a review', 'enhancement', 19),
  task(55, 'Busca dentro do card de apoio', 'enhancement', 26),
  task(56, 'Prévia do texto do Kanban', 'enhancement', 33),
  task(57, 'Zoom com a roda do mouse no quadro', 'enhancement', 40, '', ['Ctrl + roda, como no Figma']),
  task(58, 'Cores personalizadas nas prioridades', 'enhancement', 7),
  task(59, 'Lembrete por e-mail', 'enhancement', 14),
  task(60, 'Ordenar anexos', 'enhancement', 21),
  task(61, 'Modo foco na review', 'idea', 28, 'Na hora de escrever a review, esconder tudo e deixar só o editor e um contador de tempo opcional.'),
  task(62, 'Quadro compartilhado', 'idea', 35),
  task(63, 'Resumo do mês', 'idea', 2),
  task(64, 'Importar do Google Agenda', 'idea', 9, '', ['Só leitura no começo', 'Uma agenda por vez', 'Ver o limite da API']),
  task(65, 'Tema sépia', 'idea', 16),
  task(66, 'Quem pode ver um quadro compartilhado?', 'question', 23, 'Se eu compartilhar um quadro, a pessoa vê os post-its privados? Preciso decidir antes de fazer o #62.', ['Talvez só leitura no começo']),
  task(67, 'Review travada pode ser reaberta?', 'question', 30),
  task(68, 'Limite de anexos por card', 'question', 37),
];

const run = (issue: number, phase: RunState['phase'], status: RunState['status'], role: RoleId, note: string, hours: number): RunState =>
  ({ issue, phase, status, role, note, log: [{ at: ago(hours), role, text: note }], updatedAt: ago(hours) });

const proposal = (issue: number, status: Proposal['status'], title: string, problem: string, criteria: string[], hours: number, questions: Proposal['questions'] = []): Proposal => ({
  issue, status, title, problem, criteria, questions, observation: 'Li a tarefa e o código da tela.', rules: ['O que já funciona hoje continua igual'],
  scenarios: [{ given: 'a tela aberta', when: 'uso o caso comum', then: 'funciona e salva' }], files: ['frontend/src/features/boards'], size: 'M', goal: null,
  answers: Object.fromEntries(status === 'accepted' ? questions.map(q => [q.id, q.options[0]!]) : []), updatedAt: ago(hours),
});

const plan = (issue: number, status: Plan['status'], summary: string, steps: string[], hours: number, extra: Partial<Plan> = {}): Plan => ({
  issue, status, summary, steps: steps.map(title => ({ title, detail: `${title}, com teste em \`useDrag.test.ts\`.` })), questions: [], outOfScope: [], filesRead: 14, answers: {}, updatedAt: ago(hours), ...extra,
});

export function sampleState(repo: string, repoPath: string): State {
  const s = initialState(repo, repoPath);
  s.settings.capacity = 8; // sobra lugar para levar várias do backlog de uma vez
  s.proposals = {
    33: proposal(33, 'pending', 'Pomodoro timer integrado', 'Quem usa precisa de um contador de foco dentro do app.', ['O ciclo começa e para com um clique', 'O contador do dia aparece na tela'], 0.7,
      [{ id: 'q1', text: 'O timer continua ao trocar de tela?', why: 'Muda onde o tempo fica guardado.', options: ['Continua', 'Para'], recommended: 0 }]),
    38: proposal(38, 'pending', 'Ícone do quadro visível no tema claro', 'No tema claro o ícone fica da cor do fundo.', ['O ícone aparece nos dois temas'], 73,
      [{ id: 'q1', text: 'Trocar o ícone ou só a cor?', options: ['Só a cor', 'Trocar o ícone'], recommended: 0 }, { id: 'q2', text: 'Vale para os outros ícones do menu?', options: ['Sim, todos', 'Só este'], recommended: 1 }]),
    35: proposal(35, 'accepted', 'Guias de alinhamento no board', 'Alinhar post-its a olho é lento.', ['A linha guia aparece perto de outro post-it', 'O post-it encaixa ao soltar'], 3),
    29: proposal(29, 'accepted', 'Histórico do weekly review por ano', 'As revisões antigas são difíceis de achar.', ['Dá para escolher o ano'], 97),
    26: proposal(26, 'accepted', 'Board sem barreira em x:0 y:0', 'O post-it trava no canto do quadro.', ['O post-it passa do canto'], 30),
    58: proposal(58, 'accepted', 'Cores personalizadas nas prioridades', 'As cores das prioridades são fixas.', ['Dá para escolher a cor de cada prioridade', 'A cor aparece no Kanban', 'A cor continua depois de recarregar'], 5),
    22: proposal(22, 'accepted', 'Envio de anexos grandes', 'O envio trava com muitos arquivos.', ['Dez anexos sobem sem travar'], 60),
  };
  s.plans = {
    35: plan(35, 'pending', 'Ao arrastar um post-it, aparecem linhas guia, e ele encaixa perto do vizinho.', ['Calcular as guias', 'Desenhar as linhas', 'Encaixar ao soltar'], 0.25,
      { docs: [{ path: 'arquitetura.md' }, { path: 'adr/0003-zustand-no-frontend.md' }], questions: [{ id: 't1', text: 'O encaixe pode ser desligado?', options: ['Sim, com Alt', 'Não'], recommended: 0 }] }),
    29: plan(29, 'pending', 'O histórico ganha um seletor de ano.', ['Filtrar por ano', 'Mostrar o seletor'], 96, { docs: [{ path: 'regras/weekly-review.md' }] }),
    26: plan(26, 'approved', 'O quadro aceita posições negativas.', ['Tirar o limite', 'Ajustar a rolagem'], 26, { docs: [{ path: 'arquitetura.md' }] }),
    58: plan(58, 'approved', 'Cada prioridade ganha a cor que você escolher.', ['Guardar a cor', 'Mostrar no Kanban'], 4),
    22: plan(22, 'approved', 'Os anexos sobem um por vez.', ['Enviar em partes', 'Mostrar o progresso'], 50, { docs: [{ path: 'regras/anexos.md', change: 'o envio de anexos' }] }),
  };
  s.runs = {
    33: run(33, 'refine', 'waiting', 'po', 'Refinamento pronto: espera você', 0.7),
    38: run(38, 'refine', 'waiting', 'po', 'Refinamento pronto: espera você', 73),
    35: run(35, 'plan', 'waiting', 'tl', 'Plano pronto: espera você na porta 2', 0.25),
    29: run(29, 'plan', 'waiting', 'tl', 'Plano pronto: espera você na porta 2', 96),
    26: run(26, 'build', 'error', 'dv', 'O teste do arrasto não passou', 0.1),
    58: run(58, 'preview', 'waiting', 'qa', 'Testado no navegador: 1 critério falhou', 0.4),
    22: run(22, 'done', 'idle', 'qa', 'PR em rascunho', 24),
  };
  s.reviews = { 58: { issue: 58, summary: 'A troca de cor funciona na tela, mas não fica salva.', updatedAt: ago(0.4),
    suggestions: [{ text: 'Avisar quando a cor tem pouco contraste', why: 'Um texto claro some num fundo claro.', severity: 'baixa' }],
    e2e: { url: 'http://127.0.0.1:5401', checks: [
      { text: 'Dá para escolher a cor de cada prioridade', status: 'passou', file: 'e2e/escolher-cor.spec.ts', how: 'Trocou a cor das três prioridades.' },
      { text: 'A cor aparece no Kanban', status: 'passou', file: 'e2e/cor-no-kanban.spec.ts', how: 'Abriu o Kanban e comparou as cores.' },
      { text: 'A cor continua depois de recarregar', status: 'falhou', file: 'e2e/cor-salva.spec.ts', how: 'Escolheu o verde, recarregou a página e olhou de novo.', expected: 'A prioridade continuar verde.', actual: 'Voltou para a cor de antes.' },
    ] } }, 22: { issue: 22, summary: 'Os testes passam.', suggestions: [], prUrl: 'https://github.com/exemplo/pull/39', updatedAt: ago(24) } };
  const delivery = (issue: number, title: string, hours: number, agents: number, waiting: number, costUsd: number, redos: number, files: number, additions: number, deletions: number) =>
    ({ issue, title, repo, prUrl: `https://github.com/exemplo/pull/${issue + 17}`, at: ago(hours), costUsd, redos, time: { agentsMs: agents * 60_000, waitingMs: waiting * 60_000 }, code: { files, additions, deletions } });
  s.deliveries = [
    delivery(18, 'Filtro por etiqueta no Kanban', 170, 24, 95, 1.32, 0, 6, 214, 38),
    delivery(19, 'Lembrete repetido ao trocar o fuso', 120, 17, 40, 0.88, 1, 3, 76, 21),
    delivery(22, 'Envio de anexos grandes', 24, 38, 310, 2.05, 0, 9, 342, 57),
  ];
  s.backlog.week = [33, 35, 26];
  s.touched = { 33: ago(0.7), 35: ago(0.25), 58: ago(0.4), 26: ago(0.1), 22: ago(24), 38: ago(73), 29: ago(97) };
  for (const i of sampleTasks()) s.touched[i.number] ??= i.createdAt;
  const path = 'adr/0005-guias-de-alinhamento-no-cliente.md';
  s.docs[path] = { path, role: 'tl', issue: 35, kind: 'new', status: 'pending', updatedAt: ago(2), text: adrText('0005', {
    title: 'Guias de alinhamento calculadas no cliente',
    context: 'A #35 pede guias de alinhamento ao arrastar post-its no quadro. Elas precisam aparecer enquanto o mouse se move, sem atraso.',
    decision: 'Calcular as guias no navegador, comparando as bordas e o centro do post-it com os vizinhos visíveis. Nada vai para o servidor; só a posição final é salva.\n\n> Encaixa quando a distância é de até 6 px na tela.',
    consequences: ['Nenhuma rota nova no backend.', 'Com muitos post-its, só os que estão na tela entram na conta.', 'A #26 (barreira em x:0 y:0) usa a mesma conta de bordas.'],
    alternatives: ['Grade fixa de encaixe: mais simples, mas tira a liberdade do quadro.'],
  }, 35) };
  return s;
}
