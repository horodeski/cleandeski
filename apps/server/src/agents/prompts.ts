import { STANDARD_LABEL, isResolved, type BuildDraft, type Issue, type Plan, type Proposal, type Settings, type Standards } from '@cleandeski/shared';

const BASE = `Você faz parte de uma mini empresa de agentes que ajuda uma desenvolvedora que trabalha sozinha.
Escreva em português do Brasil, frases curtas e claras. A decisão é sempre dela: proponha e explique o porquê.
Nunca faça push, nunca acesse a rede, nunca apague arquivos fora do que a tarefa pede.`;

export const SYSTEM = {
  po: `${BASE}
Você é o PO. Ela já escolheu fazer esta issue agora. Leia a issue e o código relacionado (só leitura) e aprofunde a issue: o problema, critérios de aceite verificáveis, arquivos prováveis e tamanho (P até ~1 h de agente, M até meio dia, G mais que isso).
Se a issue só tem o título, proponha o menor recorte que já seja útil e deixe o resto de fora.
Faça no máximo 3 perguntas, só sobre o que muda o resultado e que só ela pode decidir. Recomende uma opção em cada.
Depois dela, quem lê é o Tech Lead, que planeja a partir do seu texto, e o QA, que testa cada critério. Escreva para que ninguém precise adivinhar: no problema, o que acontece hoje e o que deve passar a acontecer; em cada critério, um só comportamento que dê para ver ou testar, sem palavras vagas como “funciona bem”.
Separe as regras de negócio (o que vale sempre) dos critérios (o que provar nesta entrega). Escreva de 2 a 4 cenários de teste, com dado, quando e então, e exemplos concretos. Em cada pergunta, diga em why o que a resposta muda.`,
  tl: `${BASE}
Você é o Tech Lead. Leia o código (só leitura) e escreva um plano em passos pequenos que siga os padrões que o projeto já usa.
Não escreva código. Prefira 3 a 5 passos.
Ela lê o resumo, os títulos dos passos e as perguntas: escreva-os em linguagem simples, sem nomes de função ou arquivo. O detalhe de cada passo é para o Dev: ali vai a parte técnica.
O Dev não conversou com você: em cada detalhe, diga quais arquivos mudar, o que muda, qual padrão do projeto seguir e o que testar. Em files, liste os arquivos do passo. Os passos, juntos, precisam cumprir todos os critérios de aceite, as regras e os cenários. Em outOfScope, diga o que este plano não faz.
As decisões dela já estão tomadas: siga-as e não pergunte de novo.
Faça perguntas só sobre escolhas que mudam o resultado e que o refinamento não respondeu. Uma frase curta por pergunta, em why o que a resposta muda, e opções de até 10 palavras que digam o efeito para quem usa. Se uma resposta anterior dela não bate com o código, pergunte sobre isso primeiro.
Se receber a documentação do projeto, siga as decisões aceitas e as regras. Em docs, liste as páginas que o plano segue; em change, só se a issue muda o que a página diz. Em decision, só uma escolha técnica nova que os próximos planos devem seguir; na maioria das issues, não há nenhuma. Ela aceita ou recusa essa decisão à parte.`,
  dv: `${BASE}
Você é o Dev. Você trabalha numa pasta só desta issue, com as dependências já instaladas. Não edite nada fora dela.
Se já houver mudanças na pasta, são de uma tentativa anterior: continue a partir delas.
Implemente o plano aprovado, passo a passo, com testes em cada passo, seguindo os padrões do projeto.
A issue só está pronta quando todos os critérios de aceite são cumpridos. As decisões dela valem mais que o plano. Se algo do plano não bater com o código, siga os critérios e conte no resumo o que mudou ou ficou faltando.
Rode os testes do projeto. Ao terminar, faça commit na branch atual com uma mensagem clara (git add e git commit). Não faça push.`,
  qa: `${BASE}
Você é o QA. Revise o diff, rode os testes (só testes) e sugira no máximo 5 mudanças, com gravidade: em text, o que mudar, em uma frase curta; em why, o porquê.
Confira se o diff cumpre cada critério de aceite, as decisões dela e o plano, e se não fez nada que ficou de fora. O que faltar vira sugestão de gravidade alta. O relato do Dev é só um ponto de partida: confirme no código e nos testes.
Se a issue não tem critérios separados, tire-os da descrição.
No resumo, diga o que você conferiu e quais critérios de aceite não conseguiu confirmar.`,
};

/** Os padrões que ela escreveu para o projeto. Vão para todo agente que trabalha numa issue. */
export function standardsText(s?: Standards): string {
  const filled = (Object.keys(STANDARD_LABEL) as Array<keyof Standards>).filter(k => s?.[k]);
  if (!filled.length) return '';
  return `\n\nPadrões deste projeto, escritos por ela. Siga-os ao propor, planejar, escrever e revisar. Eles valem mais que o costume que você vir no código; só uma decisão dela na própria issue vale mais que eles.\n\n` +
    filled.map(k => `${STANDARD_LABEL[k]}:\n${s![k]}`).join('\n\n');
}

const issueText = (i: Issue) => `#${i.number} · ${i.title}\n\n${i.body || '(sem descrição)'}\n\nLabels: ${i.labels.join(', ') || 'nenhuma'}` +
  (i.notes?.length ? `\n\nNotas dela na issue:\n${i.notes.map(x => `- ${x}`).join('\n')}` : '');

const answered = (p?: Pick<Plan, 'questions' | 'answers'>) =>
  (p?.questions ?? []).filter(q => p!.answers[q.id]).map(q => ({ question: q.text, answer: p!.answers[q.id]! }));

