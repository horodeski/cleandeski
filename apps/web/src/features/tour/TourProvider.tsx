import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useState, type ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { TOURS, tourFor, type Tour } from './tours';

const SEEN = (id: string) => `cleandeski.tour.${id}`;
const safe = <T,>(fn: () => T, fallback: T) => { try { return fn(); } catch { return fallback; } };
const seen = (id: string) => safe(() => localStorage.getItem(SEEN(id)) === '1', false);
const markSeen = (id: string) => safe(() => localStorage.setItem(SEEN(id), '1'), undefined);

interface TourApi { start: (id: string) => void; startForPage: () => void; active: string | null; /** Aberto, ou prestes a abrir sozinho nesta tela: outro pop-up espera. */ busy: boolean }
const Ctx = createContext<TourApi>({ start: () => {}, startForPage: () => {}, active: null, busy: false });
export const useTour = () => useContext(Ctx);

/** Tours guiados: destaca uma parte da tela por vez, com Voltar, Próximo e Pular. */
export function TourProvider({ children, autoStart = true }: { children: ReactNode; autoStart?: boolean }) {
  const loc = useLocation();
  const nav = useNavigate();
  const [tour, setTour] = useState<Tour | null>(null);
  const [step, setStep] = useState(0);

  const start = useCallback((id: string) => {
    const t = TOURS.find(x => x.id === id);
    if (!t) return;
    if (!t.match(loc.pathname)) nav(t.route);
    setTour(t); setStep(0);
  }, [loc.pathname, nav]);

  const startForPage = useCallback(() => start(tourFor(loc.pathname)?.id ?? 'mesa'), [start, loc.pathname]);
  const close = useCallback(() => { if (tour) markSeen(tour.id); setTour(null); }, [tour]);

  // Abre sozinho na primeira visita: primeiro o da Mesa, depois o de cada tela.
  useEffect(() => {
    if (!autoStart || tour) return;
    const t = tourFor(loc.pathname);
    if (!t || seen(t.id) || (t.id !== 'mesa' && !seen('mesa'))) return;
    const timer = setTimeout(() => { setTour(t); setStep(0); }, 700);
    return () => clearTimeout(timer);
  }, [loc.pathname, autoStart, tour]);

  // "?" abre o tour da tela.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (e.key === '?' && !tour && !(el && /INPUT|TEXTAREA/.test(el.tagName))) { e.preventDefault(); startForPage(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [tour, startForPage]);

  const own = tourFor(loc.pathname);
  const busy = Boolean(tour) || (autoStart && Boolean(own) && !seen(own!.id));
  const api = useMemo(() => ({ start, startForPage, active: tour?.id ?? null, busy }), [start, startForPage, tour, busy]);
  return (
    <Ctx.Provider value={api}>
      {children}
      {tour && <TourOverlay tour={tour} step={step} setStep={setStep} onClose={close} />}
    </Ctx.Provider>
  );
}

type Rect = { top: number; left: number; width: number; height: number };
const PAD = 8, CARD_W = 360, GAP = 14;

function useTargetRect(target: string | undefined) {
  const [rect, setRect] = useState<Rect | null>(null);
  const [missing, setMissing] = useState(false);
  useLayoutEffect(() => {
    setRect(null); setMissing(false);
    if (!target) return;
    let tries = 0, scrolled = false, raf = 0;
    const measure = () => {
      const el = document.querySelector<HTMLElement>(`[data-tour="${target}"]`);
      if (!el) { if (++tries > 40) setMissing(true); else raf = window.setTimeout(measure, 50); return; }
      if (!scrolled) { el.scrollIntoView?.({ block: 'center', behavior: 'auto' }); scrolled = true; }
      const r = el.getBoundingClientRect();
      setRect({ top: r.top - PAD, left: r.left - PAD, width: r.width + PAD * 2, height: r.height + PAD * 2 });
    };
    measure();
    const again = () => measure();
    window.addEventListener('resize', again);
    window.addEventListener('scroll', again, true);
    return () => { clearTimeout(raf); window.removeEventListener('resize', again); window.removeEventListener('scroll', again, true); };
  }, [target]);
  return { rect, missing };
}

function place(rect: Rect | null, cardH: number) {
  const vw = window.innerWidth, vh = window.innerHeight;
  if (!rect) return { top: Math.max(24, vh / 2 - cardH / 2), left: vw / 2 - CARD_W / 2 };
  const clampX = (x: number) => Math.min(Math.max(16, x), vw - CARD_W - 16);
  const clampY = (y: number) => Math.min(Math.max(16, y), vh - cardH - 16);
  if (rect.top + rect.height + GAP + cardH < vh) return { top: rect.top + rect.height + GAP, left: clampX(rect.left) };
  if (rect.top - GAP - cardH > 0) return { top: rect.top - GAP - cardH, left: clampX(rect.left) };
  if (rect.left + rect.width + GAP + CARD_W < vw) return { top: clampY(rect.top), left: rect.left + rect.width + GAP };
  return { top: clampY(rect.top), left: clampX(rect.left - GAP - CARD_W) };
}

function TourOverlay({ tour, step, setStep, onClose }: { tour: Tour; step: number; setStep: (n: number) => void; onClose: () => void }) {
  const s = tour.steps[step]!;
  const { rect, missing } = useTargetRect(s.target);
  const [cardH, setCardH] = useState(200);
  const last = step === tour.steps.length - 1;
  const next = useCallback(() => (last ? onClose() : setStep(step + 1)), [last, onClose, setStep, step]);
  const back = useCallback(() => step > 0 && setStep(step - 1), [setStep, step]);

  // Enquanto o tour está aberto, as teclas são dele: nenhum atalho da tela dispara por baixo.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      e.stopPropagation();
      if (e.key === 'Escape') { e.preventDefault(); onClose(); }
      else if (e.key === 'ArrowRight' || e.key === 'Enter') { e.preventDefault(); next(); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); back(); }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [next, back, onClose]);

  const waiting = Boolean(s.target) && !rect && !missing;
  const pos = place(missing ? null : rect, cardH);
  return (
    <div className="tour" role="dialog" aria-modal="true" aria-labelledby="tour-title">
      {rect && !missing ? <div className="tour-spot" style={rect} /> : <div className="tour-dim" />}
      <div className="tour-card" ref={el => { if (el && Math.abs(el.offsetHeight - cardH) > 2) setCardH(el.offsetHeight); }} style={{ ...pos, width: CARD_W, visibility: waiting ? 'hidden' : 'visible' }}>
        <span className="tour-count">{step + 1} de {tour.steps.length}</span>
        <h2 id="tour-title">{s.title}</h2>
        <p>{s.body}</p>
        {missing && <p className="tour-note">Esta parte aparece quando houver algo nela.</p>}
        <div className="tour-dots" aria-hidden="true">{tour.steps.map((_, i) => <i key={i} className={i === step ? 'on' : ''} />)}</div>
        <div className="tour-actions">
          <button type="button" className="tour-skip" onClick={onClose}>Pular o tour</button>
          <span style={{ flex: 1 }} />
          {step > 0 && <button type="button" className="btn" onClick={back}>Voltar</button>}
          <button type="button" className="btn btn-p" onClick={next} autoFocus>{last ? 'Concluir' : 'Próximo'}</button>
        </div>
      </div>
    </div>
  );
}
