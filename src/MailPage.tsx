import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Gift, Send, Sparkles } from 'lucide-react';
import { api, useVisiblePolling } from './api';
import { formatGiftNumber, type Channel, type GiftNumber, type Phase } from './data';
import type { Go } from './pages';
import type { MailMessage, MailPageView, Unread } from './views';

const channels = ['recipient', 'santa'] as const;
function mergeMessages(existing: MailMessage[], incoming: MailMessage[]) {
  const byId = new Map(existing.map(message => [message.id, message]));
  for (const message of incoming) byId.set(message.id, message);
  return [...byId.values()].sort((left, right) => left.id - right.id);
}

export function MailPage({ giftNumber, unread, timezone, phase, go, updateUnread }: {
  giftNumber: GiftNumber; unread: Unread; timezone: string; phase: Phase; go: Go; updateUnread: (counts: Unread) => void;
}) {
  const [channel, setChannel] = useState<Channel>('recipient');
  return <main className="account-page"><div className="frame account-inner mail-page">
    <header className="account-head mail-head">
      <h1>Тайная новогодняя почта</h1>
      <button className="text-button" onClick={() => go('account')}>В кабинет</button>
    </header>
    <div className="panel chat">
      <nav className="tabs" aria-label="Диалоги">{channels.map(item =>
        <button key={item} aria-current={channel === item ? 'true' : undefined} onClick={() => setChannel(item)}>
          {item === 'recipient' ? 'Мой получатель' : 'Мой Тайный Санта'} {unread[item] > 0 && <span className="badge">{unread[item]}</span>}
        </button>
      )}</nav>
      <h2 className="mail-contact">{channel === 'recipient'
        ? <><Gift size={21} aria-hidden="true" />Тайный получатель {formatGiftNumber(giftNumber)}</>
        : <><Sparkles size={21} aria-hidden="true" />Твой Тайный Санта</>}</h2>
      <MailDialog key={channel} channel={channel} timezone={timezone} finished={phase === 'finished'} updateUnread={updateUnread} />
    </div>
    <aside className="account-notices mail-tip" aria-labelledby="mail-tip-title">
      <h2 className="notice-title" id="mail-tip-title">Как сохранить сюрприз</h2>
      <p>Сохраняй интригу! Не раскрывай своё имя и не задавай вопросы, которые могут выдать будущий подарок.</p>
    </aside>
  </div></main>;
}

function MailDialog({ channel, timezone, finished, updateUnread }: {
  channel: Channel; timezone: string; finished: boolean; updateUnread: (counts: Unread) => void;
}) {
  const [items, setItems] = useState<MailMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [hasOlder, setHasOlder] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [text, setText] = useState('');
  const [pollError, setPollError] = useState('');
  const [sendError, setSendError] = useState('');
  const [sending, setSending] = useState(false);
  const cursor = useRef<number | undefined>(undefined);
  const pendingRead = useRef(0);
  const attempt = useRef<{ body: string; requestId: string } | undefined>(undefined);
  const messageList = useRef<HTMLDivElement>(null);
  const lastId = items.at(-1)?.id;
  const path = '/mail/' + channel;

  useVisiblePolling(async signal => {
    try {
      let more = false;
      do {
        const after = cursor.current;
        const next = await api<MailPageView>(path + (after === undefined ? '' : '?after=' + after), { signal });
        if (signal.aborted) return;
        if (after === undefined) setHasOlder(next.more);
        more = after !== undefined && next.more;
        cursor.current = next.items.at(-1)?.id ?? after ?? 0;
        if (next.items.length) setItems(previous => mergeMessages(previous, next.items));
        if (next.items.some(message => message.unread)) pendingRead.current = Math.max(pendingRead.current, cursor.current);
        setLoading(false);
      } while (more && !signal.aborted);
      if (pendingRead.current > 0 && !signal.aborted) {
        const counts = await api<Unread>(path + '/read', { method: 'POST', body: { through: pendingRead.current }, signal });
        if (!signal.aborted) { pendingRead.current = 0; updateUnread(counts); }
      }
      setPollError('');
    } catch (issue) {
      if (!signal.aborted) { setPollError((issue as Error).message); setLoading(false); }
      throw issue;
    }
  }, 5_000);

  useEffect(() => {
    const list = messageList.current;
    if (list) list.scrollTop = list.scrollHeight;
  }, [lastId]);

  async function loadOlder() {
    if (loadingOlder || !items.length) return;
    setLoadingOlder(true);
    setSendError('');
    try {
      const page = await api<MailPageView>(path + '?before=' + items[0].id);
      setHasOlder(page.more);
      setItems(previous => mergeMessages(previous, page.items));
    } catch (issue) {
      setSendError((issue as Error).message);
    } finally {
      setLoadingOlder(false);
    }
  }

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const body = text.trim();
    if (sending || finished || !body) return;
    setSending(true);
    setSendError('');
    try {
      if (attempt.current?.body !== body) attempt.current = { body, requestId: crypto.randomUUID() };
      const item = await api<MailMessage>(path, { method: 'POST', body: attempt.current });
      setItems(previous => mergeMessages(previous, [item]));
      attempt.current = undefined;
      setText('');
    } catch (issue) {
      setSendError((issue as Error).message);
    } finally {
      setSending(false);
    }
  }

  return <>
    {hasOlder && <button className="text-button" type="button" disabled={loadingOlder} onClick={() => void loadOlder()}>Более ранние сообщения</button>}
    <div className="messages" ref={messageList} role="log" aria-label="Сообщения">
      {!items.length && <p className="empty-chat">{loading ? 'Загружаем переписку…' : pollError ? 'Переписка пока недоступна.' : 'Пока сообщений нет.'}</p>}
      {items.map(item => <div key={item.id} className={'message ' + (item.mine ? 'mine' : '')}>
        <p>{item.body}</p><time dateTime={new Date(item.time).toISOString()}>{new Date(item.time).toLocaleString('ru-RU', {
          timeZone: timezone, day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit',
        })}</time>
      </div>)}
    </div>
    {finished ? <p>Мероприятие завершено. Переписка доступна для чтения.</p> :
      <form className="chat-form" onSubmit={event => void send(event)}>
        <label><span className="sr-only">Сообщение</span><textarea rows={1} placeholder="Напишите сообщение…" required
          maxLength={2000} value={text} readOnly={sending} onChange={event => setText(event.target.value)} /></label>
        <button className="button red" disabled={sending || !text.trim()}><Send size={17} />Отправить</button>
      </form>}
    {(pollError || sendError) && <p className="error" role="alert">{sendError || pollError}</p>}
  </>;
}
