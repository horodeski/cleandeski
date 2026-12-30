import { useEffect, useRef, useState } from 'react';
import { DIGEST_HOUR, DRAWER_DAYS, NoticeKind, WARN_AT, spentOn } from '@cleandeski/shared';
import { askPermission, blocked, sendSystem, type Sent } from '../../lib/sistema';
import { useTheme, type Theme } from '../../lib/theme';
import { Icon } from '../../ui/icons';
import { ErrorNote } from '../../ui/kit';
import { Campo, Canhoto, Chave, Linha, Rotulo, Secao } from './partes';
import { usePrefs } from './usePrefs';

const QUANDO: Record<NoticeKind, [string, string]> = {
  question: ['Um agente tem uma pergunta', 'O PO ou o Tech Lead precisam de uma resposta sua para seguir.'],
  plan: ['Um plano espera o seu ok', 'O Tech Lead terminou o plano de uma tarefa.'],
  error: ['Uma tarefa parou num erro', 'Algo falhou e precisa de você para continuar.'],
  // Aqui o PR só abre com a pessoa: o aviso chega quando falta só isso.
  pr: ['O PR está pronto', 'O QA revisou e falta você abrir o PR em rascunho.'],
  drawer: ['Uma tarefa foi para a gaveta', `Ficou ${DRAWER_DAYS} dias sem ninguém mexer.`],
  new: ['Chegou tarefa nova do GitHub', 'Entrou no backlog.'],
};
const TEMAS: [Theme, string][] = [['dark', 'Escuro'], ['light', 'Claro'], ['system', 'Igual ao sistema']];
const EXEMPLO = { title: 'Cleandeski · #35', text: 'O plano das guias de alinhamento espera o seu ok.' };
const TESTE: Record<Sent, string> = { sent: 'Enviada ✓', blocked: 'Bloqueada', none: 'Sem suporte' };
const BLOQUEADO = 'O navegador bloqueou os avisos do sistema. Libere as notificações nas permissões deste site.';

const reais = (n: number) => n.toFixed(2).replace('.', ',');
/** "9", "930" e "9:30" viram hora quando a pessoa termina de escrever. */
export const readHour = (t: string, done: boolean) => {
  const m = (done ? /^(\d{1,2})(?:[:h]?(\d{2})?)$/ : /^(\d{2}):(\d{2})$/).exec(t.trim().toLowerCase());
  if (!m || Number(m[1]) > 23 || Number(m[2] ?? 0) > 59) return null;
  return `${m[1]!.padStart(2, '0')}:${m[2] ?? '00'}`;
};
export const readMoney = (t: string) => {
  const v = t.trim().replace(',', '.');
  return /^\d{1,5}(\.\d{0,2})?$/.test(v) && Number(v) <= 10_000 ? reais(Number(v)) : null;
};

