import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { hash, verify } from '@node-rs/argon2';
import { sql } from 'drizzle-orm';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { Config } from './config.ts';
import type { DB } from './db.ts';
import { fail, invitationAlphabet, invitationLength, normalize } from './validation.ts';
import { event, phaseAt } from './event.ts';

type Role = 'participant' | 'organizer';
export type User = {
  id: string;
  name: string;
  login: string;
  role: Role;
  withdrawn: number;
  password_hash: string | null;
};
type CodeKind = 'invite' | 'reset';
type CodeUser = User & { code_kind: CodeKind };
const sessionLifetime = 7 * 24 * 60 * 60 * 1000;
const resetLifetime = 30 * 60 * 1000;
const passwordOptions = { memoryCost: 19456, timeCost: 2, parallelism: 1 };
export const hashPassword = (password: string) => hash(password, passwordOptions);
const digest = (token: string) => createHash('sha256').update(token).digest('hex');
const invitationDigest = (db: DB, code: string) => code.length === invitationLength ? db.hashInvitationCode(code) : digest(code);
const personColumns = sql.raw('u.id, u.name, u.login, u.role, u.withdrawn, u.password_hash');

export function issueCode(db: DB, id: string, kind: CodeKind, now: number) {
  let code: string;
  let codeHash: string;
  do {
    // The 32-symbol alphabet uses five unbiased bits per character.
    code = Array.from(randomBytes(invitationLength), byte => invitationAlphabet[byte & 31]).join('');
    codeHash = invitationDigest(db, code);
  } while (db.get(sql`SELECT 1 FROM invitations WHERE code_hash = ${codeHash}`));
  db.run(sql`UPDATE invitations SET revoked_at = ${now} WHERE user_id = ${id} AND kind = ${kind}
    AND revoked_at IS NULL AND used_at IS NULL`);
  db.run(sql`INSERT INTO invitations (code_hash, user_id, kind, created_at, expires_at)
    VALUES (${codeHash}, ${id}, ${kind}, ${now}, ${kind === 'reset' ? now + resetLifetime : null})`);
  return code;
}

function codeUser(db: DB, code: string, kind: CodeKind, now: number): CodeUser {
  if (kind === 'invite' && phaseAt(event(db), now) !== 'registration') {
    return fail(409, 'Регистрация сейчас закрыта.');
  }
  const user = db.get<CodeUser>(sql`SELECT ${personColumns}, i.kind AS code_kind FROM invitations i JOIN users u ON u.id = i.user_id
    WHERE i.code_hash = ${invitationDigest(db, code)} AND i.kind = ${kind} AND i.revoked_at IS NULL AND i.used_at IS NULL
    AND (i.expires_at IS NULL OR i.expires_at > ${now}) AND u.role = 'participant'`);
  if (!user || (kind === 'invite' && (user.password_hash || user.withdrawn)) || (kind === 'reset' && !user.password_hash)) {
    return fail(400, 'Код недействителен или уже использован.');
  }
  return user;
}

export function checkInvitation(db: DB, code: string, now: number) {
  return { name: codeUser(db, code, 'invite', now).name };
}

function pendingReset(db: DB, id: string) {
  return !!db.get(sql`SELECT 1 FROM invitations WHERE user_id = ${id} AND kind = 'reset' AND used_at IS NULL AND revoked_at IS NULL`);
}

