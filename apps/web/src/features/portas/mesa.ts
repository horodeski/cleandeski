import { blockers, idleDays, inBacklog, inDrawer, isResolved, measuredSize, planLocked, type Door, type Issue, type Kickoff, type RoleId, type RunState, type State } from '@cleandeski/shared';
import { useAppState, useOverview } from '../../api/hooks';
import { SIZE_NAME, plural } from '../../lib/format';
import { useNow } from '../../lib/useNow';
import { runLabel } from './now';

export interface Sheet {
  /** 0: não é uma tarefa, como o convite para conectar o repositório. */
  issue: number;
  title: string;
  note: string;
  /** O motivo inteiro, quando `note` é só o resumo dele. */
  why?: string;
  role: RoleId;
  to: string;
  /** mine: espera a pessoa. error: parou. away: um agente está com ela. todo: refinada, falta mandar para o Plano. locked: pronta, mas espera outra tarefa terminar. */
  kind: 'mine' | 'error' | 'away' | 'todo' | 'locked';
  action: string;
  size?: string;
  /** As tarefas que precisam terminar antes. */
  waits?: number[];
  /** Está na Mesa agora. */
  onDesk?: boolean;
}
/** Uma etapa: a coluna na Mesa e a pasta na Lista. */
export interface Lane { n: number; name: string; who: string; none: string; all: Sheet[] }
export interface Parked { lane: Lane; sheet: Sheet; days: number; /** A pessoa guardou, em vez de ter parado sozinha. */ byYou: boolean }
/** Dá para guardar na gaveta: é uma tarefa, e nenhum agente está com ela. */
export const canShelve = (x: Sheet) => x.issue > 0 && x.kind !== 'away';

const LANES: Record<number, Pick<Lane, 'name' | 'who' | 'none'>> = {
  1: { name: 'Refinar', who: 'PO', none: 'Nenhuma tarefa aqui.' },
  2: { name: 'Plano', who: 'Tech Lead', none: 'Nenhum plano na mesa.' },
  3: { name: 'Construção', who: 'Dev', none: 'Nada em construção.' },
  4: { name: 'Teste', who: 'QA', none: 'Nada em teste.' },
};
/** A coluna em que o trabalho de um agente aparece. A porta 3 tem duas colunas: a Construção, do Dev, e o Teste, do QA, onde a pessoa decide. */
const laneOf = (r: RunState) => (r.role === 'po' ? 1 : r.role === 'tl' ? 2 : r.role === 'dv' ? 3 : 4);
/** A porta de cada coluna. */
export const doorOfLane = (lane: number) => Math.min(lane, 3);
const href = (door: number, n: number) => (door === 1 ? `/refinar/${n}` : `/issue/${n}?aba=${door === 2 ? 'plano' : 'andamento'}`);

/** Esta folha espera uma decisão da pessoa. */
export const isYours = (x: Sheet) => x.kind === 'mine' || x.kind === 'error';

/** As sugestões para um projeto novo, enquanto não viram tarefas. Ficam na etapa do Plano, mas não são uma tarefa. */
const comecoOf = (k?: Kickoff): Sheet | undefined => {
  if (!k || k.status === 'done') return undefined;
  const base = { issue: 0, title: 'As sugestões para o projeto', role: 'tl' as const, to: '/comecar' };
  return k.status === 'working' ? { ...base, kind: 'away', note: k.note ?? 'O Tech Lead está trabalhando', action: 'andando sozinha' }
    : k.status === 'error' ? { ...base, kind: 'error', note: 'parou num erro', why: k.error, action: 'Ver o erro' }
    : { ...base, kind: 'mine', note: 'sugestões prontas', action: 'Ler as sugestões' };
};
/** As tarefas que acabaram de nascer das sugestões, na ordem de fazer. Assim que a primeira sai do backlog, ele volta a ser o de sempre. */
const primeirasOf = (s: State, backlog: Issue[]) => {
  const open = (s.kickoff?.status === 'done' ? s.kickoff.created : []).filter(n => s.issues.some(i => i.number === n));
  return open.every(n => backlog.some(i => i.number === n)) ? open : [];
};

