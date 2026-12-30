import type { Block, BlockKind, Edited, Page } from '@cleandeski/shared';

/** A página em edição é uma área de escrita só: um <div> por trecho, que o navegador edita. Aqui fica o vaivém entre os dois. */
interface Kept { kind: BlockKind; mark: string; from?: Block }

function put(el: HTMLElement, kind: BlockKind) { el.className = `bk ${kind}`; el.dataset.kind = kind; }
const plain = (el: HTMLElement) => { put(el, 'p'); el.dataset.mark = ''; delete el.dataset.i; };

export function fill(root: HTMLElement, page: Page) {
  root.replaceChildren(...page.blocks.map((b, i) => {
    const el = document.createElement('div');
    put(el, b.kind);
    el.dataset.mark = b.mark; el.dataset.i = String(i);
    if (b.text) el.textContent = b.text; else el.append(document.createElement('br'));
    return el;
  }));
  if (!root.firstChild) { const el = document.createElement('div'); plain(el); el.append(document.createElement('br')); root.append(el); }
}

/** O texto de um trecho, com as quebras de linha que a pessoa vê. */
export function textOf(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) return (node.textContent ?? '').replace(/\u00a0/g, ' ');
  if (node.nodeName === 'BR') return '\n';
  let out = '';
  for (const c of node.childNodes) { if (/^(DIV|P)$/.test(c.nodeName) && out && !out.endsWith('\n')) out += '\n'; out += textOf(c); }
  return out;
}

/** O que está escrito agora. Um trecho dividido em dois só é o original na primeira metade. */
export function read(root: HTMLElement, page: Page): Edited[] {
  const used = new Set<number>();
  return [...root.childNodes].map((node): Edited => {
    const text = textOf(node), el = node as HTMLElement;
    if (!el.dataset) return { kind: 'p', mark: '', text };
    const { kind = 'p', mark = '', i } = el.dataset as { kind?: BlockKind; mark?: string; i?: string };
    const at = i === undefined ? -1 : Number(i), first = at >= 0 && !used.has(at);
    if (first) used.add(at);
    const kept: Kept = { kind, mark, from: first ? page.blocks[at] : undefined };
    return { ...kept, text: kind === 'code' && !kept.from?.text.endsWith('\n') ? text.replace(/\n$/, '') : kind === 'raw' || kind === 'code' ? text : text.replace(/\n+$/, '') };
  });
}

/** O trecho onde está o cursor. */
export function current(root: HTMLElement): HTMLElement | undefined {
  const at = getSelection()?.anchorNode;
  if (!at || !root.contains(at) || at === root) return undefined;
  let node: Node = at;
  while (node.parentNode && node.parentNode !== root) node = node.parentNode;
  return node instanceof HTMLElement ? node : undefined;
}

const atStart = (el: HTMLElement) => {
  const s = getSelection();
  if (!s?.isCollapsed || !s.rangeCount) return false;
  const r = document.createRange();
  r.selectNodeContents(el);
  r.setEnd(s.getRangeAt(0).startContainer, s.getRangeAt(0).startOffset);
  return r.toString() === '';
};

/** Enter e Backspace onde a escrita em Markdown pede algo diferente do navegador. Devolve se cuidou da tecla. */
export function onKey(root: HTMLElement, key: string): boolean {
  const el = current(root), kind = el?.dataset.kind;
  if (!el) return false;
  if (key === 'Enter') {
    // Num código, é só mais uma linha.
    if (kind === 'code' || kind === 'raw') { document.execCommand('insertLineBreak'); return true; }
    // Um item vazio termina a lista.
    if (kind !== 'p' && !textOf(el).trim()) { plain(el); return true; }
    return false;
  }
  if (key === 'Backspace' && (kind === 'li' || kind === 'rule' || kind === 'h') && atStart(el)) { plain(el); return true; }
  return false;
}

/** Depois de um Enter, o navegador repete o trecho de cima: um título é seguido de texto comum. */
export function afterEnter(root: HTMLElement) {
  const el = current(root);
  if (!el) return;
  if (!el.dataset.kind || (el.dataset.kind === 'h' && el.previousElementSibling?.getAttribute('data-i') === el.dataset.i)) plain(el);
}

/** Cola só o texto. Num código, as linhas continuam no mesmo trecho. */
export function paste(root: HTMLElement, text: string) {
  const inside = /^(code|raw)$/.test(current(root)?.dataset.kind ?? '');
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  if (!inside) return void document.execCommand('insertText', false, lines.filter(l => l.trim()).join('\n') || text);
  lines.forEach((l, i) => { if (i) document.execCommand('insertLineBreak'); if (l) document.execCommand('insertText', false, l); });
}