export async function makeAuth(db: DB, config: Config, now: () => number) {
  const dummyHash = await hashPassword(randomBytes(24).toString('hex'));
  const cookie = config.secure ? '__Host-santa' : 'santa_session';
  const cookieOptions = { path: '/', httpOnly: true, secure: config.secure, sameSite: 'lax' as const };

  function revokeCurrent(request: FastifyRequest) {
    const token = request.cookies[cookie];
    if (token) db.run(sql`DELETE FROM sessions WHERE token_hash = ${digest(token)}`);
  }
  function createSession(id: string, request: FastifyRequest, reply: FastifyReply, timestamp: number) {
    revokeCurrent(request);
    db.run(sql`DELETE FROM sessions WHERE expires_at <= ${timestamp}`);
    const token = randomBytes(32).toString('base64url');
    db.run(sql`INSERT INTO sessions (token_hash, user_id, created_at, expires_at)
      VALUES (${digest(token)}, ${id}, ${timestamp}, ${timestamp + sessionLifetime})`);
    reply.setCookie(cookie, token, { ...cookieOptions, maxAge: sessionLifetime / 1000 });
  }
  function user(request: FastifyRequest): User | undefined {
    const token = request.cookies[cookie];
    if (!token || !/^[\w-]{43}$/.test(token)) return;
    return db.get<User>(sql`SELECT ${personColumns} FROM sessions s JOIN users u ON u.id = s.user_id
      WHERE s.token_hash = ${digest(token)} AND s.expires_at > ${now()}`);
  }
  function requireRole(request: FastifyRequest, role: Role) {
    const account = user(request);
    if (!account) return fail(401, 'Войдите в личный кабинет.');
    if (account.role !== role) return fail(403, 'У вас нет доступа к этому действию.');
    return account;
  }
  return {
    user,
    requireRole,
    async login(login: string, password: string, request: FastifyRequest, reply: FastifyReply) {
      const key = normalize(login);
      const accounts = db.all<User>(sql`SELECT ${personColumns} FROM users u WHERE u.login = ${key} OR u.name_key = ${key}`);
      const account = accounts.length === 1 ? accounts[0] : undefined;
      const valid = await verify(account?.password_hash ?? dummyHash, password);
      if (!valid || !account?.password_hash) {
        return fail(401, 'Проверьте имя, логин и пароль. При совпадении ФИО введите уникальный логин.');
      }
      db.transaction(() => {
        const fresh = db.get<User>(sql`SELECT ${personColumns} FROM users u WHERE u.id = ${account.id}`);
        if (fresh?.password_hash !== account.password_hash || pendingReset(db, account.id)) {
          return fail(401, 'Проверьте имя, логин и пароль. Если запрошен сброс, используйте его код.');
        }
        createSession(account.id, request, reply, now());
      });
      return { role: account.role };
    },
    async redeem(code: string, password: string, kind: CodeKind, request: FastifyRequest, reply: FastifyReply) {
      codeUser(db, code, kind, now());
      const passwordHash = await hashPassword(password);
      db.transaction(() => {
        const timestamp = now();
        const account = codeUser(db, code, kind, timestamp);
        db.run(sql`UPDATE users SET password_hash = ${passwordHash}, activated_at = coalesce(activated_at, ${timestamp}) WHERE id = ${account.id}`);
        db.run(sql`UPDATE invitations SET used_at = ${timestamp} WHERE code_hash = ${invitationDigest(db, code)}`);
        db.run(sql`DELETE FROM sessions WHERE user_id = ${account.id}`);
        createSession(account.id, request, reply, timestamp);
      });
      return { role: 'participant' as const };
    },
    logout(request: FastifyRequest, reply: FastifyReply) {
      revokeCurrent(request);
      reply.clearCookie(cookie, cookieOptions);
    },
  };
}

export async function createOrganizer(db: DB, name: string, login: string, password: string, now = Date.now()) {
  const passwordHash = await hashPassword(password);
  db.transaction(() => {
    if (db.get(sql`SELECT 1 FROM users WHERE role = 'organizer' OR login = ${login}`)) {
      throw Error('Организатор уже создан или логин занят.');
    }
    db.run(sql`INSERT INTO users (id, name, name_key, login, password_hash, role, created_at, activated_at)
      VALUES (${randomUUID()}, ${name}, ${normalize(name)}, ${login}, ${passwordHash}, 'organizer', ${now}, ${now})`);
  });
}
