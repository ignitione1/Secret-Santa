export type Wishlist = Record<'wants' | 'interests' | 'colors' | 'size' | 'avoid' | 'extra', string>
  & Partial<Record<'wantsSecond' | 'wantsThird', string>>;
export type Phase = 'before' | 'registration' | 'closed' | 'draw' | 'delivery' | 'finished';
export type Channel = 'recipient' | 'santa';
export type GiftNumber = string;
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
export type State = { employees: Employee[]; settings: Settings; pairs: Record<string, string>; giftNumbers?: Record<string, GiftNumber>; drawn: boolean; messages: Message[]; announcements: Announcement[]; session: string | null; override: Phase | null; demoLettersFilled?: true };

const STORAGE = 'promalliance-santa-v1';
const legacyRules = 'Активируйте приглашение и заполните письмо Деду Морозу. После жеребьёвки откройте конверт и подготовьте подарок в пределах бюджета. Сохраните своё имя в секрете до конца игры.';
const defaultRules = 'Активируйте приглашение и заполните письмо Деду Морозу. Личности получателя и Санты останутся в секрете даже после завершения игры.';
export const giftHandoverSteps = [
  'После жеребьёвки посмотри свой подарочный номер и открой конверт, чтобы узнать номер получателя.',
  'Прочитай анонимную анкету получателя.',
  'Выбери и купи подарок в пределах бюджета.',
  'Упакуй подарок.',
  'Напиши на упаковке только номер получателя. Имена отправителя и получателя оставь в секрете.',
  'Оставь подарок под новогодней ёлкой.',
  'В день вручения забери подарок со своим номером.',
];
export const ADMIN = 'organizer';
export const DEMO_PASSWORD = 'santa2026';
export const phaseNames: Record<Phase, string> = {
  before: 'Ожидание регистрации', registration: 'Открыта регистрация', closed: 'Ожидаем жеребьёвку',
  draw: 'Подготовка подарков', delivery: 'День вручения', finished: 'Мероприятие завершено',
};
type WishField = { key: keyof Wishlist; title: string; placeholder: string };
export const giftFields: WishField[] = [
  { key: 'wants', title: 'Первый вариант', placeholder: 'Например, хороший чай' },
  { key: 'wantsSecond', title: 'Второй вариант', placeholder: 'Например, книга' },
  { key: 'wantsThird', title: 'Третий вариант', placeholder: 'Например, настольная игра' },
];
export const fields: WishField[] = [
  { key: 'interests', title: 'Мои увлечения и интересы', placeholder: 'Расскажи, как любишь проводить время' },
  { key: 'colors', title: 'Любимые цвета', placeholder: 'Например, зелёный' },
  { key: 'size', title: 'Размер одежды', placeholder: 'Например, 44 (M)' },
  { key: 'avoid', title: 'Что лучше не дарить', placeholder: 'Укажи, что тебе может не подойти' },
  { key: 'extra', title: 'Дополнительная информация для Санты', placeholder: 'Всё, что поможет Санте выбрать подарок' },
];
export const emptyWishes: Required<Wishlist> = {
  wants: '', wantsSecond: '', wantsThird: '', interests: '', colors: '', size: '', avoid: '', extra: '',
};
const names = ['Анна Соколова', 'Максим Волков', 'Елена Кузнецова', 'Илья Морозов', 'Мария Орлова', 'Артём Смирнов', 'Полина Лебедева', 'Никита Романов', 'Ксения Белова', 'Дмитрий Новиков'];
const logins = ['anna', 'maksim', 'elena', 'ilya', 'maria', 'artem', 'polina', 'nikita', 'ksenia', 'dmitry'];
const demoLetters: Partial<Record<string, { originalGift: string; wishes: Required<Wishlist> }>> = {
  anna: {
    originalGift: 'Хороший чай или необычная кружка',
    wishes: {
      wants: 'Листовой чёрный чай с бергамотом',
      wantsSecond: 'Керамическая кружка ручной работы',
      wantsThird: 'Небольшой набор мёда',
      interests: 'Пеку хлеб, выращиваю пряные травы на подоконнике и собираю рецепты для семейных ужинов.',
      colors: 'Терракотовый и молочный',
      size: '44 (M)',
      avoid: 'Кофе и чай с сильными ароматизаторами',
      extra: 'Пью чай без сахара. Особенно люблю цитрусовые и пряные ноты.',
    },
  },
  maksim: {
    originalGift: 'Что-нибудь для походов',
    wishes: {
      wants: 'Походная термокружка с крышкой',
      wantsSecond: 'Компактный налобный фонарик',
      wantsThird: 'Чехол от дождя для рюкзака',
      interests: 'Хожу в однодневные походы, летом катаюсь на велосипеде и фотографирую природу.',
      colors: 'Хвойный зелёный и графитовый',
      size: '50 (L)',
      avoid: 'Туристические ножи и тяжёлые сувениры',
      extra: 'Рюкзак на 25 литров. Для прогулок предпочитаю лёгкие вещи, которые влезают в боковой карман.',
    },
  },
  elena: {
    originalGift: 'Книга с зимней атмосферой',
    wishes: {
      wants: 'Сборник зимних рассказов',
      wantsSecond: 'Пазл на 500 деталей с заснеженным городом',
      wantsThird: 'Набор красивых книжных закладок',
      interests: 'Читаю детективы, собираю пазлы и рисую акварелью по выходным.',
      colors: 'Голубой, серебристый и лавандовый',
      size: '42 (S)',
      avoid: 'Ароматические свечи и парфюм',
      extra: 'Предпочитаю бумажные книги. Если это детектив, люблю истории в духе Агаты Кристи.',
    },
  },
  ilya: {
    originalGift: 'Настольная игра для компании',
    wishes: {
      wants: 'Компактная настольная игра для компании',
      wantsSecond: 'Набор для приготовления горячего шоколада',
      wantsThird: 'Небольшая деревянная головоломка',
      interests: 'Устраиваю вечера настольных игр, готовлю десерты и болею за хоккейную команду.',
      colors: 'Бордовый и тёмно-синий',
      size: '52 (XL)',
      avoid: 'Алкоголь и настольные игры на английском',
      extra: 'Обычно собираемся вчетвером. Нравятся игры, правила которых можно объяснить за пять минут.',
    },
  },
  maria: {
    originalGift: 'Красивый блокнот',
    wishes: {
      wants: 'Красивый блокнот формата А5',
      wantsSecond: 'Набор цветных линеров',
      wantsThird: 'Акварельные открытки с зимними сюжетами',
      interests: 'Веду дневник, рисую городские зарисовки и подписываю открытки друзьям.',
      colors: 'Шалфейный и пыльно-розовый',
      size: '44 (M)',
      avoid: 'Ежедневники с датами и сильно блестящие обложки',
      extra: 'Для блокнота люблю плотную бумагу без линеек, чтобы можно было и писать, и рисовать.',
    },
  },
};

