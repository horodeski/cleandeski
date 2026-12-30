# cleandeski

Uma mini empresa de agentes para quem trabalha sozinha. Quatro papéis trabalham: **PO, Tech Lead, Dev e QA**. Você só os encontra em **3 portas**, e todas funcionam do mesmo jeito: ler, decidir, seguir.

| Porta | Com quem | O que você decide |
|---|---|---|
| 1 · Refinar | PO | O que começa agora e a proposta para cada tarefa rasa (responder, editar, mandar para o Plano ou deixar para depois) |
| 2 · Aprovar o plano | Tech Lead | O plano em passos, antes de qualquer código (responder, editar, pedir ajuste ou aprovar) |
| 3 · Construção | Dev e QA | As sugestões da revisão, o código que mudou (com comentário por linha), os ajustes para o Dev e o PR em rascunho |

O fluxo é de Kanban, com um limite de tarefas ao mesmo tempo (em `/time`). Uma **tarefa nova** só precisa de um título e entra no **backlog**: um quadro que desce por cima da Mesa, com tudo o que ainda não começou, separado em bugs, melhorias, ideias e dúvidas. Arraste a borda de baixo dele para aumentar ou diminuir. Clique num cartão para ler a tarefa e **levar para o Refinar**, e o PO começa. As que já têm critérios ou uma boa descrição também podem ir direto para o Plano. Se o PO descobrir que uma tarefa é maior do que valia, você a devolve ao backlog e a vaga fica livre.

A Mesa tem duas vistas, em colunas ou em pastas (**Lista**), e uma busca por título ou número. O que fica 2 dias sem ninguém mexer vai para a **gaveta**, embaixo da Mesa, e volta com um clique. Para guardar antes disso, arraste a folha até ela; para tirar, arraste de volta.

A tela **Tarefas** mostra todas numa tabela, com busca, filtros e ordem, e leva várias do backlog de uma vez.

A **Documentação** é a pasta `docs/` do seu repositório, em forma de caderno: visão geral, decisões (`adr/`), regras de negócio (`regras/`), guias e histórico. Os agentes leem as decisões aceitas e as regras antes de cada etapa. Quando um plano pede uma decisão nova, o Tech Lead escreve uma proposta, e ela só vale depois do seu aceite. Se uma tarefa mudar o que uma página diz, aparece um aviso, e você pode pedir para o PO revisar. Editar, aceitar e criar páginas vira um commit na branch principal do seu clone, sem mexer nos arquivos que você tem abertos. O push fica com você.

Na Construção, o Dev escreve o código e o QA revisa, sem precisar de você. Eles só chamam se der erro ou quando falta abrir o PR. Tudo que você decide fica guardado no diário de decisões e entra na descrição do PR.

## Rodar em 1 minuto (modo de exemplo)

Não precisa de Claude nem de GitHub. Usa respostas, tarefas e páginas de exemplo.

```bash
npm install
npm run dev:mock
```

Abra http://localhost:5317.

## Ligar o seu Claude e o seu repositório

