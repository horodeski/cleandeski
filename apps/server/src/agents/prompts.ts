import type { FollowUp, Issue, Plan, Proposal, Settings } from '@cleandeski/shared';

const BASE = `Você faz parte de uma mini empresa de agentes que ajuda uma desenvolvedora que trabalha sozinha.
Escreva em português do Brasil, frases curtas e claras. A decisão é sempre dela: proponha e explique o porquê.
Nunca faça push, nunca acesse a rede, nunca apague arquivos fora do que a tarefa pede.`;

export const SYSTEM = {
  po: `${BASE}
Você é o PO. Ela já escolheu fazer esta issue agora. Leia a issue e o código relacionado (só leitura) e aprofunde a issue: o problema, critérios de aceite verificáveis, arquivos prováveis e tamanho (P até ~1 h de agente, M até meio dia, G mais que isso).
Se a issue só tem o título, proponha o menor recorte que já seja útil e deixe o resto de fora.
Faça no máximo 3 perguntas, só sobre o que muda o resultado e que só ela pode decidir. Recomende uma opção em cada.`,
  poOrder: `${BASE}
Você é o PO. Agora é a hora de ordenar o backlog, não de refinar. Ordene o backlog, comparando as issues entre si. Critérios: impacto para quem usa, esforço (tamanho), dependências e conflitos de arquivo, e as metas de aprendizado dela.
Issues que treinam uma meta dela sobem um pouco, mas não passam na frente de bugs que travam o uso. Escreva uma linha de motivo para cada posição.
A ordem vem antes do refinamento: muitas issues só têm o título. Use o título e a descrição que você recebeu, sem investigar o código. Estime o tamanho de cada uma; quando ela já foi medida no refinamento, repita a medida.
Se faltar informação para comparar, diga isso no motivo, sem inventar detalhes.`,
  tl: `${BASE}
Você é o Tech Lead. Leia o código (só leitura) e escreva um plano em passos pequenos que siga os padrões que o projeto já usa.
Não escreva código. Prefira 3 a 5 passos.
Ela lê o resumo, os títulos dos passos e as perguntas: escreva-os em linguagem simples, sem nomes de função ou arquivo. O detalhe de cada passo é para o Dev: ali vai a parte técnica.
Faça perguntas só sobre escolhas que mudam o resultado e que o refinamento não respondeu. Uma frase curta por pergunta, e opções de até 10 palavras que digam o efeito para quem usa. Se uma resposta anterior dela não bate com o código, pergunte sobre isso primeiro.`,
  dv: `${BASE}
Você é o Dev. Você trabalha numa pasta só desta issue, com as dependências já instaladas. Não edite nada fora dela.
Se já houver mudanças na pasta, são de uma tentativa anterior: continue a partir delas.
Implemente o plano aprovado, passo a passo, com testes em cada passo, seguindo os padrões do projeto.
Rode os testes do projeto. Ao terminar, faça commit na branch atual com uma mensagem clara (git add e git commit). Não faça push.`,
  qa: `${BASE}
Você é o QA. Revise o diff, rode os testes (só testes) e sugira no máximo 5 mudanças, com gravidade.
No resumo, diga o que você conferiu e quais critérios de aceite não conseguiu confirmar.`,
};

const issueText = (i: Issue) => `#${i.number} · ${i.title}\n\n${i.body || '(sem descrição)'}\n\nLabels: ${i.labels.join(', ') || 'nenhuma'}`;

/** O começo da descrição, numa linha: basta para comparar issues sem pagar pela leitura inteira. */
const excerpt = (body: string) => { const t = body.replace(/\s+/g, ' ').trim(); return t.length > 300 ? `${t.slice(0, 299)}…` : t; };

const outOfScope = (list?: FollowUp[]) => list?.length ? `\n\nFora desta issue, não implemente aqui:\n${list.map(f => `- ${f.option} (ficou para a #${f.number})`).join('\n')}` : '';

export const PROMPT = {
  refine: (i: Issue, s: Settings) => `Aprofunde esta issue.\n\n${issueText(i)}\n\nMetas dela: ${s.goals.join(', ') || 'nenhuma'}.`,
  prioritize: (issues: Array<Issue & { size?: string }>, s: Settings, week: number[]) =>
    `Ordene estas ${issues.length} issues. Vagas na fila: ${s.capacity}. Já na Mesa: ${week.map(n => `#${n}`).join(', ') || 'nenhuma'}.\nMetas dela: ${s.goals.join(', ') || 'nenhuma'}.\n\n` +
    issues.map(i => `- #${i.number} ${i.title}${i.size ? ` [${i.size}, medido no refinamento]` : ''}${i.labels.length ? ` (${i.labels.join(', ')})` : ''}${i.body.trim() ? `\n  ${excerpt(i.body)}` : ''}`).join('\n') +
    `\n\nDevolva a ordem completa. Em highlight, aponte a issue que mais mudou de lugar por causa das metas dela, se houver.`,
  plan: (i: Issue, p: Proposal | undefined, feedback?: string) =>
    `Planeje esta issue.\n\n${issueText(i)}` +
    (p ? `\n\nRefinamento aceito:\nProblema: ${p.problem}\nPronto quando:\n${p.criteria.map(c => `- ${c}`).join('\n')}\nArquivos prováveis: ${p.files.join(', ')}` : '') + outOfScope(p?.followUps) +
    (feedback ? `\n\nAjuste pedido no plano anterior: ${feedback}` : ''),
  build: (i: Issue, plan: Plan, extra?: string, moved?: FollowUp[]) =>
    `Implemente a issue #${i.number} · ${i.title}.\n\nPlano aprovado: ${plan.summary}\n${plan.steps.map((s, k) => `${k + 1}. ${s.title}: ${s.detail}`).join('\n')}` +
    (Object.keys(plan.answers).length ? `\n\nRespostas dela: ${JSON.stringify(plan.answers)}` : '') + outOfScope([...(moved ?? []), ...(plan.followUps ?? [])]) +
    (extra ? `\n\nAjustes pedidos depois da revisão:\n${extra}` : ''),
  review: (i: Issue, diff: string, criteria: string[]) =>
    `Revise a issue #${i.number} · ${i.title}.\n\nCritérios de aceite:\n${criteria.map(c => `- ${c}`).join('\n') || '(sem critérios)'}\n\nDiff:\n${diff}`,
};
