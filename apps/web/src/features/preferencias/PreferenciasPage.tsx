import { Shell } from '../../app/Shell';
import { useTheme } from '../../lib/theme';
import { Button, Hero, KV, Panel, Well } from '../../ui/kit';
import { useTour } from '../tour/TourProvider';
import { TOURS } from '../tour/tours';

/** O que muda só para a pessoa, neste computador: o tema e os tours. */
export function PreferenciasPage() {
  const { theme, toggle } = useTheme();
  const tour = useTour();
  const pick = (t: 'light' | 'dark', label: string) => <Button className={`sm ${theme === t ? 'on' : ''}`} aria-pressed={theme === t} onClick={() => { if (theme !== t) toggle(); }}>{label}</Button>;
  return (
    <Shell crumbs={['Configurações', 'Preferências']} hero={<Hero title="Preferências" sub="Vale só para você, neste computador." />}>
      <div className="col">
        <Panel title="Aparência" icon="eye"><Well><KV k="Tema" v={<>{pick('light', 'Modo claro')}{pick('dark', 'Modo escuro')}</>} /></Well></Panel>
        <Panel title="Tours" icon="book" actions="abrem sozinhos na primeira visita">
          <Well>{TOURS.filter(t => t.match(t.route)).map(t => <KV key={t.id} k={t.name} v={<Button className="sm" aria-label={`Ver o tour: ${t.name}`} onClick={() => tour.start(t.id)}>Ver de novo</Button>} />)}</Well>
          <p className="faint">Nas folhas de Refinar, Plano e Construção, o tour fica no botão ? do topo.</p>
        </Panel>
      </div>
    </Shell>
  );
}
