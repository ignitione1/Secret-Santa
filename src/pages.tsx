import { useEffect, useId, useState, type FormEvent } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowDown, CalendarDays, Check, Copy, Eye, EyeOff, Gift, LockKeyhole, Mail, MessageSquare, PenLine, Sparkles, Tag, Users } from 'lucide-react';
import { api } from './api';
import { date, emptyWishes, fields, formatDate, formatGiftNumber, giftFields, giftHandoverSteps, money, phaseNames, pluralForm, type Announcement, type GiftNumber, type Phase, type Settings } from './data';
import type { ParticipantView } from './views';

export type Go = (page: string) => void;

const firstGiftError = 'Укажите первый вариант подарка.';
const countdownForms = [
  ['день', 'дня', 'дней'],
  ['час', 'часа', 'часов'],
  ['минута', 'минуты', 'минут'],
  ['секунда', 'секунды', 'секунд'],
] as const;

export function Countdown({ until, now }: { until: string; now: number }) {
  const seconds = Math.max(0, Math.floor((+date(until) - now) / 1000));
  const values = [Math.floor(seconds / 86400), Math.floor(seconds / 3600) % 24, Math.floor(seconds / 60) % 60, seconds % 60];
  return <div className="countdown" role="timer">{countdownForms.map((forms, index) =>
    <div key={forms[0]}><strong>{String(values[index]).padStart(2, '0')}</strong><span>{pluralForm(values[index], forms)}</span></div>)}</div>;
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
        <p className="hero-copy">Приготовьте подарок для коллеги и найдите свой под ёлкой. Кто кому дарит, останется сюрпризом.</p>
        <div className="buttons hero-buttons">
          {phase === 'registration' && <button className="button red" onClick={() => go('activate')}><Gift size={18} />Принять приглашение</button>}
          <button className="button ghost" onClick={() => go('login')}><LockKeyhole size={17} />Войти</button>
        </div>
      </div>
      <a className="scroll-cue" href="#details"><ArrowDown size={17} /> Об игре</a>
    </section>
    <section id="details" className="frame home-detail">
      <div className="feature-grid">
        <article className="feature"><Gift /><div><span>Бюджет</span><strong>{money(settings)}</strong></div></article>
        <article className="feature"><Users /><div><span>Участники</span><strong>{members} {pluralForm(members, ['коллега', 'коллеги', 'коллег'])}</strong></div></article>
        <article className="feature"><CalendarDays /><div><span>Вручение</span><strong>{formatDate(settings.delivery, settings.timezone)}</strong></div></article>
      </div>
      <div className="detail-grid">
        <article className="panel"><h2>{phase === 'delivery' ? 'Подарки вручаем сегодня' : phase === 'finished' ? 'Спасибо за участие!' : target.label}</h2>
          {phase === 'delivery' ? <p>{settings.place}</p> : phase === 'finished' ? null : +date(target.value) > now ? <Countdown until={target.value} now={now} /> : <p>Ждём объявления организатора.</p>}</article>
        <article className="panel"><h2>Как играть</h2><p>{settings.rules}</p><GiftHandoverSteps /></article>
      </div>
    </section>
  </>;
}

