import type { RoleId } from '@cleandeski/shared';

/**
 * A explicação do harness, atrás do "?": um exemplo que anda pelo caminho e o ciclo de cada papel.
 * É exemplo, e a tela diz isso. As frases de recusa são as do harness (claudeRunner.ts), com "tarefa" no lugar de "issue".
 */
export const EXEMPLO = 'Modal de confirmação na tela de tarefas';

export interface Etapa { id: string; nome: string; tipo: 'pessoa' | 'agente' | 'porta' | 'fim'; texto: string; def?: string }
export const CAMINHO: Etapa[] = [
  { id: 'voce', nome: 'Você', tipo: 'pessoa', texto: 'Você escreve a ideia como uma tarefa. Pode ser só o título.' },
  { id: 'po', nome: 'PO', tipo: 'agente', texto: 'O PO lê a tarefa e o código e escreve o refinamento.' },
  { id: 'refinar', nome: 'Refinar', tipo: 'porta', texto: 'A folha para. Você lê o refinamento, responde as perguntas e aceita ou ajusta.', def: 'Porta: o ponto em que o harness para e espera você decidir.' },
  { id: 'tl', nome: 'Tech Lead', tipo: 'agente', texto: 'O Tech Lead lê o refinamento aceito e o código, e escreve o plano.' },
  { id: 'plano', nome: 'Plano', tipo: 'porta', texto: 'A folha para de novo. Você aprova o plano ou pede um ajuste.' },
  { id: 'dv', nome: 'Dev', tipo: 'agente', texto: 'O Dev escreve o código numa pasta só desta tarefa, roda os testes e faz commit.', def: 'Commit: um registro das mudanças no git, ainda só na sua máquina.' },
  { id: 'qa', nome: 'QA', tipo: 'agente', texto: 'Sem porta entre os dois: o QA revisa o que o Dev fez e roda os testes.' },
  { id: 'construcao', nome: 'Construção', tipo: 'porta', texto: 'Você lê a revisão do QA e o código. Pode pedir ajustes, e a folha volta para o Dev.' },
  { id: 'pr', nome: 'PR em rascunho', tipo: 'fim', texto: 'O harness abre o PR em rascunho. Publicar é com você.', def: 'PR em rascunho: o pedido para juntar o código, aberto no GitHub e ainda não publicado.' },
];

export interface Passo { pede: string; confere: string; ok: boolean; devolve: string }
export const CICLO: Record<RoleId, Passo[]> = {
  po: [
    { pede: 'Procurar “modal” no código', confere: 'Procurar está liberado para o PO', ok: true, devolve: 'Encontrou 2 arquivos' },
    { pede: 'Ler um dos arquivos', confere: 'Ler está liberado para o PO', ok: true, devolve: 'Recebe o conteúdo' },
    { pede: 'Editar o arquivo', confere: 'Este papel só lê', ok: false, devolve: '“Edit não está liberado para este papel.”' },
    { pede: 'Entregar a proposta', confere: 'O formato da resposta confere', ok: true, devolve: 'Espera você em Refinar' },
  ],
  tl: [
    { pede: 'Procurar onde as tarefas são excluídas', confere: 'Procurar está liberado', ok: true, devolve: 'Encontrou 1 arquivo' },
    { pede: 'Ler o arquivo', confere: 'Ler está liberado', ok: true, devolve: 'Recebe o conteúdo' },
    { pede: 'Rodar npm test', confere: 'Este papel só lê', ok: false, devolve: '“Este papel só lê o código.”' },
    { pede: 'Entregar o plano', confere: 'O formato da resposta confere', ok: true, devolve: 'Espera você em Plano' },
  ],
  dv: [
    { pede: 'Editar um arquivo na pasta da tarefa', confere: 'Dentro da pasta da tarefa', ok: true, devolve: 'Arquivo alterado' },
    { pede: 'Rodar npm test', confere: 'Comando permitido', ok: true, devolve: 'Recebe o resultado dos testes' },
    { pede: 'Rodar git push', confere: 'Comando bloqueado', ok: false, devolve: '“Push, rede e apagar ficam com você.”' },
    { pede: 'Editar um arquivo fora da pasta', confere: 'Fora da pasta da tarefa', ok: false, devolve: '“Só dá para editar dentro da pasta desta tarefa.”' },
    { pede: 'Fazer commit e entregar', confere: 'O formato da resposta confere', ok: true, devolve: 'Segue para o QA' },
  ],
  qa: [
    { pede: 'Rodar git diff', confere: 'Comando permitido', ok: true, devolve: 'Recebe o que mudou' },
    { pede: 'Rodar npm test', confere: 'Comando permitido', ok: true, devolve: 'Recebe o resultado dos testes' },
    { pede: 'Editar um arquivo', confere: 'Este papel não edita', ok: false, devolve: '“Edit não está liberado para este papel.”' },
    { pede: 'Rodar npm install', confere: 'Só testes e git', ok: false, devolve: '“O QA só roda testes e lê o git.”' },
    { pede: 'Entregar a revisão', confere: 'O formato da resposta confere', ok: true, devolve: 'Espera você em Construção' },
  ],
};
