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
      { title: 'Bem-vinda ao cleandeski', body: 'Cinco agentes trabalham nas suas issues: PO, Scrum, Tech Lead, Dev e QA. Você só decide, em 4 portas. Este tour leva 1 minuto.' },
      { target: 'doors', title: 'As 4 portas', body: 'Cada porta é um tipo de decisão, e o número grande é quanto espera você. Dentro de qualquer porta, o jeito é o mesmo: ler, decidir, seguir.' },
      { target: 'porta-1', title: 'Porta 1 · Refinar', body: 'O PO aprofunda as issues rasas: o problema, os critérios de “pronto quando”, os arquivos e o tamanho. Você aceita, edita ou descarta.' },
      { target: 'porta-2', title: 'Porta 2 · Priorizar', body: 'O Scrum sugere a ordem do backlog e o que cabe na fila, levando em conta as suas metas. Você aceita ou mantém a sua ordem.' },
      { target: 'porta-3', title: 'Porta 3 · Aprovar o plano', body: 'O Tech Lead lê o código e propõe um plano em passos. Nenhuma linha é escrita antes do seu ok.' },
      { target: 'dev', title: 'O Dev', body: 'Com o plano aprovado, a issue vem para cá. O Dev trabalha sozinho, e você acompanha quando quiser. Ele só chama se der erro.' },
      { target: 'porta-4', title: 'Porta 4 · Testar a prévia', body: 'O QA revisa e roda os testes, e monta um checklist para você testar na branch. O PR só abre depois que tudo passar, e sempre em rascunho.' },
      { target: 'ronda', title: 'A ronda', body: 'Passa pelas portas em ordem, começando pela que tem algo esperando. Atalho: R. As teclas 1 a 4 abrem cada porta.' },
      { target: 'running', title: 'Andando sozinho', body: 'O que os agentes estão fazendo agora, sem precisar de você. Se algo der erro, aparece aqui em vermelho, e dá para tentar de novo.' },
      { target: 'semana', title: 'A fila', body: 'O que já foi feito, o que está na Mesa e quantas vagas sobram. Você monta a fila na porta 2.' },
      { target: 'empresa', title: 'Seu time', body: 'Quem está livre e quem está trabalhando. Em “Ajustar”, você liga ou desliga papéis, escolhe o modelo de cada um e define as suas metas.' },
      { target: 'consumo', title: 'O consumo', body: 'Quanto todas as tarefas gastaram hoje, somadas. Clique para ver a semana e quanto foi de cada tarefa. O detalhe de uma issue fica dentro dela.' },
      { target: 'foco', title: 'O foco', body: '4 ciclos de 25 minutos, com pausas de 5. No foco, só um erro acende o sino. Atalho: F.' },
      { target: 'rail', title: 'Navegação', body: 'Mesa, Diário de decisões, Backlog, Seu time e o foco. O Diário guarda o porquê de cada escolha sua e vai junto no PR.' },
      { target: 'tour-button', title: 'Um tour em cada tela', body: 'As outras telas também têm tour, e ele abre sozinho na primeira visita. Para rever, abra a engrenagem ou aperte ?. Conectar também fica aqui.' },
    ],
  },
  {
    id: 'refinar', route: '/refinar', match: p => p.startsWith('/refinar'),
    steps: [
      { target: 'refinar-lista', title: 'O que o PO refinou', body: 'As propostas que esperam você. Use J e K para passar de uma para outra.' },
      { target: 'refinar-antes', title: 'Como está hoje', body: 'A issue como você escreveu, e o que o PO percebeu ao ler o código. Assim dá para ver o que ele entendeu.' },
      { target: 'refinar-proposta', title: 'A proposta do PO', body: 'Um título claro, o problema, os critérios de “pronto quando”, os arquivos prováveis, o tamanho e a meta que a issue treina.' },
      { target: 'refinar-perguntas', title: 'Só você responde', body: 'No máximo 3 perguntas, cada uma com uma opção recomendada. Se você escolher diferente, isso fica registrado no diário. Se uma opção merecer um trabalho à parte, leve-a para uma issue separada.' },
      { target: 'refinar-acoes', title: 'Decidir', body: 'A aceita, E edita e D descarta. Aceitar atualiza a issue no GitHub e a manda para a porta 2.' },
      { target: 'refinar-rasas', title: 'Issues rasas', body: 'Issues com pouca descrição que ainda não têm proposta. Peça ao PO para refinar algumas de cada vez.' },
    ],
  },
  {
    id: 'priorizar', route: '/priorizar', match: p => p.startsWith('/priorizar'),
    steps: [
      { target: 'priorizar-hero', title: 'O backlog', body: 'Todas as issues abertas, na ordem em que vão ser feitas. O Scrum sugere, e você decide.' },
      { target: 'priorizar-ordem', title: 'A ordem, com o porquê', body: 'Cada linha diz por que está ali. Arraste para mudar, ou clique numa linha e use ↑ ↓. Depois, salve.' },
      { target: 'priorizar-porque', title: 'Sugestão do Scrum', body: 'Quando o Scrum muda a ordem, ele explica a issue que mais subiu. Você aceita ou mantém a sua.' },
      { target: 'weekline', title: 'A linha da fila', body: 'O que está acima da linha cabe na fila. Arraste uma issue por cima dela para entrar ou sair. Quantas cabem você ajusta ao lado, em Vagas.' },
      { target: 'priorizar-semana', title: 'A fila', body: 'Escolha quantas issues entram de uma vez, a partir de 1. Aqui você vê o que já está na Mesa e o que entraria agora.' },
      { target: 'mandar-semana', title: 'Mandar para a Mesa', body: 'O Tech Lead começa a planejar cada issue nova. Os planos chegam na porta 3.' },
      { target: 'priorizar-metas', title: 'Suas metas', body: 'Issues que treinam uma meta sua sobem um pouco, mas nunca passam na frente de um bug que trava o uso.' },
    ],
  },
  {
    id: 'issue', route: '/', match: p => p.startsWith('/issue/'),
    steps: [
      { target: 'issue-plano', title: 'A spec', body: 'O que muda, o que só você decide e como vai ser feito. Clique num passo para ver o detalhe técnico. O botão “Aprovar” só libera quando todas estiverem respondidas. Em “Pedir ajuste”, você explica o que mudar.' },
      { target: 'issue-andamento', title: 'O andamento', body: 'Cada arquivo lido, cada edição e cada teste rodado, com quem fez e quando.' },
      { target: 'issue-qa', title: 'O que o QA achou', body: 'O resumo da revisão e as sugestões, com a gravidade. Aceite ou recuse cada uma: as aceitas vão para o Dev.' },
      { target: 'issue-checklist', title: 'O checklist', body: 'Rode o app na branch e marque cada item. O que não passou volta para o Dev com o seu comentário. Com tudo passando, abra o PR em rascunho.' },
      { target: 'issue-linha', title: 'A linha do tempo', body: 'Onde a issue está: plano, construção, revisão e prévia. Clique num passo já feito para rever. A branch e o link da issue ficam aqui.' },
      { target: 'issue-consumo', title: 'O consumo desta issue', body: 'Só o que esta issue gastou, somado e por papel. O total de todas as tarefas fica no topo da tela.' },
    ],
  },
];

export const tourFor = (path: string) => TOURS.find(t => t.match(path));
