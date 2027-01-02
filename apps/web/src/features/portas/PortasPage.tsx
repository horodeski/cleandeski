import { useEffect, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../../api/client';
import { useAction, useAppState, useOverview } from '../../api/hooks';
import { Shell, doorHref } from '../../app/Shell';
import { ErrorNote, Hero } from '../../ui/kit';
import { useHotkeys } from '../../lib/useHotkeys';
import { plural } from '../../lib/format';
import { lessMotion } from '../../lib/motion';
import { useStored } from '../../lib/useStored';
import { Alternador, Busca, type View } from './Busca';
import { Comecar } from '../comecar/Comecar';
import { Convite, projetoNovo, useGuardada } from '../comecar/Convite';
import { FolhaSolta } from '../comecar/FolhaSolta';
import { useTour } from '../tour/TourProvider';
import { Detalhe } from './Detalhe';
import { LOUSA_FECHADA, type LousaState } from './Lousa';
import { matcher } from './matcher';
import { isYours, useMesa } from './mesa';
import { Pastas } from './Pastas';
import { Quadro } from './Quadro';

/** Por quanto tempo a folha que saiu da gaveta ou do backlog fica com o anel azul. */
const RING_MS = 2000;
/** Por quanto tempo o recado do que acabou de acontecer fica no pé da Mesa. */
const RECADO_MS = 9000;
/** Quem volta para a Mesa manda isto: o que dizer, e qual folha destacar. */
export interface DeVolta { recado?: string; landed?: number }

/** A Mesa: uma etapa por coluna (ou por pasta, na Lista) e uma folha por tarefa. Folha cheia espera você; a apagada anda sozinha. `comecar`: com a folha “Por onde começar” aberta por cima. */
export function PortasPage({ comecar }: { comecar?: boolean }) {
  const { isLoading } = useOverview();
  const nav = useNavigate();
  const { data: s } = useAppState();
  const { lanes, drawer, backlog, comeco, primeiras } = useMesa();
  const { busy } = useTour();
  const [guardada, guardar] = useGuardada(s?.settings.repo);
  const vazia = s !== undefined && !comecar && projetoNovo(s);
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
  const mine = [...(comeco ? [comeco] : []), ...all].filter(isYours);
  /** Abre a primeira folha que espera a pessoa. Sem nenhuma, a refinada que falta mandar, ou o quadro do backlog. */
  const ronda = () => { const next = mine[0] ?? all.find(x => x.kind === 'todo'); if (next) nav(next.to); else if (backlog.length) setLousa({ ...LOUSA_FECHADA, open: true }); };
  const first = () => { const x = lanes[0]?.all.find(isYours); if (x) nav(x.to); };
  useHotkeys({ '1': first, '2': () => nav(doorHref(2)), '3': () => nav(doorHref(3)), r: ronda }, !comecar);

  /** A tarefa saiu do backlog: o quadro recolhe, e a folha dela aparece na Mesa. */
  const taken = (n: number) => { setLousa(LOUSA_FECHADA); setLanded(n); };
  /** As sugestões foram aceitas: o quadro desce com as tarefas criadas. Nenhum agente começa. */
  const pronto = () => {
    const made = backlog.length > 0;
    if (made) setLousa({ ...LOUSA_FECHADA, open: true });
    nav('/', { replace: true, state: { recado: 'Os padrões estão guardados, e todo agente passa a segui-los.' } satisfies DeVolta });
  };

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

  const loc = useLocation();
  const [recado, setRecado] = useState<string>();
  useEffect(() => {
    const st = loc.state as DeVolta | null;
    if (!st?.recado) return;
    setRecado(st.recado); setLanded(st.landed);
    nav({ pathname: loc.pathname, search: loc.search }, { replace: true, state: null }); // recarregar a página não repete o recado
  }, [loc.state]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!recado) return;
    const t = setTimeout(() => setRecado(undefined), RECADO_MS);
    return () => clearTimeout(t);
  }, [recado]);

  const hit = matcher(q);
  const found = all.filter(hit).length + (comeco && hit(comeco) ? 1 : 0), stored = drawer.filter(x => hit(x.sheet)).length, waiting = backlog.filter(i => hit({ issue: i.number, title: i.title })).length;
  const total = found + stored + waiting;
  const apart = (b: number, g: number) => [b > 0 && `${b} no backlog`, g > 0 && `${g} na gaveta`].filter(Boolean).join(', ');
  const sub = isLoading ? 'Carregando…'
    : q.trim() ? <><b>{total ? `${plural(total, 'tarefa encontrada', 'tarefas encontradas')}.` : 'Nenhuma tarefa encontrada.'}</b>{stored + waiting > 0 ? ` ${apart(waiting, stored)}.` : view === 'mesa' && ' As outras ficam apagadas.'}</>
    : s?.kickoff?.status === 'working' ? <b>O Tech Lead está escrevendo as sugestões.</b>
    : primeiras.length && !mine.length ? <b>{plural(backlog.length, 'tarefa', 'tarefas')} no backlog. Por onde começar é com você.</b>
    : <><b>{mine.length ? `${plural(mine.length, 'folha', 'folhas')} com você.` : 'Nada espera você agora.'}</b>{' '}
      {backlog.length + drawer.length > 0 && `${apart(backlog.length, drawer.length)}.`}</>;

  return (
    <Shell crumbs={['Mesa']} find={<><Busca q={q} onChange={setQ} hotkey={!lousa.open} /><Alternador view={view} onChange={show} /></>} bare
      hero={<Hero tour="mesa-hero" title="Mesa" sub={sub} />}>
      <ErrorNote error={pull.error ?? shelve.error} />
      {vazia && guardada && <Convite />}
      <Quadro q={q} landed={landed} longe={comecar} onTaken={taken} sobre={<>
          {s && comecar && <Comecar s={s} onPronto={pronto} />}
          {vazia && !guardada && !busy && <FolhaSolta repo={s.settings.repo} onGuardar={guardar} />}
          {recado && !comecar && <p className="recado-mesa" role="status">{recado}</p>}
        </>}
        lousa={lousa} onLousa={changeLousa} onShelve={async n => { if (!shelve.isPending) await shelve.mutateAsync([n]); }} onPull={async n => { if (pull.isPending) return; await pull.mutateAsync([n]); setLanded(n); }}>
        {view === 'lista' ? <Pastas q={q} landed={landed} /> : undefined}
      </Quadro>
      {detail && s && <Detalhe key={detail.number} issue={detail} state={s} onClose={close} onTaken={n => { close(); taken(n); }} />}
    </Shell>
  );
}
