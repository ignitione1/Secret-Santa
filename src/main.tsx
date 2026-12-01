/// <reference types="vite/client" />
import { StrictMode, useCallback, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { AnimatePresence, MotionConfig } from 'motion/react';
import { LogOut, Snowflake } from 'lucide-react';
import Intro from './Intro';
import Admin from './Admin';
import Demo from './Demo';
import { Account, Auth, Home, MailPage, type Commit } from './pages';
import { ADMIN, draw, markRead, phase as getPhase, repository, sendMessage, updateEmployee, type Channel } from './data';
import './style.css';

const introKey = 'promalliance-santa-intro';
const demoEnabled = import.meta.env.VITE_DEMO !== 'false';
const accountPages = ['account', 'letter', 'recipient', 'mail'];
const readPage = () => location.hash.slice(1).split('?')[0];
function firstVisit() {
  if (readPage() || matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
  try { return !localStorage.getItem(introKey); } catch { return false; }
}

function App() {
  const [state, setState] = useState(repository.load);
  const stateRef = useRef(state);
  const [page, setPage] = useState(readPage);
  const [now, setNow] = useState(Date.now);
  const [intro, setIntro] = useState(firstVisit);
  const phase = getPhase(state, now);
  const person = state.employees.find(item => item.id === state.session);
  const admin = state.session === ADMIN;
  const current = page === 'admin' && !admin ? 'login'
    : accountPages.includes(page) && !person ? (admin ? 'admin' : 'login')
    : page === 'mail' && !person?.opened ? 'account' : page;
  const go = useCallback((target: string) => {
    const next = target ? '#' + target : location.pathname + location.search;
    if (location.hash !== (target ? '#' + target : '')) history.pushState(null, '', next);
    setPage(target);
    window.scrollTo(0, 0);
  }, []);
  const commit: Commit = useCallback(change => {
    const next = change(repository.load());
    if (next === stateRef.current) return;
    repository.save(next);
    stateRef.current = next;
    setState(next);
  }, []);
  const finish = useCallback(() => {
    setIntro(false);
    try { localStorage.setItem(introKey, 'seen'); } catch { /* The landing page remains available. */ }
  }, []);
  useEffect(() => {
    const clock = window.setInterval(() => setNow(Date.now()), 1000);
    const read = () => setPage(readPage());
    const reload = () => { const next = repository.load(); stateRef.current = next; setState(next); };
    window.addEventListener('popstate', read);
    window.addEventListener('hashchange', read);
    window.addEventListener('storage', reload);
    return () => { clearInterval(clock); window.removeEventListener('popstate', read); window.removeEventListener('hashchange', read); window.removeEventListener('storage', reload); };
  }, []);
  const mark = useCallback((channel: Channel) => { if (person) commit(previous => markRead(previous, person.id, channel)); }, [person?.id, commit]);
  function replay() {
    go('');
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) setIntro(true);
  }

  return <MotionConfig reducedMotion="user"><div className="shell" inert={intro}>
    <header className="site-header"><div className="frame nav-inner">
      <button className="brand" onClick={() => go('')} aria-label="Тайный Санта — главная"><span className="brand-mark"><Snowflake size={18} /></span><strong>Тайный Санта</strong></button>
      <nav className="site-nav" aria-label="Главная навигация">
        <button className="text-button rules-link" onClick={() => { go(''); requestAnimationFrame(() => document.getElementById('details')?.scrollIntoView()); }}>Об игре</button>
        {state.session ? <><button className="button ghost nav-account" onClick={() => go(admin ? 'admin' : 'account')}>{admin ? 'Организатор' : 'Личный кабинет'}</button>
          <button className="icon-button" onClick={() => { commit(previous => ({ ...previous, session: null })); go(''); }} aria-label="Выйти" title="Выйти"><LogOut size={18} /></button></> :
          <button className="button ghost" onClick={() => go('login')}>Войти</button>}
      </nav>
    </div></header>
    {(current === 'login' || current === 'activate') ? <Auth key={current} mode={current} state={state} go={go} commit={commit} /> :
      current === 'admin' && admin ? <Admin state={state} phase={phase} commit={commit} runDraw={() => commit(draw)} /> :
      current === 'mail' && person ? <MailPage key={person.id} state={state} person={person} phase={phase} go={go} mark={mark} send={(channel, body) => commit(previous => sendMessage(previous, person.id, channel, body))} /> :
      accountPages.includes(current) && person ? <Account key={person.id} state={state} person={person} phase={phase} now={now} page={current} go={go}
        saveWishes={wishes => commit(previous => updateEmployee(previous, person.id, { wishes }))}
        toggleParticipation={() => {
          if (person.withdrawn || window.confirm('Отказаться от участия в Тайном Санте?')) commit(previous => updateEmployee(previous, person.id, { withdrawn: !person.withdrawn }));
        }}
        openEnvelope={() => commit(previous => updateEmployee(previous, person.id, { opened: true }))}
        markReady={() => commit(previous => updateEmployee(previous, person.id, { ready: true }))} /> :
      <main><Home state={state} phase={phase} now={now} go={state.session ? target => go(target === 'login' ? (admin ? 'admin' : 'account') : target) : go} /></main>}
    <footer><div className="frame footer-inner">{state.settings.title}</div></footer>
    {demoEnabled && <Demo state={state} commit={commit} go={go} replay={replay} />}
  </div><AnimatePresence>{intro && <Intro finish={finish} title={state.settings.title} />}</AnimatePresence></MotionConfig>;
}

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);