function PasswordField({ value, onChange, newPassword = false, confirmation = false }: {
  value: string; onChange: (value: string) => void; newPassword?: boolean; confirmation?: boolean;
}) {
  const id = useId();
  const [visible, setVisible] = useState(false);
  const label = confirmation ? 'Подтвердите пароль' : 'Пароль';
  const action = (visible ? 'Скрыть ' : 'Показать ') + (confirmation ? 'подтверждение пароля' : 'пароль');
  const Icon = visible ? EyeOff : Eye;
  const showHint = newPassword && !confirmation;

  return <div className="password-field">
    <label htmlFor={id}>{label}</label>
    <div className="password-control">
      <input id={id} required minLength={6} maxLength={128} type={visible ? 'text' : 'password'}
        autoComplete={newPassword ? 'new-password' : 'current-password'} autoCapitalize="none" spellCheck={false}
        aria-describedby={showHint ? id + '-hint' : undefined}
        value={value} onChange={event => onChange(event.target.value)} />
      <button className="icon-button password-toggle" type="button" aria-label={action} aria-controls={id} title={action}
        onClick={() => setVisible(previous => !previous)}>
        <Icon size={19} aria-hidden="true" />
      </button>
    </div>
    {showHint && <small id={id + '-hint'}>Минимум 6 символов.</small>}
  </div>;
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
  const heading = mode === 'login' ? 'Вход в личный кабинет' : mode === 'reset' ? 'Новый пароль' : 'Приглашение в игру';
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
    <p>{mode === 'login' ? 'Введите имя, фамилию и пароль. Если у вас есть логин, можно использовать его.' :
      mode === 'reset' ? 'Введите код от организатора и придумайте новый пароль.' :
        name ? 'Придумайте пароль. Он пригодится при следующем входе.' : 'Введите код из приглашения и нажмите «Проверить код».'}</p>
    <form className="form" onSubmit={event => void submit(event)}>
      {mode === 'login' ? <label>Имя и фамилия или логин<input required maxLength={100} autoComplete="username" value={login} onChange={event => setLogin(event.target.value)} /></label> :
        <label>{mode === 'reset' ? 'Код для смены пароля' : 'Код из приглашения'}<input required maxLength={38}
          placeholder="Например, 7K9M2J" autoCapitalize="characters" spellCheck={false}
          value={code} readOnly={!!name} onChange={event => setCode(event.target.value)} /></label>}
      {name && <label>Имя и фамилия<input readOnly value={name} /></label>}
      {(mode === 'login' || confirmPassword) && <PasswordField value={password} onChange={setPassword} newPassword={confirmPassword} />}
      {confirmPassword && <PasswordField value={confirm} onChange={setConfirm} newPassword confirmation />}
      {error && <p className="error" role="alert">{error}</p>}
      <button className="button red" disabled={pending}>{pending ? 'Подождите…' : mode === 'login' ? 'Войти' : mode === 'reset' ? 'Сохранить новый пароль' : name ? 'Сохранить пароль и войти' : 'Проверить код'}</button>
      {name && <button type="button" className="text-button" onClick={() => { setName(''); setPassword(''); setConfirm(''); setError(''); }}>Ввести другой код</button>}
    </form>
    {mode === 'login' ? <div className="auth-note"><p>Забыли пароль? Попросите у организатора новый код.</p><button className="text-button" onClick={() => go('reset')}>Ввести код для смены пароля</button></div> : <button className="text-button" onClick={() => go('login')}>Перейти ко входу</button>}
  </section></main>;
}

