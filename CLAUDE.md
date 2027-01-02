# cleandeski

Um app para uma dev que trabalha sozinha. Quatro agentes trabalham nas issues do GitHub (PO, Tech Lead, Dev e QA), e a pessoa decide em 3 portas: Refinar, Aprovar o plano e Teste (o que o QA testou no navegador e o PR). Na Mesa são quatro colunas: a porta 3 tem a Construção, do Dev, que anda sozinha, e o Teste, do QA, onde a pessoa decide. Interface e textos em português do Brasil.

## Comandos

- `npm install`
- `npm run dev:mock`: servidor e web com agentes de exemplo, sem Claude nem GitHub. A web roda em http://localhost:5317 e a API em :4317.
- `npm run dev`: modo real, que lê o `.env` (veja `.env.example`). Sem `GITHUB_TOKEN`, `GITHUB_REPO` ou `REPO_PATH`, a web abre na primeira vez.
- `npm run dev:primeira-vez`: a primeira vez com dados de exemplo, para ver a tela sem Claude nem GitHub.
- `npm test`: Vitest no shared, no servidor e na web. Rode antes de dizer que terminou.
- `npm run typecheck`

## Arquitetura

- `packages/shared/src/schemas.ts`: todos os tipos em zod. O mesmo schema valida o JSON que o Claude devolve (`ProposalDraft`, `PlanDraft`, `BuildDraft`, `ReviewDraft`) e o estado que a tela usa. Para mudar um formato, comece aqui.
- `apps/server` (Fastify):
  - `services/company.ts`: os casos de uso. Cada ação da pessoa chama `decide()` (diário). Cada trabalho de agente roda em `background()`, e o Tech Lead, o Dev e o QA passam por `atDesk()`: cada issue tem a sua pasta (`git worktree`), e várias andam em paralelo.
  - `services/docs.ts`: junta a pasta `docs/` do repositório com os rascunhos dos agentes (`state.docs`), e monta o texto de docs que vai no pedido de todo agente. A leitura e o commit ficam em `git.ts`, direto na branch principal, sem tocar nos arquivos do clone.
  - `mock/`: as tarefas e as páginas do modo de exemplo.
  - `services/overview.ts`: calcula as 3 portas a partir do estado. É uma função pura.
  - `services/site.ts`: liga o site da tarefa (`npm run dev` na pasta dela, numa porta livre, só em 127.0.0.1) para o QA testar no navegador, e desliga no fim. Quem liga é o cleandeski, e não o agente: o QA recebe só o endereço, em `BASE_URL`. Sem `@playwright/test` ou sem `npm run dev`, a revisão segue e diz por quê (`review.e2e.note`). No modo de exemplo é o `SampleSite`.
  - `agents/`: `AgentRunner` com `ClaudeRunner` (Claude Agent SDK, `outputFormat: json_schema`) e `MockRunner`. Os prompts de cada papel ficam em `prompts.ts`. O que cada papel pode rodar está em `bashPolicy`.
  - `github/` e `git/`: implementações reais e em memória (`MemoryGitHub`, `MemoryGit`) para testes.
  - `http/app.ts`: rotas, validação com zod e SSE em `/api/events`.
  - `services/setup.ts`: a primeira vez (`/api/setup/*`). Confere o login do Claude, o token (lista os repositórios) e a pasta do clone (o remote precisa ser o repositório escolhido). O Escolher (`/api/setup/pick`) abre o explorador de arquivos da própria máquina: AppleScript no macOS, PowerShell no Windows, zenity ou kdialog no Linux. No fim, grava no `.env`, liga o app com `company.reconnect()` sem reiniciar e faz a primeira leitura. Os erros são `SetupError`: viram 400 com a frase pronta para a tela.
