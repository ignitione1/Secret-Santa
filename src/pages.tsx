import { useEffect, useState, type FormEvent } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowDown, CalendarDays, Check, Copy, Gift, LockKeyhole, Mail, MessageSquare, PenLine, Sparkles, Tag, Users } from 'lucide-react';
import { api } from './api';
import { date, emptyWishes, fields, formatDate, formatGiftNumber, giftFields, giftHandoverSteps, money, phaseNames, type Announcement, type GiftNumber, type Phase, type Settings } from './data';
import type { ParticipantView } from './views';

export type Go = (page: string) => void;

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
  if (phase === 'awaitingDraw') return { label: 'Ждём жеребьёвку', value: settings.drawAt };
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
        <article className="feature"><CalendarDays /><div><span>Вручение</span><strong>{formatDate(settings.delivery, settings.timezone)}</strong></div></article>
      </div>
      <div className="detail-grid">
        <article className="panel"><h2>{phase === 'delivery' ? 'Подарки вручаем сегодня' : phase === 'finished' ? 'Спасибо за участие!' : target.label}</h2>
          {phase === 'delivery' ? <p>{settings.place}</p> : phase === 'finished' ? null : +date(target.value) > now ? <Countdown until={target.value} now={now} /> : <p>Ждём объявления организатора.</p>}</article>
        <article className="panel"><h2>Правила участия</h2><p>{settings.rules}</p><GiftHandoverSteps /></article>
      </div>
    </section>
  </>;
}

export function Auth({ mode, go, refresh }: { mode: 'login' | 'activate' | 'reset'; go: Go; refresh: () => Promise<void> }) {
  const [code, setCode] = useState(new URLSearchParams(location.hash.split('?')[1]).get('code') ?? '');
  const [login, setLogin] = useState('');
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);
  const confirmPassword = mode === 'reset' || !!name;
  const heading = mode === 'login' ? 'Вход в личный кабинет' : mode === 'reset' ? 'Сброс пароля' : 'Активация приглашения';
  useEffect(() => {
    if (mode !== 'login' && location.hash.startsWith('#' + mode + '?')) history.replaceState(null, '', '#' + mode);
  }, [mode]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    setError('');
    try {
      if (mode === 'activate' && !name) {
        const result = await api<{ name: string }>('/auth/invitation', { method: 'POST', body: { code } });
        setName(result.name);
        return;
      }
      if (confirmPassword && confirm !== password) throw Error('Пароли не совпадают.');
      const { role } = await api<{ role: 'participant' | 'organizer' }>('/auth/' + mode, {
        method: 'POST', body: mode === 'login' ? { login, password } : { code, password },
      });
      await refresh();
      go(role === 'organizer' ? 'admin' : 'account');
    } catch (issue) {
      setError((issue as Error).message);
    } finally {
      setPending(false);
    }
  }

  return <main className="auth-page"><section className="auth-card panel">
    <div className="large-icon">{mode === 'activate' ? <Gift /> : <LockKeyhole />}</div>
    <h1>{heading}</h1>
    <p>{mode === 'login' ? 'Войдите, чтобы продолжить участие в игре.' : name ? 'Создайте пароль для своего аккаунта.' : 'Введите персональный код, который вы получили от организатора.'}</p>
    <form className="form" onSubmit={event => void submit(event)}>
      {mode === 'login' ? <label>Имя и фамилия или логин<input required maxLength={100} autoComplete="username" value={login} onChange={event => setLogin(event.target.value)} /></label> :
        <label>{mode === 'reset' ? 'Код сброса' : 'Код приглашения'}<input required maxLength={38} value={code} readOnly={!!name} onChange={event => setCode(event.target.value)} /></label>}
      {name && <label>Имя и фамилия<input readOnly value={name} /></label>}
      {(mode === 'login' || confirmPassword) && <label>Пароль<input required minLength={6} maxLength={128} type="password" autoComplete={confirmPassword ? 'new-password' : 'current-password'} value={password} onChange={event => setPassword(event.target.value)} />{confirmPassword && <small>От 6 до 128 символов.</small>}</label>}
      {confirmPassword && <label>Подтвердите пароль<input required maxLength={128} type="password" autoComplete="new-password" value={confirm} onChange={event => setConfirm(event.target.value)} /></label>}
      {error && <p className="error" role="alert">{error}</p>}
      <button className="button red" disabled={pending}>{pending ? 'Подождите…' : mode === 'login' ? 'Войти' : mode === 'reset' ? 'Установить новый пароль' : name ? 'Активировать аккаунт' : 'Проверить код'}</button>
      {name && <button type="button" className="text-button" onClick={() => { setName(''); setPassword(''); setConfirm(''); setError(''); }}>Ввести другой код</button>}
    </form>
    {mode === 'login' ? <div className="auth-note"><p>Забыли пароль? Запросите у организатора одноразовый код.</p><button className="text-button" onClick={() => go('reset')}>Ввести код сброса</button></div> : <button className="text-button" onClick={() => go('login')}>Войти в аккаунт</button>}
  </section></main>;
}

