import { sql } from 'drizzle-orm';
import type { z } from 'zod';
import type { User } from './auth.ts';
import type { DB } from './db.ts';
import { event, phaseAt } from './event.ts';
import { fail, type wishlistInput } from './validation.ts';

type Channel = 'recipient' | 'santa';
type Wishlist = z.infer<typeof wishlistInput>;
type Assignment = { id: string; recipient_id: string; opened_at: number | null; ready_at: number | null };
export const members = (db: DB) => db.get<{ count: number }>(sql`SELECT count(*) AS count FROM users
  WHERE role = 'participant' AND activated_at IS NOT NULL AND withdrawn = 0`)!.count;
const outgoing = (db: DB, id: string) => db.get<Assignment>(sql`SELECT id, recipient_id, opened_at, ready_at FROM assignments WHERE santa_id = ${id}`);
const incoming = (db: DB, id: string) => db.get<{ id: string }>(sql`SELECT id FROM assignments WHERE recipient_id = ${id}`);

function wishes(db: DB, id: string) {
  const record = db.get<Wishlist>(sql`SELECT wants, wants_second AS wantsSecond, wants_third AS wantsThird,
    interests, colors, size, avoid, extra FROM wishlists WHERE user_id = ${id}`);
  return record ? { ...record } : undefined;
}

function giftNumber(db: DB, id: string) {
  return db.get<{ number: string }>(sql`SELECT number FROM gift_numbers WHERE user_id = ${id}`)?.number;
}

export function recipientCard(db: DB, assignment: Assignment) {
  return { giftNumber: giftNumber(db, assignment.recipient_id)!, wishes: wishes(db, assignment.recipient_id) ?? {} };
}

export function participant(db: DB, user: User, drawn: boolean) {
  const row = outgoing(db, user.id);
  const ready = row?.ready_at != null;
  const withdrawn = !!user.withdrawn;
  return {
    firstName: user.name.split(' ')[0],
    wishes: wishes(db, user.id),
    ready, withdrawn, drawn,
    status: withdrawn ? 'Отказался' : ready ? 'Подарок готов' : row?.opened_at != null ? 'Конверт открыт' : row ? 'Конверт не открыт' : 'Участвует',
    hasRecipient: !!row,
    ownGiftNumber: giftNumber(db, user.id),
    ...(row?.opened_at != null ? { recipient: recipientCard(db, row) } : {}),
    unread: row?.opened_at != null ? counts(db, user.id) : { recipient: 0, santa: 0 },
  };
}

export function saveWishlist(db: DB, user: User, data: Wishlist, now: number) {
  db.transaction(() => {
    if (phaseAt(event(db), now) !== 'registration') return fail(409, 'Письмо зафиксировано после закрытия регистрации.');
    db.run(sql`INSERT INTO wishlists (user_id, wants, wants_second, wants_third, interests, colors, size, avoid, extra, updated_at)
      VALUES (${user.id}, ${data.wants}, ${data.wantsSecond}, ${data.wantsThird}, ${data.interests}, ${data.colors}, ${data.size}, ${data.avoid}, ${data.extra}, ${now})
      ON CONFLICT (user_id) DO UPDATE SET wants=excluded.wants, wants_second=excluded.wants_second, wants_third=excluded.wants_third,
      interests=excluded.interests, colors=excluded.colors, size=excluded.size, avoid=excluded.avoid, extra=excluded.extra, updated_at=excluded.updated_at`);
  });
}

export function changeParticipation(db: DB, user: User, withdrawn: boolean, now: number) {
  db.transaction(() => {
    if (phaseAt(event(db), now) !== 'registration') return fail(409, 'Изменить участие можно только во время регистрации.');
    db.run(sql`UPDATE users SET withdrawn = ${Number(withdrawn)} WHERE id = ${user.id}`);
  });
}

