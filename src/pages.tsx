import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowDown, CalendarDays, Check, Gift, LockKeyhole, Mail, MessageSquare, PenLine, Send, Sparkles, Users } from 'lucide-react';
import { activate, date, emptyWishes, fields, findInvite, formatDate, mailFor, money, participants, phaseNames, signIn, status, type Channel, type Employee, type Phase, type State } from './data';

export type Go = (page: string) => void;
export type Commit = (change: (state: State) => State) => void;

export function Countdown({ until, now }: { until: string; now: number }) {
  const seconds = Math.max(0, Math.floor((+date(until) - now) / 1000));
  const values = [Math.floor(seconds / 86400), Math.floor(seconds / 3600) % 24, Math.floor(seconds / 60) % 60, seconds % 60];
  return <div className="countdown" role="timer">{['дни', 'часы', 'минуты', 'секунды'].map((label, index) =>
    <div key={label}><strong>{String(values[index]).padStart(2, '0')}</strong><span>{label}</span></div>)}</div>;
}

export function deadline(state: State, phase: Phase) {
  if (phase === 'before') return { label: 'До открытия регистрации', value: state.settings.start };
  if (phase === 'registration') return { label: 'До закрытия регистрации', value: state.settings.end };
  if (phase === 'closed') return { label: 'До жеребьёвки', value: state.settings.drawAt };
  return { label: 'До вручения подарков', value: state.settings.delivery };
}

export function Home({ state, phase, now, go }: { state: State; phase: Phase; now: number; go: Go }) {
  const target = deadline(state, phase);
  const title = state.settings.title.match(/^(.*)\s+(\d{4})$/);
  return <>
    <section className="hero">
      <div className="hero-inner frame">
        <p className="eyebrow hero-label"><span /> {phaseNames[phase]} <span /></p>
        <h1>{title ? <>{title[1]}<br /><em>{title[2]}</em></> : state.settings.title}</h1>
        <div className="flourish" aria-hidden="true"><i /><Sparkles size={17} /><i /></div>
        <p className="hero-subtitle">Новогодняя игра с подарками</p>
        <p className="hero-copy">Выберите подарок для коллеги и подарите ему немного новогоднего волшебства. Кто ваш Санта? Это секрет.</p>
        <div className="buttons hero-buttons">
          {phase === 'registration' && <button className="button red" onClick={() => go('activate')}><Gift size={18} />Активировать приглашение</button>}
          <button className="button ghost" onClick={() => go('login')}><LockKeyhole size={17} />Войти</button>
        </div>
      </div>
      <a className="scroll-cue" href="#details"><ArrowDown size={17} /> Об игре</a>
    </section>
    <section id="details" className="frame home-detail">
      <div className="feature-grid">
        <article className="feature"><Gift /><div><span>Бюджет</span><strong>{money(state.settings)}</strong></div></article>
        <article className="feature"><Users /><div><span>Участники</span><strong>{participants(state).length} коллег</strong></div></article>
        <article className="feature"><CalendarDays /><div><span>Вручение</span><strong>{formatDate(state.settings.delivery)}</strong></div></article>
      </div>
      <div className="detail-grid">
        <article className="panel"><h2>{phase === 'delivery' ? 'Подарки вручаем сегодня' : phase === 'finished' ? 'Спасибо за участие!' : target.label}</h2>
          {phase === 'delivery' ? <p>{state.settings.place}</p> : phase === 'finished' ? null : +date(target.value) > now ? <Countdown until={target.value} now={now} /> : <p>Ждём объявления организатора.</p>}</article>
        <article className="panel"><h2>Правила участия</h2><p>{state.settings.rules}</p></article>
      </div>
    </section>
  </>;
}