- `apps/web` (React 19, Vite, TanStack Query, React Router):
  - `api/client.ts`: uma função por ação. As telas só conhecem isso.
  - `api/hooks.ts`: `useAction` invalida as consultas, e `useLiveUpdates` escuta o SSE.
  - `features/<tela>/`: uma pasta por tela.
  - `app/App.tsx` tem o `Portao`: sem repositório configurado, mostra `features/primeira-vez` no lugar do app, sem barra lateral. `/primeira-vez` abre a tela de novo. A marca fica em `ui/Marca.tsx`: discreta na barra lateral, colorida (`cor`) na primeira vez.
  - `features/tour/tours.ts`: os tours guiados. Cada passo aponta para um `data-tour="…"`.
  - `ui/kit.tsx` e `ui/app.css`: o kit visual (Panel, Well, KV, Pill, Chip, Button, Avatar). Use-os em vez de estilos soltos.
  - O estilo é o de uma mesa: a base de corte azul (`.mat`) com folhas de papel em cima. Toda cor é uma variável em `app.css`, com o par claro e escuro (`light-dark()`); nenhuma cor solta nas telas. O tema fica em `lib/theme.ts`.
  - Na Mesa (`features/portas`), cada etapa é uma coluna (Refinar, Plano, Construção e Teste; `doorOfLane()` diz a porta de cada uma) e cada tarefa é uma `Folha`. As colunas alternam o tom (`--lane-alt`): cheia espera a pessoa, apagada anda sozinha. `mesa.ts` (`useMesa()`) separa o que está em cada etapa, na gaveta e no backlog; `Lousa` é o quadro do backlog, `Detalhe` a tarefa aberta por cima dele (`/?tarefa=n`), `Quadro` desenha as colunas, `Pastas` a vista Lista e `Gaveta` a faixa de baixo. `mao.ts` é a folha na mão, durante o arrasto; `voo.ts` anima a volta da gaveta para a Mesa. Guardar não tem animação própria. A busca é o `matcher()`.
  - `features/comecar` é “Por onde começar”, para um projeto sem tarefas. Tudo acontece em cima da Mesa: a `FolhaSolta` cai uma vez por projeto (`projetoNovo()`, depois do tour, `useTour().busy`), e guardada ela vira a faixa `Convite`. `/comecar` é a mesma Mesa com a folha `Comecar` por cima (`PortasPage comecar`): a `Ficha`, com as perguntas de `KICKOFF_QUESTIONS` e, na margem, o que cada resposta decide (`means`, ao lado de cada opção), ou as `Sugestoes`, quando o Tech Lead termina. Enquanto ele escreve, a folha é um cartão no Plano (`CartaoComeco`; em `useMesa()` é o `comeco`, à parte das tarefas). O estado é `state.kickoff` (`KickoffDraft`, com `swaps` e `redone`), e o pedido, `KICKOFF_SYSTEM`. Só o aceite cria tarefas e grava `settings.standards`, e uma tecnologia trocada que ninguém acertou entra nos padrões de código. Depois, o quadro desce com as `primeiras`, e nenhum agente começa.
  - `features/time` é a tela Time (`/time`, em Configurações; `/harness` volta para ela): os quatro agentes como o harness os monta, lidos de `services/harness.ts` (`/api/harness`) com os mesmos lugares que o `ask()` usa. Dá para ligar e desligar (o Dev não desliga), trocar o modelo e tirar o que é opcional (`settings.roles[r].skip`, só dentro de `SKIPPABLE` em `schemas.ts`): padrões, docs/, procurar, rodar comandos, testes, git. O manual, a tarefa e o que define o papel ficam fixos. O que foi tirado só acrescenta recusas em `toolPolicy`/`bashPolicy`: nunca libera nada, e push, rede e apagar seguem bloqueados (o teste `test/time.test.ts` confere todas as combinações). A explicação (`Explicacao`, com o exemplo em `exemplo.ts`) fica atrás do "?". Se mudar o modo de um papel em `company.ts`, mude `ROLE_MODE`: o teste confere.
  - `features/tarefas` é a tabela com todas as tarefas. `features/dados` (`/dados`) tem os números das entregas (`lib/numeros.ts`, com o resumo para copiar), o consumo e o diário. `features/configuracoes` tem Projeto (`/conectar`) e Preferências (`/preferencias`): duas folhas na mesma `Pilha`, que se move sem barra de rolagem. Trocar de folha é só pela barra lateral. Padrões está apagado nela (“em breve”), e a tela continua em `/padroes`.
  - `features/avisos` entrega os avisos (`state.notices`): `entrega.ts` decide o que já pode sair, `Avisos` mostra no app, e `lib/sistema.ts`, no sistema.
  - `features/docs` é a Documentação. `Leitura` só mostra; `editor.ts` cuida da edição, que é uma área de escrita só (`contentEditable`), com um elemento por trecho do Markdown. `packages/shared/src/docs.ts` lê e escreve o Markdown sem mexer no que não mudou.
  - Refinar (`/refinar/:n`), Plano e Construção (`/issue/:n`) são uma folha aberta (`features/folha`): `FolhaShell` cresce da Mesa (`Quadro still`, desfocado atrás, na vista em que a pessoa estava: Mesa ou Lista) e `Papel` é o papel. As etapas já decididas ficam na mesma pilha (`behind`): PO, plano e construção só trocam de lugar, e um clique traz qualquer uma para a frente. O que a pessoa escreve por cima vai em `ProposalEdits` (no plano, `PlanEdits`; o título e os critérios mudam também na issue). As animações ficam em `lib/motion.ts` e respeitam `prefers-reduced-motion`.

