import { useEffect, useRef, useState, type FormEvent } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowDown, CalendarDays, Check, Copy, Gift, LockKeyhole, Mail, MessageSquare, PenLine, Send, Sparkles, Tag, Users } from 'lucide-react';
import { ADMIN, activate, date, emptyWishes, fields, findInvite, formatDate, formatGiftNumber, giftFields, giftHandoverSteps, money, phaseNames, signIn, type Channel, type Employee, type GiftNumber, type Phase, type Settings, type State, type Wishlist } from './data';
import type { MailView, ParticipantView } from './views';

export type Go = (page: string) => void;
export type Commit = (change: (state: State) => State) => void;

const firstGiftError = 'Укажите первый вариант подарка.';

export function Countdown({ until, now }: { until: string; now: number }) {
  const seconds = Math.max(0, Math.floor((+date(until) - now) / 1000));
  const values = [Math.floor(seconds / 86400), Math.floor(seconds / 3600) % 24, Math.floor(seconds / 60) % 60, seconds % 60];
  return <div className="countdown" role="timer">{['дни', 'часы', 'минуты', 'секунды'].map((label, index) =>
    <div key={label}><strong>{String(values[index]).padStart(2, '0')}</strong><span>{label}</span></div>)}</div>;
}

function deadline(settings: Settings, phase: Phase) {
  if (phase === 'before') return { label: 'До открытия регистрации', value: settings.start };
  if (phase === 'registration') return { label: 'До закрытия регистрации', value: settings.end };
  if (phase === 'closed') return { label: 'До жеребьёвки', value: settings.drawAt };
  return { label: 'До вручения подарков', value: settings.delivery };
}

function GiftHandoverSteps() {
  return <ol className="handover-steps">{giftHandoverSteps.map(step => <li key={step}>{step}</li>)}</ol>;
}