export function Auth({ mode, state, go, commit }: { mode: 'login' | 'activate'; state: State; go: Go; commit: Commit }) {
  const [code, setCode] = useState(new URLSearchParams(location.hash.split('?')[1] || location.search).get('code') ?? '');
  const [login, setLogin] = useState('');
  const [person, setPerson] = useState<Employee>();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  return <main className="auth-page"><section className="auth-card panel">
    <div className="large-icon">{mode === 'login' ? <LockKeyhole /> : <Gift />}</div>
    <h1>{mode === 'login' ? 'Вход в личный кабинет' : 'Активация приглашения'}</h1>
    <p>{mode === 'login' ? 'Войдите, чтобы продолжить участие в игре.' : person ? 'Создайте пароль для своего аккаунта.' : 'Введите персональный код, который вы получили от организатора.'}</p>
    <form className="form" onSubmit={event => {
      event.preventDefault();
      setError('');
      try {
        if (mode === 'login') { const next = signIn(state, login, password); commit(() => next); go(next.session === 'organizer' ? 'admin' : 'account'); return; }
        if (!person) {
          const invite = findInvite(state, code);
          if (!invite || invite.withdrawn) throw Error('Код приглашения недействителен.');
          if (invite.password) throw Error('Этот код уже использован. Войдите в свой аккаунт.');
          setPerson(invite); return;
        }
        if (confirm !== password) throw Error('Пароли не совпадают.');
        commit(previous => activate(previous, code, password));
        go('account');
      } catch (issue) { setError((issue as Error).message); }
    }}>
      {mode === 'login' ? <label>Имя и фамилия или логин<input required autoComplete="username" value={login} onChange={event => setLogin(event.target.value)} /></label> :
        <label>Код приглашения<input required value={code} readOnly={!!person} onChange={event => setCode(event.target.value)} /></label>}
      {person && <label>Имя и фамилия<input readOnly value={person.name} /></label>}
      {(mode === 'login' || person) && <label>Пароль<input required minLength={person ? 6 : undefined} type="password" autoComplete={person ? 'new-password' : 'current-password'} value={password} onChange={event => setPassword(event.target.value)} /></label>}
      {person && <label>Подтвердите пароль<input required type="password" autoComplete="new-password" value={confirm} onChange={event => setConfirm(event.target.value)} /></label>}
      {error && <p className="error" role="alert">{error}</p>}
      <button className="button red">{mode === 'login' ? 'Войти' : person ? 'Активировать аккаунт' : 'Проверить код'}</button>
      {person && <button type="button" className="text-button" onClick={() => { setPerson(undefined); setError(''); }}>Ввести другой код</button>}
    </form>
    {mode === 'login' ? <p className="auth-note">Забыли пароль? Обратитесь к администратору.</p> : <button className="text-button" onClick={() => go('login')}>Уже активировали приглашение? Войти</button>}
  </section></main>;
}

