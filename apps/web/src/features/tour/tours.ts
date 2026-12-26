export interface TourStep {
  /** Valor de data-tour do elemento destacado. Sem alvo, o balão aparece no centro. */
  target?: string;
  title: string;
  body: string;
}
export interface Tour { id: string; route: string; match: (path: string) => boolean; steps: TourStep[] }

export const TOURS: Tour[] = [
  {
    id: 'mesa', route: '/', match: p => p === '/',
    steps: [
      { title: 'Bem-vinda ao cleandeski', body: 'Quatro agentes trabalham nas suas issues: PO, Tech Lead, Dev e QA. Você só decide, em 3 portas. Este tour leva 1 minuto.' },
      { target: 'doors', title: 'As 3 portas', body: 'Cada porta é um tipo de decisão, e o número grande é quanto espera você. Dentro de qualquer porta, o jeito é o mesmo: ler, decidir, seguir.' },
      { target: 'nova-tarefa', title: 'Tudo começa aqui', body: 'Teve uma ideia? Escreva só o título, ou capriche nos detalhes. Ela vira uma issue no fim do backlog. O botão fica no topo de toda tela. Atalho: N.' },
      { target: 'porta-1', title: 'Porta 1 · Backlog', body: 'O PO monta uma ordem de prioridade para você, e você decide o que entra na fila. Depois ele aprofunda as issues rasas da fila: o que é “pronto”, o tamanho e as perguntas. Tudo na mesma tela.' },
      { target: 'porta-2', title: 'Porta 2 · Aprovar o plano', body: 'O Tech Lead lê o código e propõe um plano em passos. Nenhuma linha é escrita antes do seu ok.' },
      { target: 'porta-3', title: 'Porta 3 · Construção', body: 'Com o plano aprovado, o Dev constrói e o QA revisa, sozinhos. Você volta quando o PR está pronto para abrir, sempre em rascunho, ou se der erro.' },
      { target: 'ronda', title: 'A ronda', body: 'Passa pelas portas em ordem, começando pela que tem algo esperando. Atalho: R. As teclas 1 a 3 abrem cada porta.' },
      { target: 'running', title: 'Andando sozinho', body: 'O que os agentes estão fazendo agora, sem precisar de você. Se algo der erro, aparece aqui em vermelho, e dá para tentar de novo.' },
      { target: 'semana', title: 'A fila', body: 'O que já foi feito, o que está na Mesa e quantas vagas sobram. Você monta a fila na porta 1.' },
      { target: 'empresa', title: 'Seu time', body: 'Quem está livre e quem está trabalhando. Em “Ajustar”, você liga ou desliga papéis, escolhe o modelo de cada um e define as suas metas.' },
      { target: 'consumo', title: 'O consumo', body: 'Quanto todas as tarefas gastaram hoje, somadas. Clique para ver a semana e quanto foi de cada tarefa. O detalhe de uma issue fica dentro dela.' },
      { target: 'foco', title: 'O foco', body: '4 ciclos de 25 minutos, com pausas de 5. No foco, só um erro acende o sino. Atalho: F.' },
      { target: 'rail', title: 'Navegação', body: 'Passe o mouse e a barra abre, com o nome de cada tela. A Documentação guarda o porquê de cada escolha sua e vai junto no PR.' },
      { target: 'tour-button', title: 'Um tour em cada tela', body: 'As outras telas também têm tour, e ele abre sozinho na primeira visita. Para rever, clique aqui ou aperte ?. Logo acima ficam as configurações: o projeto, os padrões e o time.' },
    ],
  },
  {
    id: 'backlog', route: '/backlog', match: p => p.startsWith('/backlog'),
    steps: [
      { target: 'backlog-hero', title: 'O backlog', body: 'Tudo o que você e o PO decidem juntos fica aqui: a ordem à esquerda e a issue selecionada à direita. Uma tarefa nova só precisa de um título.' },
      { target: 'backlog-sugestao', title: 'A ordem que o PO montou', body: 'Aqui diz de quem é a ordem que você está vendo. O PO compara todas as issues e sugere uma prioridade. Você usa a dele ou mantém a sua.' },
      { target: 'backlog-ordem', title: 'A prioridade, com o porquê', body: 'Cada linha diz por que está ali. Arraste para mudar: o que você tirar do lugar fica marcado, com a posição que o PO tinha sugerido.' },
      { target: 'weekline', title: 'A linha da fila', body: 'O que está acima da linha cabe na fila. Arraste uma issue por cima dela para entrar ou sair.' },
      { target: 'backlog-vagas', title: 'As vagas', body: 'Quantas issues andam de uma vez, a partir de 1.' },
      { target: 'mandar-fila', title: 'Mandar para a Mesa', body: 'O PO aprofunda as issues rasas da fila, e elas mudam para “É com você” aqui mesmo. As que já estão claras vão direto para o Tech Lead.' },
      { target: 'backlog-proposta', title: 'A proposta do PO', body: 'O que muda, os critérios de “pronto quando” e o tamanho. O texto que você escreveu continua logo abaixo.' },
      { target: 'backlog-perguntas', title: 'Só você responde', body: 'No máximo 3 perguntas, cada uma com uma opção recomendada. Se uma opção merecer um trabalho à parte, leve-a para uma issue separada.' },
      { target: 'backlog-acoes', title: 'Decidir', body: 'A aceita, E edita e D devolve ao backlog. Ao aceitar, o Tech Lead começa o plano. Se ficou maior do que valia, devolva: a vaga fica livre.' },
    ],
  },
  {
    id: 'issue', route: '/', match: p => p.startsWith('/issue/'),
    steps: [
      { target: 'issue-plano', title: 'A spec', body: 'O que muda, o que só você decide e como vai ser feito. Clique num passo para ver o detalhe técnico. O botão “Aprovar” só libera quando todas estiverem respondidas. Em “Pedir ajuste”, você explica o que mudar.' },
      { target: 'issue-andamento', title: 'O andamento', body: 'Cada arquivo lido, cada edição e cada teste rodado, com quem fez e quando.' },
      { target: 'issue-qa', title: 'O que o QA achou', body: 'O resumo da revisão e as sugestões, com a gravidade. Aceite ou recuse cada uma.' },
      { target: 'issue-arquivos', title: 'O que mudou', body: 'Abra um arquivo para ver cada linha que o Dev mexeu. Viu algo estranho? Clique no número da linha e diga o que ajustar.' },
      { target: 'issue-pr', title: 'Abrir o PR', body: 'Se algo precisa mudar, peça o ajuste: ele volta para o Dev com os seus comentários e as sugestões que você aceitou. Se está bom, abra o PR em rascunho.' },
      { target: 'issue-linha', title: 'A linha do tempo', body: 'Onde a issue está: plano, construção, revisão e PR. Clique num passo já feito para rever. A branch e o link da issue ficam aqui.' },
      { target: 'issue-consumo', title: 'O consumo desta issue', body: 'Só o que esta issue gastou, somado e por papel. O total de todas as tarefas fica no topo da tela.' },
    ],
  },
];

export const tourFor = (path: string) => TOURS.find(t => t.match(path));