1. **Claude.** O cleandeski usa o [Claude Agent SDK](https://docs.claude.com/en/docs/agent-sdk/overview), com o mesmo login do Claude Code. Rode `claude` no terminal e faça `/login`. Se preferir uma chave de API, defina `ANTHROPIC_API_KEY`.
2. **Um clone do repositório.** Pode ser o que você já usa: o Dev não mexe nele. Se ainda não tiver um:
   ```bash
   git clone https://github.com/horodeski/workspace ~/cleandeski/workspace
   ```
3. **Token do GitHub.** Crie um token fine-grained só para esse repositório, com:
   - Issues: leitura e escrita (para criar tarefas e atualizar a issue quando você aceita o refinamento);
   - Contents: leitura;
   - Pull requests: escrita (para abrir o PR em rascunho).
4. **`.env`.** Copie `.env.example` para `.env` e preencha:
   ```
   AGENTS=claude
   GITHUB_TOKEN=github_pat_...
   GITHUB_REPO=horodeski/workspace
   REPO_PATH=/Users/voce/cleandeski/workspace
   ```
5. Rode `npm run dev`, abra http://localhost:5317, vá em **Projeto**, na barra lateral, e clique em **Ler as tarefas**.

No Windows, rode o servidor e a web em dois terminais: `npm run dev -w @cleandeski/server` e `npm run dev -w @cleandeski/web`.

## Os padrões do seu projeto

Em `/padroes` (na barra lateral, **Padrões** ainda está “em breve”), você escreve a arquitetura, o design, o jeito de escrever o código, os testes e o que não fazer. Os quatro agentes seguem em toda tarefa. O que ficar vazio, eles tiram do código.

## O que cada papel pode fazer

O servidor decide o que cada agente pode usar. Não é o agente que decide.

| Papel | Ferramentas | Nunca |
|---|---|---|
| PO, Tech Lead | Ler, procurar arquivos | Editar, rodar comandos |
| Dev | Ler, editar, rodar testes, `git add` e `git commit` | `git push`, rede (`curl`, `wget`), `rm -rf /`, `npm publish`, `gh` |
| QA | Ler, rodar testes, ler o git | Editar, outros comandos |

O push e o PR só acontecem quando você clica em **Abrir PR em rascunho**. Os agentes não conseguem fazer push: a regra fica em `apps/server/src/agents/claudeRunner.ts` (`bashPolicy`) e tem testes.

## Arquitetura

```
packages/shared     tipos e schemas (zod), usados pelo servidor, pela web e como formato de resposta do Claude
apps/server         Fastify + TypeScript
  agents/           AgentRunner: ClaudeRunner (Agent SDK) e MockRunner; prompts de cada papel
  services/         Company: os casos de uso (refinar, planejar, construir, revisar, PR)
                    overview: calcula as 3 portas a partir do estado
                    docs: junta a pasta docs/ com o que espera você
  github/ git/      GitHub REST e git local, cada um com uma versão em memória para testes
  store/            estado num JSON (apps/server/data/state.json): fácil de ler e de apagar
  http/             rotas, validação com zod e eventos (SSE) para a tela se atualizar sozinha
apps/web            React 19 + Vite + TanStack Query + React Router
  api/              cliente tipado e hooks (useAction, useLiveUpdates)
  features/         uma pasta por tela: portas, tarefas, docs, dados, folha, issue, time, configuracoes
  ui/               kit visual (Panel, Well, KV, Pill…) e o CSS
```

Algumas decisões:

- **Respostas em JSON com schema.** Cada papel devolve um objeto validado pelo mesmo schema zod que a tela usa. Se o Claude sair do formato, a issue mostra o erro em vez de quebrar a tela.
- **Trabalho em segundo plano.** As ações respondem `202` na hora. Os agentes trabalham e avisam por SSE, e a Mesa mostra a folha apagada, andando sozinha.
- **Uma pasta por issue.** Cada tarefa que começa ganha um `git worktree` em `<clone>-worktrees/<issue>-<titulo>`, com a branch `cleandeski/<issue>-<titulo>`. O Tech Lead, o Dev e o QA trabalham nela, e várias issues andam ao mesmo tempo. O PO lê o clone.
  - A pasta sai do **último commit** da branch aberta no clone. O que está sem commit não entra, e o Andamento avisa.
  - Antes de o Dev começar, o servidor copia os `.env` locais (menos o de produção) e roda `npm ci`. Na primeira vez, isso demora um pouco.
  - Quando o PR abre, a pasta é apagada e a branch fica. Se houver algo sem commit, a pasta também fica.
  - As pastas são separadas, mas o banco de dados e as portas do `.env` são os mesmos.
- **Trocar de modelo por papel.** Em **cleandeski**, cada papel usa o "Modelo grande" ou o "Modelo rápido" (`MODEL_BIG` e `MODEL_FAST` no `.env`).

## Testes

```bash
npm test          # shared, servidor e web (Vitest + Testing Library)
npm run typecheck
```

O servidor testa o fluxo inteiro com o MockRunner e o GitHub e o git em memória: a tarefa nova, o backlog, refinar, o plano, o Dev, o QA, os ajustes e o PR. Também testa os worktrees com git de verdade, as issues em paralelo, os erros e as permissões de cada papel. A web testa as telas com a API simulada: as portas, o quadro do backlog, a busca, a Lista, a gaveta, Tarefas, a Documentação, os atalhos (1–3, A/E/D), editar e aceitar, a revisão, o diário e o tour (abrir na primeira visita, navegar, fechar e bloquear os atalhos da tela enquanto está aberto).

## Consumo

- **No topo de toda tela:** quanto todas as tarefas gastaram hoje. Clique para ver a semana (desde segunda) e quanto foi de cada tarefa.
- **Dentro de cada tarefa:** só o que ela gastou, por papel. Trabalhos que pararam com erro também contam.

O valor é a estimativa do Claude pelo preço da API, em dólar. Na assinatura, ele não é cobrado à parte: conta no limite do seu plano. Um trabalho só entra na conta quando termina, e um trabalho interrompido porque o servidor parou não é contado.

**Limite por dia.** Em **Preferências**, você diz quanto os agentes podem gastar (começa em US$ 5,00). Ao chegar nele, a tarefa para, e você aumenta o limite ou tenta de novo amanhã. Cada trabalho recebe o que sobra do dia; com vários ao mesmo tempo, a soma pode passar um pouco.

## Avisos

O cleandeski chama você quando um agente pergunta, um plano fica pronto, algo dá erro, o PR está pronto, uma tarefa vai para a gaveta ou chega uma nova do GitHub. Em **Preferências**, você escolhe quais, e se aparecem no app, no sistema ou nos dois. Os do sistema são do navegador: precisam da sua permissão e do cleandeski aberto numa aba. No “Não incomodar”, tudo fica guardado até o fim do horário.

## Tour guiado

Na primeira visita, a Mesa abre um tour explicando o backlog, as portas, a busca, a Lista, a gaveta, o consumo e o cleandeski. Tarefas, Documentação, a folha do PO e a da tarefa têm os próprios tours, que abrem na primeira vez que você entra nelas. Para rever, clique no botão **?** do topo ou aperte `?`. Dentro do tour: `→` ou `Enter` avança, `←` volta, `Esc` fecha.

Os passos ficam em `apps/web/src/features/tour/tours.ts`, e cada passo aponta para um elemento com `data-tour="…"`. Um teste garante que todo alvo existe em alguma tela. Para recomeçar os tours, apague as chaves `cleandeski.tour.*` do localStorage.

## Atalhos

- **Em qualquer tela:** `N` cria uma tarefa.
- **Mesa:** `1`–`3` abre cada porta, `/` busca, `R` abre a próxima folha que espera você, `Esc` fecha a gaveta e o quadro. Com o quadro do backlog aberto, `/` busca nele.
- **Tarefas:** `/` busca.
- **Documentação:** `Ctrl S` salva a página em edição.
- **Folha do PO:** `A` manda para o Plano, `D` deixa para depois, `J` e `K` trocam de folha. Clique num texto para editar. Editar e `Esc`, que volta à Mesa, valem também no plano.

## Limites desta versão

- **Testar é local.** Você roda o app na pasta da issue, se quiser, antes de abrir o PR. Não há deploy automático nem testes no navegador (Playwright) ainda.
- **O estado é um JSON local.** Para recomeçar, apague `apps/server/data/state.json`.
- **"Descobrir" ainda não existe.** O PO só refina tarefas que já existem; ele ainda não sugere tarefas novas a partir do código.