export function Account({ state, person, phase, now, page, go, saveWishes, toggleParticipation, openEnvelope, markReady }: {
  state: State; person: Employee; phase: Phase; now: number; page: string; go: Go;
  saveWishes: (value: typeof emptyWishes) => void; toggleParticipation: () => void; openEnvelope: () => void; markReady: () => void;
}) {
  const [draft, setDraft] = useState(person.wishes ?? emptyWishes);
  const [saved, setSaved] = useState(false);
  const target = deadline(state, phase);
  const recipient = person.opened ? state.employees.find(item => item.id === state.pairs[person.id]) : undefined;
  const unread = (['santa', 'recipient'] as const).reduce((total, channel) => total + mailFor(state, person.id, channel).items.filter(item => item.unread).length, 0);
  const section = ['letter', 'recipient'].includes(page) ? page : 'account';
  const hasRecipient = !!state.pairs[person.id];
  const canChangeParticipation = phase === 'registration' && !state.drawn;
  const nextAction = hasRecipient ? (person.opened ? 'К получателю' : 'Открыть конверт') : person.wishes ? 'Изменить письмо' : 'Написать письмо';
  return <main className="account-page">
    <div className="frame account-inner">
      <header className="account-head">
        <p className="eyebrow"><Sparkles size={16} /> {phaseNames[phase]}</p>
        <h1>Привет, {person.name.split(' ')[0]}!</h1>
        {(person.ready || person.withdrawn) && <p className="account-status">{status(person, state)}</p>}
      </header>
      <nav className="tabs" aria-label="Личный кабинет">
        <button aria-current={section === 'account' ? 'page' : undefined} onClick={() => go('account')}>Кабинет</button>
        <button aria-current={section === 'letter' ? 'page' : undefined} onClick={() => go('letter')}><PenLine size={16} />Письмо</button>
        {state.pairs[person.id] && <button aria-current={section === 'recipient' ? 'page' : undefined} onClick={() => go('recipient')}><Gift size={16} />Получатель</button>}
        {person.opened && <button onClick={() => go('mail')}><Mail size={16} />Почта {unread > 0 && <span className="badge">{unread}</span>}</button>}
      </nav>
      {section === 'account' && <>
        <section className="panel account-overview">
          <div className="account-action">
            <h2>{person.withdrawn ? 'Участие отменено' : hasRecipient ? (person.opened ? 'Ваш тайный получатель' : 'Вас ждёт секретный конверт') : 'Письмо Деду Морозу'}</h2>
            <p>{person.withdrawn ? (canChangeParticipation ? 'До конца регистрации можно вернуться в игру.' : 'Регистрация завершена.') : hasRecipient ? (person.opened ? 'Пожелания коллеги и детали вручения.' : 'Откройте его, чтобы узнать, для кого готовите подарок.') : 'Подскажите Тайному Санте, что вас порадует.'}</p>
            {person.withdrawn ? (canChangeParticipation && <button className="button red" onClick={toggleParticipation}>Вернуться к участию</button>) :
              <button className="button red" onClick={() => go(hasRecipient ? 'recipient' : 'letter')}>{hasRecipient ? <Gift size={17} /> : <PenLine size={17} />}{nextAction}</button>}
          </div>
          <div className="account-calendar">
            <p className="account-budget"><Gift size={17} /><span>Бюджет подарка</span> <strong>{money(state.settings)}</strong></p>
            <p className="account-date"><CalendarDays size={17} /><span>{phase === 'delivery' ? 'Подарки вручаем сегодня' : phase === 'finished' ? 'Праздник завершён' : target.label}</span></p>
            {phase === 'delivery' || phase === 'finished' ? <p className="account-date-note">{formatDate(state.settings.delivery)} · {state.settings.place}</p>
              : +date(target.value) > now ? <Countdown until={target.value} now={now} /> : <p className="account-date-note">Ждём объявления организатора.</p>}
          </div>
        </section>
        <div className="account-secondary">
          {state.announcements.length > 0 && <section className="account-notices" aria-labelledby="account-notices-title">
            <h2 className="notice-title" id="account-notices-title">Объявления организатора</h2>
            <div className="announcements">{state.announcements.map(item => <article key={item.id}><h3>{item.title}</h3><p>{item.body}</p></article>)}</div>
          </section>}
          {canChangeParticipation && !person.withdrawn && <button className="text-button participation" onClick={toggleParticipation}>Отказаться от участия</button>}
        </div>
      </>}
      {section === 'letter' && <section className="paper">
        <div className="paper-form"><h2>Письмо Деду Морозу</h2>
          <form className="form wishes-form" onSubmit={event => { event.preventDefault(); saveWishes(draft); setSaved(true); }}>
            {fields.map(field => <label className={field.key === 'colors' || field.key === 'size' ? 'short-entry' : ''} key={field.key}>{field.title}<textarea rows={1} maxLength={1000} value={draft[field.key]} placeholder={field.placeholder} onChange={event => { setSaved(false); setDraft({ ...draft, [field.key]: event.target.value }); }} /></label>)}
            <div className="buttons"><button className="button red" disabled={phase === 'finished'}>Сохранить письмо</button><AnimatePresence>{saved && <motion.span className="saved" role="status" initial={{ opacity: 0, scale: .88 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }}><Sparkles size={17} /> Письмо сохранено</motion.span>}</AnimatePresence></div>
          </form>
        </div>
      </section>}
      {section === 'recipient' && (recipient ?
        <section className="panel recipient-card"><div className="eyebrow"><Gift size={17} /> Ваш тайный получатель</div><h2>{recipient.name}</h2>
          <dl className="recipient-wishes">{fields.filter(field => recipient.wishes?.[field.key]).map(field => <div key={field.key}><dt>{field.title}</dt><dd>{recipient.wishes?.[field.key]}</dd></div>)}</dl>
          {!fields.some(field => recipient.wishes?.[field.key]) && <p>Получатель пока не оставил пожеланий.</p>}
          <p>Бюджет {money(state.settings)} · {formatDate(state.settings.delivery)} · {state.settings.place}</p>
          <div className="buttons"><button className="button red" onClick={markReady} disabled={person.ready || phase === 'finished'}>{person.ready ? <><Check size={18} />Подарок готов</> : 'Мой подарок готов'}</button><button className="button ghost" onClick={() => go('mail')}><MessageSquare size={17} />В тайную почту</button></div>
        </section> : <section className="panel envelope-panel"><h2>Секретный конверт</h2><p>{state.pairs[person.id] ? 'Внутри имя коллеги, для которого вы станете Тайным Сантой.' : 'Конверт станет доступен после жеребьёвки.'}</p>
          {hasRecipient && <SecretEnvelope openEnvelope={openEnvelope} />}
        </section>)}
    </div>
  </main>;
}

