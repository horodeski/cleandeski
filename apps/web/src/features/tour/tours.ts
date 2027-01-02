export interface TourStep {
  /** Valor de data-tour do elemento destacado. Sem alvo, o balão aparece no centro. */
  target?: string;
  title: string;
  body: string;
}
export interface Tour { id: string; name: string; route: string; match: (path: string) => boolean; steps: TourStep[] }

export const TOURS: Tour[] = [
  {
    id: 'mesa', name: 'Mesa', route: '/', match: p => p === '/',
    steps: [
      { title: 'Bem-vinda ao cleandeski', body: 'Quatro agentes trabalham nas suas tarefas: PO, Tech Lead, Dev e QA. Você só decide, em 3 portas. Este tour leva 1 minuto.' },
      { target: 'doors', title: 'As 3 portas', body: 'A base tem uma coluna por etapa, e cada folha é uma tarefa. A folha cheia espera você. A apagada está com um agente e anda sozinha. Se algo der erro, a folha avisa com um ponto laranja, e dá para tentar de novo ali mesmo.' },
      { target: 'nova-tarefa', title: 'Tudo começa aqui', body: 'Teve uma ideia? Escreva só o título, ou capriche nos detalhes. Ela entra no backlog. O botão fica no topo das telas. Atalho: N.' },
      { target: 'backlog', title: 'O backlog', body: 'O que chegou do GitHub e ainda não começou. Clique na faixa para o quadro descer, abra um cartão e leve para o Refinar. Arraste a borda de baixo do quadro para aumentar.' },
      { target: 'porta-1', title: 'Porta 1 · Refinar', body: 'O PO começa pela tarefa que você leva do backlog: ele escreve o que é “pronto”, mede o tamanho e faz as perguntas.' },
      { target: 'porta-2', title: 'Porta 2 · Aprovar o plano', body: 'O Tech Lead lê o código e propõe um plano em passos. Nenhuma linha é escrita antes do seu ok.' },
      { target: 'porta-3', title: 'Porta 3 · Construção', body: 'Com o plano aprovado, o Dev constrói e o QA testa no navegador, sozinhos. Você volta na coluna Teste, para mandar arrumar ou abrir o PR, sempre em rascunho.' },
      { target: 'busca', title: 'A busca', body: 'Procure pelo título ou pelo número. As outras folhas ficam apagadas. Atalho: /.' },
      { target: 'vista', title: 'Mesa ou Lista', body: 'As mesmas tarefas, em colunas ou em pastas. Na Lista, cada etapa é uma pasta que abre e fecha.' },
      { target: 'gaveta', title: 'A gaveta', body: 'O que fica 2 dias sem ninguém mexer sai da Mesa e vem para cá. Para guardar antes disso, arraste a folha até aqui. Nada se perde: abra a gaveta e puxe de volta. E a tecla R abre a próxima folha que espera você.' },
      { target: 'consumo', title: 'O consumo', body: 'Quanto todas as tarefas gastaram hoje, somadas. Clique para ver a semana e quanto foi de cada tarefa. O detalhe de uma tarefa fica dentro dela.' },
      { target: 'rail', title: 'Navegação', body: 'Tarefas tem tudo numa tabela. A Documentação é a pasta docs/ do projeto: os agentes escrevem, e você lê e aceita. Embaixo ficam o Projeto, com o repositório e o Claude, e as Preferências.' },
      { target: 'tour-button', title: 'Um tour em cada tela', body: 'As outras telas também têm tour, e ele abre sozinho na primeira visita. Para rever, clique aqui ou aperte ?. Em Preferências, você escolhe o tema, os avisos e o limite de gasto.' },
    ],
  },
  {
    id: 'comecar', name: 'Por onde começar', route: '/comecar', match: p => p === '/comecar',
    steps: [
      { target: 'comecar-texto', title: 'Conte com as suas palavras', body: 'O que o sistema faz e para quem. Uma ou duas frases bastam, e é a única parte obrigatória. Se travar, comece de um exemplo.' },
      { target: 'comecar-perguntas', title: 'Umas perguntas rápidas', body: 'Cada uma muda uma decisão do projeto. Não sabe alguma? Deixe em branco, e o Tech Lead escolhe o mais simples.' },
      { target: 'comecar-margem', title: 'O que isso vai decidir', body: 'A margem muda a cada resposta. Quando fizer sentido para você, peça as sugestões. Nada é criado antes do seu aceite.' },
    ],
  },
  {
    id: 'refinar', name: 'Refinar', route: '/', match: p => p.startsWith('/refinar/'),
    steps: [
      { target: 'backlog-proposta', title: 'A folha do PO', body: 'A tarefa como ela vai ficar: regras, critérios e cenários de teste. Clique em qualquer texto para escrever por cima.' },
      { target: 'backlog-perguntas', title: 'Só você responde', body: 'No máximo 3 perguntas. Escolha uma opção, escreva outra resposta ou leve uma opção para uma tarefa separada.' },
      { target: 'backlog-acoes', title: 'Mandar para a próxima', body: 'Com tudo respondido, a folha segue para o Tech Lead, e a do PO fica atrás para você consultar. Se ficou maior do que valia, deixe para depois, no rodapé.' },
    ],
  },
  {
    id: 'issue', name: 'Plano, Construção e Teste', route: '/', match: p => p.startsWith('/issue/'),
    steps: [
      { target: 'issue-plano', title: 'A folha do plano', body: 'O que muda, o que só você decide e como vai ser feito. Clique num texto para editar, na seta do passo para ver o detalhe técnico, ou na folha de trás para rever o Refinar. O botão “Aprovar” só libera quando tudo estiver respondido. Em “Pedir ajuste”, você explica o que mudar.' },
      { target: 'issue-linha', title: 'Onde a tarefa está', body: 'Refinar, plano, construção, revisão e PR. Clique numa etapa, ou numa folha de trás, para rever o que foi decidido. A construção espera ao lado: um clique nela volta.' },
      { target: 'issue-criterios', title: 'Critério por critério', body: 'O que o QA testou no navegador. O que falhou já vem aberto: o esperado, o que aconteceu e a captura, que abre maior com um clique.' },
      { target: 'issue-qa', title: 'O que o QA sugere', body: 'Cada sugestão com a gravidade. Nenhuma impede de seguir: aceite ou recuse.' },
      { target: 'issue-arquivos', title: 'O que mudou no código', body: 'Abra um arquivo para ver cada linha que o Dev mexeu. Viu algo estranho? Clique na linha e diga o que ajustar.' },
      { target: 'issue-andamento', title: 'O andamento', body: 'Cada arquivo lido, cada edição e cada teste rodado, com quem fez e quando.' },
      { target: 'issue-pr', title: 'É com você', body: 'Mande para o Dev arrumar: vão juntos a falha, a captura, os seus comentários e as sugestões que você aceitou. Ou siga para o PR, sempre em rascunho.' },
      { target: 'issue-consumo', title: 'O custo desta tarefa', body: 'Só o que esta tarefa gastou, somado e por papel. O total de todas as tarefas fica no topo da Mesa.' },
    ],
  },
  {
    id: 'tarefas', name: 'Tarefas', route: '/tarefas', match: p => p === '/tarefas',
    steps: [
      { target: 'tarefas-filtros', title: 'Achar uma tarefa', body: 'Procure pelo título ou pelo número, e escolha onde ela está. “Só o que espera você” deixa só o que precisa de uma decisão sua.' },
      { target: 'tarefas-tabela', title: 'Todas num lugar só', body: 'Clique no título para abrir. Marque várias do backlog para levar todas de uma vez para o Refinar.' },
    ],
  },
  {
    id: 'documentacao', name: 'Documentação', route: '/documentacao', match: p => p === '/documentacao',
    steps: [
      { target: 'docs-sumario', title: 'O sumário', body: 'Quem escreve estas páginas são os agentes, conforme as tarefas andam. “proposta” espera a sua decisão, e “desatualizada?” é uma página que uma tarefa pode ter mudado.' },
      { target: 'docs-pagina', title: 'A página', body: 'As decisões aceitas e as regras entram no pedido de todo agente. O Tech Lead escreve as decisões, e o Dev, as regras e os guias. Nada entra sem o seu aceite.' },
      { target: 'docs-editar', title: 'Editar a página', body: 'Você não precisa, mas pode corrigir uma página. Salvar vira um commit na branch principal, só no seu computador.' },
    ],
  },
];

export const tourFor = (path: string) => TOURS.find(t => t.match(path));
