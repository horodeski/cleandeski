import { Button } from '../ui/kit';
import { Icon } from '../ui/icons';
import { Popover } from '../ui/Popover';
import { CYCLES, clock, elapsed, useFocus } from '../lib/focus';

/** O relógio do foco: quanto falta, em que ciclo você está, e pausar ou zerar. */
export function FocusPill() {
  const { focus, running, toggle, reset } = useFocus();
  const color = !running ? 'var(--t3)' : focus.phase === 'focus' ? 'var(--r)' : 'var(--g)';
  return (
    <Popover label={running ? 'Foco ligado' : 'Foco'} className="btn focus" tour="foco" trigger={<>
      <i className="focus-pie" style={{ background: `conic-gradient(color-mix(in srgb, ${color} 33%, transparent) ${elapsed(focus) * 360}deg, ${color} 0)` }} />
      <span className="mono">{focus.phase === 'focus' ? 'Foco' : 'Pausa'} · {clock(focus.left)}</span>
      <span className="faint">ciclo {focus.cycle} de {CYCLES}</span>
      <span className="faint chev"><Icon name="down" size={13} /></span>
    </>}>
      {close => <>
        <p className="faint">{CYCLES} ciclos de 25 min, com pausas de 5. No foco, só erro acende o sino.</p>
        <div className="actions">
          <Button primary onClick={() => { toggle(); close(); }}>{running ? 'Pausar' : 'Começar'}</Button>
          <Button onClick={() => { reset(); close(); }}>Zerar</Button>
        </div>
      </>}
    </Popover>
  );
}
