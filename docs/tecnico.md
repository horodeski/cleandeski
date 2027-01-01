# Cleandeski por dentro

Instalação, permissões dos agentes, consumo, atalhos e arquitetura. Para conhecer o produto, comece pelo [README](../README.md).

## Instalar e ligar ao seu projeto

Precisa do Node 20 ou mais novo. No Windows, use o WSL: os comandos `npm run dev*` foram escritos para um terminal Unix.

```bash
git clone https://github.com/horodeski/cleandeski.git
cd cleandeski
npm install
```

Você precisa de três coisas:

1. **Claude.** O Cleandeski usa o mesmo login do Claude Code. Rode `claude` no terminal e faça `/login`. Se preferir uma chave de API, defina `ANTHROPIC_API_KEY`.
2. **Um clone do repositório.** Pode ser o que você já usa: os agentes não editam os arquivos dele. O `git push` precisa funcionar nesse clone, porque o PR sai com o seu login do git.
3. **Um token do GitHub.** [Crie um token fine-grained](https://github.com/settings/personal-access-tokens/new) só para esse repositório, com estas permissões:

   | Permissão | Acesso | Para quê |
   |---|---|---|
   | Issues | leitura e escrita | ler e criar tarefas, e atualizar a issue quando você aceita o refinamento |
   | Contents | leitura | ler o repositório |
   | Pull requests | leitura e escrita | abrir o PR em rascunho |

Depois, rode:

```bash
npm run dev
```

Abra **http://localhost:5317**. Na primeira vez, o app confere o login, o token e a pasta do clone, grava tudo no `.env` e lê as suas tarefas.

O projeto ainda não tem tarefas? Em **Por onde começar**, você conta o que quer construir, e o Tech Lead propõe a arquitetura, os padrões e as primeiras tarefas. Nada é criado antes do seu aceite.

<details>
<summary><b>Configurar o <code>.env</code> à mão</b></summary>

<br>

Copie `.env.example` para `.env` e preencha:

| Variável | O que é | Padrão |
|---|---|---|
| `AGENTS` | `claude` ou `mock` (respostas de exemplo) | `claude` |
| `GITHUB_TOKEN` | o token do GitHub | |
| `GITHUB_REPO` | o repositório, como `dono/nome` | |
| `REPO_PATH` | o caminho absoluto do clone | |
| `WORKTREES_PATH` | onde ficam as pastas das tarefas | `<REPO_PATH>-worktrees` |
| `MODEL_BIG` | o “Modelo grande” | `claude-opus-5-5` |
| `MODEL_FAST` | o “Modelo rápido” | `claude-sonnet-5-5` |
| `PORT` | a porta da API (a web espera a `4317`) | `4317` |

</details>

## O que os agentes podem fazer

Quem decide é o servidor, antes de cada ferramenta rodar, e não o agente.

| Papel | Pode | Não pode |
|---|---|---|
| PO e Tech Lead | ler e procurar no código | editar, rodar comandos |
| Dev | ler, editar só na pasta da tarefa, rodar comandos e fazer commit | os comandos bloqueados |
| QA | ler, rodar testes, consultar o git e escrever testes de navegador em `e2e/` | editar o resto do código, rodar outros comandos |

**Bloqueados para todos:** `git push`, `git reset --hard`, `rm -rf` em `/` ou `~`, `curl`, `wget`, `npm publish`, `gh` e `playwright install`.

O bloqueio reconhece esses comandos pelo texto; não é uma sandbox. O Dev roda comandos no seu computador, com o seu usuário. As regras ficam em [`claudeRunner.ts`](../apps/server/src/agents/claudeRunner.ts), com testes em [`policy.test.ts`](../apps/server/test/policy.test.ts).

Em **Time**, você vê o que cada agente recebe e pode fazer. Dá para trocar o modelo, desligar um papel (menos o Dev) e tirar o que é opcional. Tirar nunca libera nada novo.

<img src="../.github/imagens/time.png" alt="A tela Time, com uma folha para cada agente: o modelo, o que recebe, o que pode e o que entrega">

### Uma pasta para cada tarefa

Cada tarefa ganha um `git worktree` ao lado do seu clone, com a branch `cleandeski/<número>-<título>`. É ali que o Tech Lead, o Dev e o QA trabalham.

- A pasta sai do **último commit** do clone. O que está sem commit não entra.
- Os `.env` locais que o git ignora são copiados (menos o de produção), e o `npm ci` roda antes do Dev. Por isso, a primeira vez demora mais.
- As pastas são separadas, mas o banco de dados e as portas do `.env` são os mesmos.
- Quando o PR abre, a pasta é apagada e a branch fica. Se houver algo sem commit, a pasta também fica.

### O teste no navegador

O QA escreve um teste com Playwright para cada critério de aceite e roda no site da tarefa. Quem liga o site é o Cleandeski, com `npm run dev` na pasta dela, numa porta livre e só no seu computador. No fim, ele desliga. Os testes vão no PR, junto com o código.

O seu projeto precisa ter:

- `package.json` na raiz, com o comando `npm run dev`, que aceite `--port` e `--host`;
- `@playwright/test` nas dependências, com os navegadores já instalados (`npx playwright install`): os agentes não podem instalar.

Sem o comando ou o pacote, a revisão segue sem essa parte, e a tela diz por quê.

## Consumo

O valor na tela é uma estimativa em dólar, pelo preço da API. Na assinatura do Claude, ele não é cobrado à parte: conta no limite do seu plano. O limite por dia começa em US$ 5,00 e muda em Preferências. Ao chegar nele, a tarefa para, e você aumenta o limite ou continua amanhã. Com vários agentes ao mesmo tempo, a soma pode passar um pouco.

## Atalhos

- **Em geral:** `N` cria uma tarefa, e `?` abre o tour da tela.
- **Mesa:** `1`, `2` e `3` abrem as portas, `R` abre a próxima folha que espera você, `/` busca, e `Esc` fecha a gaveta e o quadro.
- **Folha do PO:** `A` manda para o Plano, `D` deixa para depois, `J` e `K` trocam de folha.
- **Qualquer folha:** `Esc` volta à Mesa.
- **Tarefas:** `/` busca.
- **Documentação:** `Ctrl S` salva a página.

## Arquitetura

TypeScript de ponta a ponta, num monorepo com npm workspaces.

```
packages/shared     schemas zod: os tipos do servidor, da web e das respostas do Claude
apps/server         Fastify + Claude Agent SDK
  agents/           ClaudeRunner e MockRunner, os prompts e as permissões de cada papel
  services/         os casos de uso: refinar, planejar, construir, revisar, abrir o PR
  github/ git/      GitHub REST e git local, com versões em memória para os testes
  store/            o estado, num JSON
  http/             as rotas e os eventos (SSE)
apps/web            React 19 + Vite + TanStack Query + React Router
  api/              cliente tipado e hooks
  features/         uma pasta por tela
  ui/               o kit visual
```

- **Um schema só.** O mesmo zod valida a resposta do Claude, o estado e a tela. Uma resposta fora do formato vira um erro na tarefa, com a opção de tentar de novo.
- **Trabalho em segundo plano.** As ações dos agentes respondem na hora, e a tela se atualiza por SSE.
- **Sem banco de dados.** Tudo fica em `apps/server/data/`, no seu computador. Para recomeçar do zero, apague o `state.json` com o servidor parado.

As regras do projeto e o mapa detalhado do código estão no [`CLAUDE.md`](../CLAUDE.md).

## Desenvolvimento

```bash
npm run dev:mock           # agentes, tarefas e páginas de exemplo
npm run dev:primeira-vez   # a tela da primeira vez, também com exemplos
npm test                   # shared, servidor e web (Vitest)
npm run typecheck
```

Os testes do servidor percorrem o fluxo inteiro, da tarefa nova ao PR, com agentes e GitHub simulados, e conferem os worktrees com git de verdade. Os da web testam as telas com a API simulada.
