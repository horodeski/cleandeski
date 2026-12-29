import type { CSSProperties } from 'react';
import { PO_WRITING, type Issue, type RunState } from '@cleandeski/shared';
import { Icon } from '../../ui/icons';
import { Avatar } from '../../ui/kit';
import { plural } from '../../lib/format';
import { Celula, Papel, Parte } from './FolhaShell';

interface Etapa { text: string; is: 'feita' | 'atual' | 'proxima' }
const feita = (text: string): Etapa => ({ text, is: 'feita' });
const atual = (text: string): Etapa => ({ text, is: 'atual' });
const proxima = (text: string): Etapa => ({ text, is: 'proxima' });

/** Em que ponto o PO está, pelo que ele registrou desde que começou esta folha. Sem registro do trabalho, valem as quatro fixas. */
export function etapas(run: RunState | undefined, since: string): Etapa[] {
  const ask = proxima('Perguntas para você');
  if (!run) return [feita('Leu a tarefa'), feita('Leu 3 arquivos'), atual(PO_WRITING), ask];
  // Uma tentativa anterior que falhou deixa o registro dela: não conta.
  const log = run.log.filter(l => l.role === 'po' && l.at >= since).map(l => l.text);
  const files = new Set(log.filter(t => t.startsWith('Leu '))).size;
  const read = plural(files, 'arquivo', 'arquivos');
  if (log.includes(PO_WRITING)) return [feita('Leu a tarefa'), ...(files ? [feita(`Leu ${read}`)] : []), atual(PO_WRITING), ask];
  if (!log.length) return [atual('Lendo a tarefa'), proxima('Ler o código'), proxima('Escrever as regras'), ask];
  return [feita('Leu a tarefa'), atual(files ? `Lendo o código, ${read}` : 'Lendo o código'), proxima('Escrever as regras'), ask];
}

/** A largura final de cada linha, na ordem em que o PO escreve. */
const LINHAS = { descricao: [96, 58], regras: [88, 64], criterios: [92, 78, 55], cenarios: [84, 90, 68] };
const ORDEM = Object.keys(LINHAS) as Array<keyof typeof LINHAS>;

function Tinta({ de }: { de: keyof typeof LINHAS }) {
  const before = ORDEM.slice(0, ORDEM.indexOf(de)).reduce((a, k) => a + LINHAS[k].length, 0);
  return <div className="tinta" aria-hidden="true">{LINHAS[de].map((w, i) => <i key={i} style={{ '--w': `${w}%`, '--i': before + i } as CSSProperties} />)}</div>;
}

/** A folha enquanto o PO trabalha: o mesmo papel, com as linhas sendo escritas. */
export function RefinarEscrevendo({ issue, run, since }: { issue: Issue; run?: RunState; since: string }) {
  return (
    <Papel busy
      stub={<section className="stub">
        <h3><Avatar role="po" size={20} />O PO está escrevendo a folha</h3>
        <ol className="etapas">{etapas(run, since).map((e, i) => (
          <li key={i} className={e.is} aria-current={e.is === 'atual' ? 'step' : undefined}>{e.is === 'feita' ? <Icon name="check" size={13} stroke={2.2} /> : <i />}{e.text}</li>
        ))}</ol>
      </section>}
      foot={<><Celula k="Escrito pelo"><span className="ink-po">PO</span></Celula><span className="papel-hint">Leva uns instantes. Você pode voltar à mesa, a folha continua sendo escrita.</span></>}
    >
      <Parte>
        <span className="mono faint">#{issue.number} · tarefa</span>
        <h2>{issue.title}</h2>
        <Tinta de="descricao" />
      </Parte>
      <Parte title="Regras de negócio"><Tinta de="regras" /></Parte>
      <Parte title="Critérios de aceite"><Tinta de="criterios" /></Parte>
      <Parte title="Cenários de teste"><Tinta de="cenarios" /></Parte>
    </Papel>
  );
}
