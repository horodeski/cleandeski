import { revOf, type DocFile } from '../git/git';

const ago = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();
const page = (path: string, days: number, text: string): DocFile => ({ path, text, rev: revOf(text), at: ago(days), author: 'Você' });

/** A pasta docs/ do modo de exemplo. */
export const sampleDocs = (): DocFile[] => [
  page('README.md', 21, `# Cleandeski · o que é

App pessoal de produtividade. Junta lembretes, card de apoio, quadros com post-its e a revisão semanal num lugar só.

## Onde fica cada coisa

- frontend/ · React 18, Vite, Tailwind, Zustand
- backend/ · Fastify 5, Prisma, PostgreSQL 16
- docs/ · decisões, regras de negócio e guias. É daqui que os agentes leem.

## Como rodar

\`\`\`
cd backend && cp .env.example .env
docker compose up --build
cd ../frontend && npm install && npm run dev
\`\`\`
`),
  page('arquitetura.md', 4, `---
autor: Tech Lead
tarefa: 26
---

# Arquitetura

SPA em React falando com uma API REST em Fastify. O estado do cliente fica em Zustand; o servidor guarda tudo em PostgreSQL via Prisma.

## Módulos do backend

- auth · login, JWT de acesso e de renovação
- activities · lembretes e recorrência
- boards · quadros e post-its
- reviews · revisão semanal
- support-entries · card de apoio
- sync · importa o que estava no localStorage
`),
  page('glossario.md', 6, `---
autor: PO
tarefa: 33
---

# Glossário

> Lembrete · evento do calendário, pode ter recorrência, prioridade e anexos.

> Card de apoio · registro de uma atividade de apoio, gera um texto pronto para o Kanban.

> Quadro · canvas livre com post-its que você arrasta e redimensiona.

> Weekly review · a revisão da semana, escrita no editor e travada quando finalizada.
`),
  page('adr/0001-fastify-e-prisma.md', 92, `---
status: aceita
---

# 0001 · Fastify e Prisma no backend

## Contexto

Precisávamos de uma API pequena, rápida e com tipos de ponta a ponta.

## Decisão

Fastify 5 para as rotas e Prisma como ORM sobre PostgreSQL. Validação de entrada com Zod.

## Consequências

- Esquema do banco vive em prisma/schema.prisma.
- Toda rota valida o corpo com Zod antes de tocar no banco.
`),
  page('adr/0002-jwt-acesso-e-renovacao.md', 92, `---
status: aceita
---

# 0002 · JWT de acesso e de renovação

## Contexto

O app fica aberto o dia todo. Pedir login toda hora irrita; um token eterno é arriscado.

## Decisão

Token de acesso curto (15 min) e token de renovação longo (7 dias), trocado a cada uso.

## Consequências

- O cliente renova sozinho quando recebe 401.
- A #21 (lentidão no login) precisa olhar essa troca primeiro.
`),
  page('adr/0003-zustand-no-frontend.md', 61, `---
status: aceita
autor: Tech Lead
tarefa: 12
---

# 0003 · Zustand para o estado do cliente

## Decisão

Zustand no lugar de Redux: uma store por funcionalidade, sem boilerplate.

## Consequências

- Cada pasta em features/ tem sua store.ts.
`),
  page('adr/0004-sync-offline.md', 31, `---
status: aceita
autor: Tech Lead
tarefa: 18
---

# 0004 · Sync a partir do localStorage

## Decisão

O que foi feito sem internet fica no localStorage e sobe quando a conexão volta, pelo módulo sync.

## Consequências

- Conflito: vale a edição mais recente, pela data de atualização.
`),
  page('regras/lembretes-e-recorrencia.md', 61, `---
autor: PO
tarefa: 9
---

# Lembretes e recorrência

> Um lembrete recorrente gera ocorrências até a data final, ou por 12 meses se não houver data final.

> Editar uma ocorrência pergunta: só esta, esta e as próximas, ou todas.

## Cenário de teste

Dado um lembrete semanal às segundas

Quando eu edito só a ocorrência do dia 12

Então as outras segundas não mudam
`),
  page('regras/weekly-review.md', 31, `---
autor: PO
tarefa: 14
---

# Weekly review

> Existe uma revisão por semana, identificada por ano e número da semana.

> Depois de finalizada, a revisão fica travada: só leitura.

> O histórico mostra as revisões por semana e por ano.
`),
  page('regras/card-de-apoio.md', 61, `---
autor: PO
tarefa: 11
---

# Card de apoio

> Um card de apoio aceita anexos e gera um texto formatado para colar no Kanban.

> Finalizar o card guarda a data e impede novas edições.
`),
  page('regras/anexos.md', 92, `---
autor: PO
tarefa: 7
---

# Anexos

> Aceita JPEG, PNG e WebP.

> Tamanho máximo de 5 MB por arquivo.

> Até 10 anexos por lembrete ou card de apoio.

## Fora desta regra

- PDF e outros formatos: ainda não.
`),
  page('guias/setup.md', 21, `# Como rodar o projeto

\`\`\`
node >= 20
docker compose up --build
\`\`\`

O backend sobe na porta 3333 e o frontend na 5173.
`),
  page('guias/testes.md', 5, `---
autor: QA
tarefa: 23
---

# Testes

- Frontend: Jest, rodar com npm test.
- Backend: Vitest, rodar com npm test.
- E2E com Playwright: em andamento na #23.
`),
  page('guias/contribuindo.md', 31, `# Como contribuir

- Uma tarefa, uma branch, um PR.
- Commits em português, no imperativo.
- Toda decisão nova vira um ADR em docs/adr/.
`),
  page('CHANGELOG.md', 1, `---
autor: Dev
tarefa: 41
---

# Changelog

## Dezembro

- Atalhos de teclado no app (#41).
- Correção de foco no editor da weekly review (#39).

## Novembro

- Sync offline (#18).
`),
];
