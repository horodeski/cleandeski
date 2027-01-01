import type { HarnessView, RoleId, Skip } from '@cleandeski/shared';

/** O que não vem do servidor: o nome de cada papel, o que entrega e onde para. Muda junto com os prompts e as portas. */
export const PAPEL: Record<RoleId, { nome: string; ab: string; antes: string; antesTexto: string[]; entrega: string[]; para: string; porta: boolean }> = {
  po: { nome: 'PO', ab: 'PO', antes: 'A tarefa', antesTexto: ['A tarefa, como está no GitHub.', 'As suas notas.', 'As suas metas, de Projeto.'],
    entrega: ['O problema', 'Critérios de aceite', 'Regras de negócio', 'Cenários de teste', 'O tamanho', 'Até 3 perguntas'], para: 'Para em Refinar', porta: true },
  tl: { nome: 'Tech Lead', ab: 'TL', antes: 'O que veio antes', antesTexto: ['O refinamento aceito.', 'As suas respostas às perguntas do PO.'],
    entrega: ['Um resumo', 'Passos, com os arquivos', 'O que fica de fora', 'Até 3 perguntas'], para: 'Para em Plano', porta: true },
  dv: { nome: 'Dev', ab: 'Dev', antes: 'O que veio antes', antesTexto: ['O resumo da tarefa.', 'O plano aprovado.', 'Os ajustes que você pediu na Construção, se houver.'],
    entrega: ['O código, num commit', 'Um resumo', 'O resultado dos testes'], para: 'Segue direto para o Teste', porta: false },
  qa: { nome: 'QA', ab: 'QA', antes: 'O que veio antes', antesTexto: ['O resumo da tarefa e o plano.', 'O relato do Dev.', 'O que mudou no código.'],
    entrega: ['Um teste no navegador por critério', 'Passou ou falhou, com a captura', 'Até 5 sugestões, com gravidade'], para: 'Para em Teste', porta: true },
};

export const PODE: Record<HarnessView['roles'][number]['mode'], string> = {
  read: 'Ler e procurar no código',
  test: 'Ler, testar no navegador, rodar os testes e consultar o git',
  write: 'Ler, editar na pasta da tarefa, rodar comandos e fazer commit',
};

/** O que cada papel pode fazer, item por item. Sem `skip`, é fixo: é o que define o papel. Push, rede e apagar não estão aqui porque nunca são liberados. */
export const PODE_ED: Record<RoleId, Array<{ t: string; skip?: Skip; porque: string; sem: string }>> = {
  po: [{ t: 'Ler arquivos', porque: 'fixo: sem ler, não há o que refinar', sem: '' }, { t: 'Procurar no código', skip: 'search', porque: '', sem: 'só lê o que já sabe onde está' }],
  tl: [{ t: 'Ler arquivos', porque: 'fixo: sem ler, não há o que planejar', sem: '' }, { t: 'Procurar no código', skip: 'search', porque: '', sem: 'só lê o que já sabe onde está' }],
  dv: [{ t: 'Ler e procurar', porque: 'fixo', sem: '' }, { t: 'Editar, só na pasta da tarefa', porque: 'fixo: é o trabalho do Dev', sem: '' },
    { t: 'Rodar comandos', skip: 'commands', porque: '', sem: 'sem isso, ele não roda os testes' }, { t: 'Fazer commit', porque: 'fixo: o código chega ao QA por um commit', sem: '' }],
  qa: [{ t: 'Ler e procurar', porque: 'fixo', sem: '' }, { t: 'Testar no navegador, escrevendo só em e2e/', skip: 'e2e', porque: '', sem: 'sem isso, ele não abre o site da tarefa' }, { t: 'Rodar os testes de unidade', skip: 'tests', porque: '', sem: 'sem isso, ele só testa no navegador' }, { t: 'Consultar o git', skip: 'git', porque: '', sem: 'sem isso, ele não vê o que mudou' }],
};

/** `claude-opus-5-5` vira `Opus 5.5`. Um nome que não segue o padrão aparece como está. */
export function modelo(name: string) {
  const m = name.match(/^claude-([a-z]+)-(\d+)-(\d+)/i);
  return m ? `${m[1]![0]!.toUpperCase()}${m[1]!.slice(1)} ${m[2]}.${m[3]}` : name;
}

export type Folha = { t: string; src: string; texto: string[]; nota?: string; skip?: Skip };

/** O pacote de um papel: as quatro folhas, cada uma com de onde vem. As vazias não entram. */
export function pacote(h: HarnessView | undefined, role: RoleId): Array<Folha & { vazio: boolean; d: string }> {
  const r = h?.roles.find(x => x.role === role), p = PAPEL[role];
  const docs = h?.docs;
  const docsN = docs ? docs.decisions + docs.rules : 0;
  const docsD = !docs ? 'pasta docs/' : !docs.branch ? 'sem a pasta docs/' : docsN ? [docs.decisions && `${docs.decisions} ${docs.decisions === 1 ? 'decisão' : 'decisões'}`, docs.rules && `${docs.rules} ${docs.rules === 1 ? 'regra' : 'regras'}`].filter(Boolean).join(', ') : 'nada aceito ainda';
  return [
    { t: 'Manual do papel', src: 'código do cleandeski', d: 'do cleandeski', vazio: false, texto: r ? r.manual.split('\n').filter(Boolean) : [], nota: 'O texto que vai para o modelo, como está no código.' },
    { t: 'Padrões do projeto', skip: 'standards', src: 'tela Padrões', d: h?.standards.length ? h.standards.join(', ') : 'vazio: preencha em Padrões', vazio: !h?.standards.length,
      texto: h?.standards.length ? h.standards.map(s => `${s}: preenchido em Padrões.`) : [], nota: 'Os textos estão na tela Padrões.' },
    { t: 'Decisões e regras', skip: 'docs', src: 'pasta docs/', d: docsD, vazio: !docsN,
      texto: docs && docsN ? [`${docs.decisions} decisões aceitas e ${docs.rules} regras entram por inteiro.`, ...(docs.others ? [`Das outras ${docs.others} páginas, só o nome.`] : [])] : [], nota: docs?.branch ? `Lidas da pasta docs/ na branch ${docs.branch}.` : undefined },
    { t: p.antes, src: role === 'po' ? 'a tarefa' : 'a etapa anterior', d: p.antesTexto[0]!.replace(/\.$/, ''), vazio: false, texto: p.antesTexto },
  ];
}

