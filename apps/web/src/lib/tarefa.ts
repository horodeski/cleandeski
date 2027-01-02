import type { Issue, State } from '@cleandeski/shared';

/** O tipo da tarefa, pela etiqueta do GitHub. Sem uma conhecida, é uma melhoria. */
export type Kind = 'bug' | 'melhoria' | 'ideia' | 'duvida';
export const KINDS: Record<Kind, { one: string; many: string }> = {
  bug: { one: 'Bug', many: 'Bugs' },
  melhoria: { one: 'Melhoria', many: 'Melhorias' },
  ideia: { one: 'Ideia', many: 'Ideias' },
  duvida: { one: 'Dúvida', many: 'Dúvidas' },
};
export const KIND_IDS = Object.keys(KINDS) as Kind[];
export function kindOf({ labels }: Pick<Issue, 'labels'>): Kind {
  const has = (re: RegExp) => labels.some(l => re.test(l.normalize('NFD').replace(/[\u0300-\u036f]/g, '')));
  return has(/\b(bug|erro|defeito)\b/i) ? 'bug' : has(/\b(question|duvida|pergunta)\b/i) ? 'duvida' : has(/\b(idea|ideia)\b/i) ? 'ideia' : 'melhoria';
}

export interface Ref { text: string; href?: string; /** Um arquivo ou imagem, e não só um endereço. */ file: boolean }
const LINK = /(!?)\[([^\]]*)\]\((https?:\/\/[^\s)]+)[^)]*\)|<img[^>]*\ssrc="(https?:\/\/[^"]+)"[^>]*>|(https?:\/\/[^\s<>)"']+)|\b(docs\/[\p{L}\p{N}_./-]+\.md)\b/giu;
const isFile = (url: string) => /user-(attachments|images)|\.(png|jpe?g|gif|webp|svg|mp4|mov|pdf|zip|txt|log)(\?|$)/i.test(url);
const lastPart = (url: string) => decodeURIComponent(url.split(/[?#]/)[0]!.replace(/\/$/, '').split('/').pop() ?? url);

/** Os endereços e anexos do que está escrito na tarefa e nas notas, sem repetir. */
export function refsOf(i: Pick<Issue, 'body' | 'notes'>): Ref[] {
  const out = new Map<string, Ref>();
  for (const m of [i.body, ...(i.notes ?? [])].join('\n').matchAll(LINK)) {
    const url = (m[3] ?? m[4] ?? m[5])?.replace(/[.,;:]+$/, '');
    if (!url) { out.set(m[6]!, { text: m[6]!, file: false }); continue; }
    const file = Boolean(m[1]) || Boolean(m[4]) || isFile(url);
    let name = m[2] ?? '';
    if (!name) try { name = file ? lastPart(url) : url.replace(/^https?:\/\//, ''); } catch { name = url; }
    out.set(url, { text: name, href: url, file });
  }
  return [...out.values()];
}
/** O texto para ler: sem as imagens, e os links só com o nome. */
export const plainBody = (body: string) => body.replace(/!\[[^\]]*\]\([^)]*\)|<img[^>]*>/gi, '').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/\n{3,}/g, '\n\n').trim();

/** Quem abriu a tarefa. O dono do repositório é a própria pessoa. */
export const openedBy = (i: Issue, s: Pick<State, 'settings'>) =>
  !i.author ? 'Aberta' : i.author.toLowerCase() === s.settings.repo.split('/')[0]!.toLowerCase() ? 'Aberta por você' : `Aberta por ${i.author}`;

/** Separa o “Pronto quando” do resto da descrição: a lista que vem logo depois dele. */
export function prontoQuando(body: string): { itens: string[]; resto: string } {
  const lines = body.split('\n'), at = lines.findIndex(l => /pronto quando/i.test(l));
  if (at < 0) return { itens: [], resto: body.trim() };
  const inline = lines[at]!.replace(/^.*?pronto quando\W*/i, '').trim(), itens = inline ? [inline] : [];
  let end = at + 1;
  for (; end < lines.length; end++) {
    const item = /^\s*(?:[-*]|\d+[.)])\s+(?:\[.\]\s*)?(.+)$/.exec(lines[end]!);
    if (item) itens.push(item[1]!.trim()); else if (lines[end]!.trim()) break;
  }
  return { itens, resto: [...lines.slice(0, at), ...lines.slice(end)].join('\n').trim() };
}
