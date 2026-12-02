import Fastify from 'fastify';
import cookie from '@fastify/cookie';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import { z } from 'zod';
import type { Config } from './config.ts';
import { backupDatabase, openDatabase, privateDirectory } from './db.ts';
import { checkInvitation, makeAuth } from './auth.ts';
import { closeRegistration, draw, event, finishEvent, phaseAt, publicSettings, setSettings, settingsInput } from './event.ts';
import { changeParticipation, changeReadiness, mail, markRead, members, openEnvelope, participant, saveWishlist, sendMessage } from './game.ts';
import { announcements, createEmployee, deleteAnnouncement, editEmployee, importEmployees, organizerEmployees, organizerStatistics, reissue, saveAnnouncement, updateParticipation, validateImport } from './organizer.ts';
import { channelInput, cursorInput, fail, HttpError, idInput, input, loginInput, nameInput, passwordInput, tokenInput, wishlistInput } from './validation.ts';

const authLimit = { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } };
const inviteLimit = { config: { rateLimit: { max: 20, timeWindow: '1 minute' } } };
const messageLimit = { config: { rateLimit: { max: 45, timeWindow: '1 minute' } } };
const codeBody = z.strictObject({ code: tokenInput });
const credentials = z.strictObject({ code: tokenInput, password: passwordInput });
const participationBody = z.strictObject({ withdrawn: z.boolean() });
const nameAndLogin = z.strictObject({ name: nameInput, login: loginInput });
const newEmployee = nameAndLogin.partial({ login: true });
const importBody = z.strictObject({ names: z.array(z.string().max(120)).min(1).max(50) });
const announcementBody = z.strictObject({ title: z.string().trim().min(1).max(160), body: z.string().trim().min(1).max(4000) });
const idParams = z.strictObject({ id: idInput });
const channelParams = z.strictObject({ channel: channelInput });
const mailQuery = z.strictObject({ after: cursorInput.optional(), before: cursorInput.optional() })
  .refine(query => query.after === undefined || query.before === undefined);

function importNames(body: unknown) {
  return input(importBody, body).names.map((name, index) => {
    const parsed = nameInput.safeParse(name);
    if (!parsed.success) return fail(400, `Строка ${index + 1}. Укажите имя и фамилию сотрудника.`);
    return parsed.data;
  });
}