export function Home({ settings, members, phase, now, go }: { settings: Settings; members: number; phase: Phase; now: number; go: Go }) {
  const target = deadline(settings, phase);
  const title = settings.title.match(/^(.*)\s+(\d{4})$/);
  return <>
    <section className="hero">
      <div className="hero-inner frame">
        <p className="eyebrow hero-label"><span /> {phaseNames[phase]} <span /></p>
        <h1>{title ? <>{title[1]}<br /><em>{title[2]}</em></> : settings.title}</h1>
        <div className="flourish" aria-hidden="true"><i /><Sparkles size={17} /><i /></div>
        <p className="hero-subtitle">Новогодняя игра с подарками</p>
        <p className="hero-copy">Выбери подарок по анонимной анкете и подпиши его подарочным номером. Кто твой получатель и кто твой Санта, останется в секрете.</p>
        <div className="buttons hero-buttons">
          {phase === 'registration' && <button className="button red" onClick={() => go('activate')}><Gift size={18} />Активировать приглашение</button>}
          <button className="button ghost" onClick={() => go('login')}><LockKeyhole size={17} />Войти</button>
        </div>
      </div>
      <a className="scroll-cue" href="#details"><ArrowDown size={17} /> Об игре</a>
    </section>
    <section id="details" className="frame home-detail">
      <div className="feature-grid">
        <article className="feature"><Gift /><div><span>Бюджет</span><strong>{money(settings)}</strong></div></article>
        <article className="feature"><Users /><div><span>Участники</span><strong>{members} коллег</strong></div></article>
        <article className="feature"><CalendarDays /><div><span>Вручение</span><strong>{formatDate(settings.delivery)}</strong></div></article>
      </div>
      <div className="detail-grid">
        <article className="panel"><h2>{phase === 'delivery' ? 'Подарки вручаем сегодня' : phase === 'finished' ? 'Спасибо за участие!' : target.label}</h2>
          {phase === 'delivery' ? <p>{settings.place}</p> : phase === 'finished' ? null : +date(target.value) > now ? <Countdown until={target.value} now={now} /> : <p>Ждём объявления организатора.</p>}</article>
        <article className="panel"><h2>Правила участия</h2><p>{settings.rules}</p><GiftHandoverSteps /></article>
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
        if (mode === 'login') {
          let destination = 'account';
          commit(previous => {
            const next = signIn(previous, login, password);
            if (next.session === ADMIN) destination = 'admin';
            return next;
          });
          go(destination);
          return;
        }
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

export function Account({ view, phase, now, page, go, saveWishes, toggleParticipation, openEnvelope, markReady }: {
  view: ParticipantView; phase: Phase; now: number; page: string; go: Go;
  saveWishes: (value: Wishlist) => void; toggleParticipation: () => void; openEnvelope: () => void; markReady: () => void;
}) {
  const [draft, setDraft] = useState(() => ({ ...emptyWishes, ...view.wishes }));
  const [saved, setSaved] = useState(false);
  const { announcements, hasRecipient, ownGiftNumber, recipient, settings, unread } = view;
  const target = deadline(settings, phase);
  const recipientGifts = giftFields.map(field => recipient?.wishes[field.key]?.trim()).filter(Boolean);
  const recipientWishes = fields.filter(field => recipient?.wishes[field.key]);
  const section = ['letter', 'recipient'].includes(page) ? page : 'account';
  const canChangeParticipation = phase === 'registration' && !view.drawn;
  const nextAction = hasRecipient ? (recipient ? 'К получателю' : 'Открыть конверт') : view.wishes ? 'Изменить письмо' : 'Написать письмо';

  function renderWishField({ key, title, placeholder }: typeof fields[number]) {
    const value = draft[key];
    const required = key === 'wants';
    const layout = key === 'colors' || key === 'size' ? 'short-entry' : key === 'interests' ? 'wide-entry' : undefined;
    return <label className={layout} key={key}>
      <span>{title} <small className="wish-field-note">({required ? 'обязательно' : 'по желанию'})</small></span>
      <span className="wish-input">
        <span className="wish-input-measure" aria-hidden="true">{value || placeholder}{'\u200b'}</span>
        <textarea rows={1} maxLength={1000} value={value} placeholder={placeholder} required={required}
          onInvalid={required ? event => event.currentTarget.setCustomValidity(firstGiftError) : undefined}
          onChange={event => {
            if (required) event.currentTarget.setCustomValidity('');
            setSaved(false);
            setDraft({ ...draft, [key]: event.target.value });
          }} />
      </span>
    </label>;
  }

  function submitWishes(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft.wants.trim()) {
      const firstGift = event.currentTarget.querySelector<HTMLTextAreaElement>('textarea[required]');
      firstGift?.setCustomValidity(firstGiftError);
      firstGift?.reportValidity();
      return;
    }
    saveWishes(draft);
    setSaved(true);
  }

  return <main className="account-page">
    <div className="frame account-inner">
      <header className="account-head">
        <p className="eyebrow"><Sparkles size={16} /> {phaseNames[phase]}</p>
        <h1>Привет, {view.firstName}!</h1>
        {(view.ready || view.withdrawn) && <p className="account-status">{view.status}</p>}
      </header>
      <nav className="tabs" aria-label="Личный кабинет">
        <button aria-current={section === 'account' ? 'page' : undefined} onClick={() => go('account')}>Кабинет</button>
        <button aria-current={section === 'letter' ? 'page' : undefined} onClick={() => go('letter')}><PenLine size={16} />Письмо</button>
        {hasRecipient && <button aria-current={section === 'recipient' ? 'page' : undefined} onClick={() => go('recipient')}><Gift size={16} />Получатель</button>}
        {recipient && <button onClick={() => go('mail')}><Mail size={16} />Почта {unread > 0 && <span className="badge">{unread}</span>}</button>}
      </nav>
      {section === 'account' && <>
        <section className="panel account-overview">
          <div className="account-action">
            <h2>{view.withdrawn ? 'Участие отменено' : hasRecipient ? (recipient ? 'Твой тайный получатель' : 'Вас ждёт секретный конверт') : 'Письмо Деду Морозу'}</h2>
            <p>{view.withdrawn ? (canChangeParticipation ? 'До конца регистрации можно вернуться в игру.' : 'Регистрация завершена.') : hasRecipient ? (recipient ? 'Анонимная анкета и номер для упаковки подарка.' : 'В конверте ждут номер получателя и его пожелания.') : 'Подскажите Тайному Санте, что вас порадует.'}</p>
            {view.withdrawn ? (canChangeParticipation && <button className="button red" onClick={toggleParticipation}>Вернуться к участию</button>) :
              <button className="button red" onClick={() => go(hasRecipient ? 'recipient' : 'letter')}>{hasRecipient ? <Gift size={17} /> : <PenLine size={17} />}{nextAction}</button>}
          </div>
          <div className="account-calendar">
            <p className="account-budget"><Gift size={17} /><span>Бюджет подарка</span> <strong>{money(settings)}</strong></p>
            <p className="account-date"><CalendarDays size={17} /><span>{phase === 'delivery' ? 'Подарки вручаем сегодня' : phase === 'finished' ? 'Праздник завершён' : target.label}</span></p>
            {phase === 'delivery' || phase === 'finished' ? <p className="account-date-note">{formatDate(settings.delivery)} · {settings.place}</p>
              : +date(target.value) > now ? <Countdown until={target.value} now={now} /> : <p className="account-date-note">Ждём объявления организатора.</p>}
          </div>
        </section>
        {ownGiftNumber && <section className="own-gift-tag" aria-labelledby="own-gift-title">
          <div className="own-gift-number">
            <h2 id="own-gift-title"><Tag size={17} aria-hidden="true" />Твой подарочный номер</h2>
            <strong>{formatGiftNumber(ownGiftNumber)}</strong>
            <CopyGiftNumber number={ownGiftNumber} label="Скопировать свой номер" />
          </div>
          <div className="own-gift-instructions">
            <p>Запомни этот номер. Именно под ним тебя будет ждать подарок под новогодней ёлкой.</p>
            <p>Не рассказывай другим участникам свой подарочный номер, чтобы сохранить интригу.</p>
            {recipient ?
              <p className="handover-instruction">Подпиши свой подарок номером <strong className="recipient-number">{formatGiftNumber(recipient.giftNumber)}</strong>, а под ёлкой ищи подарок с номером <strong>{formatGiftNumber(ownGiftNumber)}</strong>.</p>
              : <p className="handover-instruction">Открой секретный конверт, чтобы узнать, какой номер написать на подарке.</p>}
          </div>
        </section>}
        <details className="panel account-rules">
          <summary>Как вручить и забрать подарок</summary>
          <GiftHandoverSteps />
        </details>
        <div className="account-secondary">
          {announcements.length > 0 && <section className="account-notices" aria-labelledby="account-notices-title">
            <h2 className="notice-title" id="account-notices-title">Объявления организатора</h2>
            <div className="announcements">{announcements.map(item => <article key={item.id}><h3>{item.title}</h3><p>{item.body}</p></article>)}</div>
          </section>}
          {canChangeParticipation && !view.withdrawn && <button className="text-button participation" onClick={toggleParticipation}>Отказаться от участия</button>}
        </div>
      </>}
      {section === 'letter' && <section className="paper">
        <div className="paper-content"><h2>Письмо Деду Морозу</h2>
          <p className="letter-privacy-tip">Твой будущий Санта не будет знать, кто ты. Расскажи о своих предпочтениях подробнее, но постарайся не раскрывать свою личность.</p>
          <form className="form wishes-form" onSubmit={submitWishes}>
            <fieldset className="gift-fields">
              <legend>Что я хотел бы получить</legend>
              <div>{giftFields.map(renderWishField)}</div>
            </fieldset>
            {fields.map(renderWishField)}
            <div className="buttons"><button className="button red" disabled={phase === 'finished'}>Сохранить письмо</button><AnimatePresence>{saved && <motion.span className="saved" role="status" initial={{ opacity: 0, scale: .88 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }}><Sparkles size={17} /> Письмо сохранено</motion.span>}</AnimatePresence></div>
          </form>
        </div>
      </section>}
      {section === 'recipient' && (recipient ?
        <section aria-labelledby="recipient-title">
          <div className="paper recipient-letter">
            <div className="paper-content">
              <p className="recipient-label">Твой тайный получатель</p>
              <h2 id="recipient-title">Участник {formatGiftNumber(recipient.giftNumber)}</h2>
              <p className="recipient-privacy">Личность получателя засекречена.</p>
              {recipientGifts.length > 0 || recipientWishes.length > 0 ?
                <dl className="recipient-wishes">
                  {recipientGifts.length > 0 && <div className="recipient-gifts">
                    <dt>Что я хотел бы получить</dt>
                    <dd>{recipientGifts.join('\nили ')}</dd>
                  </div>}
                  {recipientWishes.map(field => <div key={field.key}><dt>{field.title}</dt><dd>{recipient.wishes?.[field.key]}</dd></div>)}
                </dl>
                : <p>Получатель пока не оставил пожеланий.</p>}
              <p className="recipient-delivery">
                Бюджет {money(settings)}{' '}
                <time dateTime={settings.delivery}>· {formatDate(settings.delivery)}</time>{' '}
                · {settings.place}
              </p>
            </div>
          </div>
          <div className="buttons recipient-actions"><button className="button red" onClick={markReady} disabled={view.ready || phase === 'finished'}>{view.ready ? <><Check size={18} />Подарок готов</> : 'Мой подарок готов'}</button><button className="button ghost" onClick={() => go('mail')}><MessageSquare size={17} />В тайную почту</button><CopyGiftNumber number={recipient.giftNumber} label="Скопировать номер получателя" /></div>
        </section> : <section className="panel envelope-panel"><h2>Секретный конверт</h2><p>{hasRecipient ? 'Внутри подарочный номер тайного получателя и его анонимная анкета.' : 'Конверт станет доступен после жеребьёвки.'}</p>
          {hasRecipient && <SecretEnvelope openEnvelope={openEnvelope} />}
        </section>)}
    </div>
  </main>;
}