export function initialState(): State {
  return {
    employees: names.map((name, index) => {
      const login = logins[index];
      const letter = demoLetters[login];
      return {
        id: login, login, name, code: 'PA-2026-' + String(index + 1).padStart(2, '0'), withdrawn: false,
        ...(letter ? { password: DEMO_PASSWORD, wishes: { ...letter.wishes } } : {}),
      };
    }),
    settings: {
      title: 'Тайный Санта 2026', min: 1000, max: 1500, start: '2026-12-01T00:00',
      end: '2026-12-14T20:00', drawAt: '2026-12-15T12:00', delivery: '2026-12-26T17:00',
      place: 'Офис', rules: defaultRules,
    },
    pairs: {}, giftNumbers: {}, drawn: false, messages: [], session: null, override: null,
    announcements: [{ id: 'welcome', title: 'Начинаем подготовку к празднику', body: 'Заполните письмо Деду Морозу до закрытия регистрации, чтобы вашему Санте было проще выбрать подарок.' }],
    demoLettersFilled: true,
  };
}

export const repository = {
  load(): State {
    try {
      const value = localStorage.getItem(STORAGE);
      if (!value) return initialState();
      const state = JSON.parse(value) as State;
      if (state.settings.place === 'Офис ПромАльянс') state.settings.place = 'Офис';
      if (state.settings.rules === legacyRules) state.settings.rules = defaultRules;
      if (!state.demoLettersFilled) {
        state.employees = state.employees.map(person => {
          const letter = demoLetters[person.id];
          const wishes = person.wishes;
          if (!letter || !wishes || wishes.wants !== letter.originalGift) return person;
          const edited = Object.entries(wishes).some(([key, text]) => key !== 'wants' && text !== '');
          return edited ? person : { ...person, wishes: { ...letter.wishes } };
        });
        state.demoLettersFilled = true;
      }
      if (state.drawn && !state.giftNumbers) {
        const ids = Object.keys(state.pairs);
        if (ids.length <= giftNumberCapacity) {
          const upgraded = { ...state, giftNumbers: assignGiftNumbers(ids) };
          try {
            localStorage.setItem(STORAGE, JSON.stringify(upgraded));
            return upgraded;
          } catch { /* Keep the saved draw if the new numbers cannot be persisted. */ }
        }
      }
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
export const money = (settings: Settings) => settings.min.toLocaleString('ru-RU') + ' – ' + settings.max.toLocaleString('ru-RU') + ' ₽';
export const formatGiftNumber = (number: GiftNumber) => '№\u00a0' + number;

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

function shuffle<T>(values: T[]): T[] {
  for (let index = values.length - 1; index > 0; index--) {
    const swap = Math.floor(Math.random() * (index + 1));
    [values[index], values[swap]] = [values[swap], values[index]];
  }
  return values;
}

const giftNumberCapacity = 999;

function assignGiftNumbers(ids: string[]): Record<string, GiftNumber> {
  const numbers = shuffle(Array.from({ length: giftNumberCapacity }, (_, index) => String(index + 1).padStart(3, '0')));
  return Object.fromEntries(ids.map((id, index) => [id, numbers[index]]));
}

export function draw(state: State, now = Date.now()): State {
  if (state.drawn) throw Error('Жеребьёвка уже состоялась.');
  if (phase(state, now) !== 'closed') throw Error('Закройте регистрацию перед жеребьёвкой.');
  const ids = participants(state).map(person => person.id);
  if (ids.length < 2) throw Error('Для жеребьёвки нужны как минимум два участника.');
  if (ids.length > giftNumberCapacity) throw Error('Для трёхзначных подарочных номеров допускается до 999 участников.');
  shuffle(ids);
  const pairs = Object.fromEntries(ids.map((id, index) => [id, ids[(index + 1) % ids.length]]));
  return { ...state, pairs, giftNumbers: assignGiftNumbers(ids), drawn: true, override: state.override ? 'draw' : null };
}

export function mailFor(state: State, id: string, channel: Channel) {
  const thread = channel === 'recipient' ? id : Object.keys(state.pairs).find(key => state.pairs[key] === id);
  const items = state.messages.filter(message => message.thread === thread).map(message => ({
    id: message.id, body: message.body, time: message.time, mine: message.author === id, unread: !message.read && message.author !== id,
  }));
  return { thread, items };
}

export function markRead(state: State, id: string, channel: Channel): State {
  if (state.session !== id || !state.employees.some(person => person.id === id && person.opened)) return state;
  const unread = new Set(mailFor(state, id, channel).items.filter(item => item.unread).map(item => item.id));
  return unread.size ? { ...state, messages: state.messages.map(item => unread.has(item.id) ? { ...item, read: true } : item) } : state;
}

export function sendMessage(state: State, id: string, channel: Channel, body: string): State {
  const { thread } = mailFor(state, id, channel);
  const person = state.employees.find(employee => employee.id === id);
  const clean = body.trim();
  if (state.session !== id || !thread || !person?.opened || !state.pairs[id] || phase(state, Date.now()) === 'finished') throw Error('Отправка сообщений недоступна.');
  if (clean.length < 1 || clean.length > 2000) throw Error('Сообщение должно содержать от 1 до 2000 символов.');
  return { ...state, messages: [...state.messages, { id: crypto.randomUUID(), thread, author: id, body: clean, time: Date.now(), read: false }] };
}
