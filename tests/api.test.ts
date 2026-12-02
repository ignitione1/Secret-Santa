import { createHash, randomUUID } from 'node:crypto';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { sql } from 'drizzle-orm';
import { afterEach, describe, expect, it } from 'vitest';
import { makeApp } from '../server/app.ts';
import { createOrganizer } from '../server/auth.ts';
import { openDatabase } from '../server/db.ts';
import type { Config } from '../server/config.ts';

const origin = 'https://santa.test';
const password = 'Парол1';
const shortCode = /^[0-9A-HJKMNP-TV-Z]{6}$/;
const initialClock = Date.parse('2026-12-03T05:30:00Z');
const names = [
  'Анна Тестова', 'Борис Тестов', 'Вера Тестова', 'Глеб Тестов', 'Дина Тестова',
  'Егор Тестов', 'Жанна Тестова', 'Зоя Тестова', 'Иван Тестов', 'Кира Тестова',
];
type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
type Issued = { name: string; login: string; code: string };
const cleanup: Array<() => Promise<void>> = [];
afterEach(async () => { for (const close of cleanup.splice(0).reverse()) await close(); });

async function fixture() {
  const dataDir = await mkdtemp(join(tmpdir(), 'santa-test-'));
  const config: Config = { origin, secure: true, dataDir, backupDir: join(dataDir, 'backups'), port: 3000 };
  let time = initialClock;
  const db = openDatabase(dataDir);
  try { await createOrganizer(db, 'Организатор Тестовый', 'coordinator', password); }
  finally { db.sqlite.close(); }
  let app = await makeApp(config, () => time);
  cleanup.push(async () => { await app.close(); await rm(dataDir, { recursive: true, force: true }); });
  const call = (method: Method, url: string, session?: string, payload?: object, source = origin, ip = '127.0.0.1') =>
    app.inject({ method, url: '/api' + url, payload, headers: { origin: source, ...(session ? { cookie: session } : {}) }, remoteAddress: ip });
  async function login(identifier: string, secret = password) {
    const response = await call('POST', '/auth/login', undefined, { login: identifier, password: secret });
    expect(response.statusCode).toBe(200);
    return getCookie(response.headers['set-cookie']);
  }
  const admin = await login('coordinator');
  return {
    dataDir, config, call, login, admin,
    setTime(value: string) { time = Date.parse(value); },
    async restart() { await app.close(); app = await makeApp(config, () => time); },
  };
}

function getCookie(value: string | string[] | undefined) {
  const header = Array.isArray(value) ? value[0] : value;
  expect(header).toMatch(/__Host-santa=.+;.*HttpOnly; Secure; SameSite=Lax/);
  return header!.split(';')[0];
}

