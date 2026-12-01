export type Wishlist = Record<'wants' | 'interests' | 'colors' | 'size' | 'avoid' | 'extra', string>;
export type Phase = 'before' | 'registration' | 'closed' | 'draw' | 'delivery' | 'finished';
export type Channel = 'recipient' | 'santa';
export type Employee = {
  id: string;
  name: string;
  login: string;
  code: string;
  password?: string;
  withdrawn: boolean;
  wishes?: Wishlist;
  opened?: boolean;
  ready?: boolean;
};
type Message = { id: string; thread: string; author: string; body: string; time: number; read: boolean };
export type Announcement = { id: string; title: string; body: string };
export type Settings = {
  title: string; min: number; max: number; start: string; end: string; drawAt: string;
  delivery: string; place: string; rules: string;
};
export type State = { employees: Employee[]; settings: Settings; pairs: Record<string, string>; drawn: boolean; messages: Message[]; announcements: Announcement[]; session: string | null; override: Phase | null };

const STORAGE = 'promalliance-santa-v1';
export const ADMIN = 'organizer';
export const DEMO_PASSWORD = 'santa2026';
export const phaseNames: Record<Phase, string> = {
  before: 'Ожидание регистрации', registration: 'Открыта регистрация', closed: 'Ожидаем жеребьёвку',
  draw: 'Подготовка подарков', delivery: 'День вручения', finished: 'Мероприятие завершено',
};
export const fields: { key: keyof Wishlist; title: string; placeholder: string }[] = [
  { key: 'wants', title: 'Что я хотел бы получить', placeholder: 'Например, хороший чай, книгу или настольную игру' },
  { key: 'interests', title: 'Мои увлечения и интересы', placeholder: 'Расскажи, как любишь проводить время' },
  { key: 'colors', title: 'Любимые цвета', placeholder: 'Например, зелёный' },
  { key: 'size', title: 'Размер одежды', placeholder: 'По желанию' },
  { key: 'avoid', title: 'Что лучше не дарить', placeholder: 'Укажи, что тебе может не подойти' },
  { key: 'extra', title: 'Дополнительная информация для Санты', placeholder: 'Всё, что поможет Санте выбрать подарок' },
];
export const emptyWishes: Wishlist = { wants: '', interests: '', colors: '', size: '', avoid: '', extra: '' };
const names = ['Анна Соколова', 'Максим Волков', 'Елена Кузнецова', 'Илья Морозов', 'Мария Орлова', 'Артём Смирнов', 'Полина Лебедева', 'Никита Романов', 'Ксения Белова', 'Дмитрий Новиков'];
const logins = ['anna', 'maksim', 'elena', 'ilya', 'maria', 'artem', 'polina', 'nikita', 'ksenia', 'dmitry'];
const demoWishes = ['Хороший чай или необычная кружка', 'Что-нибудь для походов', 'Книга с зимней атмосферой', 'Настольная игра для компании', 'Красивый блокнот'];

export function initialState(): State {
  return {
    employees: names.map((name, index) => ({
      id: logins[index], login: logins[index], name, code: 'PA-2026-' + String(index + 1).padStart(2, '0'),
      withdrawn: false,
      ...(index < 5 ? { password: DEMO_PASSWORD, wishes: { ...emptyWishes, wants: demoWishes[index] } } : {}),
    })),
    settings: {
      title: 'Тайный Санта 2026', min: 1000, max: 1500, start: '2026-12-01T00:00',
      end: '2026-12-14T20:00', drawAt: '2026-12-15T12:00', delivery: '2026-12-26T17:00',
      place: 'Офис', rules: 'Активируйте приглашение и заполните письмо Деду Морозу. После жеребьёвки откройте конверт и подготовьте подарок в пределах бюджета. Сохраните своё имя в секрете до конца игры.',
    },
    pairs: {}, drawn: false, messages: [], session: null, override: null,
    announcements: [{ id: 'welcome', title: 'Начинаем подготовку к празднику', body: 'Заполните письмо Деду Морозу до закрытия регистрации, чтобы вашему Санте было проще выбрать подарок.' }],
  };
}

export const repository = {
  load(): State {
    try {
      const value = localStorage.getItem(STORAGE);
      if (!value) return initialState();
      const state = JSON.parse(value) as State;
      if (state.settings.place === 'Офис ПромАльянс') state.settings.place = 'Офис';
      return state;
    } catch { return initialState(); }
  },
  save(state: State) { localStorage.setItem(STORAGE, JSON.stringify(state)); },
};

const normalized = (value: string) => value.trim().replace(/\s+/g, ' ').toLocaleLowerCase('ru');
export const participants = (state: State) => state.employees.filter(person => person.password && !person.withdrawn);
export const findInvite = (state: State, code: string) => state.employees.find(person => normalized(person.code) === normalized(code));
export const date = (value: string) => new Date(value);
export const formatDate = (value: string, withYear = true) => date(value).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', ...(withYear ? { year: 'numeric' } : {}) });
export const money = (settings: Settings) => settings.min.toLocaleString('ru-RU') + '–' + settings.max.toLocaleString('ru-RU') + ' ₽';

