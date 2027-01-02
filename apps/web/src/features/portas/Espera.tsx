import { blockers, type State } from '@cleandeski/shared';
import { api } from '../../api/client';
import { useAction } from '../../api/hooks';
import { Icon } from '../../ui/icons';
import { Button, ErrorNote } from '../../ui/kit';

/** “espera a #3 e a #4”: o aviso curto, no cartão e na folha da Mesa. */
export const esperaPor = (list: number[]) => `espera ${list.map(n => `a #${n}`).join(' e ')}`;

/** O que precisa terminar antes desta tarefa, e o que dá para fazer. Some quando nada mais a trava. */
export function Espera({ n, state: s }: { n: number; state: State }) {
  const free = useAction(api.freeDep);
  const sync = useAction(api.sync);
  const list = blockers(s, n), busy = free.isPending || sync.isPending;
  if (!list.length) return null;
  return (
    <section className="espera-por" aria-label="O que precisa terminar antes">
      <h3><Icon name="lock" size={14} />Só começa depois</h3>
      <ul>{list.map(d => (
        <li key={d.issue}>
          <p><b>#{d.issue} {s.issues.find(i => i.number === d.issue)?.title}</b>{d.why && <span>{d.why}</span>}<span>{s.runs[d.issue]?.phase === 'done' ? 'Já tem PR. Falta juntar no GitHub.' : 'Ainda não terminou.'}</span></p>
          <Button className="sm" disabled={busy} aria-label={`Não precisa esperar a #${d.issue}`} title={`O time começa sem o código da #${d.issue}`} onClick={() => free.mutate([n, d.issue])}>Não precisa esperar</Button>
        </li>
      ))}</ul>
      <p className="espera-d">Ela termina quando fecha no GitHub. Já fechou? Atualize o seu clone e <button type="button" className="chg" disabled={busy} onClick={() => sync.mutate([])}>{sync.isPending ? 'lendo…' : 'leia as tarefas de novo'}</button></p>
      <ErrorNote error={free.error ?? sync.error} />
    </section>
  );
}
