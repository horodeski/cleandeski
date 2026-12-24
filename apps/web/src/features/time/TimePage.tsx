import { useState } from 'react';
import { ROLE_INFO, type RoleId } from '@mini/shared';
import { api } from '../../api/client';
import { useAction, useAppState } from '../../api/hooks';
import { Shell } from '../../app/Shell';
import { Avatar, Button, ErrorNote, Hero, KV, Panel, Well } from '../../ui/kit';

const ROLES = Object.keys(ROLE_INFO) as RoleId[];

/** Os 5 papéis, onde você encontra cada um e as regras do time. */
export function TimePage() {
  const { data: s } = useAppState();
  const save = useAction(api.settings);
  const [goal, setGoal] = useState('');
  if (!s) return <Shell crumbs={['Configurações', 'Mini empresa']}><div className="col" /></Shell>;
  const roles = s.settings.roles;
  const setRole = (r: RoleId, patch: Partial<{ enabled: boolean; model: 'big' | 'fast' }>) => save.mutate([{ roles: { ...roles, [r]: { ...roles[r]!, ...patch } } }]);

  return (
    <Shell crumbs={['Configurações', 'Mini empresa']}>
      <div className="col">
        <Hero title="Sua mini empresa" sub="5 papéis em sequência. Você só os encontra em 4 portas, sempre do mesmo jeito: ler, decidir, seguir." />
        <ErrorNote error={save.error} />
        <div className="roles">
          {ROLES.map(r => {
            const info = ROLE_INFO[r];
            const on = roles[r]?.enabled !== false;
            return (
              <div className="role" key={r} data-testid={`papel-${r}`}>
                <div className="head"><Avatar role={r} size={30} /><strong style={{ fontWeight: 500, fontSize: 15 }}>{info.name}</strong>
                  <button className={`toggle ${on ? 'on' : ''}`} style={{ marginLeft: 'auto' }} aria-pressed={on} aria-label={`Ligar ${info.name}`} disabled={r === 'dv'} onClick={() => setRole(r, { enabled: !on })}>{on ? 'ON' : 'OFF'}</button></div>
                <p style={{ fontSize: 13, color: 'var(--t2)', minHeight: 58 }}>{info.does}</p>
                <span className={`door-tag ${info.door ? '' : 'none'}`}><span className="mono">{info.door ? `porta ${info.door}` : '—'}</span>{info.door ? ['Refinar', 'Priorizar', 'Aprovar o plano', 'Testar a prévia'][info.door - 1] : 'sem porta · só erro'}</span>
                <Well><KV k="Modelo" v={<select aria-label={`Modelo do ${info.name}`} value={roles[r]?.model ?? 'big'} onChange={e => setRole(r, { model: e.target.value as 'big' | 'fast' })}><option value="big">Modelo grande</option><option value="fast">Modelo rápido</option></select>} /></Well>
              </div>
            );
          })}
        </div>
        <Panel title="Regras do time" icon="gear">
          <Well>
            <KV k="Issues por semana" v={<input type="number" min={1} max={10} aria-label="Issues por semana" value={s.settings.capacity} onChange={e => save.mutate([{ capacity: Number(e.target.value) }])} style={{ width: 70 }} />} />
            <KV k="Refinamentos do PO de uma vez" v={<input type="number" min={1} max={10} aria-label="Refinamentos de uma vez" value={s.settings.maxSuggestionsPerWeek} onChange={e => save.mutate([{ maxSuggestionsPerWeek: Number(e.target.value) }])} style={{ width: 70 }} />} />
            <KV k="PRs" v={<span className="pill pill-n">sempre em rascunho</span>} />
            <KV k="Push e rede" v={<span className="pill pill-n">nunca sem você</span>} />
          </Well>
        </Panel>
        <Panel title="Suas metas" icon="sparkle" actions="o Scrum usa para priorizar">
          <Well>{s.settings.goals.map(g => <div className="row" key={g} style={{ padding: '8px 12px' }}><span className="grow">{g}</span><Button className="sm" onClick={() => save.mutate([{ goals: s.settings.goals.filter(x => x !== g) }])}>Remover</Button></div>)}</Well>
          <form className="actions" onSubmit={e => { e.preventDefault(); if (goal.trim()) { save.mutate([{ goals: [...s.settings.goals, goal.trim()] }]); setGoal(''); } }}>
            <input type="text" aria-label="Nova meta" placeholder="Nova meta, ex.: Performance" value={goal} onChange={e => setGoal(e.target.value)} style={{ flex: 1 }} />
            <Button type="submit">Adicionar</Button>
          </form>
        </Panel>
      </div>
    </Shell>
  );
}
