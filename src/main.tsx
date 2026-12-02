import { StrictMode, useCallback, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { AnimatePresence, MotionConfig } from 'motion/react';
import { LogOut, Snowflake } from 'lucide-react';
import Intro, { Snow } from './Intro';
import Admin from './Admin';
import { Account, Auth, Home } from './pages';
import { MailPage } from './MailPage';
import { api, readEvent, sessionExpiredEvent, useVisiblePolling } from './api';
import type { OrganizerView, ServerView } from './views';
import './style.css';

const legacyStorageKey = 'promalliance-santa-v1';
const accountPages = ['account', 'letter', 'recipient', 'mail'];
const readPage = () => location.hash.slice(1).split('?')[0];

function shouldPlayIntro() {
  const [navigation] = performance.getEntriesByType('navigation') as PerformanceNavigationTiming[];
  const [page, query] = location.hash.slice(1).split('?');
  const invitation = page === 'activate' && Boolean(new URLSearchParams(query).get('code'));
  return (page === '' || invitation) && (!navigation || navigation.type === 'navigate')
    && !matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function App() {
  const [snapshot, setSnapshot] = useState<{ event: ServerView; receivedAt: number }>();
  const [organizer, setOrganizer] = useState<OrganizerView>();
  const [error, setError] = useState('');
  const [page, setPage] = useState(readPage);
  const [tick, setTick] = useState(() => performance.now());
  const [intro, setIntro] = useState(shouldPlayIntro);
  const [loggingOut, setLoggingOut] = useState(false);
  const requestId = useRef(0);
  const server = snapshot?.event;
  const role = server?.role;
  const participant = server?.role === 'participant' ? server.account : undefined;
  const now = server ? server.now + Math.max(0, tick - snapshot.receivedAt) : 0;
  const current = page === 'admin' && role !== 'organizer' ? (role === 'participant' ? 'account' : 'login')
    : accountPages.includes(page) && !participant ? (role === 'organizer' ? 'admin' : 'login')
    : page === 'mail' && !participant?.recipient ? 'account' : page;

  const go = useCallback((target: string) => {
    const next = target ? '#' + target : location.pathname + location.search;
    if (location.hash !== (target ? '#' + target : '')) history.pushState(null, '', next);
    setPage(target);
    window.scrollTo(0, 0);
  }, []);

  const load = useCallback(async (signal?: AbortSignal) => {
    const id = ++requestId.current;
    try {
      const event = await readEvent(signal);
      const receivedAt = performance.now();
      const admin = event.role === 'organizer' ? await api<OrganizerView>('/admin', { signal }) : undefined;
      if (id !== requestId.current || signal?.aborted) return;
      setSnapshot({ event, receivedAt });
      setOrganizer(admin);
      setError('');
    } catch (issue) {
      if (id === requestId.current && !signal?.aborted) setError((issue as Error).message);
      throw issue;
    }
  }, []);
  const refresh = useCallback(() => load().catch(() => undefined), [load]);
  useVisiblePolling(load, 30_000);

  const finish = useCallback(() => setIntro(false), []);
  useEffect(() => {
    try { localStorage.removeItem(legacyStorageKey); } catch { /* Storage is optional. */ }
    const clock = window.setInterval(() => { if (!document.hidden) setTick(performance.now()); }, 1000);
    const read = () => {
      const target = readPage();
      if (target) setIntro(false);
      setPage(target);
    };
    const expire = () => {
      ++requestId.current;
      setOrganizer(undefined);
      setSnapshot(previous => previous && {
        ...previous,
        event: { role: null, now: previous.event.now, phase: previous.event.phase, settings: previous.event.settings, members: previous.event.members },
      });
      go('login');
    };
    window.addEventListener('popstate', read);
    window.addEventListener('hashchange', read);
    window.addEventListener(sessionExpiredEvent, expire);
    return () => {
      clearInterval(clock);
      window.removeEventListener('popstate', read);
      window.removeEventListener('hashchange', read);
      window.removeEventListener(sessionExpiredEvent, expire);
    };
  }, [go]);
  useEffect(() => {
    if (role === null && (page === 'admin' || accountPages.includes(page))) go('login');
  }, [role, page, go]);

  async function logout() {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      await api('/auth/logout', { method: 'POST' });
      ++requestId.current;
      setOrganizer(undefined);
      if (server) setSnapshot({
        event: { role: null, now: server.now, phase: server.phase, settings: server.settings, members: server.members },
        receivedAt: snapshot.receivedAt,
      });
      go('');
      await refresh();
    } catch (issue) {
      setError((issue as Error).message);
    } finally {
      setLoggingOut(false);
    }
  }

  const title = server?.settings.title ?? 'Тайный Санта 2026';
  return <MotionConfig reducedMotion="user"><div className="shell" inert={intro}>
    {!intro && <Snow ambient />}
    <header className="site-header"><div className="frame nav-inner">
      <button className="brand" onClick={() => go('')} aria-label="Тайный Санта — главная"><span className="brand-mark"><Snowflake size={18} /></span><strong>Тайный Санта</strong></button>
      <nav className="site-nav" aria-label="Главная навигация">
        <button className="text-button rules-link" onClick={() => { go(''); requestAnimationFrame(() => document.getElementById('details')?.scrollIntoView()); }}>Об игре</button>
        {role ? <><button className="button ghost nav-account" onClick={() => go(role === 'organizer' ? 'admin' : 'account')}>{role === 'organizer' ? 'Организатор' : 'Личный кабинет'}</button>
          <button className="icon-button" disabled={loggingOut} onClick={() => void logout()} aria-label="Выйти" title="Выйти"><LogOut size={18} /></button></> :
          <button className="button ghost" onClick={() => go('login')}>Войти</button>}
      </nav>
    </div></header>
    {error && <div className="frame connection-notice" role="alert"><span>{error}</span><button className="text-button" onClick={() => void refresh()}>Обновить</button></div>}
    {!server ? <main className="frame loading-screen">{error ? 'Не удалось загрузить мероприятие.' : 'Загружаем мероприятие…'}</main> :
      (!intro && (current === 'login' || current === 'activate' || current === 'reset')) ? <Auth key={current} mode={current} go={go} refresh={refresh} /> :
      current === 'admin' && organizer ? <Admin state={organizer} phase={server.phase} refresh={refresh} /> :
      current === 'mail' && participant?.recipient ? <MailPage giftNumber={participant.recipient.giftNumber} unread={participant.unread}
        timezone={server.settings.timezone} phase={server.phase} go={go}
        updateUnread={unread => setSnapshot(previous => previous?.event.role === 'participant' ? {
          ...previous, event: { ...previous.event, account: { ...previous.event.account, unread } },
        } : previous)} /> :
      accountPages.includes(current) && server.role === 'participant' ? <Account view={server.account} settings={server.settings}
        announcements={server.announcements} phase={server.phase} now={now} page={current} go={go} refresh={refresh} /> :
      <main><Home settings={server.settings} members={server.members} phase={server.phase} now={now}
        go={role ? target => go(target === 'login' ? (role === 'organizer' ? 'admin' : 'account') : target) : go} /></main>}
    <footer><div className="frame footer-inner">{title}</div></footer>
  </div><AnimatePresence>{intro && <Intro finish={finish} title={title} />}</AnimatePresence></MotionConfig>;
}

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
