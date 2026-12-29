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
      { title: 'Bem-vinda ao cleandeski', body: 'Quatro agentes trabalham nas suas tarefas: PO, Tech Lead, Dev e QA. Você só decide, em 3 portas. Este tour leva 1 minuto.' },
      { target: 'doors', title: 'As 3 portas', body: 'A base tem uma coluna por etapa, e cada folha é uma tarefa. A folha cheia espera você. A apagada está com um agente e anda sozinha. Se algo der erro, a folha avisa com um ponto laranja, e dá para tentar de novo ali mesmo.' },
      { target: 'nova-tarefa', title: 'Tudo começa aqui', body: 'Teve uma ideia? Escreva só o título, ou capriche nos detalhes. Ela entra na coluna do PO. O botão fica no topo de toda tela. Atalho: N.' },
      { target: 'porta-1', title: 'Porta 1 · Refinar', body: 'As tarefas que ainda não começaram ficam aqui, com o PO. Abra uma folha e mande refinar: ele escreve o que é “pronto”, mede o tamanho e faz as perguntas.' },
      { target: 'porta-2', title: 'Porta 2 · Aprovar o plano', body: 'O Tech Lead lê o código e propõe um plano em passos. Nenhuma linha é escrita antes do seu ok.' },
      { target: 'porta-3', title: 'Porta 3 · Construção', body: 'Com o plano aprovado, o Dev constrói e o QA revisa, sozinhos. Você volta quando o PR está pronto para abrir, sempre em rascunho, ou se der erro.' },
      { target: 'busca', title: 'A busca', body: 'Procure pelo título ou pelo número. As outras folhas ficam apagadas. Atalho: /.' },
      { target: 'vista', title: 'Mesa ou Lista', body: 'As mesmas tarefas, em colunas ou em pastas. Na Lista, cada etapa é uma pasta que abre e fecha.' },
      { target: 'gaveta', title: 'A gaveta', body: 'O que fica 2 dias sem ninguém mexer sai da Mesa e vem para cá. Para guardar antes disso, arraste a folha até aqui. Nada se perde: abra a gaveta e puxe de volta. E a tecla R abre a próxima folha que espera você.' },
      { target: 'consumo', title: 'O consumo', body: 'Quanto todas as tarefas gastaram hoje, somadas. Clique para ver a semana e quanto foi de cada tarefa. O detalhe de uma issue fica dentro dela.' },
      { target: 'foco', title: 'O foco', body: '4 ciclos de 25 minutos, com pausas de 5. No foco, só um erro acende o sino. Atalho: F.' },
      { target: 'rail', title: 'Navegação', body: 'A Documentação guarda o porquê de cada escolha sua e vai junto no PR. Em Time, você vê o que cada papel está fazendo, escolhe o modelo de cada um e define as suas metas.' },
      { target: 'tour-button', title: 'Um tour em cada tela', body: 'As outras telas também têm tour, e ele abre sozinho na primeira visita. Para rever, clique aqui ou aperte ?. Logo acima você troca entre o modo claro e o escuro.' },
    ],
  },
  {
    id: 'refinar', route: '/', match: p => p.startsWith('/refinar/'),
    steps: [
      { target: 'backlog-proposta', title: 'A folha do PO', body: 'A tarefa como ela vai ficar: regras, critérios e cenários de teste. Clique em qualquer texto para escrever por cima.' },
      { target: 'backlog-perguntas', title: 'Só você responde', body: 'No máximo 3 perguntas. Escolha uma opção, escreva outra resposta ou leve uma opção para uma issue separada.' },
      { target: 'backlog-acoes', title: 'Mandar para a próxima', body: 'Com tudo respondido, a folha segue para o Tech Lead, e a do PO fica atrás para você consultar. Se ficou maior do que valia, deixe para depois, no rodapé.' },
    ],
  },
  {
    id: 'issue', route: '/', match: p => p.startsWith('/issue/'),
    steps: [
      { target: 'issue-plano', title: 'A folha do plano', body: 'O que muda, o que só você decide e como vai ser feito. Clique num texto para editar, na seta do passo para ver o detalhe técnico, ou na folha de trás para rever o Refinar. O botão “Aprovar” só libera quando tudo estiver respondido. Em “Pedir ajuste”, você explica o que mudar.' },
      { target: 'issue-linha', title: 'Onde a issue está', body: 'Refinar, plano, construção, revisão e PR. Clique numa etapa, ou numa folha de trás, para rever o que foi decidido. A construção espera ao lado: um clique nela volta.' },
      { target: 'issue-qa', title: 'O que o QA achou', body: 'O resumo da revisão e as sugestões, com a gravidade. Aceite ou recuse cada uma.' },
      { target: 'issue-arquivos', title: 'O que mudou', body: 'Abra um arquivo para ver cada linha que o Dev mexeu. Viu algo estranho? Clique na linha e diga o que ajustar.' },
      { target: 'issue-andamento', title: 'O andamento', body: 'Cada arquivo lido, cada edição e cada teste rodado, com quem fez e quando.' },
      { target: 'issue-pr', title: 'Abrir o PR', body: 'Se algo precisa mudar, peça o ajuste: ele volta para o Dev com os seus comentários e as sugestões que você aceitou. Se está bom, abra o PR em rascunho.' },
      { target: 'issue-consumo', title: 'O custo desta tarefa', body: 'Só o que esta issue gastou, somado e por papel. O total de todas as tarefas fica no topo da Mesa.' },
    ],
  },
];

export const tourFor = (path: string) => TOURS.find(t => t.match(path));
