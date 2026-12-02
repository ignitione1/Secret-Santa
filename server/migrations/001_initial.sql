CREATE TABLE users (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  name_key TEXT NOT NULL,
  login TEXT NOT NULL UNIQUE,
  password_hash TEXT,
  role TEXT NOT NULL CHECK (role IN ('participant', 'organizer')),
  withdrawn INTEGER NOT NULL DEFAULT 0 CHECK (withdrawn IN (0, 1)),
  created_at INTEGER NOT NULL,
  activated_at INTEGER,
  CHECK ((password_hash IS NULL) = (activated_at IS NULL))
) STRICT;
CREATE INDEX users_name ON users(name_key);
CREATE UNIQUE INDEX one_organizer ON users(role) WHERE role = 'organizer';

CREATE TABLE invitations (
  code_hash TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id),
  kind TEXT NOT NULL CHECK (kind IN ('invite', 'reset')),
  created_at INTEGER NOT NULL,
  expires_at INTEGER,
  used_at INTEGER,
  revoked_at INTEGER
) STRICT;
CREATE UNIQUE INDEX one_active_code ON invitations(user_id, kind) WHERE used_at IS NULL AND revoked_at IS NULL;

CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id),
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
) STRICT;
CREATE INDEX sessions_user ON sessions(user_id);
CREATE INDEX sessions_expiry ON sessions(expires_at);

CREATE TABLE wishlists (
  user_id TEXT PRIMARY KEY NOT NULL REFERENCES users(id),
  wants TEXT NOT NULL CHECK (length(trim(wants)) BETWEEN 1 AND 1000),
  wants_second TEXT NOT NULL CHECK (length(wants_second) <= 1000),
  wants_third TEXT NOT NULL CHECK (length(wants_third) <= 1000),
  interests TEXT NOT NULL CHECK (length(interests) <= 1000),
  colors TEXT NOT NULL CHECK (length(colors) <= 1000),
  size TEXT NOT NULL CHECK (length(size) <= 1000),
  avoid TEXT NOT NULL CHECK (length(avoid) <= 1000),
  extra TEXT NOT NULL CHECK (length(extra) <= 1000),
  updated_at INTEGER NOT NULL
) STRICT;

CREATE TABLE gift_numbers (
  user_id TEXT PRIMARY KEY NOT NULL REFERENCES users(id),
  number TEXT NOT NULL UNIQUE CHECK (number GLOB '[0-9][0-9][0-9]'),
  assigned_at INTEGER NOT NULL
) STRICT;

CREATE TABLE assignments (
  id TEXT PRIMARY KEY NOT NULL,
  santa_id TEXT NOT NULL UNIQUE REFERENCES gift_numbers(user_id),
  recipient_id TEXT NOT NULL UNIQUE REFERENCES gift_numbers(user_id),
  opened_at INTEGER,
  ready_at INTEGER,
  CHECK (santa_id <> recipient_id),
  CHECK (ready_at IS NULL OR opened_at IS NOT NULL)
) STRICT;

CREATE TABLE messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  assignment_id TEXT NOT NULL REFERENCES assignments(id),
  sender TEXT NOT NULL CHECK (sender IN ('santa', 'recipient')),
  request_id TEXT NOT NULL,
  body TEXT NOT NULL CHECK (length(body) BETWEEN 1 AND 2000),
  sent_at INTEGER NOT NULL,
  read_at INTEGER,
  UNIQUE (assignment_id, sender, request_id)
) STRICT;
CREATE INDEX messages_dialog ON messages(assignment_id, id);
CREATE INDEX messages_unread ON messages(assignment_id, sender, id) WHERE read_at IS NULL;

CREATE TABLE event_settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  title TEXT NOT NULL,
  min INTEGER NOT NULL CHECK (min >= 0),
  max INTEGER NOT NULL CHECK (max >= min),
  start INTEGER NOT NULL,
  end INTEGER NOT NULL,
  draw_at INTEGER NOT NULL,
  delivery INTEGER NOT NULL,
  timezone TEXT NOT NULL,
  place TEXT NOT NULL,
  rules TEXT NOT NULL,
  registration_closed_at INTEGER,
  drawn_at INTEGER,
  finished_at INTEGER,
  CHECK (start < end AND end < draw_at AND draw_at < delivery),
  CHECK (finished_at IS NULL OR drawn_at IS NOT NULL)
) STRICT;

CREATE TRIGGER assignments_no_insert_after_draw BEFORE INSERT ON assignments
WHEN (SELECT drawn_at FROM event_settings WHERE id = 1) IS NOT NULL
BEGIN SELECT RAISE(ABORT, 'draw already fixed'); END;
CREATE TRIGGER assignments_no_remap BEFORE UPDATE OF santa_id, recipient_id ON assignments
BEGIN SELECT RAISE(ABORT, 'assignment is immutable'); END;
CREATE TRIGGER assignments_no_delete BEFORE DELETE ON assignments
BEGIN SELECT RAISE(ABORT, 'assignment is immutable'); END;
CREATE TRIGGER gift_numbers_no_insert_after_draw BEFORE INSERT ON gift_numbers
WHEN (SELECT drawn_at FROM event_settings WHERE id = 1) IS NOT NULL
BEGIN SELECT RAISE(ABORT, 'draw already fixed'); END;
CREATE TRIGGER gift_numbers_no_update BEFORE UPDATE ON gift_numbers
BEGIN SELECT RAISE(ABORT, 'gift number is immutable'); END;
CREATE TRIGGER gift_numbers_no_delete BEFORE DELETE ON gift_numbers
BEGIN SELECT RAISE(ABORT, 'gift number is immutable'); END;
CREATE TRIGGER event_no_redraw BEFORE UPDATE OF drawn_at ON event_settings
WHEN OLD.drawn_at IS NOT NULL AND NEW.drawn_at IS NOT OLD.drawn_at
BEGIN SELECT RAISE(ABORT, 'draw already fixed'); END;

CREATE TABLE announcements (
  id TEXT PRIMARY KEY NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
) STRICT;

INSERT INTO event_settings (id, title, min, max, start, end, draw_at, delivery, timezone, place, rules)
VALUES (1, 'Тайный Санта 2026', 1000, 1500,
  unixepoch('2026-12-01 00:00:00+07:00') * 1000, unixepoch('2026-12-14 20:00:00+07:00') * 1000,
  unixepoch('2026-12-15 12:00:00+07:00') * 1000, unixepoch('2026-12-26 17:00:00+07:00') * 1000,
  'Asia/Krasnoyarsk', 'Офис',
  'Активируйте приглашение и заполните письмо Деду Морозу. Личности получателя и Санты останутся в секрете даже после завершения игры.');
