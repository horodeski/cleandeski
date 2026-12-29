import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../../api/client';
import { useAction, useOverview } from '../../api/hooks';
import { Shell, doorHref } from '../../app/Shell';
import { FocusPill } from '../../app/FocusPill';
import { ErrorNote, Hero } from '../../ui/kit';
import { useHotkeys } from '../../lib/useHotkeys';
import { useFocus } from '../../lib/focus';
import { plural } from '../../lib/format';
import { lessMotion } from '../../lib/motion';
import { useStored } from '../../lib/useStored';
import { Alternador, Busca, type View } from './Busca';
import { matcher } from './matcher';
import { isYours, useMesa } from './mesa';
import { Pastas } from './Pastas';
import { Quadro } from './Quadro';

/** Por quanto tempo a folha que saiu da gaveta fica com o anel azul. */
const RING_MS = 2000;

/** A Mesa: uma etapa por coluna (ou por pasta, na Lista) e uma folha por tarefa. Folha cheia espera você; a apagada anda sozinha. */
export function PortasPage() {
  const { isLoading } = useOverview();
  const nav = useNavigate();
  const focus = useFocus();
  const { lanes, drawer } = useMesa();
  const [q, setQ] = useState('');
  const [saved, setSaved] = useStored<View>('vista', 'mesa');
  const [params, setParams] = useSearchParams();
  // O endereço da antiga tela Ordenar abre direto na Lista.
  const asked = params.get('vista') === 'lista';
  const view: View = asked ? 'lista' : saved;
  // Sem guardar, a folha aberta daqui teria a Mesa atrás.
  useEffect(() => { if (asked && saved !== 'lista') setSaved('lista'); }, [asked]); // eslint-disable-line react-hooks/exhaustive-deps
  const show = (v: View) => { setSaved(v); if (asked) setParams({}, { replace: true }); };

  const all = lanes.flatMap(l => l.all);
  const mine = all.filter(isYours);
  /** Abre a primeira folha que espera a pessoa. Sem nenhuma, a primeira que ainda não começou. */
  const ronda = () => { const next = mine[0] ?? all.find(x => x.kind === 'todo'); if (next) nav(next.to); };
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
  const found = all.filter(hit).length, stored = drawer.filter(x => hit(x.sheet)).length;
  const sub = isLoading ? 'Carregando…'
    : q.trim() ? <><b>{found + stored ? `${plural(found + stored, 'tarefa encontrada', 'tarefas encontradas')}.` : 'Nenhuma tarefa encontrada.'}</b>{stored > 0 ? ` ${stored} na gaveta.` : view === 'mesa' && ' As outras ficam apagadas.'}</>
    : <><b>{mine.length ? `${plural(mine.length, 'folha', 'folhas')} com você.` : 'Nada espera você agora.'}</b>{' '}
      {drawer.length ? `${drawer.some(x => x.byYou) ? plural(drawer.length, 'guardada', 'guardadas') : plural(drawer.length, 'parada', 'paradas')} na gaveta.` : all.length > 0 && `${plural(all.length, 'tarefa', 'tarefas')} na mesa.`}</>;

  return (
    <Shell crumbs={['Mesa']} tools={<FocusPill />} find={<><Busca q={q} onChange={setQ} /><Alternador view={view} onChange={show} /></>} bare
      hero={<Hero tour="mesa-hero" title="Mesa" sub={sub} />}>
      <ErrorNote error={pull.error ?? shelve.error} />
      <Quadro q={q} landed={landed} onShelve={async n => { if (!shelve.isPending) await shelve.mutateAsync([n]); }} onPull={async n => { if (pull.isPending) return; await pull.mutateAsync([n]); setLanded(n); }}>
        {view === 'lista' ? <Pastas q={q} landed={landed} /> : undefined}
      </Quadro>
    </Shell>
  );
}