export function phase(state: State, now: number): Phase {
  if (state.override) return state.override;
  const { start, end, delivery } = state.settings;
  const nextDay = date(delivery);
  nextDay.setHours(24, 0, 0, 0);
  if (now >= +nextDay) return 'finished';
  if (now >= +date(delivery).setHours(0, 0, 0, 0)) return 'delivery';
  if (state.drawn) return 'draw';
  if (now < +date(start)) return 'before';
  return now < +date(end) ? 'registration' : 'closed';
}

export function status(person: Employee, state: State): string {
  if (person.withdrawn) return 'Отказался';
  if (!person.password) return 'Приглашён';
  if (person.ready) return 'Подарок готов';
  if (person.opened) return 'Конверт открыт';
  return state.pairs[person.id] ? 'Конверт не открыт' : 'Участвует';
}

export function activate(state: State, code: string, password: string): State {
  if (phase(state, Date.now()) !== 'registration' || state.drawn) throw Error('Регистрация сейчас закрыта.');
  const person = findInvite(state, code);
  if (!person || person.withdrawn) throw Error('Код приглашения недействителен.');
  if (person.password) throw Error('Этот код уже использован. Войдите в свой аккаунт.');
  if (password.length < 6) throw Error('Введите пароль длиной от 6 символов.');
  return { ...updateEmployee(state, person.id, { password }), session: person.id };
}

export function signIn(state: State, login: string, password: string): State {
  if (normalized(login) === 'admin' && password === DEMO_PASSWORD) return { ...state, session: ADMIN };
  const identical = state.employees.filter(person => normalized(person.name) === normalized(login) && person.password);
  if (identical.length > 1) throw Error('Есть несколько сотрудников с таким именем. Введите уникальный логин.');
  const person = state.employees.find(item => (normalized(item.login) === normalized(login) || identical[0]?.id === item.id) && item.password === password && password);
  if (!person) throw Error('Проверьте имя, логин и пароль.');
  return { ...state, session: person.id };
}

export function updateEmployee(state: State, id: string, change: Partial<Employee>): State {
  return { ...state, employees: state.employees.map(person => person.id === id ? { ...person, ...change } : person) };
}

export function createEmployee(state: State, name: string): State {
  const clean = name.trim().replace(/\s+/g, ' ');
  if (!clean.includes(' ')) throw Error('Введите имя и фамилию сотрудника.');
  const id = crypto.randomUUID();
  return { ...state, employees: [...state.employees, { id, name: clean, login: 'pa-' + id.slice(0, 8), code: newCode(), withdrawn: false }] };
}

export const newCode = () => 'PA-' + crypto.randomUUID().slice(0, 8).toUpperCase();

export function draw(state: State, now = Date.now()): State {
  if (state.drawn) throw Error('Жеребьёвка уже состоялась.');
  if (phase(state, now) !== 'closed') throw Error('Закройте регистрацию перед жеребьёвкой.');
  const ids = participants(state).map(person => person.id);
  if (ids.length < 2) throw Error('Для жеребьёвки нужны как минимум два участника.');
  for (let index = ids.length - 1; index > 0; index--) {
    const swap = Math.floor(Math.random() * (index + 1));
    [ids[index], ids[swap]] = [ids[swap], ids[index]];
  }
  const pairs = Object.fromEntries(ids.map((id, index) => [id, ids[(index + 1) % ids.length]]));
  return { ...state, pairs, drawn: true, override: state.override ? 'draw' : null };
}

export function mailFor(state: State, id: string, channel: Channel) {
  const thread = channel === 'recipient' ? id : Object.keys(state.pairs).find(key => state.pairs[key] === id);
  const items = state.messages.filter(message => message.thread === thread).map(message => ({
    id: message.id, body: message.body, time: message.time, mine: message.author === id, unread: !message.read && message.author !== id,
  }));
  return { thread, items };
}

export function markRead(state: State, id: string, channel: Channel): State {
  const unread = new Set(mailFor(state, id, channel).items.filter(item => item.unread).map(item => item.id));
  return unread.size ? { ...state, messages: state.messages.map(item => unread.has(item.id) ? { ...item, read: true } : item) } : state;
}

export function sendMessage(state: State, id: string, channel: Channel, body: string): State {
  const { thread } = mailFor(state, id, channel);
  const person = state.employees.find(employee => employee.id === id);
  const clean = body.trim();
  if (!thread || !person?.opened || !state.pairs[id] || phase(state, Date.now()) === 'finished') throw Error('Отправка сообщений недоступна.');
  if (clean.length < 1 || clean.length > 2000) throw Error('Сообщение должно содержать от 1 до 2000 символов.');
  return { ...state, messages: [...state.messages, { id: crypto.randomUUID(), thread, author: id, body: clean, time: Date.now(), read: false }] };
}