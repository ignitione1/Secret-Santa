import { createHmac, randomBytes, randomUUID } from 'node:crypto';
import { chmod, rename, rm } from 'node:fs/promises';
import { chmodSync, linkSync, lstatSync, mkdirSync, readdirSync, readFileSync, realpathSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { isAbsolute, join, relative, resolve, sep } from 'node:path';
import { DatabaseSync, backup, type SQLInputValue } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { sql, type SQL } from 'drizzle-orm';
import { SQLiteSyncDialect } from 'drizzle-orm/sqlite-core';

const root = fileURLToPath(new URL('../', import.meta.url));
const migrations = fileURLToPath(new URL('./migrations/', import.meta.url));
const dialect = new SQLiteSyncDialect();

function inside(path: string, directory: string) {
  const difference = relative(directory, path);
  return !difference || (!isAbsolute(difference) && difference !== '..' && !difference.startsWith('..' + sep));
}

export function privateDirectory(path: string) {
  const absolute = resolve(path);
  const publicRoots = [join(root, 'dist'), join(root, 'public'), resolve('/var/www/secret-santa')];
  const isPublic = (candidate: string) => publicRoots.some(directory => inside(candidate, directory));
  if (isPublic(absolute)) throw Error('SQLite и резервные копии должны храниться вне публичных каталогов.');
  mkdirSync(absolute, { recursive: true, mode: 0o700 });
  const actual = realpathSync(absolute);
  if (isPublic(actual)) throw Error('SQLite и резервные копии должны храниться вне публичных каталогов.');
  if (process.platform !== 'win32' && (statSync(actual).mode & 0o077)) {
    throw Error('Выдайте доступ к каталогу данных только его владельцу (0700).');
  }
  return actual;
}

function invitationKey(directory: string) {
  const file = join(directory, 'invitation.key');
  if (!lstatSync(file, { throwIfNoEntry: false })) {
    const staged = join(directory, `.invitation-key-${randomUUID()}.tmp`);
    writeFileSync(staged, randomBytes(32), { flag: 'wx', mode: 0o600, flush: true });
    try {
      linkSync(staged, file);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
    } finally {
      unlinkSync(staged);
    }
  }
  const info = lstatSync(file);
  if (!info.isFile() || (process.platform !== 'win32' && (info.mode & 0o077))) throw Error('Некорректные права файла invitation.key.');
  const key = readFileSync(file);
  if (key.length !== 32) throw Error('Некорректный файл invitation.key.');
  return key;
}

export function openDatabase(dataDir: string) {
  const directory = privateDirectory(dataDir);
  const path = join(directory, 'santa.sqlite');
  const previous = lstatSync(path, { throwIfNoEntry: false });
  if (previous && !previous.isFile()) throw Error('Путь SQLite должен указывать на обычный файл.');
  const sqlite = new DatabaseSync(path);
  try {
    if (process.platform !== 'win32') chmodSync(path, 0o600);
    sqlite.exec('PRAGMA busy_timeout = 5000; PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA synchronous = FULL;');
    if (sqlite.prepare('PRAGMA journal_mode').get()?.journal_mode !== 'wal') throw Error('Требуется режим SQLite WAL.');
    function statement(query: SQL) {
      const { sql: source, params } = dialect.sqlToQuery(query);
      return { prepared: sqlite.prepare(source), params: params as SQLInputValue[] };
    }
    let codeKey: Buffer | undefined;
    const db = {
      sqlite,
      hashInvitationCode(code: string) {
        codeKey ??= invitationKey(directory);
        return createHmac('sha256', codeKey).update(code).digest('hex');
      },
      get<T>(query: SQL): T | undefined {
        const { prepared, params } = statement(query);
        return prepared.get(...params) as T | undefined;
      },
      all<T>(query: SQL): T[] {
        const { prepared, params } = statement(query);
        return prepared.all(...params) as T[];
      },
      run(query: SQL) {
        const { prepared, params } = statement(query);
        return prepared.run(...params);
      },
      transaction<T>(operation: () => T): T {
        sqlite.exec('BEGIN IMMEDIATE');
        try {
          const result = operation();
          sqlite.exec('COMMIT');
          return result;
        } catch (error) {
          sqlite.exec('ROLLBACK');
          throw error;
        }
      },
    };
    sqlite.exec('CREATE TABLE IF NOT EXISTS migrations (name TEXT PRIMARY KEY NOT NULL) STRICT');
    for (const name of readdirSync(migrations).filter(file => /^\d+_.+\.sql$/.test(file)).sort()) {
      db.transaction(() => {
        if (db.get(sql`SELECT name FROM migrations WHERE name = ${name}`)) return;
        sqlite.exec(readFileSync(join(migrations, name), 'utf8'));
        db.run(sql`INSERT INTO migrations (name) VALUES (${name})`);
      });
    }
    return db;
  } catch (error) {
    sqlite.close();
    throw error;
  }
}

export type DB = ReturnType<typeof openDatabase>;

export async function backupDatabase(db: DB, backupDir: string, label: 'draw' | 'manual') {
  const directory = privateDirectory(backupDir);
  const stamp = new Date().toISOString().replaceAll(':', '-');
  const destination = join(directory, `santa-${label}-${stamp}-${randomUUID().slice(0, 8)}.sqlite`);
  const pending = destination + '.partial';
  try {
    await backup(db.sqlite, pending);
    await chmod(pending, 0o600);
    const check = new DatabaseSync(pending, { readOnly: true });
    try {
      if (check.prepare('PRAGMA quick_check').get()?.quick_check !== 'ok') throw Error('SQLite quick_check failed');
    } finally {
      check.close();
    }
    await rename(pending, destination);
    return destination;
  } catch (error) {
    await rm(pending, { force: true });
    throw error;
  }
}
