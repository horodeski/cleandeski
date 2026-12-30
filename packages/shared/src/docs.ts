/** O Markdown das páginas de docs/, em trechos que a tela mostra e deixa editar. */
export type BlockKind = 'h' | 'p' | 'li' | 'rule' | 'code' | 'raw';
export interface Block {
  kind: BlockKind;
  text: string;
  /** O que vem antes do texto no arquivo: "## ", "  - ", "1. ", "```ts". */
  mark: string;
  /** Como está no arquivo. O que a pessoa não mexe volta exatamente assim. */
  raw: string;
  /** As linhas em branco entre este trecho e o anterior. */
  gap: string;
}
export interface Page {
  /** O cabeçalho do arquivo (status, autor e tarefa). */
  meta: Record<string, string>;
  head: string;
  title: string;
  blocks: Block[];
}

const FRONT = /^---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/;
const LIST = /^(\s*(?:[-*+]|\d+[.)])\s+(?:\[[ xX]\]\s+)?)(.*)$/;
const FENCE = /^\s*(```+|~~~+)/;
const starts = (l: string) => !l.trim() || /^#{1,6}\s/.test(l) || LIST.test(l) || /^>/.test(l) || FENCE.test(l) || /^\s*(\||<|!\[)/.test(l) || /^\s*([-*_])(\s*\1){2,}\s*$/.test(l);

export function parsePage(source: string): Page {
  const text = source.replace(/\r\n/g, '\n');
  const front = FRONT.exec(text);
  const meta: Record<string, string> = {};
  for (const l of front?.[1]?.split('\n') ?? []) { const m = /^([\w-]+):\s*(.*?)\s*$/.exec(l); if (m) meta[m[1]!.toLowerCase()] = m[2]!.replace(/^(["'])(.*)\1$/, '$2'); }
  const lines = text.slice(front?.[0].length ?? 0).split('\n');
  const blocks: Block[] = [];
  let title = '', gap = '', i = 0;
  while (i < lines.length) {
    const line = lines[i]!, from = i;
    if (!line.trim()) { gap += '\n'; i++; continue; }
    const add = (kind: BlockKind, mark: string, body: string) => { blocks.push({ kind, mark, text: body, raw: lines.slice(from, i).join('\n'), gap }); gap = ''; };
    const fence = FENCE.exec(line)?.[1];
    const heading = /^(#{1,6}\s+)(.*?)\s*#*\s*$/.exec(line);
    const item = LIST.exec(line);
    if (fence) {
      i++;
      while (i < lines.length && !lines[i]!.trim().startsWith(fence)) i++;
      const body = lines.slice(from + 1, i).join('\n');
      i = Math.min(i + 1, lines.length);
      add('code', line, body);
    } else if (heading) {
      i++;
      if (!title && !blocks.length && heading[1]!.trim() === '#') { title = heading[2]!; gap = ''; } else add('h', heading[1]!, heading[2]!);
    } else if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) { i++; add('raw', '', line); }
    else if (item) {
      i++;
      while (i < lines.length && !starts(lines[i]!)) i++;
      add('li', item[1]!, [item[2]!, ...lines.slice(from + 1, i).map(l => l.trim())].join(' '));
    } else if (line.startsWith('>')) {
      while (i < lines.length && lines[i]!.startsWith('>')) i++;
      add('rule', '> ', lines.slice(from, i).map(l => l.replace(/^>\s?/, '')).join(' ').trim());
    } else if (/^\s*(\||<|!\[)/.test(line)) {
      while (i < lines.length && lines[i]!.trim()) i++;
      add('raw', '', lines.slice(from, i).join('\n'));
    } else {
      i++;
      while (i < lines.length && !starts(lines[i]!)) i++;
      add('p', '', lines.slice(from, i).map(l => l.trim()).join(' '));
    }
  }
  return { meta, head: front?.[0] ?? '', title, blocks };
}

/** Um trecho depois da edição. `from` é o trecho original de onde ele veio. */
export interface Edited { kind: BlockKind; text: string; mark: string; from?: Block }

const write = ({ kind, mark, text }: Edited) => {
  if (kind === 'code') { const f = FENCE.exec(mark)?.[1] ?? '```'; return `${mark || f}\n${text}\n${f}`; }
  if (kind === 'raw') return text;
  if (kind === 'rule') return text.split('\n').map(l => `> ${l}`).join('\n');
  return mark + text.replace(/\s*\n\s*/g, ' ');
};

/** Monta o arquivo de novo. O que não mudou volta igual, linha por linha. */
export function writePage(page: Page, title: string, edited: Edited[]): string {
  let out = '', last: Edited | undefined;
  for (const b of edited) {
    if (!b.text.trim() && b.kind !== 'code') continue;
    const same = b.from && b.text === b.from.text;
    // O espaço original só vale se o vizinho de cima também é o original.
    const near = b.from && last?.from && page.blocks.indexOf(b.from) === page.blocks.indexOf(last.from) + 1;
    const gap = !last ? '' : near ? `\n${b.from!.gap}` : last.kind === 'li' && b.kind === 'li' ? '\n' : '\n\n';
    out += gap + (same ? b.from!.raw : write(b));
    last = b;
  }
  const name = title.replace(/\s+/g, ' ').trim();
  return `${page.head}${page.head && !/\n\s*\n$/.test(page.head) ? '\n' : ''}${name ? `# ${name}\n\n` : ''}${out}\n`;
}