export function Preferencias() {
  const { prefs, usage, saving, error, save } = usePrefs();
  const { theme, setTheme } = useTheme();
  const [test, setTest] = useState<Sent>();
  const [denied, setDenied] = useState(blocked);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  if (!prefs) return <Canhoto title="Abrindo as preferências…" sub="Um instante." />;

  const { notices, quiet, limitUsd } = prefs;
  const on = NoticeKind.options.filter(k => notices[k].app || notices[k].system).length;
  const spent = spentOn(usage);
  const toggle = (k: NoticeKind, where: 'app' | 'system') => (yes: boolean) => {
    save({ notices: { ...notices, [k]: { ...notices[k], [where]: yes } } });
    if (where === 'system' && yes) void askPermission().then(() => setDenied(blocked()));
  };
  const sendTest = async () => {
    const r = await sendSystem({ ...EXEMPLO, tag: 'teste' });
    setDenied(blocked());
    setTest(r);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setTest(undefined), 2500);
  };

  return (
    <>
      <Canhoto warn={Boolean(error)} title={error ? 'A última mudança não foi salva' : saving ? 'Salvando…' : 'Tudo salvo automaticamente'}
        sub={`${on} de ${NoticeKind.options.length} avisos ligados${quiet.on ? ` · não incomodar das ${quiet.from} às ${quiet.to}` : ''}.`} />
      <div className="cfg-corpo">
        <ErrorNote error={error} />
        <Secao title="Notificações" sub="Quando o Cleandeski chama você, e por onde.">
          <table className="cfg-tabela">
            <thead><tr><th scope="col">Quando</th><th scope="col">No app</th><th scope="col">No sistema</th></tr></thead>
            <tbody>{NoticeKind.options.map(k => (
              <tr key={k}>
                <th scope="row"><Rotulo label={QUANDO[k][0]} sub={QUANDO[k][1]} /></th>
                <td><Chave label={`${QUANDO[k][0]}: no app`} on={notices[k].app} onChange={toggle(k, 'app')} /></td>
                <td><Chave label={`${QUANDO[k][0]}: no sistema`} on={notices[k].system} onChange={toggle(k, 'system')} /></td>
              </tr>
            ))}</tbody>
          </table>
          <div className="cfg-linhas">
            <Linha label="Não incomodar" sub="Fora desse horário, guarda tudo para depois.">
              <Chave label="Não incomodar" on={quiet.on} onChange={v => save({ quiet: { ...quiet, on: v } })} />
              <span className={`cfg-horas ${quiet.on ? '' : 'off'}`}>
                das <Campo label="Não incomodar: começa às" className="cfg-campo hora" value={quiet.from} read={readHour} disabled={!quiet.on} onSave={from => save({ quiet: { ...quiet, from } })} />
                às <Campo label="Não incomodar: termina às" className="cfg-campo hora" value={quiet.to} read={readHour} disabled={!quiet.on} onSave={to => save({ quiet: { ...quiet, to } })} />
              </span>
            </Linha>
            <Linha label="Resumo do dia" sub="Uma mensagem só, com o que andou e o que espera você.">
              <Chave label="Resumo do dia" on={prefs.digest} onChange={digest => save({ digest })} /><span className={prefs.digest ? '' : 'off'}>às {DIGEST_HOUR}:00</span>
            </Linha>
            <Linha label="Como aparece" sub="Prévia de uma notificação no sistema." more={denied && <p role="status">{BLOQUEADO}</p>}
              action={<button type="button" className="cfg-link" onClick={() => void sendTest()}>{test ? TESTE[test] : 'Mandar um teste'}</button>}>
              <span className="cfg-previa"><i><Icon name="bell" size={14} stroke={2} /></i><span><b>{EXEMPLO.title}</b>{EXEMPLO.text}</span></span>
            </Linha>
          </div>
        </Secao>
        <Secao title="Gasto" sub="Quanto os agentes podem gastar por dia.">
          <div className="cfg-linhas">
            <Linha label="Limite por dia" sub="Ao chegar nele, os agentes param e esperam você.">
              <label className="cfg-campo">US$ <Campo label="Limite por dia, em dólar" value={reais(limitUsd)} read={readMoney} onSave={v => save({ limitUsd: Number(v.replace(',', '.')) })} /></label>
            </Linha>
            <Linha label="Hoje" sub={`US$ ${reais(spent)} de US$ ${reais(limitUsd)} usados até agora.`}>
              <span className="cfg-barra"><i style={{ width: `${limitUsd ? Math.min(100, (spent / limitUsd) * 100) : 100}%` }} /></span>
            </Linha>
            <Linha label="Avisar antes" sub={`Uma notificação quando chegar a ${WARN_AT * 100}% do limite.`}><Chave label="Avisar antes" on={prefs.warn} onChange={warn => save({ warn })} /></Linha>
          </div>
        </Secao>
        <Secao title="Aparência">
          <div className="cfg-linhas">
            <Linha label="Tema" sub="O claro usa a base de corte azul-clara.">
              <div className="cfg-opcoes" role="group" aria-label="Tema">{TEMAS.map(([t, label]) => <button type="button" key={t} aria-pressed={theme === t} onClick={() => setTheme(t)}>{label}</button>)}</div>
            </Linha>
          </div>
        </Secao>
      </div>
    </>
  );
}
