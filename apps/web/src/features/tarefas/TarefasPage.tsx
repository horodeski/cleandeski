import { useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { blockers, type RoleId } from '@cleandeski/shared';
import { api } from '../../api/client';
import { useAction, useAppState } from '../../api/hooks';
import { Shell } from '../../app/Shell';
import { ago, plural } from '../../lib/format';
import { KINDS, KIND_IDS, kindOf, type Kind } from '../../lib/tarefa';
import { useHotkeys } from '../../lib/useHotkeys';
import { Icon } from '../../ui/icons';
import { Avatar, Button, ErrorNote, Hero } from '../../ui/kit';
import { matcher } from '../portas/matcher';
import { esperaPor } from '../portas/Espera';
import { isYours, useMesa, type Lane, type Sheet } from '../portas/mesa';

type Where = 'backlog' | 'mesa' | 'gaveta' | 'pr';
interface Row { issue: number; title: string; where: Where; stage: string; role?: RoleId; kind: Kind; at: string; to: string; why?: string; failed?: boolean; waits?: string }
const WHERE: Record<Where, string> = { backlog: 'Backlog', mesa: 'Na Mesa', gaveta: 'Gaveta', pr: 'PR aberto' };
const STAGES = ['Refinar', 'Plano', 'Construção'];

/** Todas as tarefas abertas, com o lugar e a etapa de cada uma. */
function useRows(): Row[] {
  const { data: s } = useAppState();
  const { lanes, drawer, backlog } = useMesa();
  if (!s) return [];
  const waits = (n: number) => { const on = blockers(s, n).map(d => d.issue); return on.length ? esperaPor(on) : undefined; };
  const issue = (n: number) => s.issues.find(i => i.number === n);
  const ofSheet = (where: Where) => (lane: Lane, x: Sheet): Row[] => {
    const i = issue(x.issue);
    return i ? [{ issue: x.issue, title: i.title, where, stage: lane.name, role: x.role, kind: kindOf(i), at: s.touched[x.issue] ?? i.createdAt, to: x.to, why: isYours(x) ? x.note : undefined, failed: x.kind === 'error', waits: x.kind === 'away' ? undefined : waits(x.issue) }] : [];
  };
  const rows = [
    ...lanes.flatMap(l => l.all.flatMap(x => ofSheet('mesa')(l, x))),
    ...drawer.flatMap(d => ofSheet('gaveta')(d.lane, d.sheet)),
    ...backlog.map((i): Row => ({ issue: i.number, title: i.title, where: 'backlog', stage: '', kind: kindOf(i), at: [i.updatedAt ?? i.createdAt, s.proposals[i.number]?.updatedAt ?? ''].sort().at(-1)!, to: `/?tarefa=${i.number}`, waits: waits(i.number) })),
  ];
  const seen = new Set(rows.map(r => r.issue));
  // A que já tem PR saiu da Mesa, mas continua aberta no GitHub até o PR ser mesclado.
  return [...rows, ...s.issues.filter(i => !seen.has(i.number) && s.runs[i.number]?.phase === 'done').map((i): Row => ({ issue: i.number, title: i.title, where: 'pr', stage: 'Construção', kind: kindOf(i), at: s.touched[i.number] ?? i.createdAt, to: `/issue/${i.number}?aba=andamento` }))];
}

const toggled = <T,>(list: T[], x: T) => (list.includes(x) ? list.filter(y => y !== x) : [...list, x]);

/** Todas as tarefas numa tabela: procurar, filtrar, ordenar e levar várias para o Refinar. */
export function TarefasPage() {
  const { data: s } = useAppState();
  const rows = useRows();
  const [q, setQ] = useState('');
  const [where, setWhere] = useState<Where>();
  const [mine, setMine] = useState(false);
  const [kinds, setKinds] = useState<Kind[]>([]);
  const [stages, setStages] = useState<string[]>([]);
  const [sort, setSort] = useState<{ by: 'issue' | 'at'; up: boolean }>({ by: 'at', up: false });
  const [picked, setPicked] = useState<number[]>([]);
  const take = useAction(api.takeToRefine);
  const [sent, setSent] = useState(0);
  const search = useRef<HTMLInputElement>(null);
  useHotkeys({ '/': () => search.current?.focus() });

  const hit = matcher(q);
  // A quantidade de cada lugar respeita os outros filtros.
  const base = rows.filter(r => hit(r) && (!mine || r.why) && (!kinds.length || kinds.includes(r.kind)) && (!stages.length || stages.includes(r.stage)));
  const list = useMemo(() => base.filter(r => !where || r.where === where).sort((a, b) => (sort.by === 'issue' ? a.issue - b.issue : a.at.localeCompare(b.at) || a.issue - b.issue) * (sort.up ? 1 : -1)), [base, where, sort]);
  const chosen = list.filter(r => picked.includes(r.issue)), ready = chosen.filter(r => r.where === 'backlog' && !r.waits), held = chosen.filter(r => r.where === 'backlog' && r.waits).length;
  const filtering = Boolean(q || mine || kinds.length || stages.length || where);
  const clear = () => { setQ(''); setMine(false); setKinds([]); setStages([]); setWhere(undefined); };
  const pick = (list: number[]) => { setPicked(list); setSent(0); take.reset(); };
  const go = () => take.mutate([ready.map(r => r.issue)], { onSuccess: () => { pick([]); setSent(ready.length); } });
  const order = (by: 'issue' | 'at') => setSort(o => (o.by === by ? { by, up: !o.up } : { by, up: by === 'issue' }));
  const header = (by: 'issue' | 'at', label: string) => (
    <th scope="col" className={by === 'issue' ? 'c-n' : 'c-at'} aria-sort={sort.by !== by ? 'none' : sort.up ? 'ascending' : 'descending'}>
      <button type="button" aria-label={by === 'issue' ? 'Número' : undefined} onClick={() => order(by)}>{label}{sort.by === by && <span aria-hidden="true">{sort.up ? ' ↑' : ' ↓'}</span>}</button>
    </th>
  );

  return (
    <Shell crumbs={['Tarefas']} bare hero={<Hero title="Tarefas" sub="Todas as tarefas do projeto num lugar só: no backlog, na Mesa e na gaveta." />}>
      <section className="tarefas" aria-label="Tarefas">
        <div className="filtros" data-tour="tarefas-filtros">
          <div className="busca-t" role="search">
            <Icon name="search" size={14} stroke={2} />
            <input ref={search} type="text" aria-label="Buscar por título ou número" placeholder="Buscar por título ou número" value={q} onChange={e => setQ(e.target.value)}
              onKeyDown={e => { if (e.key === 'Escape') { setQ(''); e.currentTarget.blur(); } }} />
            {q && <button type="button" aria-label="Limpar a busca" onClick={() => { setQ(''); search.current?.focus(); }}><Icon name="x" size={13} stroke={2} /></button>}
          </div>
          <div className="segmentos" role="group" aria-label="Onde está">
            {([undefined, 'backlog', 'mesa', 'gaveta'] as const).map(w => <button type="button" key={w ?? 'todas'} aria-pressed={where === w} onClick={() => setWhere(w)}>{w ? WHERE[w] : 'Todas'}<b>{w ? base.filter(r => r.where === w).length : base.length}</b></button>)}
          </div>
          <button type="button" className="chave" role="switch" aria-checked={mine} onClick={() => setMine(!mine)}><i aria-hidden="true" />Só o que espera você</button>
        </div>
        <div className="filtros pilulas">
          <span role="group" aria-label="Etiqueta"><em>Etiqueta</em>{KIND_IDS.map(k => <button type="button" key={k} aria-pressed={kinds.includes(k)} onClick={() => setKinds(toggled(kinds, k))}>{KINDS[k].one}</button>)}</span>
          <span role="group" aria-label="Etapa"><em>Etapa</em>{STAGES.map(x => <button type="button" key={x} aria-pressed={stages.includes(x)} onClick={() => setStages(toggled(stages, x))}>{x}</button>)}</span>
          {filtering && <button type="button" className="limpar" onClick={clear}>Limpar filtros</button>}
        </div>
        {chosen.length > 0 && <div className="em-lote" role="status">
          <span>{plural(chosen.length, 'tarefa selecionada', 'tarefas selecionadas')}{ready.length < chosen.length && <span className="faint"> · {held ? `${plural(held, 'espera', 'esperam')} outra terminar` : ready.length ? `só ${plural(ready.length, 'está', 'estão')} no backlog` : 'nenhuma está no backlog'}</span>}</span>
          <Button primary className="sm" disabled={!ready.length || take.isPending} onClick={go}>{take.isPending ? 'Levando…' : 'Levar para o Refinar'}</Button>
          <Button className="sm" onClick={() => pick([])}>Cancelar</Button>
        </div>}
        {sent > 0 && <p className="em-lote" role="status">{plural(sent, 'tarefa foi', 'tarefas foram')} para o Refinar. <Link to="/">Ver na Mesa</Link></p>}
        <ErrorNote error={take.error} />
        <div className="tabela" data-tour="tarefas-tabela">
          <table aria-label="Tarefas">
            <thead><tr>
              <th scope="col" className="c-x"><Caixa label="Selecionar todas" on={chosen.length > 0 && chosen.length === list.length} mid={chosen.length > 0 && chosen.length < list.length} onChange={() => pick(chosen.length === list.length ? [] : list.map(r => r.issue))} /></th>
              {header('issue', '#')}
              <th scope="col">Título</th><th scope="col" className="c-w">Onde</th><th scope="col" className="c-s">Etapa</th><th scope="col" className="c-r">Com quem</th><th scope="col" className="c-k">Etiqueta</th>
              {header('at', 'Atualizada')}
            </tr></thead>
            <tbody>{list.map(r => (
              <tr key={r.issue} className={picked.includes(r.issue) ? 'sel' : undefined}>
                <td><Caixa label={`Selecionar a #${r.issue}`} on={picked.includes(r.issue)} onChange={() => pick(toggled(picked, r.issue))} /></td>
                <td className="mono">#{r.issue}</td>
                <td><Link to={r.to} title={r.title}>{r.title}</Link>{r.why && <span className={`motivo ${r.failed ? 'err' : ''}`}>{r.why}</span>}{r.waits && <span className="motivo">{r.waits}</span>}</td>
                <td><span className={`lugar em-${r.where}`}>{WHERE[r.where]}</span></td>
                <td>{r.stage || '—'}</td>
                <td className={r.failed ? 'failed' : undefined}>{r.role ? <span className="w"><Avatar role={r.role} /></span> : <span className="faint">—</span>}</td>
                <td>{KINDS[r.kind].one}</td>
                <td className="faint">{ago(r.at)}</td>
              </tr>
            ))}</tbody>
          </table>
          {s && !list.length && <p className="nada">{rows.length ? 'Nenhuma tarefa com esses filtros.' : 'Nenhuma tarefa aberta no GitHub.'}</p>}
        </div>
        <p className="faint rodape">{plural(list.length, 'tarefa', 'tarefas')} de {rows.length}</p>
      </section>
    </Shell>
  );
}

function Caixa({ label, on, mid = false, onChange }: { label: string; on: boolean; mid?: boolean; onChange: () => void }) {
  return <label className="caixa"><input type="checkbox" aria-label={label} checked={on} ref={el => { if (el) el.indeterminate = mid; }} onChange={onChange} /></label>;
}