/** Troca um campo do cabeçalho, ou cria o cabeçalho. */
export function setMeta(source: string, patch: Record<string, string | number>): string {
  const text = source.replace(/\r\n/g, '\n'), front = FRONT.exec(text);
  const lines = front?.[1] ? front[1].split('\n') : [];
  for (const [k, v] of Object.entries(patch)) {
    const at = lines.findIndex(l => l.toLowerCase().startsWith(`${k}:`));
    if (at < 0) lines.push(`${k}: ${v}`); else lines[at] = `${k}: ${v}`;
  }
  return `---\n${lines.join('\n')}\n---\n${front ? text.slice(front[0].length) : `\n${text}`}`;
}

export const DOC_SECTIONS = ['Visão geral', 'Decisões', 'Regras de negócio', 'Guias', 'Histórico'] as const;
export type DocSection = (typeof DOC_SECTIONS)[number];
export const sectionOf = (path: string): DocSection =>
  path.startsWith('adr/') ? 'Decisões' : path.startsWith('regras/') ? 'Regras de negócio' : path.startsWith('guias/') ? 'Guias' : /^changelog\.md$/i.test(path) ? 'Histórico' : 'Visão geral';

/** O título no sumário: sem o número da decisão. */
export const shortTitle = (title: string) => title.replace(/^(?:ADR[\s-]*)?\d{1,4}\s*[·.:—–-]\s*/i, '');
export const titleOf = (path: string, page: Page) => page.title || path.split('/').pop()!.replace(/\.md$/, '');

export type DocStatus = 'proposta' | 'aceita' | 'recusada';
/** Só as decisões têm status. Sem nada escrito, a decisão que já está no repositório vale. */
export function statusOf(path: string, meta: Record<string, string>): DocStatus | undefined {
  if (sectionOf(path) !== 'Decisões' || /readme\.md$/i.test(path)) return undefined;
  const s = (meta.status ?? '').toLowerCase();
  return /^(propos|draft|rascunho)/.test(s) ? 'proposta' : /^(recus|reject|superseded|substitu|deprecated|obsolet)/.test(s) ? 'recusada' : 'aceita';
}

/** Um caminho que pode virar arquivo em docs/: sem sair da pasta, sem nada escondido, e só Markdown. */
export const isDocPath = (path: string) => path.length <= 160 && /\.md$/i.test(path) && path.split('/').every(p => /^[\p{L}\p{N}_-][\p{L}\p{N}._ -]*$/u.test(p));
export const slugOf = (t: string) => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50).replace(/-$/, '');
/** O número da próxima decisão. */
export const nextAdr = (paths: string[]) => String(Math.max(0, ...paths.map(p => Number(/^adr\/(\d+)/.exec(p)?.[1] ?? 0))) + 1).padStart(4, '0');

/** O que a tela de primeiras páginas oferece criar. */
export const STARTERS: Array<{ id: string; name: string; does: string; path: string; text: string }> = [
  { id: 'readme', name: 'README.md', does: 'O que é o projeto e como rodar.', path: 'README.md', text: '# O que é o projeto\n\nEscreva aqui, em poucas linhas, o que o projeto faz e para quem.\n\n## Como rodar\n\n```\nnpm install\nnpm run dev\n```\n' },
  { id: 'arquitetura', name: 'arquitetura.md', does: 'Como as partes se falam.', path: 'arquitetura.md', text: '# Arquitetura\n\nEscreva aqui como as partes do projeto se falam.\n' },
  { id: 'glossario', name: 'glossario.md', does: 'O nome de cada coisa no projeto.', path: 'glossario.md', text: '# Glossário\n\n> Termo · o que ele quer dizer neste projeto.\n' },
  { id: 'adr', name: 'adr/', does: 'Decisões técnicas, uma por arquivo, com status.', path: 'adr/README.md', text: '# Sobre as decisões\n\nCada decisão técnica fica num arquivo, com o contexto, a decisão e as consequências.\n' },
  { id: 'regras', name: 'regras/', does: 'Regras de negócio que o PO consulta no Refinar.', path: 'regras/README.md', text: '# Sobre as regras\n\nCada assunto fica num arquivo, com o que vale sempre.\n' },
  { id: 'guias', name: 'guias/', does: 'Setup, testes e como contribuir.', path: 'guias/README.md', text: '# Sobre os guias\n\nCada guia ensina a fazer uma coisa, passo a passo.\n' },
  { id: 'changelog', name: 'CHANGELOG.md', does: 'O que mudou a cada entrega.', path: 'CHANGELOG.md', text: '# Changelog\n\nEscreva aqui o que mudou a cada entrega.\n' },
];