describe('REST API и постоянная SQLite', () => {
  it('обновляет обращение к Санте в правилах уже существующей базы', async () => {
    const f = await fixture();
    const defaults = await f.call('GET', '/state');
    expect(defaults.json().settings.rules).toBe('Вы готовите подарок для коллеги, а кто-то готовит подарок для вас. Имена остаются в секрете даже после праздника.');
    const db = openDatabase(f.dataDir);
    try {
      db.transaction(() => {
        db.run(sql`DELETE FROM migrations WHERE name = '002_santa_wording.sql'`);
        db.run(sql`UPDATE event_settings SET rules = 'Письмо Деду Морозу можно заполнить до закрытия регистрации.' WHERE id = 1`);
      });
    } finally { db.sqlite.close(); }

    await f.restart();
    const response = await f.call('GET', '/state');
    expect(response.json().settings.rules).toBe('Письмо Санте можно заполнить до закрытия регистрации.');
  });

  it('проводит полное мероприятие с 10 участниками и сохраняет двойную анонимность', async () => {
    const f = await fixture();
    const { call } = f;
    let { admin } = f;
    expect((await call('GET', '/health')).json()).toEqual({ status: 'ok' });
    expect((await call('GET', '/admin')).statusCode).toBe(401);
    expect((await call('POST', '/admin/close-registration', admin, undefined, 'https://other.test')).statusCode).toBe(403);
    expect((await call('GET', '/admin', admin, undefined, 'https://other.test')).headers['access-control-allow-origin']).toBeUndefined();
    expect((await call('POST', '/admin/employees/import/preview', admin, { names: [names[0], names[0]!] })).statusCode).toBe(409);
    expect((await call('POST', '/admin/employees/import/preview', admin, { names })).json()).toEqual({ names });
    expect((await call('GET', '/admin', admin)).json().employees).toHaveLength(0);
    const bulk = await call('POST', '/admin/employees/import', admin, { names });
    expect(bulk.statusCode).toBe(201);
    expect(bulk.headers['cache-control']).toBe('no-store');
    const issued = bulk.json<{ invitations: Issued[] }>().invitations;
    expect(new Set(issued.map(item => item.code)).size).toBe(10);
    expect(issued.every(item => shortCode.test(item.code))).toBe(true);
    const roster = (await call('GET', '/admin', admin)).json<{ employees: Array<{id: string; login: string}> }>().employees;
    const ids = issued.map(item => roster.find(employee => employee.login === item.login)!.id);
    expect((await call('GET', '/admin', admin)).body).not.toContain(issued[0].code);
    const rotated = (await call('POST', '/admin/employees/' + ids[9] + '/invitation', admin)).json<{ code: string }>();
    expect((await call('POST', '/auth/invitation', undefined, { code: issued[9].code })).statusCode).toBe(400);
    expect(shortCode.test(rotated.code)).toBe(true);
    const legacy = 'PA-00112233445566778899AABBCCDDEEFF';
    const grouped = '7K9M-2JWX-4T6Q';
    const inviteDb = openDatabase(f.dataDir);
    try {
      const digest = (code: string) => createHash('sha256').update(code).digest('hex');
      expect(inviteDb.get(sql`SELECT 1 FROM invitations WHERE code_hash = ${digest(issued[0].code)}`)).toBeUndefined();
      expect(inviteDb.run(sql`UPDATE invitations SET code_hash = ${digest(legacy)} WHERE code_hash = ${inviteDb.hashInvitationCode(rotated.code)}`).changes).toBe(1);
      expect(inviteDb.run(sql`UPDATE invitations SET code_hash = ${digest(grouped)} WHERE code_hash = ${inviteDb.hashInvitationCode(issued[8].code)}`).changes).toBe(1);
    } finally { inviteDb.sqlite.close(); }
    issued[8].code = grouped.replaceAll('-', '').toLowerCase();
    issued[9].code = legacy.toLowerCase();
    await f.restart();
    const typed = issued[0].code.toLowerCase();
    expect((await call('POST', '/auth/invitation', undefined, { code: typed })).json()).toEqual({ name: names[0] });
    expect((await call('POST', '/auth/activate', undefined, { code: issued[0].code, password: 'Аb123' })).statusCode).toBe(400);
    const [activationA, activationB] = await Promise.all([
      call('POST', '/auth/activate', undefined, { code: typed, password }, origin, '127.0.0.2'),
      call('POST', '/auth/activate', undefined, { code: issued[0].code, password }, origin, '127.0.0.3'),
    ]);
    expect([activationA.statusCode, activationB.statusCode].sort()).toEqual([200, 400]);
    const sessions = [getCookie((activationA.statusCode === 200 ? activationA : activationB).headers['set-cookie'])];
    for (const item of issued.slice(1)) {
      const activated = await call('POST', '/auth/activate', undefined, { code: item.code, password });
      expect(activated.statusCode).toBe(200);
      sessions.push(getCookie(activated.headers['set-cookie']));
    }
    expect((await call('POST', '/auth/activate', undefined, { code: issued[0].code, password }, origin, '127.0.0.3')).statusCode).toBe(400);
    expect((await call('GET', '/admin', sessions[0])).statusCode).toBe(403);
    expect((await call('POST', '/admin/draw', sessions[0])).statusCode).toBe(403);
    expect((await call('POST', '/me/envelope', sessions[0])).statusCode).toBe(409);
    expect((await call('GET', '/mail/recipient', sessions[0])).statusCode).toBe(403);
    expect((await call('GET', '/state', sessions[0])).json().account).not.toHaveProperty('ownGiftNumber');
    expect((await call('PUT', '/me/wishlist', sessions[0], { wants: '   ' })).statusCode).toBe(400);
    expect((await call('PUT', '/me/wishlist', sessions[0], { wants: 'Книга', userId: ids[1] })).statusCode).toBe(400);
    for (const [index, session] of sessions.entries()) {
      expect((await call('PUT', '/me/wishlist', session, { wants: 'Подарок ' + index, wantsSecond: 'Чай', colors: 'Зелёный' })).statusCode).toBe(204);
    }

    const second = await f.login(names[0]);
    const reset = (await call('POST', '/admin/employees/' + ids[0] + '/reset', admin)).json<{ code: string }>();
    expect(shortCode.test(reset.code)).toBe(true);
    for (const revoked of [sessions[0], second]) expect((await call('GET', '/state', revoked)).json().role).toBeNull();
    expect((await call('POST', '/auth/login', undefined, { login: issued[0].login, password })).statusCode).toBe(401);
    const newPassword = 'B7ЯxБ2';
    const resetResponse = await call('POST', '/auth/reset', undefined, { code: reset.code, password: newPassword });
    expect(resetResponse.statusCode).toBe(200);
    expect((await call('POST', '/auth/reset', undefined, { code: reset.code, password })).statusCode).toBe(400);
    const logoutSession = getCookie(resetResponse.headers['set-cookie']);
    expect((await call('POST', '/auth/logout', logoutSession)).statusCode).toBe(204);
    expect((await call('GET', '/state', logoutSession)).json().role).toBeNull();
    sessions[0] = await f.login(issued[0].login, newPassword);
    expect((await call('POST', '/admin/announcements', admin, { title: 'Праздник', body: 'Увидимся у ёлки.' })).statusCode).toBe(204);
    expect((await call('GET', '/state', sessions[0])).json().announcements[0].title).toBe('Праздник');
    expect((await call('POST', '/admin/draw', admin)).statusCode).toBe(409);
    expect((await call('POST', '/admin/close-registration', admin)).statusCode).toBe(204);
    expect((await call('PUT', '/me/wishlist', sessions[0], { wants: 'Позднее письмо' })).statusCode).toBe(409);
    expect((await call('POST', '/auth/activate', undefined, { code: issued[0].code, password }, origin, '127.0.0.3')).statusCode).toBe(409);
    const competing = await Promise.all([call('POST', '/admin/draw', admin), call('POST', '/admin/draw', admin)]);
    expect(competing.map(item => item.statusCode).sort()).toEqual([200, 409]);
    expect(competing.find(item => item.statusCode === 200)?.json()).toEqual({ backupCreated: true });
    const backups = await readdir(f.config.backupDir);
    expect(backups.filter(name => name.endsWith('.sqlite'))).toHaveLength(1);
    const copied = new DatabaseSync(join(f.config.backupDir, backups[0]), { readOnly: true });
    try { expect(copied.prepare('SELECT count(*) AS count FROM assignments').get()?.count).toBe(10); }
    finally { copied.close(); }

    const db = openDatabase(f.dataDir);
    let pairs: Map<string, string>;
    let gifts: Map<string, string>;
    try {
      expect(db.sqlite.prepare('PRAGMA journal_mode').get()?.journal_mode).toBe('wal');
      expect(db.sqlite.prepare('PRAGMA foreign_keys').get()?.foreign_keys).toBe(1);
      expect(db.sqlite.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
      expect(db.sqlite.prepare('SELECT password_hash FROM users WHERE id = ?').get(ids[0])?.password_hash).toMatch(/^\$argon2id\$/);
      expect(db.sqlite.prepare('SELECT 1 FROM invitations WHERE code_hash = ?').get(issued[0].code)).toBeUndefined();
      pairs = new Map(db.all<{santa_id: string; recipient_id: string}>(sql`SELECT santa_id, recipient_id FROM assignments`).map(row => [row.santa_id, row.recipient_id]));
      gifts = new Map(db.all<{user_id: string; number: string}>(sql`SELECT user_id, number FROM gift_numbers`).map(row => [row.user_id, row.number]));
      expect(pairs.size).toBe(10);
      expect(new Set(pairs.values()).size).toBe(10);
      expect([...pairs].every(([giver, receiver]) => giver !== receiver && pairs.get(receiver) !== giver)).toBe(true);
      expect(new Set(gifts.values()).size).toBe(10);
      expect([...gifts.values()].every(number => /^\d{3}$/.test(number))).toBe(true);
      expect(() => db.sqlite.exec('DELETE FROM assignments')).toThrow();
      expect(() => db.sqlite.exec('UPDATE gift_numbers SET number = number')).toThrow();
    } finally { db.sqlite.close(); }
    const recipientIndex = ids.indexOf(pairs.get(ids[0])!);
    const santaIndex = ids.indexOf([...pairs].find(([, recipient]) => recipient === ids[0])![0]);
    expect((await call('GET', '/state', sessions[0])).json().account).toMatchObject({ ownGiftNumber: gifts.get(ids[0]), hasRecipient: true });
    expect((await call('GET', '/state', sessions[0])).json().account).not.toHaveProperty('recipient');
    expect((await call('GET', '/mail/santa', sessions[0])).statusCode).toBe(403);
    const card = await call('POST', '/me/envelope', sessions[0], { userId: ids[1] });
    expect(card.statusCode).toBe(200);
    expect(Object.keys(card.json()).sort()).toEqual(['giftNumber', 'wishes']);
    expect(card.json()).toMatchObject({ giftNumber: gifts.get(ids[recipientIndex]), wishes: { wants: 'Подарок ' + recipientIndex } });
    expect(card.body).not.toContain(names[recipientIndex]);
    expect(card.body).not.toContain(ids[recipientIndex]);
    expect((await call('POST', '/me/envelope', sessions[0])).json()).toEqual(card.json());
    await call('POST', '/me/envelope', sessions[recipientIndex]);
    await call('POST', '/me/envelope', sessions[santaIndex]);

    const message = { body: 'Уточню про цвет 🎁', requestId: randomUUID() };
    const sent = (await call('POST', '/mail/recipient', sessions[0], message)).json();
    expect((await call('POST', '/mail/recipient', sessions[0], message)).json()).toEqual(sent);
    expect((await call('POST', '/mail/recipient', sessions[0], { ...message, body: 'Другой текст' })).statusCode).toBe(409);
    expect((await call('GET', '/mail/recipient?after=' + sent.id, sessions[0])).json()).toEqual({ items: [], more: false });
    expect((await call('GET', '/mail/recipient?userId=' + ids[recipientIndex], sessions[0])).statusCode).toBe(400);
    expect((await call('GET', '/mail/' + ids[recipientIndex], sessions[0])).statusCode).toBe(400);
    expect((await call('GET', '/mail/recipient', admin)).statusCode).toBe(403);
    const received = await call('GET', '/mail/santa', sessions[recipientIndex]);
    expect(received.json().items).toEqual([{ ...sent, mine: false, unread: true }]);
    expect(received.body).not.toContain(ids[0]);
    expect(received.body).not.toContain(names[0]);
    expect((await call('GET', '/state', sessions[recipientIndex])).json().account.unread.santa).toBe(1);
    expect((await call('POST', '/mail/santa/read', sessions[recipientIndex], { through: sent.id })).json().santa).toBe(0);
    expect((await call('POST', '/mail/santa', sessions[0], { body: 'Спасибо!', requestId: randomUUID() })).statusCode).toBe(200);
    expect((await call('GET', '/mail/recipient', sessions[santaIndex])).json().items[0].body).toBe('Спасибо!');

    expect((await call('PUT', '/me/readiness', sessions[0], { ready: true })).statusCode).toBe(204);
    expect((await call('GET', '/admin', admin)).json().employees.find((person: { id: string }) => person.id === ids[0])).toMatchObject({ opened: true, ready: true });
    expect((await call('PUT', '/admin/employees/' + ids[0] + '/participation', admin, { withdrawn: true })).statusCode).toBe(409);
    expect((await call('POST', '/admin/employees', admin, { name: 'Одиннадцатый Тестовый' })).statusCode).toBe(409);
    const adminView = await call('GET', '/admin', admin);
    expect(adminView.json().statistics).toMatchObject({ invited: 10, active: 10, members: 10, opened: 3, ready: 1 });
    expect(adminView.body).not.toMatch(/giftNumber|recipient_id|password_hash|code_hash|Подарок 0|Уточню про цвет/);
    await f.restart();
    const restored = await call('GET', '/state', sessions[0]);
    expect(restored.headers['cache-control']).toBe('no-store');
    expect(restored.json()).toMatchObject({ phase: 'drawn', role: 'participant', account: { ownGiftNumber: gifts.get(ids[0]), recipient: card.json(), ready: true } });
    f.setTime('2026-12-20T05:30:00Z');
    expect((await call('GET', '/state', sessions[0])).json()).toMatchObject({ phase: 'draw', role: null });
    admin = await f.login('coordinator');
    sessions[0] = await f.login(issued[0].login, newPassword);
    expect((await call('POST', '/admin/draw', admin)).statusCode).toBe(409);
    expect((await call('POST', '/admin/finish', admin)).statusCode).toBe(204);
    expect((await call('GET', '/state', sessions[0])).json()).toMatchObject({ phase: 'finished', account: { recipient: card.json() } });
    expect((await call('GET', '/mail/recipient', sessions[0])).json().items).toHaveLength(1);
    expect((await call('POST', '/mail/recipient', sessions[0], { body: 'Поздно', requestId: randomUUID() })).statusCode).toBe(409);
    expect((await call('PUT', '/me/readiness', sessions[0], { ready: false })).statusCode).toBe(409);
  }, 30_000);

  it('откатывает номера и пары при сбое внутри жеребьёвки', async () => {
    const { dataDir, call, admin } = await fixture();
    const batch = await call('POST', '/admin/employees/import', admin, { names: names.slice(0, 3) });
    for (const user of batch.json<{ invitations: Issued[] }>().invitations) {
      expect((await call('POST', '/auth/activate', undefined, { code: user.code, password })).statusCode).toBe(200);
    }
    expect((await call('POST', '/admin/close-registration', admin)).statusCode).toBe(204);
    const db = openDatabase(dataDir);
    try {
      db.sqlite.exec(`CREATE TRIGGER test_fail BEFORE INSERT ON assignments BEGIN SELECT RAISE(ABORT, 'fixture failure'); END`);
      expect((await call('POST', '/admin/draw', admin)).json()).toEqual({ error: 'Сервис временно недоступен.' });
      expect(db.sqlite.prepare('SELECT count(*) AS count FROM gift_numbers').get()?.count).toBe(0);
      expect(db.sqlite.prepare('SELECT count(*) AS count FROM assignments').get()?.count).toBe(0);
      expect(db.sqlite.prepare('SELECT drawn_at FROM event_settings').get()?.drawn_at).toBeNull();
      db.sqlite.exec('DROP TRIGGER test_fail');
      expect((await call('POST', '/admin/draw', admin)).statusCode).toBe(200);
    } finally { db.sqlite.close(); }
  }, 20_000);

  it('применяет серверное время, лимиты запросов и правила закрытой регистрации', async () => {
    const { admin, call, login, setTime } = await fixture();
    setTime('2026-11-30T16:59:59Z');
    expect((await call('GET', '/state')).json().phase).toBe('before');
    setTime('2026-11-30T17:00:00Z');
    expect((await call('GET', '/state')).json().phase).toBe('registration');
    const created = (await call('POST', '/admin/employees', admin, { name: names[0] })).json<Issued>();
    expect((await call('POST', '/admin/employees', admin, { name: names[0] })).statusCode).toBe(409);
    setTime('2026-12-14T13:00:00Z');
    expect((await call('GET', '/state')).json().phase).toBe('closed');
    expect((await call('POST', '/auth/activate', undefined, { code: created.code, password })).statusCode).toBe(409);
    expect((await call('POST', '/admin/draw', await login('coordinator'))).statusCode).toBe(409);
    setTime('2026-12-15T05:00:00Z');
    expect((await call('GET', '/state')).json().phase).toBe('awaitingDraw');
    setTime('2026-12-26T17:00:00Z');
    expect((await call('GET', '/state')).json().phase).toBe('finished');
    for (let attempt = 0; attempt < 10; attempt++) {
      expect((await call('POST', '/auth/login', undefined, { login: 'unknown', password }, origin, '127.0.0.5')).statusCode).toBe(401);
    }
    const limited = await call('POST', '/auth/login', undefined, { login: 'unknown', password }, origin, '127.0.0.5');
    expect(limited.statusCode).toBe(429);
    expect(limited.headers['cache-control']).toBe('no-store');
  }, 20_000);
});