function currentStep(phase: Phase, view: ParticipantView) {
  if (view.withdrawn) return phase === 'registration'
    ? 'Если передумали, нажмите «Вернуться к участию» до закрытия регистрации.'
    : 'Вы отказались от участия. Если есть вопросы, обратитесь к организатору.';

  switch (phase) {
    case 'before':
      return 'Дождитесь открытия регистрации. Тогда здесь можно будет написать письмо Санте.';
    case 'registration':
      return view.wishes ? 'Письмо сохранено. До закрытия регистрации его можно изменить.'
        : 'Нажмите «Написать письмо». Достаточно указать один подарок, который вас порадует.';
    case 'closed':
    case 'awaitingDraw':
      return 'Дождитесь жеребьёвки. После неё здесь появится конверт с пожеланиями коллеги.';
    case 'finished':
      return 'Спасибо за участие! Праздник завершился.';
    case 'drawn':
    case 'draw':
    case 'delivery':
      if (!view.hasRecipient) return 'Если у вас есть вопросы об участии, обратитесь к организатору.';
      if (!view.recipient) return 'Нажмите «Открыть конверт». Внутри пожелания коллеги и номер, который нужно написать на упаковке.';
      if (phase === 'delivery') {
        return <>Положите под ёлку подарок с номером <strong className="recipient-number">{formatGiftNumber(view.recipient.giftNumber)}</strong>.
          {' '}{view.ownGiftNumber && <>Свой подарок ищите по номеру <strong>{formatGiftNumber(view.ownGiftNumber)}</strong>.</>}</>;
      }
      if (view.ready) return 'Подарок готов. Возьмите его с собой в день вручения.';
      return <>Выберите подарок по пожеланиям из конверта. На упаковке напишите только номер <strong className="recipient-number">{formatGiftNumber(view.recipient.giftNumber)}</strong>.
        {' '}Когда подарок будет готов, нажмите «Мой подарок готов» во вкладке «Получатель».</>;
  }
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
  const letterAction = canEditLetter ? (view.wishes ? 'Изменить письмо' : 'Написать письмо') : view.wishes ? 'Посмотреть письмо' : undefined;
  const nextAction = hasRecipient ? (recipient ? 'К получателю' : 'Открыть конверт') : letterAction;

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
            <h2>{view.withdrawn ? 'Участие отменено' : hasRecipient ? (recipient ? 'Ваш тайный получатель' : 'Вас ждёт секретный конверт') : 'Письмо Санте'}</h2>
            {view.withdrawn ? (canChangeParticipation && <button className="button red" disabled={pending} onClick={toggleParticipation}>Вернуться к участию</button>) :
              (nextAction && <button className="button red" onClick={() => go(hasRecipient ? 'recipient' : 'letter')}>{hasRecipient ? <Gift size={17} /> : <PenLine size={17} />}{nextAction}</button>)}
          </div>
          <div className="account-calendar">
            <p className="account-budget"><Gift size={17} /><span>Бюджет подарка</span> <strong>{money(settings)}</strong></p>
            <p className="account-date"><CalendarDays size={17} /><span>{phase === 'delivery' ? 'Подарки вручаем сегодня' : phase === 'finished' ? 'Праздник завершён' : target.label}</span></p>
            {phase === 'delivery' || phase === 'finished' ? <p className="account-date-note">{formatDate(settings.delivery, settings.timezone)} · {settings.place}</p>
              : +date(target.value) > now ? <Countdown until={target.value} now={now} /> : <p className="account-date-note">Ждём объявления организатора.</p>}
          </div>
        </section>
        <section className="panel account-current-step" aria-labelledby="account-current-step-title">
          <h2 id="account-current-step-title">Что делать сейчас</h2>
          <p aria-live="polite">{currentStep(phase, view)}</p>
        </section>
        {ownGiftNumber && <section className="own-gift-tag" aria-labelledby="own-gift-title">
          <div className="own-gift-number">
            <h2 id="own-gift-title"><Tag size={17} aria-hidden="true" />Ваш подарочный номер</h2>
            <strong>{formatGiftNumber(ownGiftNumber)}</strong>
            <CopyGiftNumber number={ownGiftNumber} label="Скопировать свой номер" />
          </div>
          <div className="own-gift-instructions">
            <p>По этому номеру вы найдёте свой подарок под ёлкой. Сохраните номер для себя.</p>
          </div>
        </section>}
        <div className="account-secondary">
          {announcements.length > 0 && <section className="account-notices" aria-labelledby="account-notices-title">
            <h2 className="notice-title" id="account-notices-title">Объявления организатора</h2>
            <div className="announcements">{announcements.map(item => <article key={item.id}><h3>{item.title}</h3><p>{item.body}</p></article>)}</div>
          </section>}
          {canChangeParticipation && !view.withdrawn && <button className="text-button participation" disabled={pending} onClick={toggleParticipation}>Отказаться от участия</button>}
        </div>
      </>}
      {section === 'letter' && <section className="paper">
        <div className="paper-content"><h2>Письмо Санте</h2>
          <p className="letter-privacy-tip">Достаточно одного варианта подарка. Остальное можно заполнить по желанию. Оставьте своё имя в секрете.</p>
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
              <p className="recipient-label">Ваш тайный получатель</p>
              <h2 id="recipient-title">Участник {formatGiftNumber(recipient.giftNumber)}</h2>
              <p className="recipient-privacy">Пожелания помогут выбрать подарок. На упаковке напишите номер из этого письма.</p>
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
        </section> : <section className="panel envelope-panel"><h2>Секретный конверт</h2><p>{hasRecipient ? 'Внутри пожелания коллеги и номер для подарка.' : 'Конверт можно будет открыть после жеребьёвки.'}</p>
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
