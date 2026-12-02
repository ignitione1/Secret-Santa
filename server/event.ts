import { randomInt, randomUUID } from 'node:crypto';
import { DateTime, IANAZone } from 'luxon';
import { sql } from 'drizzle-orm';
import { z } from 'zod';
import type { DB } from './db.ts';
import { fail } from './validation.ts';

type Event = {
  title: string; min: number; max: number; start: number; end: number; draw_at: number;
  delivery: number; timezone: string; place: string; rules: string;
  registration_closed_at: number | null; drawn_at: number | null; finished_at: number | null;
};
export const event = (db: DB) => db.get<Event>(sql`SELECT * FROM event_settings WHERE id = 1`)!;

export function phaseAt(settings: Event, now: number) {
  const delivery = DateTime.fromMillis(settings.delivery, { zone: settings.timezone }).startOf('day');
  if (settings.finished_at !== null || now >= delivery.plus({ days: 1 }).toMillis()) return 'finished';
  if (settings.drawn_at !== null) {
    if (now >= delivery.toMillis()) return 'delivery';
    return now < settings.draw_at ? 'drawn' : 'draw';
  }
  if (settings.registration_closed_at !== null || now >= settings.end) return now < settings.draw_at ? 'closed' : 'awaitingDraw';
  return now < settings.start ? 'before' : 'registration';
}

export function publicSettings(settings: Event, local = false) {
  const date = (timestamp: number) => local
    ? DateTime.fromMillis(timestamp, { zone: settings.timezone }).toFormat("yyyy-MM-dd'T'HH:mm")
    : new Date(timestamp).toISOString();
  return {
    title: settings.title, min: settings.min, max: settings.max, start: date(settings.start), end: date(settings.end),
    drawAt: date(settings.draw_at), delivery: date(settings.delivery), timezone: settings.timezone,
    place: settings.place, rules: settings.rules,
  };
}

const localDate = z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/);
export const settingsInput = z.strictObject({
  title: z.string().trim().min(1).max(100),
  min: z.number().int().min(0).max(1_000_000),
  max: z.number().int().min(0).max(1_000_000),
  start: localDate, end: localDate, drawAt: localDate, delivery: localDate,
  timezone: z.string().max(80).refine(IANAZone.isValidZone),
  place: z.string().trim().min(1).max(160), rules: z.string().trim().min(1).max(4000),
});

export function setSettings(db: DB, data: z.infer<typeof settingsInput>, now: number) {
  const dates = [data.start, data.end, data.drawAt, data.delivery].map(value => {
    const time = DateTime.fromISO(value, { zone: data.timezone });
    if (!time.isValid || time.toFormat("yyyy-MM-dd'T'HH:mm") !== value || time.getPossibleOffsets().length !== 1) {
      return fail(400, 'Одна из дат недопустима в выбранном часовом поясе.');
    }
    return time.toMillis();
  });
  const [start, end, drawAt, delivery] = dates;
  if (data.max < data.min || dates.some((value, index) => index > 0 && value <= dates[index - 1])) {
    return fail(400, 'Проверьте бюджет и порядок дат.');
  }
  db.transaction(() => {
    const previous = event(db);
    if ((previous.drawn_at !== null || phaseAt(previous, now) === 'finished')
      && (start !== previous.start || end !== previous.end || drawAt !== previous.draw_at
        || delivery !== previous.delivery || data.timezone !== previous.timezone)) {
      return fail(409, 'После жеребьёвки или завершения даты и часовой пояс зафиксированы.');
    }
    const closedAt = previous.registration_closed_at ?? (now >= previous.end ? previous.end : null);
    db.run(sql`UPDATE event_settings SET title = ${data.title}, min = ${data.min}, max = ${data.max},
      start = ${start}, end = ${end}, draw_at = ${drawAt}, delivery = ${delivery},
      timezone = ${data.timezone}, place = ${data.place}, rules = ${data.rules}, registration_closed_at = ${closedAt} WHERE id = 1`);
  });
}

export function closeRegistration(db: DB, now: number) {
  db.transaction(() => {
    if (phaseAt(event(db), now) !== 'registration') return fail(409, 'Сейчас регистрация не открыта.');
    db.run(sql`UPDATE event_settings SET registration_closed_at = ${now} WHERE id = 1`);
  });
}

export function finishEvent(db: DB, now: number) {
  db.transaction(() => {
    const settings = event(db);
    if (settings.drawn_at === null || phaseAt(settings, now) === 'finished') return fail(409, 'Завершение сейчас недоступно.');
    db.run(sql`UPDATE event_settings SET finished_at = ${now} WHERE id = 1`);
  });
}

function shuffle<T>(values: T[]) {
  for (let index = values.length - 1; index > 0; index--) {
    const swap = randomInt(index + 1);
    [values[index], values[swap]] = [values[swap], values[index]];
  }
  return values;
}

export function draw(db: DB, currentTime: () => number) {
  db.transaction(() => {
    const now = currentTime();
    const settings = event(db);
    const phase = phaseAt(settings, now);
    if (settings.drawn_at !== null) return fail(409, 'Жеребьёвка уже состоялась.');
    if (phase !== 'closed' && phase !== 'awaitingDraw') return fail(409, 'Сначала закройте регистрацию.');
    const ids = shuffle(db.all<{ id: string }>(sql`SELECT id FROM users
      WHERE role = 'participant' AND activated_at IS NOT NULL AND withdrawn = 0`).map(person => person.id));
    if (ids.length < 3) return fail(409, 'Для жеребьёвки нужны как минимум три участника.');
    if (ids.length > 50) return fail(409, 'Допустимо не более 50 участников.');
    const numbers = shuffle(Array.from({ length: 999 }, (_, index) => String(index + 1).padStart(3, '0')));
    ids.forEach((id, index) => db.run(sql`INSERT INTO gift_numbers (user_id, number, assigned_at) VALUES (${id}, ${numbers[index]}, ${now})`));
    ids.forEach((id, index) => db.run(sql`INSERT INTO assignments (id, santa_id, recipient_id)
      VALUES (${randomUUID()}, ${id}, ${ids[(index + 1) % ids.length]})`));
    const pairs = db.all<{ santa_id: string; recipient_id: string }>(sql`SELECT santa_id, recipient_id FROM assignments`);
    const successors = new Map(pairs.map(pair => [pair.santa_id, pair.recipient_id]));
    const visited = new Set<string>();
    let id: string | undefined = ids[0];
    while (id && !visited.has(id)) { visited.add(id); id = successors.get(id); }
    const assigned = db.get<{ count: number }>(sql`SELECT count(*) AS count FROM gift_numbers`)?.count;
    if (pairs.length !== ids.length || assigned !== ids.length || id !== ids[0]
      || visited.size !== ids.length || ids.some(person => !visited.has(person))) {
      throw Error('Draw integrity check failed');
    }
    db.run(sql`UPDATE event_settings SET drawn_at = ${now} WHERE id = 1`);
  });
}