## Regras do projeto

- **O backlog é o quadro em cima da Mesa.** Toda tarefa que ainda não começou é um cartão ali (`inBacklog()`), e começa por “Levar para o Refinar” (`takeToRefine()`). A tela não mostra fila nem posição. `/backlog` abre o quadro.
- **A gaveta guarda o que parou.** Uma tarefa que fica `DRAWER_DAYS` dias (em `schemas.ts`) sem ninguém mexer sai da Mesa. O que está no backlog não vai para a gaveta. A pessoa também pode guardar antes, arrastando a folha até a gaveta (`shelve()`, em `state.shelved`), e arrastar da gaveta para a Mesa (`pullBack()`). `state.touched` guarda a última mexida, e quem o atualiza é o `change()` em `company.ts`: toda ação numa tarefa precisa passar por ele com o número dela.
- **Uma tarefa que depende de outra só começa quando a outra termina.** Terminar é fechar no GitHub (`blockers()` em `schemas.ts`): com o PR só aberto, o código ainda não está no projeto. Quem marca é o Tech Lead, nas sugestões do começo (`after`) e no plano (`dependsOn`), e fica em `state.deps`. `notBlocked()` recusa levar do backlog e aprovar o plano; ler, responder e pedir ajuste continuam valendo. Só a pessoa tira a trava antes (`freeDep()`, vai para o diário), e o Tech Lead não a põe de volta. O aviso é o `Espera` (`features/portas/Espera.tsx`). Um plano que só espera outra tarefa não conta na porta (`planLocked()`).
- **Na tela, é “tarefa”, e nunca “issue”.**
- **Quem escreve a documentação são os agentes, e a pessoa lê e aceita.** O Tech Lead propõe as decisões no plano, o Dev devolve as regras e os guias em `BuildDraft.docs` ao implementar (`document()` em `company.ts`), e o PO revisa a que envelheceu. A tela diz isso, e escrever à mão fica discreto.
- **A documentação só muda com a pessoa.** O que um agente escreve em `docs/` fica em `state.docs` até ela aceitar. Aceitar, salvar e criar viram um commit local na branch principal, sem push.
- **As imagens de uma tarefa não vão para o GitHub.** Ficam no computador da pessoa, e o Claude as recebe quando um agente as abre. Na Nova tarefa dá para colar, arrastar ou escolher (`features/folha/Imagens.tsx`). O arquivo vai para `data/images` (`store/imageStore.ts`), a lista fica em `state.images`, e o `ask()` manda o caminho para todo agente da tarefa abrir com Read. Para o GitHub vai só o texto.
- **O PO refina, e não ordena.** “Levar para o Refinar” é sempre mandar para o PO. “Direto para o Plano” (`start()` em `company.ts`) só aparece na que já está clara, e a refinada segue para o Tech Lead. Criar uma tarefa não chama nenhum agente.
- **A decisão é sempre da pessoa.** Nenhum fluxo novo pode fazer push, mesclar ou fechar issue sem uma ação dela numa porta. PRs são sempre em rascunho.
- **Todo trabalho de agente passa por `ask()`** em `company.ts`: é ele que guarda o consumo em `state.usage`, na issue (`null` é o que não é de uma tarefa, como o começo do projeto). O topo da tela soma todas as tarefas; o rodapé da folha da Construção mostra só a issue.
- **Os números de cada tarefa ficam na entrega.** `setRun()` guarda o caminho dela em `state.trail`; ao abrir o PR, `services/delivery.ts` o transforma numa linha de `state.deliveries` (tempo, custo, ajustes, linhas). O que não foi contado fica vazio, nunca zero, e “Esperando você” é tempo de calendário, e não de trabalho.
- **O limite de gasto do dia também fica no `ask()`** (`settings.prefs.limitUsd`): sem saldo, a tarefa para com erro e dá para tentar de novo.
- **Todo aviso nasce no servidor**, em `notify()`. Os que têm hora marcada (a gaveta e o resumo do dia) saem do `tick()`, de minuto em minuto. O “Não incomodar” é da web: ela só segura a entrega.
- **O QA testa no navegador.** Ele escreve um teste com `@playwright/test` por critério de aceite, só em `e2e/` (o `toolPolicy` recusa escrever fora dali), e roda com `npx playwright test`. `playwright install` é bloqueado para todos. O resultado fica em `review.e2e` (passou, falhou ou sem teste), e a captura de cada falha vai para as imagens da tarefa (`keepShot()`). Em Time, dá para tirar (skip `e2e`). Com a revisão pronta, a folha é a do Teste (`features/folha/TestePapel.tsx`): critério por critério, e as duas decisões no canhoto. Mandar para o Dev leva junto os critérios que falharam, com a captura (`adjustments()`); seguir para o PR anota a falha no texto dele, sem a imagem.
- **O código que mudou aparece na porta 3** (`Arquivos.tsx`, lido por `git.changes()` e `git/patch.ts`). O comentário numa linha fica em `review.comments` e só vai para o Dev quando a pessoa manda os ajustes.
- **Os padrões do projeto** (`settings.standards`, tela `/padroes`) entram no `system` de todo agente que trabalha numa issue, dentro de `ask()`, a não ser que a pessoa os tire daquele papel em Time.
- **Nada se perde entre os agentes.** Cada um começa do zero. O `brief()` em `prompts.ts` é o resumo único da issue (descrição, critérios, decisões dela, o que ficou de fora) e vai para o Tech Lead, o Dev e o QA. O que um papel novo precisar saber entra ali. Num ajuste de plano, `previous` e `earlier` guardam o plano anterior e o que ela já decidiu.
- **Ninguém mexe no clone da pessoa.** Os agentes que trabalham numa issue recebem `cwd` com a pasta dela, e `toolPolicy` recusa edição fora dali.
- **Nada de rede ou push nos agentes.** Se mudar `bashPolicy`, atualize `test/policy.test.ts`.
- **Toda escolha da pessoa vai para o diário.** Use `decide()` com `outcome` (`followed`, `different`, `accepted`, `rejected`, `adjusted`) e, se houver, o motivo.
- **Textos curtos, em pt-BR, no tom das telas:** "É com você", "ler, decidir, seguir". Evite jargão de agente na interface.
- **Mantenha a simplicidade das portas:** dentro de qualquer porta, o fluxo é ler, decidir, seguir. Uma tela nova que pede decisão deve virar uma porta ou entrar numa que já existe.
- **Novos alvos de tour:** adicione `data-tour` no elemento e o passo em `tours.ts`. O teste `test/tour.test.tsx` confere que todo alvo existe.
- **Testes:** casos de uso no servidor com `setup()` de `test/helpers.ts` (MockRunner com atraso 0 e `await company.idle()`); telas na web com `renderAt()` e a API mockada.

## Limites conhecidos (próximos passos possíveis)

- Testar é local: não há deploy de preview. A tela de prévia e o checklist manual saíram até existirem testes com Playwright; a fase continua se chamando `preview` no estado.
- O estado fica em `apps/server/data/state.json`.
- O PO ainda não descobre tarefas novas a partir do código.
