import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../../api/client';
import { useAction, useAppState, useOverview } from '../../api/hooks';
import { Shell, doorHref } from '../../app/Shell';
import { FocusPill } from '../../app/FocusPill';
import { ErrorNote, Hero } from '../../ui/kit';
import { useHotkeys } from '../../lib/useHotkeys';
import { useFocus } from '../../lib/focus';
import { plural } from '../../lib/format';
import { lessMotion } from '../../lib/motion';
import { useStored } from '../../lib/useStored';
import { Alternador, Busca, type View } from './Busca';
import { Detalhe } from './Detalhe';
import { LOUSA_FECHADA, type LousaState } from './Lousa';
import { matcher } from './matcher';
import { isYours, useMesa } from './mesa';
import { Pastas } from './Pastas';
import { Quadro } from './Quadro';

/** Por quanto tempo a folha que saiu da gaveta ou do backlog fica com o anel azul. */
const RING_MS = 2000;

/** A Mesa: uma etapa por coluna (ou por pasta, na Lista) e uma folha por tarefa. Folha cheia espera você; a apagada anda sozinha. */
export function PortasPage() {
  const { isLoading } = useOverview();
  const nav = useNavigate();
  const focus = useFocus();
  const { data: s } = useAppState();
  const { lanes, drawer, backlog } = useMesa();
  const [q, setQ] = useState('');
  const [view, show] = useStored<View>('vista', 'mesa');
  const [params, setParams] = useSearchParams();
  const [lousa, setLousa] = useState<LousaState>(() => ({ ...LOUSA_FECHADA, open: params.get('quadro') === 'aberto' }));
  // Quem já procurava no topo continua a mesma busca dentro do quadro.
  const changeLousa = (next: LousaState) => setLousa(!lousa.open && next.open ? { ...next, q } : next);
  /** A tarefa do backlog aberta por cima da Mesa. Se ela já saiu de lá, não há o que abrir. */
  const asked = params.get('tarefa');
  const detail = asked ? backlog.find(i => i.number === Number(asked)) : undefined;
  const close = () => setParams(p => { p.delete('tarefa'); return p; }, { replace: true });
  useEffect(() => { if (asked && s && !detail) close(); }, [asked, s, detail]); // eslint-disable-line react-hooks/exhaustive-deps

  const all = lanes.flatMap(l => l.all);
  const mine = all.filter(isYours);
  /** Abre a primeira folha que espera a pessoa. Sem nenhuma, a refinada que falta mandar, ou o quadro do backlog. */
  const ronda = () => { const next = mine[0] ?? all.find(x => x.kind === 'todo'); if (next) nav(next.to); else if (backlog.length) setLousa({ ...LOUSA_FECHADA, open: true }); };
  const first = () => { const x = lanes[0]?.all.find(isYours); if (x) nav(x.to); };
  useHotkeys({ '1': first, '2': () => nav(doorHref(2)), '3': () => nav(doorHref(3)), r: ronda, f: focus.toggle });

  const pull = useAction(api.pull);
  const shelve = useAction(api.shelve);
  const [landed, setLanded] = useState<number>();
  const arrived = landed !== undefined && all.some(x => x.issue === landed);
  useEffect(() => {
    if (!arrived) return;
    document.querySelector(`.mesa [data-folha="${landed}"]`)?.scrollIntoView?.({ block: 'nearest', behavior: lessMotion() ? 'auto' : 'smooth' });
    const t = setTimeout(() => setLanded(undefined), RING_MS);
    return () => clearTimeout(t);
  }, [arrived, landed]);

  const hit = matcher(q);
  const found = all.filter(hit).length, stored = drawer.filter(x => hit(x.sheet)).length, waiting = backlog.filter(i => hit({ issue: i.number, title: i.title })).length;
  const total = found + stored + waiting;
  const apart = (b: number, g: number) => [b > 0 && `${b} no backlog`, g > 0 && `${g} na gaveta`].filter(Boolean).join(', ');
  const sub = isLoading ? 'Carregando…'
    : q.trim() ? <><b>{total ? `${plural(total, 'tarefa encontrada', 'tarefas encontradas')}.` : 'Nenhuma tarefa encontrada.'}</b>{stored + waiting > 0 ? ` ${apart(waiting, stored)}.` : view === 'mesa' && ' As outras ficam apagadas.'}</>
    : <><b>{mine.length ? `${plural(mine.length, 'folha', 'folhas')} com você.` : 'Nada espera você agora.'}</b>{' '}
      {backlog.length + drawer.length > 0 && `${apart(backlog.length, drawer.length)}.`}</>;

  return (
    <Shell crumbs={['Mesa']} tools={<FocusPill />} find={<><Busca q={q} onChange={setQ} hotkey={!lousa.open} /><Alternador view={view} onChange={show} /></>} bare
      hero={<Hero tour="mesa-hero" title="Mesa" sub={sub} />}>
      <ErrorNote error={pull.error ?? shelve.error} />
      <Quadro q={q} landed={landed} lousa={lousa} onLousa={changeLousa} onShelve={async n => { if (!shelve.isPending) await shelve.mutateAsync([n]); }} onPull={async n => { if (pull.isPending) return; await pull.mutateAsync([n]); setLanded(n); }}>
        {view === 'lista' ? <Pastas q={q} landed={landed} /> : undefined}
      </Quadro>
      {detail && s && <Detalhe key={detail.number} issue={detail} state={s} onClose={close} onTaken={n => { close(); setLousa(LOUSA_FECHADA); setLanded(n); }} />}
    </Shell>
  );
}