/** As quatro etapas, com as folhas de cada uma, o que está na gaveta e o que ainda não começou, da mais nova para a mais antiga. */
export function useMesa(): { lanes: Lane[]; drawer: Parked[]; backlog: Issue[]; comeco?: Sheet; primeiras: number[] } {
  const { data: o } = useOverview();
  const { data: s } = useAppState();
  const now = useNow();
  // Sem o estado, não dá para saber o que está na gaveta: as folhas não podem aparecer e sumir.
  if (!o || !s) return { lanes: [], drawer: [], backlog: [], primeiras: [] };

  const base = (n: number) => {
    const size = measuredSize(s.proposals[n]) ?? s.backlog.sizes[n];
    return { issue: n, title: s.issues.find(i => i.number === n)?.title ?? 'tarefa fechada', size: size && SIZE_NAME[size], onDesk: s.backlog.week.includes(n), waits: blockers(s, n).map(d => d.issue) };
  };
  const ofRun = (d: Door, r: RunState): Sheet => (r.status === 'error'
    ? { ...base(r.issue), role: r.role, kind: 'error', note: 'parou num erro', why: r.note, action: 'Ver o erro', to: href(d.n === 1 ? 1 : 3, r.issue) }
    : { ...base(r.issue), role: r.role, kind: 'away', note: r.note || runLabel(r), action: 'andando sozinha', to: href(d.n, r.issue) });
  const waiting = (d: Door, i: Door['items'][number]): Sheet => {
    const p = d.n === 1 ? s.proposals[i.issue] : d.n === 2 ? s.plans[i.issue] : undefined;
    if (d.n === 2 && planLocked(s, i.issue)) return { ...base(i.issue), title: i.title, note: 'plano pronto', role: 'tl', kind: 'locked', action: 'Ver o plano', to: href(2, i.issue) };
    const open = p?.questions.filter(q => !isResolved(q, p)).length ?? 0;
    const note = open ? `${plural(open, 'pergunta', 'perguntas')} para você` : d.n === 1 ? 'proposta esperando seu ok' : d.n === 2 ? 'plano esperando seu ok' : i.sub;
    return { ...base(i.issue), title: i.title, note, role: d.n === 3 ? 'qa' : d.role, kind: 'mine', action: ['Refinar', 'Ver o plano', 'Ver o teste'][d.n - 1]!, to: href(d.n, i.issue) };
  };

  const lanes = [1, 2, 3, 4].flatMap((n): Lane[] => {
    const d = o.doors.find(x => x.n === doorOfLane(n));
    if (!d) return [];
    const runs = o.running.filter(r => laneOf(r) === n).map(r => ofRun(d, r));
    // O que espera a pessoa na porta 3 fica no Teste. Primeiro o que parou, depois o que espera a pessoa, e por fim o que anda sozinho.
    const mine = n === 3 ? [] : d.items.map(i => waiting(d, i));
    return [{ n, ...LANES[n]!, all: [...runs.filter(isYours), ...mine, ...runs.filter(x => !isYours(x))] }];
  });
  // A refinada que ficou guardada espera na coluna do PO. O que ainda não começou fica no quadro do backlog.
  const placed = new Set(lanes.flatMap(l => l.all.map(x => x.issue)));
  const todo = s.backlog.order.flatMap((n): Sheet[] => {
    if (!s.issues.some(i => i.number === n) || placed.has(n) || s.plans[n] || s.proposals[n]?.status !== 'accepted' || s.runs[n]?.phase === 'done') return [];
    const x = { ...base(n), note: 'refinada', role: 'po' as const, to: `/refinar/${n}` };
    return [x.waits.length ? { ...x, kind: 'locked', action: 'Ver a tarefa' } : { ...x, kind: 'todo', action: 'Mandar para o Plano' }];
  });
  lanes.find(l => l.n === 1)?.all.push(...todo);
  const backlog = s.issues.filter(i => !placed.has(i.number) && inBacklog(s, i.number)).sort((a, b) => b.number - a.number);

  // O que ninguém mexe há dias sai da Mesa. A gaveta começa pelo que a pessoa guardou, e depois pelo que parou há menos tempo.
  const parked = (x: Sheet) => x.kind !== 'away' && inDrawer(s, x.issue, now);
  const drawer = lanes.flatMap(lane => lane.all.filter(parked).map(sheet => ({ lane, sheet, days: idleDays(s, sheet.issue, now), byYou: Boolean(s.shelved[sheet.issue]) }))).sort((a, b) => Number(b.byYou) - Number(a.byYou) || a.days - b.days);
  return { lanes: lanes.map(l => ({ ...l, all: l.all.filter(x => !parked(x)) })), drawer, backlog, comeco: comecoOf(s.kickoff), primeiras: primeirasOf(s, backlog) };
}