export function openEnvelope(db: DB, user: User, now: number) {
  return db.transaction(() => {
    const row = outgoing(db, user.id);
    if (!row) return fail(409, 'Конверт станет доступен после жеребьёвки.');
    if (row.opened_at === null) db.run(sql`UPDATE assignments SET opened_at = ${now} WHERE id = ${row.id}`);
    return recipientCard(db, row);
  });
}

export function changeReadiness(db: DB, user: User, ready: boolean, now: number) {
  db.transaction(() => {
    if (phaseAt(event(db), now) === 'finished') return fail(409, 'Мероприятие завершено.');
    const row = outgoing(db, user.id);
    if (row?.opened_at == null) return fail(409, 'Сначала откройте конверт.');
    db.run(sql`UPDATE assignments SET ready_at = ${ready ? row.ready_at ?? now : null} WHERE id = ${row.id}`);
  });
}

function thread(db: DB, id: string, channel: Channel) {
  const own = outgoing(db, id);
  if (own?.opened_at == null) return fail(403, 'Сначала откройте свой конверт.');
  if (channel === 'recipient') return { id: own.id, sender: 'santa' };
  const other = incoming(db, id);
  if (!other) return fail(403, 'Диалог недоступен.');
  return { id: other.id, sender: 'recipient' };
}

function counts(db: DB, id: string) {
  const unread = (channel: Channel) => {
    const dialog = thread(db, id, channel);
    return db.get<{ count: number }>(sql`SELECT count(*) AS count FROM messages
      WHERE assignment_id = ${dialog.id} AND sender <> ${dialog.sender} AND read_at IS NULL`)!.count;
  };
  return { recipient: unread('recipient'), santa: unread('santa') };
}

type Message = { id: number; sender: string; body: string; sent_at: number; read_at: number | null };
const messageColumns = sql.raw('id, sender, body, sent_at, read_at');
const messageView = (row: Message, sender: string) => ({
  id: row.id, body: row.body, time: row.sent_at, mine: row.sender === sender,
  unread: row.sender !== sender && row.read_at === null,
});
const pageSize = 100;

export function mail(db: DB, user: User, channel: Channel, after?: number, before?: number) {
  const dialog = thread(db, user.id, channel);
  const cursor = after !== undefined ? sql`AND id > ${after}` : before !== undefined ? sql`AND id < ${before}` : sql.empty();
  const order = after !== undefined ? sql`ASC` : sql`DESC`;
  const data = db.all<Message>(sql`SELECT ${messageColumns} FROM messages WHERE assignment_id = ${dialog.id} ${cursor}
    ORDER BY id ${order} LIMIT ${pageSize + 1}`);
  const more = data.length > pageSize;
  const page = data.slice(0, pageSize);
  if (after === undefined) page.reverse();
  return { items: page.map(row => messageView(row, dialog.sender)), more };
}

export function sendMessage(db: DB, user: User, channel: Channel, body: string, requestId: string, now: number) {
  return db.transaction(() => {
    if (phaseAt(event(db), now) === 'finished') return fail(409, 'Мероприятие завершено. Переписка доступна для чтения.');
    const dialog = thread(db, user.id, channel);
    db.run(sql`INSERT INTO messages (assignment_id, sender, request_id, body, sent_at)
      VALUES (${dialog.id}, ${dialog.sender}, ${requestId}, ${body}, ${now}) ON CONFLICT (assignment_id, sender, request_id) DO NOTHING`);
    const item = db.get<Message>(sql`SELECT ${messageColumns} FROM messages
      WHERE assignment_id = ${dialog.id} AND sender = ${dialog.sender} AND request_id = ${requestId}`)!;
    if (item.body !== body) return fail(409, 'Этот идентификатор отправки уже использован.');
    return messageView(item, dialog.sender);
  });
}

export function markRead(db: DB, user: User, channel: Channel, through: number, now: number) {
  const dialog = thread(db, user.id, channel);
  db.run(sql`UPDATE messages SET read_at = ${now} WHERE assignment_id = ${dialog.id}
    AND sender <> ${dialog.sender} AND id <= ${through} AND read_at IS NULL`);
  return counts(db, user.id);
}
