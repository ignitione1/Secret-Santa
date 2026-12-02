import { randomUUID } from 'node:crypto';
import { sql } from 'drizzle-orm';
import type { DB } from './db.ts';
import { issueCode } from './auth.ts';
import { event } from './event.ts';
import { fail, normalize } from './validation.ts';

type Person = {
  id: string; name: string; login: string; activated_at: number | null; withdrawn: number;
  assigned: number; opened_at: number | null; ready_at: number | null;
};
export function organizerEmployees(db: DB) {
  return db.all<Person>(sql`SELECT u.id, u.name, u.login, u.activated_at, u.withdrawn,
    (a.id IS NOT NULL) AS assigned, a.opened_at, a.ready_at FROM users u LEFT JOIN assignments a ON a.santa_id = u.id
    WHERE u.role = 'participant' ORDER BY u.name_key, u.login`).map(row => {
    const activated = row.activated_at !== null;
    const withdrawn = !!row.withdrawn;
    const opened = row.opened_at !== null;
    const ready = row.ready_at !== null;
    return {
      id: row.id, name: row.name, login: row.login, activated, withdrawn, assigned: !!row.assigned, opened, ready,
      status: withdrawn ? 'Отказался' : !activated ? 'Приглашён' : ready ? 'Подарок готов'
        : opened ? 'Конверт открыт' : row.assigned ? 'Конверт не открыт' : 'Участвует',
    };
  });
}

export function organizerStatistics(employees: ReturnType<typeof organizerEmployees>) {
  const statistics = { invited: employees.length, active: 0, members: 0, withdrawn: 0, opened: 0, ready: 0 };
  for (const person of employees) {
    if (person.activated) statistics.active++;
    if (person.activated && !person.withdrawn) statistics.members++;
    if (person.withdrawn) statistics.withdrawn++;
    if (person.opened) statistics.opened++;
    if (person.ready) statistics.ready++;
  }
  return statistics;
}

export function announcements(db: DB) {
  return db.all<{ id: string; title: string; body: string }>(sql`SELECT id, title, body FROM announcements ORDER BY created_at DESC, id`)
    .map(row => ({ id: row.id, title: row.title, body: row.body }));
}

function employee(db: DB, id: string) {
  const person = db.get<{ activated: number | null }>(sql`SELECT activated_at AS activated FROM users WHERE id = ${id} AND role = 'participant'`);
  if (!person) return fail(404, 'Сотрудник не найден.');
  return person;
}

function checkCapacity(db: DB, additional: number) {
  if (event(db).drawn_at !== null) return fail(409, 'Состав участников зафиксирован после жеребьёвки.');
  const count = db.get<{ count: number }>(sql`SELECT count(*) AS count FROM users WHERE role = 'participant'`)!.count;
  if (count + additional > 50) return fail(409, 'Можно добавить до 50 сотрудников.');
}

function add(db: DB, name: string, login: string | undefined, now: number) {
  const id = randomUUID();
  const uniqueLogin = login ?? 'pa-' + id.slice(0, 12);
  if (db.get(sql`SELECT 1 FROM users WHERE login = ${uniqueLogin}`)) return fail(409, 'Этот логин уже занят.');
  db.run(sql`INSERT INTO users (id, name, name_key, login, role, created_at)
    VALUES (${id}, ${name}, ${normalize(name)}, ${uniqueLogin}, 'participant', ${now})`);
  return { name, login: uniqueLogin, code: issueCode(db, id, 'invite', now) };
}

export function createEmployee(db: DB, name: string, login: string | undefined, now: number) {
  return db.transaction(() => {
    checkCapacity(db, 1);
    if (!login && db.get(sql`SELECT 1 FROM users WHERE name_key = ${normalize(name)}`)) {
      return fail(409, 'Сотрудник с таким ФИО уже есть. Для тёзки укажите отдельный логин.');
    }
    return add(db, name, login, now);
  });
}

export function validateImport(db: DB, names: string[]) {
  checkCapacity(db, names.length);
  const known = new Set(db.all<{ name_key: string }>(sql`SELECT name_key FROM users`).map(person => person.name_key));
  for (const [index, name] of names.entries()) {
    const key = normalize(name);
    if (known.has(key)) return fail(409, `Строка ${index + 1}. ФИО уже есть в списке сотрудников или повторяется в файле.`);
    known.add(key);
  }
}

export function importEmployees(db: DB, names: string[], now: number) {
  return db.transaction(() => {
    validateImport(db, names);
    return names.map(name => add(db, name, undefined, now));
  });
}

export function editEmployee(db: DB, id: string, data: { name: string; login: string }) {
  db.transaction(() => {
    employee(db, id);
    if (db.get(sql`SELECT 1 FROM users WHERE login = ${data.login} AND id <> ${id}`)) return fail(409, 'Этот логин уже занят.');
    db.run(sql`UPDATE users SET name = ${data.name}, name_key = ${normalize(data.name)}, login = ${data.login} WHERE id = ${id}`);
  });
}

export function updateParticipation(db: DB, id: string, withdrawn: boolean) {
  db.transaction(() => {
    employee(db, id);
    checkCapacity(db, 0);
    db.run(sql`UPDATE users SET withdrawn = ${Number(withdrawn)} WHERE id = ${id}`);
  });
}

export function reissue(db: DB, id: string, kind: 'invite' | 'reset', now: number) {
  return db.transaction(() => {
    const person = employee(db, id);
    if ((person.activated === null) !== (kind === 'invite')) return fail(409, 'Этот код нельзя выдать для текущего статуса аккаунта.');
    const code = issueCode(db, id, kind, now);
    if (kind === 'reset') db.run(sql`DELETE FROM sessions WHERE user_id = ${id}`);
    return { code };
  });
}

export function saveAnnouncement(db: DB, id: string | undefined, data: { title: string; body: string }, now: number) {
  if (!id) {
    db.run(sql`INSERT INTO announcements (id,title,body,created_at,updated_at) VALUES (${randomUUID()},${data.title},${data.body},${now},${now})`);
    return;
  }
  if (!db.run(sql`UPDATE announcements SET title=${data.title},body=${data.body},updated_at=${now} WHERE id=${id}`).changes) {
    return fail(404, 'Объявление не найдено.');
  }
}

export function deleteAnnouncement(db: DB, id: string) {
  if (!db.run(sql`DELETE FROM announcements WHERE id = ${id}`).changes) return fail(404, 'Объявление не найдено.');
}