export async function makeApp(config: Config, now = Date.now) {
  privateDirectory(config.backupDir);
  const db = openDatabase(config.dataDir);
  const app = Fastify({ logger: false, trustProxy: '127.0.0.1', bodyLimit: 32_768, requestTimeout: 15_000 });
  app.addHook('onClose', async () => { db.sqlite.close(); });
  try {
    const auth = await makeAuth(db, config, now);
    await app.register(cookie, { hook: 'onRequest' });
    await app.register(helmet, { strictTransportSecurity: config.secure });
    await app.register(rateLimit, { global: true, max: 240, timeWindow: '1 minute' });
    app.addHook('onSend', async (_request, reply, payload) => {
      reply.header('Cache-Control', 'no-store');
      return payload;
    });
    app.addHook('onRequest', async request => {
      if (request.headers.origin && request.headers.origin !== config.origin) return fail(403, 'Источник запроса не разрешён.');
      if (!['GET', 'HEAD', 'OPTIONS'].includes(request.method) && request.headers.origin !== config.origin) {
        return fail(403, 'Источник запроса не разрешён.');
      }
    });
    app.setErrorHandler((error: Error & { statusCode?: number }, _request, reply) => {
      if (error instanceof HttpError) return reply.code(error.statusCode).send({ error: error.message });
      if (error.statusCode === 429) return reply.code(429).send({ error: 'Слишком много запросов. Попробуйте позже.' });
      if (error.statusCode === 413) return reply.code(413).send({ error: 'Запрос слишком большой.' });
      if (error.statusCode && error.statusCode >= 400 && error.statusCode < 500) {
        return reply.code(error.statusCode).send({ error: 'Некорректный запрос.' });
      }
      console.error('Ошибка обработки запроса API.');
      return reply.code(500).send({ error: 'Сервис временно недоступен.' });
    });
    app.setNotFoundHandler((_request, reply) => reply.code(404).send({ error: 'Маршрут не найден.' }));

    app.get('/api/health', () => ({ status: 'ok' }));
    app.get('/api/state', (request) => {
      const settings = event(db);
      const timestamp = now();
      const account = auth.user(request);
      const role = account?.role ?? null;
      const drawn = settings.drawn_at !== null;
      const common = { now: timestamp, phase: phaseAt(settings, timestamp), settings: publicSettings(settings), members: members(db), role };
      return account?.role === 'participant'
        ? { ...common, account: participant(db, account, drawn), announcements: announcements(db) }
        : common;
    });
    app.post('/api/auth/invitation', inviteLimit, request => checkInvitation(db, input(codeBody, request.body).code, now()));
    app.post('/api/auth/activate', authLimit, (request, reply) => {
      const data = input(credentials, request.body);
      return auth.redeem(data.code, data.password, 'invite', request, reply);
    });
    app.post('/api/auth/reset', authLimit, (request, reply) => {
      const data = input(credentials, request.body);
      return auth.redeem(data.code, data.password, 'reset', request, reply);
    });
    app.post('/api/auth/login', authLimit, (request, reply) => {
      const data = input(z.strictObject({ login: z.string().trim().min(1).max(100), password: passwordInput }), request.body);
      return auth.login(data.login, data.password, request, reply);
    });
    app.post('/api/auth/logout', (request, reply) => {
      auth.logout(request, reply);
      return reply.code(204).send();
    });

    app.put('/api/me/wishlist', (request, reply) => {
      const user = auth.requireRole(request, 'participant');
      saveWishlist(db, user, input(wishlistInput, request.body), now());
      return reply.code(204).send();
    });
    app.put('/api/me/participation', (request, reply) => {
      const user = auth.requireRole(request, 'participant');
      changeParticipation(db, user, input(participationBody, request.body).withdrawn, now());
      return reply.code(204).send();
    });
    app.post('/api/me/envelope', request => openEnvelope(db, auth.requireRole(request, 'participant'), now()));
    app.put('/api/me/readiness', (request, reply) => {
      const user = auth.requireRole(request, 'participant');
      changeReadiness(db, user, input(z.strictObject({ ready: z.boolean() }), request.body).ready, now());
      return reply.code(204).send();
    });
    app.get('/api/mail/:channel', request => {
      const user = auth.requireRole(request, 'participant');
      const { channel } = input(channelParams, request.params);
      const { after, before } = input(mailQuery, request.query);
      return mail(db, user, channel, after, before);
    });
    app.post('/api/mail/:channel', messageLimit, request => {
      const user = auth.requireRole(request, 'participant');
      const { channel } = input(channelParams, request.params);
      const data = input(z.strictObject({ body: z.string().trim().min(1).max(2000), requestId: idInput }), request.body);
      return sendMessage(db, user, channel, data.body, data.requestId, now());
    });
    app.post('/api/mail/:channel/read', request => {
      const user = auth.requireRole(request, 'participant');
      const { channel } = input(channelParams, request.params);
      return markRead(db, user, channel, input(z.strictObject({ through: z.number().int().positive().max(Number.MAX_SAFE_INTEGER) }), request.body).through, now());
    });

    app.get('/api/admin', request => {
      auth.requireRole(request, 'organizer');
      const settings = event(db);
      const employees = organizerEmployees(db);
      return {
        employees, statistics: organizerStatistics(employees), settings: publicSettings(settings, true),
        drawn: settings.drawn_at !== null, announcements: announcements(db),
      };
    });
    app.post('/api/admin/employees', (request, reply) => {
      auth.requireRole(request, 'organizer');
      const { name, login } = input(newEmployee, request.body);
      return reply.code(201).send(createEmployee(db, name, login, now()));
    });
    app.post('/api/admin/employees/import/preview', request => {
      auth.requireRole(request, 'organizer');
      const names = importNames(request.body);
      validateImport(db, names);
      return { names };
    });
    app.post('/api/admin/employees/import', (request, reply) => {
      auth.requireRole(request, 'organizer');
      return reply.code(201).send({ invitations: importEmployees(db, importNames(request.body), now()) });
    });
    app.patch('/api/admin/employees/:id', (request, reply) => {
      auth.requireRole(request, 'organizer');
      editEmployee(db, input(idParams, request.params).id, input(nameAndLogin, request.body));
      return reply.code(204).send();
    });
    app.put('/api/admin/employees/:id/participation', (request, reply) => {
      auth.requireRole(request, 'organizer');
      updateParticipation(db, input(idParams, request.params).id, input(participationBody, request.body).withdrawn);
      return reply.code(204).send();
    });
    app.post('/api/admin/employees/:id/invitation', request => {
      auth.requireRole(request, 'organizer');
      return reissue(db, input(idParams, request.params).id, 'invite', now());
    });
    app.post('/api/admin/employees/:id/reset', request => {
      auth.requireRole(request, 'organizer');
      return reissue(db, input(idParams, request.params).id, 'reset', now());
    });
    app.put('/api/admin/settings', (request, reply) => {
      auth.requireRole(request, 'organizer');
      setSettings(db, input(settingsInput, request.body), now());
      return reply.code(204).send();
    });
    app.post('/api/admin/close-registration', (request, reply) => {
      auth.requireRole(request, 'organizer');
      closeRegistration(db, now());
      return reply.code(204).send();
    });
    app.post('/api/admin/draw', async request => {
      auth.requireRole(request, 'organizer');
      draw(db, now);
      try {
        await backupDatabase(db, config.backupDir, 'draw');
        return { backupCreated: true };
      } catch {
        console.error('Жеребьёвка сохранена. Автоматическая резервная копия не создана.');
        return { backupCreated: false };
      }
    });
    app.post('/api/admin/finish', (request, reply) => {
      auth.requireRole(request, 'organizer');
      finishEvent(db, now());
      return reply.code(204).send();
    });
    app.post('/api/admin/announcements', (request, reply) => {
      auth.requireRole(request, 'organizer');
      saveAnnouncement(db, undefined, input(announcementBody, request.body), now());
      return reply.code(204).send();
    });
    app.put('/api/admin/announcements/:id', (request, reply) => {
      auth.requireRole(request, 'organizer');
      saveAnnouncement(db, input(idParams, request.params).id, input(announcementBody, request.body), now());
      return reply.code(204).send();
    });
    app.delete('/api/admin/announcements/:id', (request, reply) => {
      auth.requireRole(request, 'organizer');
      deleteAnnouncement(db, input(idParams, request.params).id);
      return reply.code(204).send();
    });
    return app;
  } catch (error) {
    await app.close();
    throw error;
  }
}