function SecretEnvelope({ openEnvelope }: { openEnvelope: () => void }) {
  const [opening, setOpening] = useState(false);

  function open() {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      openEnvelope();
    } else {
      setOpening(true);
    }
  }

  return <>
    <motion.button className={'envelope ' + (opening ? 'opening' : '')} onClick={open} disabled={opening} aria-label="Открыть секретный конверт" whileHover={opening ? undefined : { scale: 1.02 }}>
      <img className="envelope-photo" src="/assets/decor/envelope.webp" alt="" />
      {opening && <span className="envelope-opening" aria-hidden="true">
        <img className="envelope-flap" src="/assets/decor/envelope.webp" alt="" />
        <span className="envelope-inside" />
        <span className="envelope-slot"><span className="envelope-note" onAnimationEnd={openEnvelope} /></span>
        <span className="envelope-pocket" />
      </span>}
    </motion.button>
    <p aria-live="polite">{opening ? 'Конверт раскрывается…' : 'Нажмите, чтобы открыть'}</p>
  </>;
}

export function MailPage({ state, person, phase, go, mark, send }: { state: State; person: Employee; phase: Phase; go: Go; mark: (channel: Channel) => void; send: (channel: Channel, body: string) => void }) {
  const [channel, setChannel] = useState<Channel>('recipient');
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const messageList = useRef<HTMLDivElement>(null);
  const items = mailFor(state, person.id, channel).items;
  const newCount = items.filter(item => item.unread).length;
  useEffect(() => { if (newCount) mark(channel); }, [channel, newCount, mark]);
  useEffect(() => { const list = messageList.current; if (list) list.scrollTop = list.scrollHeight; }, [channel, items.length]);
  const recipient = state.employees.find(item => item.id === state.pairs[person.id]);
  return <main className="account-page"><div className="frame account-inner mail-page">
    <header className="account-head mail-head">
      <h1>Тайная новогодняя почта</h1>
      <button className="text-button" onClick={() => go('account')}>В кабинет</button>
    </header>
    <div className="panel chat">
      <nav className="tabs" aria-label="Диалоги">{(['recipient', 'santa'] as const).map(item => {
        const count = mailFor(state, person.id, item).items.filter(message => message.unread).length;
        return <button key={item} aria-current={channel === item ? 'true' : undefined} onClick={() => { setChannel(item); setText(''); setError(''); }}>{item === 'recipient' ? 'Мой получатель' : 'Мой Тайный Санта'} {count > 0 && <span className="badge">{count}</span>}</button>;
      })}</nav>
      <h2>{channel === 'recipient' ? recipient?.name : 'Мой Тайный Санта'}</h2>
      <div className="messages" ref={messageList} role="log" aria-label="Сообщения">{!items.length && <p className="empty-chat">Пока сообщений нет.</p>}{items.map(item => <div key={item.id} className={'message ' + (item.mine ? 'mine' : '')}><p>{item.body}</p><time>{new Date(item.time).toLocaleString('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</time></div>)}</div>
      {phase === 'finished' ? <p>Мероприятие завершено. Переписка доступна для чтения.</p> : <form className="chat-form" onSubmit={event => {
        event.preventDefault(); setError('');
        try { send(channel, text); setText(''); } catch (issue) { setError((issue as Error).message); }
      }}><label><span className="sr-only">Сообщение</span><textarea rows={1} placeholder="Напишите сообщение…" required maxLength={2000} value={text} onChange={event => setText(event.target.value)} /></label><button className="button red" disabled={!text.trim()}><Send size={17} />Отправить</button></form>}
      {error && <p className="error" role="alert">{error}</p>}
    </div>
    <aside className="account-notices mail-tip" aria-labelledby="mail-tip-title">
      <h2 className="notice-title" id="mail-tip-title">Как сохранить сюрприз</h2>
      <p>Не испорти сюрприз! Задавай вопросы так, чтобы получатель не догадался, какой подарок ты готовишь. Добавь пару отвлекающих вопросов.</p>
    </aside>
  </div></main>;
}