export function Account({ view, settings, announcements, phase, now, page, go, refresh }: {
  view: ParticipantView; settings: Settings; announcements: Announcement[];
  phase: Phase; now: number; page: string; go: Go; refresh: () => Promise<void>;
}) {
  const [draft, setDraft] = useState(() => ({ ...emptyWishes, ...view.wishes }));
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);
  const { hasRecipient, ownGiftNumber, recipient } = view;
  const unread = view.unread.recipient + view.unread.santa;
  const target = deadline(settings, phase);
  const recipientGifts = giftFields.map(field => recipient?.wishes[field.key]?.trim()).filter(Boolean);
  const recipientWishes = fields.filter(field => recipient?.wishes[field.key]);
  const section = ['letter', 'recipient'].includes(page) ? page : 'account';
  const canChangeParticipation = phase === 'registration' && !view.drawn;
  const canEditLetter = phase === 'registration';
  const nextAction = hasRecipient ? (recipient ? 'К получателю' : 'Открыть конверт') : view.wishes ? 'Изменить письмо' : 'Написать письмо';

  async function action(operation: () => Promise<unknown>, onSuccess?: () => void) {
    if (pending) return;
    setPending(true);
    setError('');
    try {
      await operation();
      onSuccess?.();
      await refresh();
    } catch (issue) {
      setError((issue as Error).message);
      await refresh();
    } finally {
      setPending(false);
    }
  }

  function toggleParticipation() {
    if (view.withdrawn || window.confirm('Отказаться от участия в Тайном Санте?')) {
      void action(() => api('/me/participation', { method: 'PUT', body: { withdrawn: !view.withdrawn } }));
    }
  }

  function renderWishField({ key, title, placeholder }: typeof fields[number]) {
    const value = (canEditLetter ? draft : view.wishes)?.[key] ?? '';
    const required = key === 'wants';
    const layout = key === 'colors' || key === 'size' ? 'short-entry' : key === 'interests' ? 'wide-entry' : undefined;
    return <label className={layout} key={key}>
      <span>{title} <small className="wish-field-note">({required ? 'обязательно' : 'по желанию'})</small></span>
      <span className="wish-input">
        <span className="wish-input-measure" aria-hidden="true">{value || placeholder}{'\u200b'}</span>
        <textarea rows={1} maxLength={1000} value={value} placeholder={placeholder} required={required} readOnly={!canEditLetter || pending}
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
    if (canEditLetter) void action(() => api('/me/wishlist', { method: 'PUT', body: draft }), () => setSaved(true));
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
      {error && <p className="error" role="alert">{error}</p>}
      {section === 'account' && <>
        <section className="panel account-overview">
          <div className="account-action">
            <h2>{view.withdrawn ? 'Участие отменено' : hasRecipient ? (recipient ? 'Твой тайный получатель' : 'Вас ждёт секретный конверт') : 'Письмо Деду Морозу'}</h2>
            <p>{view.withdrawn ? (canChangeParticipation ? 'До конца регистрации можно вернуться в игру.' : 'Регистрация завершена.') : hasRecipient ? (recipient ? 'Анонимная анкета и номер для упаковки подарка.' : 'В конверте ждут номер получателя и его пожелания.') : 'Подскажите Тайному Санте, что вас порадует.'}</p>
            {view.withdrawn ? (canChangeParticipation && <button className="button red" disabled={pending} onClick={toggleParticipation}>Вернуться к участию</button>) :
              <button className="button red" onClick={() => go(hasRecipient ? 'recipient' : 'letter')}>{hasRecipient ? <Gift size={17} /> : <PenLine size={17} />}{nextAction}</button>}
          </div>
          <div className="account-calendar">
            <p className="account-budget"><Gift size={17} /><span>Бюджет подарка</span> <strong>{money(settings)}</strong></p>
            <p className="account-date"><CalendarDays size={17} /><span>{phase === 'delivery' ? 'Подарки вручаем сегодня' : phase === 'finished' ? 'Праздник завершён' : target.label}</span></p>
            {phase === 'delivery' || phase === 'finished' ? <p className="account-date-note">{formatDate(settings.delivery, settings.timezone)} · {settings.place}</p>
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
          {canChangeParticipation && !view.withdrawn && <button className="text-button participation" disabled={pending} onClick={toggleParticipation}>Отказаться от участия</button>}
        </div>
      </>}
      {section === 'letter' && <section className="paper">
        <div className="paper-content"><h2>Письмо Деду Морозу</h2>
          <p className="letter-privacy-tip">Твой будущий Санта не будет знать, кто ты. Расскажи о своих предпочтениях подробнее, но постарайся не раскрывать свою личность.</p>
          {!canEditLetter && <p className="letter-privacy-tip">{phase === 'before' ? 'Письмо можно заполнить после открытия регистрации.' : 'Регистрация закрыта. Письмо доступно для просмотра.'}</p>}
          <form className="form wishes-form" onSubmit={submitWishes}>
            <fieldset className="gift-fields">
              <legend>Что я хотел бы получить</legend>
              <div>{giftFields.map(renderWishField)}</div>
            </fieldset>
            {fields.map(renderWishField)}
            <div className="buttons"><button className="button red" disabled={!canEditLetter || pending}>Сохранить письмо</button><AnimatePresence>{saved && <motion.span className="saved" role="status" initial={{ opacity: 0, scale: .88 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }}><Sparkles size={17} /> Письмо сохранено</motion.span>}</AnimatePresence></div>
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
                <time dateTime={settings.delivery}>· {formatDate(settings.delivery, settings.timezone)}</time>{' '}
                · {settings.place}
              </p>
            </div>
          </div>
          <div className="buttons recipient-actions">
            <button className="button red" disabled={pending || phase === 'finished'}
              onClick={() => void action(() => api('/me/readiness', { method: 'PUT', body: { ready: !view.ready } }))}>
              {view.ready ? <><Check size={18} />Снять отметку готовности</> : 'Мой подарок готов'}
            </button>
            <button className="button ghost" onClick={() => go('mail')}><MessageSquare size={17} />В тайную почту</button>
            <CopyGiftNumber number={recipient.giftNumber} label="Скопировать номер получателя" />
          </div>
        </section> : <section className="panel envelope-panel"><h2>Секретный конверт</h2><p>{hasRecipient ? 'Внутри подарочный номер тайного получателя и его анонимная анкета.' : 'Конверт станет доступен после жеребьёвки.'}</p>
          {hasRecipient && <SecretEnvelope openEnvelope={() => action(() => api('/me/envelope', { method: 'POST' }))} />}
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

function SecretEnvelope({ openEnvelope }: { openEnvelope: () => Promise<void> }) {
  const [opening, setOpening] = useState(false);
  const [pending, setPending] = useState(false);

  async function reveal() {
    setPending(true);
    try { await openEnvelope(); } finally { setPending(false); setOpening(false); }
  }

  function open() {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      void reveal();
    } else {
      setOpening(true);
    }
  }

  return <>
    <motion.button className={'envelope ' + (opening ? 'opening' : '')} onClick={open} disabled={opening || pending} aria-label="Открыть секретный конверт" whileHover={opening || pending ? undefined : { scale: 1.02 }}>
      <img className="envelope-photo" src="/assets/decor/envelope.webp" alt="" />
      {opening && <span className="envelope-opening" aria-hidden="true">
        <img className="envelope-flap" src="/assets/decor/envelope.webp" alt="" />
        <span className="envelope-inside" />
        <span className="envelope-slot"><span className="envelope-note" onAnimationEnd={() => void reveal()} /></span>
        <span className="envelope-pocket" />
      </span>}
    </motion.button>
    <p aria-live="polite">{opening || pending ? 'Конверт раскрывается…' : 'Нажмите, чтобы открыть'}</p>
  </>;
}
