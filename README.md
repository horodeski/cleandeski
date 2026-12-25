# cleandeski

Uma mini empresa de agentes para quem trabalha sozinha. Cinco papéis trabalham: **PO, Scrum, Tech Lead, Dev e QA**. Você só os encontra em **4 portas**, e todas funcionam do mesmo jeito: ler, decidir, seguir.

| Porta | Com quem | O que você decide |
|---|---|---|
| 1 · Refinar | PO | Aceitar, editar ou descartar a issue aprofundada (critérios, arquivos, tamanho, perguntas) |
| 2 · Priorizar | Scrum | A ordem do backlog e o que entra na semana |
| 3 · Aprovar o plano | Tech Lead | O plano em passos, antes de qualquer código |
| 4 · Testar a prévia | QA | O checklist na branch, as sugestões da revisão e o PR em rascunho |

O Dev não tem porta: ele só chama você se der erro. Na Mesa, ele aparece entre o Tech Lead e o QA, com o caminho para o andamento. Tudo que você decide vai para o **Diário de decisões** e entra na descrição do PR.

## Rodar em 1 minuto (modo de exemplo)

Não precisa de Claude nem de GitHub. Usa respostas de exemplo e algumas issues reais do `horodeski/workspace`.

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
   - Issues: leitura e escrita (para atualizar a issue quando você aceita o refinamento);
   - Contents: leitura;
   - Pull requests: escrita (para abrir o PR em rascunho).
4. **`.env`.** Copie `.env.example` para `.env` e preencha:
   ```
   AGENTS=claude
   GITHUB_TOKEN=github_pat_...
   GITHUB_REPO=horodeski/workspace
   REPO_PATH=/Users/voce/cleandeski/workspace
   ```
5. Rode `npm run dev`, abra http://localhost:5317, vá em **Conectar** e clique em **Ler as issues**.

No Windows, rode o servidor e a web em dois terminais: `npm run dev -w @cleandeski/server` e `npm run dev -w @cleandeski/web`.

## O que cada papel pode fazer

O servidor decide o que cada agente pode usar. Não é o agente que decide.

| Papel | Ferramentas | Nunca |
|---|---|---|
| PO, Scrum, Tech Lead | Ler, procurar arquivos | Editar, rodar comandos |
| Dev | Ler, editar, rodar testes, `git add` e `git commit` | `git push`, rede (`curl`, `wget`), `rm -rf /`, `npm publish`, `gh` |
| QA | Ler, rodar testes, ler o git | Editar, outros comandos |

O push e o PR só acontecem quando você clica em **Abrir PR em rascunho**, e só depois de todos os itens do checklist passarem. A regra fica em `apps/server/src/agents/claudeRunner.ts` (`bashPolicy`) e tem testes.

## Arquitetura

```
packages/shared     tipos e schemas (zod), usados pelo servidor, pela web e como formato de resposta do Claude
apps/server         Fastify + TypeScript
  agents/           AgentRunner: ClaudeRunner (Agent SDK) e MockRunner; prompts de cada papel
  services/         Company: os casos de uso (refinar, priorizar, planejar, construir, revisar, PR)
                    overview: calcula as 4 portas a partir do estado
  github/ git/      GitHub REST e git local, cada um com uma versão em memória para testes
  store/            estado num JSON (apps/server/data/state.json): fácil de ler e de apagar
  http/             rotas, validação com zod e eventos (SSE) para a tela se atualizar sozinha
apps/web            React 19 + Vite + TanStack Query + React Router
  api/              cliente tipado e hooks (useAction, useLiveUpdates)
  features/         uma pasta por tela: portas, refinar, priorizar, issue, time, diario, conectar
  ui/               kit visual (Panel, Well, KV, Pill…) e o CSS
```

Algumas decisões:

- **Respostas em JSON com schema.** Cada papel devolve um objeto validado pelo mesmo schema zod que a tela usa. Se o Claude sair do formato, a issue mostra o erro em vez de quebrar a tela.
- **Trabalho em segundo plano.** As ações respondem `202` na hora. Os agentes trabalham e avisam por SSE, e a Mesa mostra "Andando sozinho".
- **Uma pasta por issue.** Cada issue da fila ganha um `git worktree` em `<clone>-worktrees/<issue>-<titulo>`, com a branch `cleandeski/<issue>-<titulo>`. O Tech Lead, o Dev e o QA trabalham nela, e várias issues andam ao mesmo tempo. O PO e o Scrum leem o clone.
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

O servidor testa o fluxo inteiro com o MockRunner e o GitHub e o git em memória: refinar, priorizar, a fila, o plano, o Dev, o QA, o checklist e o PR. Também testa os worktrees com git de verdade, as issues em paralelo, os erros e as permissões de cada papel. A web testa as telas com a API simulada: as portas, os atalhos (1–4, A/E/D, ↑↓), editar e aceitar, a ordem, o checklist, o diário e o tour (abrir na primeira visita, navegar, fechar e bloquear os atalhos da tela enquanto está aberto).

## Consumo

- **No topo de toda tela:** quanto todas as tarefas gastaram hoje. Clique para ver a semana (desde segunda) e quanto foi de cada tarefa. A ordem do Scrum aparece à parte, porque é do backlog inteiro.
- **Dentro de cada issue:** só o que aquela issue gastou, por papel. Trabalhos que pararam com erro também contam.

O valor é a estimativa do Claude pelo preço da API, em dólar. Na assinatura, ele não é cobrado à parte: conta no limite do seu plano. Um trabalho só entra na conta quando termina, e um trabalho interrompido porque o servidor parou não é contado.

## Tour guiado

Na primeira visita, a Mesa abre um tour de 12 passos explicando as portas, a ronda, a semana e o cleandeski. As telas Refinar, Priorizar e Issue têm os próprios tours, que abrem na primeira vez que você entra nelas. Para rever, clique em **Tour** no topo ou aperte `?`. Dentro do tour: `→` ou `Enter` avança, `←` volta, `Esc` fecha.

Os passos ficam em `apps/web/src/features/tour/tours.ts`, e cada passo aponta para um elemento com `data-tour="…"`. Um teste garante que todo alvo existe em alguma tela. Para recomeçar os tours, apague as chaves `cleandeski.tour.*` do localStorage.

## Atalhos

- **Mesa:** `1`–`4` abre cada porta, `R` faz a ronda.
- **Refinar:** `A` aceita, `E` edita, `D` descarta, `J` e `K` navegam.
- **Priorizar:** clique numa linha e use `↑` `↓`.

## Limites desta versão

- **A prévia é local.** Você roda o app na branch do Dev e marca o checklist. Não há deploy automático.
- **O estado é um JSON local.** Para recomeçar, apague `apps/server/data/state.json`.
- **"Descobrir" ainda não existe.** O PO só refina issues que já existem; ele ainda não sugere tarefas novas a partir do código.
