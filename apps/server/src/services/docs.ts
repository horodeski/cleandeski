import { parsePage, sectionOf, statusOf, titleOf, type DecisionDraft, type DocPage, type Docs, type State } from '@cleandeski/shared';
import type { DocFolder } from '../git/git';

const clean = (path: string) => path.replace(/^\.?\/?(docs\/)?/, '');

/** As tarefas que seguem ou citam a página, da mais nova para a mais antiga. */
function usedBy(s: State, path: string, text: string) {
  const plans = Object.values(s.plans).filter(p => p.docs?.some(d => clean(d.path) === path)).map(p => p.issue);
  const cited = sectionOf(path) === 'Histórico' ? [] : [...text.matchAll(/(?<![\w/#&])#(\d+)\b/g)].map(m => Number(m[1]));
  return [...new Set([...plans, ...cited])].sort((a, b) => b - a);
}

/** Uma tarefa com PR, mais nova que a página, cujo plano muda o que ela diz. */
function staleBy(s: State, path: string, at: string): DocPage['stale'] {
  const later = Object.values(s.plans).flatMap(p => {
    const change = p.docs?.find(d => clean(d.path) === path)?.change?.trim(), run = s.runs[p.issue];
    return change && run?.phase === 'done' && Date.parse(run.updatedAt) > Date.parse(at) ? [{ issue: p.issue, change, at: run.updatedAt }] : [];
  }).sort((a, b) => b.at.localeCompare(a.at))[0];
  return later && { issue: later.issue, change: later.change };
}

/** O que está no repositório, mais o que os agentes escreveram e espera a pessoa. É uma função pura. */
export function buildDocs(s: State, folder: DocFolder): Docs {
  const page = (path: string, base: { text: string; rev?: string; at: string; author: string }): DocPage => {
    const { path: _, text: written, ...draft } = s.docs[path] ?? { path, text: '' };
    const text = written || base.text;
    return { path, ...base, text, usedBy: usedBy(s, path, text), ...(written && base.rev && { before: base.text }), ...('status' in draft ? { draft } : { stale: staleBy(s, path, base.at) }) };
  };
  const inRepo = new Set(folder.files.map(f => f.path));
  return {
    branch: folder.branch,
    pages: [
      ...folder.files.map(({ path, ...f }) => page(path, f)),
      ...Object.values(s.docs).filter(d => !inRepo.has(d.path)).map(d => page(d.path, { text: d.text, at: d.updatedAt, author: '' })),
    ].sort((a, b) => a.path.localeCompare(b.path, 'pt-BR')),
  };
}

/** A decisão do Tech Lead no formato de docs/adr/. */
export function adrText(number: string, d: DecisionDraft, issue: number) {
  const list = (title: string, items?: string[]) => (items?.length ? `\n## ${title}\n\n${items.map(x => `- ${x}`).join('\n')}\n` : '');
  return `---\nstatus: proposta\nautor: Tech Lead\ntarefa: ${issue}\n---\n\n# ${number} · ${d.title}\n\n## Contexto\n\n${d.context}\n\n## Decisão\n\n${d.decision}\n${list('Consequências', d.consequences)}${list('Alternativas pensadas', d.alternatives)}`;
}

const PAGE = 1500, TOTAL = 20_000;
/** O que já foi decidido, para todo agente: as decisões aceitas e as regras por inteiro, e o nome das outras páginas. */
export function docsText({ branch, files }: DocFolder): string {
  const full: string[] = [], names: string[] = [];
  let size = 0;
  for (const f of files) {
    const p = parsePage(f.text), section = sectionOf(f.path), status = statusOf(f.path, p.meta);
    if (status && status !== 'aceita') continue;
    const body = f.text.slice(p.head.length).trim();
    if ((status || section === 'Regras de negócio') && size < TOTAL) {
      const text = body.length > PAGE ? `${body.slice(0, PAGE)}…` : body;
      size += text.length;
      full.push(`docs/${f.path}\n${text}`);
    } else names.push(`- docs/${f.path}: ${titleOf(f.path, p)}`);
  }
  if (!full.length && !names.length) return '';
  return `\n\nDocumentação do projeto, na pasta docs/ da branch ${branch}. As decisões aceitas e as regras valem para esta tarefa.` +
    (full.length ? `\n\n${full.join('\n\n')}` : '') + (names.length ? `\n\nOutras páginas:\n${names.join('\n')}` : '');
}