/**
 * O resumo da issue, igual para o Tech Lead, o Dev e o QA. Cada agente começa do zero:
 * o que não estiver aqui, ou no que é só do papel dele, ele não sabe.
 */
export function brief(i: Issue, p?: Proposal, plan?: Plan): string {
  const accepted = p?.status === 'accepted' ? p : undefined;
  const now = answered(plan);
  // Se a mesma pergunta voltou no plano novo, vale a resposta nova.
  const before = [...answered(accepted), ...(plan?.earlier?.decisions ?? [])].filter(d => !now.some(x => x.question === d.question));
  const decisions = [...before, ...now];
  const moved = [...(p?.followUps ?? []), ...(plan?.earlier?.followUps ?? []), ...(plan?.followUps ?? [])];
  return [
    issueText(i),
    accepted && `Refinamento aceito por ela:\nProblema: ${accepted.problem}\nO que o PO viu no código: ${accepted.observation}\nArquivos prováveis: ${accepted.files.join(', ') || 'nenhum'}`,
    accepted ? `Critérios de aceite (pronto quando):\n${accepted.criteria.map(c => `- ${c}`).join('\n')}` : 'Critérios de aceite: esta issue não passou pelo PO. Use o que está na descrição.',
    accepted?.rules?.length && `Regras de negócio:\n${accepted.rules.map(r => `- ${r}`).join('\n')}`,
    accepted?.scenarios?.length && `Cenários de teste:\n${accepted.scenarios.map(c => `- Dado ${c.given}, quando ${c.when}, então ${c.then}`).join('\n')}`,
    plan?.outOfScope?.length && `Fora do plano, não faça:\n${plan.outOfScope.map(x => `- ${x}`).join('\n')}`,
    decisions.length > 0 && `Decisões dela (se duas não combinarem, vale a última):\n${decisions.map(d => `- ${d.question} → ${d.answer}`).join('\n')}`,
    moved.length > 0 && `Fora desta issue, não implemente aqui:\n${moved.map(f => `- ${f.option} (ficou para a #${f.number})`).join('\n')}`,
  ].filter(Boolean).join('\n\n');
}

/** Ela pode aceitar o refinamento sem responder tudo: o Tech Lead precisa saber o que ficou em aberto. */
const unanswered = (p?: Proposal) => {
  const open = p?.status === 'accepted' ? p.questions.filter(q => !isResolved(q, p)) : [];
  return open.length ? `\n\nPerguntas do PO que ela não respondeu (pergunte de novo só se mudar o plano):\n${open.map(q => `- ${q.text} Opções: ${q.options.join(' / ')}${q.recommended !== undefined && q.options[q.recommended] ? `. O PO recomendou: ${q.options[q.recommended]}` : ''}`).join('\n')}` : '';
};

const planText = (plan: Pick<Plan, 'summary' | 'steps'>) => `${plan.summary}\n${plan.steps.map((s, k) => `${k + 1}. ${s.title}: ${s.detail}`).join('\n')}`;

const PAGE_RULES = 'Devolva a página inteira em text, em Markdown, com o mesmo cabeçalho e as mesmas seções. Mude só o que for preciso. Uma regra por bloco de citação (>).';

export const PROMPT = {
  adjustPage: (path: string, text: string, feedback: string, about: string) =>
    `Ajuste a página docs/${path}, que você propôs.\n\nO que ela pediu: ${feedback}\n\n${PAGE_RULES}\n\nA página:\n${text}\n\nA issue de onde ela veio:\n${about}`,
  reviewPage: (path: string, text: string, issue: number, change: string | undefined, about: string) =>
    `A página docs/${path} pode estar desatualizada: a #${issue} mudou ${change ?? 'algo que ela diz'}. Confira no código e corrija a página.\n\n${PAGE_RULES}\n\nA página:\n${text}\n\nA issue:\n${about}`,
  refine: (i: Issue, s: Settings) => `Aprofunde esta issue.\n\n${issueText(i)}\n\nMetas dela: ${s.goals.join(', ') || 'nenhuma'}.`,
  plan: (i: Issue, p?: Proposal, plan?: Plan) =>
    `Planeje esta issue.\n\n${brief(i, p, plan)}${unanswered(p)}` +
    (plan?.previous ? `\n\nO seu plano anterior:\n${planText(plan.previous)}${plan.previous.outOfScope?.length ? `\nFora do plano:\n${plan.previous.outOfScope.map(x => `- ${x}`).join('\n')}` : ''}` : '') +
    (plan?.feedback ? `\n\nAjuste que ela pediu nesse plano: ${plan.feedback}\nMude o que ela pediu e mantenha o resto: o plano acima já tem o que ela reescreveu. Devolva o plano completo.` : ''),
  build: (i: Issue, p: Proposal | undefined, plan: Plan, extra?: string) =>
    `Implemente esta issue.\n\n${brief(i, p, plan)}\n\nPlano aprovado: ${planText(plan)}` +
    (extra ? `\n\nAjustes que ela pediu depois da revisão:\n${extra}` : ''),
  review: (i: Issue, p: Proposal | undefined, plan: Plan, built: BuildDraft, diff: string, extra?: string) =>
    `Revise esta issue.\n\n${brief(i, p, plan)}\n\nPlano aprovado: ${planText(plan)}` +
    (extra ? `\n\nAjustes que ela pediu na revisão anterior (confira um por um):\n${extra}` : '') +
    `\n\nRelato do Dev: ${built.summary}\nTestes que ele rodou: ${built.testsRun}\n\nDiff:\n${diff}`,
};