function CopyGiftNumber({ number, label }: { number: GiftNumber; label: string }) {
  const [notice, setNotice] = useState('');
  async function copy() {
    try {
      await navigator.clipboard.writeText(number);
      setNotice('Номер скопирован');
    } catch {
      setNotice('Не удалось скопировать номер');
    }
  }
  return <div className="copy-gift-number">
    <button className="button ghost" type="button" onClick={() => void copy()}><Copy size={16} aria-hidden="true" />{label}</button>
    <span role="status">{notice}</span>
  </div>;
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

export function MailPage({ view, phase, go, mark, send }: { view: MailView; phase: Phase; go: Go; mark: (channel: Channel) => void; send: (channel: Channel, body: string) => void }) {
  const [channel, setChannel] = useState<Channel>('recipient');
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const messageList = useRef<HTMLDivElement>(null);
  const items = view.dialogs[channel];
  const newCount = items.filter(item => item.unread).length;
  useEffect(() => { if (newCount) mark(channel); }, [channel, newCount, mark]);
  useEffect(() => { const list = messageList.current; if (list) list.scrollTop = list.scrollHeight; }, [channel, items.length]);
  return <main className="account-page"><div className="frame account-inner mail-page">
    <header className="account-head mail-head">
      <h1>Тайная новогодняя почта</h1>
      <button className="text-button" onClick={() => go('account')}>В кабинет</button>
    </header>
    <div className="panel chat">
      <nav className="tabs" aria-label="Диалоги">{(['recipient', 'santa'] as const).map(item => {
        const count = view.dialogs[item].filter(message => message.unread).length;
        return <button key={item} aria-current={channel === item ? 'true' : undefined} onClick={() => { setChannel(item); setText(''); setError(''); }}>{item === 'recipient' ? 'Мой получатель' : 'Мой Тайный Санта'} {count > 0 && <span className="badge">{count}</span>}</button>;
      })}</nav>
      <h2 className="mail-contact">{channel === 'recipient'
        ? <><Gift size={21} aria-hidden="true" />Тайный получатель {formatGiftNumber(view.recipientGiftNumber)}</>
        : <><Sparkles size={21} aria-hidden="true" />Твой Тайный Санта</>}</h2>
      <div className="messages" ref={messageList} role="log" aria-label="Сообщения">{!items.length && <p className="empty-chat">Пока сообщений нет.</p>}{items.map(item => <div key={item.id} className={'message ' + (item.mine ? 'mine' : '')}><p>{item.body}</p><time>{new Date(item.time).toLocaleString('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</time></div>)}</div>
      {phase === 'finished' ? <p>Мероприятие завершено. Переписка доступна для чтения.</p> : <form className="chat-form" onSubmit={event => {
        event.preventDefault(); setError('');
        try { send(channel, text); setText(''); } catch (issue) { setError((issue as Error).message); }
      }}><label><span className="sr-only">Сообщение</span><textarea rows={1} placeholder="Напишите сообщение…" required maxLength={2000} value={text} onChange={event => setText(event.target.value)} /></label><button className="button red" disabled={!text.trim()}><Send size={17} />Отправить</button></form>}
      {error && <p className="error" role="alert">{error}</p>}
    </div>
    <aside className="account-notices mail-tip" aria-labelledby="mail-tip-title">
      <h2 className="notice-title" id="mail-tip-title">Как сохранить сюрприз</h2>
      <p>Сохраняй интригу! Не раскрывай своё имя и не задавай вопросы, которые могут выдать будущий подарок.</p>
    </aside>
  </div></main>;
}
