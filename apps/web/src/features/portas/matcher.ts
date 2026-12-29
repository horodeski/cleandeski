import type { Sheet } from './mesa';

/** Sem maiúsculas nem acentos. */
const plain = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

/** A busca olha o título e o número, com ou sem o #. Vazia, tudo bate. */
export function matcher(q: string) {
  const text = plain(q);
  return (x: Pick<Sheet, 'issue' | 'title'>) => !text || plain(x.title).includes(text) || (x.issue > 0 && `#${x.issue}`.includes(text));
}
