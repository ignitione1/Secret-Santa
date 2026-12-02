import { useState } from 'react';
import { Beaker, X } from 'lucide-react';
import { ADMIN, initialState, phaseNames, updateEmployee, type Phase, type State } from './data';
import type { Commit, Go } from './pages';

export default function Demo({ state, commit, go, replay, runDraw }: { state: State; commit: Commit; go: Go; replay: () => void; runDraw: () => Promise<void> }) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState('');
  const person = state.employees.find(item => item.id === state.session);
  const change = (operation: (value: State) => State) => {
    try { commit(operation); setError(''); } catch (issue) { setError((issue as Error).message); }
  };
  return <aside className="demo">
    {open && <div className="panel demo-panel"><header><h2>Демонстрация</h2><button className="icon-button" onClick={() => setOpen(false)} aria-label="Закрыть панель"><X size={20} /></button></header>
      <label>Пользователь<select aria-label="Пользователь" value={state.session ?? ''} onChange={event => {
        const session = event.target.value || null;
        change(previous => ({ ...previous, session }));
        go(session === ADMIN ? 'admin' : session ? 'account' : '');
        setOpen(false);
      }}><option value="">Гость</option><option value={ADMIN}>Организатор</option>{state.employees.map(item => <option key={item.id} value={item.id}>{item.name}{item.password ? '' : ' (приглашён)'}</option>)}</select></label>
      <label>Этап<select aria-label="Этап" value={state.override ?? ''} onChange={event => {
        const override = (event.target.value || null) as Phase | null;
        change(previous => {
          if (override === 'draw' && !previous.drawn) throw Error('Сначала проведите жеребьёвку.');
          return { ...previous, override };
        });
      }}><option value="">По календарю</option>{(Object.entries(phaseNames) as [Phase, string][]).map(([key, title]) => <option key={key} value={key}>{title}</option>)}</select></label>
      <div className="demo-actions">
        <button onClick={() => change(previous => ({ ...previous, override: 'closed' }))}>Закрыть регистрацию</button>
        <button disabled={state.drawn} onClick={() => {
          setError('');
          void runDraw().catch((issue: Error) => setError(issue.message));
        }}>Провести жеребьёвку</button>
        {person && state.pairs[person.id] && <><button onClick={() => { change(previous => updateEmployee(previous, person.id, { opened: true })); go('recipient'); setOpen(false); }}>Открыть конверт</button><button onClick={() => { change(previous => updateEmployee(previous, person.id, { opened: true, ready: true })); go('recipient'); setOpen(false); }}>Отметить готовность</button><button onClick={() => { change(previous => updateEmployee(previous, person.id, { opened: true })); go('mail'); setOpen(false); }}>Проверить переписку</button></>}
        <button onClick={() => { setOpen(false); replay(); }}>Повторить заставку</button>
        <button onClick={() => { if (window.confirm('Сбросить все локальные демонстрационные данные?')) { change(initialState); go(''); setOpen(false); } }}>Сбросить данные</button>
      </div>
      {error && <p className="error" role="alert">{error}</p>}
    </div>}
    <button className="demo-toggle" aria-expanded={open} onClick={() => setOpen(!open)}><Beaker size={17} /> Демо</button>
  </aside>;
}
